<?php
declare(strict_types=1);
// Only these three build products can be served, never a path from the request.
$base = ($songbookReviewDir ?? __DIR__) . '/solstice-songbook.html';
if (!in_array($_SERVER['REQUEST_METHOD'], ['GET','HEAD'], true)) {
    header('Allow: GET, HEAD'); http_response_code(405); return;
}
$quality = [];
foreach (explode(',', strtolower($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '')) as $item) {
    if (preg_match('/^\s*(br|gzip|identity|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/D', $item, $m))
        $quality[$m[1]] = isset($m[2]) ? (float)$m[2] : 1.0;
}
header('Vary: Accept-Encoding');
header('Cache-Control: no-cache, no-transform');
$best = 0; $file = null; $encoding = null;
foreach (['br'=>'.br','gzip'=>'.gz','identity'=>''] as $name=>$ext) {
    $q = $quality[$name] ?? ($name==='identity' ? (($quality['*'] ?? 1.0)===0.0 ? 0.0 : 1.0) : ($quality['*'] ?? 0.0));
    if ($q > $best && is_file($base.$ext)) { $best=$q; $file=$base.$ext; $encoding=$name; }
}
if ($file===null) { http_response_code(is_file($base)?406:404); return; }
header('Content-Type: text/html; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Songbook-Delivery: '.hash_file('sha256', __FILE__));
if ($encoding!=='identity') header('Content-Encoding: '.$encoding);
header('Content-Length: '.filesize($file));
if ($_SERVER['REQUEST_METHOD']==='GET') readfile($file);
