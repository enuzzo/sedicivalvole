// Real captures and frame-pacing samples of Veduta in the running app.
//
//   node qa/veduta-shoot.mjs shoot [--root <drive-lab>] [--out <dir>] [--places a,b] [--media Anime] [--lights light,dark]
//                                  [--views tesla,phone] [--states parked,moving] [--query treatment=b] [--tag after]
//   node qa/veduta-shoot.mjs pace  [--root <drive-lab>] [--throttle 6] [--speeds 15,28] [--seconds 15] [--places lugano]
//   node qa/veduta-shoot.mjs spin  [--throttle 10] fixed scene, camera bearing alternating each frame: ms per frame
//   node qa/veduta-shoot.mjs gpu   the same fixed scene, unthrottled: GPU ms per frame from timer queries (--dpr 2.5 loads the fill)
//   node qa/veduta-shoot.mjs still parked scene: frames submitted in --seconds
//
// It starts its own credential-free Vite server for --root and one headless Chrome for Testing (real GPU), then closes
// both. Needs PLAYWRIGHT_MODULE; positions are the fixture's public places. It measures WebGL submissions per animation
// frame, not compositor presentation, and never the Tesla.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2];
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const list = (name, fallback) => option(name, fallback).split(',');
const root = path.resolve(option('root', fileURLToPath(new URL('..', import.meta.url))));
const out = path.resolve(option('out', path.join(root, 'output', 'veduta')));
const query = option('query', ''), tag = option('tag', 'shot'), seconds = Number(option('seconds', 15));
const VIEWS = { tesla: { width: 773, height: 601, scale: 1.25 }, phone: { width: 390, height: 844, scale: 2 } };

process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1';
process.chdir(root);
const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error', cacheDir: path.join(root, 'node_modules/.vite-veduta-qa'),
  server: { host: '127.0.0.1', port: Number(option('port', 5197)), strictPort: false, hmr: false, watch: null } });
let browser;
const stop = async () => { try { await browser?.close(); } finally { await server.close(); } };
process.once('SIGINT', () => stop().finally(() => process.exit(130)));
process.once('SIGTERM', () => stop().finally(() => process.exit(143)));

async function open({ place, medium, light, view = 'tesla', speed = 15 }) {
  const { width, height } = VIEWS[view], scale = Number(option('dpr', VIEWS[view].scale));
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: light, timezoneId: 'Europe/Rome', locale: 'en-GB',
    reducedMotion: option('reduced', '') ? 'reduce' : 'no-preference' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/shader|webgl|veduta/i.test(message.text()) && message.type() === 'error') errors.push(message.text()); });
  await page.route('**/api/send-diagnostic.php', route => route.abort());
  await page.addInitScript(({ medium, light }) => {
    localStorage.setItem('sedicivalvole.appearance.v1', light);
    localStorage.setItem('sedicivalvole.veduta.v1', JSON.stringify({ style: medium, vehicle: 'point', color: 'white' }));
    // Count animation frames that really submitted WebGL draws, and time from the first to the last draw call.
    const pace = window.vedutaPace = { frames: [], long: [], draws: 0, first: 0, last: 0, cpu: [], gl: null, timer: null, query: null, pending: [], gpu: [] };
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) { pace.gl = this; const now = performance.now(); if (!pace.draws++) { pace.first = now; if (pace.timer && !pace.query) this.beginQuery(pace.timer.TIME_ELAPSED_EXT, pace.query = this.createQuery()); }
        const value = original.apply(this, args); pace.last = performance.now();
        // The terminal finish is the only three-vertex draw: it closes the frame.
        if (pace.query && name === 'drawArrays' && args[2] === 3) { this.endQuery(pace.timer.TIME_ELAPSED_EXT); pace.pending.push(pace.query); pace.query = null; }
        return value; };
    }
    const collect = () => { while (pace.pending.length && pace.gl.getQueryParameter(pace.pending[0], pace.gl.QUERY_RESULT_AVAILABLE)) { const query = pace.pending.shift(); pace.gpu.push(pace.gl.getQueryParameter(query, pace.gl.QUERY_RESULT) / 1e6); pace.gl.deleteQuery(query); } };
    const tick = now => { collect(); if (pace.draws) { pace.frames.push(now); pace.cpu.push(pace.last - pace.first); pace.draws = 0; } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { new PerformanceObserver(entries => entries.getEntries().forEach(entry => pace.long.push(entry.duration))).observe({ entryTypes: ['longtask'] }); } catch { /* optional */ }
  }, { medium, light });
  const url = `${server.resolvedUrls.local[0]}qa-veduta.html?place=${place}&ribbon=off&speed=${speed}&distance=100000${query ? `&${query}` : ''}`;
  await page.goto(url, { timeout: 45000 });
  const start = page.locator('.cockpit-start');
  await start.waitFor({ timeout: 25000 }); // No music: the captures and samples need the view alone.
  await page.locator('.cockpit-sources button').last().click();
  await page.getByRole('button', { name: 'Choose visual' }).click();
  await page.locator('.cockpit-picker-options button', { hasText: /veduta/i }).click();
  await start.click();
  await page.locator('.veduta-field canvas').waitFor({ timeout: 25000 }).catch(async error => {
    const file = path.join(out, `failed-${place}-${light}.png`);
    await page.screenshot({ path: file }); console.log(file, errors); throw error;
  });
  return { context, page, errors };
}
/** Settled: no WebGL submission for 2.5 s after the first scenery commit. A drifting sky never settles: cap at 30 s. */
async function settle(page, cap = 30000) {
  const started = Date.now(); let previous = -1, quiet = 0;
  while (Date.now() - started < cap && quiet < 5) {
    await page.waitForTimeout(500);
    const count = await page.evaluate(() => window.vedutaPace.frames.length);
    quiet = count - previous < 3 && Date.now() - started > 7000 ? quiet + 1 : 0; previous = count;
  }
}
const reset = page => page.evaluate(() => { const p = window.vedutaPace; p.frames.length = 0; p.cpu.length = 0; p.long.length = 0; p.gpu.length = 0; });
const read = page => page.evaluate(() => ({ frames: window.vedutaPace.frames, cpu: window.vedutaPace.cpu, long: window.vedutaPace.long, gpu: window.vedutaPace.gpu }));
const quantile = (values, q) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0; };
function summary({ frames, cpu, long, gpu }, duration) {
  const gaps = frames.slice(1).map((value, i) => value - frames[i]), round = value => Math.round(value * 10) / 10;
  return { perSecond: round(frames.length / duration), median: round(quantile(gaps, 0.5)), p95: round(quantile(gaps, 0.95)), max: round(Math.max(0, ...gaps)),
    missed: gaps.filter(gap => gap > 20).length, drawSpanMedian: round(quantile(cpu, 0.5)), drawSpanP95: round(quantile(cpu, 0.95)), longTasks: long.length, longest: round(Math.max(0, ...long)),
    ...(gpu.length ? { gpuP10: Math.round(quantile(gpu, 0.1) * 100) / 100, gpuMedian: Math.round(quantile(gpu, 0.5) * 100) / 100, gpuP95: Math.round(quantile(gpu, 0.95) * 100) / 100, gpuFrames: gpu.length } : {}) };
}

