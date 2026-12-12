// Geometry is in millimetres, +Z up. The STL and 3D view consume the SAME indexed shell.
import earcut from './vendor/earcut-3.0.2.mjs';
import {PRESETS} from './presets.mjs';
import {verify,cart,signedArea,minimumCircle} from './math.mjs';

export const COUNT=100, DENSITY=Object.freeze([0.95,1.55]);
export const SIDES=Object.freeze({square:5,triangle:10,hex:5});
export const limits={side:[1,50],mass:[1,10000],molds:[1,999]};
// Finished mixture, not the volume of silicone or the full cavity capacity.
// Milligrams per chip × parts per thousand gives integer micrograms.
export function recipe(mass,molds){
  for(const [key,n] of Object.entries({mass,molds}))
    if(!Number.isInteger(n)||n<limits[key][0]||n>limits[key][1])throw RangeError('Invalid '+key);
  const chips=COUNT*molds,sugar=mass*120,agar=mass*12,water=mass*1000-sugar-agar;
  return {chips,totalG:chips*mass/1000,perMoldG:COUNT*mass/1000,
    waterG:water*chips/1e6,sugarG:sugar*chips/1e6,agarG:agar*chips/1e6,
    sugarMg:sugar/1000,kcal:(sugar*4+agar*1.75)/1e6};
}
const SQ3=Math.sqrt(3), N=144, FLOOR=2, WALL=2.4, LAND=6, BACK=4, TAN=Math.tan(2*Math.PI/180);
const mean=ps=>ps[0].map((_,i)=>ps.reduce((sum,p)=>sum+p[i],0)/ps.length);
const cache=new Map(),key=p=>p.join(','),cross2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function hexCells(){
  // 50 antipodal pairs closest to an edge midpoint. Integer lattice keys share vertices exactly.
  const pairs=[];
  for(let q=-9;q<=9;q++)for(let r=-9;r<=9;r++){
    const Q=1-q,R=-r;if(q>Q||(q===Q&&r>=R))continue;
    const x=q-.5;pairs.push({dist:x*x+x*r+r*r,p:[[q,r],[Q,R]]});
  }
  return pairs.sort((a,b)=>a.dist-b.dist).slice(0,50).flatMap(pair=>pair.p).map(([q,r])=>
    [[2,0],[1,1],[-1,1],[-2,0],[-1,-1],[1,-1]].map(([x,y])=>[3*q+x,2*r+q+y]));
}
export function layout(shape,custom=null){
  if(!Object.hasOwn(SIDES,shape))throw Error('Unknown polygon');
  if(!custom&&cache.has(shape))return cache.get(shape);
  let cells,xy;
  if(shape==='hex'){if(custom)throw Error('Unsupported hex outline');cells=hexCells();xy=([x,y])=>[x/2,y*SQ3/2];}
  else{cells=custom||PRESETS[shape].cells;verify(cells,shape,COUNT);xy=p=>cart(p,shape);}
  const edges=new Map();
  for(const p of cells)for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],k=[key(a),key(b)].sort().join('|'),old=edges.get(k);
    if(old){if(old.n!==1||key(old.a)!==key(b))throw Error('Mismatched cell edges');old.n++;}
    else edges.set(k,{a,b,n:1});
  }
  const boundary=[...edges.values()].filter(e=>e.n===1),next=new Map(boundary.map(e=>[key(e.a),e.b])),outer=[];
  let v=boundary[0].a;
  do{outer.push(xy(v));v=next.get(key(v));if(!v||outer.length>boundary.length)throw Error('Open outline');}while(key(v)!==key(boundary[0].a));
  const area={square:1,triangle:SQ3/4,hex:3*SQ3/2}[shape];
  if(outer.length!==boundary.length||cells.length!==COUNT||Math.abs(signedArea(outer)-COUNT*area)>1e-7)throw Error('Not a single 100-cell slab');
  const circle=minimumCircle(outer),centered=([x,y])=>[x-circle.center[0],y-circle.center[1]];
  const model={shape,area,radius:circle.radius,outline:outer.map(centered),cells:cells.map(c=>c.map(p=>centered(xy(p)))),
    lines:[...edges.values()].filter(e=>e.n===2).map(e=>[centered(xy(e.a)),centered(xy(e.b))])};
  if(!custom)cache.set(shape,model);return model;
}
export function depthFor(height){if(!Number.isFinite(height)||height<=0)throw Error('Invalid fill height');return 5*Math.ceil((height+2)/5);}
export function design(shape,side,mass,model=layout(shape)){
  for(const [name,x] of Object.entries({side,mass}))if(!Number.isInteger(x)||x<limits[name][0]||x>limits[name][1])throw Error('Invalid '+name);
  if(model.shape!==shape)throw Error('Wrong layout');
  const area=model.area*side*side,flatLow=mass/(DENSITY[1]*area);
  // Each hex receives the same half-V around its perimeter, including outside cells.
  // The negative silicone has ridges, not cut-through partitions. Keep a continuous
  // pour at both density endpoints; omit sub-printable scoring on very thin/small settings.
  const groove=shape==='hex'&&side>=3&&flatLow>=.6?{half:.5,depth:.4}:null;
  const inset=groove?1-groove.half/(side*SQ3/2):1;
  // The relief is the volume missing between a prism and a truncated hex pyramid.
  const relief=groove?groove.depth*(1-(1+inset+inset*inset)/3):0;
  const low=flatLow+relief,high=mass/(DENSITY[0]*area)+relief,depth=depthFor(high);
  const pour=depth+BACK,height=FLOOR+pour,inner=model.radius*side+LAND,opening=inner+pour*TAN;
  const radius=(opening+WALL)/Math.cos(Math.PI/N),dia=2*radius;
  const polygonArea=a=>N*Math.tan(Math.PI/N)*a*a;
  const innerVolume=pour/3*(polygonArea(inner)+Math.sqrt(polygonArea(inner)*polygonArea(opening))+polygonArea(opening));
  const boss=COUNT*area*(depth-relief),silicone=(innerVolume-boss)/1000,mix=5*Math.ceil(silicone*1.10/5);
  return {shape,model,side,mass,area,groove,inset,relief,low,high,depth,pour,height,inner,opening,radius,dia,batch:COUNT*mass/1000,silicone,mix,
    solidVolume:polygonArea(opening+WALL)*height-silicone*1000};
}
export function mesh(d){
  const verts=[],faces=[],parts=[],ids=new Map();
  const id=p=>{const k=p.map(x=>Math.round(x*1e7)).join(',');if(!ids.has(k)){ids.set(k,verts.length);verts.push(p);}return ids.get(k);};
  const tri=(a,b,c,part)=>{if(a===b||b===c||c===a)throw Error('Collapsed triangle');faces.push([a,b,c]);parts.push(part);};
  const fan=(loop,c,part,reverse=false)=>{for(let i=0;i<loop.length;i++){const j=(i+1)%loop.length;reverse?tri(c,loop[j],loop[i],part):tri(c,loop[i],loop[j],part);}};
  const band=(a,b,part)=>{for(let i=0;i<a.length;i++){const j=(i+1)%a.length;tri(a[i],a[j],b[j],part);tri(a[i],b[j],b[i],part);}};
  const circle=(r,z)=>Array.from({length:N},(_,i)=>id([r*Math.cos(2*Math.PI*i/N),r*Math.sin(2*Math.PI*i/N),z]));
  const ring=(r,z)=>circle(r/Math.cos(Math.PI/N),z),at=(p,z)=>id([p[0]*d.side,p[1]*d.side,z]);
  const base=circle(d.radius,0),rim=circle(d.radius,d.height),lip=ring(d.opening,d.height),well=ring(d.inner,FLOOR);
  fan(base,id([0,0,0]),0,true);band(base,rim,0);band(rim,lip,1);band(lip,well,2);
  const o=d.model.outline,lower=o.map(p=>at(p,FLOOR)),topZ=FLOOR+d.depth,shoulder=topZ-(d.groove?.depth||0),upper=o.map(p=>at(p,shoulder));
  // A planar annulus with a concave polygonal hole around the integral positive.
  const idx=[...well,...lower],coords=idx.flatMap(i=>verts[i].slice(0,2)),ts=earcut(coords,[well.length]);
  // On a square/triangular lattice Earcut can bridge two collinear boundary edges
  // with one longer diagonal. Split at every skipped vertex to avoid STL T-junctions.
  function floorFace(a,b,c){
    if(Math.abs(cross2(verts[a],verts[b],verts[c]))<1e-9)return; // numerical zero from a collinear lattice bridge
    const stack=[[a,b,c]];
    while(stack.length){const f=stack.pop();let split=false;
      for(let n=0;n<3&&!split;n++){const ia=f[n],ib=f[(n+1)%3],ic=f[(n+2)%3],p=verts[ia],q=verts[ib],dx=q[0]-p[0],dy=q[1]-p[1],len2=dx*dx+dy*dy;
        for(const k of idx){if(k===ia||k===ib||k===ic)continue;const v=verts[k],t=(v[0]-p[0])*dx+(v[1]-p[1])*dy;
          if(t>1e-7&&t<len2-1e-7&&Math.abs(cross2(p,q,v))<1e-9*Math.sqrt(len2)){stack.push([ia,k,ic],[k,ib,ic]);split=true;break;}}
      }
      if(!split){if(cross2(...f.map(k=>verts[k]))<=0)throw Error('Invalid floor triangulation');tri(...f,2);}
    }
  }
  for(let i=0;i<ts.length;i+=3)floorFace(idx[ts[i]],idx[ts[i+1]],idx[ts[i+2]]);
  band(lower,upper,3);
  for(const cell of d.model.cells){
    const center=mean(cell),edge=cell.map(p=>at(p,shoulder));let crown=edge;
    if(d.groove){crown=cell.map(p=>at(p.map((v,i)=>center[i]+(v-center[i])*d.inset),topZ));band(edge,crown,4);}
    fan(crown,at(center,topZ),3);
  }
  return {verts,faces,parts};
}
export const normal=(a,b,c)=>{const u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];};
export function binarySTL(m,d){
  const b=new ArrayBuffer(84+50*m.faces.length),buf=new DataView(b);
  new Uint8Array(b).set(new TextEncoder().encode('Jellychips | mm | '+d.shape+' '+d.side+'mm | '+d.mass+'mg | cavity '+d.depth+'mm'));
  buf.setUint32(80,m.faces.length,true);let o=84;
  for(const f of m.faces){const vs=f.map(i=>m.verts[i]),n=normal(...vs),len=Math.hypot(...n);if(!len)throw Error('Degenerate STL face');
    for(const v of [...n.map(x=>x/len),...vs.flat()]){buf.setFloat32(o,v,true);o+=4;}o+=2;
  }return b;
}
