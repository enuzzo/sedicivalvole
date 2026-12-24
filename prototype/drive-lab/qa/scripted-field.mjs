// Matched captures, motion films and GPU cost of PRTCL and GRADIENT, from one scripted drive.
//
//   node qa/scripted-field.mjs shoot  [--root <drive-lab>] [--out <dir>] [--tag after] [--kinds frequency,axiom] [--themes red] [--states rest,s40,s90,s130,brake,curve,beat]
//   node qa/scripted-field.mjs strip  consecutive frames (--from s --step ms --count n) on one contact sheet per kind
//   node qa/scripted-field.mjs film   the ten-second tour as <out>/<kind>-<tag>.mp4, 30 frames/s (needs ffmpeg)
//   node qa/scripted-field.mjs gpu    GPU ms per frame from timer queries, draws and vertices, at fixed moments
//   node qa/scripted-field.mjs fill   PRTCL sprite pixels shaded per frame, in screens of the canvas (overdraw; saturates at 85 layers)
//   node qa/scripted-field.mjs dots   isolated bright pixels per frame, over --count frames; --without "<glsl>" zeroes one vec3 term of a shader to find a cause
//   node qa/scripted-field.mjs pace   frames/s and longest gap in real time under --throttle 6
//
// Kinds: frequency, axiom, japanese-mist, acid-orchard, chromatic-silk. 773 x 601 at --dpr 1.53. `--root` runs this
// same harness against another checkout, so before and after see the same road. Needs PLAYWRIGHT_MODULE and optionally
// CHROME_EXECUTABLE. Starts and closes its own server and headless Chrome. No number here is a Tesla number.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2], here = fileURLToPath(new URL('.', import.meta.url));
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const list = (name, fallback) => option(name, fallback).split(',');
const root = path.resolve(option('root', path.join(here, '..'))), out = path.resolve(option('out', path.join(here, '../output/scripted-field')));
const tag = option('tag', 'now'), dpr = Number(option('dpr', 1.53)), kinds = list('kinds', 'frequency,axiom,japanese-mist,acid-orchard,chromatic-silk');
/** speed, seconds to run before the picture, and the moment inside the beat (0.03 s = on it, 0.45 s = between beats). */
const STATES = {
  rest: { speed: 0, at: 6.45 }, s40: { speed: 40, at: 6.45 }, s90: { speed: 90, at: 6.45 }, s130: { speed: 130, at: 6.45 },
  brake: { speed: 60, at: 6.45, brake: 1 }, curve: { speed: 110, at: 6.45, turnRate: 24 }, beat: { speed: 90, at: 6.55 }, silent: { speed: 90, at: 6.45, silent: true },
};
process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1';
process.chdir(root);
const borrowed = ['scripted-field.html', 'scripted-field.jsx', 'scripted-drive.js'].filter(file => !existsSync(path.join(root, 'qa', file)));
const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
let browser, server;

async function open(kind, { theme = 'red', clock = 'hand', extra = '' } = {}) {
  const context = await browser.newContext({ viewport: { width: 773, height: 601 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  await page.route(/send-diagnostic|session-report|google-analytics|googletagmanager/, route => route.abort());
  await page.addInitScript(term => {
    if (!term) return;
    const { shaderSource } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, text) { if (text.includes(term)) window.qaTermFound = true; return shaderSource.call(this, shader, text.replaceAll(term, 'vec3(0.0)')); };
  }, option('without', ''));
  await page.addInitScript(fill => {
    if (fill) {
      // Every shaded sprite pixel adds 3/255, discarded or not; the page's own blending is overruled.
      const { shaderSource, blendFunc } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.shaderSource = function (shader, text) { return shaderSource.call(this, shader, /gl_PointCoord/.test(text) ? '#version 300 es\nprecision highp float; out vec4 c; void main() { c = vec4(3.0 / 255.0); }' : /outColour/.test(text) ? '#version 300 es\nprecision highp float; out vec4 c; void main() { c = vec4(0.0); }' : text); };
      WebGL2RenderingContext.prototype.blendFunc = function () { return blendFunc.call(this, this.ONE, this.ONE); };
    }
    const count = window.qaDraws = { draws: 0, vertices: 0, gl: null };
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) { count.gl = this; count.draws++; count.vertices += (name.startsWith('drawElements') ? args[1] : args[2]) * (/Instanced/.test(name) ? args.at(-1) : 1); return original.apply(this, args); };
    }
  }, mode === 'fill');
  await page.goto(`${server.resolvedUrls.local[0]}qa/scripted-field.html?kind=${kind}&theme=${theme}&clock=${clock}${extra}`);
  if (clock === 'hand') {
    // Lazy chunks and React effects need real time; page time stands still meanwhile.
    for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.qaStep(0); return window.qaDraws.draws > 0; })) break; await page.waitForTimeout(25); }
  } else await page.waitForFunction(() => window.qaDraws.draws > 0);
  return { context, page };
}
/** Plays the script from `from` to `to` seconds at 60 steps a second and presents the last frame. */
const play = (page, name, from, to, options = {}) => page.evaluate(({ name, from, to, options }) => {
  const steps = Math.max(1, Math.round((to - from) * 60));
  for (let i = 1; i <= steps; i++) { const at = from + (to - from) * i / steps; window.qaField.drive(name, at, options); window.qaStep((to - from) * 1000 / steps); }
}, { name, from, to, options });
const quantile = (values, q) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0; };

