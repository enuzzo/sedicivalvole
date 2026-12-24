// Matched captures, films and cost samples of the two embedded roads, VERTIGO and DRIVEY.
//
//   node qa/embedded-roads.mjs stills --visual vertigo [--themes red,acid] [--states rest,40,90,130,brake] [--render wireframe]
//   node qa/embedded-roads.mjs strip  --visual drivey  [--from 2] [--frames 12] [--every 1]   consecutive frames of the drive
//   node qa/embedded-roads.mjs film   --visual drivey  --out film.mp4      ten seconds of the scripted drive, 30 pictures/s
//   node qa/embedded-roads.mjs motion --visual drivey  distance travelled per drawn frame at a held speed: spread and repeats
//   node qa/embedded-roads.mjs cost   --visual vertigo [--throttle 6]       GPU ms per frame (timer queries), draws, passes, pacing
//   Any mode: --root <drive-lab> runs another checkout with this same harness; --tag names the files; --out <dir>; --port.
//
// Stills, strips and films run on a virtual clock with a seeded Math.random, so two checkouts draw the same moment of the
// same road. The clock keeps what matters about real time: 60 Hz frames, integer timer delays, a millisecond Date.
// Needs PLAYWRIGHT_MODULE; films need ffmpeg. The desktop GPU here is not the car's.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2];
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const list = (name, fallback) => option(name, fallback).split(',');
const here = fileURLToPath(new URL('..', import.meta.url));
const root = path.resolve(option('root', here)), visual = option('visual', 'vertigo'), tag = option('tag', 'shot');
const out = path.resolve(option('out', path.join(here, 'output', 'embedded-roads')));
const VIEW = { width: Number(option('width', 773)), height: Number(option('height', 601)) }, scale = Number(option('dpr', 1.53));

/** Ten seconds: rest, GPS once a second up to 130, a held bend, a hard brake to walking pace. 118 BPM throughout. */
export function drive(t) {
  const road = (s) => (s < 1 ? 0 : s < 6 ? 130 * (1 - (1 - (s - 1) / 5) ** 1.6) : s < 7.6 ? 130 : Math.max(8, 130 - (s - 7.6) * 72));
  const second = Math.floor(t), beatAt = 60 / 118, phase = t % beatAt, accent = Math.floor(t / beatAt) % 4 === 0 ? 1 : 0.86;
  const brake = Math.min(1, Math.max(0, (t - 7.7) / 0.12)) * Math.min(1, Math.max(0, (9.5 - t) / 0.4));
  return { speed: road(second), effect: brake > 0.3 ? 'UNDERWATER' : null, signal: { brake, presence: Math.min(1, t / 0.7), beat: Math.exp(-phase / 0.17) * accent,
    beatCount: Math.floor(t / beatAt) + 1, bass: Math.exp(-phase / 0.2) * 0.8, level: 0.35 + Math.exp(-phase / 0.18) * 0.3 } };
}

