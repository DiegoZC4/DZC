import { clamp, makeMask, makeShape, preset, resize, innerShape } from './geometry.js?v=5';
import { alignment, draggable } from './alignment.js?v=7';
import { artwork, loadPair, note, raised, notebook } from './death-note.js?v=6';
import { lake, lakeOutline } from './still-water.js?v=1';
import { view, orbit } from './camera.js?v=6';
import { example, bitmap, prepare, projectLight, drawDetail, drawEditor, fitView, drawStage, drawStrip } from './preview.js?v=9';
import { folds, svgTemplate, pdfTemplate, floorTemplate, printLayout } from './paper.js?v=4';
import { measure, lightAt, scaleLimits, scaleOutline } from './sizing.js?v=1';
import { coverage } from './mount.js?v=1';
import { stl } from './model.js?v=3';

const byId = (id) => document.getElementById(id);
const scene = byId('scene'),
  plan = byId('plan'),
  template = byId('template'),
  boatCrop = byId('boatCrop');
const narrow = matchMedia('(max-width:850px),(pointer:coarse)');
const hardwareDefaults = {
  armAngle:12, armWidth:3, seatDepth:4, barAngle:45, barWidth:19.05, postDia:3, stemDia:5,
};
const defaults = {
  ...hardwareDefaults, mount:'none',
  emitter: .96, round: false, falloff: false, raised: false,
  height: 65,
  width: 80,
  thickness: 1.6,
  targetWidth: 370,
  x: 0,
  y: 0,
  rotation: 0,
  threshold: 50,
  invert: false,
  red: false, white: false, film: false,
};
const settings = { ...defaults, scale: 1, cd: 121, transmission: 90 };
const initialCamera = { top: false, yaw: 0, pitch: 0.7, zoom: 1 };
const camera = { ...initialCamera, projection: 'ortho' };
const backup = [];
let outline = preset('hexagon', settings.width),
  kind = 'hexagon',
  selected = -1;
let image = bitmap(example()),
  name = 'Sunburst',
  art,
  editSpace,
  editDrag,
  redrawId,
  refineTimer,
  messageTimer;
let format = 'pdf',
  paper = 'letter',
  imageRequest = 0,
  valid = true;
const number = (n) => String(Math.round(n * 100) / 100);

function message(text) {
  clearTimeout(messageTimer);
  byId('notice').textContent = text;
  byId('notice').hidden = false;
  messageTimer = setTimeout(() => (byId('notice').hidden = true), 4400);
}
function setText(id, text) {
  byId(id).textContent = text;
  byId(id).hidden = !text;
}

function pill(id, change) {
  const el = byId(id),
    buttons = [...el.querySelectorAll('button')];
  const thumb = document.createElement('span');
  thumb.className = 'thumb';
  el.prepend(thumb);
  function choose(value, emit = true) {
    const active = buttons.find((b) => b.dataset.value === value);
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === active)));
    thumb.style.width = active.offsetWidth + 'px';
    thumb.style.height = active.offsetHeight + 'px';
    thumb.style.transform = 'translate(' + active.offsetLeft + 'px,' + active.offsetTop + 'px)';
    if (emit) change(value);
  }
  const current = () => buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
  el.addEventListener('click', (event) => {
    const button =
      buttons.length === 2 ? buttons.find((b) => b !== current()) : event.target.closest('button');
    if (button && !button.disabled) choose(button.dataset.value);
  });
  el.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = clamp(buttons.indexOf(current()) + (e.key === 'ArrowRight' ? 1 : -1), 0, buttons.length - 1);
    choose(buttons[i].dataset.value);
    buttons[i].focus();
  });
  new ResizeObserver(() => choose(current().dataset.value, false)).observe(el);
  choose(current().dataset.value, false);
  return choose;
}

const fields = {};
function field(container, key, title, unit, min, max, step, travel = max) {
  const row = document.createElement('div');
  row.className = 'field';
  const label = document.createElement('label');
  label.htmlFor = key;
  label.textContent = title;
  const input = document.createElement('input'),
    slider = document.createElement('input');
  input.id = key;
  input.type = 'number';
  input.min = min;
  input.max = max;
  input.step = step;
  input.setAttribute('aria-label', title + ' in ' + unit);
  const box = document.createElement('div');
  box.className = 'measure';
  const suffix = document.createElement('span');
  suffix.textContent = unit;
  box.append(input, suffix);
  slider.type = 'range';
  slider.min = min < 0 ? -travel : min;
  slider.max = travel;
  slider.step = step;
  slider.setAttribute('aria-label', title + ' slider');
  row.append(label, box, slider);
  byId(container).append(row);
  function show(keepTyping = false) {
    if (!keepTyping) input.value = number(settings[key]);
    slider.value = settings[key];
    slider.style.setProperty(
      '--fill',
      (100 * (Number(slider.value) - Number(slider.min))) / (Number(slider.max) - Number(slider.min)) + '%',
    );
    slider.setAttribute('aria-valuetext', slider.value + ' ' + unit);
  }
  function set(value, typing = false) {
    if (!Number.isFinite(value) || value < min || value > max) return;
    if (key === 'width') outline = resize(outline, value);
    settings[key] = value;
    show(typing);
    if (Object.hasOwn(hardwareDefaults,key)) {
      changeLight(settings.emitter);
      return;
    }
    if (key === 'thickness') {
      updateExport();
      return;
    }
    schedule();
  }
  input.addEventListener('input', () => set(input.valueAsNumber, true));
  input.addEventListener('change', () => {
    if (Number.isFinite(input.valueAsNumber)) set(clamp(input.valueAsNumber, min, max));
    else show();
  });
  input.addEventListener('blur', () => show());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  slider.addEventListener('input', () => set(slider.valueAsNumber));
  fields[key] = show;
  show();
}
field('shadeControls', 'width', 'Shade width only', 'mm', 10, 1000, 0.1, 200);
field('lampHeight', 'height', 'Wall height only', 'mm', 5, 1000, 0.1, 200);
field('imageControls', 'targetWidth', 'Image width', 'mm', 5, 5000, 1, 1000);
field('imageControls', 'threshold', 'Threshold', '%', 0, 100, 1);
field('positionControls', 'x', 'Right', 'mm', -5000, 5000, 1, 500);
field('positionControls', 'y', 'Up', 'mm', -5000, 5000, 1, 500);
field('positionControls', 'rotation', 'Rotation', '°', -180, 180, 1);
field('modelControls', 'thickness', 'Wall thickness', 'mm', 0.2, 20, 0.1, 5);

field('mountAngle','armAngle','Arm angle','°',0,360,1);
field('mountAngle','barAngle','Bridge angle','°',0,180,1);
field('mountDims','armWidth','Arm width','mm',1,12,.1);
field('mountDims','seatDepth','Seat depth','mm',1,35,.5);
field('mountDims','barWidth','Bar width','mm',5,35,.05);
field('mountDims','postDia','Post diameter','mm',1,12,.1);
field('mountDims','stemDia','Post diameter','mm',2,12,.1);

// Only reproject changes to the LED. Moving the slider must never change the
// print bitmap, camera framing or the geometry of a paper bridge.
let focusPoint, lightFrame, lightTimer;
const range = byId('emitterRange');
const die = draggable({label:'mm', name:'size', min:0, max:6, step:.01,
  precision:100, click:.1, travel:.5, unit:'mm'}, 'Emitter');
