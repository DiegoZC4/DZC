// Millimetres, with the light at the origin. Keep the first vertex at the
// bottom seam so the exported strip follows the original print kit.
const rim = [
  [0, -52.402], [11.342, -51.16], [22.146, -47.492],
  [31.9, -41.573], [44.028, -43.863], [60, -16.198],
  [51.953, -6.84], [52.202, 4.567], [49.976, 15.757],
  [45.381, 26.201], [38.635, 35.402], [30.056, 42.925],
  [20.053, 48.413], [15.972, 60.06], [-15.972, 60.06],
  [-20.053, 48.413], [-30.056, 42.925], [-38.635, 35.402],
  [-45.381, 26.201], [-49.976, 15.757], [-52.202, 4.567],
  [-51.953, -6.84], [-60, -16.198], [-44.028, -43.863],
  [-31.9, -41.573], [-22.146, -47.492], [-11.342, -51.16],
];

export function lakeOutline() {
  return { vertices: rim.map(([x, y]) => ({ x, y })) };
}

export const lake = {
  width: 120, height: 65, targetWidth: 401, x: -1, y: 20,
  floorWidth: 124, floorX: -1.1, floorY: 1.75,
  threshold: 50, invert: true, white: true, film: true, emitter: 0.96,
};
