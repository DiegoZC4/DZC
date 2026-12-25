export const TAU = 2 * Math.PI;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const cross = (a, b) => a.x * b.y - a.y * b.x;
const delta = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });
const length = (p) => Math.hypot(p.x, p.y);
const angle = (p) => Math.atan2(p.y, p.x);
const relative = (theta, start) => (theta - start + TAU) % TAU;

export function preset(kind, width) {
  if (kind === 'circle') return { radius: width / 2 };
  const n = { square: 4, hexagon: 6, star: 10 }[kind];
  const start = { square: (-3 * Math.PI) / 4, hexagon: (-2 * Math.PI) / 3, star: -Math.PI / 2 }[kind];
  const vertices = Array.from({ length: n }, (_, i) => {
    const r = kind === 'star' && i % 2 === 0 ? 0.56 : 1;
    const a = start + (i * TAU) / n;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  });
  return resize({ vertices }, width);
}

export function resize(outline, width) {
  if (outline.radius) return { radius: width / 2 };
  const xs = outline.vertices.map((p) => p.x);
  const span = Math.max(...xs) - Math.min(...xs);
  if (!span) return outline;
  const factor = width / span;
  return { vertices: outline.vertices.map((p) => ({ x: p.x * factor, y: p.y * factor })) };
}

// Every edge must sweep a strictly positive angle about the LED, in the
// same direction. Exactly one turn excludes self-crossing, multi-turn paths.
export function validate(vertices) {
  if (!Array.isArray(vertices) || vertices.length < 3) throw Error('Use at least three corners.');
  if (vertices.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    throw Error('Enter two finite coordinates for each corner.');
  let direction = 0,
    turn = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i],
      b = vertices[(i + 1) % vertices.length];
    const area = cross(a, b);
    if (length(delta(a, b)) < 0.001) throw Error('Two corners coincide. Move them apart.');
    if (Math.abs(area) < 1e-9 * length(a) * length(b) || !area)
      throw Error('Edge ' + (i + 1) + ' lines up with the light. Move a corner off that ray.');
    direction ||= Math.sign(area);
    if (Math.sign(area) !== direction)
      throw Error(
        'A ray crosses more than one wall or misses the shade. Keep the light inside and the corners in angular order.',
      );
    turn += Math.atan2(area, a.x * b.x + a.y * b.y);
  }
  if (Math.abs(Math.abs(turn) - TAU) > 1e-6)
    throw Error('The outline winds around the light more than once. Trace it in one turn.');
  return direction;
}

function findInterval(starts, value) {
  let lo = 0,
    hi = starts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (starts[mid] <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function makeShape(outline) {
  if (outline.radius) {
    const r = outline.radius,
      start = -Math.PI / 2;
    return {
      radius: r,
      maxR: r,
      width: 2 * r,
      depth: 2 * r,
      perimeter: TAU * r,
      edges: [],
      at(s) {
        return { x: r * Math.cos(start + s / r), y: r * Math.sin(start + s / r) };
      },
      hit(x, y, out) {
        out.s = r * relative(Math.atan2(y, x), start);
        out.t = r / Math.sqrt(x * x + y * y);
        return out;
      },
    };
  }
  const direction = validate(outline.vertices);
  const points = outline.vertices.slice();
  if (direction < 0) points.push(...points.splice(1).reverse());
  let perimeter = 0;
  const startAngle = angle(points[0]);
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    const d = delta(a, b),
      size = length(d);
    const edge = {
      a,
      b,
      d,
      size,
      start: perimeter,
      area: cross(a, b),
      normal: { x: -d.y / size, y: d.x / size },
    };
    perimeter += size;
    return edge;
  });
  const angles = points.map((p) => relative(angle(p), startAngle));
  const distances = edges.map((e) => e.start);
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  return {
    edges,
    points,
    perimeter,
    maxR: Math.max(...points.map(length)),
    width: Math.max(...xs) - Math.min(...xs),
    depth: Math.max(...ys) - Math.min(...ys),
    at(s) {
      const e = edges[findInterval(distances, s)];
      const u = (s - e.start) / e.size;
      return { x: e.a.x + u * e.d.x, y: e.a.y + u * e.d.y };
    },
    hit(x, y, out) {
      const e = edges[findInterval(angles, relative(Math.atan2(y, x), startAngle))];
      const den = x * e.d.y - y * e.d.x;
      out.edge = e;
      out.t = e.area / den;
      out.s = e.start + e.size * clamp((e.a.x * y - e.a.y * x) / den, 0, 1);
      return out;
    },
  };
}

// Offset the polygon by the specified normal thickness. Mitered corners
// follow their own rays, which need not coincide with the outer corners.
export function innerShape(shape, thickness) {
  const problem =
    'This wall is too thick for the outline. Reduce wall thickness or widen the narrow corners.';
  if (shape.radius) {
    if (shape.radius <= thickness) throw Error(problem);
    return makeShape({ radius: shape.radius - thickness });
  }
  const vertices = shape.edges.map((e, i, list) => {
    const a = list[(i + list.length - 1) % list.length].normal;
    const b = e.normal;
    const scale = thickness / (1 + a.x * b.x + a.y * b.y);
    return { x: e.a.x + (a.x + b.x) * scale, y: e.a.y + (a.y + b.y) * scale };
  });
  try {
    if (validate(vertices) !== 1) throw Error(problem);
    const inner = makeShape({ vertices });
    for (let i = 0; i < inner.edges.length; i++) {
      const v = inner.edges[i].d,
        u = shape.edges[i].d;
      if (u.x * v.x + u.y * v.y <= 0) throw Error(problem);
    }
    return inner;
  } catch {
    throw Error(problem);
  }
}

