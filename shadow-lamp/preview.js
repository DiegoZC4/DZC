import { TAU, clamp, innerShape } from './geometry.js?v=5';
import { maxWidth, makeTracer, spread } from './emitter.js?v=6';
import { buildMount } from './mount.js?v=1';
import { folds } from './paper.js?v=4';
import { lightAt, intensity } from './sizing.js?v=1';
import { view, drawFloor, drawWalls, drawAssembly } from './camera.js?v=6';
export { fitView } from './camera.js?v=6';

function surface(w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}

export function example() {
  const canvas = surface(1400, 1400),
    ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1400, 1400);
  ctx.translate(700, 700);
  ctx.scale(7, 7);
  ctx.fillStyle = '#000';
  function repeat(n, rotation, draw) {
    ctx.save();
    ctx.rotate(rotation);
    for (let i = 0; i < n; i++) {
      draw(i);
      ctx.rotate(TAU / n);
    }
    ctx.restore();
  }
  function leaf(root, tip, wide, bend = 0) {
    ctx.beginPath();
    ctx.moveTo(0, -root);
    const middle = -(root + tip) / 2;
    ctx.bezierCurveTo(wide + bend, middle + 6, wide + bend, middle - 3, 0, -tip);
    ctx.bezierCurveTo(-wide + bend, middle - 3, -wide + bend, middle + 6, 0, -root);
    ctx.fill();
  }
  function seed(y, r) {
    ctx.beginPath();
    ctx.arc(0, -y, r, 0, TAU);
    ctx.fill();
  }
  function spark(y, h, w) {
    ctx.beginPath();
    ctx.moveTo(0, -y - h);
    ctx.quadraticCurveTo(0, -y, w, -y);
    ctx.quadraticCurveTo(0, -y, 0, -y + h);
    ctx.quadraticCurveTo(0, -y, -w, -y);
    ctx.quadraticCurveTo(0, -y, 0, -y - h);
    ctx.fill();
  }
  repeat(12, 0, () => {
    leaf(33, 73, 7.6);
    ctx.save();
    ctx.rotate(Math.PI / 12);
    leaf(47, 97, 8.5);
    seed(40, 2.2);
    ctx.restore();
    spark(84, 8.5, 7.5);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * 0.135);
      leaf(59, 87, 3.5, side * 0.65);
      seed(91, 1.35);
      ctx.restore();
    }
  });
  repeat(24, Math.PI / 24, () => leaf(25, 41, 2.8));
  return canvas;
}

export function bitmap(source) {
  const scale = Math.min(1, 4096 / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale)),
    height = Math.max(1, Math.round(source.height * scale));
  const canvas = surface(width, height),
    ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const luma = new Uint8Array(width * height),
    alpha = new Uint8Array(width * height);
  let bright = 0,
    opaque = 0,
    border = 0,
    borderCount = 0;
  for (let i = 0; i < luma.length; i++) {
    const j = i * 4;
    luma[i] = Math.round(0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]);
    alpha[i] = data[j + 3];
    if (alpha[i] < 128) continue;
    if (luma[i] > 127) bright++;
    opaque++;
    if (i < width || i >= (height - 1) * width || i % width === 0 || i % width === width - 1) {
      border += luma[i];
      borderCount++;
    }
  }
  const invert = borderCount > 0.8 * (width + height) ? border / borderCount < 128 : bright > opaque / 2;
  return { width, height, luma, alpha, invert, canvas };
}

function fitCanvas(canvas, smooth = false) {
  const rect = canvas.getBoundingClientRect();
  // Supersample ray hits on low-density displays without adding more work
  // on large or already high-density canvases.
  const samples = smooth ? Math.sqrt(2400000 / (rect.width * rect.height)) : 1;
  const dpr = Math.min(2, Math.max(samples, window.devicePixelRatio || 1));
  const w = Math.max(1, Math.round(rect.width * dpr)),
    h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h, dpr };
}

