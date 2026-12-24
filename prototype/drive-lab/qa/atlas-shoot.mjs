// Real captures, a filmed drive and cost samples of Atlas and Air Atlas in the running app.
//
//   node qa/atlas-shoot.mjs shoot --env atlas|air-atlas [--states parked,40,90,130,curve,brake] [--lights light,dark]
//                                 [--maps standard,palette] [--themes red,mint,blue] [--place milan] [--zoom -2] [--labels] [--select]
//   node qa/atlas-shoot.mjs film  --env ... [--seconds 10] [--sheet 12]   the scripted drive on a paused page clock, 30 frames/s
//   node qa/atlas-shoot.mjs cost  --env ... [--seconds 6]   GPU ms, draws and vertices per submitted frame at 90 km/h, unthrottled
//   node qa/atlas-shoot.mjs pace  --env ... [--throttle 6]  submissions per second and gaps under CPU throttle
//   Any mode: [--root <drive-lab>] [--out <dir>] [--tag after] [--port 5341] [--dpr 1.53] [--planes 24]
//
// It starts its own credential-free Vite server and one headless browser with the real GPU, then closes both.
// GPS is a scripted journey between public places, aircraft are synthetic, map tiles are the provider's own and are kept
// on disk (--tiles) so a repeated run asks for nothing. The app's server endpoints and the place providers are never called.
// Needs PLAYWRIGHT_MODULE. It measures WebGL work on this machine, never the Tesla.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2];
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const flag = name => process.argv.includes(`--${name}`);
const list = (name, fallback) => option(name, fallback).split(',').filter(Boolean);
const root = path.resolve(option('root', fileURLToPath(new URL('..', import.meta.url))));
const here = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const env = option('env', 'atlas'), tag = option('tag', 'shot');
const out = path.resolve(option('out', path.join(here, 'output', env)));
const tiles = path.resolve(option('tiles', path.join(here, 'output', 'map-tiles')));
const PLACES = { milan: [45.4642, 9.19, 40], motorway: [45.4022, 9.2870, 131], lugano: [46.0063, 8.9582, 176], duomo: [45.4668, 9.1905, 250] };

process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1';
process.chdir(root);
const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error',
  cacheDir: path.join(root, `node_modules/.vite-atlas-qa-${tag}`),
  server: { host: '127.0.0.1', port: Number(option('port', 5341)), strictPort: false, hmr: false, watch: null } });
let browser;
const stop = async () => { try { await browser?.close(); } finally { await server.close(); rmSync(path.join(root, `node_modules/.vite-atlas-qa-${tag}`), { recursive: true, force: true }); } };
process.once('SIGINT', () => stop().finally(() => process.exit(130)));
process.once('SIGTERM', () => stop().finally(() => process.exit(143)));

