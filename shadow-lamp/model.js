import { innerShape, clamp } from './geometry.js?v=3';

// Cut the inner and outer surface along the same rays. The resulting
// openings are beveled toward the LED, even at a concave fold.
function sections(shape, inner, mask) {
  const stops = [0, mask.width];
  for (const e of shape.edges) stops.push(e.start);
  for (const e of inner.edges) stops.push(shape.hit(e.a.x, e.a.y, {}).s);
  const stride = shape.radius ? Math.max(1, Math.floor(mask.w / 200)) : 0;
  for (let x = 1; x < mask.w; x++) {
    if (stride && x % stride === 0) {
      stops.push(x * mask.pitch);
      continue;
    }
    for (let i = x; i < mask.cuts.length; i += mask.w) {
      if (mask.cuts[i] !== mask.cuts[i - 1]) {
        stops.push(x * mask.pitch);
        break;
      }
    }
  }
  stops.sort((a, b) => a - b);
  const unique = stops.filter((v, i) => i === 0 || v - stops[i - 1] > 0.0001);
  unique[unique.length - 1] = mask.width;
  const slices = [];
  for (let i = 0; i < unique.length - 1; i++) {
    const start = unique[i];
    const outer = shape.at(start);
    const k = inner.hit(outer.x, outer.y, {}).t;
    const col = clamp(Math.floor((start + unique[i + 1]) / (2 * mask.pitch)), 0, mask.w - 1);
    const breaks = [0];
    for (let row = 1; row < mask.rows; row++) {
      const p = row * mask.w + col;
      if (mask.cuts[p] !== mask.cuts[p - mask.w]) breaks.push(row);
    }
    breaks.push(mask.rows);
    const innerPoint = { x: k * outer.x, y: k * outer.y };
    slices.push({ outer, innerPoint, k, breaks, col });
  }
  return slices;
}

function vertex(slice, row, inside, mask) {
  const p = inside ? slice.innerPoint : slice.outer;
  const fraction = row / mask.rows;
  // The bottom rim lands on the floor on both sides.
  const z = row === mask.rows ? 0 : mask.height * (1 - fraction * (inside ? slice.k : 1));
  return [p.x, p.y, z];
}

function mesh(shape, mask, thickness, triangle) {
  const inner = innerShape(shape, thickness);
  const sides = sections(shape, inner, mask);
  // Split each shared vertical edge at every transition on either side.
  for (let i = 0; i < sides.length; i++) {
    const s = sides[i],
      prev = sides[(i + sides.length - 1) % sides.length];
    s.knots = [...new Set([...prev.breaks, ...s.breaks])].sort((a, b) => a - b);
    s.vertices = s.knots.map((r) => [vertex(s, r, false, mask), vertex(s, r, true, mask)]);
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  for (let i = 0; i < sides.length; i++) {
    const left = sides[i],
      right = sides[(i + 1) % sides.length];
    const previous = sides[(i + sides.length - 1) % sides.length];
    for (let j = 0; j < left.knots.length - 1; j++) {
      const row = left.knots[j];
      const before = mask.cuts[row * mask.w + previous.col];
      const after = mask.cuts[row * mask.w + left.col];
      if (before === after) continue;
      const [a, b] = left.vertices[j],
        [c, d] = left.vertices[j + 1];
      if (after) quad(a, c, d, b);
      else quad(a, b, d, c);
    }
    let l = 0,
      r = 0;
    for (let n = 0; n < left.breaks.length - 1; n++) {
      const stop = left.breaks[n + 1];
      const solid = n % 2 === 0;
      if (solid) quad(left.vertices[l][0], right.vertices[r][0], right.vertices[r][1], left.vertices[l][1]);
      while (left.knots[l] < stop || right.knots[r] < stop) {
        const advanceLeft =
          right.knots[r] === stop || (left.knots[l] < stop && left.knots[l + 1] <= right.knots[r + 1]);
        if (solid) {
          const a = left.vertices[l],
            b = right.vertices[r];
          const next = advanceLeft ? left.vertices[l + 1] : right.vertices[r + 1];
          triangle(a[0], next[0], b[0]);
          triangle(a[1], b[1], next[1]);
        }
        if (advanceLeft) l++;
        else r++;
      }
      if (solid) quad(left.vertices[l][0], left.vertices[l][1], right.vertices[r][1], right.vertices[r][0]);
    }
  }
}

export function stl(shape, mask, thickness) {
  const header = new ArrayBuffer(84);
  new Uint8Array(header).set(new TextEncoder().encode('Shadow Lamp | millimetres | diegozc.com'));
  const parts = [header];
  let count = 0,
    view,
    offset;
  function writeTriangle(a, b, c) {
    if (count >= 1400000)
      throw Error('Too many small cuts for this mesh. Simplify the image or reduce the shade size.');
    if (count % 8192 === 0) {
      view = new DataView(new ArrayBuffer(8192 * 50));
      parts.push(view.buffer);
      offset = 0;
    }
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const size = Math.hypot(nx, ny, nz);
    if (!size)
      throw Error('A corner is too narrow to print. Move it slightly or reduce the wall thickness.');
    for (const v of [[nx / size, ny / size, nz / size], a, b, c]) {
      for (const value of v) {
        view.setFloat32(offset, value, true);
        offset += 4;
      }
    }
    offset += 2;
    count++;
  }
  mesh(shape, mask, thickness, writeTriangle);
  new DataView(header).setUint32(80, count, true);
  parts[parts.length - 1] = view.buffer.slice(0, offset);
  return new Blob(parts, { type: 'model/stl' });
}
