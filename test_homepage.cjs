// With Playwright and Chromium available, serve the checkout on localhost:
// python3 -m http.server 8000 --bind 127.0.0.1
// node test_homepage.cjs 8000
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');

const origin = 'http://127.0.0.1:' + (process.argv[2] || 8000);
const files = execFileSync('git', ['ls-files', '-z'], { cwd: __dirname, encoding: 'utf8' })
  .split('\0').filter(file => /\.html?$/i.test(file) && !file.split('/').pop().startsWith('~$'));
const external = require('./assets/external-pages.json');
const catalog = require('./kai9987kai_portfolio_manifest.json').projects;
const destinations = new Set([...external, ...catalog].map(entry => new URL(entry.url).href));

async function checkStudio(page) {
  const dialog = page.locator('#sketch-studio');
  const expand = page.locator('[data-expand-sketch]');
  const phase = page.locator('.home-phase input');
  await expand.click();
  await dialog.locator('[data-signal=knot]').click();
  await dialog.locator('[data-palette=iris]').click();
  await dialog.locator('[data-layers]').press('Home');
  await dialog.locator('[data-speed]').press('Home');
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  const canvas = dialog.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.up();
  assert.ok(Math.abs(Number(await phase.inputValue()) - 90) <= 2);

  const angle = await phase.inputValue();
  const twist = dialog.locator('[data-twist]');
  await twist.press('Home');
  const state = () => dialog.evaluate(el => [
    el.querySelector('[data-signal][aria-pressed=true]').dataset.signal,
    el.querySelector('[data-palette][aria-pressed=true]').dataset.palette,
    ...Array.from(el.querySelectorAll('input[type=range]'), input => input.value),
  ]);
  const before = await state();
  await dialog.locator('[data-remix]').click();
  const remixed = await state();
  assert.notEqual(before[0], remixed[0]);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await state(), before);
  await dialog.locator('[data-redo]').click();
  assert.deepEqual(await state(), remixed);
  await dialog.locator('[data-undo]').click();
  const [file] = await Promise.all([
    page.waitForEvent('download'), dialog.locator('[data-vector-sketch]').click(),
  ]);
  assert.equal(file.suggestedFilename(), 'signal-knot-' + angle + '.svg');
  const svg = await readFile(await file.path(), 'utf8');
  assert.deepEqual(await page.evaluate(text => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    return [doc.documentElement.localName, doc.querySelectorAll('path').length,
      doc.querySelectorAll('stop').length, !!doc.querySelector('parsererror, script')];
  }, svg), ['svg', 8, 5, false]);

  const [animation] = await Promise.all([
    page.waitForEvent('download'), dialog.locator('[data-loop-sketch]').click(),
  ]);
  assert.equal(animation.suggestedFilename(), 'signal-knot-' + angle + '-loop.svg');
  const motion = await readFile(await animation.path(), 'utf8');
  assert.deepEqual(await page.evaluate(text => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const loops = [...doc.querySelectorAll('animate')];
    return [loops.length, loops.every(item => {
      const values = item.getAttribute('values').split(';');
      return item.getAttribute('dur') === '57600ms' && values[0] !== values[1] &&
        values[0] === values.at(-1) && item.getAttribute('repeatCount') === 'indefinite';
    }), !!doc.querySelector('parsererror, script, image, foreignObject')];
  }, motion), [8, true, false]);

  // Also exercise the selectable link shown when clipboard access is denied.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await dialog.locator('[data-copy-sketch]').click();
  const link = await dialog.getByRole('textbox', { name: 'Sketch link' }).inputValue();
  assert.equal(link, origin + '/?signal=knot&phase=' + angle + '&palette=iris&layers=8&twist=-180&speed=0.25#signal-sketch');
  await page.keyboard.press('Escape');
  await page.locator('.home-intro [data-expand-sketch]').waitFor();
  assert.ok(await expand.evaluate(el => el === document.activeElement));
  await page.goto(link);
  assert.equal(await phase.inputValue(), angle);
  assert.equal(await page.locator('[data-signal=knot]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-palette=iris]').getAttribute('aria-pressed'), 'true');
  await expand.click();
  assert.equal(await dialog.locator('[data-layers]').inputValue(), '8');
  assert.equal(await dialog.locator('[data-speed]').inputValue(), '0.25');
  assert.equal(await twist.inputValue(), '-180');
  await dialog.locator('[data-reset-sketch]').click();
  assert.equal(await twist.inputValue(), '0');
  assert.equal(await phase.inputValue(), '35');
  assert.equal(await dialog.locator('[data-signal=orbit]').getAttribute('aria-pressed'), 'true');
  await expand.click();
  await page.locator('.home-intro [data-expand-sketch]').waitFor();
}

