// The original mockup centres the emitter at (616, 694) in a 1254px image.
// World y points up, whereas image rows increase downwards.
const span = 424;
export const note = {
  width: 145, height: 72, targetWidth: span,
  x: (627 - 616) * span / 1254, y: (694 - 627) * span / 1254,
  floorX: 0, floorY: 0, floorWidth: 141,
  rotation: 0, threshold: 38, invert: true, white: true, film: true, red: false,
};

// Same physical placement and threshold as the raised-pose film test.
export const raised = {
  ...note, raised: true, falloff: true, targetWidth: 1254 * .8, x: .4, y: -17.2,
  threshold: 50, red: true,
};

export function notebook() {
  return { vertices: [
    { x: -72.5, y: -102.5 }, { x: 72.5, y: -102.5 },
    { x: 72.5, y: 102.5 }, { x: -72.5, y: 102.5 },
  ] };
}

async function load(url) {
  // The CDN's automatic WebP conversion changes pixels across the cut threshold.
  const response = await fetch(url + '?source=1', { headers: { Accept: 'image/png' } });
  if (!response.ok) throw Error('Artwork unavailable: ' + response.status);
  const src = URL.createObjectURL(await response.blob());
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(src);
  }
}

export async function loadPair(projection, insert) {
  const [target, light] = await Promise.all([load(projection), load(insert)]);
  const canvas = document.createElement('canvas');
  canvas.width = light.naturalWidth;
  canvas.height = light.naturalHeight;
  canvas.getContext('2d').drawImage(light, 0, 0);
  return { target, floor: { glow: canvas } };
}

export async function artwork(high = false) {
  const pair = await loadPair(high ? './ryuk-raised.png' : './ryuk.png', high ? './light-mono.png' : './light.png');
  const ryuk = pair.target;
  // Eye filters are tagged in source pixels, so they follow every wall remap.
  const filters = new Uint8Array(ryuk.naturalWidth * ryuk.naturalHeight);
  const eyes = high ? [[582, 311], [670, 311]] : [[585, 258], [647, 259]];
  for (const [x, y] of eyes) {
    const rx = high ? 17 : 11;
    for (let v = -rx; v <= rx; v++) for (let u = -rx; u <= rx; u++) {
      if (high ? u*u + v*v <= 289 : u*u + v*v <= 118)
        filters[(y + v) * ryuk.naturalWidth + x + u] = 1;
    }
  }
  return { ...pair, eyes, filters };
}
