/* Only these chart preferences travel between rehearsal readers. */
(function(root){
'use strict';
const type='solstice-reader-layouts',v=1,maxSongs=128,maxText=65536;
// Field order is part of the v1 QR format. JSON uses the named settings.
const ranges={leadChordSize:[16,10,40],leadLyricSize:[13,10,40],leadBeatSpacing:[100,1,300],singerSize:[20,14,52],tabSize:[15,10,32]};
const flags={leadCompact:false,leadChordLyrics:false,leadNumbers:true,lyricChords:true,leadLyrics:true,lyricHarmony:true,leadInstruments:false,tabFingers:true};
// Bit zero stays reserved so old tablets' other v1 switches never move.
const nums=Object.keys(ranges),bits=Object.keys(flags),keys=[...nums,...bits.filter(k=>k!=='leadCompact')];
const defaults=Object.fromEntries(keys.map(k=>[k,ranges[k]?.[0]??flags[k]]));
// In v1 exports an omitted instrument-table flag means on, even on a new tablet.
const wireDefaults={...defaults,leadInstruments:true};
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const valid=(k,x)=>Object.hasOwn(ranges,k)?Number.isInteger(x)&&x>=ranges[k][1]&&x<=ranges[k][2]:Object.hasOwn(flags,k)&&typeof x==='boolean';
const slug=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)&&!Object.hasOwn(Object.prototype,id);
const fail=message=>{throw Error(message);};
const different=(settings,base)=>Object.fromEntries(keys.filter(k=>settings[k]!==base[k]).map(k=>[k,settings[k]]));
function effective(prefs,id){
 const overrides=prefs.songs?.[id]?.layout;
 return Object.fromEntries(keys.map(k=>[k,valid(k,overrides?.[k])?overrides[k]:valid(k,prefs[k])?prefs[k]:defaults[k]]));
}
function fingerprint(settings){
 return [...nums.map(k=>settings[k]),bits.reduce((n,k,i)=>n+(Number(k!=='leadCompact'&&settings[k])<<i),0)].join('.');
}
function capture(prefs,ids){
 const groups=new Map();
 for(const id of ids){
  const settings=effective(prefs,id),key=fingerprint(settings);
  if(!groups.has(key))groups.set(key,{songs:[],settings:different(settings,wireDefaults)});
  groups.get(key).songs.push(id);
 }
 return {type,v,groups:[...groups.values()]};
}
function validate(data){
 if(!obj(data)||data.type!==type||data.v!==v)fail('Not a supported Solstice chart layout export.');
 if(!Array.isArray(data.groups)||!data.groups.length||data.groups.length>maxSongs)fail('Invalid number of chart layouts.');
 const seen=new Set();
 const groups=data.groups.map(g=>{
  if(!obj(g)||!Array.isArray(g.songs)||!g.songs.length||g.songs.length+seen.size>maxSongs||!obj(g.settings))fail('Invalid song layout group.');
  for(const [k,value] of Object.entries(g.settings))if(!valid(k,value))fail('Unknown or invalid chart setting.');
  for(const id of g.songs){
   if(!slug(id)||seen.has(id))fail('Invalid or duplicate song in layout export.');
   seen.add(id);
  }
  const settings={...g.settings};delete settings.leadCompact;
  return {songs:[...g.songs],settings};
 });
 return {type,v,groups};
}
function fromJSON(text){
 if(typeof text!=='string'||text.length>maxText)fail('Layout JSON is too large.');
 let data;try{data=JSON.parse(text);}catch{fail('Paste a complete chart layout JSON export.');}
 return validate(data);
}
function toToken(data){
 return [v,...data.groups.map(g=>fingerprint({...wireDefaults,...g.settings})+'!'+g.songs.join(','))].join('~');
}
function fromToken(token){
 if(!token||token.length>maxText)fail('Invalid layout link.');
 const [version,...rows]=token.split('~');
 if(version!=='1'||rows.length>maxSongs)fail('Unsupported layout link.');
 const groups=rows.map(row=>{
  const [code,ids,...extra]=row.split('!'),values=code.split('.');
  if(!ids||extra.length||values.length!==nums.length+1||values.some(n=>!/^\d{1,3}$/.test(n)))fail('Invalid layout link.');
  const mask=Number(values.pop());if(mask>=2**bits.length)fail('Invalid layout switches.');
  const settings=Object.fromEntries([...nums.map((k,i)=>[k,Number(values[i])]),...bits.map((k,i)=>[k,!!(mask&(1<<i))])]);
  return {songs:ids.split(','),settings:different(settings,wireDefaults)};
 });
 return validate({type,v,groups});
}
function plan(prefs,data,ids){
 const base=effective(prefs),known=new Set(ids),songs={...prefs.songs},changed=[],matched=[];
 let skipped=0;
 for(const group of data.groups){
  const settings={...wireDefaults,...group.settings};
  for(const id of group.songs){
   if(!known.has(id)){skipped++;continue;}
   matched.push(id);
   if(!Object.keys(different(settings,effective(prefs,id))).length)continue;
   const layout={...songs[id]?.layout};
   for(const k of keys){if(settings[k]===base[k])delete layout[k];else layout[k]=settings[k];}
   songs[id]={...songs[id],layout};changed.push(id);
  }
 }
 return {prefs:{...prefs,songs},changed,matched,skipped};
}
function link(href,song,data){
 const u=new URL(href);u.search='?reader=1&view=lead';u.hash='layouts='+toToken(data)+(slug(song)?'&song='+song:'');return u.href;
}
const api={capture,fromJSON,toToken,fromToken,plan,link};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!root)return;
root.MeleteReaderLayouts={...api,bind};
function bind({$,ids,active,read,commit}){
 const dialog=$('layoutDialog'),send=$('layoutSend'),receive=$('layoutReceive'),qr=$('layoutQR'),hint=$('layoutHint');
 const text=$('layoutJSON'),apply=$('layoutApply'),review=$('layoutReview'),fallback=$('layoutManualCopy');
 let pending=null,candidate=null,exported=null,undo=null;
 const count=(n,word)=>n+' '+word+(n===1?'':'s');
 function show(){
  const parent=document.fullscreenElement||document.body;if(dialog.parentNode!==parent)parent.append(dialog);
  if(!dialog.open)dialog.showModal();
 }
 function showExport(message=''){
  candidate=null;receive.hidden=true;send.hidden=false;fallback.hidden=true;hint.textContent=message;$('layoutUndo').hidden=!undo;
  exported=capture(read(),ids());$('layoutCount').textContent=count(ids().length,'song');
  qr.hidden=true;
  if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
   if(!message)hint.textContent='For QR sharing, open the player on a tablet-accessible address. JSON also works here.';
  }else{
   const value=exported;root.SolsticeBook.feature('qr').then(()=>{
    if(exported===value&&!send.hidden){root.DevhubQRCode.drawCanvas(qr,link(location.href,active(),value),{size:640,level:'M'});qr.hidden=false;}
   }).catch(()=>{if(!message&&exported===value)hint.textContent='QR unavailable. Use Copy JSON instead.';});
  }
  show();
 }
 function preview(data,error){
  candidate=data;apply.disabled=true;
  if(!data){review.textContent=error||'';return;}
  const {changed,matched,skipped}=plan(read(),data,ids());
  review.textContent=matched.length?(changed.length?count(changed.length,'song layout')+' will change on this tablet.':'These song layouts already match.'):'No matching songs on this tablet.';
  if(skipped)review.textContent+=' '+count(skipped,'unavailable song')+' skipped.';
  apply.disabled=!changed.length;
 }
 function showImport(data,error,manual){
  receive.hidden=false;send.hidden=true;fallback.hidden=true;text.value='';
  $('layoutJSONLabel').hidden=!manual;preview(data,error);show();if(manual)text.focus();
 }
 $('layoutOpen').onclick=()=>showExport();
 $('layoutClose').onclick=$('layoutCancel').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{undo=null;});
 $('layoutPaste').onclick=()=>showImport(null,'',true);
 text.oninput=()=>{try{preview(text.value.trim()?fromJSON(text.value):null);}catch(e){preview(null,e.message);}};
 $('layoutCopy').onclick=async()=>{
  const json=JSON.stringify(exported);
  try{await navigator.clipboard.writeText(json);hint.textContent='Layout JSON copied.';}
  catch{fallback.hidden=false;fallback.value=json;fallback.focus();fallback.select();hint.textContent='Copy the selected JSON.';}
 };
 apply.onclick=()=>{
  if(!candidate)return;
  try{
   const result=plan(read(),candidate,ids());
   if(!result.changed.length){preview(candidate);return;}
   const previous=capture(read(),result.changed);
   commit(result);undo=previous;showExport('Applied '+count(result.changed.length,'song layout')+'.');
  }catch{review.textContent='Could not save the layouts on this tablet.';}
 };
 $('layoutUndo').onclick=()=>{
  if(!undo)return;
  try{commit(plan(read(),undo,ids()));undo=null;showExport('Previous layouts restored.');}
  catch{hint.textContent='Could not restore the previous layouts.';}
 };
 function consume(){
  if(!location.hash.startsWith('#layouts='))return;
  const u=new URL(location.href),p=new URLSearchParams(u.hash.slice(1));
  try{pending={data:fromToken(p.get('layouts'))};}catch(e){pending={error:e.message};}
  u.hash=active()||(slug(p.get('song'))?p.get('song'):'');history.replaceState(history.state,'',u);
  if(active())ready();
 }
 function ready(){if(pending){const {data,error}=pending;pending=null;showImport(data,error,!data);}}
 window.addEventListener('hashchange',consume);consume();
 return {ready};
}
})(typeof window==='undefined'?null:window);
