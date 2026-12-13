const panel = document.querySelector('.home-search-panel');
const form = panel.querySelector('#search-form');
const input = form.querySelector('#search-input');
const results = panel.querySelector('#search-results ul');
const status = panel.querySelector('[role="status"]');
const scopes = panel.querySelectorAll('[data-scope]');
const toggle = document.querySelector('#icon');
const directory = document.querySelector('.home-page-directory');
const entries = new Map();
const sources = new Set();
const externalIndex = 'assets/external-pages.json';
let externalStatus = '';
let scope = 'all';

function pageName(path) {
  return path.replace(/^\/|\.html?$|\/$/gi, '').replace(/(^|\/)index$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ')
    .split('/').join(' / ').trim() || 'Homepage';
}

function destination(href) {
  const url = new URL(href, document.baseURI);
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  // Resolve production links on this deployment, including local previews.
  if (['kai9987kai.co.uk', 'www.kai9987kai.co.uk'].includes(url.hostname)) {
    url.protocol = location.protocol;
    url.host = location.host;
  }
  const local = url.origin === location.origin;
  const path = decodeURIComponent(url.pathname);
  // Folder links and index.html refer to the same page. Query strings still
  // distinguish different experiences, e.g. the two Champion Chat modes.
  const key = local ? path.replace(/\/index\.html$/, '/') + url.search + url.hash : url.href;
  return { key, href: url.href, path, local, host: url.hostname };
}

function addEntry(target, title, detail, keywords = '', curated = false) {
  if (!target || !title) return;
  const { key, href, path, local, host } = target;
  const previous = entries.get(key);
  const words = [title, detail, keywords, href, path, previous?.words].join(' ').toLowerCase();
  if (previous && !curated) {
    previous.words = words;
    return;
  }
  // A project's own name takes priority over generic labels like "Repository".
  const subtitle = local ? detail || path.slice(1) : [detail, host].filter(Boolean).join(' · ');
  entries.set(key, { href, title, subtitle, words, scope: local ? 'local' : 'external' });
}

for (const card of document.querySelectorAll('#home-work .home-project')) {
  addEntry(destination(card.querySelector('a').href), card.querySelector('h3').textContent,
    card.querySelector('.home-project-type').textContent, card.querySelector('p').textContent);
}
for (const link of document.querySelectorAll('.home-ai a, .home-work-foot a')) {
  addEntry(destination(link.href), link.textContent.replace('→', '').trim(),
    link.closest('.home-ai') ? 'Champion Chat' : 'Project resources');
}
for (const link of document.querySelectorAll('.home-pages-menu > a')) {
  addEntry(destination(link.href), link.textContent.trim());
}

// The inline directory works immediately, even if all three requests fail.
const pages = [...directory.querySelectorAll('li a')].map(link => {
  const target = destination(link.href);
  const title = pageName(target.path);
  addEntry(target, title);
  return { row: link.parentElement, words: (link.textContent + ' ' + title).toLowerCase() };
});

function termsFor(value) {
  return value.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

function showMatches() {
  if (panel.hidden) return;
  const terms = termsFor(input.value);
  const phrase = terms.join(' ');
  const matches = [];
  for (const entry of entries.values()) {
    if (scope !== 'all' && entry.scope !== scope) continue;
    if (!terms.every(term => entry.words.includes(term))) continue;
    const title = entry.title.toLowerCase();
    const rank = title === phrase ? 0 : title.startsWith(phrase) ? 1 : title.includes(phrase) ? 2 : 3;
    matches.push({ entry, rank });
  }
  matches.sort((a, b) => a.rank - b.rank);
  const count = matches.length
    ? matches.length + (matches.length === 1 ? ' result' : ' results')
    : 'No matches. Try Kai, Unicode, or Help.';
  status.textContent = scope !== 'local' && externalStatus
    ? (matches.length ? count + ' · ' : '') + externalStatus
    : count;

  // Keep focus on the same destination when a catalog finishes loading.
  const focused = results.contains(document.activeElement) ? document.activeElement.href : null;
  let restoreFocus;
  const fragment = document.createDocumentFragment();
  for (const { entry } of matches) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = entry.href;
    link.textContent = entry.title;
    if (entry.scope === 'external') link.className = 'external';
    const subtitle = document.createElement('small');
    subtitle.textContent = entry.subtitle;
    link.append(subtitle);
    item.append(link);
    fragment.append(item);
    if (entry.href === focused) restoreFocus = link;
  }
  results.replaceChildren(fragment);
  restoreFocus?.focus({ preventScroll: true });
}

async function loadSource(path, read) {
  if (sources.has(path)) return;
  sources.add(path);
  if (path === externalIndex) externalStatus = 'Loading external links…';
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Index unavailable');
    await read(response);
    if (path === externalIndex) externalStatus = '';
  } catch {
    // Reopening search retries only the unavailable sources.
    sources.delete(path);
    if (path === externalIndex) externalStatus = 'External list unavailable. Reopen search to retry.';
  }
  showMatches();
}