die.b.id = 'emitterNumber';
die.b.className = 'measure';
byId('emitterField').append(die.b);
const shapeControl = pill('dieShape', value => {
  settings.round = value === 'round';
  changeLight(settings.emitter);
});
const exposure = pill('exposure', value => {
  settings.falloff = value === 'falloff';
  changeLight(settings.emitter);
});
function showLight() {
  const size = settings.emitter;
  die.show(size);
  range.value = size;
  range.style.setProperty('--fill', 100 * size / 6 + '%');
  range.setAttribute('aria-valuetext', size + ' mm');
  byId('emitterLabel').textContent = settings.round ? 'Emitter diameter' : 'Emitter width';
  shapeControl(settings.round ? 'round' : 'square', false);
  exposure(settings.falloff ? 'falloff' : 'even', false);
  for (const b of byId('examples').children)
    b.setAttribute('aria-pressed', size === Number(b.dataset.mm) && !(size === .96 && settings.round));
}
showLight();
function inspect(fast = false) {
  if (!art || camera.lampOn === false) return;
  const { shape, light, mask, extent } = art;
  const eyes = image.eyes;
  let center = focusPoint;
  if (!center && eyes) {
    const scale = settings.targetWidth / image.width;
    center = {
      x: settings.x + ((eyes[0][0] + eyes[1][0]) / 2 - image.width / 2) * scale,
      y: settings.y + (image.height / 2 - (eyes[0][1] + eyes[1][1]) / 2) * scale,
    };
  }
  if (!center && isWater()) center = { x: settings.x, y: settings.y + settings.targetWidth * .24 };
  if (!center) {
    const p = art.floor.bounds;
    center = p[Math.floor(p.length * .18) & ~1] || { x:0, y:extent / 2 };
  }
  const span = eyes ? settings.targetWidth * .159 : extent * .45;
  const blur = drawDetail(byId('detail'), art, {...center,span}, fast, camera.mark);
  const target = byId('detailTarget');
  target.disabled = !focusPoint;
  target.textContent = focusPoint ? (eyes ? 'Back to eyes' : 'Reset detail') : (eyes ? 'Ryuk’s eyes' : 'Detail');
  const visible = shape.hit(center.x,center.y,{}).t < 1;
  byId('edgeWidth').textContent = visible ? blur.toFixed(2) + ' mm edge spread' : 'Inside shade';
  const lx = lightAt(mask.height, center.x ** 2 + center.y ** 2, light.cd);
  setText('lightEstimate', settings.falloff && visible ?
    '≈ ' + Number(lx.toPrecision(2)) + ' lx fully open · ' + settings.cd + ' cd LED' : '');
  byId('pickHint').hidden = !!focusPoint;
  setText('emitterLimit', light.width < settings.emitter ?
    'Preview limited to ' + number(light.width) + ' mm to keep the whole source inside the outline.' : '');
}
function reproject(fast) {
  if (!art || !valid || redrawId) return;
  projectLight(art, settings, fast ? 464 : 1280, fast);
  updateMount(fast);
  redraw();
  inspect(fast);
}
function changeLight(value) {
  settings.emitter = value;
  showLight();
  if (!lightFrame) lightFrame = requestAnimationFrame(() => { lightFrame = 0; reproject(true); });
  clearTimeout(lightTimer);
  lightTimer = setTimeout(() => {
    cancelAnimationFrame(lightFrame);
    lightFrame = lightTimer = 0;
    if (!refineTimer) reproject(false);
  }, 125);
}
range.oninput = () => changeLight(range.valueAsNumber);
die.b.oninput = () => changeLight(Number(die.b.dataset.value));
for (const button of byId('examples').children) button.onclick = () => {
  const size = Number(button.dataset.mm);
  if (size === .96) settings.round = false;
  changeLight(size);
};
byId('detailTarget').onclick = () => { focusPoint = null; inspect(); };
byId('detail').title = 'Tap a shadow in the main view to inspect it here. Spread is measured along either table axis.';
let tap;
scene.addEventListener('pointerdown', e => {
  tap = e.isPrimary && e.button === 0 ? { x:e.clientX, y:e.clientY, id:e.pointerId } : null;
});
scene.addEventListener('pointermove', e => {
  if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 3) tap = null;
});
scene.addEventListener('pointerup', e => {
  if (!art || !tap || tap.id !== e.pointerId) return;
  tap = null;
  const box = scene.getBoundingClientRect();
  const lens = sceneLens(box);
  const p = lens.ground(e.clientX-box.left, e.clientY-box.top);
  if (art.rig?.mode==='arms' && camera.placement==='mounted') {
    const button=lens.project({x:0,y:0},art.mask.height+7.53);
    if (button.w>0 && Math.hypot(e.clientX-box.left-button.x,e.clientY-box.top-button.y)<Math.max(9,6*lens.scale/button.w)) return togglePower();
  }
  if (camera.placement==='tray') return;
  if (canSwitch() && (!camera.lampOn || !p || !(art.shape.hit(p.x,p.y,{}).t < 1))) return togglePower();
  if (!p || !(art.shape.hit(p.x,p.y,{}).t < 1) ||
      Math.max(Math.abs(p.x), Math.abs(p.y)) > art.extent) return;
  focusPoint = p;
  inspect();
  if (narrow.matches && byId('settings').hidden) showSettings(true);
  byId('settings').scrollTop = byId('lighting').offsetTop;
});


