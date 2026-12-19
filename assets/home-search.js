const panel = document.querySelector('.home-search-panel');
const form = panel.querySelector('#search-form');
const input = form.querySelector('#search-input');
const results = panel.querySelector('#search-results ul');
const status = panel.querySelector('[role="status"]');
const suggestion = panel.querySelector('[data-suggestion]');
const retry = panel.querySelector('[data-retry-indexes]');
const exportLinks = panel.querySelector('[data-export-links]');
const copySearch = panel.querySelector('[data-copy-search]');
const searchLink = panel.querySelector('.home-search-link');
const topic = panel.querySelector('[data-search-topic]');
const website = panel.querySelector('[data-search-site]');
const scopes = panel.querySelectorAll('[data-scope]');
const toggle = document.querySelector('#icon');
const directory = document.querySelector('.home-page-directory');
const directoryTopic = directory.querySelector('select');
const topics = document.querySelector('#home-topics');
const entries = new Map();
const sources = new Set();
const externalIndex = 'assets/external-pages.json';
let externalStatus = '';
let scope = 'all';
let opener = toggle;

const savedShortcut = document.querySelector('.home-open-saved');
const bookmark = document.querySelector('#home-bookmark').content.firstElementChild;
const storageKey = 'digital-lab.saved.v1';
let temporary = false;
let saved = readSaved();

// Store only keys. Links and labels always come from the current site index.
function readSaved() {
  try {
    const keys = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(keys)) return new Set(keys.filter(key => typeof key === 'string'));
  } catch {
    // Malformed data or private browsing should not block search.
  }
  return new Set();
}

function updateShortcut() {
  savedShortcut.hidden = !saved.size;
  savedShortcut.querySelector('span').textContent = saved.size + (temporary ? ' · this tab only' : '');
}

function updateButton(button, entry) {
  const active = saved.has(entry.key);
  button.setAttribute('aria-pressed', String(active));
  button.title = active ? `Remove ${entry.title} from saved` : `Save ${entry.title}`;
  button.setAttribute('aria-label', button.title);
}

function updateBookmarks(entry) {
  if (entry.cardButton) updateButton(entry.cardButton, entry);
  if (entry.row) updateButton(entry.row.lastElementChild, entry);
}

function makeBookmark(entry) {
  const button = bookmark.cloneNode(true);
  updateButton(button, entry);
  button.addEventListener('click', () => {
    if (!saved.delete(entry.key)) saved.add(entry.key);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...saved]));
      temporary = false;
    } catch {
      temporary = true;
    }
    updateBookmarks(entry);
    updateShortcut();
    if (!panel.hidden && (scope === 'saved' || temporary)) showMatches();
  });
  return button;
}

window.addEventListener('storage', event => {
  if (temporary || (event.key !== storageKey && event.key !== null)) return;
  saved = readSaved();
  updateShortcut();
  for (const entry of entries.values()) updateBookmarks(entry);
  if (scope === 'saved') showMatches();
});
updateShortcut();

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
  entries.set(key, { key, href, title, host, compact: compact(title), subtitle, words, scope: local ? 'local' : 'external' });
}

for (const card of document.querySelectorAll('#home-work .home-project')) {
  const target = destination(card.querySelector('a').href);
  addEntry(target, card.querySelector('h3').textContent,
    card.querySelector('.home-project-type').textContent, card.querySelector('p').textContent);
  const entry = entries.get(target.key);
  entry.art = card.querySelector('.home-project-art');
  entry.cardButton = makeBookmark(entry);
  card.append(entry.cardButton);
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
  const { topic, alias = '' } = link.dataset;
  addEntry(target, title, '', alias);
  const entry = entries.get(target.key);
  entry.topic = topic;
  if (alias && !entry.art && alias !== entry.title) entry.subtitle = alias + ' · ' + entry.subtitle;
  const words = [link.textContent, title, alias].join(' ').toLowerCase();
  return { row: link.parentElement, words, topic };
});

// Derive both menus and the topic counts from the same HTML links. The two
// chat modes and API reference remain under All site links.
const browseAll = topics.querySelector('[data-browse=html]');
browseAll.querySelector('span').textContent = pages.length;
topic.options[1].textContent += ' (' + pages.length + ')';
for (const button of topics.querySelectorAll('.topic-grid button')) {
  const category = button.dataset.browse;
  const label = button.querySelector('strong').textContent;
  const count = pages.filter(page => page.topic === category).length;
  button.querySelector('span').textContent = count + ' pages';
  const option = new Option(label + ' (' + count + ')', category);
  topic.add(option);
  directoryTopic.add(option.cloneNode(true));
}

function updateWebsites() {
  const counts = new Map();
  for (const entry of entries.values()) {
    if (entry.scope === 'external') counts.set(entry.host, (counts.get(entry.host) || 0) + 1);
  }
  const sites = [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b));
  const previous = website.value;
  if (previous && !counts.has(previous)) sites.push([previous, 0]);
  website.replaceChildren(new Option('All websites', ''), ...sites.map(([host, n]) =>
    new Option(host + ' (' + n + ')', host)));
  website.value = previous;
}