// Work in exterior strip coordinates, left to right around the shade,
// starting at the first corner. The top row is at the light's height.
export function makeMask(shape, image, settings, draft = false) {
  const { height, targetWidth, x, y, threshold, invert, rotation } = settings;
  const precision = settings.film ? (draft ? 0.24 : 1 / 12) : 0.16;
  const w = Math.min(settings.film ? 9600 : 6500, Math.max(64, Math.ceil(shape.perimeter / precision)));
  const limit = settings.film ? 7400000 : 3200000;
  const rows = Math.min(3000, Math.ceil(height / precision), Math.max(32, Math.floor(limit / w)));
  const pitch = shape.perimeter / w;
  const cuts = new Uint8Array(w * rows);
  const red = settings.red && image.filters ? new Uint8Array(cuts.length) : null;
  const cos = Math.cos((rotation * Math.PI) / 180),
    sin = Math.sin((rotation * Math.PI) / 180);
  const pixelsPerMM = image.width / targetWidth;
  const offsetX = image.width / 2 - (cos * x + sin * y) * pixelsPerMM;
  const offsetY = image.height / 2 - (sin * x - cos * y) * pixelsPerMM;
  const rim = settings.film ? (settings.raised ? 0 : 1) : Math.max(1, Math.ceil((1.2 * rows) / height));
  const cutoff = Math.round((threshold * 255) / 100);
  const project = new Float64Array(rows);
  for (let row = 0; row < rows; row++) project[row] = (pixelsPerMM * rows) / (row + 0.5);
  for (let col = 0; col < w; col++) {
    const wall = shape.at((col + 0.5) * pitch);
    const dx = cos * wall.x + sin * wall.y;
    const dy = sin * wall.x - cos * wall.y;
    for (let row = rim; row < rows - rim; row++) {
      const ix = Math.floor(dx * project[row] + offsetX);
      const iy = Math.floor(dy * project[row] + offsetY);
      if (ix < 0 || ix >= image.width || iy < 0 || iy >= image.height) {
        if (settings.raised && settings.film) cuts[row * w + col] = 1;
        continue;
      }
      const i = ix + iy * image.width;
      if (image.alpha[i] >= 128 && (invert ? image.luma[i] >= cutoff : image.luma[i] < cutoff)) {
        cuts[row * w + col] = 1;
        if (red) red[row * w + col] = image.filters[i];
      }
    }
  }
  const bridges = settings.film ? 0 : attachIslands(cuts, w, rows, pitch);
  if (!draft || !settings.film) removePointContacts(cuts, w, rows);
  const count = cuts.reduce((sum, bit) => sum + bit, 0);
  return { w, rows, cuts, pitch, count, bridges, height, width: shape.perimeter,
    white: settings.white, film: settings.film, red };
}

// Label solid components in the flat strip. For each floating piece, take
// a short downward path to a lower piece. These links must reach the base.
function attachIslands(cuts, w, h, pitch) {
  const seen = new Uint8Array(cuts.length);
  const queue = new Int32Array(cuts.length);
  const span = Math.max(1, Math.ceil(0.85 / pitch));
  let bridges = 0;
  function visit(i, tail) {
    if (cuts[i] || seen[i]) return tail;
    queue[tail] = i;
    seen[i] = 1;
    return tail + 1;
  }
  for (let first = cuts.length - 1; first >= 0; first--) {
    if (cuts[first] || seen[first]) continue;
    let tail = visit(first, 0);
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      if (i % w) tail = visit(i - 1, tail);
      if (i % w < w - 1) tail = visit(i + 1, tail);
      if (i >= w) tail = visit(i - w, tail);
      if (i + w < cuts.length) tail = visit(i + w, tail);
    }
    if (first >= cuts.length - w) continue;
    const bottom = Math.floor(first / w);
    let mid = first % w,
      left = mid;
    while (left > 0 && !cuts[bottom * w + left - 1]) left--;
    mid = Math.round((left + mid) / 2);
    const start = clamp(mid - Math.floor(span / 2), 0, w - span);
    for (let row = bottom + 1; row < h; row++) {
      const linked = !cuts[row * w + mid];
      for (let col = start; col < start + span; col++) {
        const idx = row * w + col;
        if (cuts[idx]) {
          cuts[idx] = 0;
          seen[idx] = 1;
        }
      }
      if (linked) break;
    }
    bridges++;
  }
  return bridges;
}

// Two diagonally touching pixels otherwise give an STL edge four neighbours.
// Only add material, and recheck adjacent cells after each repair.
function removePointContacts(cuts, w, h) {
  const pending = [];
  function check(i) {
    const right = i % w === w - 1 ? i - w + 1 : i + 1;
    if (cuts[i] === cuts[right] || cuts[i] !== cuts[right + w] || cuts[right] !== cuts[i + w]) return;
    const fill = cuts[i] ? i : right;
    cuts[fill] = 0;
    const prev = fill % w ? fill - 1 : fill + w - 1;
    if (fill >= w) pending.push(fill - w, prev - w);
    if (fill + w < cuts.length) pending.push(fill, prev);
  }
  for (let i = 0; i < cuts.length - w; i++) check(i);
  while (pending.length) check(pending.pop());
}

export function lit(mask, shape, x, y, hit) {
  shape.hit(x, y, hit);
  if (!(hit.t >= 0 && hit.t < 1)) return false;
  const col = clamp(Math.floor(hit.s / mask.pitch), 0, mask.w - 1);
  const index = Math.floor(hit.t * mask.rows) * mask.w + col;
  hit.red = mask.red && mask.red[index];
  return mask.cuts[index] === 1;
}
