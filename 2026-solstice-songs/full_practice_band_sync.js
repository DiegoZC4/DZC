/* Local, opt-in band cues. Pairing is separate from the direct data channel. */
(function(root){'use strict';
const protocol='solstice-bars-v1',slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/,ticket=/^[0-9a-f]{24}$/;
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
function chart(sheet,edit,entry){
 const bars=[],sections=[],verses=[];let heading=null;
 for(const b of sheet.bars){
  if(b.sections?.length||b.label)heading=[...(b.sections||[]).map(s=>sheet.songbook?.labels?.[s]??entry?.sections?.[s]?.label),b.label].filter(Boolean);
  let t=b.liveOnly?null:b.seekAt??b.start+(b.pickupAt??0)/b.beats*(b.end-b.start);
  if(Number.isFinite(t)&&edit&&!edit.rendered&&!edit.contains(t)){
   const start=edit.spans.map(s=>s.a/edit.rate).find(a=>a>=t&&a<b.end);
   if(start==null)continue;t=start;
  }
  if(heading||!bars.length){
   sections.push(bars.length);
   if(heading?.some(s=>/^(?:(?:final|last|opening)\s+)?(?:verse|stanza)\b/i.test(s)))verses.push(bars.length);
   heading=null;
  }
  bars.push({n:b.number,label:String(b.pickupAt!=null?'Pickup':b.printNumber??b.number),t});
 }
 let hash=2166136261;
 for(const c of JSON.stringify([sheet.vocalSha256,sheet.id,bars]))hash=Math.imul(hash^c.charCodeAt(0),16777619);
 return {bars,sections,verses,signature:(hash>>>0).toString(16).padStart(8,'0')};
}
function nearest(bars,t){let i=0;for(let k=0;k<bars.length;k++)if(Number.isFinite(bars[k].t)&&bars[k].t<=t+.001)i=k;return i;}
function verseStep(plan,index,dir){
 const starts=plan.verses?.length?plan.verses:plan.sections||[];
 return (dir>0?starts.find(i=>i>index):starts.findLast(i=>i<index))??index;
}
function stepKey(e,custom={}){
 if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.isComposing||e.target?.isContentEditable||
  e.target?.closest?.('textarea,select,input:not(#readerSeek),[role=spinbutton],[contenteditable=true]'))return 0;
 if(e.key===custom.back)return -1;if(e.key===custom.next)return 1;
 return ({PageUp:-1,PageDown:1,ArrowUp:-1,ArrowDown:1,ArrowLeft:-1,ArrowRight:1})[e.key]||0;
}
function validCue(c){return !!c&&typeof c.song==='string'&&c.song.length<80&&slug.test(c.song)&&
 typeof c.ref==='string'&&c.ref.length<80&&slug.test(c.ref)&&typeof c.edited==='boolean'&&
 Number.isFinite(c.n)&&c.n>=0&&c.n<10000&&typeof c.signature==='string'&&/^[0-9a-f]{8}$/.test(c.signature);}
function checkSignal(v){
 if(v?.p!==protocol||!ticket.test(v.id)||!['offer','answer'].includes(v.type)||typeof v.sdp!=='string'||v.sdp.length>16000)
  throw Error('Not a Solstice pairing code.');
 const lines=v.sdp.trim().split(/\r?\n/),media=lines.filter(l=>l.startsWith('m='));
 if(media.length!==1||!/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0])||
  !lines.some(l=>l.startsWith('a=fingerprint:sha-256 '))||!lines.some(l=>l.startsWith('a=sctp-port:'))||
  !lines.some(l=>l.startsWith('a=candidate:')&&l.includes(' typ host'))||
  lines.some(l=>l.startsWith('a=candidate:')&&!/ typ host(?: |$)/.test(l)))throw Error('No direct local data path. Use a shared private Wi-Fi or hotspot that allows devices to reach each other.');
 return v;
}
async function localDescription(pc,type){
 await pc.setLocalDescription(type==='offer'?await pc.createOffer():await pc.createAnswer());
 if(pc.iceGatheringState!=='complete')await new Promise((resolve,reject)=>{
  const done=err=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);err?reject(err):resolve();};
  const change=()=>{if(pc.iceGatheringState==='complete')done();};
  const timer=setTimeout(()=>pc.localDescription?.sdp.includes(' typ host')?done():done(Error('No local connection candidates. Check Wi-Fi and local-network permissions.')),6500);
  pc.addEventListener('icegatheringstatechange',change);change();
 });
 return pc.localDescription.sdp;
}
function privateV4(ip){
 if(typeof ip!=='string'||!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip))return false;
 const v=ip.split('.').map(Number);return v.join('.')===ip&&v.every(n=>n<256)&&
  (v[0]===10||v[0]===192&&v[1]===168||v[0]===172&&v[1]>=16&&v[1]<=31);
}
function hintedCandidates(candidates,ip){
 if(!privateV4(ip))return [];
 const added=[];
 for(const value of candidates){
  const f=value.split(' ');if(f[2]?.toLowerCase()!=='udp'||!f[4]?.endsWith('.local'))continue;
  f[0]='candidate:lan'+added.length;f[3]=String(Math.max(1,Number(f[3])-1));f[4]=ip;added.push(f.join(' '));
 }
 return added;
}
async function remoteDescription(pc,s,leaderIP){
 // Deliver candidates through ICE, including masked .local hostnames, after
 // the data section exists. The signaling service still needs only one packet.
 const lines=s.sdp.trimEnd().split(/\r?\n/),mid=lines.find(l=>l.startsWith('a=mid:'))?.slice(6);
 const candidates=lines.filter(l=>l.startsWith('a=candidate:'));
 await pc.setRemoteDescription({type:s.type,sdp:lines.filter(l=>!l.startsWith('a=candidate:')&&l!=='a=end-of-candidates').join('\r\n')+'\r\n'});
 const usable=candidates.map(l=>l.slice(2));
 // Optional leader-supplied address from the invite fragment, never guessed or
 // posted to signaling. Preserve all original candidates and their priority.
 if(s.type==='offer')usable.push(...hintedCandidates(usable,leaderIP));
 let added=0;for(const candidate of usable)try{await pc.addIceCandidate({candidate,sdpMid:mid,sdpMLineIndex:0});added++;}catch{}
 if(!added)throw Error('Browser could not use the local network candidates.');
 await pc.addIceCandidate(null);
}
class Session{
 constructor({update=()=>{},receive=async()=>false,peer=()=>new RTCPeerConnection({iceServers:[]})}={}){
  Object.assign(this,{update,receive,peer,role:'off',peers:new Map(),seq:0,cue:null});
 }
 lead(){this.stop();this.role='lead';this.update();}
 stop(){
  this.role='off';this.seq=0;this.cue=null;
  for(const p of [...this.peers.values()])this.remove(p);
  this.update();
 }
 remove(p){this.peers.delete(p.id);clearTimeout(p.expiry);p.channel?.close();p.pc.close();this.update();}
 add(key){
  if(this.peers.size>=12)throw Error('Tablet limit reached. Remove unused pairings first.');
  const pc=this.peer(),p={id:key,pc,state:'pairing',last:0,rtt:null,acked:0};
  this.peers.set(key,p);p.expiry=setTimeout(()=>{if(p.state!=='connected'&&this.peers.has(key)){this.remove(p);}},this.role==='follow'?20000:120000);
  pc.onconnectionstatechange=()=>{
   if(!this.peers.has(key))return;
   if(['failed','disconnected','closed'].includes(pc.connectionState)){p.state='disconnected';this.update();}
   else if(pc.connectionState==='connected'&&p.channel?.readyState==='open'){p.state='connected';this.snapshot(p);this.update();}
  };
  this.update();return p;
 }
 wire(p,c){
  if(c.label!==protocol||p.channel){c.close();return;}p.channel=c;
  c.onopen=()=>{if(!this.peers.has(p.id))return;clearTimeout(p.expiry);p.state='connected';this.snapshot(p);this.update();};
  c.onclose=()=>{if(this.peers.has(p.id)){p.state='disconnected';this.update();}};
  c.onmessage=async({data})=>{
   if(!this.peers.has(p.id)||typeof data!=='string'||data.length>650)return;
   let m;try{m=JSON.parse(data);}catch{return;}
   if(!m||m.v!==1||!Number.isSafeInteger(m.seq)||m.seq<1)return;
   if(this.role==='lead'){
    if(m.kind==='ack'&&m.seq===p.sent&&m.seq>p.acked){p.acked=m.seq;p.applied=m.ok===true;p.rtt=Math.round(performance.now()-p.sentAt);this.update();}
    return;
   }
   if(this.role!=='follow'||m.kind!=='bar'||!validCue(m.cue)||m.seq<=p.last)return;
   p.last=m.seq;this.cue=m.cue;
   const active=()=>this.role==='follow'&&this.peers.get(p.id)===p&&p.last===m.seq;
   let ok=false;try{ok=await this.receive(m.cue,active);}catch{}
   if(!active())return;
   p.applied=!!ok;if(c.readyState==='open')c.send(JSON.stringify({v:1,kind:'ack',seq:m.seq,ok:!!ok}));this.update();
  };
 }
 snapshot(p){
  if(this.role!=='lead'||!this.cue||p.channel?.readyState!=='open')return;
  p.sent=this.seq;p.sentAt=performance.now();
  p.channel.send(JSON.stringify({v:1,kind:'bar',seq:this.seq,cue:this.cue}));
 }
 send(cue){if(this.role!=='lead'||!validCue(cue))return;this.cue=cue;this.seq++;for(const p of this.peers.values())this.snapshot(p);this.update();}
 async invite(){
  if(this.role!=='lead')throw Error('Start leading first.');
  for(const p of [...this.peers.values()])if(p.state==='disconnected')this.remove(p);
  const p=this.add(id());
  try{this.wire(p,p.pc.createDataChannel(protocol,{ordered:true}));return checkSignal({p:protocol,id:p.id,type:'offer',sdp:await localDescription(p.pc,'offer')});}
  catch(e){if(this.peers.has(p.id))this.remove(p);throw e;}
 }
 async accept(s,leaderIP,ownIP){
  checkSignal(s);
  if(s.type==='answer'){
   const p=this.peers.get(s.id);
   if(this.role!=='lead'||!p||p.pc.signalingState!=='have-local-offer')throw Error('This reply does not match a waiting tablet.');
   await remoteDescription(p.pc,s);return null;
  }
  if(this.role==='lead')throw Error('Leave the leader session before following another tablet.');
  this.stop();this.role='follow';const p=this.add(s.id);
  try{p.pc.ondatachannel=e=>this.wire(p,e.channel);await remoteDescription(p.pc,s,leaderIP);
   const lines=(await localDescription(p.pc,'answer')).trimEnd().split(/\r?\n/).filter(l=>!l.startsWith('a=remote-candidates:'));
   const extra=hintedCandidates(lines.filter(l=>l.startsWith('a=candidate:')).map(l=>l.slice(2)),ownIP);
   if(extra.length)lines.splice(lines.indexOf(lines.find(l=>l.startsWith('a=candidate:'))),0,...extra.map(l=>'a='+l));
   return checkSignal({p:protocol,id:p.id,type:'answer',sdp:lines.join('\r\n')+'\r\n'});
  }catch(e){this.stop();throw e;}
 }
}
const api={Session,chart,nearest,verseStep,stepKey,validCue,privateV4};root.MeleteBandSync=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
