import { TAU, clamp, innerShape, lit } from './geometry.js';
import { folds } from './paper.js';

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

function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect(),
    dpr = Math.min(2, window.devicePixelRatio || 1);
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

function maskCanvas(mask, color) {
  const canvas = surface(mask.w, mask.rows),
    ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(mask.w, mask.rows);
  for (let i = 0; i < mask.cuts.length; i++) {
    if (!mask.cuts[i]) continue;
    pixels.data[4 * i] = color[0];
    pixels.data[4 * i + 1] = color[1];
    pixels.data[4 * i + 2] = color[2];
    pixels.data[4 * i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

// Render what the perforated strip actually casts, including its rims,
// bridges and missing detail. Sampling the original file here would hide them.
function project(shape, mask, extent, n) {
  const canvas = surface(n, n),
    ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(n, n),
    data = pixels.data;
  const hit = {},
    bounds = [];
  for (let j = 0; j < n; j++) {
    const y = extent * (1 - (2 * j + 1) / n);
    let left = n,
      right = -1;
    for (let i = 0; i < n; i++) {
      const x = extent * ((2 * i + 1) / n - 1);
      if (!lit(mask, shape, x, y, hit)) continue;
      left = Math.min(left, i);
      right = i;
      const k = (j * n + i) * 4,
        fraction = Math.sqrt(x * x + y * y) / extent;
      data[k] = 255;
      data[k + 1] = Math.round(236 - 60 * fraction);
      data[k + 2] = Math.round(157 - 92 * fraction);
      data[k + 3] = 255;
    }
    if (right >= 0)
      bounds.push({ x: extent * ((2 * left) / n - 1), y }, { x: extent * ((2 * (right + 1)) / n - 1), y });
  }
  ctx.putImageData(pixels, 0, 0);
  const glow = surface(n, n),
    g = glow.getContext('2d');
  g.globalAlpha = 0.57;
  g.filter = 'blur(' + Math.max(2, n / 48) + 'px)';
  g.drawImage(canvas, 0, 0);
  g.globalAlpha = 0.7;
  g.filter = 'blur(' + Math.max(1, n / 260) + 'px)';
  g.drawImage(canvas, 0, 0);
  g.filter = 'none';
  g.globalAlpha = 1;
  g.drawImage(canvas, 0, 0);
  return { glow, bounds };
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
  return {
    shape,
    mask,
    inner,
    extent,
    floor: project(shape, mask, extent, resolution),
    openings: maskCanvas(mask, [255, 218, 130]),
    paper: maskCanvas(mask, [33, 34, 34]),
  };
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

export function drawStage(canvas, art, camera) {
  if (!art) return;
  const { ctx, w, h, dpr } = fitCanvas(canvas);
  const { shape, mask, inner, extent, floor, openings } = art;
  const elevation = camera.top ? Math.PI / 2 : camera.elevation;
  const yaw = camera.top ? 0 : camera.yaw;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw),
    tilt = Math.sin(elevation);
  const z = mask.height * Math.cos(elevation);
  // A rotated rectangular image can extend beyond the initial view.
  // Its occupied row endpoints suffice to bound every camera angle.
  let horizontal = extent,
    vertical = extent;
  if (!camera.top)
    for (const p of floor.bounds) {
      horizontal = Math.max(horizontal, Math.abs(cos * p.x - sin * p.y) * 1.03);
      vertical = Math.max(vertical, Math.abs(sin * p.x + cos * p.y) * 1.03);
    }
  const halfH = Math.max(vertical * tilt, shape.maxR * tilt + z);
  const scale =
    camera.zoom * Math.min((w - 24 * dpr) / (2 * horizontal), (h - 66 * dpr) / (vertical * tilt + halfH));
  const cx = w / 2,
    cy = h / 2 + ((halfH - vertical * tilt) * scale) / 2 + 6 * dpr,
    rise = z * scale;
  const toScreen = ({ x, y }) => ({
    x: cx + scale * (cos * x - sin * y),
    y: cy - scale * tilt * (sin * x + cos * y),
  });
  ctx.fillStyle = '#101115';
  ctx.fillRect(0, 0, w, h);
  halo(ctx, cx, cy, w * 0.66, [
    [0, '#362920'],
    [0.32, '#221e1c'],
    [0.78, '#131417'],
    [1, '#101115'],
  ]);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.transform(cos, -sin * tilt, sin, cos * tilt, 0, 0);
  const side = extent * scale;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(floor.glow, -side, -side, side * 2, side * 2);
  ctx.restore();
  const n = shape.radius ? 144 : shape.edges.length;
  const outline = (boundary) =>
    boundary.radius
      ? Array.from({ length: n }, (_, i) => boundary.at((boundary.perimeter * i) / n))
      : boundary.points;
  const points = outline(shape).map(toScreen);
  const top = points.map((p) => ({ x: p.x, y: p.y - rise }));
  const inside = inner
    ? outline(inner)
        .map(toScreen)
        .map((p) => ({ x: p.x, y: p.y - rise }))
    : top;
  path(ctx, points);
  ctx.fillStyle = '#241711';
  ctx.fill();
  ctx.save();
  ctx.clip();
  halo(ctx, cx, cy, shape.maxR * scale, [
    [0, '#ffb443'],
    [0.45, '#a55a1c'],
    [1, '#301c12'],
  ]);
  ctx.restore();
  if (!camera.top && rise > 0.01) {
    for (const { a, b, i } of orderedFaces(points)) {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      if (Math.abs(dx) < 0.0001) continue;
      const start = shape.radius ? i / n : shape.edges[i].start / shape.perimeter;
      const span = shape.radius ? 1 / n : shape.edges[i].size / shape.perimeter;
      const f = dy / Math.hypot(dx, dy);
      const outer = dx > 0;
      const shade = outer ? Math.round(36 + 13 * f) : Math.round(125 + 41 * f);
      ctx.save();
      ctx.transform(dx, dy, 0, rise, a.x, a.y - rise);
      const grad = ctx.createLinearGradient(0, 0, 0, 1);
      grad.addColorStop(
        0,
        outer ? 'rgb(' + (shade + 21) + ',' + (shade + 13) + ',' + (shade + 4) + ')' : '#ffc577',
      );
      grad.addColorStop(
        0.12,
        outer
          ? 'rgb(' + (shade + 8) + ',' + (shade + 2) + ',' + (shade - 2) + ')'
          : 'rgb(' + (shade + 69) + ',' + shade + ',46)',
      );
      grad.addColorStop(1, outer ? '#141313' : '#65300d');
      ctx.fillStyle = grad;
      const bleed = shape.radius ? Math.min(0.4, (0.6 * dpr) / Math.abs(dx)) : 0.001;
      ctx.fillRect(-bleed, 0, 1 + 2 * bleed, 1);
      ctx.globalAlpha = outer ? 1 : 0.6;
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
  }
  ctx.beginPath();
  for (const loop of [top, inside]) {
    ctx.moveTo(loop[0].x, loop[0].y);
    loop.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
  }
  ctx.fillStyle = '#daa86a';
  ctx.fill('evenodd');
  ctx.strokeStyle = '#ffdb91';
  ctx.lineWidth = 0.65 * dpr;
  ctx.stroke();
  const sourceY = cy - rise;
  const lightR = Math.max(5 * dpr, Math.min(scale * shape.maxR * 0.85, 67 * dpr));
  halo(ctx, cx, sourceY, lightR, [
    [0, '#fffeef'],
    [0.08, '#fff5bf'],
    [0.23, '#ffcb61b3'],
    [0.55, '#ff9b1642'],
    [1, '#f80a0000'],
  ]);
  ctx.fillStyle = '#ffffef';
  ctx.beginPath();
  ctx.arc(cx, sourceY, 3 * dpr, 0, TAU);
  ctx.fill();
  return scale / dpr;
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
  ctx.fillStyle = '#f6f0e3';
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
