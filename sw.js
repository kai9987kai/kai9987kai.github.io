// Only the homepage uses this offline response. Other pages and requests keep
// their normal browser handling, including authentication and model downloads.
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin ||
      !['/', '/index.html'].includes(url.pathname)) return;

  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Digital Lab · Offline</title>' +
    '<main><h1>Digital Lab is offline</h1><p>Reconnect to open the portfolio and its experiments.</p>' +
    '<a href="/">Try again</a></main></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )));
});
