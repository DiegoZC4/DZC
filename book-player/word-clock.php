<?php
declare(strict_types=1);

// The stored edition and its receipt stay immutable. Old readers get the same
// bytes; only a reader requesting wc=1 receives the compact representation.
function wordClockRequest(): bool {
    return ($_GET['wc'] ?? null)==='1' && !isset($_SERVER['HTTP_RANGE'])
        && in_array($_SERVER['REQUEST_METHOD'] ?? '', ['GET','HEAD'],true);
}

function compactChapter(string $json): string {
    // Parse only the numeric map. Preserve the exact HTML, identifiers, math,
    // annotations, and even the formatting of other fields.
    if (!preg_match('/"timings"\s*:\s*\[/', $json, $m, PREG_OFFSET_CAPTURE)) return $json;
    $start=$m[0][1];
    $pos=$start+strlen($m[0][0]);
    $first=$base=$prev=$last=null;
    $unit=0;
    $deltas=$jumps=[];
    while (preg_match('/\G\s*\[\s*(\d+)\s*,\s*(-?\d+)(?:\.0+)?\s*\]\s*,?/', $json, $pair, 0, $pos)) {
        $id=(int)$pair[1];
        $ms=(int)$pair[2];
        if ($first===null) {
            $first=$id;
            $last=$base=$ms;
            $prev=$id-1;
        }
        if ($ms<$last) return $json;
        // Inline endnotes can move from a chapter to the back of the book and back.
        if ($id<=$prev || $id-$prev>8) {
            $jumps[count($deltas)]=$id;
            $prev=$id-1;
        }
        while (++$prev<$id) $deltas[]=null;
        $deltas[]=$delta=$ms-$last;
        while ($delta) [$unit,$delta]=[$delta,$unit%$delta];
        $last=$ms;
        $pos+=strlen($pair[0]);
    }
    if (!preg_match('/\G\s*\]/',$json,$end,0,$pos)) return $json;
    if ($unit>1) foreach ($deltas as $i=>$dt) if ($dt!==null) $deltas[$i]=intdiv($dt,$unit);
    $map=[$first??0,$base??0,$unit?:1,$deltas];
    if ($jumps) $map[]=(object)$jumps;
    $clock=json_encode($map,JSON_THROW_ON_ERROR);
    return substr($json,0,$start).'"wordClock":'.$clock.substr($json,$pos+strlen($end[0]));
}

function serveWordClock(string $json): never {
    $body=compactChapter($json);
    $gzip=preg_match('/\bgzip\b/i',$_SERVER['HTTP_ACCEPT_ENCODING'] ?? '');
    if ($gzip) {
        $body=gzencode($body,4);
        header('Content-Encoding: gzip');
    }
    header('Vary: Accept-Encoding',false);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Content-Length: '.strlen($body));
    if ($_SERVER['REQUEST_METHOD']==='GET') echo $body;
    exit;
}

// Only existing public static chapter files are routed here. The two gated
// serials and the signed import vault instead call us AFTER their access checks.
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '')===__FILE__) {
    $uri=explode('?',$_SERVER['REQUEST_URI'] ?? '',2)[0];
    if (wordClockRequest() &&
        preg_match('~^/(?:galapagos|slaughterhouse-five|lawful|luminosity|radiance|ficciones)/data/(?:ch|ep|story)-[0-9]+-[a-f0-9]+\.json$~D',$uri)) {
        $path=rtrim($_SERVER['DOCUMENT_ROOT'],'/').$uri;
        if (realpath($path)===$path && is_file($path)) {
            header('Cache-Control: public, max-age=86400');
            serveWordClock(file_get_contents($path));
        }
    }
    http_response_code(404);
}
