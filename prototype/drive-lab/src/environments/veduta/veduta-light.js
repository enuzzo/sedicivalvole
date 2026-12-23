import { VEDUTA_PAINT } from './veduta-model.js';

const radians = Math.PI / 180;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smooth = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };

/** Approximate apparent sun for the point and the clock: azimuth from north, clockwise. Local arithmetic, no request. */
export function vedutaSolarPosition({ latitude, longitude }, at) {
  const days = at / 86400000 + 2440587.5 - 2451545;
  const anomaly = (357.528 + 0.9856003 * days) * radians;
  const ecliptic = (280.46 + 0.9856474 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * radians;
  const tilt = 23.439 * radians;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const hour = (280.46061837 + 360.98564736629 * days + longitude) * radians - ascension, phi = latitude * radians;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hour));
  const azimuth = Math.atan2(-Math.cos(declination) * Math.sin(hour), Math.sin(declination) * Math.cos(phi) - Math.cos(declination) * Math.sin(phi) * Math.cos(hour));
  return { elevation: elevation / radians, azimuth: (azimuth / radians + 360) % 360 };
}

/**
 * The light an Anime scene is painted with. By day it follows the real sun: its bearing sets the lit walls and the
 * cast shadows, a low sun turns the hour golden. Shapes need a legible angle, so the painted height stays within
 * 28-48 degrees. LIGHT chosen after dark keeps a plain afternoon; night uses one illustrative moon.
 */
export function vedutaLight(point, at, night = false) {
  const vector = (azimuth, elevation) => [Math.sin(azimuth * radians) * Math.cos(elevation * radians), Math.cos(azimuth * radians) * Math.cos(elevation * radians), Math.sin(elevation * radians)];
  if (night) return { night: true, golden: 0, direction: vector(152, 38), disc: vector(152, 6.2), reach: 0 };
  const real = vedutaSolarPosition(point, at);
  const sun = real.elevation > -1 ? real : { elevation: 44, azimuth: 236 };
  const painted = clamp(sun.elevation, 28, 48);
  return { night: false, golden: 1 - smooth(5, 15, sun.elevation), direction: vector(sun.azimuth, painted), disc: vector(sun.azimuth, Math.max(2.5, sun.elevation)),
    // Metres of shadow per metre of height.
    reach: clamp(1 / Math.tan(Math.max(5, sun.elevation) * radians), 0.95, 1.7) };
}

const hex = value => value.match(/\w\w/g).map(pair => parseInt(pair, 16) / 255);
const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const NOON = { skyTop: '#2f86d6', skyMid: '#74bdec', cloudLit: '#fffdf6', cloudMid: '#dfe8f4', cloudShade: '#a9bfdf', waterDeep: '#1c7ba6', waterLight: '#4fb8cf', shadow: '#8d97c9' };
const GOLDEN = { skyTop: '#4a78bd', skyMid: '#f0c49a', cloudLit: '#fff0d2', cloudMid: '#f6c3a2', cloudShade: '#a68cb4', waterDeep: '#2b6c99', waterLight: '#6d9fb6', shadow: '#8a7fc0' };
const NIGHT = { skyTop: '#0b1236', skyMid: '#25306a', cloudLit: '#9fb0dd', cloudMid: '#4d5b93', cloudShade: '#222b5a', waterDeep: '#0b1a3a', waterLight: '#1d3a68', shadow: '#ffffff' };

/** Display-space colours of the painted sky, water and shadow for one light. */
export function vedutaAtmosphereColors(light, medium) {
  const paint = VEDUTA_PAINT[medium] ?? VEDUTA_PAINT.Anime, linear = value => hex(value).map(channel => channel ** 2.2);
  const colors = { waterLinear: linear(paint.water), hazeLinear: linear(paint.horizon), haze: hex(paint.horizon), ground: hex(paint.ground) };
  for (const key of Object.keys(NOON)) colors[key] = light.night ? hex(NIGHT[key]) : mix(hex(NOON[key]), hex(GOLDEN[key]), light.golden);
  return colors;
}

/** Shared by the scenery layer (writer) and the terminal finish (reader); never persisted or reported. */
export function createVedutaAtmosphere() {
  return { ready: false, eye: [0, 0, 1], ray: [0, 0, 0], rayU: [0, 0, 0], rayV: [0, 0, 0], ink: [0, 0, 1], waterLevel: null, clock: 0,
    groundLevel: 0,
    light: null, clouds: null };
}