try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
  mkdirSync(out, { recursive: true });
  const results = [];
  if (mode === 'shoot') {
    const jobs = [];
    for (const view of list('views', 'tesla')) for (const place of list('places', 'lugano')) for (const light of list('lights', 'light,dark')) for (const medium of list('media', 'Anime')) jobs.push({ view, place, light, medium });
    const worker = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { context, page, errors } = await open(job);
        await settle(page);
        for (const state of list('states', 'parked')) {
          if (state === 'moving') { await page.evaluate(() => window.vedutaFixture.move(true)); await page.waitForTimeout(6000); }
          const file = path.join(out, `${job.place}-${job.light}-${job.medium.toLowerCase()}-${job.view}-${state}-${tag}.png`);
          await page.screenshot({ path: file }); console.log(file, errors.length ? errors : '');
        }
        await context.close();
      }
    };
    await Promise.all(Array.from({ length: Number(option('jobs', 4)) }, worker));
  } else {
    for (const place of list('places', 'lugano')) for (const light of list('lights', 'light,dark')) for (const medium of list('media', 'Anime')) for (const speed of mode === 'pace' ? list('speeds', '15,28') : ['15']) {
      const { context, page, errors } = await open({ place, medium, light, speed });
      await settle(page);
      const cdp = await context.newCDPSession(page), throttle = Number(option('throttle', mode === 'spin' ? 10 : 6));
      if (!['still', 'gpu'].includes(mode)) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      if (mode === 'pace') { await page.evaluate(() => window.vedutaFixture.move(true)); await page.waitForTimeout(3000); }
      if (['spin', 'gpu'].includes(mode)) {
        // The scene is parked; synthetic headings alternate by 0.02 degrees so the follow camera never rests.
        await page.evaluate(() => { window.vedutaFixture.spin?.(true); });
        if (mode === 'gpu') await page.evaluate(() => { const p = window.vedutaPace; p.timer = p.gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!p.timer) throw new Error('No GPU timer in this browser'); });
        await page.waitForTimeout(1500);
      }
      await reset(page); await page.waitForTimeout(seconds * 1000);
      const row = { root: tag, place, light, medium, speed: Number(speed), throttle: ['still', 'gpu'].includes(mode) ? 1 : throttle, ...summary(await read(page), seconds), errors };
      results.push(row); console.log(JSON.stringify(row));
      await context.close();
    }
    writeFileSync(path.join(out, `${mode}-${tag}.json`), `${JSON.stringify(results, null, 1)}\n`);
  }
} finally { await stop(); }