function termsFor(value) {
  return value.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

function compact(value) {
  return value.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

// Only suggest a title one edit away. Keep exact results and navigation intact.
function nearTitle(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) {
    return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  }
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

suggestion.addEventListener('click', () => {
  input.value = suggestion.value;
  input.focus();
  search();
});

// Browser-importable bookmarks. Serialize only the links currently shown in
// Saved, never arbitrary storage values or the user's search text.
exportLinks.addEventListener('click', () => {
  const site = new URL(document.querySelector('link[rel=canonical]').href);
  const lines = ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Digital Lab bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>',
    '    <DT><H3>Digital Lab</H3>', '    <DL><p>'];
  for (const link of results.querySelectorAll('a')) {
    const item = document.createElement('a');
    item.href = link.origin === location.origin ? site.origin + link.pathname + link.search + link.hash : link.href;
    item.textContent = link.firstChild.textContent;
    lines.push('        <DT>' + item.outerHTML.replace(/^<a href=/, '<A HREF=').replace(/<\/a>$/, '</A>'));
  }
  lines.push('    </DL><p>', '</DL><p>');
  const file = new Blob([lines.join('\n')], { type: 'text/html;charset=utf-8' });
  const download = document.createElement('a');
  download.download = 'digital-lab-bookmarks.html';
  download.href = URL.createObjectURL(file);
  download.click();
  setTimeout(() => URL.revokeObjectURL(download.href), 10000);
});

function resultRow(entry) {
  const row = document.createElement('li');
  const link = document.createElement('a');
  link.href = entry.href;
  link.textContent = entry.title;
  if (entry.scope === 'external') link.className = 'external';
  const subtitle = document.createElement('small');
  subtitle.textContent = entry.subtitle;
  link.append(subtitle);
  if (entry.art) {
    link.classList.add('home-featured-result');
    link.append(entry.art.cloneNode(true));
  }
  row.append(link, makeBookmark(entry));
  return row;
}

function showMatches() {
  if (panel.hidden) return;
  const terms = termsFor(input.value);
  const phrase = terms.join(' ');
  const key = compact(phrase);
  let alternative;
  const matches = [];
  for (const entry of entries.values()) {
    if (scope === 'saved' ? !saved.has(entry.key) : scope !== 'all' && entry.scope !== scope) continue;
    if (scope === 'local' && topic.value &&
        (topic.value === 'html' ? !entry.topic : entry.topic !== topic.value)) continue;
    if (scope === 'external' && website.value && entry.host !== website.value) continue;
    if (!terms.every(term => entry.words.includes(term)) &&
        !(key.length >= 4 && entry.compact.includes(key))) {
      if (!alternative && nearTitle(key, entry.compact)) alternative = entry.title;
      continue;
    }
    const title = entry.title.toLowerCase();
    const rank = title === phrase || (key && entry.compact === key) ? 0 :
      title.startsWith(phrase) ? 1 : title.includes(phrase) ? 2 : 3;
    matches.push({ entry, rank });
  }
  matches.sort((a, b) => a.rank - b.rank);
  suggestion.hidden = matches.length > 0 || !alternative;
  if (!suggestion.hidden) {
    suggestion.value = alternative;
    suggestion.textContent = 'Did you mean “' + alternative + '”?';
  }
  exportLinks.hidden = scope !== 'saved' || !matches.length;
  retry.hidden = scope === 'local' || sources.has(externalIndex);
  topic.hidden = scope !== 'local';
  website.hidden = scope !== 'external' || website.options.length === 1;
  copySearch.hidden = scope === 'saved' || (!phrase && scope === 'all') || input.value.length > 256;
  exportLinks.textContent = 'Export ' + matches.length + (matches.length === 1 ? ' link' : ' links');
  const empty = scope !== 'saved' ? 'No matches. Try Kai, Unicode, or Help.'
    : saved.size ? 'No saved matches. Try a different search.'
    : 'Use the bookmark button on a project or result to save it here.';
  const count = matches.length
    ? matches.length + (matches.length === 1 ? ' result' : ' results')
    : suggestion.hidden ? empty : 'No exact matches.';
  status.textContent = scope !== 'local' && externalStatus
    ? (matches.length ? count + ' · ' : '') + externalStatus
    : count;
  if (temporary) status.textContent += ' · Changes last only in this tab.';

  // Reuse rows between searches and restore keyboard focus after a late
  // catalog response or the removal of an item from Saved.
  const focused = document.activeElement;
  const row = results.contains(focused) ? focused.closest('li') : null;
  const href = row?.firstElementChild.href;
  const index = row ? [...results.children].indexOf(row) : -1;
  const rows = matches.map(({ entry }) => entry.row ??= resultRow(entry));
  results.replaceChildren(...rows);
  if (row) {
    const next = rows.find(item => item.firstElementChild.href === href) || rows[index] || rows.at(-1);
    const control = focused.matches('button') ? next?.lastElementChild : next?.firstElementChild;
    (control || input).focus({ preventScroll: true });
  }
}

async function loadSource(path, read) {
  if (sources.has(path)) return;
  sources.add(path);
  if (path === externalIndex) externalStatus = 'Loading external links…';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(path, { signal: controller.signal });
    if (!response.ok) throw new Error('Index unavailable');
    await read(response);
    if (path === externalIndex) externalStatus = '';
  } catch {
    // Reopening search retries only the unavailable sources.
    sources.delete(path);
    if (path === externalIndex) externalStatus = 'External list unavailable.';
  } finally {
    clearTimeout(timeout);
  }
  updateWebsites();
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
  resetSearchLink();
  form.classList.toggle('expanded', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) {
    input.focus();
    loadIndexes();
    showMatches();
  } else if (restoreFocus) {
    (opener.hidden ? toggle : opener).focus();
  }
}

