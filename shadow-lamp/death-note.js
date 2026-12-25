// The original mockup centres the emitter at (616, 694) in a 1254px image.
// World y points up, whereas image rows increase downwards.
const span = 424;
export const note = {
  width: 145, height: 72, targetWidth: span,
  x: (627 - 616) * span / 1254, y: (694 - 627) * span / 1254,
  floorX: 0, floorY: 0, floorWidth: 141,
  rotation: 0, threshold: 38, invert: true, white: true, film: true, red: false,
};

export function notebook() {
  return { vertices: [
    { x: -72.5, y: -102.5 }, { x: 72.5, y: -102.5 },
    { x: 72.5, y: 102.5 }, { x: -72.5, y: 102.5 },
  ] };
}

async function load(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export async function artwork() {
  const [ryuk, light] = await Promise.all([load('./ryuk.png'), load('./light.png')]);
  const canvas = document.createElement('canvas');
  canvas.width = light.naturalWidth;
  canvas.height = light.naturalHeight;
  canvas.getContext('2d').drawImage(light, 0, 0);
  // Eye filters are tagged in source pixels, so they follow every wall remap.
  const filters = new Uint8Array(ryuk.naturalWidth * ryuk.naturalHeight);
  for (const [x, y] of [[585, 258], [647, 259]]) {
    for (let v = -11; v <= 11; v++) for (let u = -11; u <= 11; u++) {
      if (u * u + v * v <= 118) filters[(y + v) * ryuk.naturalWidth + x + u] = 1;
    }
  }
  return { ryuk, filters, floor: { glow: canvas } };
}
