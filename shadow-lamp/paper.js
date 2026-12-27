import { cross } from './geometry.js?v=5';

const mm = (n) => String(Math.round(n * 1000) / 1000);
export function folds(shape) {
  return shape.edges
    .map((edge, i, edges) => {
      const prev = edges[(i + edges.length - 1) % edges.length];
      return { s: edge.start, inward: cross(prev.d, edge.d) < 0 };
    })
    .slice(1);
}

// Walk only the exposed edges of the cut pixels. Paper templates stay
// vector-based at any zoom and have no shared lines inside a cutout.
function contours(mask) {
  const { cuts, w, rows, width, height } = mask;
  const stride = w + 1;
  const next = new Int32Array((rows + 1) * stride);
  next.fill(-1);
  for (let i = 0; i < cuts.length; i++) {
    if (!cuts[i]) continue;
    const col = i % w,
      v = i + Math.floor(i / w);
    if (!cuts[i - w]) next[v] = v + 1;
    if (col === w - 1 || !cuts[i + 1]) next[v + 1] = v + stride + 1;
    if (!cuts[i + w]) next[v + stride + 1] = v + stride;
    if (col === 0 || !cuts[i - 1]) next[v + stride] = v;
  }
  const paths = [];
  let points = 0;
  for (let start = 0; start < next.length; start++) {
    if (next[start] < 0) continue;
    const path = [];
    let v = start,
      dir = 0;
    do {
      const to = next[v];
      if (to < 0) throw Error('A cut path did not close. Try another threshold.');
      if (to - v !== dir) {
        if (++points > 1000000)
          throw Error('Too many tiny details. Simplify the bitmap or adjust the threshold.');
        path.push([((v % stride) * width) / w, (Math.floor(v / stride) * height) / rows]);
      }
      dir = to - v;
      next[v] = -1;
      v = to;
    } while (v !== start);
    paths.push(path);
  }
  return paths;
}

const svgPath = (path) => path.map(([x, y], i) => (i ? 'L' : 'M') + mm(x) + ' ' + mm(y)).join('') + 'Z';

export function svgTemplate(shape, mask) {
  const w = mm(mask.width),
    h = mm(mask.height);
  const lines = folds(shape).map(
    (f) => '<path d="M' + mm(f.s) + ' 0V' + h + '" stroke="' + (f.inward ? '#b45414' : '#186294') + '"/>',
  );
  const xml = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      'mm" height="' +
      h +
      'mm" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '">',
    '<title>Shadow Lamp · exterior, light at the top edge</title>',
    mask.film
      ? '<desc>Print opaque black on clear film. Leave the openings clear.</desc>'
      : '<desc>Cut the dark shapes and outside border. Blue folds point outward and orange folds point inward. Join the short ends.</desc>',
    '<rect id="border" width="' +
      w +
      '" height="' +
      h +
      '" fill="none" stroke="#121212" stroke-width="0.22"/>',
    '<path id="openings" fill="#171717" fill-rule="evenodd" d="' +
      (mask.film ? 'M0 0H' + w + 'V' + h + 'H0Z' : '') +
      contours(mask).map(svgPath).join('') +
      '"/>',
    '<g id="folds" fill="none" stroke-width="0.15" stroke-dasharray="1.4 1.2">',
    ...lines,
    '</g></svg>',
  ];
  return new Blob(xml, { type: 'image/svg+xml' });
}

// All page geometry is in millimetres. A form object holds the artwork once,
// so a poster-sized strip can be tiled without copying the same data per page.
const pdfPath = (path) => path.map(([x, y], i) => mm(x) + ' ' + mm(y) + (i ? ' l' : ' m')).join(' ') + ' h';
const line = (x, y, u, v) => [mm(x), mm(y), 'm', mm(u), mm(v), 'l S'].join(' ');
const rect = (x, y, w, h) => [mm(x), mm(y), mm(w), mm(h), 're'].join(' ');
const label = (s, x, y, size = 3) =>
  'BT /F ' + size + ' Tf 1 0 0 -1 ' + mm(x) + ' ' + mm(y) + ' Tm (' + s + ') Tj ET';
