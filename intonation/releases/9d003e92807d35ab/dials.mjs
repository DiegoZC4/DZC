const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs){const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node;}
const point=(c,r)=>[140+r*Math.sin(c*Math.PI/150),113-r*Math.cos(c*Math.PI/150)];
function makeDial(i){
  const el=document.createElement('section');el.className='dial';el.dataset.voice=i;
  const title=document.createElement('h3');title.textContent=i?'Upper note':'Lower note';
  const meter=svg('svg',{viewBox:'32 0 216 121',class:'dial-face',role:'meter','aria-label':title.textContent,'aria-valuemin':-50,'aria-valuemax':50});
  const arc=(c,r)=>'M '+point(-c,r).join(' ')+' A '+r+' '+r+' 0 0 1 '+point(c,r).join(' ');
  meter.append(svg('path',{class:'dial-arc',d:arc(50,81)}),svg('path',{class:'dial-zone',d:arc(3,81)}));
  for(let c=-50;c<=50;c+=2.5){
    const major=c%10===0,[x1,y1]=point(c,major?74:79),[x2,y2]=point(c,major?90:86);
    meter.append(svg('line',{class:'dial-tick'+(major?' strong':''),x1,y1,x2,y2}));
    if(c%25===0){const [x,y]=point(c,103),label=svg('text',{x,y,class:c%50?'quarter':''});
      label.textContent=c>0?'+'+c:String(c);meter.append(label);}
  }
  const needle=svg('g',{class:'dial-needle'});
  needle.append(svg('path',{d:'M137.7 113 L140 23 L142.3 113 Z'}),svg('circle',{cx:140,cy:113,r:4.5}));meter.append(needle);
  const note=document.createElement('strong'),reading=document.createElement('output'),target=document.createElement('span');
  note.className='dial-note';reading.className='dial-reading';target.className='dial-target';
  el.append(title,meter,note,reading,target);return {el,meter,needle,note,reading,target};
}
export function mountDials(container){
  const views=[makeDial(0),makeDial(1)];container.replaceChildren(...views.map(v=>v.el));
  return (values,pure)=>{
    views.forEach(({el,meter,needle,note,reading,target},i)=>{
      const value=values[i],c=value?.cents,valid=Number.isFinite(c),relative=i>0&&pure;
      const direction=valid?(Math.abs(c)<=3?'In tune':relative?(c<0?'Narrow':'Wide'):(c<0?'Flat':'Sharp')):'';
      const set=(e,t)=>{if(e.textContent!==t)e.textContent=t;};
      set(note,value?.label??'\u2013');set(target,relative?(value?.relation||'Against bass'):'Note pitch');
      const rounded=Math.round(c||0);
      set(reading,valid?direction+'  '+(rounded>0?'+':'')+rounded+'\u00a2':'\u2013');
      el.dataset.valid=String(valid);el.dataset.centered=String(valid&&Math.abs(c)<=3);
      if(valid){
        const bounded=Math.max(-50,Math.min(50,c));needle.setAttribute('transform','rotate('+bounded*1.2+' 140 113)');
        meter.setAttribute('aria-valuenow',Math.round(bounded));
      }else meter.removeAttribute('aria-valuenow');
      meter.setAttribute('aria-valuetext',valid?note.textContent+', '+reading.textContent:value?value.label+', '+target.textContent:'No pitch');
    });
  };
}

export function drawRoll(ctx,{session,time,start,left,right,top,bottom,speed,ref,center,span,follow,scale,labels,colors}){
  const data=[],shift=12*Math.log2(ref/440);
  let low=Infinity,high=-Infinity;
  for(let i=session.lowerBound(start-.12);i<session.length;i++){
    const f=session.at(i);if(f.time>time)break;
    const voices=session.voicesAt(i);data.push({f,voices});
    for(const v of voices)if(v!==null){low=Math.min(low,v/100-shift);high=Math.max(high,v/100-shift);}
  }
  if(follow){span=Math.max(span,24,high-low+8);center=Number.isFinite(low)?Math.round((low+high)/6)*3:69;}
  const step=(bottom-top)/span,y=m=>top+(center+span/2-m)*step;
  ctx.font='10px system-ui';ctx.textBaseline='middle';ctx.textAlign='right';
  for(let m=Math.ceil(center-span/2);m<=center+span/2;m++){
    const pc=(m%12+12)%12,cy=y(m),black=[1,3,6,8,10].includes(pc);
    if(scale.includes(pc)){ctx.fillStyle=colors.band;ctx.fillRect(left,cy-step*.48,right-left,step*.96);}
    ctx.fillStyle=black?colors.keyDark:colors.keyLight;ctx.fillRect(1,cy-step/2,black?22:left-4,Math.max(1,step-.7));
    if(pc===0||(!black&&step>=12)){
      ctx.fillStyle=colors.text;ctx.fillText(labels[pc]+(Math.floor(m/12)-1),left-7,cy);
    }
    if(pc===0){ctx.strokeStyle=colors.line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,cy);ctx.lineTo(right,cy);ctx.stroke();}
  }
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  for(let lane=0;lane<2;lane++){
    ctx.strokeStyle=colors.voices[lane];ctx.lineWidth=2.4;ctx.lineCap='round';ctx.beginPath();
    let prior=null;
    for(const {f,voices} of data){
      const v=voices[lane];if(v===null){prior=null;continue;}
      const x=right-(time-f.time)*speed,cy=y(v/100-shift);
      if(prior&&!f.breakBefore&&f.time-prior.t<.14&&Math.abs(v-prior.v)<90){ctx.moveTo(prior.x,prior.y);ctx.lineTo(x,cy);}
      else{ctx.moveTo(x-.7,cy);ctx.lineTo(x+.7,cy);}
      prior={x,y:cy,t:f.time,v};
    }
    ctx.stroke();
  }
  ctx.restore();
  return {center,step,span};
}