// Runs in every frame before its scripts.
function installClock() {
  const clock = window.top.qaClock ??= { frozen: false, elapsed: 0, windows: [], id: 1e6 };
  const native = { raf: window.requestAnimationFrame.bind(window), now: performance.now.bind(performance), date: Date.now.bind(Date), timeout: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window), cancel: window.cancelAnimationFrame.bind(window) };
  const own = { depth: window === window.top ? 0 : 1, frames: new Map(), timers: new Map(), base: 0, date: 0, freeze() { own.base = native.now(); own.date = native.date(); } };
  clock.windows.push(own);
  const now = () => (clock.frozen ? own.base + clock.elapsed : native.now());
  own.now = now;
  performance.now = now; Date.now = () => (clock.frozen ? Math.floor(own.date + clock.elapsed) : native.date());
  window.requestAnimationFrame = (callback) => {
    const id = ++clock.id; own.frames.set(id, callback);
    if (!clock.frozen) native.raf(() => { if (clock.frozen || !own.frames.delete(id)) return; callback(now()); });
    return id;
  };
  window.cancelAnimationFrame = (id) => { own.frames.delete(id); };
  window.setTimeout = (callback, delay = 0, ...args) => {
    const id = ++clock.id; own.timers.set(id, { due: clock.elapsed + Math.max(1, Math.floor(delay)), run: () => callback(...args) });
    if (!clock.frozen) native.timeout(() => { if (clock.frozen || !own.timers.delete(id)) return; callback(...args); }, delay);
    return id;
  };
  window.clearTimeout = (id) => { own.timers.delete(id); };
  let seed = 20261224; Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let v = Math.imul(seed ^ (seed >>> 15), 1 | seed); v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v; return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
  if (window !== window.top) return;
  clock.freeze = () => { for (const entry of clock.windows) entry.freeze(); clock.frozen = true; clock.elapsed = 0; for (const entry of clock.windows) for (const timer of entry.timers.values()) timer.due = Math.min(timer.due, 16); };
  clock.step = (span = 1000 / 60) => {
    const target = clock.elapsed + span;
    for (;;) {
      let next = null;
      for (const entry of clock.windows) for (const [id, timer] of entry.timers) if (timer.due <= target && (!next || timer.due < next.timer.due)) next = { entry, id, timer };
      if (!next) break;
      clock.elapsed = Math.max(clock.elapsed, next.timer.due); next.entry.timers.delete(next.id); next.timer.run();
    }
    clock.elapsed = target;
    for (const entry of [...clock.windows].sort((a, b) => a.depth - b.depth)) { const due = [...entry.frames.values()]; entry.frames.clear(); for (const callback of due) callback(entry.now()); }
  };
}

process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1';
process.chdir(root);
if (root !== path.resolve(here)) for (const name of ['embedded-roads.html', 'embedded-roads.jsx']) copyFileSync(path.join(here, 'qa', name), path.join(root, 'qa', name));
const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const cacheDir = path.join(root, 'node_modules', `.vite-roads-${option('port', 5331)}`);
const server = await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error', cacheDir,
  server: { host: '127.0.0.1', port: Number(option('port', 5331)), strictPort: false, hmr: false, watch: null } });
let browser;

