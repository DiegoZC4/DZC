// Two angles measured from the overhead view. Their direction chooses the
// side of the gobo and their length is the angle away from the table normal.
// No rotation about the viewing axis accumulates, even around a closed loop.
export function orbit(camera, yaw, pitch) {
  const limit = 86 * Math.PI / 180;
  const factor = limit / Math.max(limit, Math.hypot(yaw, pitch));
  camera.yaw = yaw * factor;
  camera.pitch = pitch * factor;
}

export function view(camera, scale, cx, cy, height = 0) {
  const angle = camera.top ? 0 : Math.hypot(camera.yaw, camera.pitch);
  const sin = angle ? camera.yaw / angle : 0;
  const cos = angle ? camera.pitch / angle : 1;
  const tilt = Math.cos(angle), depth = Math.sin(angle);
  const perspective = !camera.top && camera.projection === 'perspective';
  const distance = perspective ? camera.distance / camera.zoom : Infinity;
  const pivot = camera.top ? 0 : height / 2;
  const eyeZ = perspective ? pivot + distance * tilt : Infinity;

  // Work first across (u) and along (v) the direction of tilt. Map those
  // axes back to the original page axes after foreshortening. This is the
  // shortest rotation from overhead, with no extra twist of the artwork.
  function screen(u, up, w) {
    return { x: cx + scale * (cos * u + sin * up) / w,
             y: cy + scale * (sin * u - cos * up) / w };
  }
  function project({ x, y }, z = 0) {
    const u = cos * x - sin * y, v = sin * x + cos * y;
    const w = 1 + (v * depth - (z - pivot) * tilt) / distance;
    const up = v * tilt + (z - pivot) * depth;
    return { ...screen(u, up, w), u, v, up, w };
  }
  // A close orbit can pass through the shade. Clip before using screen bounds
  // so corners behind the eye cannot wrap across the canvas.
  function visible(points) {
    const near = 0.001;
    if (points.every(p => p.w >= near)) return points;
    const result = [];
    let a = points[points.length - 1];
    for (const b of points) {
      if ((a.w < near) !== (b.w < near)) {
        const t = (near - a.w) / (b.w - a.w);
        result.push(screen(a.u + t * (b.u - a.u), a.up + t * (b.up - a.up), near));
      }
      if (b.w >= near) result.push(b);
      a = b;
    }
    return result;
  }

  // Inverse map to the table, in homogeneous coordinates. The rasterizer
  // steps this same map along scanlines, so picking agrees with the texture.
  function floorRay(dx, dy, point = 1) {
    const r = (cos * dx + sin * dy) / scale, q = (sin * dx - cos * dy) / scale;
    const u = r * (tilt + pivot / distance);
    const v = q * (1 + pivot * tilt / distance) + point * pivot * depth;
    return { x: cos * u + sin * v, y: cos * v - sin * u, w: point * tilt - q * depth / distance };
  }
  function ground(x, y) {
    const p = floorRay(x - cx, y - cy);
    return p.w > 1e-7 ? { x: p.x / p.w, y: p.y / p.w } : null;
  }
  return { project, visible, ground, floorRay, cx, cy, scale, cos, sin, tilt, depth, distance, perspective, pivot, eyeZ };
}

// Only called on first load and a user-requested reset. Frame both lenses at
// the same pivot scale, leaving room for the nearer edge in perspective.
export function fitView(canvas, { shape, mask, extent, floor, inlay }, camera) {
  const { width, height } = canvas.getBoundingClientRect();
  camera.distance = (mask.white ? 4.3 : 3.2) * Math.max(extent, mask.height);
  const lens = view({ ...camera, projection: 'perspective' }, 1, 0, 0, mask.height);
  const { cos, sin, tilt } = lens;
  let horizontal = extent * Math.hypot(cos, sin * tilt);
  let vertical = extent * Math.hypot(sin, cos * tilt);
  function include(point, z = 0) {
    const { x, y } = lens.project(point, z);
    horizontal = Math.max(horizontal, Math.abs(x) * 1.03);
    vertical = Math.max(vertical, Math.abs(y) * 1.03);
  }
  for (const point of floor.bounds) include(point);
  if (shape.radius) {
    for (let i = 0; i < 48; i++) include(shape.at(shape.perimeter * i / 48), mask.height);
  } else {
    for (const point of shape.points) include(point, mask.height);
  }
  const controls = inlay?.capRadius && width < 540 ? 112 : 74;
  camera.scale = Math.min(Math.max(1, width - 32) / (2 * horizontal), Math.max(1, height - controls) / (2 * vertical));
}