function thumbnail() {
  const c = byId('thumb'),
    ctx = c.getContext('2d');
  const scale = 88 / Math.max(image.width, image.height);
  const w = scale * image.width,
    h = scale * image.height;
  ctx.fillStyle = image.invert ? '#252528' : '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(image.canvas, (c.width - w) / 2, (c.height - h) / 2, w, h);
  byId('filename').textContent = name;
  byId('imageButton').title = name + ' · Choose another image';
  byId('invert').setAttribute('aria-pressed', String(settings.invert));
}
function updateEditor() {
  if (byId('settings').hidden) return;
  editSpace = drawEditor(plan, outline, selected, editDrag, !valid);
  byId('undo').disabled = backup.length === 0;
  document
    .querySelectorAll('[data-kind]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  const point = outline.vertices?.[selected];
  byId('remove').hidden = !point || outline.vertices.length <= 3;
  byId('hint').textContent = point
    ? 'Point ' + (selected + 1) + ' · ' + number(point.x) + ', ' + number(point.y) + ' mm'
    : outline.radius
      ? 'Drag the rim to change the diameter.'
      : 'Drag corners or light · Tap an edge to add';
}
// The linked controls are absolute measurements of the current design.
// A user may still change only the height or width in the sections below.
const sizeFields = {
  sizePercent: '%', sizeBase: 'mm', sizeWall: 'mm', sizeReach: 'mm', sizeLux: 'lx',
};
const sizeChoices = [...byId('sizeChoices').querySelectorAll('button')];
const opticalFields = { peakCd: 'cd', transmission: 'transmission' };
const params = new URLSearchParams(location.search);
const firstScale = Number(params.get('scale')) / 100;
for (const [id, key] of Object.entries(opticalFields)) {
  const el = byId(id), v = Number(params.get(key));
  if (v >= +el.min && v <= +el.max) settings[key] = v;
  el.value = settings[key];
  el.onchange = () => {
    const v = el.valueAsNumber;
    if (v > 0 && el.validity.valid) settings[key] = v;
    el.value = settings[key];
    saveScale();
    if (art && valid) {
      reproject(false);
      showSize();
    }
  };
  el.onkeydown = e => { if (e.key === 'Enter') el.blur(); };
}
let measures = {}, alignmentDefaults;
function saveScale() {
  const url = new URL(location.href);
  for (const [key, value, initial] of [['scale', settings.scale * 100, 100], ['cd', settings.cd, 121],
      ['transmission', settings.transmission, 90]]) {
    if (activePreset === 'custom' || Math.abs(value - initial) < 1e-8) url.searchParams.delete(key);
    else url.searchParams.set(key, Number(value.toPrecision(9)));
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}
function showSize() {
  const usable = valid && art;
  const { reach, lux, spanX, spanY } = usable ? measure(art, settings, image) : {};
  const spill = reach === Infinity;
  measures = usable ? {
    sizePercent: settings.scale * 100,
    sizeBase: Math.max(art.shape.width, art.shape.depth),
    sizeWall: settings.height, sizeReach: reach, sizeLux: lux,
  } : {};
  for (const id of Object.keys(sizeFields)) {
    const input = byId(id), v = measures[id];
    input.disabled = !Number.isFinite(v) || !v;
    input.placeholder = v === Infinity ? '∞' : '—';
    if (input !== document.activeElement || input.disabled) {
      input.value = input.disabled ? '' : id === 'sizeLux' ? Number(v.toPrecision(4)) : number(v);
    }
  }
  for (const b of sizeChoices) {
    b.disabled = !usable;
    b.setAttribute('aria-pressed', Math.abs(measures.sizePercent - Number(b.dataset.percent)) < .00001);
  }
  byId('sizeSpill').hidden = !spill;
  byId('filmLoss').hidden = !settings.film;
  byId('sizeReadout').textContent = usable
    ? 'Base ' + number(art.shape.width) + ' × ' + number(art.shape.depth) + ' mm' +
      ' · ' + number(art.mask.width) + ' mm around'
    : 'Fix the outline to resize the lamp.';
  const edgeLux = spanX && lightAt(art.mask.height, reach ** 2, art.light.cd);
  setText('tableReadout', spanX ? 'Table ≈ ' + Math.ceil(spanX) + ' × ' + Math.ceil(spanY) +
    ' mm · ' + Number(edgeLux.toPrecision(2)) + ' lx at far edge' : '');
}
function changeSize(id, value) {
  setText('sizeWarning', '');
  if (redrawId || refineTimer) finishPreview();
  const old = measures[id], lux = id === 'sizeLux';
  if (!valid || !art || !old || !Number.isFinite(old)) return;
  const k = lux ? Math.sqrt(old / value) : value / old;
  if (scaleDesign(art.shape, k, id, old)) {
    saveScale();
    refresh();
  }
}
function scaleDesign(shape, k, id = 'sizePercent', old = 100) {
  const lux = id === 'sizeLux';
  const [min, max] = scaleLimits(shape, settings, insert);
  if (!Number.isFinite(k) || k < min - 1e-10 || k > max + 1e-10) {
    const range = lux ? [old / max ** 2, old / min ** 2] : [old * min, old * max];
    setText('sizeWarning', 'Use ' + range.map(v => Number(v.toPrecision(5))).join('–') +
      ' ' + sizeFields[id] + ' for this design.');
    return;
  }
  if (Math.abs(k - 1) < 1e-10) return;
  const next = scaleOutline(outline, k);
  try { checkedShape(next); }
  catch (err) { setText('sizeWarning', err.message); return; }
  outline = next;
  for (const previous of backup) previous.outline = scaleOutline(previous.outline, k);
  settings.scale *= k;
  for (const key of ['height', 'width', 'targetWidth', 'x', 'y']) settings[key] *= k;
  if (insert) {
    for (const key of ['floorWidth', 'floorX', 'floorY']) settings[key] *= k;
    for (const key of ['floorWidth', 'floorX', 'floorY', 'targetWidth', 'x', 'y'])
      alignmentDefaults[key] = designs[activePreset].config[key] * settings.scale;
    updateTarget();
    updateInsert();
  }
  if (focusPoint) { focusPoint.x *= k; focusPoint.y *= k; }
  if (camera.scale) {
    camera.scale /= k;
    camera.distance *= k;
  }
  for (const show of Object.values(fields)) show();
  return true;
}
for (const id of Object.keys(sizeFields)) {
  const el = byId(id);
  el.onchange = () => changeSize(id, el.valueAsNumber);
  el.onblur = () => {
    const v = measures[id];
    if (Number.isFinite(v) && v) el.value = id === 'sizeLux' ? Number(v.toPrecision(4)) : number(v);
  };
  el.onkeydown = e => {
    if (e.key === 'Enter') el.blur();
    if (e.key === 'Escape') { el.onblur(); el.blur(); }
  };
}
for (const b of sizeChoices) b.onclick = () => changeSize('sizePercent', Number(b.dataset.percent));

function finishPreview() {
  cancelAnimationFrame(redrawId);
  clearTimeout(refineTimer);
  redrawId = refineTimer = 0;
  refresh();
}

function checkedShape(source) {
  const shape = makeShape(source);
  if (shape.width < 9.999 || shape.width > 1000.001 || shape.maxR > 1500 || shape.perimeter > 12000)
    throw Error('Use a width of 10–1,000 mm, a radius up to 1,500 mm and a perimeter up to 12 m.');
  return shape;
}
function drawBaseDetail() {
  if (!art || camera.lampOn !== false) return;
  const { width } = art.shape;
  byId('baseSize').textContent = number(width) + ' × ' + number(art.shape.depth) + ' mm';
  const scale = Math.min(boatCrop.clientWidth / width, boatCrop.clientHeight *
    (camera.placement==='tray' ? .91 : 2.25) / art.shape.depth);
  if (scale > 0) drawStage(boatCrop, art, { top: true, scale, zoom: 1, lampOn: false, placement:camera.placement });
}
function redraw() {
  if (!art) return;
  drawStage(scene, art, camera);
  if (camera.lampOn === false) drawBaseDetail();
  else drawStrip(template, art);
}
function refresh(fine = true) {
  let shape;
  try {
    shape = checkedShape(outline);
    valid = true;
    setText('validation', '');
  } catch (err) {
    valid = false;
    setText('validation', err.message);
    setText('previewMessage', 'Invalid outline · Showing the last valid shade');
    byId('exportButton').disabled = true;
  }
  updateEditor();
  if (!valid) { showSize(); return; }
  const mask = makeMask(shape, image, settings, !fine);
  art = prepare(shape, mask, settings, image, fine ? 1280 : 520);
  positionInsert();
  updateMount(!fine);
  if (fine) showSize();
  inspect(!fine);
  byId('cutLabel').textContent = mask.film ? 'Clear film' : 'Cut out';
  if (!camera.scale) fitView(scene, art, camera);
  setText(
    'previewMessage',
    mask.count
      ? ''
      : 'No light reaches the image. Adjust the image size, position, or threshold, or try Invert.',
  );
  byId('exportButton').disabled = !mask.count;
  byId('dimensions').textContent = number(mask.width) + ' × ' + number(mask.height) + ' mm';
  const marks = folds(shape);
  byId('inward').hidden = !marks.some((f) => f.inward);
  byId('outward').hidden = !marks.some((f) => !f.inward);
  setText(
    'bridges',
    mask.bridges ? mask.bridges + ' support' + (mask.bridges === 1 ? '' : 's') + ' added' : '',
  );
  redraw();
}
function schedule() {
  if (!redrawId)
    redrawId = requestAnimationFrame(() => {
      redrawId = 0;
      refresh(false);
    });
  clearTimeout(refineTimer);
  refineTimer = setTimeout(() => {
    refineTimer = 0;
    refresh(true);
  }, 160);
}

const noteCamera = { ...initialCamera, pitch: 0.15 };
const waterCamera = { ...initialCamera, top: true };
const designs = {
  'death-note': { title: 'Death Note', config: note, outline: notebook, camera: noteCamera,
    layers: ['Ryuk', 'Light'], load: () => artwork() },
  raised: { title: 'Ryuk · Raised', config: raised, outline: notebook, camera: noteCamera,
    layers: ['Ryuk', 'Light'], load: () => artwork(true) },
  'still-water': { title: 'Still Water', config: lake, outline: lakeOutline, camera: waterCamera,
    layers: ['Shade', 'Boat'], load: () => loadPair('./still-water-lake.png', './still-water-boat.png') },
};
let insert = null, action = 'orbit', activePreset = 'sunburst';
const isWater = () => activePreset === 'still-water';
const power = byId('power'), baseZoom = byId('baseZoom');
// A stored lamp has no overhead hardware. The separate "On rim" state
// deliberately permits inspection with the LED off as well as on.
const hasMount = () => settings.mount !== 'none';
const canSwitch = () => isWater() || hasMount();
const abbr = p => p>0 && p<.0005 ? '<0.05%' : (100*p).toFixed(1)+'%';
const mountFields = {
  arms:['armAngle','armWidth','seatDepth'],
  bridge:['barAngle','barWidth','postDia'],
  stem:['stemDia'],
  none:[],
};
const mountChoice = pill('mount', mode => {
  if (mode===settings.mount) return;
  settings.mount=mode;
  camera.placement='mounted';
  camera.mark=false;
  if (!canSwitch()) showPower(true);
  renderMount();
});
const positionChoice=pill('lightPosition', value=>{
  if (value==='tray' && !art?.rig?.stored.length) {
    positionChoice(camera.placement,false);
    return;
  }
  camera.placement=value;
  if (value!=='mounted') { camera.mark=false; showPower(false); }
  if (value==='tray') setAction('orbit');
  updateMount();
  redraw();
});
byId('resetMount').onclick=()=>{
  Object.assign(settings, hardwareDefaults);
  for (const key of Object.keys(hardwareDefaults)) fields[key]();
  camera.mark=false;
  renderMount();
};
byId('markShadow').onclick=()=>{
  camera.mark=!camera.mark;
  if (camera.mark) { camera.placement='mounted'; showPower(true); }
  updateMount(); redraw(); inspect();
};
function renderMount(){
  if (!art || !valid) return;
  if (redrawId || refineTimer) return finishPreview();
  clearTimeout(lightTimer);
  cancelAnimationFrame(lightFrame);
  lightTimer=lightFrame=0;
  reproject(false);
}
function saveMount(){
  const url=new URL(location.href);
  const set=(name,value)=>value==null?url.searchParams.delete(name):url.searchParams.set(name,value);
  const mode=settings.mount;
  set('mount',mode===(isWater()?'arms':'none')?null:mode);
  set('place',mode==='arms' ? camera.placement : null);
  set('lit',canSwitch() ? Number(camera.lampOn) : null);
  set('shadows',camera.mark ? '1' : null);
  for(const [name,value] of Object.entries(hardwareDefaults))
    set(name,mountFields[mode].includes(name)&&settings[name]!==value?settings[name]:null);
  if(url.href!==location.href)history.replaceState(history.state,'',url);
}
function updateMount(fast=false){
  if(!art)return;
  const { rig,light,shape }=art, mode=settings.mount;
  const arms=mode==='arms';
  if(camera.placement==='tray'&&!rig?.stored.length)camera.placement='stowed';
  const tray=camera.placement==='tray', stowed=camera.placement==='stowed';
  mountChoice(mode,false);
  byId('lakeTools').hidden=!canSwitch();
  byId('lightPosition').hidden=!arms;
  byId('lightPosition').querySelector('[data-value=tray]').disabled=!rig?.stored.length;
  positionChoice(camera.placement,false);
  byId('mountReadings').hidden=!rig;
  byId('resetMount').hidden=!rig;
  byId('mountAngle').hidden=mode==='stem';
  byId('baseDetailTitle').textContent=tray?'Storage insert':'Base close-up';
  byId('tool').hidden=!insert || tray;
  byId('markShadow').setAttribute('aria-pressed',String(!!camera.mark));
  byId('markShadow').hidden=tray||stowed;
  byId('unlitHint').textContent = tray ? 'Switch on to move the light from the tray to the rim.' :
    'Press Space or tap the power button to switch the light on.';
  for (const key of Object.keys(hardwareDefaults))
    byId(key).closest('.field').hidden=!mountFields[mode].includes(key);
  if(!fast)saveMount();
  if(!rig)return;
  const seated=!tray&&!stowed;
  if(!fast) {
    rig.covered ??= coverage(shape,rig.mounted);
    rig.stowedCoverage ??= coverage(shape,rig.display);
    byId('obscured').textContent=abbr(seated?rig.covered:rig.stowedCoverage);
  }
  byId('blocked').textContent=seated && art.mask.count ? abbr(light.loss) : '—';
  let info, note, warning='';
  if(arms) {
    const lengths=rig.legs.map(l=>number(l.end));
    const length=new Set(lengths).size===1 ? lengths[0]+' mm per arm' : lengths.join(' / ')+' mm';
    const storage=rig.turn!==null ? 'Turn '+rig.turn+'° to store in a 12 mm tray.' : '';
    info=tray ? 'Open storage base · '+rig.turn+'° from the mounted position. The printed floor lifts off.' :
         stowed ? (storage ? 'Light stored below the print. The three seats stay on the rim.' : 'Light removed and stored separately.') :
         '16 mm LED board · 22 mm hub · '+length+' from center.';
    if (seated && camera.mark && !light.loss) info+=' The seats miss every lit ray sampled.';
    if (rig.turn===null)warning='The rigid arms do not fit this outline. Try another angle or store separately.';
    note='Reinforce the rim at the three slotted seats. The switch faces up. A lead can run along one arm to an external driver. '+storage+
      ' Remove the tray during projection so the printed floor stays level with the table.';
  } else if(mode==='bridge') {
    info=number(rig.span)+' mm aluminum span with a 16 mm board and two vertical supports.';
    note='The bar sits above the emitter. Its posts reach the floor and can block the projected image.';
  } else {
    info='Center post with a clear tip, inspired by Lumos.';
    note='This assumes a light that can emit around a clear 6 mm tip. The post would obstruct a downward LED mounted flush against it. Dimensions are illustrative.';
  }
  if(rig.minRadius<14||settings.height<10)warning='This outline is too small for the modeled hardware.';
  setText('rigText',info);
  setText('fitWarning',warning);
  setText('buildHint',note);
}
function initialMount(value,initial){
  const mode=initial?params.get('mount'):null;
  settings.mount=Object.hasOwn(mountFields,mode)?mode:value==='still-water'?'arms':'none';
  if(initial)for(const key of mountFields[settings.mount]){
    const el=byId(key),v=Number(params.get(key));
    if(params.has(key)&&v>=+el.min&&v<=+el.max)settings[key]=v;
  }
  const place=initial?params.get('place'):null;
  const powered=initial&&params.has('lit')?params.get('lit')==='1':value!=='still-water';
  camera.placement=settings.mount!=='arms'?'mounted':
    ['mounted','tray','stowed'].includes(place)?place:powered?'mounted':'stowed';
  camera.mark=initial&&hasMount()&&powered&&camera.placement==='mounted'&&params.get('shadows')==='1';
  return camera.placement==='mounted' && powered;
}

function showPower(on) {
  camera.lampOn = on;
  power.setAttribute('aria-pressed', String(on));
  power.querySelector('span').textContent = on ? 'Lamp on' : 'Lamp off';
  byId('lightDetail').hidden = !on;
  byId('unlitHint').hidden = on;
  byId('boatDetail').hidden = on;
  byId('filmStrip').hidden = !on;
}
function togglePower() {
  if (!canSwitch() || !art) return;
  camera.placement='mounted';
  showPower(!camera.lampOn);
  if(!camera.lampOn)camera.mark=false;
  updateMount();
  redraw();
  if (camera.lampOn) inspect();
}
power.onclick = togglePower;
window.addEventListener('keydown', e => {
  if (!canSwitch() || e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey ||
      (e.target !== document.body && e.target !== scene) || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if (!e.repeat) togglePower();
});

// Only an explicit zoom request changes framing. A reveal preserves the
// current angle, registration and magnification, even in close-up.
let previousZoom;
function baseFocus(active) {
  baseZoom.setAttribute('aria-pressed', String(active));
  const label = active ? 'Full view' : camera.top ? 'Inspect base' : 'Inspect gobo';
  baseZoom.querySelector('span').textContent = label;
  baseZoom.title = label;
  baseZoom.setAttribute('aria-label', label);
  if (!active) previousZoom = undefined;
}
baseZoom.onclick = () => {
  if (!canSwitch() || !art) return;
  if (previousZoom === undefined) {
    previousZoom = camera.zoom;
    const extra = art.rig ? 6 : 0;
    const rise = camera.placement==='tray' ? 6 : art.mask.height/2+extra*2;
    const radius = camera.top ? art.shape.maxR+extra : Math.hypot(art.shape.maxR+extra, rise);
    let available = Math.min(scene.clientWidth - 30, scene.clientHeight - 118);
    if (!camera.top) {
      // The power and close-up buttons stack along the right on phones.
      // Keep the gobo clear of the nearest corner even on a diagonal orbit.
      const frame = scene.getBoundingClientRect(), tools = byId('lakeTools').getBoundingClientRect();
      const dx = Math.max(0, tools.left - frame.left - frame.width / 2);
      const dy = Math.max(0, tools.top - frame.top - frame.height / 2 - 6);
      available = Math.min(available, 2 * Math.hypot(dx, dy) - 12);
    }
    const fit = available / (2 * radius * camera.scale);
    const perspective = !camera.top && camera.projection === 'perspective';
    camera.zoom = clamp(perspective ? fit / Math.hypot(1, fit * radius / camera.distance) : fit, .01, 50);
    baseFocus(true);
  } else {
    camera.zoom = previousZoom;
    baseFocus(false);
  }
  scheduleCamera();
};
const selectTool = pill('tool', value => {
  if (value === 'orbit' && camera.top) switchView('angle');
  else setAction(value);
});
function setAction(value) {
  action = value;
  selectTool(action, false);
  scene.classList.toggle('moving', action !== 'orbit');
  for (const row of byId('alignment').children)
    row.toggleAttribute('data-active', row.dataset.layer === action);
}
const eyes = pill('eyes', value => {
  settings.red = value === 'red';
  schedule();
});
const medium = pill('medium', value => {
  settings.film = value === 'film';
  schedule();
});
function positionInsert() {
  art.inlay = insert && {
    floor: insert, x: settings.floorX, y: settings.floorY, extent: settings.floorWidth / 2,
    water: isWater(),
  };
}
let updateTarget, updateInsert;
function setupAlignment({ layers, config }) {
  alignmentDefaults = { ...config };
  const host = byId('alignment');
  host.replaceChildren();
  const [target, base] = layers;
  byId('tool').querySelector('[data-value="ryuk"]').textContent = 'Move ' + target;
  byId('tool').querySelector('[data-value="light"]').textContent = 'Move ' + base;
  updateTarget = alignment(host, target, 'ryuk', settings, ['x', 'y', 'targetWidth'], alignmentDefaults, () => {
    updateTarget();
    schedule();
  });
  updateInsert = alignment(host, base, 'light', settings, ['floorX', 'floorY', 'floorWidth'], alignmentDefaults, () => {
    updateInsert();
    positionInsert();
    scheduleCamera();
  });
  updateTarget();
  updateInsert();
}

function displayPreset(value, powered) {
  activePreset = value;
  const design = designs[value];
  byId('preset').value = value;
  const url = new URL(location.href);
  if (design) url.searchParams.set('preset', value);
  else url.searchParams.delete('preset');
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  for (const id of ['tool', 'alignment', 'noteOptions', 'saveFloor']) byId(id).hidden = !design;
  for (const id of ['lakeTools', 'lakeInfo', 'lakeKit']) byId(id).hidden = !isWater();
  byId('eyes').closest('.line').hidden = isWater();
  byId('gesture').hidden = byId('targetSection').hidden = !!design;
  (design ? byId('noteControls') : byId('imageControls')).append(byId('threshold').closest('.field'));
  showPower(powered ?? !isWater());
  baseFocus(false);
  if (design) {
    byId('designName').textContent = design.title;
    setupAlignment(design);
    eyes(settings.red ? 'red' : 'white', false);
    medium(settings.film ? 'film' : 'paper', false);
  }
  setAction(camera.top && !design ? 'ryuk' : 'orbit');
}

function applyPreset(value, data, scale = 1, initial = false) {
  clearTimeout(refineTimer);
  cancelAnimationFrame(redrawId);
  redrawId = refineTimer = 0;
  focusPoint = null;
  const design = designs[value];
  Object.assign(settings, defaults, design?.config, { scale: 1 });
  const powered=initialMount(value,initial);
  setText('sizeWarning', '');
  showLight();
  insert = data?.floor || null;
  image = data ? { ...bitmap(data.target), filters: data.filters, eyes: data.eyes } : bitmap(example());
  name = design ? design.layers[0] : 'Sunburst';
  outline = design ? design.outline() : preset('hexagon', settings.width);
  kind = design ? 'custom' : 'hexagon';
  selected = -1;
  backup.length = 0;
  byId('sample').hidden = true;
  byId('settings').scrollTop = 0;
  for (const show of Object.values(fields)) show();
  thumbnail();
  Object.assign(camera, design?.camera || initialCamera, { scale: 0 });
  if(initial && params.get('view')==='3d')camera.top=false;
  displayPreset(value,powered);
  if (scale) scaleDesign(checkedShape(outline), scale);
  saveScale();
  byId('projection').hidden = camera.top;
  switchView(camera.top ? 'top' : 'angle', false);
  byId('gesture').textContent = orbitHint();
  refresh();
  if(initial && params.get('inspect')==='1')baseZoom.click();
}
async function loadPreset(value, scale = 1, initial = false) {
  const request = ++imageRequest;
  const design = designs[value];
  if (!design) {
    scene.removeAttribute('aria-busy');
    return applyPreset('sunburst');
  }
  scene.setAttribute('aria-busy', 'true');
  try {
    const data = await design.load();
    if (request !== imageRequest) return;
    applyPreset(value, data, scale, initial);
  } catch (err) {
    if (request !== imageRequest) return;
    if (!art) applyPreset('sunburst');
    else byId('preset').value = activePreset;
    console.error(err);
    message('The ' + design.title + ' artwork could not load. Try again.');
  } finally {
    if (request === imageRequest) scene.removeAttribute('aria-busy');
  }
}
byId('preset').onchange = e => loadPreset(e.target.value);
byId('resetPreset').onclick = () => loadPreset(byId('preset').value);

function resetPosition() {
  for (const key of ['x', 'y', 'rotation']) {
    settings[key] = 0;
    fields[key]();
  }
  schedule();
}
function useImage(source, filename, isExample) {
  insert = null;
  focusPoint = null;
  Object.assign(settings, { white: false, film: false, red: false, raised: false });
  settings.scale = 1;
  setText('sizeWarning', '');
  camera.placement='mounted';
  camera.mark=false;
  displayPreset(isExample ? 'sunburst' : 'custom');
  saveScale();
  fields.targetWidth();
  image = bitmap(source);
  name = filename;
  settings.invert = image.invert;
  settings.threshold = 50;
  fields.threshold();
  byId('sample').hidden = isExample;
  resetPosition();
  thumbnail();
}
async function openImage(file) {
  if (!file) return;
  if (
    !/^image\/(png|jpeg|webp|gif|bmp|x-ms-bmp|avif)$/i.test(file.type) &&
    !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
  ) {
    message('Choose a PNG, JPEG, BMP, GIF, WebP or AVIF bitmap.');
    return;
  }
  const request = ++imageRequest;
  scene.removeAttribute('aria-busy');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (request === imageRequest) useImage(img, file.name, false);
  } catch {
    if (request === imageRequest) {
      if (!art) applyPreset('sunburst');
      else byId('preset').value = activePreset;
      message('This image could not be opened. Try a PNG or JPEG.');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
byId('uploadButton').onclick = byId('imageButton').onclick = () => byId('file').click();
byId('file').onchange = (e) => {
  openImage(e.target.files[0]);
  e.target.value = '';
};
byId('sample').onclick = () => {
  imageRequest++;
  useImage(example(), 'Sunburst', true);
};
byId('center').onclick = resetPosition;
byId('invert').onclick = () => {
  settings.invert = !settings.invert;
  thumbnail();
  schedule();
};
window.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  byId('drop').hidden = false;
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) byId('drop').hidden = true;
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  byId('drop').hidden = true;
  if (!document.querySelector('dialog[open]')) openImage(e.dataTransfer.files[0]);
});
window.addEventListener('paste', (e) => {
  if (e.clipboardData.files.length && !document.querySelector('dialog[open]'))
    openImage(e.clipboardData.files[0]);
});

function remember() {
  backup.push({ outline: structuredOutline(outline), kind });
  if (backup.length > 50) backup.shift();
}
function structuredOutline(source) {
  return source.radius ? { radius: source.radius } : { vertices: source.vertices.map((p) => ({ ...p })) };
}
function syncWidth() {
  if (outline.radius) settings.width = 2 * outline.radius;
  else {
    const xs = outline.vertices.map((p) => p.x);
    settings.width = Math.max(...xs) - Math.min(...xs);
  }
  fields.width();
}
function resetOutline(next, newKind) {
  outline = next;
  kind = newKind;
  selected = -1;
  syncWidth();
  schedule();
}
document.querySelectorAll('[data-kind]').forEach((b) => {
  b.onclick = () => {
    remember();
    resetOutline(preset(b.dataset.kind, clamp(settings.width, 10, 1000)), b.dataset.kind);
  };
});
byId('undo').onclick = () => {
  const previous = backup.pop();
  if (previous) resetOutline(previous.outline, previous.kind);
};
function removePoint() {
  if (selected < 0 || !outline.vertices || outline.vertices.length <= 3) return;
  remember();
  outline.vertices.splice(selected, 1);
  resetOutline(outline, 'custom');
}
byId('remove').onclick = removePoint;
function localPoint(e) {
  const rect = plan.getBoundingClientRect(),
    scale = editSpace.scale;
  return {
    x: (e.clientX - rect.left - rect.width / 2) / scale,
    y: -(e.clientY - rect.top - rect.height / 2) / scale,
  };
}
function nearestEdge(p, vertices) {
  let best = { distance: Infinity };
  vertices.forEach((a, i) => {
    const b = vertices[(i + 1) % vertices.length];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    const x = a.x + t * dx,
      y = a.y + t * dy;
    const distance = Math.hypot(p.x - x, p.y - y);
    if (distance < best.distance) best = { distance, i, x, y };
  });
  return best;
}
plan.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || editDrag) return;
  const p = localPoint(e),
    radius = editSpace.radius,
    margin = (e.pointerType === 'touch' ? 16 : 9) / editSpace.scale;
  const drag = { radius, id: e.pointerId, original: p, stored: false };
  if (outline.radius) {
    if (Math.abs(Math.hypot(p.x, p.y) - outline.radius) > margin * 1.5) return;
  } else {
    let nearest = margin;
    selected = -1;
    outline.vertices.forEach((v, i) => {
      const dist = Math.hypot(v.x - p.x, v.y - p.y);
      if (dist < nearest) {
        nearest = dist;
        selected = i;
      }
    });
    if (selected < 0 && Math.hypot(p.x, p.y) <= margin) {
      drag.originalPoints = outline.vertices;
    } else if (selected < 0) {
      const edge = nearestEdge(p, outline.vertices);
      if (edge.distance > margin) {
        updateEditor();
        return;
      }
      if (outline.vertices.length >= 1024) {
        message('Use up to 1,024 corners.');
        return;
      }
      remember();
      drag.stored = true;
      selected = edge.i + 1;
      outline.vertices.splice(selected, 0, { x: edge.x, y: edge.y });
      kind = 'custom';
      schedule();
    }
    if (selected >= 0) drag.start = { ...outline.vertices[selected] };
  }
  editDrag = drag;
  plan.setPointerCapture(e.pointerId);
  updateEditor();
});
plan.addEventListener('pointermove', (e) => {
  if (!editDrag || editDrag.id !== e.pointerId) return;
  const p = localPoint(e),
    drag = editDrag;
  const dx = p.x - drag.original.x,
    dy = p.y - drag.original.y;
  if (!drag.stored && Math.hypot(dx, dy) * editSpace.scale < 1.5) return;
  if (!drag.stored) {
    remember();
    drag.stored = true;
  }
  if (outline.radius) outline.radius = clamp(Math.hypot(p.x, p.y), 5, 500);
  else if (drag.originalPoints) {
    drag.lightX = dx;
    drag.lightY = dy;
    outline.vertices = drag.originalPoints.map((v) => ({ x: v.x - dx, y: v.y - dy }));
    kind = 'custom';
  } else {
    outline.vertices[selected] = { x: drag.start.x + dx, y: drag.start.y + dy };
    kind = 'custom';
  }
  syncWidth();
  schedule();
});
plan.addEventListener('lostpointercapture', () => {
  editDrag = null;
  updateEditor();
});
plan.addEventListener('keydown', (e) => {
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    removePoint();
  }
  if (e.key === 'Escape') {
    selected = -1;
    updateEditor();
  }
  if (e.key === 'Enter') byId('edit').click();
});
byId('edit').onclick = () => {
  const circle = outline.radius ? makeShape(outline) : null;
  const vertices =
    outline.vertices || Array.from({ length: 32 }, (_, i) => circle.at((circle.perimeter * i) / 32));
  byId('pointsHeading').textContent = circle ? 'Convert circle to polygon' : 'Edit outline';
  byId('coordinates').value = vertices.map((p) => number(p.x) + ', ' + number(p.y)).join('\n');
  setText('pointError', '');
  byId('pointsDialog').showModal();
};
byId('applyPoints').onclick = () => {
  try {
    const values = byId('coordinates')
      .value.trim()
      .split(/\n|;/)
      .filter((line) => line.trim());
    if (values.length > 1024) throw Error('Use up to 1,024 corners.');
    const vertices = values.map((line, i) => {
      const coords = line.trim().split(/\s*,\s*|\s+/);
      if (coords.length !== 2 || coords.some((s) => !s || !Number.isFinite(Number(s))))
        throw Error('Check the x, y pair on line ' + (i + 1) + '.');
      return { x: Number(coords[0]), y: Number(coords[1]) };
    });
    if (vertices.length > 3 && vertices[0].x === vertices.at(-1).x && vertices[0].y === vertices.at(-1).y)
      vertices.pop();
    checkedShape({ vertices });
    remember();
    resetOutline({ vertices }, 'custom');
    byId('pointsDialog').close();
  } catch (err) {
    setText('pointError', err.message);
  }
};