async function open({ theme = 'red', render = 'normal', speed = 0, virtual = true, reduced = '' } = {}) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: scale });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route(/typekit|google|send-diagnostic|session-report/, (route) => route.abort());
  if (virtual) await page.addInitScript(installClock);
  await page.goto(`${server.resolvedUrls.local[0]}qa/embedded-roads.html?visual=${visual}&theme=${theme}&render=${render}&speed=${speed}&reduced=${reduced}`);
  await page.locator('iframe.is-ready').waitFor({ timeout: 25000 }).catch(async (error) => { console.log(errors, await page.evaluate(() => window.qaRoad?.report)); throw error; });
  await page.waitForTimeout(400);
  // The road's own object, for the matched moment and the cost sample.
  if (visual === 'vertigo') await page.evaluate(() => { const child = document.querySelector('iframe').contentWindow, App = child.eval('App'), original = App.prototype.render; App.prototype.render = function (delta) { window.qaVertigoApp = this; return original.call(this, delta); }; });
  await page.waitForTimeout(100);
  if (virtual) await page.evaluate(() => window.qaClock.freeze());
  return { context, page, errors: errors.filter((text) => !/Failed to load resource/.test(text)) };
}
/** Runs the drive (or one held state) for a number of 60 Hz frames starting at `from` seconds. */
const run = (page, from, frames, held = null) => page.evaluate(({ from, frames, held, source }) => {
  const drive = window.qaDrive ??= (0, eval)(`(${source})`);
  for (let i = 0; i < frames; i += 1) {
    const t = from + i / 60, input = held ? { ...drive(1 + (t % 7)), speed: held.speed, effect: held.brake ? 'UNDERWATER' : null } : drive(t);
    if (held) input.signal = { ...input.signal, brake: held.brake ?? 0, ...(held.silent ? { beat: 0, bass: 0, presence: 0, level: 0 } : {}) };
    Object.assign(window.qaRoad.signal, input.signal);
    if (window.qaRoad.state.speed !== input.speed || window.qaRoad.state.effect !== input.effect) window.qaRoad.set({ speed: input.speed, effect: input.effect });
    window.qaClock.step();
  }
}, { from, frames, held, source: drive.toString() });
/** Puts both checkouts at one moment of the road, whatever they did while loading. */
const match = (page) => page.evaluate(({ at, along }) => {
  const app = window.qaVertigoApp, drivey = document.querySelector('iframe').contentWindow.drivey;
  if (app) app.timeOffset = at - app.clock.elapsedTime;
  if (drivey) { const car = drivey.myCar, side = drivey.drivingSide, tangent = car.road.getTangent(along), speed = car.vel.length();
    car.pos.copy(car.road.getPoint(along).add(car.road.getNormal(along).multiplyScalar(car.laneOffset * car.roadDir * side))); car.vel.copy(tangent.clone().multiplyScalar(speed)); car.lastVel.copy(car.vel); car.angle = Math.atan2(tangent.y, tangent.x); car.steerTo = car.steerPos = car.tilt = car.tiltV = 0; }
}, { at: Number(option('moment', 9.3)), along: Number(option('along', 0.055)) });
const STATES = { rest: { speed: 0 }, 40: { speed: 40 }, 90: { speed: 90 }, 130: { speed: 130 }, brake: { speed: 70, brake: 1 }, silent: { speed: 90, silent: true } };
const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))] ?? 0;
const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
  mkdirSync(mode === 'film' ? path.dirname(out) : out, { recursive: true });
  const render = option('render', 'normal');
  if (mode === 'stills') {
    for (const theme of list('themes', 'red')) for (const state of list('states', 'rest,40,90,130,brake')) {
      const { context, page, errors } = await open({ theme, render, speed: STATES[state].speed, reduced: option('reduced', '') });
      await run(page, 0, Number(option('settle', 300)), STATES[state]);
      await match(page); await run(page, Number(option('beat', 5.1)), 6, STATES[state]);
      const file = path.join(out, `${tag}-${visual}-${theme}-${state}${render === 'normal' ? '' : '-wire'}.png`);
      await page.screenshot({ path: file }); console.log(file, await page.evaluate(() => window.qaRoad.report.size), errors.join(' ') || '');
      await context.close();
    }
  } else if (mode === 'strip') {
    const { context, page, errors } = await open({ theme: option('themes', 'red'), render });
    const from = Number(option('from', 2)), every = Number(option('every', 1)); await run(page, 0, Math.round(from * 60));
    for (let i = 0; i < Number(option('frames', 12)); i += 1) { await run(page, from + i * every / 60, every); await page.screenshot({ path: path.join(out, `${tag}-${visual}-strip-${String(i).padStart(2, '0')}.png`) }); }
    console.log(errors.join(' ') || 'strip done'); await context.close();
  } else if (mode === 'film') {
    const { context, page, errors } = await open({ theme: option('themes', 'red'), render });
    const encoder = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=${VIEW.width - VIEW.width % 2 + 0}:${VIEW.height - VIEW.height % 2}:flags=area:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = new Promise((resolve) => encoder.on('close', resolve));
    for (let i = 0; i < Number(option('seconds', 10)) * 30; i += 1) { await run(page, i / 30, 2); encoder.stdin.write(await page.screenshot({ type: 'jpeg', quality: 95 })); }
    encoder.stdin.end(); console.log(out, 'ffmpeg', await closed, errors.join(' ') || ''); await context.close();
  } else if (mode === 'motion') {
    // What the eye follows: road travel between two drawn pictures at a held speed. Even travel is smooth, whatever its size.
    for (const speed of list('speeds', '40,130').map(Number)) {
      const { context, page } = await open({ render }); await run(page, 0, 240, { speed });
      const travel = await page.evaluate(({ visual }) => {
        const child = document.querySelector('iframe').contentWindow, values = []; let last = null;
        const read = () => (visual === 'drivey' ? { x: child.drivey.myCar.pos.x, y: child.drivey.myCar.pos.y } : { x: child.qaRoadTime ?? 0, y: 0 });
        if (visual !== 'drivey') { const Road = child.eval('Road'), original = Road.prototype.update; Road.prototype.update = function (time) { child.qaRoadTime = time; return original.call(this, time); }; }
        for (let i = 0; i < 241; i += 1) { window.qaClock.step(); const next = read(); if (last) values.push(Math.hypot(next.x - last.x, next.y - last.y)); last = next; }
        return values.slice(1);
      }, { visual });
      const mean = travel.reduce((a, b) => a + b, 0) / travel.length, deviation = Math.sqrt(travel.reduce((a, b) => a + (b - mean) ** 2, 0) / travel.length);
      console.log(JSON.stringify({ tag, visual, speed, meanPerFrame: round(mean, 5), spreadPercent: round(deviation / mean * 100, 2), min: round(Math.min(...travel) / mean, 3), max: round(Math.max(...travel) / mean, 3), repeatedFrames: travel.filter((value) => value < mean * 0.05).length, frames: travel.length }));
      await context.close();
    }
  } else if (mode === 'stop') {
    // A stop from 40 km/h: the largest sideways or forward step of the car once it is almost still, in road units.
    const { context, page, errors } = await open({ render }); await run(page, 0, 240, { speed: 40 });
    const steps = await page.evaluate(() => { const child = document.querySelector('iframe').contentWindow, steps = []; window.qaRoad.set({ speed: 0 }); let last = child.drivey.myCar.pos.clone();
      for (let i = 0; i < 300; i += 1) { window.qaClock.step(); const next = child.drivey.myCar.pos.clone(); steps.push(next.distanceTo(last)); last = next; } return steps; });
    console.log(JSON.stringify({ tag, visual, firstStep: round(steps[0], 3), largestAfterFirst: round(Math.max(...steps.slice(1)), 3), atRest: steps.findIndex((value) => value === 0), growth: round(Math.max(...steps.slice(1).map((value, i) => value - steps[i])), 3), errors })); await context.close();
  } else if (mode === 'cost') {
    const { context, page, errors } = await open({ theme: option('themes', 'red'), render, speed: 90, virtual: false });
    await page.waitForTimeout(1500);
    const result = await page.evaluate(async ({ repeat, samples }) => {
      const child = document.querySelector('iframe').contentWindow, canvas = child.document.querySelector('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl'), modern = 'drawArraysInstanced' in gl;
      const timer = gl.getExtension(modern ? 'EXT_disjoint_timer_query_webgl2' : 'EXT_disjoint_timer_query'); if (!timer) throw new Error('No GPU timer');
      const screen = child.drivey?.screen, app = window.qaVertigoApp;
      const draw = screen ? () => screen.composer.render() : () => app.composer.render(1 / 60);
      const counts = { draws: 0, vertices: 0, passes: [] }, restore = [];
      const instanced = gl.getExtension('ANGLE_instanced_arrays');
      const count = (target, name, vertices) => { if (!target?.[name]) return; const original = target[name]; target[name] = function (...args) { counts.draws += 1; counts.vertices += vertices(args); const view = gl.getParameter(gl.VIEWPORT); if (vertices(args) <= 6) counts.passes.push(view[2] * view[3]); return original.apply(this, args); }; restore.push(() => { target[name] = original; }); };
      count(gl, 'drawElements', (a) => a[1]); count(gl, 'drawArrays', (a) => a[2]); count(instanced, 'drawElementsInstancedANGLE', (a) => a[1] * a[4]); count(instanced, 'drawArraysInstancedANGLE', (a) => a[2] * a[3]); count(gl, 'drawElementsInstanced', (a) => a[1] * a[4]);
      draw(); for (const undo of restore) undo();
      const begin = () => { const query = modern ? gl.createQuery() : timer.createQueryEXT(); modern ? gl.beginQuery(timer.TIME_ELAPSED_EXT, query) : timer.beginQueryEXT(timer.TIME_ELAPSED_EXT, query); return query; };
      const end = () => (modern ? gl.endQuery(timer.TIME_ELAPSED_EXT) : timer.endQueryEXT(timer.TIME_ELAPSED_EXT));
      const available = (query) => (modern ? gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) : timer.getQueryObjectEXT(query, timer.QUERY_RESULT_AVAILABLE_EXT));
      const value = (query) => (modern ? gl.getQueryParameter(query, gl.QUERY_RESULT) : timer.getQueryObjectEXT(query, timer.QUERY_RESULT_EXT));
      const gpu = [], pixel = new Uint8Array(4);
      for (let i = 0; i < samples; i += 1) {
        const query = begin(); for (let n = 0; n < repeat; n += 1) { draw(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); } end();
        for (let wait = 0; wait < 200 && !available(query); wait += 1) await new Promise((resolve) => setTimeout(resolve, 4)); gpu.push(value(query) / 1e6 / repeat);
      }
      return { gpu, draws: counts.draws, vertices: counts.vertices, fullScreen: counts.passes.length, passMegapixels: counts.passes.reduce((a, b) => a + b, 0) / 1e6, canvas: `${canvas.width}x${canvas.height}`, api: modern ? 'webgl2' : 'webgl', samples: gl.getParameter(gl.SAMPLES) };
    }, { repeat: Number(option('repeat', 400)), samples: Number(option('samples', 8)) });
    const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(option('throttle', 6)) }); await page.waitForTimeout(1500);
    const pace = await page.evaluate(async (seconds) => { const child = document.querySelector('iframe').contentWindow, start = window.qaRoad.report.frames, gaps = [], tasks = []; let last = performance.now();
      const observer = new PerformanceObserver((entries) => entries.getEntries().forEach((entry) => tasks.push(entry.duration))); observer.observe({ entryTypes: ['longtask'] });
      const until = last + seconds * 1000; await new Promise((resolve) => { const tick = () => { const now = performance.now(); gaps.push(now - last); last = now; if (now < until) child.requestAnimationFrame(tick); else resolve(); }; child.requestAnimationFrame(tick); }); observer.disconnect();
      return { perSecond: (window.qaRoad.report.frames - start) / seconds, gaps, long: tasks.length }; }, Number(option('seconds', 10)));
    const { metrics: first } = await (await cdp.send('Performance.enable'), cdp.send('Performance.getMetrics')); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await page.waitForTimeout(4000);
    const { metrics: second } = await cdp.send('Performance.getMetrics'), metric = (set, name) => set.find((entry) => entry.name === name).value;
    console.log(JSON.stringify({ tag, visual, render, ...result, gpu: undefined, passMegapixels: round(result.passMegapixels), gpuMedian: round(quantile(result.gpu, 0.5), 3), gpuP10: round(quantile(result.gpu, 0.1), 3), throttle: Number(option('throttle', 6)), perSecond: round(pace.perSecond, 1), gapMedian: round(quantile(pace.gaps, 0.5), 1), gapP95: round(quantile(pace.gaps, 0.95), 1), gapMax: round(Math.max(...pace.gaps), 1), longTasks: pace.long,
      mainThreadMsPerFrame: round((metric(second, 'TaskDuration') - metric(first, 'TaskDuration')) / 4 / 60 * 1000, 2), errors }));
    await context.close();
  } else throw new Error('Unknown mode');
} finally { try { await browser?.close(); } finally { await server.close(); if (existsSync(cacheDir)) rmSync(cacheDir, { recursive: true, force: true }); } }
