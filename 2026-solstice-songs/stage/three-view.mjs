// Three.js r170, vendored locally. All scene coordinates and dimensions are feet.
import * as T from './vendor/three/three.module.min.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import { DECK, riserPanels } from './model.mjs';

const HALF_PI = Math.PI / 2;
const RAD = Math.PI / 180;
// The apron width and drop are schematic, not additional venue measurements.
const GROUND = -0.75;
const APRON = [[-15, 12], [-15, 21], [15, 21], [15, 12]];
const TIER_TOP = 16 / 12;
const AUDIENCE = new T.Vector3(0.16, 0.80, 1).normalize();
const INK = 0x252d30, RUBBER = 0x353c40, STEEL = 0xa3b5b9, IVORY = 0xf2ede0;
const WOOD = 0xa8794b, BRASS = 0xd5ad61, TUNIC = 0x81a099;
const V = (x, y, z) => new T.Vector3(x, y, z);
const tint = (color, toward, amount) => new T.Color(color).lerp(new T.Color(toward), amount);
const size = (n, fallback) => Math.max(0.01, Number.isFinite(n) ? n : fallback);
const DIMENSIONS = {
  risers: [16, 5, TIER_TOP], row: [11, 1.8, 5.5], drums: [6.4, 5, 4.6],
  bass: [3.5, 2.2, 4.4], guitar: [3.5, 2.2, 4], keys: [4.4, 2, 3.3],
  vocal: [2.3, 2, 5.6], mic: [1.8, 1.8, 5.1], wedge: [2.3, 1.6, 1.15],
};

const unitBox = new T.BoxGeometry();
const unitCylinder = new T.CylinderGeometry(0.5, 0.5, 1, 24);
const unitBall = new T.SphereGeometry(0.5, 20, 12);
const yAxis = V(0, 1, 0);

function prism(points, height) {
  const path = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
  return new T.ExtrudeGeometry(path, { depth: height, bevelEnabled: false }).rotateX(-HALF_PI);
}

// Bake the small hardware, keys and drum shells into one draw call per object.
class Solids {
  parts = [];

  add(source, color, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, rotation) {
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.deleteAttribute('uv');
    g.scale(w, h, d);
    if (rotation) g.applyQuaternion(rotation);
    g.translate(x, y, z);
    const c = new T.Color(color);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    this.parts.push(g);
  }

  box(x, y, z, w, h, d, color) { this.add(unitBox, color, x, y, z, w, h, d); }
  ball(x, y, z, w, h, d, color) { this.add(unitBall, color, x, y, z, w, h, d); }
  disk(x, y, z, diameter, height, color) {
    this.add(unitCylinder, color, x, y, z, diameter, height, diameter);
  }

  bar(a, b, radius, color) {
    const start = V(...a), end = V(...b), axis = end.clone().sub(start);
    const h = axis.length();
    if (h < 0.00001) return;
    const q = new T.Quaternion().setFromUnitVectors(yAxis, axis.divideScalar(h));
    const mid = start.lerp(end, 0.5);
    this.add(unitCylinder, color, mid.x, mid.y, mid.z, radius * 2, h, radius * 2, q);
  }

  finish() {
    const g = mergeGeometries(this.parts);
    this.parts.length = 0;
    return g;
  }
}

function tripod(b, x, z, spread, height) {
  b.bar([x, 0.07, z], [x, height, z], 0.036, STEEL);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const fx = x + Math.sin(a) * spread, fz = z + Math.cos(a) * spread;
    b.bar([x, Math.min(0.33, height), z], [fx, 0.045, fz], 0.033, STEEL);
    b.ball(fx, 0.045, fz, 0.12, 0.085, 0.12, RUBBER);
  }
}

function microphone(b, height, color, vocal) {
  const x = 0.18, z = -0.12;
  const joint = [x, height * 0.80, z], tip = [-0.49, height - 0.13, 0.32];
  if (vocal) {
    b.disk(x, 0.07, z, 1.18, 0.14, RUBBER);
    b.disk(x, 0.15, z, 0.81, 0.04, color);
    b.bar([x, 0.17, z], joint, 0.046, STEEL);
  } else tripod(b, x, z, 0.72, joint[1]);
  b.bar([x, 0.18, z], [x, height * 0.49, z], 0.065, color);
  b.disk(x, height * 0.49, z, 0.12, 0.17, INK);
  b.disk(x, joint[1], z, 0.16, 0.14, color);
  b.bar([x + 0.17, joint[1] - 0.17, z - 0.10], tip, 0.042, INK);
  b.bar([tip[0] + 0.17, tip[1] - 0.10, tip[2] + 0.07], tip, 0.085, color);
  if (vocal) b.ball(...tip, 0.26, 0.26, 0.26, STEEL);
  else b.bar(tip, [tip[0] - 0.26, tip[1] + 0.13, tip[2] + 0.10], 0.068, INK);
}

