<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
function reply(array $v,int $code=200):never {
    http_response_code($code);
    echo json_encode($v,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function db():PDO {
    $path=getenv('BLOW_DB') ?: dirname(__DIR__,3).'/transcript-data/blow-148e015b850cc0fc.sqlite3';
    if(!is_file($path)) throw new RuntimeException();
    $flags=class_exists('Pdo\\Sqlite')?Pdo\Sqlite::ATTR_OPEN_FLAGS:PDO::SQLITE_ATTR_OPEN_FLAGS;
    $read=class_exists('Pdo\\Sqlite')?Pdo\Sqlite::OPEN_READONLY:PDO::SQLITE_OPEN_READONLY;
    $db=new PDO('sqlite:'.$path,null,null,[$flags=>$read,PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA query_only=ON');
    return $db;
}
function arg(string $name):string {
    $v=$_GET[$name]??'';
    if(!is_string($v)||strlen($v)>420||!preg_match('//u',$v))reply(['error'=>'Invalid search.'],400);
    return trim($v);
}
function cue_offset(string $table,int $byte):array {
    $left=0;$right=intdiv(strlen($table),8);
    while($right-$left>1){
        $m=intdiv($left+$right,2);
        if(unpack('V',$table,8*$m)[1]<=$byte)$left=$m;
        else $right=$m;
    }
    return [$left,unpack('V',$table,8*$left+4)[1]];
}
function anchor(array $doc,int $ms,string $extra=''):array {
    $id=$doc['source'];
    if(!$doc['ch'])return ['ms'=>$ms,'url'=>'https://www.youtube.com/watch?v='.$id.'&t='.intdiv($ms,1000).'s'];
    $url='/audiobooks/?book='.$id.'#ch='.$doc['ch'];
    if($doc['mode']==='Text only')return ['ms'=>null,'url'=>$url.'&q='.$extra];
    $time=sprintf('%d:%02d:%02d.%03d',intdiv($ms,3600000),intdiv($ms,60000)%60,intdiv($ms,1000)%60,$ms%1000);
    return ['ms'=>$ms,'url'=>$url.'&t='.$time,'speaker'=>$extra];
}
function result(array $row,int $offset,bool $many):array {
    $body=$row['matched']??'';
    $extra=json_decode($row['extras'],true);
    $hits=substr_count($body,"\x01");
    $main=anchor($row,(int)$row['stamp'],$row['mode']==='Text only'?$extra[0]:'');
    $found=[];
    $p=0;$i=0;$limit=$many?10:2;
    while(count($found)<$limit && ($s=strpos($body,"\x01",$p))!==false){
        $end=strpos($body,"\x02",$s+1);
        $p=$end+1;
        $byte=$s-2*$i;
        if($i++<$offset)continue;
        [$n,$ms]=cue_offset($row['offsets'],$byte);
        $left=str_replace(["\x01","\x02"],'',substr($body,max(0,$s-350),min(350,$s)));
        $right=str_replace(["\x01","\x02"],'',substr($body,$p,380));
        $left=mb_substr(mb_convert_encoding($left,'UTF-8','UTF-8'),-68);
        $right=mb_substr(mb_convert_encoding($right,'UTF-8','UTF-8'),0,95);
        $at=anchor($row,$ms,$extra[$n]??'');
        $at['elapsed']=$ms-(int)$row['stamp'];
        $at['snippet']=[($s>strlen($left)+2?'…':'').$left,substr($body,$s+1,$end-$s-1),$right.($p+strlen($right)<strlen($body)-2?'…':'')];
        $found[]=$at;
    }
    unset($row['source'],$row['stamp'],$row['offsets'],$row['matched'],$row['extras']);
    return $row+['hits'=>$hits,'found'=>$found,'url'=>$main['url']];
}
try {
    if(($_SERVER['REQUEST_METHOD']??'GET')!=='GET')reply(['error'=>'Use GET.'],405);
    $db=db();
    $q=arg('q');$kind=arg('source');$one=arg('item');$page=arg('page')?:'0';
    $allowed=['talk','clip','channel','braid','witness','order','games','videos','text',''];
    if(!in_array($kind,$allowed,true)||!preg_match('/^\d{1,4}$/D',$page)||($one&&!preg_match('/^[\w-]{2,26}$/D',$one)))reply(['error'=>'Invalid filter.'],400);
    $page=(int)$page;
    $where=[];$args=[];
    if($one!==''){$where[]='d.uid=?';$args[]=$one;}
    if($kind==='text')$where[]="d.mode='Text only'";
    elseif($kind==='games')$where[]='d.ch>0';
    elseif($kind==='videos')$where[]='d.ch=0';
    elseif($kind!==''){$where[]='d.kind=?';$args[]=$kind;}
    $num=arg('chapter');
    if($num!==''){
        if(!in_array($kind,['order','braid','witness'],true)||!preg_match('/^[1-9]\d?$/D',$num))reply(['error'=>'Invalid chapter.'],400);
        $where[]='d.ch=?';$args[]=(int)$num;
    }
    $from='docs d';
    $order='d.id';
    $columns='d.uid,d.kind,d.title,d.credit,d.ch,d.stamp,d.seconds,d.year,d.source,d.mode,d.extras';
    if($q!==''){
        if(!preg_match('/[\p{L}\p{N}]/u',$q)||mb_strlen($q)>100)reply(['error'=>'Enter a word or phrase of up to 100 characters.'],400);
        $where[]='ft MATCH ?';
        $args[]='"'.str_replace('"','""',$q).'"';
        $from='ft JOIN docs d ON d.id=ft.rowid';
        $columns.=',highlight(ft,2,char(1),char(2)) AS matched,d.offsets';
        $order='bm25(ft,2.0,0.45,1.0),d.id';
    }
    $from.=$where?' WHERE '.implode(' AND ',$where):'';
    $statement=$db->prepare("SELECT count(*) FROM $from");
    $statement->execute($args);
    $total=(int)$statement->fetchColumn();
    $size=$one?1:($q===''?24:12);
    $skip=$one?0:$page*$size;
    $query=$db->prepare("SELECT $columns FROM $from ORDER BY $order LIMIT $size OFFSET $skip");
    $query->execute($args);
    $items=[];
    while($row=$query->fetch())$items[]=result($row,$one?$page*10:0,(bool)$one);
    $counts=$db->query('SELECT * FROM summary ORDER BY kind')->fetchAll();
    $chapters=[];
    if(in_array($kind,['order','braid','witness'],true)){
        $toc=$db->prepare("SELECT ch,min(id),credit,title FROM docs WHERE kind=? AND mode!='Text only' GROUP BY ch ORDER BY ch");
        $toc->execute([$kind]);
        foreach($toc as $part)$chapters[]=$kind==='witness'?$part['title']:explode(' · ',$part['credit'],2)[1]??$part['title'];
    }
    reply(compact('items','total','counts','size','page','chapters'));
} catch(Throwable $e) {
    reply(['error'=>'The index is temporarily unavailable. Try again shortly.'],503);
}
