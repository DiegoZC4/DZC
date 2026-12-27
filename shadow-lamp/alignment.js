// Position in millimetres, scale relative to the artwork's starting width.
const axes = [
  { label: 'X', name: 'horizontal position', min: -5000, max: 5000, step: 0.1, click: 1, unit: 'mm' },
  { label: 'Y', name: 'vertical position', min: -5000, max: 5000, step: 0.1, click: 1, unit: 'mm' },
  { label: 'S', name: 'scale', min: 5, max: 1000, step: 0.5, click: 5, unit: '%' },
];

export function draggable(axis, name) {
  const { label, min, max, step, click, unit } = axis;
  const precision = axis.precision ?? 10;
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = '<b>' + label + '</b><span></span>';
  b.setAttribute('role', 'spinbutton');
  b.setAttribute('aria-label', name + ' ' + axis.name);
  b.setAttribute('aria-valuemin', min);
  b.setAttribute('aria-valuemax', max);
  b.title = name + ' ' + axis.name + ' (' + unit + ') · Drag up or down, scroll, or click';
  let drag, wheel = 0, lastWheel = 0;
  const read = () => Number(b.dataset.value);
  function show(value) {
    const text = String(Math.round(value * precision) / precision);
    b.dataset.value = text;
    b.lastElementChild.textContent = text + (unit === '%' ? '%' : '');
    b.setAttribute('aria-valuenow', text);
    b.setAttribute('aria-valuetext', text + ' ' + unit);
  }
  function set(value) {
    const next = Math.min(max, Math.max(min, Math.round(value * precision) / precision));
    if (next === read()) return;
    show(next);
    b.dispatchEvent(new Event('input', { bubbles: true }));
  }
  b.onpointerdown = (e) => {
    if (drag || e.button !== 0) return;
    drag = { id: e.pointerId, y: e.clientY, x: e.clientX, start: read(), moved: false };
    b.setPointerCapture(e.pointerId);
    b.classList.add('dragging');
  };
  b.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const delta = drag.y - e.clientY;
    if (Math.abs(delta) >= 2 || Math.abs(e.clientX - drag.x) > 4) drag.moved = true;
    if (drag.moved) set(drag.start + Math.round(delta / (axis.travel ?? 2)) * step);
  };
  b.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved) set(drag.start + click);
    drag = null;
  };
  b.onlostpointercapture = b.onpointercancel = (e) => {
    if (drag?.id === e.pointerId) drag = null;
    b.classList.remove('dragging');
  };
  // Keyboard and assistive activation have no preceding pointer release.
  b.onclick = (e) => {
    if (!e.detail && !e.pointerType && !drag) set(read() + click);
  };
  b.onkeydown = (e) => {
    const edits = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step,
      PageUp: click, PageDown: -click, Home: min - read(), End: max - read() };
    if (drag || !Object.hasOwn(edits, e.key)) return;
    e.preventDefault();
    set(read() + edits[e.key]);
  };
  b.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (drag || b.disabled) return;
    if (e.timeStamp - lastWheel > 300 || e.deltaY * wheel > 0) wheel = 0;
    lastWheel = e.timeStamp;
    wheel -= e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    const steps = Math.trunc(wheel / 20);
    wheel -= steps * 20;
    if (steps) set(read() + steps * step);
  }, { passive: false });
  return { b, show };
}

export function alignment(host, name, layer, settings, keys, defaults, change) {
  const row = document.createElement('div');
  row.className = 'adjust';
  row.dataset.layer = layer;
  const title = document.createElement('span');
  title.textContent = name;
  const pill = document.createElement('div');
  pill.className = 'pill';
  pill.setAttribute('role', 'group');
  pill.setAttribute('aria-label', name + ' alignment');
  const controls = axes.map((axis, i) => {
    const key = keys[i], factor = () => i === 2 ? defaults[key] / 100 : 1;
    // A linked resize can put either coordinate between 0.1 mm steps.
    const fine = !Number.isInteger(defaults[key] * 10) && Number.isInteger(defaults[key] * 100);
    const { b, show } = draggable(i < 2 ? { ...axis, precision: 100, step: fine ? .05 : axis.step } : axis, name);
    b.addEventListener('input', () => {
      settings[key] = Number(b.dataset.value) * factor();
      change();
    });
    pill.append(b);
    return () => show(settings[key] / factor());
  });
  const reset = document.createElement('button');
  reset.className = 'icon-button';
  reset.title = 'Reset ' + name + ' alignment';
  reset.setAttribute('aria-label', reset.title);
  reset.innerHTML = '<svg><use href="#rotate" /></svg>';
  reset.onclick = () => {
    for (const key of keys) settings[key] = defaults[key];
    change();
  };
  row.append(title, pill, reset);
  host.append(row);
  return () => controls.forEach(update => update());
}
