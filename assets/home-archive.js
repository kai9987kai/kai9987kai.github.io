// Keep Kai's original styles available alongside the responsive archive.
const archive = document.querySelector('#header3-9');
document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('#top-1.engine')?.setAttribute('aria-label', 'Website credits');
});
const styleButton = archive.querySelector('[data-classic-style]');
const preference = 'digital-lab.classic.v1';

function applyStyle(classic) {
  document.body.classList.toggle('home-classic', classic);
  styleButton.setAttribute('aria-pressed', String(classic));
}

try {
  applyStyle(localStorage.getItem(preference) === 'true');
} catch {
  // Use the default appearance when browser storage is blocked.
}
styleButton.hidden = false;
styleButton.addEventListener('click', () => {
  const classic = !document.body.classList.contains('home-classic');
  applyStyle(classic);
  try {
    localStorage.setItem(preference, String(classic));
  } catch {
    // The switch still works for this page.
  }
  archive.scrollIntoView({ block: 'start', behavior: 'instant' });
});
archive.querySelector('.archive-nav').addEventListener('click', event => {
  if (event.target.closest('a')) event.stopPropagation();
});

// Each camera preset has a local still rendered from the same GLB. They work
// immediately, even on devices without WebGL or access to the viewer CDN.
const viewer = archive.querySelector('model-viewer');
const stage = archive.querySelector('.ship-stage');
const controls = archive.querySelector('.ship-controls');
const presets = [...controls.querySelectorAll('[data-view]')];
const rotate = controls.querySelector('[data-rotate-ship]');
const status = archive.querySelector('[data-model-status]');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let ready = false;

function setPreset(active) {
  for (const button of presets) button.setAttribute('aria-pressed', String(button === active));
}

function setRotation(on) {
  viewer.toggleAttribute('auto-rotate', on);
  rotate.textContent = on ? 'Pause' : 'Rotate';
  if (on) {
    setPreset(null);
    viewer.removeAttribute('data-fixed-view');
    if (ready) viewer.resetTurntableRotation();
  }
}

function selectView(button) {
  setRotation(false);
  setPreset(button);
  viewer.setAttribute('data-fixed-view', '');
  viewer.setAttribute('camera-orbit', button.dataset.orbit);
  viewer.setAttribute('field-of-view', '30deg');
  const image = 'assets/images/home-ship-' + button.dataset.view + '.webp';
  // A relative URL in a CSS variable resolves against the stylesheet using
  // it. Use the same absolute image address for both kinds of viewer.
  stage.style.setProperty('--ship-poster', 'url("' + new URL(image, document.baseURI).href + '")');
  if (ready) {
    viewer.resetTurntableRotation();
    if (motion.matches) viewer.jumpCameraToGoal();
  } else {
    viewer.setAttribute('poster', image);
  }
}

function setReady(loaded) {
  ready = loaded;
  stage.classList.toggle('is-live', loaded);
  rotate.hidden = !loaded;
  status.textContent = loaded ? '3D · Drag to orbit' : 'Preview';
  if (loaded && viewer.hasAttribute('auto-rotate')) setPreset(null);
}

if (motion.matches) setRotation(false);
motion.addEventListener('change', event => {
  if (event.matches) setRotation(false);
});
for (const preset of presets) preset.addEventListener('click', () => selectView(preset));
rotate.addEventListener('click', () => setRotation(!viewer.hasAttribute('auto-rotate')));
viewer.addEventListener('load', () => setReady(true));
viewer.addEventListener('error', () => setReady(false));
viewer.addEventListener('camera-change', event => {
  if (event.detail.source === 'user-interaction') {
    viewer.setAttribute('data-fixed-view', '');
    setPreset(null);
    setRotation(false);
  }
});
setReady(Boolean(viewer.loaded));
controls.hidden = false;
