<?php
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/lib.php';
require_once __DIR__ . '/rehearsals.php';
require_once __DIR__ . '/directory.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Cross-Origin-Resource-Policy: same-origin');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
function reply(array $data): never { echo json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES); exit; }
function readJson(): array {
    if (($_SERVER['CONTENT_TYPE'] ?? '') !== 'application/json') throw new MeleteHttpError(415, 'JSON required');
    $raw = file_get_contents('php://input', false, null, 0, 4 * 1024 * 1024 + 1);
    if (strlen($raw) > 4 * 1024 * 1024) throw new MeleteHttpError(413, 'Backup metadata too large');
    $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($data)) throw new MeleteHttpError(400, 'Invalid request');
    return $data;
}
try {
    $config = require is_file(__DIR__ . '/config.local.php') ? __DIR__ . '/config.local.php' : __DIR__ . '/config.example.php';
    if(is_file(__DIR__.'/submission-reviewers.php'))$config['submission_reviewer_hashes']=require __DIR__.'/submission-reviewers.php';
    $directory = $config['data_dir'] ?? '';
    if (!$directory || $directory[0] !== '/') throw new MeleteHttpError(503, 'Private backup storage is not configured');
    umask(0077);
    if (!is_dir($directory) && !mkdir($directory, 0700, true)) throw new MeleteHttpError(503, 'Private backup storage unavailable');
    $directory = realpath($directory); $root = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($root && ($directory === $root || str_starts_with($directory, $root . '/'))) throw new MeleteHttpError(503, 'Backup storage must be outside the public web directory');
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
    if ($origin !== null && !in_array($origin, $config['origins'], true)) throw new MeleteHttpError(403, 'Origin not allowed');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, ['GET', 'POST'], true)) throw new MeleteHttpError(405, 'Method not allowed');
    if ($method === 'POST' && !$origin) throw new MeleteHttpError(403, 'Origin required');
    require_once __DIR__ . '/melete-site.php';
    $site = dzcBackupAccount();
    if (!is_dir($directory . '/sessions')) mkdir($directory . '/sessions', 0700);
    session_save_path($directory . '/sessions');
    session_name('melete_session');
    session_start(['use_strict_mode' => true, 'cookie_httponly' => true, 'cookie_samesite' => 'Lax',
        'cookie_secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off', 'cookie_path' => '/', 'cookie_lifetime' => 0, 'gc_maxlifetime' => 604800]);
    if (($_SESSION['expires'] ?? PHP_INT_MAX) < time()) $_SESSION = [];
    dzcUseBackupAccount($site);
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
    $_SESSION['nonce'] ??= bin2hex(random_bytes(32));
    $action = (string)($_GET['action'] ?? 'status');
    if ($method === 'POST' && !hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_MELETE_CSRF'] ?? '')) throw new MeleteHttpError(403, 'Session expired; sign in again');
    if ($action === 'status' && $method === 'GET') reply(['configured' => (bool)($config['client_id'] ?? ''), 'clientId' => $config['client_id'] ?? '',
        'csrf' => $_SESSION['csrf'], 'nonce' => $_SESSION['nonce'], 'user' => $_SESSION['user'] ?? null,
        'reviewer' => meleteCanReview($_SESSION['user'] ?? [], $config),
        'rehearsalReviewer' => (bool)meleteRehearsalDates($directory, $_SESSION['user'] ?? []),
        'directoryAccess' => (bool)meleteDirectoryPaths($directory, $_SESSION['user'] ?? [], (string)($_GET['song'] ?? '')),
        'submissionReviewer' => meleteSubmissionReviewer($_SESSION['user'] ?? [], $config, (string)($_GET['song'] ?? ''))]);
    if ($action === 'login' && $method === 'POST') {
        if (($_SESSION['login_at'] ?? 0) > time() - 2) throw new MeleteHttpError(429, 'Please wait before retrying sign-in');
        $_SESSION['login_at'] = time(); $body = readJson();
        $claims = meleteVerify((string)($body['credential'] ?? ''), $config['client_id'] ?? '', $_SESSION['nonce'], meleteCerts($directory));
        dzcCheckChoirAccount($site, $claims['sub']);
        session_regenerate_id(true);
        $_SESSION['owner'] = hash('sha256', $claims['sub']);
        $_SESSION['user'] = ['id' => $_SESSION['owner'], 'name' => substr((string)($claims['name'] ?? 'Signed in'), 0, 120),
            'email' => ($claims['email_verified'] ?? false) === true ? strtolower((string)($claims['email'] ?? '')) : '',
            'email_verified' => ($claims['email_verified'] ?? false) === true];
        $_SESSION['expires'] = time() + 604800; $_SESSION['nonce'] = bin2hex(random_bytes(32)); $_SESSION['csrf'] = bin2hex(random_bytes(32));
        reply(['user' => $_SESSION['user'], 'csrf' => $_SESSION['csrf']]);
    }
    if ($action === 'logout' && $method === 'POST') {
        if ($site) {
            $_SESSION = ['site_binding'=>$site['binding'],'site_paused'=>true];
            session_regenerate_id(true);
            reply(['ok'=>true]);
        }
        $_SESSION = []; session_destroy(); setcookie('melete_session', '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']); reply(['ok' => true]);
    }
    $owner = $_SESSION['owner'] ?? null;
    if (!$owner) throw new MeleteHttpError(401, 'Sign in before accessing backups');
    $user = $_SESSION['user']; $reviewer = meleteCanReview($user, $config);
    session_write_close();
    if (!empty($user['backupOnly']) && !in_array($action, ['list','load','blob','save','delete'], true)) {
        throw new MeleteHttpError(403, 'For choir features, verify access at diegozc.com/account/ first.');
    }
    if ($action === 'directory' && $method === 'GET') {
        reply(['directory' => meleteDirectory($directory, $user, (string)($_GET['song'] ?? ''))]);
    }
    if ($action === 'rehearsals' && $method === 'GET') {
        $song = (string)($_GET['song'] ?? '');
        if (!$song || strlen($song) > 255) throw new MeleteHttpError(400, 'Song required');
        reply(['items' => meleteRehearsalList($directory, $user, $song), 'next' => null]);
    }
    $db = meleteDatabase($directory);
    if ($action === 'submit' && $method === 'POST') reply(meleteSubmit($db,$owner,$user['name'],readJson()));
    if ($action === 'submissions' && $method === 'GET') {
        $song=(string)($_GET['song']??'');$review=($_GET['scope']??'mine')==='review';
        if(!$song || strlen($song)>255)throw new MeleteHttpError(400,'Song required');
        if($review && !meleteSubmissionReviewer($user,$config,$song))throw new MeleteHttpError(403,'Reviewer access required');
        $offset=filter_var($_GET['offset']??0,FILTER_VALIDATE_INT);
        if($offset===false || $offset<0)throw new MeleteHttpError(400,'Invalid page');
        reply(meleteSubmissionList($db,$owner,$song,$review,$offset));
    }
    if ($action === 'submission' && $method === 'GET') {
        $reader=meleteId($_GET['owner']??$owner);$id=meleteId($_GET['id']??null);
        reply(['manifest'=>meleteReadSubmission($db,$reader,$id,$owner,$user,$config)]);
    }
    if ($action === 'withdraw' && $method === 'POST') {
        $id=meleteId(readJson()['id']??null);$db->exec('BEGIN IMMEDIATE');
        $q=$db->prepare('DELETE FROM submissions WHERE owner=? AND id=?');$q->execute([$owner,$id]);
        if(!$q->rowCount())throw new MeleteHttpError(404,'Submission not available');
        $q=$db->prepare('DELETE FROM submission_chunks WHERE owner=? AND id=?');$q->execute([$owner,$id]);
        meleteCollect($db,$owner);$db->exec('COMMIT');reply(['ok'=>true]);
    }
    if ($action === 'list' && $method === 'GET') {
        $review = ($_GET['scope'] ?? 'mine') === 'review';
        if ($review && !$reviewer) throw new MeleteHttpError(403, 'Reviewer access required');
        $song = (string)($_GET['song'] ?? '');
        if (!$song || strlen($song) > 255) throw new MeleteHttpError(400, 'Song required');
        $offset = filter_var($_GET['offset'] ?? 0, FILTER_VALIDATE_INT);
        if ($offset === false || $offset < 0 || $offset > 10000) throw new MeleteHttpError(400, 'Invalid page');
        reply(meleteList($db, $owner, $review, $song, $offset));
    }
    if ($action === 'load' && $method === 'GET') {
        $key = meleteId($_GET['key'] ?? null);
        reply(['profile' => meleteProfile($db, meleteReadOwner($db, $owner, $_GET['owner'] ?? null, $key, $reviewer), $key)]);
    }
    if ($action === 'blob') {
        $hash = meleteId($_GET['hash'] ?? null);
        if ($method === 'GET') {
            $reader = $owner;
            if (isset($_GET['submission'])) {
                $reader=meleteId($_GET['owner']??$owner);
                $m=meleteReadSubmission($db,$reader,meleteId($_GET['submission']),$owner,$user,$config);
                if(!in_array($hash,$m['audio']['chunks'],true) && !in_array($hash,$m['pitches']['chunks'],true))throw new MeleteHttpError(404,'Recording not found');
            } elseif (isset($_GET['owner']) && $_GET['owner'] !== $owner) {
                $key = meleteId($_GET['key'] ?? null);
                $reader = meleteReadOwner($db, $owner, $_GET['owner'], $key, $reviewer);
                $profile = meleteProfile($db, $reader, $key);
                if (!$profile || !in_array($hash, meleteBlobRefs($profile['payload']), true)) throw new MeleteHttpError(404, 'Recording not found');
            }
            $q = $db->prepare('SELECT data FROM blobs WHERE owner=? AND hash=?'); $q->execute([$reader, $hash]); $raw = $q->fetchColumn();
            if ($raw === false) throw new MeleteHttpError(404, 'Recording not found');
            header('Content-Type: application/octet-stream'); echo $raw; exit;
        }
        if (($_SERVER['CONTENT_TYPE'] ?? '') !== 'application/octet-stream') throw new MeleteHttpError(415, 'Binary recording block required');
        $raw = file_get_contents('php://input', false, null, 0, 1048577);
        if (!strlen($raw) || strlen($raw) > 1048576 || !hash_equals($hash, hash('sha256', $raw))) throw new MeleteHttpError(400, 'Invalid recording block');
        $db->exec('BEGIN IMMEDIATE');
        meleteCollect($db, $owner);
        $q = $db->prepare('SELECT 1 FROM blobs WHERE owner=? AND hash=?'); $q->execute([$owner, $hash]);
        if (!$q->fetchColumn()) {
            $q = $db->prepare('SELECT COALESCE(SUM(bytes),0) FROM blobs WHERE owner=?'); $q->execute([$owner]);
            if ((int)$q->fetchColumn() + strlen($raw) > ($config['quota_bytes'] ?? 268435456)) throw new MeleteHttpError(413, 'Cloud quota reached. Local recordings were kept.');
            $q = $db->prepare('INSERT INTO blobs VALUES (?,?,?,?,?)');
            $q->bindValue(1, $owner); $q->bindValue(2, $hash); $q->bindValue(3, $raw, PDO::PARAM_LOB); $q->bindValue(4, strlen($raw), PDO::PARAM_INT); $q->bindValue(5, time(), PDO::PARAM_INT); $q->execute();
        }
        $db->exec('COMMIT'); reply(['ok' => true]);
    }
    if (in_array($action, ['save', 'delete'], true) && $method === 'POST') {
        $body = readJson(); $key = meleteId($body['key'] ?? null);
        if (!is_int($body['revision'] ?? null) || $body['revision'] < 0) throw new MeleteHttpError(400, 'Revision required');
        if ($action === 'save') meleteValidatePayload($body['payload'] ?? [], $key);
        $db->exec('BEGIN IMMEDIATE');
        $old = meleteProfile($db, $owner, $key);
        if (($old['revision'] ?? 0) !== $body['revision']) throw new MeleteHttpError(409, 'Cloud revision changed');
        if ($action === 'delete') {
            $q = $db->prepare('DELETE FROM profiles WHERE owner=? AND slot=?'); $q->execute([$owner, $key]);
            $q = $db->prepare('DELETE FROM profile_visibility WHERE owner=? AND slot=?'); $q->execute([$owner, $key]);
            meleteCollect($db, $owner); $db->exec('COMMIT'); reply(['ok' => true]);
        }
        foreach ($body['payload']['records'] as $entry) foreach (['audio', 'pitches'] as $type) {
            $bytes = 0;
            foreach ($entry[$type]['chunks'] as $hash) {
                $q = $db->prepare('SELECT bytes FROM blobs WHERE owner=? AND hash=?'); $q->execute([$owner, $hash]); $size = $q->fetchColumn();
                if ($size === false) throw new MeleteHttpError(400, 'Upload all recording blocks before saving');
                $bytes += (int)$size;
            }
            if ($bytes !== $entry[$type]['bytes']) throw new MeleteHttpError(400, 'Incomplete recording');
        }
        $q = $db->prepare('SELECT COUNT(*) FROM profiles WHERE owner=?'); $q->execute([$owner]);
        if (!$old && $q->fetchColumn() >= 256) throw new MeleteHttpError(413, 'Cloud profile limit reached');
        $q = $db->prepare('INSERT OR REPLACE INTO profiles VALUES (?,?,?,?,?)');
        $q->execute([$owner, $key, $body['revision'] + 1, json_encode($body['payload'], JSON_THROW_ON_ERROR), time()]);
        if (isset($body['reviewable']) && !is_bool($body['reviewable'])) throw new MeleteHttpError(400, 'Invalid review setting');
        $q = $db->prepare('INSERT INTO profile_visibility(owner,slot,name,created,reviewable) VALUES (?,?,?,?,?) ON CONFLICT(owner,slot) DO UPDATE SET name=excluded.name,reviewable=COALESCE(?,profile_visibility.reviewable)');
        $q->execute([$owner, $key, $user['name'], $old['updated'] ?? time(), (int)($body['reviewable'] ?? false),
            isset($body['reviewable']) ? (int)$body['reviewable'] : null]);
        meleteCollect($db, $owner); $db->exec('COMMIT'); reply(['profile' => meleteProfile($db, $owner, $key)]);
    }
    throw new MeleteHttpError(404, 'Unknown backup action');
} catch (Throwable $error) {
    // SQLite rolls back the connection on failure; never expose private paths or token details.
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    $status = $error instanceof MeleteHttpError ? $error->status : ($error instanceof JsonException ? 400 : 500);
    http_response_code($status);
    reply(['error' => $error instanceof MeleteHttpError ? $error->getMessage() : 'Backup could not be completed; local recordings were kept']);
}
