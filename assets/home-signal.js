// The display, thumbnails and exports all sample the same curves.
const signal = document.querySelector('#signal-sketch');
const canvas = signal.querySelector('canvas');
const width = canvas.width;
const height = canvas.height;
const context = canvas.getContext('2d');
const studio = document.querySelector('#sketch-studio');
const expand = signal.querySelector('[data-expand-sketch]');
const settings = signal.querySelector('.home-signal-settings');
const phase = signal.querySelector('.home-phase input');
const layers = settings.querySelector('[data-layers]');
const twist = settings.querySelector('[data-twist]');
const speed = settings.querySelector('[data-speed]');
const controls = { phase, layers, twist, speed };
const undo = settings.querySelector('[data-undo]');
const redo = settings.querySelector('[data-redo]');
const share = signal.querySelector('.home-signal-share');
const play = share.querySelector('[data-play-sketch]');
const vector = share.querySelector('[data-vector-sketch]');
const loop = share.querySelector('[data-loop-sketch]');
const msPerDegree = 40;
const field = share.querySelector('input');
const message = share.querySelector('[aria-live]');
const descriptions = {
  orbit: 'Loops intersect around a central orbit.',
  wave: 'Waves overlap as they cross the grid.',
  bloom: 'Curves radiate from the center like petals.',
  knot: 'Bands weave through a three-lobed knot.',
  helix: 'A ribbon turns around a pair of intertwining spirals.',
  prism: 'Rounded squares spiral into a tunnel of light.',
};
const palettes = {
  aurora: ['#487dff', '#47edff', '#84ffe3', '#41c2ff', '#a481ff'],
  iris: ['#7478ff', '#93bdff', '#bd90ff', '#ff8cdb', '#ffccf1'],
  ember: ['#fc6273', '#ff8d54', '#ffe77c', '#ff9a66', '#fa5495'],
};
let mode = 'orbit';
let palette = 'aurora';
let frame = null;
let lastStep;

function pointAt(mode, t, offset, angle) {
  if (mode === 'helix') {
    const turn = t * 2.5 + angle + offset * Math.PI;
    const radius = 98 - 42 * Math.sin(t * 1.5 + angle);
    return [
      (t / Math.PI - 1) * 203 + Math.sin(turn) * radius * 0.35,
      Math.cos(turn) * radius + Math.sin(t + angle) * 13,
    ];
  }
  if (mode === 'prism') {
    const u = Math.cos(t);
    const v = Math.sin(t);
    const size = (1 - offset * 0.88) / Math.pow(u ** 8 + v ** 8, 1 / 8);
    const turn = 0.55 * Math.sin(angle) + offset * 1.8;
    return [
      171 * size * Math.cos(t + turn) + offset * 97 * Math.cos(angle),
      110 * size * Math.sin(t + turn) + offset * 53 * Math.sin(angle),
    ];
  }
  if (mode === 'wave') {
    return [
      (t / Math.PI - 1) * 247,
      (offset - 0.5) * 119 + Math.sin(t * 1.7 + angle + offset * 5) * Math.sin(t / 2) * 80,
    ];
  }
  if (mode === 'bloom') {
    const radius = 34 + 94 * Math.sin(t * 3 + angle + offset * 4) ** 2;
    return [
      Math.cos(t + offset) * radius * (1.05 + offset * 0.55),
      Math.sin(t + offset) * radius,
    ];
  }
  if (mode === 'knot') {
    const twist = t * 3 + angle + offset * 1.5;
    const radius = 112 + 53 * Math.cos(twist);
    return [
      radius * Math.cos(2 * t) * 1.25,
      radius * Math.sin(2 * t) * 0.59 + 42 * Math.sin(twist),
    ];
  }
  return [
    Math.cos(t * 2 + angle) * (121 + offset * 60) + Math.sin(t * 3) * 48,
    Math.sin(t * 3 + angle + offset * 2.1) * (72 + offset * 42) + Math.cos(t * 2) * 16,
  ];
}

function trace(state, start, point, finish) {
  const count = Number(state.layers);
  const angle = state.phase * Math.PI / 180;
  const spin = state.twist * Math.PI / 180;
  for (let layer = 0; layer < count; layer++) {
    const offset = layer / count;
    start(0.4 + 0.42 * offset);
    for (let step = 0; step <= 256; step++) {
      const [x, y] = pointAt(state.mode, step * Math.PI / 128, offset, angle);
      if (!spin) {
        point(x, y, step);
        continue;
      }
      // Rotate in normalized canvas coordinates. The edges stay fixed.
      const u = 2 * x / width;
      const v = 2 * y / height;
      const turn = spin * Math.max(0, 1 - Math.hypot(u, v));
      const sin = Math.sin(turn);
      const cos = Math.cos(turn);
      point((u * cos - v * sin) * width / 2, (u * sin + v * cos) * height / 2, step);
    }
    finish();
  }
}

