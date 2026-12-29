// All parts are in mm. The printed surface and tabletop coincide during use.
// The lift-off plinth is underneath the floor only while the light is stored.
const rad = Math.PI / 180;
const unit = a => ({ x: Math.cos(a), y: Math.sin(a) });
const point = (n, r, v = 0) => ({ x: n.x * r - n.y * v, y: n.y * r + n.x * v });
const rimAt = (shape, n) => shape.hit(n.x, n.y, {}).t;
const rectangle = (n, a, b, width, offset = 0) => [
  point(n,a,offset-width/2), point(n,b,offset-width/2),
  point(n,b,offset+width/2), point(n,a,offset+width/2)
];
const ring = (x, y, radius, count = 48) => Array.from({length:count}, (_,i) =>
  ({ x: x + radius * Math.cos(2*Math.PI*i/count), y: y + radius * Math.sin(2*Math.PI*i/count) }));
const origin = {x:0, y:0};

// The three legs remain rigid. Try centering one tip in the upper lobe. Check each
// enlarged leg against every edge, including re-entrant corners of a star.
function storage(shape, legs, width) {
  const span = Math.max(7, width + 3) + 2;
  const fits = (n, end) => {
    const half = span / 2, reach = end + 2.25;
    if (shape.radius) return Math.hypot(reach,half) < shape.radius;
    const outside = rectangle(n,0,reach,span).some(p => shape.hit(p.x,p.y,{}).t <= 1);
    if (outside) return false;
    for (const edge of shape.edges) {
      // Segment vs. rectangle in the arm's local coordinate system.
      const x = edge.a.x*n.x + edge.a.y*n.y, y = edge.a.y*n.x - edge.a.x*n.y;
      const u = edge.d.x*n.x + edge.d.y*n.y, v = edge.d.y*n.x - edge.d.x*n.y;
      let near = 0, far = 1;
      if (Math.abs(u) < 1e-9) { if (x < 0 || x > reach) continue; }
      else {
        const a = -x/u, b = (reach-x)/u;
        near = Math.max(near, Math.min(a,b)); far = Math.min(far, Math.max(a,b));
      }
      if (Math.abs(v) < 1e-9) { if (Math.abs(y) > half) continue; }
      else {
        const a = (-half-y)/v, b = (half-y)/v;
        near = Math.max(near, Math.min(a,b)); far = Math.min(far, Math.max(a,b));
      }
      if (near <= far) return false;
    }
    return true;
  };
  if (shape.radius ? shape.radius < 18.5 : shape.edges.some(e => e.area/e.size < 18.5)) return null;
  const align = Math.round(90 - legs[0].angle/rad);
  for (let i=0; i<360; i++) {
    const turn = (align + (i%2 ? 1 : -1)*Math.ceil(i/2) + 360*2) % 360;
    if (legs.every(l => fits(unit(l.angle + turn*rad), l.end))) return turn;
  }
  return null;
}

// Parts above the emitting surface hide the artwork but intercept no rays.
// For the posts and the low ends of the seats, intersect the finite ray with
// the solid only between its actual top and bottom heights.
export function rayBlockers(parts, h) {
  const blocks = parts.filter(p => p.low < h && p.high > 0 && p.block);
  if (!blocks.length) return null;
  for (const b of blocks) {
    b.first = Math.max(0, 1-b.high/h);
    b.last = Math.min(1, 1-b.low/h);
  }
  return function blocked(x,y,sx,sy,pad) {
    const dx = x-sx, dy = y-sy;
    for (let j=0;j<blocks.length;j++) {
      const b = blocks[j];
      if (b.radius) {
        const ox = b.center.x-sx, oy = b.center.y-sy;
        const t = Math.max(b.first, Math.min(b.last, (ox*dx+oy*dy)/(dx*dx+dy*dy)));
        const ex = ox-t*dx, ey = oy-t*dy;
        if (ex*ex + ey*ey <= (b.radius+pad)**2) return true;
      } else {
        // The seat is an oriented rectangular clip. A cheap radial test
        // rejects distant clips even when a slide changes on every frame.
        if (b.last*b.last*(x*x+y*y) < Math.max(0,b.start-pad-Math.hypot(sx,sy))**2) continue;
        const {n} = b;
        const u = dx*n.x+dy*n.y, v = dy*n.x-dx*n.y;
        const a = sx*n.x+sy*n.y, c = sy*n.x-sx*n.y;
        let first = b.first, last = b.last;
        if (Math.abs(u) < 1e-10) { if (a < b.start-pad || a > b.end+pad) continue; }
        else {
          const t1=(b.start-pad-a)/u, t2=(b.end+pad-a)/u;
          first=Math.max(first,Math.min(t1,t2)); last=Math.min(last,Math.max(t1,t2));
        }
        if (last < first) continue;
        if (Math.abs(v) < 1e-10) { if (Math.abs(c) > b.width/2+pad) continue; }
        else {
          const t1=(-b.width/2-pad-c)/v, t2=(b.width/2+pad-c)/v;
          first=Math.max(first,Math.min(t1,t2)); last=Math.min(last,Math.max(t1,t2));
        }
        if (last >= first) return true;
      }
    }
    return false;
  };
}