pill('projection', (value) => {
  camera.projection = value;
  drawStage(scene, art, camera);
});
const orbitHint = () => narrow.matches ? 'Drag to look around · Pinch to zoom' : 'Drag to look around · Scroll to zoom';
const switchView = pill('view', (value) => {
  camera.top = value === 'top';
  if (canSwitch()) baseFocus(previousZoom !== undefined);
  byId('projection').hidden = camera.top;
  setAction(camera.top && !insert ? 'ryuk' : 'orbit');
  byId('gesture').textContent = camera.top && !insert ? 'Drag to position image' : orbitHint();
  drawStage(scene, art, camera);
});
function aim(yaw, pitch) {
  orbit(camera, yaw, pitch);
  if (camera.top) switchView('angle');
}
byId('resetView').onclick = () => {
  if (!art) return;
  baseFocus(false);
  Object.assign(camera, designs[activePreset]?.camera || initialCamera);
  fitView(scene, art, camera);
  switchView(camera.top ? 'top' : 'angle');
};
const fingers = new Map();
let gesture, cameraFrame, pendingFinger;
// Pointer events arrive one finger at a time. Sample a pair together, or
// flush a lone update at the next frame, new sample or end of the gesture.
function flushPair() {
  if (!pendingFinger) return;
  pendingFinger = null;
  gesture(action === 'orbit');
}
function sceneLens(rect) {
  return view(camera, camera.scale * camera.zoom, rect.width / 2, rect.height / 2 + 6, art.mask.height);
}
function scheduleCamera() {
  if (cameraFrame) return;
  cameraFrame = requestAnimationFrame(() => {
    cameraFrame = 0;
    flushPair();
    drawStage(scene, art, camera);
    if (camera.lampOn === false) drawBaseDetail();
  });
}
function setZoom(zoom) {
  if (previousZoom !== undefined) baseFocus(false);
  camera.zoom = clamp(zoom, 0.01, 50);
}
// Anchor both angles to the start of the gesture, never to the pointer's
// polar angle. A return to the starting point restores the same camera pose.
function cameraDrag(pointers, rect) {
  if (!pointers.size || pointers.size > 2) return null;
  const [a, b] = pointers.values();
  const { zoom } = camera;
  const yaw = camera.top ? 0 : camera.yaw, pitch = camera.top ? 0 : camera.pitch;
  const startX = a.x, startY = a.y;
  const radians = 1.5 / clamp(Math.min(rect.width, rect.height) * .43, 115, 320);
  const tilt = dy => aim(yaw, pitch - dy * radians);
  if (b) {
    const otherY = b.y;
    const gap = () => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const startGap = gap();
    const slop = Math.min(startGap / 4, clamp(startGap * 0.05, 8, 16));
    let lock = null;
    return (allowTilt) => {
      const span = gap();
      const dy = a.y - startY, other = b.y - otherY;
      const sharedY = dy * other > 0 ? Math.sign(dy) * Math.min(Math.abs(dy), Math.abs(other)) : 0;
      // The first threshold crossed owns this pair, even on the way back.
      // If both cross in one sample, take the larger movement.
      if (!lock) {
        const pinch = Math.abs(span - startGap);
        const slide = allowTilt ? Math.abs(sharedY) : 0;
        if (Math.max(pinch, slide) <= slop) return;
        lock = slide > pinch ? 'tilt' : 'zoom';
      }
      if (lock === 'zoom') {
        const reference = clamp(span, startGap - slop, startGap + slop);
        setZoom(zoom * (span / reference));
      } else if (allowTilt) {
        tilt(sharedY - clamp(sharedY, -slop, slop));
      }
    };
  }
  return () => {
    const dx = a.x - startX, dy = a.y - startY;
    if (tap) return false;
    aim(yaw + (a.shift ? 0 : dx * radians), pitch - dy * radians);
  };
}
// Wait briefly for a second contact. Keep the original grab point for a
// real orbit, including a quick swipe that ends before the timer fires.
function deferTouchOrbit(pointer, drag, redraw) {
  const { x, y } = pointer;
  let dragging = false;
  let timer = setTimeout(() => move.finish(true), 100);
  function move() {
    if (timer || (!dragging && Math.hypot(pointer.x - x, pointer.y - y) < 8)) return false;
    dragging = true;
    drag();
    return true;
  }
  move.finish = commit => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    if (commit && move()) redraw();
  };
  return move;
}
function beginGesture(event) {
  gesture?.finish?.(event.type === 'pointerup');
  flushPair();
  // A trailing finger can join another pair, but only a new touch starts orbit.
  if (event.type !== 'pointerdown' && fingers.size === 1) {
    gesture = null;
    return;
  }
  gesture = cameraDrag(fingers, scene.getBoundingClientRect());
  if (action === 'orbit' && fingers.size === 1 && event.pointerType === 'touch') {
    gesture = deferTouchOrbit(fingers.get(event.pointerId), gesture, scheduleCamera);
  }
}
scene.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  scene.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, shift: e.shiftKey });
  beginGesture(e);
});
function releaseFinger(e) {
  if (fingers.delete(e.pointerId)) beginGesture(e);
}
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  scene.addEventListener(event, releaseFinger);
}
scene.addEventListener('pointermove', (e) => {
  const p = fingers.get(e.pointerId);
  if (!p || !art) return;
  if (pendingFinger === p) flushPair();
  const { x: prevX, y: prevY } = p;
  p.x = e.clientX;
  p.y = e.clientY;
  if (!gesture) return;
  if (fingers.size === 2) {
    if (pendingFinger) flushPair();
    else pendingFinger = p;
  } else if (action === 'orbit') {
    if (gesture() === false) return;
  } else {
    if (canSwitch() && tap) return;
    if (camera.placement==='tray') return;
    if (action === 'ryuk' && camera.lampOn === false) togglePower();
    const rect = scene.getBoundingClientRect();
    const lens = sceneLens(rect);
    const from = lens.ground(prevX - rect.left, prevY - rect.top);
    const to = lens.ground(e.clientX - rect.left, e.clientY - rect.top);
    if (!from || !to) return;
    const floor = action === 'light';
    const [x, y] = floor ? ['floorX', 'floorY'] : ['x', 'y'];
    settings[x] = clamp(settings[x] + to.x - from.x, -5000, 5000);
    settings[y] = clamp(settings[y] + to.y - from.y, -5000, 5000);
    if (floor) {
      updateInsert();
      positionInsert();
    } else {
      if (insert) updateTarget();
      else { fields.x(); fields.y(); }
      schedule();
      return;
    }
  }
  scheduleCamera();
});
scene.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? scene.clientHeight : 1;
    setZoom(camera.zoom * Math.exp(-e.deltaY * unit * 0.0018));
    scheduleCamera();
  },
  { passive: false },
);
scene.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'].includes(e.key)) return;
  e.preventDefault();
  if (e.key === '0') return byId('resetView').click();
  if (e.key.startsWith('Arrow')) {
    const yaw = camera.top ? 0 : camera.yaw, pitch = camera.top ? 0 : camera.pitch;
    aim(yaw + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * .08,
        pitch + (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0) * .08);
  } else setZoom(camera.zoom * (e.key === '-' ? 1 / 1.1 : 1.1));
  scheduleCamera();
});
function showSettings(open, save = false) {
  byId('settings').hidden = !open;
  byId('settingsButton').setAttribute('aria-expanded', String(open));
  byId('scrim').hidden = !open || !narrow.matches;
  if (save) {
    try {
      localStorage.setItem('shadow-lamp.panel.v1', String(open));
    } catch {}
    if (narrow.matches) byId(open ? 'closeSettings' : 'settingsButton').focus();
  }
  if (open) updateEditor();
}
function panelPreference() {
  let saved;
  try {
    saved = localStorage.getItem('shadow-lamp.panel.v1');
  } catch {}
  showSettings(saved == null ? !narrow.matches : saved === 'true');
}
byId('settingsButton').onclick = () => showSettings(byId('settings').hidden, true);
byId('scrim').onclick = byId('closeSettings').onclick = () => showSettings(false, true);
narrow.addEventListener('change', () => {
  panelPreference();
  switchView(camera.top ? 'top' : 'angle');
});
window.addEventListener('keydown', (e) => {
  if (
    e.key === 'Escape' &&
    narrow.matches &&
    !byId('settings').hidden &&
    !document.querySelector('dialog[open]')
  )
    showSettings(false, true);
});
document
  .querySelectorAll('[data-close]')
  .forEach((button) => (button.onclick = () => button.closest('dialog').close()));