/** Runs in the page before the app: synthetic GPS, synthetic traffic and WebGL counters. */
function fixture({ origin, prefs, light, planeCount }) {
  localStorage.setItem('sedicivalvole.appearance.v1', light);
  localStorage.setItem('sedicivalvole.preferences.v2', JSON.stringify(prefs));
  const [latitude, longitude, heading] = origin, metre = 1 / 111320;
  const state = window.atlasDrive = { lat: latitude, lon: longitude, heading, kmh: 0, target: null, script: null, at: 0 };
  // The filmed drive: standstill, pull away to 130, a long bend, a hard stop.
  // The app rejects speed jumps, so the car gains and loses speed at a believable rate.
  const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  state.film = t => ({ kmh: 130 * ramp(t, 0.6, 6) * (1 - ramp(t, 8.6, 11)), turn: t > 5.6 && t < 8.6 ? 24 * Math.sin((t - 5.6) / 3 * Math.PI) : 0 });
  const callbacks = new Map(); let serial = 0;
  const read = () => ({ timestamp: Date.now(), coords: { latitude: state.lat, longitude: state.lon, heading: (state.heading + 360) % 360, speed: state.kmh / 3.6, accuracy: 4, altitude: 122, altitudeAccuracy: 5 } });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition(callback) { const id = ++serial; callbacks.set(id, callback); callback(read()); return id; },
    clearWatch(id) { callbacks.delete(id); }, getCurrentPosition(callback) { callback(read()); } } });
  let previous = performance.now();
  setInterval(() => {
    const now = performance.now(), dt = Math.min(1, (now - previous) / 1000); previous = now;
    if (state.script === 'film') { state.at += dt; const step = state.film(state.at); state.kmh = step.kmh; state.heading += step.turn * dt; }
    if (state.target !== null) state.kmh += Math.min(24 * dt, Math.max(-60 * dt, state.target - state.kmh)); // A car's pace: the app rejects jumps.
    if (state.script === 'curve') state.heading += 14 * dt;
    if (state.script === 'brake') state.kmh = Math.max(0, state.kmh - 32 * dt);
    const metres = state.kmh / 3.6 * dt, bearing = state.heading * Math.PI / 180;
    state.lat += metres * Math.cos(bearing) * metre; state.lon += metres * Math.sin(bearing) * metre / Math.cos(state.lat * Math.PI / 180);
    callbacks.forEach(callback => callback(read()));
  }, 200);
  // Synthetic traffic on straight measured tracks: [type, category, altitude ft, knots, track, east km, north km].
  const TRAFFIC = [['A320', 'A3', 36000, 440, 118, -38, 24], ['B738', 'A3', 9800, 260, 352, -30, -6], ['A21N', 'A3', 3200, 155, 170, -34, 14], ['E190', 'A3', 21000, 380, 64, 6, -30],
    ['B77W', 'A5', 39000, 480, 300, 30, 20], ['AT76', 'A2', 14000, 250, 215, 22, -14], ['A139', 'A7', 1400, 120, 40, 5, 9], ['C172', 'A1', 2400, 95, 280, -14, -20],
    ['GLID', 'B1', 4200, 48, 20, -20, 34], ['A388', 'A5', 37000, 470, 140, 12, 34], ['CRJ9', 'A3', 28000, 400, 250, 38, -4], ['PC12', 'A1', 24000, 260, 175, 28, 33],
    ['B744', 'A5', 34000, 460, 85, -42, -28], ['EC35', 'A7', 900, 105, 230, -8, 4], ['A20N', 'A3', 6100, 210, 20, 2, -14], ['GLF6', 'A3', 41000, 490, 12, -22, 6],
    ['DH8D', 'A2', 17000, 280, 95, 16, 12], ['A359', 'A5', 38000, 485, 330, 40, 8], ['BE20', 'A1', 11000, 210, 60, -44, 4], ['A333', 'A5', 33000, 455, 205, -4, 26],
    ['F900', 'A2', 30000, 420, 265, 24, 2], ['B752', 'A4', 35000, 450, 45, -26, -34], ['A319', 'A3', 4500, 180, 172, -33, 26], ['R44', 'A7', 1100, 90, null, 10, -6]];
  const started = Date.now(), [homeLat, homeLon] = origin;
  const feed = () => TRAFFIC.concat(...Array.from({ length: Math.max(0, Math.ceil(planeCount / TRAFFIC.length) - 1) }, (_, k) => TRAFFIC.map(p => [p[0], p[1], p[2], p[3], p[4] === null ? null : (p[4] + 71 * (k + 1)) % 360, p[6] * (0.5 + k * 0.17), -p[5] * (0.6 + k * 0.13)])))
    .slice(0, planeCount).map(([t, category, alt, knots, track, east, north], i) => {
      const metres = knots * 0.514444 * (Date.now() - started) / 1000 * (track === null ? 0 : 1), bearing = (track ?? 0) * Math.PI / 180;
      return { hex: `abc${(i + 256).toString(16)}`, lat: homeLat + (north * 1000 + metres * Math.cos(bearing)) * metre, lon: homeLon + (east * 1000 + metres * Math.sin(bearing)) * metre / Math.cos(homeLat * Math.PI / 180),
        seen_pos: i === 12 ? 45 : 0.2, seen: 0.2, flight: `SYN${100 + i}`, r: `QA-${100 + i}`, t, category, alt_baro: i === 2 ? 3200 : alt, alt_geom: alt + 180, gs: knots, ...(track === null ? {} : { track }), baro_rate: i % 3 ? 0 : -900, type: 'adsb_icao' };
    });
  const native = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.pathname.endsWith('/api/radar-data.php') && url.searchParams.get('kind') === 'nearby') return Promise.resolve(Response.json({ now: Date.now(), ac: feed() }));
    if (url.pathname.startsWith('/api/')) return Promise.resolve(new Response('{}', { status: 503 }));
    return native(input, init);
  };
  // WebGL2 counters: a frame is everything one task submits; its GPU timer closes in the following microtask.
  const cost = window.atlasCost = { on: false, frames: [], draws: [], vertices: [], cpu: [], gpu: [], pending: [], layers: null };
  const GL = WebGL2RenderingContext.prototype; let frame = null;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const original = GL[name];
    GL[name] = function (...args) {
      if (!cost.on) return original.apply(this, args);
      if (!frame) {
        const now = performance.now(); frame = { start: now, last: now, draws: 0, vertices: 0, query: null, gl: this };
        this.atlasTimer ??= this.getExtension('EXT_disjoint_timer_query_webgl2');
        if (this.atlasTimer && cost.pending.length < 4) this.beginQuery(this.atlasTimer.TIME_ELAPSED_EXT, frame.query = this.createQuery());
        queueMicrotask(() => { const f = frame; frame = null; if (f.query) { f.gl.endQuery(f.gl.atlasTimer.TIME_ELAPSED_EXT); cost.pending.push(f); }
          cost.frames.push(f.start); cost.draws.push(f.draws); cost.vertices.push(f.vertices); cost.cpu.push(f.last - f.start); });
      }
      frame.draws++; frame.vertices += (name.startsWith('drawElements') ? args[1] : args[2]) * (/Instanced/.test(name) ? args.at(-1) : 1);
      const value = original.apply(this, args); frame.last = performance.now(); return value;
    };
  }
  const collect = () => { while (cost.pending.length && cost.pending[0].gl.getQueryParameter(cost.pending[0].query, 0x8867)) { const f = cost.pending.shift(); cost.gpu.push(f.gl.getQueryParameter(f.query, 0x8866) / 1e6); f.gl.deleteQuery(f.query); } requestAnimationFrame(collect); };
  requestAnimationFrame(collect);
}

