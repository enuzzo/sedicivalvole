// Hostile use of the running app: a scripted car, a scripted network, and a count of what the page keeps alive.
//
//   node qa/attack.mjs <attack>[,<attack>] [--built <dist>] [--port 5211] [--dpr 1.53] [--visual aperture]
//   node qa/attack.mjs list
//
// It starts its own credential-free server and one headless Chrome with a temporary profile, and closes both. The
// diagnostic mail, the session report and analytics are always refused. Needs PLAYWRIGHT_MODULE (and CHROME_EXECUTABLE
// when that Playwright has no browser of its own). Exit code 1 means at least one attack broke something.
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const built = option('built', ''), out = path.join(root, 'output', 'attack');
const DPR = Number(option('dpr', 1.53)), VIEWPORT = { width: 773, height: 601 };

/** Runs before the app. `warp` makes the page live that many times faster: timers, frames, clocks and GPS alike. */
function prepare({ warp, preferences, appearance, gps }) {
  if (warp !== 1) {
    const realNow = performance.now.bind(performance), offset = Date.now() - realNow();
    let real = realNow(), told = real;
    performance.now = () => told + (realNow() - real) * warp;
    Date.now = () => Math.round(offset + performance.now());
    // Deadlines shrink with the clock too, so give the page real time back before judging anything that needs the network.
    window.qaWarp = value => { told = performance.now(); real = realNow(); warp = value; };
    const timeout = window.setTimeout.bind(window), interval = window.setInterval.bind(window), frame = window.requestAnimationFrame.bind(window);
    window.setTimeout = (callback, delay = 0, ...args) => timeout(callback, delay / warp, ...args);
    window.setInterval = (callback, delay = 0, ...args) => interval(callback, delay / warp, ...args);
    window.requestAnimationFrame = callback => frame(() => callback(performance.now()));
  }
  // What the page keeps alive, by owner. Contexts are counted while they are not lost and still referenced.
  const alive = window.qaAlive = { intervals: new Set(), gl: {}, contexts: [], workers: 0, workersMade: {}, workerNames: {}, errors: [], frames: 0 };
  const setI = window.setInterval, clearI = window.clearInterval;
  window.setInterval = (...args) => { const id = setI(...args); alive.intervals.add(id); return id; };
  window.clearInterval = id => { alive.intervals.delete(id); clearI(id); };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const context = getContext.call(this, type, ...args);
    if (context && /webgl/.test(type) && !alive.contexts.some(ref => ref.deref() === context)) alive.contexts.push(new WeakRef(context));
    return context;
  };
  for (const GL of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) for (const kind of ['Texture', 'Buffer', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray']) {
    const create = GL?.prototype[`create${kind}`], remove = GL?.prototype[`delete${kind}`]; if (!create) continue;
    GL.prototype[`create${kind}`] = function (...args) { alive.gl[kind] = (alive.gl[kind] ?? 0) + 1; return create.apply(this, args); };
    GL.prototype[`delete${kind}`] = function (value) { if (value) alive.gl[kind]--; return remove.call(this, value); };
  }
  const NativeContext = window.AudioContext; alive.sound = [];
  window.AudioContext = class extends NativeContext { constructor(...args) { super(...args); alive.sound.push(this); } };
  // An ear on the output itself: loudest sample and mean level since the last question.
  const connect = AudioNode.prototype.connect;
  const ears = new WeakMap(); alive.ear = { peak: 0, power: 0, reads: 0 };
  AudioNode.prototype.connect = function (target, ...args) {
    if (target instanceof AudioDestinationNode) {
      let ear = ears.get(this.context);
      if (!ear) {
        ear = this.context.createAnalyser(); const data = new Float32Array(ear.fftSize = 32768); ears.set(this.context, ear);
        setI(() => { ear.getFloatTimeDomainData(data); let sum = 0; for (const value of data) { sum += value * value; if (Math.abs(value) > alive.ear.peak) alive.ear.peak = Math.abs(value); } alive.ear.power += sum / data.length; alive.ear.reads++; }, 400);
      }
      connect.call(this, ear);
    }
    return connect.call(this, target, ...args);
  };
  const play = HTMLMediaElement.prototype.play; alive.media = [];
  HTMLMediaElement.prototype.play = function () { if (!alive.media.some(ref => ref.deref() === this)) alive.media.push(new WeakRef(this)); return play.call(this); };
  // Iframe visuals report to the page that owns them. The frame's own timestamp tells frames apart.
  let drawnAt = null; const owner = (() => { try { return window.top.qaAlive ?? alive; } catch { return alive; } })();
  for (const GL of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const draw = GL?.prototype[name]; if (draw) GL.prototype[name] = function (...args) { const at = document.timeline.currentTime; if (at !== drawnAt && !this.isContextLost()) { drawnAt = at; owner.frames++; } return draw.apply(this, args); };
  }
  const NativeWorker = window.Worker;
  const saboteur = { dead: 'throw new Error("qa: no worker")', hung: 'setInterval(() => {}, 1000)', half: 'let n=0; const p=self.postMessage.bind(self); self.postMessage=(...a)=>{ if(n++<3) p(...a); else throw new Error("qa: died half way"); }; import(URL);' };
  window.Worker = class extends NativeWorker { constructor(url, ...rest) { const script = /bake/.test(String(url)) && saboteur[window.qaBand], args = [url, ...rest]; super(script ? URL.createObjectURL(new Blob([script.replace('URL', JSON.stringify(new URL(url, location.href).href))], { type: 'text/javascript' })) : url, ...rest); alive.workers++; this.qaName = String(args[0]).split('/').at(-1).split('?')[0]; alive.workerNames[this.qaName] = (alive.workerNames[this.qaName] ?? 0) + 1; alive.workersMade[this.qaName] = (alive.workersMade[this.qaName] ?? 0) + 1; } terminate() { if (!this.qaGone) { this.qaGone = true; alive.workers--; alive.workerNames[this.qaName]--; } super.terminate(); } };
  addEventListener('error', event => alive.errors.push(String(event.message)));
  addEventListener('unhandledrejection', event => alive.errors.push(`unhandled: ${event.reason?.message ?? event.reason}`));

  // The car. Attacks change its fields; a watcher hears it every `every` milliseconds.
  const car = window.qaCar = { latitude: 45.4642, longitude: 9.19, heading: 90, speed: 0, accuracy: 5, every: 200, on: true, fail: 0, watches: 0, firstWatchAt: null, ...gps };
  const fix = () => ({ timestamp: Date.now(), coords: { latitude: car.latitude, longitude: car.longitude, heading: car.heading, speed: car.speed, accuracy: car.accuracy, altitude: car.altitude ?? null, altitudeAccuracy: null } });
  const watchers = new Map(); let sequence = 0, last = performance.now();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition(success, failure) { const id = ++sequence; watchers.set(id, { success, failure }); car.watches++; car.firstWatchAt ??= performance.now(); return id; },
    clearWatch(id) { watchers.delete(id); }, getCurrentPosition(success) { if (car.on) success(fix()); },
  } });
  const drive = () => {
    const now = performance.now(), seconds = (now - last) / 1000; last = now;
    if (Number.isFinite(car.speed)) {
      const metres = car.speed * seconds, bearing = (car.heading ?? 0) * Math.PI / 180;
      car.latitude += metres * Math.cos(bearing) / 111320; car.longitude += metres * Math.sin(bearing) / (111320 * Math.cos(car.latitude * Math.PI / 180));
    }
    if (car.turn) car.heading = (car.heading + car.turn * seconds + 360) % 360;
    for (const { success, failure } of watchers.values()) { if (car.fail) failure?.({ code: car.fail }); else if (car.on) success(fix()); }
    window.setTimeout(drive, car.every);
  };
  drive();
  let stored = true; try { stored = Boolean(sessionStorage.getItem('qa')); void localStorage; } catch { /* An attack refuses storage. */ }
  if (!stored) {
    sessionStorage.setItem('qa', '1');
    localStorage.setItem('sedicivalvole.appearance.v1', appearance);
    for (const [key, value] of Object.entries(preferences ?? {})) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
}