function search() {
  resetSearchLink();
  results.scrollTop = 0;
  showMatches();
}

function selectScope(next) {
  scope = next;
  topic.value = '';
  website.value = '';
  for (const option of scopes) option.setAttribute('aria-pressed', String(option.dataset.scope === scope));
}

function openSearch(source = toggle) {
  const fromTopic = topics.contains(opener);
  opener = source;
  if (source === savedShortcut) {
    input.value = '';
    selectScope('saved');
    results.scrollTop = 0;
  } else if (scope === 'saved' || fromTopic) {
    selectScope('all');
  }
  setExpanded(true);
}

savedShortcut.addEventListener('click', () => openSearch(savedShortcut));
retry.addEventListener('click', () => {
  input.focus();
  loadIndexes();
  showMatches();
});
toggle.addEventListener('click', () => panel.hidden ? openSearch() : setExpanded(false));
form.addEventListener('submit', event => {
  event.preventDefault();
  search();
});
input.addEventListener('input', search);
topic.addEventListener('change', search);
website.addEventListener('change', search);
for (const button of scopes) {
  button.addEventListener('click', () => {
    selectScope(button.dataset.scope);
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
    openSearch();
  }
});

// Use the same arrow-key behavior in both lists, without interfering with
// normal Tab navigation or typing inside the filter fields.
function navigate(event, field, list) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  if (event.target !== field && !list.contains(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  const control = event.target.matches('button') ? 'button' : 'a';
  const links = [...list.querySelectorAll(':scope > li:not([hidden]) > ' + control)];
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
  for (const { row, words, topic } of pages) {
    row.hidden = (directoryTopic.value && topic !== directoryTopic.value) ||
      !terms.every(term => words.includes(term));
    if (!row.hidden) count++;
  }
  filter.querySelector('[role="status"]').textContent = count ? count + ' / ' + pages.length : 'No matches';
  list.scrollTop = 0;
}
filter.hidden = false;
field.addEventListener('input', filterPages);
directoryTopic.addEventListener('change', filterPages);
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

// Share only an explicit search. Keep the text in a fragment and never
// serialize visitor bookmarks, unrelated query parameters or arbitrary URLs.
function resetSearchLink() {
  copySearch.textContent = 'Copy search link';
  searchLink.hidden = true;
}

function resultURL() {
  const url = new URL(location.pathname, location.origin);
  const params = new URLSearchParams({ scope });
  if (input.value.trim()) params.set('q', input.value.trim());
  if (scope === 'local' && topic.value) params.set('topic', topic.value);
  if (scope === 'external' && website.value) params.set('site', website.value);
  url.hash = 'find?' + params;
  return url.href;
}

copySearch.addEventListener('click', async () => {
  if (scope === 'saved') return;
  const link = resultURL();
  try {
    await navigator.clipboard.writeText(link);
    if (link === resultURL()) copySearch.textContent = 'Link copied';
  } catch {
    if (panel.hidden || link !== resultURL()) return;
    searchLink.value = link;
    searchLink.hidden = false;
    searchLink.focus();
    searchLink.select();
  }
});

function browse(source, next, query = '', category = '', host = '') {
  opener = source;
  selectScope(next);
  input.value = query;
  if (next === 'local') topic.value = category;
  if (next === 'external' && host) {
    // The site catalog can finish loading after a link is opened.
    if (![...website.options].some(option => option.value === host)) website.add(new Option(host, host));
    website.value = host;
  }
  results.scrollTop = 0;
  setExpanded(true);
}

topics.addEventListener('click', event => {
  const button = event.target.closest('button[data-browse]');
  if (!button) return;
  const category = button.dataset.browse;
  browse(button, category === 'external' ? 'external' : 'local', '', category);
});
topics.hidden = false;
document.querySelector('a[href="#home-topics"]').hidden = false;

function openSharedSearch() {
  if (!location.hash.startsWith('#find?') || location.hash.length > 3500) return;
  const params = new URLSearchParams(location.hash.slice(6));
  const query = params.get('q') || '';
  const next = params.get('scope');
  const category = params.get('topic') || '';
  const host = params.get('site') || '';
  if (!['all', 'local', 'external'].includes(next) || query.length > 256 ||
      ![...topic.options].some(option => option.value === category) ||
      !/^[a-z0-9.-]{0,253}$/.test(host)) return;
  browse(toggle, next, query, category, host);
}

window.addEventListener('hashchange', openSharedSearch);
openSharedSearch();
