// Page half of qa/flux-drive.mjs. It mounts one project-owned field (Aperture or
// Meridian) on a clock the tool owns, so the same second of the same drive can be
// drawn from two source trees and compared picture for picture.
//
// It never reaches a build. Imports are absolute: they resolve in the tree served.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { getFluxTheme } from '/src/flux-themes.js';
import { speedToAperturePressure } from '/src/signal-model.js';

const query = new URLSearchParams(location.search);
const env = query.get('env') ?? 'aperture';
const reduced = query.get('reduced') === '1';
const silent = query.get('music') === '0';
const Field = env === 'meridian'
  ? (await import('/src/environments/meridian/meridian-field.jsx')).MeridianField
  : (await import('/src/flux-field.jsx')).FluxField;

const BEAT_SECONDS = 0.5;
let input = { speed: 0, turn: 0, brake: 0, theme: query.get('theme') ?? 'red' };
let clock = 0;
let renderer = '';
let error = '';
// A synthetic four-on-the-floor: what live-signal.js reports for a plain kick.
const live = () => {
  if (silent) return { level: 0, presence: 0, bass: 0, beat: 0, beatCount: 0, brake: input.brake };
  const seconds = clock / 1000, since = seconds % BEAT_SECONDS;
  return { level: 0.35 + 0.35 * Math.exp(-since / 0.18), presence: 1, bass: 0.62 * Math.exp(-since / 0.16),
    beat: Math.exp(-since / 0.17), beatCount: 1 + Math.floor(seconds / BEAT_SECONDS), brake: input.brake };
};
const motion = () => ({ frame: 'gps-heading', generation: 1, turnRate: input.turn, ageMs: 80, quality: 1 });
const noop = () => {};
const onRenderer = (value) => { renderer = value; };
const onError = (value) => { error = String(value?.message ?? value); };

const root = createRoot(document.getElementById('root'));
const mount = () => flushSync(() => root.render(
  <Field getMotionSample={motion} getLiveSignal={live} speed={input.speed} pressure={speedToAperturePressure(input.speed)}
    theme={getFluxTheme(input.theme)} reducedMotion={reduced} brake={input.brake} effect={input.brake >= 0.4 ? 'UNDERWATER' : null}
    onRenderer={onRenderer} onFrame={noop} onRuntimeError={onError} />));
mount();

const canvas = () => document.querySelector('canvas');
window.fluxDrive = {
  /** Draw one frame `milliseconds` later, with the given road inputs. */
  step(milliseconds, next) {
    if (next) { input = { ...input, ...next }; mount(); }
    clock += milliseconds;
    window.fluxClock.advance(milliseconds);
    return error;
  },
  /** Hold the inputs for `seconds` at 60 frames a second. */
  hold(seconds, next) {
    for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) this.step(1000 / 60, frame ? null : next);
    return error;
  },
  picture(type = 'image/jpeg', quality = 0.95) { return canvas().toDataURL(type, quality); },
  /** Pixels straight after a draw, for numbers instead of impressions. */
  pixels() {
    const source = canvas(), gl = source.getContext('webgl2'), data = new Uint8Array(source.width * source.height * 4);
    gl.readPixels(0, 0, source.width, source.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return { data, width: source.width, height: source.height };
  },
  state: () => ({ renderer, error, width: canvas().width, height: canvas().height, clock }),
};
window.fluxReady = true;