function draw(ctx, state = snapshot()) {
  ctx.save();
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
  ctx.translate(width / 2, height / 2);
  const ink = ctx.createLinearGradient(-230, -90, 230, 90);
  palettes[state.palette].forEach((color, i) => ink.addColorStop(i / 4, color));
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.15;
  ctx.globalCompositeOperation = 'screen';
  trace(state,
    opacity => { ctx.globalAlpha = opacity; ctx.beginPath(); },
    (x, y, step) => step ? ctx.lineTo(x, y) : ctx.moveTo(x, y),
    () => ctx.stroke(),
  );
  ctx.restore();
}

function render() {
  phase.nextElementSibling.textContent = phase.value + '°';
  field.hidden = true;
  message.textContent = '';
  context.clearRect(0, 0, canvas.width, canvas.height);
  draw(context);
}

function configure() {
  for (const button of signal.querySelectorAll('[data-signal], [data-palette]')) {
    const active = button.dataset.signal === mode || button.dataset.palette === palette;
    button.setAttribute('aria-pressed', String(active));
  }
  layers.nextElementSibling.textContent = layers.value;
  twist.nextElementSibling.textContent = twist.value + '°';
  speed.nextElementSibling.textContent = speed.value + '×';
  signal.closest('#home-lab').dataset.ink = palette;
  canvas.setAttribute('aria-label', descriptions[mode] + ' Palette: ' + palette + '.');
  render();
}

function resize() {
  const scale = Math.max(1, Math.min(3, canvas.clientWidth * window.devicePixelRatio / width));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  draw(context);
}

function animate(now) {
  // Drop long gaps (for example, when the tab is in the background).
  const elapsed = Math.min(now - lastStep, 200);
  const interval = msPerDegree / speed.valueAsNumber;
  const steps = Math.floor(elapsed / interval);
  if (steps > 0) {
    phase.value = (phase.valueAsNumber + steps) % 360;
    lastStep = now - elapsed % interval;
    render();
  }
  frame = requestAnimationFrame(animate);
}

function setPlaying(playing) {
  if (frame !== null) {
    cancelAnimationFrame(frame);
    remember();
  }
  frame = null;
  play.textContent = playing ? 'Pause' : 'Play';
  play.classList.toggle('is-playing', playing);
  if (playing) {
    lastStep = performance.now();
    frame = requestAnimationFrame(animate);
  }
}

// One history entry per finished gesture or playback, never per animation frame.
const past = [];
const future = [];
let lastEdit;

function snapshot() {
  return { mode, palette, phase: phase.value, layers: layers.value, twist: twist.value, speed: speed.value };
}

function validSetting(key, value) {
  const control = controls[key];
  const valid = control === speed ? /^\d(\.\d{1,2})?$/ : control === twist ? /^-?\d{1,3}$/ : /^\d{1,3}$/;
  return typeof value === 'string' && valid.test(value) &&
    +value >= +control.min && +value <= +control.max &&
    Number.isInteger(+value / Number(control.step || 1));
}

// Treat file imports and local storage as untrusted. Rebuild the object from
// the allowed fields, using the same limits as incoming sketch links.
function readSketch(state) {
  if (!state || typeof state.mode !== 'string' || !Object.hasOwn(descriptions, state.mode) ||
      typeof state.palette !== 'string' || !Object.hasOwn(palettes, state.palette)) return null;
  const result = { mode: state.mode, palette: state.palette };
  for (const key of Object.keys(controls)) {
    if (!validSetting(key, state[key])) return null;
    result[key] = String(Number(state[key]));
  }
  return result;
}

function updateHistory() {
  lastEdit = snapshot();
  undo.disabled = past.length === 0;
  redo.disabled = future.length === 0;
}

function remember() {
  const next = snapshot();
  if (!Object.keys(next).some(key => lastEdit[key] !== next[key])) return;
  past.push(lastEdit);
  if (past.length > 50) past.shift();
  future.length = 0;
  updateHistory();
}

function applySketch(state) {
  mode = state.mode;
  palette = state.palette;
  for (const [name, control] of Object.entries(controls)) control.value = state[name];
  configure();
}

function restore(from, to) {
  setPlaying(false);
  if (!from.length) return;
  to.push(lastEdit);
  applySketch(from.pop());
  updateHistory();
}

