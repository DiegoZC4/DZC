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

;
/* Lucide, ISC license: vendor/LICENSE-lucide. Generated by build_reader_icons.cjs. */
(function browser(icons){
 const ns='http://www.w3.org/2000/svg';
 function el(tag,attrs){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;}
 function createElement(nodes,attrs={}){
  const svg=el('svg',{width:24,height:24,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round',...attrs});
  for(const [tag,attr] of nodes)svg.append(el(tag,attr));return svg;
 }
 function createIcons({root=document,attrs={}}={}){
  for(const old of root.querySelectorAll('i[data-lucide]')){
   const name=old.dataset.lucide,nodes=icons[name.replace(/(^|-)([a-z0-9])/g,(_,h,c)=>c.toUpperCase())];if(!nodes)continue;
   const svg=createElement(nodes,{...attrs,...Object.fromEntries([...old.attributes].map(a=>[a.name,a.value]))});
   svg.classList.add('lucide','lucide-'+name);svg.setAttribute('aria-hidden','true');old.replaceWith(svg);
  }
 }
 globalThis.lucide={...icons,icons,createIcons,createElement};
})({"Guitar":[["path",{"d":"m11.9 12.1 4.514-4.514"}],["path",{"d":"M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z"}],["path",{"d":"m6 16 2 2"}],["path",{"d":"M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z"}]],"Piano":[["path",{"d":"M18.5 8c-1.4 0-2.6-.8-3.2-2A6.87 6.87 0 0 0 2 9v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8.5C22 9.6 20.4 8 18.5 8"}],["path",{"d":"M2 14h20"}],["path",{"d":"M6 14v4"}],["path",{"d":"M10 14v4"}],["path",{"d":"M14 14v4"}],["path",{"d":"M18 14v4"}]],"Projector":[["path",{"d":"M5 7 3 5"}],["path",{"d":"M9 6V3"}],["path",{"d":"m13 7 2-2"}],["circle",{"cx":"9","cy":"13","r":"3"}],["path",{"d":"M11.83 12H20a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h2.17"}],["path",{"d":"M16 16h2"}]],"ListMusic":[["path",{"d":"M16 5H3"}],["path",{"d":"M11 12H3"}],["path",{"d":"M11 19H3"}],["path",{"d":"M21 16V5"}],["circle",{"cx":"18","cy":"16","r":"3"}]],"ChevronDown":[["path",{"d":"m6 9 6 6 6-6"}]],"Group":[["path",{"d":"M3 7V5c0-1.1.9-2 2-2h2"}],["path",{"d":"M17 3h2c1.1 0 2 .9 2 2v2"}],["path",{"d":"M21 17v2c0 1.1-.9 2-2 2h-2"}],["path",{"d":"M7 21H5c-1.1 0-2-.9-2-2v-2"}],["rect",{"width":"7","height":"5","x":"7","y":"7","rx":"1"}],["rect",{"width":"7","height":"5","x":"10","y":"12","rx":"1"}]],"Settings2":[["path",{"d":"M14 17H5"}],["path",{"d":"M19 7h-9"}],["circle",{"cx":"17","cy":"17","r":"3"}],["circle",{"cx":"7","cy":"7","r":"3"}]],"AudioLines":[["path",{"d":"M2 10v3"}],["path",{"d":"M6 6v11"}],["path",{"d":"M10 3v18"}],["path",{"d":"M14 8v7"}],["path",{"d":"M18 5v13"}],["path",{"d":"M22 10v3"}]],"SlidersHorizontal":[["path",{"d":"M10 5H3"}],["path",{"d":"M12 19H3"}],["path",{"d":"M14 3v4"}],["path",{"d":"M16 17v4"}],["path",{"d":"M21 12h-9"}],["path",{"d":"M21 19h-5"}],["path",{"d":"M21 5h-7"}],["path",{"d":"M8 10v4"}],["path",{"d":"M8 12H3"}]],"Clock3":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6h4"}]],"X":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"Download":[["path",{"d":"M12 15V3"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m7 10 5 5 5-5"}]],"Tablet":[["rect",{"width":"16","height":"20","x":"4","y":"2","rx":"2","ry":"2"}],["line",{"x1":"12","x2":"12.01","y1":"18","y2":"18"}]],"Play":[["path",{"d":"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"}]],"Rewind":[["path",{"d":"M12 6a2 2 0 0 0-3.414-1.414l-6 6a2 2 0 0 0 0 2.828l6 6A2 2 0 0 0 12 18z"}],["path",{"d":"M22 6a2 2 0 0 0-3.414-1.414l-6 6a2 2 0 0 0 0 2.828l6 6A2 2 0 0 0 22 18z"}]],"SkipBack":[["path",{"d":"M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z"}],["path",{"d":"M3 20V4"}]],"Circle":[["circle",{"cx":"12","cy":"12","r":"10"}]],"Repeat":[["path",{"d":"m17 2 4 4-4 4"}],["path",{"d":"M3 11v-1a4 4 0 0 1 4-4h14"}],["path",{"d":"m7 22-4-4 4-4"}],["path",{"d":"M21 13v1a4 4 0 0 1-4 4H3"}]],"ExternalLink":[["path",{"d":"M15 3h6v6"}],["path",{"d":"M10 14 21 3"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"}]],"BookOpen":[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],"Fullscreen":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}],["rect",{"width":"10","height":"8","x":"7","y":"8","rx":"1"}]],"Maximize":[["path",{"d":"M8 3H5a2 2 0 0 0-2 2v3"}],["path",{"d":"M21 8V5a2 2 0 0 0-2-2h-3"}],["path",{"d":"M3 16v3a2 2 0 0 0 2 2h3"}],["path",{"d":"M16 21h3a2 2 0 0 0 2-2v-3"}]],"Info":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],"Text":[["path",{"d":"M21 5H3"}],["path",{"d":"M15 12H3"}],["path",{"d":"M17 19H3"}]],"Timer":[["line",{"x1":"10","x2":"14","y1":"2","y2":"2"}],["line",{"x1":"12","x2":"15","y1":"14","y2":"11"}],["circle",{"cx":"12","cy":"14","r":"8"}]],"Mic":[["path",{"d":"M12 19v3"}],["path",{"d":"M19 10v2a7 7 0 0 1-14 0v-2"}],["rect",{"x":"9","y":"2","width":"6","height":"13","rx":"3"}]],"Scale":[["path",{"d":"M12 3v18"}],["path",{"d":"m19 8 3 8a5 5 0 0 1-6 0zV7"}],["path",{"d":"M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1"}],["path",{"d":"m5 8 3 8a5 5 0 0 1-6 0zV7"}],["path",{"d":"M7 21h10"}]],"Metronome":[["path",{"d":"M12 11.4V9.1"}],["path",{"d":"m12 17 6.59-6.59"}],["path",{"d":"m15.05 5.7-.218-.691a3 3 0 0 0-5.663 0L4.418 19.695A1 1 0 0 0 5.37 21h13.253a1 1 0 0 0 .951-1.31L18.45 16.2"}],["circle",{"cx":"20","cy":"9","r":"2"}]],"Eraser":[["path",{"d":"M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"}],["path",{"d":"m5.082 11.09 8.828 8.828"}]],"LocateFixed":[["line",{"x1":"2","x2":"5","y1":"12","y2":"12"}],["line",{"x1":"19","x2":"22","y1":"12","y2":"12"}],["line",{"x1":"12","x2":"12","y1":"2","y2":"5"}],["line",{"x1":"12","x2":"12","y1":"19","y2":"22"}],["circle",{"cx":"12","cy":"12","r":"7"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"Eye":[["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"EyeOff":[["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],"Plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"Undo2":[["path",{"d":"M9 14 4 9l5-5"}],["path",{"d":"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"}]],"Redo2":[["path",{"d":"m15 14 5-5-5-5"}],["path",{"d":"M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"}]],"Layers":[["path",{"d":"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"}],["path",{"d":"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"}],["path",{"d":"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"}]],"RefreshCw":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"QrCode":[["rect",{"width":"5","height":"5","x":"3","y":"3","rx":"1"}],["rect",{"width":"5","height":"5","x":"16","y":"3","rx":"1"}],["rect",{"width":"5","height":"5","x":"3","y":"16","rx":"1"}],["path",{"d":"M21 16h-3a2 2 0 0 0-2 2v3"}],["path",{"d":"M21 21v.01"}],["path",{"d":"M12 7v3a2 2 0 0 1-2 2H7"}],["path",{"d":"M3 12h.01"}],["path",{"d":"M12 3h.01"}],["path",{"d":"M12 16v.01"}],["path",{"d":"M16 12h1"}],["path",{"d":"M21 12v.01"}],["path",{"d":"M12 21v-1"}]],"Radio":[["path",{"d":"M16.247 7.761a6 6 0 0 1 0 8.478"}],["path",{"d":"M19.075 4.933a10 10 0 0 1 0 14.134"}],["path",{"d":"M4.925 19.067a10 10 0 0 1 0-14.134"}],["path",{"d":"M7.753 16.239a6 6 0 0 1 0-8.478"}],["circle",{"cx":"12","cy":"12","r":"2"}]],"ChevronLeft":[["path",{"d":"m15 18-6-6 6-6"}]],"ChevronRight":[["path",{"d":"m9 18 6-6-6-6"}]],"Volume2":[["path",{"d":"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"}],["path",{"d":"M16 9a5 5 0 0 1 0 6"}],["path",{"d":"M19.364 18.364a9 9 0 0 0 0-12.728"}]],"Maximize2":[["path",{"d":"M15 3h6v6"}],["path",{"d":"m21 3-7 7"}],["path",{"d":"m3 21 7-7"}],["path",{"d":"M9 21H3v-6"}]],"Pencil":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}],["path",{"d":"m15 5 4 4"}]],"Copy":[["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"}]],"ArrowUp":[["path",{"d":"m5 12 7-7 7 7"}],["path",{"d":"M12 19V5"}]],"FileDown":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M12 18v-6"}],["path",{"d":"m9 15 3 3 3-3"}]],"Presentation":[["path",{"d":"M2 3h20"}],["path",{"d":"M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"}],["path",{"d":"m7 21 5-5 5 5"}]],"Scan":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}]],"Minimize2":[["path",{"d":"m14 10 7-7"}],["path",{"d":"M20 10h-6V4"}],["path",{"d":"m3 21 7-7"}],["path",{"d":"M4 14h6v6"}]],"Shrink":[["path",{"d":"m15 15 6 6m-6-6v4.8m0-4.8h4.8"}],["path",{"d":"M9 19.8V15m0 0H4.2M9 15l-6 6"}],["path",{"d":"M15 4.2V9m0 0h4.8M15 9l6-6"}],["path",{"d":"M9 4.2V9m0 0H4.2M9 9 3 3"}]],"Pause":[["rect",{"x":"14","y":"3","width":"5","height":"18","rx":"1"}],["rect",{"x":"5","y":"3","width":"5","height":"18","rx":"1"}]],"ClipboardPaste":[["path",{"d":"M11 14h10"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v1.344"}],["path",{"d":"m17 18 4-4-4-4"}],["path",{"d":"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113"}],["rect",{"x":"8","y":"2","width":"8","height":"4","rx":"1"}]],"Check":[["path",{"d":"M20 6 9 17l-5-5"}]],"Upload":[["path",{"d":"M12 3v12"}],["path",{"d":"m17 8-5-5-5 5"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}]],"File":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}]],"Pen":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}]],"Key":[["path",{"d":"m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"}],["path",{"d":"m21 2-9.6 9.6"}],["circle",{"cx":"7.5","cy":"15.5","r":"5.5"}]],"Grid":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M3 15h18"}],["path",{"d":"M9 3v18"}],["path",{"d":"M15 3v18"}]],"Pointer":[["path",{"d":"M22 14a8 8 0 0 1-8 8"}],["path",{"d":"M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2"}],["path",{"d":"M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1"}],["path",{"d":"M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10"}],["path",{"d":"M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"}]],"View":[["path",{"d":"M21 17v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2"}],["path",{"d":"M21 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2"}],["circle",{"cx":"12","cy":"12","r":"1"}],["path",{"d":"M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0"}]],"Focus":[["circle",{"cx":"12","cy":"12","r":"3"}],["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}]],"Edit":[["path",{"d":"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"}],["path",{"d":"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"}]],"Music":[["path",{"d":"M9 18V5l12-2v13"}],["circle",{"cx":"6","cy":"18","r":"3"}],["circle",{"cx":"18","cy":"16","r":"3"}]],"Square":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}]],"Undo":[["path",{"d":"M3 7v6h6"}],["path",{"d":"M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"}]],"Redo":[["path",{"d":"M21 7v6h-6"}],["path",{"d":"M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"}]],"ArrowRight":[["path",{"d":"M5 12h14"}],["path",{"d":"m12 5 7 7-7 7"}]],"Speech":[["path",{"d":"M8.8 20v-4.1l1.9.2a2.3 2.3 0 0 0 2.164-2.1V8.3A5.37 5.37 0 0 0 2 8.25c0 2.8.656 3.054 1 4.55a5.77 5.77 0 0 1 .029 2.758L2 20"}],["path",{"d":"M19.8 17.8a7.5 7.5 0 0 0 .003-10.603"}],["path",{"d":"M17 15a3.5 3.5 0 0 0-.025-4.975"}]],"Section":[["path",{"d":"M16 5a4 3 0 0 0-8 0c0 4 8 3 8 7a4 3 0 0 1-8 0"}],["path",{"d":"M8 19a4 3 0 0 0 8 0c0-4-8-3-8-7a4 3 0 0 1 8 0"}]],"FileText":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M10 9H8"}],["path",{"d":"M16 13H8"}],["path",{"d":"M16 17H8"}]],"Trash2":[["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],"Dot":[["circle",{"cx":"12.1","cy":"12.1","r":"1"}]],"Table":[["path",{"d":"M12 3v18"}],["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M3 15h18"}]],"Triangle":[["path",{"d":"M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"}]],"Scroll":[["path",{"d":"M19 17V5a2 2 0 0 0-2-2H4"}],["path",{"d":"M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"}]],"Type":[["path",{"d":"M12 4v16"}],["path",{"d":"M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"}],["path",{"d":"M9 20h6"}]]});

;
(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MeleteMicrophoneCheck = api;
})(typeof window === "object" ? window : globalThis, function() {
  "use strict";

  function microphoneNavigator(view) {
    // Firefox Android rejects microphone requests from about:srcdoc. Let our
    // same-origin collection page request permission; the player owns the stream.
    try {
      if (view.frameElement?.hasAttribute("data-melete-collection-player")
        && view.parent !== view && view.parent.origin === view.origin) {
        return view.parent.navigator;
      }
    } catch { /* Unrelated cross-origin embeds use their own permission policy. */ }
    return view.navigator;
  }
  const mediaDevicesFor = view => microphoneNavigator(view).mediaDevices;

  const processingKeys = ["echoCancellation", "noiseSuppression", "autoGainControl"];
  function rawAudioConstraints(deviceId = "") {
    return {audio: {...(deviceId ? {deviceId: {exact: deviceId}} : {}),
      channelCount: {ideal: 1}, latency: {ideal: 0},
      ...Object.fromEntries(processingKeys.map(key => [key, {exact: false}]))}};
  }
  function captureProfile(track) {
    const settings = track?.getSettings?.() || {};
    return {version: 1, policy: "unprocessed", ...Object.fromEntries(processingKeys.map(key =>
      [key, typeof settings[key] === "boolean" || typeof settings[key] === "string" ? settings[key] : null])),
      sampleRate: settings.sampleRate ?? null, channelCount: settings.channelCount ?? null};
  }
  function verifyRawInput(stream) {
    const tracks = stream.getAudioTracks(), profile = captureProfile(tracks[0]);
    if (!tracks.length || processingKeys.some(key => profile[key] !== false && profile[key] !== null)) {
      stream.getAudioTracks().forEach(track => track.stop());
      const error = new Error("This input still applies voice processing. Recording was blocked; choose an unprocessed microphone input.");
      error.name = "RawAudioUnavailableError";
      throw error;
    }
    return profile;
  }

  class Level {
    constructor(now = 0) {
      this.started = now;
      this.last = now;
      this.db = -60;
      this.clipUntil = -Infinity;
    }
    sample(samples, now, {muted = false} = {}) {
      let power = 0, sum = 0, peak = 0;
      for (const value of samples) {
        const sample = Number.isFinite(value) ? value : 0;
        sum += sample; power += sample * sample;
        peak = Math.max(peak, Math.abs(sample));
      }
      const n = Math.max(1, samples.length);
      const rms = Math.sqrt(Math.max(0, power / n - (sum / n) ** 2));
      const db = muted ? -60 : Math.max(-60, Math.min(0, 20 * Math.log10(Math.max(rms, 1e-6))));
      // Fast attack, short release, and a one-second clipping hold keep brief
      // syllables and overloads visible without treating pauses as failures.
      this.db = muted ? -60 : Math.max(db, this.db - Math.max(0, now - this.last) * 0.06);
      if (!muted && peak >= 0.999) this.clipUntil = now + 1000;
      this.last = now;
      const state = muted ? "muted" : now < this.clipUntil ? "clipping"
        : this.db > -45 ? "signal" : this.db > -60 ? "quiet"
          : now - this.started < 1200 ? "listening" : "silent";
      return {state, db: this.db, percent: (this.db + 60) / 60 * 100};
    }
  }

  const labels = {listening: "Listening...", silent: "No signal", quiet: "Quiet input",
    signal: "Input detected", clipping: "Clipping", muted: "Input muted"};

  class Check {
    constructor({dialog, trigger, acquire, release, choose, busy, failureMessage, refresh, inline = false, select, passive = false}) {
      Object.assign(this, {dialog, trigger, acquire, release, choose, busy, failureMessage, refresh, inline, passive});
      this.select = select || dialog.querySelector("select");
      this.status = dialog.querySelector("[role=status]");
      this.meter = dialog.querySelector("[role=meter]");
      this.fill = dialog.querySelector(".mic-check-fill");
      this.readout = dialog.querySelector("output");
      this.device = dialog.querySelector(".mic-check-device");
      this.retry = dialog.querySelector(".mic-check-retry");
      this.generation = 0;
      this.active = false;
      trigger.addEventListener("click", () => {
        if (this.passive) return;
        if (this.inline) {
          if (this.busy()) return;
          if (this.active) { this.close(); return; }
        } else dialog.showModal();
        void this.start();
      });
      dialog.querySelector(".mic-check-close")?.addEventListener("click", () => this.close());
      if (!inline) dialog.addEventListener("close", () => { if (!dialog.open) this.stop(); });
      this.retry?.addEventListener("click", () => { void this.start(); });
      this.select.addEventListener("change", () => {
        if (this.busy() || this.requesting) return;
        const selected = this.select.value;
        const restart = !this.passive && (!this.inline || this.active || this.dialog.dataset.state === "error");
        this.stop();
        this.choose(selected);
        if (restart) void this.start();
      });
      if (inline) this.paint("idle", passive ? "Mic off" : "Test input");
    }
    syncSelector(original) {
      if (this.select !== original) {
        this.select.replaceChildren(...Array.from(original.options, option => option.cloneNode(true)));
        this.select.value = original.value;
      }
      this.select.disabled = this.busy() || this.requesting;
      this.select.title = this.busy() ? "Stop Sing and recording to change microphone" : "Microphone input";
    }
    paint(state, text = labels[state], db = -60, percent = 0) {
      this.dialog.dataset.state = state;
      const visible = this.inline && state === "error" ? "Input unavailable"
        : this.inline && state === "requesting" ? "Connecting..." : text;
      if (this.status.textContent !== visible) this.status.textContent = visible;
      this.meter.setAttribute("aria-valuenow", String(Math.round(db)));
      this.meter.setAttribute("aria-valuetext", `${text}; ${db <= -60 ? "below -60" : db.toFixed(0)} dBFS`);
      this.fill.style.transform = `scaleX(${percent / 100})`;
      this.readout.textContent = this.inline && ["idle", "error", "requesting"].includes(state) ? ""
        : db <= -60 ? "< -60 dBFS" : `${db.toFixed(0)} dBFS`;
      if (this.inline) {
        if (this.passive) {
          this.trigger.title = [this.inputLabel, text].filter(Boolean).join("; ");
          return;
        }
        const action = this.active ? "Stop microphone check" : state === "error" ? "Retry microphone check" : "Test microphone input";
        this.trigger.setAttribute("aria-pressed", String(this.active));
        this.trigger.setAttribute("aria-label", action);
        this.trigger.title = [this.inputLabel, text, this.busy() ? "Recording input" : action].filter(Boolean).join("; ");
      }
    }
    stop() {
      this.generation++;
      this.active = false;
      this.requesting = false;
      clearTimeout(this.timer);
      try { this.source?.disconnect(this.analyser); } catch {}
      this.source = this.analyser = null;
      this.release();
    }
    close() {
      this.stop();
      if (this.inline) {
        this.select.disabled = this.busy();
        this.inputLabel = "";
        this.paint("idle", this.passive ? "Mic off" : "Test input");
      } else if (this.dialog.open) this.dialog.close();
    }
    fail(message) {
      this.stop();
      this.select.disabled = this.busy();
      this.paint("error", message);
      if (this.retry) this.retry.hidden = false;
    }
    async start() {
      // Recording and metering share one live source. Starting recording must
      // not tear down a running meter (and release that source underneath it).
      if (this.active && (this.requesting || this.source)) return;
      this.stop();
      const generation = this.generation;
      this.active = this.requesting = true;
      this.select.disabled = true;
      if (this.retry) this.retry.hidden = true;
      if (this.device) this.device.textContent = "";
      this.inputLabel = "";
      this.paint("requesting", "Waiting for microphone...");
      try {
        if (this.refresh) await this.refresh();
        if (generation !== this.generation) return;
        const {source, context, track} = await this.acquire();
        if (generation !== this.generation) { this.release(); return; }
        this.requesting = false;
        this.select.disabled = this.busy();
        this.inputLabel = track.label || "Microphone";
        if (this.device) this.device.textContent = this.inputLabel;
        this.source = source;
        this.analyser = context.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.smoothingTimeConstant = 0;
        source.connect(this.analyser);
        const samples = new Float32Array(this.analyser.fftSize), level = new Level(performance.now());
        const tick = () => {
          if (generation !== this.generation) return;
          if (track.readyState !== "live") { this.fail("Microphone disconnected"); return; }
          if (context.state !== "running") {
            if (!this.passive) { this.fail("Microphone audio interrupted"); return; }
            this.paint("idle", "Paused");
            this.timer = setTimeout(tick, 100);
            return;
          }
          this.analyser.getFloatTimeDomainData(samples);
          const result = level.sample(samples, performance.now(), {muted: track.muted});
          this.paint(result.state, labels[result.state], result.db, result.percent);
          this.timer = setTimeout(tick, 50);
        };
        tick();
      } catch (error) {
        if (generation === this.generation) {
          this.fail(this.failureMessage(error));
          try { if (this.refresh) await this.refresh(); } catch {}
          this.select.disabled = this.busy();
        }
      }
    }
  }
  // Long, tapered sweeps buy processing gain without changing device volume.
  function timingChirp(rate, descending=false, phase=0) {
    const duration=.144, data=new Float32Array(Math.round(duration*rate));
    const from=descending?3000:900, to=descending?900:3000;
    for(let i=0;i<data.length;i++){const t=i/rate;data[i]=.10*Math.sin(Math.PI*i/data.length)**2*
      Math.sin(phase+2*Math.PI*(from*t+.5*(to-from)/duration*t*t));}
    return data;
  }
  function chirpReadings(samples,rate,starts,directions=[]) {
    const hz=8000, input=new Float32Array(Math.floor(samples.length*hz/rate));
    let previous=0;
    for(let i=0;i<input.length;i++){
      const lo=Math.floor(i*rate/hz), hi=Math.max(lo+1,Math.floor((i+1)*rate/hz));
      let sum=0;for(let j=lo;j<hi;j++)sum+=samples[j]||0;
      const mean=sum/(hi-lo);input[i]=mean-previous;previous=mean;
    }
    return starts.map((time,k)=>{
      const sin=timingChirp(hz,directions[k]), cos=timingChirp(hz,directions[k],Math.PI/2);
      const energy=sin.reduce((s,v)=>s+v*v,0), first=Math.round(time*hz);
      const n=Math.min(Math.round(.55*hz)+1,input.length-first-sin.length+1);
      if(first<0||n<2)return {accepted:false,reason:"capture too short"};
      const scores=new Float32Array(n);let power=0,best=0,second=0;
      for(let i=0;i<sin.length;i++)power+=input[first+i]**2;
      for(let j=0;j<n;j++){
        let a=0,b=0;for(let i=0;i<sin.length;i++){const v=input[first+j+i];a+=sin[i]*v;b+=cos[i]*v;}
        scores[j]=power>1e-14?Math.hypot(a,b)/Math.sqrt(energy*power):0;
        if(scores[j]>scores[best])best=j;
        if(j+1<n)power+=input[first+j+sin.length]**2-input[first+j]**2;
      }
      for(let j=0;j<n;j++)if(Math.abs(j-best)>hz*.012)second=Math.max(second,scores[j]);
      const floor=new Float32Array(scores).sort()[Math.floor(n/2)], peak=scores[best];
      const distinct=peak>second*1.45, audible=peak>.12 && peak>6*floor;
      return {seconds:best/hz,peak,accepted:audible && distinct,
        reason:!audible?"chirp not distinguishable from noise":!distinct?"ambiguous echo":""};
    });
  }
  function measuredLatency(samples,rate,starts) {
    const peaks=chirpReadings(samples,rate,starts).filter(p=>p.accepted).map(p=>p.seconds);
    if(peaks.length<2)return null;
    const consistent=peaks.map(p=>peaks.filter(q=>Math.abs(p-q)<=.012)).sort((a,b)=>b.length-a.length)[0];
    if(consistent.length<2)return null;
    return Math.round(1000*consistent.reduce((s,v)=>s+v,0)/consistent.length)/1000;
  }
  function calibration(samples,rate,starts,now=Date.now()){
    return fitChirps(chirpReadings(samples,rate,starts),now);
  }
  function fitChirps(readings,now=Date.now()){
    if(![3,4].includes(readings.length) || readings.some(p=>!p.accepted))return null;
    const peaks=readings.slice(0,3).map(p=>p.seconds).sort((a,b)=>a-b);
    if(peaks[2]-peaks[0]>.012)return null;
    if(readings.length===4){
      const residualMs=Math.round((readings[3].seconds-peaks[1])*1000);
      if(Math.abs(readings[3].seconds-peaks[1])>.012)return null;
      return {seconds:peaks[1],spreadMs:Math.round((peaks[2]-peaks[0])*1000),residualMs,measuredAt:now};
    }
    return {seconds:peaks[1],spreadMs:Math.round((peaks[2]-peaks[0])*1000),measuredAt:now};
  }
  // A group ID can rotate on reload. Use it only to join the default alias to
  // an unambiguous physical device in this enumeration, never as a saved ID.
  function physicalEndpoint(devices,kind,requested) {
    if(requested!=null && typeof requested!=="string")return "";
    const id=requested || "default", alias=id==="default" || id==="communications";
    if(!alias)return id;
    const list=devices.filter(d=>d.kind===kind), proxy=list.find(d=>d.deviceId===id);
    if(!proxy)return "";
    const physical=list.filter(d=>d.deviceId && !["default","communications"].includes(d.deviceId));
    const group=physical.filter(d=>proxy.groupId && d.groupId===proxy.groupId);
    if(group.length===1)return group[0].deviceId;
    const named=(group.length?group:physical).filter(d=>d.label &&
      (proxy.label===d.label || proxy.label?.endsWith(" - "+d.label)));
    return named.length===1 ? named[0].deviceId : "";
  }
  function timingRouteKey(devices,input,sink,rates,epoch,liveId) {
    if(!input || !rates.every(v=>v>0) || sink!=null && typeof sink!=="string")return null;
    const mic=physicalEndpoint(devices,"audioinput",input.deviceId);
    const output=physicalEndpoint(devices,"audiooutput",sink);
    if(mic && output)return "melete:roundtrip:v3:"+JSON.stringify([mic,output,...rates]);
    const group=(kind,id)=>devices.find(d=>d.kind===kind && d.deviceId===(id||"default"))?.groupId;
    const source=mic || input.groupId || group("audioinput",input.deviceId) || liveId;
    if(!source)return null;
    // Browsers need not enumerate the active system output. Never persist a
    // correction for that anonymous route or reuse it after a device change.
    return "session:"+JSON.stringify([source,output || group("audiooutput",sink) || null,...rates,epoch]);
  }
  function isQc35II(label) {return /\b(?:quietcomfort|qc)[\s-]*35[\s-]*(?:ii|2)\b/i.test(label||"");}
  function timingHint(labels,seconds,previouslyMeasured) {
    if(previouslyMeasured)return "Audio setup changed. Use the stopwatch to measure it before judging entrances.";
    if(labels.some(s=>isQc35II(s) || /bluetooth|airpods|galaxy buds|pixel buds|hands[- ]free/i.test(s||"")))
      return "Headset timing is estimated. Pause and use the stopwatch before judging entrances.";
    if(seconds>=.08)return "Audio timing is estimated. Pause and use the stopwatch before judging entrances.";
    return "";
  }
  function timingProfile(settings,input,output) {
    const numeric=v=>Number.isFinite(v) && v>=0 ? v : null;
    const flag=v=>typeof v==="boolean" || typeof v==="string" ? v : null;
    return {version:1,rates:[numeric(input?.sampleRate),numeric(output?.sampleRate),numeric(settings?.sampleRate)],
      channels:numeric(settings?.channelCount),processing:[settings?.echoCancellation,settings?.noiseSuppression,settings?.autoGainControl].map(flag),
      latency:[settings?.latency,output?.baseLatency,output?.outputLatency].map(numeric)};
  }
  function sameProfile(a,b) {
    return a?.version===1 && b?.version===1 &&
      a.rates?.[0]>0 && a.rates?.[1]>0 && JSON.stringify(a.rates)===JSON.stringify(b.rates) &&
      a.channels===b.channels && JSON.stringify(a.processing)===JSON.stringify(b.processing) &&
      a.latency?.length===3 && b.latency?.length===3 &&
      a.latency.every((v,i)=>v===b.latency[i] || Number.isFinite(v) && Number.isFinite(b.latency[i]) && Math.abs(v-b.latency[i])<=.012);
  }
  function freshCalibration(r,now=Date.now(),profile=null){
    if(!r || !Number.isFinite(r.seconds) || r.seconds<0 || r.seconds>.55 ||
      !Number.isFinite(r.spreadMs) || r.spreadMs<0 || r.spreadMs>12 ||
      !Number.isFinite(r.measuredAt) || now<r.measuredAt)return null;
    if(r.profile || profile)return Number.isFinite(r.residualMs) && Math.abs(r.residualMs)<=12 &&
      sameProfile(r.profile,profile || r.profile) ? r : null;
    return now-r.measuredAt<12*3600000 ? r : null;
  }
  // Compare elapsed audio time, not callback arrival time or sung notes.
  // Requiring consecutive observations rejects block jitter and single stalls.
  function watchClocks(mic,output) {return {mic,output,last:output,deltas:[],warned:false};}
  function clockDivergence(w,mic,output) {
    if(!w || w.warned || !Number.isFinite(mic) || !Number.isFinite(output))return null;
    const step=output-w.last;
    if(step<0 || step>3 || mic<w.mic){Object.assign(w,watchClocks(mic,output));return null;}
    if(step<.9)return null;
    w.last=output;
    const delta=(mic-w.mic)-(output-w.output);
    if(Math.abs(delta)<.030 || Math.sign(delta)!==Math.sign(w.deltas.at(-1)))w.deltas=[];
    if(Math.abs(delta)>=.030)w.deltas.push(delta);
    if(w.deltas.length<5)return null;
    w.warned=true;
    return Math.round([...w.deltas].sort((a,b)=>a-b)[2]*1000);
  }
  // Both clocks are sampled together; a late JS callback must not move score zero.
  function passClock(micNow,outputNow,anchor,base,position,rate,sampleRate,latency) {
    const frame=Math.round((micNow+(anchor-outputNow)+(position-base)/rate)*sampleRate);
    return {frame,position,rate,sampleRate,latency};
  }
  function sampleScoreTime(clock,micTime,analysisLatency) {
    return clock.position+(micTime-clock.frame/clock.sampleRate-analysisLatency-clock.latency)*clock.rate;
  }
  const logKey="melete:audio-diagnostics:v1";
  function deviceEvents(store) {
    try {const rows=JSON.parse(store.getItem(logKey));return Array.isArray(rows)?rows.slice(-40):[];} catch{return [];}
  }
  function deviceEvent(store,event,details) {
    try {store.setItem(logKey,JSON.stringify([...deviceEvents(store),{at:new Date().toISOString(),event,...details}].slice(-40)));}catch{}
  }
  return {Level, Check, mediaDevicesFor, microphoneNavigator, rawAudioConstraints,captureProfile,verifyRawInput,
    timingChirp, measuredLatency, calibration,chirpReadings,fitChirps,timingRouteKey,timingHint,isQc35II,
    physicalEndpoint,timingProfile,freshCalibration,watchClocks,clockDivergence,passClock,sampleScoreTime,deviceEvents,deviceEvent};
});

;
/* Round-trip calibration for the band player's playback and capture clocks. */
(function(root,factory){const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('../template/microphone_check.js'):root.MeleteMicrophoneCheck);
 if(common)module.exports=api;else root.MeleteFullPracticeTiming=api;
})(globalThis,function(mic){
'use strict';
const prefix='solstice:overdub:timing:v1:';
const trackMinMs=-500,trackMaxMs=1000;
function validTrackMs(ms){return Number.isFinite(ms)&&ms>=trackMinMs&&ms<=trackMaxMs;}
class Routes{
 constructor(storage){this.storage=storage;this.epoch=0;this.memory=new Map();}
 changed(){this.epoch++;this.memory.clear();}
 describe(devices,settings,input,output,deviceId,label){
  const key=mic.timingRouteKey(devices,{...settings,deviceId:settings.deviceId||deviceId},
   output.sinkId,[input.sampleRate,output.sampleRate],this.epoch,label||'default input');
  return {key,sessionOnly:!key||key.startsWith('session:'),profile:mic.timingProfile(settings,input,output)};
 }
 read(route,verify=true){
  if(!route?.key)return null;
  const now=Date.now(),fresh=v=>mic.freshCalibration(v,now,verify?route.profile:null);
  const cached=fresh(this.memory.get(route.key));
  if(!route.sessionOnly){try{
   const saved=fresh(JSON.parse(this.storage?.getItem(prefix+route.key)));
   if(saved&&(!cached||saved.measuredAt>=cached.measuredAt))return saved;
  }catch{}}
  return cached;
 }
 save(route,result){
  const value={...result,profile:route.profile};
  if(!route.key||!mic.freshCalibration(value))throw Error('Audio timing could not be verified.');
  this.memory.set(route.key,value);
  if(!route.sessionOnly&&this.storage){try{this.storage.setItem(prefix+route.key,JSON.stringify(value));return true;}catch{}}
  return false;
 }
}
function abortable(promise,signal){
 if(!signal)return promise;
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(new DOMException('Timing check canceled','AbortError'));
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
 });
}
async function measure({input,output,master,createCapture,signal}){
 const offsets=[.35,1.12,1.95,2.74],dirs=[false,true,false,true],sr=input.context.sampleRate;
 const samples=new Float32Array(Math.ceil(3.54*sr)),nodes=[];
 let first=null,last=null,capture,timeout,error,done;
 const ended=()=>fail(Error('Microphone disconnected during measurement.'));
 const arrived=new Promise(resolve=>{done=resolve;});
 function fail(e){error=e;done();}
 input.track.addEventListener?.('ended',ended,{once:true});
 try{
  capture=await createCapture(input.context,input.source,(frame,block)=>{
   if(first===null||error)return;
   const a=Math.max(first,frame),b=Math.min(first+samples.length,frame+block.length);
   if(b<=a)return;
   if(a>(last??first)+Math.round(.03*sr)){fail(Error('Microphone audio was interrupted. Try measuring again.'));return;}
   samples.set(block.subarray(a-frame,b-frame),a-first);last=b;
   if(b===first+samples.length)done();
  },fail);
  signal?.throwIfAborted();
  const buffers=[false,true].map(d=>{
   const data=mic.timingChirp(output.sampleRate,d),b=output.createBuffer(1,data.length,output.sampleRate);
   b.copyToChannel(data,0);return b;
  });
  // Sample the two audio clocks together. Callback arrival times are not recording timestamps.
  const anchor=output.currentTime;first=Math.round(input.context.currentTime*sr);
  for(const [i,delta] of offsets.entries()){
   const n=output.createBufferSource();nodes.push(n);n.buffer=buffers[Number(dirs[i])];n.connect(master);n.start(anchor+delta);
  }
  timeout=setTimeout(()=>fail(Error('Microphone audio stopped during measurement. Try again.')),6000);
  await abortable(arrived,signal);
  if(error)throw error;
  if(input.track.readyState!=='live'||output.state!=='running'||input.context.state!=='running')throw Error('Audio was interrupted. Try measuring again.');
  const readings=mic.chirpReadings(samples,sr,offsets,dirs),result=mic.fitChirps(readings);
  if(!result){const heard=readings.filter(r=>r.accepted).length;
   throw Error(heard===4?'Chirp timings disagreed. Keep the earpiece still and retry.':
    'Heard '+heard+' of 4 chirps. Move an earpiece closer to the selected microphone and retry.');}
  return result;
 }finally{
  clearTimeout(timeout);input.track.removeEventListener?.('ended',ended);
  for(const n of nodes){try{n.stop();n.disconnect();}catch{}}
  await capture?.stop();
 }
}
return {Routes,abortable,measure,trackMinMs,trackMaxMs,validTrackMs};
});

;
/* The full-song studio prefers a real, explicitly chosen input, never loopback. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeleteFullPracticeInput=api;})(globalThis,function(){
 'use strict';
 const samson=d=>/samson|g[ -]?track/i.test(d.label||'');
 const virtual=d=>/blackhole|loopback|soundflower/i.test(d.label||'');
 const inputs=devices=>devices.filter(d=>d.kind==='audioinput'&&d.deviceId&&!['default','communications'].includes(d.deviceId));
 function preferred(devices,device='',explicit=false,allowOther=false){
  const list=inputs(devices);
  if(explicit)return device? devices.find(d=>d.kind==='audioinput'&&d.deviceId===device)||null : {deviceId:'',label:'System default'};
  return list.find(samson)||(allowOther&&list.find(d=>d.label&&!virtual(d)))||
   (allowOther&&devices.find(d=>d.kind==='audioinput'&&d.deviceId==='default'&&d.label&&!virtual(d)))||null;
 }
 async function acquire(media,constraints,{device='',explicit=false,allowOther=false,selected=()=>{}}={}){
  if(!media?.getUserMedia)throw Error('Microphone access requires HTTPS or localhost.');
  let devices=await media.enumerateDevices(),choice=preferred(devices,device,explicit,allowOther),probe=null;
  try{
   // A permission-only probe reveals device labels. It is never connected to
   // the recorder, detector, meter or speakers and is always stopped.
   if(!choice&&!explicit&&!devices.some(d=>d.kind==='audioinput'&&d.label)){
    probe=await media.getUserMedia({...constraints,audio:{...constraints.audio,deviceId:undefined}});
    devices=await media.enumerateDevices();choice=preferred(devices,device,explicit,allowOther);
   }
   if(!choice)throw Error(explicit||allowOther?'No available microphone. Choose a connected input.':'Samson / G-Track is not connected. Check its USB connection or choose another input.');
  }finally{probe?.getTracks().forEach(t=>t.stop());}
  const audio={...constraints.audio};delete audio.deviceId;
  if(choice.deviceId)audio.deviceId={exact:choice.deviceId};
  const stream=await media.getUserMedia({...constraints,audio,video:false});
  const track=stream.getAudioTracks()[0];
  if(!track||!explicit&&virtual(track)){
   stream.getTracks().forEach(t=>t.stop());throw Error('Virtual loopback input was blocked. Choose Samson or another microphone.');
  }
  selected(choice.deviceId||'',track.label||choice.label);
  return stream;
 }
 return {samson,virtual,inputs,preferred,acquire};
});

;
/* Measure-selected loops over an exact recording's source-time map. */
(function(root){'use strict';
function measures(map,duration){
 if(!(duration>0)||!Array.isArray(map?.downbeats)||!map.downbeats.length)return [];
 const starts=map.firstDownbeatIsBarOne?[]:[0];
 for(const t of map.downbeats){
  if(!Number.isFinite(t)||t<0||t>=duration||t<starts.at(-1))return [];
  if(!starts.length||t>starts.at(-1)+.02)starts.push(t);
 }
 return starts.map((start,i)=>{
  const end=starts[i+1]??duration,review=map.meterReview?.bars?.find(b=>Math.abs(b.start-start)<.02);
  const labels=map.times?.flatMap((t,j)=>t>=start-.00001&&t<end-.00001?[map.beatLabels?.[j]]:[])||[];
  return {number:i+1,start,end,meter:review?.meter||(Math.max(...labels.filter(Number.isFinite))===3?'3/4':'4/4')};
 });
}
function at(bars,time){
 let lo=0,hi=bars.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(bars[mid].start<=time+1e-7)lo=mid+1;else hi=mid;}
 return bars[Math.max(0,lo-1)]||null;
}
const minTime=.05;
function mode(state,bars){return !bars.length||state?.mode==='time'?'time':'bars';}
function range(state,bars,duration){
 if(mode(state,bars)==='time'){
  const start=state?.start??0,end=state?.end;
  return Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end<=duration&&end-start>=minTime?{start,end}:null;
 }
 const start=state?.start??1,end=state?.end;
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>bars.length)return null;
 return {start:bars[start-1].start,end:bars[end-1].end};
}
function point(state,kind,number){
 const next={...state,enabled:true,[kind]:number};
 if(kind==='start'&&next.end<number)next.end=null;
 if(kind==='end'&&(next.start??1)>number)next.start=null;
 return next;
}
function timePoint(state,kind,time,duration){
 const n=Math.min(duration,Math.max(0,time));
 if(!Number.isFinite(n)||(kind==='end'?n<minTime:duration-n<minTime))return state;
 const next={...state,mode:'time',[kind]:n,enabled:true};
 if(kind==='start'&&Number.isFinite(next.end)&&next.end-n<minTime)next.end=null;
 if(kind==='end'&&n-(next.start??0)<minTime)next.start=null;
 return next;
}
function whole(state,bars,duration){
 return mode(state,bars)==='time'?{...state,mode:'time',start:0,end:duration,enabled:true}:
  {...state,start:1,end:bars.length,enabled:true};
}
// Taylor's former numbered bars were dotted beats. Preserve the recording
// interval, using time mode only when an old endpoint bisects a new bar.
function pairLegacyBars(stored,pulses,duration){
 if(!stored||stored.barRevision===2)return stored;
 const seconds=(n,end)=>n==null?null:(end&&n===pulses.length?duration:pulses[n-(end?0:1)]);
 function convert(s){
  if([s.start,s.end].some(n=>n!=null&&(!Number.isInteger(n)||n<1||n>pulses.length)))return null;
  if((s.start==null||s.start%2===1)&&(s.end==null||s.end%2===0))
   return {mode:'bars',start:s.start==null?null:(s.start+1)/2,end:s.end==null?null:s.end/2};
  return {mode:'time',start:seconds(s.start,false),end:seconds(s.end,true)};
 }
 const saved={...stored.saved},alt=saved.bars&&convert(saved.bars);
 if(alt?.mode==='bars')saved.bars={start:alt.start,end:alt.end};else delete saved.bars;
 const current=stored.mode==='time'?stored:convert(stored);
 return current?{...stored,...current,saved,barRevision:2}:null;
}
function restore(stored,bars,duration,sourceVersion){
 if(!stored||stored.sourceVersion!==sourceVersion||!(duration>0))return null;
 const unit=mode(stored,bars);
 if(!['time','bars',undefined].includes(stored.mode)||(!bars.length&&stored.mode!=='time'&&(stored.start!=null||stored.end!=null)))return null;
 const valid=n=>n==null||(unit==='time'?Number.isFinite(n)&&n>=0&&n<=duration:Number.isInteger(n)&&n>=1&&n<=bars.length);
 if(!valid(stored.start)||!valid(stored.end))return null;
 if(!bars.length&&!stored.mode&&stored.enabled)return whole({},bars,duration); // Old full-recording loop.
 return {...stored,mode:unit};
}
function switchMode(state,bars,duration){
 if(!bars.length)return state;
 const old=mode(state,bars),unit=old==='bars'?'time':'bars';
 const previous={start:state.start??null,end:state.end??null};
 const saved={...state.saved,[old]:previous};
 const converted=unit==='time'?{start:bars[state.start-1]?.start??null,end:bars[state.end-1]?.end??null}:
  {start:state.start==null?null:at(bars,state.start).number,end:state.end==null?null:at(bars,Math.max(0,state.end-1e-6)).number};
 return {...state,mode:unit,saved,...(saved[unit]||converted)};
}
function timeLabel(t){const n=Math.round(t*100);return Math.floor(n/6000)+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0');}
function position(time,start,end,loop){
 const n=cycle(time,start,end,loop);
 return n?Math.max(start,time-n*(end-start)):Math.min(time,end);
}
function cycle(time,start,end,loop){return loop&&end>start&&time+1e-8>=end?1+Math.floor((time-end+1e-8)/(end-start)):0;}
function bindPoint(button,activate,clear){
 let press=null,suppress=false;
 const cancel=()=>{if(press)clearTimeout(press.timer);press=null;button.classList.remove('holding');};
 button.addEventListener('pointerdown',e=>{
  if(e.button!==0||button.disabled)return;cancel();suppress=false;
  const p={id:e.pointerId,x:e.clientX,y:e.clientY};press=p;button.classList.add('holding');
  p.timer=setTimeout(()=>{if(press!==p)return;suppress=true;cancel();clear();},600);
 });
 window.addEventListener('pointermove',e=>{if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>8){suppress=true;cancel();}});
 window.addEventListener('pointerup',cancel);
 for(const event of ['pointercancel','blur'])window.addEventListener(event,()=>{if(press)suppress=true;cancel();});
 button.addEventListener('pointerleave',()=>{if(press){suppress=true;cancel();}});
 button.addEventListener('click',e=>{if(suppress){suppress=false;e.preventDefault();return;}activate();});
 button.addEventListener('contextmenu',e=>e.preventDefault());
 button.addEventListener('keydown',e=>{if((e.shiftKey&&e.key==='Enter')||e.key==='Delete'||e.key==='Backspace'){e.preventDefault();if(!e.repeat)clear();}});
}
const api={measures,at,range,point,mode,timePoint,whole,restore,pairLegacyBars,switchMode,timeLabel,position,cycle,bindPoint};
root.MeleteFullPracticeLoop=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* Full-recording adapter for Melete's shared detector, audio clock and grading. */
(function(root,factory){const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('../template/take_pitch.js'):root.MeleteTakePitch,
  common?require('../template/microphone_check.js'):root.MeleteMicrophoneCheck,
  common?require('./full_practice_loop.js'):root.MeleteFullPracticeLoop,
  common?require('./full_practice_pitch_rows.js'):root.MeleteFullPracticePitchRows,
  common?require('./full_practice_f0.js'):root.MeleteRecordingF0);
 if(common)module.exports=api;else root.MeleteFullPracticePitch=api;
})(globalThis,function(grade,mic,loops,partRows,f0){
 'use strict';
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 function phraseRole(data,index,chart){
  const cue=data.phraseCues?.[index];
  if(!cue)return data.phraseCues?'solo':'harmony';
  const [section,line,at=0]=cue,entry=chart?.sections?.[section]?.lines?.[line];
  return entry?.spans?.find(s=>at>=s.from&&at<s.to)?.role||entry?.role||'solo';
 }
 function expand(data,hash,shift=0,chart=null){
  if(!data||data.vocalSha256!==hash||data.kind==='reference-f0')return [];
  const notes=[];
  if(data.kind==='bass'){
   for(const [start,end,pitch,lyric,phrase,slurToNext] of data.notes){
    if(!(end>start&&start>=(notes.at(-1)?.end||0)&&end<=data.seconds&&Number.isInteger(pitch)&&pitch>=0&&pitch<=127))throw Error('Invalid bass staff');
    notes.push({start,end,pitch:pitch+shift,lyric,phrase,slurToNext,role:'bass'});
   }
   return notes;
  }
  for(const [p,phrase] of data.phrases.entries()){
   const role=phraseRole(data,p,chart);if(role==='solo')continue;
   const patternName=data.rolePatterns?.[phrase.pattern]?.[role]||phrase.pattern;
   const pattern=data.patterns[patternName],times=phrase.times;
   if(!pattern||times.length!==pattern.length+1)throw Error('Invalid harmony phrase');
   for(let i=0;i<pattern.length;i++){
    const [pitch,lyric]=pattern[i],start=times[i],end=times[i+1];
    if(!Number.isInteger(pitch)||pitch<0||pitch>127||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>data.seconds||start<(notes.at(-1)?.end||0)-1e-7)throw Error('Invalid harmony timing');
    notes.push({start,end,pitch:pitch+shift,lyric,phrase:p,pattern:patternName,role,
     slurToNext:i+1<pattern.length&&pattern[i+1][1]===''});
   }
  }
  return notes;
 }
 function nearest(notes,x,y,geometry){
  let best=null,distance=Infinity;
  for(const note of notes){
   const left=geometry.x(note.start),right=geometry.x(note.end),cy=geometry.y(note.pitch);
   if(right<geometry.left||left>geometry.right)continue;
   const d=Math.hypot(Math.max(left-x,0,x-right),cy-y);
   if(d<distance){best=note;distance=d;}
  }
  return best;
 }
 function target(notes,time){
  let lo=0,hi=notes.length;
  while(lo<hi){const m=(lo+hi)>>1;if(notes[m].start<=time)lo=m+1;else hi=m;}
  const n=notes[lo-1];return n&&time<n.end?n:null;
 }
 function errorColor(error){
  const a=clamp((Math.abs(error)-10)/40,0,1);
  return `rgb(${Math.round(32+223*a)},${Math.round(216*(1-a))},${Math.round(70*(1-a))})`;
 }
 function assess(frames,notes,from,to){
  if(!(to>from))return null;
  const rows=notes.filter(n=>n.end>from&&n.start<to).map(n=>[Math.max(from,n.start),Math.min(to,n.end),[n.pitch]]);
  if(!rows.length||to<=0)return null;
  return grade.scoreFrames(frames,{version:grade.VERSION,fingerprint:'full-song-harmony',part:0,rate:1,seconds:Math.max(to,.001),latency:0,notes:rows},to);
 }
 function outputTime(context,now=performance.now()){
  const stamp=context.getOutputTimestamp?.();
  if(stamp?.contextTime>0&&stamp.performanceTime>0&&now-stamp.performanceTime>=0&&now-stamp.performanceTime<500)
   return clamp(stamp.contextTime+(now-stamp.performanceTime)/1000,0,context.currentTime);
  return Math.max(0,context.currentTime-(context.baseLatency||0)-(context.outputLatency||0));
 }
 function sourceTime(contextTime,{anchor,from,rate,end,loop,loopStart=0}){
  const t=from+Math.max(0,contextTime-anchor)*rate;
  return loops.position(t,loopStart,end,loop);
 }
 class Trace{
  constructor(){this.reset(0);}
  reset(from){this.from=from;this.to=from;this.frames=[];this.lastEnd=from;}
  append(frame){
   if(frame.end<=this.from||frame.start<this.lastEnd-.5)return false;
   const start=Math.max(this.from,this.lastEnd,frame.start),end=frame.end;
   if(end<=start)return false;
   this.frames.push({...frame,start,end});this.lastEnd=end;this.to=end;return true;
  }
 }
 let runtime;
 class Sampler{
  constructor({observe,fail,wrap=()=>{}}){Object.assign(this,{observe,fail,wrap});this.generation=0;this.timer=null;}
  async prepare(input,playback){
   this.detach();const token=++this.generation;
   runtime??=fetch('vendor/pitchy-browser.js').then(r=>{if(!r.ok)throw Error('Pitch detector unavailable');return r.text();}).catch(e=>{runtime=null;throw e;});
   const text=await runtime;if(token!==this.generation)return;
   const url=URL.createObjectURL(new Blob([MeleteLivePitch.workerSource(text)],{type:'text/javascript'}));
   try{this.channel=new MeleteLivePitch.Channel(new Worker(url),(result,meta,cost)=>this.accept(result,meta,cost),e=>{this.stop();this.fail(e);});}
   finally{URL.revokeObjectURL(url);}
   this.input=input;this.playback=playback;this.analyser=input.context.createAnalyser();this.analyser.fftSize=4096;
   this.buffer=new Float32Array(4096);input.source.connect(this.analyser);
  }
  start(transport){
   this.stop();if(!this.channel||!this.input)return;
   this.transport=transport;this.lastTime=null;this.previous=null;this.lastCycle=null;this.interval=10;
   const {context,track}=this.input,p=this.playback;
   const latency=this.input.latency??(Math.max(0,Number(track?.getSettings?.().latency)||0)+(p.baseLatency||0)+(p.outputLatency||0));
   this.clock=mic.passClock(context.currentTime,p.currentTime,transport.anchor,transport.from,transport.from,transport.rate,context.sampleRate,latency);
   this.active=true;this.poll();
  }
  poll(){
   if(!this.active)return;
   try{
    const {context,track}=this.input,now=context.currentTime,sr=context.sampleRate;
    if(track.readyState==='ended')throw Error('Microphone disconnected. Reconnect Samson and press Play to retry.');
    if(context.state!=='running'||!track.enabled||track.muted){this.lastTime=null;this.previous=null;}
    else if(!this.channel.pending&&(this.lastTime===null||now-this.lastTime>=128/sr)){
     this.analyser.getFloatTimeDomainData(this.buffer);
     const real=mic.sampleScoreTime(this.clock,now,this.buffer.length/(2*sr)),{end,loop,rate,loopStart=0}=this.transport;
     const cycle=loops.cycle(real,loopStart,end,loop);
     if(this.lastCycle!==null&&cycle!==this.lastCycle){this.channel.invalidate();this.previous=null;this.wrap();}
     this.lastCycle=cycle;
     const at=loops.position(real,loopStart,end,loop);
     const width=Math.min(.04,this.lastTime===null?.01:now-this.lastTime)*rate;
     const discontinuous=this.lastTime===null||now-this.lastTime>.15;this.lastTime=now;
     let energy=0;for(const v of this.buffer)energy+=v*v;
     const meta={start:at-width/2,end:Math.min(end,at+width/2),discontinuous,voiced:Math.sqrt(energy/this.buffer.length)>=.001};
     this.channel.submit(this.buffer,{sampleRate:sr,previous:this.previous,minimum:55,maximum:1200},meta);
    }
   }catch(e){this.stop();this.fail(e);return;}
   this.timer=setTimeout(()=>this.poll(),this.interval);
  }
  accept([frequency,clarity],frame,cost){
   if(!this.active)return;
   this.interval=clamp(Math.max(cost*2,this.interval*.97),10,60);
   const cents=frame.voiced&&clarity>=.85&&frequency>=55&&frequency<=1200?(69+12*Math.log2(frequency/440))*100:null;
   this.previous=cents;this.observe({start:frame.start,end:frame.end,cents,discontinuous:frame.discontinuous,live:true});
  }
  stop(){this.active=false;clearTimeout(this.timer);this.timer=null;this.channel?.invalidate();}
  detach(){this.stop();this.generation++;this.channel?.close();this.channel=null;
   try{if(this.analyser)this.input?.source.disconnect(this.analyser);}catch{}
   this.analyser=null;this.input=null;
  }
 }
 const NS='http://www.w3.org/2000/svg';
 function svg(tag,attrs,text){const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
 const name=p=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][((p%12)+12)%12]+(Math.floor(p/12)-1);
 const clock=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
 class View{
  constructor({root,viewport,stage,score,canvas,cursor,phrases,stats,seek,preview=()=>{},canPreview=()=>true,chordName=s=>s}){
   Object.assign(this,{root,viewport,stage,score,canvas,cursor,phrases,stats,seek,preview,canPreview,chordName});this.trace=new Trace();this.notes=[];this.bars=[];this.beats=[];this.loop=null;this.scale=100;this.stretch=100;this.shift=0;this.time=0;this.lastPaint=0;this.manual=false;
   viewport.addEventListener('scroll',()=>{this.cancelPreview();if(this.wrapped)return;this.dirty=true;if(!this.scrollPaint)this.scrollPaint=requestAnimationFrame(()=>{this.scrollPaint=null;this.paintTrace();});});
   window.matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>this.paintTrace());
   viewport.addEventListener('wheel',()=>{this.manual=true;},{passive:true});
   viewport.addEventListener('touchmove',()=>{this.manual=true;},{passive:true});
   viewport.addEventListener('pointerdown',e=>this.press(e));
   viewport.addEventListener('pointermove',e=>{if(!this.gesture&&e.pointerType!=='touch')this.highlight(this.canPreview()?this.noteAt(e):null,false);});
   viewport.addEventListener('pointerleave',()=>{if(!this.gesture)this.highlight(null,false);});
   viewport.addEventListener('keydown',e=>{if(!['Enter',' '].includes(e.key)||e.repeat||!this.canPreview())return;e.preventDefault();e.stopPropagation();this.keyboard=true;const n=this.hover||target(this.notes,this.time)||this.notes.find(n=>n.start>=this.time);if(n){this.highlight(n,true);this.preview(n);}});
   viewport.addEventListener('keyup',e=>{if(this.keyboard&&['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();this.cancelPreview();}});
   viewport.addEventListener('blur',()=>this.cancelPreview());
   window.addEventListener('blur',()=>this.cancelPreview());
   document.addEventListener('visibilitychange',()=>{if(document.hidden){this.cancelPreview();this.saveComp();}});
   window.addEventListener('pagehide',()=>this.saveComp());
   phrases.onchange=()=>{const p=phrases.value!==''&&this.data?.phrases[Number(phrases.value)];if(p)seek(Math.max(0,p.times[0]-.8));};
   this.resize=new ResizeObserver(()=>{
    if(!this.data||!viewport.clientWidth||this.renderWidth===viewport.clientWidth)return;
    this.render();if(this.data.kind==='bass')this.move(this.time,false,!this.manual);
   });this.resize.observe(viewport);
  }
  noteAt(e){
   if(!this.data)return null;const r=this.stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
   if(this.wrapped){
    const row=this.wrapped.atY(y),ink=e.target.closest?.('g[data-start]');
    if(ink&&this.score.contains(ink))return this.notes.find(n=>n.start===Number(ink.dataset.start));
    if(!row.range||y<row.pitchTop-9||y>row.pitchBottom+9)return null;
    const n=nearest(row.notes.map(w=>w.n),x,y,{x:t=>row.x(this.wrapped.quarter(t)),y:row.y,left:row.x(row.q),right:row.x(row.z)});
    return n&&x>=row.x(Math.max(row.q,this.wrapped.quarter(n.start)))-6&&x<=row.x(Math.min(row.z,this.wrapped.quarter(n.end)))+6?n:null;
   }
   if(!this.x)return null;
   if(y<this.top-12||y>this.bottom+10)return null;
   const note=nearest(this.notes,x,y,{x:this.x,y:this.y,left:this.viewport.scrollLeft,right:this.viewport.scrollLeft+this.viewport.clientWidth});
   return this.data.kind==='bass'&&note&&(x<this.x(note.start)-7||x>this.x(note.end)+7)?null:note;
  }
  highlight(note,held){
   this.hover=note;
   for(const group of this.score.querySelectorAll('g[data-start]')){
    const active=note&&Number(group.dataset.start)===note.start;
    group.classList.toggle('note-hover',!!active&&!held);group.classList.toggle('note-held',!!active&&held);
   }
  }
  cancelPreview(){this.gesture?.abort();this.gesture=null;this.keyboard=false;this.preview(null);this.highlight(null,false);}
  press(e){
   if(e.button!==0||!this.data||!this.canPreview())return;
   this.cancelPreview();const bar=(this.data.bars||this.bars).find(b=>b.number===Number(e.target.closest?.('[data-measure]')?.dataset.measure));
   const cue=e.target.closest?.('[data-syllable]'),initial=bar||cue?null:this.noteAt(e),controller=new AbortController(),started=e.timeStamp,x=e.clientX,y=e.clientY;
   this.gesture=controller;let held=initial,moved=false;
   if(initial){this.highlight(initial,true);this.preview(initial);}
   const finish=()=>this.cancelPreview();
   window.addEventListener('pointermove',next=>{if(next.pointerId!==e.pointerId)return;
    if(Math.hypot(next.clientX-x,next.clientY-y)>8)moved=true;
    if(moved&&e.pointerType==='touch'){this.manual=true;finish();return;}
    if(initial){const n=this.noteAt(next);if(n!==held){held=n;this.highlight(n,true);this.preview(n);}}
   },{signal:controller.signal});
   window.addEventListener('pointerup',next=>{if(next.pointerId!==e.pointerId)return;const tap=!moved&&next.timeStamp-started<250;finish();
    if(tap){const r=this.stage.getBoundingClientRect(),row=this.wrapped?.atY(next.clientY-r.top);
     this.seek(cue?Number(cue.dataset.time):bar?(row?Math.max(row.start,bar.start):bar.start):initial?(row?Math.max(row.start,initial.start):initial.start):
      row?this.wrapped.timeAt(row,next.clientX-r.left):clamp((next.clientX-r.left-40)/this.pps,0,this.data.seconds));}
   },{signal:controller.signal});
   for(const event of ['pointercancel','lostpointercapture'])window.addEventListener(event,finish,{signal:controller.signal});
   this.viewport.addEventListener('contextmenu',event=>event.preventDefault(),{signal:controller.signal});
  }
  get available(){return !!(this.reference||this.notes.length);}
  setData(data,hash,chart=null,core=null,edit=null){
   this.cancelPreview();this.saveComp();this.reference=null;this.comp=null;this.keyCore=core;
   this.cues=[];this.cueNodes=[];this.currentCue=-1;
   if(data?.kind==='reference-f0'){
    const full=f0.tunedReference(f0.decode(data,hash),data.hop,data.tuning);
    ({data,reference:this.reference}=f0.project(data,full,edit));this.pcs=f0.scale(data,0);this.cues=data.syllables||[];
    if(!data.phrases.length){
     const first=this.reference.findIndex(c=>c>0);
     if(first>=0)data={...data,phrases:[{label:'First vocal',times:[first*data.hop]}]};
    }
    let storage;try{storage=window.localStorage;}catch{}
    this.comp=new f0.Comp(data,core.nearestNote,storage,this.reference);
   }
   this.root.querySelector('.f0-unsaved').hidden=!this.comp||this.comp.saved;
   this.data=data;this.hash=hash;this.chart=chart;this.shift=0;this.notes=expand(data,hash,0,chart);this.root.hidden=!this.available;this.trace.reset(0);
   this.root.toggleAttribute('data-reference',!!this.reference);
   this.wrapped=null;this.loopLayer=null;this.x=null;this.y=null;this.followed=null;
   this.viewport.toggleAttribute('data-wrapped',data?.kind==='bass');
   this.phrases.replaceChildren();
   if(!this.available){this.data=null;return;}
   this.phrases.append(new Option('Jump to vocal entry',''));
   const sounding=new Set(this.notes.map(n=>n.phrase));
   data.phrases.forEach((p,i)=>{if(this.reference||sounding.has(i))this.phrases.append(new Option(`${clock(p.times[0])} ${p.label}`,i));});
   this.root.querySelector('h2').title=data.provenance;this.manual=false;this.render();this.move(0,false,true);this.paintStats();
  }
  setMeasures(bars,beats=[]){this.bars=bars;this.beats=beats;if(this.data)this.render();}
  setLoop(range,enabled){
   this.loop=range?{...range,enabled}:null;
   if(this.wrapped){
    for(const r of this.wrapped.rows){
     r.loop.replaceChildren();if(!range||range.end<=r.start||range.start>=r.end)continue;
     const x=t=>r.x(this.wrapped.quarter(t)),a=x(Math.max(r.start,range.start)),b=x(Math.min(r.end,range.end));
     const top=r.top+18,end=(r.range?r.pitchBottom+6:r.bottom);
     r.loop.append(svg('rect',{x:a,y:top,width:b-a,height:end-top,class:'practice-loop-band'+(enabled?'':' is-disabled')}));
     for(const t of [range.start,range.end])if(t>=r.start&&t<=r.end)r.loop.append(svg('line',{x1:x(t),x2:x(t),y1:top,y2:end,class:'practice-loop-edge',opacity:enabled?1:.35}));
    }return;
   }
   if(!this.loopLayer||!this.x)return;
   this.loopLayer.replaceChildren();if(!range)return;
   const {start,end}=range;
   this.loopLayer.append(svg('rect',{x:this.x(start),y:20,width:(end-start)*this.pps,height:this.bottom-10,class:'practice-loop-band'+(enabled?'':' is-disabled')}));
   for(const t of [start,end])this.loopLayer.append(svg('line',{x1:this.x(t),x2:this.x(t),y1:20,y2:this.bottom+10,class:'practice-loop-edge',opacity:enabled?1:.35}));
  }
  settings(scale,stretch,shift){
   const keyChanged=this.shift!==shift;this.scale=scale;this.stretch=stretch;this.shift=shift;
   if(!this.data)return;
   this.notes=expand(this.data,this.hash,shift,this.chart);
   if(this.reference)this.pcs=f0.scale(this.data,shift);
   if(keyChanged&&!this.comp)this.clear(this.time);this.render();this.move(this.time,false,true);
  }
  begin(from){this.trace.reset(from);this.comp?.begin(from);this.manual=false;this.followed=null;this.dirty=true;this.paintStats();}
  saveComp(){clearTimeout(this.saveTimer);this.saveTimer=null;if(this.comp)this.root.querySelector('.f0-unsaved').hidden=this.comp.flush();}
  clear(from=this.time){this.trace.reset(from);this.comp?.clear(from);this.saveComp();this.dirty=true;this.paintTrace();this.paintStats();}
  observe(frame){
   if(this.comp){
    if(this.comp.write(frame,this.shift)){this.dirty=true;this.saveTimer??=setTimeout(()=>this.saveComp(),1000);}
   }else if(this.trace.append(frame))this.dirty=true;
  }
  partScroller(){
   if(getComputedStyle(this.viewport).overflowY==='auto')return this.viewport;
   return this.viewport.closest('main');
  }
  followRow(r,force){
   const owner=this.partScroller();if(!owner)return;
   const rect=owner.getBoundingClientRect(),stage=this.stage.getBoundingClientRect();
   if(owner!==this.viewport&&(stage.top>=rect.bottom||stage.bottom<=rect.top))return;
   const a=stage.top+r.top-rect.top,b=stage.top+r.bottom-rect.top,h=owner.clientHeight;
   if(a<0||b>h)owner.scrollTop+=a-Math.max(0,(h-(r.bottom-r.top))*(force ? .18 : .10));
  }
  renderPart(){
   const owner=this.partScroller(),old=this.wrapped,offset=owner?owner.getBoundingClientRect().top-this.stage.getBoundingClientRect().top:0;
   const bookmark=old&&this.manual&&offset>=0&&offset<old.height?old.atY(offset).start:null;
   const ctx=document.createElement('canvas').getContext('2d'),cache=new Map();
   const measure=(text,kind)=>{
    const key=kind+':'+text;if(!cache.has(key)){ctx.font=kind==='lyric'?'italic 14px Georgia,serif':'700 15px system-ui';
     cache.set(key,ctx.measureText(text).width);}return cache.get(key);
   };
   const part=this.wrapped=partRows.layout(this.data,this.notes,{width:this.renderWidth,stretch:this.stretch,
    scale:this.scale,shift:this.shift,chordName:this.chordName,measure});
   const pitchName=p=>this.chordName(name(p-this.shift).replace(/-?\d+$/,''),this.shift,this.data.key)+(Math.floor(p/12)-1);
   const content=document.createDocumentFragment(),ruler=this.data.bars;
   for(const r of part.rows){
    const a=r.segments[0].bar.number,b=r.segments.at(-1).bar.number,endX=r.x(r.z);
    const g=svg('g',{class:'pitch-system','data-first':a,'data-last':b,'data-start-time':r.start,'data-end-time':r.end,
     'aria-label':a===b?'Measure '+a:`Measures ${a} to ${b}`});
    if(r.range){
     g.dataset.low=r.range.lo;g.dataset.high=r.range.hi;
     for(const {p,degree} of r.range.guides)g.append(svg('line',{x1:part.left,x2:endX,y1:r.y(p),y2:r.y(p),class:'pitch-guide degree-'+degree,'data-pitch-guide':p}));
     g.append(svg('text',{x:part.left-5,y:r.y(r.range.ref)+3,'text-anchor':'end',class:'pitch-reference'},pitchName(r.range.ref)));
    }
    const edgeBottom=r.range?r.pitchBottom+6:r.bottom;
    r.loop=svg('g',{});g.append(r.loop);
    for(const [j,s] of r.segments.entries()){
     const bar=s.bar,x=r.x(s.q),continuation=s.q>bar.q+.00001;
     const mark=svg('g',{'data-measure':bar.number});
     mark.append(svg('line',{x1:x,x2:x,y1:r.top+16,y2:edgeBottom,class:'pitch-barline'}));
     mark.append(svg('text',{x:x+3,y:r.top+12,class:'pitch-measure'},bar.number+(continuation?' (cont.)':'')));
     if(!continuation&&(!j||ruler[bar.number-2]?.meter!==bar.meter))
      mark.append(svg('text',{x:x+24,y:r.top+12,class:'pitch-meter'},bar.meter));
     mark.append(svg('rect',{x,y:r.top,width:r.x(s.z)-x,height:18,class:'pitch-measure-hit'}));
     mark.append(svg('title',{},`Measure ${bar.number}, ${bar.meter}, ${clock(part.seconds(s.q))}`));g.append(mark);
    }
    g.append(svg('line',{x1:endX,x2:endX,y1:r.top+16,y2:edgeBottom,class:'pitch-barline'}));
    if(r.carried)g.append(svg('text',{x:part.left-5,y:r.top+31,'text-anchor':'end',class:'pitch-carried'},r.carried.text));
    for(const c of r.chords)g.append(svg('text',{x:r.x(c.q)+2,y:r.top+32,class:'pitch-chord','data-time':c.t,'data-chord':c.raw},c.text));
    const lyrics=new Map(r.lyrics.map(l=>[l.n,l]));
    for(const [j,w] of r.notes.entries()){
     const n=w.n,x=r.x(Math.max(w.q,r.q)),end=r.x(Math.min(w.z,r.z)),y=r.y(n.pitch);
     const group=svg('g',{'data-start':n.start,'data-pitch':n.pitch,'data-role':n.role});
     group.append(svg('rect',{x,y:y-3.5,width:Math.max(.8,end-x-(w.z<=r.z?1:0)),height:7,class:'harmony-note'}));
     group.append(svg('title',{},`${n.lyric||'melisma'}: ${pitchName(n.pitch)}, ${clock(n.start)}`));
     const next=r.notes[j+1];
     if(n.slurToNext&&next?.n.phrase===n.phrase&&Math.abs(next.q-w.z)<.0001){
      const y2=r.y(next.pitch);
      group.append(svg('path',{d:`M ${end-3} ${y} C ${end+2} ${y}, ${end-2} ${y2}, ${end+3} ${y2}`,class:'harmony-slur'}));
     }
     const l=lyrics.get(n);
     if(l)group.append(svg('text',{x:r.x(l.q)-l.before,y:r.base,class:'harmony-lyric'},n.lyric));
     g.append(group);
    }
    r.trace=svg('g',{class:'pitch-system-trace','aria-hidden':'true'});r.paths=new Map();g.append(r.trace);content.append(g);
   }
   this.score.replaceChildren(content);this.width=part.width;this.height=part.height;
   this.score.setAttribute('width',part.width);this.score.setAttribute('height',part.height);
   this.score.setAttribute('aria-label','Bass part with concert chords, wrapped by measure');
   this.stage.style.width=part.width+'px';this.stage.style.height=part.height+'px';
   this.setLoop(this.loop,this.loop?.enabled);this.paintPartTrace();this.followed=null;
   if(bookmark!==null&&owner)owner.scrollTop+=part.atTime(bookmark).top-offset;
   this.move(this.time,false);
  }
  paintPartTrace(){
   const part=this.wrapped,frames=this.trace.frames;
   if(part.frames!==frames){
    part.frames=frames;part.painted=0;part.prev=null;
    for(const r of part.rows){r.trace.replaceChildren();r.paths.clear();}
   }
   const dirty=new Set();
   for(;part.painted<frames.length;part.painted++){
    const f=frames[part.painted],t=(f.start+f.end)/2,r=part.atTime(t),p=f.cents/100;
    if(!Number.isFinite(f.cents)||!r.range||t<r.start||t>=r.end||p<r.range.lo-.5||p>r.range.hi+.5){part.prev=null;continue;}
    const x=r.x(part.quarter(t)).toFixed(2),y=r.y(p).toFixed(2),n=target(this.notes,t);
    const color=errorColor(n?grade.octaveError(f.cents-100*n.pitch):100);
    let path=r.paths.get(color);
    if(!path){
     path={el:svg('path',{stroke:color}),d:''};r.trace.append(path.el);r.paths.set(color,path);
    }
    const prev=part.prev;
    path.d+=prev&&prev.r===r&&f.start-prev.end<.05&&Math.abs(prev.pitch-p)<5?
     (prev.path===path?'':`M${prev.x} ${prev.y}`)+`L${x} ${y}`:`M${x} ${y}l0 .1`;
    part.prev={r,path,x,y,end:f.end,pitch:p};dirty.add(path);
   }
   for(const p of dirty)p.el.setAttribute('d',p.d);
  }
  render(){
   if(!this.data)return;
   this.cancelPreview();
   this.renderWidth=this.viewport.clientWidth;
   if(this.data.kind==='bass'){if(this.renderWidth)this.renderPart();return;}
   this.score.setAttribute('aria-label',this.reference?'Vocal pitch and in-key note lanes':'Harmony pitchbars');
   const [minNote,maxNote]=this.reference?this.data.range.map(n=>n+this.shift):
    [Math.min(...this.notes.map(n=>n.pitch)),Math.max(...this.notes.map(n=>n.pitch))];
   // This reference lane stays bounded by its written part, never microphone errors.
   this.low=minNote;this.high=maxNote;
   const chords=this.data.chords||[];
   this.step=(this.reference?15:12)*this.scale/100;this.top=chords.length?57:28;this.bottom=this.top+(this.high-this.low)*this.step;
   const measure=document.createElement('canvas').getContext('2d');measure.font='italic 14px Georgia,serif';
   const karaoke=this.reference?f0.karaoke(this.cues,clamp((this.viewport.clientWidth-40)/9,65,100),this.stretch,s=>measure.measureText(s)):null;
   this.pps=karaoke?.pps??16/Math.min(...this.notes.map(n=>n.end-n.start))*this.stretch/100;
   if(chords.length>1){
    const measure=document.createElement('canvas').getContext('2d');measure.font='bold 15px system-ui';
    for(let i=1;i<chords.length;i++)this.pps=Math.max(this.pps,(measure.measureText(this.chordName(chords[i-1][1],this.shift,this.data.key)).width+6)/(chords[i][0]-chords[i-1][0]));
   }
   this.width=Math.max(this.viewport.clientWidth,80+this.data.seconds*this.pps);
   const y=p=>this.top+(this.high-p)*this.step,x=t=>40+t*this.pps;this.y=y;this.x=x;
   const content=document.createDocumentFragment();
   for(let p=this.low;p<=this.high;p++){
    const degree=((p-(this.data.tonic+this.shift))%12+12)%12;
    if(this.reference){
     if(!this.pcs.includes((p%12+12)%12))continue;
     content.append(svg('rect',{x:0,y:y(p)-this.step*.42,width:this.width,height:this.step*.84,class:'f0-lane'+(degree===0?' tonic':''),'data-midi':p}));
     content.append(svg('line',{x1:0,y1:y(p),x2:this.width,y2:y(p),class:'f0-center'}));
    }else if([0,4,7].includes(degree))content.append(svg('line',{x1:0,y1:y(p),x2:this.width,y2:y(p),class:`pitch-guide degree-${degree}`}));
   }
   this.loopLayer=svg('g',{});content.append(this.loopLayer);
   for(const t of this.data.bars?[]:this.beats)content.append(svg('line',{x1:x(t),x2:x(t),y1:24,y2:this.bottom+10,class:'pitch-beatline'}));
   const ruler=this.data.bars||this.bars;
   if(ruler.length){
    for(const [i,b] of ruler.entries()){
     const g=svg('g',{'data-measure':b.number});
     g.append(svg('line',{x1:x(b.start),x2:x(b.start),y1:23,y2:this.bottom+10,class:'pitch-barline'}));
     g.append(svg('text',{x:x(b.start)+4,y:14,class:'pitch-measure'},b.number));
     if(!i||b.meter!==ruler[i-1].meter)g.append(svg('text',{x:x(b.start)+25,y:14,class:'pitch-meter'},b.meter));
     g.append(svg('rect',{x:x(b.start),y:0,width:(b.end-b.start)*this.pps,height:23,class:'pitch-measure-hit'}));
     g.append(svg('title',{},`Measure ${b.number}, ${b.meter}, ${clock(b.start)}; select measure`));content.append(g);
    }
   }else for(let t=0;t<=this.data.seconds;t+=2)content.append(svg('text',{x:x(t),y:14,class:'pitch-second'},clock(t)));
   if(this.reference){
    const ref=svg('path',{id:'f0Reference',d:f0.path(this.reference,this.data.hop,x,y,this.shift),class:'f0-reference'});
    ref.append(svg('title',{},this.data.provenance));content.append(ref);
    this.root.querySelector('[data-f0-key]').textContent=f0.keyName(this.data.tonic+this.shift,this.data.mode);
   }
   for(const [t,ch] of chords)content.append(svg('text',{x:x(t)+2,y:38,class:'pitch-chord','data-time':t,'data-chord':ch},this.chordName(ch,this.shift,this.data.key)));
   const ends=[];
   for(const [i,n] of this.notes.entries()){
    const group=svg('g',{'data-start':n.start,'data-pitch':n.pitch,'data-role':n.role});
    group.append(svg('rect',{x:x(n.start),y:y(n.pitch)-4,width:Math.max(1,(n.end-n.start)*this.pps-1),height:8,class:'harmony-note'}));
    group.append(svg('title',{},`${n.lyric||'melisma'}: ${name(n.pitch)}, ${n.start.toFixed(2)} s`));
    const next=this.notes[i+1];
    if(n.slurToNext&&next?.phrase===n.phrase){
     const edge=x(n.end),from=y(n.pitch),to=y(next.pitch);
     group.append(svg('path',{d:`M ${edge-4} ${from} C ${edge+3} ${from}, ${edge-3} ${to}, ${edge+4} ${to}`,class:'harmony-slur'}));
    }
    if(n.lyric){const left=x(n.start)-measure.measureText(n.lyric[0]).width/2,w=measure.measureText(n.lyric).width;let row=ends.findIndex(v=>v+7<left);if(row<0)row=ends.length;ends[row]=left+w;
     group.append(svg('text',{x:left,y:this.bottom+25+row*19,class:'harmony-lyric'},n.lyric));}
    content.append(group);
   }
   this.cueNodes=[];this.currentCue=-1;
   for(const [i,[a,,label]] of this.cues.entries()){
    const {x:left,row}=karaoke.labels[i];
    const el=svg('text',{x:x(0)+left,y:this.bottom+25+row*18,class:'f0-syllable','data-syllable':i,'data-time':a},label);
    this.cueNodes.push(el);content.append(el);
   }
   this.height=karaoke?this.bottom+32+Math.max(0,karaoke.rows-1)*18:this.bottom+35+Math.max(1,ends.length)*19;
   this.currentCue=f0.syllableAt(this.cues,this.time);this.cueNodes[this.currentCue]?.classList.add('is-current');
   this.score.replaceChildren(content);this.score.setAttribute('width',this.width);this.score.setAttribute('height',this.height);
   this.stage.style.width=this.width+'px';this.stage.style.height=this.height+'px';this.cursor.style.height=this.bottom+9+'px';
   this.setLoop(this.loop,this.loop?.enabled);
   this.paintTrace();this.dirty=true;
  }
  move(time,playing,force=false){
   this.time=time;if(!this.data)return;const v=this.viewport;
   if(this.reference){
    if(!v.clientWidth)return;
    const i=f0.syllableAt(this.cues,time);
    if(i!==this.currentCue){this.cueNodes[this.currentCue]?.classList.remove('is-current');this.cueNodes[i]?.classList.add('is-current');this.currentCue=i;}
    const verse=this.data.phrases.findLastIndex(p=>time>=p.times[0]-.8);
    if(this.phrases.selectedIndex!==verse+1)this.phrases.selectedIndex=verse+1;
   }
   if(this.data.kind==='bass'){
    if(!this.wrapped||!v.clientWidth)return;
    const r=this.wrapped.atTime(time),x=r.x(this.wrapped.quarter(time));
    this.cursor.style.transform=`translate(${x}px,${r.top}px)`;
    this.cursor.style.height=((r.range?r.pitchBottom+6:r.bottom)-r.top-20)+'px';
    if(force)this.manual=false;
    if(force||playing&&!this.manual&&r!==this.followed)this.followRow(r,force);
    this.followed=r;
   }else{
   if(!this.x)return;const x=this.x(time);
   this.cursor.style.transform=`translateX(${x}px)`;
   if(force){this.manual=false;v.scrollLeft=clamp(x-80,0,this.width-v.clientWidth);}
   else if(playing&&!this.manual&&this.reference)v.scrollLeft=clamp(x-v.clientWidth*.38,0,this.width-v.clientWidth);
   else if(playing&&!this.manual&&(x>v.scrollLeft+v.clientWidth*.82||x<v.scrollLeft+35))v.scrollLeft=clamp(x-v.clientWidth*.22,0,this.width-v.clientWidth);
   }
   const now=performance.now();if(force||this.dirty&&now-this.lastPaint>70){this.paintTrace();this.lastPaint=now;}
   if(now-(this.lastStats||0)>300){this.paintStats();this.lastStats=now;}
  }
  paintTrace(){
   if(this.wrapped){this.paintPartTrace();this.dirty=false;return;}
   if(!this.data||!this.y)return;this.dirty=false;
   const dpr=Math.min(2,window.devicePixelRatio||1),w=this.viewport.clientWidth,h=this.height,left=this.viewport.scrollLeft,c=this.canvas.getContext('2d');
   if(this.canvas.width!==Math.ceil(w*dpr))this.canvas.width=Math.ceil(w*dpr);
   if(this.canvas.height!==Math.ceil(h*dpr))this.canvas.height=Math.ceil(h*dpr);
   this.canvas.style.width=w+'px';this.canvas.style.height=h+'px';this.canvas.style.left=left+'px';
   c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
   const style=getComputedStyle(this.root);c.fillStyle=style.getPropertyValue('--bg');c.fillRect(0,18,36,this.bottom-10);c.fillStyle=style.getPropertyValue('--muted');c.font='11px system-ui';
   const carried=this.data.chords?.findLast(([t])=>this.x(t)+2<left+36);
   if(carried){
    c.save();c.beginPath();c.rect(0,20,36,22);c.clip();c.font='600 12px system-ui';
    c.fillText(this.chordName(carried[1],this.shift,this.data.key),3,38);c.restore();
   }
   for(let p=this.low;p<=this.high;p++)if(this.reference?this.pcs.includes((p%12+12)%12):((p-this.data.tonic-this.shift)%12+12)%12===0)
    c.fillText(this.reference?f0.noteName(p,this.data.tonic+this.shift,this.data.mode):name(p),3,this.y(p)+3);
   // Preserve raw outliers for scoring, but don't paint them over lyrics or the ruler.
   c.save();c.beginPath();c.rect(36,this.top-5,Math.max(0,w-36),this.bottom-this.top+10);c.clip();
   const frames=this.trace.frames,from=(left-40)/this.pps;let lo=0,hi=frames.length,last=null;
   while(lo<hi){const m=(lo+hi)>>>1;if(frames[m].end<from)lo=m+1;else hi=m;}
   const comp=this.comp?.frames(from,from+w/this.pps+.01,this.shift);
   for(let i=lo;;i++){const f=comp?comp.next().value:frames[i];if(!f)break;
    const t=(f.start+f.end)/2,xx=this.x(t)-left;
    if(xx>w)break;
    if(!Number.isFinite(f.cents)||xx<36){last=null;continue;}
    const pitch=f.cents/100;
    const n=target(this.notes,t),error=this.reference?this.keyCore.nearestNote(f.cents,this.pcs).error:n?grade.octaveError(f.cents-n.pitch*100):100;
    const yy=this.y(pitch);c.strokeStyle=errorColor(error);c.fillStyle=c.strokeStyle;c.lineWidth=this.reference?2.5:1.7;
    if(last&&f.start-last.end<.05&&Math.abs(last.pitch-pitch)<5){c.beginPath();c.moveTo(last.x,last.y);c.lineTo(xx,yy);c.stroke();}
    else{c.beginPath();c.arc(xx,yy,1.3,0,Math.PI*2);c.fill();}
    last={x:xx,y:yy,end:f.end,pitch};
   }
   c.restore();
  }
  paintStats(){
   if(this.comp){
    const you=this.comp.stats(),ref=this.comp.referenceStats;
    if(this.displayedStats===you)return;this.displayedStats=you;
    for(const [who,result] of [['reference',ref],['you',you]]){
     const row=this.stats.querySelector(`[data-f0-singer=${who}]`);
     for(const k of ['voicedSeconds','mean','median','within']){
      const el=row.querySelector(`[data-metric=${k}]`),v=result[k];
      el.textContent=v===null?'\u2014':k==='voicedSeconds'?v.toFixed(2)+' s':v.toFixed(1)+(k==='within'?'%':'');
      if(k==='mean'||k==='median')el.title=v===null?'':v.toFixed(3)+'\u00a2';
     }
    }
    const coverage=f0.coverageLabel(you.matchedSeconds,ref.voicedSeconds);
    this.stats.querySelector('[data-f0-overlap]').textContent=you.matchedSeconds.toFixed(2)+' s ('+coverage+' of '+this.data.shortLabel+')';
    const d=you.matchedDelta;
    this.stats.querySelector('[data-f0-delta]').textContent=d===null?'\u2014':(d<0?'\u2212':d>0?'+':'')+Math.abs(d).toFixed(1)+'\u00a2';
    const goal=this.stats.querySelector('[data-f0-goal]');
    goal.parentElement.hidden=ref.mean===null||ref.mean<10;
    goal.textContent=ref.mean===null?'\u2014':(Math.floor((ref.mean-10)*100)/100).toFixed(2)+'\u00a2';
    return;
   }
   const result=assess(this.trace.frames,this.notes,this.trace.from,this.trace.to),fields={tracked:result?.expectedSeconds?`${(result.coverage*100).toFixed(1)}%`:null,mean:result?.meanAbsCents?.toFixed(1),median:result?.medianAbsCents?.toFixed(1),within:result?.trackedSeconds?`${(100*result.within50CentsSeconds/result.trackedSeconds).toFixed(1)}%`:null};
   for(const [k,v]of Object.entries(fields))this.stats.querySelector(`[data-stat=${k}]`).textContent=v??'\u2014';
  }
 }
 function dependencies(shared,rows,ref){grade=shared;partRows=rows;f0=ref;}
 return {dependencies,expand,phraseRole,nearest,target,errorColor,assess,outputTime,sourceTime,Trace,Sampler,View};
});

;
/* Sounding lead ranges, not guitar shapes or the extrema of a polyphonic stem.
   Evidence and timestamp checks: Solstice/band-charts/soloist-ranges.md. */
(function(root){
'use strict';
const yt=id=>'https://www.youtube.com/watch?v='+id,bc=id=>'https://humanistculture.bandcamp.com/track/'+id;
// The exact performance URL is intentional: a new recording must not inherit the previous singer's octave.
const ranges=new Map([
 [yt('iYCkm3HdLzU'),['E','B2','C#4','Core tune','Excludes a possible short upper ornament.']],
 [yt('TzawtPsz2qI'),['G','G2','C4','Stem estimate','Repeated low cadences and upper pitches in the Rainbow Race vocal.']],
 [bc('hymn-to-breaking-strain'),['Bm','G2','D4','Estimate','Recurring low and high pitches on the 2019 vocal stem; the lead changes register.']],
 [yt('pEwxguHUi_U'),['Bbm','Gb3','F4','Opening','Edited Fish opening, not the higher harmony.']],
 [bc('bold-orion'),['Em','D4','E5','Working','Maia holds the upper note in the refrain.']],
 [yt('b9BGaKkQEEw'),['Dm','C3','D4','Lead','Leo’s verse and full vocal stem agree.']],
 [yt('ilGahIwQEQ0'),['Am','E2','E3','Low voice','Cohen’s lower register; the audition guide is one octave higher.']],
 [yt('RlOxHjqRQOo'),['Fm','Ab2','C4','Lead','Edited line and full vocal stem agree.']],
 [yt('Wo60qDIX27M'),['B','F#2','G#3','Core tune','Traditional tune in Nathan Evans’s lower register.']],
 [yt('TzprCXKLBiY'),['D','A2','B3','Core tune','Traditional tune in Taylor’s register; excludes upper embellishments.']],
 ['https://windborne.bandcamp.com/track/songs-stay-sung',['Am','E3','A4','Main line','Opening lead; the later tenor handoff can go lower.']],
 [yt('DOFvpmay3jk'),['Dm','C4','C5','Lead','Sea of Dreams: the low is on “is” in measure 1; the high is on “plague” in measure 2.']],
 [yt('32yPWJcq2AI'),['Cm','A3','Bb4','Opening','Edited Ohio Valley opening, including the short pickup.']],
 [yt('svhHsZQAniM'),['Cm','Bb2','Bb3','Core tune','Bay 2024 sings the concert C-minor tune in the lower octave. Excludes pitch slides and other voices.']],
 [yt('xUNqsfFUwhY'),['A','E3','C#4','Lead','Plain lead in the audition-guide octave; excludes upper harmony.']],
 [yt('VqHy11zWZA4'),['Gm','F3','Bb4','Estimate','Skybound vocal-stem endpoints; the top may include harmony.']],
 [yt('zc8tCd4uAF0'),['Am','G3','B4','Working','Solar Sailors: the low recurs; the top is brief.']],
 [bc('brighter-than-today'),['D','A3','D5','Score guide','Soprano in the D score; not a verified 2014 solo line.']],
 [yt('RGVZdk5hIG0'),['D','B3','B4','Opening','Edited Bay 2024 audition opening, not the whole song.']],
 [yt('BBASRIw7808'),['C','G3','C5','Estimate','Bay 2025 vocal stem; the upper endpoint may include harmony.']],
 [yt('65Yvo46wqY0'),['D#m','C#3','F4','Stem estimate','Sustained lead notes in the sung sections of the Signals recording; excludes the violin solo.']],
 ['https://secularsolstice.github.io/songs/Song_of_the_Artesian_Water/Song_of_the_Artesian_Water_v2.m4a',
  ['Am','G3','G4','Core tune','Both pitches recur in all six verses of the demo. Excludes occasional lower inflections.']]
]);
const letters='CDEFGAB',natural=[0,2,4,5,7,9,11];
function endpoint(name,shift,key,transposeChord){
 const pc=name.slice(0,-1),octave=Number(name.at(-1)),acc=(pc[1]==='#')-(pc[1]==='b');
 const midi=12*(octave+1)+natural[letters.indexOf(pc[0])]+acc+shift;
 const spelled=transposeChord(pc,shift,key),oct=Math.floor(midi/12)-1;
 return {midi,step:oct*7+letters.indexOf(spelled[0]),acc:spelled[1]||'',name:spelled.replace('#','♯').replace('b','♭')+oct};
}
function resolve(url,shift,transposeChord){
 const row=ranges.get(url);
 if(!row)return null;
 const [key,low,high,scope,detail]=row;
 return {low:endpoint(low,shift,key,transposeChord),high:endpoint(high,shift,key,transposeChord),scope,detail};
}
const evidence={
 'reviewed lyric':'Pitch confirmed for this lyric; its onset is approximate.',
 'score+stem':'Aligned melody score, supported by the vocal stem.',
 score:'Aligned melody score.',
 'draft+stem':'Estimated from a draft melody transcription and the vocal stem.',
 'octave guide':'Estimated from the guide melody an octave above the low voice.',
 stem:'Estimated from the vocal stem; the detected note could be a harmony.',
 'stem+AnthemScore':'Two pitch methods agree on the vocal stem; the note could still be a harmony.'
};
function cuesFor(row,vocal,data,shift){
 const result={low:null,high:null};
 if(!data||!row?.vocalSha256||row.vocalSha256!==vocal?.playback?.sha256)return result;
 for(const side of ['low','high']){
  const cue=row[side];
  if(cue&&cue.midi===data[side].midi-shift&&Number.isFinite(cue.seconds)&&cue.seconds>=0&&cue.seconds<vocal.seconds&&Object.hasOwn(evidence,cue.evidence))result[side]=cue;
 }
 return result;
}
function cueTime(seconds){
 const t=Math.round(seconds*10);
 return Math.floor(t/600)+':'+String(Math.floor(t%600/10)).padStart(2,'0')+'.'+t%10;
}
function cueClock(seconds,edit){
 // A rendered edit has its own fingerprinted vocal and its own cue clock.
 if(!edit||edit.rendered)return {seconds,original:false};
 return edit.contains(seconds)?{seconds:edit.toPlay(seconds),original:false}:{seconds,original:true};
}
// Compare ledger lines at sounding pitch. The tenor clef's written E4 sounds E3.
const treble={bottom:30,glyph:'\uE050',name:'Treble clef',octave:0};
const tenor={bottom:23,glyph:'\uE052',name:'Treble clef, sounding one octave lower',octave:-1};
function rangeClef(r){
 const ledger=(step,bottom)=>Math.floor(Math.max(0,bottom-step,step-bottom-8)/2);
 function cost({bottom}){
  const low=ledger(r.low.step,bottom),high=ledger(r.high.step,bottom);
  return [Math.max(low,high),low+high];
 }
 const a=cost(treble),b=cost(tenor);
 return b[0]<a[0]||(b[0]===a[0]&&b[1]<a[1])?tenor:treble;
}
function staff(svg,r){
 const clef=rangeClef(r),atlas=root.MeleteSoloRangeArt,art=atlas?.ranges[r.low.name+':'+r.high.name];
 svg.replaceChildren();svg.toggleAttribute('hidden',!art);
 if(art){
  const [view,split,ink]=art;
  svg.setAttribute('viewBox',view);svg.dataset.clef=clef.octave?'treble-8vb':'treble';
  // Both strings are local build artifacts from alphaTab, never user or recording metadata.
  svg.innerHTML=atlas.defs+ink;
  svg.closest('.solo-range').style.setProperty('--range-split',split+'%');
 }
 return clef;
}
// Also used by the harmony pitchbar. stop() releases immediately unless a tap needs a short audible cue.
function tone(ctx,out,pitch){
 const start=ctx.currentTime,osc=ctx.createOscillator(),gain=ctx.createGain();
 osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(6),new Float32Array([0,1,.44,.20,.10,.04])));
 osc.frequency.value=440*2**((pitch-69)/12);
 gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.09,start+.005);
 osc.connect(gain).connect(out);let ended=false;
 osc.onended=()=>{ended=true;osc.disconnect();gain.disconnect();};osc.start();
 return {osc,stop(minimum=0){
  if(ended)return;
  const at=Math.max(ctx.currentTime,start+minimum);
  gain.gain.cancelScheduledValues(at);gain.gain.setTargetAtTime(0,at,.004);osc.stop(at+.024);
 }};
}
function bind(box,{openAudio,transposeChord,onError,playFromCue,clockForCue=t=>cueClock(t)}){
 const stage=box.querySelector('.range-pitches'),svg=stage.querySelector('svg');
 const buttons=[...stage.querySelectorAll('button')],times=box.querySelector('.range-times'),jumps=[...times.querySelectorAll('button')];
 let data=null,active=null,voice=null,disabled=false,seekDisabled=true,cues={};
 function availability(){
  for(const b of buttons)b.disabled=disabled;
  for(const b of jumps)b.disabled=disabled||seekDisabled||!cues[b.dataset.rangeCue];
 }
 for(const b of jumps)b.addEventListener('click',()=>{
  const cue=cues[b.dataset.rangeCue];if(!cue||b.disabled)return;
  cancel();playFromCue(cue.seconds);
 });
 function paintHeld(side){if(side)box.dataset.held=side;else delete box.dataset.held;}
 function cancel(){active=null;voice?.stop();voice=null;paintHeld(null);}
 function press(b,id){
  if(disabled||!data||active?.held)return;
  cancel();
  const side=b.dataset.edge,req=active={id,held:true};paintHeld(side);
  // Resume inside the user gesture. A quick release while resume is pending still gets one short cue.
  openAudio().then(({ctx,output})=>{
   if(active!==req)return;
   voice=tone(ctx,output,data[side].midi);
   if(!req.held)voice.stop(.20);
  }).catch(e=>{if(active===req){cancel();onError(e);}});
 }
 function release(id){
  if(!active?.held||active.id!==id)return;
  active.held=false;paintHeld(null);
  if(voice)voice.stop(.20);
  // On a fresh touch-only browser, the first activating gesture can be touch-up rather than down.
  else openAudio().catch(()=>{}); // The pending press owns error reporting and oscillator creation.
 }
 for(const b of buttons){
  b.addEventListener('pointerdown',e=>{
   if(e.button!==0||!e.isPrimary||disabled||active?.held)return;
   b.setPointerCapture(e.pointerId);press(b,e.pointerId);
  });
  b.addEventListener('pointerup',e=>release(e.pointerId));
  b.addEventListener('pointercancel',e=>{if(active?.id===e.pointerId)cancel();});
  b.addEventListener('lostpointercapture',e=>{if(active?.held&&active.id===e.pointerId)cancel();});
  b.addEventListener('contextmenu',e=>e.preventDefault());
  b.addEventListener('keydown',e=>{
   if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();
   if(!e.repeat)press(b,e.key);
  });
  b.addEventListener('keyup',e=>{
   if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();release(e.key);
  });
  b.addEventListener('blur',()=>{if(active?.held&&typeof active.id==='string')cancel();});
  b.addEventListener('click',e=>{if(!e.detail&&!active?.held){press(b,'activate');release('activate');}});
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
 window.addEventListener('blur',cancel);window.addEventListener('pagehide',cancel);
 return {cancel,refreshArt(){if(data)staff(svg,data);},show(url,shift,row,vocal){
  cancel();data=resolve(url,shift,transposeChord);
  cues=cuesFor(row,vocal,data,shift);
  box.hidden=false;stage.hidden=times.hidden=!data;availability();
  box.querySelector('.range-scope').textContent=data?.scope||'Not assessed';
  if(!data)return;
  const clef=staff(svg,data);
  for(const b of buttons){
   const side=b.dataset.edge,n=data[side];b.textContent=n.name;b.dataset.midi=n.midi;
   b.setAttribute('aria-label',`Preview ${side} note ${n.name}, sounding pitch. ${clef.name}. ${data.scope}. ${data.detail}`);
   b.dataset.help=data.detail+' Tap to hear; hold to sustain.';
  }
  for(const b of jumps){
   const side=b.dataset.rangeCue,cue=cues[side],name=data[side].name;
   const approx=cue&&!['score','score+stem'].includes(cue.evidence);
   const stamp=cue&&clockForCue(cue.seconds),time=cue?cueTime(stamp.seconds):'';
   b.textContent=cue?(approx?'≈':'')+time:'—';
   b.setAttribute('aria-label',cue?`Play ${stamp.original?'original ':''}recording near ${side} note ${name} at ${approx?'about ':''}${time}`:`No reliable timestamp for ${side} note ${name}`);
   const context=cue&&(stamp.original?' This note is cut; opens the original recording.':
    Math.abs(stamp.seconds-cue.seconds)>.05?' Original recording: '+cueTime(cue.seconds)+'.':'');
   b.title=b.dataset.help=cue?'Play just before '+(cue.location||'this note')+'. '+evidence[cue.evidence]+context:'No reliable solo timestamp for this note.';
  }
 },setDisabled(value,blockSeek=false){if(value&&!disabled)cancel();disabled=value;seekDisabled=blockSeek;availability();}};
}
const api={resolve,bind,tone,cuesFor,cueTime,cueClock,rangeClef};
if(typeof module!=='undefined')module.exports=api;
root.MeleteFullPracticeRange=api;
})(typeof window==='undefined'?globalThis:window);

;
/* One held note at a time, independent of the backing transport. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.MeleteScorePreview=factory();
})(globalThis,function(){
'use strict';
function closest(items,cost){
 let pick=null,best=Infinity;
 for(const item of items){const d=cost(item);if(d<best){pick=item;best=d;}}
 return pick;
}
function bind(body,{hit,preview,tap,midi=el=>Number(el.dataset.scoreMidi),selector='[data-score-midi]'}){
 const doc=body.ownerDocument,win=doc.defaultView;
 let press=null,playing=null,hover=null,key=null,block=false;
 function light(el){if(el!==hover){hover?.classList.remove('singer-nearest');hover=el;el?.classList.add('singer-nearest');}}
 function sound(el,tail=0){
  if(el===playing)return;
  const old=playing&&midi(playing);playing?.classList.remove('singer-probing');playing=el;el?.classList.add('singer-probing');
  const pitch=el&&midi(el);if(old!==pitch)preview(pitch,tail);
 }
 function cancel(tail=0){
  const id=press?.id;press=key=null;
  if(id!=null){block=true;if(body.hasPointerCapture(id))body.releasePointerCapture(id);}
  body.classList.remove('score-sweeping');sound(null,tail);light(null);
 }
 win.addEventListener('pointerdown',e=>{if(press&&e.pointerType==='touch'&&e.pointerId!==press.id)cancel();},true);
 body.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary)return;
  cancel();block=false;const el=hit(e.target,e.clientX,e.clientY,false);if(!el)return;
  press={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,el,drag:false};
  body.setPointerCapture(e.pointerId);light(el);sound(el);
 });
 body.addEventListener('pointermove',e=>{
  if(!press){if(!key&&e.pointerType!=='touch')light(hit(e.target,e.clientX,e.clientY,false));return;}
  if(e.pointerId!==press.id)return;
  const dx=Math.abs(e.clientX-press.x),dy=Math.abs(e.clientY-press.y);
  const el=hit(doc.elementFromPoint(e.clientX,e.clientY),e.clientX,e.clientY,true);
  if(!press.drag&&(Math.hypot(dx,dy)>8||e.pointerType!=='touch'&&el&&el!==press.el)){
   if(e.pointerType==='touch'&&dy>=dx){cancel();return;}
   press.drag=true;body.classList.add('score-sweeping');
  }
  if(press.drag){light(el);sound(el);}
 });
 body.addEventListener('pointerleave',()=>{if(!press&&!key)light(null);});
 win.addEventListener('pointerup',e=>{
  if(press?.id!==e.pointerId)return;
  const el=press.el,short=!press.drag&&e.timeStamp-press.t<250&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<=8;
  cancel(short ? .10 : 0);if(short)tap?.(el);if(e.pointerType!=='touch')light(hit(doc.elementFromPoint(e.clientX,e.clientY),e.clientX,e.clientY,false));
 });
 body.addEventListener('lostpointercapture',e=>{if(press?.id===e.pointerId&&!body.hasPointerCapture(e.pointerId))cancel();});
 win.addEventListener('pointercancel',e=>{if(press?.id===e.pointerId)cancel();});
 body.addEventListener('keydown',e=>{
  if(![' ','Enter'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
  const el=e.target.closest(selector)||e.target.querySelector(selector);if(!el)return;
  e.preventDefault();e.stopPropagation();if(e.repeat||key)return;
  cancel();key={code:e.key,el,t:e.timeStamp};light(el);sound(el);
 },true);
 win.addEventListener('keyup',e=>{if(e.key===key?.code){const {el,t}=key;e.preventDefault();cancel();if(e.timeStamp-t<250)tap?.(el);}},true);
 body.addEventListener('focusout',()=>{if(key)cancel();});
 body.addEventListener('click',e=>{if(e.detail&&block){e.preventDefault();e.stopImmediatePropagation();}block=false;},true);
 body.addEventListener('selectstart',e=>{if(press)e.preventDefault();});
 // A pointer no longer identifies the same note after scrolling. A keyboard
 // press still belongs to its focused note, even when focus scrolls it into view.
 doc.addEventListener('scroll',e=>{if(press&&(e.target.contains?.(body)||body.contains(e.target)))cancel();},{capture:true,passive:true});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)cancel();});win.addEventListener('blur',()=>cancel());
 return ()=>cancel();
}
function label(el,pitch,measure){
 el.dataset.scoreMidi=pitch;
 el.setAttribute('aria-label',(String(measure)==='0'?'Pickup':'Measure '+measure)+', '+['C','C sharp','D','E flat','E','F','F sharp','G','A flat','A','B flat','B'][pitch%12]+(Math.floor(pitch/12)-1));
 el.setAttribute('role','button');
}
// alphaTab's printed boxes identify separate heads in a chord. A SMuFL text
// element's full font box also covers neighbouring pitches, so don't hit-test that box.
function alphaIndex(ink,lookup,labels){
 const systems=[],groups=new Map();
 for(const group of ink.querySelectorAll('g[class^="b"]'))if(/^b\d+$/.test(group.getAttribute('class')))
  groups.set(Number(group.getAttribute('class').slice(1)),group);
 for(const system of lookup?.staffSystems||[]){
  let focus=false;const bars=[];
  for(const master of system.bars){
   const staves=[];
   for(const staff of master.bars){
    const attacks=[];
    for(const beat of staff.beats){
     const b=beat.beat,group=groups.get(b.id);
     if(group)group.dataset.notationBar=labels?.[master.index]??master.index+1;
     if(b.isEmpty||b.voice.bar.simileMark)continue;
     const heads=(beat.notes||[]).filter(n=>n.noteHeadBounds&&!n.note.isPercussion).sort((a,z)=>a.noteHeadBounds.y-z.noteHeadBounds.y);
     const glyphs=[...(groups.get(b.id)?.querySelectorAll('text')||[])].filter(t=>{
      const v=t.textContent.codePointAt(0);return v>=0xe0a0&&v<=0xe0ff;
     });
     if(glyphs.length>1)glyphs.sort((a,z)=>a.getStartPositionOfChar(0).matrixTransform(a.getCTM()).y-z.getStartPositionOfChar(0).matrixTransform(z.getCTM()).y);
     const targets=[];
     for(const [j,n] of heads.entries()){
      const el=glyphs[j],p=n.note.realValue;if(!el||!Number.isInteger(p)||p<0||p>127)continue;
      label(el,p,labels?.[master.index]??master.index+1);el.setAttribute('tabindex',focus?'-1':'0');focus=true;
      const box=n.noteHeadBounds;targets.push({el,box,x:box.x+box.w/2,y:box.y+box.h/2});
     }
     if(targets.length||b.isRest)attacks.push({x:targets.length?targets[0].x:beat.onNotesX,targets});
    }
    if(staff.visualBounds)staves.push({box:staff.visualBounds,attacks});
   }
   bars.push({box:master.realBounds,staves});
  }
  systems.push({box:system.realBounds,bars});
 }
 const inside=(v,x,w)=>v>=x&&v<=x+w;
 return (target,cx,cy)=>{
  if(!target||!ink.contains(target)||!target.closest('svg'))return null;
  const rect=ink.getBoundingClientRect(),x=cx-rect.left,y=cy-rect.top;
  const sys=systems.find(s=>inside(y,s.box.y,s.box.h));
  const bar=sys?.bars.find(m=>inside(x,m.box.x,m.box.w));if(!bar)return null;
  const distance=n=>(n.x-x)**2+(n.y-y)**2;
  const direct=bar.staves.flatMap(s=>s.attacks.flatMap(a=>a.targets)).filter(n=>inside(x,n.box.x-1,n.box.w+2)&&inside(y,n.box.y-1,n.box.h+2));
  if(direct.length)return closest(direct,distance).el;
  const t=target.closest('text');
  if(t&&!t.hasAttribute('data-score-midi'))return null;
  const s=closest(bar.staves,({box})=>Math.max(box.y-y,0,y-box.y-box.h)*1000+Math.abs(y-box.y-box.h/2));
  const a=s&&closest(s.attacks,a=>Math.abs(a.x-x));
  return a&&closest(a.targets,distance)?.el||null;
 };
}
return {bind,closest,label,alphaIndex};
});

;
/* Read-only guitar parts. The horizontal coordinate is a musical slot, not a text column. */
(function(root){
'use strict';
const ns='http://www.w3.org/2000/svg',y=string=>42+string*13;
const layouts=new WeakMap(),baseSize=15,left=31,tail=10,gap=8;
const targets=new WeakMap(),cancels=new WeakMap();
function svgNode(doc,tag,attrs,text){
 const node=doc.createElementNS(ns,tag);
 for(const [name,value] of Object.entries(attrs))node.setAttribute(name,String(value));
 if(text!=null)node.textContent=text;
 return node;
}
function cuePositions(bar,width,widths,free=false){
 const step=(width-left-tail)/16,slack=free?Infinity:Math.min(10,step/2);
 const ideal=bar.cues.map(([slot])=>left-4+slot*step),latest=[];let end=width-3;
 // Lyrics may borrow half a sixteenth locally; frets and chord onsets never move.
 for(let i=ideal.length-1;i>=0;i--){
  latest[i]=Math.min(ideal[i]+slack,end-widths[i]);
  if(latest[i]<Math.max(2,ideal[i]-slack))return null;
  end=latest[i]-4;
 }
 let next=2;
 return ideal.map((x,i)=>{const start=Math.max(next,Math.min(x,latest[i]));next=start+widths[i]+4;return start;});
}
function measure(doc,bar,number,strings,depth,hasCues,showFingers,nameFor,width,cueWidths,capo){
 const x=slot=>left+slot*(width-left-tail)/16;
 const fingerY=125,cueY=depth?fingerY+(depth-1)*13+20:127;
 const height=hasCues?cueY+6:depth?fingerY+(depth-1)*13+5:115;
 const svg=svgNode(doc,'svg',{viewBox:`0 -4 ${width} ${height+4}`,
  role:'img','aria-labelledby':`tab-title-${number} tab-desc-${number}`,'data-bar':number});
 const add=(tag,attrs,text)=>svg.append(svgNode(doc,tag,attrs,text));
 add('title',{id:'tab-title-'+number},'Bar '+number+(bar.chords.length?': '+bar.chords.map(c=>nameFor(c[1])).join(', '):''));
 const notes=Array.from({length:16},(_,slot)=>{
  const items=bar.notes.filter(n=>n[0]===slot).map(([,s,f,optional])=>
   `${s===0?'high E':s===5?'low E':strings[s]} ${f===0?'open':'fret '+f}${optional?' (optional)':''}`);
  const fingers=showFingers&&bar.fingers[slot];
  return items.length?`Step ${slot+1}: ${items.join(' + ')}${bar.accents.includes(slot)?', accent':''}${fingers?', picking '+[...fingers].join(' '):''}.`:'';
 }).filter(Boolean);
 add('desc',{id:'tab-desc-'+number},notes.concat(bar.cues.map(c=>c[1])).join(' '));
 add('text',{x:2,y:16,class:'tab-number'},number);
 for(const [slot,chord] of bar.chords)add('text',{x:x(slot),y:16,class:'tab-chord'},nameFor(chord));
 for(const slot of bar.accents)add('path',{d:`M${x(slot)-3.5} 25l7 2.2-7 2.2`,class:'tab-accent'});
 for(const [s,label] of strings.entries()){
  add('text',{x:10,y:y(s)+4,class:'tab-string-label'},label);
  add('line',{x1:19,x2:width-4,y1:y(s),y2:y(s),class:'tab-rule'});
 }
 for(const edge of [19,width-4])add('line',{x1:edge,x2:edge,y1:y(0),y2:y(5),class:'tab-barline'});
 for(const slot of [4,8,12])add('line',{x1:x(slot)-9,x2:x(slot)-9,y1:y(0)-2,y2:y(5)+2,class:'tab-beat'});
 const positions=[];targets.set(svg,positions);
 for(const [slot,string,fret,optional] of bar.notes){
  const el=svgNode(doc,'text',{x:x(slot),y:y(string)+4.9,class:'tab-fret'+(optional?' tab-optional':''),'data-slot':slot,'data-string':string},optional?'('+fret+')':fret);
  root.MeleteScorePreview.label(el,root.MeleteGuitarFrets.open[string]+Number(fret)+capo,number);
  el.setAttribute('tabindex',positions.length?'-1':'0');svg.append(el);positions.push({x:x(slot),y:y(string),el});
 }
 if(showFingers)bar.fingers.forEach((stack,slot)=>[...stack].forEach((f,k)=>
  add('text',{x:x(slot),y:fingerY+k*13,class:'tab-finger','data-slot':slot},f)));
 const cueX=cuePositions(bar,width,cueWidths)||cuePositions(bar,width,cueWidths,true);
 bar.cues.forEach(([,text],i)=>add('text',{x:cueX[i],y:cueY,class:'tab-cue'},text));
 return svg;
}
function measurePart(doc,part,nameFor){
 // Reserve space for actual transposed chord names, lyric cues and adjacent frets.
 // All bars share the same sixteenth-note spacing, including short final rows.
 const ctx=doc.createElement('canvas').getContext('2d'),cues=new Map();let step=15.5;
 for(const section of part.sections)for(const bar of section.bars){
  ctx.font='650 17px system-ui';
  bar.chords.forEach(([at,name],i)=>{
   const w=ctx.measureText(nameFor(name)).width,next=bar.chords[i+1]?.[0];
   step=Math.max(step,next==null?(w+3-tail)/(16-at):(w+4)/(next-at));
  });
  ctx.font='italic 15px Georgia,serif';
  cues.set(bar,bar.cues.map(([,text])=>{const m=ctx.measureText(text);return Math.ceil(Math.max(m.width,m.actualBoundingBoxRight)+1);}));
  ctx.font='650 15px system-ui';
  const prev=new Map();
  for(const [at,s,f,optional] of bar.notes){
   const half=ctx.measureText(optional?'('+f+')':String(f)).width/2,old=prev.get(s);
   if(old&&at>old.at)step=Math.max(step,(half+old.half+4)/(at-old.at));
   step=Math.max(step,(half+3-tail)/(16-at));prev.set(s,{at,half});
  }
 }
 let min=Math.ceil(left+16*step+tail);
 for(const [bar,widths] of cues){
  if(cuePositions(bar,min,widths))continue;
  let lo=min,hi=Math.max(lo+1,left+tail+16*(8+widths.reduce((sum,w)=>sum+w+4,0)));
  const free=!cuePositions(bar,hi,widths); // Simultaneous cues may share a slot.
  while(hi-lo>1){
   const mid=Math.floor((lo+hi)/2);
   if(cuePositions(bar,mid,widths,free))hi=mid;else lo=mid;
  }
  min=hi;
 }
 return {min,cues};
}
function fit(body,size){
 const state=layouts.get(body);if(!state)return;
 if(size!=null)state.size=size;
 if(!body.clientWidth)return;
 const css=getComputedStyle(body),available=body.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
 if(available<=0)return;
 const {part,showFingers,nameFor}=state,scale=state.size/baseSize,min=state.min*scale;
 const cols=Math.max(1,Math.floor((available+gap)/(min+gap)));
 const cell=Math.max(min,(available-(cols-1)*gap)/cols),width=cell/scale;
 const sig=[available,state.size].join(':');if(state.fit===sig)return;state.fit=sig;
 const doc=body.ownerDocument,fragment=doc.createDocumentFragment();let number=(part.firstBar||1)-1;
 body.style.setProperty('--tab-cols',cols);body.style.setProperty('--tab-cell',cell+'px');
 body.style.setProperty('--tab-gap',gap+'px');
 for(const section of part.sections){
  const group=doc.createElement('section'),heading=doc.createElement('h3'),grid=doc.createElement('div');
  heading.textContent=section.label;grid.className='tab-systems';
  const depth=showFingers?Math.max(...section.bars.flatMap(b=>b.fingers.map(f=>f.length))):0;
  const cues=section.bars.some(b=>b.cues.length);
  for(const bar of section.bars)grid.append(measure(doc,bar,++number,part.strings,depth,cues,showFingers,nameFor,width,state.cues.get(bar),state.capo));
  group.append(heading,grid);fragment.append(group);
 }
 cancels.get(body)?.();body.replaceChildren(fragment);
}
function render(body,part,showFingers,nameFor=name=>name,size=baseSize,capo=0){
 layouts.set(body,{part,showFingers,nameFor,size,capo,...measurePart(body.ownerDocument,part,nameFor)});
 fit(body);
}
function bindPreview(body,preview){
 const cancel=root.MeleteScorePreview.bind(body,{preview,hit(target,cx,cy){
  if(!target||!body.contains(target))return null;
  const svg=target.closest('svg[data-bar]'),points=targets.get(svg);if(!points?.length)return null;
  const {x,y:height}=new DOMPoint(cx,cy).matrixTransform(svg.getScreenCTM().inverse());
  if(x<19||height<y(0)-8||height>y(5)+8)return null;
  const near=root.MeleteScorePreview.closest(points,p=>Math.abs(p.x-x));
  return root.MeleteScorePreview.closest(points.filter(p=>p.x===near.x),p=>Math.abs(p.y-height)).el;
 }});
 cancels.set(body,cancel);return cancel;
}
root.MeleteFullPracticeTab={render,fit,bindPreview};
})(globalThis);

;
// Generated by build_assets.py from template/app.js; do not edit.
(() => { const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  class InfinitePager {
    constructor(element, { options, value, placeholder = "", onTap = null }) {
      if (!element || !Array.isArray(options) || options.length < 2) {
        throw new TypeError("InfinitePager requires an element and at least two options");
      }
      this.element = element;
      this.element.title = "Tap to advance; drag to browse.";
      this.options = options;
      this.onTap = onTap;
      this.placeholder = placeholder;
      const initialIndex = this.indexForValue(value);
      this.unset = initialIndex === null;
      this.index = initialIndex ?? 0;
      this.layers = [];
      this.drag = null;
      this.pendingIndex = null;
      this.snapTimer = null;
      this.events = new AbortController();
      this.snapDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 100;

      this.element.replaceChildren();
      this.layers = Array.from({ length: 3 }, () => {
        const layer = document.createElement("span");
        layer.className = "practice-part-layer";
        layer.setAttribute("aria-hidden", "true");
        this.element.append(layer);
        return layer;
      });
      this.element.setAttribute("aria-valuemin", "0");
      this.element.setAttribute("aria-valuemax", String(this.options.length - 1));
      this.setTransition("none");
      if (this.unset) this.layoutUnset();
      else this.layout(this.index);
      this.syncAccessibility();
      this.bindEvents();
    }

    indexForValue(value) {
      const index = this.options.findIndex((option) => option.value === value);
      return index >= 0 ? index : null;
    }

    value() { return this.unset ? null : this.options[this.index].value; }

    setValue(value) {
      this.finishPendingAnimation(false);
      const nextIndex = this.indexForValue(value);
      if (nextIndex === null) {
        this.unset = true;
        this.index = 0;
        this.setTransition("none");
        this.layoutUnset();
        this.syncAccessibility();
        return;
      }
      if (this.unset || nextIndex !== this.index) this.commit(nextIndex, false);
    }

    height() { return this.element.clientHeight || 25; }

    wrappedIndex(index) {
      return ((index % this.options.length) + this.options.length) % this.options.length;
    }

    layout(index, offset = 0) {
      const height = this.height();
      const indices = [this.wrappedIndex(index - 1), this.wrappedIndex(index), this.wrappedIndex(index + 1)];
      this.layers.forEach((layer, layerIndex) => {
        this.populateLayer(layer, this.options[indices[layerIndex]]);
        layer.style.transform = `translate3d(0,${offset + (layerIndex - 1) * height}px,0)`;
      });
    }

    layoutUnset(offset = 0) {
      const height = this.height();
      const options = [this.options.at(-1), null, this.options[0]];
      this.layers.forEach((layer, layerIndex) => {
        this.populateLayer(layer, options[layerIndex], layerIndex === 1 ? this.placeholder : undefined);
        layer.style.transform = `translate3d(0,${offset + (layerIndex - 1) * height}px,0)`;
      });
    }

    populateLayer(layer, option, fallbackLabel = "") {
      if (!layer.firstElementChild) {
        const label = document.createElement("span");
        label.className = "practice-part-label";
        const detail = document.createElement("span");
        detail.className = "practice-part-detail";
        layer.append(label, detail);
      }
      const detail = typeof option?.detail === "function" ? option.detail() : option?.detail;
      layer.children[0].textContent = option?.label ?? fallbackLabel;
      layer.children[1].textContent = detail ?? "";
      layer.children[1].hidden = !detail;
      layer.classList.toggle("has-detail", Boolean(detail));
      const color = option?.color;
      layer.classList.toggle("has-option-color", Boolean(color));
      if (color) layer.style.setProperty("--pager-option-color", color);
      else layer.style.removeProperty("--pager-option-color");
    }

    refreshLabels() {
      if (this.drag || this.pendingIndex !== null) return;
      if (this.unset) this.layoutUnset();
      else this.layout(this.index);
    }

    setTransition(value) {
      this.layers.forEach((layer) => { layer.style.transition = value; });
    }

    syncAccessibility() {
      this.element.classList.toggle("is-unset", this.unset);
      if (this.unset) {
        this.element.dataset.value = "";
        this.element.removeAttribute("aria-valuenow");
        this.element.setAttribute("aria-valuetext", this.placeholder);
        return;
      }
      const option = this.options[this.index];
      this.element.dataset.value = option.value ?? "";
      this.element.setAttribute("aria-valuenow", String(this.index));
      this.element.setAttribute("aria-valuetext", option.label);
    }

    commit(index, emit = true) {
      const nextIndex = this.wrappedIndex(index);
      const changed = this.unset || nextIndex !== this.index;
      this.unset = false;
      this.index = nextIndex;
      this.pendingIndex = null;
      this.element.classList.remove("is-paging");
      this.setTransition("none");
      this.layout(this.index);
      this.syncAccessibility();
      if (changed && emit) this.element.dispatchEvent(new Event("input", { bubbles: true }));
    }

    finishPendingAnimation(emit = true) {
      if (this.snapTimer !== null) {
        window.clearTimeout(this.snapTimer);
        this.snapTimer = null;
      }
      if (this.pendingIndex !== null) this.commit(this.pendingIndex, emit);
    }

    animateTo(startIndex, targetOffset, nextIndex) {
      this.finishPendingAnimation();
      this.pendingIndex = this.wrappedIndex(nextIndex);
      this.element.classList.add("is-paging");
      this.setTransition(`transform ${this.snapDuration}ms ease-out`);
      if (this.unset) this.layoutUnset(targetOffset);
      else this.layout(startIndex, targetOffset);
      if (this.snapDuration === 0) {
        this.commit(this.pendingIndex);
        return;
      }
      this.snapTimer = window.setTimeout(() => {
        this.snapTimer = null;
        this.commit(this.pendingIndex);
      }, this.snapDuration);
    }

    step(direction) {
      this.finishPendingAnimation();
      if (this.unset) {
        this.animateTo(this.index, direction > 0 ? -this.height() : this.height(),
          direction > 0 ? 0 : this.options.length - 1);
        return;
      }
      const height = this.height();
      this.animateTo(this.index, direction > 0 ? -height : height, this.index + direction);
    }

    bindEvents() {
      const listenerOptions = { signal: this.events.signal };
      this.element.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || this.drag) return;
        this.finishPendingAnimation();
        this.setTransition("none");
        // startY moves as the wheel wraps; originY stays put so a press can
        // tell whether it was a drag at all.
        this.drag = { index: this.index, offset: 0, pointerId: event.pointerId,
          startY: event.clientY, originY: event.clientY, originX: event.clientX, moved: false, unset: this.unset };
        this.element.classList.add("is-dragging");
        this.element.setPointerCapture(event.pointerId);
        event.preventDefault();
      }, listenerOptions);
      this.element.addEventListener("pointermove", (event) => {
        if (!this.drag || this.drag.pointerId !== event.pointerId) return;
        if (Math.hypot(event.clientX - this.drag.originX, event.clientY - this.drag.originY) > 4) this.drag.moved = true;
        const height = this.height();
        let delta = event.clientY - this.drag.startY;
        if (this.drag.unset) {
          delta = clamp(delta, -height, height);
          this.drag.offset = delta;
          this.layoutUnset(delta);
          event.preventDefault();
          return;
        }
        while (delta <= -height) {
          this.drag.index = this.wrappedIndex(this.drag.index + 1);
          this.drag.startY -= height;
          delta += height;
        }
        while (delta >= height) {
          this.drag.index = this.wrappedIndex(this.drag.index - 1);
          this.drag.startY += height;
          delta -= height;
        }
        this.drag.offset = delta;
        this.layout(this.drag.index, delta);
        event.preventDefault();
      }, listenerOptions);
      this.element.addEventListener("pointerup", (event) => this.release(event), listenerOptions);
      this.element.addEventListener("pointercancel", (event) => this.cancel(event.pointerId), listenerOptions);
      this.element.addEventListener("lostpointercapture", (event) => this.cancel(event.pointerId), listenerOptions);
      this.element.addEventListener("click", (event) => {
        // Pointer taps are handled on release; only synthetic/assistive clicks
        // belong here, otherwise a drag's trailing click would advance again.
        if (event.detail === 0 && !event.pointerType && !this.drag && !this.onTap?.()) this.step(1);
      }, listenerOptions);
      window.addEventListener("blur", () => this.cancel(this.drag?.pointerId), listenerOptions);
      this.element.addEventListener("wheel", (event) => {
        if (event.deltaY === 0) return;
        event.preventDefault();
        this.step(event.deltaY > 0 ? 1 : -1);
      }, { passive: false, signal: this.events.signal });
      this.element.addEventListener("keydown", (event) => {
        if (!["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
        event.preventDefault();
        if (event.key==="Enter" && this.onTap?.()) return;
        this.step(event.key === "ArrowUp" ? -1 : 1);
      }, listenerOptions);
    }

    release(event) {
      if (!this.drag || this.drag.pointerId !== event.pointerId) return;
      const drag = this.drag;
      const height = this.height();
      const delta = event.clientY - drag.startY;
      // Tapping is what people try first, so it moves to the next option
      // rather than doing nothing and leaving the control looking inert.
      if (!drag.moved) {
        this.drag = null;
        this.element.classList.remove("is-dragging");
        if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
        if (!this.onTap?.()) this.step(1);
        event.preventDefault();
        return;
      }
      if (drag.unset) {
        this.drag = null;
        this.element.classList.remove("is-dragging");
        if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
        this.setTransition("none");
        if (Math.abs(delta) > height / 2) this.commit(delta < 0 ? 0 : this.options.length - 1);
        else {
          this.layoutUnset();
          this.syncAccessibility();
        }
        event.preventDefault();
        return;
      }
      const nextIndex = Math.abs(delta) > height / 2 ? drag.index + (delta < 0 ? 1 : -1) : drag.index;
      const targetOffset = nextIndex === drag.index ? 0 : delta < 0 ? -height : height;
      this.drag = null;
      this.element.classList.remove("is-dragging");
      if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
      this.animateTo(drag.index, targetOffset, nextIndex);
      event.preventDefault();
    }

    cancel(pointerId) {
      if (!this.drag || this.drag.pointerId !== pointerId) return;
      this.drag = null;
      this.element.classList.remove("is-dragging");
      this.setTransition("none");
      if (this.unset) this.layoutUnset();
      else this.layout(this.index);
      if (this.element.hasPointerCapture(pointerId)) this.element.releasePointerCapture(pointerId);
    }

    destroy() {
      this.events.abort();
      if (this.snapTimer !== null) window.clearTimeout(this.snapTimer);
      this.snapTimer = null;
      this.drag = null;
      this.pendingIndex = null;
      this.element.classList.remove("is-paging", "is-dragging");
    }
  }
  function nearestAllowed(value, values) {
    return values.reduce(
      (best, candidate) => Math.abs(candidate - value) < Math.abs(best - value) ? candidate : best,
      values[0],
    );
  }  function createDragNumber(button, options) {
    const valueLabel = document.createElement("span");
    valueLabel.className = "drag-number-value";
    button.replaceChildren(valueLabel);
    const values = options.values;
    const initialValue = Number(button.dataset.value);
    const defaultValue = () => typeof options.defaultValue === "function" ? options.defaultValue() : options.defaultValue;
    let value = nearestAllowed(Number.isFinite(initialValue) ? initialValue : defaultValue(), values);
    let pointerId = null;
    let startY = 0;
    let startIndex = 0;
    let dragValues = values;
    let startValue = value;
    let startX = 0;
    let moved = false;
    let pointerType = "mouse";
    let holdTimer = 0;
    let held = false;
    let suppressTouchContextUntil = 0;
    let wheelRemainder = 0;
    let lastWheelAt = -Infinity;

    const clearHold = () => {
      if (holdTimer) window.clearTimeout(holdTimer);
      holdTimer = 0;
    };
    const cancelPointer = () => {
      clearHold();
      const captured = pointerId;
      pointerId = null;
      if (captured !== null && button.hasPointerCapture(captured)) button.releasePointerCapture(captured);
    };

    function interactionValues() {
      const configured = typeof options.stepValues === "function" ? options.stepValues() : values;
      if (configured.includes(value)) return configured;
      return [...configured, value].sort((left, right) => left - right);
    }

    function update(next, emit = true) {
      const nextValue = nearestAllowed(Number(next), values);
      const changed = nextValue !== value;
      value = nextValue;
      button.dataset.value = String(value);
      valueLabel.textContent = options.format(value);
      button.setAttribute("aria-valuenow", String(value));
      button.setAttribute("aria-valuemin", String(values[0]));
      button.setAttribute("aria-valuemax", String(values.at(-1)));
      button.setAttribute("aria-valuetext", options.aria(value));
      if (changed && emit) button.dispatchEvent(new Event("input", { bubbles: true }));
      return value;
    }

    function advanceClick() {
      const stops = interactionValues();
      const step = typeof options.clickStep === "function" ? options.clickStep(value) : options.clickStep;
      const next = Number.isFinite(step) && step > 0 ? value + step
        : stops[Math.min(stops.length - 1, stops.indexOf(value) + 1)];
      update(options.wrapOnClick && value === values.at(-1) ? values[0] : next);
    }

    button.setAttribute("role", "spinbutton");
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      cancelPointer();
      pointerId = event.pointerId;
      pointerType = event.pointerType || "mouse";
      startX = event.clientX;
      startY = event.clientY;
      startValue = value;
      held = false;
      moved = false;
      dragValues = interactionValues();
      startIndex = dragValues.indexOf(value);
      button.setPointerCapture(pointerId);
      if (options.onHold) holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        held = true;
        suppressTouchContextUntil = performance.now() + 800;
        options.onHold();
      }, 600);
      event.preventDefault();
    });
    button.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointerId || !button.hasPointerCapture(pointerId) || held) return;
      const delta = startY - event.clientY;
      const indexDelta = Math.round(delta / (options.pixelsPerStep || 8));
      if (indexDelta !== 0 || Math.hypot(event.clientX - startX, delta) > 4) moved = true;
      if (indexDelta !== 0 || Math.hypot(event.clientX - startX, delta) > 8) clearHold();
      // Horizontal displacement is deliberately ignored so a finger can move
      // aside to reveal the value without editing it. Zero vertical
      // displacement remains anchored to the original index, letting a drag
      // move away and return without skipping the starting value.
      update(dragValues[clamp(startIndex + indexDelta, 0, dragValues.length - 1)]);
    });
    const endPointer = (event) => {
      if (event.pointerId !== pointerId) return;
      cancelPointer();
      if (!held && !moved && event.type === "pointerup") advanceClick();
      if (!held && event.type === "pointerup" && startValue !== value) options.onManualChange?.(startValue, value, event.pointerType);
    };
    button.addEventListener("pointerup", endPointer);
    button.addEventListener("pointercancel", endPointer);
    button.addEventListener("lostpointercapture", cancelPointer);
    button.addEventListener("contextmenu", (event) => {
      if (options.onHold && (event.pointerType || pointerType) !== "mouse"
        && (pointerId !== null || performance.now() < suppressTouchContextUntil)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      cancelPointer();
    });
    button.addEventListener("dblclick", () => { if (options.resetOnDoubleClick !== false) update(defaultValue()); });
    button.addEventListener("click", event => {
      if (event.detail !== 0 || event.pointerType) return;
      const before = value;
      advanceClick();
      if (before !== value) options.onManualChange?.(before, value, "keyboard");
    });
    button.addEventListener("wheel", event => {
      if (button.disabled || pointerId !== null || event.ctrlKey || event.metaKey
        || !Number.isFinite(event.deltaY) || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      event.stopPropagation();
      const unit = options.wheelPixelsPerStep || 24;
      const delta = -event.deltaY * (event.deltaMode === 1 ? unit : event.deltaMode === 2 ? unit * 10 : 1);
      if (event.timeStamp - lastWheelAt > 200 || Math.sign(delta) !== Math.sign(wheelRemainder)) wheelRemainder = 0;
      lastWheelAt = event.timeStamp;
      wheelRemainder += delta;
      const steps = Math.trunc(wheelRemainder / unit);
      if (!steps) return;
      wheelRemainder -= steps * unit;
      const stops = interactionValues(), before = value;
      const index = clamp(stops.indexOf(value) + steps, 0, stops.length - 1);
      update(stops[index]);
      // No accumulated scroll debt at a limit: reversing changes the value immediately.
      if (index === 0 || index === stops.length - 1) wheelRemainder = 0;
      if (before !== value) options.onManualChange?.(before, value, "wheel");
    }, {passive: false});
    button.addEventListener("keydown", (event) => {
      if (options.onHold && event.shiftKey && event.key === "Enter") {
        cancelPointer();
        event.preventDefault();
        if (!event.repeat) options.onHold();
        return;
      }
      if (event.key === "Escape" || event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) cancelPointer();
      const before = value;
      const stepValues = interactionValues();
      const index = stepValues.indexOf(value);
      if (["ArrowUp", "ArrowRight"].includes(event.key)) update(stepValues[Math.min(stepValues.length - 1, index + 1)]);
      else if (["ArrowDown", "ArrowLeft"].includes(event.key)) update(stepValues[Math.max(0, index - 1)]);
      else if (event.key === "Home") update(stepValues[0]);
      else if (event.key === "End") update(stepValues.at(-1));
      else if (event.key === "0") update(defaultValue());
      else return;
      event.preventDefault();
      if (event.key !== "0" && before !== value) options.onManualChange?.(before, value, "keyboard");
    });
    update(value, false);
    return { value: () => value, setValue: update };
  }

window.MeleteInfinitePager = InfinitePager; window.MeleteDragNumber = createDragNumber; })();

;
// Generated by build_assets.py from template/app.js; do not edit.
window.MeleteSettingsHelp = function(panel,toggle,tooltip) {
const elements={settingsPanel:panel,settingsHelp:toggle,settingsTooltip:tooltip};
let settingsHelpEnabled=false,settingsTooltipTimer=0,settingsTooltipTarget=null;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),hideShortcutTip=()=>{},savePreferences=()=>{};
  function describeSettingsTooltip(target, enabled) {
    if (!target) return;
    const ids = (target.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== "settingsTooltip");
    if (enabled) ids.push("settingsTooltip");
    if (ids.length) target.setAttribute("aria-describedby", ids.join(" "));
    else target.removeAttribute("aria-describedby");
  }

  function hideSettingsTooltip() {
    window.clearTimeout(settingsTooltipTimer);
    settingsTooltipTimer = 0;
    describeSettingsTooltip(settingsTooltipTarget, false);
    settingsTooltipTarget = null;
    elements.settingsTooltip.classList.remove("is-visible");
    elements.settingsTooltip.setAttribute("aria-hidden", "true");
    elements.settingsTooltip.hidden = true;
  }

  function positionSettingsTooltip(target) {
    if (!target || elements.settingsTooltip.hidden) return;
    const targetBounds = target.getBoundingClientRect();
    const tooltipBounds = elements.settingsTooltip.getBoundingClientRect();
    const margin = 8;
    const centeredLeft = targetBounds.left + targetBounds.width / 2 - tooltipBounds.width / 2;
    const left = clamp(centeredLeft, margin, Math.max(margin, window.innerWidth - tooltipBounds.width - margin));
    const fitsBelow = targetBounds.bottom + margin + tooltipBounds.height <= window.innerHeight - margin;
    const top = fitsBelow
      ? targetBounds.bottom + margin
      : Math.max(margin, targetBounds.top - tooltipBounds.height - margin);
    elements.settingsTooltip.style.left = `${Math.round(left)}px`;
    elements.settingsTooltip.style.top = `${Math.round(top)}px`;
  }

  // A control's own line, then how to reset it. Row and section labels carry no
  // line of their own, so theirs names what it resets; anywhere else the
  // tooltip already sits on the thing, so it does not repeat the name.
  const SETTING_HELP_SELECTOR = "[data-help], [data-reset-scope]";

  function settingHelpMessage(target) {
    const own = target.dataset.help?.trim();
    const scope = target.dataset.resetScope;
    if (!scope) return own || "";
    const hold = target.dataset.resetHold === "true" ? " or hold" : "";
    return [own, `Right-click${hold} to reset${own ? "" : ` ${scope}`}.`].filter(Boolean).join(" ");
  }

  function showSettingsTooltip(target, { delay = 120 } = {}) {
    if (!settingsHelpEnabled || !(target instanceof Element)) return;
    const message = settingHelpMessage(target);
    if (!message) return;
    window.clearTimeout(settingsTooltipTimer);
    const reveal = () => {
      if (!settingsHelpEnabled || !target.isConnected) return;
      if (settingsTooltipTarget !== target) describeSettingsTooltip(settingsTooltipTarget, false);
      settingsTooltipTarget = target;
      elements.settingsTooltip.textContent = settingHelpMessage(target);
      elements.settingsTooltip.hidden = false;
      elements.settingsTooltip.setAttribute("aria-hidden", "false");
      describeSettingsTooltip(target, true);
      positionSettingsTooltip(target);
      requestAnimationFrame(() => elements.settingsTooltip.classList.add("is-visible"));
    };
    if (delay > 0) settingsTooltipTimer = window.setTimeout(reveal, delay);
    else reveal();
  }

  function setSettingsHelp(enabled, { persist = true } = {}) {
    hideShortcutTip();
    settingsHelpEnabled = Boolean(enabled);
    elements.settingsPanel.classList.toggle("is-help-mode", settingsHelpEnabled);
    elements.settingsHelp.setAttribute("aria-pressed", String(settingsHelpEnabled));
    elements.settingsHelp.setAttribute("aria-label", settingsHelpEnabled ? "Hide setting help" : "Show setting help");
    if (!settingsHelpEnabled) hideSettingsTooltip();
    if (persist) savePreferences();
  }

  function setupSettingsHelp() {
    setSettingsHelp(false, { persist: false });
    elements.settingsHelp.addEventListener("click", () => setSettingsHelp(!settingsHelpEnabled));
    elements.settingsPanel.addEventListener("pointerover", (event) => {
      if (!settingsHelpEnabled || event.pointerType === "touch") return;
      const target = event.target.closest?.(SETTING_HELP_SELECTOR);
      if (!target || target.contains(event.relatedTarget)) return;
      showSettingsTooltip(target);
    });
    elements.settingsPanel.addEventListener("pointerout", (event) => {
      if (!settingsHelpEnabled || event.pointerType === "touch") return;
      const target = event.target.closest?.(SETTING_HELP_SELECTOR);
      if (!target || target.contains(event.relatedTarget)) return;
      hideSettingsTooltip();
    });
    elements.settingsPanel.addEventListener("focusin", (event) => {
      if (settingsHelpEnabled) showSettingsTooltip(event.target.closest?.(SETTING_HELP_SELECTOR), { delay: 0 });
    });
    elements.settingsPanel.addEventListener("focusout", (event) => {
      if (settingsTooltipTarget?.contains(event.relatedTarget)) return;
      hideSettingsTooltip();
    });
    // Only a touch has to spend its tap on reading: with no hover there is no
    // other way to see a tooltip. A mouse or pen has already been shown one on
    // the way in, so its click is left to do its job and help mode stops
    // standing between the user and the control. A click that changes what the
    // control says refreshes the tooltip it is already showing.
    let inspectByTouch = false;
    const inspectSetting = (event) => {
      if (!settingsHelpEnabled || event.target.closest?.("#settingsHelp")) return;
      if (event.type === "pointerdown") inspectByTouch = event.pointerType === "touch";
      else if (!event.detail) inspectByTouch = false;
      const target = event.target.closest?.(SETTING_HELP_SELECTOR);
      if (!target || !elements.settingsPanel.contains(target)) return;
      if (!inspectByTouch) {
        if (event.type === "click" && target === settingsTooltipTarget) {
          requestAnimationFrame(() => showSettingsTooltip(target, { delay: 0 }));
        }
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      showSettingsTooltip(target, { delay: 0 });
    };
    elements.settingsPanel.addEventListener("pointerdown", inspectSetting, true);
    elements.settingsPanel.addEventListener("click", inspectSetting, true);
    document.addEventListener("keydown", (event) => {
      if (settingsHelpEnabled && event.key === "Escape") setSettingsHelp(false);
    });
    window.addEventListener("resize", hideSettingsTooltip, { passive: true });
    window.addEventListener("scroll", hideSettingsTooltip, { passive: true });
  }

setupSettingsHelp();
return {get enabled(){return settingsHelpEnabled;},setEnabled:setSettingsHelp};
};

;
// Generated by solstice-auditions/build_choir_cues.py.
window.MeleteChoirCues=[{"id":"autumn","title":"Autumn","season":"Fall","after":"old-devil-time","referenceSeconds":170.282653,"pitchCue":{"notes":["A2","E3","A3","C4"],"midi":[45,52,57,60],"svg":"<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" viewBox=\"0 0 279 223\" version=\"1.1\" overflow=\"visible\" id=\"m8dq4qp\"><desc>Engraved by Verovio 5.7.0-7135340</desc><defs><g id=\"E050-m8dq4qp\"><path transform=\"scale(1,-1)\" d=\"M441 -245c-23 -4 -48 -6 -76 -6c-59 0 -102 7 -130 20c-88 42 -150 93 -187 154c-26 44 -43 103 -48 176c0 6 -1 13 -1 19c0 54 15 111 45 170c29 57 65 106 110 148s96 85 153 127c-3 16 -8 46 -13 92c-4 43 -5 73 -5 89c0 117 16 172 69 257c34 54 64 82 89 82 c21 0 43 -30 69 -92s39 -115 41 -159v-15c0 -109 -21 -162 -67 -241c-13 -20 -63 -90 -98 -118c-13 -9 -25 -19 -37 -29l31 -181c8 1 18 2 28 2c58 0 102 -12 133 -35c59 -43 92 -104 98 -184c1 -7 1 -15 1 -22c0 -123 -87 -209 -181 -248c8 -57 17 -110 25 -162 c5 -31 6 -58 6 -80c0 -30 -5 -53 -14 -70c-35 -64 -88 -99 -158 -103c-5 0 -11 -1 -16 -1c-37 0 -72 10 -108 27c-50 24 -77 59 -80 105v11c0 29 7 55 20 76c18 28 45 42 79 44h6c49 0 93 -42 97 -87v-9c0 -51 -34 -86 -105 -106c17 -24 51 -36 102 -36c62 0 116 43 140 85 c9 16 13 41 13 74c0 20 -1 42 -5 67c-8 53 -18 106 -26 159zM461 939c-95 0 -135 -175 -135 -286c0 -24 2 -48 5 -71c50 39 92 82 127 128c40 53 60 100 60 140v8c-4 53 -22 81 -55 81h-2zM406 119l54 -326c73 25 110 78 110 161c0 7 0 15 -1 23c-7 95 -57 142 -151 142h-12 zM382 117c-72 -2 -128 -47 -128 -120v-7c2 -46 43 -99 75 -115c-3 -2 -7 -5 -10 -10c-70 33 -116 88 -123 172v11c0 68 44 126 88 159c23 17 49 29 78 36l-29 170c-21 -13 -52 -37 -92 -73c-50 -44 -86 -84 -109 -119c-45 -69 -67 -130 -67 -182v-13c5 -68 35 -127 93 -176 s125 -73 203 -73c25 0 50 3 75 9c-19 111 -36 221 -54 331z\" /></g><g id=\"E0A2-m8dq4qp\"><path transform=\"scale(1,-1)\" d=\"M198 133c102 0 207 -45 207 -133c0 -92 -118 -133 -227 -133c-101 0 -178 46 -178 133c0 88 93 133 198 133zM293 -21c0 14 -3 29 -8 44c-7 20 -18 38 -33 54c-20 21 -43 31 -68 31l-20 -2c-15 -5 -27 -14 -36 -28c-4 -9 -6 -17 -8 -24s-3 -16 -3 -27c0 -15 3 -34 9 -57 s18 -41 34 -55c15 -15 36 -23 62 -23c4 0 10 1 18 2c19 5 32 15 40 30s13 34 13 55z\" /></g><g id=\"E062-m8dq4qp\"><path transform=\"scale(1,-1)\" d=\"M582 -120c0 32 26 58 58 58s58 -26 58 -58s-26 -58 -58 -58s-58 26 -58 58zM582 120c0 32 26 58 58 58s58 -26 58 -58s-26 -58 -58 -58s-58 26 -58 58zM158 96c51 0 73 -14 88 -49l16 -39c0 -17 -2 -30 -7 -40c-3 -11 -10 -21 -19 -31c-17 -18 -49 -43 -84 -43 c-55 0 -77 13 -112 44c-24 21 -35 55 -35 100c0 46 14 81 32 112c30 52 71 79 137 93l36 6l26 2c154 0 235 -68 274 -182c11 -32 18 -68 18 -107c0 -103 -26 -182 -68 -250c-89 -145 -234 -230 -412 -288l-30 -5c-9 0 -14 3 -14 8c3 10 5 11 10 16c35 15 70 30 96 44l78 43 c96 57 162 136 197 258c9 33 17 60 22 100c3 22 5 35 6 39c-7 69 -16 115 -23 140s-4 22 -16 40c-8 12 -19 23 -31 34c-24 21 -62 44 -118 44c-48 0 -84 -8 -113 -28c-28 -19 -42 -44 -42 -73v-16c2 -5 3 -9 4 -11c24 22 52 39 84 39z\" /></g></defs><style type=\"text/css\">#m8dq4qp g.page-margin {font-family:Times,serif;}#m8dq4qp g.ending, #m8dq4qp g.fing, #m8dq4qp g.reh, #m8dq4qp g.tempo {font-weight:bold;}#m8dq4qp g.dir, #m8dq4qp g.dynam, #m8dq4qp g.mNum {font-style:italic;}#m8dq4qp g.label {font-weight:normal;}#m8dq4qp ellipse, #m8dq4qp path, #m8dq4qp polygon, #m8dq4qp polyline, #m8dq4qp rect {stroke:currentColor}</style><svg class=\"definition-scale\" viewBox=\"0 0 2790 2230\"><g class=\"page-margin\" transform=\"translate(300, 0)\"><g id=\"nm2paew\" class=\"mdiv pageMilestone\" /><g id=\"ohy70qp\" class=\"score pageMilestone\" /><g id=\"h12ffkp0\" class=\"system\"><path d=\"M13 240 L13 2051\" stroke-width=\"27\" /><g id=\"efnsmjn\" class=\"grpSym\"><path d=\"M-72,2033 C-432,1493 18,1326 -252,1146 C81,1326 -369,1493 -72,2033\" stroke-width=\"18\" stroke-linecap=\"round\" stroke-linejoin=\"round\" /><path d=\"M-72,258 C-369,798 81,966 -252,1146 C18,966 -432,798 -72,258\" stroke-width=\"18\" stroke-linecap=\"round\" stroke-linejoin=\"round\" /></g><g id=\"k1lz6r28\" class=\"section systemMilestone\" /><g id=\"l1wdsga0\" class=\"measure\"><g id=\"u4iyp5g\" class=\"staff\"><path d=\"M0 240 L2478 240\" stroke-width=\"13\" /><path d=\"M0 420 L2478 420\" stroke-width=\"13\" /><path d=\"M0 600 L2478 600\" stroke-width=\"13\" /><path d=\"M0 780 L2478 780\" stroke-width=\"13\" /><path d=\"M0 960 L2478 960\" stroke-width=\"13\" /><g id=\"p1sky73z\" class=\"clef\"><use xlink:href=\"#E050-m8dq4qp\" transform=\"translate(117, 780) scale(0.72, 0.72)\" /></g><g id=\"q1noe8os\" class=\"keySig\" /><g class=\"ledgerLines below\"><path d=\"M840 1140 L1226 1140\" stroke-width=\"22\" /></g><g id=\"vr7ffxi\" class=\"layer\"><g id=\"cue-123-60\" class=\"note\" data-midi=\"60\" tabindex=\"0\" role=\"button\" aria-label=\"Play C4\"><g class=\"notehead\"><use xlink:href=\"#E0A2-m8dq4qp\" transform=\"translate(888, 1140) scale(0.72, 0.72)\" /></g></g></g></g><g id=\"xoq34b3\" class=\"staff\"><path d=\"M0 1331 L2478 1331\" stroke-width=\"13\" /><path d=\"M0 1511 L2478 1511\" stroke-width=\"13\" /><path d=\"M0 1691 L2478 1691\" stroke-width=\"13\" /><path d=\"M0 1871 L2478 1871\" stroke-width=\"13\" /><path d=\"M0 2051 L2478 2051\" stroke-width=\"13\" /><g id=\"rvm1ts5\" class=\"clef\"><use xlink:href=\"#E062-m8dq4qp\" transform=\"translate(117, 1511) scale(0.72, 0.72)\" /></g><g id=\"srckqu6\" class=\"keySig\" /><g id=\"ywg2opi\" class=\"layer\"><g id=\"zbb8c6p\" class=\"chord\"><g id=\"cue-123-45\" class=\"note\" data-midi=\"45\" tabindex=\"0\" role=\"button\" aria-label=\"Play A2\"><g class=\"notehead\"><use xlink:href=\"#E0A2-m8dq4qp\" transform=\"translate(888, 1961) scale(0.72, 0.72)\" /></g></g><g id=\"cue-123-52\" class=\"note\" data-midi=\"52\" tabindex=\"0\" role=\"button\" aria-label=\"Play E3\"><g class=\"notehead\"><use xlink:href=\"#E0A2-m8dq4qp\" transform=\"translate(888, 1601) scale(0.72, 0.72)\" /></g></g><g id=\"cue-123-57\" class=\"note\" data-midi=\"57\" tabindex=\"0\" role=\"button\" aria-label=\"Play A3\"><g class=\"notehead\"><use xlink:href=\"#E0A2-m8dq4qp\" transform=\"translate(888, 1331) scale(0.72, 0.72)\" /></g></g></g></g></g><g id=\"t98cjoe\" class=\"barLine\" /></g><g id=\"k1gcktkt\" class=\"systemMilestoneEnd k1lz6r28\" /></g><g id=\"lqf1inv\" class=\"pageMilestoneEnd ohy70qp\" /><g id=\"mr273il\" class=\"pageMilestoneEnd nm2paew\" /></g></svg></svg>"}},{"id":"the-seed","title":"The Seed","season":"Spring","after":"songs-stay-sung","referenceSeconds":304.193039,"pitchCue":{"notes":["F4","A4","D5"],"midi":[65,69,74],"svg":"<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" viewBox=\"0 0 245 125\" version=\"1.1\" overflow=\"visible\" id=\"t1evp68t\"><desc>Engraved by Verovio 5.7.0-7135340</desc><defs><g id=\"E050-t1evp68t\"><path transform=\"scale(1,-1)\" d=\"M441 -245c-23 -4 -48 -6 -76 -6c-59 0 -102 7 -130 20c-88 42 -150 93 -187 154c-26 44 -43 103 -48 176c0 6 -1 13 -1 19c0 54 15 111 45 170c29 57 65 106 110 148s96 85 153 127c-3 16 -8 46 -13 92c-4 43 -5 73 -5 89c0 117 16 172 69 257c34 54 64 82 89 82 c21 0 43 -30 69 -92s39 -115 41 -159v-15c0 -109 -21 -162 -67 -241c-13 -20 -63 -90 -98 -118c-13 -9 -25 -19 -37 -29l31 -181c8 1 18 2 28 2c58 0 102 -12 133 -35c59 -43 92 -104 98 -184c1 -7 1 -15 1 -22c0 -123 -87 -209 -181 -248c8 -57 17 -110 25 -162 c5 -31 6 -58 6 -80c0 -30 -5 -53 -14 -70c-35 -64 -88 -99 -158 -103c-5 0 -11 -1 -16 -1c-37 0 -72 10 -108 27c-50 24 -77 59 -80 105v11c0 29 7 55 20 76c18 28 45 42 79 44h6c49 0 93 -42 97 -87v-9c0 -51 -34 -86 -105 -106c17 -24 51 -36 102 -36c62 0 116 43 140 85 c9 16 13 41 13 74c0 20 -1 42 -5 67c-8 53 -18 106 -26 159zM461 939c-95 0 -135 -175 -135 -286c0 -24 2 -48 5 -71c50 39 92 82 127 128c40 53 60 100 60 140v8c-4 53 -22 81 -55 81h-2zM406 119l54 -326c73 25 110 78 110 161c0 7 0 15 -1 23c-7 95 -57 142 -151 142h-12 zM382 117c-72 -2 -128 -47 -128 -120v-7c2 -46 43 -99 75 -115c-3 -2 -7 -5 -10 -10c-70 33 -116 88 -123 172v11c0 68 44 126 88 159c23 17 49 29 78 36l-29 170c-21 -13 -52 -37 -92 -73c-50 -44 -86 -84 -109 -119c-45 -69 -67 -130 -67 -182v-13c5 -68 35 -127 93 -176 s125 -73 203 -73c25 0 50 3 75 9c-19 111 -36 221 -54 331z\" /></g><g id=\"E0A2-t1evp68t\"><path transform=\"scale(1,-1)\" d=\"M198 133c102 0 207 -45 207 -133c0 -92 -118 -133 -227 -133c-101 0 -178 46 -178 133c0 88 93 133 198 133zM293 -21c0 14 -3 29 -8 44c-7 20 -18 38 -33 54c-20 21 -43 31 -68 31l-20 -2c-15 -5 -27 -14 -36 -28c-4 -9 -6 -17 -8 -24s-3 -16 -3 -27c0 -15 3 -34 9 -57 s18 -41 34 -55c15 -15 36 -23 62 -23c4 0 10 1 18 2c19 5 32 15 40 30s13 34 13 55z\" /></g></defs><style type=\"text/css\">#t1evp68t g.page-margin {font-family:Times,serif;}#t1evp68t g.ending, #t1evp68t g.fing, #t1evp68t g.reh, #t1evp68t g.tempo {font-weight:bold;}#t1evp68t g.dir, #t1evp68t g.dynam, #t1evp68t g.mNum {font-style:italic;}#t1evp68t g.label {font-weight:normal;}#t1evp68t ellipse, #t1evp68t path, #t1evp68t polygon, #t1evp68t polyline, #t1evp68t rect {stroke:currentColor}</style><svg class=\"definition-scale\" viewBox=\"0 0 2450 1250\"><g class=\"page-margin\" transform=\"translate(20, 0)\"><g id=\"ujxl2sj\" class=\"mdiv pageMilestone\" /><g id=\"v8z0rey\" class=\"score pageMilestone\" /><g id=\"cj8vgpu\" class=\"system\"><g id=\"i57qhos\" class=\"section systemMilestone\" /><g id=\"jvxn76j\" class=\"measure\"><g id=\"s1lhk1r7\" class=\"staff\"><path d=\"M0 240 L2414 240\" stroke-width=\"13\" /><path d=\"M0 420 L2414 420\" stroke-width=\"13\" /><path d=\"M0 600 L2414 600\" stroke-width=\"13\" /><path d=\"M0 780 L2414 780\" stroke-width=\"13\" /><path d=\"M0 960 L2414 960\" stroke-width=\"13\" /><g id=\"o46j46v\" class=\"clef\"><use xlink:href=\"#E050-t1evp68t\" transform=\"translate(90, 780) scale(0.72, 0.72)\" /></g><g id=\"p14mqmk0\" class=\"keySig\" /><g id=\"t6xehck\" class=\"layer\"><g id=\"uz73qjy\" class=\"chord\"><g id=\"cue-124-65\" class=\"note\" data-midi=\"65\" tabindex=\"0\" role=\"button\" aria-label=\"Play F4\"><g class=\"notehead\"><use xlink:href=\"#E0A2-t1evp68t\" transform=\"translate(825, 870) scale(0.72, 0.72)\" /></g></g><g id=\"cue-124-69\" class=\"note\" data-midi=\"69\" tabindex=\"0\" role=\"button\" aria-label=\"Play A4\"><g class=\"notehead\"><use xlink:href=\"#E0A2-t1evp68t\" transform=\"translate(825, 690) scale(0.72, 0.72)\" /></g></g><g id=\"cue-124-74\" class=\"note\" data-midi=\"74\" tabindex=\"0\" role=\"button\" aria-label=\"Play D5\"><g class=\"notehead\"><use xlink:href=\"#E0A2-t1evp68t\" transform=\"translate(825, 420) scale(0.72, 0.72)\" /></g></g></g></g></g><g id=\"r5s7ih0\" class=\"barLine\" /></g><g id=\"f13qekdx\" class=\"systemMilestoneEnd i57qhos\" /></g><g id=\"g3p79z9\" class=\"pageMilestoneEnd v8z0rey\" /><g id=\"h1vuc3s8\" class=\"pageMilestoneEnd ujxl2sj\" /></g></svg></svg>"}}];

;
/* One split-patch bank for the browser keyboard and Logic's DLSMusicDevice. */
(function(root){'use strict';
const asset='vendor/solstice-keys/',logicName='Logic Pro Virtual In',focusBridge='Solstice Keys to Logic';
const controlName='Solstice Keyboard Focus',sessionPrefix='Solstice Keyboard Session ';
function bind({route,patch,preview,connect,input,message,level=100,saved,save}){
 let book,bookTask,slug,program=0,mode='off',epoch=0,ctx,synth,synthTask,midi,accessTask,source,dest,portEpoch=0;
 let timers=[],cueNotes=null,previewRequest=0,keysGain,bridgePort=null,playedPort=null,bent=false;
 const held=new Set(),pedals=new Set();
 const cueHolds=new Set(),cueVoices=new Map();
 function cancelCues(){for(const c of cueHolds)c.abort();}
 const foreground=()=>!document.hidden&&document.hasFocus();
 let tab=0,control=null,session=null,coordinated=false,claimTimer=0;
 const ownsKeys=()=>coordinated?session?.state==='connected':foreground();
 function signal(op){control?.send([op|(tab>>14),(tab>>7)&127,tab&127]);}
 function cancelClaim(){clearTimeout(claimTimer);claimTimer=0;}
 function claim(){
  if(!control||session||!foreground()||mode==='off'||claimTimer)return;
  signal(0xa0);
  // App activation and DOM focus arrive independently. Retry once only on a real focus claim.
  claimTimer=setTimeout(()=>{claimTimer=0;if(control&&!session&&foreground()&&mode!=='off')signal(0xa0);},160);
 }
 const pref='melete:solstice:keyboard:';
 function read(key){try{return localStorage.getItem(pref+key);}catch{return null;}}
 function remember(key,value){try{localStorage.setItem(pref+key,value);}catch{}}
 let lastInput=read('input')||'',manualRoute=false;
 const info=s=>{message.textContent=s;message.hidden=!s;};
 const noteName=n=>['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'][n%12]+(Math.floor(n/12)-1);
 function describe(p){
  if(!p?.zones.length)return 'No keyboard in this arrangement';
  if(p.description)return p.description;
  if(p.zones.length===2)return 'Upper sound begins at '+noteName(p.zones[1].lo)+' (MIDI '+p.zones[1].lo+')';
  const z=p.zones[0];return z.lo!=null&&z.hi!=null?noteName(z.lo)+' to '+noteName(z.hi):p.label;
 }
 function send(bytes){
  if(mode==='browser')synth?.sendMessage(bytes);
  else if(mode==='logic'&&dest?.state==='connected'&&(!coordinated||ownsKeys()))dest.send(bytes);
 }
 function logicVolume(){
  // CC7 has no above-unity range: use the usual channel volume at 100% and its remaining headroom to 200%.
  send([0xb0,7,Math.round(level<=100?level:100+(level-100)*.27)]);
 }
 function keyboardGain(){
  if(keysGain){
   const g=keysGain.gain,now=ctx.currentTime,from=g.value;
   g.cancelScheduledValues(now);
   if(!ownsKeys()){g.setValueAtTime(0,now);return;}
   g.setValueAtTime(from,now);g.linearRampToValueAtTime(level/50,now+.012);
  }
 }
 function setLevel(value){
  level=value;if(mode==='logic')logicVolume();keyboardGain();
 }
 function liftExternal(){
  if(playedPort?.state==='connected'){
   for(const n of held)playedPort.send([128,n,0]);
   for(const cc of pedals)playedPort.send([176,cc,0]);
   if(bent)playedPort.send([224,0,64]);
  }
  held.clear();pedals.clear();bent=false;playedPort=null;
 }
 function play(bytes){
  if(!ownsKeys())return;
  if(mode==='browser'){synth?.sendMessage(bytes);return;}
  if(mode!=='logic'||dest?.state!=='connected')return;
  const port=bridgePort||dest,[k,a,b]=bytes;
  if(playedPort!==port){liftExternal();playedPort=port;}
  port.send(bytes);
  if(k===144&&b)held.add(a);else if(k===128||k===144)held.delete(a);
  if(k===176&&[64,66,69].includes(a)){if(b>=64)pedals.add(a);else pedals.delete(a);}
  if(k===176&&(a===120||a===123))held.clear();
  if(k===176&&a===121){pedals.clear();bent=false;}
  if(k===224)bent=a!==0||b!==64;
 }
 function release(){
  timers.forEach(clearTimeout);timers=[];
  if(mode==='browser'){
   for(const cc of [64,66,69,120])send([176,cc,0]);
   send([224,0,64]);
  }
  liftExternal();
 }
 function apply(){
  release();
  for(const b of [[0xb0,0,0],[0xb0,32,0],[0xc0,program]])send(b);
  if(mode==='logic')logicVolume();
  const p=book?.patches[program];
  patch.title=describe(p);preview.title='Audition '+(p?.label||'keyboard patch');
  preview.disabled=!p?.zones.length; // A tacit patch must actually be silent.
 }
 function choices(){
  const ids=book?.songs[slug]||[];
  program=ids.includes(saved(slug))?saved(slug):ids[0]??0;
  patch.replaceChildren(...ids.map(id=>new Option(book.patches[id].label,id)));
  patch.value=String(program);patch.disabled=ids.length<2;apply();
 }
 function choose(id,notes=null){
  cancelCues();++previewRequest;slug=id;cueNotes=notes;
  if(book){choices();return;}
  if(mode!=='off')void readPatches();
  else void SolsticeBook.afterPaint().then(readPatches);
 }
 function readPatches(){
  return bookTask??=SolsticeBook.read('full-practice-keys.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Keyboard patch list unavailable');return r.json();})
   .then(b=>{book=b;choices();return b;}).catch(e=>{bookTask=null;info(e.message);});
 }
 async function browserSound(){
  if(!ctx||ctx.state==='closed')ctx=new AudioContext({latencyHint:'interactive'});
  const resumed=ctx.resume();
  if(!synthTask)synthTask=(async()=>{
   const [mod,,sf]=await Promise.all([import('./vendor/solstice-keys/synth.js'),ctx.audioWorklet.addModule(asset+'processor.js'),
    fetch(asset+'solstice-keys.sf2',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Keyboard sound bank unavailable');return r.arrayBuffer();})]);
   const engine=new mod.WorkletSynthesizer(ctx);
   try{
    await engine.soundBankManager.addSoundBank(sf,'solstice');await engine.isReady;
    const gain=ctx.createGain(),guard=ctx.createDynamicsCompressor();
    // Quiet solo patches need makeup gain. Keep velocity layers and pedal expression intact.
    gain.gain.value=ownsKeys()?level/50:0;guard.threshold.value=-3;guard.knee.value=1;
    guard.ratio.value=20;guard.attack.value=.00025;guard.release.value=.09;
    engine.connect(gain);gain.connect(guard);guard.connect(ctx.destination);keysGain=gain;synth=engine;
   }
   catch(e){engine.destroy();throw e;}
  })().catch(e=>{synthTask=null;throw e;});
  await Promise.all([resumed,synthTask]);
 }
 function detach(){
  if(source){source.onmidimessage=null;void source.close().catch(()=>{});source=null;}
 }
 function attach(port){
  if(source===port)return;if(source)release();detach();source=port;if(!source)return;
  source.onmidimessage=e=>{
   if(!ownsKeys()||source!==port)return;
   const [s,a]=e.data,k=s&240;
   if(![128,144,160,208,224].includes(k)&&!(k===176&&[1,7,11,64,66,67,69,120,121,123].includes(a)))return;
   const bytes=[k,...e.data.slice(1)];
   if(mode==='browser'||(mode==='logic'&&bridgePort?.state==='connected'))play(bytes);
  };
 }
 async function ports(wantClaim=false){
  if(!midi)return;
  const outputs=[...midi.outputs.values()];
  const named=name=>outputs.find(p=>p.name===name&&p.state==='connected')||null;
  const nextControl=named(controlName),changed=nextControl!==control,oldSession=session,hadCoordinator=coordinated;
  if(changed){cancelClaim();control=nextControl;}
  if(control&&!tab){
   do{tab=1+(crypto.getRandomValues(new Uint32Array(1))[0]%262143);}while(named(sessionPrefix+tab));
  }
  if(control)coordinated=true;
  session=control&&named(sessionPrefix+tab);
  if(oldSession!==session||coordinated!==hadCoordinator){
   if(oldSession||!session){cancelCues();++previewRequest;release();detach();}
   if(session)cancelClaim();
   if(mode==='browser')keyboardGain();
  }
  if(wantClaim||changed)claim();
  bridgePort=coordinated?session:named(focusBridge);
  if(mode==='logic'){
   const logic=named(logicName),port=coordinated?session:logic;
   if(!port||!logic){cancelCues();++portEpoch;release();dest=null;detach();if(!logic)info('Logic MIDI input is offline');return;}
   if(dest!==port){
    if(dest)cancelCues();
    const token=++portEpoch;await port.open();if(token!==portEpoch||mode!=='logic')return;
    dest=port;info('');apply();
   }
   // A Mac without the focus helper already delivers physical keys to Logic.
   if(!bridgePort){if(source)release();detach();return;}
  }
  if(mode!=='browser'&&mode!=='logic')return;
  const available=[...midi.inputs.values()].filter(p=>p.state==='connected'&&!/^(Logic Pro Virtual Out|IAC Driver)/i.test(p.name));
  const selected=available.find(p=>p.id===lastInput)||(available.length===1?available[0]:null);
  input.replaceChildren(new Option('Choose MIDI input',''),...available.map(p=>new Option(p.name,p.id)));
  input.value=selected?.id||'';input.hidden=!available.length;connect.hidden=!!available.length;
  attach(ownsKeys()?selected:null);
  if(selected){lastInput=selected.id;remember('input',lastInput);info('');}else if(!available.length)info('No MIDI keyboard connected');
 }
 async function access(){
  if(!navigator.requestMIDIAccess)throw Error('Web MIDI is unavailable in this browser');
  if(!midi){accessTask??=navigator.requestMIDIAccess({sysex:false}).catch(e=>{accessTask=null;throw e;});
   midi=await accessTask;midi.onstatechange=()=>{void ports().catch(e=>info(e.message));};}
  await ports(true);
 }
 async function activate(next,withKeys=false){
  const token=++epoch;++portEpoch;release();detach();const old=dest;dest=null;if(old)void old.close().catch(()=>{});
  if(next==='off'){cancelClaim();if(tab&&control&&mode!=='off')signal(0x80);}
  mode=route.value=next;info('');connect.hidden=mode!=='browser';input.hidden=true;
  if(mode!=='browser'&&ctx?.state==='running')void ctx.suspend().catch(()=>{});
  try{
   if(mode==='browser'){
    info('Loading keyboard...');
    const listening=withKeys?access().then(()=>{if(token===epoch)remember('browser','on');}).catch(e=>e):null;
    const [,failure]=await Promise.all([browserSound(),listening]);if(token!==epoch)return;
    info('');apply();if(midi)await ports();if(failure)info(failure.message);
   }
   else if(mode==='logic')await access();
  }catch(e){if(token===epoch){info(e.message);if(mode==='logic'){mode=route.value='off';}}}
 }
 route.onchange=()=>{
  cancelCues();manualRoute=true;
  if(route.value!=='browser')remember('browser','off');
  void activate(route.value,route.value==='browser');
 };
 patch.onchange=()=>{cancelCues();++previewRequest;program=Number(patch.value);save(slug,program);apply();};
 connect.onclick=()=>{void access().then(()=>{if(mode==='browser')remember('browser','on');}).catch(e=>info(e.message));};
 input.onchange=()=>{lastInput=input.value;remember('input',lastInput);attach(ownsKeys()?midi?.inputs.get(lastInput)||null:null);};
 async function regain(){
  if(globalThis.SolsticeBook?.portable)return;
  if(!foreground())return;
  if(mode!=='off'){
   if(mode==='browser'){keyboardGain();if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});}
   if(midi)await ports(true);return;
  }
  if(manualRoute||read('browser')==='off'||!navigator.requestMIDIAccess)return;
  let permission;
  try{permission=await navigator.permissions.query({name:'midi',sysex:false});}catch{return;}
  if(permission.state==='granted'&&foreground()&&!manualRoute&&mode==='off')await activate('browser',true);
 }
 function handoff(){
  if(foreground()){void regain().catch(e=>info(e.message));return;}
  cancelCues();cancelClaim();
  if(coordinated)return; // A neutral window or tab leaves the last instrument playing.
  ++previewRequest;
  release();if(mode==='browser')keyboardGain();
  detach();
 }
 window.addEventListener('blur',handoff);
 window.addEventListener('focus',handoff);
 document.addEventListener('visibilitychange',handoff);
 // Browsers may defer an already-authorized instrument's audio until a gesture.
 const resume=()=>{if(coordinated)claim();if(mode==='browser'&&ctx?.state==='suspended')void ctx.resume().catch(()=>{});};
 window.addEventListener('pointerdown',resume,{capture:true});
 window.addEventListener('keydown',resume,{capture:true});
 void SolsticeBook.afterPaint().then(regain).catch(e=>info(e.message));
 async function holdCue(single,controller){
  if(controller.signal.aborted||!cueNotes?.length||single!==null&&!cueNotes.includes(single)){controller.abort();return;}
  const notes=single===null?cueNotes:[single],voices=[];
  cueHolds.add(controller);
  controller.signal.addEventListener('abort',()=>{
   cueHolds.delete(controller);
   for(const [n,v] of voices)if(--v.users===0){cueVoices.delete(n);v.send([0x80,n,0]);}
  },{once:true});
  try{
   if(globalThis.SolsticeBook?.portable){
    ctx??=new AudioContext();await ctx.resume();if(controller.signal.aborted)return;
    const tones=notes.map(n=>MeleteFullPracticeRange.tone(ctx,ctx.destination,n));
    controller.signal.addEventListener('abort',()=>tones.forEach(v=>v.stop()),{once:true});return;
   }
   if(mode==='off')await activate('browser');
   else if(mode==='browser'&&(!synth||ctx.state!=='running'))await browserSound();
   if(!book)await readPatches();
   if(controller.signal.aborted)return; // A cold sound bank may finish loading after release.
   const port=bridgePort||dest;
   const wire=mode==='browser'&&synth?b=>synth.sendMessage(b):
    mode==='logic'&&port?.state==='connected'?b=>{if(port.state==='connected')port.send(b);}:null;
   if(!wire||!ownsKeys()||!book?.patches[program]?.zones.length){controller.abort();return;}
   for(const n of notes){
    let v=cueVoices.get(n);
    if(!v){wire([0x90,n,64]);v={users:0,send:wire};cueVoices.set(n,v);}
    v.users++;voices.push([n,v]);
   }
  }catch(e){info(e.message);controller.abort();}
 }
 async function audition(){
  if(cueNotes)return; // Choir controls use holdCue; only patch demonstrations are timed.
  const request=++previewRequest,n=book?program:null;
  try{await Promise.all([mode==='off'?activate('browser'):mode==='browser'?browserSound():null,readPatches()]);}
  catch(e){info(e.message);return;}
  if(request!==previewRequest||(n!==null&&program!==n)||!book?.patches[program]?.zones.length||
     (mode==='browser'&&!synth)||mode==='off'||(mode==='logic'&&!dest))return;
  release();
  const selected=book.patches[program],notes=selected.previewChord;
  if(notes){
   notes.forEach(key=>play([0x90,key,90]));
   timers.push(setTimeout(()=>notes.forEach(key=>play([0x80,key,0])),1500));return;
  }
  const phrase=book.previews?.[slug];
  if(phrase){
   let at=0;
   for(const [beats,...keys] of phrase.chords){
    const down=()=>keys.forEach(key=>play([0x90,key,90]));
    if(at)timers.push(setTimeout(down,at));else down();
    at+=beats*phrase.beatMs;
    timers.push(setTimeout(()=>keys.forEach(key=>play([0x80,key,0])),at-40));
   }
   return;
  }
  const splitNotes=selected.zones.map((z,i)=>Math.max(z.lo??0,Math.min(z.hi??127,selected.previewNote??(i?76:60))));
  splitNotes.forEach((key,i)=>{timers.push(setTimeout(()=>play([0x90,key,90]),i*420),setTimeout(()=>play([0x80,key,0]),i*420+340));});
 }
 preview.onclick=()=>audition();
 window.addEventListener('pagehide',()=>{cancelCues();void activate('off');});
 return {choose,holdCue,cancelCues,setLevel,get catalog(){return book||readPatches();}};
}
root.MeleteFullPracticeKeys={bind};
})(globalThis);

;
/* Reference lengths use the recording clock, never the practice speed or trim. */
(function(root){
'use strict';
const wpm=130;
const markHarmonies=Object.freeze({
 'songs-stay-sung':'Bass part in the trio',
 'here-comes-the-sun':'Unison and harmony as marked in the lyrics',
 'brighter-than-today':'End of each chorus and the following Oh'
});
// Master script, Dec 12. Count spoken words only, never speaker names or partials.
const breaks={
 'the-circle':[['Spoken','Welcome',{id:'welcome',words:415}],
  ['Spoken','The Roman Oration',{id:'roman-oration',words:1005}]],
 'autumn':[['Spoken','Recessional',{id:'recessional',words:306}]],
 'hymn-to-breaking-strain':[['Spoken','Managed Decline',{id:'managed-decline',personal:true,words:516}]],
 'who-by-fire':[['Spoken','How the Enlightenment Ends',{id:'enlightenment',words:345}]],
 'no-one-survives':[['Spoken','Daughter',{id:'daughter',personal:true,words:417}],
  ['Silence','Moment of Silence',{id:'silence',seconds:60}]],
 'songs-stay-sung':[['Spoken','Mother',{id:'mother',personal:true,partial:'Introduction only'}]],
 'the-seed':[['Spoken','500 Million, but Not a Single One More',{id:'500-million',words:719}]],
 'a-toast-for-unknown-heroes':[['Spoken','Rise to the Occasion',{id:'rise',personal:true,partial:'Introduction only'}]],
 'brighter-than-today':[['Spoken','Gratitude',{id:'gratitude',partial:'Closing line only'}]]
};
function items(songs){
 return songs.flatMap(s=>[s,...(breaks[s.id]||[]).map(([kind,title,cue])=>({...cue,kind,title,after:s.id}))]);
}
function duration(cue){
 const seconds=cueSeconds(cue);
 return seconds==null?'TBD':(cue.words?'≈':'')+clock(seconds);
}
// Only fetch a personal reading on explicit selection. Never put it in the songbook.
async function showReading(article,cue,read){
 const heading=document.createElement('h2'),detail=document.createElement('small'),body=document.createElement('div');
 heading.textContent=cue.title;
 detail.textContent=[duration(cue),cue.words?cue.words+' words at '+wpm+' wpm':cue.partial].filter(Boolean).join(' · ');
 article.replaceChildren(heading,detail,body);article.scrollTop=0;
 if(cue.kind==='Silence')return;
 body.textContent='Loading…';
 try{
  const path=cue.personal?'solstice-speech.php?item='+encodeURIComponent(cue.id):'full-practice-readings.json';
  const result=await read(path,{cache:'no-store'});
  if(!result.ok)throw Error();
  const data=await result.json(),paragraphs=cue.personal?data:data[cue.id];
  if(!Array.isArray(paragraphs)||!paragraphs.length)throw Error();
  body.replaceChildren();
  for(const text of paragraphs){
   const p=document.createElement('p'),prefix=text.match(/^(Vaniver|Jennifer|Julia|Ross|Vlad|Dave):\s*/)?.[0]||'';
   if(prefix){
    const speaker=document.createElement('strong');speaker.textContent=prefix;p.append(speaker);
   }
   p.append(text.slice(prefix.length));body.append(p);
  }
 }catch{
  body.textContent=cue.personal?'Personal script unavailable.':'Could not load this reading.';
 }
}
function reference(base,group,choice){
 const id=choice??group?.preferredReference;
 return group?.alternatives&&Object.hasOwn(group.alternatives,id)?group.alternatives[id]:base;
}
function rehearsalRecording(catalog,id){
 return catalog.showRecordings?.[id]??catalog.references?.[id]?.preferredReference??'playlist';
}
function seconds(rec){
 const p=rec.tracks?.find(t=>t.id==='vocals')?.playback;
 if(p?.frames>0&&p.sampleRate>0)return p.frames/p.sampleRate;
 return rec.referenceSeconds>0?rec.referenceSeconds:null;
}
const cueSeconds=cue=>cue?.words>0?60*cue.words/wpm:cue?.seconds??null;
function clock(s){
 if(!Number.isFinite(s))return 'TBD';
 const t=Math.round(s),h=Math.floor(t/3600),m=Math.floor(t/60)%60,ss=String(t%60).padStart(2,'0');
 return h?h+':'+String(m).padStart(2,'0')+':'+ss:m+':'+ss;
}
function timing(catalog){
 let music=0,spoken=0,unknownSongs=0,unknownSpeeches=0;
 const songs=new Map();
 for(const s of catalog.songs){
  const duration=seconds(reference(s,catalog.references?.[s.id],rehearsalRecording(catalog,s.id)));
  songs.set(s.id,duration);
  if(s.season==='Reserve'||s.season==='Walk-out')continue;
  if(duration==null)unknownSongs++;else music+=duration;
  for(const [,,cue] of breaks[s.id]||[]){
   const d=cueSeconds(cue);if(d==null)unknownSpeeches++;else spoken+=d;
  }
 }
 return {songs,music,spoken,total:music+spoken,unknownSongs,unknownSpeeches};
}
const api={wpm,breaks,items,duration,showReading,markHarmonies,reference,rehearsalRecording,seconds,cueSeconds,clock,timing};
root.MeleteFullPracticeProgram=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* A private three-second cue. No mixer, microphone, band sync or chart transport. */
(() => {
 'use strict';
 const path=id=>'band-set/openings/'+id+'.json';
 function attach(button,read,embedded={}){
  const audio=new Audio(),saved=new Map(Object.entries(embedded));
  audio.preload='auto';audio.setAttribute('playsinline','');
  let id=null,generation=0,blocked=false,state='',title='';
  const paint=()=>{
   button.hidden=!id;button.disabled=blocked||state==='loading';
   const label=state==='playing'?'Stop cue':state==='error'?'Retry cue':state==='loading'?'Loading cue':'Hear 3s';
   button.querySelector('span').textContent=label;
   button.setAttribute('aria-label',label+' · '+title);
   button.title=state==='error'?'Cue unavailable. Tap to retry.':label+' · '+title+' · rehearsal key and tempo';
   button.dataset.playing=String(state==='playing');
  };
  async function get(song){
   if(saved.has(song))return saved.get(song);
   if(!/^[a-z0-9-]+$/.test(song)||!read)throw Error('Cue unavailable');
   const pending=(async()=>{
    const res=await read(path(song),{cache:'no-cache',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Cue unavailable');
    const cue=await res.json();
    if(cue.seconds!==3||typeof cue.audio!=='string'||cue.audio.length<1000||cue.audio.length>54000)
     throw Error('Invalid cue');
    return cue.audio;
   })();
   saved.set(song,pending);
   try{return await pending;}catch(e){saved.delete(song);throw e;}
  }
  function stop(){audio.pause();if(state==='playing'){state='ready';paint();}}
  async function select(song,name){
   if(song===id&&state!=='error'){paint();return;}
   const seq=++generation;stop();id=song;title=name||'';
   audio.removeAttribute('src');audio.load();state='loading';paint();
   if(!id)return;
   try{
    const clip=await get(id);if(seq!==generation)return;
    audio.src='data:audio/mpeg;base64,'+clip;audio.load();state='ready';
   }catch{if(seq!==generation)return;state='error';}
   paint();
  }
  audio.addEventListener('ended',()=>{if(state==='playing'){state='ready';paint();}});
  audio.addEventListener('error',()=>{if(audio.error&&audio.hasAttribute('src')&&id){state='error';saved.delete(id);paint();}});
  button.onclick=async()=>{
   if(blocked||!id)return;
   if(state==='error'){await select(id,title);if(state!=='ready')return;}
   if(state==='playing'){stop();return;}
   if(state!=='ready')return;
   const seq=generation;audio.currentTime=0;state='playing';paint();
   try{await audio.play();}catch(e){if(seq===generation&&state==='playing'){state=e.name==='AbortError'?'ready':'error';paint();}}
  };
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  return {select,stop,get,block(on){if(on===blocked)return;blocked=on;if(on)stop();paint();}};
 }
 globalThis.SolsticeOpening={attach};
})();

;
/* Transport uses performed time; waveforms always use the uncut recording's clock. */
(function(root){'use strict';
class Edit {
 constructor(row){
  this.rate=row.rate;this.full=row.frames/row.rate;this.frames=0;this.cuts=[];this.spans=[];
  let last=0;
  for(const [a,z] of row.keep){
   if(!Number.isSafeInteger(a)||!Number.isSafeInteger(z)||a<last||z<=a||z>row.frames)throw Error('Invalid concert edit');
   if(a>last)this.cuts.push([last/row.rate,a/row.rate]);
   this.spans.push({a,z,at:this.frames});this.frames+=z-a;last=z;
  }
  if(last<row.frames)this.cuts.push([last/row.rate,this.full]);
  if(!this.frames||!this.cuts.length)throw Error('Empty concert edit');
  this.seconds=this.frames/this.rate;this.id=row.keep.map(x=>x.join('-')).join('.');
  this.rendered=row.rendered;this.waves=row.waves;this.tail=row.tail;
  this.overdubs=row.overdubs;
  for(const lane of Object.values(this.overdubs||{})){
   let end=0;
   for(const [a,z] of lane.spans){
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(z)||a<end||a>=z||!this.spans.some(s=>s.a<=a&&z<=s.z))
     throw Error('Invalid rehearsal overdub');
    end=z;
   }
   this.id+=':'+Object.values(lane.keys).map(t=>t.sha256).join('.');
  }
  if(this.tail){
   const last=this.spans.at(-1);
   if(this.tail.end!==last.z||!Number.isSafeInteger(this.tail.start)||
      this.tail.start<last.a||this.tail.start>=last.z)throw Error('Invalid concert ending');
   if(this.tail.pulseSource){
    const [a,z]=this.tail.pulseSource;
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(z)||a<0||z>row.frames||z-a!==this.tail.end-this.tail.start)
     throw Error('Invalid concert ending pulse');
   }
   this.id+=':'+this.tail.start+':'+[this.tail.tracks,...Object.values(this.tail.byShift||{})].flatMap(ts=>Object.values(ts).map(t=>t.sha256)).join('.');
  }
 }
 async prepareTail(ctx,load,shift=0){
  if((!this.tail&&!this.overdubs)||(this.guide&&this.guideShift===shift))return;
  const tracks=this.tail?(shift?this.tail.byShift?.[shift]:this.tail.tracks):{};
  if(!tracks)throw Error('Rehearsal ending unavailable in this recording key.');
  const decode=async(t,length)=>{
   if(!t)throw Error('Rehearsal guide unavailable in this recording key.');
   const b=await ctx.decodeAudioData(await load(t.file));
   if(b.sampleRate!==this.rate||b.length!==length)throw Error('Rehearsal guide does not match the recording clock.');
   return Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i));
  };
  const [channels,overdubs]=await Promise.all([
   Promise.all(Object.entries(tracks).map(async([id,t])=>[id,await decode(t,this.tail.end-this.tail.start)])),
   Promise.all(Object.entries(this.overdubs||{}).map(async([id,lane])=>{
    const data=await decode(lane.keys[shift],lane.spans.reduce((n,[a,z])=>n+z-a,0));let offset=0;
    return [id,lane.spans.map(([a,z])=>{const start=offset;offset+=z-a;return {a,z,start,data};})];
   })),
  ]);
  this.guide=Object.fromEntries(channels);this.dubs=Object.fromEntries(overdubs);this.guideShift=shift;
 }
 preview(peaks,tracks){
  if(!this.guide)return peaks;
  return peaks.map((p,i)=>{
   const out=p.slice(),step=this.full*this.rate/p.length,id=tracks[i].id;
   const fill=(a,z,offset,data)=>{
    for(let k=Math.ceil(a/step);k*step<z;k++){
     let v=0;for(const ch of data)for(let j=offset+Math.floor(k*step-a);j<Math.min(offset+z-a,offset+(k+1)*step-a);j++)v=Math.max(v,Math.abs(ch[j]));
     out[k]=v;
    }
   };
   for(const d of this.dubs?.[id]||[])fill(d.a,d.z,d.start,d.data);
   if(this.tail)fill(this.tail.start,this.tail.end,0,this.guide[id]||[]);
   return out;
  });
 }
 compactFrame(f){
  for(const {a,z,at} of this.spans)if(f<z)return at+Math.max(0,f-a);
  return this.frames;
 }
 toPlay(s){return this.compactFrame(s*this.rate)/this.rate;}
 toSource(s,left=false){
  const f=Math.max(0,s*this.rate);
  for(const {a,z,at} of this.spans)if(f<at+z-a||(left&&f<=at+z-a))return (a+f-at)/this.rate;
  return this.spans.at(-1).z/this.rate;
 }
 contains(s){const f=Math.round(s*this.rate);return this.spans.some(({a,z})=>f>=a&&f<z);}
 projectMap(map){
  if(!map)return null;
  const donor=this.tail?.pulseSource;
  const project=(items,time)=>{
   const original=[],ending=[];
   items.forEach((x,i)=>{
    const t=time(x),f=Math.round(t*this.rate);
    if(this.contains(t)&&(!donor||f<this.tail.start))original.push([i,this.toPlay(t)]);
    if(donor&&f>=donor[0]&&f<donor[1])ending.push([i,this.compactFrame(this.tail.start+f-donor[0])/this.rate]);
   });
   return original.concat(ending);
  };
  const beats=project(map.times,t=>t),bars=map.meterReview?.bars||[];
  return {...map,duration:this.seconds,times:beats.map(p=>p[1]),beatLabels:beats.map(([i])=>map.beatLabels?.[i]),
   downbeats:project(map.downbeats||[],t=>t).map(p=>p[1]),
   meterReview:{...map.meterReview,bars:project(bars,b=>b.start).map(([i,start])=>({...bars[i],start}))}};
 }
 // Write only kept samples, even for a decoder block straddling a cut. A 3 ms
 // taper on either side of internal joins removes clicks without shifting a beat.
 copy(src,from,dst,track,channel=0){
  const fade=Math.round(this.rate*.003);
  for(const {a,z,at} of this.spans){
   const lo=Math.max(a,from),hi=Math.min(z,from+src.length);
   if(lo>=hi)continue;
   dst.set(src.subarray(lo-from,hi-from),at+lo-a);
   if(this.overdubs?.[track]&&!this.dubs?.[track])throw Error('Rehearsal overdub not loaded');
   for(const d of this.dubs?.[track]||[]){
    const first=Math.max(d.a,lo),last=Math.min(d.z,hi),data=d.data[channel]||d.data[0];
    if(first>=last)continue;
    const edge=Math.round(this.rate*.008);
    for(let f=first;f<last;f++){
     const gain=Math.min(1,(f-d.a)/edge,(d.z-1-f)/edge),i=at+f-a;
     dst[i]+=gain*(data[d.start+f-d.a]-dst[i]);
    }
   }
   if(at)for(let f=lo;f<Math.min(hi,a+fade);f++)dst[at+f-a]*=(f-a)/fade;
   if(at+z-a<this.frames)for(let f=Math.max(lo,z-fade);f<hi;f++)dst[at+f-a]*=(z-1-f)/fade;
   if(this.tail){
    const start=this.tail.start,release=Math.round(this.rate*.04);
    for(let f=Math.max(lo,start-release);f<Math.min(hi,start);f++)dst[at+f-a]*=(start-f)/release;
    if(hi>start){
     if(!this.guide)throw Error('Rehearsal ending not loaded');
     const data=this.guide[track],p=Math.max(lo,start);
     if(data)dst.set((data[channel]||data[0]).subarray(p-start,hi-start),at+p-a);
     else dst.fill(0,at+p-a,at+hi-a);
    }
   }
  }
 }
 laneSpans(spans){
  return spans.flatMap(s=>this.spans.flatMap(({a,z,at})=>{
   const from=Math.max(s.from,at/this.rate),to=Math.min(s.to,(at+z-a)/this.rate),offset=(a-at)/this.rate;
   return to>from?[{...s,from:from+offset,to:to+offset,clip:{...s.clip,sourcePosition:s.clip.sourcePosition+offset}}]:[];
  }));
 }
}
const api={Edit};root.MeleteConcertEdits=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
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

;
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

;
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

;
/* Word-spaced rehearsal charts, using the same performed attacks as the beat grid. */
(function(root){
'use strict';
const labelFor=(sheet,entry,s)=>sheet.songbook?.labels?.[s]??entry.sections[s].label;
const atBeat=(bar,beat)=>bar.liveOnly?null:bar.start+beat/(bar.referenceBeats??bar.beats)*(bar.end-bar.start);
const sameLine=(a,b)=>a&&b&&a.s===b.s&&a.l===b.l;
const attacksOf=bar=>bar.bandChords??bar.chords;
function model(sheet,entry,wholeBars=false,keepLyric=()=>true){
 const result=[],book=sheet.songbook||{},inserts=new Map();
 for(const extra of book.inserts||[])inserts.set(extra.measure,[...(inserts.get(extra.measure)||[]),extra]);
 const words=sheet.bars.map(b=>(b.bandText??b.text??[]).map(([beat,s,l,lo,hi],i)=>{
  const id=s+':'+l,text=book.lines?.[id]??entry.sections[s].lines[l];
  const detail=entry.performance?.sections[s]?.lines[l];
  const times=b.bandLyricTimes??b.lyricSeekTimes;
  const time=b.liveOnly?null:times?times[i]:lo===0&&!book.beatSeek?.includes(id)?
   (sheet.lineTimes?.[id]??entry.timing.lines[s][l]??atBeat(b,beat)):atBeat(b,beat);
  return {beat,s,l,lo,hi,text,time,detail};
 }).filter(w=>w.text.slice(w.lo,w.hi).trim()&&(!Number.isFinite(w.time)||keepLyric(w.time))));
 const following=[];let next=null;
 for(let i=words.length-1;i>=0;i--){following[i]=next;next=words[i][0]||next;}
 let heading='Intro',section='intro',meter='4/4',pendingClose=null;
 for(const [i,bar] of sheet.bars.entries()){
  const firstSection=bar.sections?.[0];
  if(firstSection!=null){heading=labelFor(sheet,entry,firstSection);section='s'+firstSection;}
  else if(bar.label){heading=bar.label;section='b'+i;}
  meter=bar.meter||meter;
  const pulse=['6/8','9/8','12/8'].includes(meter)?3:1;
  const fragments=words[i],attacks=attacksOf(bar);
  const printed={section,label:heading};
  for(const w of fragments){
   let row=result.at(-1);
   if(!sameLine(row,w)||wholeBars&&row.barIndex!==i||w.lo<row.hi||w.text.slice(row.hi,w.lo).trim()){
    row={kind:'line',section:'s'+w.s,label:labelFor(sheet,entry,w.s),s:w.s,l:w.l,source:w.text,lo:w.lo,hi:w.hi,
     detail:w.detail,roles:book.spans?.[w.s+':'+w.l]??w.detail?.spans,time:w.time,measure:bar.number,chords:[]};
    if(wholeBars)Object.assign(row,printed,{barIndex:i});
    result.push(row);
   }else row.hi=w.hi;
   const hold=bar.lyricHold;
   if(hold?.section===w.s&&hold.line===w.l&&hold.start>=w.lo&&hold.end<=w.hi)row.lyricHold=hold;
   w.row=row;
  }
  let blank;
  if(!fragments.length){
   const prev=result.at(-1),follow=following[i];
   if(!wholeBars&&sameLine(prev,follow)&&follow.lo>=prev.hi&&!prev.source.slice(prev.hi,follow.lo).trim())blank=prev;
   else{
    blank={kind:'music',section,label:heading,measure:bar.number,rest:!!bar.bandRest,time:bar.liveOnly?null:bar.seekAt??bar.start,chords:[]};
    if(wholeBars)Object.assign(blank,printed,{barIndex:i});
    result.push(blank);
   }
  }
  for(const [j,[symbol,beat]] of attacks.entries()){
   const exact=fragments.find(w=>w.beat===beat),prior=exact||fragments.findLast(w=>w.beat<beat);
   const row=prior?.row??fragments[0]?.row??blank,stamp=atBeat(bar,beat);
   let at;
   if(exact)at=exact.lo;
   else if(!prior)at=fragments.length?(row.lo===fragments[0].lo?-1:fragments[0].lo):row.hi;
   else{
    // Some newer band changes fall between the source's sung anchors. Prefer an
    // explicitly timed word; otherwise use a real word boundary, not a guessed syllable.
    const hint=prior.detail?.chords?.find(c=>c.symbol===symbol&&c.at>=prior.lo&&c.at<prior.hi&&Number.isFinite(c.time)&&Math.abs(c.time-stamp)<.075);
    const end=fragments.find(w=>w.beat>beat)?.beat??bar.beats;
    const target=prior.lo+(prior.hi-prior.lo)*(beat-prior.beat)/(end-prior.beat);
    const starts=Array.from(prior.text.slice(prior.lo,prior.hi).matchAll(/\S+/g),m=>prior.lo+m.index);
    at=hint?.at??[...starts,prior.hi].reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a,prior.hi);
   }
   const last=attacks.length>1&&j===attacks.length-1,close=last&&beat>=bar.beats-pulse;
   const chord={symbol,at,time:stamp,measure:bar.number,beat,open:attacks.length>1&&!j,close};
   if(bar.singleHits?.includes(beat))chord.singleHit=true;
   if(bar.fermata?.includes(beat))chord.fermata=true;
   if(bar.lyricHold?.beat===beat)chord.heldChange=true;
   if(pendingClose!=null){chord.closesMeasure=pendingClose;pendingClose=null;}
   row.chords.push(chord);
   if(last&&!close){
    // A held chord closes at the next attack, or at this bar's edge before silence/end.
    const nextBar=sheet.bars[i+1];
    if(nextBar&&attacksOf(nextBar).length)pendingClose=bar.number;
    else (fragments.at(-1)?.row??row).pipeAtEnd=true;
   }
  }
  for(const extra of inserts.get(bar.number)||[])result.push({kind:'insert',section:'insert'+i,label:extra.label,lines:extra.lines});
 }
 for(const row of result.filter(r=>r.kind==='line')){
  let start=row.lo,end=row.hi;while(start<end&&/\s/.test(row.source[start]))start++;
  while(end>start&&/\s/.test(row.source[end-1]))end--;
  row.text=row.source.slice(start,end);
  if(row.lyricHold){const h=row.lyricHold;row.lyricHold={from:h.start-start,to:h.end-start,extra:h.extra};}
  row.spans=(row.roles||[]).filter(r=>r.to>start&&r.from<end).map(r=>({...r,from:Math.max(0,r.from-start),to:Math.min(end,r.to)-start}));
  for(const c of row.chords){
   if(c.at===-1)continue;
   let offset=Math.max(start,Math.min(end,c.at));while(offset<end&&/\s/.test(row.source[offset]))offset++;
   c.at=offset-start;
  }
 }
 return result;
}
// The Survives chart has hand-aligned chord/word offsets. Print the pickups
// with their phrases, but keep every chord and tap target on its recorded bar.
function phraseChart(sheet,entry,keepLyric=()=>true){
 const bars=sheet.bars,measures=[],attacks=[],starts=new Map();
 let label='Intro',section='intro',sectionStart=0;
 for(const [i,b] of bars.entries()){
  if(b.sections?.length||b.label){
   label=b.sections?.length?labelFor(sheet,entry,b.sections[0]):b.label;
   section='b'+i;sectionStart=i;
  }
  const bridge=label==='Bridge'||label==='Violin solo';
  const row={kind:'music',section,label:label==='Violin solo'?'Bridge (violin solo)':label,barIndex:i,measure:b.number,
   time:b.start,chords:[],instrumentalGroup:bridge,systemId:section+':'+Math.floor((i-sectionStart)/4)};
  measures.push(row);
  for(const [symbol,beat] of attacksOf(b)){
   for(const [t,s,l,lo] of b.bandText??b.text??[])if(t===beat)starts.set([s,l,lo].join(':'),attacks.length);
   const chord={symbol,beat,measure:b.number,time:atBeat(b,beat),open:false,close:false};
   attacks.push({row,chord});row.chords.push(chord);
  }
 }
 for(const [s,verse] of entry.sections.entries())for(const [l,text] of verse.lines.entries()){
  const cue=entry.performance?.sections[s]?.lines[l],notes=cue?.chords,time=entry.timing.lines[s][l];
  if(!notes?.length)return null;
  const k=starts.get([s,l,notes[0].at].join(':'));
  if(k==null||!keepLyric(time))return null;
  const groups=[];
  for(const [j,n] of notes.entries()){
   const target=attacks[k+j];
   if(!target||target.chord.symbol!==n.symbol||target.chord.at!=null)return null;
   if(target.row!==groups.at(-1)?.row)groups.push({row:target.row,offsets:[]});
   groups.at(-1).offsets.push(n.at);target.chord.at=n.at;
  }
  let lo=0;
  for(const [j,{row,offsets}] of groups.entries()){
   const next=groups[j+1];
   // Each downbeat finishes a clause. Break after that word, never inside it.
   const hi=!next||next.offsets[0]>=text.length?text.length:
    offsets.at(-1)+(text.slice(offsets.at(-1)).match(/^\S*\s*/)?.[0].length||0);
   if(!row.instrumentalGroup)row.systemId=s+':'+l;
   if(hi>lo){
    Object.assign(row,{kind:'line',s,l,lo,hi,source:text,text:text.slice(lo,hi).trimEnd(),detail:cue,
     spans:(cue.spans||[]).filter(r=>r.to>lo&&r.from<hi).map(r=>({...r,from:Math.max(0,r.from-lo),to:Math.min(hi,r.to)-lo})),
     time:j?row.time:time});
    for(const c of row.chords)c.at=Math.min(row.text.length,Math.max(0,c.at-lo));
   }
   lo=hi;
  }
 }
 for(const [i,row] of measures.entries()){
  if(row.chords.length<2)continue;
  const last=row.chords.at(-1),next=measures[i+1];
  row.chords[0].open=true;
  if(last.beat>=bars[i].beats-1)last.close=true;
  else if(next?.chords.length&&next.systemId===row.systemId)next.chords[0].closesMeasure=row.measure;
  else row.pipeAtEnd=true;
 }
 return measures;
}
// Find contiguous groups of whole systems that fit side by side. An unusually wide bar
// need only set the minimum for its own column, never for its neighbors.
function packSystems(parts,count,budget,loadLimit){
 let prev=new Map([[0,{width:0,groups:[]}]]);
 for(let c=0;c<count;c++){
  const next=new Map();
  for(const [start,plan] of prev){
   let width=0,load=0;
   for(let end=start;end<parts.length-(count-c-1);end++){
    width=Math.max(width,parts[end].width);load+=parts[end].load;
    const total=plan.width+width;
    if(total>budget||load>loadLimit)break;
    if(c+1===count&&end+1!==parts.length)continue;
    if(total<(next.get(end+1)?.width??Infinity))next.set(end+1,{width:total,groups:[...plan.groups,{start,end:end+1,width}]});
   }
  }
  prev=next;
 }
 return prev.get(parts.length)?.groups;
}
const sectionsFor=new WeakMap();
function fit(body){fitFlow(body.querySelector('.prose-flow'));}
function fitFlow(flow){
 if(!flow||!flow.clientWidth)return;
 const css=getComputedStyle(flow),em=parseFloat(css.fontSize),floor=10*em,gap=parseFloat(css.columnGap);
 if(!sectionsFor.has(flow))sectionsFor.set(flow,[...flow.children].map(section=>({section,systems:[...section.children]})));
 const sections=sectionsFor.get(flow),authored=sections[0]?.section.hasAttribute('data-phrases');
 const parts=sections.flatMap(({section,systems})=>systems.map(el=>{
  const bars=[...el.querySelectorAll('.prose-measure')].map(b=>({width:b.scrollWidth+1,height:b.offsetHeight,join:b.hasAttribute('data-join-left')}));
  const system=authored&&(el.matches('.prose-system')?el:el.querySelector('.prose-system'));
  const phraseWidth=system?Math.min(flow.clientWidth,bars.reduce((n,b)=>n+b.width,0)+Math.max(0,bars.length-1)*parseFloat(getComputedStyle(system).columnGap)):0;
  return {section,el,bars,width:Math.ceil(Math.max(floor,phraseWidth,...bars.map(b=>b.width)))};
 }));
 if(!parts.length)return;
 const widest=Math.max(...parts.map(p=>p.width)),space=flow.clientWidth;
 flow.style.setProperty('--prose-bar-width',widest+'px');
 if(authored)return;
 const equal=Math.max(1,Math.floor((space+gap)/(widest+gap))),want=equal+1;
 let groups;
 if(parts.length>=want&&space>=want*floor+(want-1)*gap){
  const budget=space-(want-1)*gap;
  for(const part of parts){
   const target=Math.max(part.width,budget/want);let load=part.el.querySelector('h3')?em*1.4:0,used=0,height=0;
   for(const b of part.bars){
    let advance=b.width+(used&&!b.join?em*.25:0);
    if(used&&used+advance>target){load+=height;used=height=0;advance=b.width;}
    used+=advance;height=Math.max(height,b.height);
   }
   part.load=load+Math.max(height,em);
  }
  const average=parts.reduce((sum,p)=>sum+p.load,0)/want;
  for(const slack of [1.04,1.10,1.18]){
   groups=packSystems(parts,want,budget,Math.ceil(average*slack));if(groups)break;
  }
 }
 const signature=groups?.map(g=>g.end).join(',');
 if(groups){
  if(flow.dataset.packed!==signature){
   const cols=groups.map(({start,end})=>{
    const col=flow.ownerDocument.createElement('div');col.className='prose-column';
    let last,block;
    for(const p of parts.slice(start,end)){
     if(last!==p.section){last=p.section;block=last.cloneNode(false);col.append(block);}
     block.append(p.el);
    }
    return col;
   });
   flow.replaceChildren(...cols);flow.dataset.packed=signature;
  }
  flow.style.gridTemplateColumns=groups.map(g=>'minmax('+g.width+'px,1fr)').join(' ');
 }else if(flow.hasAttribute('data-packed')){
  for(const {section,systems} of sections)section.replaceChildren(...systems);
  flow.replaceChildren(...sections.map(s=>s.section));delete flow.dataset.packed;flow.style.removeProperty('grid-template-columns');
 }
}
// Reuse the measured column fitter for each screen. A bar wider than an equal
// column can keep its width without reducing the column count on every page.
function spreads(flow,paper,height){
 const sections=sectionsFor.get(flow);
 if(!sections?.length)return null;
 const parts=sections.flatMap(({section,systems})=>systems.map(el=>({section,el})));
 const reset=()=>{
  for(const {section,systems} of sections)section.replaceChildren(...systems);
  flow.replaceChildren(...sections.map(s=>s.section));delete flow.dataset.packed;
  flow.style.removeProperty('grid-template-columns');delete paper.dataset.spreads;
 };
 paper.dataset.spreads='';flow.replaceChildren();let start=0,count=0;
 while(start<parts.length){
  let spread,used;
  const tryEnd=end=>{
   if(end!==used){
    const page=flow.ownerDocument.createElement('div');page.className='reader-prose-spread';
    let last,group;
    for(let i=start;i<end;i++){
     const p=parts[i];
     if(last!==p.section){last=p.section;group=last.cloneNode(false);page.append(group);}
     group.append(p.el);
    }
    if(spread)spread.replaceWith(page);else flow.append(page);
    spread=page;used=end;fitFlow(page);
   }
   return spread.offsetHeight<=height&&spread.scrollWidth<=spread.clientWidth+1;
  };
  let lo=start,hi=parts.length;
  while(lo<hi){
   const end=Math.ceil((lo+hi)/2);
   if(tryEnd(end))lo=end;else hi=end-1;
  }
  if(lo===start){reset();return null;} // An oversized system needs native fragmentation.
  tryEnd(lo);count++;start=lo;
 }
 return {count,reset};
}
function render(body,sheet,entry,seek,keepLyric,counted){
 const doc=body.ownerDocument,C=root.MeleteFullPracticeChart,frag=doc.createDocumentFragment(),rows=[];
 const make=(tag,cls,text)=>{const n=doc.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
 const jump=(node,time)=>{
  node.type='button';node.disabled=!Number.isFinite(time);
  if(!node.disabled){node.dataset.time=time;node.onclick=e=>{const chord=e.target.closest('[data-chord-time]');seek(chord?Number(chord.dataset.chordTime):time);};rows.push({at:time,el:node});}
 };
 const prelude=root.MeleteFullPracticeEntrances?.prelude(doc,sheet.band?.prelude);
 if(prelude)frag.append(prelude);
 const flow=make('div','prose-flow');frag.append(flow);
 let section=null,stanza=null,opening=null,system=null,measure=null,previous=null,breakAfter=false,meter=null;
 const phrases=body.dataset.for?.startsWith('no-one-survives/')&&phraseChart(sheet,entry,keepLyric);
 for(const row of phrases||model(sheet,entry,true,keepLyric)){
  const bar=sheet.bars[row.barIndex],nextMeter=bar?.meter||meter||'4/4',changed=meter!=null&&meter!==nextMeter;
  const newSection=row.section!==section;
  if(newSection){
   stanza=make('section','prose-stanza');opening=make('div','prose-opening');
   stanza.dataset.section=row.label;
   if(phrases)stanza.dataset.phrases='';
   opening.append(C.leadHeading(doc,row.label,counted&&bar?nextMeter:null,changed));stanza.append(opening);flow.append(stanza);
   section=row.section;system=measure=previous=null;
  }
  if(row.kind==='insert'){for(const text of row.lines){(opening||stanza).append(make('div','prose-insert',text));opening=null;}continue;}
  if(previous?.barIndex!==row.barIndex){
   if(!system||(phrases?previous?.systemId!==row.systemId:breakAfter||previous?.kind!==row.kind)){
    system=make('div','prose-system');(opening||stanza).append(system);opening=null;
    if(phrases)system.dataset.phrase='';
   }
   measure=make('div','prose-measure');measure.dataset.bar=row.measure;system.append(measure);
   if(changed&&!(counted&&newSection))measure.append(C.leadMeter(doc,nextMeter,true,counted));
   meter=nextMeter;
   if(bar.accentHits)measure.dataset.accentHits='';
   const joined=previous?.kind==='line'&&row.kind==='line'&&sameLine(previous,row)&&row.lo>0&&
    previous.hi===row.lo&&!/\s/.test(row.source[row.lo-1])&&!/\s/.test(row.source[row.lo]);
   if(joined)measure.dataset.joinLeft='';
   breakAfter=false;
  }
  previous=row;
  if(row.pipeAtEnd)measure.dataset.pipeAtEnd='';
  if(row.kind==='music'){
   const b=make('button','prose-bar');b.dataset.measure=row.measure;b.title='Measure '+row.measure;
   jump(b,row.time);measure.append(b);
   for(const c of row.chords){
    const note=make('span','lyric-chord',c.symbol);note.dataset.chord=c.symbol;note.dataset.measure=c.measure;note.dataset.beat=c.beat;
    if(Number.isFinite(c.time))note.dataset.chordTime=c.time;
    note.toggleAttribute('data-bar-open',c.open);note.toggleAttribute('data-bar-close',c.close);
    if(c.closesMeasure!=null)note.dataset.closesMeasure=c.closesMeasure;
    b.append(C.markedChord(note,c));
   }
   if(!row.chords.length)b.textContent=row.rest?'Rest':'\u2013';
   continue;
  }
  const b=make('button','prose-line');
  b.dataset.measure=row.measure;jump(b,Number.isFinite(row.time)?Math.max(0,row.time-.15):null);
  C.line(b,row.text,{role:row.detail?.role,spans:row.spans,lyricHold:row.lyricHold,chords:row.chords,barPipes:{
   before:row.chords.flatMap((c,i)=>c.open?[i]:[]),after:row.chords.flatMap((c,i)=>c.close?[i]:[])}});
  measure.append(b);
  if(!row.source.slice(row.hi).trim())breakAfter=true;
 }
 const exit=root.MeleteFullPracticeEntrances?.postlude(doc,sheet.band?.postlude);
 if(exit){const stanza=make('section','prose-stanza');stanza.append(exit);flow.append(stanza);}
 body.dataset.key=sheet.key;body.dataset.quality=sheet.status;body.removeAttribute('data-roadmap');body.removeAttribute('data-measure-chart');
 body.replaceChildren(frag);body.scrollTop=body.scrollLeft=0;
 return rows.sort((a,b)=>a.at-b.at);
}
const api={model,phraseChart,render,fit,spreads};root.MeleteChordLyrics=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* Paginate the existing music nodes; their audio targets, selection and highlights stay attached. */
(function(root){
'use strict';
const content='.singer-columns,.prose-flow', anchors='.singer-line,.prose-measure,summary,.prose-insert';
function rhythmRuler(flow){
 const rows=[...flow.querySelectorAll('.singer-slide>:is(.singer-rhythm,.singer-rhythm-ending)')];
 if(!rows.length)return null;
 const lengths=rows.map(e=>Number(e.style.getPropertyValue('--system-eighths'))),eighths=Math.max(...lengths);
 const font=parseFloat(getComputedStyle(flow).fontSize),pad=parseFloat(getComputedStyle(rows[0].parentElement).paddingInlineStart)||0;
 const gap=font*.16,phrases=rows.map(row=>[...row.querySelectorAll('.singer-rhythm-slot')].map(el=>({
  el,at:Number(el.dataset.eighth),ink:el.firstElementChild.offsetWidth+1,clap:el.hasAttribute('data-on-clap')
 })));
 const inkWidth=words=>words.reduce((n,w,i)=>n+w.ink+(i?gap:0),0);
 const min=Math.max(font*.48,...phrases.map((words,i)=>inkWidth(words)/lengths[i]));
 let ideal=min;
 for(const words of phrases)words.slice(0,-1).forEach(({at,ink},i)=>{ideal=Math.max(ideal,(ink+gap)/(words[i+1].at-at));});
 let previous;
 return (width,fraction=1)=>{
  const room=Math.max(1,width-pad-2),step=Math.min(room/eighths,min+(ideal-min)*fraction);
  if(previous===step)return;previous=step;flow.style.setProperty('--rhythm-step',step+'px');
  for(const [i,words] of phrases.entries()){
   if(!words.length)continue;
   const span=lengths[i]*step,total=inkWidth(words),scale=Math.min(1,span/total);
   const prefix=[0];for(const w of words)prefix.push(prefix.at(-1)+(w.ink+gap)*scale);
   // Keep the clap-coincident word at its attack if the adjacent printed words fit.
   // Reserve their cumulative ink widths; never change the musical ruler to fit text.
   const pivot=Math.max(0,words.findIndex(w=>w.clap)),xs=[],attack=j=>words[j].at*step;
   const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
   xs[pivot]=clamp(attack(pivot),prefix[pivot],span-total*scale+prefix[pivot]);
   for(let j=pivot-1;j>=0;j--)xs[j]=clamp(attack(j),prefix[j],xs[j+1]-(prefix[j+1]-prefix[j]));
   for(let j=pivot+1;j<words.length;j++)xs[j]=clamp(attack(j),xs[j-1]+prefix[j]-prefix[j-1],span-total*scale+prefix[j]);
   const shifted=xs.some((x,j)=>Math.abs(x-attack(j))>1),rise=shifted?font*.4:0;
   rows[i].style.setProperty('--lyric-link-height',rise+'px');
   rows[i].style.setProperty('--rhythm-label-scale',scale);
   for(const [j,{el}] of words.entries()){
    const dx=xs[j]-attack(j);el.style.setProperty('--word-shift',dx+'px');
    el.toggleAttribute('data-displaced',Math.abs(dx)>1);
    if(Math.abs(dx)<=1)continue;
    el.style.setProperty('--link-length',Math.hypot(dx,rise)+'px');
    el.style.setProperty('--link-angle',Math.atan2(rise,dx)+'rad');
   }
  }
 };
}
function fitSingerColumns(flow){
 // Measure the actual ink boxes together, respecting bold runs and authored line breaks.
 flow.setAttribute('data-measure-lines','');
 let width=0;
 for(const line of flow.querySelectorAll('.singer-slide>:is(.singer-line,.singer-phrase,.singer-rhythm-ending,.singer-stage-cue)'))width=Math.max(width,line.getBoundingClientRect().width);
 flow.removeAttribute('data-measure-lines');
 if(width){
  const gutter=parseFloat(getComputedStyle(flow.querySelector('.singer-slide')).paddingInlineStart)||0;
  flow.style.setProperty('--singer-line-width',Math.ceil(width+gutter)+'px');
 }
}
function singerLayout(flow,paper,width,height,gap){
 const items=[...flow.children,...[...paper.children].filter(e=>e!==flow&&e.getClientRects().length)];
 paper.dataset.singerLayout='';
 const clear=()=>{
  delete paper.dataset.singerLayout;
  for(const el of items)for(const k of ['x','y','width'])el.style.removeProperty('--stanza-'+k);
 };
 const columns=[];let column=[],y=0;
 for(const el of items){
  const r=el.getBoundingClientRect(),slide=el.matches('.singer-slide');
  // Native fragmentation remains useful for an individual stanza taller than a page.
  if(!r.height||r.height>height+1){delete paper.dataset.singerLayout;return null;}
  if(column.length&&y+r.height>height+1){columns.push(column);column=[];y=0;}
  let bands=[];
  if(slide)for(const child of el.children){
   if(child.tagName==='BR')continue;
   for(const b of child.getClientRects())if(b.width&&b.height)
    bands.push({top:y+b.top-r.top,bottom:y+b.bottom-r.top,right:b.right-r.left});
  }
  if(!bands.length)bands=[{top:y,bottom:y+r.height,right:r.width}];
  column.push({el,y,bands,width:Math.min(width,Math.ceil(Math.max(...bands.map(b=>b.right))+.1))});
  y+=r.height+(parseFloat(getComputedStyle(el).marginBottom)||0);
 }
 if(column.length)columns.push(column);
 let page=0,ink=[],previousX=0;const places=[];
 for(const col of columns){
  let x=ink.length?previousX+gap:0;
  const bands=col.flatMap(item=>item.bands);
  // Only ink at the same height blocks the next column. A wide bridge can use the empty space below it.
  for(const a of ink)if(bands.some(b=>b.top<a.bottom+1&&b.bottom>a.top-1))x=Math.max(x,a.right+gap);
  x=Math.ceil(x);
  if(ink.length&&x+Math.max(...col.map(item=>item.width))>width+1){page++;ink=[];x=0;}
  for(const item of col)places.push({...item,left:x+page*(width+gap)});
  for(const b of bands)ink.push({...b,right:x+b.right});
  previousX=x;
 }
 return {count:page+1,apply(){
  paper.style.height=Math.floor(height)+'px';
  for(const {el,left,y,width} of places){
   el.style.setProperty('--stanza-x',left+'px');el.style.setProperty('--stanza-y',y+'px');
   el.style.setProperty('--stanza-width',width+'px');
  }
 },reset:clear};
}
function stackedLyricsHeight(body){
 const pane=body.closest('main')?.getBoundingClientRect(),sheet=body.closest('#lyricSheet');
 if(!pane||!sheet)return innerHeight;
 // Once the inline sheet is scrolled into view, its own controls still sit above the words.
 const controls=body.getBoundingClientRect().top-sheet.getBoundingClientRect().top;
 return Math.floor(Math.min(innerHeight,pane.bottom)-Math.max(0,pane.top)-Math.max(0,controls));
}
class Pages{
 constructor(body,manual){
  this.body=body;this.manual=manual;this.count=0;this.index=0;
  this.nav=body.ownerDocument.getElementById('readerPageNav').content.firstElementChild.cloneNode(true);
  const buttons=this.nav.querySelectorAll('button');
  for(const [i,b] of buttons.entries()){
   b.setAttribute('aria-controls',body.id);
   const icon=i?root.lucide?.ChevronRight:root.lucide?.ChevronLeft;
   b.append(icon?root.lucide.createElement(icon,{'aria-hidden':'true'}):document.createTextNode(i?'›':'‹'));
   b.onclick=()=>this.step(i?1:-1);
  }
  const schedule=()=>this.schedule();
  new ResizeObserver(schedule).observe(body);
  new MutationObserver(()=>{if(this.flow!==body.querySelector(content))schedule();}).observe(body,{childList:true});
  window.addEventListener('resize',schedule);
  document.fonts?.addEventListener('loadingdone',()=>this.schedule(true));
  body.addEventListener('toggle',()=>this.schedule(true),true);
  body.addEventListener('focusin',e=>{
   if(this.paper?.contains(e.target)&&this.pageOf(e.target)!==this.index)this.show(e.target,true);
   if(e.target.matches(anchors)&&this.flow?.contains(e.target))this.anchor=e.target;
  });
  this.gestures();
 }
 schedule(force=false){
  this.dirty||=force;
  if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.fit();});
 }
 release(){
  this.spreads?.reset();this.spreads=null;
  if(this.clip?.parentNode===this.body)this.clip.replaceWith(...this.paper.childNodes);
  this.nav.remove();this.clip=this.paper=null;this.count=0;this.index=0;
  delete this.body.dataset.readerPaged;this.body.style.removeProperty('--read-pane-height');
 }
 fit(){
  const b=this.body,flow=b.querySelector(content);
  if(!flow){if(this.flow)this.release();this.flow=this.key=this.anchor=null;return;}
  if(!b.clientWidth||!b.clientHeight)return;
  const reader=b.closest('#readerContent'),focus=!!b.closest('#readerPanel[data-focus]');
  const bounded=!!reader||getComputedStyle(b.parentElement).display==='flex';
  const singer=flow.matches('.singer-columns');
  const height=bounded?b.clientHeight:singer?stackedLyricsHeight(b):Math.floor(innerHeight*.85);
  const key=[b.offsetWidth,height,focus,bounded].join(':');
  if(flow===this.flow&&key===this.key&&!this.dirty)return;
  const anchor=flow===this.flow&&this.anchor;
  this.release();this.flow=flow;this.key=key;this.dirty=false;this.anchor=null;
  const ruler=singer&&rhythmRuler(flow);
  if(singer){ruler?.(flow.clientWidth);fitSingerColumns(flow);}else root.MeleteChordLyrics.fit(b);
  if(!(singer&&focus)&&b.scrollHeight<=height+1){this.anchor=anchor;return;}
  const css=getComputedStyle(flow),gap=parseFloat(css.columnGap)||12,col=parseFloat(css.columnWidth)||230;
  const pad=getComputedStyle(b);
  let usable=height-parseFloat(pad.paddingTop)-parseFloat(pad.paddingBottom);
  if(usable<64)return;
  const clip=document.createElement('div'),paper=document.createElement('div');
  clip.className='reader-page-window';paper.className='reader-paper';
  paper.append(...b.childNodes);clip.append(paper);b.append(clip);
  b.dataset.readerPaged=bounded?'bounded':'inline';b.style.setProperty('--read-pane-height',height+'px');
  this.clip=clip;this.paper=paper;
  // A permanent side gutter must not force an otherwise full-width lyric to wrap.
  if(focus&&singer&&clip.clientWidth<col){
   clip.dataset.lyricClearance='';
   const exit=b.closest('#readerPanel').querySelector('#readerFocusExit').getBoundingClientRect();
   const top=Math.max(0,Math.ceil(exit.bottom+2-clip.getBoundingClientRect().top));
   clip.style.paddingTop=top+'px';usable=Math.max(48,usable-top);
  }
  const width=clip.clientWidth;
  const limit=Math.max(1,Math.floor((width+gap)/(col+gap)));
  this.stride=width+gap;
  const placeSinger=h=>{
   ruler?.(width);
   let plan=singerLayout(flow,paper,width,h,gap);
   if(ruler&&(!plan||plan.count>1)){
    ruler(width,0);
    const compact=singerLayout(flow,paper,width,h,gap);
    if(compact&&(!plan||compact.count<plan.count)){
     // Keep the widest readable beat ruler that still fits the best page count.
     plan=compact;let lo=0,hi=1;
     for(let i=0;i<5;i++){
      const mid=(lo+hi)/2;ruler(width,mid);
      const tryPlan=singerLayout(flow,paper,width,h,gap);
      if(tryPlan&&tryPlan.count<=plan.count){plan=tryPlan;lo=mid;}else hi=mid;
     }
     ruler(width,lo);paper.dataset.singerLayout='';
    }
    else{ruler(width);paper.toggleAttribute('data-singer-layout',!!plan);}
   }
   return plan;
  };
  let layout=singer&&placeSinger(usable);
  if(layout&&layout.count>1&&!focus){b.append(this.nav);layout=placeSinger(Math.max(48,usable-this.nav.offsetHeight-3));this.nav.remove();}
  if(layout){
   this.spreads=layout;layout.apply();this.count=layout.count;
   if(this.count>1)b.append(this.nav);
  }else{
   paper.style.columnCount=String(singer?1:limit);
   paper.style.columnGap=gap+'px';
   const measure=h=>{
    paper.style.height=Math.floor(h)+'px';
    return Math.max(1,Math.ceil((paper.scrollWidth+gap-1)/this.stride));
   };
   this.count=measure(usable);
   if(singer)for(let n=2;this.count>1&&n<=limit;n++){
    paper.style.columnCount=String(n);this.count=measure(usable);
   }
   if(this.count>1){
    b.append(this.nav);
    if(!focus)this.count=measure(Math.max(48,usable-this.nav.offsetHeight-3));
    if(paper.childElementCount===1&&flow.matches('.prose-flow[data-packed]')&&
       flow.children.length>Number(paper.style.columnCount)){
     this.spreads=root.MeleteChordLyrics.spreads(flow,paper,parseFloat(paper.style.height));
     if(this.spreads)this.count=this.spreads.count;
    }
    if(this.count===1)this.nav.remove();
   }
  }
  const passage=anchor&&paper.contains(anchor)?anchor:paper.querySelector('[data-band-current],.is-recording-line');
  this.turn(passage?this.pageOf(passage):0);
  if(passage)this.anchor=passage;
  b.scrollTop=b.scrollLeft=0;
 }
 pageOf(el){
  const rect=el?.getClientRects()[0];
  if(!this.paper||!rect)return 0;
  return Math.min(this.count-1,Math.max(0,Math.floor((rect.left-this.paper.getBoundingClientRect().left+1)/this.stride)));
 }
 turn(n,manual=false,behavior='instant'){
  if(!this.paper)return;
  const index=Math.max(0,Math.min(this.count-1,n));
  this.paper.toggleAttribute('data-glide',behavior==='smooth'&&Math.abs(index-this.index)===1);
  this.index=index;
  this.paper.style.transform='translateX('+(-this.index*this.stride)+'px)';
  this.anchor=[...this.paper.querySelectorAll(anchors)].find(e=>e.getClientRects().length&&this.pageOf(e)===this.index);
  const [prev,next]=this.nav.querySelectorAll('button');prev.disabled=!this.index;next.disabled=this.index+1>=this.count;
  this.nav.querySelector('output').textContent=(this.index+1)+' / '+this.count;
  if(manual)this.manual();
 }
 step(d){if(this.count<2)return false;this.turn(this.index+d,true,'smooth');return true;}
 show(el,manual=false){
  if(!this.paper?.contains(el))return false;
  const n=this.pageOf(el);if(n!==this.index){this.turn(n,manual);this.anchor=el;}return true;
 }
 gestures(){
  const b=this.body;let drag=null,suppress=0,wheelAt=0,turned=false,total=0;
  b.addEventListener('pointerdown',e=>{
   suppress=0;drag=null;
   if(this.count>1&&e.isPrimary&&['touch','pen'].includes(e.pointerType)&&!document.body.hasAttribute('data-band-leading')&&
     !e.target.closest('nav,summary,a,input,select')&&e.clientX>18&&e.clientX<innerWidth-18)drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  },{passive:true});
  b.addEventListener('pointercancel',()=>{drag=null;});
  b.addEventListener('pointerup',e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag=null;
   if(Math.abs(dx)<48||Math.abs(dx)<1.5*Math.abs(dy)||document.getSelection()?.isCollapsed===false)return;
   suppress=performance.now()+450;e.preventDefault();this.step(dx<0?1:-1);
  });
  b.addEventListener('click',e=>{if(e.detail&&performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation();}},true);
  b.addEventListener('wheel',e=>{
   if(this.count<2||!b.closest('#readerContent')||e.ctrlKey||!e.deltaX&&!e.deltaY)return;
   e.preventDefault();const now=performance.now();
   if(now-wheelAt>180){total=0;turned=false;}wheelAt=now;
   total+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?b.clientHeight:1);
   if(!turned&&Math.abs(total)>=36){this.step(Math.sign(total));turned=true;}
  },{passive:false});
 }
}
root.MeleteReaderPages={Pages};
})(globalThis);

;
/* Physical KRONOS instructions. This view deliberately has no MIDI or audio controls. */
window.MeleteFullPracticeKronos=(()=>{
 'use strict';
 const voices={
  grand:['I-C','000','KRONOS German Grand'], dark:['I-A','002','Berlin Dark Grand SW2 UC'],
  wurli:['I-C','036','F.McComb Reed EP 200A'], clav:['I-C','057','Clav 1 STR-1'],
  brass:['I-A','073','OB Four Voice Brass'], hymn:['I-E','013','Quiet Hymn V2'],
  nova:['I-D','030','Harmonium'], bells:['U-B','010','Crystal Bells SW1'],
  strings:['GM','050','Slow Strings'], vibes:['GM','012','Vibraphone'],
  sine:['g(2)','081','Simple Sine'], reed:['GM','021','Reed Organ'],
  accordion:['GM','022','Accordion 1'], violin:['GM','041','Violin'],
  clarinet:['GM','072','Clarinet'], steel:['g(1)','027','Pedal Steel Gtr.'],
  tine:['GM','005','Electric Piano 1'], marimba:['GM','013','Marimba'],
  flute:['GM','074','Flute'], trumpet:['GM','060','Muted Trumpet 1'],
  concertina:['GM','024','Bandoneon'], tack:['GM','004','Honkey-Tonk'],
  harmonica:['GM','023','Harmonica'], tubeGuitar:['U-E','078','Tube Sat SemiDist Guitar']
 };
 // IDs are the browser rehearsal palette's keys, never KRONOS program numbers.
 const recipes={
  0:{name:'No keyboard'},
  1:{name:'Wurli',one:'wurli'},3:{name:'Solo clarinet',one:'clarinet'},
  4:{name:'Muted piano / vibes',low:'dark',high:'vibes',at:72,
     check:'Keep the lower piano soft under the violin. Hold the upper note: aim for a steady bell decay, not a pulsing motor.'},
  5:{name:'Mellow piano / accordion',low:'dark',high:'accordion',at:72},
  6:{name:'Reed organ',one:'reed'},7:{name:'Dry clavinet',one:'clav',
     extra:'For a dry attack, open Common → IFX → Insert FX and bypass any wah, chorus or delay in use. Under Common → MFX/TFX, set Return 1 and Return 2 to 0. Check that a short chord stops cleanly.'},
  8:{name:'Soft organ / sine lead',low:'hymn',high:'sine',at:72,mono:true,
     check:'Bring the lower organ down until the dyad sits behind the voices; the upper lead should be a plain, round note.'},
  9:{name:'Drawbar / muted trumpet',low:'hymn',high:'trumpet',at:72},
  10:{name:'Grand / warm organ',low:'grand',high:'hymn',at:76,
     check:'Keep the upper organ a little quieter than the piano. Stay below the split for the solo piano intro.'},
  11:{name:'Tack piano / harmonica',low:'tack',high:'harmonica',at:72},
  16:{name:'Fiddle guide',one:'violin'},18:{name:'Steel guitar swell',one:'steel'},
  20:{name:'Vibes only',one:'vibes'},21:{name:'Grand piano',one:'grand'},
  22:{name:'Tine piano',one:'tine'},23:{name:'Wood marimba',one:'marimba'},
  24:{name:'Flute',one:'flute'},25:{name:'Concertina-style reed',one:'concertina'},
  26:{name:'Soft strings',one:'strings'},27:{name:'Crystal bells',one:'bells'},
  28:{name:'Analog polysynth',one:'brass',extra:'If it is too bright, select RT KNOBS/KARMA and ease knob 1 (filter cutoff) just left of center. If the preload lacks OB Four Voice Brass, find “Power Ana Brass” by name for a substitute.'},
  29:{name:'Choir pitch cue',one:'hymn',cue:true},30:{name:'Novachord-style harmonium',one:'nova'},
  31:{name:'Pump reed organ',one:'reed'},32:{name:'Quiet drawbar organ',one:'hymn'},
  33:{name:'OB synth / lightly driven guitar',low:'brass',high:'tubeGuitar',at:60,lowerOctave:1,upperOctave:-1,
      balance:'Start at lower Volume 100, upper 80. Play without sustain; leave KARMA and DRUM TRACK off.',
      saveAs:'Losing It',
      check:'In concert A minor, play A2 C3 E3 D3 G3 with the left hand: it sounds A3 C4 E4 D4 G4. The score shows physical keys. Leave master and Set List transpose at zero.'}
 };
 const songs={
  'the-circle':[0,'Diego plays violin; Mark plays steel-string guitar.'],
  autumn:[29,'Buck gives the pitches. Release before the choir breathes; no accompaniment.'],
  'old-devil-time':[0,'Zach sings. Guitar (player TBD): fingerpick verses 1 through 3 and strum verse 4.'],
  'hymn-to-breaking-strain':[0,'Diego stays on violin. Mark plays steel-string guitar.'],
  'losing-it':[33,'Concert A minor. Left hand: synth (+1 octave). Right hand: electric guitar (−1 octave). Middle C is the first guitar key.'],
  'bold-orion':[0,'Diego starts on guitar and switches to fiddle for the chorus.'],
  'who-by-fire':[0,'Mark picks the intro. Diego stays on violin from Orion and returns at the first refrain. No concert keyboard part.'],
  'no-one-survives':[4,'Mark plays keys; Diego is on violin. Play one opening piano chord, release, and come back at m9. Use the upper vibes for the answers.'],
  'auld-lang-syne':[21,'Diego: four-bar James Taylor intro in C, then accompany Leila on grand piano through the final tag. Use the full keyboard; no split.'],
  'songs-stay-sung':[0,'Diego plays the fingerstyle guitar intro and accompanies the trio.'],
  'the-seed':[29,'Buck gives the pitches. Release before the choir breathes; no accompaniment.'],
  'ballad-of-smallpox-gone':[0,'Diego plays steel-string guitar; fingerpick verse 3. No concert keyboard part.'],
  'here-comes-the-sun':[0,'Diego plays the guitar intro; Mark joins on rhythm guitar. No keyboard part.'],
  'a-toast-for-unknown-heroes':[0,'Mark opens with a four-bar guitar vamp. No keyboard part.'],
  'brighter-than-today':[21,'Diego opens alone and stays on grand piano throughout; no split.'],
  'timber-hearth':[0,'Walkout for two guitars; no keyboard patch to load.'],
  'song-of-the-artesian-water':[11,'Archive arrangement: tack piano for the pump rhythm; upper harmonica for the whistle answers.']
 };
 const voiceList='https://www.korg.com/download/global/kronos2/KRONOS_VNL_EFGSJ3.pdf';
 const params='https://cdn.korg.com/us/support/download/files/74a6c3cb0399c4d733d5730cd4c4e7f8.pdf';
 const operation='https://cdn.korg.com/us/support/download/files/2fd1d54ad1f6f5e32caa8f5cd622e565.pdf';
 const format=([bank,no,name])=>bank+' '+no+' · '+name;
 const keyName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
 function dial([bank,no,name]){
  const b=bank.startsWith('I-')||bank.startsWith('U-')?'press BANK '+bank:'press BANK I-G until the display reads '+bank;
  return b+', type '+no+' on the numeric keypad, then press ENTER. Confirm “'+name+'”.';
 }
 function steps(r){
  const main=voices[r.one||r.low];
  if(!main)return [];
  const a=['Press PROG. On Play → Main, touch the program number/name field; '+dial(main)];
  if(r.cue)a.push(
   'Open EXi 1 → Basic. Set Wheel Type and Gate Type to Clean, Noise Level to 0 and both Key-On and Key-Off Click Level to 0. Clean wheels have no leakage.',
   'EXi 1 → Split & Drawbars: on Keyboard Split turn Split Enable off; on Drawbars set the nine Upper values from left to right to 0 0 8 6 4 2 1 0 0.',
   'On Percussion turn Percussion off. On Amp & V/C set Upper Drawbars V/C off and Amp Type to Pre Amp to bypass the rotary speaker.',
   'Common → MFX/TFX: set Return 1 and Return 2 to 0. Bypass any delay or reverb in IFX/TFX. Hold the cue for about one second, then release: listen for a steady center and a clean cutoff.',
   'Page menu → Write Program. Name it “Choir cue”, choose an owner-approved empty EXi program slot, check the destination, then OK. Reuse that one program for both choir songs.'
  );
  if(r.low){
   const pt=[keyName(r.at),keyName(r.at-1)];
   a.push('On Program Play, tap Quick Split. Select Main / Upper: the current sound stays on the left.',
    'Touch the program field under UPPER PROG; '+dial(voices[r.high]),
    'Touch Split Point; hold ENTER and play '+(r.at===60?'middle C, ':'')+pt[0]+' (MIDI '+r.at+'). '+(r.upperOctave?'Set lower Octave to +'+(r.lowerOctave||0)+' and upper Octave to '+r.upperOctave+'.':'Leave both Octave settings at +0.')+' Play '+pt[1]+' then '+pt[0]+': only the second key should switch sounds.',
    ...(r.balance?[r.balance]:[]),
    r.saveAs?'Tap Write Combination. Use the T (text) button to name it “'+r.saveAs+'”. In the destination field, choose a free USER Combination that Mark says you can use. Note its bank and number, tap OK and confirm. Leave the factory Programs alone.':'Tap Write Combination. Name it for the song, choose an owner-approved empty USER combination, verify the destination, then OK.');
   if(r.mono)a.push('In the saved COMBI open P2 Timbre Parameters → OSC. Set Force OSC Mode on the upper Simple Sine timbre (T02) to Mono; leave the organ on PRG. Page menu → Write Combination back to your new slot.');
  }
  if(r.extra)a.push(r.extra);
  return a;
 }
 function element(tag,txt,cls){
  const e=document.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;return e;
 }
 function fold(summary){const d=element('details');d.append(element('summary',summary));return d;}
 function source(label,href){const a=element('a',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
 function concertSetList(){
  const box=fold('Save the three show presets');
  const survives=recipes[songs['no-one-survives'][0]];
  const list=element('ol');
  const step=(action,detail)=>{const li=element('li');li.append(element('strong',action+' '),detail);list.append(li);};
  step('Prepare Mark’s sound.', 'If it is already saved, note its Program or Combination bank and number. Otherwise the Survives chart calls for '+format(voices[survives.low])+' below '+keyName(survives.at)+' and '+format(voices[survives.high])+' from '+keyName(survives.at)+' up. Use the same Quick Split procedure, both Octave fields at 0; write this to a second free Combination named “Survives”.');
  step('Choose a free Set List.', 'Press the physical SET LIST button. Tap the arrow beside the list name and select a list that Mark says is free. Tap Edit at the bottom of the screen. The pad numbers below are slots in this list, not Program numbers.');
  step('000 · Piano.', 'Tap slot 000. Above the pads, choose Type: Program. Tap Bank & Number and select '+format(voices.grand)+'. Tap the T beside Slot Name, enter “Piano” and confirm.');
  step('001 · Losing It.', 'Tap slot 001. Choose Type: Combination, then Bank & Number. Select the USER bank and number you wrote down for “Losing It”. Name the slot “Losing It”.');
  step('002 · Survives.', 'Tap slot 002. Select Mark’s saved sound by its Type and Bank & Number; name the slot “Survives”. If Mark chooses a Wurli instead of piano/vibes, use Type: Program and '+format(voices.wurli)+' here. Leave slot Transpose at +0 on all three.');
  step('Write the Set List.', 'Tap the top-right page menu → Write Set List. Name it “Solstice”, verify the destination is your chosen list, then OK and confirm. This saves the three shortcuts; it does not save edits to their sounds.');
  box.append(list,element('p','Soundcheck: open Solstice → Play. Tap Piano and play middle C; tap Losing It and play B3 then C4 to hear the split; tap Survives and play either side of C5 if using piano/vibes. Switch back to Piano and check middle C is piano again.'));
  return box;
 }
 function recipe(node,r,withTitle=true){
  node.replaceChildren();if(withTitle)node.append(element('h3',r.name));
  if(r.low||r.one){
   const dl=element('dl',null,'kronos-banks'),row=(label,key)=>dl.append(element('dt',label),element('dd',format(voices[key])));
   if(r.low){row('Through '+keyName(r.at-1),r.low);row('From '+keyName(r.at),r.high);}
   else row(r.cue?'Start from':'Program',r.one);
   node.append(dl);
   const list=element('ol');for(const s of steps(r))list.append(element('li',s));node.append(list);
   if(r.check)node.append(element('p',r.check,'kronos-check'));
  }
 }
 function available(song){return !!songs[song?.id]?.[0];}
 function show(panel,song,catalog){
  if(!available(song)||panel.dataset.song===song.id)return;
  panel.dataset.song=song.id;panel.replaceChildren();panel.scrollTop=0;
  const entry=songs[song.id],body=element('div',null,'kronos-guide');panel.append(body);
  const [main,use]=entry,showRig=song.id==='losing-it';
  body.append(element('div',showRig?'KRONOS 88 · OS 3.1.3':'KRONOS 88 · Concert','kronos-kicker'));
  body.append(element('h2',recipes[main].name),element('p',use,'kronos-role'));
  if(showRig){
   body.append(element('h3','Switch on stage'),element('p','Press SET LIST → select Solstice → Play → 4 Slots. Tap 000 Piano, 001 Losing It or 002 Survives. All three stay in view; no bank changes or laptop.'),
    element('h3','Build the Losing It split'),element('p','Start from Program mode, not Combi mode. The addresses below assume the 2014 factory sounds. If a number brings up a different name, use the magnifying glass in the Program selector and find the name instead.'));
  }
  if(song.pitchCue?.notes?.length)body.append(element('p','Starting pitches: '+song.pitchCue.notes.join(' · '),'kronos-pitches'));
  if(recipes[main].cue)body.append(element('p','Short on soundcheck time? Step 1 gives a usable stock cue. Do the remaining steps once for the drier Melete-like sound.'));
  const primary=element('div');recipe(primary,recipes[main],false);body.append(primary);
  if(showRig){
   body.append(element('h3','Soundcheck the split'),
    element('p','Lower synth (T01): COMBI → Play → Control Surface → TONE ADJ/EQ → Tone Adjust. Select T01 only. Start Filter/Amp EG Attack Time at −8; shorten it further until a detached eighth speaks on the beat without a click. Start Release and Cutoff at 0. These are offsets, not milliseconds. Leave the upper guitar unchanged.'),
    element('p','Upper guitar (T02): keep the pick attack, with a little grit on accents. If 078 is too dirty, try U-E 077 · Elec Guitar + Twin. For width, optional chorus on T02 only: about 0.6 Hz and 20% wet. No added tempo delay. Write Combination again to your own slot after soundcheck.'),
    concertSetList());
  }
  const alt=fold('Rehearsal alternatives');alt.hidden=true;body.append(alt);
  Promise.resolve(catalog).then(book=>{
   if(!body.isConnected)return;
   const ids=(book?.songs[song.id]||[]).filter(id=>id!==main&&id!==0&&recipes[id]);if(!ids.length)return;
   alt.hidden=false;
   const choice=element('select'),out=element('div');choice.setAttribute('aria-label','Rehearsal patch instructions');
   ids.forEach(id=>choice.add(new Option(book.patches[id].label,id)));
   choice.onchange=()=>recipe(out,recipes[choice.value]);alt.querySelector('summary').after(choice,out);choice.onchange();
  });
  if(!showRig){
   const recall=fold('Save for the show / recall on stage');
   recall.append(element('p','From the desired Program or saved Combination, go to Play → top-right page menu → Add to Set List. Choose your own Set List and Insert Slot, then OK. In SET LIST, use the page menu → Write Set List. On stage, press SET LIST, choose that list, then tap the song slot. A slot points to a sound; it does not save edits to the sound itself.'),
    element('p','On a borrowed board, confirm free destinations with its owner before writing. If none are available, audition the setup without saving. Do not reload the factory preload.'));
   body.append(recall);
  }
  const help=fold('Bank numbers and manuals');
  help.append(element('p','These are hardware matches for the concert sounds, not copies of the browser instruments. Locations use the 2014 KRONOS factory preload. If a name does not match, tap the magnifying glass on Program Play, enter part of the name, then Find. Step through matches with Next and press OK. User banks can be rearranged.'),
   source('Korg factory voice list',voiceList),' · ',source('Quick Split',params+'#page=24'),' · ',source('CX-3 controls',params+'#page=249'),' · ',source('Add to Set List',params+'#page=168'));
  if(showRig)help.append(' · ',source('Tone Adjust in a Combi',operation+'#page=88'),' · ',source('Set List slot controls',operation+'#page=139'),' · ',source('Write Set List',operation+'#page=142'),
   ' · ',source('Rush: Signals tour rig','https://cygnus-x1.net/links/rush/tourbook-signals.php'));
  body.append(help);
 }
 return {available,show};
})();

;
/* First counted bar, not a tempo map. BPM counts unit; grouping counts denominator notes.
 * The UI overlays MeleteFullPracticeClick.liveTempos unless openingOverride is true. */
(function(root){
'use strict';
const openings={
 'the-circle':{meter:[4,4],bpm:116,unit:'quarter',
  source:"Taylor's banjo reference opens with four beats from 0.67 to 2.74 s. Live, let the violin play freely until the shuffle bow cues the band."},
 'autumn':{meter:[3,4],bpm:48,unit:'quarter',
  source:'The Autumn choir score marks quarter = 48 in bar 1. The starting chord is a pitch cue; follow the conductor into three.'},
 'old-devil-time':{meter:[12,8],bpm:71,unit:'dotted quarter',grouping:[3,3,3,3],ticksPerBar:4,
  source:"Pete Seeger's opening guitar bar has four dotted beats in 3.37 s. The live chart fits three picked eighth notes into each beat."},
 'hymn-to-breaking-strain':{meter:[4,4],bpm:72,unit:'quarter',
  source:'Leave the violin and clipped guitar chords free. Count four from verse 1; that bar takes 3.34 s in the 2019 Solstice reference.'},
 'losing-it':{meter:[5,8],bpm:258,unit:'eighth',grouping:[3,2],
  source:'Rush studio intro: five even eighth notes from 0.268 to 1.4304 s. Count three, then two, on the opening synth figure.'},
 'bold-orion':{meter:[4,4],bpm:73,unit:'quarter',
  source:"Leo Kretzner's picked intro is in four. The reference pace uses its first full bar at the show's 75% playback speed."},
 'who-by-fire':{meter:[4,4],bpm:62,unit:'quarter',openingOverride:true,
  source:'Follow the guitar after the free violin handoff. In the Dec 4 rehearsal the picking takes 7.72 s for eight quarter beats; the verse is faster.'},
 'no-one-survives':{meter:[4,4],bpm:76,unit:'quarter',
  source:"Release the lone piano chord. Bass and violin start the first charted bar (m3); it runs from 8.46 to 11.60 s in the Daniel Kahn reference."},
 'auld-lang-syne':{meter:[6,8],bpm:40,unit:'dotted quarter',grouping:[3,3],
  source:"James Taylor's piano intro is in two: beats at 0.40 and 1.90 s, then the next downbeat at 3.40 s."},
 'songs-stay-sung':{meter:[3,2],bpm:67,unit:'half',
  source:"After the fingerstyle intro, cue the trio's sung pickup. Count three half notes in the first full bar; Windborne's rubato opening is a tempo guide."},
 'the-seed':{meter:[7,4],bpm:60,unit:'quarter',grouping:[3,4],
  source:'The Seed choir score marks quarter = 60 in bar 1. The choir practice grouping is three quarters, then four.'},
 'ballad-of-smallpox-gone':{meter:[4,4],bpm:121,unit:'quarter',
  source:'Play the two-bar turnaround as the live intro. The Bay 2024 reference opens with four quarters in 1.99 s.'},
 'here-comes-the-sun':{meter:[4,4],bpm:129,unit:'quarter',
  source:'The Beatles guitar intro is in four, with the first note on beat two. The opening quarters are about 0.466 s apart.'},
 'a-toast-for-unknown-heroes':{meter:[4,4],bpm:101,unit:'quarter',
  source:"Cue the singer's pickup with Mark on fingerstyle guitar. Solar Sailors' first full verse bar has four quarters in about 2.38 s."},
 'brighter-than-today':{meter:[4,4],bpm:53,unit:'quarter',
  source:'The Bay 2025 reference gives one piano bar of about 4.54 s. Use it as a starting pace for the four-bar live vamp.'},
 'timber-hearth':{meter:[6,8],bpm:64,unit:'dotted quarter',grouping:[3,3],
  source:'The guitar score marks the solo 4/4 intro freely. At the first band entrance (m9), it marks dotted quarter = 64; count two beats per bar.'}
};
root.MeleteOpeningMeters=openings;
if(typeof module!=='undefined')module.exports=openings;
})(globalThis);

;
/* One turn per bar, on the document clock when idle and the audible timeline during playback. */
(function(root){'use strict';
const units={whole:1,half:1/2,'dotted half':3/4,quarter:1/4,'dotted quarter':3/8,eighth:1/8,'dotted eighth':3/16};
const fraction=x=>x-Math.floor(x);
const uniform=n=>Array.from({length:n+1},(_,i)=>i/n);
const barMs=({meter:[n,d],unit},bpm)=>60000/bpm*n/d/units[unit];
const parseMeter=s=>typeof s==='string'&&/^\d+\/\d+$/.test(s)?s.split('/').map(Number):null;

function recordingBars(map,seconds,opening){
 if(!opening||!map?.downbeats?.length||!(seconds>0))return [];
 const starts=map.downbeats.filter((t,i,a)=>Number.isFinite(t)&&t>=0&&t<seconds&&(!i||t>a[i-1]));
 if(starts.length<2)return [];
 const times=map.times||[],review=new Map((map.meterReview?.bars||[]).map(b=>[Math.round(b.start*1000),parseMeter(b.meter)]));
 let j=0;
 return starts.map((start,i)=>{
  const marked=review.get(Math.round(start*1000));
  const end=starts[i+1]??Math.min(seconds,start+(start-starts[i-1]));
  while(j<times.length&&times[j]<start-.0002)j++;
  const first=j;while(j<times.length&&times[j]<end-.0002)j++;
  const pulses=j-first;
  const labels=map.beatLabels?.slice(first,j);
  const counted=!marked&&i+1<starts.length&&opening[1]===4&&pulses>=2&&pulses<=16
    &&Math.abs(times[first]-start)<.0002&&labels?.every((b,k)=>b===k+1);
  const meter=marked||(counted?[pulses,4]:opening),[n]=meter;
  // A compound bar may have only its dotted beats marked. Keep those attacks
  // exact; subdivide the space between adjacent attacks, not the whole song.
  let offsets=uniform(n);
  if(pulses&&n%pulses===0&&Math.abs(times[first]-start)<.0002){
   const t=[start,...times.slice(first+1,j),end],stride=n/pulses;
   offsets=offsets.map((_,k)=>{
    if(k===n)return 1;
    const a=Math.floor(k/stride),f=k%stride/stride;
    return (t[a]+(t[a+1]-t[a])*f-start)/(end-start);
   });
  }
  return {start,end,meter,offsets};
 });
}
function barAt(rows,t){
 let lo=0,hi=rows.length;
 while(lo<hi){const m=(lo+hi)>>>1;if(rows[m].start<=t)lo=m+1;else hi=m;}
 return rows[Math.max(0,lo-1)];
}
function flashFrames(offsets,ms,downbeat){
 const frames=[],n=offsets.length-1;
 for(let i=0;i<n;i++){
  const a=offsets[i],b=offsets[i+1],lit=(i===0)===downbeat;
  // The duplicate offsets switch the light on at the tick, not on the way to it.
  if(i)frames.push({offset:a,opacity:0});
  frames.push({offset:a,opacity:lit?1:0});
  if(lit)frames.push({offset:a+Math.min((b-a)*.45,(downbeat?120:85)/ms),opacity:0});
 }
 frames.push({offset:1,opacity:0});return frames;
}
class Dial{
 constructor(el){
  this.enabled=false;
  this.el=el;this.ink=el.querySelector('svg');this.hand=el.querySelector('.pulse-hand');
  this.white=el.querySelector('.pulse-white');this.red=el.querySelector('.pulse-red');
  this.motion=matchMedia('(prefers-reduced-motion: reduce)');
  this.motion.addEventListener('change',()=>{if(this.frame)this.animate(this.frame,true);});
 }
 setEnabled(on){
  if(this.enabled===on)return;
  this.enabled=on;this.el.hidden=!on||!this.spec;
  if(!on){
   this.cancelAnimations();
   if(this.bar)this.open();
  }else if(this.frame)this.animate(this.frame,true);
 }
 cancelAnimations(){this.animations?.forEach(a=>a.cancel());this.animations=null;}
 face(meter,grouping,stride){
  const key=meter.join('/')+':'+(grouping||[]).join()+':'+stride;
  if(key===this.faceKey)return;this.faceKey=key;this.ink.replaceChildren();
  const n=meter[0],groups=new Set([0]);let end=0;
  for(const count of grouping||[]){end+=count;groups.add(end);}
  for(let i=0;i<n;i+=stride){
   const mark=document.createElementNS('http://www.w3.org/2000/svg','line');
   mark.setAttribute('x1',20);mark.setAttribute('x2',20);mark.setAttribute('y1',2);
   mark.setAttribute('y2',groups.has(i)?7:5);
   mark.setAttribute('transform','rotate('+i*360/n+' 20 20)');
   if(!i)mark.setAttribute('class','noon');this.ink.append(mark);
  }
 }
 animate(f,force=false){
  // The live audio click can use the opening epoch without a single visual animation.
  this.frame=f;if(!this.enabled)return;
  const ticks=this.spec.ticksPerBar,numerator=f.meter[0];
  const stride=ticks>0&&numerator%ticks===0&&f.meter.join('/')===this.spec.meter.join('/')?numerator/ticks:1;
  const reduced=this.motion.matches,offsets=stride===1?f.offsets:f.offsets.filter((_,i)=>i%stride===0);
  const n=offsets.length-1;
  this.face(f.meter,f.grouping,stride);
  const definitions=[
   [this.hand,offsets.map((at,i)=>({offset:at,transform:'rotate('+360*i/n+'deg)',easing:reduced?'steps(1, end)':'linear'}))],
   [this.white,flashFrames(offsets,f.ms,false)],[this.red,flashFrames(offsets,f.ms,true)]
  ];
  this.animations??=[];
  const now=performance.now(),origin=f.epoch>now?f.epoch-Math.ceil((f.epoch-now)/f.ms)*f.ms:f.epoch;
  definitions.forEach(([node,frames],i)=>{
   let a=this.animations[i];
   if(!a)a=this.animations[i]=node.animate(frames,{duration:f.ms,iterations:Infinity});
   else{a.effect.setKeyframes(frames);a.effect.updateTiming({duration:f.ms});}
   a.startTime=origin;
  });
  if(force||this.el.dataset.meter!==f.meter.join('/'))this.el.dataset.meter=f.meter.join('/');
 }
 select(id,spec,bpm){
  const keep=id===this.id&&this.bpm===bpm&&this.el.dataset.pulse==='opening';
  this.id=id;this.spec=spec;this.bpm=bpm;this.map=null;this.rows=null;this.bar=null;
  this.el.hidden=!this.enabled||!spec;
  if(!spec){this.cancelAnimations();this.frame=null;delete this.el.dataset.pulse;return;}
  this.open(keep?this.frame.epoch:performance.now());
 }
 open(epoch=performance.now()){
  if(!this.spec)return;
  this.bar=null;const {meter,unit,grouping,source}=this.spec;
  this.el.dataset.pulse='opening';
  const label='Opening pulse: '+meter.join('/')+', '+unit+' note = '+this.bpm+' BPM.';
  const custom=this.bpm!==this.spec.bpm?' Custom tempo; default '+this.spec.bpm+' BPM.':'';
  this.el.setAttribute('aria-label',label);this.el.title=label+custom+(source?' '+source:'');
  this.animate({meter,grouping,ms:barMs(this.spec,this.bpm),offsets:uniform(meter[0]),epoch});
 }
 tempo(bpm){
  const now=performance.now(),phase=this.frame?fraction((now-this.frame.epoch)/this.frame.ms):0;
  this.bpm=bpm;
  if(this.el.dataset.pulse==='opening')this.open(now-phase*barMs(this.spec,bpm));
 }
 nextClick(after){
  const step=60000/this.bpm,epoch=this.frame.epoch;
  return epoch+Math.ceil((after-epoch)/step)*step;
 }
 setRecording(map,seconds){this.map=map;this.seconds=seconds;this.rows=null;this.bar=null;}
 playback(t,rate){
  if(!this.enabled||!this.map||!Number.isFinite(t)||!(rate>0))return;
  this.rows??=recordingBars(this.map,this.seconds,this.spec?.meter);
  if(!this.rows.length)return;
  const b=this.bar&&t>=this.bar.start&&t<this.bar.end?this.bar:barAt(this.rows,t);
  if(!b||b.end<=b.start)return;
  const ms=(b.end-b.start)*1000/rate,now=performance.now(),epoch=now-(t-b.start)*1000/rate;
  // Seek, loop and output-device stalls can change phase even in the same bar.
  if(b===this.bar&&this.frame.ms===ms&&Math.abs(epoch-this.frame.epoch)<45)return;
  this.bar=b;this.el.dataset.pulse='recording';
  const meter=b.meter.join('/'),label='Recording pulse: '+meter;
  if(this.el.title!==label){this.el.title=label;this.el.setAttribute('aria-label',label);}
  this.animate({meter:b.meter,grouping:meter===this.spec.meter.join('/')?this.spec.grouping:null,offsets:b.offsets,ms,epoch});
 }
 stopped(){if(this.el.dataset.pulse==='recording')this.open();}
}
const api={Dial,barMs,recordingBars,barAt,flashFrames};
root.MeletePulseDial=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* Full-length multistem adapter using the audition player's Signalsmith processor. */
(function(root){'use strict';
const CONTROL_HZ=1000,BUFFER_HZ=8000,CLOCK_RATIO=CONTROL_HZ/BUFFER_HZ;
const isVocal=id=>['vocals','vocal','harmony-vocals'].includes(id);
function keyAudioPath(song,shift){
 // Both forms of the current edit use the playlist clock, including in the static release.
 if(song.id==='losing-it'&&(song.referenceId||'playlist')==='playlist'){
  if(shift===6)return 'key-audio/losing-it-a-minor/index.json';
  if(shift===3)return 'key-audio/losing-it-fs-minor/index.json';
 }
 return song.id==='auld-lang-syne'&&song.referenceId==='james-taylor'&&shift===-2?'key-audio/taylor-c/index.json':null;
}
function keyedAudio(song,index,shift){
 const path=keyAudioPath(song,shift),key=song.id+'/'+(song.referenceId||'playlist'),row=index?.recordings?.[key];
 if(!path||index?.version!==1||index.shift!==shift||index.sourceVersion!==song.tracks.map(t=>t.sha256).join(':')||
  row?.rate!==24000||row.tracks?.length!==song.tracks.length)throw Error('Concert-key audio does not match this recording.');
 const folder=path.slice(0,path.lastIndexOf('/')+1);
 const tracks=song.tracks.map((t,i)=>{
  const x=row.tracks[i];
  if(x.id!==t.id||x.source!==t.playback.sha256||x.frames!==t.playback.frames||x.frames!==row.frames||x.start!==0||x.channels!==2||
     !/^[a-f0-9]{64}$/.test(x.digest)||!['flac','mp3'].includes(x.format))throw Error('Concert-key stem or timing has changed.');
  const file=x.id+'-'+x.digest.slice(0,16)+'.'+x.format;
  if(t.id==='drums'){
   if(t.playback.src&&t.playback.src!=='media/'+key+'/'+file)throw Error('Concert-key drum delivery has changed.');
   return t;
  }
  return {...t,playback:{...t.playback,src:folder+file}};
 });
 return {...song,tracks};
}
function matchesSplit(row,original,ids){
 return row&&original&&row.source===original.sha256&&row.clock===original.playback?.sha256&&
  row.lanes?.length===ids.length&&row.lanes.every((l,i)=>l.index.id===ids[i]&&
  l.index.frames===original.playback.frames&&l.index.start===0&&l.src.includes(l.index.digest.slice(0,16)))?row:null;
}
function vocalSplit(song,book){
 return matchesSplit(book?.[song.id+'/'+(song.referenceId||'playlist')],song.tracks.find(t=>t.id==='vocals'),['vocals','harmony-vocals']);
}
function instrumentSplit(song,parts){
 const row=parts?.[song.id]?.find(p=>p.kind==='stem-split'&&p.ref===(song.referenceId||'playlist'));
 if(!row)return null;
 const ids=row.instruments||[row.parent,row.instrument];
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=='string'||id!==row.parent&&song.tracks.some(t=>t.id===id)))return null;
 return matchesSplit(row,song.tracks.find(t=>t.id===row.parent),ids);
}
function laneGroups(splits){return new Map(splits.filter(Boolean).map(s=>[s.parent||s.lanes[0].index.id,s]));}
function mixerTracks(song,...splits){
 const groups=laneGroups(splits);
 return [...song.tracks.flatMap(t=>groups.get(t.id)?.lanes.map(({label,description,src,index:x})=>({
  id:x.id,label,description,inheritMix:groups.get(t.id).parent,sha256:x.digest,playback:{src,sha256:x.digest,frames:x.frames,sampleRate:24000,channels:x.channels}
 }))??[t]),...(song.guides||[])];
}
function splitIndex(index,song){
 const key=song.id+'/'+(song.referenceId||'playlist'),row=index?.recordings?.[key],groups=laneGroups([song.vocalSplit,song.instrumentSplit]);
 if(!groups.size||!row)return index;
 for(const [id,s] of groups)if(!row.tracks.some(t=>t.id===id&&t.source===s.clock&&(!s.delivery||t.digest===s.delivery)))return null;
 return {...index,recordings:{[key]:{...row,tracks:row.tracks.flatMap(t=>groups.get(t.id)?.lanes.map(l=>l.index)??[t])}}};
}
function vocalEdges(rec){
 const e=rec?.vocalBoundaries,v=rec?.tracks?.find(t=>t.id==='vocals')?.playback;
 return e&&v&&e.vocalSha256===v.sha256&&[e.onset,e.entry,e.outro].every(Number.isFinite)&&
  e.onset>=0&&e.onset<e.outro&&e.entry>=0&&e.outro>e.entry&&e.outro<=v.frames/v.sampleRate+.002?e:null;
}
function listenEnd(duration,cut,region,whole,lastDub=0){
 if(cut==null||region&&!whole)return region?.end??duration;
 return Math.min(region?.end??duration,Math.max(cut,lastDub));
}
// A native looping control signal shares the stem source clock, even in a
// background tab. One millisecond per control sample; no audio is rewritten.
function edgeEnvelope(ctx,duration,intro,outro){
 const buffer=ctx.createBuffer(1,Math.ceil(duration*CONTROL_HZ)+2,BUFFER_HZ),a=buffer.getChannelData(0);
 const lo=intro==null?0:Math.round(intro*CONTROL_HZ),hi=outro==null?a.length:Math.ceil(outro*CONTROL_HZ);
 a.fill(1,lo,hi);
 // Finish opening on the first consonant; don't spend the attack fading in.
 const fade=Math.min(8,lo);
 for(let k=0;k<fade;k++)a[lo-fade+k]=k/fade;
 if(outro!=null)for(let k=0;k<8&&hi-1-k>=lo;k++)a[hi-1-k]=Math.min(a[hi-1-k],(k+1)/8);
 return buffer;
}
class Deck{
 constructor(context,output=context.destination){this.context=context;this.output=output;this.buffers=[];this.ids=[];this.nodes=[];this.gains=[];this.worklets=[];this.token=0;this.rate=1;this.shift=0;}
 setBuffers(buffers,ids,concertIds=[],stream=null){this.clear();this.buffers=buffers;this.ids=ids;this.concertIds=new Set(concertIds);
  this.stream=stream?.listen?stream:null;this.unlisten=this.stream?.listen(()=>{
   if(this.canFeed)void this.feed().catch(e=>this.onStreamError?.(e));else if(!this.worklets.length)this.extend();
  });
 }
 async feed(){
  if(this.feeding)return this.feeding;const token=this.token;
  const task=(async()=>{
   while(token===this.token&&this.canFeed&&this.uploaded<this.stream.available){
    const lo=this.uploaded,hi=this.stream.available;
    await Promise.all(this.worklets.map((node,i)=>{
     const b=this.buffers[i],channels=Array.from({length:b.numberOfChannels},(_,c)=>b.getChannelData(c).slice(lo,hi));
     return node.addBuffers(channels,channels.map(a=>a.buffer));
    }));
    if(token!==this.token)return;this.uploaded=hi;this.extend();
   }
  })();this.feeding=task;try{await task;}finally{if(this.feeding===task)this.feeding=null;}
 }
 semitones(id){return id==='drums'?0:this.concertIds?.has(id)?this.keyShift:this.shift;}
 async prepare(rate,shift,relative=false,tuningCents=0,tuningUntil=null){if(!(rate>=(relative ? .25 : .5)&&rate<=(relative?4:2)&&Number.isInteger(shift)&&Math.abs(shift)<=(relative?24:12)&&Number.isFinite(tuningCents)&&Math.abs(tuningCents)<=50&&(tuningUntil==null||Number.isFinite(tuningUntil)&&tuningUntil>0)))throw Error('Invalid speed, transposition or tuning.');this.stop();const key=`${rate}/${shift}/${tuningCents}/${tuningUntil}`;if(this.prepared===key){if(this.canFeed&&this.uploaded<this.stream.available)await this.feed();return;}this.closeWorklets();const token=++this.token;this.rate=rate;this.keyShift=shift;this.shift=shift+tuningCents/100;this.tuningUntil=tuningUntil;
  const needsStretch=id=>rate!==1||this.semitones(id)!==0;
  if(this.ids.some(needsStretch)){
   const {default:create}=await import('./vendor/SignalsmithStretch.js');
   try{
    for(const [i,buffer] of this.buffers.entries()){
     if(!needsStretch(this.ids[i]))continue;
     const node=await create(this.context,{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[buffer.numberOfChannels]});
     if(token!==this.token){node.port.close();throw new DOMException('Canceled','AbortError');}
     this.worklets[i]=node;await node.configure({preset:'default'});
     if(!this.stream){const channels=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c).slice());await node.addBuffers(channels,channels.map(c=>c.buffer));}
    }
    if(token!==this.token)throw new DOMException('Canceled','AbortError');
    if(this.stream){this.canFeed=true;await this.feed();}
   }catch(e){if(token===this.token)this.closeWorklets();throw e;}
  }
  if(token!==this.token)throw new DOMException('Canceled','AbortError');this.prepared=key;
 }
 start(at,offset,duration,mix,loop=false,loopStart=0,edges=null){this.stop();
  // Stretch worklets can emit analysis pre-roll. Gate their shared output independently of the live faders.
  const gate=this.gate=this.context.createGain();gate.gain.value=0;gate.gain.setValueAtTime(1,at);
  if(!loop)gate.gain.setValueAtTime(0,at+(duration-offset)/this.rate);
  gate.connect(this.output);
  let band=gate;
  if(edges&&(edges.intro!=null||edges.outro!=null)){
   const length=this.buffers[0].duration,key=[length,edges.intro,edges.outro].join('/');
   if(this.envelope?.key!==key)this.envelope={key,buffer:edgeEnvelope(this.context,length,edges.intro,edges.outro)};
   band=this.band=this.context.createGain();band.gain.value=0;band.connect(gate);
   const control=this.context.createBufferSource();control.buffer=this.envelope.buffer;control.playbackRate.value=this.rate*CLOCK_RATIO;
   control.loop=loop;control.loopStart=loopStart*CLOCK_RATIO;control.loopEnd=duration*CLOCK_RATIO;control.connect(band.gain);
   control.start(at,offset*CLOCK_RATIO);if(!loop)control.stop(at+(duration-offset)/this.rate);this.nodes.push(control);
  }
  const growing=this.stream&&(!this.stream.complete||this.canFeed&&this.uploaded<this.stream.frames);
  this.routes=[];const scheduled=[];
  this.gains=this.buffers.map((buffer,i)=>{const g=this.context.createGain();g.gain.value=mix[i].on?mix[i].level:0;
   this.routes[i]={gain:g,out:isVocal(this.ids[i])?gate:band};this.route(i,mix[i].channel);
   if(growing&&!this.worklets[i])return g;
   const n=this.worklets[i]||this.context.createBufferSource();n.connect(g);if(this.worklets[i]){scheduled.push(n.start({active:true,output:at,input:offset,rate:this.rate,semitones:this.semitones(this.ids[i]),tuningUntil:this.tuningUntil,afterSemitones:this.ids[i]==='drums'?0:this.keyShift,formantSemitones:0,formantCompensation:isVocal(this.ids[i])&&this.shift!==0,formantBaseHz:0,loopStart,loopEnd:loop?duration:0}));}else{n.buffer=buffer;n.loop=loop;n.loopStart=loopStart;n.loopEnd=duration;n.start(at,offset);if(!loop)n.stop(at+(duration-offset)/this.rate);this.nodes.push(n);}return g;});
  if(growing){this.job={at,offset,end:duration,loop,loopStart,next:offset};this.extend();}
  return Promise.all(scheduled);
 }
 clearLimit(){
  if(this.sentinel){this.sentinel.onended=null;try{this.sentinel.stop();}catch{}this.sentinel.disconnect();this.sentinel=null;}
  this.onHorizon?.(Infinity);
 }
 extend(){
  const j=this.job;if(!j||j.finished)return;
  const now=this.context.currentTime,s=this.stream,rate=s.rate;
  if(j.deadline!=null&&now>=j.deadline){this.starve(j);return;}
  const usable=this.canFeed?this.uploaded/rate-(this.uploaded<s.frames ? .4 : 0):s.available/rate;
  const to=Math.min(j.end,Math.max(0,usable));if(to<=j.next)return;
  const when=j.at+(j.next-j.offset)/this.rate,final=to>=j.end;
  for(const [i,b] of this.buffers.entries()){
   if(this.worklets[i])continue; // Native lanes share the stretched lanes' buffered horizon.
   const n=this.context.createBufferSource(),wrap=j.loop&&final;
   // BufferSource takes a snapshot. Never hand it an unfilled tail and mutate it while sounding.
   const a=s.complete?0:Math.floor((wrap?Math.min(j.next,j.loopStart):j.next)*rate);
   if(s.complete)n.buffer=b;else{
    const z=Math.min(b.length,Math.ceil(to*rate)),part=this.context.createBuffer(b.numberOfChannels,z-a,rate);
    for(let c=0;c<b.numberOfChannels;c++)part.copyToChannel(b.getChannelData(c).subarray(a,z),c);
    n.buffer=part;
   }
   n.connect(this.gains[i]);n.loop=wrap;if(wrap){n.loopStart=j.loopStart-a/rate;n.loopEnd=j.end-a/rate;}
   n.start(when,j.next-a/rate);if(!wrap)n.stop(j.at+(to-j.offset)/this.rate);
   this.nodes.push(n);n.onended=()=>{n.disconnect();const k=this.nodes.indexOf(n);if(k>=0)this.nodes.splice(k,1);};
  }
  j.next=to;this.clearLimit();if(final){j.finished=true;return;}
  j.deadline=j.at+(to-j.offset)/this.rate;this.onHorizon?.(j.deadline);
  const sentinel=this.sentinel=this.context.createConstantSource();sentinel.offset.value=0;sentinel.connect(this.output);
  sentinel.onended=()=>{if(this.sentinel===sentinel)this.starve(j);};sentinel.start(j.deadline);sentinel.stop(j.deadline+1/rate);
 }
 starve(j){if(this.job!==j||j.finished)return;j.finished=true;this.onStarve?.(j.next);}
 route(i,channel){
  const r=this.routes[i],side=channel==='left'?0:channel==='right'?1:-1;if(r.side===side)return;
  r.gain.disconnect();r.split?.disconnect();r.split=null;r.side=side;
  if(side<0){r.gain.connect(r.out);return;}
  r.split=this.context.createChannelSplitter(2);r.gain.connect(r.split);r.split.connect(r.out,side);
 }
 mix(values){this.gains.forEach((g,i)=>{this.route(i,values[i].channel);g.gain.setTargetAtTime(values[i].on?values[i].level:0,this.context.currentTime,.01);});}
 stop(){this.job=null;this.clearLimit();this.gate?.disconnect();this.gate=null;this.band?.disconnect();this.band=null;for(const n of this.nodes){try{n.stop();}catch{}n.disconnect();}this.nodes=[];this.worklets.forEach(n=>{void n.stop();n.disconnect();});this.gains.forEach(g=>g.disconnect());this.gains=[];for(const r of this.routes||[])r.split?.disconnect();this.routes=[];}
 closeWorklets(){this.canFeed=false;this.uploaded=0;this.feeding=null;this.worklets.forEach(n=>{n.disconnect();n.port.close();});this.worklets=[];this.prepared=null;}
 clear(){this.token++;this.unlisten?.();this.unlisten=null;this.stream=null;this.stop();this.closeWorklets();this.buffers=[];this.envelope=null;}
}
root.MeleteFullPracticeAudio={Deck,vocalEdges,listenEnd,isVocal,vocalSplit,instrumentSplit,mixerTracks,splitIndex,keyAudioPath,keyedAudio};
})(globalThis);

;
/* Local recording lanes use seconds on the original song, regardless of capture tempo/key. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeleteFullPracticeTracks=api;})(globalThis,function(){
'use strict';
const spec={
 voice:{name:'Voice',icon:'mic'},piano:{name:'Piano',icon:'piano'},
 guitar:{name:'Guitar',icon:'guitar'},other:{name:'Audio',icon:'audio-lines'}
};
function soloMix(tracks,soloIds,prefix=''){
 return soloIds.size?tracks.map(t=>({...t,on:t.on&&soloIds.has(prefix+t.id)})):tracks;
}
function createTrack(song,instrument,lanes){
 const base=spec[instrument].name,names=new Set(lanes.map(l=>l.name));let name=base;
 for(let n=2;names.has(name);n++)name=base+' '+n;
 return {type:'track',id:'track:'+crypto.randomUUID(),song,name,instrument,on:true,level:1,createdAt:Date.now(),clips:[]};
}
function collect(rows){
 const lanes=new Map(),visible=rows.filter(t=>!t.deleteAfter);
 for(const t of visible)if(t.type==='track')lanes.set(t.id,{...t,clips:[]});
 for(const t of visible.filter(t=>t.frames>0).sort((a,b)=>a.createdAt-b.createdAt||(a.number||0)-(b.number||0))){
  const id=t.trackId||'legacy:'+t.id;
  if(!lanes.has(id))lanes.set(id,{id,song:t.song,name:t.trackName||'Recording '+(t.number||1),instrument:t.instrument||'other',createdAt:t.createdAt,on:!!t.trackId,level:1,clips:[]});
  lanes.get(id).clips.push(t);
 }
 return [...lanes.values()].sort((a,b)=>a.createdAt-b.createdAt||a.name.localeCompare(b.name));
}
function rawOffset(c,latency=c.latency||0){return latency+(c.leadInSeconds||0);}
function clipEnd(c,latency){return Math.min(c.punchOut??Infinity,c.sourcePosition+Math.max(0,c.frames/c.sampleRate-rawOffset(c,latency))*c.rate);}
function punch(previous,clip,duration,overrideMs){
 const latency=Number.isFinite(overrideMs)?overrideMs/1000:(clip.latency||0);
 const target=clip.sourcePosition,to=Math.min(duration,clipEnd(clip,latency));
 // Keep an early pick attack in a gap, but never overwrite the previous pass before the punch.
 let from=Math.max(0,target-((clip.leadInSeconds||0)+Math.min(0,latency))*clip.rate);
 if(from<target)for(const s of previous)if(s.from<target&&s.to>from)from=Math.min(target,s.to);
 if(!(to>from))return previous;
 const spans=[];
 for(const s of previous){
  if(s.to<=from||s.from>=to)spans.push(s);
  else{if(s.from<from)spans.push({...s,to:from});if(s.to>to)spans.push({...s,from:to});}
 }
 spans.push({from,to,clip,latency});return spans.sort((a,b)=>a.from-b.from);
}
function activeClips(lane,version){return lane.clips.filter(c=>!c.recordingUndone&&c.sourceVersion===version);}
function segments(lane,version,duration){return activeClips(lane,version).reduce((s,c)=>punch(s,c,duration,lane.latencyOverrideMs),[]);}
function trimGain(clip){return Number.isFinite(clip.gainDb)?10**(Math.max(-30,Math.min(30,clip.gainDb))/20):1;}
function wave(ctx,spans,duration,width,height){
 if(!duration)return;
 for(const {clip,from,to,latency} of spans){
  const left=from/duration*width,right=to/duration*width;
  ctx.globalAlpha=.13;ctx.fillRect(left,0,Math.max(1,right-left),height);ctx.globalAlpha=1;
  const env=clip.envelope;if(!env?.bins.length)continue;
  const gain=trimGain(clip),rawHz=clip.sampleRate/env.step,bin=(x)=>((x/width*duration-clip.sourcePosition)/clip.rate+rawOffset(clip,latency))*rawHz;
  for(let x=Math.floor(left);x<Math.ceil(right);x++){
   const a=Math.max(0,Math.floor(bin(Math.max(x,left)))),b=Math.min(env.bins.length,Math.ceil(bin(Math.min(x+1,right))));
   let p=0;for(let i=a;i<b;i++)p=Math.max(p,env.bins[i]);const h=Math.max(1,Math.min(1,p/255*gain)*height);
   ctx.fillRect(x,(height-h)/2,1,h);
  }
 }
}
// Pack only audible intervals into their original performance clock. With looping on,
// each group spans the song so native audio nodes wrap together without JS timers.
function groupSpans(spans,end,loop){
 const groups=new Map();
 for(const span of spans){
  const rate=span.clip.rate,shift=span.clip.shift??span.clip.transpose??0,key=rate+':'+shift;
  if(!groups.has(key))groups.set(key,{from:loop?0:span.from,to:loop?end:span.to,rate,shift,spans:[]});
  const g=groups.get(key);g.to=Math.max(g.to,span.to);g.spans.push(span);
 }
 return [...groups.values()];
}
function copySpan(out,input,sampleRate,group,span){
 const {clip,from,to,latency}=span,start=Math.max(0,Math.round(((from-clip.sourcePosition)/clip.rate+rawOffset(clip,latency))*sampleRate));
 const at=Math.round((from-group.from)/group.rate*sampleRate);
 const n=Math.min(input.length-start,out.length-at,Math.round((to-group.from)/group.rate*sampleRate)-at);
 if(n<=0)return;
 const gain=trimGain(clip);
 if(gain===1)out.set(input.subarray(start,start+n),at);
 else for(let i=0;i<n;i++)out[at+i]=input[start+i]*gain;
}
class Mixer{
 constructor(context,output,readWav,onError){this.ctx=context;this.output=output;this.readWav=readWav;this.onError=onError;this.entries=new Map();this.run=null;}
 discard(e){e.disposed=true;e.groups.forEach(g=>g.deck.clear());e.gain.disconnect();}
 forget(id){this.run?.started.delete(id);const e=this.entries.get(id);if(e){this.discard(e);this.entries.delete(id);}}
 clear(){this.stop();this.entries.forEach(e=>this.discard(e));this.entries.clear();}
 stop(){this.run=null;for(const e of this.entries.values())for(const g of e.groups)g.deck.stop();}
 async entry(lane,opt){
  const key=JSON.stringify([opt.rate,opt.shift,opt.loop,opt.loopStart,opt.end,opt.version,lane.latencyOverrideMs??null,activeClips(lane,opt.version).map(c=>[c.id,c.frames,c.gainDb||0])]);
  let e=this.entries.get(lane.id);if(e?.key===key){await e.ready;return e;}
  if(e)this.discard(e);
  e={key,gain:this.ctx.createGain(),groups:[],disposed:false};this.entries.set(lane.id,e);
  e.gain.gain.value=lane.on?lane.level:0;e.gain.connect(this.output);
  e.ready=(async()=>{
   const groups=groupSpans(segments(lane,opt.version,opt.end),opt.end,opt.loop);
   for(const g of groups){
    if(e.disposed)return;
    const sr=this.ctx.sampleRate,len=Math.max(1,Math.ceil((g.to-g.from)/g.rate*sr));
    const buffer=this.ctx.createBuffer(1,len,sr),byClip=new Map();
    for(const s of g.spans){if(!byClip.has(s.clip.id))byClip.set(s.clip.id,[]);byClip.get(s.clip.id).push(s);}
    for(const [id,spans] of byClip){
     const wav=await this.readWav(id);if(e.disposed)return;
     const decoded=await this.ctx.decodeAudioData(await wav.arrayBuffer());if(e.disposed)return;
     for(const s of spans)copySpan(buffer.getChannelData(0),decoded.getChannelData(0),sr,g,s);
    }
    const deck=new MeleteFullPracticeAudio.Deck(this.ctx,e.gain);e.groups.push({...g,deck});
    deck.setBuffers([buffer],[lane.instrument==='voice'?'vocals':lane.instrument]);
    await deck.prepare(opt.rate/g.rate,opt.shift-g.shift,true);
   }
  })().catch(error=>{const stale=e.disposed;if(this.entries.get(lane.id)===e){this.discard(e);this.entries.delete(lane.id);}if(!stale)throw error;});
  await e.ready;return e;
 }
 async prepare(lanes,opt){this.stop();this.options=opt;for(const l of lanes)if(l.on&&l.id!==opt.exclude&&l.clips.length)await this.entry(l,opt);}
 schedule(e,run){
  if(e.disposed||this.run!==run)return;
  const {at,offset,rate,end,loop,loopStart=0}=run,when=this.ctx.startRendering?at:Math.max(at,this.ctx.currentTime+.012);
  let pos=offset+(when-at)*rate;if(loop&&pos>=end)pos=loopStart+(pos-end)%(end-loopStart);
  const scheduled=[];for(const g of e.groups){
   if(pos>=g.to)continue;const from=Math.max(pos,g.from);
   scheduled.push(g.deck.start(when+(from-pos)/rate,(from-g.from)/g.rate,(g.to-g.from)/g.rate,[{on:true,level:1}],loop,loop?(loopStart-g.from)/g.rate:0));
  }
  return Promise.all(scheduled);
 }
 start(at,offset,lanes){this.run={...this.options,at,offset,started:new Set()};return this.mix(lanes);}
 mix(lanes){
  const run=this.run,scheduled=[];
  for(const l of lanes){
   const e=this.entries.get(l.id),on=l.on&&l.id!==run?.exclude;
   e?.gain.gain.setTargetAtTime(on?l.level:0,this.ctx.currentTime,.008);
   if(!run||!on||!l.clips.length||run.started.has(l.id))continue;
   run.started.add(l.id);
   scheduled.push(this.entry(l,run).then(entry=>{if(this.run===run)return this.schedule(entry,run);}).catch(err=>{if(this.run===run){run.started.delete(l.id);this.onError(err);}}));
  }
  return Promise.all(scheduled);
 }
}
return {spec,soloMix,createTrack,collect,clipEnd,punch,segments,wave,groupSpans,copySpan,Mixer};
});

;
/* Bounded decoded-song LRU. No prefetch, storage migration, or microphone access. */
(function(root){'use strict';
async function bounded(signal,ms,read){
 const c=new AbortController(),cancel=()=>c.abort();let expired=false;
 if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(()=>{expired=true;c.abort();},ms);
 try{return await read(c.signal);}catch(e){if(expired)throw new DOMException('Audio delivery timed out','TimeoutError');throw e;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
function placeGuide(context,t,clip){
 const rate=clip.sampleRate,at=Math.round(t.startSeconds*rate),end=Math.round(t.endSeconds*rate),length=Math.round(t.timelineSeconds*rate);
 if(![at,end,length].every(Number.isSafeInteger)||at<0||end<=at||end>length||Math.abs(clip.length-(end-at))>3)throw Error('Guide does not match its recording timeline.');
 const aligned=context.createBuffer(clip.numberOfChannels,length,rate);
 for(let ch=0;ch<clip.numberOfChannels;ch++)aligned.getChannelData(ch).set(clip.getChannelData(ch).subarray(0,end-at),at);
 return aligned;
}
function waveform(buffer){
 const out=new Float32Array(1000),step=Math.ceil(buffer.length/out.length);
 for(let ch=0;ch<buffer.numberOfChannels;ch++){
  const data=buffer.getChannelData(ch);
  for(let x=0;x<out.length;x++){let peak=out[x];const end=Math.min((x+1)*step,data.length);
   for(let j=x*step;j<end;j++)peak=Math.max(peak,Math.abs(data[j]));out[x]=peak;}
 }
 return out;
}
function trackUrl(song,t){
 if(t.audioUrl)return t.audioUrl+'?v='+encodeURIComponent(t.sha256);
 const p=t.playback;if(p?.src)return p.src;
 const q=new URLSearchParams({song:song.id,track:t.id});if(song.referenceId)q.set('ref',song.referenceId);
 if(p){q.set('variant','listen');q.set('v',p.sha256);}return 'full-practice-audio.php?'+q;
}
class Loader{
 constructor({maxBytes=384*1024*1024,maxSongs=2,fetchAudio=(...args)=>globalThis.fetch(...args)}={}){this.maxBytes=maxBytes;this.maxSongs=maxSongs;this.fetchAudio=fetchAudio;this.cache=new Map();}
 key(song){return JSON.stringify([song.id,song.audioEdit?.id,song.tracks.map(t=>[t.id,t.sha256||t.file,t.playback?.sha256,t.playback?.src,t.startSeconds,t.endSeconds,t.timelineSeconds])]);}
 remember(key,entry){
  if(entry.bytes>this.maxBytes)return;
  this.cache.delete(key);this.cache.set(key,entry);
  while(this.cache.size>this.maxSongs||[...this.cache.values()].reduce((n,e)=>n+e.bytes,0)>this.maxBytes)this.cache.delete(this.cache.keys().next().value);
 }
 open(song,ctx,index,signal){
  const key=this.key(song),row=root.MeletePracticeStream?.match(song,index),cached=this.cache.get(key);
  if(cached){this.remember(key,cached);return cached;}
  if(!row||ctx.sampleRate!==row.rate||typeof Worker==='undefined')return null;
  try{return new root.MeletePracticeStream.Stream(row,song,ctx,trackUrl,signal,entry=>this.remember(key,entry),()=>this.load(song,ctx,{signal}));}
  catch(e){if(e.name!=='SecurityError'&&e.name!=='NotSupportedError')throw e;return null;}
 }
 async audioBytes(song,t,signal){
  for(let attempt=0;;attempt++){
   try{
    return await bounded(signal,90000,async download=>{
    const r=await this.fetchAudio(trackUrl(song,t),{signal:download});
    if(!r.ok){const e=Error(t.playback?.src||t.audioUrl?'Practice audio unavailable.':'Audio unavailable; check the external media disk.');
     e.retryable=r.status>=500||[408,429].includes(r.status);throw e;}
    return r.arrayBuffer();});
   }catch(e){if(signal.aborted||attempt||!(e.retryable||['TypeError','TimeoutError'].includes(e.name)))throw e;}
  }
 }
 async load(song,context,{signal,onProgress=()=>{}}={}){const key=this.key(song),check=()=>{if(signal?.aborted)throw new DOMException('Canceled','AbortError');};check();if(this.cache.has(key)){const entry=this.cache.get(key);this.cache.delete(key);this.cache.set(key,entry);onProgress(song.tracks.length,true);return entry;}
  const buffers=new Array(song.tracks.length);let next=0,done=0;const controller=new AbortController(),cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});
  try{await Promise.all(Array.from({length:Math.min(3,song.tracks.length)},async()=>{while(next<song.tracks.length){check();const i=next++,t=song.tracks[i];const decoded=await context.decodeAudioData(await this.audioBytes(song,t,controller.signal));check();buffers[i]=t.audioUrl?placeGuide(context,t,decoded):decoded;onProgress(++done,false);}}));check();
   if(Math.max(...buffers.map(b=>b.duration))-Math.min(...buffers.map(b=>b.duration))>.12)throw Error('Stem durations differ; playback withheld.');
   const edit=song.audioEdit;
   const originalPeaks=buffers.map(waveform),peaks=edit?.tail?edit.preview(originalPeaks,song.tracks):originalPeaks;
   if(edit)buffers.forEach((b,i)=>{
    if(b.sampleRate!==edit.rate||Math.abs(b.duration-edit.full)>.12)throw Error('Concert edit does not match the full audio.');
    const dest=context.createBuffer(b.numberOfChannels,edit.frames,edit.rate);
    for(let c=0;c<b.numberOfChannels;c++)edit.copy(b.getChannelData(c),0,dest.getChannelData(c),song.tracks[i].id,c);
    buffers[i]=dest;
   });
   const bytes=buffers.reduce((n,b)=>n+b.length*b.numberOfChannels*4,0),entry={buffers,peaks,bytes};
   this.remember(key,entry);
   return entry;
  }catch(e){controller.abort();throw e;}finally{signal?.removeEventListener('abort',cancel);}
 }
}
root.MeleteFullPracticeLoader={Loader,bounded};if(typeof module!=='undefined')module.exports=root.MeleteFullPracticeLoader;
})(globalThis);

;
/* Independent recording-aligned pulse with sample-clock scheduling. */
(function(root){'use strict';
function validTimes(data,duration){if(!data||!Array.isArray(data.times))return [];let last=-1;return data.times.filter(t=>{if(!Number.isFinite(t)||t<0||t>=duration||t<=last)return false;last=t;return true;});}
const GUIDE_PERIOD=.6;
function edgePeriod(beats){
 const gaps=beats.slice(1).map((v,i)=>v-beats[i]).sort((a,b)=>a-b),mid=gaps.length>>1;
 return gaps.length?Math.max(.18,Math.min(2,(gaps[mid]+gaps[(gaps.length-1)>>1])/2)):GUIDE_PERIOD;
}
function pulseGrid(map,duration){
 const measured=validTimes(map,duration),aligned=measured.length>=2;
 const head=edgePeriod(measured.slice(0,5)),tail=edgePeriod(measured.slice(-5));
 const times=[];
 if(duration>0){
  if(aligned){
   // Carry the edge tempo through unmarked intros/outros without moving any measured beat.
   if(map.extendHead!==false)for(let n=Math.floor((measured[0]+1e-8)/head);n>0;n--)times.push(Math.max(0,measured[0]-n*head));
   times.push(...measured);
   if(map.extendTail!==false)for(let n=1;measured.at(-1)+n*tail<duration;n++)times.push(measured.at(-1)+n*tail);
  }else for(let n=0;n*GUIDE_PERIOD<duration;n++)times.push(n*GUIDE_PERIOD);
 }
 const downbeats=new Set((map?.downbeats||[]).filter(Number.isFinite).map(t=>Math.round(t*100000)));
 return {times,head,tail,aligned,accents:times.map(t=>downbeats.has(Math.round(t*100000)))};
}
function countPlan(grid,target,rate,count){
 if(!Number.isFinite(target)||target<0||!Number.isFinite(rate)||rate<=0||!Number.isInteger(count)||count<0||count>8)throw Error('Invalid recording count-in');
 if(!count)return {from:target,duration:0,beats:[]};
 const {times,head,tail}=grid,first=times[0]??0;
 let next=times.findIndex(t=>t>=target-1e-8);
 if(target<first)next=Math.ceil((target-first-1e-8)/head);
 else if(next<0)next=times.length?times.length-1+Math.ceil((target-times.at(-1)-1e-8)/tail):Math.ceil(target/head);
 const stamp=i=>!times.length?i*head:i<0?first+i*head:i<times.length?times[i]:times.at(-1)+(i-times.length+1)*tail;
 const from=stamp(next-count);
 return {from,duration:(target-from)/rate,beats:Array.from({length:count},(_,i)=>({label:i+1,seconds:(stamp(next-count+i)-from)/rate}))};
}
function stepBeats(grid,position,amount,duration){
 const {times,head,tail}=grid;
 if(!times.length)return Math.max(0,Math.min(duration,position));
 let index;
 if(position<=times[0])index=(position-times[0])/head;
 else if(position>=times.at(-1))index=times.length-1+(position-times.at(-1))/tail;
 else{
  let lo=0,hi=times.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=position)lo=mid;else hi=mid;}
  index=lo+(position-times[lo])/(times[hi]-times[lo]);
 }
 const at=i=>i<0?times[0]+i*head:i<times.length?times[i]:times.at(-1)+(i-times.length+1)*tail;
 const target=index+amount,whole=Math.floor(target),fraction=target-whole;
 return Math.max(0,Math.min(duration,at(whole)+(at(whole+1)-at(whole))*fraction));
}
class Click{
 constructor(context,output){this.context=context;this.output=output;this.gain=context.createGain();this.gain.gain.value=0;this.gain.connect(output);this.node=null;this.times=[];this.downbeats=[];this.enabled=false;this.level=.5;}
 async prepare(){if(!this.module)this.module=this.context.audioWorklet.addModule('full_practice_click_worklet.js').catch(e=>{this.module=null;throw e;});await this.module;}
 setMap(data,duration){this.stop();this.grid=pulseGrid(data,duration);this.times=this.grid.aligned?this.grid.times:[];this.unavailable=false;}
 mix(enabled,level){this.enabled=enabled;if(!enabled)this.downbeats.length=0;this.level=level;this.gain.gain.setTargetAtTime(enabled?level:0,this.context.currentTime,.005);}
 downbeatLit(heard){
  while(this.downbeats.length&&heard>=this.downbeats[0]+.14)this.downbeats.shift();
  return this.enabled&&this.downbeats.length>0&&heard>=this.downbeats[0];
 }
 start(at,offset,end,rate,loop,loopStart=0){
  this.stop();if(!this.times.length||this.unavailable)return;
  const node=this.node=new AudioWorkletNode(this.context,'recording-click',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{times:this.times,accents:this.grid.accents,at,offset,end,rate,loop,loopStart}});
  node.port.onmessage=({data})=>{
   if(this.node!==node||!this.enabled||!Number.isFinite(data))return;
   // Audio can continue while a background tab isn't painting.
   if(this.downbeats.length>=8)this.downbeats.shift();
   this.downbeats.push(data);
  };
  node.connect(this.gain);
 }
 stop(){this.downbeats.length=0;if(this.node){this.node.port.onmessage=null;this.node.port.postMessage('stop');this.node.disconnect();this.node.port.close();this.node=null;}}
}
// Source: full-song-beats/live-rehearsal-2026-12-05.md. These are conducting
// pulses for playing without the recording, never replacements for its beat map.
const liveTempos={
 'old-devil-time':{bpm:64,unit:'dotted quarter'},
 'hymn-to-breaking-strain':{bpm:64,unit:'quarter',note:'After the free intro.'},
 'bold-orion':{bpm:83,unit:'quarter',note:'Main groove, before the segue to Fire.'},
 'who-by-fire':{bpm:72,unit:'quarter',note:'Verse pulse; the picking intro starts near 62.'},
 'songs-stay-sung':{bpm:57,unit:'half',note:'Between phrase holds; equivalent to quarter = 114.'},
 'ballad-of-smallpox-gone':{bpm:122,unit:'quarter',note:'Verse pulse, before the coda slows.'},
 'here-comes-the-sun':{bpm:130,unit:'quarter',note:'Verse and chorus pulse.'},
 'a-toast-for-unknown-heroes':{bpm:100,unit:'quarter',note:'Show tempo from the four-bar guitar vamp.'},
 'brighter-than-today':{bpm:79,unit:'quarter',note:'Set at dress rehearsal. Count four from the piano intro.'}
};
const liveMin=30,liveMax=300;
const validLiveBpm=n=>Number.isInteger(n)&&n>=liveMin&&n<=liveMax;
class LiveClick{
 constructor(context,output){
  this.context=context;this.gain=context.createGain();this.gain.connect(output);
  const sr=context.sampleRate;
  this.buffer=context.createBuffer(1,Math.ceil(sr*60/liveMin)+1,sr);
  const samples=this.buffer.getChannelData(0);
  for(let i=0;i<.022*sr;i++){const t=i/sr;samples[i]=.45*Math.exp(-230*t)*Math.sin(2*Math.PI*1500*t);}
 }
 start(bpm,level,when=0){
  if(!validLiveBpm(bpm))throw Error('Invalid live tempo');
  this.stop();
  const node=this.node=this.context.createBufferSource();
  node.buffer=this.buffer;node.loop=true;this.setTempo(bpm);this.setLevel(level);
  node.connect(this.gain);node.start(when);
 }
 // The dial can arm the first impulse on its next tick. The audio clock, not a
 // JavaScript timer, schedules the rest.
 setTempo(bpm){if(this.node&&validLiveBpm(bpm))this.node.loopEnd=60/bpm;}
 setLevel(level){this.gain.gain.setTargetAtTime(level,this.context.currentTime,.005);}
 stop(){if(this.node){this.node.stop();this.node.disconnect();this.node=null;}}
}
root.MeleteFullPracticeClick={Click,validTimes,pulseGrid,countPlan,stepBeats,liveTempos,liveMin,liveMax,validLiveBpm,LiveClick};if(typeof module!=='undefined')module.exports=root.MeleteFullPracticeClick;
})(globalThis);

;
/* A phone listens to its current mix as ordinary stereo media. A locked
   browser doesn't have to keep scheduling stems or processing pitch shifts. */
(function(root){'use strict';
function limiter(ctx){
 const n=ctx.createDynamicsCompressor();n.threshold.value=-1;n.knee.value=0;n.ratio.value=20;n.attack.value=.003;n.release.value=.1;return n;
}
function header(rate,channels,size){
 const header=new ArrayBuffer(44),v=new DataView(header);
 const tag=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,36+size,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);
 v.setUint16(32,channels*2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,size,true);
 return header;
}
function wave(buffer,copies=1){
 const channels=buffer.numberOfChannels,rate=buffer.sampleRate,n=buffer.length,size=n*channels*2*copies;
 const parts=[],planes=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 for(let from=0;from<n;from+=32768){
  const count=Math.min(32768,n-from),pcm=new Int16Array(count*channels);
  for(let i=0;i<count;i++)for(let c=0;c<channels;c++){
   const s=Math.max(-1,Math.min(1,planes[c][from+i]));pcm[i*channels+c]=Math.round(s*(s<0?32768:32767));
  }
  parts.push(pcm);
 }
 const audio=new Blob(parts);return new Blob([header(rate,channels,size),...Array(copies).fill(audio)],{type:'audio/wav'});
}
// A count-in is part of the first media file, not a timer that must fire on a locked phone.
function countTones(ctx,out,plan,level){
 for(const {seconds:at,label} of plan.beats){
  const o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.value=label===1?1320:880;
  g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.16,at+.003);
  g.gain.exponentialRampToValueAtTime(.0001,at+.045);
  const gain=ctx.createGain();gain.gain.value=2*level;o.connect(g).connect(gain).connect(out);o.start(at);o.stop(at+.05);
 }
}
async function render(p,signal){
 const start=Math.max(0,p.from),at=(start-p.from)/p.rate,music=p.end>start;
 if(music&&!p.premix&&p.stream&&!p.stream.complete)await p.stream.wait(p.end,signal);
 signal.throwIfAborted();
 const hz=p.buffers[0]?.sampleRate??24000,frames=(p.end-p.from)/p.rate*hz;
 // A full source clock converted through seconds can land one ULP above its integer frame.
 const ctx=new OfflineAudioContext(2,Math.max(1,Math.ceil(frames-Number.EPSILON*frames)),hz);
 const out=limiter(ctx);out.connect(ctx.destination);
 const deck=new MeleteFullPracticeAudio.Deck(ctx,out),click=new MeleteFullPracticeClick.Click(ctx,out);
 const lanes=new MeleteFullPracticeTracks.Mixer(ctx,out,p.wav,e=>{throw e;});
 try{
  const use=music&&!p.premix?p.mix.map((m,i)=>m.on&&m.level>0?i:-1).filter(i=>i>=0):[];
  deck.setBuffers(use.map(i=>p.buffers[i]),use.map(i=>p.ids[i]),p.concertIds);
  if(use.length)await deck.prepare(p.rate,p.shift,false,p.tuning,p.tuningUntil);
  if(music&&p.click){click.grid=p.grid;click.times=p.times;await click.prepare();}
  if(music&&p.lanes.length)await lanes.prepare(p.lanes,{version:p.version,rate:p.rate,shift:p.laneShift,end:p.end,loop:false,loopStart:0});
  signal.throwIfAborted();
  if(music&&p.premix){const n=ctx.createBufferSource();n.buffer=p.premix;n.connect(out);n.start(at,start/p.rate);}
  if(use.length)await deck.start(at,start,p.end,use.map(i=>p.mix[i]),false,0,p.edges);
  if(music&&p.click){click.mix(true,p.click);click.start(at,start,p.end,p.rate,false);}
  if(music&&p.lanes.length)await lanes.start(at,start,p.lanes);
  if(p.count)countTones(ctx,out,p.count,p.countLevel);
  const result=await ctx.startRendering();signal.throwIfAborted();
  // Android treats short files like notification sounds, even when looped.
  return wave(result,p.loop?Math.max(1,Math.ceil(6/result.duration)):1);
 }finally{deck.clear();click.stop();lanes.clear();out.disconnect();}
}
function presetUrl(row,p){
 if(!row||row.arrangement||!p.band||row.id!==p.band.id||row.ref!==p.band.ref||row.shift!==p.band.shift||row.tempo!==p.rate||
    Math.abs(row.frames/row.rate*p.rate-p.band.end)>.002||!Number.isSafeInteger(row.frames)||row.frames<1||row.rate!==24000||
    !/^[a-f0-9]{64}$/.test(row.sha256)||row.file!==row.id+'-'+row.sha256.slice(0,16)+'.mp3')return null;
 return 'band-set/'+row.file;
}
// Identifies the actual beat positions and accents, not just a tempo estimate.
function pulseStamp(grid,rate){
 let h=2166136261;
 grid.times.forEach((t,i)=>{h=Math.imul(h^(2*Math.round(t*rate)+(grid.accents[i]?1:0)),16777619);});
 return grid.times.length+':'+(h>>>0).toString(16);
}
function openingFile(row,p,pos,plan,level){
 const lead=!!plan?.beats.length,b=p.band;
 if(!b||row?.version!==1||row.id!==b.id||row.ref!==b.ref||row.source!==p.version||
    row.shift!==b.shift||p.rate!==1||row.rate!==24000||!Number.isSafeInteger(row.frames)||
    Math.abs(row.frames/row.rate-p.end)>.002||p.end!==b.end||p.from!==0||p.loop||
    !Number.isFinite(row.from)||row.from>=0||row.from< -16)return null;
 if(lead&&(pos!==0||Math.abs(plan.from-row.from)>.001||level!==row.level||!Array.isArray(row.beats)||
    plan.beats.length!==row.beats.length||!plan.beats.every((b,i)=>Math.abs(b.seconds-row.beats[i])<.001)))return null;
 if(p.click&&(p.click!==row.level||!p.grid?.aligned||pulseStamp(p.grid,row.rate)!==row.pulse))return null;
 const variant=p.click?'click':'plain',name=row.files?.[variant];
 if(!/^(click|plain)-[a-f0-9]{16}\.mp3$/.test(name)||!name.startsWith(variant+'-'))return null;
 return {url:'listen-mixes/'+b.id+'/'+name,key:p.key,from:row.from,end:p.end,rate:1,intro:lead,plan,target:pos,nativeStream:true};
}
class Output{
 constructor({pause,end}){
  Object.assign(this,{pause,end});this.audio=new Audio();this.serial=0;
  this.audio.setAttribute('playsinline','');this.audio.preload='auto';
  this.audio.onpause=()=>{if(this.file&&this.audio.paused&&!this.audio.ended&&!this.switching)this.pause();};
  this.audio.onended=()=>{
   if(!this.active||!this.file||!this.audio.ended||this.audio.loop)return;
   const next=this.file.repeat;
   if(next){void this.playFile(next,true,next.from).catch(()=>this.end());}else this.end();
  };
 }
 async buffered(p,pos,plan,countLevel,signal,preferProgressive=()=>false){
  const lead=!!plan?.beats.length;
  if(p.band?.id==='the-circle'&&!p.loop&&(!lead||pos===0)){
   this.openingIndex??=fetch('listen-mixes/the-circle/index.json',{signal:AbortSignal.timeout(2500)}).then(r=>r.ok?r.json():null)
    .catch(()=>{this.openingIndex=null;return null;});
   const ready=openingFile(await this.openingIndex,p,pos,plan,countLevel);signal.throwIfAborted();
   if(ready&&!this.failedStreams?.has(ready.url))return ready;
  }
  let base=this.cache?.key===p.key?this.cache:null;
  if(!base||lead&&(!base.blob||!p.buffers.length&&plan.from>0)){
   let url=null;
   if(p.band){
    this.index??=fetch('band-set/index.json',{signal:AbortSignal.timeout(5000)}).then(async r=>{
    if(!r.ok)throw Error('No listening set');const set=await r.json();
    if(set.version!==1||!Array.isArray(set.songs))throw Error('Invalid listening set');return set.songs;
    }).catch(()=>{this.index=null;return [];});
    url=presetUrl((await this.index).find(r=>r.id===p.band.id),p);signal.throwIfAborted();
   }
   const whole=url&&!p.click&&p.from===0&&Math.abs(p.end-p.band.end)<.002;
   if(whole&&!lead){base={url};}
   else{
    // Foreground practice can play the first decoded blocks, including local takes and click.
    // Keep the native, self-contained render for a locked screen where JS may be suspended.
    if(preferProgressive())throw Object.assign(Error('Use progressive mixer'),{code:'STREAM_STEMS'});
    if(url){
     try{
      const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
      if(!r.ok)throw Error('No stereo mix');
      const b=await this.ctx.decodeAudioData(await r.arrayBuffer());
      if(Math.abs(b.duration*p.rate-p.band.end)<.15)p={...p,premix:b};
     }catch{signal.throwIfAborted();} // The individual stems are an independent source.
    }
    signal.throwIfAborted();
    if(!p.buffers.length&&!p.premix)throw Object.assign(Error('This mix needs individual stems'),{code:'NEED_STEMS'});
    const blob=await render(p,signal);signal.throwIfAborted();
    base={url:URL.createObjectURL(blob),blob};
   }
   if(this.cache?.blob)URL.revokeObjectURL(this.cache.url);
   this.cache=Object.assign(base,{key:p.key,from:p.from,end:p.end,rate:p.rate});
  }
  if(!lead)return base;
  const hz=p.buffers[0]?.sampleRate??24000;
  const cue=await render({...p,from:plan.from,end:pos,loop:false,click:0,count:plan,countLevel},signal);
  signal.throwIfAborted();
  const byte=t=>44+4*Math.round((t-base.from)*hz/p.rate);
  const body=base.blob.slice(byte(pos),byte(p.end)),prefix=cue.slice(44);
  const first=new Blob([header(hz,2,prefix.size+body.size),prefix,body],{type:'audio/wav'});
  const file={...base,from:plan.from,url:URL.createObjectURL(first),intro:true,repeat:p.loop?base:null,target:pos,plan};
  return file;
 }
 async playFile(file,loop,pos){
  const seq=++this.serial;this.switching=true;this.active=true;
  const old=this.file;this.file=file;
  try{
   this.audio.srcObject=null;this.audio.src=file.url;this.audio.loop=loop&&!file.intro;this.audio.muted=false;
   this.audio.currentTime=Math.max(0,(pos-file.from)/file.rate);
   await this.audio.play();
   return seq===this.serial;
  }catch(e){
   if(file.nativeStream&&seq===this.serial&&e.name!=='NotAllowedError'&&e.name!=='AbortError'){
    (this.failedStreams??=new Set()).add(file.url);
    throw Object.assign(Error('Use the individual stems'),{code:'RETRY_LISTEN'});
   }
   throw e;
  }finally{if(old?.intro&&!old.nativeStream)URL.revokeObjectURL(old.url);if(seq===this.serial)this.switching=false;}
 }
 arm(ctx){
  if(this.active)return;
  this.active=true;this.ctx=ctx;
  try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
  // Unlock the same native element during the tap, even if decoding a custom mix takes longer.
  this.primer??=URL.createObjectURL(new Blob([header(24000,1,2400),new Uint8Array(2400)],{type:'audio/wav'}));
  this.audio.src=this.primer;void this.audio.play().catch(()=>{});
 }
 position(){
  if(!this.file)return null;
  const {from,end,rate}=this.file,elapsed=this.audio.currentTime*rate;
  return Math.max(0,this.audio.loop?from+elapsed%(end-from):Math.min(end,from+elapsed));
 }
 stop(){
  if(!this.active)return;
  ++this.serial;this.active=false;this.switching=false;if(this.file?.intro&&!this.file.nativeStream)URL.revokeObjectURL(this.file.url);this.file=null;
  this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.audio.loop=false;
  try{if(navigator.audioSession?.type==='playback')navigator.audioSession.type='auto';}catch{}
 }
 invalidate(){if(this.cache?.url.startsWith('blob:'))URL.revokeObjectURL(this.cache.url);this.cache=null;}
}
root.MeleteFullPracticeListen={Output,limiter,render,wave,presetUrl,openingFile,pulseStamp};
})(globalThis);

;
/* Performance cues are separate from lyric text, seek timing, and the audio mix. */
(function(root){
'use strict';
const roles={harmony:'Harmony',unison:'Unison',solo:'Soloist only','backing-harmony':'Backing harmony'};
const sharp=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const flat=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const pc={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function transposeChord(symbol,shift,key='A'){
 if(shift%12===0)return symbol;
 const rootPc=(pc[key[0]]+(key[1]==='#'?1:key[1]==='b'?-1:0)+shift+120)%12;
 const flatKeys=key.endsWith('m')?[0,2,3,5,7,10]:[0,1,3,5,8,10];
 const names=flatKeys.includes(rootPc)?flat:sharp;
 return symbol.replace(/(^|\/)([A-G])([#b]?)/g,(_,prefix,n,acc)=>
  prefix+names[(pc[n]+(acc==='#'?1:acc==='b'?-1:0)+shift+120)%12]);
}
function keyNumber(key){return pc[key[0]]+(key[1]==='#'?1:key[1]==='b'?-1:0);}
const fretClass=n=>((n%12)+12)%12;
const nearestShift=(native,key)=>fretClass(keyNumber(key)-keyNumber(native)+6)-6;
const validFret=n=>Number.isInteger(n)&&n>=0&&n<=11;
const validCapo=p=>p&&validFret(p.fret)&&Number.isInteger(p.atShift)&&Math.abs(p.atShift)<=12&&typeof p.keepShapes==='boolean';
const signatureShapes={'the-circle':'D','old-devil-time':'G','here-comes-the-sun':'D','bold-orion':'Dm','who-by-fire':'Am','auld-lang-syne/james-taylor':'C','ballad-of-smallpox-gone/bay-2024':'Am','losing-it':'Am','timber-hearth':'C'};
const openShapes={'auld-lang-syne/playlist':'G','ballad-of-smallpox-gone/playlist':'Am','ballad-of-smallpox-gone/ohio-valley':'Am','a-toast-for-unknown-heroes/playlist':'Em'};
function signatureKey(song,ref){return signatureShapes[song+'/'+(ref||'playlist')]||signatureShapes[song];}
function pitchDisplay(song,key,shift,concert,saved,ref,band){
 const signature=signatureKey(song,ref),initial=signature||openShapes[song+'/'+(ref||'playlist')]||key;
 const plan=validCapo(saved)?saved:{keepShapes:!!signature,fret:band?.capo??fretClass(keyNumber(key)-keyNumber(initial)),atShift:band?.shift??0};
 const requested=plan.fret+(plan.keepShapes?shift-plan.atShift:0);
 // Beyond the physical range, revoice the remainder instead of jumping across the neck.
 const fret=Math.max(0,Math.min(11,requested)),shapeShift=shift-fret,shapeKey=transposeChord(key,shapeShift,key);
 // With no explicit display choice, a capo means the player wants the shapes below it.
 concert??=fret===0;
 return {concert,shift:concert?shift:shapeShift,shapeKey,fret,keepShapes:plan.keepShapes,atLimit:fret!==requested,
  label:concert?'Concert '+transposeChord(key,shift,key):shapeKey+' shapes · '+(fret?'Capo '+fret:'No capo')};
}
function tabPitch(key,shapes,shift,concert){
 const required=fretClass(keyNumber(key)-keyNumber(shapes))+shift,fret=fretClass(required);
 const octave=(fret-required)/12;
 return {shift:concert?required:0,fret,label:'Standard tuning · '+shapes+' shapes · '+(fret?'Capo '+fret:'No capo')+
  (octave?' · Tab sounds an octave '+(octave>0?'higher':'lower'):'')};
}
function migrateCapo(cfg,rec){
 const url=recordingKey(rec),offset=cfg.shapeCapos?.[url];
 if(!validFret(offset)||validCapo(cfg.guitarCapos?.[url]))return cfg;
 // The old field was an offset modulo 12; preserve the fret visible at the last saved audio key.
 const atShift=recordingShift(cfg,rec),{[url]:used,...other}=cfg.shapeCapos;
 const next={...cfg,guitarCapos:{...cfg.guitarCapos,[url]:{fret:fretClass(offset+atShift),atShift,keepShapes:!!signatureKey(rec.id,rec.referenceId)}}};
 if(Object.keys(other).length)next.shapeCapos=other;else delete next.shapeCapos;
 return next;
}
function migrateShift(cfg,base,alternatives){
 if(!Object.hasOwn(cfg,'shift'))return cfg;
 const {shift,...updated}=cfg,old=alternatives?.[cfg.referenceId]||base;
 const k=old!==base&&old?.url===base.url?base.id+'/'+cfg.referenceId:old?.url;
 // Zero was also written by ordinary speed edits; do not shadow a new recording default with it.
 if(k&&Number.isInteger(shift)&&shift!==0&&Math.abs(shift)<=12&&!Object.hasOwn(cfg.shifts||{},k))
  updated.shifts={...cfg.shifts,[k]:shift};
 return updated;
}
function recordingKey(rec){return rec.preferenceKey||rec.url;}
const bandShift=rec=>rec.bandPitch?.shift??rec.defaultShift??0;
const bandTonic=rec=>fretClass(keyNumber(rec.bandPitch?.native||rec.nativeKey||'C')+bandShift(rec));
const validSongKey=k=>k&&Number.isInteger(k.base)&&k.base>=0&&k.base<12&&Number.isInteger(k.offset)&&Math.abs(k.offset)<=24;
function recordingShift(cfg,rec){
 if(validSongKey(cfg.songKey)&&cfg.songKey.base===bandTonic(rec)){
  let n=bandShift(rec)+cfg.songKey.offset;
  // A different source may require an octave outside the pager. Keep the tonic, not the clamped note.
  while(n>12)n-=12;while(n< -12)n+=12;return n;
 }
 const value=cfg.shifts?.[recordingKey(rec)]??bandShift(rec);
 return Number.isInteger(value)&&Math.abs(value)<=12?value:0;
}
function setSongShift(cfg,rec,shift){
 const {songKey,...next}=cfg,offset=shift-bandShift(rec);
 return offset?{...next,songKey:{base:bandTonic(rec),offset}}:next;
}
function pitchRecordings(book,base){
 const id=base.id,alts=book.references?.[id]?.alternatives||{};
 return Object.entries({playlist:base,...alts}).map(([ref,r])=>{
  const path=id+'/'+ref,nativeKey=book.recordingKeys?.[path],band=book.bandPitchDefaults?.[path];
  return {id,referenceId:ref,url:r.url,label:r.label,defaultShift:r.defaultShift,nativeKey,
   preferenceKey:ref!=='playlist'&&r.url===base.url?path:r.url,bandPitch:band?.native===nativeKey?band:undefined};
 });
}
function migrateSongKey(cfg,base,book,records=pitchRecordings(book,base),allowUnstamped=false){
 if(!records.length||(!Object.hasOwn(cfg,'shift')&&!cfg.shifts&&!cfg.shapeCapos&&!Object.hasOwn(cfg,'songKey')))return cfg;
 const canonical=book.showRecordings?.[base.id]??book.references?.[base.id]?.preferredReference??'playlist';
 const ordered=[...new Set([cfg.referenceId,canonical,...records.map(r=>r.referenceId)])]
  .map(ref=>records.find(r=>r.referenceId===ref)).filter(Boolean);
 let next=migrateShift(cfg,base,book.references?.[base.id]?.alternatives);
 for(const r of records)next=migrateCapo(next,r);
 if(Object.hasOwn(next,'songKey')){
  if(!validSongKey(next.songKey)||next.songKey.base!==bandTonic(ordered[0])){next={...next};delete next.songKey;}
 }else{
  // Form toggles used to write the default too. Prefer a real override, last-used version first.
  for(const r of ordered){
   const k=recordingKey(r),value=next.shifts?.[k],stamp=next.bandPitchApplied?.[k];
   if(!Number.isInteger(value)||Math.abs(value)>12||value===bandShift(r))continue;
   if(r.bandPitch&&!(typeof stamp==='string'?stamp.startsWith(r.bandPitch.native+':'+r.bandPitch.shift+':'):allowUnstamped))continue;
   next=setSongShift(next,r,value);break;
  }
 }
 if(records.some(r=>Object.hasOwn(next.shifts||{},recordingKey(r)))){
  next={...next,shifts:{...next.shifts}};
  for(const r of records)delete next.shifts[recordingKey(r)];
  if(!Object.keys(next.shifts).length)delete next.shifts;
 }
 return next;
}
function adoptBandPitch(cfg,rec){
 const p=rec.bandPitch;if(!p)return cfg;
 const key=recordingKey(rec),stamp=[p.native,p.shift,p.capo].join(':');
 if(cfg.bandPitchApplied?.[key]===stamp)return cfg;
 // Discard an older device's pitch override once, not every time the song opens.
 const next={...cfg,bandPitchApplied:{...cfg.bandPitchApplied,[key]:stamp}};
 const previous=String(cfg.bandPitchApplied?.[key]??'').split(':');
 const old=cfg.guitarCapos?.[key];
 if(previous.length===3&&previous[0]===p.native&&previous[1]===String(p.shift)&&/^([0-9]|1[01])$/.test(previous[2])){
  // Only the band's fret changed. Move followers of the old fret, not a musician's own key or fingering.
  const oldDefault=Number(previous[2]);
  if(validCapo(old)&&old.fret===Math.max(0,Math.min(11,oldDefault+(old.keepShapes?old.atShift-p.shift:0))))
   next.guitarCapos={...cfg.guitarCapos,[key]:{...old,fret:p.capo,atShift:p.shift}};
  return next;
 }
 if(Object.hasOwn(cfg.shifts||{},key)){next.shifts={...cfg.shifts};delete next.shifts[key];}
 if(validCapo(old))next.guitarCapos={...cfg.guitarCapos,[key]:{fret:p.capo,atShift:p.shift,keepShapes:old.keepShapes}};
 return next;
}
function words(text,cue){
 const anchors=new Map();
 for(const [i,c] of (cue.chords||[]).entries()){
  const list=anchors.get(c.at)||[];
  list.push({chord:c.symbol,time:c.time,open:cue.barPipes?.before?.includes(i),close:cue.barPipes?.after?.includes(i),
   ...(c.measure!=null?{measure:c.measure,beat:c.beat}:{}),...(c.closesMeasure!=null?{closesMeasure:c.closesMeasure}:{}),
   ...(c.singleHit?{singleHit:true}:{}),...(c.fermata?{fermata:true}:{}),...(c.heldChange?{heldChange:true}:{})});
  anchors.set(c.at,list);
 }
 const groups=[...text.matchAll(/\S+\s*/g)].map(match=>{
  const a=match.index,b=a+match[0].length,cuts=new Set([a,b]);
  for(const chord of cue.chords||[])if(chord.at>a&&chord.at<b)cuts.add(chord.at);
  for(const span of cue.spans||[])for(const i of [span.from,span.to])if(i>a&&i<b)cuts.add(i);
  const points=[...cuts].sort((x,y)=>x-y);
  return points.slice(0,-1).flatMap((from,i)=>(anchors.get(from)||[{chord:''}]).map((c,j)=>({...c,
   ...(j===0&&cue.lyricHold?.from===from&&cue.lyricHold.to===points[i+1]?{holdExtra:cue.lyricHold.extra}:{}),
   text:j?'':text.slice(from,points[i+1]),role:cue.spans?.find(s=>from>=s.from&&from<s.to)?.role||cue.role})));
 });
 if(anchors.has(-1))groups.unshift(anchors.get(-1).map(c=>({text:'',...c})));
 for(const c of anchors.get(text.length)||[])groups.push([{text:'',...c}]);
 return groups;
}
function hasRoles(chart){return !!chart?.sections?.some(s=>s.lines.some(l=>l.role||l.spans?.length));}
function leadMeter(doc,meter,changed,countEighths){
 const mark=doc.createElement(countEighths?'abbr':'span');mark.className='lead-meter';mark.dataset.meter=meter;
 if(changed)mark.classList.add('meter-change');
 if(countEighths){
  const [beats,unit]=meter.split('/').map(Number),count=beats*8/unit;
  mark.classList.add('lead-eighth-count');mark.textContent=count;
  mark.title=count+' eighth notes per bar ('+meter+')';mark.setAttribute('aria-label',mark.title);
 }else{mark.textContent=meter;if(changed)mark.title='Meter change to '+meter;}
 return mark;
}
function leadHeading(doc,label,meter,changed){
 const h=doc.createElement('h3');h.className='lead-section';
 if(meter){
  h.append(leadMeter(doc,meter,changed,true),'\u00a0');
  const suffix=' in '+meter;if(label.endsWith(suffix))label=label.slice(0,-suffix.length);
 }
 h.append(label||'');return h;
}
function chordNode(doc,symbol,time){const el=doc.createElement('span');el.className='lyric-chord';el.dataset.chord=symbol;el.textContent=symbol;
 if(Number.isFinite(time))el.dataset.chordTime=time;return el;}
function singleHit(chord){
 const doc=chord.ownerDocument,mark=doc.createElement('span'),label=doc.createElement('small');
 chord.dataset.singleHit='';mark.className='single-hit';mark.title='Single hit, then break';label.textContent='hit';mark.append(chord,label);
 return mark;
}
function markLyricHold(el,extra){
 el.dataset.extraBeats=extra;
 const cue='Hold '+extra+' extra beats';
 el.title=[el.title,cue].filter(Boolean).join('; ');
 el.setAttribute('aria-label',el.textContent.trim()+': '+cue);
}
function markedChord(chord,{singleHit:hit,fermata,beat,heldChange}){
 if(heldChange)chord.dataset.heldChange='';
 const glyph=hit?singleHit(chord):chord;if(!fermata)return glyph;
 const doc=chord.ownerDocument,held=doc.createElement('span'),mark=doc.createElement('span');
 chord.dataset.fermata='';held.className='lead-held-chord';mark.className='lead-hold';
 mark.title='Fermata on beat '+(beat+1);mark.setAttribute('role','img');mark.setAttribute('aria-label',mark.title);
 mark.append(icon(doc,'fermata'));held.append(glyph,mark);return held;
}
function chordClock(body){
 const rows=[...body.querySelectorAll('[data-chord-time]')].map(el=>({at:Number(el.dataset.chordTime),el})).sort((a,b)=>a.at-b.at);
 let previous=null;
 return time=>{
  let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].at<=time)lo=mid+1;else hi=mid;}
  const next=rows[lo-1]?.el||null;if(next===previous)return;
  previous?.classList.remove('is-playing-chord');next?.classList.add('is-playing-chord');previous=next;
 };
}
function line(el,text,cue){
 el.dataset.lyric=text;
 if(!cue){el.textContent=text;return;}
 el.classList.add('charted-line');el.replaceChildren();const doc=el.ownerDocument;
 for(const bits of words(text,cue)){
  const word=doc.createElement('span');word.className='lyric-wordbox';
  for(const bit of bits){
   const cell=doc.createElement('span');cell.className='lyric-bit';
   const chord=chordNode(doc,bit.chord,bit.time);chord.setAttribute('aria-hidden','true');
   if(bit.measure!=null){chord.dataset.measure=bit.measure;chord.dataset.beat=bit.beat;}
   if(bit.open)chord.dataset.barOpen='';if(bit.close)chord.dataset.barClose='';
   if(bit.closesMeasure!=null)chord.dataset.closesMeasure=bit.closesMeasure;
   const lyric=doc.createElement('span');lyric.className='lyric-word';
   if(roles[bit.role]){lyric.dataset.role=bit.role;lyric.title=roles[bit.role];}lyric.textContent=bit.text;
   if(bit.holdExtra)markLyricHold(lyric,bit.holdExtra);
   cell.append(markedChord(chord,bit),lyric);word.append(cell);
  }
  el.append(word);
 }
 const description=[...new Set(words(text,cue).flat().map(b=>roles[b.role]).filter(Boolean))].join(' / ');
 el.dataset.singing=description;
 el.dataset.baseLabel=el.getAttribute('aria-label')||text;
}
function bars(parent,groups,makeSeek){
 const doc=parent.ownerDocument;
 for(const group of groups||[]){
  const row=doc.createElement('div');row.className='lyric-bars';if(group.note)row.title=group.note;
  if(group.label){row.dataset.barGroup=group.label;const label=doc.createElement('span');label.className='lyric-bar-label';label.textContent=group.label;row.append(label);}
  for(const value of group.bars){
   const bar=typeof value==='string'?{chords:value}:value,t=bar.times?.[0];
   const box=Number.isFinite(t)&&makeSeek?makeSeek(bar.chords,t,group.label):doc.createElement('span');
   box.replaceChildren();box.classList.add('lyric-bar');
   if(bar.meter){const meter=doc.createElement('span');meter.className='lyric-meter';meter.textContent=bar.meter;box.append(meter);}
   for(const [i,symbol] of bar.chords.split(' ').entries())box.append(chordNode(doc,symbol,bar.times?.[i]));
   if(bar.note){const note=doc.createElement('span');note.className='lyric-bar-note';note.textContent=bar.note;box.append(note);}
   row.append(box);
  }
  parent.append(row);
 }
}
function legend(el,chart){
 el.replaceChildren();el.hidden=!chart;if(!chart)return;
 const doc=el.ownerDocument;
 const used=new Set(chart.sections?.flatMap(s=>s.lines.flatMap(l=>[l.role,...(l.spans||[]).map(p=>p.role)])));
 for(const [role,label] of Object.entries(roles).filter(([role])=>used.has(role))){
  const span=doc.createElement('span');span.dataset.role=role;span.textContent=label;el.append(span);
 }
 if(chart.status){const status=doc.createElement('span');status.className='lyric-chart-status';status.textContent=chart.status;status.title=chart.note||chart.source||'';el.append(status);}
 const key=doc.createElement('span');key.className='lyric-concert-key';key.dataset.chartKey=chart.key;el.append(key);
}
const unchanged=s=>s;
function addWrittenGrip(el,name,grips){
 if(!grips||!Object.hasOwn(grips,name))return;
 const hint=el.ownerDocument.createElement('small');hint.className='written-grip';
 hint.textContent=' '+grips[name];hint.title='Guitar fingering, lowest string first';el.append(hint);
}
function transpose(el,shift,key,keyLabel,shapeName=unchanged,grips){
 for(const chord of el.querySelectorAll('[data-chord]')){
  if(!chord.dataset.chord)continue;
  const name=shapeName(transposeChord(chord.dataset.chord,shift,key),chord);chord.textContent=name;chord.dataset.displayChord=name;
  addWrittenGrip(chord,name,grips);
 }
 for(const label of el.querySelectorAll('[data-chart-key]'))label.textContent=keyLabel||'Concert '+transposeChord(label.dataset.chartKey,shift,key);
 describe(el);
}
function describe(el){
 for(const line of el.querySelectorAll('.charted-line')){
  const chords=[...line.querySelectorAll('[data-chord]')].filter(c=>c.textContent).map(c=>
   (c.dataset&&'barOpen' in c.dataset?'| ':'')+c.textContent+(c.dataset?.singleHit!=null?' (single hit, then break)':'')+
   (c.dataset?.fermata!=null?' (fermata)':'')+(c.dataset&&'barClose' in c.dataset?' |':''));
  const labels=[line.dataset.baseLabel];
  if(el.dataset.harmony!=='false'&&line.dataset.singing)labels.push(line.dataset.singing);
  if(el.dataset.chords!=='false'&&chords.length)labels.push('chords '+chords.join(', '));
  line.setAttribute('aria-label',labels.join('; '));
 }
}
function display(el,{harmony=true,chords=true}={}){
 el.dataset.harmony=String(harmony);el.dataset.chords=String(chords);
 for(const word of el.querySelectorAll('.lyric-word')){
  if(harmony&&roles[word.dataset.role])word.title=roles[word.dataset.role];else word.removeAttribute('title');
 }
 describe(el);
}
/* Chord chart view: written bars, barlines and repeats from full-practice-charts.json.
   Bars come only from a source chart; they are never inferred from lyric timing.
   iReal-sourced bars carry their width in source cells (16 per line) and the source's line breaks. */
const accidental={'#':'♯',b:'♭'},markNames={In:'intro',V:'verse'},barOf=new WeakMap();
function chordParts(symbol){
 const m=/^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(symbol||'');
 if(!m)return{root:symbol||'',quality:'',bass:''};
 return{root:m[1]+(accidental[m[2]]||''),quality:m[3].replace(/([#b])(?=\d)/g,(_,a)=>accidental[a]),
  bass:m[4]?m[4]+(accidental[m[5]]||''):''};
}
function sheetFor(data,song,reference='playlist'){
 const id=data?.recordings?.[song+'/'+reference];
 if(id&&data.charts?.[id])return{chart:data.charts[id]};
 const others=Object.keys(data?.recordings||{}).filter(k=>k.startsWith(song+'/')&&k!==song+'/'+reference)
  .map(k=>k.slice(song.length+1));
 return{chart:null,reason:data?.unavailable?.[song]||'',others};
}
function sheetRows(bars){
 const rows=[],layout=bars.some(b=>b.cells);let row=null,ending=0;
 bars.forEach((bar,i)=>{
  if(!row||bar.label||(layout?bar.row:(row.bars.length===4||bar.mark))){row={label:bar.label||'',bars:[],cells:0};rows.push(row);}
  if(bar.ending)ending=bar.ending;
  row.bars.push({bar,number:i+1,cells:bar.cells||4,ending:bar.ending||(ending?-ending:0)});
  row.cells+=bar.cells||4;
  // An ending runs to its closing barline, or up to the next ending or section.
  const next=bars[i+1];
  if(ending&&(bar.end||!next||next.ending||next.mark||next.label||next.start==='repeat'))ending=0;
 });
 for(const r of rows)r.columns=Math.max(16,r.cells);
 return rows;
}
function timesOf(text){return /^(\d+)x$/.exec(text)?.[1]||'';}
function amount(n){
 const whole=Math.floor(n),part={0.25:'¼',0.5:'½',0.75:'¾'}[n-whole]||'';
 return (whole||!part?String(whole):'')+part;
}
function pickupText(beats){return beats?'Pickup: '+amount(beats)+' '+(beats>1?'beats':'beat')+' before bar 1':'';}
function barLabel({bar,number,ending=0},symbols=bar.chords.map(([s])=>s)){
 const chords=bar.chords.map(([,at],i)=>{
  const length=(bar.chords[i+1]?.[1]??bar.beats)-at;
  return symbols[i]+(length===bar.beats?' for the whole bar':
   ' on beat '+amount(at+1)+' for '+amount(length)+(length===1?' beat':' beats'));
 });
 const before=[],after=[];
 if(bar.mark)before.push('section '+(markNames[bar.mark]||bar.mark));
 if(ending>0)before.push('ending '+ending);
 if(bar.start==='repeat')before.push('repeat starts');
 if(bar.segno)before.push('segno');
 if(bar.coda)before.push('coda');
 if(bar.fermata?.length)after.push('fermata');
 if(bar.end==='repeat')after.push('repeat ends');
 const times=(bar.texts||[]).map(timesOf).find(Boolean);
 if(times)after.push('played '+times+' times');
 if(bar.end==='final')after.push('end');
 return ['Bar '+number+(bar.meter?', '+bar.meter+' time':''),...before].join(', ')+': '+chords.join(', ')+
  (after.length?'; '+after.join(', '):'')+'.';
}
function paintChord(el,symbol){
 el.dataset.displayChord=symbol;
 const doc=el.ownerDocument,{root,quality,bass}=chordParts(symbol),add=(cls,text)=>{
  const span=doc.createElement('span');span.className=cls;span.textContent=text;el.append(span);};
 el.replaceChildren();add('sheet-root',root);if(quality)add('sheet-quality',quality);if(bass)add('sheet-bass','/'+bass);
}
const icons={
 segno:'<path d="M11 4.6c-.9-1.5-4.6-1.7-5 .5s5.6 3.6 5 6.1-4.6 2.4-5.4.6"/><path d="M4 13.5 12 2.5"/><circle class="dot" cx="4.4" cy="7.4" r="1.1"/><circle class="dot" cx="11.6" cy="8.6" r="1.1"/>',
 coda:'<circle cx="8" cy="8" r="4.6"/><path d="M8 1v14M1 8h14"/>',
 fermata:'<path d="M2.5 9.5a5.5 5.5 0 0 1 11 0"/><circle class="dot" cx="8" cy="8.4" r="1.1"/>'};
function icon(doc,name){
 const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 16 16');
 svg.setAttribute('class','sheet-icon sheet-'+name);svg.setAttribute('aria-hidden','true');svg.innerHTML=icons[name];return svg;
}
function sheetBar(doc,cell,previous){
 const {bar,number}=cell,el=doc.createElement('div'),say=doc.createElement('span'),head=doc.createElement('div'),beats=doc.createElement('div');
 el.className='sheet-bar';el.dataset.bar=String(number);el.dataset.cells=String(cell.cells);el.style.setProperty('--cells',String(cell.cells));
 if(bar.start)el.dataset.start=bar.start;if(bar.end)el.dataset.end=bar.end;if(previous?.end)el.classList.add('joined');
 say.className='sr-only sheet-say';say.textContent=barLabel(cell);el.append(say);
 head.className='sheet-head';beats.className='sheet-beats';beats.setAttribute('aria-hidden','true');
 if(bar.mark){const mark=doc.createElement('span');mark.className='sheet-mark';mark.textContent=bar.mark;mark.setAttribute('aria-hidden','true');head.append(mark);}
 if(bar.segno)head.append(icon(doc,'segno'));if(bar.coda)head.append(icon(doc,'coda'));
 for(const text of bar.texts||[]){
  const times=timesOf(text),note=doc.createElement('span');
  note.className=times?'sheet-times':'sheet-text';note.textContent=times?times+'×':text;
  (times?beats:head).append(note);  // a repeat count sits by its closing barline
 }
 if(head.childNodes.length)el.append(head);
 if(cell.ending){
  const ending=doc.createElement('span');ending.className='sheet-ending'+(cell.ending>0?' first':'');ending.setAttribute('aria-hidden','true');
  if(cell.ending>0)ending.textContent=cell.ending+'.';el.append(ending);
 }
 for(const side of ['start','end'])if(bar[side]){const edge=doc.createElement('span');edge.className=`sheet-edge ${side} ${bar[side]}`;beats.append(edge);}
 if(bar.meter){
  const meter=doc.createElement('span');meter.className='sheet-meter';
  for(const n of bar.meter.split('/')){const b=doc.createElement('b');b.textContent=n;meter.append(b);}beats.append(meter);
 }
 // Each chord's share of the bar follows its beats; a name too long for its share takes the room it needs,
 // and that minimum widens the bar rather than spilling into the next one.
 const grid=doc.createElement('div'),first=bar.chords[0]?.[1]||0;
 grid.className='sheet-grid';
 if(first>0){const rest=doc.createElement('span');rest.className='sheet-rest';rest.style.flexGrow=String(first);grid.append(rest);}
 bar.chords.forEach(([symbol,at],i)=>{
  const chord=doc.createElement('span'),end=bar.chords[i+1]?.[1]??bar.beats,name=doc.createElement('span');
  chord.className='sheet-chord';chord.dataset.sheetChord=symbol;chord.style.flexGrow=String(Math.max(end-at,0.25));
  if(bar.fermata?.includes(at))chord.append(icon(doc,'fermata'));
  name.className='sheet-name';paintChord(name,symbol);chord.append(name);grid.append(chord);
 });
 beats.append(grid);el.append(beats);
 barOf.set(el,cell);return el;
}
function sheet(body,found,{recordings={},choose,disabled=false}={}){
 const doc=body.ownerDocument,chart=found?.chart;
 body.replaceChildren();delete body.dataset.key;
 if(!chart){
  const box=doc.createElement('div'),title=doc.createElement('p'),why=doc.createElement('p'),others=found?.others||[];
  box.className='sheet-empty';title.className='sheet-empty-title';
  title.textContent=others.length?'No chord chart for this recording':'No chord chart for this song';
  why.textContent=found?.reason||(others.length?'Charts are matched to the recording they were checked against.':
   'No source chart with its bars is set up, so this view won’t guess them.');
  box.append(title,why);
  for(const ref of others){
   const p=doc.createElement('p'),button=doc.createElement('button');
   button.type='button';button.className='sheet-switch';button.dataset.reference=ref;button.disabled=disabled;
   button.textContent=recordings[ref]||ref;button.onclick=()=>choose?.(ref);
   p.append('Chart available for ',button);box.append(p);
  }
  body.append(box);return;
 }
 body.dataset.key=chart.key;
 const meta=doc.createElement('div'),add=(cls,text,title)=>{
  const s=doc.createElement('span');s.className=cls;s.textContent=text;if(title)s.title=title;meta.append(s);return s;};
 meta.className='sheet-meta';
 add('sheet-status',chart.status,chart.source?.file?'Source: '+chart.source.file:'');
 add('sheet-key','Concert '+chart.key).dataset.sheetKey=chart.key;
 add('sheet-count',chart.played!==chart.written?chart.written+' bars · '+chart.played+' with repeats':chart.written+' bars');
 if(chart.pickup)add('sheet-pickup',pickupText(chart.pickup));
 const note=doc.createElement('p');note.className='sheet-note';note.textContent=chart.note;
 const list=doc.createElement('div');list.className='sheet-rows';
 for(const row of sheetRows(chart.bars)){
  if(row.label){const h=doc.createElement('h3');h.className='sheet-label';h.textContent=row.label;list.append(h);}
  const line=doc.createElement('div'),num=doc.createElement('span'),cells=doc.createElement('div');
  line.className='sheet-row';num.className='sheet-number';num.textContent=row.bars[0].number;num.setAttribute('aria-hidden','true');
  // Widths follow the source cells, but no bar gets narrower than its chords; a short line keeps blank space.
  cells.className='sheet-line';cells.style.gridTemplateColumns=row.bars.map(c=>`minmax(min-content,${c.cells}fr)`)
   .concat(row.cells<16?[`${16-row.cells}fr`]:[]).join(' ');
  let previous=null;
  for(const cell of row.bars){cells.append(sheetBar(doc,cell,previous));previous=cell.bar;}
  line.append(num,cells);list.append(line);
 }
 body.append(meta,note,list);
}
function sheetTranspose(el,shift,key,keyLabel,shapeName=unchanged,grips){
 const name=(s,at)=>shapeName(transposeChord(s,shift,key),at);
 for(const chord of el.querySelectorAll('[data-sheet-chord]')){
  const ink=chord.querySelector('.sheet-name'),symbol=name(chord.dataset.sheetChord,chord);
  paintChord(ink,symbol);addWrittenGrip(ink,symbol,grips);
 }
 for(const label of el.querySelectorAll('[data-sheet-key]'))label.textContent=keyLabel||'Concert '+transposeChord(label.dataset.sheetKey,shift,key);
 for(const bar of el.querySelectorAll('.sheet-bar')){
  const cell=barOf.get(bar),say=bar.querySelector('.sheet-say');
  if(cell&&say)say.textContent=barLabel(cell,cell.bar.chords.map(([s])=>name(s,bar)));
 }
 sheetFit(el);
}
/* Shrink the type of a line only when its bars can't fit the pane (narrow phones, busy lines);
   as a last resort the line's bars wrap onto a second row instead of running off the pane.
   Lines are measured together at each step, so a refit costs a few layouts, not a few per line. */
function sheetFit(el){
 const lines=[...el.querySelectorAll('.sheet-line')],over=l=>l.clientWidth>0&&l.scrollWidth>l.clientWidth+1;
 for(const l of lines)l.classList.remove('tight','tighter','wrap');
 let todo=lines.filter(over);
 for(const step of ['tight','tighter','wrap']){
  if(!todo.length)break;
  for(const l of todo){if(step==='tighter')l.classList.remove('tight');l.classList.add(step);}
  todo=todo.filter(over);
 }
 if(el.parentElement?.id==='readerContent'&&el.clientWidth<=650){
  for(const l of lines){
   const left=l.getBoundingClientRect().left;
   for(const bar of l.children)bar.toggleAttribute('data-reader-line-start',Math.abs(bar.getBoundingClientRect().left-left)<1);
  }
 }
}
root.MeleteFullPracticeChart={roles,words,hasRoles,transposeChord,pitchDisplay,tabPitch,migrateCapo,migrateShift,adoptBandPitch,recordingKey,recordingShift,line,bars,legend,transpose,display,chordClock,
 pitchRecordings,migrateSongKey,setSongShift,validSongKey,nearestShift,chordParts,sheetFor,sheetRows,pickupText,barLabel,sheet,sheetTranspose,sheetFit,singleHit,markedChord,markLyricHold,leadMeter,leadHeading,fermataIcon:doc=>icon(doc,'fermata')};
if(typeof module!=='undefined')module.exports=root.MeleteFullPracticeChart;
})(globalThis);

;
/* A performed lead sheet. All systems of a recording share one quarter-note ruler. */
(function(root){
'use strict';
function textId(entry){
 let h=2166136261;
 for(const b of new TextEncoder().encode(JSON.stringify(entry.sections.map(s=>s.lines))))h=Math.imul(h^b,16777619)>>>0;
 return h.toString(16).padStart(8,'0');
}
function matches(sheet,recording,entry){
 return !!(sheet&&entry?.sections&&entry?.timing?.vocalSha256===sheet.vocalSha256&&
  sheet.vocalSha256===recording.tracks.find(t=>t.id==='vocals')?.playback?.sha256&&
  sheet.sourceVersion===recording.tracks.map(t=>t.sha256).join(':')&&sheet.lyricTextId===textId(entry));
}
function spans(text,detail,from,to){
 const roles=detail?.spans||[],bounds=[...new Set([from,to,...roles.flatMap(s=>[s.from,s.to]).filter(n=>n>from&&n<to)])].sort((a,b)=>a-b);
 return bounds.slice(0,-1).map((n,i)=>[text.slice(n,bounds[i+1]),roles.find(s=>s.from<=n&&n<s.to)?.role||detail?.role]);
}
function lyricDetail(songbook,entry,s,l){
 const recorded=entry.performance?.sections[s]?.lines[l],overrides=songbook?.spans?.[s+':'+l];
 return overrides?{...recorded,spans:overrides}:recorded;
}
const measurements=new WeakMap();
const songForms=new WeakMap();
const writtenChords=bar=>bar.bandChords||bar.chords;
function displaySheet(source,compact){
 const edition=(compact&&source.compactEdition)||source.bandEdition;
 if(!edition)return source;
 const view={...source,...edition};
 if(edition.firstBar!=null){
  const band=source.bandEdition;
  view.bars=(edition.bars??band?.bars??source.bars).filter(b=>b.number>=edition.firstBar);
  if(!edition.songbook&&band?.songbook)view.songbook=band.songbook;
 }
 if(edition.sourceRanges){
  // A cut can remove the printed time signature or the first bar of a section.
  // Carry that context to the next sounding bar, never notes, words or cues.
  view.bars=[];let skippedMeter,heading;
  for(const b of source.bars){
   if(!edition.sourceRanges.some(([a,z])=>a<=b.number&&b.number<=z)){
    if(b.meter)skippedMeter=b.meter;
    if(b.sections?.length||b.label)heading={...(b.sections?.length?{sections:b.sections}:{}),...(b.label?{label:b.label}:{})};
    continue;
   }
   view.bars.push({...(skippedMeter?{meter:skippedMeter}:{}),...(!b.sections?.length&&!b.label?heading:null),
    ...b,...(edition.chordsBySourceBar?.[b.number]?{bandChords:edition.chordsBySourceBar[b.number]}:{}),
    referenceMeasure:b.number,number:view.bars.length+1});
   skippedMeter=heading=null;
  }
  if(edition.endingBars)view.bars.push(...edition.endingBars);
  else if(edition.finalChord)view.bars.at(-1).bandChords=[[edition.finalChord,0]];
 }
 return view;
}
const barSeek=b=>b.liveOnly?null:b.seekAt??b.start+(b.pickupAt??0)/b.beats*(b.end-b.start);
function numberList(ns){
 return ns.length>2&&ns.every((n,i)=>n===ns[0]+i)?ns[0]+'–'+ns.at(-1):ns.join(', ');
}
function printedCues(bars,indices,endingStart=false){
 const cues=new Map();
 indices.forEach((i,k)=>{for(const cue of bars[i].cues||[]){
  if(endingStart&&/^\d+\.$/.test(cue))continue;
  if(!cues.has(cue))cues.set(cue,[]);cues.get(cue).push(k+1);
 }});
 return [...cues].map(([cue,ns])=>(ns.length===indices.length?'':numberList(ns)+': ')+cue).join(' · ');
}
function repeatedTitle(passes){
 const titles=passes.map(p=>p.display||p.label),first=titles[0]||'';
 const numbered=titles.map(t=>t.match(/^(.*) (\d+)$/));
 if(titles.length>1&&numbered.every(m=>m&&m[1]===numbered[0][1])){
  const name=numbered[0][1],ns=numbered.map(m=>+m[2]);
  return (name==='Chorus'?'Choruses':name+'s')+' '+numberList(ns);
 }
 return [...new Set(titles)].join(' / ')+(titles.length>1&&titles.every(t=>t===first)?' ×'+titles.length:'');
}
// Corresponding phrases can change meter halfway through a strophic song.
// Print only the different paths through that phrase, then rejoin the common music.
function phraseForm(sections,sigs,slots){
 const blocks=[];
 for(const [family,rows] of Object.entries(slots)){
  const passes=sections.filter(s=>s.family===family),heads=passes.map((s,i)=>{s.verseLane=i;return 0;});
  for(const row of rows){
   if(row.length!==passes.length)throw Error('Invalid phrase passes');
   const variants=new Map();
   row.forEach((length,i)=>{
    const pass=passes[i],ids=pass.indices.slice(heads[i],heads[i]+length);heads[i]+=length;
    if(ids.length!==length)throw Error('Incomplete printed phrase');
    if(!length)return;
    const key=JSON.stringify(ids.map(id=>sigs[id]));
    if(!variants.has(key))variants.set(key,[]);
    variants.get(key).push({pass,ids,ordinal:i+1});
   });
   for(const v of variants.values()){
    const tag=v.length===passes.length?'':(family==='verse'?'V':'C')+numberList(v.map(x=>x.ordinal));
    blocks.push({label:repeatedTitle(passes),inline:family,tag,passes:v.map(x=>x.pass),
     columns:v[0].ids.map((_,i)=>v.map(x=>x.ids[i]))});
   }
  }
  if(heads.some((n,i)=>n!==passes[i].indices.length))throw Error('Missing bars in printed phrase');
 }
 if(blocks.flatMap(b=>b.columns.flat()).length!==sigs.length)throw Error('Unprinted section');
 return {sections,blocks};
}
// Align chord attacks by written beat, not by array index: an extra passing
// chord on one pass must not turn into a chord change on the other passes.
function chordChoices(bars,indices){
 const beats=new Map();
 indices.forEach((i,k)=>{
  for(const [raw,beat] of writtenChords(bars[i])){
   if(!beats.has(beat))beats.set(beat,[]);
   const choices=beats.get(beat),hit=!!bars[i].singleHits?.includes(beat);
   let choice=choices.find(c=>c.raw===raw&&!!c.singleHit===hit);
   if(!choice){choice={raw,passes:[]};if(hit)choice.singleHit=true;choices.push(choice);}
   choice.passes.push(k+1);
  }
 });
 return [...beats].sort(([a],[b])=>a-b).map(([beat,choices])=>({beat,choices}));
}
function roadmapForm(sheet,sections,sigs,rulers){
 const blocks=[],stops=[],used=new Set(),byNumber=new Map(sheet.bars.map((b,i)=>[b.number,i]));
 let parent;
 for(const spec of sheet.printRoadmap){
  const passes=spec.starts.map((number,k)=>{
   const i=byNumber.get(number),start=byNumber.get(spec.fromBars?.[k]??number);
   if(i==null||start==null||start>i||spec.length<1||i+spec.length>sheet.bars.length)throw Error('Invalid printed range: '+number);
   const section=sections.findLast(s=>s.indices[0]<=i);
   const label=spec.names?.[k]||(section.display||section.label)+(spec.wholeSectionGrid?' '+(k+1):'');
   const indices=Array.from({length:spec.length},(_,j)=>i+j);
   if(!spec.ending&&!spec.resume&&(!spec.wholeSectionGrid||k===0))stops.push({label:spec.wholeSectionGrid?section.label:label,indices,kind:spec.formKind});
   return {label,indices,at:sheet.bars[start].start,verseLane:spec.verseLanes?.[k],entryLabel:spec.entryLabels?.[k],short:spec.shorts?.[k]??(spec.starts.length>1?String(k+1):null)};
  });
  const columns=passes[0].indices.map((_,j)=>passes.map(p=>p.indices[j]));
  for(const [j,col] of columns.entries())for(const i of col){
   const exact=spec.chordVariants?.includes(j+1)?rulers:sigs;
   if(used.has(i)||exact[i]!==exact[col[0]])throw Error('Duplicate or musically different bar in printed repeat: '+sheet.bars[i].number);
   used.add(i);
  }
  if(spec.ending||spec.resume){
   for(const p of passes){
    const owner=parent?.find(v=>v.gridIndices.at(-1)+1===p.indices[0]);
    if(!owner)throw Error('No contiguous parent pass for ending: '+spec.ending);
    p.lyricOwner=owner;
    owner.gridIndices.push(...p.indices);
   }
  }else{
   parent=passes;for(const p of passes)p.gridIndices=[...p.indices];
  }
  const gridSection=spec.wholeSectionGrid?sections.find(s=>s.indices[0]===passes[0].indices[0]):null;
  const gridPasses=spec.gridStarts?.map(n=>{
   const section=sections.find(s=>s.indices[0]===byNumber.get(n));
   if(!section)throw Error('No instrument section starts at '+n);
   return section;
  });
  if(spec.endCues&&spec.endCues.length!==passes.length)throw Error('Expected one exit cue per pass: '+spec.label);
  const exits=spec.endCues?.map((label,k)=>{
   const next=passes[k].indices.at(-1)+1;return {label,to:next<sheet.bars.length?next:null};
  });
  blocks.push({label:spec.label||spec.ending,kind:spec.formKind,passes,columns,gridSection,gridPasses,phraseAt:spec.phraseAt,inheritPlayers:spec.inheritPlayers,volta:!!spec.ending,attached:!!(spec.ending||spec.resume),newLine:!!spec.newLine,firstCue:spec.firstCue,direction:spec.direction,exits});
  if(spec.lastTimeCoda){
   const body=blocks.at(-2),coda=blocks.at(-1);
   if(!body||body.attached||body.passes.length<2||passes.length!==1||body.passes.at(-1).indices.at(-1)+1!==passes[0].indices[0])
    throw Error('Coda must follow the last complete repeat');
   body.repeat=body.jump=coda.coda={from:body.columns[0][0],to:columns[0][0]};
  }
 }
 if(used.size!==sheet.bars.length)throw Error('Unprinted bars in roadmap');
 if(blocks.some(b=>b.exits)){
  const landings=new Map(blocks.flatMap(b=>b.passes.map(p=>[p.indices[0],b.kind])));
  for(const b of blocks)for(const exit of b.exits||[])if(exit.to!==null){
   exit.kind=landings.get(exit.to);if(!exit.kind)throw Error('Missing section destination: '+sheet.bars[exit.to].number);
  }
 }
 // Only fold an ordinary turnaround and a last-time exit. Three distinct
 // endings, an optional insert, or a tag that grows each pass is not this route.
 for(let i=0;i+2<blocks.length;i++){
  const [body,again,exit]=blocks.slice(i,i+3),owners=body.passes;
  if(body.attached||owners.length<2||!again.volta||!exit.volta||blocks[i+3]?.attached||
     again.passes.length!==owners.length-1||exit.passes.length!==1||
     !again.passes.every((p,k)=>p.lyricOwner===owners[k])||exit.passes[0].lyricOwner!==owners.at(-1))continue;
  const route={from:body.columns[0][0],to:exit.columns[0][0]};
  body.jump=again.repeat=exit.coda=route;
 }
 // In reference editions with three different tails, keep named brackets so
 // musicians can see which bars belong to each destination.
 for(const [i,b] of blocks.entries())if(b.direction&&(blocks[i-1]?.volta||blocks[i+1]?.volta))b.bracket=b.direction;
 return {sections,blocks,stops:sheet.sectionStops?sections.map(s=>({label:s.display||s.label,indices:s.indices})):stops.sort((a,b)=>a.indices[0]-b.indices[0])};
}
function printedForm(sheet,entry,compact=false){
 const sections=[],sigs=[],rulers=[];let meter='4/4',held=null;
 const voltas=compact&&sheet.bars.some(b=>b.cues?.includes('1.'));
 const names=new Map();
 if(!compact)for(const spec of sheet.printRoadmap||[]){
  const headings=spec.expandedNames||(!spec.ending&&!spec.resume?spec.names:null);
  headings?.forEach((name,k)=>{if(name)names.set(spec.starts[k],name);});
 }
 for(const [i,b] of sheet.bars.entries()){
  meter=b.meter||meter;
  const label=names.get(b.number)||b.sections?.map(s=>sheet.songbook?.labels?.[s]??entry.sections[s].label).join(' / ')||b.label||'';
  if(!i||label){
   const name=label||(!i&&b.pickupAt==null?'Intro':'');
   const family=voltas&&/^(Verse \d+|Bridge)$/.test(name)?'volta body':
    name.toLowerCase().replace(/^final /,'').replace(/ \d+$/,'');
   sections.push({label:name,family,indices:[],at:b.start});
  }
  sections.at(-1).indices.push(i);
  if(!compact)continue;
  const chords=writtenChords(b);
  // An authored repeat may print pass-specific cues explicitly; automatic folds require identical cues.
  const ruler=JSON.stringify([meter,b.beats,b.pickupAt??null,chords[0]?.[1]===0?null:held]);
  rulers.push(ruler);sigs.push(JSON.stringify([ruler,chords,b.fermata||[],sheet.printRoadmap?null:b.cues||[]]));
  held=chords.at(-1)?.[0]??held;
 }
 const groups=[];
 const totals=new Map(),ordinals=new Map();
 for(const s of sections)totals.set(s.label,1+(totals.get(s.label)||0));
 for(const s of sections){
  const ord=(ordinals.get(s.label)||0)+1;ordinals.set(s.label,ord);
  if(totals.get(s.label)>1)s.display=s.label+' '+ord;
 }
 if(!compact)return {sections,stops:sections.map(s=>({label:s.display||s.label,indices:s.indices})),
  blocks:sections.map(s=>({label:s.display||s.label||'Pickup',passes:[s],columns:s.indices.map(i=>[i])}))};
 if(sheet.printRoadmap)return roadmapForm(sheet,sections,sigs,rulers);
 if(sheet.foldSlots)return phraseForm(sections,sigs,sheet.foldSlots);
 for(const s of sections){
  // Don't fragment a whole verse just to save two bars. Short matching forms
  // may still collapse in full; authored voltas keep their exact boundaries.
  const group=s.family&&groups.find(g=>g[0].family===s.family&&g.every(p=>{
   const n=Math.min(s.indices.length,p.indices.length);
   for(let i=0;i<Math.min(4,n);i++)if(sigs[s.indices[i]]!==sigs[p.indices[i]])return false;
   return n>=4||n===s.indices.length&&n===p.indices.length;
  }));
  if(group)group.push(s);else groups.push([s]);
 }
 const blocks=[];
 function block(label,passes,offset,count,volta=false){
  blocks.push({label,passes,volta,tail:offset>0,columns:Array.from({length:count},(_,k)=>passes.map(p=>p.indices[offset+k]))});
 }
 for(const passes of groups){
  let n=0;
  while(passes.every(p=>p.indices[n]!=null&&sigs[p.indices[n]]===sigs[passes[0].indices[n]]))n++;
  const breaks=passes.every(s=>s.family==='break')?passes.map(s=>sections[sections.indexOf(s)-1]):[];
  const title=breaks.length>1&&breaks.every(s=>s?.family==='verse')?'Break after '+repeatedTitle(breaks).toLowerCase():
   passes[0].family==='volta body'&&passes.some(s=>s.label==='Bridge')?repeatedTitle(passes).replace('Bridge','instrumental bridge'):repeatedTitle(passes);
  block(title,passes,0,n);
  const tails=new Map();
  for(const p of passes){
   const rest=p.indices.slice(n);if(!rest.length)continue;
   const key=JSON.stringify(rest.map(i=>sigs[i]));if(!tails.has(key))tails.set(key,[]);tails.get(key).push(p);
  }
  for(const ps of tails.values()){
   const ending=sheet.bars[ps[0].indices[n]].cues?.find(t=>/^\d+\.$/.test(t));
   const ordinal=ending&&(['1st','2nd','3rd'][parseInt(ending)-1]||parseInt(ending)+'th');
   block(ending?ordinal+' ending':repeatedTitle(ps)+' · continuation',ps,n,ps[0].indices.length-n,!!ending);
  }
 }
 return {sections,blocks};
}
function markForm(body,time){
 const form=songForms.get(body);if(!form)return;
 if(form.chords){form.chords(time);return;}
 const active=form.items.findLast(item=>item.at<=time),pass=form.starts.findLast(t=>t<=time);
 if(active===form.active&&pass===form.pass&&form.initialized)return;
 form.initialized=true;form.pass=pass;
 form.active?.button.removeAttribute('aria-current');
 active?.button.setAttribute('aria-current','location');form.active=active;
 for(const update of form.bindings||[])update(time);
}
function compactDirections(sheet,stops){
 if(!stops?.some(s=>s.kind))return null;
 const sections=new Map(),words=new Map(),atBar=new Map();
 for(const [i,b] of sheet.bars.entries())for(const [j,[,s,,lo,hi]] of (b.bandText??b.text??[]).entries()){
  if(hi<=lo)continue;
  const anchor={i,key:i+':'+j},section=sections.get(s);
  if(section)section.last=anchor;else sections.set(s,{first:anchor,last:anchor});
 }
 for(const [k,stop] of stops.entries()){
  const start=stop.indices[0],end=stop.indices.at(-1),next=stops[k+1];
  if(!next){atBar.set(end,{label:'Last time: Fine'});break;}
  if(!next.kind)continue;
  const dest=next.indices[0],call={kind:next.kind,to:sheet.bars[dest].number,label:next.label};
  const own=sections.get(sheet.bars[start].sections?.at(-1));
  if(own){words.set(own.last.key,call);continue;}
  // An instrumental passage often ends with the following verse's sung pickup.
  const pickup=sections.get(sheet.bars[dest].sections?.[0])?.first;
  if(pickup&&pickup.i>=start&&pickup.i<=end)words.set(pickup.key,{...call,before:true});
  else atBar.set(end,call);
 }
 return {words,atBar};
}
const partial=(text,at)=>at>0&&at<text.length&&/[\p{L}\p{N}]/u.test(text[at-1])&&/[\p{L}\p{N}]/u.test(text[at]);
function pack(words,width,left,right,fill=false){
 // Leave the remaining words enough room before moving any fragment toward its beat.
 let end=width-right;
 for(let i=words.length-1;i>=0;i--){const w=words[i];w.latest=end-w.ink;end=w.latest-w.gap;}
 let cursor=left;
 return words.map((w,i)=>{
  const ideal=i===0&&left===0?0:i===words.length-1&&(right===0||fill)?width-right-w.ink:i===0&&fill?left:w.fraction*width+left;
  const x=Math.max(cursor+w.gap,Math.min(ideal,w.latest));cursor=x+w.ink;return x;
 });
}
function wrap(layout,quarter,available){
 let used=0,fill=Infinity,lines=0,parent=null;
 for(const b of layout){
  if(b.bar.parentNode!==parent){used=0;parent=b.bar.parentNode;}
  if(used&&(used+b.quarters)*quarter>available)used=0;
  if(!used)lines++;
  used+=b.quarters;fill=Math.min(fill,available/used);
 }
 return {fill:fill>=quarter&&Number.isFinite(fill)?fill:0,lines};
}
function wrapPhrases(layout,quarter,available){
 const groups=new Map();
 for(const b of layout){
  const grid=b.bar.parentNode;if(!grid.dataset.phraseAt)continue;
  if(!groups.has(grid))groups.set(grid,[]);groups.get(grid).push(b);
 }
 for(const [grid,bars] of groups){
  const split=+grid.dataset.phraseAt,tail=bars[split-1].bar;
  const flow=bs=>{
   let lines=1,used=0;
   for(const b of bs){const w=b.quarters*quarter;
    if(used&&used+w>available){lines++;used=0;}used+=w;
   }
   return {lines,used};
  };
  const first=flow(bars.slice(0,split)),second=flow(bars.slice(split));
  // Keep the phrase boundary even on a narrow screen when it costs no additional lines.
  tail.style.marginInlineEnd=first.lines+second.lines===flow(bars).lines?Math.max(0,available-first.used-.1)+'px':'';
 }
}
function verticalLanes(layout){
 // Read the browser's actual flex lines before changing any row heights.
 const lines=[];let line,previous=null,y;
 for(const b of layout){
  const top=b.bar.offsetTop;
  if(!previous||b.bar.parentNode!==previous.bar.parentNode||top!==y){
   line={bars:[],stanzaRows:[],cueHeight:0,chordRows:1,ending:false};lines.push(line);
  }
  line.bars.push(b);
  if(b.exits)line.exitHeight=Math.max(line.exitHeight||0,b.exits.offsetHeight);
  line.chordRows=Math.max(line.chordRows,b.chordRows);
  if(b.ending)line.ending=true;
  if(b.fermata)line.fermata=true;
  for(const lane of b.lanes)line.stanzaRows[lane.rank]=Math.max(line.stanzaRows[lane.rank]||1,lane.rows||1);
  if(b.cueItems?.childElementCount){
   const width=b.cueItems.clientWidth,ends=[],heights=[],placed=[];
   for(const cue of b.cueItems.children){
    const left=Math.max(0,Math.min(width-cue.offsetWidth-2,2+Number(cue.dataset.fraction)*width));
    let lane=ends.findIndex(end=>end+3<=left);if(lane<0)lane=ends.length;
    ends[lane]=left+cue.offsetWidth;heights[lane]=Math.max(heights[lane]||0,cue.offsetHeight+1);
    cue.style.left=left+'px';placed.push([cue,lane]);
   }
   const tops=[0];for(const h of heights)tops.push(tops[tops.length-1]+h);
   for(const [cue,lane] of placed)cue.style.top=tops[lane]+'px';
   line.cueHeight=Math.max(line.cueHeight,tops[tops.length-1]);
  }
  previous=b;y=top;
 }
 for(const row of lines)for(const b of row.bars){
  const bar=b.bar;
  bar.toggleAttribute('data-ending-space',row.ending&&!b.ending);
  bar.toggleAttribute('data-fermata-space',!!row.fermata);
  bar.toggleAttribute('data-instrumental-row',!row.stanzaRows.length);
  bar.style.setProperty('--lead-chord-rows',row.chordRows);
  b.under.style.gridTemplateRows=Array.from(row.stanzaRows,n=>'calc(var(--lead-verse-line) * '+(n||1)+')').join(' ');
  if(row.cueHeight)bar.style.setProperty('--lead-entrance-height',row.cueHeight+'px');
  else bar.style.removeProperty('--lead-entrance-height');
  if(row.exitHeight)bar.style.setProperty('--lead-exit-height',row.exitHeight+'px');
  else bar.style.removeProperty('--lead-exit-height');
 }
}
function fit(body,spacingPercent=100){
 if(body.dataset.format==='chords'){root.MeleteChordLyrics.fit(body);return;}
 const layout=measurements.get(body);
 if(!layout?.length||!body.contains(layout[0].bar)||!body.clientWidth)return;
 const css=getComputedStyle(body),pane=layout[0].bar.parentNode.getBoundingClientRect().width;
 const lyrics=body.dataset.lyrics!=='false',chords=body.dataset.chords!=='false';
 const font=parseFloat(css.getPropertyValue('--lead-lyric-size'))||13,edge=Math.max(2.5,font*.17);
 // A whole bar like “vives, no one sur” must join a word at both edges.
 // Measure it at natural width before asking the browser to justify its spaces.
 const lanes=layout.flatMap(b=>b.lanes),gap=font*.26;
 for(const b of lanes){
  b.line.removeAttribute('data-wrap-lyrics');b.rows=1;
  for(const w of b.words){w.el.style.width='';w.el.style.top='';w.el.style.transform='';}
 }
 let tightMinimum=body.hasAttribute('data-measure-chart')?8:12;
 let limit={layer:'grid'};
 const constrain=(width,layer,measure,printed=measure)=>{
  if(width<=tightMinimum)return;
  tightMinimum=width;limit={layer,measure,printed};
 };
 const scoreScaleFloor=.8,longest=Math.max(...layout.map(b=>b.quarters)),available=pane-.06;
 for(const b of lanes){
  b.left=b.scoreTimed?3:b.joinLeft?0:edge;b.right=b.joinRight?0:edge;
  if(lyrics&&b.words.length){
   let ink=b.left+b.right;
   for(const [i,w] of b.words.entries()){
    w.ink=w.el.getBoundingClientRect().width;w.gap=i&&!w.continuation?gap:0;
    ink+=w.ink+w.gap;
   }
   b.density=ink/b.quarters;
   if(b.scoreTimed)for(const [i,w] of b.words.entries()){
    const next=b.words[i+1],span=((next?.fraction??1)-w.fraction)*b.quarters;
    w.after=next?next.gap:b.left+b.right;w.span=span;
    b.density=Math.max(b.density,(w.ink+w.after)/span);
   }
  }
 }
 // Measure unbreakable ink using the actual lyric styling, including any inline performance cues.
 if(lyrics){
  body.dataset.measureWords='';
  for(const b of lanes){
   let run=0;
   for(const w of b.words){
    w.minInk=Math.min(w.ink,w.el.getBoundingClientRect().width);
    run=(w.continuation?run:0)+w.minInk;
    constrain((run+b.left+b.right)/b.quarters,'lyrics',b.measure,b.printed);
    if(b.scoreTimed)constrain((w.minInk*scoreScaleFloor+w.after)/w.span,'lyrics',b.measure,b.printed);
   }
  }
  delete body.dataset.measureWords;
 }
 if(chords)for(const b of layout)for(const [i,c] of b.chords.entries()){
   const span=(b.chords[i+1]?.fraction??1)-c.fraction;
   for(const symbol of c.symbols){
    const needed=(symbol.el.getBoundingClientRect().width+1)/(span*b.quarters);
    constrain(needed,'chords',symbol.measure,b.measure);
   }
 }
 // Each printed sung bar gets one vote, however many verses it carries. Empty bars don't dilute it.
 const densities=lyrics?layout.filter(b=>b.lanes.length).map(b=>Math.max(...b.lanes.map(l=>l.density))).sort((a,b)=>a-b):[];
 const typical=densities[Math.ceil(densities.length*.8)-1]||0,barCap=available/longest;
 const rounded=n=>Math.ceil((n+.05)*64)/64,floor=rounded(tightMinimum);
 const meters=new Map();for(const b of layout)if(b.bar.dataset.pickup!=='true')meters.set(b.quarters,(meters.get(b.quarters)||0)+1);
 const common=[...meters.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||longest;
 const phoneTarget=densities.length&&pane<=600?(available-.1)/(2*common):Infinity;
 const base=Math.max(floor,Math.min(rounded(typical),phoneTarget)),natural=wrap(layout,base,available);
 const snapped=natural.fill||base;
 const fillWidth=!body.hasAttribute('data-measure-chart')&&css.getPropertyValue('--lead-fill-lines').trim()==='1'&&base*longest<=available;
 const auto=snapped>=base&&(fillWidth||(snapped-base)*longest<=4)?snapped:base;
 const min=Math.min(100,Math.ceil(100*floor/auto-1e-8)),max=Math.max(100,Math.min(300,Math.floor(100*barCap/auto+1e-8)));
 const percent=Math.max(min,Math.min(max,spacingPercent)),ppq=auto*(percent/100);
 body.style.setProperty('--lead-quarter',ppq+'px');
 wrapPhrases(layout,ppq,available);
 const wrapped=[];
 if(lyrics)for(const b of lanes){
  const width=ppq*b.quarters;
  if(b.density>ppq){
   b.line.dataset.wrapLyrics='';wrapped.push(b);
   // Put adjacent syllables in one group. Start a new baseline only between words.
   const rows=[[]];let used=0;
   for(let i=0;i<b.words.length;){
    let j=i+1;while(j<b.words.length&&b.words[j].continuation)j++;
    const group=b.words.slice(i,j),need=group.reduce((s,w)=>s+w.minInk,0);
    if(!b.scoreTimed&&used&&used+group[0].gap+need>width-b.left-b.right){rows.push([]);used=0;}
    used+=need+(used?group[0].gap:0);rows.at(-1).push(...group);i=j;
   }
   for(const row of rows){
    const xs=b.scoreTimed?row.map(w=>b.left+w.fraction*width):
     pack(row.map((w,i)=>({...w,ink:w.minInk,gap:i?w.gap:0})),width,b.left,b.right);
    row.forEach((w,i)=>{
     const room=(i+1<row.length?xs[i+1]-row[i+1].gap:width-b.right)-xs[i];
     const ink=Math.max(w.minInk,Math.min(w.ink,room));
     w.el.style.left=xs[i]+'px';w.el.style.width=ink+'px';w.newRow=i===0;
     if(b.scoreTimed&&ink>room)w.el.style.transform='scaleX('+Math.max(scoreScaleFloor,room/ink)+')';
     w.el.removeAttribute('data-syllable-gap');
    });
   }
   continue;
  }
  const xs=b.scoreTimed?b.words.map(w=>b.left+w.fraction*width):pack(b.words,width,b.left,b.right);
  b.words.forEach((w,i)=>{
   w.el.style.left=xs[i]+'px';
  });
  for(let i=1;i<b.words.length;i++){
   const w=b.words[i],prev=b.words[i-1];
   prev.el.toggleAttribute('data-syllable-gap',w.continuation&&xs[i]-xs[i-1]-prev.ink>=font*.45);
  }
  if(!b.scoreTimed&&b.words.length===1&&b.joinLeft&&b.joinRight){
   const el=b.words[0].el;el.style.left=b.left+'px';el.style.width=(width-b.left-b.right)+'px';
  }
 }
 for(const b of wrapped){
  let row=0,height=0;
  for(const w of b.words){
   // Chord-aligned columns share a baseline; only a genuinely new row advances it.
   if(w.newRow){row+=height;height=0;}
   w.row=row;height=Math.max(height,1,Math.round(w.el.offsetHeight/(font*1.38)));
  }
  b.rows=row+height;
 }
 for(const b of wrapped)for(const w of b.words)if(w.row)w.el.style.top='calc(1px + var(--lead-verse-line) * '+w.row+')';
 verticalLanes(layout);
 return {min,max,percent,auto,ppq,limit};
}
function render(body,sheet,entry,seek,seekSection=seek,compact=false,prose=false,keepLyric=()=>true){
 body.dataset.format=prose?'chords':'grid';
 const counted=body.dataset.for?.startsWith('losing-it/'),C=root.MeleteFullPracticeChart;
 if(prose){
  measurements.delete(body);body.dataset.compact='false';
  const rows=root.MeleteChordLyrics.render(body,sheet,entry,seek,keepLyric,counted);
  songForms.set(body,{chords:root.MeleteFullPracticeChart.chordClock(body)});return rows;
 }
 const doc=body.ownerDocument,frag=doc.createDocumentFragment(),rows=[],layout=[],bindings=[];
 const songbook=sheet.songbook,beatSeek=new Set(songbook?.beatSeek),extraByMeasure=new Map();
 for(const note of songbook?.inserts||[]){
  if(!extraByMeasure.has(note.measure))extraByMeasure.set(note.measure,[]);
  extraByMeasure.get(note.measure).push(note);
 }
 const el=(name,cls,text)=>{const n=doc.createElement(name);n.className=cls;if(text!=null)n.textContent=text;return n;};
 const bindSeek=(b,t)=>{
  b.disabled=!Number.isFinite(t);
  if(b.disabled){delete b.dataset.time;b.onclick=null;}else{b.dataset.time=t;b.onclick=()=>seek(t);}
 };
 const button=(text,cls,t,label)=>{
  const b=el('button',cls,text);b.type='button';b.title=label;b.setAttribute('aria-label',label);bindSeek(b,t);return b;
 };
 function addMusic(box,indices,repeat,printedPasses){
  const bar=sheet.bars[indices[0]],first=bar.pickupAt??0,duration=bar.beats-first;
  const music=el('div','lead-music'),events=new Map(chordChoices(sheet.bars,indices).map(e=>[e.beat,e.choices]));
  const columns=[...new Set([first,bar.beats,...events.keys()])].sort((a,b)=>a-b);
  const lengths=columns.slice(1).map((end,k)=>end-columns[k]),unit=Math.min(...lengths);
  music.style.gridTemplateColumns=lengths.map(n=>'minmax(0,'+(n/unit)+'fr)').join(' ');
  box.chordRows=1;
  const ruler=el('span','lead-beat-ruler');ruler.setAttribute('aria-hidden','true');
  for(let tick=Math.ceil(first);!sheet.measureChart&&tick<bar.beats;tick++){
   const mark=el('i','lead-tick');mark.style.insetInlineStart=(tick-first)/duration*100+'%';ruler.append(mark);
  }
  box.bar.querySelector('.lead-meta').append(ruler);
  for(const k of lengths.keys()){
   const beat=columns[k],slot=el('div','lead-slot');slot.dataset.beat=beat;
   const choices=events.get(beat);
   if(choices){
    const group=el('div','lead-harmony'),symbols=[];box.chordRows=Math.max(box.chordRows,choices.length);
    for(const {raw,passes,singleHit} of choices){
     const chord=el('span','lead-chord');chord.dataset.sheetChord=raw;
     if(passes.length!==indices.length){
      const labels=passes.map(n=>printedPasses[n-1].short??n);
      const badge=el('small','lead-chord-pass',labels.join(',')+':');
      badge.title=(passes.length===1?'Pass ':'Passes ')+labels.join(', ');chord.append(badge);
     }
     const name=el('span','sheet-name',raw);
     if(repeat){
      name.classList.add('sr-only');
      const simile=el('span','lead-simile','\uE500');simile.setAttribute('aria-hidden','true');
      chord.append(el('span','sr-only','Repeat previous measure: '),simile);chord.title='Repeat previous measure';
     }
     const fermata=passes.some(k=>sheet.bars[indices[k-1]].fermata?.includes(beat));
     const heldChange=passes.some(k=>sheet.bars[indices[k-1]].lyricHold?.beat===beat);
     chord.append(root.MeleteFullPracticeChart.markedChord(name,{singleHit,fermata,beat,heldChange}));
     if(fermata)box.fermata=true;
     const source=sheet.bars[indices[passes[0]-1]];
     symbols.push({el:chord,measure:source.printNumber??source.number});group.append(chord);
    }
    slot.append(group);box.chords.push({symbols,fraction:(beat-first)/duration});
   }else if(sheet.measureChart&&!events.size){
    const hold=el('span','lead-sustain','\u2013');hold.title='Let the previous chord ring';slot.append(hold);
   }
   music.append(slot);
  }
  box.bar.append(music);
 }
 let meter=null,den=4,previous=null;
 const overview=el('div','lead-overview'),key=el('span','',sheet.key);key.dataset.sheetKey=sheet.key;key.hidden=true;
 const nav=el('nav','lead-form'),list=el('ol',''),items=[];nav.setAttribute('aria-label','Song form');nav.append(list);
 overview.append(nav,key);frag.append(overview);
 const form=printedForm(sheet,entry,compact),boxes=[],headings=new Map(),entryWords=new Map();
 const directions=compact&&!form.blocks.some(b=>b.exits)?compactDirections(sheet,form.stops):null;
 function showExits(box,exits){
  const lane=el('div','lead-exits');
  for(const {label,to,kind} of exits){
   if(to===null){lane.append(el('strong','lead-finish',label));continue;}
   const cue=el('button','lead-route',label);cue.type='button';cue.dataset.route='section';cue.dataset.formKind=kind;
   cue.dataset.toMeasure=sheet.bars[to].number;
   cue.title=label+'; show measure '+cue.dataset.toMeasure+' without moving playback';
   cue.onclick=()=>{
    const heading=headings.get(to),word=entryWords.get(to);
    (word&&!word.disabled&&word.getClientRects().length?word:heading).focus({preventScroll:true});
    heading.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
   };
   lane.append(cue);
  }
  box.bar.append(lane);box.exits=lane;
 }
 function routeMark(box,index,isJump,signOnly=false){
  const n=sheet.bars[index].printNumber??sheet.bars[index].number;
  const label=(isJump?'Last time: go to coda at measure ':'Repeat from measure ')+n;
  const link=el('button','lead-route',signOnly?'':isJump?'Last time: To':'Repeat');link.type='button';
  link.dataset.route=isJump?'jump':'repeat';link.title=label;link.setAttribute('aria-label',label);
  const glyph=el('span','lead-sign',isJump?'\uE048':'\uE041');glyph.setAttribute('aria-hidden','true');link.append(glyph);
  link.onclick=()=>{const target=boxes[index].bar;target.tabIndex=-1;target.focus({preventScroll:true});
   (headings.get(index)||target).scrollIntoView({block:'start',inline:'nearest'});};
  box.bar.querySelector('.lead-meta').append(link);
 }
 const stage=root.MeleteFullPracticeEntrances,playing=stage?.playingChart(sheet);
 if(playing?.throughout){
  const note=el('p','lead-band-throughout',playing.throughout);note.setAttribute('role','note');frag.append(note);
 }
 for(const [i,bar] of sheet.bars.entries()){
  const first=bar.pickupAt??0,duration=bar.beats-first;
  if(bar.meter)den=Number(bar.meter.split('/')[1]);
  const quarters=duration*4/den;
  const label=bar.pickupAt!=null?'Pickup':String(bar.printNumber??bar.number),m=el('div','lead-bar'),head=el('div','lead-meta');
  const title=bar.liveOnly?'Measure '+label+' (live only; not in the recording)':'Jump to '+(bar.pickupAt!=null?'pickup':'measure '+label);
  const num=button(bar.pickupAt!=null?'PU':label,'lead-number',barSeek(bar),title);
  m.dataset.pickup=String(bar.pickupAt!=null);m.style.setProperty('--bar-quarters',quarters);
  const box={bar:m,measure:bar.printNumber??bar.number,quarters,meter:bar.meter||meter||'4/4',words:[],chords:[],num,title,scoreTimed:Array.isArray(bar.bandLyricTimes)};boxes.push(box);
  m.dataset.measure=bar.number;m.setAttribute('role','group');m.setAttribute('aria-label',bar.pickupAt!=null?'Pickup':'Measure '+label);head.append(num);
  box.meterChanged=i>0&&box.meter!==meter;
  meter=box.meter;
  if(bar.accentHits)m.dataset.accentHits='';
  const cueLane=el('div','lead-entrance-lane');box.cueItems=el('div','lead-entrance-items');
  cueLane.append(box.cueItems);m.append(head,cueLane);
  const lyricLine=el('div','lead-lyrics');box.line=lyricLine;
  if(box.scoreTimed)lyricLine.dataset.scoreTimed='';
  for(const [j,[beat,s,l,from,to]] of (bar.bandText??bar.text??[]).entries()){
   const id=s+':'+l,text=songbook?.lines?.[id]??entry.sections[s].lines[l];
   const detail=lyricDetail(songbook,entry,s,l);
   if(!text.slice(from,to).trim())continue;
   const lineTime=sheet.lineTimes?.[id]??entry.timing.lines[s][l];
   const times=bar.bandLyricTimes??bar.lyricSeekTimes;
   // An explicit null marks a live-only word, even inside a partly recorded bar.
   const t=times?times[j]:from===0&&!beatSeek.has(id)&&Number.isFinite(lineTime)?lineTime:
    bar.start+beat/(bar.referenceBeats??bar.beats)*(bar.end-bar.start);
   const recordedWord=Number.isFinite(t);
   if(recordedWord&&!keepLyric(t))continue;
   const b=button(null,'lead-words',recordedWord?Math.max(0,t-.15):null,
    text+(recordedWord?'; jump to this phrase':'; not sung on this recording'));
   const call=directions?.words.get(i+':'+j);
   if(call){
    b.dataset.nextSection=call.kind;b.dataset.nextMeasure=call.to;b.toggleAttribute('data-cue-before',!!call.before);
    b.title+='; next: '+call.label+' (m'+call.to+')';b.setAttribute('aria-label',b.title);
   }
   b.dataset.beat=beat;
   const continuation=previous?.s===s&&previous.l===l&&previous.to===from&&partial(text,from);
   if(continuation&&previous.box!==box&&previous.index===i-1){
    previous.box.joinRight=box.joinLeft=true;previous.el.dataset.joinRight='';b.dataset.joinLeft='';
   }
   for(const [slice,role] of spans(text,detail,from,to)){
    const part=el('span','lead-word',slice);
    if(root.MeleteFullPracticeChart.roles[role])part.dataset.role=role;
    const hold=bar.lyricHold;
    if(hold?.section===s&&hold.line===l&&hold.start===from&&hold.end===to&&slice===text.slice(from,to))
     root.MeleteFullPracticeChart.markLyricHold(part,hold.extra);
    b.append(part);
   }
   const spaces=(b.textContent.trim().match(/\s+/g)||[]).length;
   lyricLine.append(b);box.words.push({el:b,fraction:(beat-first)/duration,continuation,spaces});
   previous={s,l,to,box,index:i,el:b};
  }
  rows.push({at:bar.bandRest?barSeek(bar):bar.start,number:bar.number,el:m});
 }
 function select(choices,fn){
  const update=time=>fn(choices.findLast(c=>c.pass.at<=time)||choices[0]);
  update(-Infinity);if(choices.length>1)bindings.push(update);
 }
 let endingRow=null,inlineRow=null,previousRow=null,printedMeter=null;
 const verseRanks=new Map();
 for(const block of form.blocks){
  const reuse=!block.coda&&!block.newLine&&((block.attached&&previousRow)||(block.volta&&endingRow)||(block.inline&&inlineRow?.family===block.inline&&inlineRow));
  const opening=boxes[block.columns[0][0]],headingMeter=counted&&!reuse&&block.label?opening.meter:null;
  const grid=reuse?reuse.grid:el('div','lead-bars'),heading=reuse?reuse.heading:C.leadHeading(doc,block.volta?'Endings':block.label,headingMeter,
   opening.meterChanged||printedMeter!=null&&printedMeter!==opening.meter);
  if(block.coda){
   const detail=block.label.replace(/^[\d.,\s\u2013-]+/,'');
   const glyph=el('span','lead-sign','\uE048');glyph.setAttribute('aria-hidden','true');
   heading.classList.add('lead-coda');heading.lastChild.replaceWith(glyph,detail&&detail!=='Coda'?'Coda: '+detail:'Coda');
  }
  if(!reuse){
   grid.dataset.section=block.label||'';
   if(block.label){heading.tabIndex=-1;frag.append(heading);}
   if(compact&&block.kind)heading.dataset.formKind=block.kind;
   const entryLabels=block.passes.map(p=>p.entryLabel).filter(Boolean);
   if(entryLabels.length)heading.append(el('small','lead-entry-key',' · '+entryLabels.join(' / ')));
   frag.append(grid);
  }
  if(block.phraseAt)grid.dataset.phraseAt=block.phraseAt;
  else if(sheet.measureChart&&block.columns.length===16)grid.dataset.phraseAt='8';
  endingRow=block.volta?{grid,heading}:null;
  previousRow={grid,heading};
  inlineRow=block.inline?{grid,heading,family:block.inline}:null;
  if(block.passes.length===1&&block.passes[0].indices.every(i=>sheet.bars[i].bandRest)){
   const indices=block.passes[0].indices,first=sheet.bars[indices[0]],last=sheet.bars[indices.at(-1)];
   const description='Band rest: '+indices.length+' bars, measures '+first.number+' to '+last.number;
   const rest=button(null,'lead-counted-rest',barSeek(first),description);
   rest.dataset.measures=indices.map(i=>sheet.bars[i].number).join(' ');
   const count=el('span','lead-rest-count',indices.length),sign=el('span','lead-rest-sign','\uE4EE');
   count.setAttribute('aria-hidden','true');sign.setAttribute('aria-hidden','true');
   rest.append(count,sign);grid.append(rest);
   for(const i of indices){rows[i].el=rest;headings.set(i,heading);}
   continue;
  }
  const matrixPasses=block.gridPasses??(block.gridSection?[block.gridSection]:block.inline?form.sections.filter(s=>s.family===block.inline):block.passes);
  const endingOnly=matrixPasses.length===1&&/^(?:(?:closing |ending )?tag|outro|ending)\b/i.test(block.label)&&
   !playing?.directions(matrixPasses[0].indices).length;
  const ids=matrixPasses[0]?.indices||[],first=ids[0];
  const showGrid=matrixPasses.length&&playing?.parts.length&&!playing.throughout&&(compact
   ?block.label&&!block.attached&&!block.volta&&!block.tail&&!endingOnly&&(!block.inline||!reuse)&&
     (!block.inheritPlayers||matrixPasses.some(p=>playing.directions(p.indices).length))
   :!first||playing.directions(ids).length||playing.isSkipped(first)!==playing.isSkipped(first-1));
  const passRows=showGrid&&matrixPasses.map((p,k)=>{
   const label=p.display||p.label||block.label,short=p.short||label.match(/ (\d+)$/)?.[1]||({Bridge:'Br',Intro:'In',Outro:'Out'}[label])||(matrixPasses.length===1?'·':String(k+1));
   return {label,short,indices:p.gridIndices||p.indices};
  });
  if(showGrid)grid.before(stage.passGrid(doc,playing,passRows,block.label));
  // A violin solo between two verses is a performance pass, not a lyric row.
  const vocalPasses=block.passes.filter(p=>verseRanks.has(p)||verseRanks.has(p.lyricOwner)||
   /^verse\b/i.test(p.label)||p.indices.some(i=>boxes[i].words.length));
  const inherited=vocalPasses.map((p,k)=>verseRanks.get(p)??p.verseLane??verseRanks.get(p.lyricOwner)??k);
  // A growing tag can visit the same parent chorus twice. Those iterations
  // need separate slots of their own if their lyrics or attacks differ.
  const distinct=new Set(inherited).size===inherited.length;
  vocalPasses.forEach((p,k)=>verseRanks.set(p,distinct?inherited[k]:k));
  block.columns.forEach((indices,col)=>{
   const b=boxes[indices[0]],m=b.bar,under=el('div','lead-underlay'),choices=indices.map((i,k)=>({i,pass:block.passes[k]}));
   const aliases=indices.map(i=>sheet.bars[i].number);
   if(directions)for(const i of indices){
    const call=directions.atBar.get(i);if(!call)continue;
    const note=el('small','lead-section-call',call.kind||call.label);
    if(call.kind){note.dataset.formKind=call.kind;note.title='Next: '+call.label+' (m'+call.to+')';}
    m.querySelector('.lead-meta').append(note);
   }
   const repeat=sheet.measureChart&&col>0&&indices.every(i=>i>0&&writtenChords(sheet.bars[i]).length===1&&
    writtenChords(sheet.bars[i])[0][1]===0&&JSON.stringify(writtenChords(sheet.bars[i]))===JSON.stringify(writtenChords(sheet.bars[i-1])));
   addMusic(b,indices,repeat,block.passes);
   if((col||!headingMeter)&&(b.meterChanged||printedMeter!==b.meter)){
    b.num.after(C.leadMeter(doc,b.meter,b.meterChanged||printedMeter!=null&&printedMeter!==b.meter,counted));
   }
   printedMeter=b.meter;
   if(playing)m.querySelector('.lead-meta').append(stage.barEntrances(doc,playing,choices,!!block.gridPasses?.length));
   const cues=printedCues(sheet.bars,indices,!compact||!col&&block.volta);
   const cueText=[!col&&!block.bracket&&block.direction,!col&&block.firstCue,cues].filter(Boolean).join(' · ');
   if(cueText){
    const cue=el('span','lead-cue',cueText);cue.title=cueText;
    if(!col&&block.direction)cue.dataset.direction='';
    if(sheet.printRoadmap&&indices.length>1&&cues!==printedCues(sheet.bars,indices.slice(0,1)))cue.dataset.byPass='';
    m.querySelector('.lead-meta').append(cue);
   }
   if(block.tag){
    const pass=el('small','lead-variant',block.tag);
    pass.title=block.passes.map(s=>s.display||s.label).join(', ');
    m.querySelector('.lead-meta').append(pass);
   }
   if(col===block.columns.length-1){
    if(block.repeat)routeMark(b,block.repeat.from,false,!!block.jump);
    if(block.jump)routeMark(b,block.jump.to,true);
   }
   if(block.volta&&!block.repeat&&!block.coda&&(!block.direction||block.bracket)){
    b.ending=true;
    const rule=el('div','lead-ending-rule');
    if(!col)rule.append(el('span','lead-volta',block.bracket||block.tag||block.label));
    m.prepend(rule);
   }
   m.dataset.measures=aliases.join(' ');
   if(aliases.length>1)m.dataset.passes=JSON.stringify(choices.map(c=>(c.pass.display||c.pass.label).replace(/^Verse /,'V')));
   b.under=under;b.lanes=[];layout.push(b);
   for(const i of indices){rows[i].el=m;headings.set(i,heading);}
   select(choices,({i})=>{
    const bar=sheet.bars[i];m.dataset.currentMeasure=bar.number;m.toggleAttribute('data-live-only',!!bar.liveOnly);
    b.num.textContent=bar.pickupAt!=null?'PU':String(bar.printNumber??bar.number);b.num.title=boxes[i].title;
    b.num.setAttribute('aria-label',b.num.title);bindSeek(b.num,barSeek(bar));
   });
   const vocal=choices.filter(c=>vocalPasses.includes(c.pass));
   if(!col)for(const {i,pass} of vocal){
    const word=boxes[i].words[0]?.el;if(!pass.entryLabel||!word)continue;
    const mark=el('b','lead-entry-label',pass.entryLabel);mark.dataset.formKind=block.kind;
    word.prepend(mark);word.setAttribute('aria-label',pass.entryLabel+': '+word.title);entryWords.set(i,word);
   }
   // An identical lead-in to the next verse may be silent on the final pass.
   const sounding=vocal.filter(({i})=>boxes[i].words.length);
   const pickupOnly=sounding.length>1&&sounding.length<vocal.length&&sounding.every(({i})=>{
    const b=sheet.bars[i],text=b.bandText??b.text??[];
    return text.length===1&&text[0][0]>0&&text[0][3]===0&&sheet.bars[i+1]?.sections?.includes(text[0][1]);
   });
   const singers=pickupOnly?sounding:vocal;
   const signatures=singers.map(({i})=>boxes[i].words.map(w=>JSON.stringify([
    w.fraction,w.continuation||false,w.el.hasAttribute('data-join-left'),w.el.hasAttribute('data-join-right'),
    w.el.dataset.nextMeasure,
    ...Array.from(w.el.children,s=>[s.textContent,s.dataset.role||''])
   ])));
   // Share an entire response (possibly followed by verse-specific pickups),
   // not incidental opening words in otherwise different lines.
   const shortest=singers.length?Math.min(...signatures.map(s=>s.length)):0;
   const shared=signatures.every(s=>s.slice(0,shortest).every((v,j)=>v===signatures[0][j]))?shortest:0;
   for(const [k,choice] of singers.entries()){
    const source=boxes[choice.i],start=k?shared:0;
    if(start===source.words.length)continue;
    // A separately wrapped, single-pass ending has no sibling verses to align with.
    const lane={...source,printed:b.measure,line:source.line.cloneNode(false),words:source.words.slice(start),
     rank:block.volta&&(block.coda||block.newLine)&&block.passes.length===1?0:verseRanks.get(choice.pass)};
    const passes=!k&&shared?singers:[choice];
    lane.line.style.gridRow=String(1+lane.rank);
    lane.line.title=passes.map(c=>c.pass.display||c.pass.label).join(' / ');
    lane.line.dataset.passes=passes.map(c=>sheet.bars[c.i].number).join(' ');
    lane.words.forEach((w,j)=>{
     const idx=start+j,owners=idx<shared?singers:[choice];
     const targets=owners.map(c=>({...c,t:boxes[c.i].words[idx].el.dataset.time})); // Capture before rebinding shared buttons.
     w.el.dataset.lyricPasses=owners.map(c=>sheet.bars[c.i].number).join(' ');
     const bound=pickupOnly&&idx<shared?vocal.map(c=>targets.find(t=>t.i===c.i)??{...c,silent:true}):targets;
     select(bound,c=>{
      if(c.silent)delete w.el.dataset.performanceMeasure;else w.el.dataset.performanceMeasure=sheet.bars[c.i].number;
      bindSeek(w.el,c.t==null?null:Number(c.t));
     });
     lane.line.append(w.el);
    });
    lane.joinLeft=lane.words[0].el.hasAttribute('data-join-left');lane.joinRight=lane.words.at(-1).el.hasAttribute('data-join-right');
    under.append(lane.line);b.lanes.push(lane);
   }
   if(b.lanes.length>1)select(choices,c=>{
    const n=String(sheet.bars[c.i].number);
    for(const lane of b.lanes)lane.line.classList.toggle('current-stanza',lane.line.dataset.passes.split(' ').includes(n));
   });
   if(!b.lanes.length)under.append(el('div','lead-lyrics'));
   m.append(under);
   if(block.exits&&col===block.columns.length-1)showExits(b,block.exits);
   grid.append(m);
  });
  for(const i of block.columns.flat())for(const note of extraByMeasure.get(sheet.bars[i].number)||[]){
   const insert=el('div','lead-unsynced');insert.setAttribute('role','note');
   insert.append(el('strong','',note.label),...note.lines.map(line=>el('div','',line)));
   frag.append(insert);
  }
 }
 const exit=root.MeleteFullPracticeEntrances?.postlude(doc,sheet.band?.postlude);
 if(exit)frag.append(exit);
 for(const section of form.stops||form.sections){
  if(!section.label)continue;
  const i=section.indices[0],bar=sheet.bars[i],heading=headings.get(i),at=barSeek(bar);
  if(at==null)continue;
  const item=el('li',''),b=button(section.label,'lead-form-step',at,section.label+', measure '+bar.number);
  b.dataset.bandMeasure=bar.number;
  if(compact&&section.kind)b.dataset.formKind=section.kind;
  b.onclick=()=>{
   heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
   seekSection(at);
  };
  item.append(b);list.append(item);items.push({at,button:b});
 }
 if(sheet.introCue){
  const {label,start}=sheet.introCue,step=button(label,'lead-form-step',start,label);
  step.onclick=()=>seekSection(start);
  const item=el('li','');item.append(step);list.prepend(item);
  items.unshift({at:start,button:step});rows.unshift({at:start,number:null,el:step});
 }
 body.dataset.key=sheet.key;body.dataset.quality=sheet.status;body.dataset.compact=String(compact);
 body.toggleAttribute('data-measure-chart',!!sheet.measureChart);
 body.toggleAttribute('data-roadmap',compact&&!!sheet.printRoadmap);
 const starts=[...new Set(form.blocks.flatMap(b=>b.passes.length>1?b.passes.map(p=>p.at):[]))].sort((a,b)=>a-b);
 nav.hidden=items.length===0;songForms.set(body,{items,bindings,starts});
 body.replaceChildren(frag);body.scrollTop=0;body.scrollLeft=0;
 if(rows.length)measurements.set(body,layout);else measurements.delete(body);
 return rows.filter(row=>Number.isFinite(row.at));
}
const api={matches,textId,spans,lyricDetail,render,fit,pack,markForm,printedForm,printedCues,chordChoices,displaySheet,compactDirections};
root.MeleteFullPracticeLead=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* One paragraph per slide; the same markup is used for the reader and rich copy. */
(function(root){
'use strict';
const audience={mixed:'Sing along on bold lines',all:'Sing along throughout',solo:'Solo throughout',choir:'Choir only',reference:'Section cues'};
const escape=text=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const md=text=>text.replace(/[\\*_`<>\[\]]/g,'\\$&');
function visualLines(slide){
 const lines=[];
 for(const row of slide){
  if(!row[4]?.inline||row[4].beat===1.5||!lines.length)lines.push([]);
  lines.at(-1).push(row);
 }
 return lines;
}
// Written breaks and audience emphasis, independent of screen wrapping and rehearsal overlays.
function slideLines(slide){
 return visualLines(slide).flatMap(group=>{
  const lines=[[]];
  for(const [text,,join] of group){
   text.split('\n').forEach((piece,i)=>{
    if(i)lines.push([]);
    const runs=lines.at(-1);
    if(runs.length&&runs.at(-1)[1]===!!join)runs.at(-1)[0]+=' '+piece;
    else runs.push([piece,!!join]);
   });
  }
  return lines;
 });
}
function slideText(slide,format){
 const br=format==='html'?'<br>':format==='md'?'  \n':'\n';
 return slideLines(slide).map(runs=>runs.map(([text,join])=>{
  if(format==='html')return join?'<strong>'+escape(text)+'</strong>':escape(text);
  if(format==='md')return join?'**'+md(text)+'**':md(text);
  return text;
 }).join(' ')).join(br);
}
function songText(edition,format){
 if(edition.externalLyrics)return format==='md'?'[Official lyrics]('+edition.externalLyrics+')':edition.externalLyrics;
 return edition.slides.map(s=>format==='html'?'<p>'+slideText(s,format)+'</p>':slideText(s,format)).join('\n\n');
}
function editionFor(song,ref){
 if(!song)return null;
 const master=song.editions[song.default],clock=song.editions[ref];
 if(!master||!clock)return null;
 if(!clock.times)return clock;
 let i=0;
 const slides=master.slides.map(slide=>slide.map(([text,,...flags])=>[text,clock.times[i++],...flags]));
 if(i!==clock.times.length)throw Error('Lyric clock does not match the concert script');
 return {...master,...clock,slides};
}
function hasRoles(edition){return !!edition?.slides.some(slide=>slide.some(row=>row[3]?.length));}
const beatHint=beat=>beat==='1.5'?'Anticipate: enter on the & of 1':beat==='2'?'Enter on beat 2':'';
function displayHarmony(body,on){
 body.dataset.harmony=String(on);
 for(const line of body.querySelectorAll('.singer-line[data-singing],.singer-line[data-entry-beat],.singer-rhythm')){
  const rhythm=beatHint(line.dataset.entryBeat),description=[rhythm,on&&line.dataset.singing,line.dataset.clapCounts].filter(Boolean).join('; ');
  if(description)line.setAttribute('aria-description',description);else line.removeAttribute('aria-description');
  for(const span of line.querySelectorAll('.singer-voice')){
   const title=[rhythm,on&&root.MeleteFullPracticeChart.roles[span.dataset.role]].filter(Boolean).join('; ');
   if(title)span.title=title;else span.removeAttribute('title');
  }
 }
}
function setMarkdown(book){
 return book.songs.map(s=>{
  const e=s.editions[s.default];
  return '# '+s.title+'\n<!-- '+audience[e.mode]+'. -->\n\n'+songText(e,'md');
 }).join('\n\n')+'\n';
}
function render(body,edition,seek,clockMatches,guideAt){
 const doc=body.ownerDocument,fragment=doc.createDocumentFragment(),rows=[];
 function recordingCues(lyricsVisible){
  const parent=lyricsVisible?doc.createElement('details'):fragment;
  if(lyricsVisible){const summary=doc.createElement('summary');summary.textContent='Recording sections';
   parent.className='singer-sections';parent.append(summary);}
  const link=doc.createElement('a');link.href=edition.sourceLyrics||edition.externalLyrics;link.textContent='Official lyrics';
  link.target='_blank';link.rel='noopener noreferrer';parent.append(link);
  if(edition.vocalEntrances?.length&&clockMatches){
   const details=doc.createElement('details'),summary=doc.createElement('summary'),list=doc.createElement('ol');
   details.className='singer-entrances';summary.textContent='Vocal entrances';details.append(summary,list);
   for(const c of edition.vocalEntrances){
    const li=doc.createElement('li'),b=doc.createElement('button');b.type='button';b.dataset.time=c.time;
    b.textContent=Math.floor(c.time/60)+':'+(c.time%60).toFixed(2).padStart(5,'0')+' · m'+c.measure+' beat '+Number(c.beat.toFixed(2))+' · '+c.meter;
    b.title='Recording chord: '+c.chord;b.onclick=()=>seek(c.time,true);li.append(b);list.append(li);
   }
   fragment.append(details);
  }
  for(const [title,t] of edition.sections){
   const p=doc.createElement('p'),b=doc.createElement('button');b.type='button';b.className='singer-line';
   b.textContent=Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'  '+title;
   b.disabled=!clockMatches;
   if(clockMatches){b.dataset.time=t;b.onclick=()=>seek(t);if(!lyricsVisible)rows.push({at:t,el:b});}
   p.append(b);parent.append(p);
  }
  if(lyricsVisible)fragment.append(parent);
 }
 if(edition.externalLyrics){
  recordingCues(false);
  body.replaceChildren(fragment);body.scrollTop=0;return rows;
 }
 if(clockMatches)for(const at of [0,...edition.gaps])rows.push({at,el:null});
 const columns=doc.createElement('div');columns.className='singer-columns';
 function rhythmTrack(rhythm,words){
  const track=doc.createElement('span');track.className='singer-rhythm-track';
  const starts=rhythm.words||[],ends=[...starts.slice(1),rhythm.voiceEnd];
  let start=0;
  for(const [j,[length,hits]] of rhythm.bars.entries()){
   if(!words.length&&j===1)track.append(doc.createElement('br'));
   const bar=doc.createElement('span'),marks=doc.createElement('span');
   bar.className='singer-rhythm-bar';bar.style.setProperty('--eighths',length);
   marks.className='singer-rhythm-marks';marks.setAttribute('aria-hidden','true');bar.append(marks);
   const pos=t=>100*t/length+'%';
   const under=doc.createElement('span');under.className='singer-rhythm-words';
   for(const [i,word] of words.entries()){
    const t=starts[i]-start,from=Math.max(0,t),to=Math.min(length,ends[i]-start);
    if(to>from){
     const hold=doc.createElement('span');hold.className='singer-sustain';
     hold.style.left=pos(from);hold.style.width=pos(to-from);marks.append(hold);
    }
    if(t<0||t>=length)continue;
    const slot=doc.createElement('span');slot.className='singer-rhythm-slot';slot.style.left=pos(t);
    slot.dataset.eighth=starts[i];
    if(hits.includes(t))slot.dataset.onClap='';
    slot.append(word);under.append(slot,' ');
   }
   for(const t of hits){
    const x=doc.createElement('i');x.className='singer-clap';x.style.left=pos(t);marks.append(x);
   }
   if(under.childElementCount)bar.append(under);
   track.append(bar);start+=length;
  }
  return track;
 }
 for(const slide of edition.slides){
  const p=doc.createElement('p');p.className='singer-slide';p.dataset.slideBreak='before';
  function segment([text,at,join,ranges=[],entry],instrumental=false){
   if(text===edition.endingLine&&Number.isFinite(guideAt))at=guideAt;
   const line=doc.createElement('span');line.className='singer-line';
   if(entry?.beat){line.dataset.entryBeat=entry.beat;line.title=beatHint(line.dataset.entryBeat);}
   let mark=entry?.beat===1.5;
   const append=(target,piece)=>piece.split('\n').forEach((t,j)=>{
    if(j)target.append(doc.createElement('br'));
    const first=mark&&t.match(/^\S+/);
    if(first){
     const word=doc.createElement('span');word.className='singer-early-word';word.textContent=first[0];
     target.append(word);t=t.slice(first[0].length);mark=false;
    }
    if(t)target.append(t);
   });
   function ink(target,a,b){
    function write(parent,lo,hi){
     const hold=entry?.hold;
     if(!hold||hold[0]<lo||hold[1]>hi){append(parent,text.slice(lo,hi));return;}
     append(parent,text.slice(lo,hold[0]));
     const held=doc.createElement('span');append(held,text.slice(hold[0],hold[1]));
     root.MeleteFullPracticeChart.markLyricHold(held,hold[2]);parent.append(held);
     append(parent,text.slice(hold[1],hi));
    }
    let pos=a;
    for(const [from,to,role] of ranges){
     const lo=Math.max(a,from),hi=Math.min(b,to);if(lo>=hi)continue;
     write(target,pos,lo);
     const span=doc.createElement('span');span.className='singer-voice';span.dataset.role=role;
     write(span,lo,hi);target.append(span);pos=hi;
    }
    write(target,pos,b);
   }
   const cues=ranges.map(([from,to,role])=>{
    const name=root.MeleteFullPracticeChart.roles[role];
    return from===0&&to===text.length?name:name+': '+text.slice(from,to).trim().replace(/\s+/g,' ');
   });
   if(entry?.claps){
    line.classList.add('singer-rhythm');if(instrumental)line.dataset.clapExit='';
    line.setAttribute('aria-label',instrumental?'Turnaround handclaps':text);
    const clap=entry.claps;
    const counts=clap.bars.map(([,hits])=>hits.map(t=>t+1).join(', ')).join('; ');
    line.dataset.clapCounts='Claps by bar, counting eighths from one: '+counts+'.';
    const words=Array.from(text.matchAll(/\S+/g),m=>{
     const w=doc.createElement(join?'strong':'span');ink(w,m.index,m.index+m[0].length);return w;
    });
    if(clap.voiceEnd!=null){
     const spans=clap.words.map((t,i)=>words[i].textContent+' '+((clap.words[i+1]??clap.voiceEnd)-t)).join('; ');
     line.dataset.clapCounts+=' Sung lengths in eighths: '+spans+'.';
    }
    line.style.setProperty('--system-eighths',clap.bars.reduce((sum,[n])=>sum+n,0));
    line.append(rhythmTrack(clap,words));
   }else{
    const target=join?doc.createElement('strong'):line;ink(target,0,text.length);if(join)line.append(target);
   }
   if(cues.length)line.dataset.singing=cues.join('; ');
   if(clockMatches&&Number.isFinite(at)){
    line.tabIndex=0;line.setAttribute('role','button');line.dataset.time=at;
    line.title=[line.title,'Jump to this line'].filter(Boolean).join('. ');
    line.onclick=()=>{if(doc.getSelection()?.isCollapsed!==false)seek(at,instrumental);};
    line.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();seek(at,instrumental);}};
    rows.push({at,el:line});
   }
   return line;
  }
  visualLines(slide).forEach((group,i)=>{
   if(i)p.append(doc.createElement('br'));
   if(group[0][4]?.before){
    const cue=doc.createElement('span');cue.className='singer-stage-cue';cue.setAttribute('role','note');
    cue.textContent=group[0][4].before;p.append(cue,doc.createElement('br'));
   }
   if(group.length===1){
    const sung=segment(group[0]),exit=group[0][4]?.clapExit;
    if(!exit){p.append(sung);return;}
    // The first turnaround bar completes the last sung system. Keep the turnaround a separate seek target.
    const ending=doc.createElement('span');ending.className='singer-rhythm-ending';
    ending.style.setProperty('--system-eighths',Math.max(
     Number(sung.style.getPropertyValue('--system-eighths'))+exit.bars[0][0],exit.bars.slice(1).reduce((sum,[n])=>sum+n,0)));
    ending.append(sung,segment(['',exit.start,0,[],{claps:exit}],true));p.append(ending);
    return;
   }
   const phrase=doc.createElement('span');phrase.className='singer-phrase';
   group.forEach((row,j)=>{if(j)phrase.append(' ');phrase.append(segment(row));});
   p.append(phrase);
  });
  columns.append(p);
 }
 if(edition.endingNote&&columns.lastElementChild){
  const note=doc.createElement('small');note.className='singer-ending-note';
  note.setAttribute('role','note');note.textContent=edition.endingNote;columns.lastElementChild.append(note);
 }
 fragment.append(columns);
 if(edition.sourceLyrics)recordingCues(true);
 body.replaceChildren(fragment);body.scrollTop=0;
 return rows.sort((a,b)=>a.at-b.at);
}
async function copyLyrics(edition,doc){
 const html=songText(edition,'html'),plain=songText(edition,'plain'),win=doc.defaultView;
 if(win.ClipboardItem&&win.navigator.clipboard?.write){
  try{
   await win.navigator.clipboard.write([new win.ClipboardItem({
    'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})
   })]);return true;
  }catch{/* Sandboxed or older browsers may only support the synchronous copy event. */}
 }
 let wrote=false;
 const handler=e=>{if(e.clipboardData){e.preventDefault();e.clipboardData.setData('text/html',html);e.clipboardData.setData('text/plain',plain);wrote=true;}};
 doc.addEventListener('copy',handler);
 try{return doc.execCommand('copy')&&wrote;}finally{doc.removeEventListener('copy',handler);}
}
const api={audience,songText,slideLines,editionFor,hasRoles,displayHarmony,setMarkdown,render,copyLyrics};
root.MeleteFullPracticeSinger=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* Shared band directions and a separate, recording-bound personal annotation layer. */
(function(root){
'use strict';
const names={bass:'Bass',drums:'Drums',piano:'Piano',guitar:'Guitar','guitar-diego':'Diego on guitar','guitar-mark':'Mark on guitar',violin:'Violin'};
const columns=['guitar-diego','violin','piano','guitar-mark','bass','drums'];
function instrumentIcon(doc,part){
 const i=doc.createElement('span');i.className='entrance-icon';i.setAttribute('aria-hidden','true');i.dataset.part=part;
 const path='vendor/entrance-icons/'+(part.startsWith('guitar-')?'guitar':part)+'.svg';
 i.style.setProperty('--entrance-art','url("'+(globalThis.SolsticeBook?.url(path)??path)+'")');return i;
}
// Resolve each performed pass before folding. A playing direction is not necessarily
// a new entrance; an explicit off can also hand a player to a different instrument.
function playingChart(sheet){
 const plan=sheet.band;if(!plan)return null;
 const used=new Set([...(plan.initial||[]),...plan.prelude.flatMap(c=>c.parts),...plan.cues.flatMap(c=>[...c.parts,...(c.off||[])])]);
 const parts=columns.filter(p=>used.has(p)),bounds=[],byMeasure=new Map(),omissions=new Set(sheet.songbook?.skipSections);
 let at=0,den=4,skip=false;
 for(const b of sheet.bars){
  if(b.meter)den=+b.meter.split('/')[1];
  if(b.sections?.length||b.label)skip=!!b.sections?.length&&b.sections.every(i=>omissions.has(i));
  const start=at,first=b.pickupAt??0,unit=4/den;at+=(b.beats-first)*unit;
  const bar={start,end:at,first,unit,skip,directions:[],entrances:[]};bounds.push(bar);byMeasure.set(b.number,bar);
 }
 const initial=new Set(plan.initial),changes=new Map(parts.map(p=>[p,[]]));
 for(const c of plan.cues){
  const b=byMeasure.get(c.measure),t=b.start+(c.beat-1-b.first)*b.unit;
  b.directions.push(c);
  for(const p of new Set([...c.parts,...(c.off||[])])){
   const list=changes.get(p),on=!c.off?.includes(p);
   if(on!==(list.at(-1)?.on??initial.has(p))){
    list.push({t,on,measure:c.measure,beat:c.beat});
    if(on)b.entrances.push({part:p,measure:c.measure,beat:c.beat,text:c.text});
   }
  }
 }
 function pass(indices){
  const start=bounds[indices[0]].start,end=bounds[indices.at(-1)].end;
  if(indices.every(i=>bounds[i].skip))return parts.map(part=>({part,state:'out',spans:[],detail:'Skip this section live'}));
  return parts.map(p=>{
   const list=changes.get(p),inside=list.filter(e=>e.t>start&&e.t<end);
   let on=list.findLast(e=>e.t<=start)?.on??initial.has(p),from=start;const spans=[];
   for(const e of inside){if(on)spans.push([(from-start)/(end-start),(e.t-start)/(end-start)]);from=e.t;on=e.on;}
   if(on)spans.push([(from-start)/(end-start),1]);
   const state=!spans.length?'out':inside.length?'partial':'in';
   const detail=state==='partial'?[(spans[0][0]===0?'Play from the start':'Start out'),...inside.map(e=>(e.on?'in':'out')+' at m'+e.measure+' beat '+e.beat)].join('; '):state==='in'?'Play throughout':'Stay out';
   return {part:p,state,spans,detail};
  });
 }
 // A handoff can matter even when everyone keeps playing. Only replace the
 // tables if the opening full-band direction is all the reader would lose.
 const opening=plan.cues[0],steady=parts.length>1&&bounds.length>0&&!bounds.some(b=>b.skip)
  &&parts.every(p=>initial.has(p)&&!changes.get(p).length);
 const throughout=steady&&(!opening||(plan.cues.length===1&&opening.measure===sheet.bars[0].number
  &&opening.beat===bounds[0].first+1&&parts.every(p=>opening.parts.includes(p))))
  ?opening?.text||'Full band throughout.':null;
 return {parts,pass,throughout,isSkipped:i=>bounds[i].skip,entrances:i=>bounds[i].skip?[]:bounds[i].entrances,
  directions:indices=>indices.flatMap(i=>bounds[i].skip?[]:bounds[i].directions)};
}
function barEntrances(doc,chart,choices,groupPhrases=false){
 const frag=doc.createDocumentFragment();
 const visits=choices.map(({i,pass})=>({pass,entries:chart.entrances(i)}));
 const signature=entries=>JSON.stringify(entries.map(({part,beat,text})=>[part,beat,text]));
 for(const visit of visits){
  const {pass,entries}=visit;if(!entries.length)continue;
  const peers=groupPhrases&&pass.short?visits.filter(v=>v.pass.short===pass.short):[];
  const shared=peers.length>1&&peers.every(v=>signature(v.entries)===signature(entries));
  if(shared&&visit!==peers[0])continue;
  const lane=doc.createElement('span');lane.className='lead-band-in';lane.dataset.measure=entries[0].measure;
  if(shared)lane.dataset.measures=peers.map(v=>v.entries[0].measure).join(' ');
  const label=pass.display||pass.label||'',tag=shared?pass.short:label.replace(/^Verse (\d+)$/i,'V$1').replace(/^Chorus (\d+)$/i,'Ch$1').replace(/^Bridge$/i,'Br');
  if(choices.length>1){const s=doc.createElement('small');s.textContent=tag;lane.append(s);}
  for(const [j,e] of entries.entries()){
   const where=shared?peers.map(v=>'m'+v.entries[j].measure).join(', '):'m'+e.measure;
   const name=names[e.part]+' in, '+where+' beat '+e.beat+(label?' ('+(shared?tag:label)+')':'')+': '+e.text;
   const mark=doc.createElement('span');mark.className='lead-band-entry';mark.dataset.beat=e.beat;
   mark.setAttribute('role','img');mark.setAttribute('aria-label',name);mark.title=name;
   mark.append(instrumentIcon(doc,e.part));if(e.beat!==1)mark.append(doc.createTextNode(String(e.beat)));lane.append(mark);
  }
  frag.append(lane);
 }
 return frag;
}
function passGrid(doc,chart,rows,title){
 const element=(tag,cls,text)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 const table=element('table','lead-pass-grid');table.setAttribute('aria-label',title+' instrumentation');
 const header=table.createTHead().insertRow();header.append(element('th'));
 for(const p of chart.parts){const th=element('th');th.scope='col';th.title=names[p];th.setAttribute('aria-label',names[p]);th.append(instrumentIcon(doc,p));header.append(th);}
 const tbody=table.createTBody();
 const states=rows.map(r=>chart.pass(r.indices));
 const ongoing=cell=>cell?.state==='partial'&&cell.spans.length===1&&cell.spans[0][0]>0&&cell.spans[0][1]===1;
 const adjacent=k=>k>=0&&k+1<rows.length&&rows[k].indices.at(-1)+1===rows[k+1].indices[0];
 for(const [ri,{label,short,indices}] of rows.entries()){
  const tr=tbody.insertRow(),th=element('th'),b=element('button','lead-pass-label',short);th.scope='row';
  b.type='button';b.title=label+' instrumentation';b.setAttribute('aria-label',b.title);b.setAttribute('aria-haspopup','dialog');th.append(b);tr.append(th);
  const cells=states[ri];
  for(const [pi,c] of cells.entries()){const td=tr.insertCell();td.dataset.part=c.part;td.dataset.state=c.state;
   td.title=names[c.part]+': '+c.detail;td.setAttribute('aria-label',td.title);
   if(c.state==='out')continue;
   // Between consecutive passes, one check above the next row means “already in”.
   if(ongoing(c)&&adjacent(ri)&&states[ri+1]?.[pi].state==='in')continue;
   const check=element('span','lead-check','✓'),prev=states[ri-1]?.[pi];
   if(ongoing(prev)&&adjacent(ri-1)&&c.state==='in'){
    check.style.setProperty('--jog',String(Math.max(-.70,Math.min(-.22,prev.spans[0][0]-1))));
    check.title=names[c.part]+': '+rows[ri-1].label+': '+prev.detail;
    check.onclick=e=>{e.stopPropagation();tbody.rows[ri-1].querySelector('button').click();};
   }else if(c.state==='partial'){
    check.style.setProperty('--jog',String((c.spans[0][0]||-.5)*.35));
    check.title=td.title;
   }
   td.append(check);
  }
  tr.onclick=e=>{
   e.stopPropagation();
   const dialog=element('dialog','lead-pass-detail'),h=element('h3','',label),close=element('button','','×'),dl=element('dl');
   dialog.setAttribute('aria-label',label+' instrumentation');close.type='button';close.setAttribute('aria-label','Close');close.onclick=()=>dialog.close();
   for(const c of cells)dl.append(element('dt','',names[c.part]),element('dd','',c.detail));
   dialog.append(h,close,dl);
   const cues=chart.directions(indices);
   if(cues.length){
    const list=element('ol','lead-pass-cues');list.setAttribute('aria-label','Playing directions');
    for(const c of cues){
     const li=element('li');li.dataset.measure=c.measure;li.dataset.beat=c.beat;
     li.append(element('b','','m'+c.measure+' beat '+c.beat),element('span','',c.parts.map(p=>names[p]).join(' + ')+': '+c.text));
     list.append(li);
    }
    dialog.append(list);
   }
   (table.closest('dialog[open]')||doc.body).append(dialog);
   dialog.onclose=()=>{dialog.remove();b.focus({preventScroll:true});};dialog.showModal();
  };
 }
 return table;
}
function prelude(doc,phases){
 if(!phases?.length)return null;
 const list=doc.createElement('ol');list.className='lead-prelude';list.setAttribute('aria-label','Before the written music');
 for(const row of phases){
  const li=doc.createElement('li'),details=doc.createElement('details'),summary=doc.createElement('summary'),phase=doc.createElement('strong');
  phase.textContent=row.phase;summary.append(phase);summary.title=row.text;details.append(summary,doc.createTextNode(row.text));li.append(details);list.append(li);
 }
 return list;
}
function postlude(doc,cue){
 if(!cue)return null;
 const group=doc.createElement('aside'),heading=doc.createElement('h3'),text=doc.createElement('div');
 group.className='lead-postlude';heading.className='lead-section';heading.textContent=cue.label;
 text.textContent=cue.text;group.append(heading,text);return group;
}
function bind({body,position,fit}){
 const doc=body.ownerDocument,$=id=>doc.getElementById(id),dialog=$('entranceEditor'),button=$('leadAnnotate');
 const measure=$('entranceMeasure'),beat=$('entranceBeat'),choices=$('entranceChoices'),status=$('entranceStatus');
 let sheet,key,storeKey,bars=new Map(),cues=new Map(),selected=null;
 const first=b=>b.pickupAt??0;
 const valid=(bar,n)=>Number.isFinite(n)&&n>=first(bar)&&n<bar.beats&&(n===first(bar)||Number.isInteger(2*n));
 const address=(m,b)=>m+':'+b,order=Object.keys(names);
 const icon=part=>instrumentIcon(doc,part);
 function printed(m){
  const cell=body.querySelector('.lead-bar[data-measures~="'+m+'"]');
  const index=cell.dataset.measures.split(' ').indexOf(String(m));
  return {lane:cell.querySelector('.lead-entrance-items'),pass:cell.dataset.passes?JSON.parse(cell.dataset.passes)[index]:''};
 }
 function bandPlan(plan){
  if(!plan)return;
  const group=doc.createDocumentFragment(),roster=doc.createElement('dl');
  roster.className='lead-players';roster.setAttribute('aria-label','Band assignments');
  for(const [name,role] of plan.players){
   if((name==='Buck'&&role==='Bass')||(name==='Zach'&&role==='Drums'))continue;
   const pair=doc.createElement('div'),who=doc.createElement('dt'),what=doc.createElement('dd');
   who.textContent=name;what.textContent=role;
   pair.append(who,what);roster.append(pair);
  }
  group.append(roster);
  const list=prelude(doc,plan.prelude);if(list)group.append(list);
  body.querySelector('.lead-overview').after(group);
 }
 function items(){
  return [...cues.values()].sort((a,b)=>a.measure-b.measure||a.beat-b.beat);
 }
 function file(){return {version:1,recording:key,sourceVersion:sheet.sourceVersion,cues:items()};}
 function read(data){
  if(data?.version!==1||data.recording!==key||data.sourceVersion!==sheet.sourceVersion||!Array.isArray(data.cues))
   throw Error('Cues do not match this recording.');
  const found=new Map();
  for(const row of data.cues){
   const bar=bars.get(row?.measure);
   if(!bar||!Number.isFinite(row.beat)||!valid(bar,row.beat-1)||!Array.isArray(row.parts)||!row.parts.length||!row.parts.every(p=>order.includes(p)))
    throw Error('Invalid measure, beat or instrument.');
   found.set(address(row.measure,row.beat),{measure:row.measure,beat:row.beat,parts:order.filter(p=>row.parts.includes(p))});
  }
  return found;
 }
 function save(){
  try{localStorage.setItem(storeKey,JSON.stringify(file()));status.value='';}
  catch{status.value='Not saved on this device. Download your cues.';}
 }
 function paint(){
  for(const el of body.querySelectorAll('.lead-entrance'))el.remove();
  for(const row of items()){
   const {lane:el,pass}=printed(row.measure);
   const b=doc.createElement('button'),label=row.parts.map(p=>names[p]).join(' + ')+' in';
   const bar=bars.get(row.measure),start=first(bar);
   b.type='button';b.className='lead-entrance';b.dataset.beat=row.beat-1;b.dataset.fraction=(row.beat-1-start)/(bar.beats-start);
   b.title=label+', m'+(bar.printNumber??row.measure)+' beat '+row.beat;b.setAttribute('aria-label',b.title);
   if(pass)b.append(doc.createTextNode(pass+' · '));
   if(row.beat!==first(bars.get(row.measure))+1)b.append(doc.createTextNode(row.beat+' '));
   const pen=button.querySelector('svg')?.cloneNode(true);
   if(pen){pen.removeAttribute('id');pen.setAttribute('aria-hidden','true');b.append(pen);}else b.append('✎');
   b.onclick=e=>{e.stopPropagation();selected=[row.measure,row.beat-1];open();};el.append(b);
  }
  fit();
 }
 function fields(){
  const bar=bars.get(selected[0]);measure.value=bar.number;
  const offsets=[first(bar)];for(let n=(Math.floor(first(bar)*2)+1)/2;n<bar.beats;n+=.5)offsets.push(n);
  beat.replaceChildren(...offsets.map(n=>new Option(String(n+1),String(n+1))));beat.value=String(selected[1]+1);
  const row=cues.get(address(bar.number,selected[1]+1));
  for(const b of choices.children)b.setAttribute('aria-pressed',String(!!row?.parts.includes(b.dataset.part)));
  $('entranceExport').disabled=!cues.size;
 }
 function open(){
  if(!sheet)return;
  if(!selected){const t=position(),bar=sheet.bars.find(b=>b.start<=t&&t<b.end)||sheet.bars[0];selected=[bar.number,first(bar)];}
  fields();(doc.fullscreenElement||button.closest('dialog[open]')||doc.body).append(dialog);
  if(!dialog.open)dialog.showModal();measure.focus({preventScroll:true});
 }
 button.onclick=open;measure.onchange=()=>{const b=bars.get(Number(measure.value));selected=[b.number,first(b)];fields();};
 beat.onchange=()=>{selected[1]=Number(beat.value)-1;fields();};
 for(const part of order){
  const b=doc.createElement('button');b.type='button';b.dataset.part=part;b.append(icon(part),doc.createTextNode(names[part]));
  b.onclick=()=>{
   const [m,t]=selected,id=address(m,t+1),parts=new Set(cues.get(id)?.parts);
   if(parts.has(part))parts.delete(part);else parts.add(part);
   if(parts.size)cues.set(id,{measure:m,beat:t+1,parts:order.filter(p=>parts.has(p))});else cues.delete(id);
   save();paint();fields();
  };choices.append(b);
 }
 body.addEventListener('click',e=>{
  const el=e.target.closest('.lead-bar');if(!el||!sheet||e.target.closest('.lead-entrance,.lead-pass-grid'))return;
  const bar=bars.get(Number(e.target.closest('[data-performance-measure]')?.dataset.performanceMeasure||el.dataset.currentMeasure)),r=el.getBoundingClientRect(),start=first(bar);
  const anchor=e.target.closest('.lead-words,.lead-chord,.lead-number');
  const exact=anchor?.closest('[data-beat]')?.dataset.beat;
  const raw=exact!=null?Number(exact):anchor||!e.detail?start:start+(bar.beats-start)*(e.clientX-r.left)/r.width;
  selected=[bar.number,Math.min(Math.ceil(bar.beats*2)/2-.5,Math.max(start,Math.round(raw*2)/2))];
 });
 $('entranceClose').onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>e.stopPropagation());
 dialog.addEventListener('close',()=>{doc.body.append(dialog);});
 $('entranceExport').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(file(),null,2)],{type:'application/json'})),a=doc.createElement('a');
  a.href=url;a.download=key.replaceAll('/','-')+'-entrances.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 };
 const input=$('entranceFile');$('entranceImport').onclick=()=>input.click();
 input.onchange=async()=>{
  const f=input.files[0],edition=storeKey;input.value='';if(!f)return;
  try{
   if(f.size>512*1024)throw Error('Cue file is too large.');
   const json=JSON.parse(await f.text());if(edition!==storeKey)return;
   const incoming=read(json);
   for(const [id,row] of incoming){const old=cues.get(id);cues.set(id,{...row,parts:order.filter(p=>row.parts.includes(p)||old?.parts.includes(p))});}
   save();paint();fields();
  }catch(err){status.value=err instanceof SyntaxError?'Invalid cue file.':err.message;}
 };
 function clear(){
  if(dialog.open)dialog.close();sheet=null;key=storeKey=null;bars.clear();cues.clear();selected=null;
  button.disabled=true;status.value='';
 }
 function redraw(){bandPlan(sheet.band);if(cues.size)paint();}
 return {clear,redraw,mount(data,recording){
  clear();if(!data.bars?.length)return;
  sheet=data;key=recording;storeKey='melete.band.entrances.v1:'+key+':'+sheet.sourceVersion;
  bars=new Map(sheet.bars.map(b=>[b.number,b]));measure.replaceChildren(...sheet.bars.map(b=>new Option(String(b.printNumber??b.number),String(b.number))));
  try{const s=localStorage.getItem(storeKey);if(s)cues=read(JSON.parse(s));}catch{status.value='Could not read the saved cues.';}
  redraw();button.disabled=false;
 }};
}
const api={bind,playingChart,passGrid,barEntrances,prelude,postlude};root.MeleteFullPracticeEntrances=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* Optional rehearsal voicings, not a transcription of the pianist's fingering. */
(function(root){
'use strict';
const letters='CDEFGAB',natural=[0,2,4,5,7,9,11],mod=n=>((n%12)+12)%12;
const pc=n=>mod(natural[letters.indexOf(n[0])]+(n[1]==='#'?1:n[1]==='b'?-1:0));
const pretty=s=>s.replace(/#/g,'♯').replace(/b/g,'♭');
// Scale degree and semitones: an added ninth has a third; a sus2 does not.
const formulas={'':[[1,0],[3,4],[5,7]],m:[[1,0],[3,3],[5,7]],5:[[1,0],[5,7]],
 sus2:[[1,0],[2,2],[5,7]],sus4:[[1,0],[4,5],[5,7]],add9:[[1,0],[3,4],[5,7],[9,14]],
 7:[[1,0],[3,4],[5,7],[7,10]],maj7:[[1,0],[3,4],[5,7],[7,11]],m7:[[1,0],[3,3],[5,7],[7,10]],
 '7sus4':[[1,0],[4,5],[5,7],[7,10]],m9:[[1,0],[3,3],[5,7],[7,10],[9,14]],
 maj9:[[1,0],[3,4],[5,7],[7,11],[9,14]],m7b5:[[1,0],[3,3],[5,6],[7,10]]};
const tuning=[40,45,50,55,59,64];
const shapes={'':[['D','xx0232'],['C','x32010'],['G','320003'],['A','x02220'],['E','022100']],
 m:[['Am','x02210'],['Em','022000']],5:[['A','x022xx'],['E','022xxx']],
 sus4:[['A','x02230'],['D','xx0233'],['G','3x0013']],sus2:[['D','xx0230'],['A','x02200'],['G','3x0233'],['F','xx3011']],
 add9:[['C','x32033'],['D','xx0252'],['G','3x0203'],['D','x5425x'],['F','xx3213'],['Bb','x10311']],
 7:[['A','x02020'],['D','xx0212'],['E','020100'],['B','x21202'],['G','320001']],
 maj7:[['D','xx0222'],['C','x32000'],['G','3x443x']],
 m7:[['A','x02010'],['E','020000'],['D','xx0211'],['B','x20202']],
 m7b5:[['B','x2323x'],['F#','2x221x']],
 '7sus4':[['A','x02030'],['D','xx0213'],['E','020200'],['G','3x0011']],
 m9:[['E','020002'],['B','x20222'],['D','x5355x'],['F#','202120'],['A','x05500']],
 'maj9/4':[['D','242232']],'/4':[['D','200232'],['A','x42220'],['C','032010'],['G','x20003']],
 '/2':[['G','x0000x'],['F','3xx211']]};
function parse(symbol){
 const m=/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(symbol);
 if(!m||!Object.hasOwn(formulas,m[2]))return null;
 const tonic=pc(m[1]),bass=m[3]||m[1];
 const tones=formulas[m[2]].map(([degree,interval])=>{
  const i=(letters.indexOf(m[1][0])+degree-1)%7,pitch=mod(tonic+interval),d=mod(pitch-natural[i]);
  const name=letters[i]+(d<=2?'#'.repeat(d):'b'.repeat(12-d));
  return {degree,pc:pitch,name};
 });
 return {symbol,tonic,bass,quality:m[2],tones,slash:mod(pc(bass)-tonic)};
}
function frettingHand(frets){
 // Count one barre only when the strings between its ends may all sound at this fret or higher.
 let fingers=0,barreWidth=0;
 for(const fret of new Set(frets.filter(f=>f>0))){
  let first=-1,last=-1;
  for(let i=0;i<=frets.length;i++){
   if(frets[i]==null||frets[i]<fret){
    if(first>=0){fingers++;barreWidth+=last-first;first=-1;}
   }else if(frets[i]===fret){if(first<0)first=i;last=i;}
  }
 }
 return {fingers,barreWidth};
}
function guitar(chord){
 const choices=shapes[chord.quality+(chord.slash?'/'+chord.slash:'')]||[];
 const allowed=new Set([...chord.tones.map(t=>t.pc),pc(chord.bass)]);
 const required=chord.tones.filter(t=>t.degree!==5||chord.tones.length<=3).map(t=>t.pc);
 let best=null,rank=Infinity;
 for(const [key,shape] of choices)for(const delta of [mod(chord.tonic-pc(key))-12,mod(chord.tonic-pc(key))]){
  const frets=[...shape].map(n=>n==='x'?null:Number(n)+delta);
  if(frets.some(f=>f!==null&&(f<0||f>16)))continue;
  const held=frets.filter(f=>f>0),hi=Math.max(0,...held),lo=Math.min(hi,...held);
  if(hi-lo>4)continue;
  const hand=frettingHand(frets);if(hand.fingers>4)continue;
  const notes=frets.flatMap((f,i)=>f===null?[]:[tuning[i]+f]),used=new Set(notes.map(mod));
  if(mod(Math.min(...notes))!==pc(chord.bass)||notes.some(n=>!allowed.has(mod(n)))||required.some(n=>!used.has(n)))continue;
  const cost=hi*.7+(hi-lo)*.6+hand.fingers*.4+hand.barreWidth*.3+held.length*.1;
  if(cost<rank){rank=cost;best=frets;}
 }
 return best;
}
// Keys refer to physical shapes, not concert chords. The tag keeps its open-string major ninth.
const taylorNames={Am9:'Am7',Dm9:'Dm7/A',Bbadd9:'Bb',G5:'G'};
const taylorGuitarSymbol=(symbol,intro=false)=>intro&&symbol==='Cmaj9/E'?'Cmaj7/E':taylorNames[symbol]||symbol;
const taylorFrets={
 Am7:[null,0,2,2,1,3],'Dm7/A':[null,0,0,2,1,1],Dm7:[null,null,0,2,1,1],
 F:[null,null,3,2,1,1],'C/E':[null,null,2,0,1,0],'Cmaj7/E':[null,null,2,5,0,0],
 Fmaj7:[1,0,2,2,1,0],Cadd9:[null,3,2,0,3,0],'F/G':[3,3,3,2,1,1],
 Bb:[null,1,3,3,3,null],Bm7b5:[null,2,3,2,3,null]
};
const taylorInlineGrips={Bm7b5:taylorFrets.Bm7b5.map(f=>f??'x').join('')};
const taylorFingers={Am7:[0,0,2,3,1,4],'Dm7/A':[0,0,0,2,1,1],Dm7:[0,0,0,2,1,1],
 'Cmaj7/E':[0,0,1,4,0,0],'F/G':[3,3,4,2,1,1],Bb:[0,1,3,3,3,0]};
function taylorGrip(chord,intro=false){
 const name=taylorGuitarSymbol(chord.symbol,intro);
 // The intro walks F3-E3-D3 on the fourth string; the tag starts on the low F2.
 if(intro&&name==='Fmaj7')return [null,null,3,2,1,0];
 return taylorFrets[name]||guitar(name===chord.symbol?chord:parse(name));
}
function taylorIntro(target){
 if(target.matches?.('.lyric-chord[data-measure]'))return Number(target.dataset.measure)<=4;
 const bar=target.closest('.sheet-bar,.lead-bar');
 return bar?Number(bar.dataset.bar??bar.dataset.measure)<=4:target.closest('.lyric-bars')?.dataset.barGroup==='Intro';
}
const taylorDisplaySymbol=(s,target)=>s?taylorGuitarSymbol(s,taylorIntro(target)):s;
function piano(chord){
 const bass=pc(chord.bass),ninth=chord.tones.some(t=>t.degree===9);
 const left=[{name:chord.bass,midi:40+mod(bass-4)}];
 const splitRoot=chord.slash===4&&chord.quality==='maj9';
 if(splitRoot)left.push({name:chord.tones[0].name,midi:left[0].midi+mod(chord.tonic-bass)});
 const voices=chord.tones.filter(t=>!(chord.tones.length>2&&left.some(n=>mod(n.midi)===t.pc))&&
   !(t.degree===5&&ninth&&chord.tones.length===5&&!splitRoot));
 // Choose a close right-hand inversion around middle C; keep an available ninth on top.
 let best,rank=Infinity;
 for(const first of voices){
  const offset=first.pc,order=[...voices].sort((a,b)=>mod(a.pc-offset)-mod(b.pc-offset));
  for(let start=55;start<=72;start++)if(mod(start)===offset){
   const notes=order.map(t=>({...t,midi:start+mod(t.pc-offset)})),span=notes.at(-1).midi-start;
   if(start<=left.at(-1).midi)continue;
   const cost=span+.5*Math.abs(start+span/2-65)+(ninth&&order.at(-1).degree!==9?14:0);
   if(cost<rank){rank=cost;best=notes;}
  }
 }
 return {left,right:best};
}
const NS='http://www.w3.org/2000/svg';
function svg(tag,attr){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attr))e.setAttribute(k,v);return e;}
const stringNames=['Low E','A','D','G','B','High E'];
function fretboard(frets,fingers,capo){
 // Fret zero is always the physical capo (or nut). Higher grips add rows below it.
 const rows=Math.max(4,...frets),x=i=>20+i*18,y=f=>16+f*14;
 const notes=frets.map((f,i)=>stringNames[i]+' '+(f===null?'muted':f===0?'open':'fret '+f)+(fingers?.[i]?', finger '+fingers[i]:''));
 const out=svg('svg',{viewBox:'0 0 130 '+(y(rows)+20),role:'img',
  'aria-label':(capo?'Relative to capo '+capo:'From the nut')+': '+notes.join('; ')+'.'});
 const label=(cls,a,b,s)=>{
  const e=svg('text',{class:cls,x:a,y:b,'text-anchor':'middle'});e.textContent=s;out.append(e);
 };
 for(let i=0;i<6;i++)out.append(svg('line',{class:'grip-string',x1:x(i),x2:x(i),y1:y(0),y2:y(rows)}));
 for(let f=0;f<=rows;f++){
  out.append(svg('line',{class:f?'grip-fret':'grip-zero',x1:x(0),x2:x(5),y1:y(f),y2:y(f)}));
  if(f&&f%5===0)label('grip-guide',8,y(f-.5)+3,f);
 }
 frets.forEach((f,i)=>{
  const cy=f?y(f-.5):7;
  if(f===null)label('grip-mute',x(i),11,'×');
  else out.append(svg('circle',{class:f?'grip-dot':'grip-open',cx:x(i),cy,r:f?5.8:3}));
  if(fingers?.[i])label('grip-finger',x(i),cy+3.2,fingers[i]);
  label('grip-number',x(i),y(rows)+15,f===null?'×':f);
 });
 return out;
}
function bind({tip,enabled,shapeFor}){
 const selector='.lyric-chord[data-chord]:not([data-chord=""]),.sheet-name';
 let active=null,lastPointer='';
 const hide=()=>{if(active)active.removeAttribute('aria-describedby');active=null;tip.hidden=true;};
 const node=(name,text)=>{const e=document.createElement(name);if(text)e.textContent=text;return e;};
 function show(target){
  if(!enabled()||!target)return hide();
  const raw=target.dataset.chord??target.closest('[data-sheet-chord]')?.dataset.sheetChord;
  if(!raw)return hide();
  const {symbol,capo,shapes}=shapeFor(raw,target),intro=taylorIntro(target);
  let name=symbol,grip,fingers;
  if(shapes){
   const tab=shapes[symbol];if(!/^[0-9x]{6}$/.test(tab||''))return hide();
   grip=[...tab].map(f=>f==='x'?null:Number(f));
  }else{
   const chord=parse(symbol);grip=chord&&taylorGrip(chord,intro);if(!grip)return hide();
   name=taylorGuitarSymbol(symbol,intro);fingers=taylorFingers[name];
  }
  hide();active=target;target.setAttribute('aria-describedby',tip.id);
  const header=node('div');header.className='grip-heading';
  header.append(node('strong',pretty(name)),node('small',capo?'Capo '+capo:'Nut'));
  tip.replaceChildren(header,fretboard(grip,fingers,capo));
  (target.closest('#readerPanel')||document.body).append(tip);tip.hidden=false;
  const r=target.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(5,Math.min(innerWidth-w-5,r.left+r.width/2-w/2))+'px';
  tip.style.top=Math.max(5,r.top>=h+12?r.top-h-7:Math.min(innerHeight-h-5,r.bottom+7))+'px';
 }
 const hit=e=>e.target.closest?.(selector);
 document.addEventListener('pointerover',e=>{const el=hit(e);if(e.pointerType!=='touch'&&el&&el!==active)show(el);});
 document.addEventListener('pointerout',e=>{if(e.pointerType!=='touch'&&active?.contains(e.target)&&!active.contains(e.relatedTarget))hide();});
 document.addEventListener('pointerdown',e=>{lastPointer=e.pointerType;},true);
 document.addEventListener('keydown',()=>{lastPointer='';},true);
 document.addEventListener('focusin',e=>{if(!enabled()||lastPointer==='touch')return;const el=hit(e)||e.target.closest('.lyric-seek')?.querySelector(selector);if(el)show(el);});
 document.addEventListener('focusout',hide);
 document.addEventListener('click',e=>{
  if(!enabled())return;
  const el=hit(e);if(!el){hide();return;}
  if(e.pointerType==='touch'||(lastPointer==='touch'&&e.detail)){e.preventDefault();e.stopPropagation();if(active===el)hide();else show(el);}
 },true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!tip.hidden){e.preventDefault();e.stopPropagation();hide();}},true);
 document.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);
 return {hide,focusable(body){
  const available=enabled();
  const seen=new Set();
  for(const name of body.querySelectorAll('.sheet-name')){
   const s=name.textContent;if(!available||seen.has(s)){name.removeAttribute('tabindex');continue;}seen.add(s);name.tabIndex=0;
   name.closest('.sheet-beats')?.removeAttribute('aria-hidden');
  }
 }};
}
const api={parse,guitar,frettingHand,taylorGuitarSymbol,taylorDisplaySymbol,taylorGrip,taylorInlineGrips,piano,bind};root.MeleteFullPracticeVoicings=api;
if(typeof module!=='undefined')module.exports=api;
})(globalThis);

;
/* Follow the source clock, never infer lyric timing from scroll distance. */
(function(root){
'use strict';
function activeRow(rows,time){return rows.findLast(row=>row.at<=time)||rows[0]||null;}
function notationMeasure(part,plan,index){
 const n=plan.bars[index]?.n;if(!Number.isInteger(n))return null;
 if(part?.readingBars){
  const range=part.readingBars.find(([first,last])=>first<=n&&n<=last);
  return range?range[2]+n-range[0]:null;
 }
 if(part?.repeatAtVerse){
  const i=plan.verses.findLast(i=>i<=index);if(i==null)return null;
  const offset=n-plan.bars[i].n;
  return offset<part.sections.reduce((sum,s)=>sum+s.bars.length,0)?(part.firstBar||1)+offset:null;
 }
 return n;
}
function scrollDelta(rect,top,bottom,center=false){
 const height=bottom-top;
 if(height<=0)return 0;
 if(!center&&rect.top>=top+8&&rect.bottom<=bottom-Math.min(48,height*.15))return 0;
 return rect.top-(top+Math.max(0,height-rect.height)*(center ? .5 : .28));
}
function revealInPane(pane,target,pages){
 if(!target||pane.hidden||!pane.contains(target)||!target.getClientRects().length)return false;
 if(pages){pages.fit();if(pages.show(target))return true;}
 const win=pane.ownerDocument.defaultView;
 let port=pane;
 while(port&&!(port.scrollHeight>port.clientHeight+1&&/auto|scroll/.test(win.getComputedStyle(port).overflowY)))port=port.parentElement;
 if(!port)return true;
 const box=port.getBoundingClientRect(),header=pane.querySelector(':scope > header');
 const inset=header&&win.getComputedStyle(header).position==='sticky'?header.offsetHeight:0;
 const top=Math.max(0,box.top)+inset,bottom=Math.min(win.innerHeight,box.bottom);
 if(bottom<=top)return false;
 const delta=scrollDelta(target.getBoundingClientRect(),top,bottom);
 if(Math.abs(delta)>1)port.scrollBy({top:delta,behavior:'instant'});
 return true;
}
function scrollPort(pane){
 if(!pane||!pane.getClientRects().length)return null;
 for(let p=pane;p;p=p.parentElement){
  if(p.scrollHeight>p.clientHeight+1&&/auto|scroll/.test(getComputedStyle(p).overflowY))return p;
 }
 const root=pane.ownerDocument.scrollingElement;
 return root?.scrollHeight>root?.clientHeight+1?root:null;
}
let pedalGlide=null;
function clearPedalGlide(){pedalGlide?.events.abort();pedalGlide=null;}
function pedalPage(pane,pages,direction){
 if(pages?.count>1)return pages.step(direction);
 const port=scrollPort(pane);if(!port)return false;
 const doc=pane.ownerDocument,win=doc.defaultView;
 const reduced=win.matchMedia('(prefers-reduced-motion: reduce)').matches;
 // Count quick taps from the intended landing, not a frame halfway through a turn.
 const pending=pedalGlide?.pane===pane&&pedalGlide.port===port?pedalGlide:null;
 const step=Math.max(1,Math.round(win.innerHeight*.35));
 const top=Math.max(0,Math.min(port.scrollHeight-port.clientHeight,(pending?.top??port.scrollTop)+direction*step));
 if(!reduced&&pending?.top===top)return true;
 clearPedalGlide();
 if(!reduced&&Math.abs(top-port.scrollTop)>1){
  const events=new AbortController(),options={signal:events.signal,passive:true,capture:true};
  pedalGlide={pane,port,top,events};
  for(const type of ['wheel','pointerdown','visibilitychange'])doc.addEventListener(type,clearPedalGlide,options);
  const source=port===doc.scrollingElement?doc:port;
  source.addEventListener('scroll',()=>{if(Math.abs(port.scrollTop-top)<=1)clearPedalGlide();},options);
 }
 port.scrollTo({top,behavior:reduced?'instant':'smooth'});
 return true;
}
// Geometry is sampled once per layout, never per animation frame. A printed repeat
// starts another run: jump back at the musical boundary, not gradually during the tag.
function readingPlan(rows,top,height,limit,paged=false){
 const runs=[];
 for(const row of rows){
  let run=runs.at(-1),prev=run?.at(-1);
  if(!Number.isFinite(row.at)||!Number.isFinite(row.pos))continue;
  if(prev&&Math.abs(row.pos-prev.pos)<(paged ? .5 : 3))continue;
  if(!run||row.pos<prev.pos){run=[];runs.push(run);}
  run.push(row);
 }
 if(!runs.length)return null;
 const clamp=y=>Math.min(limit,Math.max(0,y));
 const initial=rows.find(r=>r.pos>=top-(paged?0:1))?.at??0;
 const from=(paged?top>0:top>1)?initial:0;
 const segments=runs.map((run,i)=>{
  const a=i?clamp(run[0].pos):clamp(top),z=i===runs.length-1?limit:clamp(run.at(-1).pos-height*.4);
  const gate=run.find(r=>r.pos>=a+height*.60)?.at??run.at(-1).at;
  // Aim to have the last page settled with ten lines left, but never
  // scroll a line out of sight before it is due on a short screen.
  const arrive=run.find((r,j)=>j>=run.length-10&&r.pos>=z)?.at??run.at(-1).at;
  return {run,a,z:Math.max(a,z),gate,arrive:Math.max(gate,arrive)};
 });
 return {from,position(time){
  const seg=segments.findLast(s=>s.run[0].at<=time)||segments[0];
  if(paged)return (seg.run.findLast(r=>r.at<=time)||seg.run[0]).pos;
  if(time<=seg.gate)return seg.a;
  const f=Math.min(1,(time-seg.gate)/Math.max(.01,seg.arrive-seg.gate));
  return clamp(seg.a+(seg.z-seg.a)*f);
 }};
}
class Follower{
 constructor(body,button){
  this.body=body;this.button=button;this.win=body.ownerDocument.defaultView;
  this.main=body.closest?.('main');
  this.rows=[];this.active=false;this.detached=false;this.target=null;this.automaticUntil=0;this.manualUntil=0;this.lastCheck=0;
  const now=()=>this.win.performance.now();
  this.intent=()=>{
   if(!this.active)return;
   this.detached=true;this.automaticUntil=0;this.manualUntil=now()+180;
   // A real gesture interrupts an in-flight programmatic scroll immediately.
   body.scrollTo({top:body.scrollTop,behavior:'instant'});
   const outer=this.outer();outer.scrollTo({top:outer===this.win?outer.scrollY:outer.scrollTop,behavior:'instant'});
  };
  const scroll=()=>{
   if(!this.active||now()<this.automaticUntil)return;
   this.manualUntil=now()+180;this.detached=!!this.direction();this.updateReturn();
  };
  body.addEventListener('scroll',scroll,{passive:true});
  this.main?.addEventListener('scroll',()=>{if(this.outer()===this.main)scroll();},{passive:true});
  this.win.addEventListener('scroll',scroll,{passive:true});
  this.win.addEventListener('wheel',e=>{
   if(e.deltaY&&!e.defaultPrevented&&!e.ctrlKey)this.intent();
  },{passive:true});
  let pointer=null;
  this.win.addEventListener('pointerdown',e=>{
   pointer=body.contains(e.target)||!e.target.closest('button,input,select,a,[role=spinbutton]')?{x:e.clientX,y:e.clientY}:null;
   if(e.target===body&&e.clientX>body.getBoundingClientRect().right-16)this.intent();
  },{passive:true});
  this.win.addEventListener('pointermove',e=>{
   if(pointer&&Math.abs(e.clientY-pointer.y)>8){this.intent();pointer={x:e.clientX,y:e.clientY};}
  },{passive:true});
  for(const name of ['pointerup','pointercancel'])this.win.addEventListener(name,()=>{pointer=null;},{passive:true});
  button.onclick=()=>{if(this.active&&this.target){this.detached=false;this.manualUntil=0;this.pan(true,true);this.hideReturn();}};
 }
 nested(){return /auto|scroll/.test(this.win.getComputedStyle(this.body).overflowY)&&this.body.scrollHeight>this.body.clientHeight+1;}
 outer(){return this.main?.contains(this.body)&&/auto|scroll/.test(this.win.getComputedStyle(this.main).overflowY)?this.main:this.win;}
 bounds(){
  const owner=this.nested()?this.body:this.outer(),box=owner===this.win?null:owner.getBoundingClientRect();
  return {top:Math.max(12,box?.top??0),bottom:Math.min(this.win.innerHeight-12,box?.bottom??this.win.innerHeight)};
 }
 direction(){
  if(!this.target)return null;
  if(this.pages?.paper?.contains(this.target)){
   const delta=this.pages.pageOf(this.target)-this.pages.index;return delta<0?'up':delta>0?'down':null;
  }
  const rect=this.target.getBoundingClientRect(),{top,bottom}=this.bounds();
  if(rect.top<top)return 'up';if(rect.bottom>bottom)return 'down';return null;
 }
 hideReturn(){this.button.hidden=true;this.button.tabIndex=-1;this.button.setAttribute('aria-hidden','true');}
 updateReturn(){
  const direction=this.active&&this.detached&&this.direction();
  if(!direction){this.hideReturn();return;}
  const where=this.pages?.count>1?'on page '+(this.pages.pageOf(this.target)+1):direction==='up'?'above':'below',box=this.body.getBoundingClientRect();
  this.button.hidden=false;this.button.tabIndex=0;this.button.setAttribute('aria-hidden','false');
  this.button.dataset.direction=direction;
  this.button.title='Return to current lyrics '+where;this.button.setAttribute('aria-label',this.button.title);
  this.button.style.left=Math.max(24,Math.min(this.win.innerWidth-24,(box.left+box.right)/2))+'px';
 }
 pan(center=false,explicit=false){
  if(!this.target)return;
  if(this.pages?.show(this.target))return;
  const rect=this.target.getBoundingClientRect();let {top,bottom}=this.bounds();
  const nested=this.nested(),box=this.body.getBoundingClientRect();
  // Listening should follow inside the lyric pane without pulling the mixer offscreen.
  if(!rect.height||this.paneOnly&&!explicit&&(!nested||bottom-top<80))return;
  const behavior=this.win.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
  if(nested&&bottom-top<80){
   this.automaticUntil=this.win.performance.now()+800;
   this.outer().scrollBy({top:box.top-24,behavior});top=box.top;bottom=box.bottom;
  }
  const amount=scrollDelta(rect,top,bottom,center);
  if(Math.abs(amount)>1){
   this.automaticUntil=this.win.performance.now()+800;
   (nested?this.body:this.outer()).scrollBy({top:amount,behavior});
  }
 }
 reset(rows=[]){
  this.target?.classList.remove('is-recording-line');this.target=null;this.rows=rows;
  this.active=false;this.detached=false;this.automaticUntil=0;this.manualUntil=0;this.lastCheck=0;this.hideReturn();
 }
 update(time,running,paneOnly=false){
  this.paneOnly=paneOnly;
  if(!running||!this.rows.length){
   this.target?.classList.remove('is-recording-line');this.target=null;this.active=false;this.hideReturn();return;
  }
  const start=!this.active;this.active=true;
  if(start){this.detached=false;this.manualUntil=0;}
  const target=activeRow(this.rows,time)?.el;
  const changed=target!==this.target;
  if(changed){this.target?.classList.remove('is-recording-line');this.target=target;target?.classList.add('is-recording-line');}
  const now=this.win.performance.now();
  if(!start&&!changed&&now-this.lastCheck<100)return;
  this.lastCheck=now;
  if(this.detached||now<this.manualUntil){this.updateReturn();return;}
  this.hideReturn();
  if(start||now>=this.automaticUntil)this.pan(start);
 }
}
root.MeleteFullPracticeLyricFollow={Follower,activeRow,scrollDelta,revealInPane,notationMeasure,scrollPort,pedalPage,readingPlan};
if(typeof module!=='undefined')module.exports=root.MeleteFullPracticeLyricFollow;
})(globalThis);

;
/* Full-song practice shares the audition UI controls, capture store and DSP modules. */
(function(){
'use strict';
const Book=SolsticeBook;
const $=id=>document.getElementById(id),KEY='melete-full-song-mix-v1',PREF=KEY+'-controls';
let resetTimer,resetApplying=false;
const notice=$('resetNotice');
function clearResetNotice(){clearTimeout(resetTimer);notice.hidden=true;notice.querySelector('button').onclick=null;}
function resettable(el,read,write,initial,hasHold=false){
 let touch=null,timer,swallowTouchClickUntil=0;
 const cancel=()=>{clearTimeout(timer);touch=null;};
 const disabled=()=>el.disabled||el.getAttribute('aria-disabled')==='true';
 function apply(value){resetApplying=true;try{write(value);}finally{resetApplying=false;}}
 function reset(){
  if(disabled())return;
  const before=read(),value=typeof initial==='function'?initial():initial;
  if(before===value)return;
  apply(value);if(read()!==value)return;
  clearResetNotice();
  const label=el.getAttribute('aria-label')||$(el.getAttribute('aria-labelledby'))?.textContent||el.labels?.[0]?.textContent||el.textContent.trim()||'Setting';
  const shown=el.getAttribute('aria-valuetext')||(typeof value==='boolean'?(value?'on':'off'):String(value));
  notice.querySelector('span').textContent=label+' reset to '+shown+'.';
  const token=revision;
  notice.querySelector('button').onclick=()=>{if(el.isConnected&&revision===token&&!disabled()&&read()===value)apply(before);clearResetNotice();};
  (reader.open?$('readerPanel'):document.body).append(notice);notice.hidden=false;
  resetTimer=setTimeout(clearResetNotice,5000);
 }
 el.addEventListener('contextmenu',e=>{if(disabled())return;e.preventDefault();
  if(!touch&&e.pointerType!=='touch'&&e.pointerType!=='pen')reset();
 });
 el.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();if(!e.repeat)reset();}});
 // Track-volume holds already solo. Give otherwise unused touch holds the same leaf reset.
 if(!hasHold){
  el.addEventListener('pointerdown',e=>{cancel();if(!e.isPrimary||e.pointerType!=='touch'||disabled())return;
   touch={id:e.pointerId,x:e.clientX,y:e.clientY};timer=setTimeout(()=>{
    if(!touch)return;
    swallowTouchClickUntil=performance.now()+1000;
    el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:touch.id,pointerType:'touch'}));reset();
   },600);
  });
  el.addEventListener('pointermove',e=>{if(touch?.id===e.pointerId&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>8)cancel();});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,cancel);
  el.addEventListener('click',e=>{if(e.isTrusted&&e.detail&&performance.now()<swallowTouchClickUntil){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
 }
 el.dataset.help=((el.dataset.help||el.title||'').trim()+' Right-click to reset.').trim();
}
function practiceNumber(el,options){
 const ctl=MeleteDragNumber(el,options);
 resettable(el,ctl.value,ctl.setValue,options.defaultValue,!!options.onHold);
 return ctl;
}
function setPressed(id,on){$(id).setAttribute('aria-pressed',String(!!on));}
function bindToggle(id,change){$(id).onclick=()=>{const on=$(id).getAttribute('aria-pressed')!=='true';setPressed(id,on);return change(on);};}
let catalog,song,ctx,master,deck,buffers=[],peaks=[],mix=[],current=0,started=0,playing=false,playRate=1,playEnd=0,playLoop=false;
let streamEntry,streamUnlisten,waitingPlay,transportBus,retryAudio,previewDuration=0;
let editBook={},form=null,edit=null,formKey='',fullPeaks=null;
const waveTime=(t,left=false)=>edit?edit.toSource(t,left):t;
const playTime=t=>edit?edit.toPlay(t):t;
const scoreToPlay=t=>edit&&!edit.rendered?edit.toPlay(t):t;
const playToScore=t=>edit&&!edit.rendered?edit.toSource(t):t;
const waveDuration=()=>form?.full??duration();
const streamBooks=new Map();
let selectedKeyPath=null,deliveredShift=0;
async function concertKeyIndex(path,signal){
 if(streamBooks.has(path))return streamBooks.get(path);
 const index=await MeleteFullPracticeLoader.bounded(signal,12000,async token=>{
  const r=await Book.read(path,{signal:token});if(!r.ok)throw Error('Concert-key audio unavailable.');return r.json();
 });streamBooks.set(path,index);return index;
}
async function waveformIndex(s,signal){
 const key=s.id+'/'+(s.referenceId||'playlist');if(streamBooks.has(key))return streamBooks.get(key);
 try{const raw=await MeleteFullPracticeLoader.bounded(signal,6000,async s=>{const r=await Book.read('stream-index/'+key+'.json',{signal:s});return r.ok?r.json():null;});
  const book=MeleteFullPracticeAudio.splitIndex(raw,s);
  if(!MeletePracticeStream.match(s,book))return null;streamBooks.set(key,book);return book;
 }catch(e){if(e.name==='AbortError')throw e;return null;}
}
let recordEndAt=0,clickTrack=null,beatCatalog,rangeCueBook={},leadIn=null,cueGain=null,normalListeningEnd=0;
let recorder=null;
let bars=[],chartPulse=null,loopState={},playLoopStart=0;
let harmonyRequest,harmonyReady,pitchJob,singInput=null,singGeneration=0;
const openingPitchLink=new URL(location.href);
let linkedBandKey=openingPitchLink.searchParams.get('key')==='band'?openingPitchLink.hash.slice(1):null;
let firstPitchEntry=openingPitchLink.searchParams.get('entry')==='first'?openingPitchLink.hash.slice(1):null;
let pitchPartSong=null,pitchPart='harmony';
const hasHarmony=s=>s?.id==='here-comes-the-sun';
function clearLinkedBandKey(){
 if(!linkedBandKey)return;
 linkedBandKey=null;const u=new URL(location.href);u.searchParams.delete('key');Book.writeHistory('replaceState',history.state,'',u);
}
const P=MeleteFullPracticePitch,I=MeleteFullPracticeInput;
const L=MeleteFullPracticeLoop;
const T=MeleteFullPracticeTracks;
let loading=false,busy=false,recording=false,finishing=false,revision=0,playToken=0,abort,checkInput=null;
let timingRun=null,timingDevices=[];
let lanes=[],layerAudio=null,targetId=null,libraryReady=false,libraryError='',loadEpoch=0,undoTimer=null,downloadSelection=null;
const soloIds=new Set();
let recordingEdits={},finishingPunch=null,queuedPunchUndo=null;
let pendingTrackEdits=0;
let lyricRequest,referenceCueRequest,pendingLyric=null,leadHasHarmony=false;
const readerIndex=JSON.parse($('readerSongIndex')?.textContent||'null'),pages=new Map();
let selectionTicket=0,recordRequest=0;
function pageFor(id){
 const stub=readerIndex?.songs.find(s=>s.id===id);
 if(!stub)return null;
 if(!pages.has(id)){
  const inline=readerIndex.inlinePages?.[stub.page];
  const read=async opts=>{
   const r=await Book.read(stub.page,opts);if(!r.ok)throw Error('Song download failed');
   const p=await r.json();if(p?.song?.id!==id)throw Error('Wrong song download');return p;
  };
  const fetchPage=cache=>MeleteFullPracticeLoader.bounded(null,6000,signal=>read({cache,signal}));
  const request=inline?.song?.id===id?Promise.resolve(inline):Book.portable?read({}):
   fetchPage('force-cache').catch(()=>fetchPage('reload'));
  pages.set(id,request.catch(e=>{pages.delete(id);throw e;}));
 }
 return pages.get(id);
}
let leadGuitarGrips=null;
const C=MeleteFullPracticeChart;
const Program=MeleteFullPracticeProgram;
const taylorShapes=()=>song?.id==='auld-lang-syne'&&song.referenceId==='james-taylor';
const shapeFormatter=concert=>taylorShapes()&&!concert?MeleteFullPracticeVoicings.taylorDisplaySymbol:undefined;
const guitarScore=()=>song?.id==='timber-hearth';
const guitarSide=view=>view==='guitar1'?'left':view==='guitar2'?'right':null;
// Pitch overrides belong to this visit, including a switch between the concert edit and its source.
let visitPitch={};
function concertChoice(){
 if(!song)return;
 if(visitPitch.previewShapes)return false;
 const cfg=config();
 // An explicit reset (null) restores automatic spelling for this song, even on an older tablet.
 if(Object.hasOwn(cfg,'concertPitch'))return cfg.concertPitch??undefined;
 return guitarScore()?undefined:prefs.concertPitch;
}
function saveConcert(on){delete visitPitch.previewShapes;if(song)(prefs.songs[song.id]??={}).concertPitch=on??null;}
function pitchDisplay(key,concert=concertChoice()??(guitarScore()?false:undefined),at=shift()){
 const p=visitPitch.capo,capo=p&&{fret:p.fret,keepShapes:p.keepShapes,atShift:C.recordingShift(p.anchor,song)};
 return C.pitchDisplay(song.id,key,at,concert,capo,song.referenceId,song.bandPitch);
}
const chordShapes=()=>taylorShapes()||!!leadGuitarGrips&&pitchDisplay($('leadBody').dataset.key,false).shapeKey===leadGuitarGrips.key;
function guitarTabPosition(){
 if(!guitarScore()||!config().interlinearTab)return null;
 const {shift,fret}=pitchDisplay('Eb',false);return {shift,capo:fret};
}
const voicings=MeleteFullPracticeVoicings.bind({tip:$('chordShapeTip'),enabled:chordShapes,shapeFor(raw){
 const key=$('leadBody').dataset.key||'D',d=pitchDisplay(key,false);
 return {symbol:C.transposeChord(raw,d.shift,key),capo:d.fret,shapes:leadGuitarGrips?.shapes};
}});
const leadFollow=new MeleteFullPracticeLyricFollow.Follower($('leadBody'),$('leadReturn'));
const Singer=MeleteFullPracticeSinger,singerBody=$('lyricBody');
const singerFollow=new MeleteFullPracticeLyricFollow.Follower(singerBody,$('singerReturn'));
for(const f of [leadFollow,singerFollow])f.pages=new MeleteReaderPages.Pages(f.body,()=>{
 if(f.active){f.detached=!!f.direction();f.updateReturn();}
});
let singerRequest,singerBook,singerEdition,singerRun=0;
const entrances=MeleteFullPracticeEntrances.bind({body:$('leadBody'),position:()=>playToScore(position()),fit:refitLead});
let leadRequest,leadMaterial,leadRun=0;
const circleStore='solstice-circle-verse-chords-v1';
let circleEditor=null,linkedCircleVerse=location.hash==='#the-circle'?Number(new URL(location.href).searchParams.get('reharm')):0;
function hasCircleDraft(){try{return !!localStorage.getItem(circleStore);}catch{return false;}}
async function circleFor(material){
 await Book.feature('circleChords');
 if(material.token!==revision||song?.id!=='the-circle')return null;
 return circleEditor??=MeleteCircleChords.bind({...material,chart:C,body:$('leadBody'),store:circleStore,
  display:()=>pitchDisplay(material.sheet.key),onChord:transposeLead,
  onMode:()=>{if(leadMaterial?.token===revision){syncLyricDisplay();drawLead(leadMaterial,true);}}});
}
$('editCircleChords').onclick=async()=>{
 try{
  if(!leadMaterial)return;
  const editor=await circleFor(leadMaterial);
  if(editor?.active){
   editor.close();const url=new URL(location.href);
   if(url.searchParams.has('reharm')){url.searchParams.delete('reharm');Book.writeHistory('replaceState',history.state,'',url);}
  }else editor?.open();
 }catch(e){setError(e);}
};
let band,bandClock,bandHere,bandMark,bandLane;
const leadBook=selected=>pageFor(selected.id)?.then(p=>({version:1,recordings:p.sheets}))??(leadRequest??=Book.read('full-practice-lead-sheets.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Lead sheet unavailable.');return r.json();}).catch(e=>{leadRequest=null;throw e;}));
function scoreTone(p,tail){if(p==null||!locked())void previewPitch(p==null?null:{pitch:p},false,tail);}
let piano;
const cancelTabPreview=MeleteFullPracticeTab.bindPreview($('tabBody'),scoreTone);
const combinedKeys=()=>song?.id==='losing-it'&&lyricView==='keys';
const inScoreView=()=>combinedKeys()||lyricView==='piano'||lyricView===staffPart?.view;
async function showInstrumentScore(){
 const token=revision,view=lyricView;
 try{await Book.feature('piano');if(token!==revision||lyricView!==view)return;
 const P=MeleteFullPracticePiano;piano??=P.bind($('pianoBody'),$('pianoNotation'),$('pianoKey'),$('pianoState'),scoreTone,scheduleTabArrival);
 piano.show(song,shift(),combinedKeys()?P.keysPart(song,!!edit):lyricView===staffPart?.view?staffPart:null);
 }catch(e){if(token===revision)setError(e);}
}
let melodies;
document.body.classList.add('has-singer-edition');
async function showMelodies(){
 const token=revision;try{await Book.feature('melodies');}catch(e){if(token===revision)setError(e);return;}
 if(token!==revision||lyricView!=='melodies')return;
 const melodyModule=MeleteSingerMelodies;
 melodies??=melodyModule.bind({body:$('melodyBody'),mode:$('melodyMode'),harmony:$('melodyHarmony'),part:$('melodyPart'),
  prefs,save:persist,lyrics:lyricsFor,pulseFor:recordingPulse,keepLyric:inConcertLyrics,keepBar:t=>!edit||edit.rendered||edit.contains(t),
  printedLyrics:async s=>Singer.songText(Singer.editionFor(await singerRow(s.id),s.referenceId||'playlist'),'plain'),
  shift:()=>song?.pitchCue?0:shift(),jump:t=>lyricJump(t,revision,{preload:!reader.open}),
  onMode:pitch=>{const url=new URL(location.href);url.searchParams.set('notation',pitch?'pitchbar':'staff');Book.writeHistory('replaceState',history.state,'',url);},
  preview:scoreTone});
 $('melodyChoirPlayer').hidden=!song?.pitchCue;
 if(song?.pitchCue)$('melodyChoirPlayer').href=$('melodyChoirPlayer').dataset.base+'#'+song.id;
 return melodies.show(song);
}
function displayedChartKey(){
 return lyricView==='lead'?($('leadBody').dataset.key||transposeKey):guitarSide(lyricView)?'Eb':lyricView==='tabs'?(tabPart?.recordingKeys?.[song?.referenceId||'playlist']||tabPart?.key):null;
}
function writtenTabPitch(){
 const key=tabPart.recordingKeys?.[song.referenceId||'playlist']||tabPart.key;
 return C.tabPitch(key,tabPart.key,shift(),pitchDisplay(key).concert);
}
function syncCapo(){
 const key=displayedChartKey(),d=song&&key?pitchDisplay(key):null,keep=$('keepShapes');
 // A fixed fingering can require a different fret from the revoiceable lead sheet.
 const playing=song&&!song.pitchCue&&(lyricView==='tabs'&&tabPart?writtenTabPitch():d||(transposeKey&&pitchDisplay(transposeKey)));
 $('readerCapo').hidden=!playing;
 $('readerCapo').textContent=playing?'Capo '+playing.fret:'';
 setPressed('concertPitch',d?.concert??concertChoice()??false);
 $('interlinearTab').hidden=!guitarSide(lyricView);
 setPressed('interlinearTab',!!guitarTabPosition());
 if(guitarSide(lyricView))setPressed('guitarStacks',config().guitarStacks!==false);
 $('capoChoice').hidden=!d||lyricView==='tabs';
 $('capoFret').disabled=keep.disabled=!d;
 keep.setAttribute('aria-pressed',String(!!d?.keepShapes));
 if(d){capo.setValue(d.fret,false);
  const fret=song.bandPitch?.capo??C.pitchDisplay(song.id,key,C.recordingShift({},song),true,undefined,song.referenceId).fret;
  $('capoFret').dataset.help=$('capoFret').title='Click +1 or drag. Right-click or hold to restore rehearsal capo '+fret+'.';}
 const info=d?.keepShapes?'On: transposing moves the capo to keep your guitar shapes.':'Off: transposing changes the guitar chords and leaves the capo in place.';
 keep.dataset.help=keep.title=info+(d?.atLimit?' At the fret limit, chord shapes change instead.':'');
}
function transposeLyrics(){
 voicings.hide();
 transposeLead();syncCapo();if(lyricView==='tabs'&&tabPart)drawTab();
 if(lyricView==='melodies')melodies?.transpose();
 if(inScoreView())showInstrumentScore();
 if(guitarSide(lyricView))void showGuitarSets();
}
function transposeLead(){const body=$('leadBody');if(body.dataset.key){const key=body.dataset.key,d=pitchDisplay(key),from=body.dataset.symbolKey||key;
 const grips=taylorShapes()&&(!d.concert||d.fret===0)?MeleteFullPracticeVoicings.taylorInlineGrips:null;
 (body.dataset.format==='chords'?C.transpose:C.sheetTranspose)(body,d.shift-(from===key?0:C.nearestShift(key,from)),from,d.label,shapeFormatter(d.concert),grips);circleEditor?.sync();refitLead();
 document.body.toggleAttribute('data-chord-shapes',chordShapes());voicings.focusable(body);}}
function syncHarmonyColors(){
 const singer=lyricView==='lyrics',on=layoutValue('lyricHarmony')!==false,button=$('leadHarmony');
 const next=$(singer?'copySongLyrics':'leadInstruments');
 if(button.nextElementSibling!==next)next.before(button);
 button.hidden=!(singer?Singer.hasRoles(singerEdition):leadHasHarmony);
 button.disabled=!singer&&layoutValue('leadLyrics')===false;
 setPressed('leadHarmony',on);$('leadBody').dataset.harmony=String(on);
 Singer.displayHarmony(singerBody,on);
}
function syncLyricDisplay(){
 const chords=circleEditor?.active||layoutValue('lyricChords')!==false;
 const lead=$('leadBody');
 const lyrics=circleEditor?.active||layoutValue('leadLyrics')!==false,numbers=layoutValue('leadNumbers')!==false,instruments=!stageOmits('leadInstruments')&&layoutValue('leadInstruments')===true;
 setPressed('leadNumbers',numbers);setPressed('leadLyrics',lyrics);setPressed('leadChords',chords);
 setPressed('leadInstruments',instruments);
 $('leadInstruments').title=(instruments?'Hide':'Show')+' the instrument table above each section';
 $('leadChordSize').disabled=!chords;$('leadLyricSize').disabled=!lyrics;
 syncHarmonyColors();
 Object.assign(lead.dataset,{chords:String(chords),lyrics:String(lyrics),numbers:String(numbers),instruments:String(instruments)});
 refitLead();
}
let lyricView=null,preferredView=null;
const reader=$('chartReader');
// Native iPad fullscreen treats downward pans as an exit, including in scrollable music.
// Desktop-site mode reports a Mac, but still exposes the iPad's multitouch screen.
const iPadReader=/\biPad\b/i.test(navigator.userAgent)||
 (navigator.maxTouchPoints>1&&(/\bMacintosh\b/i.test(navigator.userAgent)||navigator.platform==='MacIntel'));
const nativeStageAvailable=()=>document.fullscreenEnabled&&!iPadReader;
// Remove a control (or a shared wrapper) from this set to restore it in performance fullscreen.
const fullscreenOmit=new Set(['leadAnnotate','editCircleChords','circleChordTools','leadInstruments',
 'metronome','clickLevel','countInControls','concertEdit','liveClick','bandDock','capoChoice']);
for(const id of fullscreenOmit)$(id).dataset.fullscreenOmit='';
const stageOpen=()=>reader.open||document.fullscreenElement===document.documentElement;
const stageOmits=id=>fullscreenOmit.has(id)&&stageOpen();
const pulsePair=document.createElement('span'),bpmHome=document.createComment('practice tempo');
pulsePair.id='pulseTempo';pulsePair.setAttribute('role','group');pulsePair.setAttribute('aria-label','Visual pulse and tempo');
$('liveBpm').before(bpmHome);
function syncStageMode(){
 const on=stageOpen();
 if(on===document.body.hasAttribute('data-stage-reader'))return;
 document.body.toggleAttribute('data-stage-reader',on);
 if(stageOmits('editCircleChords')&&circleEditor?.active)circleEditor.close();
 if(stageOmits('liveClick')&&liveArmed)stopLiveClick();
 syncLyricDisplay();placeSongPulse();
 if(on&&stageOmits('concertEdit')&&form&&!edit&&!locked()){
  void choose(song.id,{linkedEdit:'1',transition:{at:waveTime(presentationPosition()),resume:!!(playing||waitingPlay)}});
 }
}
const openingCue=SolsticeOpening.attach($('hearOpening'),Book.read);
const keysLevelGroup=$('keysLevelGroup');
function placeKeysLevel(){
 const cue=reader.open&&song?.pitchCue&&$('leadBody').querySelector('.choir-cue');
 if(cue){if(keysLevelGroup.parentNode!==cue)cue.append(keysLevelGroup);}
 else if(keysLevelGroup.previousElementSibling!==$('keysPreview'))$('keysPreview').after(keysLevelGroup);
}
// The same controls and music move into the reader so their settings and listeners stay shared.
const readerHomes=new Map(['lyricView','singerReading','songSoloist','markHarmonyCue','leadDisplay','tabDisplay','singerTools','melodyTools','melodyBody','leadBody','leadReturn','lyricBody','singerReturn','kronosBody','pianoBody','clapsBody','guitarParts','bassBody','guitarTab',
 'loopDock','countInControls','metronome','livePulseControls','vocalEdges','chordPitchControls','soundKeyControl','bandDock','hearOpening','chartAutoScroll'].map(id=>{
 const home=document.createComment(id);$(id).before(home);return [id,home];
}));
function placePianoKey(){
 const control=$('soundKeyControl'),home=readerHomes.get('soundKeyControl');
 if(reader.open&&inScoreView())$('pianoKey').after(control);
 else if(reader.open&&lyricView==='melodies'&&!song?.pitchCue)$('melodyTools').append(control);
 else if(home.nextSibling!==control)home.after(control);
}
let readerNative=false,deferredAudio=null,audioDemand=null,libraryLoad=null,readerExitUrl=null;
const pendingReaderSteps=[];
const sheetKey=s=>s.id+'/'+(s.referenceId||'playlist');
async function getBandChart(){
 const token=revision,selected=song;
 if(bandClock?.token===token)return bandClock;
 let plan;
 if(selected.pitchCue)plan={bars:[{n:0,label:'Starting pitches',t:null}],signature:'00000000'};
 else{
  const [book,entry]=await Promise.all([leadBook(selected),lyricsFor(selected).catch(()=>null)]);
  const raw=book.recordings?.[sheetKey(selected)];
  if(token!==revision)return null;
  if(!raw||raw.sourceVersion!==selected.tracks.map(t=>t.sha256).join(':'))throw Error('No matching measure map for this recording.');
  plan=MeleteBandSync.chart(performanceSheet(raw),edit,entry);
  if(!plan.bars.length)throw Error('This recording has no mapped measures.');
 }
 return bandClock={...plan,token,song:selected.id,ref:formKey||'playlist',edited:!!edit};
}
function clearBandCue(){bandHere=null;bandMark?.removeAttribute('data-band-current');bandLane?.removeAttribute('data-band-stanza');bandMark=bandLane=null;}
function paintBandCue(){
 if(!bandHere||bandHere.plan.token!==revision)return;
 const b=bandHere.plan.bars[bandHere.index],body=$('leadBody'),selector='[data-measures~="'+b.n+'"]';
 const at=(rows)=>b.t==null?null:MeleteFullPracticeLyricFollow.activeRow(rows,b.t+.001)?.el;
 let next=null,lane=null;
 if(lyricView==='lead'){
  const timeRow=b.t==null?null:leadFollow.rows.find(r=>Number.isFinite(r.number)&&Math.abs(r.at-b.t)<.015);
  next=song.pitchCue?body.querySelector('.choir-cue'):body.dataset.format==='chords'?
   body.querySelector('.prose-measure[data-bar="'+b.n+'"]')||at(leadFollow.rows):
   body.querySelector(selector)||timeRow?.el||leadFollow.rows.find(r=>r.number===b.n)?.el;
  if(next?.querySelectorAll('.lead-lyrics[data-passes]').length>1)
   lane=next.querySelector('.lead-lyrics[data-passes="'+b.n+'"]')||next.querySelector('.lead-lyrics[data-passes~="'+b.n+'"]');
 }else if(lyricView==='lyrics'){
  const end=bandHere.plan.bars.slice(bandHere.index+1).find(bar=>bar.t!=null)?.t??Infinity;
  next=b.t==null?null:singerFollow.rows.find(r=>r.el&&r.at>=b.t-.001&&r.at<end)?.el||at(singerFollow.rows);
 }
 if(lane!==bandLane){bandLane?.removeAttribute('data-band-stanza');bandLane=lane;if(lane)lane.dataset.bandStanza='';}
 if(next===bandMark)return;
 bandMark?.removeAttribute('data-band-current');bandMark=next;
 if(next){next.dataset.bandCurrent='';if(!(lyricView==='lyrics'?singerFollow:leadFollow).pages.show(next))
  next.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
}
function applyBandBar(plan,index,broadcast){
 const b=plan?.bars[index];if(!b||plan.token!==revision||locked())return false;
 bandHere={plan,index};band.label(/^\d/.test(b.label)?'m. '+b.label:b.label);
 if(b.t!=null){
  lyricJump(b.t,revision,{preload:false});
  if(deferredAudio||loading){current=scoreToPlay(b.t);drawCursor();}
  if(reader.open){const t=waveTime(scoreToPlay(b.t));$('readerSeek').value=String(t);$('readerTime').textContent=clock(t);}
 }
 paintBandCue();
 if(broadcast)band.session.send({song:plan.song,ref:plan.ref,edited:plan.edited,n:b.n,signature:plan.signature});
 return true;
}
async function leaderHere(first){
 const plan=await getBandChart();if(!plan||band.session.role!=='lead')return;
 applyBandBar(plan,first?0:MeleteBandSync.nearest(plan.bars,pendingLyric?.token===revision?pendingLyric.t:playToScore(position())),true);
}
async function stepBand(delta,byVerse=false){
 if(band?.session.role!=='lead'||locked())return;
 const plan=await getBandChart();if(!plan||band.session.role!=='lead')return;
 const i=bandHere?.plan===plan?bandHere.index:MeleteBandSync.nearest(plan.bars,playToScore(position()));
 const to=byVerse?MeleteBandSync.verseStep(plan,i,delta):Math.min(plan.bars.length-1,Math.max(0,i+delta));
 if(!byVerse||to!==i)applyBandBar(plan,to,true);
}
function pointBand(target,pane){
 const plan=bandClock;if(plan?.token!==revision)return false;
 let n,time;
 if(pane===$('lyricBody')){
  time=target.closest('[data-time]')?.dataset.time;
 }else{
  const cell=target.closest('.lead-bar'),lane=target.closest('.lead-lyrics[data-passes]');
  const pass=target.closest('[data-performance-measure]')?.dataset.performanceMeasure;
  const lanes=lane?.dataset.passes.split(' ');
  if(cell)n=pass??(lanes&&!lanes.includes(cell.dataset.currentMeasure)?lanes[0]:cell.dataset.currentMeasure)??cell.dataset.measure;
  else n=target.closest('.prose-measure')?.dataset.bar??target.closest('.lead-form-step')?.dataset.bandMeasure??
   target.closest('.lead-counted-rest')?.dataset.measures.split(' ')[0];
  if(n==null&&target.closest('h3.lead-section'))n=target.closest('.prose-opening')?.querySelector('.prose-measure')?.dataset.bar;
  if(n==null)time=target.closest('.lead-form-step')?.dataset.time;
 }
 const i=n!=null?plan.bars.findIndex(b=>b.n===Number(n)):time!=null&&Number.isFinite(Number(time))?MeleteBandSync.nearest(plan.bars,Number(time)):-1;
 return i>=0&&applyBandBar(plan,i,true);
}
async function followBand(c,active){
 if(!active()||!catalog||locked()||playing||waitingPlay)return false;
 const base=catalog.songs.find(s=>s.id===c.song);
 if(!base)return false;
 if(c.song!==song?.id||c.edited!==!!edit)await choose(c.song,{bandEdit:c.edited});
 if(!active())return false;
 const plan=await getBandChart();
 return !!plan&&active()&&c.song===plan.song&&c.ref===plan.ref&&c.edited===plan.edited&&c.signature===plan.signature&&
  applyBandBar(plan,plan.bars.findIndex(b=>b.n===c.n),false);
}
async function singerRow(id){
 if(readerIndex)return readerIndex.choirSlides[id]||(await pageFor(id))?.slides;
 singerRequest??=Book.read('full-practice-slide-lyrics.json',{cache:'no-store'}).then(r=>{
  if(!r.ok)throw Error('Lyrics download unavailable');return r.json();
 }).catch(e=>{singerRequest=null;throw e;});
 return (await singerRequest).songs.find(s=>s.id===id);
}
async function showSinger(selected,token){
 const run=++singerRun;
 singerBody.dataset.for=sheetKey(selected);singerBody.setAttribute('aria-busy','true');singerBody.textContent='Loading lyrics…';
 try{
  const row=await singerRow(selected.id);
  if(run!==singerRun||token!==revision)return;
  const edition=Singer.editionFor(row,selected.referenceId||'playlist');
  if(!edition)throw Error();
  singerEdition=edition;
  const matched=edition.vocal===selected.tracks.find(t=>t.id==='vocals')?.playback?.sha256;
  singerFollow.reset(Singer.render(singerBody,edition,(t,exact=false)=>lyricJump(Math.max(0,exact?t:t-.15),token,{preload:!reader.open}),matched,edit?.tail?.entrances?.[0]));
  syncHarmonyColors();
  $('audienceCue').textContent=Singer.audience[edition.mode];
  $('singerBeatKey').hidden=!edition.slides.some(slide=>slide.some(row=>row[4]?.beat));
  $('downloadAllLyrics').disabled=false;$('copySongLyrics').disabled=!!edition.externalLyrics;
  singerBody.setAttribute('aria-label',selected.title+' lyrics');
  highlightLyrics(position());
  paintBandCue();
  scheduleTabArrival();
 }catch{
  if(run===singerRun){singerBody.textContent='Lyrics unavailable for this recording.';delete singerBody.dataset.for;}
 }finally{if(run===singerRun)singerBody.removeAttribute('aria-busy');}
}
let copyTimer;
function copyState(done){
 const b=$('copySongLyrics');b.innerHTML='<i data-lucide="'+(done?'check':'copy')+'"></i>';icons();
 $('singerFeedback').textContent=done?'Formatted lyrics copied.':'';
}
$('copySongLyrics').onclick=async()=>{
 if(!singerEdition)return;
 const edition=singerEdition;
 try{
  if(!await Singer.copyLyrics(edition,document))throw Error();
  if(edition===singerEdition){clearTimeout(copyTimer);copyState(true);copyTimer=setTimeout(()=>copyState(false),1600);}
 }catch{status('Could not copy lyrics. Select the text to copy, or download the Markdown.',true);}
};
$('downloadAllLyrics').onclick=async()=>{
 try{const text=readerIndex?await Book.read('2026-solstice-lyrics.md').then(r=>{if(!r.ok)throw Error('Lyrics download unavailable');return r.text();}):Singer.setMarkdown(await singerRequest);
 download(new Blob([text],{type:'text/markdown;charset=utf-8'}),'2026-solstice-lyrics.md');}catch(e){setError(e);}
};
$('downloadSlides').onclick=async function(){
 const feedback=$('slideFeedback');
 this.disabled=true;this.setAttribute('aria-busy','true');feedback.textContent='Preparing PowerPoint…';
 try{
  await Book.feature('projector');
  download(await MeleteFullPracticeProjector.exportDeck(singerRow,Singer),'2026-solstice-slides.pptx');
  feedback.textContent='PowerPoint ready.';
 }catch(e){feedback.textContent='PowerPoint export failed. Try again.';setError(e);}
 finally{this.disabled=false;this.removeAttribute('aria-busy');}
};
// A screen offset alone cannot survive folding. Anchor to the performed bar,
// using the current pass when several performances share the same printed bar.
function leadReadingAnchor(){
 const body=$('leadBody'),scroll=leadFollow.nested()?body:leadFollow.outer(),pane=body.getBoundingClientRect();
 const port=scroll===window?null:scroll.getBoundingClientRect();
 const top=Math.max(0,pane.top,port?.top??0),bottom=Math.min(innerHeight,pane.bottom,port?.bottom??innerHeight);
 if(bottom<=top)return null;
 const visible=b=>{const r=b.getBoundingClientRect();return r.right>pane.left&&r.left<pane.right&&r.bottom>top+1&&r.top<bottom-1;};
 const t=pendingLyric?.token===revision?pendingLyric.t:playToScore(position());
 const row=MeleteFullPracticeLyricFollow.activeRow(leadFollow.rows,t);
 if(row&&row!==leadFollow.rows[0]&&visible(row.el))return {at:row.at,y:row.el.getBoundingClientRect().top,scroll};
 const overview=body.querySelector('.lead-overview');
 if(overview&&overview.getBoundingClientRect().top>=top-1)return null;
 if(!overview){
  const line=leadFollow.rows.find(r=>visible(r.el));
  return line?{at:line.at,y:line.el.getBoundingClientRect().top,scroll}:null;
 }
 const cell=[...body.querySelectorAll('.lead-bar:has(.lead-number[data-time])')].find(visible);
 return cell?{at:Number(cell.querySelector('.lead-number').dataset.time),y:cell.getBoundingClientRect().top,scroll}:null;
}
function inConcertLyrics(at){return !form?.rendered||!!edit||form.contains(at);}
function performanceSheet(source){return form&&!form.rendered&&!edit?source:MeleteFullPracticeLead.displaySheet(source,false);}
function drawLead({sheet,entry,token},reflow=false){
 const body=$('leadBody'),anchor=reflow&&leadReadingAnchor();
 const editing=!!circleEditor?.active,prose=!editing&&layoutValue('leadChordLyrics')===true&&!song.instrumental;
 const wasProse=body.dataset.format==='chords',base=performanceSheet(sheet);
 const view=circleEditor?.project(base)??base,edition=view.id||'';
 leadHasHarmony=C.hasRoles(entry.performance)||Object.values(view.songbook?.spans||{}).some(spans=>spans.length);
 syncHarmonyColors();
 if(view.chordKey)body.dataset.symbolKey=view.chordKey;else delete body.dataset.symbolKey;
 $('leadDisplay').dataset.format=prose?'chords':'grid';setPressed('leadChordLyrics',prose);
 voicings.hide();
 const rows=MeleteFullPracticeLead.render(body,view,entry,t=>lyricJump(t,token,{preload:!reader.open}),
  t=>lyricJump(t,token,{preload:false}),false,prose,inConcertLyrics);
 leadGuitarGrips=view.guitarGrips||null;
 if(reflow)leadFollow.rows=rows;else leadFollow.reset(rows);
 if(prose)entrances.clear();
 else if(reflow&&!wasProse&&body.dataset.edition===edition)entrances.redraw();
 else entrances.mount(view,sheetKey(song)+(edition?'#'+edition:''));
 body.dataset.edition=edition;
 body.setAttribute('aria-label',song.title+' lead sheet, '+sheet.status);
 circleEditor?.mount();
 transposeLead();syncCapo();
 if(anchor){
  const target=(MeleteFullPracticeLyricFollow.activeRow(rows,anchor.at+.00001)||rows[0])?.el;
  if(target){if(prose)leadFollow.pages.fit();
   if(!leadFollow.pages.show(target))anchor.scroll.scrollBy({top:target.getBoundingClientRect().top-anchor.y,behavior:'instant'});}
 }
 highlightLyrics(position());
 paintBandCue();
 scheduleTabArrival();
}
const choirControls='.cue-ink,.choir-chord,#readerPlay,#keysPreview';
function cueNote(ink,e,target=e.target){
 const hit=target?.closest('[data-midi]');if(hit&&ink.contains(hit))return hit;
 if(!e.type.startsWith('pointer'))return null;
 let best=null,distance=Infinity;
 for(const g of ink.querySelectorAll('[data-midi]')){
  const r=g.querySelector('.notehead').getBoundingClientRect(),d=Math.hypot(e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2);
  if(d<distance){distance=d;best=g;}
 }
 return best;
}
function bindChoirHolds(){
 const inputs=new Map();
 const target=e=>song?.pitchCue&&e.target.closest?.(choirControls);
 function paint(){
  for(const note of $('leadBody').querySelectorAll('.cue-ink [data-midi]')){
   const on=[...inputs.values()].some(h=>!h.note||h.note===note);
   note.classList.toggle('is-playing',on);note.setAttribute('aria-pressed',String(on));
  }
 }
 function start(id,el,note){
  if(inputs.has(id)||el.disabled)return;
  const c=new AbortController();inputs.set(id,{c,el,note});paint();
  c.signal.addEventListener('abort',()=>{inputs.delete(id);paint();},{once:true});
  void keys.holdCue(note?Number(note.dataset.midi):null,c).then(()=>{
   const error=$('leadBody').querySelector('.cue-error');if(error&&song?.pitchCue)error.textContent=$('keysStatus').textContent;
  });
 }
 const end=id=>inputs.get(id)?.c.abort();
 document.addEventListener('pointerdown',e=>{
  end('assistive');
  const el=target(e);if(!el||e.button!==0)return;
  const ink=el.matches('.cue-ink'),note=ink?cueNote(el,e):null;if(ink&&!note)return;
  el.setPointerCapture(e.pointerId);start(e.pointerId,el,note);
 });
 document.addEventListener('pointermove',e=>{
  const held=inputs.get(e.pointerId);if(!held?.note)return;
  const target=document.elementFromPoint(e.clientX,e.clientY);
  if(!target||!held.el.contains(target)){end(e.pointerId);return;}
  const note=cueNote(held.el,e,target);
  if(note&&note!==held.note){end(e.pointerId);start(e.pointerId,held.el,note);}
 });
 for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,e=>end(e.pointerId),true);
 document.addEventListener('contextmenu',e=>{if(target(e))e.preventDefault();});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape')keys.cancelCues();
  const el=target(e);if(!el||![' ','Enter'].includes(e.key)||e.ctrlKey||e.metaKey||e.altKey)return;
  const ink=el.matches('.cue-ink'),note=ink?cueNote(el,e):null;if(ink&&!note)return;
  e.preventDefault();if(!e.repeat)start(e.code||e.key,el,note);
 });
 window.addEventListener('keyup',e=>{const id=e.code||e.key;if(inputs.has(id)){e.preventDefault();end(id);}},true);
 document.addEventListener('focusout',e=>{
  for(const [id,h] of inputs)if(typeof id==='string'&&(h.el===e.target||h.note===e.target))end(id);
 });
 document.addEventListener('click',e=>{
  const el=target(e);if(!el)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.detail!==0)return; // A real press already sounded, and has been released.
  const note=el.matches('.cue-ink')?e.target.closest('[data-midi]'):null;
  if(el.matches('.cue-ink')&&!note)return;
  const old=inputs.get('assistive');end('assistive');
  if(!old||old.el!==el||old.note!==note)start('assistive',el,note);
 },true);
 window.addEventListener('blur',keys.cancelCues);
 window.addEventListener('resize',keys.cancelCues);
 return e=>{if(!e.repeat)start(e.code||e.key,$('readerPlay'),null);};
}
async function showLead(selected,token){
 const body=$('leadBody'),run=++leadRun;
 if(selected.pitchCue){
  const cue=selected.pitchCue,fragment=$('choirCueTemplate').content.cloneNode(true),button=fragment.querySelector('button');
  fragment.querySelector('h2').textContent=selected.title;
  fragment.querySelector('.reference-duration').textContent='Ref '+Program.clock(Program.seconds(selected));
  const ink=fragment.querySelector('.cue-ink');
  ink.innerHTML=cue.svg; // Local, pre-engraved choir score.
  fragment.querySelector('.cue-notes').textContent=cue.notes.join('  ');
  const label='Play starting pitches: '+cue.notes.join(', ');button.title='Hold to hear '+cue.notes.join(', ');button.setAttribute('aria-label',label);
  const notes=[...ink.querySelectorAll('[data-midi]')];
  const hover=g=>notes.forEach(n=>n.classList.toggle('is-nearest',n===g));
  ink.onpointermove=e=>hover(cueNote(ink,e));ink.onpointerleave=()=>hover(null);
  body.dataset.for=sheetKey(selected);body.setAttribute('aria-label',selected.title+' choir starting pitches');
  body.replaceChildren(fragment);placeKeysLevel();icons();paintBandCue();return;
 }
 body.dataset.for=sheetKey(selected);body.setAttribute('aria-busy','true');body.textContent='Loading lead sheet…';
 try{
  const [book,entry]=await Promise.all([leadBook(selected),lyricsFor(selected)]);
  if(run!==leadRun||token!==revision)return;
  syncLyricDisplay();
  let sheet=book.version===1&&book.recordings?.[sheetKey(selected)];
  if(!MeleteFullPracticeLead.matches(sheet,selected,entry))throw Error();
  if(staffPart?.cueEdits&&sheet.band){
   const byBeat=c=>c.measure+':'+c.beat,cues=new Map(sheet.band.cues.map(c=>[byBeat(c),c]));
   for(const c of staffPart.cueEdits){const k=byBeat(c);if(c.omit)cues.delete(k);else cues.set(k,{...cues.get(k),...c});}
   sheet={...sheet,band:{...sheet.band,cues:[...cues.values()].sort((a,b)=>a.measure-b.measure||a.beat-b.beat)}};
  }
  const material={sheet,entry,token},circle=selected.id==='the-circle',openVerse=circle&&!stageOmits('editCircleChords')&&[4,5,6].includes(linkedCircleVerse);
  if(circle&&(openVerse||hasCircleDraft())){
   try{await circleFor(material);}catch(e){setError(e);}
   if(run!==leadRun||token!==revision)return;
  }
  drawLead(material);leadMaterial=material;$('editCircleChords').disabled=!circle;
  if(openVerse){const v=linkedCircleVerse;linkedCircleVerse=0;circleEditor?.open(v);}
 }catch{if(run===leadRun){body.textContent='No matching lead sheet for this recording.';delete body.dataset.for;}}
 finally{if(run===leadRun)body.removeAttribute('aria-busy');}
}
function resetChart(selected,token){
 circleEditor?.dispose();circleEditor=null;$('editCircleChords').disabled=true;
 pendingLyric=null;pendingReaderSteps.length=0;leadHasHarmony=false;leadMaterial=null;leadGuitarGrips=null;
 melodies?.clear();piano?.clear();
 singerRun++;singerEdition=null;singerFollow.reset();singerBody.replaceChildren();delete singerBody.dataset.for;singerBody.removeAttribute('aria-busy');
 $('copySongLyrics').disabled=$('downloadAllLyrics').disabled=true;$('audienceCue').textContent='';
 const lead=$('leadBody');leadRun++;entrances.clear();leadFollow.reset();lead.replaceChildren();delete lead.dataset.for;delete lead.dataset.key;lead.removeAttribute('aria-busy');
 restoreReaderLayout(selected.id);
 const params=new URL(location.href).searchParams;
 if(token===1){
  preferredView=params.get('view')||(params.get('part')==='guitar'?'tabs':null);
  if(preferredView==='melodies'&&['pitchbar','staff'].includes(params.get('notation')))prefs.melodyPitchbar=params.get('notation')==='pitchbar';
 }
 setLyricView(preferredView||prefs.lyricView||(prefs.tabSongs?.[selected.id]?'tabs':'lead'));
 if(token===1&&params.get('reader')==='1')openReader(false);
}
function referencePitch(s){
 const ref=s?.referencePitch;
 return ref&&ref.vocalSha256===s.tracks.find(t=>t.id==='vocals')?.playback?.sha256?ref:null;
}
function viewOptions(){
 const vocal=!song?.instrumental,views=['lead'];
 if(vocal)views.push('melodies');
 if(!song?.pitchCue&&staffPart?.view==='trio')views.push('trio');
 if(vocal)views.push('lyrics');
 if(MeleteFullPracticeKronos.available(song))views.push('keys');
 if(song?.pitchCue)return views;
 if(guitarScore())views.push('guitar1','guitar2');else if(song?.id==='auld-lang-syne'&&['playlist','james-taylor'].includes(song.referenceId||'playlist'))views.push('piano');
 if(staffPart&&staffPart.view!=='trio')views.push(staffPart.view);
 if(clapPart)views.push('claps');
 if(hasHarmony(song)||referencePitch(song))views.push('pitch');
 if(bassPart)views.push('bass');
 if(tabPart)views.push('tabs');
 return views;
}
let tabArrival=null;
const scoreClock=()=>pendingLyric?.token===revision?pendingLyric.t:playToScore(position());
for(const type of ['pointerdown','wheel','focusin','keydown'])document.addEventListener(type,e=>{
 if(tabArrival&&e.target.closest?.('#guitarParts,#leadBody,#lyricBody,#melodyBody,#pianoBody,#guitarTab,#clapsBody'))tabArrival=null;
},{capture:true,passive:true});
function scheduleTabArrival(){
 const req=tabArrival;
 if(!req||req.frame||req.token!==revision||req.view!==lyricView)return;
 req.frame=requestAnimationFrame(async()=>{
  req.frame=0;
  const current=()=>req===tabArrival&&req.token===revision&&req.view===lyricView;
  if(!current())return;
  const view=req.view,follow=view==='lead'?leadFollow:view==='lyrics'?singerFollow:null;
  let pane,target;
  if(follow){
   pane=follow.body;target=bandMark&&pane.contains(bandMark)?bandMark:MeleteFullPracticeLyricFollow.activeRow(follow.rows,scoreClock())?.el;
  }else if(guitarSide(view)){
   pane=$('guitarParts');
   if(guitarInk?.side!==guitarSide(view))return;
   target=guitarInk.mark(scoreClock());
  }else if(view==='melodies'){
   pane=$('melodyBody');target=melodies?.mark(scoreClock(),playing);
  }else if(view==='claps'){
   pane=$('clapsBody');const row=clapPart.jumps.findLastIndex(j=>j.time<=scoreClock());
   target=pane.querySelectorAll('figure')[Math.max(0,row)]?.querySelector('figcaption');
  }else if(view==='tabs'||inScoreView()){
   pane=view==='tabs'?tabBody:$('pianoBody');
   if(view!=='tabs'&&!pane.dataset.renderedKey)return;
   let plan;try{plan=await getBandChart();}catch{return;}
   if(!current()||!plan)return;
   const part=view==='tabs'?tabPart:staffPart?.view===view?staffPart:null;
   const n=MeleteFullPracticeLyricFollow.notationMeasure(part,plan,MeleteBandSync.nearest(plan.bars,scoreClock()));
   if(n!=null)target=pane.querySelector(view==='tabs'?'svg[data-bar="'+n+'"]':'[data-notation-bar="'+n+'"],[data-score-measure="'+n+'"]');
  }
  if(current()&&(!pane||MeleteFullPracticeLyricFollow.revealInPane(pane,target,follow?.pages)))tabArrival=null;
 });
}
function setLyricView(view,remember=false){
 voicings.hide();
 queueMicrotask(paintBandCue);
 const was=lyricView;
 if(guitarScore()&&['score','guitars','piano'].includes(view))view='guitar1';
 if(song?.id==='losing-it'&&view==='piano')view='keys';
 if(staffPart?.view==='trio'&&view==='duet')view='trio';
 const options=viewOptions();
 lyricView=options.includes(view)?view:'lead';
 const cue=lyricView==='lead'&&song&&!song.pitchCue&&song.season!=='Reserve'&&(song.hasTracks||song.tracks?.length);
 void openingCue.select(cue?song.id:null,song?.title);
 if(was!==lyricView)stopChartScroll();
 $('chartAutoScroll').hidden=!!song?.pitchCue||!['lead','lyrics'].includes(lyricView);
 if(was==='lead'&&lyricView!==was&&circleEditor?.active)circleEditor.close();
 if(was!==lyricView||tabArrival?.token!==revision)tabArrival=remember&&was!==lyricView?{view:lyricView,token:revision}:null;
 if(was!==lyricView&&song?.pitchCue)keys.cancelCues();
 if(was==='melodies'&&lyricView!==was)melodies?.cancelPreview();
 if(lyricView!==was){piano?.cancelPreview();cancelTabPreview();}
 if(guitarSide(was)&&lyricView!==was)cancelGuitarPreview?.();
 const hardware=lyricView==='keys'&&!combinedKeys();
 const claps=lyricView==='claps';
 $('clapsBody').hidden=!claps;
 const tabs=lyricView==='tabs',lyrics=lyricView==='lyrics',bass=lyricView==='bass',pitch=lyricView==='pitch',music=lyricView==='melodies',guitars=guitarSide(lyricView),keysView=inScoreView(),name=$('lyricView').querySelector('[data-view="'+lyricView+'"]').textContent;
 $('guitarParts').hidden=!guitars;
 if(guitars){
  $('guitarParts').setAttribute('aria-labelledby',lyricView+'Tab');
  $('guitarParts').querySelector('.part-xml').hidden=guitars!=='left';
 }
 $('lyricSheet').dataset.view=reader.dataset.view=lyricView;
 $('leadBody').hidden=lyricView!=='lead';$('leadDisplay').hidden=lyricView!=='lead'||!!song?.pitchCue;$('guitarTab').hidden=$('tabDisplay').hidden=!tabs;
 $('leadChordLyrics').hidden=!!song?.instrumental||!!song?.pitchCue;
 $('editCircleChords').hidden=song?.id!=='the-circle';
 $('lyricView').hidden=options.length<2;$('chordPitchControls').hidden=hardware||lyrics||bass||pitch||music||keysView||claps||!!song?.pitchCue;singerBody.hidden=$('singerTools').hidden=$('singerReading').hidden=!lyrics;
 syncSingerTheme();
 $('kronosBody').hidden=!hardware;
 $('kronosTab').setAttribute('aria-controls',combinedKeys()?'pianoBody':'kronosBody');
 $('losingKeysPatch').hidden=!combinedKeys();
 if(combinedKeys())MeleteFullPracticeKronos.show($('losingKeysInstructions'),song,keys.catalog);
 $('pianoBody').hidden=!keysView;
 $('songRehearsalCue').hidden=lyricView!==staffPart?.view||!$('songRehearsalCue').childElementCount;
 syncPianoLoop();
 placePianoKey();
 $('melodyBody').hidden=$('melodyTools').hidden=!music;
 $('bassBody').hidden=!bass&&!pitch;
 syncPitchMode();
 if(was==='lead'&&was!==lyricView)leadFollow.update(0,false);
 if(was==='lyrics'&&!lyrics)singerFollow.update(0,false);
 $('lyricHeading').textContent=name;$('lyricHeading').classList.add('sr-only');
 document.querySelectorAll('[data-panel="display"]').forEach(b=>{b.hidden=hardware||bass||pitch||keysView||claps||!!song?.pitchCue&&lyricView==='lead';});
 for(const button of $('lyricView').querySelectorAll('button')){
  const on=button.dataset.view===lyricView;
  button.hidden=!options.includes(button.dataset.view);
  button.setAttribute('aria-selected',String(on));button.classList.toggle('is-active',on);button.tabIndex=on?0:-1;
 }
 syncHarmonyColors();syncViewPill();
 const jump=$('jumpLyrics'),label=[...jump.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());
 if(label)label.textContent=name;jump.title='Jump to '+name.toLowerCase();
 if(hardware)MeleteFullPracticeKronos.show($('kronosBody'),song,keys.catalog);
 else if(tabs)drawTab();
 else if(guitars)void showGuitarSets();
 else if(claps)showClaps();
 else if(keysView)showInstrumentScore();
 else if(music)void showMelodies().then(scheduleTabArrival);
 else if(bass||pitch){if(pitchView.available)pitchView.move(pendingLyric?.token===revision?scoreToPlay(pendingLyric.t):presentationPosition(),playing,true);}
 else if(lyrics){if(song&&singerBody.dataset.for!==sheetKey(song))void showSinger(song,revision);else highlightLyrics(position());}
 else if(song&&$('leadBody').dataset.for!==sheetKey(song))void showLead(song,revision);
 else{refitLead();highlightLyrics(position());}
 syncCapo();
 if(remember){preferredView=prefs.lyricView=lyricView;persist();}
 const url=new URL(location.href);
 url.searchParams.delete('part');url.searchParams.set('view',lyricView);
 if(pitch&&hasHarmony(song)&&pitchPart==='reference')url.searchParams.set('pitch','reference');else url.searchParams.delete('pitch');
 if(!pitch||!hasHarmony(song)||pitchPart!=='harmony')url.searchParams.delete('entry');
 if(url.href!==location.href)Book.writeHistory('replaceState',history.state,'',url);
 scheduleTabArrival();
}
function syncViewPill(){
 const pill=$('lyricView'),active=pill.querySelector('[aria-selected="true"]'),thumb=pill.querySelector('.pill-thumb');
 if(!active||!pill.offsetParent)return;
 thumb.style.width=`${active.offsetWidth}px`;thumb.style.transform=`translateX(${active.offsetLeft}px)`;
}
$('lyricView').onclick=e=>{
 const views=viewOptions(),next=views.length===2?views[1-views.indexOf(lyricView)]:e.target.closest('button')?.dataset.view;
 if(views.includes(next))setLyricView(next,true);
};
$('lyricView').onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 e.preventDefault();const views=viewOptions(),i=views.indexOf(lyricView);
 setLyricView(e.key==='End'?views.at(-1):e.key==='Home'?views[0]:views[(i+(e.key==='ArrowRight'?1:-1)+views.length)%views.length],true);
 $('lyricView').querySelector('[aria-selected="true"]').focus({preventScroll:true});
};
new ResizeObserver(syncViewPill).observe($('lyricView'));
const leadBody=$('leadBody');
let syncLeadSpacing;
function spacingRequest(){const n=layoutValue('leadBeatSpacing');return Number.isInteger(n)&&n>=1&&n<=300?n:100;}
function refitLead(){const metrics=MeleteFullPracticeLead.fit(leadBody,spacingRequest());syncLeadSpacing?.(metrics);
 if(leadBody.dataset.format==='chords')leadFollow.pages.schedule(true);}
let leadPaneWidth=-1;
new ResizeObserver(([entry])=>{
 const width=entry.contentRect.width;if(width===leadPaneWidth)return;
 leadPaneWidth=width;if(width>0)refitLead();
}).observe(leadBody);
document.fonts?.addEventListener('loadingdone',refitLead);
function placeSongArrows(){
 const prev=$('readerPrev'),next=$('readerNext'),pick=$('readerSongPicker'),badge=$('readerCapo');
 if(!reader.open&&document.fullscreenElement===document.documentElement){
  if(badge.nextElementSibling!==$('capoChoice'))$('capoChoice').before(badge);
 }else if(badge.parentElement!==pick)pick.append(badge);
 if(!Book.portable&&!reader.open&&document.fullscreenElement===document.documentElement){
  const anchor=$('pocketNav').offsetWidth?$('pickSong'):$('programList').querySelector('.play-set-link');
  if(anchor.nextElementSibling!==prev)anchor.after(prev,next);
 }else if(pick.previousElementSibling!==prev){pick.before(prev);pick.after(next);}
}
let programOrder=[],readingCue=null;
function neighbor(step){
 const order=reader.open?programOrder:catalog.songs;
 const i=order.findIndex(s=>s.id===(readingCue||song).id);
 return order[(i+step+order.length)%order.length];
}
function readerControls(){
 for(const id of ['readerPrev','readerNext'])$(id).disabled=!song||locked();
 if(!song)return;
 for(const [id,step,dir] of [['readerPrev',-1,'Previous'],['readerNext',1,'Next']]){
  const b=$(id),item=neighbor(step),label=dir+' '+(item.kind==='Spoken'?'speech':item.kind?'pause':'song')+': '+item.title;
  if(b.title===label)continue;
  b.title=label;b.setAttribute('aria-label',label);
  const name=b.querySelector('span');name.textContent=item.title;
  if(item.kind){
   const icon=document.createElement('i');icon.dataset.lucide=item.kind==='Spoken'?'book-open':'pause';
   name.prepend(icon);window.lucide?.createIcons({root:name});
  }
 }
 if(!reader.open)return;
 const pick=$('readerSong');
 if(!pick.length)for(const s of programOrder){
  const label=s.kind?(s.kind==='Spoken'?'Speech: ':'')+s.title+' ('+Program.duration(s)+')':s.title;
  pick.add(new Option(label,s.id));
 }
 pick.value=(readingCue||song).id;
 pick.disabled=locked();
 if(readingCue)return;
 const b=$('readerPlay'),cue=!!song.pitchCue,cancel=!!waitingPlay||!!leadIn&&!recording;
 const label=cue?'Play starting pitches':waitingPlay?'Cancel buffering':cancel?'Cancel count-in':playing?'Pause recording':retryAudio?'Retry playback':'Play recording';
 b.disabled=locked()||!cue&&(loading||!deferredAudio&&!retryAudio&&!buffers.length);
 b.title=cue?'Hold to hear the starting chord':label;b.setAttribute('aria-label',label);b.setAttribute('aria-busy',String(!cue&&loading));
 b.dataset.playing=String(!cue&&(playing||cancel));
 $('readerTransport').hidden=cue;$('readerTransport').classList.toggle('count-only',!buffers.length||loading);
 const bar=$('readerSeek'),length=waveDuration()||Program.seconds(song);
 bar.hidden=$('readerTime').hidden=cue;bar.max=length||1;bar.disabled=cue||locked()||!length||!!retryAudio;
}
function setReaderFocus(on,focusButton=true){
 if(song?.pitchCue)keys.cancelCues();
 const panel=$('readerPanel'),url=new URL(location.href);
 panel.toggleAttribute('data-focus',on);$('readerFocusExit').hidden=!on;
 syncVisualPulse();
 for(const f of [leadFollow,singerFollow])f.pages.schedule();
 if(on)url.searchParams.set('focus','1');else url.searchParams.delete('focus');
 if(url.href!==location.href)Book.writeHistory('replaceState',history.state,'',url);
 if(focusButton)$(on?'readerFocusExit':'readerFocus').focus({preventScroll:true});
 if(!on)syncViewPill();
}
$('readerFocus').onclick=()=>setReaderFocus(true);
$('readerFocusExit').onclick=()=>setReaderFocus(false);
function openReader(userInitiated){
 if(reader.open||!song)return;
 if(song.pitchCue)keys.cancelCues();
 rangeControl.cancel();
 if(userInitiated)Book.writeHistory('pushState',{...history.state,chartReaderEntry:true},'',location.href);
 $('readerViewTools').append($('lyricView'),$('hearOpening'),$('chartAutoScroll'),$('songSoloist'),$('markHarmonyCue'),$('leadDisplay'),$('tabDisplay'),$('singerTools'),$('melodyTools'));
 $('readerContent').append($('leadBody'),$('leadReturn'),singerBody,$('singerReturn'),$('melodyBody'),$('kronosBody'),$('pianoBody'),$('clapsBody'),$('guitarParts'),$('bassBody'),$('guitarTab'));
 $('readerTransport').append($('livePulseControls'),$('loopDock'),$('countInControls'),$('vocalEdges'));$('readerOptions').append($('chordPitchControls'));
 $('readerPlay').after($('metronome'));
 $('readerFooter').querySelector('.reader-scrub').append($('bandDock'));
 reader.showModal();placeSingerReading();syncSingerTheme();syncStageMode();placeSongArrows();placeSongPulse();placeKeysLevel();placePianoKey();readerControls();syncViewPill();piano?.refresh();
 $('readerError').textContent=$('status').classList.contains('error')?$('status').textContent:'';
 $('readerError').hidden=!$('readerError').textContent;
 const url=new URL(location.href);url.searchParams.set('reader','1');Book.writeHistory('replaceState',history.state,'',url);
 const cue=programOrder.find(c=>c.kind&&c.id===url.searchParams.get('speech'));
 if(cue)selectProgram(cue.id);
 if(url.searchParams.get('focus')==='1')setReaderFocus(true);else $('readerClose').focus({preventScroll:true});
 if(lyricView==='lead')refitLead();else if(lyricView==='bass')pitchView.move(presentationPosition(),playing,true);else fitTab();
 if(userInitiated&&nativeStageAvailable()&&!document.fullscreenElement)
  $('readerPanel').requestFullscreen?.().catch(()=>{});
}
function resumeAudioLoad(){
 if(deferredAudio){const load=deferredAudio;deferredAudio=null;audioDemand=load();update();}
 return audioDemand;
}
async function readerPlayback(){
 if($('readerPlay').disabled||song?.pitchCue)return;
 await play({countIn:true});
}
$('openChartReader').onclick=()=>openReader(true);
function closeReader(){if(reader.open)reader.close();finishReaderClose();}
$('readerClose').onclick=closeReader;
reader.oncancel=e=>{
 e.preventDefault();
 if($('readerPanel').hasAttribute('data-focus')){setReaderFocus(false);return;}
 closeReader();
};
reader.onclose=()=>{if(!reader.open)finishReaderClose();};
function finishReaderClose(){
 if(!$('readerContent').childElementCount)return;
 clearSpeech();
 stopChartScroll();
 if(song?.pitchCue)keys.cancelCues();
 if(document.fullscreenElement===$('readerPanel'))void document.exitFullscreen().catch(()=>{});
 readerNative=false;pendingReaderSteps.length=0;
 $('readerPanel').removeAttribute('data-focus');$('readerFocusExit').hidden=true;
 for(const [id,home] of readerHomes)home.after($(id));
 placeSingerReading();
 syncSingerTheme();
 syncStageMode();placeSongArrows();placeSongPulse();syncVisualPulse();
 piano?.refresh();clearResetNotice();
 placeKeysLevel();
 if(lyricView==='lead')refitLead();else if(lyricView==='bass')pitchView.move(presentationPosition(),playing,true);else fitTab();
 syncViewPill();$('openChartReader').focus({preventScroll:true});
 const url=new URL(location.href),pop=history.state?.chartReaderEntry&&url.searchParams.has('reader');
 url.searchParams.delete('reader');url.searchParams.delete('focus');url.searchParams.set('view',lyricView);url.hash=song.id;
 if(pop){readerExitUrl=url.href;history.back();}else Book.writeHistory('replaceState',history.state,'',url);
 requestRangeArt();
}
function followSongUrl(url){
 const id=url.hash.slice(1),linkedEdit=url.searchParams.get('edit');
 if(!song||!catalog.songs.some(s=>s.id===id))return;
 if(id!==song.id||url.searchParams.has('ref')||form&&!!edit!==(stageOmits('concertEdit')||linkedEdit!=='0'))void choose(id,{linkedEdit});
}
window.addEventListener('hashchange',()=>followSongUrl(new URL(location.href)));
window.addEventListener('popstate',()=>{
 if(readerExitUrl){Book.writeHistory('replaceState',history.state,'',readerExitUrl);readerExitUrl=null;return;}
 const url=new URL(location.href);
 if(reader.open&&!url.searchParams.has('reader'))closeReader();
 else if(reader.open)setReaderFocus(url.searchParams.get('focus')==='1',false);
 else if(!reader.open&&url.searchParams.get('reader')==='1'&&song){
  preferredView=url.searchParams.get('view')||preferredView;
  setLyricView(preferredView||lyricView);
  openReader(false);
 }
 followSongUrl(url);
});
document.addEventListener('fullscreenchange',()=>{
 syncStageMode();placeSongArrows();readerControls();
 if(document.fullscreenElement===$('readerPanel'))readerNative=true;
 else if(readerNative&&reader.open){
  readerNative=false;
  if($('readerPanel').hasAttribute('data-focus'))setReaderFocus(false);else closeReader();
 }
});
function clearSpeech(){
 if(!readingCue)return;
 readingCue=null;
 $('readerPanel').removeAttribute('data-speech');
 $('readerSpeech').hidden=true;$('readerSpeech').replaceChildren();
 const url=new URL(location.href);url.searchParams.delete('speech');
 Book.writeHistory('replaceState',history.state,'',url);
}
function selectProgram(id){
 if(!song||locked())return;
 const cue=programOrder.find(c=>c.id===id);
 if(!cue)return;
 if(!cue.kind){void choose(id);return;}
 if(programDialog.open)closeProgram();
 if(!reader.open)openReader(true);
 // Keep the loaded song separate from the reader's place in the program.
 ++selectionTicket;pendingReaderSteps.length=0;
 stopChartScroll();stopLiveClick();keys.cancelCues();void openingCue.select(null);
 if(playing||waitingPlay||leadIn)stop();
 readingCue=cue;
 $('readerPanel').setAttribute('data-speech',id);
 const article=$('readerSpeech');article.hidden=false;
 void Program.showReading(article,cue,Book.read);
 readerControls();
 const url=new URL(location.href);url.searchParams.set('speech',id);
 Book.writeHistory('replaceState',history.state,'',url);
 article.focus({preventScroll:true});
}
function stepReader(d){selectProgram(neighbor(d).id);}
$('readerPrev').onclick=()=>stepReader(-1);$('readerNext').onclick=()=>stepReader(1);
{
 const pick=$('readerSong');pick.onchange=e=>selectProgram(e.target.value);
 let pointerPick=false;
 pick.addEventListener('pointerdown',()=>{pointerPick=true;});
 pick.addEventListener('keydown',()=>{pointerPick=false;});
 pick.addEventListener('blur',()=>{pointerPick=false;});
 pick.addEventListener('change',()=>{if(pointerPick)pick.blur();});
}
$('readerPlay').onclick=()=>void readerPlayback();
$('readerSeek').oninput=e=>{$('readerTime').textContent=clock(Number(e.target.value));};
$('readerSeek').onchange=e=>lyricJump(playToScore(playTime(Number(e.target.value))),revision);
function lyricJump(t,token,{preload=true}={}){
 if(token!==revision||locked())return;
 pendingReaderSteps.length=0;
 if(deferredAudio&&!playing||loading){
  pendingLyric={token,t};
  if(lyricView==='lead')MeleteFullPracticeLead.markForm($('leadBody'),t);
  if(lyricView==='melodies')melodies?.mark(t,false);
  if(guitarSide(lyricView))guitarInk?.mark(t);
  if((lyricView==='bass'||lyricView==='pitch')&&pitchView.available){
   current=scoreToPlay(t);pitchView.move(current,false,true);
  }
  current=scoreToPlay(t);drawCursor();highlightLyrics(current);
  return;
 }
 if(duration())seek(scoreToPlay(t));
}
function highlightLyrics(t){
 t=playToScore(t);
 if(lyricView==='melodies'){melodies?.mark(pendingLyric?.token===revision?pendingLyric.t:t,playing);return;}
 if(lyricView==='lyrics'){singerFollow.update(t,playing,!recording);return;}
 if(guitarSide(lyricView)){guitarInk?.mark(pendingLyric?.token===revision?pendingLyric.t:t);return;}
 if(lyricView==='lead'){
  MeleteFullPracticeLead.markForm($('leadBody'),pendingLyric?.token===revision?pendingLyric.t:t);
  leadFollow.update(t,playing,!recording);return;
 }
}
function referenceCues(selected){
 if(readerIndex)return pageFor(selected.id).then(p=>p.cues[sheetKey(selected)]);
 referenceCueRequest??=Book.read('full-practice-reference-cues.json').then(r=>{
  if(!r.ok)throw Error('Recording cues unavailable');return r.json();
 }).catch(e=>{referenceCueRequest=null;throw e;});
 return referenceCueRequest.then(rows=>{
  const cues=rows[selected.id+'/'+selected.referenceId];
  if(!cues)throw Error('No cues for the selected recording');return cues;
 });
}
function lyricsFor(selected){
 if(selected.referenceId)return referenceCues(selected).then(c=>c.lyrics);
 if(readerIndex)return pageFor(selected.id).then(p=>p.lyrics);
 lyricRequest??=Book.read('full-practice-lyrics.json').then(r=>{
  if(!r.ok)throw Error('Lyrics unavailable');return r.json();
 }).catch(e=>{lyricRequest=null;throw e;});
 return lyricRequest.then(rows=>rows[selected.id]);
}
function recordingPulse(selected){
 if(selected.rehearsalPulse)return selected.rehearsalPulse;
 if(selected.referenceId)return referenceCues(selected).then(c=>c.beats);
 if(readerIndex)return pageFor(selected.id).then(p=>p.beats);
 beatCatalog??=readBook('full-practice-beats.json',6000).catch(()=>{beatCatalog=null;return {};});
 return beatCatalog.then(b=>b.songs?.[selected.id]);
}
$('jumpLyrics').onclick=()=>{$('lyricSheet').scrollIntoView({block:'start'});$(lyricView==='claps'?'clapsBody':inScoreView()?'pianoBody':lyricView==='keys'?'kronosBody':lyricView==='tabs'?'tabBody':lyricView==='lyrics'?'lyricBody':lyricView==='melodies'?'melodyBody':guitarSide(lyricView)?'guitarParts':'leadBody').focus({preventScroll:true});};
const localRows=new Map();
let guitarSetsRequest,guitarInk,cancelGuitarPreview;
const audibleStems=()=>T.soloMix(mix,soloIds,'stem:');
async function showGuitarSets(){
 const selected=song,token=revision,side=guitarSide(lyricView),body=$('guitarPartScores'),state=$('guitarSetsState');
 if(!side)return;
 try{
  await Promise.all([Book.feature('melodies'),Book.feature('guitar')]);if(token!==revision||side!==guitarSide(lyricView))return;
  guitarSetsRequest??=Promise.all(['timber-hearth-guitars','timber-hearth-left'].map(name=>readBook('scores/'+name+'.json',10000)))
   .then(([sets,picking])=>({...sets,picking})).catch(e=>{guitarSetsRequest=null;throw e;});
  const [book,engine]=await Promise.all([guitarSetsRequest,MeleteSingerMelodies.engraver(),Book.assetUrl(body.dataset.notation).then(src=>import(new URL(src,document.baseURI).href))]);
  if(token!==revision||guitarSide(lyricView)!==side)return;
  if(book.source!==selected.tracks.find(t=>t.id==='guitar')?.sha256)throw Error('Wrong recording');
  const display=pitchDisplay('Eb'),audioShift=shift(),width=body.clientWidth,tab=guitarTabPosition(),compact=config().guitarStacks!==false,stamp=[token,side,display.shift,audioShift,width,tab?.shift,tab?.capo,compact].join(':');
  $('guitarSetKey').textContent=display.label;
  if(!width||guitarInk?.stamp===stamp)return;
  cancelGuitarPreview??=MeleteGuitarParts.bindPreview(body,scoreTone,t=>lyricJump(t,revision,{preload:!reader.open}));
  cancelGuitarPreview();
  const mark=MeleteGuitarParts.render(body,book,side,engine,display.shift,width,t=>lyricJump(t,token,{preload:!reader.open}),tab,audioShift,compact);
  guitarInk={stamp,width,side,mark};state.textContent='';highlightLyrics(position());scheduleTabArrival();
 }catch(e){if(token===revision&&guitarSide(lyricView)===side){guitarInk=null;state.textContent=e.message||'Guitar score unavailable.';body.replaceChildren();}}
}
new ResizeObserver(()=>{if(guitarSide(lyricView)&&$('guitarPartScores').clientWidth!==guitarInk?.width)void showGuitarSets();}).observe($('guitarPartScores'));
const audibleLanes=()=>T.soloMix(lanes,soloIds);
const recordingVersion=()=>song?.tracks.map(t=>t.sha256||t.file).join(':')||'';
const sourceVersion=()=>(song?.overdubClock||recordingVersion())+(edit&&!edit.rendered?'#edit:'+edit.id:'');
const recordingTuning=()=>song?.tuning?.sourceVersion===recordingVersion()?song.tuning:null;
const activeLane=()=>lanes.find(l=>l.id===targetId);
const locked=()=>busy||recording||finishing||!!recorder?.recovery();
const canAddTrack=()=>!!song?.tracks?.length&&!song.pitchCue&&!Book.portable&&!document.body.hasAttribute('data-cached-reader')&&!locked();
const setError=e=>status(e.message||String(e),true);
let saved={},prefs={songs:{},device:'',deviceExplicit:false,sing:false,loop:false,click:true,clickLevel:50,visualPulse:false,countInBeats:4,scale:100,stretch:100,lyricHarmony:true,lyricChords:true};
Book.seed();
try{saved=JSON.parse(localStorage.getItem(KEY)||'{}');prefs={...prefs,...JSON.parse(localStorage.getItem(PREF)||'{}')};}catch{}
function readBandKeyReset(raw){
 try{
  const fresh=MeleteBandKeyReset.prefs(raw===undefined?localStorage.getItem(PREF):raw);
  MeleteBandKeyReset.sync(prefs,fresh); // Preserve legacy reset/export data without changing the open song.
 }catch{}
}
window.addEventListener('storage',e=>{if(e.key===PREF)readBandKeyReset(e.newValue);});
window.addEventListener('pageshow',()=>readBandKeyReset());
// The old length menu stored Off as zero. Keep that choice on upgrade.
if(typeof prefs.countIn!=='boolean')prefs.countIn=prefs.countInBeats!==0;
delete prefs.countInBeats;
// A shared rehearsal link overrides this session, not the recipient's stored defaults.
const pulseParams={countIn:'countin',click:'metronome'},linkedPulse={};
for(const [key,param] of Object.entries(pulseParams)){
 const value=new URL(location.href).searchParams.get(param);
 if(value==='0'||value==='1')linkedPulse[key]=value==='1';
}
const pulseOn=key=>linkedPulse[key]??prefs[key];
function changePulse(key,on){
 prefs[key]=on;
 if(Object.hasOwn(linkedPulse,key)){
  linkedPulse[key]=on;const url=new URL(location.href);url.searchParams.set(pulseParams[key],on?'1':'0');Book.writeHistory('replaceState',history.state,'',url);
 }
}
let layoutSong=null,linkedLayout={};
const restoreReaderNumbers=[];
// Older browsers stored these at the root. Keep those values as defaults for uncustomized songs.
function layoutValue(key){return linkedLayout[key]??prefs.songs[layoutSong]?.layout?.[key]??prefs[key];}
function saveLayout(key,value){
 if(!layoutSong)return;
 delete linkedLayout[key];
 const cfg=prefs.songs[layoutSong]??={};cfg.layout??={};cfg.layout[key]=value;
 persist();
}
function restoreReaderLayout(id){
 if(layoutSong!==id){
  const url=new URL(location.href),p=url.searchParams;
  linkedLayout={};
  if(layoutSong===null&&['grid','chords'].includes(p.get('format')))linkedLayout.leadChordLyrics=p.get('format')==='chords';
  if(layoutSong!==null)p.delete('format');
  p.delete('compact');
  if(url.href!==location.href)Book.writeHistory('replaceState',history.state,'',url);
  layoutSong=id;
 }
 for(const restore of restoreReaderNumbers)restore();
 syncLyricDisplay();
}
function readerNumber(id,options,apply,afterChange){
 const el=$(id),ctl=practiceNumber(el,options);
 restoreReaderNumbers.push(()=>{ctl.setValue(layoutValue(id)??options.defaultValue,false);apply?.(ctl.value());});
 el.oninput=()=>{const value=ctl.value();saveLayout(id,value);apply?.(value);afterChange?.();};
 return ctl;
}
setPressed('countIn',pulseOn('countIn'));
const defaultCount=()=>song?.id==='auld-lang-syne'?2:4;
const beatLabel=n=>n+(n===1?' beat':' beats');
const beatCount=practiceNumber($('countInBeats'),{values:[1,2,3,4,5,6,7,8],defaultValue:defaultCount,clickStep:1,pixelsPerStep:10,format:beatLabel,aria:beatLabel});
const audioLoader=new MeleteFullPracticeLoader.Loader();
const icons=()=>window.lucide?.createIcons(),clock=t=>`${Math.floor(Math.max(0,t)/60)}:${String(Math.floor(Math.max(0,t)%60)).padStart(2,'0')}`;
const duration=()=>buffers.length?Math.min(...buffers.map(b=>b.duration)):previewDuration;
const config=()=>prefs.songs[song?.id]||{};
const pulseApi=MeleteFullPracticeClick,dial=window.MeletePulseDial&&new MeletePulseDial.Dial($('songPulse'));
function syncVisualPulse(){
 const on=prefs.visualPulse===true;
 setPressed('visualPulse',on);$('visualPulse').title=on?'Hide visual pulse':'Show visual pulse';
 dial?.setEnabled(on&&!document.hidden&&!$('readerPanel').hasAttribute('data-focus'));
}
bindToggle('visualPulse',on=>{prefs.visualPulse=on;syncVisualPulse();persist();});
document.addEventListener('visibilitychange',syncVisualPulse);
syncVisualPulse();
function livePreset(){
 const opening=window.MeleteOpeningMeters?.[song?.id],measured=pulseApi.liveTempos[song?.id];
 if(!measured||opening?.openingOverride)return opening;
 return {...opening,bpm:measured.bpm,unit:measured.unit,source:'Band rehearsal.'+(measured.note?' '+measured.note:'')};
}
let liveClock=null,liveArmed=false,liveGeneration=0;
const liveBpm=practiceNumber($('liveBpm'),{
 values:Array.from({length:pulseApi.liveMax-pulseApi.liveMin+1},(_,i)=>i+pulseApi.liveMin),
 defaultValue:()=>livePreset()?.bpm??pulseApi.liveMin,clickStep:1,pixelsPerStep:4,
 format:v=>v+' BPM',aria:v=>v+' beats per minute ('+(livePreset()?.unit??'quarter')+' note)'
});
function selectLiveTempo(){
 const spec=livePreset(),saved=config().liveBpm,bpm=pulseApi.validLiveBpm(saved)?saved:spec?.bpm;
 dial?.select(song?.id,spec?.meter?spec:null,bpm);
 $('visualPulse').hidden=!dial||!spec?.meter;placeSongPulse();
 $('livePulseControls').hidden=!spec;if(!spec)return;
 liveBpm.setValue(bpm,false);
 const title='Opening: '+spec.unit+' note = '+spec.bpm+' BPM. '+spec.source;
 $('liveBpm').dataset.help=$('liveBpm').title=title+' Right-click to reset.';
 $('liveClick').title='Play a steady click without the recording. '+title;
}
function stopLiveClick(){
 ++liveGeneration;liveArmed=false;liveClock?.stop();setPressed('liveClick',false);
}
function alignLiveClick(){
 if(!dial?.frame){liveClock.start(liveBpm.value(),clickLevel.value()/100);return;}
 const now=performance.now(),heard=P.outputTime(ctx,now);
 const next=dial.nextClick(now+1000*(ctx.currentTime-heard+.02));
 liveClock.start(liveBpm.value(),clickLevel.value()/100,heard+(next-now)/1000);
}
$('liveClick').onclick=async()=>{
 if(liveArmed){stopLiveClick();return;}
 if(!livePreset()||playing||waitingPlay||locked())return;
 const token=++liveGeneration;liveArmed=true;setPressed('liveClick',true);
 try{
  await ensureAudio();if(token!==liveGeneration)return;
  liveClock??=new pulseApi.LiveClick(ctx,master);
  alignLiveClick();
 }catch(e){if(token===liveGeneration){stopLiveClick();setError(e);}}
};
$('liveBpm').oninput=()=>{
 const spec=livePreset();if(!spec)return;
 const cfg=prefs.songs[song.id]??={},bpm=liveBpm.value();
 if(bpm===spec.bpm)delete cfg.liveBpm;else cfg.liveBpm=bpm;
 if(dial?.spec)dial.tempo(bpm);if(liveArmed&&liveClock)alignLiveClick();persist();
};
const keysLevel=practiceNumber($('keysLevel'),{values:Array.from({length:41},(_,i)=>i*5),defaultValue:100,clickStep:10,pixelsPerStep:5,format:v=>v+'%',aria:v=>v+'%'});
if(Number.isFinite(prefs.keysLevel))keysLevel.setValue(prefs.keysLevel,false);
const keys=MeleteFullPracticeKeys.bind({route:$('keysRoute'),patch:$('keysPatch'),preview:$('keysPreview'),connect:$('keysConnect'),input:$('keysInput'),message:$('keysStatus'),
 level:keysLevel.value(),saved:id=>prefs.songs[id]?.keyboardPatch,save:(id,n)=>{prefs.songs[id]={...prefs.songs[id],keyboardPatch:n};persist();}});
const holdReaderChord=bindChoirHolds();
$('keysLevel').oninput=()=>{prefs.keysLevel=keysLevel.value();keys.setLevel(prefs.keysLevel);persist();};
const rate=()=>speed.value(),shift=()=>transpose.value();
const position=()=>playing?(phoneOutput?.position()??L.position(Math.min(deck?.job&&!deck.job.finished?deck.job.next:Infinity,current+Math.max(0,ctx.currentTime-started)*playRate),playLoopStart,playEnd,playLoop)):current;
const phoneOutput=(navigator.maxTouchPoints>0||/Android|iPhone|iPad/i.test(navigator.userAgent))?new MeleteFullPracticeListen.Output({
 pause:()=>{if(!recording)stop();},end:()=>{if(playing)stop();}
}):null;
function listenSnapshot(transport){
 if(!playing&&!transport||recording||!song||!buffers.length&&!deferredAudio)return null;
 if(!transport&&prefs.sing&&pitchView.available&&!document.hidden)return null;
 const tracks=audibleLanes().filter(l=>l.on&&l.level>0&&l.clips.length),stems=audibleStems(),t=recordingTuning(),edges=edgeSettings();
 const {loop,start,end,speed}=transport??{loop:playLoop,start:playLoopStart,end:playEnd,speed:playRate};
 const p={from:loop?start:0,end,loop,rate:speed,shift:shift()-deliveredShift,
  laneShift:shift(),tuning:t?.correctionCents??0,tuningUntil:t?.untilSeconds,edges:edges&&{intro:edges.intro,outro:edges.outro},
  version:sourceVersion(),click:pulseOn('click')&&!clickTrack?.unavailable&&clickTrack?.times.length?clickLevel.value()/100:0};
 // Everything that changes audible samples, including trims and recording edits.
 const key=JSON.stringify([song.id,formKey,selectedKeyPath,deck.ids,stems.map(m=>[m.on,m.level,m.channel]),tracks,p]);
 // A playlist mix is only interchangeable with an unmodified, complete band mix.
 // In particular a split lead vocal with its harmony muted is not the original vocal.
 const original=song.tracks.map(t=>t.id),guides=(song.guides||[]).map(t=>t.id);
 const band=(!form||!!edit)&&!tracks.length&&edges?.intro==null&&
  stems.every(m=>original.includes(m.id)?m.on&&m.level===1&&!m.channel:guides.includes(m.id)&&(!m.on||!m.level))&&
  original.every(id=>stems.some(m=>m.id===id))?
  {id:song.id,ref:song.referenceId||'playlist',shift:shift(),end:listeningEnd(null)}:null;
 return {...p,key,band,buffers,stream:streamEntry,ids:deck.ids,concertIds:[...(deck.concertIds||[])],mix:stems,
  grid:clickTrack.grid,times:clickTrack.times,lanes:tracks,wav:id=>recorder.wav(id)};
}
function restoreLiveListen(){
 if(!phoneOutput?.file||!playing)return;
 const t=position(),bypassLoop=!playLoop;stop();current=t;void play({bypassLoop,interactive:true});
}
const systemMedia=navigator.mediaSession;
function mediaState(state){
 if(!systemMedia||!song)return;
 try{
  if(state==='playing')systemMedia.metadata=new MediaMetadata({title:song.title,artist:song.referenceLabel||'Solstice rehearsal',album:'2026 Solstice'});
  systemMedia.playbackState=state;
  if(playEnd>0)systemMedia.setPositionState?.({duration:playEnd,playbackRate:rate(),position:Math.min(playEnd,Math.max(0,position()))});
 }catch{}
}
if(systemMedia)for(const [action,handler] of Object.entries({
 play:()=>{if(!playing&&!waitingPlay&&!locked())void play();},pause:()=>{if(!recording&&(playing||waitingPlay||phoneOutput?.active))stop();},
 stop:()=>{if(!recording)stop();},seekto:e=>{if(Number.isFinite(e.seekTime))seek(e.seekTime);},
 seekbackward:e=>seek(position()-(e.seekOffset||10)),seekforward:e=>seek(position()+(e.seekOffset||10))
}))try{systemMedia.setActionHandler(action,handler);}catch{}
const loopRange=()=>L.range(loopState,bars,duration());
const activeLoop=()=>loopState.enabled?loopRange():null;
function edgeSettings(){
 let cues=MeleteFullPracticeAudio.vocalEdges(song);
 if(!cues)return null;
 if(form?.tail)cues=edit?{...cues,outro:form.tail.end/form.rate,cutOutro:false,basis:'end'}:{...cues,cutOutro:false};
 if(edit&&!edit.rendered)cues={...cues,onset:scoreToPlay(cues.onset),entry:scoreToPlay(cues.entry),outro:scoreToPlay(cues.outro)};
 const saved=config().edges?.[C.recordingKey(song)],options=saved?.vocalSha256===cues.vocalSha256?saved:{};
 return {cues,intro:options.muteIntro&&cues.onset>0?cues.onset:null,
  outro:(options.cutOutro??cues.cutOutro)&&cues.basis!=='end'?cues.outro:null};
}
function listeningEnd(region){
 const cut=edgeSettings()?.outro,d=duration();
 if(cut==null)return region?.end??d;
 const whole=!!region&&region.end>=d-.002&&region.start<=(bars[0]?.start??0)+.002;
 const lastDub=audibleLanes().reduce((end,l)=>l.on&&l.level>0?Math.max(end,T.segments(l,sourceVersion(),d).at(-1)?.to??0):end,0);
 return MeleteFullPracticeAudio.listenEnd(d,cut,region,whole,lastDub);
}
function syncEdges(disabled){
 const e=edgeSettings(),el=$('vocalEdges'),ref=form?.full??Program.seconds(song||{}),b=$('concertEdit');
 el.hidden=!e&&ref==null&&!form;
 b.hidden=!form;b.disabled=locked()||loading;setPressed('concertEdit',!!edit);
 b.title=b.dataset.help=(edit?'Turn off to hear the full recording.':'Turn on to skip the concert cuts.')+
  (form?' Cut: '+form.cuts.map(([a,z])=>clock(a)+'–'+clock(z)).join(', ')+'.':'');
 $('includeIntro').hidden=$('includeOutro').hidden=!e;
 $('referenceDuration').hidden=ref==null;
 $('referenceDuration').textContent=ref==null?'':(edit?'Edit '+Program.clock(edit.seconds)+' · ':'')+'Ref '+Program.clock(ref);
 const d=waveDuration(),style=$('mixer').style;
 normalListeningEnd=duration()?listeningEnd(null):0;
 style.setProperty('--intro-mask',d&&e?.intro!=null?100*waveTime(e.intro)/d+'%':'0%');
 style.setProperty('--outro-mask',d&&e?.outro!=null?100*waveTime(e.outro)/d+'%':'100%');
 if(!e)return;
 const {cues}=e;
 for(const [id,t,exists,included,description] of [
  ['includeIntro',cues.onset,cues.onset>0,e.intro==null,e.intro==null?'Mute the reference band until the first sung syllable.':'Play the reference band before the first sung syllable.'],
  ['includeOutro',cues.outro,cues.basis!=='end',e.outro==null,e.outro==null?'Skip the reference outro, keeping any later overdub.':'Play the full reference outro.']]){
  const b=$(id);b.textContent=(id==='includeIntro'?'Intro ':'Outro ')+clock(t);b.disabled=disabled||!exists;
  setPressed(id,exists&&included);b.dataset.help=b.title=exists?description:(id==='includeIntro'?'Singing starts at the beginning.':'Singing continues to the end.');
 }
}
function setConcertEdit(on,at){
 if(!form||locked()||loading)return;
 const resume=playing||!!waitingPlay;
 void choose(song.id,{linkedEdit:on?'1':'0',transition:{at,resume}});
}
$('concertEdit').onclick=()=>setConcertEdit(!edit,waveTime(presentationPosition()));
for(const [button,setting] of [['includeIntro','muteIntro'],['includeOutro','cutOutro']])bindToggle(button,include=>{
 const e=edgeSettings();if(!e||locked()||loading)return;
 const resume=playing;stop();
 const cfg=config(),value={vocalSha256:e.cues.vocalSha256,muteIntro:e.intro!=null,cutOutro:e.outro!=null,[setting]:!include};
 prefs.songs[song.id]={...cfg,edges:{...cfg.edges,[C.recordingKey(song)]:value}};persist();update();renderRuler();
 if(resume){const end=listeningEnd(activeLoop());if(current>=end)seek(end,{startPlayback:false});else void play();}
});
function saveLoop(){
 if(song){const c=config(),loop={...loopState,sourceVersion:sourceVersion()};
  if(taylorShapes())loop.barRevision=2;
  prefs.songs[song.id]=edit&&!edit.rendered?{...c,editLoops:{...c.editLoops,[formKey]:loop}}:
   song.referenceId?{...c,referenceLoops:{...c.referenceLoops,[song.referenceId]:loop}}:{...c,loop};
 }
 persist();
}
const introLoopOn=()=>loopState.enabled&&L.mode(loopState,bars)==='bars'&&(loopState.start??1)===1&&loopState.end===10;
function syncPianoLoop(){
 const b=$('pianoLoop');b.hidden=!combinedKeys();
 if(!b.hidden){b.disabled=locked()||loading||(!deferredAudio&&bars.length<10);setPressed('pianoLoop',introLoopOn());}
}
$('pianoLoop').onclick=async()=>{
 const token=revision;
 if(deferredAudio&&!bars.length)await resumeAudioLoad();
 if(token!==revision||song?.id!=='losing-it'||bars.length<10||locked()||loading)return;
 const off=introLoopOn();
 editLoop(s=>{
  if(off)return {...s,enabled:false};
  current=bars[0].start;
  return {...s,mode:'bars',start:1,end:10,enabled:true};
 });
 drawCursor();pitchView.move(current,playing,true);
};
function syncLoop(){
 const selected=loopRange(),active=!!activeLoop();
 const unit=L.mode(loopState,bars),timed=unit==='time';
 $('loopControls').dataset.unit=unit;$('loopUnit').hidden=!bars.length;
 $('loopUnit').setAttribute('aria-checked',String(timed));
 for(const side of ['start','end']){
  const button=$('loop'+(side==='start'?'Start':'End')),n=loopState[side];
  const value=Number.isFinite(n)?(timed?L.timeLabel(n):String(n)):'';
  button.textContent=value||(side==='start'?'Start':'End');
  button.classList.toggle('is-set',!!value);
  const text=`Set loop ${side} to ${timed?'playhead time':'selected measure'+(side==='end'?' (inclusive)':'')}${value?`; currently ${value}`:''}. Hold to clear; ${side==='start'?'[':']'} sets this endpoint.`;
  button.title=text;button.dataset.help=text;button.setAttribute('aria-label',text);
  button.disabled=locked()||loading||!duration();
 }
 $('loop').setAttribute('aria-pressed',String(active));
 syncPianoLoop();
 $('loop').setAttribute('aria-label',active?'Disable loop; keep endpoints':'Enable loop');
 pitchView.setLoop(selected,active);renderRuler();
}
function editLoop(edit){
 if(locked()||loading||!duration())return;
 const resume=playing,t=presentationPosition();stop();loopState=edit(loopState,t);saveLoop();syncLoop();
 if(resume)void play();
}
function setLoopPoint(side){editLoop((s,t)=>L.mode(s,bars)==='time'?L.timePoint(s,side,t,duration()):L.point(s,side,L.at(bars,t).number));}
function clearLoop(){editLoop(s=>({mode:L.mode(s,bars),start:null,end:null,enabled:false}));}
function toggleLoop(){editLoop(s=>loopRange()?{...s,enabled:!s.enabled}:L.whole(s,bars,duration()));}
$('loopUnit').onclick=()=>editLoop(s=>L.switchMode(s,bars,duration()));
function renderRuler(){
 const row=$('measureRulerRow'),svg=$('measureRuler'),d=duration();row.hidden=!d;
 if(!d){svg.replaceChildren();return;}
 const timed=L.mode(loopState,bars)==='time';row.firstElementChild.textContent=timed?'Time':'Measures';
 svg.setAttribute('aria-label',timed?'Recording time in minutes and seconds':'Recording measure map');
 row.style.minWidth=`${Math.max(100,prefs.stretch)}%`;
 const width=svg.clientWidth||600,ns='http://www.w3.org/2000/svg',frag=document.createDocumentFragment(),x=t=>t/waveDuration()*width;
 svg.setAttribute('viewBox',`0 0 ${width} 24`);
 const add=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;frag.append(e);};
 for(const [a,z] of edit?.cuts||[])add('rect',{x:x(a),y:0,width:x(z-a),height:24,class:'form-cut'});
 const selected=loopRange();if(selected)add('rect',{x:x(waveTime(selected.start)),y:0,width:x(waveTime(selected.end,true)-waveTime(selected.start)),height:24,class:'practice-loop-band'+(loopState.enabled?'':' is-disabled')});
 let previous=-Infinity;
 if(timed){
  const step=[1,2,5,10,15,30,60,120,300].find(s=>x(s)>=48)||600;
  for(let t=0;t<waveDuration();t+=step){const left=x(t);add('line',{x1:left,x2:left,y1:18,y2:24});if(left+36<width)add('text',{x:left+2,y:13},clock(t));}
 }else for(const b of bars){const left=x(waveTime(b.start));add('line',{x1:left,x2:left,y1:18,y2:24});if(left-previous>=30&&left+4+String(b.number).length*7<width){add('text',{x:left+2,y:13},b.number);previous=left;}}
 const e=edgeSettings();if(e){
  for(const at of [e.cues.onset,e.cues.outro])add('line',{x1:x(waveTime(at)),x2:x(waveTime(at)),y1:15,y2:24,class:'vocal-edge'});
 }
 svg.replaceChildren(frag);
}
function status(text='',error=false){$('status').textContent=text;$('status').classList.toggle('error',error);
 $('readerError').textContent=error?text:'';$('readerError').hidden=!error;}
function persist(){if(song)saved[song.id]=[...mix,...(saved[song.id]||[]).filter(s=>!mix.some(v=>v.id===s.id))];try{readBandKeyReset();localStorage.setItem(KEY,JSON.stringify(saved));localStorage.setItem(PREF,JSON.stringify(prefs));}catch{}}
bindToggle('leadChordLyrics',on=>{
 saveLayout('leadChordLyrics',on);
 const url=new URL(location.href);url.searchParams.set('format',on?'chords':'grid');
 Book.writeHistory('replaceState',history.state,'',url);
 if(leadMaterial?.token===revision)drawLead(leadMaterial,true);
});
for(const [id,key] of Object.entries({leadNumbers:'leadNumbers',leadChords:'lyricChords',leadLyrics:'leadLyrics',leadHarmony:'lyricHarmony',leadInstruments:'leadInstruments'}))
 bindToggle(id,on=>{saveLayout(key,on);syncLyricDisplay();});
for(const [id,css,initial] of [['leadChordSize','--lead-chord-size',16],['leadLyricSize','--lead-lyric-size',13]]){
 readerNumber(id,{values:Array.from({length:31},(_,i)=>10+i),defaultValue:initial,clickStep:1,pixelsPerStep:6,format:v=>v+' px',aria:v=>v+' pixels'},
  v=>leadBody.style.setProperty(css,v+'px'),refitLead);
}
{
 const el=$('leadBeatSpacing'),tip=$('beatSpacingTip'),stops=[100];
 const manual=v=>v!==100||spacingRequest()!==100,format=v=>manual(v)?v+'%':'Auto';
 const help='Drag or scroll to change beat spacing. Click +10%. Right-click to reset to Auto.';
 const number=MeleteDragNumber(el,{values:stops,stepValues:()=>stops.slice(),defaultValue:100,clickStep:10,pixelsPerStep:4,
  format,aria:v=>manual(v)?v+' percent of automatic spacing':'Auto',resetOnDoubleClick:false});
 const commit=v=>{saveLayout('leadBeatSpacing',v);refitLead();};
 el.oninput=()=>commit(number.value());resettable(el,spacingRequest,commit,100);
 el.ondblclick=()=>commit(100);
 let atFloor=false,interacting=false,pointerOver=false,timer;
 function showLimit(){
  if(!atFloor||el.disabled||!el.getClientRects().length){hideLimit();return;}
  tip.hidden=false;
  const r=el.getBoundingClientRect(),b=tip.getBoundingClientRect();
  tip.style.left=Math.max(8,Math.min(r.left+(r.width-b.width)/2,innerWidth-b.width-8))+'px';
  tip.style.top=(r.bottom+b.height+6<=innerHeight?r.bottom+5:Math.max(4,r.top-b.height-5))+'px';
 }
 function hideLimit(){tip.hidden=true;}
 function peek(){if(atFloor){showLimit();clearTimeout(timer);timer=setTimeout(()=>{if(!pointerOver&&!el.matches(':focus-visible'))hideLimit();},1400);}}
 el.addEventListener('pointerenter',e=>{pointerOver=e.pointerType!=='touch';if(pointerOver)showLimit();});
 el.addEventListener('pointerleave',()=>{pointerOver=false;if(!interacting)hideLimit();});
 el.addEventListener('pointerdown',()=>{interacting=true;peek();});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,()=>{interacting=false;if(!pointerOver)peek();});
 el.addEventListener('focus',showLimit);el.addEventListener('blur',hideLimit);
 el.addEventListener('wheel',peek,{passive:true});
 syncLeadSpacing=metrics=>{
  el.disabled=!metrics;
  if(!metrics){atFloor=false;hideLimit();tip.textContent='';el.title=el.dataset.help=help;return;}
  const {min,max,percent,limit,auto}=metrics;
  if(stops[0]!==min||stops.at(-1)!==max)stops.splice(0,stops.length,...Array.from({length:max-min+1},(_,i)=>min+i));
  number.setValue(percent,false);
  const where=limit.layer==='grid'?'minimum beat grid (no limiting measure)':
   limit.layer+' in m'+limit.measure+(limit.printed===limit.measure?'':' (printed with m'+limit.printed+')');
  tip.textContent='Minimum '+min+'%: '+where+'.';
  atFloor=percent===min;
  const fullBar=percent===max&&max<300?' A full measure already spans this view.':'';
  el.dataset.help=el.title=tip.textContent+fullBar+' Auto: '+Number(auto.toFixed(1))+' px per quarter note. '+help;
  if(atFloor&&(pointerOver||interacting||el.matches(':focus-visible')))showLimit();else hideLimit();
 };
}
readerNumber('singerSize',{values:Array.from({length:39},(_,i)=>14+i),defaultValue:20,clickStep:1,pixelsPerStep:6,resetOnDoubleClick:false,format:v=>v+' px',aria:v=>v+' pixels'},
 v=>singerBody.style.setProperty('--singer-size',v+'px'),()=>singerFollow.pages.schedule(true));
const narrowReader=matchMedia('(max-width:650px)'),darkDevice=matchMedia('(prefers-color-scheme:dark)');
function placeSingerReading(){
 const controls=$('singerReading'),nav=$('pocketNav');
 if(reader.open){
  if(narrowReader.matches)$('lyricView').after(controls);
  else $('readerFocus').before(controls);
 }else if(!narrowReader.matches&&nav.offsetWidth){
  if(controls.parentElement!==nav)nav.append(controls);
 }else if(controls.parentElement===nav)readerHomes.get('singerReading').after(controls);
}
function syncSingerTheme(){
 // Preserve the stage's black default and the inline device theme until the singer chooses.
 const theme=prefs.singerTheme;
 if(lyricView==='lyrics'&&(theme==='light'||theme==='dark'))document.body.dataset.singerTheme=theme;
 else delete document.body.dataset.singerTheme;
 const light=theme?theme==='light':!reader.open&&!darkDevice.matches;
 setPressed('singerTheme',light);
 $('singerTheme').title='Switch lyrics to '+(light?'dark':'light')+' mode';
}
narrowReader.addEventListener('change',placeSingerReading);
darkDevice.addEventListener('change',syncSingerTheme);
bindToggle('singerTheme',light=>{prefs.singerTheme=light?'light':'dark';syncSingerTheme();persist();});
bindToggle('concertPitch',on=>{saveConcert(on);persist();transposeLyrics();});
resettable($('concertPitch'),()=>concertChoice()??'auto',v=>{saveConcert(v==='auto'?undefined:v);persist();transposeLyrics();},'auto');
bindToggle('interlinearTab',on=>{
 if(!guitarScore())return;
 prefs.songs[song.id]={...config(),interlinearTab:on};persist();
 if(guitarSide(lyricView))void showGuitarSets();
});
bindToggle('guitarStacks',on=>{
 if(!guitarSide(lyricView))return;
 prefs.songs[song.id]={...config(),guitarStacks:on};persist();void showGuitarSets();
});
const capo=practiceNumber($('capoFret'),{values:Array.from({length:12},(_,i)=>i),clickStep:1,pixelsPerStep:12,format:String,
 defaultValue:()=>song?.bandPitch?.capo??(song&&displayedChartKey()?C.pitchDisplay(song.id,displayedChartKey(),C.recordingShift({},song),true,undefined,song.referenceId).fret:0),aria:v=>v?'Fret '+v:'No capo'});
function setVisitCapo(fret,keepShapes,at=shift()){
 visitPitch.capo={fret,keepShapes,anchor:C.setSongShift({},song,at)};
}
$('capoFret').oninput=()=>{
 const key=displayedChartKey();if(!song||!key)return;
 setVisitCapo(capo.value(),pitchDisplay(key).keepShapes);
 if(!resetApplying)visitPitch.previewShapes=true;
 transposeLyrics();
};
$('keepShapes').onclick=()=>{
 const key=displayedChartKey();if(!song||!key)return;
 const d=pitchDisplay(key);setVisitCapo(d.fret,!d.keepShapes);syncCapo();
};
const speed=practiceNumber($('speed'),{values:Array.from({length:31},(_,i)=>(50+i*5)/100),defaultValue:1,clickStep:.05,wrapOnClick:true,pixelsPerStep:8,format:v=>`${Math.round(v*100)}%`,aria:v=>`${Math.round(v*100)}%`});
let transposeKey=null;
const transpose=new MeleteInfinitePager($('transpose'),{options:Array.from({length:25},(_,i)=>{
 const value=12-i,offset=value>0?'+'+value:String(value);
 return {value,get label(){return transposeKey?C.transposeChord(transposeKey,value,transposeKey)+' ('+offset+')':offset;}};
}),value:0});
resettable($('transpose'),()=>transpose.value(),v=>{transpose.setValue(v);$('transpose').dispatchEvent(new Event('input',{bubbles:true}));},()=>song?C.recordingShift({},song):0);
const axes=Object.fromEntries(['scale','stretch'].map(id=>[id,practiceNumber($(id),{values:Array.from({length:21},(_,i)=>50+i*10),defaultValue:100,clickStep:10,pixelsPerStep:8,format:v=>`${v}%`,aria:v=>`${v}%`})]));
axes.scale.setValue(prefs.scale,false);axes.stretch.setValue(prefs.stretch,false);
const clickLevel=practiceNumber($('clickLevel'),{values:Array.from({length:21},(_,i)=>i*5),defaultValue:50,clickStep:5,pixelsPerStep:8,format:v=>`${v}%`,aria:v=>`${v}%`});
clickLevel.setValue(prefs.clickLevel,false);
let notePreview=null,pendingPreview=null;
const rangeControl=MeleteFullPracticeRange.bind($('soloRange'),{
 transposeChord:C.transposeChord,openAudio:async()=>{await ensureAudio();return {ctx,output:master};},onError:setError,playFromCue,
 clockForCue:t=>MeleteFullPracticeRange.cueClock(t,edit)
});
async function previewPitch(note,interrupt=true,minimum=0){
 if(!note&&minimum&&pendingPreview){
  // Some touch browsers unlock audio on finger-up. Only finish a recent, deliberate tap.
  pendingPreview.tap={minimum,until:performance.now()+150};
  if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});
  return;
 }
 const req=pendingPreview=note?{revision,view:lyricView}:null;
 notePreview?.stop(note?0:minimum);notePreview=null;
 if(!note)return;
 rangeControl.cancel();if(interrupt)stop();
 try{await ensureAudio();if(req!==pendingPreview||req.revision!==revision||req.view!==lyricView||document.hidden||
   (req.tap&&performance.now()>req.tap.until))return;
  notePreview=MeleteFullPracticeRange.tone(ctx,master,note.pitch);
  if(req.tap){notePreview.stop(req.tap.minimum);notePreview=null;}
 }catch(e){if(pendingPreview===req)setError(e);}
 finally{if(pendingPreview===req)pendingPreview=null;}
}
const pitchView=new P.View({root:$('harmonyPractice'),viewport:$('harmonyViewport'),stage:$('harmonyStage'),score:$('harmonyScore'),canvas:$('harmonyTrace'),cursor:$('harmonyCursor'),phrases:$('harmonyPhrase'),stats:$('harmonyStats'),seek:t=>lyricJump(playToScore(t),revision,{preload:!reader.open}),preview:previewPitch,canPreview:()=>!locked(),chordName:C.transposeChord});
const sampler=new P.Sampler({observe:f=>pitchView.observe(f),wrap:()=>pitchView.begin(playLoopStart),fail:e=>{stopPitch();micCheck.fail(e.message);setError(e);}});
setPressed('harmonySing',prefs.sing);
function syncReferenceContour(){
 const on=(prefs.referenceContour??prefs.peteContour)!==false;
 const name=referencePitch(song)?.label||'Reference',button=$('referenceContour');
 setPressed('referenceContour',on);
 button.setAttribute('aria-label',name+"'s pitch contour");
 button.title=(on?'Hide ':'Show ')+name+"'s pitch contour";
 for(const el of $('harmonyStats').querySelectorAll('[data-f0-name]'))el.textContent=name;
}
bindToggle('referenceContour',on=>{prefs.referenceContour=on;syncReferenceContour();persist();});
$('harmonySing').dataset.help='Trace your microphone against your harmony while playing. No microphone monitoring. Record saves audio to the selected track; Sing alone does not.';
$('harmonyStats').dataset.help='Current pass only, excluding gaps between targets. Mean and median absolute error in cents; octaves count as the same pitch class. Tracked is separate from accuracy. Attack times are approximate, so transitions can contribute error.';
function syncPitchMode(forVocalTake=false){
 if(!song)return;
 if(pitchPartSong!==song.id){
  pitchPartSong=song.id;
  pitchPart=revision===1&&hasHarmony(song)&&openingPitchLink.searchParams.get('pitch')==='reference'?'reference':'harmony';
  if(linkedBandKey!==song.id)clearLinkedBandKey();
  if(firstPitchEntry!==song.id)firstPitchEntry=null;
 }
 const keepLoaded=pitchJob?.revision===revision&&pitchJob.mode==='reference';
 const needPitch=lyricView==='pitch'||lyricView==='bass'||forVocalTake||prefs.sing||
  (pitchJob?.revision===revision&&pitchJob.mode!=='none');
 const useReference=hasHarmony(song)?pitchPart==='reference':lyricView==='pitch'||!bassPart&&
  (forVocalTake||prefs.sing||keepLoaded||song.id==='old-devil-time');
 const mode=!needPitch?'none':referencePitch(song)&&useReference?'reference':
  bassPart?'bass':hasHarmony(song)?'harmony':'none';
 if(pitchJob?.revision===revision&&pitchJob.mode===mode)return;
 const job=pitchJob={revision,mode};
 sampler.stop();placePitch(mode);syncReferenceContour();
 harmonyReady=loadHarmony(song,job);
}
$('pitchPart').onchange=e=>{
 pitchPart=e.target.value;firstPitchEntry=null;setLyricView('pitch');
};
async function loadHarmony(selected,job){
 pitchView.setData(null);$('harmonySing').disabled=true;
 const active=()=>pitchJob===job&&job.revision===revision;
 if(job.mode==='none')return;
 const part=job.mode==='bass'&&bassPart,ref=job.mode==='reference'&&referencePitch(selected);
 try{
  await Book.feature('pitchDisplay');if(!active())return;
  P.dependencies(MeleteTakePitch,MeleteFullPracticePitchRows,MeleteRecordingF0);
  let data,core;
  if(ref){
   [data,core]=await Promise.all([
    Book.read(ref.href+'?v='+ref.version).then(r=>{if(!r.ok)throw Error('Vocal contour unavailable.');return r.json();}),
    Book.assetUrl($('harmonyPractice').dataset.intonation).then(src=>import(new URL(src,document.baseURI).href))
   ]);
  }else if(part){
   const r=await Book.read(part.href,{cache:'no-cache'});if(!r.ok)throw Error('Bass part unavailable.');
   data=await r.json();if(data.kind!=='bass')throw Error('Wrong bass part.');
  }else{
   harmonyRequest??=Book.read('full-practice-harmonies.json').then(r=>{if(!r.ok)throw Error('Harmony targets unavailable');return r.json();}).catch(e=>{harmonyRequest=null;throw e;});
   data=(await harmonyRequest).songs?.[selected.id];
  }
  if(!data||!active())return;
  const lyrics=part||ref?null:await lyricsFor(selected);if(!active())return;
  if(edit&&!edit.rendered&&data.phrases&&!part&&!ref){
   const ix=data.phrases.flatMap((p,i)=>p.times.every(t=>edit.contains(t))?[i]:[]);
   data={...data,seconds:edit.seconds,phrases:ix.map(i=>({...data.phrases[i],times:data.phrases[i].times.map(scoreToPlay)})),
    phraseCues:data.phraseCues&&ix.map(i=>data.phraseCues[i])};
  }
  if(ref){
   const tuning=recordingTuning();
   if(selected.tuning&&!tuning)throw Error('Vocal pitch tuning does not match this recording.');
   data={...data,shortLabel:ref.label,tuning:tuning||{correctionCents:0}};
   const note=$('harmonyStats').querySelector('[data-f0-source]');
   note.hidden=!data.sourceType;
   note.textContent=data.analysis?.splitCheck?.withinSemitonePct<60?'Layered voices; this trace cannot identify a single singer.':
    data.sourceType==='neural lead'||data.sourceType==='lead stem'?'Separated lead estimate; some harmony may remain.':
    data.sourceType==='stereo consensus'?'Stereo vocal estimate; harmonies may overlap.':data.sourceType==='vocal stem'?'Predominant voice; harmonies may overlap.':'';
  }
  pitchView.setData(data,selected.tracks.find(t=>t.id==='vocals')?.playback?.sha256,lyrics?.performance,core,ref?edit:null);
  if(job.mode==='harmony'&&!pitchView.notes.length)throw Error('Harmony targets do not match this recording.');
  if(!$('pitchPart').hidden)$('harmonyHeading').after($('pitchPart'));
  if(ref||job.mode==='harmony')$('bassState').textContent='';
  if(part){if(!pitchView.notes.length)throw Error('Bass part does not match this recording.');$('bassState').textContent='';}
  if(pitchView.available)$('note').textContent=(selected.note||'').replace(' No full-song notation or pitch scoring.','');
  pitchView.settings(prefs.scale,prefs.stretch,shift());pitchView.move(current,false,true);syncLoop();update();
  if(firstPitchEntry===selected.id&&job.mode==='harmony'&&lyricView==='pitch'){
   firstPitchEntry=null;
   if(!playing&&!current&&!pendingLyric)lyricJump(playToScore(Math.max(0,pitchView.notes[0].start-.8)),revision,{preload:false});
  }
  if(playing&&(prefs.sing||recording&&sampler.input)){
   if(!sampler.input&&!singInput&&!recording){try{await preparePitch();}catch{return;}}
   if(active()&&sampler.input&&playing){pitchView.begin(Math.max(leadIn?.target??0,presentationPosition()));sampler.start(pitchTransport());}
  }
 }catch(e){if(active()){$('bassState').textContent=e.message;pitchJob=null;}}
}
function pitchTransport(){return {anchor:started,from:current,rate:playRate,end:playEnd,loop:playLoop,loopStart:playLoopStart};}
function presentationPosition(){return phoneOutput?.position()??(playing&&ctx?P.sourceTime(P.outputTime(ctx),pitchTransport()):current);}
function stopPitch(){
 ++singGeneration;
 if(singInput||sampler.input||checkInput?.borrowed)micCheck.close();
 sampler.detach();pitchView.saveComp();
 if(pitchView.comp){pitchView.paintStats();if(pitchView.dirty&&pitchView.viewport.clientWidth)pitchView.paintTrace();}
 const input=singInput;singInput=null;
 input?.source?.disconnect();input?.stream?.getTracks().forEach(t=>t.stop());
 if(input?.context&&input.context.state!=='closed')void input.context.close().catch(()=>{});
}
async function selectedInput(constraints){
 try{return await I.acquire(navigator.mediaDevices,constraints,{device:prefs.device,explicit:prefs.deviceExplicit,allowOther:catalog?.microphone==='auto',selected:id=>{prefs.device=id;persist();}});}
 finally{void refreshMicrophones().catch(()=>{});}
}
async function preparePitch(borrowed=null,voiceDub=false){
 if((!prefs.sing&&!voiceDub)||!pitchView.available)return;
 const token=++singGeneration;
 try{
  let input=borrowed;
  if(!input){
   micCheck.close();input={context:new AudioContext({latencyHint:'interactive',sampleRate:48000})};singInput=input;
   await input.context.resume();if(token!==singGeneration)return;input.stream=await selectedInput(MeleteMicrophoneCheck.rawAudioConstraints(prefs.device));
   if(token!==singGeneration){input.stream.getTracks().forEach(t=>t.stop());return;}
   MeleteMicrophoneCheck.verifyRawInput(input.stream);input.source=input.context.createMediaStreamSource(input.stream);input.track=input.stream.getAudioTracks()[0];input.track.contentHint='music';
   await ensureRecorder();if(token!==singGeneration)return;
   input.latency=recorder.routes.read(await recorder.route({...input,playbackContext:ctx},prefs.device))?.seconds;
   if(token!==singGeneration)return;
  }
  await Book.feature('pitch');if(token!==singGeneration)return;
  await sampler.prepare(input,ctx);if(token!==singGeneration)return;
  await micCheck.start();
 }catch(e){if(token===singGeneration){stopPitch();micCheck.fail(e.message);setError(e);}throw e;}
}
bindToggle('harmonySing',async on=>{
 prefs.sing=on;persist();
 if(!prefs.sing){stopPitch();update();return;}
 if(phoneOutput?.file){restoreLiveListen();return;}
 if(playing){try{const o=recorder?.owned;await preparePitch(o?{source:o.source,context:o.context,track:o.track,latency:o.monitorLatency??o.latency}:null);
  if(playing&&prefs.sing){pitchView.begin(Math.max(leadIn?.target??0,presentationPosition()));sampler.start(pitchTransport());}
 }catch{}update();}
});
$('clearHarmony').onclick=()=>{
 if(pitchView.comp?.stats().mean!=null&&!confirm('Erase your saved pitch contour for this recording? Your audio tracks will stay.'))return;
 sampler.channel?.invalidate();pitchView.clear(presentationPosition());
};
$('followHarmony').onclick=()=>pitchView.move(presentationPosition(),playing,true);
function update(){
 openingCue.block(!!(playing||waitingPlay||leadIn||busy||recording||finishing));
 const ready=buffers.length>0,available=ready||!!deferredAudio,blocked=loading||busy||finishing,hold=blocked||recording||!!recorder?.recovery();
 syncEdges(hold||!available);
 rangeControl.setDisabled(locked(),!available&&!retryAudio&&!(loading&&audioDemand));
 syncPianoLoop();
 $('play').disabled=(!available&&!retryAudio)||blocked;$('play').setAttribute('aria-label',waitingPlay?'Cancel buffering':leadIn&&!recording?'Cancel count-in':playing?'Pause':retryAudio?'Retry playback':'Play');$('play').innerHTML=`<i data-lucide="${playing||waitingPlay?'pause':'play'}"></i>`;
 const recDisabled=!available||!!libraryError&&!libraryReady||blocked||!!recorder?.recovery();
 $('record').disabled=recDisabled;$('record').classList.toggle('recording',recording);$('record').innerHTML=`<i data-lucide="${recording?'square':'circle'}"></i><span>${recording?(leadIn?'Cancel':'Stop'):'Record'}</span>`;
 $('record').title=(recording?(leadIn?'Cancel count-in':'Stop recording'):'Record '+(activeLane()?.name||T.spec[$('trackKind').value].name))+' (R)';
 if(!recordBuffered())$('record').title='Buffering the backing for an uninterrupted recording';
 $('player').classList.toggle('counting-in',!!leadIn);$('countIn').disabled=busy||recording||finishing||!!leadIn;$('countInBeats').disabled=$('countIn').disabled||!pulseOn('countIn');
 $('countIn').title=(pulseOn('countIn')?'Disable':'Enable')+' preparatory beats before Play and Record';
 $('addTrack').disabled=$('trackKind').disabled=!canAddTrack();
 $('rewind').disabled=hold||!available;$('speed').disabled=hold;$('transpose').setAttribute('aria-disabled',String(hold));$('loop').disabled=hold||!available;$('micDevice').disabled=hold;
 for(const id of ['loopStart','loopEnd','loopUnit'])$(id).disabled=hold||!available;
 readerControls();
 $('checkMicrophone').disabled=hold;document.querySelectorAll('#songList button').forEach(b=>b.disabled=locked());
 $('openTimingCheck').disabled=locked()||playing||!!waitingPlay||!!leadIn;
 const chartSeek=reader.open&&pitchView.available&&(lyricView==='pitch'||lyricView==='bass');
 $('harmonySing').disabled=!pitchView.available||busy||finishing||(!ready||loading)&&!chartSeek||recording&&!!pitchView.comp;
 $('pitchPart').disabled=locked();
 $('harmonyPhrase').disabled=locked()||(!ready||loading)&&!chartSeek;$('micDevice').disabled=hold||!!singInput;
 for(const id of ['all','reharm','noVocals','playReharm'])$(id).disabled=loading||!ready;
 $('metronome').disabled=loading||!(chartPulse?.times.length||clickTrack?.times.length)||clickTrack?.unavailable;$('metronome').setAttribute('aria-pressed',String(pulseOn('click')));$('clickLevel').disabled=loading||!available;
 $('liveClick').disabled=!!(playing||waitingPlay||locked());
 $('undoDelete').disabled=hold;$('recovery').hidden=!recorder?.recovery();
 for(const dir of ['undo','redo']){
  const button=$(dir+'Recording'),clip=recordingEdits[dir],verb=dir==='undo'?'Undo':'Redo';
  const name=clip&&lanes.find(l=>l.id===(clip.trackId||'legacy:'+clip.id))?.name;
  button.disabled=hold||!libraryReady||!clip;
  button.title=clip?verb+' '+(name||'recording')+' #'+clip.number:verb+' recording';
  button.dataset.help=button.title+' ('+(dir==='undo'?'Ctrl/Cmd+Z':'Ctrl/Cmd+Shift+Z')+'). Original WAVs are retained.';
 }
 for(const [id,row] of localRows){
  const target=id===targetId,rolling=recording&&target;
  row.classList.toggle('is-target',target);row.classList.toggle('is-recording',rolling);
  const rec=row.querySelector('.lane-record');rec.disabled=recDisabled||(recording&&!target);
  const name=row.querySelector('.track-name');name.disabled=hold;
  rec.title=rolling?(leadIn?'Cancel count-in':'Stop recording'):'Record '+name.value;rec.setAttribute('aria-label',rec.title);
  if(rec.dataset.rolling!==String(rolling)){rec.dataset.rolling=String(rolling);rec.innerHTML=`<i data-lucide="${rolling?'square':'circle'}"></i>`;}
  row.querySelector('.delete-track').disabled=hold;row.querySelector('.track-timing').disabled=row.querySelector('.clip-gain').disabled=hold||!lanes.find(l=>l.id===id)?.clips.length;row.querySelector('.solo').disabled=loading||!ready;
 }
 icons();
}
function clearLead(cancel=true){const lead=leadIn;leadIn=null;if(cancel)lead?.cue?.cancel();$('count').textContent='';}
function recordBuffered(){return !streamEntry||streamEntry.complete||streamEntry.available/streamEntry.rate>=(activeLoop()?.end??duration())+.5;}
function beforeEntry(){return leadIn&&(leadIn.media?phoneOutput.file===leadIn.media&&phoneOutput.audio.currentTime<leadIn.media.plan.duration:ctx.currentTime<leadIn.punchAt);}
function stop(){playToken++;if(waitingPlay){waitingPlay.abort();waitingPlay=null;status(libraryError,!!libraryError);}current=beforeEntry()?leadIn.target:position();clearLead();const wasPlaying=playing;playing=false;playLoop=false;phoneOutput?.stop();if(wasPlaying)mediaState('paused');stopPitch();deck?.stop();layerAudio?.stop();clickTrack?.stop();update();drawCursor();}
function syncStemMix(){
 const out=audibleStems();deck?.mix(out);
 document.querySelectorAll('.mixer-stem').forEach((row,i)=>{
  const m=mix[i];if(!m||row.dataset.stem!==m.id)return;
  syncMixRow(row,m,'stem:'+m.id,out[i].on);
 });
}
function volumes(){syncStemMix();persist();}
async function ensureAudio(resume=true){if(!ctx){ctx=new AudioContext({sampleRate:24000});master=MeleteFullPracticeListen.limiter(ctx);master.connect(ctx.destination);
 ctx.addEventListener('sinkchange',()=>recorder?.routes.changed());
 transportBus=ctx.createGain();transportBus.connect(master);deck=new MeleteFullPracticeAudio.Deck(ctx,transportBus);
 deck.onHorizon=when=>{const g=transportBus.gain,now=ctx.currentTime;g.cancelScheduledValues(now);g.setValueAtTime(1,now);if(Number.isFinite(when))g.setValueAtTime(0,Math.max(now,when));};
 deck.onStarve=t=>{if(!playing)return;const bypassLoop=!playLoop;stop();current=t;drawCursor();void play({bypassLoop});};
 deck.onStreamError=e=>{stop();setError(e);};
 clickTrack=new MeleteFullPracticeClick.Click(ctx,transportBus);cueGain=ctx.createGain();cueGain.connect(transportBus);layerAudio=new T.Mixer(ctx,transportBus,id=>recorder.wav(id),setError);}if(resume)await ctx.resume();}
async function prepareClick(){if(!clickTrack?.times.length)return;try{await clickTrack.prepare();clickTrack.unavailable=false;}catch(e){clickTrack.unavailable=true;$('clickQuality').textContent='Click unavailable';$('clickQuality').title=e.message;update();}}
async function prepareMix(loop,exclude=null,end=duration(),loopStart=0){
 const tuning=recordingTuning();
 await deck.prepare(rate(),shift()-deliveredShift,false,tuning?.correctionCents??0,tuning?.untilSeconds);await prepareClick();
 await layerAudio.prepare(audibleLanes(),{version:sourceVersion(),rate:rate(),shift:shift(),end,loop,loopStart,exclude});
}
function startMix(at,loop,from=current,clickAt=at,clickFrom=from,end=duration(),loopStart=0){
 current=from;started=at;playRate=rate();playEnd=end;playLoop=loop;playLoopStart=loopStart;
 deck.start(at,current,playEnd,audibleStems(),loop,loopStart,edgeSettings());clickTrack.mix(pulseOn('click'),clickLevel.value()/100);clickTrack.start(clickAt,clickFrom,playEnd,playRate,loop,loopStart);
 layerAudio.start(at,current,audibleLanes());playing=true;
 pitchView.begin(pitchView.comp?clickFrom:current);if(sampler.input)sampler.start(pitchTransport());
}
function entryTiming(target,countIn,lookahead){
 const plan=MeleteFullPracticeClick.countPlan(clickTrack.grid,target,rate(),countIn&&pulseOn('countIn')?beatCount.value():0);
 const leadAt=ctx.currentTime+lookahead,from=Math.max(0,plan.from);
 return {target,plan,leadAt,from,mixAt:leadAt+(from-plan.from)/rate(),punchAt:leadAt+plan.duration};
}
function startWithEntry(entry,loop,end,loopStart=0){
 const {target,plan,leadAt,from,mixAt,punchAt}=entry;
 // Only the first pass has prep beats. The regular click starts at the target;
 // the stems can already be playing when counting into an interior measure.
 startMix(mixAt,loop,from,punchAt,target,end,loopStart);
 if(!plan.beats.length)return;
 const lead={target,punchAt};leadIn=lead;cueGain.gain.value=2*clickLevel.value()/100;
 $('count').textContent='Count-in';
 lead.cue=new MeleteRecording.CountIn(ctx,cueGain,plan,b=>{if(leadIn===lead)$('count').textContent=b.label+' / '+plan.beats.length;},globalThis,leadAt);
 void lead.cue.done.then(ok=>{
  if(leadIn!==lead)return;
  if(!ok){if(recording)void finishRecord(false);else stop();return;}
  clearLead(false);if(recording)status('Recording '+activeLane().name);update();
 });
}
// Only deliberate transport starts request a count. Seeks and mix/speed edits resume directly.
async function play({bypassLoop=false,countIn=false,interactive=false,from=null}={}){
 stopChartScroll();
 openingCue.stop();
 if(Book.portable)return;
 stopLiveClick();
 if(!catalog){if(!booting){const resumed=ensureAudio();await Promise.all([resumed,boot()]).catch(setError);if(song&&!loading&&buffers.length)await play({bypassLoop,countIn,interactive,from});}return;}
 if(recording){await finishRecord(false);return;}if(playing||waitingPlay){stop();return;}if(busy||finishing)return;
 const seekIntent=playToken,coldNative=!!(deferredAudio&&phoneOutput&&!interactive&&(!prefs.sing||!pitchView.available));
 if(!coldNative&&(deferredAudio||loading&&audioDemand)){
  const token=revision;try{const audio=ensureAudio();phoneOutput?.arm(ctx);await Promise.all([audio,resumeAudioLoad()]);}
  catch(e){if(token===revision)setError(e);return;}if(token!==revision||!buffers.length)return;
 }
 if(loading)return;
 if(retryAudio){const token=revision,reload=retryAudio;try{await Promise.all([ensureAudio(),reload()]);}catch(e){if(token===revision)setError(e);return;}if(token!==revision||retryAudio)return;}
 if(!buffers.length&&!coldNative)return;
 if(seekIntent!==playToken)return;
 pitchView.cancelPreview();
 const token=revision,intent=++playToken,pending=waitingPlay=new AbortController();let ownsBusy=false;update();
 try{
  if(coldNative){
   const resume=ensureAudio();phoneOutput.arm(ctx);
   // A saved overdub must disqualify the stereo shortcut even on the first tap after reload.
   const [map,,empty]=await Promise.all([chartPulse?null:Promise.resolve(recordingPulse(song)).catch(()=>null),resume,restoreExistingTracks(token)]);pending.signal.throwIfAborted();
   if(!chartPulse&&map?.sourceVersion===recordingVersion())chartPulse=edit&&!edit.rendered?edit.projectMap(map):map;
   clickTrack.setMap(chartPulse,duration());
   if(!empty&&!libraryReady){await ensureTrackLibrary();pending.signal.throwIfAborted();}
   if(!empty&&!libraryReady)throw Object.assign(Error('Load the mix'),{code:'NEED_STEMS'});
  }
  // Loading the mixer restores its saved loop. An explicit seek still owns the start position.
  if(from!==null)current=Math.max(0,Math.min(from,duration()));
  const region=bypassLoop?null:activeLoop(),end=listeningEnd(region),start=region?.start??0;
  phoneOutput?.arm(ctx);
  if(phoneOutput&&(document.hidden||!interactive&&(!prefs.sing||!pitchView.available))){
   const transport={loop:!!region,start,end,speed:rate()},target=current>=end-.01?start:Math.max(start,current);
   const plan=countIn&&pulseOn('countIn')?MeleteFullPracticeClick.countPlan(clickTrack.grid,target,rate(),beatCount.value()):null;
   status('Buffering audio…');
   // No scheduling or wall-clock transport while buffering. The OS owns even the count-in.
   let file;
   while(!pending.signal.aborted){
    const p=listenSnapshot(transport);
    file=await phoneOutput.buffered(p,target,plan,clickLevel.value()/100,pending.signal,()=>!document.hidden);
    if(listenSnapshot(transport)?.key!==p.key||pending.signal.aborted){
     if(file.intro&&!file.nativeStream)URL.revokeObjectURL(file.url);pending.signal.throwIfAborted();continue;}
    break;
   }
   pending.signal.throwIfAborted();
   current=target;playEnd=end;playLoop=!!region;playLoopStart=start;playRate=rate();started=ctx.currentTime;playing=true;
   if(file.intro)leadIn={media:file,target};
   const ok=await phoneOutput.playFile(file,playLoop,file.intro?file.from:target);
   if(!ok||intent!==playToken||token!==revision)return;
   waitingPlay=null;pendingLyric=null;mediaState('playing');status(libraryError,!!libraryError);return;
  }
  await ensureAudio();
  if(countIn&&pulseOn('countIn'))await Book.feature('count');
  const need=Math.min(duration(),Math.min(end,(current>=end-.01?start:current)+1.25)+.5);
  if(streamEntry&&!streamEntry.complete&&streamEntry.available/streamEntry.rate<need){
   status('Buffering audio…');await streamEntry.wait(need,pending.signal);
  }
  if(pending.signal.aborted||token!==revision||intent!==playToken)return;
  waitingPlay=null;ownsBusy=busy=true;update();await prepareMix(!!region,null,end,start);if(token!==revision||intent!==playToken)return;
  if(current>=end-.01)current=start;
  startWithEntry(entryTiming(current,countIn,.15),!!region,end,start);mediaState('playing');status(libraryError,!!libraryError);
  if(phoneOutput&&document.hidden){queueMicrotask(bufferLiveAtLock);return;}
  // Listening must not wait for a microphone permission prompt or a missing input.
  if(!document.hidden&&prefs.sing&&pitchView.available)void preparePitch().then(()=>{
   if(intent===playToken&&playing&&prefs.sing&&sampler.input)sampler.start(pitchTransport());
  }).catch(()=>{}); // preparePitch reports the input error, without stopping playback.
 }catch(e){if(token===revision&&intent===playToken){
  stop();
  if(e.code==='STREAM_STEMS')return play({bypassLoop,countIn,interactive:true,from});
  if(e.code==='RETRY_LISTEN')return play({bypassLoop,countIn,interactive:!document.hidden,from});
  if(e.code==='NEED_STEMS'&&coldNative){const retryIntent=playToken;await resumeAudioLoad();if(token===revision&&buffers.length&&retryIntent===playToken)return play({bypassLoop,countIn,interactive,from});}
  else if(e.name!=='AbortError')status(e.message+(retryAudio?' Press Play to retry.':''),true);
 }}finally{if(waitingPlay===pending)waitingPlay=null;if(token===revision){if(ownsBusy)busy=false;update();}}
}
function parkCursor(t){current=Math.max(0,Math.min(t,duration()));playEnd=duration();drawCursor();pitchView.move(current,false,true);}
function seek(t,{startPlayback=playing||!!waitingPlay,bypassLoop=false}={}){
 if(recording||busy||finishing||loading&&!(startPlayback&&audioDemand))return;
 stop();parkCursor(t);if(startPlayback)void play({bypassLoop,from:current});
}
function rewindSong(){
 if(!song||song.pitchCue||locked())return;
 stopChartScroll();
 pendingReaderSteps.length=0;pendingLyric=null;
 // Replace any deferred chart seek too, so loading the stems cannot restore the old measure.
 if(loading||deferredAudio&&!playing&&!waitingPlay)lyricJump(playToScore(0),revision);
 else seek(0,{bypassLoop:activeLoop()?.start>0});
 const pages=readingFollow()?.pages;
 if(pages?.count>1)pages.turn(0);
 else readingPane()?.scrollTo({top:0,behavior:'instant'});
}
function playFromCue(seconds){
 if(locked()||loading&&!audioDemand||!duration())return;
 pendingLyric=null;pendingReaderSteps.length=0;
 const cue=MeleteFullPracticeRange.cueClock(seconds,edit);
 if(cue.original){
  void ensureAudio().catch(setError);phoneOutput?.arm(ctx);
  void choose(song.id,{bandEdit:false,transition:{at:seconds,rangeCue:true}});return;
 }
 const region=activeLoop(),inside=region&&cue.seconds>=region.start&&cue.seconds<region.end;
 // Audition outside the practice loop without changing either saved endpoint.
 seek(Math.max(inside?region.start:0,cue.seconds-1.25),{startPlayback:true,bypassLoop:!inside});
}
function seekBeats(amount){
 if(locked())return;
 if(deferredAudio&&chartPulse){
  const end=duration(),grid=MeleteFullPracticeClick.pulseGrid(chartPulse,end);
  lyricJump(playToScore(MeleteFullPracticeClick.stepBeats(grid,position(),amount,end)),revision);return;
 }
 if(reader.open&&(deferredAudio||loading)){
  pendingReaderSteps.push(amount);if(deferredAudio)void resumeAudioLoad();return;
 }
 applyBeatSteps([amount]);
}
function applyBeatSteps(steps){
 const end=duration(),grid=clickTrack?.grid;
 if(!steps.length||locked()||loading||!end||!grid)return;
 seek(steps.reduce((at,n)=>MeleteFullPracticeClick.stepBeats(grid,at,n,end),position()));
}
function showSoloRange(){rangeControl.show(song.url,shift(),rangeCueBook[sheetKey(song)]??rangeCueBook[song.url],song.tracks.find(t=>t.id==='vocals'));}
let rangeAssets=null,rangeCues=null;
function requestRangeArt(){
 if(!song||reader.open||!$('soloRange').getClientRects().length)return;
 const refresh=()=>{if(song&&!song.pitchCue)showSoloRange();};
 rangeCues??=readBook('full-practice-range-cues.json',6000).then(r=>{
  rangeCueBook=r.version===1?r.recordings||{}:{};refresh();
 }).catch(()=>{rangeCues=null;});
 rangeAssets??=Book.afterPaint().then(async()=>{
  if(reader.open){rangeAssets=null;return;}
  await Book.feature('range');rangeControl.refreshArt();
 }).catch(()=>{rangeAssets=null;});
}
new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))requestRangeArt();}).observe($('soloRange'));
function restoreControls(){speed.setValue(config().rate??song.bandPitch?.tempo??1,false);transpose.setValue(C.recordingShift(visitPitch,song));beatCount.setValue(config().countInBeats??defaultCount(),false);showSoloRange();}
function changed(e){if(recording||busy||finishing||!song){if(song)restoreControls();return;}const resume=playing||!!waitingPlay;stop();const cfg=config();
 if(e?.target.id==='transpose')clearLinkedBandKey();
 if(e?.target.id==='transpose'){
  // A leaf reset restores the concert key alone, even when ordinary transposition follows the capo.
  if(resetApplying&&transposeKey){
   const d=pitchDisplay(transposeKey,false,C.recordingShift(visitPitch,song));
   if(d.keepShapes)setVisitCapo(d.fret,true,transpose.value());
  }
  visitPitch=C.setSongShift(visitPitch,song,transpose.value());
 }else{prefs.songs[song.id]={...cfg,rate:speed.value()};persist();}
 if(e?.target.id==='transpose')showSoloRange();
 if(e?.target.id==='transpose'&&selectedKeyPath!==MeleteFullPracticeAudio.keyAudioPath(song,shift())){
  void choose(song.id,{transition:{at:waveTime(current),resume,target:targetId}});return;
 }
 transposeLyrics();pitchView.settings(prefs.scale,prefs.stretch,shift());if(resume)void play();}
$('speed').oninput=changed;$('transpose').oninput=changed;
for(const id of ['scale','stretch'])$(id).oninput=()=>{prefs[id]=axes[id].value();persist();draw();pitchView.settings(prefs.scale,prefs.stretch,shift());};
function waveBed(canvas){const bed=document.createElement('div');bed.className='wave-bed';bed.append(canvas);return bed;}
function sizeWave(row,canvas){row.style.minWidth=`${Math.max(100,prefs.stretch)}%`;canvas.style.height=`${40*prefs.scale/100}px`;}
function drawCursor(){
 const d=waveDuration(),heard=playing&&ctx?P.outputTime(ctx):null,t=presentationPosition();
 if(dial?.enabled){
  if(playing)dial.playback(heard!==null&&!phoneOutput?.file&&heard<started?current+(heard-started)*playRate:t,playRate);
  else dial.stopped();
 }
 const nativeBeat=phoneOutput?.file&&!beforeEntry()&&pulseOn('click')&&clickTrack.times.some((s,i)=>clickTrack.grid.accents[i]&&s<=t&&t-s<.14*playRate);
 $('metronome').toggleAttribute('data-downbeat',!!nativeBeat||heard!==null&&ctx.state==='running'&&clickTrack.downbeatLit(heard));
 $('mixer').style.setProperty('--cursor',`${d?waveTime(t)/d*100:0}%`);highlightLyrics(t);pitchView.move(t,playing);
}
function drawLane(l,live=false){
 const row=localRows.get(l.id);if(!row)return;
 const canvas=row.querySelector('canvas'),c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 if(!live)sizeWave(row,canvas);
 c.clearRect(0,0,w,h);c.fillStyle=getComputedStyle(row).getPropertyValue('--lane').trim()||'#4c897d';
 let spans=row.spans||[];const writer=recording&&l.id===targetId&&recorder.owned?.writer;
 if(writer){const clip={...writer.record,frames:writer.frames,envelope:writer.envelope};spans=T.punch(spans,clip,duration(),l.latencyOverrideMs);}
 T.wave(c,edit?edit.laneSpans(spans):spans,waveDuration(),w,h);
}
function draw(){
 renderRuler();
 document.querySelectorAll('.mixer-stem').forEach((row,i)=>{
  const canvas=row.querySelector('canvas'),c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,data=fullPeaks?.[i]||peaks[i];sizeWave(row,canvas);
  const guide=row.classList.contains('arrangement-stem');c.clearRect(0,0,w,h);
  const cuts=edit?.cuts||[],ink=guide?'#69a587':'#7795ad';
  c.fillStyle='rgba(120,120,120,.16)';for(const [a,z] of cuts)c.fillRect(a/edit.full*w,0,(z-a)/edit.full*w,h);
  c.fillStyle=ink;
  if(data)for(let x=0;x<w;x++){const t=(x+.5)/w*waveDuration(),cut=cuts.some(([a,z])=>t>=a&&t<z);
   // Baked arrangements can mute or replace music in kept bars; only omitted bars use studio peaks.
   const rendered=edit?.rendered&&!cut&&peaks[i],p=rendered?rendered[Math.min(rendered.length-1,Math.floor(edit.toPlay(t)/edit.seconds*rendered.length))]:data[x];
   if(cuts.length)c.fillStyle=cut?'#777':ink;
   if(p||!guide)c.fillRect(x,h/2-p*h/2,1,Math.max(1,p*h));}
 });
 lanes.forEach(l=>drawLane(l));drawCursor();
}
const rehearsalNames={
 'the-circle':'Circle','autumn':'Autumn','the-seed':'Seed','hymn-to-breaking-strain':'Strain','bold-orion':'Orion','who-by-fire':'Fire',
 'no-one-survives':'Survives','auld-lang-syne':'Auld','songs-stay-sung':'Stay','ballad-of-smallpox-gone':'Smallpox',
 'here-comes-the-sun':'Sun','a-toast-for-unknown-heroes':'Heroes','brighter-than-today':'Brighter','old-devil-time':'Devil','losing-it':'Losing',
 'timber-hearth':'Hearth'
};
// These follow a song in the live program; they are not playable catalog entries.
const stageBreaks=Program.breaks;
function programCue(kind,title,meta){
 const cue=document.createElement(meta?'button':'span'),icon=document.createElement('i'),label=document.createElement('span');
 cue.className='program-cue';cue.dataset.kind=kind;cue.title=kind;
 if(meta){
  cue.type='button';cue.dataset.id=meta.id;cue.onclick=()=>selectProgram(meta.id);
  cue.title=title+' · '+Program.duration(meta);
 }
 icon.dataset.lucide={Spoken:'book-open',Silence:'pause','Next song':'arrow-right'}[kind];icon.setAttribute('aria-hidden','true');
 label.className='sr-only';label.textContent=kind+': ';cue.append(icon,label,document.createTextNode(title));return cue;
}
// A third field proposes a reserve song after that cue; it does not schedule it.
function proposedSlot(item){
 if(item.season!=='Reserve')return null;
 for(const [i,scheduled] of catalog.songs.entries()){
  const cue=stageBreaks[scheduled.id]?.find(row=>row[2]===item.id);
  if(!cue)continue;
  const next=catalog.songs[i+1];
  return {season:scheduled.season,after:cue[1],before:next&&next.season!=='Reserve'?next.title:null};
 }
 return null;
}
function showRunningOrder(item,next,slot){
 const strip=$('readerRunningOrder');
 strip.replaceChildren();strip.hidden=item.season==='Reserve'&&!slot;if(strip.hidden)return;
 if(slot){
  const label=document.createElement('strong');label.textContent='If accepted:';
  strip.append(label,document.createTextNode(slot.season+', after '+slot.after+(slot.before?', before '+slot.before:'')));return;
 }
 const breaks=stageBreaks[item.id]||[];
 const label=document.createElement('strong');label.textContent=breaks.length?'After this song:':next?'Next song:':'End of program';
 strip.append(label,...breaks.map(([k,t])=>programCue(k,t)));
 if(next)strip.append(breaks.length?programCue('Next song',next.title):document.createTextNode(next.title));
}
function songListTitle({id,title}){
 const name=document.createElement('span');name.className='song-name';
 const cue=rehearsalNames[id],at=cue?title.indexOf(cue):-1;
 if(at<0){name.textContent=title;return name;}
 const strong=document.createElement('strong');strong.textContent=cue;
 name.append(title.slice(0,at),strong,title.slice(at+cue.length));return name;
}
const programDialog=$('programDialog'),programList=$('programList');
function placeSongPulse(){
 const toggle=$('visualPulse'),bpm=$('liveBpm');
 let before;
 if(reader.open)before=Book.portable?$('readerFooter').querySelector('.reader-scrub'):$('readerSeek');
 else if(song?.pitchCue||Book.portable)before=$('openChartReader');
 else before=$('pocketNav').offsetWidth?$('time').parentElement:$('liveClick');
 if(stageOpen()){
  if(toggle.parentNode!==pulsePair)pulsePair.append(toggle,bpm);
  pulsePair.hidden=toggle.hidden;
  if(pulsePair.nextElementSibling!==before)before.before(pulsePair);
 }else{
  if(bpmHome.nextSibling!==bpm)bpmHome.after(bpm);
  if(toggle.nextElementSibling!==before)before.before(toggle);
  pulsePair.remove();
 }
}
function dockProgram(){
 if($('pocketNav').offsetWidth){
  if(programList.parentNode!==programDialog)programDialog.append(programList);
 }else if(programList.parentNode===programDialog)$('pocketNav').after(programList);
 placeSongArrows();placeSongPulse();placeSingerReading();
}
function closeProgram(){
 if(programDialog.open)programDialog.close();
 dockProgram();
 $('pickSong').setAttribute('aria-expanded','false');
 if($('pickSong').offsetWidth)$('pickSong').focus({preventScroll:true});
 else programList.querySelector('.selected')?.focus({preventScroll:true});
}
$('pickSong').onclick=()=>{
 if(!catalog||programDialog.open)return;
 dockProgram();programDialog.showModal();
 $('pickSong').setAttribute('aria-expanded','true');
 const active=programList.querySelector('.selected:not(:disabled)')||$('closeProgram');
 active.focus({preventScroll:true});active.scrollIntoView({block:'nearest'});
};
$('closeProgram').onclick=closeProgram;
programDialog.oncancel=e=>{e.preventDefault();closeProgram();};
programDialog.onclick=e=>{if(e.target===programDialog)closeProgram();};
dockProgram();
new ResizeObserver(()=>{
 if(programDialog.open&&!$('pocketNav').offsetWidth)closeProgram();
 else if(!programDialog.open)dockProgram();
}).observe($('pocketNav'));
const panelButtons=[...document.querySelectorAll('button[data-panel]')];
function showPanelState(){
 for(const b of panelButtons){
  const key=b.dataset.panel,on=prefs.pocketPanels?.[key]===true;
  document.body.toggleAttribute('data-open-'+key,on);b.setAttribute('aria-expanded',String(on));
 }
}
for(const b of panelButtons)b.onclick=()=>{
 const key=b.dataset.panel;
 prefs.pocketPanels={...prefs.pocketPanels,[key]:b.getAttribute('aria-expanded')!=='true'};
 showPanelState();persist();
 if(key==='mix'&&prefs.pocketPanels.mix){void resumeAudioLoad();draw();}
};
$('loadStems').onclick=()=>void resumeAudioLoad();
showPanelState();
function renderSongs(){
 let group,lastSeason;$('songList').replaceChildren();
 if(song){
  $('pocketTitle').replaceChildren(songListTitle(song));
  $('phoneSongTitle').textContent=rehearsalNames[song.id]||song.title;
  $('pickSong').setAttribute('aria-label','Open setlist: '+song.title);
 }
 const show=prefs.showRuntimes!==false,timing=Program.timing(catalog);
 const toggle=$('showRuntimes');toggle.disabled=false;setPressed('showRuntimes',show);
 toggle.title=show?'Hide program runtimes':'Show program runtimes';toggle.setAttribute('aria-label',toggle.title);
 $('programTotals').hidden=!show;
 $('programMusic').textContent=Program.clock(timing.music);
 $('programTimed').textContent='≈'+Program.clock(timing.total);
 $('programTotals').title='Full selected references, scripted speeches at '+Program.wpm+' words per minute, and silence. Excludes untimed items, applause and changeovers.';
 const pending=[[timing.unknownSpeeches,'speech','speeches'],[timing.unknownSongs,'song','songs']].filter(([n])=>n);
 $('programUnknown').textContent=pending.length?'+ '+pending.map(([n,one,many])=>n+' untimed '+(n===1?one:many)).join(', '):'';
 function stamp(text,hint){
  const el=document.createElement('span');el.className='program-duration';el.textContent=text;el.title=hint;return el;
 }
 for(const [i,item] of catalog.songs.entries()){
  const season=item.season||'Other';
  if(lastSeason!==season){
   group=document.createElement('section');const h=document.createElement('h2');group.className='season-group';
   group.dataset.season=season.toLowerCase();group.setAttribute('aria-label',season);h.className='season-heading';
   h.textContent=season;group.append(h);$('songList').append(group);lastSeason=season;
  }
  const b=document.createElement('button');b.className='song-choice';b.dataset.id=item.id;b.dataset.season=season.toLowerCase();
  b.toggleAttribute('data-pitch-cue',!!item.pitchCue);
  b.classList.toggle('selected',item.id===song?.id);b.classList.toggle('pending',!item.pitchCue&&!item.hasTracks&&!item.tracks.length);
  b.setAttribute('aria-pressed',String(item.id===song?.id));b.setAttribute('aria-label',`${item.title} (${season})`);
  const name=songListTitle(item),slot=proposedSlot(item);
  if(slot){
   const note=document.createElement('small');note.className='reserve-slot';note.id='reserve-slot-'+item.id;
   note.textContent='If accepted: after '+slot.after;name.append(note);b.setAttribute('aria-describedby',note.id);
  }
  b.append(name);
  if(show){const value=Program.clock(timing.songs.get(item.id));b.append(stamp(value,'Full reference recording'));
   b.setAttribute('aria-label',item.title+' ('+season+'), reference '+value);}
  b.onclick=()=>{if(programDialog.open){closeProgram();if(item.id===song?.id)return;}void choose(item.id);};group.append(b);
  for(const [kind,title,meta] of stageBreaks[item.id]||[]){
   const cue=programCue(kind,title,meta),d=Program.cueSeconds(meta);
   if(show)cue.append(stamp((meta?.words?'≈':'')+Program.clock(d),meta?.words?meta.words+' spoken words at '+Program.wpm+' words per minute':d==null?'Script incomplete or not provided':'Scripted silence'));
   group.append(cue);
  }
  if(item.id===song?.id){
   const next=catalog.songs[i+1];showRunningOrder(item,next?.season==='Reserve'?null:next,slot);
  }
 }
}
bindToggle('showRuntimes',show=>{prefs.showRuntimes=show;persist();renderSongs();icons();});
function rehearsalSource(base){
 const alts=catalog.references?.[base.id]?.alternatives||{},canonical=Program.rehearsalRecording(catalog,base.id);
 const pair=editBook[base.id+'/playlist'];
 // A rendered ending is another form of the same performance, not a second artist.
 const rendered=pair?.rendered===canonical&&base.tracks[0]?.playback?.sha256===pair.vocal&&
  alts[canonical]?.tracks[0]?.playback?.sha256===pair.editedVocal;
 return {alts,canonical,key:rendered?'playlist':canonical};
}
function selectRecording(base,linkedEdit,bandEdit){
 const {alts,canonical,key}=rehearsalSource(base);formKey=key;
 const row=editBook[base.id+'/'+formKey],src=alts[formKey]||base;
 const valid=row&&src.tracks[0]?.playback?.sha256===row.vocal&&(!row.rendered||alts[row.rendered]?.tracks[0]?.playback?.sha256===row.editedVocal);
 form=valid?new MeleteConcertEdits.Edit(row):null;
 const url=new URL(location.href);
 const legacyRef=url.searchParams.get('ref');
 if(legacyRef&&legacyRef!==canonical&&legacyRef!==formKey)linkedEdit=null;
 // Uncut is a listening link, not the band's default on the next visit.
 const stageEdit=fullscreenOmit.has('concertEdit')&&(stageOpen()||url.searchParams.get('reader')==='1');
 const enabled=stageEdit||(bandEdit??(linkedEdit!=='0'));
 edit=enabled?form:null;fullPeaks=null;
 const ref=form?.rendered?(edit?form.rendered:formKey):canonical;
 const alt=Object.hasOwn(alts,ref)?alts[ref]:null;
 const selected=alt?{id:base.id,title:base.title,season:base.season,soloistKey:base.soloistKey,...alt,referenceId:ref}:{...base};
 // The edit can share a source video but still needs an independent trim setting.
 if(alt&&alt.url===base.url)selected.preferenceKey=base.id+'/'+ref;
 const pitchId=sheetKey(selected),bandPitch=catalog.bandPitchDefaults?.[pitchId];
 if(bandPitch&&bandPitch.native===catalog.recordingKeys?.[pitchId])selected.bandPitch=bandPitch;
 url.hash=base.id;
 if(form&&!edit)url.searchParams.set('edit','0');else url.searchParams.delete('edit');
 url.searchParams.delete('ref');
 Book.writeHistory('replaceState',history.state,'',url);
 return selected;
}
let tabPart=null,bassPart=null,staffPart=null,clapPart=null;
function showClaps(){
 const body=$('clapsBody'),id=sheetKey(song);
 if(body.dataset.for===id)return;
 const title=document.createElement('strong');title.textContent='Bridge handclaps';
 const header=document.createElement('header'),file=document.createElement('a');
 file.href=Book.url(clapPart.download);file.download='handclaps.musicxml';file.title='Download handclaps for MuseScore';file.setAttribute('aria-label',file.title);
 const icon=document.createElement('i');icon.dataset.lucide='download';file.append(icon);
 header.append(title,file);
 const jumps=document.createElement('nav');jumps.setAttribute('aria-label','Jump to sung bridge line');
 for(const {label,time,measure} of clapPart.jumps){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.title='Jump to measure '+measure;
  b.onclick=()=>lyricJump(time,revision);jumps.append(b);
 }
 body.replaceChildren(header,jumps);
 for(const row of clapPart.rows){
  const figure=document.createElement('figure'),caption=document.createElement('figcaption'),img=document.createElement('img');
  caption.textContent=row.title;img.src=Book.url(row.src);img.alt=row.alt;figure.append(caption,img);body.append(figure);
 }
 body.dataset.for=id;icons();
}
$('bassBody').append($('harmonyPractice'));
const tabBody=$('tabBody'),tabSize=readerNumber('tabSize',{values:Array.from({length:23},(_,i)=>10+i),
 defaultValue:15,clickStep:1,pixelsPerStep:6,format:v=>v+' px',aria:v=>v+' pixels'},null,fitTab);
function fitTab(){if(lyricView==='tabs'&&tabPart)MeleteFullPracticeTab.fit(tabBody,tabSize.value());}
new ResizeObserver(fitTab).observe(tabBody);
async function drawTab(){
 if(!tabPart)return;
 const token=revision;try{await Book.feature('guitar');}catch(e){if(token===revision)setError(e);return;}
 if(token!==revision||lyricView!=='tabs')return;
 const fingers=layoutValue('tabFingers')!==false;
 setPressed('tabFingers',fingers);
 $('tabFingers').hidden=tabPart.hasFingers===false;
 // This tab is an authored fingering, not a chord sheet that can be revoiced for another capo.
 const d=writtenTabPitch();
 $('tabTuning').textContent=d.label;
 MeleteFullPracticeTab.render(tabBody,tabPart,fingers&&tabPart.hasFingers!==false,name=>C.transposeChord(name,d.shift,tabPart.key),tabSize.value(),d.fret);
}
bindToggle('tabFingers',on=>{
 if(!tabPart)return;saveLayout('tabFingers',on);drawTab();
});
function placePitch(mode){
 const ref=mode==='reference',bass=mode==='bass',pick=$('pitchPart');
 $('bassState').before(pick);pick.hidden=!hasHarmony(song)||!referencePitch(song);pick.value=ref?'reference':'harmony';
 $('harmonyHeading').classList.toggle('sr-only',!pick.hidden);
 $('bassState').textContent=bass?'Loading bass part…':ref?'Loading vocal pitch…':mode==='harmony'?'Loading harmony…':'';
 $('bassBody').setAttribute('aria-label',bass?'Bass vocal and concert-pitch strings chords':'Vocal pitch');
 $('harmonyViewport').setAttribute('aria-label',ref?'Vocal pitch against the selected key':'Harmony pitchbar; numbered recording measures');
 $('harmonyPhrase').setAttribute('aria-label',ref?'Jump to vocal entry':'Jump to harmony phrase');
 $('harmonyHeading').textContent=bass?(bassPart.heading||'Choir bass'):ref?'Vocal pitch':'Your part';
 $('harmonyStats').setAttribute('aria-label',ref?'Whole-song scale intonation':'Current pass intonation');
 for(const [id,help] of [['harmonyStats','Each row uses its own voiced time. Mean and median are absolute distances to the nearest scale note, not to the melody. Borrowed notes, bends and vibrato count. The matched difference compares only where both have pitch.'],['harmonySing','Overdub your pitch as you play. Only the passage you sing through is replaced, including breaths. Saved on this device; no audio is recorded by Sing.'],['clearHarmony','Erase your saved pitch contour for this recording. Audio tracks stay untouched.']]){
  const el=$(id);el.dataset.standardHelp??=el.dataset.help;el.dataset.help=ref?help:el.dataset.standardHelp;
 }
}
function showParts(){
 const box=$('songParts'),parts=catalog.parts?.[song.id]||[];
 const ref=song.referenceId||'playlist';
 clapPart=parts.find(p=>p.kind==='clap-chart'&&p.ref===ref)||null;
 staffPart=parts.find(p=>p.kind==='staff-score'&&Object.hasOwn(p.offset,ref))||null;
 const cue=staffPart&&parts.find(p=>p.kind==='rehearsal-cue'&&p.ref===ref&&p.view===staffPart.view),aside=$('songRehearsalCue');aside.replaceChildren();
 if(cue){
  const note=document.createElement('span');note.textContent=cue.text;aside.append(note);
  for(const point of cue.points){
   const link=document.createElement('button');link.type='button';link.textContent=point.label;
   const cut=edit&&!edit.contains(point.time);
   if(cut)link.title='Switch to the full recording at '+point.label;
   link.onclick=()=>cut?setConcertEdit(false,point.time):lyricJump(point.time,revision);
   aside.append(link);
  }
 }
 tabPart=parts.find(p=>p.kind==='guitar-tab'&&p.sections?.some(s=>s.bars?.length))||null;
 bassPart=parts.find(p=>p.kind==='vocal-pitchbar'&&p.view==='bass'&&p.ref===(song.referenceId||'playlist'))||null;
 $('harmonyScore').setAttribute('aria-label',bassPart?'Written bass notes and concert-pitch strings chords':'User-supplied harmony notes');
 $('tabBody').replaceChildren();$('tabBody').scrollTop=0;
 const pdf=$('tabPdf');pdf.hidden=!tabPart?.href;pdf.removeAttribute('href');if(tabPart?.href)pdf.href=Book.url(tabPart.href);if(Book.portable)pdf.download='bold-orion-tabs.pdf';
 box.replaceChildren();
 for(const part of parts){
  if(part.kind==='vocal-pitchbar')continue;
  if(part.kind==='guitar-tab'||!part.href)continue;
  const link=document.createElement('a'),icon=document.createElement('i');
  link.href=part.href;link.target='_blank';link.rel='noopener';icon.dataset.lucide='file-text';
  link.append(icon,document.createTextNode(part.label));box.append(link);
 }
 box.hidden=!box.childElementCount;
}
function showSongbook(id,title){
 const directory=catalog.songbook,page=directory?.pages?.[id],other=directory?.otherSources?.[id];
 const history=$('performanceHistory'),items=directory?.performances?.[id]||[];
 history.replaceChildren();history.hidden=!items.length;
 if(items.length){
  const link=item=>{
   const a=document.createElement('a'),credit=item.credit||'Soloist uncredited';
   a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';
   a.textContent=(item.canonical?'Canonical: ':'')+item.year+' · '+credit;
   a.title=(item.canonical?'Canonical rehearsal reference: ':'')+item.event+' Solstice '+item.year+': '+title+' · '+credit+(item.unindexed?' (full concert; song not indexed)':'');
   a.setAttribute('aria-label',a.title);return a;
  };
  history.append(link(items[0]));
  if(items.length>1){
   const more=document.createElement('details'),label=document.createElement('summary'),list=document.createElement('ul');
   label.textContent='Earlier ('+(items.length-1)+')';label.setAttribute('aria-label','Earlier Solstice performances of '+title);
   for(const item of items.slice(1)){const li=document.createElement('li');li.append(link(item));
    if(item.event!=='Bay Area'){const place=document.createElement('small');place.textContent=item.event;li.append(place);}
    list.append(li);}
   more.append(label,list);more.onkeydown=e=>{if(e.key==='Escape'&&more.open){e.stopPropagation();more.open=false;label.focus();}};
   history.append(more);
  }
 }
 const book=$('songbook'),fallback=$('songReference');
 book.hidden=!directory;
 if(directory){
  book.href=page||directory.index;
  book.querySelector('span').textContent=page?'Solstice songbook':'Solstice index';
  book.setAttribute('aria-label',page?'Secular Solstice songbook: '+title:'Secular Solstice song index');
 }else book.removeAttribute('href');
 fallback.hidden=!other;fallback.textContent=other?.label||'';
 if(other){fallback.href=other.url;fallback.setAttribute('aria-label',other.label+': '+title);}
 else {fallback.removeAttribute('href');fallback.removeAttribute('aria-label');}
}
function renderStemRows(mixerTracks){
 $('stems').replaceChildren();
 mixerTracks.forEach((t,i)=>{
  const row=document.createElement('div');row.className='mixer-stem '+(t.audioUrl?'arrangement-stem':'full-stem');row.dataset.stem=t.id;
  row.classList.toggle('reference-band',!MeleteFullPracticeAudio.isVocal(t.id));
  row.setAttribute('role','group');row.setAttribute('aria-label',t.label+' stem');
  const controls=document.createElement('div');controls.className='track-controls';
  const label=document.createElement('span');label.className='stem-name';label.textContent=t.label;
  if(t.description)label.title=t.description;
  const mute=mixButton('mute',t.label,()=>{mix[i].on=!mix[i].on;volumes();});
  const solo=mixButton('solo',t.label,()=>soloStem(i));
  const level=document.createElement('button');level.className='track-level';level.setAttribute('aria-label',t.label+' volume');
  const number=practiceNumber(level,{values:Array.from({length:41},(_,i)=>i*5),defaultValue:100,clickStep:10,pixelsPerStep:5,format:v=>`${v}%`,aria:v=>`${v}%`,onHold:()=>{soloStem(i);}});
  number.setValue(mix[i].level*100,false);level.oninput=()=>{mix[i].level=number.value()/100;volumes();};
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=50;canvas.tabIndex=0;canvas.setAttribute('role','slider');canvas.setAttribute('aria-label',t.label+' position');canvas.setAttribute('aria-valuemin','0');canvas.setAttribute('aria-valuemax',String(waveDuration()));
  canvas.onclick=e=>{const b=canvas.getBoundingClientRect();seek(playTime((e.clientX-b.left)/b.width*waveDuration()));};
  controls.append(label,mute,solo,level);row.append(controls,waveBed(canvas));$('stems').append(row);
 });
 syncStemMix();
}
async function choose(id,{transition=null,bandEdit,freshVisit=false,linkedEdit=id===song?.id&&form&&!edit?'0':null}={}){
 stopChartScroll();
 if(locked())return;
 const ticket=++selectionTicket,stub=catalog.songs.find(s=>s.id===id);
 void openingCue.select(null);
 ++recordRequest;
 if(stub?.page){
  if(playing||waitingPlay)stop();
  try{
   if(!pages.has(id)&&!readerIndex.inlinePages?.[stub.page])status('Opening '+stub.title+'…');
   const p=await pageFor(id);if(ticket!==selectionTicket||locked())return;
   Object.assign(stub,p.song);Object.assign(editBook,p.edits);(catalog.parts??={})[id]=p.parts;
   if(Object.keys(p.refs).length)(catalog.references??={})[id]=p.refs;
   Object.assign(catalog.vocalParts??={},p.vocalParts);
  }catch(e){if(ticket===selectionTicket){status('Could not load '+stub.title+'. Select the song to retry.',true);$('play').disabled=false;}return;}
 }
 clearSpeech();stopLiveClick();
 clearResetNotice();
 deferredAudio=audioDemand=libraryLoad=null;retryAudio=null;$('loadStems').hidden=true;++loadEpoch;
 const token=++revision;streamUnlisten?.();streamUnlisten=null;streamEntry=null;abort?.abort();const controller=abort=new AbortController();
 stop();phoneOutput?.invalidate();micCheck.close();current=0;playEnd=0;lanes=[];localRows.clear();targetId=null;
 if(!transition||id!==song?.id)soloIds.clear();
 libraryReady=false;libraryError='';recordingEdits={};clearTimeout(undoTimer);$('undoDelete').hidden=true;
 buffers=[];peaks=[];previewDuration=0;$('mixer').classList.remove('streaming');deck?.clear();layerAudio?.clear();clickTrack?.setMap(null,0);$('clickQuality').textContent='';
 const base=stub||catalog.songs[0];
 if(freshVisit||base.id!==song?.id)visitPitch={};
 const selected=song=selectRecording(base,linkedEdit,bandEdit);
 selectLiveTempo();
 const cachedReader=!Book.portable&&!navigator.onLine&&!!navigator.serviceWorker?.controller;
 const practiceMix=!Book.portable&&!cachedReader&&selected.reharmPractice;
 const downloads=$('reharmDownloads');downloads.replaceChildren();
 $('playReharm').hidden=downloads.hidden=!practiceMix;
 if(practiceMix)for(const d of practiceMix.downloads){
  const link=document.createElement('a'),icon=document.createElement('i');icon.dataset.lucide='download';
  link.href=d.href+'?v='+d.sha256.slice(0,16);link.download='Old Devil Time - Pete and guitar in '+d.key+'.mp3';
  link.title='Download Pete + guitar in '+d.key+' (through m'+practiceMix.finalBar+')';link.setAttribute('aria-label',link.title);
  link.append(icon,d.key);downloads.append(link);
 }
 document.body.toggleAttribute('data-cached-reader',cachedReader);
 transposeKey=catalog.recordingKeys?.[sheetKey(selected)]??null;
 transpose.refreshLabels();transpose.syncAccessibility();
 bandClock=null;clearBandCue();
 if(band?.session.role==='lead')void leaderHere(true).catch(e=>band.label(e.message));
 const credit=catalog.soloists?.[song.id],byline=$('songSoloist');
 byline.textContent=credit?.names.length
  ? (credit.names.length===1?'Soloist: ':'Soloists: ')+credit.names.join(' and ')+(credit.tentative?' (tentative)':'') : '';
 byline.hidden=!byline.textContent;
 const harmony=Program.markHarmonies[song.id],cue=$('markHarmonyCue');
 cue.hidden=!harmony;cue.title=harmony||'';
 if(transition)targetId=transition.target??null;
 const targetKey=transposeKey?C.transposeChord(transposeKey,C.recordingShift({},song),transposeKey):null;
 $('soloistKey').textContent=song.pitchCue?'':song.soloistKey===null?'Soloist key: TBD':song.bandPitch?'Band key: '+targetKey:'Soloist key: '+(song.soloistKey||'TBD')+(song.soloistKeyTrial?' (trial)':'');
 $('transpose').dataset.help=$('transpose').title='Change concert key by semitone.'+(targetKey?' Right-click or hold to restore '+targetKey+'.':'');
 if(!song.pitchCue&&keysLevelGroup.closest('.choir-cue'))placeKeysLevel();
 rangeControl.cancel();pitchView.cancelPreview();keys.choose(song.id,song.pitchCue?.midi);
 document.body.toggleAttribute('data-pitch-cue',!!song.pitchCue);
 voicings.hide();document.body.toggleAttribute('data-chord-shapes',taylorShapes());
 const vocalSplit=MeleteFullPracticeAudio.vocalSplit(song,catalog.vocalParts),instrumentSplit=MeleteFullPracticeAudio.instrumentSplit(song,catalog.parts);
 const mixerTracks=MeleteFullPracticeAudio.mixerTracks(song,vocalSplit,instrumentSplit);
 if(form?.waves)fullPeaks=mixerTracks.map(t=>form.waves[t.id]
  ?Float32Array.from(atob(form.waves[t.id]),c=>c.charCodeAt(0)/255):new Float32Array(1000));
 mix=mixerTracks.map(t=>{const prior=saved[song.id],old=prior?.find(m=>m.id===t.id)??prior?.find(m=>m.id===t.inheritMix);
  return{id:t.id,on:old?.on??(!t.defaultMuted&&t.id!=='harmony-vocals'),level:Number.isFinite(old?.level)?Math.min(2,Math.max(0,old.level)):1};});
 if(bandEdit==null&&catalog.references?.[song.id]){prefs.songs[song.id]={...config(),referenceId:song.referenceId||'playlist'};persist();}
 $('excerpts').href=(catalog.auditionBase||'./')+'#'+song.id;$('excerpts').hidden=song.season==='Reserve';showParts();document.title=song.title+' - '+(catalog.title||'Solstice practice');
 const source=$('source');source.href=song.url;source.hidden=!song.url;
 source.title=song.label||catalog.references?.[song.id]?.defaultLabel||song.title;
 source.setAttribute('aria-label','Open recording source: '+source.title);
 showSongbook(song.id,song.title);
 source.classList.toggle('youtube',/^(?:https?:\/\/)(?:www\.)?(?:youtube\.com|youtu\.be)\//.test(song.url));
 const note=song.note||'';
 $('note').textContent=referencePitch(song)?note.replace(' No full-song notation or pitch scoring.',''):note;
 $('stems').replaceChildren();$('layers').replaceChildren();
 renderSongs();
 bars=[];chartPulse=null;loopState={};pitchView.setMeasures([]);syncLoop();
 if(song.pitchCue){
  pitchView.setData(null);loading=false;normalListeningEnd=0;status();resetChart(song,token);update();return;
 }
 restoreControls();const assetShift=shift(),keyPath=selectedKeyPath=MeleteFullPracticeAudio.keyAudioPath(song,assetShift);
 if(Book.portable||cachedReader){
  loading=false;previewDuration=edit?.seconds||Program.seconds(song)||0;normalListeningEnd=previewDuration;
  resetChart(song,token);status(cachedReader?'Offline · charts and parts':'');update();
  const pulse=await recordingPulse(selected);
  if(token===revision&&pulse?.sourceVersion===recordingVersion()){
   const map=edit&&!edit.rendered?edit.projectMap(pulse):pulse;
   bars=L.measures(map,duration());pitchView.setMeasures(bars,MeleteFullPracticeClick.pulseGrid(map,duration()).times);
  }
  return;
 }
 deliveredShift=0;loading=false;previewDuration=edit?.seconds||Program.seconds(selected)||0;
 resetChart(song,token);
 if(!song.tracks.length){loading=false;status('No intended full recording found yet.');update();return;}
 // A musician browsing charts need not download six stems on every swipe through the songs.
 deferredAudio=loadChosenAudio;if(transition)current=playTime(transition.at);
 $('loadStems').hidden=false;status();update();
 void restoreExistingTracks(token);
 if(transition?.rangeCue){playFromCue(transition.at);return;}
 if(transition?.resume)return resumeAudioLoad();
 const pulse=await Promise.resolve(recordingPulse(selected)).catch(()=>null);
 if(token===revision&&deferredAudio&&pulse?.sourceVersion===recordingVersion()){
  const map=chartPulse=edit&&!edit.rendered?edit.projectMap(pulse):pulse;
  bars=L.measures(map,duration());pitchView.setMeasures(bars,MeleteFullPracticeClick.pulseGrid(map,duration()).times);
  if(clickTrack)clickTrack.setMap(map,duration());dial?.setRecording(map,duration());restoreLoop(map);syncLoop();update();
 }
 return;
 function restoreLoop(map){
  const version=sourceVersion(),stored=edit&&!edit.rendered?config().editLoops?.[formKey]:selected.referenceId?(config().referenceLoops?.[selected.referenceId]??(config().loop?.sourceVersion===version?config().loop:null)):config().loop;
  const compatible=taylorShapes()&&stored?.sourceVersion===version&&map?L.pairLegacyBars(stored,map.times,duration()):stored;
  loopState=L.restore(compatible,bars,duration(),version)||(!stored&&prefs.loop?L.whole({},bars,duration()):{});
 }
 function failed(e){
  retryAudio=()=>loadChosenAudio(true);status(e.message+' Press Play to retry.',true);update();
 }
 async function loadChosenAudio(completeFile=false){
 if(token!==revision)return;retryAudio=null;loading=true;$('loadStems').hidden=true;status('Loading '+source.title+'…');update();
 void ensureTrackLibrary();
 try{await Promise.all([ensureAudio(false),Book.feature('mixer')]);if(token!==revision)return;
 const virtual=edit&&!edit.rendered?edit:null;
 const keyIndex=keyPath?await concertKeyIndex(keyPath,controller.signal):null;
 if(virtual?.tail||virtual?.overdubs)await virtual.prepareTail(ctx,file=>MeleteFullPracticeLoader.bounded(controller.signal,12000,async signal=>{
  const r=await Book.read(file,{signal});if(!r.ok)throw Error('Rehearsal audio guide unavailable.');return r.arrayBuffer();
 }),keyIndex?assetShift:0);
 const original={...selected,tracks:mixerTracks,vocalSplit,instrumentSplit,audioEdit:virtual};
 const withGuides=keyIndex?MeleteFullPracticeAudio.keyedAudio(original,keyIndex,assetShift):original;
 const index=completeFile?null:(keyIndex??await waveformIndex(withGuides,controller.signal));
 if(token!==revision)return;
 const early=audioLoader.open(withGuides,ctx,index,controller.signal);
 const meta=MeletePracticeStream.match(withGuides,index),earlyDraw=!!meta;
 if(earlyDraw){previewDuration=edit?.seconds??meta.frames/meta.rate;peaks=early?.peaks||MeletePracticeStream.previews(meta);renderStemRows(mixerTracks);draw();}
 const [entry,beatMap]=await Promise.all([
  early||audioLoader.load(withGuides,ctx,{signal:controller.signal,onProgress:(n,cached)=>{if(token===revision&&!cached)status(`Loading ${n}/${mixerTracks.length}…`);}}),
  recordingPulse(selected),
 ]);
 if(token!==revision)return;streamUnlisten?.();buffers=entry.buffers;peaks=entry.peaks;streamEntry=entry.listen?entry:null;
 deliveredShift=keyIndex?assetShift:0;
 playEnd=duration();deck.setBuffers(buffers,mixerTracks.map(t=>t.id),mixerTracks.filter(t=>t.concertPitch).map(t=>t.id),streamEntry);
 const bufferMark=()=>{const s=streamEntry,el=$('mixer');el.classList.toggle('streaming',!!s&&!s.complete&&!s.error);
  if(s&&!s.complete)el.style.setProperty('--buffered',(100*waveTime(s.available/s.rate,true)/waveDuration())+'%');};
 bufferMark();let lastReady=recordBuffered();streamUnlisten=streamEntry?.listen(()=>{
  if(token!==revision)return;if(streamEntry.error&&streamEntry.error.name!=='AbortError')failed(streamEntry.error);
  bufferMark();
  if(recordBuffered()!==lastReady){lastReady=recordBuffered();update();}
 });
 const matchedMap=beatMap?.sourceVersion===recordingVersion()?(virtual?virtual.projectMap(beatMap):beatMap):null;
 clickTrack.setMap(matchedMap,duration());bars=L.measures(matchedMap,duration());pitchView.setMeasures(bars,clickTrack.grid.times);
 dial?.setRecording(matchedMap,duration());
 restoreLoop(matchedMap);
 if(activeLoop())current=activeLoop().start;
 if(transition)current=Math.min(duration(),Math.max(0,playTime(transition.at)));
 syncLoop();pitchView.move(current,false,true);
 $('clickQuality').textContent=clickTrack.grid.aligned?(beatMap.label||'Estimated recording pulse'):'Count-in only';$('clickQuality').title=clickTrack.grid.aligned?beatMap.notes||'':'No matching beat map for this recording.';
 if(!earlyDraw)renderStemRows(mixerTracks);volumes();renderTracks();draw();status(libraryError,!!libraryError);
 }catch(e){if(token===revision&&e.name!=='AbortError'){buffers=[];failed(e);}}finally{
  if(token===revision){loading=false;update();if(pendingLyric?.token===token&&buffers.length){
    const t=scoreToPlay(pendingLyric.t);if(playing||waitingPlay)seek(t);else parkCursor(t);
   }pendingLyric=null;
   if(reader.open&&buffers.length)applyBeatSteps(pendingReaderSteps);pendingReaderSteps.length=0;
   if(transition?.resume&&buffers.length&&current<duration()-.01){transition.resume=false;void play();}}
 }
 }
}
async function ensureRecorder(){
 if(recorder)return recorder;
 await Book.feature('recording');
 if(recorder)return recorder;
 void refreshMicrophones().catch(()=>{});
 return recorder=new MeleteFullPracticeRecording.Recorder({
 mediaDevices:{getUserMedia:selectedInput,enumerateDevices:()=>navigator.mediaDevices.enumerateDevices()},
 onState:state=>queueMicrotask(()=>{if(recording&&!finishing&&['saving','idle','recovery'].includes(state))void finishRecord(false);update();}),
 onError:e=>{lastRecordError=e.message;setError(e);}
 });
}
let lastRecordError='';
function ensureTrackLibrary(){
 if(libraryReady)return Promise.resolve();
 if(!libraryLoad){
  const pending=loadTracks().finally(()=>{if(libraryLoad===pending)libraryLoad=null;});
  libraryLoad=pending;
 }
 return libraryLoad;
}
async function restoreExistingTracks(token){
 // Restore existing takes without fetching recorder code for a first-time chart reader.
 try{
  if(!recorder&&!libraryLoad&&indexedDB.databases&&!(await indexedDB.databases()).some(db=>db.name==='melete-full-song-takes-v1'))return true;
 }catch{return;} // An explicit Add/Record will report any storage error.
 if(token===revision)await ensureTrackLibrary();
}
async function addTrack(){
 const token=revision,id=song.id,kind=$('trackKind').value;
 await ensureTrackLibrary();if(token!==revision)return null;
 if(!libraryReady)throw Error(libraryError||'Local tracks unavailable.');
 const lane=T.createTrack(id,kind,lanes);
 await recorder.saveTrack(lane);if(token!==revision)return null;
 lanes.push(lane);targetId=lane.id;renderTracks();return lane;
}
async function startRecord(id=null){
 openingCue.stop();
 if(Book.portable||document.body.hasAttribute('data-cached-reader'))return;
 if(recording){if(!id||id===targetId)await finishRecord(false);return;}
 if(locked())return;
 const selectedRevision=revision,request=++recordRequest;
 if(playing||waitingPlay)stop();
 try{
  await Promise.all([ensureAudio(),resumeAudioLoad(),ensureTrackLibrary()]);
  if(selectedRevision!==revision||request!==recordRequest||locked()||!buffers.length||!libraryReady)return;
  if(!recordBuffered()){status('Buffering backing for recording…');await streamEntry.wait(activeLoop()?.end??duration(),abort.signal);}
 }catch(e){if(selectedRevision===revision&&e.name!=='AbortError')setError(e);return;}
 if(selectedRevision!==revision||request!==recordRequest||locked())return;
 stopLiveClick();
 pitchView.cancelPreview();
 if(id)targetId=id;
 stop();micCheck.close();busy=true;lastRecordError='';update();const token=revision,intent=playToken;
 try{
  // Resume on the gesture, before IDB and the device prompt.
  await ensureAudio();const lane=activeLane()||await addTrack();if(!lane)return;
  if(lane.instrument==='voice'&&pitchJob?.mode==='none')syncPitchMode(true);
  const region=activeLoop(),end=region?.end??duration();
  await prepareMix(false,lane.id,end);if(current>=end-.1)current=region?.start??0;
  const sourcePosition=current,options={songId:song.id,sourceVersion:sourceVersion(),sourcePosition,rate:rate(),shift:shift(),
   trackId:lane.id,trackName:lane.name,instrument:lane.instrument,mix:audibleStems().map(m=>({...m})),deviceId:prefs.device,playbackContext:ctx};
  const prepared=await recorder.prepare(options);if(token!==revision||intent!==playToken||document.hidden){await recorder.cancel();return;}
  const trackTimingMs=lane.latencyOverrideMs,monitorLatency=MeleteFullPracticeTiming.validTrackMs(trackTimingMs)?trackTimingMs/1000:prepared.latency;
  const ref=pitchJob?.mode==='reference',voiceDub=ref&&lane.instrument==='voice';
  if(voiceDub)await harmonyReady;
  if(voiceDub||prefs.sing&&!ref)await preparePitch({...prepared,latency:monitorLatency},voiceDub);
  if(token!==revision||intent!==playToken||document.hidden){stopPitch();await recorder.cancel();return;}
  const entry=entryTiming(sourcePosition,true,.2),{plan,punchAt}=entry;
  const maxSeconds=(end-sourcePosition)/rate()+Math.max(prepared.latency,monitorLatency);
  recorder.startAt({playbackAt:punchAt,sourcePosition,maxSeconds,trackTimingMs,pickupSeconds:Math.min(.18,plan.duration)});
  recordEndAt=punchAt+maxSeconds;
  startWithEntry(entry,false,end);
  recording=true;status(leadIn?'Count-in: '+lane.name:'Recording '+lane.name);
  void refreshMicrophones().catch(()=>{});
 }catch(e){stop();await recorder.cancel();if(e.name!=='AbortError')setError(e);}finally{busy=false;update();}
}
async function finishRecord(complete){
 if(!recording||finishing)return;finishing=true;
 const stoppedAt=ctx.currentTime,cancel=leadIn&&stoppedAt<leadIn.punchAt?leadIn:null;stop();
 finishingPunch=cancel?null:recorder.owned?.writer?.record.id;let saved=null;
 const captureThrough=!complete&&!lastRecordError&&!document.hidden&&ctx.state==='running'?stoppedAt:undefined;
 try{saved=await recorder.stop({complete,cancelLead:!!cancel,captureThrough});status(lastRecordError,!!lastRecordError);}
 catch(e){setError(e);}finally{
  recording=false;layerAudio.forget(targetId);await loadTracks();finishing=false;update();
  const pending=queuedPunchUndo;finishingPunch=queuedPunchUndo=null;
  if(pending&&saved?.id===pending&&recordingEdits.undo?.id===pending)await moveRecording('undo');
 }
}
async function loadTracks(snapshot){
 if(!song)return;const id=song.id,version=sourceVersion(),epoch=++loadEpoch;
 try{
  let historyWarning='';
  await ensureRecorder();if(epoch!==loadEpoch||id!==song.id)return;
  if(!snapshot){
   await recorder.store.purgeDeleted(id);
   try{snapshot=await recorder.trackLibrary(id,version);}
   catch(e){snapshot={rows:await recorder.store.list(id),history:{}};historyWarning='Recording history unavailable: '+e.message;}
  }
  if(epoch!==loadEpoch||id!==song.id||version!==sourceVersion())return;
  const {rows,history}=snapshot;recordingEdits=history;
  lanes=T.collect(rows);libraryReady=true;libraryError=historyWarning;if(historyWarning)status(historyWarning,true);
  if(!activeLane())targetId=null;
  if(soloIds.size){
   const available=new Set([...lanes.map(l=>l.id),...mix.map(m=>'stem:'+m.id)]);
   for(const id of soloIds)if(!available.has(id))soloIds.delete(id);
   syncStemMix();
  }
  const until=Math.max(0,...rows.map(t=>t.deleteAfter||0));clearTimeout(undoTimer);$('undoDelete').hidden=until<=Date.now();
  $('undoDelete').dataset.at=String(until-MeleteRecording.DELETE_UNDO_MS);
  if(until>Date.now())undoTimer=setTimeout(()=>{$('undoDelete').hidden=true;void recorder.store.purgeDeleted(id).catch(setError);},until-Date.now()+5);
  renderTracks();
  // Old takes have no envelope. Read them one at a time without acquiring an input or blocking the transport.
  void (async()=>{for(const l of lanes)for(const c of l.clips){if(epoch!==loadEpoch||song.id!==id)return;
   if(!c.envelope){c.envelope=await recorder.readEnvelope(c);if(epoch===loadEpoch)drawLane(l);}
  }})().catch(e=>{if(epoch===loadEpoch)setError(e);});
 }catch(e){if(epoch===loadEpoch){recordingEdits={};libraryReady=false;libraryError='Local tracks unavailable: '+e.message;status(libraryError,true);}}
 update();
}
async function moveRecording(direction){
 const clip=recordingEdits[direction];if(!clip||locked()||loading||!libraryReady)return;
 if(playing||waitingPlay)stop();busy=true;update();
 try{
  const result=await recorder.trackLibrary(song.id,sourceVersion(),{direction,expected:clip.id});
  const laneId=clip.trackId||'legacy:'+clip.id;layerAudio?.forget(laneId);
  await loadTracks(result);
  status((direction==='undo'?'Undid ':'Restored ')+(lanes.find(l=>l.id===laneId)?.name||'recording')+' #'+clip.number);
 }catch(e){await loadTracks();setError(e);}finally{busy=false;update();}
}
function saveLane(l,patch){
 const before=Object.fromEntries(Object.keys(patch).map(k=>[k,l[k]]));Object.assign(l,patch);pendingTrackEdits++;
 return recorder.saveTrack(l,patch).then(()=>true,error=>{
  for(const key of Object.keys(patch))if(l[key]===patch[key])l[key]=before[key];
  if(lanes.includes(l))renderTracks();setError(error);return false;
 }).finally(()=>{pendingTrackEdits--;});
}
function soloStem(i){
 toggleSolo('stem:'+mix[i].id);
}
function soloLane(id){
 toggleSolo(id);
}
function toggleSolo(id){if(!soloIds.delete(id))soloIds.add(id);syncStemMix();updateLaneMix();}
function mixButton(mode,name,fn){
 const b=document.createElement('button');b.type='button';b.className=mode;b.textContent=mode==='mute'?'M':'S';
 b.setAttribute('aria-label',(mode==='mute'?'Mute ':'Solo ')+name);b.setAttribute('aria-pressed','false');
 b.dataset.help=mode==='mute'?'Mute this track, even when soloed.':'Add or remove this track from the solo group.';
 b.onclick=fn;return b;
}
function syncMixRow(row,track,id,audible){
 const muted=!track.on,soloed=soloIds.has(id);
 row.classList.toggle('track-muted',muted);row.classList.toggle('solo-muted',!muted&&!audible);
 const m=row.querySelector('.mute'),s=row.querySelector('.solo'),name=track.name??row.querySelector('.stem-name').textContent;
 m.setAttribute('aria-pressed',String(muted));s.setAttribute('aria-pressed',String(soloed));
 m.title=(muted?'Unmute ':'Mute ')+name;s.title=(soloed?'Remove '+name+' from':'Add '+name+' to')+' solo mix';
}
function updateLaneMix(){
 const out=audibleLanes();lanes.forEach((l,i)=>{const r=localRows.get(l.id);if(r)syncMixRow(r,l,l.id,out[i].on);});
 layerAudio?.mix(out);
 if(!duration()||edgeSettings()?.outro==null)return;
 normalListeningEnd=listeningEnd(null);
 if(!playing||locked()||loading)return;
 const region=playLoop?activeLoop():null,end=region?listeningEnd(region):normalListeningEnd;
 if(Math.abs(end-playEnd)<.002)return;
 const pos=position(),past=pos>=end-.01;
 seek(past?(region?.start??end):pos,{startPlayback:!past||!!region,bypassLoop:!region});
}
function iconButton(cls,icon,title,fn){
 const b=document.createElement('button');b.type='button';b.className=cls;b.title=title;b.setAttribute('aria-label',title);
 b.innerHTML=`<i data-lucide="${icon}"></i>`;b.onclick=()=>{void Promise.resolve(fn()).catch(setError);};return b;
}
function selectTarget(l){if(!locked()){targetId=l.id;update();}}
// Keep 5% resolution for saved settings and 10-point taps; coarser drag stops
// above the original ceiling make a quiet mic reachable in one phone gesture.
const takeGainPercents=Array.from({length:321},(_,i)=>i*5);
const takeGainDragStops=takeGainPercents.filter(v=>v<=200||v%(v<=400?25:v<=800?50:100)===0);
function renderTracks(){
 $('layers').replaceChildren();localRows.clear();
 for(const l of lanes){
  const row=document.createElement('div');row.className='local-track';row.dataset.id=l.id;row.dataset.kind=l.instrument;
  row.setAttribute('role','group');row.setAttribute('aria-label',l.name+' track');localRows.set(l.id,row);
  const controls=document.createElement('div');controls.className='local-controls';
  const mute=mixButton('mute',l.name,()=>{saveLane(l,{on:!l.on});updateLaneMix();});
  const solo=mixButton('solo',l.name,()=>soloLane(l.id));
  const name=document.createElement('input');name.className='track-name';name.value=l.name;name.maxLength=48;name.setAttribute('aria-label','Track name');name.title='Rename or select track';
  name.onfocus=()=>selectTarget(l);name.onchange=async()=>{
   const val=name.value.trim();if(!val||val===l.name){name.value=l.name;return;}
   if(!await saveLane(l,{name:val})||l.name!==val||!row.isConnected)return;
   name.value=val;row.setAttribute('aria-label',val+' track');
   for(const [button,label] of [[mute,'Mute '+val],[solo,'Solo '+val],[dl,'Download '+val+' recording'],[trim,'Adjust '+val+' clip gain'],[timing,'Adjust '+val+' timing'],[del,'Delete '+val+' track']]){
    button.title=label;button.setAttribute('aria-label',label);
   }
   level.setAttribute('aria-label',val+' volume');canvas.setAttribute('aria-label',val+' position');updateLaneMix();update();
  };
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();name.blur();}else if(e.key==='Escape'){name.value=l.name;name.blur();}};
  const level=document.createElement('button');level.className='track-level';level.setAttribute('aria-label',l.name+' volume');
  level.dataset.help='Playback gain for this recorded track, up to 1600% (+24 dB). The original WAV is unchanged.';
  const num=practiceNumber(level,{values:takeGainPercents,stepValues:()=>takeGainDragStops,defaultValue:100,clickStep:10,pixelsPerStep:4,format:v=>v+'%',aria:v=>v+'%',onHold:()=>soloLane(l.id)});
  num.setValue(l.level*100,false);level.oninput=()=>{saveLane(l,{level:num.value()/100});updateLaneMix();};
  const actions=document.createElement('div');actions.className='track-actions';
  const rec=iconButton('lane-record','circle','Record '+l.name,()=>startRecord(l.id));
  rec.dataset.help='Count in, then record from the cursor. A new pass replaces only the overlapping audio on this track.';
  const dl=iconButton('download-track','download','Download '+l.name+' recording',()=>downloadLane(l));dl.disabled=!l.clips.length;
  const trim=iconButton('clip-gain','sliders-horizontal','Adjust '+l.name+' clip gain',()=>openClips(l,true));
  trim.dataset.help='Set playback gain for one saved take. Its original WAV is unchanged.';
  const timing=iconButton('track-timing','timer','Adjust '+l.name+' timing',()=>openTrackTiming(l));
  timing.setAttribute('aria-haspopup','dialog');timing.setAttribute('aria-controls','trackTiming');
  trackTimingButton(timing,l.latencyOverrideMs);
  const del=iconButton('delete-track','trash-2','Delete '+l.name+' track',async()=>{
   if(locked())return;if(playing)stop();busy=true;update();
   try{await recorder.deleteTrack(song.id,l.id);layerAudio?.forget(l.id);await loadTracks();}finally{busy=false;update();}
  });
  actions.append(rec,timing,trim,dl,del);controls.append(name,mute,solo,level,actions);
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=50;canvas.tabIndex=0;canvas.setAttribute('role','slider');
  canvas.setAttribute('aria-label',l.name+' position');canvas.setAttribute('aria-valuemin','0');canvas.setAttribute('aria-valuemax',String(waveDuration()));
  canvas.onclick=e=>{if(locked())return;selectTarget(l);const b=canvas.getBoundingClientRect();seek(playTime((e.clientX-b.left)/b.width*waveDuration()));};
  row.spans=T.segments(l,sourceVersion(),duration());
  const older=l.clips.some(c=>c.sourceVersion!==sourceVersion());
  if(older){const warn=document.createElement('span');warn.className='clip-warning';warn.textContent='Other source';warn.title='Clips made with a different recording stay available to download. Switch back to their recording to play them in sync.';actions.insertBefore(warn,del);}
  row.append(controls,waveBed(canvas));$('layers').append(row);drawLane(l);
 }
 updateLaneMix();update();
}
function downloadClip(l,c){return recorder.wav(c.id).then(w=>download(w,`${l.song}-${l.name.replace(/[^\w-]+/g,'-')}-${c.number||c.createdAt}.wav`));}
function downloadLane(l){
 if(l.clips.length===1)return downloadClip(l,l.clips[0]);
 openClips(l,false);
}
function openClips(l,editing){
 if(!l.clips.length||editing&&locked())return;
 if(editing&&playing)stop();
 downloadSelection=l;
 const refs=catalog.references?.[song.id],base=catalog.songs.find(s=>s.id===song.id);
 const versions=new Map([[base.tracks.map(t=>t.sha256||t.file).join(':'),refs?.defaultLabel||'']]);
 for(const r of Object.values(refs?.alternatives||{}))versions.set(r.overdubClock||r.tracks.map(t=>t.sha256||t.file).join(':'),r.label);
 $('clipFile').replaceChildren(...l.clips.map(c=>{
  const label=versions.get(c.sourceVersion)??'Other source';
  return new Option(`#${c.number} · ${clock(c.sourcePosition)} · ${clock(c.frames/c.sampleRate)}${label?' · '+label:''}${c.recordingUndone?' · Undone':''}`,c.id);
 }));
 $('clipFile').value=(l.clips.findLast(c=>c.sourceVersion===sourceVersion())||l.clips.at(-1)).id;
 $('clipDialogLabel').textContent=editing?'Recording to adjust':'Original recording';
 $('clipGainField').hidden=$('applyClipGain').hidden=!editing;$('rawClipWav').hidden=editing;$('clipGain').disabled=!editing;
 $('clipFile').onchange();$('clipDownload').returnValue='';$('clipDownload').showModal();
}
$('clipFile').onchange=()=>{$('clipGain').value=String(downloadSelection?.clips.find(c=>c.id===$('clipFile').value)?.gainDb??0);};
$('clipDownload').onclose=async()=>{
 const l=downloadSelection,c=l?.clips.find(c=>c.id===$('clipFile').value),action=$('clipDownload').returnValue;downloadSelection=null;
 if(!c)return;
 if(action==='download'){void downloadClip(l,c).catch(setError);return;}
 if(action!=='apply'||locked()||!lanes.includes(l))return;
 const db=$('clipGain').valueAsNumber;busy=true;update();
 try{
  await recorder.setClipGain(c,db);c.gainDb=db;layerAudio?.forget(l.id);drawLane(l);
  status(l.name+' #'+c.number+': '+(db>0?'+':'')+db+' dB');
 }catch(e){setError(e);}finally{busy=false;update();}
};
$('addTrack').onclick=async()=>{if(!canAddTrack())return;busy=true;update();try{await addTrack();}catch(e){setError(e);}finally{busy=false;update();}};
$('trackKind').onchange=()=>update();
for(const direction of ['undo','redo'])$(direction+'Recording').onclick=()=>moveRecording(direction);
bindToggle('countIn',on=>{changePulse('countIn',on);persist();update();});
$('countIn').dataset.help='Count before Play or Record, even with the metronome off. Loops repeat without another count.';
$('countInBeats').oninput=()=>{if(!song||locked()||leadIn)return;prefs.songs[song.id]={...config(),countInBeats:beatCount.value()};persist();};
$('countInBeats').dataset.help='Preparatory beats for this song. Click to add one, or drag to adjust.';
$('metronome').dataset.help='Clicks on each beat and lights on beat one. Set click volume to zero for the light alone.';
$('undoDelete').onclick=async()=>{if(locked())return;if(playing)stop();busy=true;update();try{await recorder.undo(song.id);await loadTracks();}catch(e){setError(e);}finally{busy=false;update();}};
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}
let deviceRead=0;
async function refreshMicrophones(){
 if(!navigator.mediaDevices)return;const request=++deviceRead,ds=await navigator.mediaDevices.enumerateDevices();if(request!==deviceRead)return;
 timingDevices=ds;
 const allowOther=catalog?.microphone==='auto',preferred=I.preferred(ds,prefs.device,prefs.deviceExplicit,allowOther);
 if(!prefs.deviceExplicit&&preferred?.deviceId)prefs.device=preferred.deviceId;
 const sel=$('micDevice');sel.replaceChildren(new Option(allowOther?'Automatic microphone':'Samson / G-Track (preferred)',''));
 ds.filter(d=>d.kind==='audioinput'&&d.deviceId).forEach((d,i)=>sel.append(new Option(d.label||`Input ${i+1}`,d.deviceId)));
 if(prefs.device&&!Array.from(sel.options).some(o=>o.value===prefs.device))sel.append(new Option('Unavailable input',prefs.device));
 sel.value=prefs.device;
 if(trackTimingDialog.open)paintTrackTiming();
}
navigator.mediaDevices?.addEventListener?.('devicechange',()=>{recorder?.routes.changed();void refreshMicrophones().catch(()=>{});});
function releaseCheck(){const o=checkInput;checkInput=null;if(o?.borrowed)return;o?.source?.disconnect();o?.stream?.getTracks().forEach(t=>t.stop());void o?.context?.close().catch(()=>{});}
async function acquireCheck(){
 const shared=singInput?.source?singInput:recorder?.owned?.source?recorder.owned:null;
 if(shared){checkInput={borrowed:true};return{source:shared.source,context:shared.context,track:shared.track||shared.stream.getAudioTracks()[0]};}
 const o={context:new AudioContext()};checkInput=o;await o.context.resume();try{o.stream=await selectedInput(MeleteMicrophoneCheck.rawAudioConstraints(prefs.device));if(checkInput!==o){o.stream.getTracks().forEach(t=>t.stop());throw new DOMException('Canceled','AbortError');}o.source=o.context.createMediaStreamSource(o.stream);await refreshMicrophones();return{source:o.source,context:o.context,track:o.stream.getAudioTracks()[0]};}catch(e){releaseCheck();throw e;}
}
const micCheck=new MeleteMicrophoneCheck.Check({dialog:$('microphoneCheck'),trigger:$('checkMicrophone'),select:$('micDevice'),inline:true,acquire:acquireCheck,release:releaseCheck,refresh:refreshMicrophones,busy:()=>recording||busy||!!singInput,choose:id=>{prefs.device=id;prefs.deviceExplicit=!!id;persist();},failureMessage:e=>e.message});
const timingDialog=$('timingCheck'),timingStatus=$('timingStatus');
function selectedMeasurement(){
 if(!recorder)return null;
 const selected=timingDevices.find(d=>d.kind==='audioinput'&&d.deviceId===(prefs.device||'default'));
 if(prefs.device&&!selected)return null;
 const route=ctx&&recorder.routes.describe(timingDevices,{groupId:selected?.groupId},{sampleRate:48000},ctx,prefs.device,selected?.label);
 return recorder.routes.read(route,false);
}
$('openTimingCheck').onclick=async()=>{
 if(locked()||playing||waitingPlay||leadIn)return;
 micCheck.close();
 try{await ensureRecorder();}catch(e){setError(e);return;}
 const previous=selectedMeasurement();
 timingStatus.dataset.result='';
 timingStatus.textContent=previous?'Last measured: '+Math.round(previous.seconds*1000)+' ms. The setup is checked again when you record.':'No measurement for this setup yet. New recordings use the browser estimate until you measure.';
 timingDialog.showModal();
};
$('measureTiming').onclick=async()=>{
 if(timingRun||locked()||playing)return;
 const run=timingRun=new AbortController();busy=true;$('measureTiming').disabled=true;$('closeTimingCheck').textContent='Cancel';
 timingStatus.dataset.result='';timingStatus.textContent='Listening for four chirps…';update();
 try{
  await ensureAudio();run.signal.throwIfAborted();
  const result=await recorder.calibrate({deviceId:prefs.device,playbackContext:ctx,master,signal:run.signal});
  timingStatus.textContent='Measured '+Math.round(result.seconds*1000)+' ms. Check chirp: '+Math.abs(result.residualMs)+' ms from expected. '+
   (result.persistent?'Saved for this input and output.':'This tab only; measure again after a reload or device change.');
 }catch(e){if(e.name!=='AbortError'){timingStatus.dataset.result='error';timingStatus.textContent=(e.message||'Measurement failed.')+' No calibration was changed.';}}
 finally{timingRun=null;busy=false;$('measureTiming').disabled=false;$('closeTimingCheck').textContent='Close';update();}
};
$('closeTimingCheck').onclick=()=>timingDialog.close();
timingDialog.addEventListener('close',()=>timingRun?.abort());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timingRun)timingDialog.close();});
window.addEventListener('pagehide',()=>timingRun?.abort());
const trackTimingDialog=$('trackTiming'),trackTimingMode=$('trackTimingMode'),trackMs=$('trackTimingMs'),trackTimingBounds=MeleteFullPracticeTiming;
let timingDraft=null;
const msText=v=>Math.round(v)+' ms';
function trackTimingButton(button,ms){
 const label=ms==null?'As recorded':'Override: '+msText(ms);
 button.classList.toggle('timing-override',ms!=null);button.setAttribute('aria-description',label);
 button.dataset.help=label+'. Adjust this track’s timing.';
}
const timingNumber=MeleteDragNumber(trackMs,{
 values:Array.from({length:trackTimingBounds.trackMaxMs-trackTimingBounds.trackMinMs+1},(_,i)=>trackTimingBounds.trackMinMs+i),
 defaultValue:()=>Math.round(timingDraft?.original??0),clickStep:5,pixelsPerStep:1,format:msText,aria:msText
});
function draftTiming(){return timingDraft?.enabled?timingDraft.custom:null;}
function paintTrackTiming(){
 const d=timingDraft;if(!d)return;
 trackTimingMode.setAttribute('aria-checked',String(d.enabled));
 timingNumber.setValue(d.enabled?d.custom:d.original,false);
 $('applyTrackTiming').disabled=draftTiming()===d.before;
 const result=selectedMeasurement(),use=$('useMeasuredTiming');use.disabled=!result;
 use.querySelector('span').textContent=result?'Use measured: '+msText(result.seconds*1000):'Use measured';
 $('trackTimingHint').textContent=result?'Use the measurement only if this track used the same mic and output.':'No measurement for this setup. Use the stopwatch beside the mic selector, or adjust the number by ear.';
}
function setDraftTiming(value){
 if(!timingDraft)return;
 timingDraft.enabled=value!==null;timingDraft.measuredAt=null;
 if(value!==null)timingDraft.custom=value;
 paintTrackTiming();
}
trackMs.oninput=()=>setDraftTiming(timingNumber.value());
resettable(trackMs,draftTiming,setDraftTiming,null);
trackMs.addEventListener('keydown',e=>{if(e.key==='0')setDraftTiming(null);});
trackTimingMode.onclick=()=>setDraftTiming(timingDraft.enabled?null:timingDraft.custom);
trackTimingMode.onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();setDraftTiming(e.key==='ArrowLeft'?null:timingDraft.custom);
};
$('useMeasuredTiming').onclick=()=>{
 const r=selectedMeasurement();if(!r||!timingDraft){paintTrackTiming();return;}
 setDraftTiming(r.seconds*1000);timingDraft.measuredAt=r.measuredAt;
};
function openTrackTiming(lane){
 if(locked()||!lane.clips.length)return;
 const values=lane.clips.map(c=>(c.latency||0)*1000),low=Math.min(...values),high=Math.max(...values);
 const original=values.at(-1),before=lane.latencyOverrideMs??null;
 timingDraft={lane,before,original,custom:before??original,enabled:before!==null,measuredAt:null};
 $('trackTimingTitle').textContent=lane.name+' timing';
 $('trackTimingOriginal').textContent='As recorded: '+(Math.round(low)===Math.round(high)?msText(low):Math.round(low)+'–'+msText(high)+' across takes')+'. Higher compensation plays this track earlier.';
 paintTrackTiming();trackTimingDialog.returnValue='';trackTimingDialog.showModal();
 void refreshMicrophones().catch(()=>{});
}
trackTimingDialog.onclose=async()=>{
 const d=timingDraft,value=draftTiming();timingDraft=null;
 if(!d||trackTimingDialog.returnValue!=='apply'||value===d.before||locked()||!lanes.includes(d.lane))return;
 if(d.measuredAt!==null&&d.measuredAt!==selectedMeasurement()?.measuredAt){setError(Error('Audio setup changed. Reopen track timing and choose the measurement again.'));return;}
 const l=d.lane;busy=true;update();
 try{
  await recorder.saveTrack(l,{latencyOverrideMs:value},d.before);l.latencyOverrideMs=value;
  const row=localRows.get(l.id);
  if(row){row.spans=T.segments(l,sourceVersion(),duration());trackTimingButton(row.querySelector('.track-timing'),value);drawLane(l);}
  layerAudio?.forget(l.id);
 }catch(e){setError(e);await loadTracks();}
 finally{busy=false;update();updateLaneMix();}
};
$('play').onclick=()=>void play({countIn:true});$('record').onclick=()=>void startRecord();$('rewind').onclick=rewindSong;$('loop').onclick=toggleLoop;
for(const side of ['start','end'])L.bindPoint($('loop'+(side==='start'?'Start':'End')),()=>setLoopPoint(side),clearLoop);
$('measureRuler').onclick=e=>{const r=e.currentTarget.getBoundingClientRect(),t=playTime((e.clientX-r.left)/r.width*waveDuration());seek(L.mode(loopState,bars)==='time'?t:L.at(bars,t).start);};
new ResizeObserver(renderRuler).observe($('measureRuler'));
function preset(kind){
 if(loading)return;soloIds.clear();
 mix.forEach(m=>m.on=kind==='all'||(kind==='reharm'?MeleteFullPracticeAudio.isVocal(m.id)||m.id==='drums':!MeleteFullPracticeAudio.isVocal(m.id)));
 volumes();updateLaneMix();
}
$('metronome').onclick=()=>{changePulse('click',!pulseOn('click'));clickTrack?.mix(pulseOn('click'),clickLevel.value()/100);persist();update();};$('clickLevel').oninput=()=>{prefs.clickLevel=clickLevel.value();clickTrack?.mix(pulseOn('click'),prefs.clickLevel/100);if(cueGain)cueGain.gain.setTargetAtTime(2*prefs.clickLevel/100,ctx.currentTime,.005);persist();};
$('clickLevel').addEventListener('input',()=>liveClock?.setLevel(clickLevel.value()/100));
window.addEventListener('pagehide',stopLiveClick);
for(const [id,initial] of Object.entries({countIn:true,metronome:true,leadChordLyrics:false,leadNumbers:true,leadChords:true,
 leadLyrics:true,leadHarmony:true,leadInstruments:false,tabFingers:true,referenceContour:true,showRuntimes:true,includeIntro:true,includeOutro:()=>!song?.vocalBoundaries?.cutOutro,
 keepShapes:()=>!!(displayedChartKey()&&C.pitchDisplay(song.id,displayedChartKey(),shift(),true,undefined,song.referenceId).keepShapes)})){
 const el=$(id),read=()=>el.getAttribute('aria-pressed')==='true';
 resettable(el,read,v=>{if(v!==read())el.click();},initial);
}
$('all').onclick=()=>preset('all');$('reharm').onclick=()=>preset('reharm');$('noVocals').onclick=()=>preset('band');
$('playReharm').onclick=()=>{
 if(loading||!song?.reharmPractice)return;
 soloIds.clear();
 for(const m of mix)if(m.id==='vocals'||m.id===song.reharmPractice.guide){m.on=true;soloIds.add('stem:'+m.id);}
 volumes();updateLaneMix();
};
$('fullscreen').onclick=()=>{
 if(!document.fullscreenElement&&!nativeStageAvailable())return openReader(true);
 void(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(e=>status(e.message,true));
};
$('record').setAttribute('aria-keyshortcuts','R');$('rewind').setAttribute('aria-keyshortcuts','ArrowUp Home');$('rewind').title='Return to beginning (Up / Home)';
const help={speed:'Change tempo without changing pitch. Click +5%; drag vertically.',transpose:'Change key by semitone; vocals retain formants. Drums retain their pitch.',record:'R: start or stop recording to the selected track. Captures one pass through the selected loop or to the song end. Headphones keep the backing out.',rewind:'Up or Home: return to the beginning.',loop:'Repeat the selected bars or time range. Turning off keeps endpoints. Without a range, selects the whole recording.',scale:'Resize waveform and pitchbar height; lyrics keep their size.',stretch:'Change waveform and pitchbar horizontal scale.',play:'Space/K: play or pause. Left/Right: four estimated beats.',source:'Open the selected full recording source.'};for(const [id,text]of Object.entries(help))$(id).dataset.help=text;MeleteSettingsHelp($('player'),$('settingsHelp'),$('settingsTooltip'));
$('downloadRecovery').onclick=async()=>{const r=recorder.recovery();if(r)download(await recorder.recoveryWav(),`${song.id}-recovery.wav`);};$('retryRecovery').onclick=async()=>{try{await recorder.retry();await loadTracks();update();}catch(e){status(e.message,true);}};
let chartScroll=null,chartFrame=0;
const scrollButton=$('chartAutoScroll'),reading=MeleteFullPracticeLyricFollow;
function readingPane(){
 if(lyricView==='lead')return leadFollow.body;
 if(lyricView==='lyrics')return singerFollow.body;
 if(lyricView==='tabs')return $('tabBody');
 if(guitarSide(lyricView))return $('guitarParts');
 if(inScoreView())return $('pianoBody');
 if(lyricView==='melodies')return $('melodyBody');
 if(lyricView==='claps')return $('clapsBody');
 if(lyricView==='bass'||lyricView==='pitch')return $('bassBody').querySelector('.harmony-viewport')||$('bassBody');
 return null;
}
function readingFollow(){return lyricView==='lead'?leadFollow:lyricView==='lyrics'?singerFollow:null;}
function stopChartScroll(){
 cancelAnimationFrame(chartFrame);chartScroll=null;chartFrame=0;
 scrollButton.setAttribute('aria-pressed','false');scrollButton.title='Start silent scrolling on the first written bar';
}
function timedReadingRows(f){
 if(f===singerFollow)return {rows:f.rows.filter(r=>r.el&&inConcertLyrics(r.at)).map(r=>({at:scoreToPlay(r.at),el:r.el})),
  end:duration()||Program.seconds(song)};
 if(leadMaterial?.token!==revision)return null;
 const sheet=performanceSheet(leadMaterial.sheet);
 const cells=new Map();
 for(const el of f.body.querySelectorAll('.lead-bar[data-measures],.lead-counted-rest[data-measures],.prose-measure[data-bar]')){
  for(const n of (el.dataset.measures??el.dataset.bar).split(' '))if(!cells.has(+n))cells.set(+n,el);
 }
 const rows=[];let at=0,secondsPerBeat=.5;
 for(const b of sheet.bars){
  const el=cells.get(b.number);
  if(el)rows.push({el,at});
  // Live-only tags have no source timestamp; carry the previous pulse through them.
  if(b.end>b.start&&b.beats>0)secondsPerBeat=(b.end-b.start)/b.beats;
  at+=secondsPerBeat*b.beats;
 }
 return {rows,end:at};
}
function chartGeometry(f,initial=true){
 const pages=f.pages,paged=pages?.count>1;
 const pane=f.body,port=paged?pane:reading.scrollPort(pane);if(!port)return null;
 const clock=timedReadingRows(f);if(!clock?.rows.length)return null;
 const height=Math.min(port.clientHeight,innerHeight),box=port.getBoundingClientRect();
 const origin=port===document.scrollingElement?0:box.top,top=paged?pages.index:port.scrollTop;
 const maxScroll=port.scrollHeight-port.clientHeight;
 const limit=paged?pages.count-1:port===pane?maxScroll:Math.min(maxScroll,pane.getBoundingClientRect().bottom-origin+top-height);
 if(limit<1)return null;
 const points=[];
 for(const {at,el} of clock.rows){
  if(!el.getClientRects().length)continue;
  points.push({at,pos:paged?pages.pageOf(el):el.getBoundingClientRect().top-origin+port.scrollTop});
 }
 const plan=reading.readingPlan(points,initial?top:0,height,limit,paged);
 return plan&&{plan,port,pages,paged,end:clock.end,height:port.clientHeight,width:port.clientWidth,count:pages?.count};
}
function timedFrame(now){
 const t=chartScroll;if(!t)return;
 if(document.hidden||playing||recording||revision!==t.revision||t.follow!==readingFollow()){stopChartScroll();return;}
 let g=t.geom;
 if(!g.port.isConnected||g.port.clientHeight!==g.height||g.port.clientWidth!==g.width||t.follow.pages?.count!==g.count){
  g=t.geom=chartGeometry(t.follow,false);if(!g){stopChartScroll();return;}
 }
 const at=t.from+(now-t.start)*t.speed/1000,value=g.plan.position(at);
 if(g.paged){if(g.pages.index!==value)g.pages.turn(value,false,'smooth');}else if(Math.abs(g.port.scrollTop-value)>=.5)g.port.scrollTop=value;
 if(at>=g.end){stopChartScroll();return;}
 chartFrame=requestAnimationFrame(timedFrame);
}
scrollButton.onclick=()=>{
 if(chartScroll){stopChartScroll();return;}
 const f=readingFollow();
 if(!f||playing||recording||busy||song?.pitchCue)return;
 f.pages?.fit();
 const g=chartGeometry(f);if(!g){scrollButton.title=f.rows.length?'The chart fits on one screen':'The chart is not ready yet';return;}
 const preset=livePreset(),factor=preset?.bpm&&config().liveBpm?config().liveBpm/preset.bpm:1;
 chartScroll={revision,follow:f,geom:g,from:g.plan.from,start:performance.now(),speed:rate()*factor};
 scrollButton.setAttribute('aria-pressed','true');scrollButton.title='Stop silent chart scrolling';
 chartFrame=requestAnimationFrame(timedFrame);
};
for(const kind of ['pointerdown','wheel'])document.addEventListener(kind,e=>{
 if(chartScroll&&(chartScroll.follow.body.contains(e.target)||e.target.closest('#leadDisplay,#singerTools,#singerSize,#readerPageNav,#bandOpen')))stopChartScroll();
},{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopChartScroll();});
function pagePedal(e){
 // Desktop Up is transport. Touch readers still accept arrow-emulating pedals.
 if(e.key==='ArrowUp'&&song&&!song.pitchCue&&!Book.portable&&!document.body.hasAttribute('data-cached-reader')&&
    !iPadReader&&!matchMedia('(pointer:coarse)').matches)return false;
 const keys={PageDown:1,ArrowDown:1,PageUp:-1,ArrowUp:-1};
 const direction=keys[e.key]||keys[e.code]||({33:-1,34:1,38:-1,40:1})[e.keyCode];
 if(!direction||e.defaultPrevented||e.isComposing||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey||e.target.isContentEditable||
    e.target.closest('input,textarea,select,[contenteditable=true],[role=spinbutton],[role=listbox]')||
    [...document.querySelectorAll('dialog[open]')].some(d=>d!==reader))return false;
 const pane=readingPane();if(!pane||pane.hidden||!pane.getClientRects().length)return false;
 if(!reader.open&&!$('lyricSheet').contains(e.target)){
  const box=pane.getBoundingClientRect(),neutral=e.target===document.body||e.target===document.documentElement||
   e.target.closest('#songList,#pickSong,#pocketNav')||e.key==='PageDown'||e.key==='PageUp';
  if(!neutral||Math.min(innerHeight,box.bottom)-Math.max(0,box.top)<Math.min(120,innerHeight*.3))return false;
 }
 const f=readingFollow(),pages=f?.pages;
 if(!(pages?.count>1)&&!reading.scrollPort(pane))return false;
 e.preventDefault();e.stopPropagation();
 if(!e.repeat){stopChartScroll();f?.intent();reading.pedalPage(pane,pages,direction);}
 return true;
}
function playbackKey(e){
 if(readingCue){
  if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.target.closest('select,input')){
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();if(!e.repeat)stepReader(e.key==='ArrowLeft'?-1:1);}
   if(e.key==='PageDown'||e.key==='PageUp'){
    e.preventDefault();const pane=$('readerSpeech');
    pane.scrollBy({top:(e.key==='PageUp'?-1:1)*pane.clientHeight*.85,behavior:'smooth'});
   }
  }
  return;
 }
 if(e.code==='Space'&&e.target.closest('#hearOpening'))return;
 if($('bandDialog').open||$('layoutDialog').open||e.target.closest('.circle-inline-chord'))return;
 if(e.code==='Space'&&e.target.closest('#kronosBody summary,#losingKeysPatch summary'))return;
 if(band?.session.role==='lead'&&![...document.querySelectorAll('dialog[open]')].some(d=>d!==reader)){
  const delta=band.stepKey(e);if(delta){e.preventDefault();e.stopPropagation();if(!e.repeat)void stepBand(delta).catch(e=>status(e.message,true));return;}
 }
 if(pagePedal(e))return;
 const target=e.target,key=e.key.toLowerCase(),choice=target.matches('input[type=checkbox],input[type=radio]');
 const consume=()=>{e.preventDefault();e.stopPropagation();},scrub=target.id==='readerSeek';
 if(key==='z'&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.isComposing&&!e.defaultPrevented&&!song?.pitchCue){
  if(target.isContentEditable||target.closest('textarea,select,input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])')||
     [...document.querySelectorAll('dialog[open]')].some(d=>d!==reader))return;
  const dir=e.shiftKey?'redo':'undo',del=$('undoDelete');
  if(dir==='undo'&&finishing&&finishingPunch){consume();if(!e.repeat)queuedPunchUndo=finishingPunch;return;}
  if(dir==='undo'&&!del.hidden&&!del.disabled&&Number(del.dataset.at)>=(recordingEdits.undo?.updatedAt||0)){
   consume();if(!e.repeat)del.click();return;
  }
  if(!$(dir+'Recording').disabled){consume();if(!e.repeat)void moveRecording(dir);}
  return;
 }
 if(reader.open&&(e.code==='Space'||key==='k')&&!e.isComposing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&
    !e.defaultPrevented&&!target.isContentEditable&&(scrub||!target.closest('input,textarea,select,[contenteditable=true],#entranceEditor,#programDialog'))&&
    !(song?.pitchCue&&e.code==='Space'&&target.closest(choirControls))){
  // Space is transport even after using a chart button. Enter still activates that button.
  consume();if(song?.pitchCue)holdReaderChord(e);else if(!e.repeat)void readerPlayback();return;
 }
 if(song?.pitchCue)return; // Let Space and Enter activate the chord and navigation buttons natively.
 if(target.closest('[role=spinbutton]')&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','0'].includes(e.key))return;
 if(trackTimingDialog.open||timingDialog.open||programDialog.open||$('entranceEditor').open||target.closest('.lead-pass-detail')||(e.code==='Space'&&target.closest('.lead-entrance,.lead-pass-grid,.lead-prelude summary,.lead-route,.track-timing,#pickSong,#openTimingCheck,[data-panel]')))return;
 if(target.closest('#soloRange,.singer-line,#singerTools,#singerReading')&&(e.key===' '||e.key==='Enter'))return;
 if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||$('clipDownload').open||target.isContentEditable||
    ['SELECT','TEXTAREA'].includes(target.tagName)||(target.tagName==='INPUT'&&!(reader.open?scrub:choice)))return;
 if((e.key==='ArrowUp'||e.key==='Home')&&!e.shiftKey&&!target.closest('#transpose,#speed,.track-level,.scale-number,[role=tablist]')){
  consume();if(!e.repeat)rewindSong();return;
 }
 if(reader.open){
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.shiftKey&&!target.closest('[role=tablist]')){
   consume();seekBeats(e.key==='ArrowLeft'?-4:4);return;
  }
  if(e.key==='['||e.key===']'){e.preventDefault();if(!e.repeat)setLoopPoint(e.key==='['?'start':'end');return;}
  return; // Keep dialog buttons and scrolling native; never record behind the chart.
 }
 if(e.code==='Space'||key==='k'){
  if((choice||target.closest('.setting-toggle,.scale-number,#lyricView,#countInBeats,#keepShapes,#leadDisplay,.lead-form-step,.full-mixer .mute,.full-mixer .solo'))&&e.code==='Space')return;
  consume();if(!e.repeat)void play({countIn:true});return;
 }
 if(key==='r'){consume();if(!e.repeat&&!$('record').disabled)void startRecord();return;}
 if(e.key==='['||e.key===']'){consume();if(!e.repeat)setLoopPoint(e.key==='['?'start':'end');return;}
 // Deliberately keyboard-focused numeric controls retain their own arrow keys.
 if(target.closest('#transpose,#speed,.track-level,.scale-number,#lyricView'))return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){consume();seekBeats(e.key==='ArrowLeft'?-4:4);return;}
 if(e.key==='<'||e.key==='>'){
  if(!recording&&!busy&&!finishing){consume();speed.setValue(Math.max(.5,Math.min(2,rate()+(e.key==='<'?-.25:.25))),false);changed();}return;
 }
 const jump={j:-10,l:10}[key];
 if(jump!==undefined){consume();seek(position()+jump);}
 else if(/^[0-9]$/.test(key)){consume();seek(duration()*Number(key)/10);}
 else if(e.key==='End'){consume();seek(duration());}
 else if(key==='f')$('fullscreen').click();
}
document.addEventListener('keydown',playbackKey,true);
document.addEventListener('pointerup',e=>{
 const control=e.target.closest('button,[role=spinbutton]');
 if(control)queueMicrotask(()=>{if(control.contains(document.activeElement))document.activeElement.blur();});
},true);
window.addEventListener('beforeunload',e=>{if(recording||finishing||pendingTrackEdits||recorder?.recovery()){e.preventDefault();e.returnValue='';}});
function bufferLiveAtLock(){
 if(!phoneOutput||!playing||phoneOutput.file||recording)return;
 const bypassLoop=!playLoop;stop();void play({bypassLoop});
}
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)return;
 stopPitch();micCheck.close();
 if(recording)void finishRecord(false);else if(recorder?.state==='preparing')void recorder.cancel();else bufferLiveAtLock();
});
// Faders and solo/mute remain live. Replace a stale listening copy only after
// the gesture, so a phone never keeps playing yesterday's mix settings.
for(const event of ['click','input','change'])document.addEventListener(event,()=>{
 if(!playing||!phoneOutput?.active||recording)return;
 queueMicrotask(()=>{if(phoneOutput.file&&listenSnapshot()?.key!==phoneOutput.file.key)restoreLiveListen();});
});
window.addEventListener('pagehide',()=>{revision++;abort?.abort();stop();phoneOutput?.invalidate();micCheck.close();});
function showClockText(el,text){if(el.textContent!==text)el.textContent=text;}
let frames=0;function tick(){const pos=position(),displayEnd=recording||playLoop||pos>normalListeningEnd+.02?duration():normalListeningEnd;
 const file=phoneOutput?.file;
 if(leadIn?.media){
  if(beforeEntry()){
   const elapsed=phoneOutput.audio.currentTime,beats=file.plan.beats;
   showClockText($('count'),(beats.findLastIndex(b=>b.seconds<=elapsed)+1)+' / '+beats.length);
  }else{clearLead(false);update();}
 }
 showClockText($('time'),`${clock(pos)} / ${clock(displayEnd)}`);
 if(reader.open&&!$('readerSeek').hidden&&!$('readerSeek').matches(':active')){
  const t=waveTime(pendingLyric?.token===revision?scoreToPlay(pendingLyric.t):pos),seek=$('readerSeek');
  if(seek.valueAsNumber!==t)seek.value=String(t);
  showClockText($('readerTime'),leadIn?$('count').textContent:clock(t));
 }
 if(playing){drawCursor();if(recording&&frames++%6===0&&activeLane())drawLane(activeLane(),true);}if(playing&&!playLoop&&position()>=playEnd){if(recording){if(ctx.currentTime>=recordEndAt)void finishRecord(true);}else stop();}requestAnimationFrame(tick);}tick();
const readBook=(name,ms)=>MeleteFullPracticeLoader.bounded(null,ms,async signal=>{
 const r=await Book.read(name,{cache:'no-store',signal});if(!r.ok)throw Error('Could not load '+name);return r.json();
});
let booting=false;
async function boot(){
 booting=true;$('play').disabled=true;
 try{
  // Every current recording carries its own pulse. Neither range art nor legacy maps should delay audio.
  const [data,forms]=readerIndex?[structuredClone(readerIndex),{}]:await Promise.all([readBook('full-practice.json',12000),readBook('full-practice-edits.json',12000)]);editBook=forms;
  if(!data.songs?.length)throw Error('No practice songs available.');
  // Choir cues are program entries, not recordings; they have no stem, lyric or click assets.
  catalog={...data,songs:data.songs.flatMap(s=>[s,...window.MeleteChoirCues.filter(c=>c.after===s.id).map(c=>({...c,url:'',tracks:[]}))])};
  programOrder=Program.items(catalog.songs);
  const id=location.hash.slice(1);await choose(catalog.songs.some(s=>s.id===id)?id:catalog.songs[0].id,{linkedEdit:new URLSearchParams(location.search).get('edit')});
 }catch(e){status(e.message+' Press Play to retry.',true);$('play').disabled=false;}
 finally{booting=false;if(song){if(!Book.portable)band.ready();$('layoutOpen').disabled=false;layoutTransfer.ready();}}
}
window.addEventListener('pageshow',e=>{
 if(e.persisted&&readingCue?.personal)void Program.showReading($('readerSpeech'),readingCue,Book.read);
 if(e.persisted&&song&&!readingCue&&!recording&&!finishing&&!recorder?.recovery()){busy=false;void choose(song.id,{freshVisit:true});}
});
window.addEventListener('pagehide',()=>{if(readingCue?.personal)$('readerSpeech').replaceChildren();});
const layoutTransfer=MeleteReaderLayouts.bind({$,ids:()=>catalog.songs.map(s=>s.id),active:()=>song?.id,read:()=>prefs,commit(result){
 localStorage.setItem(PREF,JSON.stringify(result.prefs));prefs=result.prefs;
 if(!result.matched.includes(song.id))return;
 linkedLayout={};const url=new URL(location.href);url.searchParams.delete('compact');url.searchParams.delete('format');
 Book.writeHistory('replaceState',history.state,'',url);restoreReaderLayout(song.id);
 if(lyricView==='lead'&&leadMaterial?.token===revision)drawLead(leadMaterial,true);
 else if(lyricView==='lyrics')singerFollow.pages.schedule(true);
 else if(lyricView==='tabs')drawTab();
}});
band=MeleteBandControls.bind({canLead:()=>!!song&&!locked()&&!playing&&!waitingPlay,start:()=>leaderHere(false),step:stepBand,receive:followBand,leave:clearBandCue});
MeleteBandControls.bindChartGestures({panes:[$('leadBody'),$('lyricBody')],enabled:()=>band.session.role==='lead'&&!locked()&&!$('bandDialog').open&&!circleEditor?.active,
 point:pointBand,verse:d=>void stepBand(d,true).catch(e=>status(e.message,true))});
window.addEventListener('online',()=>{if(song&&!readingCue&&document.body.hasAttribute('data-cached-reader')&&!locked())void choose(song.id);});
void boot();
})();