const exportInfo = ['pdf', 'svg', 'stl'].map(type => byId(type + 'Info').textContent);
function updateExport() {
  if (!art) return;
  const filmInfo = [
    'Print at actual size on clear film. The black areas block light. Leave the white areas clear.',
    'Full-size film template. The openings are transparent. Fold guides are in their own group.',
    'STL adds supports for floating pieces. Select Paper in the wall settings to preview those supports.',
  ];
  ['pdf', 'svg', 'stl'].forEach((type, i) => {
    byId(type + 'Info').textContent = (art.mask.film ? filmInfo[i] : exportInfo[i]) +
      (settings.red ? ' Apply the red eye film separately.' : '');
  });
  let error = '';
  if (format === 'stl') {
    try {
      innerShape(art.shape, settings.thickness);
    } catch (err) {
      error = err.message;
    }
  }
  byId('save').disabled = Boolean(error);
  setText('exportError', error);
  byId('save').querySelector('span').textContent = 'Download ' + format.toUpperCase();
  const size =
    format === 'stl'
      ? [art.shape.width, art.shape.depth, settings.height]
      : [art.mask.width, settings.height];
  const base = art.shape;
  byId('exportSize').textContent = (format === 'stl' ? '' : 'Strip ') + size.map(number).join(' × ') + ' mm' +
    (format === 'pdf' ? ' · Base ' + number(base.width) + ' × ' + number(base.depth) + ' mm' : '');
  byId('lakeKit').hidden = !isWater() || Math.abs(settings.scale - 1) > 1e-9 || format !== 'pdf' || paper !== 'letter';
  if (format === 'pdf') {
    const [walls, floor] = printLayout(base, art.mask, paper, art.inlay);
    const count = n => n + (n === 1 ? ' sheet' : ' sheets');
    byId('sheetCount').textContent = !floor ? '1 sheet · Shade and footprint' :
      count(walls.pages) + (art.mask.film ? ' of film' : ' for walls') + ' + ' +
      count(floor.pages) + (art.inlay ? ' of matte paper' : ' for base');
    if (art.inlay) byId('pdfInfo').textContent += ' Print the aligned base on matte paper at 100%. Check the 50 mm line.';
  }
  document.querySelectorAll('[data-format]').forEach((el) => (el.hidden = el.dataset.format !== format));
}
pill('formats', (value) => {
  format = value;
  updateExport();
});
pill('papers', (value) => {
  paper = value;
  updateExport();
});
byId('exportButton').onclick = () => {
  if (redrawId || refineTimer) finishPreview();
  if (!valid || !art?.mask.count) return;
  byId('exportDialog').showModal();
  updateExport();
};
const types = { pdf: 'application/pdf', svg: 'image/svg+xml', stl: 'model/stl' };
function saveBlob(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
byId('saveFloor').onclick = () => saveBlob(floorTemplate(art), isWater() ? 'still-water-floor.svg' : 'death-note-floor.svg');
byId('save').onclick = async () => {
  const type = format,
    filename = 'shadow-lamp-' + number(settings.height) + 'mm.' + type;
  const button = byId('save');
  button.disabled = true;
  button.querySelector('span').textContent = 'Preparing…';
  let handle;
  try {
    if (window.isSecureContext && window.showSaveFilePicker) {
      try {
        handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: type.toUpperCase(), accept: { [types[type]]: ['.' + type] } }],
        });
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    const { shape, mask } = art;
    const file =
      type === 'pdf'
        ? await pdfTemplate(shape, mask, paper, art.inlay, isWater())
        : type === 'svg'
          ? svgTemplate(shape, mask)
          : stl(shape, mask.film ? makeMask(shape, image, { ...settings, film: false }) : mask, settings.thickness);
    if (handle) {
      const stream = await handle.createWritable();
      try {
        await stream.write(file);
        await stream.close();
      } catch (err) {
        await stream.abort().catch(() => {});
        throw err;
      }
    } else saveBlob(file, filename);
    byId('exportDialog').close();
  } catch (err) {
    setText('exportError', err.message);
  } finally {
    button.disabled = false;
    button.querySelector('span').textContent = 'Download ' + type.toUpperCase();
  }
};
byId('exportDialog').addEventListener('close', () => {
  if (art) refresh();
});
const resizeCanvas = new ResizeObserver(() => {
  updateEditor();
  redraw();
});
for (const c of [plan, scene, template, boatCrop]) resizeCanvas.observe(c);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => {
  updateEditor();
  redraw();
});
panelPreference();
const initialPreset = new URLSearchParams(location.search).get('preset');
if (Object.hasOwn(designs, initialPreset)) {
  byId('preset').value = initialPreset;
  loadPreset(initialPreset, firstScale, true);
} else {
  showPower(initialMount('sunburst',true));
  for (const key of Object.keys(hardwareDefaults)) fields[key]();
  if (firstScale) scaleDesign(checkedShape(outline), firstScale);
  thumbnail();
  refresh();
  switchView('angle');
}