// Perspective needs a varying scale across a texture. Invert each screen
// ray, so the cutouts and their shadows stay registered even at grazing angles.
const layers = new WeakMap();
const warm = [255, 218, 130], cool = [247, 248, 255];
const ramps = new Map();
// The same rounded shade occurs across many faces. Store the gradient
// as packed pixels, with a second row for backlit cutouts.
function wallColors(outer, [rim, mid, base], white, lit) {
  const lightColor = white ? cool : warm;
  const key = (lit ? 1024 : 0) + (white ? 512 : 0) + (outer ? 256 : 0) + mid[1];
  if (!ramps.has(key)) {
    const colors = new Uint8ClampedArray(512 * 4);
    for (let i = 0; i < 512; i++) {
      const down = (i % 256) / 255;
      const from = down < 0.12 ? rim : mid, to = down < 0.12 ? mid : base;
      const mix = down < 0.12 ? down / 0.12 : (down - 0.12) / 0.88;
      const glow = i < 256 ? 0 : !lit ? .07 : outer ? 1 : .6;
      for (let c = 0; c < 3; c++) {
        const color = from[c] + mix * (to[c] - from[c]);
        colors[i * 4 + c] = color * (1 - glow) + lightColor[c] * glow;
      }
      colors[i * 4 + 3] = 255;
    }
    ramps.set(key, new Uint32Array(colors.buffer));
  }
  return ramps.get(key);
}

function layerFor(ctx) {
  const { width, height } = ctx.canvas;
  let layer = layers.get(ctx);
  if (!layer || layer.canvas.width !== width || layer.canvas.height !== height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const brush = canvas.getContext('2d');
    const pixels = brush.createImageData(width, height);
    layer = { canvas, brush, pixels, rgba: new Uint32Array(pixels.data.buffer), z: new Float32Array(width * height) };
    layers.set(ctx, layer);
  }
  return layer;
}

export function drawFloor(ctx, { floor, extent, x: ox = 0, y: oy = 0 }, lens) {
  const { cx, cy, floorRay } = lens;
  const { width, height } = ctx.canvas;
  const { rgba, brush, canvas, pixels } = layerFor(ctx);
  const n = floor.glow.width, h = floor.glow.height;
  const halfHeight = extent * h / n;
  if (!floor.texture) {
    const colors = floor.glow.getContext('2d').getImageData(0, 0, n, h);
    floor.texture = new Uint32Array(colors.data.buffer);
  }
  const texture = floor.texture;
  const k = n / (2 * extent);
  // Only visit the visible footprint of this texture, especially when the
  // small printed insert is viewed from far away. The horizon can be oblique.
  const corners = lens.visible([[-1,-1], [1,-1], [1,1], [-1,1]].map(([x,y]) =>
    lens.project({ x: ox + x * extent, y: oy + y * halfHeight })));
  if (!corners.length) return;
  const left = Math.max(0, Math.floor(Math.min(...corners.map(p => p.x))));
  const right = Math.min(width, Math.ceil(Math.max(...corners.map(p => p.x))));
  const first = Math.max(0, Math.floor(Math.min(...corners.map(p => p.y))));
  const last = Math.min(height, Math.ceil(Math.max(...corners.map(p => p.y))));
  if (left >= right || first >= last) return;
  const step = floorRay(1, 0, 0);
  const startX = (extent - ox) * k, startY = (halfHeight + oy) * k;
  for (let row = first; row < last; row++) {
    rgba.fill(0, row * width + left, row * width + right);
    let { x, y, w } = floorRay(left + .5 - cx, row + .5 - cy);
    for (let i = left; i < right; i++, x += step.x, y += step.y, w += step.w) {
      if (w <= 1e-7) continue;
      const perMM = k / w, sx = startX + x * perMM, sy = startY - y * perMM;
      if (sx >= 0 && sx < n && sy >= 0 && sy < h) rgba[row * width + i] = texture[(sy | 0) * n + (sx | 0)];
    }
  }
  brush.putImageData(pixels, 0, 0, left, first, right - left, last - first);
  ctx.drawImage(canvas, left, first, right - left, last - first, left, first, right - left, last - first);
}

