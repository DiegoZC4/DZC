/* A shared link introduces tablets. No chart position goes to the pairing service. */
(function(root){'use strict';
const $=id=>document.getElementById(id),secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
async function post(op,fields){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),6000);
 try{
  const r=await fetch('band-pair.php',{method:'POST',cache:'no-store',signal:c.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({op,...fields})});
  if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Room pairing service is unavailable.');
  const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'Pairing unavailable.'),{status:r.status});return data;
 }finally{clearTimeout(timer);}
}
function bindChartGestures({panes,enabled,point,verse}){
 let drag=null,block=null;
 const paneOf=t=>panes.find(p=>p.contains(t));
 const selected=()=>document.getSelection()?.isCollapsed===false;
 const ui='a,input,select,textarea,summary,.lead-entrance,.lead-pass-grid,[data-route]';
 function cancel(){if(drag){block={pane:drag.pane,until:performance.now()+600};drag=null;}}
 function track(e){
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))>10)drag.moved=true;
  if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx))drag.cancelled=true;
  return {dx,dy};
 }
 document.addEventListener('pointerdown',e=>{
  if(drag&&drag.id!==e.pointerId){drag.cancelled=true;return;}
  block=null;
  if(!enabled()||!e.isPrimary||!['touch','pen'].includes(e.pointerType)||e.button!==0||e.target.closest(ui))return;
  const pane=paneOf(e.target);if(!pane||e.clientX<20||e.clientX>innerWidth-20)return;
  drag={pane,id:e.pointerId,x:e.clientX,y:e.clientY};
 },true);
 document.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)track(e);},true);
 document.addEventListener('pointerup',e=>{
  if(drag?.id!==e.pointerId)return;
  const {dx,dy}=track(e),d=drag;
  if(d.cancelled||d.moved)cancel();else drag=null;
  if(!d.cancelled&&enabled()&&!selected()&&Math.abs(dx)>=52&&Math.abs(dx)>=1.6*Math.abs(dy)){
   e.preventDefault();verse(dx<0?1:-1);
  }
 },true);
 document.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId)cancel();},true);
 document.addEventListener('contextmenu',cancel,true);window.addEventListener('blur',cancel);
 for(const pane of panes)pane.addEventListener('click',e=>{
  const suppressed=e.detail!==0&&block?.pane===pane&&performance.now()<block.until;
  if(!suppressed&&(!enabled()||selected()||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target.closest(ui)||!point(e.target,pane)))return;
  e.preventDefault();e.stopImmediatePropagation();block=null;
 },true);
}
function bind({canLead,start,step,receive,leave}){
 const dialog=$('bandDialog'),dock=$('bandDock'),msg=t=>{$('bandMessage').textContent=t;};
 const roomPattern=/^#band-room=([0-9a-f]{32})\.([0-9a-f]{48})(?:&lan=([\d.]{7,15}))?$/,u=new URL(location.href);
 let invite=u.hash.match(roomPattern),keys={};
 try{
  if(invite)sessionStorage.setItem('solstice-follow-invite',u.hash);
  else if(u.searchParams.get('band')==='follow')invite=(sessionStorage.getItem('solstice-follow-invite')||'').match(roomPattern);
  keys=JSON.parse(localStorage.getItem('solstice-band-pedal-keys')||'{}')||{};
 }catch{}
 if(invite&&roomPattern.test(u.hash)){u.hash='';u.searchParams.set('band','follow');history.replaceState(history.state,'',u);}
 let host,room,lan='',open=false,generation=0,timer,until=0,working=false,ready=false,learning=null,roomLink='',offered=new Map();
 const session=new MeleteBandSync.Session({receive,update:paint});
 const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
 function paint(){
  const lead=session.role==='lead',follow=session.role==='follow',peers=[...session.peers.values()],online=peers.filter(p=>p.state==='connected');
  const lost=follow&&!peers.length||peers.some(p=>p.state==='disconnected'),missed=online.some(p=>p.applied===false);
  const pending=peers.filter(p=>p.state==='pairing').length;
  const state=lead?online.length+' following'+(pending?' · '+pending+' pairing':'')+(lost?' · disconnected tablet':''):follow?(lost?'Disconnected':online.length?'Following':'Connecting…'):working?'Pairing…':'Not connected';
  const rtts=online.map(p=>p.rtt).filter(Number.isFinite);
  $('bandStatus').textContent=state+(missed?' · cue not applied':'')+(lead&&rtts.length?' · '+Math.max(...rtts)+' ms acknowledgment':'')+
   (follow&&lost?' · Use the same private Wi-Fi, allow local network access, and ask the leader to reopen pairing.':'');
  $('bandOpen').title='Band sync: '+state;$('bandOpen').setAttribute('aria-label',$('bandOpen').title);
  dock.dataset.role=session.role;dock.toggleAttribute('data-link-warning',lost||missed);
  document.body.toggleAttribute('data-band-leading',lead);
  $('bandLost').hidden=!lost&&!missed;$('bandLost').textContent=lost?'Link lost':'Cue missed';
  $('bandKeys').hidden=!lead;
  const keyName=k=>k===' '?'Space':k;
  $('bandPrevKey').textContent='Back: '+(learning==='back'?'press pedal':keyName(keys.back)||'Page Up');
  $('bandNextKey').textContent='Next: '+(learning==='next'?'press pedal':keyName(keys.next)||'Page Down');
  $('bandLead').hidden=lead||follow||!!invite;$('bandJoin').hidden=!invite||lead||follow&&!lost;
  $('bandGuestNet').hidden=$('bandJoin').hidden;
  $('bandInvite').hidden=!lead;$('bandInvite').textContent=open?'Close pairing':'Open pairing';
  $('bandLeave').hidden=!lead&&!follow&&!working;
  for(const id of ['bandLead','bandJoin','bandInvite'])$(id).disabled=working||!ready;
  $('bandSignal').hidden=!lead||!open||!roomLink;$('bandBack').hidden=$('bandForward').hidden=!lead;
  $('bandBar').hidden=!lead&&!follow;$('bandShare').hidden=!navigator.share;
 }
 function cancelPoll(){generation++;clearTimeout(timer);open=false;}
 function updateLink(){
  const u=new URL(location.href);u.search='';u.searchParams.set('reader','1');u.hash='band-room='+room+'.'+host.join+(lan?'&lan='+lan:'');
  roomLink=u.href;$('bandCode').value=roomLink;
  $('bandQR').hidden=true;if(!local)root.SolsticeBook.feature('qr').then(()=>{
   if(roomLink===u.href){root.DevhubQRCode.drawCanvas($('bandQR'),roomLink,{size:240,level:'M'});$('bandQR').hidden=false;}
  }).catch(()=>{});
 }
 function problem(e){return e.name==='AbortError'?'Pairing request timed out. Check the connection.':e.message;}
 async function poll(g){
  if(!open||generation!==g)return;
  if(Date.now()>=until){cancelPoll();paint();msg('Pairing expired. Connected tablets still follow.');return;}
  try{
   const {waiting,answers}=await post('poll',{host:host.host});
   for(const peer of waiting){
    if(generation!==g)return;
    const signal=offered.get(peer)||await session.invite();
    if(generation!==g){const p=session.peers.get(signal.id);if(p?.state==='pairing')session.remove(p);return;}
    offered.set(peer,signal);await post('offer',{host:host.host,peer,signal});
   }
   for(const {peer,signal} of answers){
    if(generation!==g)return;
    const p=session.peers.get(signal.id);
    if(p?.pc.signalingState==='have-local-offer')await session.accept(signal);
    if(generation!==g)return;await post('done',{host:host.host,peer});offered.delete(peer);
   }
  }catch(e){if(generation!==g)return;msg(problem(e));if(e.status===410){cancelPoll();paint();return;}}
  if(open&&generation===g)timer=setTimeout(()=>void poll(g),750);
 }
 async function pair(){
  host??={host:secret(),join:secret()};const g=++generation,data=await post('open',host);
  if(g!==generation)return;
  open=true;until=Date.now()+data.seconds*1000;room=data.room;updateLink();
  msg(local?'This is a localhost link. Use the trusted phone preview or public player for separate tablets.':'Scan or share the same link with each tablet.');paint();void poll(g);
 }
 async function closePair(){
  cancelPoll();paint();await post('close',{host:host.host});msg('Pairing closed. Connected tablets still follow.');
 }
 async function join(){
  if(!canLead())throw Error('Stop recording or playback before joining.');
  const own=$('bandGuestAddress').value.trim();if(own&&!MeleteBandSync.privateV4(own))throw Error('Use this tablet’s private Wi-Fi IPv4 address.');
  session.stop();const g=++generation,credentials={room:invite[1],guest:secret()};
  await post('join',{...credentials,join:invite[2]});msg('Waiting for the leader…');
  const deadline=Date.now()+40000;
  while(g===generation&&Date.now()<deadline){
   const {offer}=await post('read',credentials);if(g!==generation)return;
   if(offer){const signal=await session.accept(offer,invite[3],own);if(g!==generation)return;
    try{await post('answer',{...credentials,signal});}catch(e){session.stop();throw e;}
    msg('');return;}
   await new Promise(r=>setTimeout(r,700));
  }
  if(g===generation)throw Error('Leader did not answer. Check that pairing is open, then try again.');
 }
 function end(){
  const close=open&&host;cancelPoll();offered.clear();host=null;roomLink='';learning=null;session.stop();leave();label('');msg('');
  if(close)void post('close',{host:close.host}).catch(()=>{});paint();
 }
 function run(fn){return async()=>{if(working)return;working=true;msg('');paint();
  try{await fn();}catch(e){msg(problem(e));}finally{working=false;paint();}
 };}
 function show(){const parent=document.fullscreenElement||document.body;if(dialog.parentElement!==parent)parent.append(dialog);if(!dialog.open)dialog.showModal();paint();}
 function label(text){$('bandBar').textContent=text||'–';}
 $('bandOpen').onclick=show;$('bandClose').onclick=()=>dialog.close();
 $('bandUseAddress').onclick=()=>{
  const value=$('bandAddress').value.trim();if(value&&!MeleteBandSync.privateV4(value)){msg('Use this tablet’s private Wi-Fi IPv4 address.');return;}
  lan=value;updateLink();msg('Room link updated. Share this link with the other tablets.');
 };
 const saveKeys=()=>{try{localStorage.setItem('solstice-band-pedal-keys',JSON.stringify(keys));}catch{}paint();};
 $('bandPrevKey').onclick=()=>{learning='back';paint();};$('bandNextKey').onclick=()=>{learning='next';paint();};
 $('bandResetKeys').onclick=()=>{learning=null;keys={};saveKeys();};
 dialog.addEventListener('close',()=>{learning=null;paint();});
 document.addEventListener('keydown',e=>{
  if(!dialog.open||!learning||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||['Tab','Shift','Meta','Control','Alt','Unidentified'].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;
  if(e.key!=='Escape'){const other=learning==='back'?'next':'back';if(keys[other]===e.key)delete keys[other];keys[learning]=e.key;}
  learning=null;saveKeys();
 },true);
 $('bandLead').onclick=run(async()=>{if(!canLead())throw Error('Stop recording or playback before leading.');
  if(!root.RTCPeerConnection)throw Error('This browser does not support direct tablet connections.');
  session.lead();try{await start();}catch(e){end();throw e;}await pair();});
 $('bandJoin').onclick=run(join);$('bandInvite').onclick=run(()=>open?closePair():pair());$('bandLeave').onclick=end;
 $('bandBack').onclick=()=>void step(-1).catch(e=>msg(problem(e)));$('bandForward').onclick=()=>void step(1).catch(e=>msg(problem(e)));
 $('bandCopy').onclick=async()=>{try{await navigator.clipboard.writeText(roomLink);msg('Room link copied.');}catch{$('bandCode').select();msg('Copy the selected link.');}};
 $('bandShare').onclick=async()=>{try{await navigator.share({title:'Solstice band room',url:roomLink});}catch(e){if(e.name!=='AbortError')msg(problem(e));}};
 window.addEventListener('pagehide',()=>{cancelPoll();session.stop();leave();});
 paint();return {session,label,stepKey:e=>MeleteBandSync.stepKey(e,keys),ready(){ready=true;paint();if(invite||new URLSearchParams(location.search).get('band')==='lead')show();}};
}
root.MeleteBandControls={bind,bindChartGestures};
})(globalThis);