try {
  for (const file of borrowed) copyFileSync(path.join(here, file), path.join(root, 'qa', file));
  server = await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error', cacheDir: path.join(root, 'node_modules/.vite-scripted-field'),
    optimizeDeps: { entries: ['qa/scripted-field.html'] }, server: { host: '127.0.0.1', port: Number(option('port', 5321)), strictPort: false, hmr: false, watch: null } });
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
  mkdirSync(out, { recursive: true });
  if (mode === 'shoot') {
    for (const kind of kinds) for (const theme of list('themes', 'red')) for (const name of list('states', Object.keys(STATES).join(','))) {
      const { context, page } = await open(kind, { theme }), { at, ...options } = STATES[name];
      await play(page, 'hold', 0, at, options);
      const file = path.join(out, `${kind}-${theme}-${name}-${tag}.${option('type', 'png')}`);
      await page.screenshot({ path: file, ...(file.endsWith('jpg') ? { type: 'jpeg', quality: 88 } : {}) });
      const errors = await page.evaluate(() => window.qaField.errors); console.log(file, errors.length ? errors : '');
      await context.close();
    }
  } else if (mode === 'strip') {
    for (const kind of kinds) {
      const { context, page } = await open(kind, { theme: option('themes', 'red') });
      const from = Number(option('from', 6)), step = Number(option('step', 100)) / 1000, count = Number(option('count', 9)), dir = path.join(out, `.strip-${kind}-${tag}`);
      const script = option('script', 'tour'), options = { speed: Number(option('speed', 90)) };
      mkdirSync(dir, { recursive: true }); await play(page, script, 0, from, options);
      for (let i = 0; i < count; i++) { if (i) await play(page, script, from + step * (i - 1), from + step * i, options); await page.screenshot({ path: path.join(dir, `${String(i).padStart(3, '0')}.png`) }); }
      await context.close();
      await ffmpeg(['-y', '-i', path.join(dir, '%03d.png'), '-vf', `scale=${option('width', 520)}:-1,tile=3x${Math.ceil(count / 3)}`, '-frames:v', '1', path.join(out, `strip-${kind}-${tag}.png`)]);
      rmSync(dir, { recursive: true, force: true }); console.log(path.join(out, `strip-${kind}-${tag}.png`));
    }
  } else if (mode === 'film') {
    for (const kind of kinds) {
      const { context, page } = await open(kind, { theme: option('themes', 'red') }), file = path.join(out, `${kind}-${tag}.mp4`);
      const encoder = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=772:600:flags=lanczos:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
      const finished = new Promise((resolve, reject) => encoder.on('close', code => code ? reject(new Error(`ffmpeg ${code}`)) : resolve()));
      for (let frame = 0; frame < 300; frame++) { await play(page, 'tour', frame / 30, (frame + 1) / 30); encoder.stdin.write(await page.screenshot({ type: 'jpeg', quality: 95 })); }
      encoder.stdin.end(); await finished; await context.close(); console.log(file);
    }
  } else if (mode === 'gpu') {
    const rows = [];
    for (const kind of kinds) for (const name of list('states', 'rest,s130,brake')) {
      const { context, page } = await open(kind), { at, ...options } = STATES[name];
      await play(page, 'hold', 0, at, options);
      const row = await page.evaluate(async ({ at, options, batch }) => {
        const { gl } = window.qaDraws, timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!timer) throw new Error('No GPU timer');
        const channel = () => new Promise(resolve => setTimeout(resolve, 8)), samples = [];
        window.qaDraws.draws = window.qaDraws.vertices = 0; let frames = 0;
        for (let round = 0; round < 14; round++) {
          // A batch of whole frames inside one query keeps the desktop GPU at one clock.
          const query = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          for (let i = 0; i < batch; i++) { frames++; window.qaField.drive('hold', at + (round * batch + i) / 60, options); window.qaStep(1000 / 60); }
          gl.endQuery(timer.TIME_ELAPSED_EXT); gl.flush();
          for (let i = 0; i < 400 && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE); i++) await channel();
          if (round > 1) samples.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 / batch);
        }
        const canvas = gl.canvas;
        return { samples, draws: window.qaDraws.draws / frames, vertices: Math.round(window.qaDraws.vertices / frames), canvas: `${canvas.width}x${canvas.height}` };
      }, { at, options, batch: Number(option('batch', 20)) });
      // Whole frames back to back until the last pixel exists: a cross-check on the timer, CPU work included.
      // Timed here, because the page's own clock is the scripted one.
      const walls = [];
      for (let round = 0; round < 6; round++) {
        const from = performance.now();
        await page.evaluate(({ at, options }) => {
          for (let i = 0; i < 200; i++) { window.qaField.drive('hold', at + i / 60, options); window.qaStep(1000 / 60); }
          const { gl } = window.qaDraws; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        }, { at, options });
        walls.push((performance.now() - from) / 200);
      }
      row.frameMs = Number(Math.min(...walls).toFixed(3));
      const { samples, ...rest } = row, result = { tag, kind, state: name, gpuMedian: Number(quantile(samples, 0.5).toFixed(3)), gpuP10: Number(quantile(samples, 0.1).toFixed(3)), ...rest };
      rows.push(result); console.log(JSON.stringify(result)); await context.close();
    }
    writeFileSync(path.join(out, `gpu-${tag}.json`), `${JSON.stringify(rows, null, 1)}\n`);
  } else if (mode === 'fill') {
    for (const kind of kinds) for (const name of list('states', 'rest,s40,s90,s130,brake,beat')) {
      const { context, page } = await open(kind), { at, ...options } = STATES[name];
      await play(page, 'hold', 0, at - 1 / 60, options);
      const row = await page.evaluate(({ at, options }) => {
        window.qaField.drive('hold', at, options); window.qaStep(1000 / 60);
        const { gl } = window.qaDraws, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, data = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
        let sum = 0, peak = 0; for (let i = 0; i < data.length; i += 4) { sum += data[i]; peak = Math.max(peak, data[i]); }
        return { megapixels: Math.round(sum / 3 / 1e4) / 100, screens: Math.round(sum / 3 / (w * h) * 100) / 100, deepest: peak / 3, canvas: `${w}x${h}` };
      }, { at, options });
      console.log(JSON.stringify({ tag, kind, state: name, ...row })); await context.close();
    }
  } else if (mode === 'dots') {
    for (const kind of kinds) for (const theme of list('themes', 'red')) for (const name of list('states', 'rest,s40,s90,s130,brake,curve,beat,silent')) {
      const { context, page } = await open(kind, { theme }), { at, ...options } = STATES[name];
      await play(page, 'hold', 0, at - 1 / 60, options);
      const row = await page.evaluate(({ at, options, count }) => {
        const { gl } = window.qaDraws, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, data = new Uint8Array(w * h * 4), dots = [], ring = [];
        for (let a = 0; a < 8; a++) ring.push((Math.round(Math.sin(a * Math.PI / 4) * 4) * w + Math.round(Math.cos(a * Math.PI / 4) * 4)) * 4);
        for (let frame = 0; frame < count; frame++) {
          window.qaField.drive('hold', at + frame / 60, options); window.qaStep(1000 / 60);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
          let found = 0;
          // A dot stands at least 24 levels above everything four pixels away; its neighbours are not counted again.
          for (let y = 5; y < h - 5; y++) for (let x = 5; x < w - 5; x++) {
            const i = (y * w + x) * 4;
            for (let c = 0; c < 3; c++) if (ring.every(step => data[i + c] > data[i + step + c] + 24)) { found++; x += 3; break; }
          }
          dots.push(found);
        }
        return { dots: dots.reduce((a, b) => a + b, 0) / count, most: Math.max(...dots), termFound: window.qaTermFound };
      }, { at, options, count: Number(option('count', 1)) });
      console.log(JSON.stringify({ tag, kind, theme, state: name, ...row })); await context.close();
    }
  } else if (mode === 'pace') {
    for (const kind of kinds) {
      const { context, page } = await open(kind, { clock: 'real', extra: '&play=tour' }), cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(option('throttle', 6)) });
      await page.waitForTimeout(2500); await page.evaluate(() => { window.qaField.frames.length = 0; });
      const seconds = Number(option('seconds', 10)); await page.waitForTimeout(seconds * 1000);
      const { frames, size } = await page.evaluate(() => ({ frames: window.qaField.frames, size: window.qaField.size })), gaps = frames.slice(1).map((v, i) => v - frames[i]);
      console.log(JSON.stringify({ tag, kind, perSecond: Math.round(gaps.length / (frames.at(-1) - frames[0]) * 10000) / 10, p95: Math.round(quantile(gaps, 0.95) * 10) / 10, longest: Math.round(Math.max(...gaps) * 10) / 10, size }));
      await context.close();
    }
  }
} finally {
  try { await browser?.close(); } finally { await server?.close(); for (const file of borrowed) rmSync(path.join(root, 'qa', file), { force: true }); rmSync(path.join(root, 'node_modules/.vite-scripted-field'), { recursive: true, force: true }); }
}
function ffmpeg(args) { return new Promise((resolve, reject) => spawn('ffmpeg', ['-loglevel', 'error', ...args], { stdio: 'inherit' }).on('close', code => code ? reject(new Error(`ffmpeg ${code}`)) : resolve())); }
