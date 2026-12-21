<?php
declare(strict_types=1);

// This is a release snapshot, NOT a directory listing of incoming books.
// Only the publisher writes the manifests outside public_html.
function publishedEdition(string $root, string $vault, string $uri): void {
    $dir=dirname($root).'/.listening-editions/current';
    if ($uri==='/audiobooks/personal/published.json') {
        if (!is_file($dir.'/published.json.gz')) reject(404);
        header('Cache-Control: public, max-age=300, must-revalidate');
        deliver($dir.'/published.json.gz','application/json; charset=utf-8');
    }
    if (!preg_match('~^/audiobooks/personal/(lib-[a-f0-9]{12})/([a-z0-9.-]*)$~D',$uri,$m)) return;
    [, $slug, $name]=$m;
    $manifest=$dir.'/'.$slug.'.json';
    if (!is_file($manifest)) return;
    if ($name==='sw.js') deliver(__DIR__.'/offline.js','application/javascript; charset=utf-8');
    if ($name==='cover.webp') {
        header('Cache-Control: public, max-age=86400');
        deliver($dir.'/'.$slug.'.webp','image/webp');
    }
    $index=json_decode(file_get_contents($manifest),true,8,JSON_THROW_ON_ERROR);
    if (!isset($index[$name])) reject(404);
    [$size,$sha]=$index[$name];
    $audio=preg_match('/^audio-[a-f0-9]{16}\.webm$/D',$name)===1;
    $vault=realpath($vault);
    if (!$vault) reject(404);
    $text="$vault/text/$slug/";
    $media="$vault/media/$slug/";
    if ($name==='') $file=$text.'index.html';
    elseif ($name==='book.json') $file=$text.$name;
    elseif ($name==='ranges.json' || $audio) $file=$media.$name;
    elseif (preg_match('/^(?:search|part-[1-9][0-9]{0,5})\.json$/D',$name)) $file=$text.$name.'.gz';
    else reject(404);
    if (realpath($file)!==$file || !is_file($file) || filesize($file)!==$size) reject(404);
    // Audio was hash-verified on publication and already has a content address.
    // A range request must not reread a multi-gigabyte track.
    if ($audio) {
        if ($name!=='audio-'.substr($sha,0,16).'.webm') reject(404);
        deliver($file,'audio/webm',true);
    }
    if (!hash_equals($sha,hash_file('sha256',$file))) reject(404);
    // Signed sources stay intact. Upgrade the older immutable script pins
    // after checking the edition; older clients still receive legacy JSON.
    $clock=$root.'/book-player/word-clock.php';
    if (($name==='' || str_starts_with($name,'part-')) && is_file($clock)) {
        if ($name==='') {
            header('Content-Type: text/html; charset=utf-8');
            echo strtr(file_get_contents($file),[
                '/book-player/window-ccf452dc640031ce.js'=>'/book-player/window-c19a0075426c4546.js',
                '/book-player/continuous-333f0c8eae9bb763.js'=>'/book-player/continuous-67c638648441be72.js',
                '/book-player/continuous-61e2f9fb20845d70.js'=>'/book-player/continuous-67c638648441be72.js',
                '/book-player/window-49f31b5cf0a00211.js'=>'/book-player/window-c19a0075426c4546.js',
                '/book-player/continuous-77567036cc072e6a.js'=>'/book-player/continuous-67c638648441be72.js',
                '/book-player/window-0ab3750cf10de8d4.js'=>'/book-player/window-c19a0075426c4546.js'
            ]);
            exit;
        }
        require_once $clock;
        if (wordClockRequest()) serveWordClock(gzdecode(file_get_contents($file)));
    }
    deliver($file,$name===''?'text/html; charset=utf-8':'application/json; charset=utf-8');
}
