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

async function check(browser, width) {
  const mobile = width < 768;
  const page = await browser.newPage({
    viewport: { width, height: 840 }, isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  page.setDefaultTimeout(8000);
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
    await consent.click();
    await consent.waitFor({ state: 'detached' });
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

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
  await search.press('Escape');

  offlineIndexes = false;
  await page.keyboard.press('/');
  await nav.locator('[data-scope="external"]').click();
  await nav.getByText(destinations.size + ' results', { exact: true }).waitFor();
  const hrefs = await matches.evaluateAll(items => items.map(a => a.href));
  assert.deepEqual(new Set(hrefs), destinations);
  await search.fill('local-first packaging');
  await matches.filter({ hasText: 'Supermix' }).waitFor();
  await search.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'icon');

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
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width + 'px passed for ' + files.length + ' pages, ' + destinations.size + ' external URLs and sketch export');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [1440, 390, 320]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