export function drawWalls(ctx, { shape, mask }, lens, bottom, top, palette, lit = true) {
  const { cx, cy, scale, tilt, depth, distance, eyeZ, cos, sin } = lens;
  const { width, height } = ctx.canvas;
  const { rgba, brush, canvas, pixels, z } = layerFor(ctx);
  const count = bottom.length, eyeV = -distance * depth;
  const duPixel = cos / scale, dqPixel = sin / scale;
  rgba.fill(0);
  z.fill(Infinity);
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count, a = bottom[i], b = bottom[j];
    const quad = lens.visible([a, b, top[j], top[i]]);
    if (!quad.length) continue;
    const left = Math.max(0, Math.floor(Math.min(...quad.map(p => p.x))));
    const right = Math.min(width, Math.ceil(Math.max(...quad.map(p => p.x))));
    const first = Math.max(0, Math.floor(Math.min(...quad.map(p => p.y))));
    const last = Math.min(height, Math.ceil(Math.max(...quad.map(p => p.y))));
    if (left >= right || first >= last) continue;
    const du = b.u - a.u, dv = b.v - a.v;
    const offset = a.v - eyeV;
    const cross = a.u * dv - offset * du;
    const outer = cross < 0;
    const start = shape.radius ? i / count : shape.edges[i].start / shape.perimeter;
    const span = shape.radius ? 1 / count : shape.edges[i].size / shape.perimeter;
    const colors = wallColors(outer, palette(outer, -dv * tilt / Math.hypot(du, dv * tilt)), mask.white, lit);
    for (let row = first; row < last; row++) {
      // Close-up circular shades have long, thin projected faces. Only
      // visit the span between the two edge crossings on this scanline.
      let lo = right, hi = left;
      for (let k = 0, prev = quad.length - 1; k < quad.length; prev = k++) {
        const p = quad[prev], r = quad[k];
        if ((p.y > row + 0.5) === (r.y > row + 0.5)) continue;
        const x = p.x + (r.x - p.x) * (row + 0.5 - p.y) / (r.y - p.y);
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      const end = Math.min(right, Math.ceil(hi - 0.5));
      const startCol = Math.max(left, Math.ceil(lo - 0.5));
      const dx = startCol + .5 - cx, dy = row + .5 - cy;
      let u = dx * duPixel + dy * dqPixel, q = dx * dqPixel - dy * duPixel;
      for (let col = startCol; col < end; col++, u += duPixel, q += dqPixel) {
        // Intersect the ray with the edge in plan, then test hit height.
        // Nearest positive hit wins, including inside concave folds.
        const rv = q * tilt - eyeV, rz = q * depth - distance * tilt;
        const det = u * dv - rv * du;
        const t = cross / det, index = row * width + col;
        if (!(t > 0 && t < z[index])) continue;
        const fraction = (a.u * rv - offset * u) / det;
        if (fraction < 0 || fraction > 1) continue;
        const down = 1 - (eyeZ + t * rz) / mask.height;
        if (down < 0 || down >= 1) continue;
        z[index] = t;
        const s = Math.min(mask.w - 1, Math.floor((start + fraction * span) * mask.w));
        const pos = Math.floor(down * mask.rows) * mask.w + s, cut = mask.cuts[pos];
        rgba[index] = lit && cut && mask.red?.[pos] ? 0xff2721ff : colors[(cut ? 256 : 0) + Math.floor(down * 256)];
      }
    }
  }
  brush.putImageData(pixels, 0, 0);
  ctx.drawImage(canvas, 0, 0);
}
