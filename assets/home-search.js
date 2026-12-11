const form = document.querySelector('#search-form');
const input = form.querySelector('#search-input');
const results = document.querySelector('#search-results');
const toggle = document.querySelector('#icon');
const entries = new Map();
const sources = new Set();
let currentQuery = null;

function addEntry(href, title, detail = '', keywords = '') {
  const url = new URL(href, document.baseURI);
  if (!['http:', 'https:'].includes(url.protocol)) return;
  // The sitemap uses the site's apex domain. Resolve its pages on the current
  // deployment so local previews and the custom domain share the same results.
  const local = ['kai9987kai.co.uk', 'www.kai9987kai.co.uk'].includes(url.hostname);
  const key = local ? new URL(url.pathname + url.search + url.hash, location.origin).href : url.href;
  const words = [title, detail, keywords, url.href].join(' ').toLowerCase();
  const existing = entries.get(key);
  if (existing) existing.words += ' ' + words;
  else entries.set(key, { href: key, title, detail, words });
}

for (const card of document.querySelectorAll('#home-work .home-project')) {
  addEntry(card.querySelector('a').href, card.querySelector('h3').textContent,
    card.querySelector('.home-project-type').textContent, card.querySelector('p').textContent);
}
for (const link of document.querySelectorAll('.home-ai a, .home-work-foot a')) {
  addEntry(link.href, link.textContent.replace('→', '').trim(),
    link.closest('.home-ai') ? 'Champion Chat' : 'Project resources');
}

function showMatches() {
  if (currentQuery === null) return;
  const terms = currentQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = [...entries.values()].filter(entry => terms.every(term => entry.words.includes(term)));
  const fragment = document.createDocumentFragment();
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  message.textContent = matches.length
    ? matches.length + (matches.length === 1 ? ' result' : ' results')
    : 'No matches. Try Kai, Unicode, or Help.';
  fragment.append(message);
  const list = document.createElement('ul');
  for (const entry of matches) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = entry.href;
    link.textContent = entry.title;
    if (entry.detail) {
      const detail = document.createElement('small');
      detail.textContent = entry.detail;
      link.append(detail);
    }
    item.append(link);
    list.append(item);
  }
  if (matches.length) fragment.append(list);
  // A late catalog response should not displace a keyboard user's focused link.
  const focusedHref = results.contains(document.activeElement) ? document.activeElement.href : null;
  results.replaceChildren(fragment);
  if (focusedHref) [...list.querySelectorAll('a')].find(link => link.href === focusedHref)?.focus({preventScroll:true});
}

async function loadSource(path, read) {
  if (sources.has(path)) return;
  sources.add(path);
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Index unavailable');
    await read(response);
    showMatches();
  } catch {
    sources.delete(path);
  }
}

function loadIndexes() {
  loadSource('assets/external-pages.json', async response => {
    for (const page of await response.json()) {
      addEntry(page.url, page.title, new URL(page.url).hostname, page.aliases);
    }
  });
  loadSource('Sitemap.xml', async response => {
    const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('Invalid sitemap');
    for (const loc of xml.getElementsByTagName('loc')) {
      const href = loc.textContent.trim();
      try {
        const path = new URL(href).pathname;
        const title = decodeURI(path).replace(/^\/|\.html$|\/$/gi, '').replace(/[-_]+/g, ' ').trim();
        addEntry(href, title || 'Homepage', 'Site page');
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
        addEntry(project.url, project.name, project.category, [project.stack, project.summary].join(' '));
      } catch {
        // Project exports can contain incomplete URLs.
      }
    }
  });
}

function setExpanded(open) {
  form.classList.toggle('expanded', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) {
    input.focus();
    loadIndexes();
  } else {
    toggle.focus();
  }
}

toggle.addEventListener('click', () => setExpanded(!form.classList.contains('expanded')));
form.addEventListener('submit', event => {
  event.preventDefault();
  currentQuery = input.value.trim();
  showMatches();
});
document.querySelector('#dropdown-menu-0').addEventListener('keydown', event => {
  if (event.key === 'Escape' && form.classList.contains('expanded')) {
    event.preventDefault();
    setExpanded(false);
  }
});