async function open({ light = 'light', map = 'standard', theme = 'red', place = option('place', env === 'atlas' ? 'motorway' : 'milan'), clock = false }) {
  const context = await browser.newContext({ viewport: { width: Number(option('width', 773)), height: Number(option('height', 601)) }, deviceScaleFactor: Number(option('dpr', 1.53)), colorScheme: light, timezoneId: 'Europe/Rome', locale: 'en-GB' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/503|ERR_FAILED/.test(message.text())) errors.push(message.text()); });
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), async route => {
    const url = route.request().url();
    if (!url.startsWith('https://tiles.openfreemap.org/')) return route.abort();
    const file = path.join(tiles, createHash('sha1').update(url).digest('hex'));
    if (existsSync(file)) return route.fulfill({ status: 200, body: readFileSync(file), headers: { 'access-control-allow-origin': '*', 'content-type': url.includes('.pbf') ? 'application/x-protobuf' : 'application/json' } });
    const response = await route.fetch().catch(() => null);
    if (!response) return route.abort();
    const body = await response.body();
    if (response.status() === 200) writeFileSync(file, body);
    return route.fulfill({ status: response.status(), body, headers: { 'access-control-allow-origin': '*', 'content-type': response.headers()['content-type'] ?? '' } }).catch(() => {});
  });
  // `layers` needs the running map itself; the served module hands it over, the source file is not touched.
  if (mode === 'layers') await context.route('**/src/environments/atlas/atlas-field.jsx*', async route => {
    const response = await route.fetch();
    return route.fulfill({ response, body: (await response.text()).replace('mapRef.current = map;', 'mapRef.current = map; window.qaMap = map;') });
  });
  await context.route('**/api/**', route => route.fulfill({ status: 503, body: '{}' }));
  if (clock) await page.clock.install();
  await page.addInitScript(fixture, { origin: PLACES[place], light, planeCount: Number(option('planes', 24)),
    prefs: { themeId: theme, environmentId: env, muted: true, atlasMapAppearance: map } });
  await page.goto(server.resolvedUrls.local[0], { timeout: 45000 });
  const start = page.locator('.cockpit-start');
  await start.waitFor({ timeout: 25000 });
  await page.locator('.cockpit-sources button').last().click(); // No music: the captures need the view alone.
  await page.getByRole('button', { name: 'Choose visual' }).click();
  await page.locator('.cockpit-picker-options button').filter({ hasText: env === 'atlas' ? /^(?!.*air).*atlas/i : /air atlas/i }).first().click();
  await start.click();
  await page.locator('.maplibregl-canvas').first().waitFor({ timeout: 25000 }).catch(async error => {
    const file = path.join(out, `failed-${light}-${map}-${theme}.png`);
    await page.screenshot({ path: file }); console.log(file, errors); throw error;
  });
  if (option('css', '')) await page.addStyleTag({ content: option('css', '') }); // Try a rule before writing it.
  if (env === 'air-atlas' && map === 'standard') await page.getByRole('button', { name: 'Use natural map colors' }).click({ force: true });
  if (flag('labels')) await page.getByRole('button', { name: 'Show place labels' }).click({ force: true });
  const zoom = Number(option('zoom', 0));
  for (let i = 0; i < Math.abs(zoom); i++) { await page.getByRole('button', { name: zoom > 0 ? /zoom in/i : /zoom out/i }).first().click({ force: true }); await page.waitForTimeout(400); }
  return { context, page, errors };
}
const drive = (page, patch) => page.evaluate(value => Object.assign(window.atlasDrive, value), patch);
const quantile = (values, q) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0; };
const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