// Hold third-party resources open until the site is usable, then simulate a
// disconnected visitor. No form submissions or share requests leave the test.
async function checkProviders(browser) {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  const errors = [];
  const submissions = [];
  const failedAssets = [];
  let feedAvailable = false;
  let feedAttempts = 0;
  let timelines = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400) failedAssets.push(url.pathname);
  });
  await page.context().addCookies([{ url: origin, name: 'cookiesDirective', value: '1' }]);
  let resume;
  const stalled = new Promise(resolve => { resume = resolve; });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    await stalled;
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.hostname === 'api.jublo.net') {
      if (request.method() === 'OPTIONS') {
        return route.fulfill({ headers: { ...headers, 'Access-Control-Allow-Headers': 'x-authorization, content-type' } });
      }
      if (url.pathname.endsWith('/oauth2/token')) {
        feedAttempts++;
        if (!feedAvailable) return route.fulfill({ headers, status: 401, json: { error: 'Unavailable' } });
        return route.fulfill({ headers, json: { access_token: 'local-test' } });
      }
      timelines++;
      return route.fulfill({ headers, json: [{
        id: 42, id_str: '42', created_at: '2024-01-01T00:00:00Z', text: 'Example feed entry',
        user: { screen_name: 'example', name: 'Author', profile_image_url: origin + '/assets/images/icon-150x150.png' },
        entities: { media: [] },
      }] });
    }
    if (url.hostname === 'formoid.net' && url.pathname === '/api/push') {
      const { form } = JSON.parse(request.postData());
      submissions.push(form);
      return route.fulfill({ headers, contentType: 'text/plain', body: '{"response":"OK"}' });
    }
    if (url.hostname.endsWith('.xano.io') && url.pathname.includes('/auth/')) {
      if (request.method() === 'OPTIONS') {
        return route.fulfill({ headers: { ...headers, 'Access-Control-Allow-Headers': 'content-type' } });
      }
      submissions.push([url.pathname.split('/').pop(), request.postDataJSON()]);
      return route.fulfill({ headers, status: 401, body: '{}' });
    }
    return route.abort();
  });
  try {
    await page.goto(origin, { waitUntil: 'commit' });
    await page.locator('[data-play-sketch]').waitFor();
    await page.locator('#icon').click();
    await page.waitForFunction(n => document.querySelectorAll('#search-results a').length === n,
      files.length + destinations.size + 3);
    await page.keyboard.press('Escape');
  } finally {
    resume();
  }
  await page.waitForLoadState('load');
  assert.equal(await page.locator('[data-model-status]').textContent(), 'Preview');
  for (const view of ['top', 'side', 'reverse', 'angle']) {
    const button = page.locator('[data-view="' + view + '"]');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    const poster = await page.locator('model-viewer').getAttribute('poster');
    assert.ok(poster.endsWith('home-ship-' + view + '.webp'));
    const displayed = await page.locator('.ship-stage').evaluate(stage =>
      getComputedStyle(stage, '::after').backgroundImage);
    assert.equal(displayed, 'url("' + origin + '/' + poster + '")');
    assert.deepEqual(await page.evaluate(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, poster), [1120, 700]);
  }

  for (const name of ['login', 'signup']) {
    const opener = page.locator('#' + name + '-btn');
    const dialog = page.locator('#' + name + '-popup');
    await opener.click();
    assert.ok(await dialog.locator('[type=email]').evaluate(input => input === document.activeElement));
    await dialog.locator('[type=email]').fill('test@example.com');
    await dialog.locator('[type=password]').fill('example only');
    await dialog.locator('[type=submit]').click();
    await dialog.getByRole('status').filter({ hasText: /failed/ }).waitFor();
    assert.ok(await dialog.locator('[type=submit]').isEnabled());
    await page.keyboard.press('Escape');
    assert.ok(await opener.evaluate(button => button === document.activeElement));
  }
  assert.deepEqual(submissions, ['login', 'signup'].map(name =>
    [name, { email: 'test@example.com', password: 'example only' }]));
  for (const [title, fields] of [
    ['Subscribe to our Newsletter', { Email: 'test@example.com' }],
    ['Contact Form', { Name: 'Visitor', Email: 'test@example.com', Phone: '01234', Message: 'Local test' }],
  ]) {
    const form = page.locator('form[data-form-title="' + title + '"]');
    for (const [key, value] of Object.entries(fields)) {
      await form.locator('[data-form-field="' + key + '"]').fill(value);
    }
    await form.locator('[name=gdpr]').check();
    await form.locator('[type=submit]').click();
    await form.locator('..').locator('.alert-success').waitFor();
    assert.deepEqual(submissions.at(-1), { title, data: Object.entries(fields) });
  }

  const social = page.locator('.archive-sharing button[aria-label]');
  assert.equal(await social.count(), 6);
  await page.evaluate(() => {
    window.shares = [];
    window.open = url => {
      window.shares.push(new URL(url, location.href).hostname);
      return { focus() {}, closed: true };
    };
  });
  for (const button of await social.all()) await button.press('Enter');
  assert.equal(await page.evaluate(() => new Set(window.shares).size), 6);
  assert.equal(feedAttempts, 1, 'Denied feed requests must not enter a retry loop');
  assert.equal(timelines, 0);
  assert.equal(await page.locator('.archive-channels nav a:visible').count(), 2);
  feedAvailable = true;
  const classic = page.locator('[data-classic-style]');
  await classic.click();
  await page.reload();
  await page.locator('#feed-4').getByText(/Example feed entry/).waitFor();
  assert.equal(feedAttempts, 2);
  assert.equal(timelines, 1);
  const greeting = page.locator('#popup');
  await greeting.waitFor();
  const handle = page.locator('#drag-handle');
  await handle.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 14);
  await page.mouse.down();
  await page.mouse.move(20, 0, { steps: 4 });
  await page.mouse.up();
  await page.locator('#popup.floating').waitFor();
  await page.locator('#close-btn').click();
  assert.equal(await greeting.isVisible(), false);
  assert.equal(await classic.getAttribute('aria-pressed'), 'true');
  for (const style of ['classic', 'lab']) {
    if (style === 'lab') await classic.click();
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      const dimensions = await page.evaluate(() => [
        document.documentElement.scrollWidth, document.querySelector('.navbar').offsetHeight,
      ]);
      assert.equal(dimensions[0], width, style + ' width');
      assert.ok(dimensions[1] <= 85, style + ' navigation height at ' + width);
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failedAssets, []);
  await page.close();
  console.log('Slow services, model views, accounts, forms, feeds, sharing and both layouts passed');
}

