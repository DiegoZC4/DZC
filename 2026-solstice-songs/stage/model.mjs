// Feet, measured from the center of the upstage edge; +z points toward the audience.
export const DECK=[[-15,0],[15,0],[9,12],[-9,12]];
export const SOURCE='https://thefreight.org/app/uploads/2017/12/FS-stage.png';
export const GROUPS=['Choir','Band','Monitors'];
const kindInfo={
 risers:['layers','#568e7a'],row:['users','#83a894'],mic:['mic','#336c85'],
 drums:['drum','#ae703e'],bass:['bass','#79749b'],guitar:['guitar','#bd8561'],
 keys:['piano','#557ca6'],vocal:['mic-vocal','#3c8583'],wedge:['speaker','#647482']
};
const part=(id,kind,group,label,short,x,z,w,d,h,note,visible=true)=>{
 const [icon,color]=kindInfo[kind];
 return {id,kind,group,label,short,icon,color,x,z,w,d,h,rot:0,visible,note};
};
const choir=GROUPS[0],band=GROUPS[1],mon=GROUPS[2];
export const DEFAULTS=[
 part('risers','risers',choir,'Choir risers','Choir risers',-1,3.96,17.12,5.69,16/12,'Two nominal tiers: 6 + 4 + 6 ft across, 2 ft per tread; 8 and 16 in high. Allow about 18 × 6 ft before floor singers or access. Verify assembled size.'),
 part('row','row',choir,'Floor singers','Floor row',-1,8.45,12.5,1.65,0,'Optional standing row on the deck. Its footprint is an allowance, not a singer count.'),
 part('c1','mic',choir,'Choir mic 1','1',-4.7,10.65,1.3,1.3,5.25,'First of two planned microphones; the house determines final placement.'),
 part('c2','mic',choir,'Choir mic 2','2',2.3,10.65,1.3,1.3,5.25,'Second of two planned microphones.'),
 part('c3','mic',choir,'Choir mic 3','3',-8.4,10.25,1.3,1.3,5.25,'Optional additional choir mic.',false),
 part('c4','mic',choir,'Choir mic 4','4',6.6,10.25,1.3,1.3,5.25,'Optional additional choir mic.',false),
 part('kit','drums',band,'Drum kit','Drums',-10.6,15.3,5.5,4.6,3.5,'Kit, throne and stand footprint estimated. Reserve up to four inputs; final kit is undecided.'),
 part('bass','bass',band,'Bass','Bass',-5.7,15.1,2.7,2.8,3.8,'Electric bass through a DI.'),
 part('lead','vocal',band,'Lead vocal','Soloist',-.4,17.65,2.25,2.25,5,'Shared vocal microphone for the rotating soloists.'),
 part('keys','keys',band,'Keyboard','Keys',4.8,14.3,5.1,2.05,3,'Kronos 88, L/Mono. Keyboard station also covers violin and first guitar.'),
 part('g1','guitar',band,'Guitar 1 / violin','Guitar 1',2,16.1,1.65,1.65,3.5,'First steel-string guitar and player-supplied violin clip-on mic.'),
 part('back','vocal',band,'Backing vocal','BV',6.6,16.65,1.4,1.4,4.4,'Boom mic at the multi-instrument station.'),
 part('g2','guitar',band,'Guitar 2','Guitar 2',11.3,16.15,2.3,2.5,3.5,'Second independently patched acoustic guitar.'),
 part('w1','wedge',mon,'Floor monitor 1','Monitor 1',-5.5,19.4,2,1.5,1,'Placeholder only. Confirm the house wedge size and placement.',false),
 part('w2','wedge',mon,'Floor monitor 2','Monitor 2',5.5,19.4,2,1.5,1,'Placeholder only. Confirm the house wedge size and placement.',false)
];
const center=[[-2,0],[2,0],[2,2],[-2,2]],
 join=[[2,0],[2.766,.101],[2.248,2.033],[2,2]],
 wing=[[2.766,.101],[8.562,1.654],[8.044,3.586],[2.248,2.033]];