function halo(ctx, x, y, r, stops) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([t, color]) => grad.addColorStop(t, color));
  ctx.fillStyle = grad;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function maskCanvas(mask, color, filters = false) {
  const canvas = surface(mask.w, mask.rows),
    ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(mask.w, mask.rows);
  for (let i = 0; i < mask.cuts.length; i++) {
    if (!mask.cuts[i]) continue;
    const red = filters && mask.red?.[i];
    pixels.data[4 * i] = red ? 255 : color[0];
    pixels.data[4 * i + 1] = red ? 33 : color[1];
    pixels.data[4 * i + 2] = red ? 39 : color[2];
    pixels.data[4 * i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

// Trace the emitter through the actual film or paper. The insert and walls
// are separate surfaces, so only the projection receives a penumbra.
function paint(ctx, trace, mask, light, mx, my, pitch, bounds, mark = false) {
  const { width: w, height: h } = ctx.canvas;
  const pixels = ctx.createImageData(w, h), data = pixels.data;
  const extent = pitch * w / 2;
  let total = 0, missed = 0;
  const shadow = bounds && light.blocked ? ctx.createImageData(w,h) : null;
  for (let j = 0; j < h; j++) {
    const y = my + (h / 2 - j - .5) * pitch;
    let left = w, right = -1;
    for (let i = 0, k = j * w * 4; i < w; i++, k += 4) {
      const x = mx + (i + .5 - w / 2) * pitch;
      const { open, red, lost = 0 } = trace(x, y);
      total += open + lost;
      missed += lost;
      if (lost && shadow) {
        shadow.data[k]=255; shadow.data[k+1]=90; shadow.data[k+2]=15;
        shadow.data[k+3]=255*Math.sqrt(lost);
      }
      if (mark && lost) {
        data[k]=255; data[k+1]=90; data[k+2]=15; data[k+3]=255*Math.sqrt(lost);
        continue;
      }
      if (light.backdrop) {
        data[k] = data[k+1] = 8;
        data[k+2] = 10;
        data[k+3] = 255;
      }
      if (!open && !lost) continue;
      if (i < left) left = i;
      right = i;
      if (!open) continue;
      const r2 = x * x + y * y;
      const white = open - red;
      const power = light.falloff ? lightAt(mask.height, r2, light.cd) / 60 : 1;
      const brightness = Math.sqrt(light.falloff ? -Math.expm1(-open * power) : open);
      const neutral = !red ? brightness :
        Math.sqrt(light.falloff ? -Math.expm1(-white * power) : white);
      const fraction = mask.white ? 0 : Math.min(1.4, Math.sqrt(r2) / light.extent);
      data[k] += 255 * brightness;
      data[k+1] += (mask.white ? 253 : 236 - 60 * fraction) * neutral + 15 * (brightness - neutral);
      data[k+2] += (mask.white ? 249 : 157 - 92 * fraction) * neutral + 24 * (brightness - neutral);
      data[k+3] = 255;
    }
    if (bounds && right >= 0)
      bounds.push({ x: left * pitch - extent, y }, { x: (right + 1) * pitch - extent, y });
  }
  ctx.putImageData(pixels, 0, 0);
  if (bounds) {
    light.loss = total ? missed / total : 0;
    if (missed && shadow) {
      const glow = surface(w,h);
      glow.getContext('2d').putImageData(shadow,0,0);
      light.shadows = { floor: { glow }, extent };
    }
  }
}

export function projectLight(art, settings, resolution, fast = false) {
  const { shape, mask, extent } = art;
  const round = settings.round;
  const rig = art.rig = buildMount(shape,mask,settings);
  art.rimWidth = settings.thickness;
  const width = Math.min(settings.emitter, Math.floor(maxWidth(shape, round) * 99.999) / 100);
  const light = art.light = { width, round, extent, blocked: rig?.blockers, cd: intensity(settings), falloff: settings.falloff, backdrop: settings.raised && mask.film && settings.falloff };
  // The raised mask has a transparent surround. Complete the light pool
  // beyond the bitmap instead of ending it at the square texture boundary.
  art.spill = null;
  if (light.backdrop) {
    const n = 512, outer = 4 * extent, canvas = surface(n,n);
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(n,n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + .5 - n / 2) * (2 * outer / n);
      const y = (j + .5 - n / 2) * (2 * outer / n);
      if (Math.max(Math.abs(x), Math.abs(y)) < extent * .94) continue;
      const level = light.blocked?.(x,y,0,0,0) ? 0 : Math.sqrt(-Math.expm1(-lightAt(mask.height, x*x+y*y, light.cd) / 60));
      const k = 4 * (j * n + i);
      img.data[k] = 255 * level;
      img.data[k+1] = 253 * level;
      img.data[k+2] = 249 * level;
      img.data[k+3] = 255;
    }
    ctx.putImageData(img,0,0);
    art.spill = {floor:{glow:canvas},extent:outer};
  }
  const trace = makeTracer(shape, mask, width, round, fast ? 6 : 32, light.blocked);
  const canvas = surface(resolution, resolution), bounds = [];
  paint(canvas.getContext('2d'), trace, mask, light, 0, 0, 2 * extent / resolution, bounds);
  // The old glow is decorative. Keep it for the sunburst, but leave the film
  // and photometric views clear so comparison of small sources is meaningful.
  if (mask.white || light.falloff) return art.floor = { glow: canvas, bounds };
  const glow = surface(resolution, resolution), g = glow.getContext('2d');
  g.globalAlpha = .57;
  g.filter = 'blur(' + Math.max(2, resolution / 48) + 'px)';
  g.drawImage(canvas, 0, 0);
  g.globalAlpha = .7;
  g.filter = 'blur(' + Math.max(1, resolution / 260) + 'px)';
  g.drawImage(canvas, 0, 0);
  g.filter = 'none';
  g.globalAlpha = 1;
  g.drawImage(canvas, 0, 0);
  return art.floor = { glow, bounds };
}

export function drawDetail(canvas, art, center, fast, mark) {
  const { shape, mask, light } = art;
  const { x, y, span } = center;
  const trace = makeTracer(shape, mask, light.width, light.round, fast ? 8 : 64, light.blocked);
  const w = fast ? 270 : 540;
  if (canvas.width !== w || canvas.height !== w * .4) { canvas.width = w; canvas.height = w * .4; }
  paint(canvas.getContext('2d'), trace, mask, light, x, y, span / w, null, mark);
  return spread(shape, x, y, light.width);
}


export function prepare(shape, mask, settings, image, resolution = 1080) {
  const halfW = settings.targetWidth / 2,
    halfH = (halfW * image.height) / image.width;
  const theta = (settings.rotation * Math.PI) / 180;
  const dx = Math.abs(settings.x) + Math.abs(halfW * Math.cos(theta)) + Math.abs(halfH * Math.sin(theta));
  const dy = Math.abs(settings.y) + Math.abs(halfW * Math.sin(theta)) + Math.abs(halfH * Math.cos(theta));
  const extent = Math.max(shape.maxR * 1.25, dx, dy) * 1.035;
  let inner;
  try {
    inner = innerShape(shape, settings.thickness);
  } catch {
    inner = null;
  }
  const art = {
    shape,
    mask,
    inner,
    extent,
    openings: maskCanvas(mask, mask.white ? [247, 248, 255] : [255, 218, 130], true),
    paper: maskCanvas(mask, mask.film ? [255, 255, 255] : [33, 34, 34], true),
  };
  projectLight(art, settings, resolution, resolution < 700);
  return art;
}

function path(ctx, points) {
  ctx.beginPath();
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.closePath();
}

// Orthographic vertical faces have one depth per screen column. Compare
// overlapping intervals at their midpoint, so deeply concave folds stay
// correctly occluded even when their midpoints are far apart.
function orderedFaces(points) {
  const faces = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return { a, b, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x), behind: [], i };
  });
  const at = (f, x) => f.a.y + ((f.b.y - f.a.y) * (x - f.a.x)) / (f.b.x - f.a.x);
  const sorted = faces.slice().sort((a, b) => a.lo - b.lo);
  for (let i = 0; i < sorted.length; i++) {
    const u = sorted[i];
    for (let j = i + 1; j < sorted.length && sorted[j].lo < u.hi; j++) {
      const v = sorted[j];
      const right = Math.min(u.hi, v.hi);
      if (right - v.lo < 0.00001) continue;
      const mid = (v.lo + right) / 2;
      if (at(u, mid) < at(v, mid)) v.behind.push(u);
      else u.behind.push(v);
    }
  }
  const result = [];
  function visit(f) {
    if (f.done) return;
    f.done = true;
    f.behind.forEach(visit);
    result.push(f);
  }
  faces.forEach(visit);
  return result;
}

