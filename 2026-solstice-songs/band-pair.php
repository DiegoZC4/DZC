<?php
declare(strict_types=1);
// Ephemeral WebRTC introductions only. No measure, transport, media or account API.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Band-Pair-Build: '.hash_file('sha256', __FILE__));
function reply(int $code, array $value): never {
    http_response_code($code); echo json_encode($value, JSON_THROW_ON_ERROR); exit;
}
function fail(int $code, string $message): never { reply($code, ['error'=>$message]); }
function token(array $r, string $key, int $length=48): string {
    $v=$r[$key]??null;
    if (!is_string($v)||strlen($v)!==$length||!ctype_xdigit($v)) fail(400,'Invalid pairing request.');
    return $v;
}
function signalBody(array $r, string $type): array {
    $s=$r['signal']??null;
    if (!is_array($s)||($s['p']??null)!=='solstice-bars-v1'||($s['type']??null)!==$type) fail(400,'Invalid description.');
    $id=token($s,'id',24); $text=$s['sdp']??null;
    if (!is_string($text)||strlen($text)>16000||preg_match_all('/^m=/m',$text)!==1||
        !preg_match('/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m',$text)||
        !str_contains($text,'a=fingerprint:sha-256 ')||!str_contains($text,'a=sctp-port:')) fail(400,'Data channels only.');
    preg_match_all('/^a=candidate:[^\r\n]+/m',$text,$candidates);
    if (!$candidates[0]) fail(400,'No direct local network candidate.');
    foreach ($candidates[0] as $line) if (!preg_match('/ typ host(?: |$)/',$line)) fail(400,'Local candidates only.');
    return ['p'=>'solstice-bars-v1','id'=>$id,'type'=>$type,'sdp'=>$text];
}
if ($_SERVER['REQUEST_METHOD']==='GET') reply(200,['version'=>1]);
if ($_SERVER['REQUEST_METHOD']!=='POST') fail(405,'POST required.');
if (($_SERVER['HTTP_SEC_FETCH_SITE']??'')==='cross-site') fail(403,'Use the band player.');
if (strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json') fail(415,'JSON required.');
$bytes=file_get_contents('php://input',false,null,0,20001);
if ($bytes===false||strlen($bytes)>20000) fail(413,'Pairing request too large.');
$r=json_decode($bytes,true);
if (!is_array($r)) fail(400,'Invalid JSON.');
$op=$r['op']??'';
if (!in_array($op,['open','close','join','poll','offer','read','answer','done'],true)) fail(400,'Pairing operations only.');
$host=in_array($op,['open','close','poll','offer','done'],true);
if ($host) { $secret=token($r,'host'); $room=substr(hash('sha256',$secret),0,32); }
else $room=token($r,'room',32);
if ($op==='open'||$op==='join') $join=hash('sha256',token($r,'join'));
if (in_array($op,['join','read','answer'],true)) $guest=substr(hash('sha256',token($r,'guest')),0,24);
if ($op==='offer'||$op==='done') $guest=token($r,'peer',24);
if ($op==='offer'||$op==='answer') $signal=signalBody($r,$op);

$dir=sys_get_temp_dir().'/solstice-band-pair-'.substr(hash('sha256',__FILE__),0,16);
if ((!is_dir($dir)&&!@mkdir($dir,0700)&&!is_dir($dir))||is_link($dir)) fail(503,'Pairing storage unavailable.');
$lock=fopen($dir.'/room.lock','c');
if (!$lock||!flock($lock,LOCK_EX)) fail(503,'Pairing busy.');
$path=$dir.'/'.$room.'.json'; $now=time(); $rooms=glob($dir.'/*.json')?:[]; $count=0; $from=0;
$ip=hash('sha256',$_SERVER['REMOTE_ADDR']??'');
foreach ($rooms as $file) {
    if (filemtime($file)<=$now) {unlink($file);continue;}
    $count++;
    if ($op==='open'&&!is_file($path)&&((json_decode(file_get_contents($file),true)['owner']??'')===$ip)) $from++;
}
$state=is_file($path)?json_decode(file_get_contents($path),true):null;
if ($op==='open') {
    if (!$state&&($count>=48||$from>=6)) fail(429,'Too many open rooms. Try again after four minutes.');
    if ($state&&!hash_equals($state['join'],$join)) fail(403,'Invalid room key.');
    $state??=['join'=>$join,'owner'=>$ip,'peers'=>[]];
    $state['expires']=$now+240;
} elseif (!$state||$state['expires']<=$now) fail(410,'Pairing closed. Ask the leader to reopen pairing.');
$out=['ok'=>true];$dirty=false;
switch ($op) {
case 'open': $out=['room'=>$room,'seconds'=>240];$dirty=true;break;
case 'close': unlink($path);break;
case 'join':
    if (!hash_equals($state['join'],$join)) fail(403,'Invalid invitation.');
    if (!isset($state['peers'][$guest])&&count($state['peers'])>=12) fail(429,'Room is full.');
    $state['peers'][$guest]??=['offer'=>null,'answer'=>null];$dirty=true;break;
case 'poll':
    $out=['waiting'=>[],'answers'=>[]];
    foreach ($state['peers'] as $g=>$slot) {
        if (!$slot['offer']) $out['waiting'][]=$g;
        if ($slot['answer']) $out['answers'][]=['peer'=>$g,'signal'=>$slot['answer']];
    }
    break;
case 'done': unset($state['peers'][$guest]);$dirty=true;break;
default:
    if (!isset($state['peers'][$guest])) fail(404,'Tablet is not waiting in this room.');
    $slot=&$state['peers'][$guest];
    if ($op==='read') {$out=['offer'=>$slot['offer']];break;}
    if ($op==='answer'&&($slot['offer']['id']??null)!==$signal['id']) fail(409,'Reply does not match the invitation.');
    if ($slot[$op]!==null&&$slot[$op]!==$signal) fail(409,'Pairing already in progress.');
    $slot[$op]=$signal;$dirty=true;
}
if ($dirty) {
    $stage=$dir.'/write.tmp';
    if (file_put_contents($stage,json_encode($state,JSON_THROW_ON_ERROR))===false||
        !chmod($stage,0600)||!touch($stage,$state['expires'])||!rename($stage,$path)) fail(503,'Could not save pairing.');
}
flock($lock,LOCK_UN);fclose($lock);reply(200,$out);
