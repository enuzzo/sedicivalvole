// Real captures and frame-pacing samples of Veduta in the running app.
//
//   node qa/veduta-shoot.mjs shoot [--root <drive-lab>] [--out <dir>] [--places a,b] [--media Anime] [--lights light,dark]
//                                  [--views tesla,phone] [--states parked,moving] [--query treatment=b] [--tag after]
//   node qa/veduta-shoot.mjs pace  [--root <drive-lab>] [--throttle 6] [--speeds 15,28] [--seconds 15] [--places lugano]
//   node qa/veduta-shoot.mjs spin  [--throttle 10] fixed scene, camera bearing alternating each frame: ms per frame
//   node qa/veduta-shoot.mjs gpu   the same fixed scene, unthrottled: GPU ms per frame from timer queries (--dpr 2.5 loads the fill; the car is --dpr 1.53)
//   node qa/veduta-shoot.mjs finish the terminal pass alone, drawn --repeat (48) extra times inside one GPU timer: ms per pass
//   node qa/veduta-shoot.mjs profile the spin scene with a CPU profile: self time by function
//   node qa/veduta-shoot.mjs draws draw calls and vertices per frame by GPU program (its first uniform or varying names it)
//   Any mode: --built <dist> serves a compiled build with the same synthetic GPS; --skip <regex> drops draws whose shader matches;
//   Each row lists the canvas sizes the quality ladder chose and when.
//   --fill <ms> makes every frame cost that long per megapixel, a stand-in for a GPU that is short of fill.
//   node qa/veduta-shoot.mjs still parked scene: frames submitted in --seconds
//
// It starts its own credential-free Vite server for --root and one headless Chrome for Testing (real GPU), then closes
// both. Needs PLAYWRIGHT_MODULE; positions are the fixture's public places. It measures WebGL submissions per animation
// frame, not compositor presentation, and never the Tesla.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const built = option('built', '');
const { createServer, preview } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fixture = readFileSync(new URL('./veduta-fixture.js', import.meta.url), 'utf8').split('\n').filter(line => !/^(if \(!import\.meta|await import)/.test(line)).join('\n');
const server = built ? await preview({ root, configFile: false, logLevel: 'error', build: { outDir: path.resolve(built) }, preview: { host: '127.0.0.1', port: Number(option('port', 5197)), strictPort: false } })
  : await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error', cacheDir: path.join(root, 'node_modules/.vite-veduta-qa'),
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
  await page.addInitScript(({ medium, light, skip, fill }) => {
    localStorage.setItem('sedicivalvole.appearance.v1', light);
    localStorage.setItem('sedicivalvole.veduta.v1', JSON.stringify({ style: medium, vehicle: 'point', color: 'white' }));
    // Count animation frames that really submitted WebGL draws, and time from the first to the last draw call.
    const pace = window.vedutaPace = { frames: [], long: [], draws: 0, first: 0, last: 0, cpu: [], gl: null, timer: null, query: null, pending: [], gpu: [], repeat: 0, warm: 0, programs: null };
    const sources = new WeakMap(), texts = new WeakMap(), pattern = skip ? new RegExp(skip) : null, GL = WebGL2RenderingContext.prototype; let program = null;
    const wrap = (name, before) => { const original = GL[name]; GL[name] = function (...args) { before.apply(this, args); return original.apply(this, args); }; };
    wrap('shaderSource', (shader, text) => sources.set(shader, text)); wrap('attachShader', (owner, shader) => texts.set(owner, `${texts.get(owner) ?? ''}\n${sources.get(shader)}`)); wrap('useProgram', value => { program = value; });
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) { const text = program && texts.get(program); if (pattern && text && pattern.test(text)) return undefined;
        if (pace.programs) { const key = [...new Set((text ?? '').match(/\b(?:u_|a_|v)[A-Za-z_]+|\b(?:landscape|crown|received|detail|dotColor)\b/g) ?? [])].slice(0, 7).join(' '), row = pace.programs[key] ??= [0, 0]; row[0]++; row[1] += (name.startsWith('drawElements') ? args[1] : args[2]) * (/Instanced/.test(name) ? args.at(-1) : 1); }
        pace.gl = this; const now = performance.now(); if (!pace.draws++) { pace.first = now; if (pace.timer && !pace.query && !pace.repeat) this.beginQuery(pace.timer.TIME_ELAPSED_EXT, pace.query = this.createQuery()); }
        // Blended repeats of the terminal pass alone: overdraw cannot be culled, so its own cost rises above the noise.
        if (pace.repeat && pace.timer && pace.pending.length < 4 && name === 'drawArrays' && args[2] === 3) {
          const query = this.createQuery(); this.enable(this.BLEND); this.blendFunc(this.ONE, this.ONE); this.beginQuery(pace.timer.TIME_ELAPSED_EXT, query);
          for (let i = 0; i < pace.repeat; i++) original.apply(this, args);
          this.endQuery(pace.timer.TIME_ELAPSED_EXT); this.disable(this.BLEND); pace.pending.push(query);
        }
        // A stand-in for a slow GPU: the frame costs a fixed time per pixel, so fewer pixels really help.
        if (fill && name === 'drawArrays' && args[2] === 3) { const until = performance.now() + fill * this.drawingBufferWidth * this.drawingBufferHeight / 1e6; while (performance.now() < until); }
        const value = original.apply(this, args); pace.last = performance.now();
        // The terminal finish is the only three-vertex draw: it closes the frame.
        if (pace.query && name === 'drawArrays' && args[2] === 3) { this.endQuery(pace.timer.TIME_ELAPSED_EXT); pace.pending.push(pace.query); pace.query = null;
          // Untimed work after the frame keeps the desktop GPU at one clock, or light frames would look slow.
          if (pace.warm) { this.enable(this.BLEND); this.blendFunc(this.ZERO, this.SRC_ALPHA); for (let i = 0; i < pace.warm; i++) original.apply(this, args); this.disable(this.BLEND); } }
        return value; };
    }
    window.vedutaSizes = [];
    const collect = () => { while (pace.pending.length && pace.gl.getQueryParameter(pace.pending[0], pace.gl.QUERY_RESULT_AVAILABLE)) { const query = pace.pending.shift(); pace.gpu.push(pace.gl.getQueryParameter(query, pace.gl.QUERY_RESULT) / 1e6); pace.gl.deleteQuery(query); } };
    const tick = now => { collect(); if (pace.gl) { const size = `${pace.gl.drawingBufferWidth}x${pace.gl.drawingBufferHeight}`; if (window.vedutaSizes.at(-1)?.[1] !== size) window.vedutaSizes.push([Math.round(now / 1000), size]); } if (pace.draws) { pace.frames.push(now); pace.cpu.push(pace.last - pace.first); pace.draws = 0; } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { new PerformanceObserver(entries => entries.getEntries().forEach(entry => pace.long.push(entry.duration))).observe({ entryTypes: ['longtask'] }); } catch { /* optional */ }
  }, { medium, light, skip: option('skip', ''), fill: Number(option('fill', 0)) });
  if (built) await page.addInitScript(`(() => {${fixture}\n})()`);
  const url = `${server.resolvedUrls.local[0]}${built ? '' : 'qa-veduta.html'}?place=${place}&ribbon=off&speed=${speed}&distance=100000${query ? `&${query}` : ''}`;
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
  if (!built) await server.listen();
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
      const cdp = await context.newCDPSession(page), throttle = Number(option('throttle', ['spin', 'profile'].includes(mode) ? 10 : 6));
      if (!['still', 'gpu', 'finish', 'draws'].includes(mode)) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      if (mode === 'pace') { await page.evaluate(() => window.vedutaFixture.move(true)); await page.waitForTimeout(3000); }
      if (['spin', 'gpu', 'finish', 'profile', 'draws'].includes(mode)) {
        // The scene is parked; synthetic headings alternate by 0.02 degrees so the follow camera never rests.
        await page.evaluate(() => { window.vedutaFixture.spin?.(true); });
        if (['gpu', 'finish'].includes(mode)) await page.evaluate(repeat => { window.vedutaPace.repeat = repeat; window.vedutaPace.warm = repeat ? 0 : 60; const p = window.vedutaPace; p.timer = p.gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!p.timer) throw new Error('No GPU timer in this browser'); }, mode === 'finish' ? Number(option('repeat', 48)) : 0);
        await page.waitForTimeout(1500);
      }
      if (mode === 'profile') { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
      await reset(page); if (mode === 'draws') await page.evaluate(() => { window.vedutaPace.programs = {}; });
      await page.waitForTimeout(seconds * 1000);
      if (mode === 'draws') for (const [name, [calls, vertices]] of Object.entries(await page.evaluate(() => { const p = window.vedutaPace, n = p.frames.length; return Object.fromEntries(Object.entries(p.programs).map(([k, v]) => [k, v.map(x => Math.round(x / n))])); })).sort((a, b) => b[1][1] - a[1][1])) console.log(`${String(calls).padStart(5)} draws ${String(vertices).padStart(9)} vertices  ${name}`);
      if (mode === 'profile') {
        const { profile } = await cdp.send('Profiler.stop'), self = new Map(), names = new Map(profile.nodes.map(node => [node.id, `${node.callFrame.functionName || '(anonymous)'} ${path.basename(node.callFrame.url).split('?')[0]}:${node.callFrame.lineNumber + 1}`]));
        for (const id of profile.samples) self.set(names.get(id), (self.get(names.get(id)) ?? 0) + 1);
        for (const [name, count] of [...self].sort((a, b) => b[1] - a[1]).slice(0, Number(option('top', 32)))) console.log(`${(count / profile.samples.length * 100).toFixed(1).padStart(5)}%  ${name}`);
      }
      const row = { root: tag, place, light, medium, speed: Number(speed), throttle: ['still', 'gpu', 'finish'].includes(mode) ? 1 : throttle, ...summary(await read(page), seconds), canvas: await page.locator('.veduta-field canvas').evaluate(canvas => `${canvas.width}x${canvas.height}`), sizes: await page.evaluate(() => window.vedutaSizes.map(([at, size]) => `${at}s ${size}`).join(', ')), errors };
      if (mode === 'finish') for (const key of ['gpuP10', 'gpuMedian', 'gpuP95']) row[key] = Math.round(row[key] / Number(option('repeat', 48)) * 1000) / 1000;
      results.push(row); console.log(JSON.stringify(row));
      await context.close();
    }
    writeFileSync(path.join(out, `${mode}-${tag}.json`), `${JSON.stringify(results, null, 1)}\n`);
  }
} finally { await stop(); }