function save(blob, filename) {
  if (!blob) {
    message.textContent = 'Could not save this image.';
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function exportPNG() {
  setPlaying(false);
  const image = document.createElement('canvas');
  const scale = 4;
  image.width = width * scale;
  image.height = height * scale;
  const output = image.getContext('2d');
  if (!output) return save(null);
  // Reproduce the display's CSS grid and glow on the opaque export.
  output.save();
  output.scale(scale, scale);
  output.translate(width / 2, height / 2);
  output.save();
  output.scale(1, height / width);
  const glow = output.createRadialGradient(0, 0, 0, 0, 0, width / 2);
  glow.addColorStop(0, '#17354b');
  glow.addColorStop(1, '#080f1c');
  output.fillStyle = glow;
  output.fillRect(-width / 2, -width / 2, width, width);
  output.restore();
  output.fillStyle = '#24475f44';
  const grid = 24;
  for (let x = grid / 2; x < width / 2; x += grid) {
    output.fillRect(x, -height / 2, 1, height);
    output.fillRect(-x, -height / 2, 1, height);
  }
  for (let y = grid / 2; y < height / 2; y += grid) {
    output.fillRect(-width / 2, y, width, 1);
    output.fillRect(-width / 2, -y, width, 1);
  }
  output.restore();
  draw(output);
  const filename = 'signal-' + mode + '-' + phase.value + '.png';
  image.toBlob(blob => save(blob, filename));
}

// Each frame has the same number and order of points. SVG viewers can
// interpolate these paths directly, without scripts or external assets.
function vectorFrame(state, precision) {
  const paths = [];
  let points;
  trace(state,
    opacity => {
      points = ['M'];
      paths.push({ opacity: opacity.toFixed(3) });
    },
    (x, y) => points.push(x.toFixed(precision) + ',' + y.toFixed(precision) + ' '),
    () => { paths.at(-1).d = points.join(''); },
  );
  return paths;
}

// Both SVG formats retain a transparent background for reuse in other artwork.
function saveVector(state, frames) {
  const stops = palettes[state.palette].map((color, i) =>
    '<stop offset="' + i / 4 + '" stop-color="' + color + '"/>').join('');
  const animated = frames.length > 1;
  const duration = 360 * msPerDegree / state.speed;
  const paths = frames[0].map(({ opacity, d }, i) => {
    const path = '<path opacity="' + opacity + '" d="' + d + '"';
    if (!animated) return path + '/>';
    const values = frames.map(frame => frame[i].d);
    values.push(d); // Close the cycle at exactly the selected phase.
    return path + '><animate attributeName="d" dur="' + duration + 'ms" repeatCount="indefinite" values="' +
      values.join(';') + '"/></path>';
  });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-280 -168 560 336">' +
    '<defs><linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="-230" y1="-90" x2="230" y2="90">' +
    stops + '</linearGradient></defs><g fill="none" stroke="url(#ink)" stroke-width="1.15">' +
    paths.join('') + '</g></svg>';
  const suffix = animated ? '-loop.svg' : '.svg';
  save(new Blob([svg], { type: 'image/svg+xml' }), 'signal-' + state.mode + '-' + state.phase + suffix);
}

function exportSVG() {
  setPlaying(false);
  const state = snapshot();
  saveVector(state, [vectorFrame(state, 2)]);
}

async function exportLoop() {
  setPlaying(false);
  const state = snapshot();
  const frames = [];
  loop.disabled = true;
  loop.textContent = 'Building…';
  try {
    // Yield between batches, and sample only when requested. The editor can
    // keep working while this snapshot is exported, even at 60 layers.
    for (let step = 0; step < 360; step += 10) {
      if (step % 60 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      frames.push(vectorFrame({ ...state, phase: +state.phase + step }, 1));
    }
    saveVector(state, frames);
  } catch {
    message.textContent = 'Could not save this loop. Try fewer layers.';
  } finally {
    loop.disabled = false;
    loop.textContent = 'Save loop';
  }
}

function sketchURL() {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('signal', mode);
  url.searchParams.set('phase', phase.value);
  if (palette !== 'aurora') url.searchParams.set('palette', palette);
  for (const [name, control] of Object.entries(controls)) {
    if (control.value !== control.defaultValue) url.searchParams.set(name, control.value);
  }
  url.hash = 'signal-sketch';
  return url;
}

async function copySketch() {
  setPlaying(false);
  const url = sketchURL();
  try {
    await navigator.clipboard.writeText(url.href);
    message.textContent = 'Link copied.';
  } catch {
    field.value = url.href;
    field.hidden = false;
    field.focus();
    field.select();
    message.textContent = 'Select and copy this link.';
  }
}

function dragPhase() {
  let start;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    start = { x: event.clientX, phase: phase.valueAsNumber };
  });
  canvas.addEventListener('pointermove', event => {
    if (!start || !canvas.hasPointerCapture(event.pointerId)) return;
    const shift = Math.round((event.clientX - start.x) * 360 / canvas.clientWidth);
    if (shift === 0 && phase.valueAsNumber === start.phase) return;
    if (frame !== null) setPlaying(false);
    phase.value = ((start.phase + shift) % 360 + 360) % 360;
    render();
  });
  canvas.addEventListener('lostpointercapture', () => {
    start = null;
    if (frame === null) remember();
  });
}

function setupStudio() {
  if (typeof studio.showModal !== 'function') return;
  const slot = document.createElement('div');
  expand.hidden = false;
  function moveSketch(open) {
    if (open) {
      slot.style.height = signal.offsetHeight + 'px';
      signal.replaceWith(slot);
      studio.append(signal);
    } else {
      slot.replaceWith(signal);
    }
    settings.hidden = vector.hidden = loop.hidden = !open;
    expand.title = open ? 'Close studio' : 'Expand sketch studio';
    expand.setAttribute('aria-label', expand.title);
    if (open) studio.showModal();
    resize();
    expand.focus({ preventScroll: true });
  }
  expand.addEventListener('click', () => studio.open ? studio.close() : moveSketch(true));
  studio.addEventListener('close', () => moveSketch(false));
  studio.addEventListener('click', event => {
    if (event.target === studio) studio.close();
  });
  settings.querySelector('[data-reset-sketch]').addEventListener('click', () => {
    setPlaying(false);
    mode = 'orbit';
    palette = 'aurora';
    for (const control of Object.values(controls)) control.value = control.defaultValue;
    configure();
    remember();
  });
  settings.querySelector('[data-remix]').addEventListener('click', () => {
    setPlaying(false);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    mode = pick(Object.keys(descriptions).filter(name => name !== mode));
    palette = pick(Object.keys(palettes).filter(name => name !== palette));
    phase.value = Math.floor(Math.random() * 360);
    twist.value = pick([-150, -95, -60, 60, 95, 150]);
    layers.value = pick([16, 24, 32, 42]);
    configure();
    remember();
  });
  undo.addEventListener('click', () => restore(past, future));
  redo.addEventListener('click', () => restore(future, past));
  studio.addEventListener('keydown', event => {
    if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.target === field ||
        event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    if (event.shiftKey) redo.click();
    else undo.click();
  });
}

if (context) {
  const params = new URLSearchParams(location.search);
  if (Object.hasOwn(descriptions, params.get('signal'))) mode = params.get('signal');
  if (Object.hasOwn(palettes, params.get('palette'))) palette = params.get('palette');
  for (const [key, control] of Object.entries(controls)) {
    const value = params.get(key);
    if (validSetting(key, value)) control.value = value;
    control.addEventListener('change', event => {
      event.stopPropagation();
      remember();
    });
  }
  updateHistory();
  signal.querySelector('.home-live').hidden = false;
  signal.querySelector('.home-signal-overlay').hidden = false;
  signal.querySelector('.home-signal-controls').hidden = false;
  share.hidden = false;
  configure();
  resize();
  dragPhase();
  setupStudio();
  if (typeof studio.showModal === 'function') {
    import('./home-sketchbook.js').then(({ setupBook }) => setupBook({
      draw, readSketch, save,
      capture() {
        setPlaying(false);
        return snapshot();
      },
      load(state) {
        applySketch(state);
        remember();
      },
    })).catch(() => {
      // The main editor and image exports also work without the library.
      signal.querySelector('[data-sketchbook]').hidden = true;
    });
  }
  signal.addEventListener('click', event => {
    const button = event.target.closest('[data-signal], [data-palette]');
    if (!button) return;
    if (button.dataset.signal) mode = button.dataset.signal;
    if (button.dataset.palette) palette = button.dataset.palette;
    configure();
    remember();
  });
  phase.addEventListener('input', () => { setPlaying(false); render(); });
  settings.addEventListener('input', configure);
  play.addEventListener('click', () => setPlaying(frame === null));
  share.querySelector('[data-copy-sketch]').addEventListener('click', copySketch);
  share.querySelector('[data-save-sketch]').addEventListener('click', exportPNG);
  vector.addEventListener('click', exportSVG);
  loop.addEventListener('click', exportLoop);
  document.querySelector('.lab-offline .home-primary')?.addEventListener('click', event => {
    // Preserve unsaved edits across reconnects, even on a second offline retry.
    setPlaying(false);
    history.replaceState(null, '', sketchURL());
    event.preventDefault();
    location.reload();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && frame !== null) setPlaying(false);
    }).observe(signal);
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
}