const pointPerMM = 72 / 25.4;

function footprint(shape, inlay) {
  const points =
    shape.points || Array.from({ length: 360 }, (_, i) => shape.at((i * shape.perimeter) / 360));
  const x0 = Math.min(...points.map((p) => p.x)),
    y1 = Math.max(...points.map((p) => p.y));
  const path = points.map((p) => [p.x - x0, y1 - p.y]);
  const cmds = [];
  const cross = [line(-x0 - 1.5, y1, -x0 + 1.5, y1), line(-x0, y1 - 1.5, -x0, y1 + 1.5)];
  if (inlay) {
    const { x, y, extent, floor } = inlay;
    const w = 2 * extent, h = w * floor.glow.height / floor.glow.width;
    cmds.push('q', '0 g', pdfPath(path) + ' W f',
      [mm(w), '0 0', mm(-h), mm(x - x0 - extent), mm(y1 - y + h/2), 'cm /Floor Do Q'].join(' '),
      '0.38 w 1 G', ...cross);
  }
  cmds.push('0.15 w 0 G', pdfPath(path) + ' S', ...cross);
  cmds.push('0.75 0.26 0.05 rg', rect(path[0][0] - 0.9, path[0][1] - 0.9, 1.8, 1.8) + ' f');
  return { width: shape.width, height: shape.depth, content: cmds.join('\n') };
}

function paperStrip(shape, mask) {
  const cmds = mask.film ? [] : ['0.16 w 0 G 0.1 g', rect(0, 0, mask.width, mask.height) + ' S'];
  if (mask.film) cmds.push('0 g', rect(0, 0, mask.width, mask.height));
  for (const path of contours(mask)) cmds.push(pdfPath(path));
  cmds.push('f*', '[1.4 1.2] 0 d');
  if (!mask.film) for (const f of folds(shape)) {
    cmds.push(f.inward ? '0.75 0.26 0.05 RG' : '0.08 0.34 0.56 RG', line(f.s, 0, f.s, mask.height));
  }
  return { width: mask.width, height: mask.height, content: cmds.join('\n') };
}

function stream(dict, content) {
  return '<< ' + dict + ' /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
}

// Prefer a clean seam at a corner, while keeping enough capacity on the
// remaining sheets. Film is joined edge to edge to avoid doubled ink.
function panels(shape, width) {
  const count = Math.ceil(shape.perimeter / width), ends = [0];
  for (let i = count; i > 1; i--) {
    const left = ends.at(-1), ideal = left + (shape.perimeter - left) / i;
    let end = ideal, best = (ideal - left) * .22;
    for (const {start} of shape.edges) {
      const diff = Math.abs(start - ideal);
      if (start > left && start - left <= width && shape.perimeter - start <= (i - 1) * width && diff < best) {
        best = diff;
        end = start;
      }
    }
    ends.push(end);
  }
  ends.push(shape.perimeter);
  return ends;
}

export function printLayout(shape, mask, paper, inlay) {
  const sheet = paper === 'letter' ? [279.4, 215.9] : [297, 210];
  const overlap = 5;
  function layout(width, height, film) {
    const choices = [sheet, [...sheet].reverse()].map(([pw, ph]) => {
      const panelW = pw - (film ? 21 : 26), panelH = ph - (film ? 52 : 55);
      const tiles = (size, limit) => Math.max(1, Math.ceil((size - overlap) / (limit - overlap)));
      const nx = film ? Math.ceil(width / panelW) : tiles(width, panelW);
      const ny = film ? Math.ceil(height / panelH) : tiles(height, panelH);
      const stack = film ? Math.max(1, Math.floor((panelH + 17) / (height + 17))) : 1;
      return { pw, ph, panelW, panelH, nx, ny, overlap, stack, pages: Math.ceil(nx * ny / stack) };
    });
    return choices.sort((a,b) => a.pages - b.pages || a.ny - b.ny || a.nx - b.nx)[0];
  }
  const walls = layout(mask.width, mask.height, mask.film);
  if (!inlay && !mask.film && walls.nx === 1 && shape.width <= walls.panelW &&
      mask.height + shape.depth + 18 <= walls.panelH) return [walls];
  return [walls, layout(shape.width, shape.depth, false)];
}