function palette(outer, slope) {
  const shade = outer ? Math.round(36 + 13 * slope) : Math.round(125 + 41 * slope);
  return outer
    ? [[shade + 21, shade + 13, shade + 4], [shade + 8, shade + 2, shade - 2], [20, 19, 19]]
    : [[255, 197, 119], [shade + 69, shade, 46], [101, 48, 13]];
}

function charcoal(outer, slope) {
  const v = Math.round((outer ? 23 : 50) + 10 * slope);
  return [[v + 36, v + 36, v + 40], [v, v, v + 3], [11, 11, 14]];
}

// The projection and the printed insert are separate planes at z = 0.
// Use the very same lens for both. Only the insert is clipped to the footprint.
function drawPlane(ctx, plane, lens) {
  if (lens.perspective) return drawFloor(ctx, plane, lens);
  const { project } = lens;
  const { floor, extent, x = 0, y = 0 } = plane;
  const halfHeight = extent * floor.glow.height / floor.glow.width;
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  const origin = project({ x: 0, y: 0 }), right = project({ x: 1, y: 0 }), down = project({ x: 0, y: -1 });
  ctx.transform(right.x - origin.x, right.y - origin.y, down.x - origin.x, down.y - origin.y, origin.x, origin.y);
  ctx.drawImage(floor.glow, x - extent, -y - halfHeight, 2 * extent, 2 * halfHeight);
  ctx.restore();
}

