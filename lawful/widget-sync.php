<?php
declare(strict_types=1);
// Private, single-purpose birthday reread. No cookies, identities, book text or analytics.
header('Cache-Control: private, no-store');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
const EDITION = 'lawful-ec4dbc2448093a36';
const SCOPE = 'project-lawful/birthday-2027';
const STORY = 591683253;
const WEB = 593026729;
function stop(int $s): never { http_response_code($s); echo '{"ok":false}'; exit; }
function bounded($n, int $lo, int $hi): bool { return is_int($n) && $n >= $lo && $n <= $hi; }
function keysAre($a, array $keys): bool {
    if (!is_array($a)) return false;
    $got = array_keys($a); sort($got); sort($keys); return $got === $keys;
}
function done(array $data): never { echo json_encode($data, JSON_THROW_ON_ERROR); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') stop(405);
if (isset($_SERVER['HTTP_ORIGIN']) && $_SERVER['HTTP_ORIGIN'] !== 'https://diegozc.com') stop(403);
if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') stop(403);
if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') stop(415);
$key = $_SERVER['HTTP_X_WIDGET_KEY'] ?? '';
if (!preg_match('/^[A-Za-z0-9_-]{43}$/D', $key)) stop(403);
$op = $_SERVER['HTTP_X_WIDGET_ACTION'] ?? '';
if (!in_array($op, ['pair','push','pull'], true)) stop(400);
$raw = file_get_contents('php://input', false, null, 0, 16385);
if (strlen($raw) > 16384) stop(413);
try {
    $in = json_decode($raw, true, 12, JSON_THROW_ON_ERROR);
    if (!is_array($in) || ($in['edition'] ?? null) !== EDITION) stop(400);
    $dir = PHP_SAPI === 'cli-server' && getenv('WIDGET_TEST_HOME') ? getenv('WIDGET_TEST_HOME')
        : dirname(__DIR__, 2) . '/private-lawful-widget';
    $conf = json_decode((string)@file_get_contents($dir . '/access.json'), true, 8, JSON_THROW_ON_ERROR);
    $h = hash('sha256', $key);
    if ($op === 'pull' && !hash_equals($conf['readHash'], $h)) stop(403);
    if ($op === 'pair' && (!hash_equals($conf['pairHash'], $h) || time() >= $conf['expires'])) stop(403);
    umask(0077);
    $db = new PDO('sqlite:' . $dir . '/widget.sqlite3', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
    $db->exec('PRAGMA busy_timeout=4000');
    $db->exec('CREATE TABLE IF NOT EXISTS auth (id INTEGER PRIMARY KEY CHECK(id=1), pairing TEXT NOT NULL, writer TEXT NOT NULL)');
    $db->exec('CREATE TABLE IF NOT EXISTS span (seq INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, a INTEGER NOT NULL, b INTEGER NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS span_day ON span(day,a,b)');
    $db->exec('CREATE TABLE IF NOT EXISTS resume (id INTEGER PRIMARY KEY CHECK(id=1), t INTEGER NOT NULL, at INTEGER NOT NULL)');
    if ($op === 'pair') {
        if (!keysAre($in,['edition','writerHash']) || !is_string($in['writerHash']) || !preg_match('/^[a-f0-9]{64}$/D',$in['writerHash'])) stop(400);
        $db->exec('BEGIN IMMEDIATE');
        $old = $db->query('SELECT pairing,writer FROM auth WHERE id=1')->fetch(PDO::FETCH_ASSOC);
        // A lost response can retry with the same browser key. The code cannot mint a second key.
        if ($old && hash_equals($old['pairing'],$h) && !hash_equals($old['writer'],$in['writerHash'])) stop(403);
        $db->prepare('INSERT OR REPLACE INTO auth VALUES(1,?,?)')->execute([$h,$in['writerHash']]);
        $db->exec('COMMIT'); done(['ok'=>true]);
    }
    if ($op === 'push') {
        $writer = $db->query('SELECT writer FROM auth WHERE id=1')->fetchColumn();
        if (!is_string($writer) || !hash_equals($writer,$h)) stop(403);
        if (!keysAre($in,['edition','rows','resume']) || !is_array($in['rows']) || !array_is_list($in['rows']) || count($in['rows'])>32) stop(400);
        $now = new DateTimeImmutable('now', new DateTimeZone('America/Los_Angeles'));
        foreach ($in['rows'] as $r) {
            if (!is_array($r) || array_keys($r)!==[0,1,2] || !is_string($r[0]) ||
                !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$r[0],$m) || !checkdate((int)$m[2],(int)$m[3],(int)$m[1]) ||
                $r[0]<'2026-11-23' || $r[0]>$now->modify('+1 day')->format('Y-m-d') ||
                !bounded($r[1],0,STORY-1) || !bounded($r[2],$r[1]+1,STORY)) stop(400);
        }
        $v = $in['resume'];
        if (!is_array($v) || array_keys($v)!==[0,1] || !bounded($v[0],0,WEB)
            || !bounded($v[1],1795392000000,(time()+300)*1000)) stop(400);
        $db->exec('BEGIN IMMEDIATE');
        // Check again inside the same transaction as the writes in case enrollment changed.
        if (!hash_equals((string)$db->query('SELECT writer FROM auth WHERE id=1')->fetchColumn(), $h)) stop(403);
        foreach ($in['rows'] as [$day,$a,$b]) {
            $s=$db->prepare('SELECT min(a),max(b) FROM span WHERE day=? AND b>=? AND a<=?');
            $s->execute([$day,$a,$b]); [$lo,$hi]=$s->fetch(PDO::FETCH_NUM); $s->closeCursor();
            if ($lo!==null && $lo<=$a && $hi>=$b) {
                $s=$db->prepare('SELECT 1 FROM span WHERE day=? AND a<=? AND b>=?');
                $s->execute([$day,$a,$b]); $covered=$s->fetchColumn(); $s->closeCursor(); if ($covered) continue;
            }
            $db->prepare('DELETE FROM span WHERE day=? AND b>=? AND a<=?')->execute([$day,$a,$b]);
            $db->prepare('INSERT INTO span(day,a,b) VALUES(?,?,?)')->execute([$day,$lo===null?$a:min($a,$lo),$hi===null?$b:max($b,$hi)]);
        }
        $db->prepare('INSERT INTO resume VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET t=excluded.t,at=excluded.at WHERE excluded.at>resume.at')->execute($v);
        $db->exec('COMMIT'); done(['ok'=>true]);
    }
    if (!keysAre($in,['edition','since']) || !bounded($in['since'],0,9007199254740991)) stop(400);
    $db->beginTransaction();
    $s=$db->prepare('SELECT seq,day,a,b FROM span WHERE seq>? ORDER BY seq LIMIT 33'); $s->execute([$in['since']]);
    $items=$s->fetchAll(PDO::FETCH_NUM); $more=count($items)>32; $cursor=$in['since']; $rows=[];
    foreach (array_slice($items,0,32) as [$seq,$day,$a,$b]) { $cursor=(int)$seq; $rows[]=[$day,(int)$a,(int)$b]; }
    $resume=$db->query('SELECT t,at FROM resume WHERE id=1')->fetch(PDO::FETCH_NUM); $db->commit();
    done(['scope'=>SCOPE,'edition'=>EDITION,'rows'=>$rows,'more'=>$more,'cursor'=>$cursor,'resume'=>$resume?array_map('intval',$resume):null]);
} catch (JsonException $e) { stop(400); }
catch (Throwable $e) { stop(503); }
