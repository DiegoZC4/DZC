<?php
declare(strict_types=1);

// All payloads (including artwork, catalogues and range maps) live OUTSIDE public_html.
header('Cache-Control: private, no-store, max-age=0');
header('X-LiteSpeed-Cache-Control: no-cache');
header('Vary: Cookie');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow, noarchive');
header('Cross-Origin-Resource-Policy: same-origin');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: SAMEORIGIN');
header("Content-Security-Policy: default-src 'self'; frame-ancestors 'self'; img-src 'self' data:; media-src 'self' blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; base-uri 'none'");
function reject(int $code): never {
    http_response_code($code);
    exit;
}
function deliver(string $file, string $type, bool $audio=false): never {
    if (!is_file($file)) reject(404);
    $handle=fopen($file,'rb');
    if (!$handle) reject(503);
    $size=fstat($handle)['size'];
    $first=0;
    $last=$size-1;
    if ($audio) {
        header('Accept-Ranges: bytes');
        if (isset($_SERVER['HTTP_RANGE']) && $_SERVER['REQUEST_METHOD']==='GET') {
            $range=$_SERVER['HTTP_RANGE'];
            if (!preg_match('/^bytes=(\d*)-(\d*)$/D',$range,$m) || $range==='bytes=-') {
                header("Content-Range: bytes */$size");
                reject(416);
            }
            if ($m[1]==='') $first=max(0,$size-(int)$m[2]);
            else {
                $first=(int)$m[1];
                if ($m[2]!=='') $last=min($last,(int)$m[2]);
            }
            if ($first>$last) {
                header("Content-Range: bytes */$size");
                reject(416);
            }
            http_response_code(206);
            header("Content-Range: bytes $first-$last/$size");
        }
    }
    header('Content-Type: '.$type);
    if (str_ends_with($file,'.gz')) header('Content-Encoding: gzip');
    $left=$last+1-$first;
    header('Content-Length: '.$left);
    if ($_SERVER['REQUEST_METHOD']==='HEAD') exit;
    if (fseek($handle,$first)!==0) reject(503);
    while ($left>0 && !connection_aborted()) {
        $block=fread($handle,min($left,65536));
        if ($block===false || $block==='') break;
        echo $block;
        $left-=strlen($block);
        if ($audio) flush();
    }
    exit;
}
try {
    if (!in_array($_SERVER['REQUEST_METHOD'], ['GET','HEAD'],true)) reject(405);
    $root=rtrim($_SERVER['DOCUMENT_ROOT'],'/');
    $vault=dirname($root).'/.audiobooks';
    $uri=explode('?',$_SERVER['REQUEST_URI'],2)[0];
    require_once __DIR__.'/published.php';
    publishedEdition($root,$vault,$uri);

    // The original staging catalogue and any unpublished imports stay owner-only.
    $account=dirname($root).'/.site-account';
    require_once $account.'/app/runtime.php';
    $owner=\DiegoZC\readSession(\DiegoZC\settings($account))['owner'] ?? null;
    if (!is_string($owner) || !preg_match('/^[a-f0-9]{64}$/D',$owner)) reject(401);
    require_once $root.'/sequences-audio-stats-auth.php';
    $db=new PDO('sqlite:'.dirname($root).'/sequences-audio-stats/metrics-v3.sqlite',null,null,
                class_exists(\Pdo\Sqlite::class)
                ? [\Pdo\Sqlite::ATTR_OPEN_FLAGS => \Pdo\Sqlite::OPEN_READONLY]
                : [PDO::SQLITE_ATTR_OPEN_FLAGS => PDO::SQLITE_OPEN_READONLY]);
    $allowed=audioDashboardOwner($db);
    $db=null; // Never hold the metrics DB or login session open while streaming.
    if (!$allowed || !hash_equals($allowed,$owner)) reject(403);
    $json='application/json; charset=utf-8';
    if ($uri==='/audiobooks/personal/shelf.json') deliver($vault.'/shelf.json',$json);
    if (!preg_match('~^/audiobooks/personal/(lib-[a-f0-9]{12})/([a-z0-9.-]*)$~D',$uri,$m)) reject(404);
    [, $slug, $name]=$m;
    $text="$vault/text/$slug/";
    $media="$vault/media/$slug/";
    if (!is_file($text.'book.json')) reject(404);
    if ($name==='') deliver($text.'index.html','text/html; charset=utf-8');
    if ($name==='sw.js') deliver(__DIR__.'/offline.js','application/javascript; charset=utf-8');
    if ($name==='book.json') deliver($text.$name,$json);
    if ($name==='ranges.json') deliver($media.$name,$json);
    if (preg_match('/^(?:search|part-[1-9][0-9]{0,5})\.json$/D',$name)) deliver($text.$name.'.gz',$json);
    if (preg_match('/^audio-[a-f0-9]{16}\.webm$/D',$name)) deliver($media.$name,'audio/webm',true);
    reject(404);
} catch (Throwable $e) {
    reject(503);
}
