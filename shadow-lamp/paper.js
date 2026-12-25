import { cross } from './geometry.js?v=3';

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

function footprint(shape) {
  const points =
    shape.points || Array.from({ length: 360 }, (_, i) => shape.at((i * shape.perimeter) / 360));
  const x0 = Math.min(...points.map((p) => p.x)),
    y1 = Math.max(...points.map((p) => p.y));
  const path = points.map((p) => [p.x - x0, y1 - p.y]);
  const cmds = [
    '0.15 w 0 G',
    pdfPath(path) + ' S',
    line(-x0 - 2, y1, -x0 + 2, y1),
    line(-x0, y1 - 2, -x0, y1 + 2),
  ];
  cmds.push('0.75 0.26 0.05 rg', rect(path[0][0] - 0.9, path[0][1] - 0.9, 1.8, 1.8) + ' f');
  return { width: shape.width, height: shape.depth, content: cmds.join('\n') };
}

function paperStrip(shape, mask) {
  const cmds = ['0.16 w 0 G 0.1 g', rect(0, 0, mask.width, mask.height) + ' S'];
  if (mask.film) cmds.push('0 g', rect(0, 0, mask.width, mask.height));
  for (const path of contours(mask)) cmds.push(pdfPath(path));
  cmds.push('f*', '[1.4 1.2] 0 d');
  for (const f of folds(shape)) {
    cmds.push(f.inward ? '0.75 0.26 0.05 RG' : '0.08 0.34 0.56 RG', line(f.s, 0, f.s, mask.height));
  }
  return { width: mask.width, height: mask.height, content: cmds.join('\n') };
}

function stream(dict, content) {
  return '<< ' + dict + ' /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
}

export function pdfTemplate(shape, mask, paper) {
  const [pw, ph] = paper === 'letter' ? [279.4, 215.9] : [297, 210];
  const panelW = pw - 26,
    panelH = ph - 55,
    overlap = 5;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const pageRefs = [];
  function addPage(draw, form) {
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
    base = footprint(shape);
  const combine =
    strip.width <= panelW && base.width <= panelW && strip.height + base.height + 18 <= panelH;
  if (combine) {
    strip.content =
      'q\n' + strip.content + '\nQ\nq 1 0 0 1 0 ' + mm(mask.height + 18) + ' cm\n' + base.content + '\nQ';
    strip.height += base.height + 18;
    strip.width = Math.max(strip.width, base.width);
  }
  for (const art of combine ? [strip] : [strip, base]) {
    const form = objects.push(
      stream(
        '/Type /XObject /Subtype /Form /BBox [-2 -2 ' +
          mm(art.width + 2) +
          ' ' +
          mm(art.height + 2) +
          '] /Resources << >>',
        art.content,
      ),
    );
    const nx = Math.max(1, Math.ceil((art.width - overlap) / (panelW - overlap)));
    const ny = Math.max(1, Math.ceil((art.height - overlap) / (panelH - overlap)));
    if (nx * ny > 100)
      throw Error('This design exceeds 100 print pages. Reduce the dimensions or export SVG.');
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
            : 'Footprint    /    top view';
        const tile =
          nx * ny > 1
            ? '    /    column ' + (i + 1) + ' of ' + nx + '    row ' + (j + 1) + ' of ' + ny
            : '';
        const draw = [
          'q ' + pointPerMM + ' 0 0 -' + pointPerMM + ' 0 ' + ph * pointPerMM + ' cm',
          '0.15 w 0 G 0 g',
          label('SHADOW LAMP    /    ' + title + tile, tx, 11, 4),
          label(
            art === strip
              ? (mask.film ? 'Print opaque black on clear film. Keep the white areas clear. Place the light '
                  : 'Cut out black areas. Keep this side outside. Tape the ends together. Place the light ') +
                  mm(mask.height) +
                  ' mm above the floor.'
              : 'Stand the shade on this outline. The cross marks the light axis. The square marks the seam.',
            tx,
            18,
          ),
          label(
            art === strip
              ? shape.radius
                ? 'Roll into a cylinder.'
                : 'Blue dashed lines fold outward. Orange dashed lines fold inward.'
              : 'Set the light ' + mm(mask.height) + ' mm above the cross.',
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
          label('50 mm', pw - 77, ph - 12),
          line(pw - 63, ph - 13, pw - 13, ph - 13),
          line(pw - 63, ph - 14.5, pw - 63, ph - 11.5),
          line(pw - 13, ph - 14.5, pw - 13, ph - 11.5),
          'Q',
        );
        addPage(draw, form);
      }
  }
  objects[1] = '<< /Type /Pages /Count ' + pageRefs.length + ' /Kids [' + pageRefs.join(' ') + '] >>';
  // Only ASCII goes into this document. String lengths are byte offsets.
  let source = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(String(source.length).padStart(10, '0') + ' 00000 n ');
    source += i + 1 + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const start = source.length;
  source +=
    'xref\n0 ' +
    offsets.length +
    '\n' +
    offsets.join('\n') +
    '\ntrailer\n<< /Size ' +
    offsets.length +
    ' /Root 1 0 R >>\nstartxref\n' +
    start +
    '\n%%EOF\n';
  return new Blob([source], { type: 'application/pdf' });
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
