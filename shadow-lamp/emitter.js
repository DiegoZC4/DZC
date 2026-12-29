// Finite source in the horizontal plane of the rim. Sample the actual printed
// mask, not the desired bitmap. The height cancels when selecting a mask row.
// The samples in each pair are opposite so the light stays exactly centred.
export function samples(width, round, count) {
  if (!width) return [[0, 0]];
  const points = [];
  const n = count / 2;
  for (let i = 0; i < n; ++i) {
    const u = (i + .5) / n, v = ((i + .5) * .6180339887498949) % 1;
    const angle = v * Math.PI, radius = width * .5 * Math.sqrt(u);
    const x = round ? radius * Math.cos(angle) : width * .5 * u;
    const y = round ? radius * Math.sin(angle) : width * (v - .5);
    points.push([x, y], [-x, -y]);
  }
  return points;
}

// Every point on the LED must still see each wall from the inside. This also
// works for a concave star with a small kernel, or a light dragged off-centre.
export function maxWidth(shape, round) {
  if (shape.radius) return 2 * shape.radius / (round ? 1 : Math.SQRT2);
  return Math.min(...shape.edges.map(e => 2 * e.area /
    (round ? e.size : Math.abs(e.d.x) + Math.abs(e.d.y))));
}

export function spread(shape, x, y, width) {
  const { t } = shape.hit(x, y, {});
  return t > 0 && t < 1 ? width * (1 / t - 1) : 0;
}

// An integral image lets us skip extra rays only when the entire footprint
// of the LED falls on a uniform part of the transparency.
const tables = new WeakMap();
function sums(mask) {
  if (tables.has(mask)) return tables.get(mask);
  const { w, rows, cuts, red } = mask, stride = w + 1;
  const clear = new Uint32Array(stride * (rows + 1));
  const tint = red && new Uint32Array(clear.length);
  for (let row = 0, k = 0; row < rows; row++) {
    let a = 0, b = 0;
    for (let col = 0, j = (row + 1) * stride + 1; col < w; ++col, ++j, ++k) {
      a += cuts[k];
      clear[j] = a + clear[j - stride];
      if (tint) {
        b += red[k] & cuts[k];
        tint[j] = b + tint[j - stride];
      }
    }
  }
  const result = { clear, tint };
  tables.set(mask, result);
  return result;
}

function sum(table, l, r, top, bottom) {
  return table[bottom + r] - table[bottom + l] - table[top + r] + table[top + l];
}

// Result is white + red coverage (open), and the fraction filtered red (red).
// Distances are millimetres on the table, with the origin below the LED.
export function makeTracer(shape, mask, width, round, count = 32, blocked = null) {
  const { w, rows, cuts, red, pitch } = mask, { edges, radius } = shape;
  const { clear, tint } = width ? sums(mask) : {};
  const positions = samples(width, round, count);
  const reach = width * .5 * (round ? 1 : Math.SQRT2);
  const hit = {}, result = { open: 0, red: 0, lost: 0 };
  const shadow = { open: 0, red: 0, lost: 1 };
  const dark = { open: 0, red: 0 }, white = { open: 1, red: 0 }, ruby = { open: 1, red: 1 };
  return function trace(x, y) {
    shape.hit(x, y, hit);
    const t = hit.t, s = hit.s;
    if (!(t > 0 && t < 1)) return dark;
    if (!width) {
      const idx = Math.floor(t * rows) * w + Math.min(w - 1, Math.max(0, Math.floor(s / pitch)));
      if (!cuts[idx]) return dark;
      if (blocked && blocked(x,y,0,0,0)) return shadow;
      return red?.[idx] ? ruby : white;
    }
    // At Q = S + t(P-S), varying the emitter S changes both wall position
    // and height. Bound both before deciding whether supersampling is needed.
    // Expanding the supports by the die radius is conservative for all
    // source samples. Away from a support, keep the integral-image fast path.
    const maybe = blocked && blocked(x,y,0,0,reach);
    const e = hit.edge;
    const normalDist = radius ? radius / t : e.area / (e.size * t);
    const dt = normalDist > reach ? reach * (1 - t) / (normalDist - reach) : 1;
    const along = radius ? 0 : Math.abs(x * e.d.x + y * e.d.y) / e.size;
    const ds = radius ? radius * Math.asin(Math.min(1, reach * (1 - t + dt) / radius))
      : reach * (1 - t + dt) + along * dt;
    if (normalDist > reach && s - ds >= (radius ? 0 : e.start) &&
      s + ds < (radius ? shape.perimeter : e.start + e.size)) {
      const l = Math.floor((s - ds) / pitch), r = Math.min(w, Math.floor((s + ds) / pitch) + 1);
      const a = Math.max(0, Math.floor((t - dt) * rows)), b = Math.min(rows, Math.floor((t + dt) * rows) + 1);
      const top = a * (w + 1), bottom = b * (w + 1);
      const lit = sum(clear, l, r, top, bottom);
      if (!lit) return dark;
      if (!maybe && lit === (r - l) * (b - a)) {
        const color = tint && sum(tint, l, r, top, bottom);
        if (!color) return white;
        if (color === lit) return ruby;
      }
    }
    let open = 0, colored = 0, lost = 0;
    for (let j = 0; j < count; j++) {
      const sx = positions[j][0], sy = positions[j][1], dx = x - sx, dy = y - sy;
      let v, arc;
      if (radius) {
        const a = dx * dx + dy * dy, b = sx * dx + sy * dy;
        v = (Math.sqrt(b * b + a * (radius * radius - sx * sx - sy * sy)) - b) / a;
        const theta = Math.atan2(sy + v * dy, sx + v * dx) + Math.PI / 2;
        arc = radius * (theta < 0 ? theta + Math.PI * 2 : theta);
      } else {
        // An off-axis ray can land across the seam or on a different wall.
        let edge = e;
        for (let n = 0; n <= edges.length; n++) {
          const ax = edge.a.x - sx, ay = edge.a.y - sy;
          const det = dx * edge.d.y - dy * edge.d.x;
          const u = (ax * dy - ay * dx) / det;
          if (det > 0 && u >= 0 && u < 1) {
            v = (ax * edge.d.y - ay * edge.d.x) / det;
            arc = edge.start + u * edge.size;
            break;
          }
          edge = edges[n];
        }
      }
      if (!(v >= 0 && v < 1)) continue;
      const idx = Math.floor(v * rows) * w + Math.min(w - 1, Math.floor(arc / pitch));
      if (maybe && cuts[idx] && blocked(x,y,sx,sy,0)) { lost++; continue; }
      open += cuts[idx];
      if (red) colored += cuts[idx] & red[idx];
    }
    result.lost = lost / count;
    result.open = open / count;
    result.red = colored / count;
    return result;
  };
}
