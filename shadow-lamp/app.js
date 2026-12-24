import { clamp, makeMask, makeShape, preset, resize, innerShape } from './geometry.js';
import { example, bitmap, prepare, drawEditor, fitView, drawStage, drawStrip } from './preview.js?v=2';
import { folds, svgTemplate, pdfTemplate } from './paper.js';
import { stl } from './model.js';

const byId = (id) => document.getElementById(id);
const scene = byId('scene'),
  plan = byId('plan'),
  template = byId('template');
const narrow = matchMedia('(max-width:850px),(pointer:coarse)');
const settings = {
  height: 65,
  width: 80,
  thickness: 1.6,
  targetWidth: 370,
  x: 0,
  y: 0,
  rotation: 0,
  threshold: 50,
  invert: false,
};
const initialCamera = { top: false, yaw: -0.18, elevation: 0.87, zoom: 1 };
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
    if (button) choose(button.dataset.value);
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
field('shadeControls', 'width', 'Shade width', 'mm', 10, 1000, 0.1, 200);
field('shadeControls', 'height', 'Light height', 'mm', 5, 1000, 0.1, 200);
field('imageControls', 'targetWidth', 'Image width', 'mm', 5, 5000, 1, 1000);
field('imageControls', 'threshold', 'Threshold', '%', 0, 100, 1);
field('positionControls', 'x', 'Right', 'mm', -5000, 5000, 1, 500);
field('positionControls', 'y', 'Up', 'mm', -5000, 5000, 1, 500);
field('positionControls', 'rotation', 'Rotation', '°', -180, 180, 1);
field('modelControls', 'thickness', 'Wall thickness', 'mm', 0.2, 20, 0.1, 5);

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
function checkedShape(source) {
  const shape = makeShape(source);
  if (shape.width < 9.999 || shape.width > 1000.001 || shape.maxR > 1500 || shape.perimeter > 12000)
    throw Error('Use a width of 10–1,000 mm, a radius up to 1,500 mm and a perimeter up to 12 m.');
  return shape;
}
function redraw() {
  if (!art) return;
  drawStage(scene, art, camera);
  drawStrip(template, art);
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
  if (!valid) return;
  const mask = makeMask(shape, image, settings);
  art = prepare(shape, mask, settings, image, fine ? 1280 : 520);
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
  refineTimer = setTimeout(() => refresh(true), 160);
}

function resetPosition() {
  for (const key of ['x', 'y', 'rotation']) {
    settings[key] = 0;
    fields[key]();
  }
  schedule();
}
function useImage(source, filename, isExample) {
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
  const request = ++imageRequest;
  if (
    !/^image\/(png|jpeg|webp|gif|bmp|x-ms-bmp|avif)$/i.test(file.type) &&
    !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
  ) {
    message('Choose a PNG, JPEG, BMP, GIF, WebP or AVIF bitmap.');
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (request === imageRequest) useImage(img, file.name, false);
  } catch {
    if (request === imageRequest) message('This image could not be opened. Try a PNG or JPEG.');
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
const switchView = pill('view', (value) => {
  camera.top = value === 'top';
  byId('projection').hidden = camera.top;
  byId('gesture').textContent = camera.top
    ? 'Drag to position image'
    : narrow.matches
      ? 'Drag to orbit · Pinch to zoom'
      : 'Drag to orbit · Scroll to zoom';
  drawStage(scene, art, camera);
});
byId('resetView').onclick = () => {
  Object.assign(camera, initialCamera);
  fitView(scene, art, camera);
  switchView('angle');
};
const fingers = new Map();
let pinch, cameraFrame;
function scheduleCamera() {
  if (cameraFrame) return;
  cameraFrame = requestAnimationFrame(() => {
    cameraFrame = 0;
    drawStage(scene, art, camera);
  });
}
function setZoom(zoom) {
  camera.zoom = clamp(zoom, 0.01, 50);
}
function gap() {
  const [a, b] = [...fingers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
}
scene.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  scene.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 2) pinch = { gap: gap(), zoom: camera.zoom };
});
scene.addEventListener('lostpointercapture', (e) => {
  fingers.delete(e.pointerId);
  if (fingers.size === 2) pinch = { gap: gap(), zoom: camera.zoom };
});
scene.addEventListener('pointermove', (e) => {
  const p = fingers.get(e.pointerId);
  if (!p || !art) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size > 2) return;
  if (fingers.size === 2) setZoom((pinch.zoom * gap()) / Math.max(1, pinch.gap));
  else if (camera.top) {
    const pixels = camera.scale * camera.zoom;
    settings.x = clamp(settings.x + dx / pixels, -5000, 5000);
    settings.y = clamp(settings.y - dy / pixels, -5000, 5000);
    fields.x();
    fields.y();
    schedule();
    return;
  } else {
    camera.yaw -= dx * 0.009;
    camera.elevation = clamp(camera.elevation + dy * 0.007, 0.16, 1.55);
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
    camera.yaw += (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * 0.08;
    camera.elevation = clamp(
      camera.elevation + (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0) * 0.07,
      0.16,
      1.55,
    );
    if (camera.top) return switchView('angle');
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

function updateExport() {
  if (!art) return;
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
  byId('exportSize').textContent = size.map(number).join(' × ') + ' mm';
  document.querySelectorAll('[data-format]').forEach((el) => (el.hidden = el.dataset.format !== format));
}
pill('formats', (value) => {
  format = value;
  updateExport();
});
pill('papers', (value) => {
  paper = value;
});
byId('exportButton').onclick = () => {
  if (redrawId) {
    cancelAnimationFrame(redrawId);
    redrawId = 0;
    refresh();
  }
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
        ? pdfTemplate(shape, mask, paper)
        : type === 'svg'
          ? svgTemplate(shape, mask)
          : stl(shape, mask, settings.thickness);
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
for (const c of [plan, scene, template]) resizeCanvas.observe(c);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => {
  updateEditor();
  redraw();
});
panelPreference();
thumbnail();
refresh();
switchView('angle');
