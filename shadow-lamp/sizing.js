import { lit } from './geometry.js?v=5';

// One cosine for the downward Lambertian source, one for the table.
// Inputs are millimetres, candela and clear transmission in percent.
export function lightAt(h, r2, cd) {
  return cd * 1e6 * h ** 2 / (h ** 2 + r2) ** 2;
}

export function intensity(settings) {
  return settings.cd * (settings.film ? settings.transmission / 100 : 1);
}

// A point-source ray at the top edge of row j travels rows/j times the
// distance to the wall. Check both ends of each column and any intervening
// corners. Along a straight wall segment the maximum is at an endpoint.
function footprint(shape, { w, pitch, rows, cuts }) {
  let reach = 0, edge = 0;
  // Bounding rectangle of the base and light together, including offsets.
  let right = shape.radius || 0, left = -right, top = right, bottom = -right;
  function include(p, stretch) {
    const x = p.x * stretch, y = p.y * stretch;
    left = Math.min(left, x); right = Math.max(right, x);
    bottom = Math.min(bottom, y); top = Math.max(top, y);
    if (stretch !== 1) reach = Math.max(reach, Math.hypot(x, y));
  }
  for (const p of shape.points || []) include(p, 1);
  for (let col = 0; col < w; col++) {
    let row = 0;
    while (row < rows && !cuts[row * w + col]) row++;
    if (row === 0) return { reach: Infinity };
    if (row === rows) continue;
    const start = col * pitch, end = start + pitch;
    const stretch = rows / row;
    include(shape.at(start), stretch);
    include(shape.at(end), stretch);
    while (edge < shape.edges.length && shape.edges[edge].start < start) edge++;
    while (edge < shape.edges.length && shape.edges[edge].start < end) {
      include(shape.edges[edge++].a, stretch);
    }
  }
  return { reach, spanX: right - left, spanY: top - bottom };
}

// Sample equal areas on the table, not equal areas of film. Pixels near
// the top of the wall cover a much larger area of the projection. Ignore
// dark gaps, the insert, and any intentional spill beyond an open backdrop.
export function measure({ shape, mask }, settings, image) {
  const area = footprint(shape, mask), {reach} = area;
  if (!reach) return { reach, lux: null };
  const open = !Number.isFinite(reach);
  const width = open ? settings.targetWidth : 2 * reach;
  const depth = open ? width * image.height / image.width : width;
  const step = Math.max(width, depth) / 512;
  const samples = new Float64Array(512 * 512);
  const hit = {};
  let n = 0;
  const angle = settings.rotation * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const nx = Math.max(1, Math.round(width / step)), ny = Math.max(1, Math.round(depth / step));
  for (let j = 0; j < ny; j++) {
    const v = (j + .5 - ny / 2) * depth / ny;
    for (let i = 0; i < nx; i++) {
      const u = (i + .5 - nx / 2) * width / nx;
      const x = open ? settings.x + c * u - s * v : u;
      const y = open ? settings.y + s * u + c * v : v;
      if (lit(mask, shape, x, y, hit)) samples[n++] = x * x + y * y;
    }
  }
  if (!n) return { reach, lux: null };
  // Illuminance decreases monotonically with radius.
  const r2 = samples.subarray(0, n).sort();
  const lx = i => lightAt(mask.height, r2[i], intensity(settings));
  return { ...area, lux: (lx((n - 1) >> 1) + lx(n >> 1)) / 2 };
}

export function scaleOutline(outline, k) {
  return outline.radius ? { radius: outline.radius * k } :
    { vertices: outline.vertices.map(({x, y}) => ({ x: x * k, y: y * k })) };
}

// Keep material thickness, emitter dimensions and angles in physical units.
export function scaleLimits(shape, settings, insert) {
  const { height, targetWidth, x, y, floorX, floorY } = settings;
  const offset = Math.max(Math.abs(x), Math.abs(y), insert ? Math.max(Math.abs(floorX), Math.abs(floorY)) : 0);
  return [
    Math.max(10 / shape.width, 5 / height, 5 / targetWidth),
    Math.min(1000 / shape.width, 1000 / height, 5000 / targetWidth, 5000 / offset,
      1500 / shape.maxR, 12000 / shape.perimeter),
  ];
}
