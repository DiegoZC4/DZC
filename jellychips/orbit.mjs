import {normal} from './master.mjs';
const START=[-.53,.74,1],clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const palettes={light:[[.67,.70,.67],[.91,.91,.84],[.80,.82,.75],[.32,.68,.61],[.22,.51,.46]],
  dark:[[.44,.53,.51],[.70,.77,.72],[.58,.66,.61],[.32,.70,.62],[.25,.53,.47]]};
const vertex=`attribute vec3 pos;attribute vec3 norm;attribute float part;
 uniform vec3 right,up,eye,scale;uniform float mid;uniform vec3 palette[5];varying vec3 tint;
 void main(){vec3 p=pos-vec3(0.,0.,mid);gl_Position=vec4(dot(p,right)*scale.x,dot(p,up)*scale.y,-dot(p,eye)*scale.z,1.);
 vec3 col=palette[0];if(part>.5)col=palette[1];if(part>1.5)col=palette[2];if(part>2.5)col=palette[3];if(part>3.5)col=palette[4];
 tint=col*(.69+.32*max(0.,dot(norm,vec3(-.37,-.46,.80)))+.055*dot(norm,right));}`;
const fragment='precision mediump float;varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}';
function gpu(canvas){
 const g=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:false});if(!g)return null;
 const program=g.createProgram();
 for(const [src,type] of [[vertex,g.VERTEX_SHADER],[fragment,g.FRAGMENT_SHADER]]){
   const sh=g.createShader(type);g.shaderSource(sh,src);g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))return null;g.attachShader(program,sh);
 }
 g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))return null;g.useProgram(program);
 const buf=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buf);
 for(const [name,n,offset] of [['pos',3,0],['norm',3,12],['part',1,24]]){const a=g.getAttribLocation(program,name);g.enableVertexAttribArray(a);g.vertexAttribPointer(a,n,g.FLOAT,false,28,offset);}
 const u=Object.fromEntries(['right','up','eye','scale','mid','palette[0]'].map(n=>[n,g.getUniformLocation(program,n)]));
 g.enable(g.DEPTH_TEST);g.enable(g.CULL_FACE);g.clearColor(0,0,0,0);let count=0;
 return {load(m){const v=[];for(const [i,f] of m.faces.entries()){const ps=f.map(j=>m.verts[j]),n=normal(...ps),l=Math.hypot(...n);for(const p of ps)v.push(...p,...n.map(x=>x/l),m.parts[i]);}
   count=m.faces.length*3;g.bufferData(g.ARRAY_BUFFER,new Float32Array(v),g.STATIC_DRAW);},
   render(c){g.viewport(0,0,canvas.width,canvas.height);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
     for(const k of ['right','up','eye','scale'])g.uniform3fv(u[k],c[k]);g.uniform1f(u.mid,c.mid);
     g.uniform3fv(u['palette[0]'],c.colors.flat());g.drawArrays(g.TRIANGLES,0,count);}};
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Also usable on desktops where GPU acceleration is disabled. A real depth buffer
// keeps the front wall in front of the positive, even for the concave outlines.
function software(canvas){
 const ctx=canvas.getContext('2d');if(!ctx)return null;let m,norms;
 return {load(data){m=data;norms=m.faces.map(f=>{const n=normal(...f.map(j=>m.verts[j])),l=Math.hypot(...n);return n.map(x=>x/l);});},
 render(c){const W=canvas.width,H=canvas.height,img=ctx.createImageData(W,H),z=new Float32Array(W*H).fill(-Infinity),pix=img.data;
   const vs=m.verts.map(([x,y,h])=>{const p=[x,y,h-c.mid];return [(1+dot(p,c.right)*c.scale[0])*W/2,(1-dot(p,c.up)*c.scale[1])*H/2,dot(p,c.eye)];});
   for(const [i,f] of m.faces.entries()){const n=norms[i];if(dot(n,c.eye)<=0)continue;
     const [a,b,k]=f.map(j=>vs[j]),area=(b[0]-a[0])*(k[1]-a[1])-(b[1]-a[1])*(k[0]-a[0]);if(Math.abs(area)<1e-8)continue;
     const color=c.colors[m.parts[i]].map(v=>255*v*(.69+.32*Math.max(0,dot(n,[-.37,-.46,.80]))+.055*dot(n,c.right)));
     const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],k[0]))),x1=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],k[0]))),
       y0=Math.max(0,Math.floor(Math.min(a[1],b[1],k[1]))),y1=Math.min(H-1,Math.ceil(Math.max(a[1],b[1],k[1])));
     for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const dx=x+.5-a[0],dy=y+.5-a[1],
       u=(dx*(k[1]-a[1])-dy*(k[0]-a[0]))/area,v=((b[0]-a[0])*dy-(b[1]-a[1])*dx)/area;
       if(u<0||v<0||u+v>1)continue;const h=a[2]+u*(b[2]-a[2])+v*(k[2]-a[2]),p=y*W+x;if(h<z[p])continue;
       z[p]=h;const j=p*4;pix[j]=color[0];pix[j+1]=color[1];pix[j+2]=color[2];pix[j+3]=255;}
   }ctx.putImageData(img,0,0);}};
}
export function orbit(initial,resetButton){
 let canvas=initial,backend=null,isGPU=false;
 try{backend=gpu(canvas);isGPU=!!backend;}catch{}if(!backend){const copy=canvas.cloneNode(false);canvas.replaceWith(copy);canvas=copy;backend=software(canvas);}
 let yaw,pitch,zoom,d,m,frame=0,visible=true;const dark=matchMedia('(prefers-color-scheme:dark)'),points=new Map();
 const draw=()=>{frame=0;if(!d||!visible||!backend)return;const {width:w,height:h}=canvas.getBoundingClientRect();if(w<1||h<1)return;
   const pixel=Math.min(window.devicePixelRatio||1,isGPU?2:1,1350/Math.max(w,h));const W=Math.round(w*pixel),H=Math.round(h*pixel);
   if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}const cy=Math.cos(yaw),sy=Math.sin(yaw),ce=Math.cos(pitch),se=Math.sin(pitch),mid=d.height/2,
     span=Math.abs(se)*d.radius+Math.abs(ce)*mid,ppm=Math.min(w/(2*d.radius*1.16),h/(2*span*1.29))*zoom;
   backend.render({right:[cy,sy,0],up:[-sy*se,cy*se,ce],eye:[sy*ce,-cy*ce,se],scale:[2*ppm/w,2*ppm/h,.95/Math.hypot(d.radius,mid)],mid,colors:palettes[dark.matches?'dark':'light']});
   canvas.dataset.pose=[yaw,pitch,zoom].map(n=>n.toFixed(3)).join(',');canvas.dataset.renderer=isGPU?'webgl':'software';
 };
 const schedule=()=>{if(!frame&&visible)frame=requestAnimationFrame(draw);};
 function reset(){[yaw,pitch,zoom]=START;schedule();}
 const rotate=(x,y)=>{yaw+=x;pitch=clamp(pitch+y,-1.53,1.53);schedule();},scale=f=>{zoom=clamp(zoom*f,.45,3);schedule();};
 const distance=()=>{const [a,b]=[...points.values()];return Math.hypot(a[0]-b[0],a[1]-b[1]);};
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0||points.size>=2)return;points.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});});
 canvas.addEventListener('pointermove',e=>{const a=points.get(e.pointerId);if(!a)return;const old=points.size===2?distance():0;
   points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2){if(old>1)scale(distance()/old);}else rotate((a[0]-e.clientX)*.012,(e.clientY-a[1])*.011);});
 for(const evt of ['lostpointercapture','pointerup','pointercancel'])canvas.addEventListener(evt,e=>points.delete(e.pointerId));
 canvas.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey)return;e.preventDefault();scale(Math.exp(-Math.sign(e.deltaY)*.1));},{passive:false});
 canvas.addEventListener('keydown',e=>{const fn={ArrowLeft:()=>rotate(-.15,0),ArrowRight:()=>rotate(.15,0),ArrowUp:()=>rotate(0,.12),ArrowDown:()=>rotate(0,-.12),Home:reset,'+':()=>scale(1.15),'=':()=>scale(1.15),'-':()=>scale(1/1.15)}[e.key];if(fn){e.preventDefault();fn();}});
 canvas.addEventListener('dblclick',reset);resetButton.addEventListener('click',reset);new ResizeObserver(schedule).observe(canvas);dark.addEventListener('change',schedule);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();});canvas.addEventListener('webglcontextrestored',()=>{backend=gpu(canvas);if(backend&&m)backend.load(m);schedule();});
 reset();return {set(model,data){d=model;m=data;backend?.load(m);schedule();},show(v){visible=v;if(v)schedule();},available:!!backend};
}
