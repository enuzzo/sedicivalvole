// Basalt captures and cost, from scripted time: the same command gives the same pictures.
//
//   node qa/basalt-shoot.mjs states [--only rest,road40] [--theme red] [--out dir]   one JPEG per state
//   node qa/basalt-shoot.mjs strip  --speed 90 [--bpm 120] [--turn 0] [--brake 0]    twelve frames, 1/30 s apart
//   node qa/basalt-shoot.mjs film   [--out dir]                                      ten seconds of one drive, 30 fps frames
//   node qa/basalt-shoot.mjs cost                                                    GPU ms, draws and vertices, beside Meridian
//   node qa/basalt-shoot.mjs fallback                                                the Canvas2D path
//
// Needs PLAYWRIGHT_MODULE. It starts its own Vite server (--port) and closes everything it opened. Never the Tesla.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2] ?? 'states';
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.resolve(option('out', path.join(root, 'output', 'basalt')));
process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1';
process.chdir(root);
const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const theme = option('theme', 'red');
/** `after` runs on top of `seconds`: a ring caught at its best, a brake half way, water draining. */
export const STATES = {
  reference: { open: { bpm: 60 }, seconds: 2.62, step: { speed: 0 } },
  rest: { open: {}, seconds: 7, step: { speed: 0 } },
  road40: { open: { bpm: 96 }, seconds: 3.4, step: { speed: 40 } },
  road90: { open: { bpm: 120 }, seconds: 3.4, step: { speed: 90 } },
  road130: { open: { bpm: 140 }, seconds: 3.35, step: { speed: 130 } },
  curve: { open: { bpm: 110 }, seconds: 3.6, step: { speed: 80, turn: 16 } },
  curveleft: { open: { bpm: 110 }, seconds: 3.6, step: { speed: 80, turn: -16 } },
  brake: { open: { bpm: 110 }, seconds: 3.1, step: { speed: 60 }, after: { seconds: 1.4, step: { speed: 30, brake: 1 } } },
  drain: { open: { bpm: 110 }, seconds: 2.5, step: { speed: 40, brake: 1 }, after: { seconds: 0.7, step: { speed: 30, brake: 0 } } },
  reduced: { open: { reducedMotion: true, bpm: 110 }, seconds: 2, step: { speed: 60 } },
};
/** The common drive: standstill, up to 130, a bend, a hard brake, release. */
export function driveAt(t) {
  const ramp = (from, to) => { const k = Math.min(1, Math.max(0, (t - from) / (to - from))); return k * k * (3 - 2 * k); };
  return { speed: 130 * ramp(1, 5) * (1 - ramp(7.3, 9.1)), turn: 17 * ramp(5, 5.6) * (1 - ramp(6.7, 7.3)), brake: t > 7.4 && t < 9.1 ? 1 : 0 };
}

