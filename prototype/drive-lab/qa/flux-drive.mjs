// Scripted, repeatable drives of Aperture and Meridian: stills, films and cost.
//
//   node qa/flux-drive.mjs stills --env aperture [--root <drive-lab>] [--out <dir>] [--tag after] [--themes red,blue]
//                                 [--states rest,40,90,130,brake,curve] [--jpeg 1] [--music 0] [--reduced 1] [--canvas2d 1]
//   node qa/flux-drive.mjs film   --env meridian  ten seconds: standstill, 130 km/h, curve, hard brake -> <tag>.mp4
//   node qa/flux-drive.mjs strip  --from 1.2 --frames 12 --every 4   consecutive frames of that same drive, one sheet
//   node qa/flux-drive.mjs flicker  how much each pixel jumps between frames beyond the picture's own motion
//   node qa/flux-drive.mjs gpu    GPU ms per frame from timer queries, at the car's canvas and at twice its sides
//   node qa/flux-drive.mjs draws  draw calls and vertices per frame
//   node qa/flux-drive.mjs pace   real animation frames under CPU throttle (--throttle 6)
//
// --root serves another source tree (a `git archive` of an older commit) with this harness, so before and after are
// the same second of the same drive. The page clock is ours: every frame is 1/60 s and every run is identical, except in
// `pace`. Needs PLAYWRIGHT_MODULE and optionally CHROME_EXECUTABLE. It never measures the Tesla.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2];
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const list = (name, fallback) => option(name, fallback).split(',');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(option('root', path.join(here, '..')));
const out = path.resolve(option('out', path.join(here, '..', 'output', 'flux-drive')));
const env = option('env', 'aperture'), tag = option('tag', 'after');
const VIEW = { width: Number(option('width', 773)), height: Number(option('height', 601)) };

