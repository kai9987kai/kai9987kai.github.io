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
  await search.fill('');
  await search.press('Escape');

  offlineIndexes = false;
  await page.keyboard.press('/');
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
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width + 'px passed for ' + files.length + ' pages, ' + destinations.size + ' external URLs, gallery, bookmarks and sketch studio');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await checkFallbacks(browser);
    for (const width of [1440, 390, 320]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