function standingZone(b, w, d, h, color) {
  const top = Math.max(0.018, h);
  b.box(0, top / 2, 0, w, top, d, tint(color, IVORY, 0.32));
  for (const side of [-1, 1]) {
    for (let x = -w / 2 + 0.08; x < w / 2 - 0.08; x += 0.70) {
      const length = Math.min(0.43, w / 2 - 0.08 - x);
      b.box(x + length / 2, top + 0.003, side * d * 0.42, length, 0.006, 0.035, color);
    }
  }
}

function keyboard(b, color) {
  for (const z of [-0.52, 0.52]) {
    b.bar([-1.56, 0.10, z], [1.34, 2.92, z], 0.065, INK);
    b.bar([1.56, 0.10, z], [-1.34, 2.92, z], 0.065, RUBBER);
  }
  for (const x of [-1.56, 1.56]) b.bar([x, 0.08, -0.86], [x, 0.08, 0.86], 0.08, INK);
  b.box(0, 3.00, 0, 4.4, 0.26, 1.73, INK);
  for (const x of [-2.11, 2.11]) b.box(x, 3.12, 0, 0.18, 0.28, 1.73, color);
  b.box(0, 3.16, -0.46, 4.0, 0.10, 0.63, color);
  b.box(-0.32, 3.22, -0.49, 0.62, 0.022, 0.22, 0x9fcac6);
  for (let i = 0; i < 4; i++) b.disk(0.52 + i * 0.21, 3.24, -0.48, 0.10, 0.08, INK);
  const pitch = 3.98 / 29;
  for (let k = 0; k < 29; k++) {
    const x = (k - 14) * pitch;
    b.box(x, 3.155, 0.35, pitch * 0.95, 0.10, 0.95, IVORY);
    if (k < 28 && k % 7 !== 2 && k % 7 !== 6) {
      b.box(x + pitch / 2, 3.235, 0.15, pitch * 0.55, 0.13, 0.57, INK);
    }
  }
}

function drumKit(b, color) {
  function shell(x, y, z, r, h, head) {
    b.disk(x, y, z, 2 * r, h, color);
    for (const sign of [-1, 1]) b.disk(x, y + sign * h / 2, z, 2 * r + 0.045, 0.065, STEEL);
    b.disk(x, y + h / 2 + 0.034, z, 2 * r - 0.045, 0.014, head);
  }
  const alongZ = (x, y, a, c, r, shade) => b.bar([x, y, a], [x, y, c], r, shade);
  alongZ(0, 1.03, 0.12, 1.57, 0.99, color);
  for (const z of [0.10, 1.58]) alongZ(0, 1.03, z - 0.055, z + 0.055, 1.025, STEEL);
  alongZ(0, 1.03, 1.635, 1.65, 0.95, IVORY);
  alongZ(0.44, 0.73, 1.65, 1.66, 0.18, INK);
  for (const sign of [-1, 1]) {
    b.bar([sign * 0.78, 0.67, 1.1], [sign * 1.13, 0.05, 1.43], 0.045, STEEL);
  }
  shell(-0.54, 2.26, 0.46, 0.47, 0.56, IVORY);
  shell(0.53, 2.30, 0.43, 0.52, 0.69, IVORY);
  shell(1.45, 1.63, -0.43, 0.71, 1.08, IVORY);
  for (const dx of [-0.5, 0.5]) b.bar([1.45 + dx, 1.46, -0.37], [1.45 + dx * 1.2, 0.03, -0.32], 0.04, STEEL);
  tripod(b, -1.11, -0.52, 0.51, 1.56);
  shell(-1.11, 1.82, -0.52, 0.56, 0.36, 0xdadacb);
  function cymbal(x, z, h, r, paired = false) {
    tripod(b, x, z, 0.61, h);
    b.ball(x, h - 0.10, z, 2 * r, 0.095, 2 * r, BRASS);
    b.ball(x, h - 0.07, z, 0.41, 0.19, 0.41, 0xe5c88e);
    b.disk(x, h + 0.035, z, 0.095, 0.10, RUBBER);
    if (paired) b.ball(x, h - 0.21, z, 2 * r, 0.08, 2 * r, BRASS);
  }
  cymbal(-2.11, 0.51, 4.21, 0.90);
  cymbal(2.13, 0.21, 4.50, 0.98);
  cymbal(-1.84, -0.97, 2.96, 0.59, true);
  tripod(b, 0.12, -1.62, 0.48, 1.61);
  b.disk(0.12, 1.69, -1.62, 1.05, 0.22, INK);
}

