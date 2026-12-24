import { ROAD_SPEED_CEILING_KMH } from "./signal-model.js";

const ORIGINAL_FOV = 90;
const ORIGINAL_SPEED_UP_FOV = 150;
export const INTERSTATE7_ENTRY_PHASE_SECONDS = 2.1;
export const INTERSTATE7_LOAD_TIMEOUT_MS = 10000;

export function createInterstateLoadDeadline({
  schedule,
  cancel,
  onTimeout,
  timeoutMs = INTERSTATE7_LOAD_TIMEOUT_MS,
}) {
  let active = true;
  let timer = schedule(() => {
    if (!active) return;
    active = false;
    timer = null;
    onTimeout();
  }, timeoutMs);

  const clear = () => {
    if (!active) return false;
    active = false;
    if (timer !== null) cancel(timer);
    timer = null;
    return true;
  };

  return { clear };
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function speedToInterstate7Targets(speedKmh) {
  const normalizedSpeed = clamp(speedKmh / ROAD_SPEED_CEILING_KMH, 0, 1);
  // Interstate 7's light trails are intentionally much faster than road-scale
  // motion. A quadratic response keeps urban speeds grounded while still
  // reaching the complete original non-boosted motion at the road ceiling.
  const playbackRate = normalizedSpeed * normalizedSpeed;
  return {
    normalizedSpeed,
    playbackRate,
    speedUpTarget: playbackRate - 1,
    fovTarget: ORIGINAL_FOV + (ORIGINAL_SPEED_UP_FOV - ORIGINAL_FOV) * playbackRate,
  };
}

/** `amount` is the live UNDERWATER depth, 0..1: braking holds the road back and narrows the view as it deepens. */
export function interstate7EffectTargets(speedKmh, effect, amount = effect === "UNDERWATER" ? 1 : 0) {
  const targets = speedToInterstate7Targets(speedKmh);
  const depth = clamp(Number(amount) || 0, 0, 1);
  if (depth === 0) return targets;
  const playbackRate = targets.playbackRate * (1 - depth * 0.28);
  return {
    ...targets,
    playbackRate,
    speedUpTarget: playbackRate - 1,
    fovTarget: targets.fovTarget - depth * (4 + targets.normalizedSpeed * 8),
  };
}

/**
 * Where the original fog opens and closes, in the scene's own units. The original leaves its end 200,000 units away,
 * which is no fog, so the far road is a cloud of broken dots: a light there is thinner than a pixel, and the wider
 * the view at speed, the sooner that happens. The road now sinks into the night before it breaks up.
 */
export function interstate7Fog(playbackRate) {
  const reach = clamp(playbackRate, 0, 1) ** 0.7;
  return { near: 80 - 48 * reach, far: 460 - 335 * reach };
}

function mixRgb(from, to, amount) {
  return from.map((value, index) => value + (to[index] - value) * amount);
}

const scaleRgb = (color, gain) => color.map((value) => Math.min(1, value * gain));

/**
 * Maps a sedicivalvole body-colour theme onto the original scene's existing
 * colour channels. Geometry, bloom, distortion, camera and motion stay owned
 * by the byte-identical upstream runtime.
 *
 * The traffic ahead is the accent and a deeper step of the same hue. Mixing
 * with the theme's grey instead made a third of it muddy.
 */
export function themeToInterstate7Palette(theme) {
  const { base, mid, light, accent, secondary } = theme.palette;
  return {
    background: base,
    road: mixRgb(base, mid, 0.08),
    island: mixRgb(base, mid, 0.14),
    markings: mixRgb(base, mid, 0.72),
    leftCars: [accent, scaleRgb(accent, 0.72), accent],
    rightCars: [light, secondary, mixRgb(light, secondary, 0.42)],
    sticks: [secondary, light],
    hot: light,
  };
}

/**
 * How bright each group of lights is at this moment. Silence leaves everything
 * at one. Music takes a little back so that a kick has somewhere to rise to.
 * Braking lets the traffic ahead burn and sinks everything else.
 */
export function interstate7LightGains({ presence = 0, beat = 0, bass = 0, brake = 0 } = {}) {
  const swing = (rest, lift, drive) => 1 + presence * (lift * drive - rest);
  const kick = Math.max(beat, bass * 0.7);
  return {
    left: swing(0.26, 0.42, kick) * (1 + brake * 0.2),
    right: swing(0.24, 0.36, bass) * (1 - brake * 0.48),
    sticks: 1 - brake * 0.5,
    markings: swing(0.2, 0.6, kick) * (1 - brake * 0.4),
    heat: Math.min(0.5, presence * beat * 0.07),
  };
}

/** The traffic's colours are dealt out of step with its three lanes, or every lane would be one colour. */
export function interstate7ColorIndex(instance, count, paired) {
  const light = paired ? Math.floor(instance / 2) : instance;
  return (light + Math.floor(light / 3) * 2 + Math.floor(light / 7)) % count;
}

/**
 * One wave of light runs away along the roadside sticks with every beat.
 * `distance` is a stick's distance ahead, 0..`length`; the result adds to its gain.
 */
export function interstate7StickWave(distance, secondsSinceBeat, strength, length = 400) {
  if (!(strength > 0) || !(secondsSinceBeat >= 0) || secondsSinceBeat > 1.1) return 0;
  const offset = (distance - secondsSinceBeat * length * 1.1) / 34;
  return strength * 1.5 * Math.exp(-offset * offset);
}
