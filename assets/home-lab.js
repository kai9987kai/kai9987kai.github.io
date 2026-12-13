const lab = document.querySelector('#home-lab');

// The legacy theme handles fragment clicks at document level. Keep native
// history, focus, and scroll offset for the new homepage links.
lab.addEventListener('click', event => {
  if (event.target.closest('a[href^="#"]')) event.stopPropagation();
});
const welcome = document.querySelector('#myPopup');
const welcomeButton = lab.querySelector('[data-welcome]');

if (typeof welcome.showModal === 'function') {
  welcomeButton.addEventListener('click', () => welcome.showModal());
  welcomeButton.hidden = false;
}

const filters = lab.querySelector('.home-filters');
const projects = [...lab.querySelectorAll('[data-project-category]')];
const status = lab.querySelector('.home-status');

filters.addEventListener('click', event => {
  const button = event.target.closest('[data-project-filter]');
  if (!button) return;

  const category = button.dataset.projectFilter;
  for (const option of filters.querySelectorAll('button')) {
    option.setAttribute('aria-pressed', String(option === button));
  }

  let count = 0;
  for (const project of projects) {
    const matches = category === 'all' || project.dataset.projectCategory === category;
    project.hidden = !matches;
    count += Number(matches);
  }
  status.textContent = category === 'all'
    ? `Showing all ${count} projects.`
    : `Showing ${count} projects in ${button.textContent.trim()}.`;
});
filters.hidden = false;

const signal = lab.querySelector('.home-signal');
const canvas = signal.querySelector('canvas');
const context = canvas.getContext('2d');