async function checkBook(page, temporary = false) {
  const book = page.locator('#sketchbook');
  const open = page.locator('[data-sketchbook]');
  const name = book.locator('#sketch-name');
  const saved = book.locator('.book-remove');
  const file = book.locator('[type=file]');
  const status = book.getByRole('status');
  const sketch = page.locator('#signal-sketch');
  const active = () => sketch.locator('[data-signal][aria-pressed=true]').getAttribute('data-signal');
  await open.click();
  assert.ok(await book.evaluate(el => el.scrollWidth === el.clientWidth));
  assert.equal(await book.locator('.book-load').count(), 6);
  await book.getByRole('button', { name: 'Open Afterglow' }).click();
  assert.equal(await active(), 'helix');
  await open.click();
  await name.fill('Sunset <test>');
  await name.press('Enter');
  assert.equal(await saved.count(), 1);
  if (temporary) {
    assert.match(await book.locator('[data-book-storage]').textContent(), /tab only/);
    await page.keyboard.press('Escape');
    await open.click();
    assert.equal(await saved.count(), 1);
    await page.keyboard.press('Escape');
    return;
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'), book.locator('[data-export-book]').click(),
  ]);
  const contents = await readFile(await download.path());
  const backup = JSON.parse(contents);
  const expected = { mode: 'helix', palette: 'ember', phase: '18', layers: '38', twist: '-35', speed: '0.75' };
  assert.deepEqual(backup, { version: 1, sketches: [{ name: 'Sunset <test>', state: expected }] });
  await page.reload();
  await sketch.locator('[data-expand-sketch]').click();
  await open.click();
  assert.equal(await saved.count(), 1);
  assert.equal(await book.locator('.book-load strong').textContent(), 'Sunset <test>');
  assert.equal(await book.locator('test').count(), 0);
  await book.locator('.book-load').click();
  assert.equal(await active(), 'helix');
  assert.equal(await page.locator('#sketch-studio').isVisible(), true);
  assert.ok(await open.evaluate(el => document.activeElement === el));
  await page.keyboard.press('Control+z');
  assert.equal(await active(), 'orbit');
  await page.keyboard.press('Control+Shift+z');
  assert.equal(await active(), 'helix');
  await open.click();
  await saved.click();
  assert.equal(await saved.count(), 0);
  await book.locator('[data-undo-remove]').click();
  assert.equal(await saved.count(), 1);
  await saved.click();
  const upload = buffer => file.setInputFiles({ name: 'book.json', mimeType: 'application/json', buffer });
  await upload(contents);
  await saved.waitFor();
  await upload(contents);
  await status.getByText(/already in your book/).waitFor();
  for (const patch of [{ mode: '__proto__' }, { layers: '999' }, { palette: 'constructor' }]) {
    await book.locator('[data-book-list=saved]').click();
    const bad = { name: 'Broken', state: { ...expected, ...patch } };
    await upload(Buffer.from(JSON.stringify({ version: 1, sketches: [bad] })));
    await status.getByText(/unchanged/).waitFor();
    assert.equal(await saved.count(), 1);
  }
  await book.locator('[data-book-list=starters]').click();
  await book.getByRole('button', { name: 'Open Light well' }).click();
  assert.equal(await active(), 'prism');
  await page.keyboard.press('Escape');
  await page.locator('.home-intro [data-sketchbook]').waitFor();
}