function loadIndexes() {
  loadSource(externalIndex, async response => {
    for (const page of await response.json()) {
      try {
        addEntry(destination(page.url), page.title, '', page.aliases);
      } catch {
        // Skip an invalid export without hiding the rest of the catalog.
      }
    }
  });
  loadSource('Sitemap.xml', async response => {
    const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('Invalid sitemap');
    for (const loc of xml.getElementsByTagName('loc')) {
      const href = loc.textContent.trim();
      try {
        const target = destination(href);
        // Don't resurrect retired pages or temporary files from older sitemaps.
        if (target?.local && /\.html?$/i.test(target.path) && !entries.has(target.key)) continue;
        if (target) addEntry(target, pageName(target.path), 'Site page', href);
      } catch {
        // A malformed address should not hide later sitemap entries.
      }
    }
  });
  loadSource('kai9987kai_portfolio_manifest.json', async response => {
    const catalog = await response.json();
    for (const project of catalog.projects) {
      if (typeof project?.name !== 'string' || !/^https?:\/\//i.test(project.url)) continue;
      try {
        addEntry(destination(project.url), project.name, project.category,
          [project.stack, project.summary].join(' '), true);
      } catch {
        // Project exports can contain incomplete URLs.
      }
    }
  });
}

function setExpanded(open, restoreFocus = true) {
  if (open) {
    document.querySelector('#dropdown-menu-0 .navbar-toggler[aria-expanded="true"]')?.click();
    if (window.jQuery?.fn.navDropdown) {
      document.querySelector('#dropdown-menu-0 .dropdown.open > a')?.click();
    }
  }
  panel.hidden = !open;
  form.classList.toggle('expanded', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) {
    input.focus();
    loadIndexes();
    showMatches();
  } else if (restoreFocus) {
    toggle.focus();
  }
}

function search() {
  results.scrollTop = 0;
  showMatches();
}

toggle.addEventListener('click', () => setExpanded(panel.hidden));
form.addEventListener('submit', event => {
  event.preventDefault();
  search();
});
input.addEventListener('input', search);
for (const button of scopes) {
  button.addEventListener('click', () => {
    scope = button.dataset.scope;
    for (const option of scopes) option.setAttribute('aria-pressed', String(option === button));
    search();
  });
}

function closeOutside(event) {
  if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) {
    setExpanded(false, false);
  }
}
document.addEventListener('pointerdown', closeOutside);
document.addEventListener('focusin', closeOutside);
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing) return;
  if (event.key === 'Escape' && !panel.hidden) {
    event.preventDefault();
    setExpanded(false);
  }
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
      !event.target.isContentEditable && !event.target.closest('input, textarea, select, dialog')) {
    event.preventDefault();
    setExpanded(true);
  }
});

// Use the same arrow-key behavior in both lists, without interfering with
// normal Tab navigation or typing inside the filter fields.
function navigate(event, field, list) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  if (event.target !== field && !list.contains(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  const links = [...list.querySelectorAll(':scope > li:not([hidden]) > a')];
  const index = links.indexOf(event.target);
  const next = event.key === 'ArrowDown' ? index + 1 : index === -1 ? links.length - 1 : index - 1;
  (links[next] || field).focus();
}
panel.addEventListener('keydown', event => navigate(event, input, results));

const filter = directory.querySelector('.home-directory-filter');
const field = filter.querySelector('input');
const list = directory.querySelector('ul');
function filterPages() {
  const terms = termsFor(field.value);
  let count = 0;
  for (const { row, words } of pages) {
    row.hidden = !terms.every(term => words.includes(term));
    if (!row.hidden) count++;
  }
  filter.querySelector('[role="status"]').textContent = count ? count + ' / ' + pages.length : 'No matches';
  list.scrollTop = 0;
}
filter.hidden = false;
field.addEventListener('input', filterPages);
filterPages();
directory.addEventListener('click', event => {
  if (!event.target.closest('a')) event.stopPropagation();
});
directory.closest('.dropdown').addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing) {
    event.preventDefault();
    event.stopPropagation();
    if (directory.open && directory.contains(event.target)) {
      directory.open = false;
      directory.querySelector('summary').focus();
    } else {
      const pagesToggle = event.currentTarget.querySelector('.dropdown-toggle');
      if (pagesToggle.getAttribute('aria-expanded') === 'true') pagesToggle.click();
      pagesToggle.focus();
    }
  } else {
    navigate(event, field, list);
  }
});
