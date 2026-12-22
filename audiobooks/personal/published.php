<?php
declare(strict_types=1);
require_once __DIR__.'/volumes.php';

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
    $volume=collectionVolume($slug);
    if ($volume) {
        if (is_file($dir.'/'.$slug.'.json')) reject(409);
        $slug=DOSTOYEVSKY_COLLECTION;
    }
    $manifest=$dir.'/'.$slug.'.json';
    if (!is_file($manifest)) {
        if ($volume) reject(404);
        return;
    }
    if ($name==='sw.js') deliver(__DIR__.'/offline.js','application/javascript; charset=utf-8');
    if ($name==='cover.webp') {
        header('Cache-Control: public, max-age=86400');
        deliver($dir.'/'.$slug.'.webp','image/webp');
    }
    $index=json_decode(file_get_contents($manifest),true,8,JSON_THROW_ON_ERROR);
    if ($volume) {
        if (($index['book.json'][1]??null)!==DOSTOYEVSKY_MANIFEST) reject(404);
        if (preg_match('/^part-([0-9]+)\.json$/D',$name,$part) &&
            ((int)$part[1]<=$volume[1] || (int)$part[1]>$volume[2])) reject(404);
    }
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
    if ($volume && in_array($name, ['', 'book.json', 'search.json'], true)) {
        $source=$text.'book.json';
        if (realpath($source)!==$source || hash_file('sha256',$source)!==DOSTOYEVSKY_MANIFEST) reject(404);
        $book=volumeManifest(json_decode(file_get_contents($source),true,16,JSON_THROW_ON_ERROR),$volume);
        if ($name==='search.json') {
            $groups=json_decode(gzdecode(file_get_contents($file)),true,8,JSON_THROW_ON_ERROR);
            $groups=array_slice($groups,$volume[1],count($book['weeks']));
            foreach ($book['weeks'] as $i=>$week) {
                $heading=$week['chapters'][0];
                $groups[$i][0]=[$heading['id'],$heading['label']];
            }
            header('Content-Type: application/json; charset=utf-8');
            header('Content-Encoding: gzip');
            echo gzencode(json_encode($groups,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),3);
        } elseif ($name==='book.json') {
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode($book,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
        } else {
            header('Content-Type: text/html; charset=utf-8');
            echo strtr(file_get_contents($file),[
                DOSTOYEVSKY_COLLECTION=>$volume[0],
                'The Fyodor Dostoyevsky Complete Collection'=>htmlspecialchars($book['title'],ENT_QUOTES),
                'Fyodor Dostoyevsky'=>$book['authors'],
                '45 min ahead'=>'60 min ahead','15 min behind'=>'30 min behind',
                '/book-player/window-8e944ea236ddc6b6.js'=>'/book-player/window-ffc9a811427eb197.js',
                '/book-player/window-0ab3750cf10de8d4.js'=>'/book-player/window-ffc9a811427eb197.js',
                '/book-player/continuous-77567036cc072e6a.js'=>'/book-player/continuous-2a7b830b3f90b393.js'
            ]);
        }
        exit;
    }
    // Signed sources stay intact. Upgrade the older immutable script pins
    // after checking the edition; older clients still receive legacy JSON.
    $clock=$root.'/book-player/word-clock.php';
    if (($name==='' || str_starts_with($name,'part-')) && is_file($clock)) {
        if ($name==='') {
            header('Content-Type: text/html; charset=utf-8');
            $html=strtr(file_get_contents($file),[
                '45 min ahead'=>'60 min ahead','15 min behind'=>'30 min behind',
                '/book-player/window-c19a0075426c4546.js'=>'/book-player/window-652ee7f87700fb91.js',
                '/book-player/window-ccf452dc640031ce.js'=>'/book-player/window-652ee7f87700fb91.js',
                '/book-player/continuous-333f0c8eae9bb763.js'=>'/book-player/continuous-67c638648441be72.js',
                '/book-player/continuous-61e2f9fb20845d70.js'=>'/book-player/continuous-67c638648441be72.js',
                '/book-player/window-49f31b5cf0a00211.js'=>'/book-player/window-652ee7f87700fb91.js',
                '/book-player/continuous-77567036cc072e6a.js'=>'/book-player/continuous-67c638648441be72.js',
                '/book-player/window-0ab3750cf10de8d4.js'=>'/book-player/window-652ee7f87700fb91.js'
            ]);
            if ($slug==='lib-fe0fb605f3cb' && ($index['book.json'][1]??null)==='6f531951d688f25c0ddef205af7867664d354b1737bdc6c1c6a8a5f6adce6113') {
                $html=str_replace('</body>', '  <script src="/book-player/reader-notes-735090941660a0e3.js" defer></script>'."\n</body>", $html);
            }
            echo $html;
            exit;
        }
        require_once $clock;
        if (wordClockRequest()) serveWordClock(gzdecode(file_get_contents($file)));
    }
    deliver($file,$name===''?'text/html; charset=utf-8':'application/json; charset=utf-8');
}