function scaleBar(pw, ph) {
  return [
    '0.2 w 0 G 0 g',
    label('50 mm', pw - 77, ph - 12),
    line(pw - 63, ph - 13, pw - 13, ph - 13),
    line(pw - 63, ph - 14.5, pw - 63, ph - 11.5),
    line(pw - 13, ph - 14.5, pw - 13, ph - 11.5),
  ];
}

function filmPages(shape, mask, layout, form, addPage, water) {
  const {pw, ph, pages, panelW, nx, ny, stack} = layout;
  const ends = panels(shape, panelW), marks = folds(shape), h = mask.height / ny;
  for (let page = 0; page < pages; page++) {
    const draw = [
      'q ' + pointPerMM + ' 0 0 -' + pointPerMM + ' 0 ' + ph * pointPerMM + ' cm',
      '0.18 w 0 G 0 g',
      label((water ? 'STILL WATER' : 'SHADOW LAMP') + '    /    CLEAR FILM     ' + (page+1) + ' of ' + pages, 11, 12, 4),
      label('Shade exterior    /    ' + mm(mask.width) + ' x ' + mm(mask.height) + ' mm', 11, 18),
      label('Transfer ticks before trimming. Fold out at a line, in at a T. Join edges with clear tape.', 11, 23),
    ];
    const count = Math.min(stack, nx * ny - page * stack);
    for (let i = 0; i < count; i++) {
      const index = page * stack + i, col = index % nx, row = Math.floor(index / nx);
      const dx = ends[col], w = ends[col+1] - dx, dy = row * h;
      const x = (pw - w) / 2, y = 34 + i * (h + 17);
      const title = 'Strip ' + (col + 1) + ' of ' + nx +
        (ny > 1 ? '    /    row ' + (row + 1) + ' of ' + ny : '') +
        '    /    ' + mm(w) + ' x ' + mm(h) + ' mm    /    TOP';
      draw.push(label(title, x, y - 4.5),
        'q', rect(x,y,w,h) + ' W n',
        '1 0 0 1 ' + mm(x - dx) + ' ' + mm(y - dy) + ' cm /Art Do Q');
      // All fold and crop marks are outside the transmitting panel.
      for (const d of [0, w]) {
        const sign = d ? 1 : -1;
        for (const t of [0,h]) draw.push(line(x+d, y+t, x+d+sign*3, y+t));
        draw.push(line(x+d, y-3, x+d, y), line(x+d, y+h, x+d, y+h+3));
      }
      for (const mark of marks) {
        const u = mark.s - dx;
        if (u <= .001 || u >= w - .001) continue;
        const a = x + u;
        draw.push(line(a, y-2.5, a, y-.3), line(a, y+h+.3, a, y+h+2.5));
        if (mark.inward) draw.push(line(a-1,y-2.5,a+1,y-2.5), line(a-1,y+h+2.5,a+1,y+h+2.5));
      }
    }
    draw.push(label('Print at 100% on clear film. Keep white areas clear.', 11, ph - 12), ...scaleBar(pw, ph), 'Q');
    addPage(draw, form, layout);
  }
}

// Embed the aligned insert at native resolution. Keep binary image streams
// separate from the tiny PDF commands so cross-reference offsets stay exact.
async function imageObject(inlay) {
  const canvas = inlay.floor.glow, {width, height} = canvas;
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const rgb = new Uint8Array(3 * width * height);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i]; rgb[j++] = rgba[i+1]; rgb[j++] = rgba[i+2];
  }
  let bytes = rgb, filter = '';
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    filter = '/Filter /FlateDecode ';
  }
  return new Blob(['<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 ' +
    '/Width ' + width + ' /Height ' + height + ' ' + filter + '/Length ' + bytes.length + ' >>\nstream\n',
    bytes, '\nendstream']);
}