async function checkOfflineEditor(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.context().addCookies([{ url: origin, name: 'cookiesDirective', value: '1' }]);
  await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  await page.goto(origin + '/index.html?signal=prism&phase=125&unrelated=ignored');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const assets = await page.evaluate(async () => {
    const cachesInUse = (await caches.keys()).filter(k => k.startsWith('digital-lab-offline-sketch-'));
    const cache = await caches.open(cachesInUse[0]);
    return (await cache.keys()).map(request => request.url.slice(location.origin.length)).sort();
  });
  assert.deepEqual(assets, ['', 'home-lab.css', 'home-signal.js', 'home-sketchbook.js', 'images/home-traces.svg']
    .map(file => '/.digital-lab-offline/' + file));
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: 'Digital Lab is offline' }).waitFor();
  assert.equal(await page.locator('iframe, script:not([type=module]), form[action]').count(), 0);
  assert.equal(await page.locator('[data-signal=prism]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.home-phase input').inputValue(), '125');
  await page.locator('[data-sketchbook]').click();
  await page.fill('#sketch-name', 'Offline prism');
  await page.press('#sketch-name', 'Enter');
  await page.keyboard.press('Escape');
  await page.locator('[data-signal=helix]').click();
  await page.locator('[data-palette=ember]').click();
  const [png] = await Promise.all([
    page.waitForEvent('download'), page.locator('[data-save-sketch]').click(),
  ]);
  assert.equal(png.suggestedFilename(), 'signal-helix-125.png');
  await page.context().setOffline(false);
  await Promise.all([page.waitForNavigation(), page.getByText('Try again').click()]);
  await page.locator('#home-title').waitFor();
  await page.locator('[data-play-sketch]').waitFor();
  assert.ok(!page.url().includes('unrelated'));
  assert.equal(await page.locator('[data-signal=helix]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-palette=ember]').getAttribute('aria-pressed'), 'true');
  await page.locator('[data-sketchbook]').click();
  await page.getByRole('button', { name: 'Open Offline prism' }).click();
  assert.equal(await page.locator('[data-signal=prism]').getAttribute('aria-pressed'), 'true');
  // Removing just the editor cache should leave the original retry page intact.
  await page.evaluate(async () => {
    for (const k of await caches.keys()) if (k.startsWith('digital-lab-offline-sketch-')) await caches.delete(k);
  });
  await page.context().setOffline(true);
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Digital Lab is offline' }).waitFor();
  assert.equal(await page.locator('script').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Try again' }).getAttribute('href'), '/');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Offline editor, private cache scope, reconnect and retry fallback passed');
}