try {
  await server.listen(); mkdirSync(out, { recursive: true }); mkdirSync(tiles, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
  const jobs = [];
  for (const light of list('lights', 'light')) for (const map of list('maps', 'standard')) for (const theme of list('themes', 'red')) jobs.push({ light, map, theme });
  if (mode === 'shoot') {
    await Promise.all(Array.from({ length: Number(option('jobs', 3)) }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        // --toggle starts on the other map and switches over: loaded tiles must end up identical.
        const other = job.map === 'standard' ? 'palette' : 'standard';
        const { context, page, errors } = await open(flag('toggle') ? { ...job, map: other } : job);
        await page.waitForTimeout(6500);
        if (flag('toggle')) { await page.locator('.atlas-camera-appearance').click({ force: true }); await page.waitForTimeout(2500); }
        for (const state of list('states', 'parked')) {
          if (Number(state)) { await drive(page, { target: Number(state), script: null }); await page.waitForTimeout(Number(state) > 60 ? 7500 : 4500); }
          if (state === 'curve') { await drive(page, { target: 90, script: 'curve' }); await page.waitForTimeout(3000); }
          if (state === 'brake') { await drive(page, { target: null, script: 'brake' }); await page.waitForTimeout(2600); }
          if (flag('select')) { await page.locator('.aircraft-marker').nth(Number(option('nth', 6))).click({ force: true }); await page.waitForTimeout(1200); }
          const file = path.join(out, `${state}-${job.light}-${job.map}-${job.theme}${option('zoom', '') && `-z${option('zoom')}`}-${tag}.png`);
          await page.screenshot({ path: file }); console.log(file, errors.length ? errors : '');
        }
        await context.close();
      }
    }));
  } else if (mode === 'bench') {
    // The same style and camera drawn again and again, each frame read back: the map's own cost without the app.
    const rows = [];
    for (const job of jobs) for (const zoom of list('zooms', env === 'atlas' ? '13.4,11.9' : '9')) {
      const { context, page, errors } = await open(job);
      const row = await page.evaluate(async ({ env, job, zoom, origin, themes }) => {
        document.querySelector('.app').style.display = 'none';
        const [{ Map: MapLibre }, atlas, radar, { FLUX_THEMES }] = await Promise.all([import('/src/maplibre-runtime.js'), import('/src/environments/atlas/atlas-model.js'), import('/src/environments/radar/radar-presentation.js'), import(themes)]);
        const palette = FLUX_THEMES.find(theme => theme.id === job.theme).palette, host = document.createElement('div');
        host.style.cssText = 'position:fixed;inset:0;width:773px;height:601px'; document.body.append(host);
        const style = env === 'atlas' ? atlas.createAtlasStyle(palette, job.map, job.light) : radar.createAirAtlasStyle(palette, job.map === 'standard' ? 'natural' : 'palette', true, job.light);
        const map = new MapLibre({ container: host, style, center: [origin[1], origin[0]], zoom, pitch: env === 'atlas' ? 20 : 0, attributionControl: false, canvasContextAttributes: { antialias: false }, fadeDuration: 0, pixelRatio: 1.25 });
        await new Promise(resolve => map.once('idle', resolve));
        const gl = map.getCanvas().getContext('webgl2'), pixel = new Uint8Array(4), cost = window.atlasCost; let bearing = 0;
        const frame = () => { map.jumpTo({ bearing: bearing += 0.02 }); map.redraw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
        for (let i = 0; i < 40; i++) frame();
        const times = []; for (let round = 0; round < 7; round++) { const start = performance.now(); for (let i = 0; i < 60; i++) frame(); times.push((performance.now() - start) / 60); await new Promise(resolve => setTimeout(resolve, 60)); }
        cost.on = true; frame(); await new Promise(resolve => setTimeout(resolve, 100)); cost.on = false;
        const size = `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`; map.remove();
        times.sort((a, b) => a - b); return { msBest: times[0], msMedian: times[3], draws: cost.draws.at(-1), vertices: cost.vertices.at(-1), size };
      }, { env, job, zoom: Number(zoom), origin: PLACES[option('place', env === 'atlas' ? 'motorway' : 'milan')], themes: '/src/flux-themes.js' });
      rows.push({ env, tag, ...job, zoom, ...row, msBest: round(row.msBest), msMedian: round(row.msMedian), errors });
      console.log(JSON.stringify(rows.at(-1))); await context.close();
    }
    writeFileSync(path.join(out, `bench-${tag}.json`), `${JSON.stringify(rows, null, 1)}\n`);
  } else if (mode === 'layers') {
    // Atlas only: draw calls per style layer and frame while driving.
    for (const job of jobs) {
      const { context, page } = await open(job);
      await page.waitForTimeout(4000); await drive(page, { target: Number(option('speeds', '90')), script: null }); await page.waitForTimeout(6000);
      const layers = await page.evaluate(async () => {
        const gl = window.qaMap.getCanvas().getContext('webgl2'), painter = window.qaMap.painter, counts = {}, original = painter.renderLayer, draw = gl.drawElements;
        let current = 'other', frames = 0;
        painter.renderLayer = function (...args) { current = args[2].id; try { return original.apply(this, args); } finally { current = 'other'; } };
        gl.drawElements = function (...args) { counts[current] = (counts[current] ?? 0) + 1; return draw.apply(this, args); };
        const count = () => { frames += 1; }; window.qaMap.on('render', count);
        await new Promise(resolve => setTimeout(resolve, 3000));
        return Object.fromEntries(Object.entries(counts).map(([id, value]) => [id, Math.round(value / frames * 10) / 10]).sort((a, b) => b[1] - a[1]));
      });
      console.log(JSON.stringify({ tag, ...job, layers })); await context.close();
    }
  } else if (mode === 'film') {
    for (const job of jobs) {
      const { context, page, errors } = await open({ ...job, clock: true });
      await page.waitForTimeout(7000);
      const frames = path.join(out, `frames-${tag}`), total = Math.round(Number(option('seconds', 11.2)) * 30);
      rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
      await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 200);
      await drive(page, { script: 'film', at: 0 });
      for (let i = 0; i < total; i++) {
        await page.clock.runFor(i % 3 === 2 ? 34 : 33);
        await page.screenshot({ path: path.join(frames, `${String(i).padStart(4, '0')}.png`), scale: 'css' });
      }
      const name = path.join(out, `${tag}-${job.light}-${job.map}-${job.theme}`);
      const run = args => { const done = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]); if (done.status) throw new Error(String(done.stderr)); };
      run(['-framerate', '30', '-i', path.join(frames, '%04d.png'), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${name}.mp4`]);
      const every = Math.floor(total / Number(option('sheet', 12)));
      run(['-i', path.join(frames, '%04d.png'), '-vf', `select=not(mod(n\\,${every})),scale=520:-1,tile=4x3`, '-frames:v', '1', `${name}-sheet.png`]);
      if (!flag('keep')) rmSync(frames, { recursive: true, force: true });
      console.log(`${name}.mp4`, `${name}-sheet.png`, errors); await context.close();
    }
  } else {
    const rows = [], seconds = Number(option('seconds', 6));
    for (const job of jobs) for (const kmh of list('speeds', '90')) {
      const { context, page, errors } = await open(job);
      await page.waitForTimeout(5000); await drive(page, { target: Number(kmh), script: option('script', null) }); await page.waitForTimeout(1500 + Number(kmh) * 50);
      if (mode === 'pace') await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(option('throttle', 6)) });
      await page.evaluate(() => { window.atlasCost.on = true; const ticks = window.atlasTicks = []; const tick = now => { ticks.push(now); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
      // Processor time per process hardly moves when the machine is busy with something else; frame rate does.
      const system = await browser.newBrowserCDPSession();
      const used = async () => { const totals = { renderer: 0, GPU: 0 }; for (const { type, cpuTime } of (await system.send('SystemInfo.getProcessInfo')).processInfo) if (type in totals) totals[type] += cpuTime; return totals; };
      const from = await used(), startedAt = performance.now();
      await page.waitForTimeout(seconds * 1000);
      const to = await used(), elapsed = (performance.now() - startedAt) / 1000;
      const c = await page.evaluate(() => { const { frames, draws, vertices, cpu, gpu } = window.atlasCost; return { frames, draws, vertices, cpu, gpu, ticks: window.atlasTicks }; });
      const gaps = c.frames.slice(1).map((value, i) => value - c.frames[i]);
      const pageGaps = c.ticks.slice(1).map((value, i) => value - c.ticks[i]); // Everything on the page, aircraft included.
      const row = { env, tag, ...job, kmh: Number(kmh), pageCpu: round((to.renderer - from.renderer) / elapsed * 1000, 0), gpuProcessCpu: round((to.GPU - from.GPU) / elapsed * 1000, 0), pageFps: round(1000 / (pageGaps.reduce((sum, gap) => sum + gap, 0) / pageGaps.length), 1), pageGapP95: round(quantile(pageGaps, 0.95), 1), perSecond: round(c.frames.length / seconds, 1), gapMedian: round(quantile(gaps, 0.5), 1), gapP95: round(quantile(gaps, 0.95), 1), cpuMedian: round(quantile(c.cpu, 0.5)),
        gpuMedian: round(quantile(c.gpu, 0.5)), gpuP95: round(quantile(c.gpu, 0.95)), gpuFrames: c.gpu.length, draws: quantile(c.draws, 0.5), vertices: quantile(c.vertices, 0.5),
        canvas: await page.locator('.maplibregl-canvas').first().evaluate(canvas => `${canvas.width}x${canvas.height}`), markers: await page.locator('.aircraft-marker').count(), errors };
      rows.push(row); console.log(JSON.stringify(row)); await context.close();
    }
    writeFileSync(path.join(out, `${mode}-${tag}.json`), `${JSON.stringify(rows, null, 1)}\n`);
  }
} finally { await stop(); }