const server = await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error', cacheDir: path.join(root, 'node_modules/.vite-basalt-qa'),
  server: { host: '127.0.0.1', port: Number(option('port', 5301)), strictPort: false, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
  mkdirSync(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 773, height: 601 }, deviceScaleFactor: 1.53 });
  page.on('pageerror', error => console.error('page:', error.message));
  page.on('console', message => { if (message.type() === 'error') console.error('console:', message.text()); });
  await page.goto(`${server.resolvedUrls.local[0]}qa/basalt.html`);
  await page.waitForFunction(() => window.basaltQa, null, { timeout: 20000 });
  const save = (name, url) => { const file = path.join(out, `${name}.jpg`); writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); return file; };

  if (mode === 'states') {
    for (const name of option('only', Object.keys(STATES).join(',')).split(',')) {
      const state = STATES[name];
      const url = await page.evaluate(({ state, theme, daylight }) => {
        window.basaltQa.open({ theme, daylight, ...state.open });
        window.basaltQa.run(state.seconds, state.step);
        if (state.after) window.basaltQa.run(state.after.seconds, state.after.step);
        return window.basaltQa.picture();
      }, { state, theme, daylight: Number(option('daylight', 0)) });
      console.log(save(`${option('prefix', '')}${name}`, url));
    }
  } else if (mode === 'strip') {
    await page.evaluate(({ theme, bpm, step }) => { window.basaltQa.open({ theme, bpm }); window.basaltQa.run(3, step); },
      { theme, bpm: Number(option('bpm', 120)), step: { speed: Number(option('speed', 0)), turn: Number(option('turn', 0)), brake: 0 } });
    for (let i = 0; i < 12; i += 1) save(`strip-${String(i).padStart(2, '0')}`, await page.evaluate(step => { window.basaltQa.run(1 / 30, step, 60); return window.basaltQa.picture(0.9); },
      { speed: Number(option('speed', 0)), turn: Number(option('turn', 0)), brake: Number(option('brake', 0)) }));
  } else if (mode === 'film') {
    await page.evaluate(({ theme, visual }) => window.basaltQa.open({ theme, visual, bpm: 116 }), { theme, visual: option('visual', 'basalt') });
    for (let i = 0; i < 300; i += 1) save(`film-${String(i).padStart(3, '0')}`, await page.evaluate(steps => { for (const step of steps) window.basaltQa.step(step); return window.basaltQa.picture(0.94); },
      [i / 30, i / 30 + 1 / 60].map(t => ({ dt: 1 / 60, ...driveAt(t) }))));
  } else if (mode === 'fallback') {
    for (const [name, values] of Object.entries({ rest: {}, road: { speed: 90 }, brake: { speed: 60, brake: 1 } })) {
      const { picture, ...numbers } = await page.evaluate(values => window.basaltQa.fallback(values), values);
      console.log(save(`fallback-${name}`, picture), numbers);
    }
  } else if (mode === 'cost') {
    // Alternated query by query: a desktop GPU changes clock with load, so only frames taken side by side compare.
    const rows = await page.evaluate(async ({ size, only }) => {
      const quantile = (values, q) => Number((values.sort((a, b) => a - b)[Math.floor(values.length * q)] ?? NaN).toFixed(3));
      const states = { rest: { speed: 0 }, 40: { speed: 40 }, 90: { speed: 90 }, 130: { speed: 130 }, brake: { speed: 40, brake: 1 } };
      const rows = [], tick = () => new Promise(requestAnimationFrame);
      for (const name of only ? only.split(',') : Object.keys(states)) {
        const step = states[name];
        const sides = ['basalt', 'meridian'].map(visual => {
          const stage = window.basaltQa.stage({ visual, bpm: 120, ...size }), gl = stage.canvas.getContext('webgl2');
          const side = { visual, stage, gl, timer: gl.getExtension('EXT_disjoint_timer_query_webgl2'), gpu: [], cpu: [], pending: [], draws: 0, vertices: 0, triangles: 0 };
          for (const call of ['drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) {
            const original = gl[call].bind(gl);
            gl[call] = (...args) => {
              const instances = call === 'drawArrays' ? 1 : args.at(-1), elements = call === 'drawElementsInstanced' ? args[1] : args[2];
              side.draws += 1; side.triangles += elements / 3 * instances;
              // Indexed columns share the four corners of each wall.
              side.vertices += (call === 'drawElementsInstanced' ? 18 + (elements - 18) / 6 * 4 : elements) * instances;
              return original(...args);
            };
          }
          for (let i = 0; i < 150; i += 1) stage.step({ dt: 1 / 60, ...step });
          return side;
        });
        for (let i = 0; i < 200; i += 1) for (const side of i % 2 ? sides : [...sides].reverse()) {
          const query = side.gl.createQuery();
          side.draws = side.vertices = side.triangles = 0;
          side.gl.beginQuery(side.timer.TIME_ELAPSED_EXT, query);
          const at = performance.now();
          for (let k = 0; k < 6; k += 1) side.stage.step({ dt: 1 / 60, ...step });
          side.cpu.push((performance.now() - at) / 6);
          side.gl.endQuery(side.timer.TIME_ELAPSED_EXT); side.gl.flush(); side.pending.push(query);
          if (i % 2) await tick();
          while (side.pending.length && side.gl.getQueryParameter(side.pending[0], side.gl.QUERY_RESULT_AVAILABLE)) side.gpu.push(side.gl.getQueryParameter(side.pending.shift(), side.gl.QUERY_RESULT) / 6e6);
        }
        for (const side of sides) {
          rows.push({ visual: side.visual, state: name, gpuP10: quantile(side.gpu, 0.1), gpuP50: quantile(side.gpu, 0.5), cpuP50: quantile(side.cpu, 0.5), draws: side.draws / 6, vertices: Math.round(side.vertices / 6), triangles: Math.round(side.triangles / 6), canvas: `${side.gl.drawingBufferWidth}x${side.gl.drawingBufferHeight}` });
          side.stage.renderer.dispose();
        }
      }
      return rows;
    }, { size: { width: Number(option('width', 966)), height: Number(option('height', 751)) }, only: option('only', '') });
    console.table(rows);
  }
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