// A solid consists of a counterclockwise footprint and two heights. The
// renderer, plan-coverage measurement and ray tests share these dimensions.
function builder() {
  const parts = [];
  function solid(path,low,high,color,options) {
    parts.push({path, low, high, color, ...options});
  }
  function bar(n, start, end, width, low, high, color, options) {
    solid(rectangle(n,start,end,width),low,high,color,{n,start,end,width,...options});
  }
  function disk(center, radius, low, high, color, options) {
    solid(ring(center.x,center.y,radius,radius<2?16:48),low,high,color,{center,radius,...options});
  }
  return {parts, solid, bar, disk};
}

const graphite = 0x30333a, alu = 0xb6bfca, copper = 0xce8953, brass = 0xe3aa63;
const pin = (m, pos, z) => {
  m.disk(pos, .91, z, z+.24, 0xb9bec1);
  m.disk(pos, .43, z+.24, z+.27, 0x26262b);
};

function head(m,h) {
  // A 16 mm copper star below an aluminum hub, with a latching button above.
  m.disk(origin, 1.5, h, h+1.1, 0xe5d3aa, { bulb:true });
  m.disk(origin, 8, h+1.1, h+2.6, copper);
  m.disk(origin, 11, h+2.6, h+5, graphite);
  m.disk(origin, 10.45, h+5, h+5.45, 0x747e8b);
  m.disk(origin, 9.95, h+5.45, h+5.7, 0x424853);
  m.disk(origin, 6.35, h+5.7, h+6.5, 0x191c22);
  m.disk(origin, 5.3, h+6.5, h+7.4, 0xf3ac62, { key:true });
  m.disk(origin, 4.3, h+7.4, h+7.48, 0x2a2d33);
  // A recessed power symbol facing the viewer.
  const outline = [];
  for (const r of [2.72,2.11]) for (let i=0;i<=24;i++) {
    const a = (124 + (r>2.5 ? i : 24-i)*292/24)*rad;
    outline.push(point(unit(a),r));
  }
  m.solid(outline, h+7.48, h+7.53, brass, {key:true});
  m.bar(unit(Math.PI/2),.2,3.25,.64,h+7.48,h+7.54,brass,{key:true});
}

function yLight(m, legs, w, h, turn = 0) {
  for (const leg of legs) {
    const n=unit(leg.angle+turn*rad), r=leg.end;
    m.bar(n,8,r,w,h+2.7,h+4.7,0xa7b1bc);
    m.bar(n,11,r-2,Math.max(.8,w-.75),h+4.7,h+4.79,0x444e5b);
    pin(m,point(n,12.3),h+4.8);
    m.bar(n,r-3.4,r,w+1,h+2.3,h+4.96,0x323a45);
    m.bar(n,r-1.9,r-1,w+.6,h+4.96,h+5.05,brass);
    // Power lead lies on top of one spoke. The driver stays off the lamp.
    if (leg === legs[0]) m.bar(n,9,r-3,.72,h+4.8,h+4.97,0x16181c);
  }
  head(m,h);
}
function tray(shape, legs, w, turn) {
  const m=builder(), edge=shape.points || ring(0,0,shape.radius,128);
  // Open storage plinth viewed from above with the artwork lifted away.
  m.solid(edge,0,2,0x505762);
  m.solid(edge.map(p=>({x:p.x*.993,y:p.y*.993})),2,12,0x353b46);
  const n0=unit(legs[0].angle+turn*rad);
  m.disk(origin,13.2,12.1,12.2,0x11151a);
  for (const sign of [1,-1]) m.disk(point(n0,0,sign*12),5.4,12.1,12.2,0x11151a);
  for (const l of legs) {
    const n=unit(l.angle+turn*rad);
    m.bar(n,0,l.end+1.25,w+2.5,12.1,12.2,0x11151a);
    m.bar(n,l.end-5,l.end+1.25,w+3.1,12.1,12.2,0x11151a);
  }
  // Use a recessed channel, not a flat drawing of the arms. At the top
  // of each channel, clip the foam where the matching assembly sits.
  m.parts[1].recess = m.parts.slice(2).map(p=>p.path);
  m.parts.length=2;
  // Support the arm tips on foam stops to keep the LED clear of the bottom.
  for (const l of legs) m.bar(unit(l.angle+turn*rad),l.end-3.4,l.end,w+1,2,5.3,0x171b20);
  yLight(m,legs,w,3,turn);
  return m.parts;
}

