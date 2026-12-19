// Only homepage navigations have a fallback. Never cache live pages, form
// requests, credentials, third-party resources or URLs containing user data.
// Bump this version when updating the offline editor or its assets.
const cacheName = 'digital-lab-offline-sketch-v1';
const prefix = '/.digital-lab-offline/';
const assets = ['home-lab.css', 'home-signal.js', 'home-sketchbook.js', 'images/home-traces.svg'];

function offlineResponse(sketch = '', dialogs = '') {
  const editor = sketch && dialogs;
  const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Digital Lab · Offline</title>
  ${editor ? `<link rel="stylesheet" href="${prefix}home-lab.css">
  <script type="module" src="${prefix}home-signal.js"></script>` : ''}
</head>
<body class="lab-offline">
  <main id="home-lab">
    <div class="home-frame">
      <section class="home-intro">
        <div>
          <h1>Digital Lab is offline</h1>
          ${editor ? '<p class="home-lede">Keep drawing, save to Sketchbook or export a design.</p>' : ''}
          <p class="home-intro-detail">Reconnect to open the portfolio and its experiments.</p>
          <div class="home-actions"><a class="home-primary" href="/">Try again</a></div>
        </div>
        ${sketch}
      </section>
      ${dialogs}
    </div>
  </main>
</body>
</html>`;
  return new Response(page, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'",
  } });
}

async function publicFile(path) {
  const response = await fetch(path, { cache: 'no-cache', credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('Offline asset unavailable');
  return response;
}

async function installEditor() {
  const cache = await caches.open(cacheName);
  const html = await (await publicFile('/index.html')).text();
  // Reuse the editor markup so its controls never drift from the online version.
  function extract(name) {
    const start = '<!-- offline-' + name + ':start -->';
    const end = '<!-- offline-' + name + ':end -->';
    const fragment = html.split(start)[1];
    if (!fragment?.includes(end)) throw new Error('Missing editor markup');
    return fragment.split(end)[0];
  }
  const page = offlineResponse(extract('sketch'), extract('dialogs'));
  await Promise.all(assets.map(async asset => {
    const response = await publicFile('/assets/' + asset);
    // Keep relative imports inside the offline namespace, away from normal requests.
    const type = response.headers.get('Content-Type');
    await cache.put(prefix + asset, new Response(response.body, { headers: { 'Content-Type': type } }));
  }));
  await cache.put(prefix, page);
}

self.addEventListener('install', event => {
  // If storage is unavailable, keep the original small retry page working.
  event.waitUntil(installEditor().catch(() => {}));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names
    .filter(name => /^digital-lab-offline-sketch-v\d+$/.test(name) && name !== cacheName)
    .map(name => caches.delete(name)))).catch(() => {}));
});

async function offlinePage() {
  try {
    const page = await caches.match(prefix, { cacheName });
    if (page) return page;
  } catch {
    // Cache storage can be disabled or evicted.
  }
  return offlineResponse();
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(offlinePage));
  } else if (!url.search && url.pathname.startsWith(prefix) && assets.includes(url.pathname.slice(prefix.length))) {
    event.respondWith(caches.match(request, { cacheName }).then(asset => asset || Response.error()));
  }
});
