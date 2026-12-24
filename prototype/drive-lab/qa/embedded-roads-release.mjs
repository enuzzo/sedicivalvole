// The compiled app behind a proxy that still keeps last release's Drivey page under its bare address.
// Usage, after `npm run build`: node qa/embedded-roads-release.mjs [shot-folder] [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/client/', import.meta.url)), shots = process.argv[2], port = Number(process.argv[3] || 5332);
const PAGE = '/third-party/drivey/sedicivalvole.html', TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const asked = [];
const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`), name = url.pathname === '/' ? '/index.html' : url.pathname;
  if (url.pathname === PAGE) asked.push(url.search || 'BARE');
  if (url.pathname === PAGE && !url.search) { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<!doctype html><title>stale copy</title>'); return; }
  try { const body = await readFile(path.join(root, path.normalize(name))); response.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); response.end(body); }
  catch { response.writeHead(404); response.end(); }
});
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
let browser;
try {
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined, args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] });
  const context = await browser.newContext({ viewport: { width: 773, height: 601 }, deviceScaleFactor: 1.53 });
  // Nothing leaves this computer, and no diagnostic is accepted.
  await context.route((url) => url.hostname !== '127.0.0.1' || /send-diagnostic|session-report/.test(url.pathname), (route) => route.abort());
  const page = await context.newPage(), errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/`); await page.locator('.cockpit-start').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise((resolve) => setTimeout(resolve, 1500))));
  for (const [visual, frame] of [['Drivey', 'drivey-upstream-frame'], ['Vertigo', 'interstate-seven-frame']]) {
    if (visual === 'Drivey') {
      await page.getByRole('button', { name: 'Choose visual' }).click();
      await page.locator('.cockpit-picker-options button', { hasText: /drivey/i }).first().click();
      await page.waitForTimeout(1500); await page.locator('.cockpit-start').click(); await page.locator('.app.phase-running').waitFor();
    } else {
      await page.keyboard.press('Tab'); await page.locator('.environment-control').press('Enter');
      await page.locator('.visual-gallery .score-entry').filter({ has: page.locator('strong', { hasText: /^vertigo$/i }) }).press('Enter');
    }
    await page.locator(`iframe.${frame}.is-ready`).waitFor({ timeout: 20000 }); await page.waitForTimeout(2500);
    if (shots) await page.screenshot({ path: path.join(shots, `release-${visual.toLowerCase()}.png`) });
    console.log(visual, 'ready', await page.locator(`iframe.${frame}`).evaluate((element) => element.contentWindow.location.pathname + element.contentWindow.location.search), 'failure panel:', await page.locator('.field-failure').count());
  }
  console.log('asked for our page as', asked, 'errors', errors, 'worker', await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
  if (asked.includes('BARE') || errors.length) process.exitCode = 1;
} finally { try { await browser?.close(); } finally { server.close(); } }