async function checkDiscovery(page) {
  const search = page.locator('#search-input');
  const results = page.locator('#search-results a');
  const topic = page.locator('[data-search-topic]');
  const website = page.locator('[data-search-site]');
  const share = page.locator('[data-copy-search]');
  const directory = await page.locator('#home-page-list a').evaluateAll(links =>
    links.map(link => ({ path: decodeURIComponent(link.pathname.slice(1)), topic: link.dataset.topic })));
  const categories = await page.locator('.topic-grid button').evaluateAll(items => items.map(b => b.dataset.browse));
  assert.equal(new Set(categories).size, 8);
  assert.ok(directory.every(item => categories.includes(item.topic)));
  await page.locator('#home-lab').getByRole('link', { name: 'Browse by topic' }).click();
  await page.locator('[data-browse=physics]').click();
  assert.equal(await topic.inputValue(), 'physics');
  assert.ok(await search.evaluate(input => document.activeElement === input));
  for (const category of [...categories, 'html']) {
    await topic.selectOption(category);
    const paths = await results.evaluateAll(links => links.map(link => {
      const path = decodeURIComponent(link.pathname.slice(1));
      return !path || path.endsWith('/') ? path + 'index.html' : path;
    }));
    assert.deepEqual(paths.sort(), directory.filter(item => category === 'html' || item.topic === category)
      .map(item => item.path).sort(), category);
  }
  await topic.selectOption('science');
  await search.fill('epigenetics');
  assert.ok((await results.evaluateAll(links => links.map(link => link.pathname))).includes('/mvm.html'));
  await topic.selectOption('physics');
  await search.fill('Quantum Dream');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await share.click();
  const link = await page.locator('.home-search-link').inputValue();
  assert.equal(link, origin + '/#find?scope=local&q=Quantum+Dream&topic=physics');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.browse), 'physics');
  await page.goto(link.replace('/#', '/index.html#'));
  await search.waitFor();
  assert.equal(await topic.inputValue(), 'physics');
  assert.equal(await search.inputValue(), 'Quantum Dream');
  assert.deepEqual(await results.evaluateAll(links => links.map(link => link.pathname).sort()),
    ['/QuantumDreamWeaver-Compact.html', '/QuantumDreamWeaver.html']);
  await page.keyboard.press('Escape');

  await page.locator('[data-browse=external]').click();
  await website.selectOption('github.com');
  await page.getByText(destinations.size + ' results', { exact: true }).waitFor({ state: 'hidden' });
  const github = new Set([...destinations].filter(href => new URL(href).hostname === 'github.com'));
  await page.waitForFunction(n => document.querySelectorAll('#search-results a').length === n, github.size);
  assert.deepEqual(new Set(await results.evaluateAll(links => links.map(link => link.href))), github);
  await page.locator('[data-scope=saved]').click();
  assert.equal(await share.isVisible(), false);
  assert.equal(await website.isVisible(), false);
  await page.keyboard.press('Escape');
}

async function checkFallbacks(browser) {
  for (const javaScriptEnabled of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 320, height: 680 }, javaScriptEnabled, serviceWorkers: 'block',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    if (javaScriptEnabled) {
      await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Storage blocked', 'SecurityError'); },
      }));
      await page.context().addCookies([{ url: origin, name: 'cookiesDirective', value: '1' }]);
    }
    await page.goto(origin);
    assert.equal(await page.locator('#home-progress').isVisible(), false);
    assert.equal(await page.locator('.home-project > a:visible').count(), 9);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    if (javaScriptEnabled) {
      await checkBook(page, true);
      await page.locator('.home-project .home-bookmark').first().click();
      const saved = page.locator('.home-open-saved');
      assert.match(await saved.textContent(), /this tab only/);
      await saved.click();
      assert.equal(await page.locator('#search-results a').count(), 1);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('320px passed with JavaScript disabled and with storage blocked');
}

