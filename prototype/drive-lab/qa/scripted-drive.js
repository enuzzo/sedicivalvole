// One scripted drive and one synthetic beat, as pure functions of time, so every revision sees the same road and music.

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (from, to, value) => { const x = clamp((value - from) / (to - from)); return x * x * (3 - 2 * x); };

/** 120 BPM in the shape of createPulseFollower's output. */
export function musicAt(seconds, brake = 0, silent = false) {
  if (silent) return { level: 0, presence: 0, bass: 0, beat: 0, beatCount: 0, brake };
  const since = seconds % 0.5, beat = Math.exp(-since / 0.17);
  return { level: 0.42 + beat * 0.2, presence: 1, bass: 0.12 + 0.5 * Math.exp(-since / 0.2), beat, beatCount: 1 + Math.floor(seconds / 0.5), brake };
}

const motion = (turnRate) => ({ generation: 1, frame: "gps-heading", ageMs: 100, quality: 1, turnRate });

/**
 * `tour` (10 s): standstill, 130 km/h by 4.5 s, a bend, a hard brake from 7.6 s, release at 9.2 s.
 * `hold`: one speed, with optional turnRate, brake and silence.
 */
export function driveAt(name, seconds, { speed = 0, turnRate = 0, brake = 0, silent = false } = {}) {
  if (name !== "tour") return { speed, motion: motion(turnRate), live: musicAt(seconds, brake, silent) };
  const km = 130 * smooth(1, 4.5, seconds) * (1 - smooth(7.6, 9.3, seconds));
  const turn = 24 * smooth(4.6, 5.4, seconds) * (1 - smooth(6.6, 7.4, seconds));
  const pressed = smooth(7.6, 7.75, seconds) * (1 - smooth(9.15, 9.3, seconds));
  return { speed: km, motion: motion(turn), live: musicAt(seconds, pressed) };
}
