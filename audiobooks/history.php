<?php
declare(strict_types=1);

namespace AudiobookHistory;

use DiegoZC\HttpError;
use PDO;

function validDay(mixed $day): bool {
    return is_string($day) && preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D', $day, $p)
        && checkdate((int)$p[2], (int)$p[3], (int)$p[1]);
}

// Store only book clocks and coverage, never titles, speed, wall-clock
// session times, device descriptions, account details or raw Audible files.
function packHistory(mixed $data): string {
    $bad = new HttpError(422, 'Invalid history.');
    if (!is_array($data) || count($data) !== 2) throw $bad;
    foreach (['played', 'audible'] as $kind) {
        if (!is_array($data[$kind] ?? null) || !array_is_list($data[$kind]) || count($data[$kind]) > 4000) throw $bad;
    }
    $seen = [];
    foreach ($data['played'] as $row) {
        if (!is_array($row) || !array_is_list($row) || count($row) !== 4) throw $bad;
        [$slug, $day, $duration, $spans] = $row;
        if (!is_string($slug) || !preg_match('/^[a-z0-9][a-z0-9-]{0,63}$/D', $slug) || !validDay($day)
            || !is_int($duration) || $duration < 0 || $duration > 30000000000
            || !is_array($spans) || !array_is_list($spans) || !$spans || count($spans) % 2
            || isset($seen[$slug . ':' . $duration])) throw $bad;
        $seen[$slug . ':' . $duration] = true;
        foreach ($spans as $i => $ms) {
            if (!is_int($ms) || $ms < 0 || $ms > 30000000000 || ($i % 2 && $ms <= $spans[$i-1])) throw $bad;
        }
    }
    $seen = [];
    foreach ($data['audible'] as $row) {
        if (!is_array($row) || !array_is_list($row) || count($row) !== 4) throw $bad;
        [$slug, $day, $marked, $count] = $row;
        if (!is_string($slug) || !preg_match('/^lib-[0-9a-f]{12}$/D', $slug)
            || !is_bool($marked) || !is_int($count) || $count < 0 || $count > 100000
            || !($day === '' && $marked && !$count || validDay($day)) || isset($seen[$slug])) throw $bad;
        $seen[$slug] = true;
    }
    return json_encode(['played'=>$data['played'], 'audible'=>$data['audible']], JSON_THROW_ON_ERROR);
}