// Six synthetic tracks of six silent seconds, so every dead zone outlasts what is already downloaded: the soundtrack without its provider.
const tracks = [1, 2, 3, 4, 5, 6].map(n => ({ id: String(2000 + n), name: `Track ${n}`, artist_id: 'qa', artist_name: 'Synthetic QA', album_name: 'Attack', license_ccurl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  audio: `https://prod-1.storage.jamendo.com/?trackid=${2000 + n}&format=mp32`, shareurl: `https://www.jamendo.com/track/${2000 + n}`, musicinfo: { tags: { genres: ['jazz'] } } }));
const silence = Buffer.alloc(44 + 8000 * 6, 128); silence.write('RIFF', 0); silence.writeUInt32LE(silence.length - 8, 4); silence.write('WAVEfmt ', 8); silence.writeUInt32LE(16, 16); silence.writeUInt16LE(1, 20); silence.writeUInt16LE(1, 22);
silence.writeUInt32LE(8000, 24); silence.writeUInt32LE(8000, 28); silence.writeUInt16LE(1, 32); silence.writeUInt16LE(8, 34); silence.write('data', 36); silence.writeUInt32LE(silence.length - 44, 40);
/** `network.up = false` cuts every request while the browser still believes it is online, as in a valley without signal. */
async function soundtrack(page, network = { up: true }) {
  await page.route('**/api/soundtrack-catalog.php?*', route => route.fulfill({ json: { schema: 'sedicivalvole.soundtrack-catalog-api.v1', generatedAt: new Date().toISOString(), tracks } }));
  await page.route('**/api/soundtrack-audio.php?*', route => route.fulfill({ contentType: 'audio/wav', body: silence }));
  await page.route('**/audio/illobo/catalog.json', route => route.fulfill({ json: { schema: 'sedicivalvole.illobo-public-catalog.v1', tracks: [] } }));
  await page.route('**/*', route => network.up ? route.fallback() : route.abort('internetdisconnected'));
  return network;
}
/** What left the loudspeakers over `ms`: peak (1 clips) and mean level in dB. */
const heard = async (page, ms) => { await page.evaluate(() => { const e = window.qaAlive.ear; if (e) e.peak = e.power = e.reads = 0; }); await page.waitForTimeout(ms); return page.evaluate(() => { const e = window.qaAlive.ear; return e?.reads ? { peak: Math.round(e.peak * 1000) / 1000, level: Math.round(100 * Math.log10(e.power / e.reads + 1e-12)) / 10 } : null; }); };
const playing = async page => { const at = () => page.evaluate(() => window.qaAlive.media.map(ref => ref.deref()).filter(item => item && !item.paused).map(item => item.currentTime)); const before = await at(); await page.waitForTimeout(700); const after = await at(); return after.some((time, i) => time !== before[i]); };

const REFUSED = ['**/api/send-diagnostic.php', '**/api/session-report.php', '**://*.googletagmanager.com/**', '**://*.google-analytics.com/**'];
let browser, server, base;