process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1';
const { createServer } = await import(pathToFileURL(path.join(here, '..', 'node_modules/vite/dist/node/index.js')).href);
const { default: react } = await import(pathToFileURL(path.join(here, '..', 'node_modules/@vitejs/plugin-react/dist/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const PAGE = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}.field-canvas{position:absolute;inset:0;display:block;width:100%;height:100%}</style><div id="root"></div><script type="module" src="/flux-drive-harness.jsx"></script>';
const harness = {
  name: 'flux-drive-harness', enforce: 'pre',
  resolveId: id => (id === '/flux-drive-harness.jsx' ? path.join(root, 'flux-drive-harness.jsx') : null),
  load: id => (id === path.join(root, 'flux-drive-harness.jsx') ? readFileSync(path.join(here, 'flux-drive-harness.jsx'), 'utf8') : null),
  configureServer: server => { server.middlewares.use(async (request, response, next) => {
    if (!request.url.startsWith('/flux-drive?')) return next();
    response.setHeader('content-type', 'text/html'); response.end(await server.transformIndexHtml(request.url, PAGE));
  }); },
};
const server = await createServer({ root, configFile: false, logLevel: 'error', plugins: [harness, react()], cacheDir: path.join(out, `.vite-${tag}-${env}`),
  define: { __APP_COMMIT__: '"qa"' }, optimizeDeps: { entries: [], include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-dev-runtime'] },
  server: { host: '127.0.0.1', port: Number(option('port', 5311)), strictPort: true, hmr: false, watch: null } });
let browser;
const stop = async () => { try { await browser?.close(); } finally { await server.close(); rmSync(path.join(out, `.vite-${tag}-${env}`), { recursive: true, force: true }); } };
process.once('SIGINT', () => stop().finally(() => process.exit(130)));
process.once('SIGTERM', () => stop().finally(() => process.exit(143)));

// The page's animation clock. `manual` frames run only when the tool asks for one.
const clockScript = ({ manual, canvas2d }) => {
  const realNow = performance.now.bind(performance), realFrame = window.requestAnimationFrame.bind(window);
  let now = 1000, callbacks = new Map(), id = 0;
  window.fluxClock = { realNow, realFrame, advance(milliseconds) { now += milliseconds; const due = [...callbacks.values()]; callbacks = new Map(); for (const callback of due) callback(now); } };
  if (canvas2d) { const context = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : context.call(this, kind, ...rest); }; }
  if (!manual) return;
  performance.now = () => now;
  window.requestAnimationFrame = callback => { callbacks.set(++id, callback); return id; };
  window.cancelAnimationFrame = value => callbacks.delete(value);
};
async function open({ theme = 'red', manual = true, view = VIEW, dpr = Number(option('dpr', 1.53)) } = {}) {
  const context = await browser.newContext({ viewport: view, deviceScaleFactor: dpr });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !/ReadPixels|favicon|404/.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(clockScript, { manual, canvas2d: option('canvas2d', '0') === '1' });
  await page.goto(`${server.resolvedUrls.local[0]}flux-drive?env=${env}&theme=${theme}&music=${option('music', '1')}&reduced=${option('reduced', '0')}`);
  await page.waitForFunction(() => window.fluxReady, null, { timeout: 30000, polling: 100 });
  return { context, page, errors };
}

/** Held road states. A still lands 0.2 s after a beat, when the light is on its way. */
const STATES = {
  rest: { speed: 0 }, 8: { speed: 8 }, 20: { speed: 20 }, 30: { speed: 30 }, 40: { speed: 40 }, 60: { speed: 60 }, 90: { speed: 90 }, 110: { speed: 110 }, 130: { speed: 130 },
  brake: { speed: 58, brake: 1 }, curve: { speed: 90, turn: 24 }, left: { speed: 60, turn: -24 },
};
async function hold(page, name) {
  if (name === 'brake') { await page.evaluate(() => fluxDrive.hold(3, { speed: 95, turn: 0, brake: 0 })); await page.evaluate(() => fluxDrive.hold(1.2, { speed: 58, brake: 1 })); }
  else await page.evaluate(next => fluxDrive.hold(4.2, { turn: 0, brake: 0, ...next }), STATES[name]);
}

/** The ten-second film. Speed is sampled at 10 Hz, like the car's own receiver. */
const ease = value => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };
function road(seconds) {
  const t = Math.floor(seconds * 10) / 10;
  const speed = t < 1 ? 0 : t < 5.2 ? 130 * ease((t - 1) / 4.2) ** 0.85 : t < 7.9 ? 130 : 130 * (1 - ease((t - 7.9) / 1.6));
  const turn = t > 5.6 && t < 7.6 ? 24 * ease((t - 5.6) / 0.7) * (1 - ease((t - 7.1) / 0.5)) : 0;
  const brake = seconds < 7.9 ? 0 : ease((seconds - 7.9) / 0.25) * (1 - ease((seconds - 9.35) / 0.5));
  return { speed, turn, brake };
}
const save = (file, url) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
const quantile = (values, q) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0; };
const round = value => Math.round(value * 1000) / 1000;

try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
  mkdirSync(out, { recursive: true });

  if (mode === 'stills') for (const theme of list('themes', 'red')) {
    const { context, page, errors } = await open({ theme });
    for (const state of list('states', 'rest,40,90,130,brake,curve')) {
      await hold(page, state);
      const jpeg = option('jpeg', ''), file = path.join(out, jpeg ? `${tag}-${theme === 'red' ? '' : `${theme}-`}${state}.jpg` : `${tag}-${theme}-${state}.png`);
      await page.screenshot({ path: file, ...(jpeg ? { type: 'jpeg', quality: 88 } : {}) });
    }
    console.log(theme, JSON.stringify(await page.evaluate(() => fluxDrive.state())), errors);
    await context.close();
  }

  if (mode === 'film' || mode === 'strip') {
    const { context, page, errors } = await open({ theme: option('themes', 'red') });
    const frames = path.join(out, `.frames-${tag}-${env}`); rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
    const film = mode === 'film', from = film ? 0 : Number(option('from', 1)), every = film ? 2 : Number(option('every', 4)), count = film ? 300 : Number(option('frames', 12));
    // A drive starts from a settled standstill.
    await page.evaluate(() => fluxDrive.hold(2, { speed: 0 }));
    let shot = 0;
    for (let frame = 0; shot < count; frame += 1) {
      const seconds = frame / 60;
      await page.evaluate(next => fluxDrive.step(1000 / 60, next), road(seconds));
      if (seconds + 1e-6 < from || (frame - Math.ceil(from * 60 - 1e-6)) % every) continue;
      save(path.join(frames, `${String(shot++).padStart(4, '0')}.jpg`), await page.evaluate(() => { fluxDrive.step(0); return fluxDrive.picture(); }));
    }
    // yuv420p halves both sides, so 773 x 601 gains one duplicated column and row.
    if (film) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(frames, '%04d.jpg'), '-vf', 'scale=774:602:flags=lanczos:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', path.join(out, `${tag}.mp4`)]);
    else execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(frames, '%04d.jpg'), '-frames:v', '1', '-vf', `scale=480:-1,tile=4x${Math.ceil(count / 4)}:padding=4`, path.join(out, `${tag}-strip.png`)]);
    rmSync(frames, { recursive: true, force: true });
    console.log(JSON.stringify(await page.evaluate(() => fluxDrive.state())), errors);
    await context.close();
  }

  if (mode === 'flicker') {
    // Three consecutive frames: a pixel that goes up and back down (or the reverse) is sparkle, not travel.
    for (const state of list('states', 'rest,20,40,90,130,curve')) {
      const { context, page } = await open({});
      await hold(page, state);
      const result = await page.evaluate(() => {
        let a = fluxDrive.pixels(), b = null, total = 0, busy = 0, samples = 0;
        const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        const next = () => { fluxDrive.step(1000 / 60); return fluxDrive.pixels(); };
        a = next(); b = next();
        for (let round = 0; round < 24; round += 1) {
          const c = next();
          for (let i = 0; i < c.data.length; i += 4) {
            const up = luma(b.data, i) - luma(a.data, i), down = luma(c.data, i) - luma(b.data, i);
            if (up * down < 0) { const jump = Math.min(Math.abs(up), Math.abs(down)); total += jump; if (jump > 12) busy += 1; }
            samples += 1;
          }
          a = b; b = c;
        }
        return { sparkle: total / samples, busyPercent: busy / samples * 100 };
      });
      console.log(tag, state, `mean reversal ${result.sparkle.toFixed(3)} / 255, pixels reversing by more than 12: ${result.busyPercent.toFixed(2)}%`);
      await context.close();
    }
  }

  if (mode === 'gpu') {
    for (const scale of [1, 2]) for (const state of list('states', 'rest,20,40,90,130,brake')) {
      const { context, page } = await open({ view: { width: VIEW.width * scale, height: VIEW.height * scale } });
      await hold(page, state);
      const samples = await page.evaluate(async () => {
        const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2'), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        if (!timer) throw new Error('No GPU timer in this browser');
        // One query holds many blended frames: overdraw a tile renderer cannot cull, long enough to rise above the noise.
        const wait = () => new Promise(resolve => fluxClock.realFrame(resolve)), results = [], disable = gl.disable, clear = gl.clear, repeat = 24;
        gl.disable = value => { if (value !== gl.BLEND) disable.call(gl, value); };
        gl.clear = mask => { if (mask & ~gl.COLOR_BUFFER_BIT) clear.call(gl, mask & ~gl.COLOR_BUFFER_BIT); };
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        for (let sample = 0; sample < 40; sample += 1) {
          const query = gl.createQuery();
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          for (let frame = 0; frame < repeat; frame += 1) fluxDrive.step(1000 / 240);
          gl.endQuery(timer.TIME_ELAPSED_EXT); gl.flush();
          for (let tries = 0; tries < 60 && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE); tries += 1) await wait();
          if (sample > 5 && !gl.getParameter(timer.GPU_DISJOINT_EXT)) results.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 / repeat);
          gl.deleteQuery(query);
        }
        return { results, size: `${canvas.width}x${canvas.height}` };
      });
      console.log(tag, env, state.padEnd(6), samples.size.padEnd(10), `gpu ms p10 ${round(quantile(samples.results, 0.1))} median ${round(quantile(samples.results, 0.5))} (${samples.results.length * 24} frames)`);
      await context.close();
    }
  }

  if (mode === 'draws') {
    const { context, page } = await open({});
    for (const state of list('states', 'rest,40,130')) {
      await hold(page, state);
      const row = await page.evaluate(() => {
        const count = { calls: 0, vertices: 0 }, proto = WebGL2RenderingContext.prototype, originals = {};
        for (const name of ['drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced']) {
          originals[name] = proto[name];
          proto[name] = function (...args) { count.calls += 1; count.vertices += (name.startsWith('drawElements') ? args[1] : args[2]) * (name.endsWith('Instanced') ? args.at(-1) : 1); return originals[name].apply(this, args); };
        }
        fluxDrive.step(1000 / 60); Object.assign(proto, originals);
        return { ...count, ...fluxDrive.state() };
      });
      console.log(tag, env, state, `${row.calls} draws, ${row.vertices} vertices, ${row.width}x${row.height}`);
    }
    await context.close();
  }

  if (mode === 'pace') {
    const { context, page } = await open({ manual: false });
    const cdp = await context.newCDPSession(page), throttle = Number(option('throttle', 6));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    for (const speed of [30, 90, 130]) {
      const row = await page.evaluate(async speed => {
        fluxDrive.step(0, { speed }); await new Promise(resolve => setTimeout(resolve, 1500));
        const gaps = []; let last = 0; const until = performance.now() + 8000;
        await new Promise(resolve => { const tick = now => { if (last) gaps.push(now - last); last = now; if (now < until) requestAnimationFrame(tick); else resolve(); }; requestAnimationFrame(tick); });
        return gaps;
      }, speed);
      console.log(tag, env, `${speed} km/h, ${throttle}x: ${round(1000 * row.length / row.reduce((a, b) => a + b, 0))} fps, median ${round(quantile(row, 0.5))} p95 ${round(quantile(row, 0.95))} ms, late ${row.filter(gap => gap > 20).length}/${row.length}`);
    }
    await context.close();
  }
} finally { await stop(); }