async function check(browser, width) {
  const mobile = width < 768;
  const page = await browser.newPage({
    viewport: { width, height: 840 }, isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let offlineIndexes = true;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (offlineIndexes && /\/(external-pages.json|Sitemap.xml|kai9987kai_portfolio_manifest.json)$/.test(url.pathname)) {
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(origin);
  const consent = page.locator('#impliedsubmit');
  if (await consent.isVisible()) {
    // This plugin binds its click handler when the opening animation ends.
    await page.waitForFunction(() => !window.jQuery('#cookiesdirective').is(':animated'));
    await consent.click();
    await consent.waitFor({ state: 'detached' });
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  const skip = page.locator('.home-skip');
  await skip.focus();
  await skip.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'home-lab');
  assert.equal(await page.locator('#custom_tocList [href="#gallery-title"]').count(), 0);
  await page.locator('[data-surprise]').click();
  assert.equal(await page.locator('#home-gallery .gallery-strip button').count(), 9);
  await page.locator('.gallery-close').click();
  await page.locator('#home-gallery').waitFor({ state: 'hidden' });

  const nav = page.locator('#dropdown-menu-0');
  if (mobile) await nav.locator('.navbar-toggler').click();
  await nav.getByRole('link', { name: 'Pages', exact: true }).click();
  await nav.locator('.home-page-directory summary').click();
  const links = nav.locator('#home-page-list a');
  const paths = await links.evaluateAll(items => items.map(a => decodeURIComponent(a.pathname.slice(1))));
  assert.deepEqual(paths.sort(), [...files].sort());
  const filter = nav.getByRole('searchbox', { name: 'Filter pages' });
  const directoryTopic = nav.locator('.home-directory-filter select');
  await directoryTopic.selectOption('games');
  assert.equal(await links.filter({ visible: true }).count(), await nav.locator('#home-page-list [data-topic=games]').count());
  await directoryTopic.selectOption('');
  await filter.fill('Causal Trace');
  await filter.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.pathname), '/CausalTrace.html');
  await page.keyboard.press('Escape');

  const search = nav.locator('#search-input');
  const matches = nav.locator('#search-results a');
  await nav.locator('#icon').click();
  await nav.getByText(/External list unavailable/).waitFor();
  const indexed = await matches.evaluateAll(items => items.map(a => {
    const path = decodeURIComponent(a.pathname.slice(1));
    return (path.endsWith('/') || !path ? path + 'index.html' : path) + a.search;
  }));
  for (const file of files) assert.ok(indexed.includes(file), file);
  assert.equal(new Set(indexed).size, indexed.length);
  for (const mode of ['static', 'onnx']) assert.ok(indexed.includes('github_pages_chat/index.html?mode=' + mode));
  await search.fill('creative-canváspro');
  assert.equal(await matches.first().getAttribute('href'), origin + '/Creative%20Canvas%20Pro.html');
  await search.fill('Quantum Dream Weaevr');
  await nav.locator('[data-suggestion]').click();
  assert.equal(await search.inputValue(), 'Quantum Dream Weaver');
  assert.equal(await matches.first().getAttribute('href'), origin + '/QuantumDreamWeaver.html');

  offlineIndexes = false;
  if (width === 320) {
    await nav.locator('[data-retry-indexes]').click();
    assert.equal(await search.inputValue(), 'Quantum Dream Weaver');
    assert.ok(await search.evaluate(input => document.activeElement === input));
    await search.fill('');
  } else {
    await search.fill('');
    await search.press('Escape');
    await page.keyboard.press('/');
  }
  await nav.locator('[data-scope="external"]').click();
  await nav.getByText(destinations.size + ' results', { exact: true }).waitFor();
  const hrefs = await matches.evaluateAll(items => items.map(a => a.href));
  assert.deepEqual(new Set(hrefs), destinations);
  await search.fill('local-first packaging');
  await matches.filter({ hasText: 'Supermix' }).waitFor();
  await nav.getByRole('button', { name: 'Save Supermix', exact: true }).click();
  await search.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'icon');

  const cards = page.locator('.home-project');
  const projects = await cards.locator('a').evaluateAll(items => items.map(a => decodeURIComponent(a.pathname.slice(1))));
  for (const file of ['QuantumDreamWeaver.html', 'Creative Canvas Pro.html', 'Evolution-Studio.html']) {
    assert.ok(projects.includes(file));
  }
  for (const category of ['simulation', 'tools', '3d', 'all']) {
    await page.locator('[data-project-filter="' + category + '"]').click();
    assert.equal(await cards.filter({ visible: true }).count(), category === 'all' ? 9 : 3);
    if (category === 'tools') {
      const preview = page.getByRole('button', { name: 'Preview Creative Canvas Pro' });
      await preview.click();
      const gallery = page.locator('#home-gallery');
      assert.equal(await gallery.locator('.gallery-strip button').count(), 3);
      assert.ok(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.keyboard.press('ArrowLeft');
      assert.equal(await gallery.locator('h2').textContent(), 'Font Lab');
      await gallery.locator('[data-step="1"]').click();
      assert.equal(await gallery.locator('a').getAttribute('href'), origin + '/Creative%20Canvas%20Pro.html');
      await gallery.locator('.home-bookmark').click();
      await page.keyboard.press('Escape');
      await gallery.waitFor({ state: 'hidden' });
      assert.ok(await preview.evaluate(el => el === document.activeElement));
    }
  }
  await page.getByRole('button', { name: 'Remove Creative Canvas Pro from saved', exact: true }).click();
  await page.getByRole('button', { name: 'Save Creative Canvas Pro', exact: true }).click();
  const saved = page.locator('.home-open-saved');
  await saved.click();
  assert.equal(await matches.count(), 2);
  const [bookmarks] = await Promise.all([
    page.waitForEvent('download'), nav.getByRole('button', { name: 'Export 2 links' }).click(),
  ]);
  const html = await readFile(await bookmarks.path(), 'utf8');
  assert.match(html, /^<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  const exported = await page.evaluate(text => {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    return Array.from(doc.links, link => link.href);
  }, html);
  const supermix = await matches.filter({ hasText: 'Supermix' }).getAttribute('href');
  assert.deepEqual(exported.sort(), ['https://www.kai9987kai.co.uk/Creative%20Canvas%20Pro.html', supermix].sort());
  await search.press('Escape');
  assert.ok(await saved.evaluate(el => el === document.activeElement));

  const phase = page.locator('.home-phase input');
  const play = page.locator('[data-play-sketch]');
  assert.equal(await phase.inputValue(), '35');
  await play.click();
  await page.waitForFunction(() => document.querySelector('.home-phase input').value !== '35');
  await phase.press('End');
  assert.equal(await play.textContent(), 'Play');
  const download = page.waitForEvent('download');
  await page.locator('[data-save-sketch]').click();
  const image = await download;
  assert.equal(image.suggestedFilename(), 'signal-orbit-360.png');
  const png = await readFile(await image.path());
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2240, 1344]);
  await checkStudio(page);

  // The studio link navigated to a fresh document. Both bookmarks should persist.
  await saved.click();
  await nav.getByRole('button', { name: 'Remove Supermix from saved' }).click();
  assert.equal(await matches.count(), 1);
  assert.equal(await matches.first().getAttribute('href'), origin + '/Creative%20Canvas%20Pro.html');
  await nav.getByRole('button', { name: 'Remove Creative Canvas Pro from saved' }).click();
  assert.equal(await matches.count(), 0);
  assert.equal(await saved.isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'search-input');
  await page.keyboard.press('Escape');
  await page.goto(origin);
  await checkBook(page);
  await checkDiscovery(page);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width + 'px passed for ' + files.length + ' pages, ' + destinations.size + ' external URLs, gallery, bookmarks and sketch studio');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await checkOfflineEditor(browser);
    await checkProviders(browser);
    await checkFallbacks(browser);
    for (const width of [1440, 390, 320]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