function database(string $directory): PDO {
    $db = new PDO('sqlite:' . $directory . '/audiobook-history.sqlite', null, null,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('PRAGMA busy_timeout=3000');
    $db->exec('CREATE TABLE IF NOT EXISTS snapshots (
        owner TEXT NOT NULL, browser TEXT NOT NULL, revision TEXT NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY(owner, browser))');
    // An erase rotates this token so another browser cannot undo it on reconnect.
    $db->exec('CREATE TABLE IF NOT EXISTS resets (owner TEXT PRIMARY KEY, epoch TEXT NOT NULL)');
    // Separate from whole-browser history snapshots: old clients can still sync safely.
    $db->exec('CREATE TABLE IF NOT EXISTS places (
        owner TEXT NOT NULL, book TEXT NOT NULL, mark TEXT NOT NULL, modified INTEGER NOT NULL,
        payload TEXT NOT NULL, PRIMARY KEY(owner, book, mark))');
    return $db;
}

function mergePlaces(PDO $db, string $owner, mixed $changes): array {
    $bad=new HttpError(422, 'Invalid saved place.');
    if (!is_array($changes) || !array_is_list($changes) || count($changes)>5000) throw $bad;
    $save=$db->prepare('INSERT INTO places VALUES (?,?,?,?,?)
        ON CONFLICT(owner,book,mark) DO UPDATE SET modified=excluded.modified,payload=excluded.payload
        WHERE excluded.modified>places.modified');
    $now=(int)round(microtime(true)*1000);
    foreach ($changes as $entry) {
        if (!is_array($entry) || !array_is_list($entry) || count($entry)!==6) throw $bad;
        [$book,$id,$packet,$ms,$at,$label]=$entry;
        if (!is_string($book) || !preg_match('/^[a-z0-9][a-z0-9-]{0,63}$/D',$book)
            || !is_string($id) || !preg_match('/^(?:|b:[a-f0-9]{32}|i:[^\x00-\x1f]{1,180})$/Du',$id)
            || !is_string($packet) || !preg_match('/^[a-zA-Z0-9_-]{0,64}$/D',$packet)
            || ($ms===null ? (!str_starts_with($id,'b:') || $packet!=='' || $label!=='')
                : (!is_int($ms) || $ms<0 || $ms>30000000000))
            || !is_int($at) || $at<0 || $at>$now+300000
            || !is_string($label) || strlen($label)>2560 || ($id==='' && $label!=='')) throw $bad;
        // Order by when the user listened, not upload time or the farthest seek.
        // An undated legacy place (0) can seed an empty slot, never win a tie.
        $save->execute([$owner,$book,$id,$at,json_encode($entry,JSON_THROW_ON_ERROR)]);
    }
    $q=$db->prepare('SELECT count(*),coalesce(sum(length(payload)),0) FROM places WHERE owner=?');
    $q->execute([$owner]);
    [$count,$size]=$q->fetch(PDO::FETCH_NUM);
    if ($count>12000 || $size>4194304) throw new HttpError(413, 'Place limit reached.');
    $q=$db->prepare('SELECT payload FROM places WHERE owner=?');
    $q->execute([$owner]);
    $places=[];
    while (($item=$q->fetchColumn())!==false) $places[]=json_decode($item,true,4,JSON_THROW_ON_ERROR);
    return $places;
}

function epoch(PDO $db, string $owner): string {
    $q=$db->prepare('SELECT epoch FROM resets WHERE owner=?');
    $q->execute([$owner]);
    return $q->fetchColumn() ?: 'initial';
}

function revision(PDO $db, string $owner, string $browser): string {
    $q=$db->prepare('SELECT revision FROM snapshots WHERE owner=? AND browser=?');
    $q->execute([$owner,$browser]);
    return $q->fetchColumn() ?: '';
}

function handle(string $directory): array {
    require_once $directory . '/app/runtime.php';
    $cfg=\DiegoZC\settings($directory);
    $session=\DiegoZC\readSession($cfg);
    $method=$_SERVER['REQUEST_METHOD'];
    if (!in_array($method, ['GET','POST'], true)) throw new HttpError(405, 'Method not allowed.');
    if (empty($session['owner'])) {
        if ($method === 'GET') return ['signedIn'=>false];
        throw new HttpError(401, 'Sign in again.');
    }
    $owner=hash_hmac('sha256', 'history:' . $session['owner'], $cfg['identity_key']);
    $tag=hash_hmac('sha256', 'history-browser:' . $owner, $cfg['identity_key']);
    $browser=$_SERVER['HTTP_X_HISTORY_BROWSER'] ?? '';
    if ($browser !== '' && !preg_match('/^[a-f0-9]{32}$/D', $browser)) throw new HttpError(400, 'Invalid browser.');
    if ($method === 'GET') {
        $db=database($directory);
        $q=$db->prepare('SELECT 1 FROM snapshots WHERE owner=? UNION ALL SELECT 1 FROM places WHERE owner=? LIMIT 1');
        $q->execute([$owner,$owner]);
        return ['signedIn'=>true, 'label'=>\DiegoZC\label($session['owner'], $cfg['identity_key']),
            'tag'=>$tag, 'epoch'=>epoch($db,$owner), 'csrf'=>$session['csrf'],
            'saved'=>(bool)$q->fetchColumn(), 'revision'=>revision($db,$owner,$browser)];
    }
    \DiegoZC\requireCsrf($cfg['origin'], $_SERVER['HTTP_ORIGIN'] ?? null,
        $_SERVER['HTTP_X_CSRF_TOKEN'] ?? null, $session['csrf'] ?? null);
    if (trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]) !== 'application/json')
        throw new HttpError(415, 'JSON required.');
    $raw=file_get_contents('php://input', false, null, 0, 1048577);
    if (strlen($raw) > 1048576) throw new HttpError(413, 'History too large.');
    $input=json_decode($raw, true, 10, JSON_THROW_ON_ERROR);
    if (!is_array($input) || ($input['tag'] ?? null) !== $tag)
        throw new HttpError(403, 'Account changed.');
    $erase=($input['action'] ?? null) === 'erase';
    $places=($input['action'] ?? null) === 'places';
    if ($erase) {
        if (($input['confirm'] ?? null) !== 'erase synced listening history') throw new HttpError(400, 'Confirm deletion.');
    } elseif ((!$places && ($input['action'] ?? null) !== 'sync') || $browser === '') {
        throw new HttpError(400, 'Invalid request.');
    }
    $payload=!$erase && !$places && isset($input['data']) ? packHistory($input['data']) : null;
    $db=database($directory);
    $db->exec('BEGIN IMMEDIATE');
    try {
        if (($input['epoch'] ?? null) !== epoch($db,$owner)) throw new HttpError(410, 'Sync was reset.');
        $result=['ok'=>true];
        if ($erase) {
            $db->prepare('DELETE FROM snapshots WHERE owner=?')->execute([$owner]);
            $db->prepare('DELETE FROM places WHERE owner=?')->execute([$owner]);
            $result['epoch']=\DiegoZC\token();
            $db->prepare('INSERT OR REPLACE INTO resets VALUES (?,?)')->execute([$owner,$result['epoch']]);
        } elseif ($places) {
            $result['places']=mergePlaces($db,$owner,$input['changes'] ?? null);
        } else {
            if (($input['revision'] ?? null) !== revision($db,$owner,$browser))
                throw new HttpError(409, 'Another tab synced first.');
            if ($payload !== null) {
                $q=$db->prepare('SELECT count(*),coalesce(sum(length(payload)),0) FROM snapshots WHERE owner=? AND browser<>?');
                $q->execute([$owner,$browser]);
                [$count,$size]=$q->fetch(PDO::FETCH_NUM);
                if ($count >= 20 || $size + strlen($payload) > 4194304) throw new HttpError(413, 'History limit reached.');
                $db->prepare('INSERT OR REPLACE INTO snapshots VALUES (?,?,?,?)')
                    ->execute([$owner,$browser,hash('sha256',$payload),$payload]);
            }
            if (($input['read'] ?? false) === true) {
                $q=$db->prepare('SELECT payload FROM snapshots WHERE owner=? AND browser<>?');
                $q->execute([$owner,$browser]);
                $result['others']=[];
                while (($item=$q->fetchColumn()) !== false)
                    $result['others'][]=json_decode($item,true,10,JSON_THROW_ON_ERROR);
            }
        }
        $db->exec('COMMIT');
        return $result;
    } catch (\Throwable $error) {
        $db->exec('ROLLBACK');
        throw $error;
    }
}

umask(0077);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private, max-age=0');
header('X-LiteSpeed-Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');
header('Cross-Origin-Resource-Policy: same-origin');
header('Referrer-Policy: no-referrer');
header('Vary: Cookie, X-History-Browser');
try {
    $result=handle(getenv('DZC_ACCOUNT_PRIVATE') ?: dirname(__DIR__,2) . '/.site-account');
    echo json_encode($result,JSON_THROW_ON_ERROR);
} catch (HttpError $error) {
    http_response_code($error->status); echo '{"ok":false}';
} catch (\JsonException $error) {
    http_response_code(400); echo '{"ok":false}';
} catch (\Throwable $error) {
    http_response_code(503); echo '{"ok":false}';
}