function guitarStation(b, bass, color) {
  // Two different silhouettes: an acoustic waist and an offset electric double cutaway.
  const outline = new T.Shape();
  outline.moveTo(0, 0);
  outline.bezierCurveTo(-0.65, 0, -0.83, 0.43, -0.57, 0.81);
  if (bass) {
    outline.bezierCurveTo(-0.36, 1.10, -0.58, 1.35, -0.35, 1.65);
    outline.bezierCurveTo(-0.25, 1.76, -0.42, 1.23, -0.07, 1.28);
    outline.bezierCurveTo(0.29, 1.38, 0.30, 1.06, 0.46, 1.40);
    outline.bezierCurveTo(0.67, 1.38, 0.47, 0.98, 0.54, 0.78);
  } else {
    outline.bezierCurveTo(-0.24, 1.13, -0.66, 1.22, -0.46, 1.54);
    outline.bezierCurveTo(-0.27, 1.82, 0.27, 1.82, 0.46, 1.54);
    outline.bezierCurveTo(0.66, 1.22, 0.24, 1.13, 0.57, 0.81);
  }
  outline.bezierCurveTo(0.83, 0.43, 0.65, 0, 0, 0);
  const x = 0, y = 0.18, z = -0.08, depth = bass ? 0.15 : 0.28, front = z + depth + 0.025;
  const body = new T.ExtrudeGeometry(outline, {
    depth, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 2, curveSegments: 10,
  });
  b.add(body, color, x, y, z);
  const neckTop = bass ? 3.95 : 3.54;
  b.box(x, (neckTop + 1.46) / 2, front, 0.18, neckTop - 1.46, 0.105, 0x534539);
  b.box(x + (bass ? 0.045 : 0), neckTop + 0.18, front, bass ? 0.26 : 0.31, 0.39, 0.12, WOOD);
  if (bass) {
    for (const yy of [0.90, 1.18]) b.box(x, yy, front + 0.02, 0.37, 0.105, 0.06, INK);
  } else {
    b.bar([x, 1.31, front - 0.015], [x, 1.31, front + 0.01], 0.226, IVORY);
    b.bar([x, 1.31, front + 0.01], [x, 1.31, front + 0.019], 0.187, INK);
  }
  b.box(x, 0.63, front + 0.035, 0.45, 0.10, 0.075, bass ? STEEL : INK);
  for (let i = 0; i < (bass ? 4 : 6); i++) {
    const xx = x + (i / (bass ? 3 : 5) - 0.5) * 0.132;
    b.bar([xx, 0.64, front + 0.073], [xx, neckTop + 0.19, front + 0.073], 0.006, STEEL);
    const side = bass || i % 2 ? 1 : -1;
    b.ball(x + side * 0.185, neckTop + 0.05 + (bass ? i : Math.floor(i / 2)) * 0.088,
      front, 0.11, 0.062, 0.061, STEEL);
  }
  tripod(b, x, -0.31, 0.52, 1.40);
  for (const xx of [-0.37, 0.37]) b.bar([0, 0.51, -0.29], [xx, 0.33, front + 0.05], 0.045, RUBBER);
}