async function open({ warp = 1, preferences, appearance = 'dark', gps, before, reduced = false, viewport = VIEWPORT, dpr = DPR } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: appearance === 'auto' ? 'light' : appearance, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await context.newPage(); page.setDefaultTimeout(60000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  for (const pattern of REFUSED) await page.route(pattern, route => route.abort());
  await page.addInitScript(prepare, { warp, preferences, appearance, gps });
  await before?.(page, context);
  await page.goto(base); await page.locator('.cockpit-start').waitFor();
  const cdp = await context.newCDPSession(page); await cdp.send('Performance.enable');
  return { context, page, errors, cdp };
}
/** music: 'Soundtrack', 'Play the Road' or 'Mute' as the intro names them; visual: its name in the picker. */
async function launch(page, { music = 'Mute', visual = 'Aperture', engine = false } = {}) {
  if (engine) await page.locator('.cockpit button, .launch-cockpit button', { hasText: /engine/i }).first().click();
  else {
    await page.locator('.cockpit-sources button', { hasText: new RegExp(music, 'i') }).first().click();
    await page.getByRole('button', { name: 'Choose visual' }).click();
    await page.locator('.cockpit-picker-options button', { hasText: new RegExp(visual, 'i') }).first().click();
  }
  await page.locator('.cockpit-start').click();
  await page.locator('.app.phase-running').waitFor();
}
const car = (page, change) => page.evaluate(value => Object.assign(window.qaCar, value), change);
const VISUALS = ['Aperture', 'Vertigo', 'Meridian', 'Atlas', 'Air Atlas', 'Veduta', 'Drivey', 'PRTCL', 'Gradient', 'Basalt'];
/** Through the real library, by keyboard: no waiting for pointer stability on a busy machine. */
async function choose(page, visual) {
  await page.keyboard.press('Tab'); await page.locator('.environment-control').press('Enter');
  await page.locator('.visual-gallery .score-entry').filter({ has: page.locator('strong', { hasText: new RegExp(`^${visual}$`, 'i') }) }).press('Enter');
  await page.keyboard.press('Escape');
}
const shot = async (page, name) => { mkdirSync(out, { recursive: true }); await page.screenshot({ path: path.join(out, `${name}.png`) }); };
/** Frames in which some live WebGL context really drew, over a window of real milliseconds. */
const drawnWithin = async ms => { const start = window.qaAlive.frames; await new Promise(done => { const until = Date.now() + ms, wait = () => Date.now() > until ? done() : requestAnimationFrame(wait); wait(); }); return window.qaAlive.frames - start; };
/** `back`: the browser gives the context back after 400 ms, as after a driver reset; otherwise it never does. */
const loseContexts = back => { let lost = 0; for (const owner of [window, ...[...document.querySelectorAll('iframe')].map(frame => frame.contentWindow)]) for (const ref of owner?.qaAlive?.contexts ?? []) { const gl = ref.deref(); if (gl && !gl.isContextLost() && gl.canvas?.isConnected) { const loss = gl.getExtension('WEBGL_lose_context'); loss?.loseContext(); lost++; if (back) setTimeout(() => { try { loss.restoreContext(); } catch { /* The page did not ask for it back. */ } }, 400); } } return lost; };
const speedShown = page => page.evaluate(() => Number(document.querySelector('main.app')?.dataset.moving === 'true'));
async function until(read, wanted, timeout = 10000) {
  const start = Date.now(); let value;
  while (Date.now() - start < timeout) { value = await read(); if (wanted(value)) return { value, ms: Date.now() - start }; await new Promise(done => setTimeout(done, 100)); }
  return { value, ms: null };
}
async function counts({ page, cdp }) {
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics'), metric = name => metrics.find(item => item.name === name)?.value ?? null;
  const own = await page.evaluate(() => { const a = window.qaAlive; return { media: a.media.filter(ref => ref.deref()).length, intervals: a.intervals.size, workers: a.workers, workerNames: { ...a.workerNames }, contexts: a.contexts.filter(ref => ref.deref() && !ref.deref().isContextLost()).length, gl: { ...a.gl } }; });
  return { heapMB: Math.round(metric('JSHeapUsedSize') / 1e5) / 10, audioNodes: metric('AudioHandlers'), nodes: metric('Nodes'), listeners: metric('JSEventListeners'), ...own };
}

async function contextLost(back) {
  const { page, context, errors } = await open({ gps: { speed: 20 } }), rows = {};
  await launch(page, { visual: 'Aperture' });
  for (const visual of (option('visual', '') || VISUALS.join(',')).split(',')) {
    await choose(page, visual); await page.waitForTimeout(2500);
    const lost = await page.evaluate(loseContexts, back); await page.waitForTimeout(1500);
    const { ms } = await until(() => page.evaluate(drawnWithin, 700), value => value > 3, 14000);
    rows[visual] = lost ? ms : 'no context'; if (lost && ms === null) rows[visual] = `dead: ${await page.locator('.field-failure').innerText({ timeout: 500 }).catch(() => 'black')}`;
  }
  await context.close();
  return { broken: Object.values(rows).some(value => /dead/.test(value)), backAfterMs: rows, errors: [...new Set(errors)] };
}

const ATTACKS = {
  /** START on a network that accepts requests and never answers: the car must still be followed. */
  async 'start-on-dead-network'() {
    const { page, context } = await open({ gps: { speed: 20 }, before: page => page.route(/jamendo|soundtrack-catalog|\/media\//i, () => {}) });
    await page.locator('.cockpit-start').click(); await page.locator('.app.phase-running').waitFor();
    const { ms } = await until(() => page.evaluate(() => window.qaCar.watches), value => value > 0, 15000);
    await context.close();
    return { broken: ms === null || ms > 1500, gpsAskedAfterMs: ms };
  },
  /** An audio device that never opens: resume() stays pending. */
  async 'start-without-audio-device'() {
    const { page, context } = await open({ gps: { speed: 20 }, before: page => page.addInitScript(() => { AudioContext.prototype.resume = () => new Promise(() => {}); }) });
    await launch(page, { music: 'Play the Road' });
    const { ms } = await until(() => page.evaluate(() => window.qaCar.watches), value => value > 0, 12000);
    const moving = ms === null ? 0 : (await until(() => speedShown(page), Boolean, 5000)).value;
    await context.close();
    return { broken: ms === null || !moving, gpsAskedAfterMs: ms, moving };
  },
  /** Readings no car should send, on every visual: nothing may throw and the view must still draw afterwards. */
  async 'gps-nonsense'() {
    const { page, context, errors } = await open({ gps: { speed: 20 } }), failed = [];
    await launch(page, { visual: 'Veduta' });
    const bad = [{ speed: NaN }, { speed: -40 }, { speed: Infinity }, { speed: 1e9 }, { speed: null }, { speed: '12' }, { accuracy: NaN }, { accuracy: -1 }, { accuracy: 9999.99 }, { accuracy: null }, { heading: NaN }, { heading: null }, { heading: -720 }, { heading: 1e12 },
      { latitude: NaN, longitude: NaN }, { latitude: 91, longitude: 181 }, { latitude: 0, longitude: 0 }, { latitude: 89.99, longitude: 0 }, { latitude: -16.5, longitude: 179.9999, heading: 90, speed: 60 }, { altitude: 1e9 }, { fail: 1 }, { fail: 2 }, { fail: 3 }, { on: false }];
    const good = { latitude: 45.4642, longitude: 9.19, heading: 90, speed: 20, accuracy: 5, altitude: null, fail: 0, on: true };
    for (const visual of ['Veduta', 'Atlas', 'Aperture', 'Meridian', 'PRTCL', 'Basalt', 'Air Atlas']) {
      await choose(page, visual);
      for (const change of bad) {
        const before = errors.length; await car(page, change); await page.waitForTimeout(450);
        if (errors.length > before || await page.locator('.field-failure').count()) failed.push({ visual, change: JSON.stringify(change, (key, value) => typeof value === 'number' && !Number.isFinite(value) ? String(value) : value), error: errors.at(-1) });
        await car(page, good); await page.waitForTimeout(250);
      }
    }
    const { ms } = await until(() => speedShown(page), Boolean, 8000);
    await context.close();
    return { broken: Boolean(failed.length) || ms === null, failed, movingAgainMs: ms };
  },
  /** The driver takes the graphics away: every visual must come back by itself. */
  'context-lost': () => contextLost(true),
  /** The same, but the browser never gives the context back (evicted, or a driver it no longer trusts). */
  'context-gone': () => contextLost(false),
  /** Eight minutes without signal, while the browser still says it is online; then the signal returns. Nobody touches anything. */
  async 'long-dead-zone'() {
    const network = { up: true }, minute = 60000 / 12, rows = {};
    for (const visual of (option('visual', '') || 'Veduta,Atlas').split(',')) {
      network.up = true;
      const { page, context, errors } = await open({ warp: 12, gps: { speed: 22, latitude: 46.0037, longitude: 8.9511, heading: 20 }, before: page => soundtrack(page, network) });
      await launch(page, { music: 'Soundtrack', visual }); await page.waitForTimeout(5000);
      const checks = []; page.on('requestfinished', request => { if (/connection-check/.test(request.url())) checks.push('answered'); }); page.on('requestfailed', request => { if (/connection-check/.test(request.url())) checks.push('unanswered'); });
      await page.evaluate(() => addEventListener('sedicivalvole:connection-returned', () => { window.qaReturned = (window.qaReturned ?? 0) + 1; }));
      const before = await playing(page); network.up = false; await page.waitForTimeout(8 * minute); await shot(page, `dead-zone-${visual}`);
      const during = await page.evaluate(() => document.querySelector('.veduta-status, .field-failure')?.innerText ?? '');
      network.up = true; await page.evaluate(() => window.qaWarp(1));
      const [music, map] = await Promise.all([until(() => playing(page), Boolean, 60000), until(() => page.evaluate(() => document.querySelector('.veduta-status, .field-failure')?.innerText ?? ''), text => !text, 60000)]); await page.waitForTimeout(3000);
      await shot(page, `dead-zone-back-${visual}`); rows[visual] = { musicBefore: before, checks: checks.length, returned: await page.evaluate(() => window.qaReturned ?? 0), transport: await page.locator('.persistent-transport').innerText({ timeout: 500 }).catch(() => ''), during, musicBackMs: music.ms, mapBackMs: map.ms, map: map.value, errors: [...new Set(errors)] }; await context.close();
    }
    return { broken: Object.values(rows).some(row => row.musicBackMs === null || row.mapBackMs === null || row.errors.length), ...rows };
  },
  /** A phone call or another app takes the sound away; nobody touches the screen. A pause asked for must stay a pause. */
  async 'audio-taken-away'() {
    const rows = {}, state = page => page.evaluate(() => window.qaAlive.sound.map(item => item.state).join());
    for (const [name, choice] of [['road', { music: 'Play the Road' }], ['soundtrack', { music: 'Soundtrack' }], ['engine', { engine: true }]]) {
      const { page, context, errors } = await open({ gps: { speed: 20 }, before: page => soundtrack(page) });
      await launch(page, choice); await until(() => state(page), value => value.includes('running'), 15000);
      await page.evaluate(() => Promise.all(window.qaAlive.sound.filter(item => item.state === 'running').map(item => item.suspend())));
      const { ms, value } = await until(() => state(page), text => text.includes('running'), 14000);
      rows[name] = { backMs: ms, state: value, errors: [...new Set(errors)] };
      if (name === 'road') {
        const transport = page.locator('.persistent-transport button', { hasText: /pause/i }).or(page.locator('.persistent-transport button[aria-label*="ause" i]')).first();
        await page.keyboard.press('Tab'); rows.pausePressed = await transport.press('Enter', { timeout: 4000 }).then(() => true, () => false); await page.waitForTimeout(6000); rows.pauseHeld = !(await state(page)).includes('running');
        for (const mode of ['engine', 'music']) { await page.keyboard.press('Tab'); await page.locator('.mode-selector button', { hasText: new RegExp(mode, 'i') }).press('Enter'); await page.waitForTimeout(1200); }
        rows.afterModes = { state: await state(page), label: await page.evaluate(() => /PAUSED/.test(document.body.innerText)) }; await shot(page, 'paused-then-modes');
      }
      await context.close();
    }
    return { broken: ['road', 'soundtrack', 'engine'].some(name => rows[name].backMs === null || rows[name].errors.length) || !rows.pauseHeld || (rows.afterModes.label && rows.afterModes.state.includes('running')), ...rows };
  },
  /** Everything the page saves, damaged in every way a crash, an old version or a full disk can leave it. */
  async 'saved-nonsense'() {
    const keys = ['preferences.v2', 'preferences.v1', 'veduta.v1', 'appearance.v1', 'diagnostics.v1', 'diagnostic-clock.v1', 'session-report.v1', 'session-report-recipient.v1', 'remote-pair.v1', 'cache-meta.v1'].map(key => `sedicivalvole.${key}`);
    const inside = value => JSON.stringify(Object.fromEntries(['themeId', 'environmentId', 'genreId', 'driveySettings', 'prtclSettings', 'atlasMapAppearance', 'musicMode', 'soundtrackSelection', 'lastLaunchVisualId', 'launchSoundtrackMode', 'manualEffects', 'vehicleEffectsEnabled', 'muted', 'engineMuted', 'style', 'vehicle', 'color', 'night', 'dot', 'size', 'mode', 'automatic', 'activeMs', 'wallStartedAt', 'startedAt', 'pendingDeliveryId'].map(key => [key, value])));
    const values = { cut: '{"themeId":"re', empty: '', nil: 'null', number: '4', text: '"x"', list: '[[],{}]', proto: '{"__proto__":{"muted":true},"constructor":1}', 'fields null': inside(null), 'fields list': inside([1]), 'fields object': inside({ toString: 1, kind: {}, id: [] }), 'fields text': inside('constructor'), 'fields number': inside(-1e308), huge: JSON.stringify({ themeId: 'x'.repeat(2e5) }) };
    const failed = [], cases = [...Object.entries(values), ['storage refused', null], ['storage full', undefined]], one = async ([name, value]) => {
      const { page, context, errors } = await open({ gps: { speed: 15 }, preferences: typeof value === 'string' ? Object.fromEntries(keys.map(key => [key, value])) : undefined,
        before: page => page.addInitScript(kind => { if (kind === 'text') return; const no = () => { throw new DOMException('no', kind === 'object' ? 'SecurityError' : 'QuotaExceededError'); }; if (kind === 'object') Object.defineProperty(window, 'localStorage', { get: no }); else Storage.prototype.setItem = no; }, typeof value === 'string' ? 'text' : value === null ? 'object' : 'undefined') }).catch(error => ({ errors: [`never opened: ${error.message.slice(0, 160)}`] }));
      if (page) { let step = 'start'; try { await page.locator('.cockpit-start').click(); await page.locator('.app.phase-running').waitFor(); for (const visual of ['Veduta', 'Drivey', 'PRTCL', 'Atlas']) { step = visual; await choose(page, visual); await page.waitForTimeout(500); if (await page.locator('.field-failure').count()) errors.push(`${visual} failed`); } } catch (error) { errors.push(`${step}: ${error.message.slice(0, 160)}`); } await context.close(); }
      if (errors.length) failed.push({ name, errors: [...new Set(errors)] });
    };
    await Promise.all([0, 1, 2].map(async () => { for (let next = cases.shift(); next; next = cases.shift()) await one(next); }));
    return { broken: failed.length > 0, failed };
  },
  /** A panel opened in a tunnel: its code cannot be fetched. The drive must go on, and the panel must work later. */
  async 'panel-on-dead-network'() {
    const { page, context, errors } = await open({ gps: { speed: 20 } }); let down = true;
    await page.route(/stats-panel|session-report-panel/, route => down ? route.abort('internetdisconnected') : route.fallback());
    await launch(page, { visual: 'Aperture' }); await page.waitForTimeout(800);
    await page.keyboard.press('Tab'); await page.locator('.environment-control').press('Enter'); await page.getByRole('button', { name: /stats/i }).first().press('Enter');
    await page.waitForTimeout(2000); await shot(page, 'panel-offline');
    const appAlive = await page.evaluate(() => Boolean(document.querySelector('main.app')));
    let worksLater = false; down = false;
    if (appAlive) { await page.getByRole('button', { name: 'Try again' }).press('Enter', { timeout: 3000 }).catch(() => {}); worksLater = await page.locator('.stats-headlines').waitFor({ timeout: 6000 }).then(() => true, () => false); }
    await context.close();
    return { broken: !appAlive || !worksLater, appAlive, worksLater, errors: [...new Set(errors)] };
  },
  /** The band is baked by a worker while the Intro is open: START at once, a slow worker, a dead one, mute meanwhile. */
  async 'road-music'() {
    const rows = {}, failed = [], run = async (name, { before, wait = 0, after }) => {
      const { page, context, errors } = await open({ gps: { speed: 22 }, before, preferences: { 'sedicivalvole.preferences.v2': { genreId: 'fracture', musicMode: 'play-road' } } });
      try {
        if (wait) await page.waitForTimeout(wait);
        await launch(page, { music: 'Play the Road' }); const at = Date.now();
        const row = rows[name] = { first: await heard(page, 4000), ...await after?.(page) }; row.later = await heard(page, 6000); row.playing = await page.evaluate(() => document.querySelector('.footer-stack')?.innerText.replace(/\s+/g, ' ').slice(0, 140) ?? null); row.baked = await page.evaluate(() => Object.entries(window.qaAlive.workersMade).filter(([name]) => /bake/.test(name)).reduce((sum, [, n]) => sum + n, 0)); if (row.baked > (name === 'worker dead' ? 2 : 1)) failed.push([name, `the band was baked ${row.baked} times`]); row.seconds = Math.round((Date.now() - at) / 1000);
        const own = errors.filter(message => !/^qa:/.test(message)); if (own.length) failed.push([name, ...new Set(own)]);
        if (!(row.later?.level > -60)) failed.push([name, 'silent']); if (Math.max(row.first?.peak ?? 0, row.later?.peak ?? 0) > 1) failed.push([name, 'clips']);
      } finally { await context.close(); }
    };
    const jobs = [
      () => run('start at once', {}),
      ...['dead', 'half', 'hung'].map(kind => () => run(`worker ${kind}`, { before: page => page.addInitScript(value => { window.qaBand = value; }, kind) })),
      () => run('muted during the hand-over', { after: async page => { const mute = async () => { await page.keyboard.press('Tab'); await page.locator('.stop-button').press('Enter'); await page.waitForTimeout(900); }; await mute(); const muted = await heard(page, 3000); if (muted?.level > -70) failed.push(['mute', muted]); await mute(); return { muted }; } }),
      () => run('full band, fast road', { wait: 16000, after: async page => { await car(page, { speed: 36 }); return { fast: await heard(page, 14000) }; } }),
    ], lane = async () => { while (jobs.length) await jobs.shift()(); };
    await Promise.all([lane(), lane()]);
    return { broken: failed.length > 0, failed, rows };
  },
  /** Every score of the library in turn at 110 km/h, then one finger too fast: sound all along, the band baked once. */
  async 'score-switching'() {
    const { page, context, errors } = await open({ gps: { speed: 30.6 }, preferences: { 'sedicivalvole.preferences.v2': { genreId: 'fracture', musicMode: 'play-road' } } }), rows = {}, failed = [];
    await launch(page, { music: 'Play the Road' }); await page.waitForTimeout(6000);
    await page.keyboard.press('Tab'); await page.locator('.score-control').press('Enter');
    const entries = page.locator('.play-road-library .score-entry'), names = (await entries.locator('.score-entry-title').allInnerTexts()).map(text => text.replace(/[^a-z]/gi, ''));
    const control = () => page.locator('.score-control .control-value strong').textContent();
    await shot(page, 'score-switching');
    for (const index of [...names.keys(), ...[...names.keys()].reverse()]) {
      const name = names[index], row = { arriving: null }; rows[`${Object.keys(rows).length + 1} ${name}`] = row;
      await entries.nth(index).press('Enter'); row.arriving = await heard(page, 5000); row.settled = await heard(page, 3000); row.shown = await control();
      if (!(row.arriving?.level > -50) || !(row.settled?.level > -50)) failed.push([name, 'silent']); if (row.arriving?.peak > 1 || row.settled?.peak > 1) failed.push([name, 'clips']); if (!row.shown.toLowerCase().startsWith(name.toLowerCase())) failed.push([name, row.shown]);
    }
    for (let i = 0; i < 24; i++) { await entries.nth(i * 3 % names.length).press('Enter'); await page.waitForTimeout(i % 4 ? 60 : 400); }
    const wanted = names[23 * 3 % names.length], last = await until(control, text => text.toLowerCase() === wanted.toLowerCase(), 12000), after = await heard(page, 4000);
    if (last.ms === null) failed.push(['too fast', wanted, last.value]); if (!(after?.level > -50)) failed.push(['too fast', 'silent']);
    const baked = await page.evaluate(() => Object.entries(window.qaAlive.workersMade).filter(([name]) => /bake/.test(name)).reduce((sum, [, n]) => sum + n, 0)); if (baked > 1) failed.push(['baked', baked]);
    await context.close();
    return { broken: failed.length > 0 || errors.length > 0, failed, names, rows, last: last.value, after, baked, errors: [...new Set(errors)] };
  },
  /** Veduta squeezed, rotated, moved to another display, restyled too fast and thrown across the map. */
  async 'veduta-abuse'() {
    const { page, context, errors, cdp } = await open({ gps: { speed: 20, latitude: 46.0037, longitude: 8.9511, heading: 20 } }), failed = [];
    await launch(page, { visual: 'Veduta' }); await page.waitForTimeout(6000);
    const size = (width, height, deviceScaleFactor) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
    const check = async name => { const drawn = await page.evaluate(drawnWithin, 700), shape = await page.evaluate(() => { const canvas = document.querySelector('.maplibregl-canvas'), box = canvas?.getBoundingClientRect(); return canvas && { ratio: Math.round(canvas.width / box.width * 100) / 100, fills: Math.abs(box.width - innerWidth) < 2 && Math.abs(box.height - innerHeight) < 2, tall: Math.abs(canvas.width / canvas.height - box.width / box.height) < 0.05 }; });
      if (drawn < 3 || !shape?.fills || !shape?.tall || await page.locator('.field-failure').count()) failed.push({ name, drawn, shape }); await shot(page, `veduta-${name}`); };
    for (const [w, h, d] of [[320, 480, 1], [844, 390, 3], [390, 844, 3], [240, 240, 1], [1920, 1200, 2]]) { await size(w, h, d); await page.waitForTimeout(900); await check(`${w}x${h}@${d}`); }
    for (let i = 0; i < 24; i++) { await size(400 + i * 23 % 400, 380 + i * 41 % 300, 1 + i % 3); await page.waitForTimeout(40); } await size(773, 601, 1.53); await page.waitForTimeout(1200); await check('after-shaking');
    for (let i = 0; i < 30; i++) { await page.evaluate(() => { const button = [...document.querySelectorAll('button')].find(item => /style/i.test(item.getAttribute('aria-label') ?? '')); button?.click(); return Boolean(button); }); await page.waitForTimeout(i % 5 ? 30 : 700); }
    await page.waitForTimeout(4000); await check('after-restyling');
    for (const [latitude, longitude] of [[-33.86, 151.21], [64.15, -21.94], [27.98, 86.92], [0, -30], [46.0037, 8.9511]]) { await car(page, { latitude, longitude }); await page.waitForTimeout(2500); await check(`jump-${latitude}`); }
    await car(page, { latitude: 46.4, longitude: 8.95 }); await page.waitForTimeout(2500); const status = await until(() => page.evaluate(() => document.querySelector('.veduta-status')?.innerText ?? ''), text => !text, 15000);
    await context.close();
    return { broken: failed.length > 0 || errors.length > 0, failed, status: status.value, errors: [...new Set(errors)] };
  },
  /** Night falls and lifts over a parked Veduta: the still picture must follow without a move of the car. */
  async 'veduta-nightfall'() {
    const session = await open({ appearance: 'auto', gps: { speed: 0, latitude: 45.9893, longitude: 8.9462, heading: 28 } }), { page, context, errors } = session, light = [];
    await page.emulateMedia({ colorScheme: 'light' }); await launch(page, { visual: 'Veduta' }); await page.waitForTimeout(9000);
    const brightness = async name => { const png = (await page.screenshot({ clip: { x: 0, y: 200, width: 700, height: 300 } })).toString('base64'); await shot(page, `nightfall-${name}`);
      return page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const c = document.createElement('canvas'); c.width = 70; c.height = 30; const g = c.getContext('2d'); g.drawImage(image, 0, 0, 70, 30); const d = g.getImageData(0, 0, 70, 30).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]; return Math.round(sum / 6300); }, png); };
    for (const scheme of ['light', 'dark', 'light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(6000); light.push(await brightness(`${light.length}-${scheme}`)); }
    await context.close();
    return { broken: errors.length > 0 || light[1] > light[0] * 0.7 || light[2] < light[1] * 1.4 || Math.abs(light[3] - light[1]) > 6, light, errors: [...new Set(errors)] };
  },
  /** Every visual on a processor `--throttle` (6) times slower: frames, long tasks, garbage and React commits a second. */
  async pace() {
    const rows = {}, seconds = Number(option('seconds', 8));
    const session = await open({ gps: { speed: 25, turn: 2, latitude: 46.0037, longitude: 8.9511, heading: 20 }, before: page => page.addInitScript(() => {
      window.qaCommits = 0; window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE() {}, onCommitFiberRoot() { window.qaCommits++; }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {} };
    }) }), { page, context, errors, cdp } = session;
    await launch(page, { visual: 'Aperture', music: option('music', 'Mute') });
    for (const visual of (option('visual', '') || VISUALS.join(',')).split(',')) {
      await choose(page, visual); await page.waitForTimeout(6000); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(option('throttle', 6)) }); await page.waitForTimeout(1500);
      rows[visual] = await page.evaluate(async ms => {
        const long = [], gaps = [], watch = new PerformanceObserver(list => list.getEntries().forEach(entry => long.push(entry.duration))); watch.observe({ entryTypes: ['longtask'] });
        const start = performance.now(), commits = window.qaCommits, drawn = window.qaAlive.frames; let last = start, heap = performance.memory.usedJSHeapSize, garbage = 0;
        await new Promise(done => { const tick = () => { const now = performance.now(), used = performance.memory.usedJSHeapSize; gaps.push(now - last); last = now; if (used > heap) garbage += used - heap; heap = used; if (now - start < ms) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
        watch.disconnect(); gaps.sort((a, b) => a - b); const time = (last - start) / 1000, round = value => Math.round(value * 10) / 10;
        return { fps: round(gaps.length / time), glFps: round((window.qaAlive.frames - drawn) / time), median: round(gaps[gaps.length >> 1]), p95: round(gaps[Math.floor(gaps.length * 0.95)]), max: round(gaps.at(-1)), longTasks: long.length, longest: Math.round(Math.max(0, ...long)), garbageMBs: round(garbage / 1048576 / time), commits: round((window.qaCommits - commits) / time) };
      }, seconds * 1000);
      if (option('allocations', '')) {
        await cdp.send('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); await page.waitForTimeout(4000);
        const { profile } = await cdp.send('HeapProfiler.stopSampling'), own = {}; const walk = node => { const f = node.callFrame, key = `${f.functionName || '?'} ${f.url.split('/').at(-1).split('?')[0]}:${f.lineNumber + 1}`; own[key] = (own[key] ?? 0) + node.selfSize; node.children.forEach(walk); }; walk(profile.head);
        rows[visual].allocatesMBs = Object.entries(own).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([key, bytes]) => `${Math.round(bytes / 4 / 1048576 * 100) / 100} ${key}`);
      }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); console.log(visual, JSON.stringify(rows[visual]));
    }
    await context.close();
    return { broken: errors.length > 0, rows, errors: [...new Set(errors)] };
  },
  /** Each visual visited four times, always resting on the same one: what every visit leaves behind. */
  async 'visit-leaks'() {
    const wanted = (option('visual', '') || VISUALS.slice(1).join(',')).split(','), rows = {}, visits = 4;
    const session = await open({ gps: { speed: 20, latitude: 46.0037, longitude: 8.9511, heading: 20 } }), { page, context, errors } = session;
    const rest = async () => { await choose(page, 'Aperture'); await page.waitForTimeout(1800); return counts(session); };
    await launch(page, { visual: 'Aperture' });
    for (const visual of wanted) {
      await choose(page, visual); await page.waitForTimeout(3500); const first = await rest(); let last;
      for (let i = 0; i < visits; i++) { await choose(page, visual); await page.waitForTimeout(3000); last = await rest(); }
      rows[visual] = Object.fromEntries(['heapMB', 'audioNodes', 'nodes', 'listeners', 'intervals', 'workers', 'contexts'].map(key => [key, Math.round((last[key] - first[key]) / visits * 100) / 100])); rows[visual].alive = Object.entries(last.workerNames).filter(([, count]) => count).map(String).join(' ');
    }
    await context.close();
    return { broken: errors.length > 0 || Object.values(rows).some(row => row.workers > 0 || row.contexts > 0 || row.intervals > 0 || row.listeners >= 1), perVisit: rows, errors: [...new Set(errors)] };
  },
  /** One simulated hour: curves, stops, lost fixes, a tab hidden and shown. What the page keeps alive must stop growing. */
  async soak() {
    const visuals = (option('visual', '') || 'Veduta').split(','), minutes = Number(option('minutes', 60)), step = 10, WARP = 12;
    const session = await open({ warp: WARP, gps: { speed: 20, latitude: 46.0037, longitude: 8.9511, heading: 20 }, before: page => page.addInitScript(() => { let hidden = false; window.qaHide = value => { hidden = value; document.dispatchEvent(new Event('visibilitychange')); }; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); }) });
    const { page, context, errors } = session; await soundtrack(page);
    await launch(page, { music: option('music', 'Play the Road'), visual: visuals[0] }); await page.waitForTimeout(8000);
    const rest = async () => { await choose(page, visuals[0]); await car(page, { speed: 0, turn: 0 }); await page.waitForTimeout(3000); return counts(session); };
    const samples = [{ minute: 0, ...await rest() }], pause = simulated => page.waitForTimeout(simulated * 1000 / WARP);
    for (let minute = step; minute <= minutes; minute += step) {
      for (let i = 0; i < step; i++) {
        if (visuals.length > 1) await choose(page, visuals[i % visuals.length]);
        await car(page, { speed: [8, 14, 22, 33, 0][i % 5], turn: [2, -3, 0, 1, 0][i % 5], on: true }); await pause(35);
        if (i % 5 === 3) { await car(page, { on: false }); await pause(10); await car(page, { on: true }); }
        if (i % 5 === 4) { await page.evaluate(() => window.qaHide(true)); await pause(10); await page.evaluate(() => window.qaHide(false)); }
        await pause(15);
      }
      samples.push({ minute, ...await rest() }); console.log(JSON.stringify(samples.at(-1)));
    }
    await shot(page, `soak-${visuals.join('-')}`); await car(page, { speed: 22 }); await page.waitForTimeout(1500); const drawn = await page.evaluate(drawnWithin, 700);
    await context.close();
    const middle = samples[Math.ceil(samples.length / 2)] ?? samples[0], last = samples.at(-1), grows = key => last[key] > middle[key] * 1.15 + 3;
    return { broken: errors.length > 0 || drawn < 3 || ['heapMB', 'audioNodes', 'nodes', 'listeners', 'intervals', 'workers', 'contexts'].some(grows), drawn, growing: ['heapMB', 'audioNodes', 'nodes', 'listeners', 'intervals', 'workers', 'contexts'].filter(grows), samples, errors: [...new Set(errors)] };
  },
  /** Impatient passenger: visual, music, engine, appearance and palette switched faster than they can load. */
  async 'impatient-switching'() {
    const session = await open({ gps: { speed: 25 } }), { page, context, errors } = session;
    await launch(page, { music: 'Play the Road', visual: 'Aperture' });
    const round = async wait => { for (const visual of VISUALS) { await choose(page, visual); await page.waitForTimeout(wait); } };
    await round(900); await choose(page, 'Aperture'); await page.waitForTimeout(2500); const before = await counts(session);
    for (let i = 0; i < Number(option('rounds', 3)); i++) {
      await round(60);
      for (const mode of ['engine', 'music']) { await page.keyboard.press('Tab'); await page.locator('.mode-selector button', { hasText: new RegExp(mode, 'i') }).press('Enter'); await page.waitForTimeout(80); }
    }
    await choose(page, 'Aperture'); await page.waitForTimeout(4000); const after = await counts(session), drawn = await page.evaluate(drawnWithin, 700);
    await context.close();
    return { broken: errors.length > 0 || drawn < 3 || after.contexts > before.contexts + 1 || after.intervals > before.intervals + 2, drawn, before, after, errors: [...new Set(errors)] };
  },
};

const wanted = (process.argv[2] ?? 'list').split(',');
if (wanted[0] === 'list') { console.log(Object.keys(ATTACKS).join('\n')); process.exit(0); }
process.env.SEDICIVALVOLE_NO_LOCAL_ENV = '1'; process.chdir(root);
const { createServer, preview } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'), { chromium } = playwright.default ?? playwright;
const port = Number(option('port', 5211));
server = built ? await preview({ root, configFile: false, logLevel: 'error', build: { outDir: path.resolve(built) }, preview: { host: '127.0.0.1', port, strictPort: false } })
  : await createServer({ root, configFile: path.join(root, 'vite.config.mjs'), logLevel: 'error', cacheDir: path.join(root, `node_modules/.vite-attack-${port}`), server: { host: '127.0.0.1', port, strictPort: false, hmr: false, watch: null } });
let broke = false;
const stop = async () => { try { await browser?.close(); } finally { await server.close(); } };
process.once('SIGINT', () => stop().finally(() => process.exit(130)));
process.once('SIGTERM', () => stop().finally(() => process.exit(143)));
try {
  if (!built) await server.listen();
  base = server.resolvedUrls.local[0]; mkdirSync(out, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--use-mock-keychain', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] });
  const queue = [...wanted], run = async () => { for (let name = queue.shift(); name; name = queue.shift()) {
    if (!ATTACKS[name]) throw new Error(`Unknown attack: ${name}`);
    let result; try { result = await ATTACKS[name](); } catch (error) { result = { broken: true, error: error.message.split('\n').slice(0, 3).join(' ') }; }
    broke ||= result.broken; console.log(`${result.broken ? 'BROKEN' : 'held  '} ${name} ${JSON.stringify({ ...result, broken: undefined })}`);
  } };
  await Promise.all(Array.from({ length: Number(option('jobs', 3)) }, run));
} finally { await stop(); }
process.exit(broke ? 1 : 0);