if (context) {
  const controls = signal.querySelector('.home-signal-controls');
  const phaseInput = controls.querySelector('input');
  const descriptions = {
    orbit: 'Cyan and blue loops intersect around a central orbit.',
    wave: 'Cyan and blue waves overlap as they cross the grid.',
    bloom: 'Cyan and blue curves radiate from the center like petals.',
  };
  const share = signal.querySelector('.home-signal-share');
  const playButton = share.querySelector('[data-play-sketch]');
  const shareField = share.querySelector('input');
  const shareMessage = share.querySelector('[aria-live]');
  const phaseValue = signal.querySelector('.home-phase-value');
  const width = canvas.width;
  const height = canvas.height;
  const density = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const params = new URLSearchParams(location.search);
  const requestedMode = params.get('signal');
  let mode = Object.hasOwn(descriptions, requestedMode) ? requestedMode : 'orbit';
  const initialPhase = params.get('phase');
  if (/^\d{1,3}$/.test(initialPhase) && Number(initialPhase) <= Number(phaseInput.max)) {
    phaseInput.value = initialPhase;
  }

  function pointAt(time, layer, phase) {
    const offset = layer / 26;
    if (mode === 'wave') {
      const envelope = Math.sin(time / 2);
      return [
        (time / Math.PI - 1) * 247,
        (offset - 0.5) * 119 + Math.sin(time * 1.7 + phase + offset * 5) * envelope * 80,
      ];
    }
    if (mode === 'bloom') {
      const radius = 34 + 94 * Math.sin(time * 3 + phase + offset * 4) ** 2;
      return [
        Math.cos(time + offset) * radius * (1.05 + offset * 0.55),
        Math.sin(time + offset) * radius,
      ];
    }
    return [
      Math.cos(time * 2 + phase) * (121 + offset * 60) + Math.sin(time * 3) * 48,
      Math.sin(time * 3 + phase + offset * 2.1) * (72 + offset * 42) + Math.cos(time * 2) * 16,
    ];
  }

  // Render the same vector curves on screen and at print resolution.
  function drawSignal(context) {
    const phase = Number(phaseInput.value) * Math.PI / 180;
    context.save();
    context.scale(context.canvas.width / width, context.canvas.height / height);
    context.translate(width / 2, height / 2);

    const ink = context.createLinearGradient(-230, -90, 230, 90);
    ink.addColorStop(0, '#476ef5');
    ink.addColorStop(0.45, '#6fffe0');
    ink.addColorStop(0.72, '#46d5ff');
    ink.addColorStop(1, '#9b8eff');
    context.strokeStyle = ink;
    context.lineWidth = 1.15;

    for (let layer = 0; layer < 26; layer += 1) {
      context.globalAlpha = 0.31 + 0.35 * (layer / 26);
      context.beginPath();
      for (let step = 0; step <= 256; step += 1) {
        const time = step * Math.PI / 128;
        const [x, y] = pointAt(time, layer, phase);
        if (step === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      }
      context.stroke();
    }
    context.restore();
  }

  function updateSignal() {
    phaseValue.textContent = phaseInput.value + '°';
    shareField.hidden = true;
    shareMessage.textContent = '';
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawSignal(context);
  }

  let frame = null;
  let lastStep;
  function animate(now) {
    // Advance one degree per step. Ignore long gaps while a tab is inactive.
    const elapsed = Math.min(now - lastStep, 100);
    const steps = Math.floor(elapsed / 40);
    if (steps > 0) {
      phaseInput.value = (Number(phaseInput.value) + steps) % 360;
      lastStep = now - elapsed % 40;
      updateSignal();
    }
    frame = requestAnimationFrame(animate);
  }

  function setPlaying(playing) {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    playButton.textContent = playing ? 'Pause' : 'Play';
    playButton.classList.toggle('is-playing', playing);
    if (playing) {
      lastStep = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }

  playButton.addEventListener('click', () => setPlaying(frame === null));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && frame !== null) setPlaying(false);
    });
    observer.observe(signal);
  }

  share.querySelector('[data-save-sketch]').addEventListener('click', () => {
    setPlaying(false);
    const image = document.createElement('canvas');
    const scale = 4;
    image.width = width * scale;
    image.height = height * scale;
    const output = image.getContext('2d');
    if (!output) {
      shareMessage.textContent = 'Could not save this image.';
      return;
    }
    // The display's grid and glow live in CSS, so paint them into the PNG.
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
    drawSignal(output);
    const name = 'signal-' + mode + '-' + phaseInput.value + '.png';
    image.toBlob(blob => {
      if (!blob) {
        shareMessage.textContent = 'Could not save this image.';
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    });
  });

  function selectMode(next) {
    mode = next;
    canvas.setAttribute('aria-label', descriptions[mode]);
    for (const option of controls.querySelectorAll('[data-signal]')) {
      option.setAttribute('aria-pressed', String(option.dataset.signal === mode));
    }
    updateSignal();
  }
  controls.addEventListener('click', event => {
    const button = event.target.closest('[data-signal]');
    if (button) selectMode(button.dataset.signal);
  });
  share.querySelector('[data-copy-sketch]').addEventListener('click', async () => {
    setPlaying(false);
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('signal', mode);
    url.searchParams.set('phase', phaseInput.value);
    url.hash = 'signal-sketch';
    try {
      await navigator.clipboard.writeText(url.href);
      shareMessage.textContent = 'Link copied.';
    } catch {
      shareField.value = url.href;
      shareField.hidden = false;
      shareField.focus();
      shareField.select();
      shareMessage.textContent = 'Select and copy this link.';
    }
  });
  phaseInput.addEventListener('input', () => {
    setPlaying(false);
    updateSignal();
  });
  phaseInput.addEventListener('change', event => event.stopPropagation());
  selectMode(mode);
  controls.hidden = false;
  share.hidden = false;
}

// Keep the original controls and their listeners together in one disclosure.
const tools = document.querySelector('#home-tools');
const toolsPanel = tools.querySelector('.home-tools-panel');
for (const selector of [
  '#accessibility-tools',
  '#custom_toggleButton',
  '.settings-btn',
  '.toggle-button',
  '.webPluginToggleButton',
  '.webPluginPopup',
  '#toggleButton',
  '#keyboard',
  '#chat-toggle',
  '#chat-container',
  '#myBtn',
]) {
  const control = document.querySelector(selector);
  if (control) toolsPanel.append(control);
}
tools.hidden = false;

// The navigation and tools use the same space on small screens.
const navigation = tools.closest('nav');
const menuToggle = navigation.querySelector('.navbar-toggler');
tools.addEventListener('toggle', () => {
  if (tools.open && menuToggle.getAttribute('aria-expanded') === 'true') menuToggle.click();
});
navigation.addEventListener('focusin', event => {
  if (tools.open && !tools.contains(event.target)) tools.open = false;
});

tools.addEventListener('keydown', event => {
  if (event.key === 'Escape' && tools.open) {
    tools.open = false;
    tools.querySelector('summary').focus();
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => {
    console.warn('Homepage offline support is unavailable.', error);
  });
}

const installButton = document.querySelector('#home-install');
let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
installButton.addEventListener('click', async () => {
  if (!installPrompt) return;
  const prompt = installPrompt;
  installPrompt = null;
  installButton.hidden = true;
  await prompt.prompt();
});
