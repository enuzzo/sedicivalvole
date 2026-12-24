// Development-only controlled observations. This entry is not a build input.
if (!import.meta.env.DEV || !['127.0.0.1', 'localhost'].includes(location.hostname)) throw new Error('Local development QA only');
const params = new URLSearchParams(location.search);
let active = true, moving = false, spinning = false, turn = 0.02, elapsed = 0;
// Optional ?speed=<m/s>&distance=<m> reproduce faster journeys; defaults keep the original 1.5 m/s for 40 m.
const speed = Math.max(0.1, Number(params.get('speed')) || 1.5), distance = Math.max(1, Number(params.get('distance')) || 40);
// Public map locations, not recorded personal journeys. The default is a public OpenFreeMap road sample.
const PLACES = {
  lugano: [46.006294199042, 8.958173844373498, 176.2124],
  milan: [45.4642, 9.19, 176.2124],
  duomo: [45.4668, 9.1905, 250],
  lauterbrunnen: [46.5975, 7.9079, 187],
  orcia: [43.0672, 11.6060, 120],
  lakefront: [45.9893, 8.9462, 28],
  camogli: [44.3478, 9.1556, 150],
  riva: [46.0012, 8.9508, 100],
  // On the water itself: a ferry, a bridge or a position a few hundred metres off.
  lake: [45.9870, 8.9640, 200],
  lakenorth: [45.9950, 8.9720, 20],
  bridge: [45.9240, 8.9640, 160],
};
// Optional ?at=<ISO time> paints another hour: only the wall clock moves, timers and performance.now stay real.
if (params.get('at')) { const shift = Date.parse(params.get('at')) - Date.now(), now = Date.now.bind(Date); Date.now = () => now() + shift; }
const [latitude, longitude, heading] = PLACES[params.get('place')] ?? PLACES.lugano;
const callbacks = new Map(); let sequence = 0;
const fetchOriginal = window.fetch.bind(window);
window.fetch = (input, init) => String(typeof input === 'string' ? input : input?.url).includes('send-diagnostic.php')
  ? Promise.resolve(new Response('{}', { status: 403, headers: { 'Content-Type': 'application/json' } })) : fetchOriginal(input, init);
const fixture = () => {
  const metres = Math.min(distance, elapsed * speed), bearing = (Number(params.get('heading')) || heading) * Math.PI / 180;
  return { timestamp: Date.now(), coords: {
    latitude: latitude + metres * Math.cos(bearing) / 111320,
    longitude: longitude + metres * Math.sin(bearing) / (111320 * Math.cos(latitude * Math.PI / 180)),
    heading: (Number(params.get('heading')) || heading) + (spinning ? (turn = -turn) : 0), speed: moving && elapsed * speed < distance ? speed : 0, accuracy: 4,
  } };
};
Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
  watchPosition(callback) { const id = ++sequence; callbacks.set(id, callback); callback(fixture()); return id; },
  clearWatch(id) { callbacks.delete(id); }, getCurrentPosition(callback) { callback(fixture()); },
} });
setInterval(() => { if (active) { if (moving) elapsed += 0.2; callbacks.forEach(callback => callback(fixture())); } }, 200);
localStorage.setItem('sedicivalvole.preferences.v2', JSON.stringify({ themeId: 'blue', environmentId: 'veduta', muted: true }));
// The capture and pacing tool drives the same two switches as the ribbon.
window.vedutaFixture = { move(value) { moving = value; }, follow(value) { active = value; }, spin(value) { spinning = value; } };
const ribbon = document.createElement('aside');
ribbon.setAttribute('aria-label', 'Synthetic GPS QA controls');
ribbon.style.cssText = 'position:fixed;z-index:10000;bottom:130px;left:12px;display:flex;gap:8px;align-items:center;background:#161c25;color:#fff;padding:6px 10px;font:13px sans-serif;border:1px solid #849aaa';
const caption = document.createElement('span'); caption.textContent = 'SYNTHETIC GPS · local QA'; ribbon.append(caption);
for (const [label, action] of [['Pause GPS', button => { active = !active; button.textContent = active ? 'Pause GPS' : 'Resume GPS'; }], ['Move fixture', button => { moving = !moving; button.textContent = moving ? 'Hold fixture' : 'Move fixture'; }]]) {
  const button = document.createElement('button'); button.textContent = label; button.style.cssText = 'min-height:48px;padding:6px 10px'; button.addEventListener('click', () => action(button)); ribbon.append(button);
}
if (params.get('ribbon') !== 'off') document.body.append(ribbon);
await import('../src/main.jsx');