export function riserPanels(w,d){
 const panels=[];
 for(const [offset,h] of [[0,16/12],[2.1,8/12]]){
  for(const [poly,sign,connector] of [[center,1,false],[join,1,true],[join,-1,true],[wing,1,false],[wing,-1,false]]){
   panels.push({h,connector,points:poly.map(([x,z])=>[x*sign*w/17.124,(z+offset-5.686/2)*d/5.686])});
  }
 }
 return panels;
}
export const PROPS=['x','z','rot','w','d','h','visible'];
export const BOUNDS={x:[-18,18],z:[-1,21],rot:[-180,180],w:[.25,36],d:[.25,24],h:[0,12]};
export const round=n=>Math.round(n*1000)/1000;
export function bound(k,n){const [lo,hi]=BOUNDS[k];return round(Math.min(hi,Math.max(lo,n)));}
export const fresh=()=>DEFAULTS.map(item=>({...item}));
export const baseItem=id=>DEFAULTS.find(i=>i.id===id.split('~')[0]);
function copyBase(id){
 if(typeof id!=='string'||!/^[a-z0-9]+(?:~[1-9][0-9]?)?$/.test(id))return null;
 const src=baseItem(id);if(!src)return null;
 if(!id.includes('~'))return {...src};
 const n=Number(id.split('~')[1])+1;
 return {...src,id,label:src.label+' ('+n+')',short:src.short+' ('+n+')'};
}
export function duplicate(items,id){
 if(items.length>=DEFAULTS.length+24)return null;const src=items.find(i=>i.id===id);if(!src)return null;
 const base=baseItem(id);let n=1;while(items.some(i=>i.id===base.id+'~'+n))n++;
 const copy=copyBase(base.id+'~'+n);
 return {...src,id:copy.id,label:copy.label,short:copy.short,x:bound('x',src.x+.75),z:bound('z',src.z+.75),visible:true};
}
// Share only numeric changes and known station IDs. No logins or server writes.
export function pack(items,mode='plan'){
 const delta=[];
 for(const i of items){
  const src=copyBase(i.id);let bits=0;const vals=[];
  PROPS.forEach((k,n)=>{if(i[k]!==src[k]){bits|=1<<n;vals.push(k==='visible'?+i[k]:i[k]);}});
  if(bits||i.id.includes('~'))delta.push([i.id,bits,...vals]);
 }
 const b=btoa(JSON.stringify([1,mode==='3d'?1:0,delta])).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
 return '#layout='+b;
}
export function unpack(fragment){
 if(!fragment)return null;
 const token=new URLSearchParams(fragment.replace(/^#/, '')).get('layout');
 if(!token||token.length>9000||!/^[a-zA-Z0-9_-]+$/.test(token))throw Error('Unrecognized layout');
 const decoded=JSON.parse(atob(token.replace(/-/g,'+').replace(/_/g,'/')));
 if(!Array.isArray(decoded)||decoded.length!==3)throw Error('Invalid layout');
 const [version,view,rows]=decoded;
 if(version!==1||![0,1].includes(view)||!Array.isArray(rows)||rows.length>DEFAULTS.length+24)throw Error('Unsupported layout');
 const items=fresh(),seen=new Set();
 for(const row of rows){
  if(!Array.isArray(row))throw Error('Invalid object');
  const [id,mask,...v]=row,base=copyBase(id);
  if(!base||seen.has(id)||!Number.isInteger(mask)||mask<0||mask>127)throw Error('Invalid object');
  seen.add(id);let j=0;for(const [n,k] of PROPS.entries())if(mask&(1<<n)){
   const a=v[j++];if(!Number.isFinite(a)||(k==='visible'?![0,1].includes(a):a<BOUNDS[k][0]||a>BOUNDS[k][1]))throw Error('Invalid dimension');
   base[k]=k==='visible'?!!a:a;
  }
  if(j!==v.length)throw Error('Invalid layout data');
  const i=items.findIndex(o=>o.id===id);if(i<0){if(items.length>=DEFAULTS.length+24)throw Error('Too many objects');items.push(base);}else items[i]=base;
 }
 return {items,mode:view?'3d':'plan'};
}
