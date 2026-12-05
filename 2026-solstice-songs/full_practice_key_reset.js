/* Only pitch preferences are in scope. Audio, chart layouts and takes have separate owners. */
(function(root){
'use strict';
const store='melete-full-song-mix-v1-controls', scalar=['shift','songKey'],maps=['shifts','shapeCapos','guitarCapos','bandPitchApplied'],fields=[...scalar,...maps];
const dict=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function prefs(raw){
 let p;try{p=raw===null?{}:JSON.parse(raw);}catch{throw Error('Cannot read these rehearsal settings. Nothing was changed.');}
 if(!dict(p)||(p.songs!==undefined&&!dict(p.songs)))throw Error('Cannot read these rehearsal settings. Nothing was changed.');
 return p;
}
function plan(book,p,C){
 const changes=[],rows=[];let count=0;
 if(!book.songs?.length)throw Error('No band recordings available.');
 for(const base of book.songs){
  const id=base.id,alts=book.references?.[id]?.alternatives||{},old=p.songs?.[id]??{};
  if(!dict(old)||maps.some(f=>old[f]!==undefined&&!dict(old[f]))||
     (old.songKey!==undefined&&!C.validSongKey(old.songKey)))throw Error('Cannot read the saved settings for '+base.title+'.');
  const records=C.pitchRecordings(book,base),cfg=C.migrateSongKey(old,base,book,records,true);
  const active=[old.referenceId,book.showRecordings?.[id],book.references?.[id]?.preferredReference,'playlist']
   .map(ref=>records.find(r=>r.referenceId===ref)).find(Boolean);
  const seen=new Set(),beforeSong=changes.length,capos=[];
  const change=(field,key,after)=>{
   const before=key===null?old[field]:old[field]?.[key];
   if(!same(before,after))changes.push({id,field,key,before,after,hadMap:Object.hasOwn(old,field)});
  };
  const legacy=Object.hasOwn(old,'shift')&&(!old.referenceId||old.referenceId==='playlist'||Object.hasOwn(alts,old.referenceId));
  if(legacy)change('shift',null,undefined);
  if(Object.hasOwn(old,'songKey'))change('songKey',null,undefined);
  for(const r of records){
   const ref=r.referenceId,path=id+'/'+ref,b=r.bandPitch;
   if(!b||b.native!==book.recordingKeys?.[path]||!/^([A-G])([b#]?)m?$/.test(b.native)||
      !Number.isInteger(b.shift)||Math.abs(b.shift)>12||!Number.isInteger(b.capo)||b.capo<0||b.capo>11)
    throw Error('No verified band default for '+base.title+' ('+ref+'). Nothing was changed.');
   const k=C.recordingKey(r);
   if(!k||seen.has(k))throw Error('Ambiguous recording key for '+base.title+'. Nothing was changed.');
   seen.add(k);
   const shift=C.recordingShift(cfg,r);
   const display=C.pitchDisplay(id,b.native,shift,false,cfg.guitarCapos?.[k],ref,b);
   const prior=changes.length;
   if(Object.hasOwn(old.shifts||{},k))change('shifts',k,undefined);
   if(Object.hasOwn(old.shapeCapos||{},k))change('shapeCapos',k,undefined);
   if(Object.hasOwn(old.guitarCapos||{},k))change('guitarCapos',k,{...old.guitarCapos[k],fret:b.capo,atShift:b.shift,keepShapes:display.keepShapes});
   if(changes.length>prior){
    change('bandPitchApplied',k,[b.native,b.shift,b.capo].join(':'));
   }
   if(display.fret!==b.capo)capos.push({ref,label:r.label||book.references?.[id]?.defaultLabel||ref,fret:display.fret,capo:b.capo});
  }
  if(changes.length>beforeSong){
   const b=active.bandPitch,shift=C.recordingShift(cfg,active),key=n=>C.transposeChord(b.native,n,b.native);
   if(shift!==b.shift||capos.length)rows.push({id,title:base.title,from:key(shift),to:key(b.shift),shift,target:b.shift,capos});
   else changes.length=beforeSong;
  }
  count++;
 }
 return {changes,rows,count};
}
function leaf(p,c){const s=p.songs?.[c.id];return c.key===null?s?.[c.field]:s?.[c.field]?.[c.key];}
function apply(p,changes,undo=false){
 const from=undo?'after':'before',to=undo?'before':'after';
 if(!Array.isArray(changes)||!changes.length||changes.some(c=>!Object.hasOwn(p.songs||{},c.id)||!fields.includes(c.field)||
     (scalar.includes(c.field)?c.key!==null:typeof c.key!=='string'||!c.key||Object.hasOwn(Object.prototype,c.key))))
  throw Error('Invalid pitch change. Nothing was modified.');
 if(changes.some(c=>!same(leaf(p,c),c[from])))throw Error('Pitch settings changed in another tab. Review them again.');
 const out={...p,songs:{...p.songs},bandKeyResetId:crypto.randomUUID()};
 for(const c of changes){
  const s=out.songs[c.id]={...out.songs[c.id]},v=c[to];
  if(c.key===null){if(v===undefined)delete s[c.field];else s[c.field]=v;continue;}
  const map=s[c.field]={...s[c.field]};
  if(v!==undefined)map[c.key]=v;else delete map[c.key];
  if(undo&&!c.hadMap&&!Object.keys(map).length)delete s[c.field];
 }
 return out;
}
// Import only the externally reset pitch fields, never stale copies of a tab's layout or mixer.
function sync(local,fresh){
 if(!fresh?.bandKeyResetId||fresh.bandKeyResetId===local.bandKeyResetId)return [];
 const changed=[];
 for(const id of new Set([...Object.keys(local.songs||{}),...Object.keys(fresh.songs||{})])){
  const a=local.songs[id]||{},b=fresh.songs?.[id]||{};
  if(fields.every(f=>same(a[f],b[f])))continue;
  const next={...a};
  for(const f of fields){if(Object.hasOwn(b,f))next[f]=b[f];else delete next[f];}
  local.songs[id]=next;changed.push(id);
 }
 local.bandKeyResetId=fresh.bandKeyResetId;
 return changed;
}
const api={store,prefs,plan,apply,sync};
root.MeleteBandKeyReset=api;
if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