export function drawStage(canvas, art, camera) {
  if (!art) return;
  const { ctx, w, h, dpr } = fitCanvas(canvas, art.mask.white || !camera.top && camera.projection === 'perspective');
  const { shape, mask, inner, openings, inlay } = art;
  const colors = mask.white ? charcoal : palette;
  const scale = camera.scale * camera.zoom * dpr;
  const cx = w / 2, cy = h / 2 + 6 * dpr;
  const tray = art.rig && camera.placement === 'tray';
  const lens = view(camera, scale, cx, cy, tray ? 12 : mask.height);
  const { cos, sin, depth, project, perspective } = lens;
  const rise = mask.height * depth * scale;
  const on = camera.lampOn !== false;
  ctx.fillStyle = tray ? '#15171b' : inlay?.water ? '#17181a' : mask.white ? '#08080a' : '#101115';
  ctx.fillRect(0, 0, w, h);
  if (!mask.white) halo(ctx, cx, cy, w * 0.66, [
    [0, '#362920'],
    [0.32, '#221e1c'],
    [0.78, '#131417'],
    [1, '#101115'],
  ]);
  if (tray) {
    drawAssembly(ctx,art,lens,[],colors,false,'tray');
    return;
  }
  if (on) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (art.spill) {
      drawPlane(ctx, art.spill, lens);
      ctx.globalCompositeOperation = 'source-over';
    }
    drawPlane(ctx, art, lens);
    if (camera.mark && art.light.shadows) {
      ctx.globalCompositeOperation='source-over';
      drawPlane(ctx,art.light.shadows,lens);
    }
    ctx.restore();
  }
  const n = shape.radius ? 144 : shape.edges.length;
  const outline = (boundary) =>
    boundary.radius
      ? Array.from({ length: n }, (_, i) => boundary.at((boundary.perimeter * i) / n))
      : boundary.points;
  const edge = outline(shape);
  const points = edge.map(p => project(p));
  const top = edge.map(p => project(p, mask.height));
  const base = lens.visible(points);
  const foot = project({ x: 0, y: 0 });
  if (base.length) {
    path(ctx, base);
    ctx.fillStyle = inlay ? '#020204' : '#241711';
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (inlay) drawPlane(ctx, inlay, lens);
    else halo(ctx, foot.x, foot.y, shape.maxR * scale, [
      [0, '#ffb443'],
      [0.45, '#a55a1c'],
      [1, '#301c12'],
    ]);
    ctx.restore();
  }
  if (art.rig) {
    drawAssembly(ctx,art,lens,edge,colors,on,camera.placement);
    return;
  }
  if (perspective) {
    drawWalls(ctx, art, lens, points, top, colors, on);
    if (lens.eyeZ <= mask.height) return;
  } else if (!camera.top && rise > 0.01) {
    // Sort in the plane perpendicular to the upright wall edges. Use that
    // same basis for their textures, including when viewed from either side.
    const faces = points.map(p => ({ x: p.u * scale, y: -p.up * scale }));
    ctx.save();
    ctx.transform(cos, sin, -sin, cos, cx, cy);
    for (const { a, b, i } of orderedFaces(faces)) {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      if (Math.abs(dx) < 0.0001) continue;
      const start = shape.radius ? i / n : shape.edges[i].start / shape.perimeter;
      const span = shape.radius ? 1 / n : shape.edges[i].size / shape.perimeter;
      const f = dy / Math.hypot(dx, dy);
      const outer = dx > 0;
      const [rim, mid, base] = colors(outer, f);
      ctx.save();
      ctx.transform(dx, dy, 0, rise, a.x, a.y - rise);
      const grad = ctx.createLinearGradient(0, 0, 0, 1);
      grad.addColorStop(0, 'rgb(' + rim + ')');
      grad.addColorStop(0.12, 'rgb(' + mid + ')');
      grad.addColorStop(1, 'rgb(' + base + ')');
      ctx.fillStyle = grad;
      const bleed = shape.radius ? Math.min(0.4, (0.6 * dpr) / Math.abs(dx)) : 0.001;
      ctx.fillRect(-bleed, 0, 1 + 2 * bleed, 1);
      ctx.globalAlpha = on ? (outer ? 1 : 0.6) : 0.07;
      ctx.drawImage(openings, start * mask.w, 0, span * mask.w, mask.rows, -bleed / 2, 0, 1 + bleed, 1);
      ctx.restore();
      if (!shape.radius) {
        ctx.strokeStyle = outer ? '#ffdda23c' : '#ffe7be45';
        ctx.lineWidth = 0.85 * dpr;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - rise);
        ctx.lineTo(a.x, a.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  const thinFilm = inlay?.water && mask.film;
  const inside = inner && !thinFilm ? outline(inner).map(p => project(p, mask.height)) : top;
  ctx.beginPath();
  for (const loop of [lens.visible(top), lens.visible(inside)]) {
    if (!loop.length) continue;
    ctx.moveTo(loop[0].x, loop[0].y);
    loop.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
  }
  ctx.fillStyle = mask.white ? '#5a5b62' : '#daa86a';
  ctx.fill('evenodd');
  ctx.strokeStyle = thinFilm ? '#3a3a3a' : mask.white ? '#94949a' : '#ffdb91';
  ctx.lineWidth = 0.65 * dpr;
  ctx.stroke();
  if (inlay?.water || !on) return;
  const { x: sourceX, y: sourceY } = project({ x: 0, y: 0 }, mask.height);
  if (mask.white) {
    if (!camera.top) halo(ctx, sourceX, sourceY, 3.4 * dpr, [[0, '#fff'], [0.26, '#fff'], [1, '#ffffff00']]);
    return;
  }
  const lightR = Math.max(5 * dpr, Math.min(scale * shape.maxR * 0.85, 67 * dpr));
  halo(ctx, sourceX, sourceY, lightR, [
    [0, '#fffeef'],
    [0.08, '#fff5bf'],
    [0.23, '#ffcb61b3'],
    [0.55, '#ff9b1642'],
    [1, '#f80a0000'],
  ]);
  ctx.fillStyle = '#ffffef';
  ctx.beginPath();
  ctx.arc(sourceX, sourceY, 3 * dpr, 0, TAU);
  ctx.fill();
}

export function drawStrip(canvas, art) {
  if (!art) return;
  const { ctx, w, h, dpr } = fitCanvas(canvas);
  const { mask, shape, paper } = art;
  const scale = Math.min((w - 28 * dpr) / mask.width, (h - 18 * dpr) / mask.height);
  const width = mask.width * scale,
    height = mask.height * scale;
  const left = (w - width) / 2,
    top = (h - height) / 2;
  ctx.fillStyle = mask.film ? '#121216' : '#f6f0e3';
  ctx.shadowColor = '#08081133';
  ctx.shadowBlur = 5 * dpr;
  ctx.shadowOffsetY = 1 * dpr;
  ctx.fillRect(left, top, width, height);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(paper, left, top, width, height);
  ctx.lineWidth = dpr * 0.85;
  ctx.strokeStyle = '#918b7d';
  ctx.strokeRect(left, top, width, height);
  for (const f of folds(shape)) {
    const x = left + scale * f.s;
    ctx.strokeStyle = f.inward ? '#da6420' : '#37769a';
    ctx.setLineDash([3 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top - 5 * dpr);
    ctx.moveTo(x, top + height);
    ctx.lineTo(x, top + height + 5 * dpr);
    ctx.stroke();
  }
}

export function drawEditor(canvas, outline, selected, drag, invalid) {
  const { ctx, w, h, dpr } = fitCanvas(canvas);
  const points = outline.vertices;
  const radius = drag?.radius || outline.radius || Math.max(1, ...points.map((p) => Math.hypot(p.x, p.y)));
  const scale = (Math.min(w, h) - 32 * dpr) / (2 * radius);
  const lx = w / 2 + (drag?.lightX || 0) * scale,
    ly = h / 2 - (drag?.lightY || 0) * scale;
  const screen = (p) => ({ x: lx + p.x * scale, y: ly - p.y * scale });
  const style = getComputedStyle(canvas);
  const ink = style.getPropertyValue('--ink'),
    accent = style.getPropertyValue(invalid ? '--error' : '--accent');
  ctx.fillStyle = style.getPropertyValue('--grid');
  const step = 14 * dpr;
  for (let i = 0; i <= w / step; i++)
    for (let j = 0; j <= h / step; j++)
      ctx.fillRect(
        w / 2 + (i - Math.floor(w / step / 2)) * step,
        h / 2 + (j - Math.floor(h / step / 2)) * step,
        1.4 * dpr,
        1.4 * dpr,
      );
  if (points) path(ctx, points.map(screen));
  else {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, outline.radius * scale, 0, TAU);
  }
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.1;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = invalid ? accent : ink;
  ctx.lineWidth = 1.7 * dpr;
  ctx.stroke();
  if (points)
    points.forEach((p, i) => {
      const pos = screen(p);
      ctx.fillStyle = selected === i ? accent : style.getPropertyValue('--surface');
      ctx.strokeStyle = selected === i ? accent : ink;
      ctx.beginPath();
      if (i === 0) ctx.rect(pos.x - 4 * dpr, pos.y - 4 * dpr, 8 * dpr, 8 * dpr);
      else ctx.arc(pos.x, pos.y, (selected === i ? 5 : 3.8) * dpr, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(lx, ly, 4 * dpr, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.1 * dpr;
  ctx.beginPath();
  ctx.arc(lx, ly, 7 * dpr, 0, TAU);
  ctx.stroke();
  return { radius, scale: scale / dpr };
}
