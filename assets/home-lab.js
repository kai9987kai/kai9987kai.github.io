const lab = document.querySelector('#home-lab');

// The legacy theme handles fragment clicks at document level. Keep native
// history, focus, and scroll offset for the new homepage links.
lab.addEventListener('click', event => {
  if (event.target.closest('a[href^="#"]')) event.stopPropagation();
});
document.querySelector('.home-skip')?.addEventListener('click', event => event.stopPropagation());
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
const music = document.querySelector('#home-music');
music.controls = true;
music.hidden = false;
toolsPanel.append(music);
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

// Keep the ordinary card links usable without dialogs, JS or a catalog request.
const gallery = lab.querySelector('#home-gallery');
if (typeof gallery?.showModal === 'function') {
  const strip = gallery.querySelector('.gallery-strip');
  const image = gallery.querySelector('.gallery-image');
  const actions = gallery.querySelector('.home-actions');
  const surprise = lab.querySelector('[data-surprise]');
  const preview = lab.querySelector('#home-preview-button').content.firstElementChild;
  let collection = [];
  let current;

  function returnBookmark() {
    // Move the existing control so storage, accessible labels and cross-tab
    // updates use exactly the same state as search and the project card.
    const bookmark = actions.querySelector('.home-bookmark');
    if (bookmark) current.append(bookmark);
  }

  function showProject(card) {
    returnBookmark();
    current = card;
    const index = collection.indexOf(card);
    gallery.querySelector('.gallery-index').textContent =
      'Project ' + (index + 1) + ' / ' + collection.length;
    gallery.querySelector('#gallery-title').textContent = card.querySelector('h3').textContent;
    gallery.querySelector('.home-project-type').textContent = card.querySelector('.home-project-type').textContent;
    gallery.querySelector('.gallery-description').textContent = card.querySelector('p').textContent;
    gallery.querySelector('.gallery-idea span').textContent = card.dataset.idea;
    image.replaceChildren(card.querySelector('.home-project-art').cloneNode(true));
    actions.querySelector('a').href = card.querySelector('a').href;
    const bookmark = card.querySelector('.home-bookmark');
    if (bookmark) actions.append(bookmark);

    for (const button of strip.children) {
      button.setAttribute('aria-pressed', String(button === strip.children[index]));
    }
    if (gallery.open) centerThumbnail();
  }

  function centerThumbnail() {
    const active = strip.querySelector('[aria-pressed="true"]');
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }

  function openGallery(card, list) {
    collection = list;
    strip.replaceChildren(...list.map(project => {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = project.querySelector('h3').textContent;
      button.setAttribute('aria-label', button.title);
      button.append(project.querySelector('.home-project-art').cloneNode(true));
      button.addEventListener('click', () => showProject(project));
      return button;
    }));
    showProject(card);
    gallery.showModal();
    centerThumbnail();
  }

  function step(delta) {
    const index = (collection.indexOf(current) + delta + collection.length) % collection.length;
    const focusStrip = strip.contains(document.activeElement);
    const focusBookmark = document.activeElement.matches('.home-bookmark');
    showProject(collection[index]);
    if (focusStrip) strip.children[index].focus({ preventScroll: true });
    if (focusBookmark) actions.querySelector('.home-bookmark')?.focus({ preventScroll: true });
  }

  for (const card of projects) {
    const button = preview.cloneNode(true);
    button.setAttribute('aria-label', 'Preview ' + card.querySelector('h3').textContent);
    button.addEventListener('click', () => openGallery(card, projects.filter(item => !item.hidden)));
    card.append(button);
  }
  surprise.hidden = false;
  surprise.addEventListener('click', () => {
    const choices = projects.filter(card => card !== current);
    openGallery(choices[Math.floor(Math.random() * choices.length)], projects);
  });
  gallery.addEventListener('close', () => {
    if (gallery.open) return;
    returnBookmark();
    strip.replaceChildren();
    image.replaceChildren();
    actions.querySelector('a').removeAttribute('href');
  });
  gallery.addEventListener('click', event => {
    if (event.target === gallery || event.target.closest('.gallery-close')) gallery.close();
    const button = event.target.closest('[data-step]');
    if (button) step(Number(button.dataset.step));
  });
  gallery.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    event.stopPropagation();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  let touch;
  image.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  image.addEventListener('touchend', event => {
    if (!touch) return;
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > Math.max(45, 2 * Math.abs(dy))) step(dx < 0 ? 1 : -1);
    touch = null;
  });
}