function monitor(b, color) {
  // The sloped grille faces the musicians (upstage, local -Z).
  const side = new T.Shape([[-0.80, 0], [0.80, 0], [0.80, 1.15], [0.55, 1.15], [-0.80, 0.30]]
    .map(([z, y]) => new T.Vector2(-z, y)));
  const shell = new T.ExtrudeGeometry(side, { depth: 2.3, bevelEnabled: false });
  b.add(shell.rotateY(HALF_PI), color, -1.15, 0, 0);
  const slope = (1.15 - 0.30) / 1.35, angle = -Math.atan(slope);
  const rotation = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), angle);
  b.add(unitBox, INK, 0, 0.738, -0.125, 2.13, 0.035, 1.49, rotation);
  for (const [x, r] of [[-0.34, 0.48], [0.65, 0.20]]) {
    b.add(unitCylinder, RUBBER, x, 0.76, -0.14, 2 * r, 0.043, 2 * r, rotation);
    b.add(unitBall, 0x566064, x, 0.78, -0.15, r * 0.78, 0.11, r * 0.78, rotation);
  }
}

function riserGeometry(b, panels, color) {
  for (const { points, h } of panels) {
    const lip = Math.min(0.095, h / 3);
    b.add(prism(points, h - lip), tint(color, INK, 0.62));
    b.add(prism(points, lip), tint(color, STEEL, 0.32), 0, h - lip, 0);
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i], [xx, zz] = points[(i + 1) % points.length];
      b.bar([x, h, z], [xx, h, zz], Math.min(0.014, lip / 3), tint(color, IVORY, 0.38));
    }
  }
}

function modelGeometry(item, panels) {
  const { kind, w, d, h, color } = item;
  const b = new Solids();
  let [nw, nd, nh] = DIMENSIONS[kind] || [1, 1, 1];
  switch (kind) {
    case 'risers': riserGeometry(b, panels, color); break;
    case 'row': standingZone(b, w, d, h, color); break;
    case 'vocal': case 'mic': microphone(b, nh, color, kind === 'vocal'); break;
    case 'keys': keyboard(b, color); break;
    case 'drums': drumKit(b, color); break;
    case 'bass': case 'guitar': guitarStation(b, kind === 'bass', color); nw = 1.65; nd = 1.75; break;
    case 'wedge': monitor(b, color); break;
    default: b.box(0, 0.5, 0, 1, 1, 1, color);
  }
  const g = b.finish();
  if (kind !== 'risers' && kind !== 'row') g.scale(w / nw, Math.max(0.012, h) / nh, d / nd);
  return g;
}

function inside(x, z, points) {
  let result = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = points[j], [c, d] = points[i], dx = c - a, dz = d - b;
    if (Math.abs((x - a) * dz - (z - b) * dx) < 1e-7 &&
        (x - a) * (x - c) + (z - b) * (z - d) <= 1e-8) return true;
    if ((b > z) !== (d > z) && x < a + dx * (z - b) / dz) result = !result;
  }
  return result;
}
const floorAt = (x, z) => inside(x, z, DECK) ? 0 : GROUND;

function lines(parent, vertices, material, dashed = false) {
  const g = new T.BufferGeometry().setFromPoints(vertices);
  const line = new T.LineSegments(g, material);
  if (dashed) line.computeLineDistances();
  parent.add(line);
}