export async function pdfTemplate(shape, mask, paper, inlay, water) {
  const [walls, floor] = printLayout(shape, mask, paper, inlay);
  if (walls.pages + (floor?.pages || 0) > 100)
    throw Error('This design exceeds 100 print pages. Reduce the dimensions or export SVG.');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const pageRefs = [];
  const image = inlay && objects.push(await imageObject(inlay));
  function addPage(draw, form, {pw, ph}) {
    const contents = objects.push(stream('', draw.join('\n')));
    const media = '[0 0 ' + mm(pw * pointPerMM) + ' ' + mm(ph * pointPerMM) + ']';
    const resources = '<< /Font << /F 3 0 R >> /XObject << /Art ' + form + ' 0 R >> >>';
    const page = objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox ' +
        media +
        ' /Resources ' +
        resources +
        ' /Contents ' +
        contents +
        ' 0 R >>',
    );
    pageRefs.push(page + ' 0 R');
  }
  const strip = paperStrip(shape, mask),
    base = footprint(shape, inlay);
  const combine = !floor;
  if (combine) {
    strip.content =
      'q\n' + strip.content + '\nQ\nq 1 0 0 1 0 ' + mm(mask.height + 18) + ' cm\n' + base.content + '\nQ';
    strip.height += base.height + 18;
    strip.width = Math.max(strip.width, base.width);
  }
  for (const art of combine ? [strip] : [strip, base]) {
    const layout = art === strip ? walls : floor;
    const { pw, ph, panelW, panelH, overlap, nx, ny } = layout;
    const resources = art === base && image ? '/XObject << /Floor ' + image + ' 0 R >>' : '';
    const form = objects.push(
      stream(
        '/Type /XObject /Subtype /Form /BBox [-2 -2 ' +
          mm(art.width + 2) +
          ' ' +
          mm(art.height + 2) +
          '] /Resources << ' + resources + ' >>',
        art.content,
      ),
    );
    if (art === strip && mask.film) {
      filmPages(shape, mask, layout, form, addPage, water);
      continue;
    }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const dx = i * (panelW - overlap),
          dy = j * (panelH - overlap);
        const tw = Math.min(panelW, art.width - dx),
          th = Math.min(panelH, art.height - dy);
        const tx = 13,
          ty = 30;
        const title =
          art === strip
            ? 'Shade exterior    /    ' + mm(mask.width) + ' x ' + mm(mask.height) + ' mm'
            : (inlay ? 'MATTE PAPER' : 'Footprint') + '    /    ' + mm(shape.width) + ' x ' + mm(shape.depth) + ' mm';
        const tile =
          nx * ny > 1
            ? '    /    column ' + (i + 1) + ' of ' + nx + '    row ' + (j + 1) + ' of ' + ny
            : '';
        const draw = [
          'q ' + pointPerMM + ' 0 0 -' + pointPerMM + ' 0 ' + ph * pointPerMM + ' cm',
          '0.15 w 0 G 0 g',
          label((water ? 'STILL WATER' : 'SHADOW LAMP') + '    /    ' + title + tile, tx, 11, 4),
          label(
            art === strip
              ? 'Cut out black areas. Keep this side outside. Tape the ends together. Place the light ' +
                  mm(mask.height) +
                  ' mm above the floor.'
              : 'Stand the shade on this outline. Start at the square and wrap counterclockwise as seen from above.',
            tx,
            18,
          ),
          label(
            art === strip
              ? shape.radius
                ? 'Roll into a cylinder.'
                : 'Blue dashed lines fold outward. Orange dashed lines fold inward.'
              : 'Set the LED ' + mm(mask.height) + ' mm directly above the cross, facing down.',
            tx,
            23,
          ),
        ];
        if (combine)
          draw.push(
            label(
              'Top view    /    cross = light position    /    square = seam',
              tx,
              ty + mask.height + 12,
            ),
          );
        const leftBleed = i === 0 ? 1 : 0,
          topBleed = j === 0 ? 1 : 0;
        const rightBleed = i === nx - 1 ? 1 : 0,
          bottomBleed = j === ny - 1 ? 1 : 0;
        draw.push(
          'q',
          rect(tx - leftBleed, ty - topBleed, tw + leftBleed + rightBleed, th + topBleed + bottomBleed) +
            ' W n',
          '1 0 0 1 ' + mm(tx - dx) + ' ' + mm(ty - dy) + ' cm /Art Do Q',
        );
        if (nx * ny > 1) {
          const marksX = [0, tw],
            marksY = [0, th];
          if (i) marksX.push(overlap);
          if (i < nx - 1) marksX.push(tw - overlap);
          if (j) marksY.push(overlap);
          if (j < ny - 1) marksY.push(th - overlap);
          for (const x of marksX)
            draw.push(line(tx + x, ty - 3, tx + x, ty - 1), line(tx + x, ty + th + 1, tx + x, ty + th + 3));
          for (const y of marksY)
            draw.push(line(tx - 3, ty + y, tx - 1, ty + y), line(tx + tw + 1, ty + y, tx + tw + 3, ty + y));
        }
        draw.push(
          label(
            'Print at 100% / actual size.' +
              (nx * ny > 1 ? ' Overlap tiles by 5 mm at the paired marks.' : ''),
            tx,
            ph - 12,
          ),
          ...scaleBar(pw, ph),
          ...(water ? [label('Adapted from qntm. Emblem by far2. CC BY-SA 3.0   /   diegozc.com/shadow-lamp/?preset=still-water', tx, ph-18, 2.6)] : []),
          'Q',
        );
        addPage(draw, form, layout);
      }
  }
  objects[1] = '<< /Type /Pages /Count ' + pageRefs.length + ' /Kids [' + pageRefs.join(' ') + '] >>';
  const parts = ['%PDF-1.4\n'];
  let size = parts[0].length;
  const offsets = ['0000000000 65535 f '];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(String(size).padStart(10, '0') + ' 00000 n ');
    const item = objects[i], start = i + 1 + ' 0 obj\n', end = '\nendobj\n';
    parts.push(start, item, end);
    size += start.length + (item.size ?? item.length) + end.length;
  }
  parts.push(
    'xref\n0 ' +
    offsets.length +
    '\n' +
    offsets.join('\n') +
    '\ntrailer\n<< /Size ' +
    offsets.length +
    ' /Root 1 0 R >>\nstartxref\n' +
    size +
    '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

export function floorTemplate({ shape, inlay }) {
  // Keep the portrait at native resolution, with a vector clipping boundary in mm.
  const w = shape.width, h = shape.depth;
  const left = shape.radius ? -shape.radius : Math.min(...shape.points.map(p => p.x));
  const top = shape.radius ? shape.radius : Math.max(...shape.points.map(p => p.y));
  const edge = shape.radius
    ? '<circle r="' + shape.radius + '"/>'
    : '<polygon points="' + shape.points.map(p => p.x + ',' + (-p.y)).join(' ') + '"/>';
  const { x, y, extent, floor } = inlay;
  const height = 2 * extent * floor.glow.height / floor.glow.width;
  return new Blob([
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + mm(w) + 'mm" height="' + mm(h) +
      'mm" viewBox="' + [left, -top, w, h].join(' ') + '">',
    '<defs><clipPath id="outline">' + edge + '</clipPath></defs>',
    '<g clip-path="url(#outline)">' + edge,
    '<image x="' + (x - extent) + '" y="' + (-y - height / 2) + '" width="' + 2 * extent +
      '" height="' + height + '" href="' + floor.glow.toDataURL() + '"/></g></svg>',
  ], { type: 'image/svg+xml' });
}