export function buildMount(shape, mask, settings) {
  const mode = settings.mount, h=mask.height;
  if (!mode || mode === 'none') return null;
  const m=builder(), saddles=builder();
  let turn=null, stored=[], legs=[], span, minRadius;
  const edge = shape.points || ring(0,0,shape.radius,128);
  if (mode==='arms') {
    const w = settings.armWidth;
    legs = Array.from({length:3},(_,i)=>{
      const angle = (settings.armAngle+i*120)*rad, n = unit(angle);
      const r = rimAt(shape,n);
      // Two shoulders rise above the wall to form a dedicated keyway.
      // The tab is the only opaque piece extending below the LED.
      saddles.bar(n,r-1.5,r+1.5,w+3,Math.max(0,h-settings.seatDepth),h+2.30,
        0x414851,{block:true});
      for (const sign of [-1,1]) {
        saddles.solid(rectangle(n,r-1.5,r+1.5,.85,sign*(w/2+1.05)),h+2.30,h+4.8,0x8893a1);
      }
      return { angle, end:r+1.9 };
    });
    minRadius = Math.min(...legs.map(l=>l.end-1.9));
    turn = minRadius>=14 ? storage(shape,legs,w) : null;
    if (turn!==null) stored=tray(shape,legs,w,turn);
    yLight(m,legs,w,h);
    m.parts.push(...saddles.parts);
  } else if (mode==='bridge') {
    const n=unit(settings.barAngle*rad);
    const positive = rimAt(shape,n), negative=rimAt(shape,{x:-n.x,y:-n.y});
    const w=settings.barWidth, r=settings.postDia/2;
    minRadius=Math.min(positive,negative);
    span=positive+negative+8;
    for (const p of [positive-r-1.5, -negative+r+1.5]) {
      const center = point(n,p);
      m.disk(center,r,0,h+2.6,0xd2ae7b,{block:true});
      pin(m,center,h+4.2);
    }
    m.disk(origin,1.5,h,h+1.1,0xfbe098,{bulb:true});
    m.disk(origin,8,h+1.1,h+2.6,copper);
    m.bar(n,-negative-4,positive+4,w,h+2.6,h+4.2,alu);
    m.bar(n,-negative-3,positive+3,w-.8,h+4.2,h+4.23,0x88929c);
    m.bar(n,0,positive-2,1.2,h+4.23,h+4.49,0x292e33);
    m.disk(origin,3.5,h+4.49,h+4.67,0x363c42);
    m.disk(origin,1.8,h+4.67,h+4.87,0xbabfc4);
  } else {
    // Visual comparison only. The last 6 mm are a clear optical tip.
    const r = settings.stemDia/2;
    m.disk(origin,r+1.5,0,1.1,0x37393f,{block:true});
    m.disk(origin,r,1.1,Math.max(1.15,h-6),0x32353a,{block:true});
    m.disk(origin,r+.5,Math.max(1.15,h-7),Math.max(1.25,h-6),alu,{block:true});
    m.disk(origin,r+.2,Math.max(1.25,h-6),h+.3,0xd3caba,{bulb:true});
    m.disk(origin,r+.8,h+.3,h+.9,graphite);
    m.disk(origin,r*.84,h+.9,h+1.15,0x94999d);
  }
  const blockers=rayBlockers(m.parts,h);
  const display=[...saddles.parts];
  if (turn!==null) {
    display.push({path:edge,low:-12,high:-.01,color:0x454b55,sideOnly:true});
    display.push({path:edge,low:-2,high:0,color:0x9a876b,sideOnly:true});
  }
  return {mode,turn,legs,span,minRadius,stored,display,mounted:m.parts,blockers};
}

// Measure the part of the printed base actually covered in plan. Do not
// sum part areas: the button and overlapping layers share a silhouette.
export function coverage(shape, parts) {
  if (!parts.length) return 0;
  const n=512, canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const s=(n-2)/(2*shape.maxR);
  ctx.setTransform(s,0,0,s,n/2,n/2);
  function path(poly) {
    ctx.beginPath();
    for (const p of poly) ctx.lineTo(p.x,p.y);
    ctx.closePath();
  }
  path(shape.points || ring(0,0,shape.radius,192));
  ctx.clip();
  for (const p of parts) {
    if (p.sideOnly) continue;
    path(p.path); ctx.fill();
  }
  const d = ctx.getImageData(0,0,n,n).data;
  let area=0;
  for (let i=3;i<d.length;i+=4) area+=d[i];
  const total = shape.radius ? Math.PI*shape.radius**2 : shape.edges.reduce((a,e)=>a+e.area/2,0);
  return area/(255*s*s*total);
}