function stageScenery(scene) {
  const group = new T.Group();
  scene.add(group);
  const surface = color => new T.MeshStandardMaterial({ color, roughness: 0.95 });
  const stroke = (color, opacity) => new T.LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
  function add(g, mat, y) {
    const mesh = new T.Mesh(g, mat);
    mesh.position.y = y;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  add(new T.PlaneGeometry(1600, 1600).rotateX(-HALF_PI), surface(0xdfE5e1), GROUND - 0.025);
  const floorGrid = new T.GridHelper(120, 60, 0xb6c1bc, 0xb6c1bc);
  floorGrid.position.set(0, GROUND - 0.019, 10);
  floorGrid.material.transparent = true;
  floorGrid.material.opacity = 0.34;
  floorGrid.material.depthWrite = false;
  group.add(floorGrid);

  add(prism(DECK, -GROUND), [surface(0xbbc6ba), surface(0x66776e)], GROUND).castShadow = true;
  add(prism(APRON, 0.02), surface(0xd8d5c8), GROUND - 0.02);
  const minor = [], major = [];
  // Clip the foot grid to the measured polygon. The unmeasured apron gets hatching instead.
  for (const axis of [0, 1]) {
    const other = 1 - axis, values = DECK.map(p => p[axis]);
    for (let k = Math.ceil(Math.min(...values)); k < Math.max(...values); k++) {
      const hits = [];
      for (let i = 0; i < DECK.length; i++) {
        const a = DECK[i], b = DECK[(i + 1) % DECK.length];
        if ((a[axis] <= k) === (b[axis] <= k)) continue;
        const t = (k - a[axis]) / (b[axis] - a[axis]);
        const v = a[other] + t * (b[other] - a[other]);
        hits.push(axis === 0 ? V(k, 0.009, v) : V(v, 0.009, k));
      }
      if (hits.length === 2) (k % 5 ? minor : major).push(...hits);
    }
  }
  lines(group, minor, stroke(0x687c70, 0.32));
  lines(group, major, stroke(0x536c60, 0.52));
  const edges = (poly, y, closed) => poly.flatMap(([x, z], i) => {
    if (!closed && i === poly.length - 1) return [];
    const [xx, zz] = poly[(i + 1) % poly.length];
    return [V(x, y, z), V(xx, y, zz)];
  });
  lines(group, edges(DECK, 0.014, true), stroke(0x344d40, 0.95));
  const hatch = [];
  for (let k = -24; k < 15; k += 0.8) {
    const lo = Math.max(0, -15 - k), hi = Math.min(9, 15 - k);
    if (lo < hi) hatch.push(V(k + lo, GROUND + 0.005, 12 + lo), V(k + hi, GROUND + 0.005, 12 + hi));
  }
  lines(group, hatch, stroke(0xa29d87, 0.30));
  lines(group, edges(APRON, GROUND + 0.012, false), new T.LineDashedMaterial({
    color: 0x8e8979, dashSize: 0.30, gapSize: 0.17,
  }), true);
  return group;
}

function contactMaterial() {
  const n = 48, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const t = Math.max(0, 1 - ((2 * x + 1) / n - 1) ** 2 - ((2 * y + 1) / n - 1) ** 2);
    data.set([255, 255, 255, Math.round(255 * t * t)], 4 * (y * n + x));
  }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return new T.MeshBasicMaterial({ color: 0x273831, map, opacity: 0.24, transparent: true, depthWrite: false });
}

function selectionBrackets() {
  const group = new T.Group();
  const geometry = new T.BoxGeometry();
  for (const [index, color] of [0x26463e, 0xffeb8d].entries()) {
    const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({
      color, depthTest: false, depthWrite: false, toneMapped: false,
    }), 8);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10 + index;
    group.add(mesh);
  }
  return group;
}

function placeBrackets(group, record) {
  group.visible = !!record;
  if (!record) return;
  const { root, state: { w, d } } = record;
  group.position.copy(root.position);
  group.rotation.copy(root.rotation);
  const len = Math.min(0.9, Math.max(0.22, Math.min(w, d) * 0.33));
  for (const [layer, mesh] of group.children.entries()) {
    const thick = layer ? 0.066 : 0.15, length = len + (layer ? 0 : 0.07);
    let i = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (w / 2 + 0.12), z = sz * (d / 2 + 0.12);
      mesh.setMatrixAt(i++, new T.Matrix4().makeScale(length, 0.016, thick)
        .setPosition(x - sx * (len / 2 - 0.025), 0.035, z));
      mesh.setMatrixAt(i++, new T.Matrix4().makeScale(thick, 0.016, length)
        .setPosition(x, 0.035, z - sz * (len / 2 - 0.025)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function snapshot(item) {
  const [w, d, h] = DIMENSIONS[item.kind] || [1, 1, 1];
  return {
    id: item.id, kind: item.kind, color: item.color ?? TUNIC,
    w: size(item.w, w), d: size(item.d, d), h: Math.max(0, Number.isFinite(item.h) ? item.h : h),
    x: Number.isFinite(item.x) ? item.x : 0, z: Number.isFinite(item.z) ? item.z : 0,
    rot: Number.isFinite(item.rot) ? item.rot : 0,
  };
}

/**
 * Mount in a sized div. The caller owns items/selection, optional snapping, and fallback UI.
 * A move preview uses finished=false; release uses true. Optional cancel() rolls back a
 * preview; without it cancellation finishes at the start. onCamera receives a plain snapshot.
 */
export function createThreeView(host, { select, move, cancel, onCamera } = {}) {
  const doc = host.ownerDocument, win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '3D stage layout. The same items are editable in the plan and inspector.');
  canvas.textContent = '3D stage layout unavailable. Use the 2D plan.';
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', cursor: 'grab' });
  let renderer;
  try {
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!context) throw new Error('WebGL 2 context unavailable');
    renderer = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: false });
  } catch (cause) {
    throw new Error('The 3D stage view requires WebGL 2. Use the 2D plan on this device.', { cause });
  }
  host.append(canvas);
  const scene = new T.Scene();
  scene.background = new T.Color(0xeaf0ec);
  scene.fog = new T.Fog(scene.background, 68, 160);
  const camera = new T.PerspectiveCamera(36, 1, 0.10, 800);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.screenSpacePanning = false;
  controls.minDistance = 3;
  controls.maxDistance = 360;
  controls.minPolarAngle = 0.035;
  controls.maxPolarAngle = Math.PI * 0.442;
  controls.rotateSpeed = 0.72;
  const scenery = stageScenery(scene);
  scene.add(new T.HemisphereLight(0xfffcf2, 0xc1cfc9, 1.95));
  const sun = new T.DirectionalLight(0xfff4e1, 1.88);
  sun.position.set(-16, 34, 23);
  sun.target.position.set(0, 0, 9);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, bottom: -30, top: 30, near: 0.5, far: 95 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.018;
  sun.shadow.intensity = 0.68;
  sun.castShadow = true;
  scene.add(sun, sun.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.76, metalness: 0.08 });
  const pad = new T.PlaneGeometry(1, 1).rotateX(-HALF_PI);
  const contact = contactMaterial(), pickMat = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const brackets = selectionBrackets();
  brackets.visible = false;
  scene.add(brackets);
  const records = new Map(), pickTargets = [], pointers = new Set();
  const ray = new T.Raycaster(), ndc = new T.Vector2(), level = new T.Plane(yAxis);
  ray.layers.enable(1);
  let selection, drag = null, frame = 0, disposed = false, lost = false;
  let width = 0, height = 0, ratio = 0, fitted = true, fitting = false, firstItems = true;
  let cameraDirty = false;

  function invalidate(shadows = false) {
    if (shadows) renderer.shadowMap.needsUpdate = true;
    if (disposed || frame || lost || width < 1 || height < 1 || doc.hidden) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      if (disposed || lost || doc.hidden || !canvas.clientWidth || !canvas.clientHeight) return;
      renderer.render(scene, camera);
      if (cameraDirty) {
        cameraDirty = false;
        const { x, y, z } = camera.position, t = controls.target;
        onCamera?.({ position: { x, y, z }, target: { x: t.x, y: t.y, z: t.z }, distance: controls.getDistance() });
      }
    });
  }

  function cameraChanged() {
    if (!fitting) fitted = false;
    camera.updateMatrixWorld();
    scene.fog.near = controls.getDistance() + 28;
    scene.fog.far = scene.fog.near + 90;
    cameraDirty = true;
    invalidate();
  }
  controls.addEventListener('change', cameraChanged);

  function createRecord(state) {
    const panels = state.kind === 'risers' ? riserPanels(state.w, state.d).map(p => ({
      points: p.points, h: Math.max(0.012, p.h * state.h / TIER_TOP),
    })) : null;
    const root = new T.Group(), body = new T.Mesh(modelGeometry(state, panels), paint);
    body.castShadow = body.receiveShadow = true;
    root.add(body);
    body.userData.id = state.id;
    let hit = null;
    if (!panels) {
      // The floor footprint makes a slender stand easy to grab without an occluding hit box.
      hit = new T.Mesh(pad, pickMat);
      hit.scale.set(state.w, 1, state.d);
      hit.position.y = 0.022;
      hit.userData.id = state.id;
      hit.layers.set(1);
      root.add(hit);
      if (state.kind !== 'row') {
        const shade = new T.Mesh(pad, contact);
        shade.scale.set(state.w, 1, state.d);
        shade.position.y = 0.016;
        root.add(shade);
      }
    }
    scene.add(root);
    return { state, root, body, hit, panels };
  }

  function removeRecord(record) {
    record.root.removeFromParent();
    record.body.geometry.dispose();
    records.delete(record.state.id);
  }

  function supportAt(x, z, risers) {
    let y = floorAt(x, z);
    for (const r of risers) {
      const { state: s, cos, sin } = r, dx = x - s.x, dz = z - s.z;
      const u = cos * dx + sin * dz, v = -sin * dx + cos * dz;
      for (const panel of r.panels) {
        if (inside(u, v, panel.points)) y = Math.max(y, r.root.position.y + panel.h);
      }
    }
    return y;
  }

  function update(items, selectedId) {
    if (disposed) return;
    const keep = new Set(), risers = [];
    let changed = false;
    for (const item of items) {
      if (item.visible === false) continue;
      const s = snapshot(item);
      keep.add(s.id);
      let r = records.get(s.id);
      const prev = r?.state;
      if (!prev || ['kind', 'color', 'w', 'd', 'h'].some(k => prev[k] !== s[k])) {
        if (r) removeRecord(r);
        r = createRecord(s);
        records.set(s.id, r);
        changed = true;
      }
      if (!prev || prev.x !== s.x || prev.z !== s.z || prev.rot !== s.rot) changed = true;
      r.state = s;
      r.cos = Math.cos(s.rot * RAD);
      r.sin = Math.sin(s.rot * RAD);
      r.root.position.x = s.x;
      r.root.position.z = s.z;
      // Positive rotation in a plan with +Z down is negative around Three's +Y.
      r.root.rotation.y = -s.rot * RAD;
      if (r.panels) {
        r.root.position.y = floorAt(s.x, s.z);
        risers.push(r);
      }
    }
    for (const [id, r] of records) if (!keep.has(id)) { removeRecord(r); changed = true; }
    if (drag && !keep.has(drag.id)) clearDrag();
    if (changed) {
      pickTargets.length = 0;
      pickTargets.push(...scenery.children.filter(o => o.isMesh));
      for (const r of records.values()) {
        if (!r.panels) r.root.position.y = supportAt(r.state.x, r.state.z, risers);
        r.root.updateMatrixWorld(true);
        pickTargets.push(r.body);
        if (r.hit) pickTargets.push(r.hit);
      }
    }
    if (changed || selectedId !== selection) {
      selection = selectedId;
      placeBrackets(brackets, records.get(selectedId));
      invalidate(changed);
    }
    if (firstItems && records.size) {
      firstItems = false;
      if (fitted) fit();
    }
  }

  function fit() {
    if (disposed) return;
    fitted = true;
    if (!width || !height) return;
    const points = DECK.map(([x, z]) => V(x, 0, z)).concat(APRON.map(([x, z]) => V(x, GROUND, z)));
    for (const { state: s, root } of records.values()) {
      for (const x of [-s.w / 2, s.w / 2]) for (const z of [-s.d / 2, s.d / 2]) {
        for (const y of [0, s.h]) points.push(V(x, y, z).applyMatrix4(root.matrixWorld));
      }
    }
    const target = new T.Box3().setFromPoints(points).getCenter(V(0, 0, 0));
    const right = yAxis.clone().cross(AUDIENCE).normalize(), up = AUDIENCE.clone().cross(right);
    const tanV = Math.tan(camera.fov * RAD / 2), tanH = tanV * camera.aspect;
    let distance = controls.minDistance;
    for (const p of points) {
      p.sub(target);
      distance = Math.max(distance, p.dot(AUDIENCE) + 1.12 * Math.max(Math.abs(p.dot(right)) / tanH, Math.abs(p.dot(up)) / tanV));
    }
    controls.maxDistance = Math.max(360, distance * 2);
    camera.far = Math.max(800, controls.maxDistance + 150);
    camera.updateProjectionMatrix();
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(AUDIENCE, distance);
    fitting = true;
    controls.update();
    fitting = false;
    invalidate();
  }

  function zoomBy(factor) {
    if (disposed || !Number.isFinite(factor) || factor <= 0 || drag) return;
    const old = controls.getDistance();
    if (!old) return;
    const distance = T.MathUtils.clamp(old / factor, controls.minDistance, controls.maxDistance);
    camera.position.sub(controls.target).multiplyScalar(distance / old).add(controls.target);
    controls.update();
  }

  function resize() {
    if (disposed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(win.devicePixelRatio || 1, 2);
    if (w === width && h === height && ratio === dpr) return;
    width = w; height = h; ratio = dpr;
    if (!w || !h) { abortDrag(); return; }
    renderer.setDrawingBufferSize(w, h, dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (fitted) fit();
    invalidate();
  }

  function aim(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    ndc.set((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(ndc, camera);
    return true;
  }

  function pick(e) {
    if (!aim(e)) return null;
    const hit = ray.intersectObjects(pickTargets, false)[0];
    return hit && records.has(hit.object.userData.id) ? hit : null;
  }

  const mouseLeft = controls.mouseButtons.LEFT, touchOne = controls.touches.ONE;
  function clearDrag() {
    drag = null;
    controls.mouseButtons.LEFT = mouseLeft;
    controls.touches.ONE = touchOne;
    controls.enableZoom = true;
    canvas.style.cursor = pointers.size ? 'grabbing' : 'grab';
  }

  function abortDrag() {
    const d = drag;
    if (!d) return;
    clearDrag();
    if (d.moved) {
      if (cancel) cancel();
      else move?.(d.id, d.x, d.z, true);
    }
  }

  function pointerDown(e) {
    pointers.add(e.pointerId);
    canvas.style.cursor = 'grabbing';
    if (pointers.size > 1) { abortDrag(); return; }
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const hit = pick(e);
    if (!hit) return;
    const id = hit.object.userData.id, s = records.get(id).state;
    // OrbitControls still tracks/captures both pointers, so a pinch may start on an item.
    // Only its one-pointer camera action is suppressed for this gesture.
    controls.mouseButtons.LEFT = null;
    controls.touches.ONE = null;
    controls.enableZoom = false;
    level.constant = -hit.point.y;
    drag = { id, pointer: e.pointerId, x: s.x, z: s.z, anchor: hit.point,
      px: e.clientX, py: e.clientY, lastX: s.x, lastZ: s.z, moved: false };
    select?.(id);
  }

  function coordinates(e) {
    if (!aim(e)) return;
    const p = ray.ray.intersectPlane(level, V(0, 0, 0));
    if (!p) return;
    const threshold = e.pointerType === 'touch' ? 5 : 3;
    if (Math.hypot(e.clientX - drag.px, e.clientY - drag.py) >= threshold) drag.moved = true;
    if (!drag.moved) return;
    drag.lastX = drag.x + (p.x - drag.anchor.x);
    drag.lastZ = drag.z + (p.z - drag.anchor.z);
  }

  function pointerMove(e) {
    if (drag?.pointer === e.pointerId) {
      const { lastX, lastZ } = drag;
      coordinates(e);
      if (drag.moved && (drag.lastX !== lastX || drag.lastZ !== lastZ)) {
        move?.(drag.id, drag.lastX, drag.lastZ, false);
      }
    } else if (!pointers.size && e.pointerType !== 'touch' && !e.buttons) {
      canvas.style.cursor = pick(e) ? 'move' : 'grab';
    }
  }

  function pointerEnd(e) {
    pointers.delete(e.pointerId);
    if (drag?.pointer === e.pointerId) {
      if (e.type === 'pointerup') {
        coordinates(e);
        const d = drag;
        clearDrag();
        if (d.moved) move?.(d.id, d.lastX, d.lastZ, true);
      } else abortDrag();
    }
    if (!pointers.size) canvas.style.cursor = 'grab';
  }

  const events = new win.AbortController();
  const opts = { signal: events.signal }, capture = { ...opts, capture: true };
  canvas.addEventListener('pointerdown', pointerDown, capture);
  canvas.addEventListener('pointermove', pointerMove, capture);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, pointerEnd, capture);
  canvas.addEventListener('webglcontextlost', () => { lost = true; abortDrag(); }, opts);
  canvas.addEventListener('webglcontextrestored', () => { lost = false; invalidate(true); }, opts);
  win.addEventListener('blur', abortDrag, opts);
  win.addEventListener('resize', resize, opts);
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) abortDrag();
    else { resize(); invalidate(); }
  }, opts);
  const observer = new win.ResizeObserver(resize);
  observer.observe(host);
  resize();
  invalidate(true);

  function dispose() {
    if (disposed) return;
    disposed = true;
    abortDrag();
    events.abort();
    observer.disconnect();
    win.cancelAnimationFrame(frame);
    controls.removeEventListener('change', cameraChanged);
    controls.dispose();
    for (const r of records.values()) removeRecord(r);
    const geometries = new Set([pad]), materials = new Set([paint, contact, pickMat]);
    for (const group of [scenery, brackets]) group.traverse(o => {
      if (o.geometry) geometries.add(o.geometry);
      if (o.material) for (const m of [o.material].flat()) materials.add(m);
      if (o.isInstancedMesh) o.dispose();
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    contact.map.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    pickTargets.length = 0;
    pointers.clear();
  }
  return { update, resize, fit, zoomBy, dispose };
}
