// The band's instruments, computed once and then played like samples.
//
// Original sedicivalvole code and sound: no recording, no outside audio, nothing
// to download. Every note comes from a small physical or modal model with a
// fixed seed, so the band is the same in every car. The app bakes it in a worker
// while the intro is open (`supply.js`), the instruments the song needs first
// arriving first.
//
// An instrument is { rate, zones: [{ midi, takes: [{ left, right, loop, scale }] }] }:
// 16-bit samples, to be multiplied by `scale`. Drums keep the full rate. What is
// dark by nature is kept at half of it, which halves the memory and is inaudible.

import { BAND_INSTRUMENTS } from "./order.js";
import { hz, seeded } from "./voicing.js";

const TAU = Math.PI * 2;

/** Adds one decaying partial: a fast stage and, under it, a slow one. */
function ring(out, rate, { freq, gain, tau, slow = 0, tau2 = tau * 4, phase = 0, attack = 0.0012 }) {
  if (freq >= rate * 0.45 || gain === 0) return;
  const w = (TAU * freq) / rate;
  const turn = 2 * Math.cos(w);
  let previous = Math.sin(phase - w);
  let now = Math.sin(phase);
  let fast = gain * (1 - slow);
  let late = gain * slow;
  const fastFall = Math.exp(-1 / (tau * rate));
  const lateFall = Math.exp(-1 / (tau2 * rate));
  let rise = 1;
  const riseFall = Math.exp(-1 / (attack * rate));
  const floor = Math.abs(gain) * 2e-5;
  for (let i = 0; i < out.length; i += 1) {
    const level = fast + late;
    if (level < floor && level > -floor) break;
    out[i] += now * level * (1 - rise);
    rise *= riseFall;
    fast *= fastFall;
    late *= lateFall;
    const next = turn * now - previous;
    previous = now;
    now = next;
  }
}

function lowPass(out, rate, freq, poles = 1) {
  const a = 1 - Math.exp((-TAU * Math.min(freq, rate * 0.45)) / rate);
  for (let pole = 0; pole < poles; pole += 1) {
    let y = 0;
    for (let i = 0; i < out.length; i += 1) { y += a * (out[i] - y); out[i] = y; }
  }
  return out;
}

function highPass(out, rate, freq, poles = 1) {
  const a = 1 - Math.exp((-TAU * freq) / rate);
  for (let pole = 0; pole < poles; pole += 1) {
    let y = 0;
    for (let i = 0; i < out.length; i += 1) { y += a * (out[i] - y); out[i] -= y; }
  }
  return out;
}

/** Two-pole resonance; returns a new buffer so formants can sit in parallel. */
function resonate(input, rate, freq, width, gain) {
  const out = new Float32Array(input.length);
  const r = Math.exp((-Math.PI * width) / rate);
  const b1 = 2 * r * Math.cos((TAU * freq) / rate);
  const b2 = -r * r;
  const a0 = (1 - r * r) * gain;
  let y1 = 0;
  let y2 = 0;
  let x2 = 0;
  let x1 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x = input[i];
    const y = a0 * 0.5 * (x - x2) + b1 * y1 + b2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

const mixInto = (out, add, gain = 1) => { for (let i = 0; i < out.length && i < add.length; i += 1) out[i] += add[i] * gain; return out; };
const noise = (length, random) => { const out = new Float32Array(length); for (let i = 0; i < length; i += 1) out[i] = random() * 2 - 1; return out; };
const shaped = (out, rate, fn) => { for (let i = 0; i < out.length; i += 1) out[i] *= fn(i / rate); return out; };

function fadeEnd(out, rate, seconds) {
  const n = Math.min(out.length, Math.round(seconds * rate));
  for (let i = 0; i < n; i += 1) out[out.length - 1 - i] *= i / n;
  return out;
}

/** Loudest short-window level brought to one value, so zones and takes match. */
function level(channels, rate, target) {
  const window = Math.round(0.05 * rate);
  let best = 1e-9;
  for (let from = 0; from < channels[0].length; from += window) {
    let sum = 0;
    for (const c of channels) for (let i = from; i < Math.min(c.length, from + window); i += 1) sum += c[i] * c[i];
    best = Math.max(best, sum / (window * channels.length));
  }
  const gain = target / Math.sqrt(best);
  for (const c of channels) for (let i = 0; i < c.length; i += 1) c[i] *= gain;
}

const take = (left, right, loop = null) => ({ left, right, loop });

/* ------------------------------------------------------------------ KEYS */

/** Soft grand: stiff strings in slightly untrue pairs, felt, a wooden knock. */
function piano(midi, force, rate, seed) {
  const random = seeded(seed + midi * 31);
  const f0 = hz(midi);
  const seconds = Math.min(6, 5.2 * 2 ** ((60 - midi) / 26));
  const sides = [0, 1].map(() => new Float32Array(Math.round(seconds * rate)));
  const stiffness = 0.00032 * 2 ** ((midi - 60) / 11);
  const body = 2.3 * 2 ** ((60 - midi) / 17);
  const bright = 420 + 1300 * force + f0 * 1.05;
  const strings = [-0.55, 0.12, 0.62].map((cents) => 2 ** ((cents + (random() - 0.5) * 0.3) / 1200));
  for (let n = 1; n <= 34; n += 1) {
    const partial = n * f0 * Math.sqrt(1 + stiffness * n * n);
    if (partial > Math.min(11000, rate * 0.45)) break;
    // The hammer sits at an eighth of the string and cannot excite its nodes.
    const strike = Math.abs(Math.sin(n * Math.PI * 0.121)) / n ** 0.85;
    const gain = strike * Math.exp(-partial / bright) * (0.85 + random() * 0.3);
    const tau = body / (1 + (partial / 1500) ** 1.15);
    for (const [side, pair] of [[0, [0, 1]], [1, [1, 2]]]) {
      for (const string of pair) {
        ring(sides[side], rate, {
          freq: partial * strings[string], gain: gain * 0.5, tau, slow: 0.16, tau2: tau * 3.2, phase: random() * 0.5, attack: 0.0024 + 0.0026 * (1 - force),
        });
      }
    }
  }
  for (const side of sides) {
    const knock = lowPass(noise(Math.round(0.09 * rate), random), rate, 700, 2);
    shaped(knock, rate, (t) => Math.exp(-t / 0.014));
    const wood = new Float32Array(Math.round(0.3 * rate));
    for (const freq of [98, 173, 262, 410]) ring(wood, rate, { freq: freq * (0.98 + random() * 0.04), gain: 0.05, tau: 0.045 });
    mixInto(side, knock, 0.3 * force);
    mixInto(side, wood, 0.6 * force);
    fadeEnd(side, rate, 0.4);
  }
  level(sides, rate, 0.2);
  return take(...sides);
}

/** Electric piano: a struck tine moving past an off-centre magnetic pickup. */
function electric(midi, force, rate, seed) {
  const random = seeded(seed + midi * 17);
  const f0 = hz(midi);
  const seconds = Math.min(4.5, 4 * 2 ** ((60 - midi) / 30));
  const swing = new Float32Array(Math.round(seconds * rate));
  const tau = 1.5 * 2 ** ((60 - midi) / 20);
  ring(swing, rate, { freq: f0, gain: 0.35 + 0.75 * force, tau, slow: 0.25, tau2: tau * 2, attack: 0.0022 });
  // The tone bar, a hair sharp: a slow beating instead of a dead sine.
  ring(swing, rate, { freq: f0 * 1.0009, gain: 0.16, tau: tau * 1.4, attack: 0.01 });
  ring(swing, rate, { freq: f0 * 6.27, gain: 0.045 * force, tau: 0.16, attack: 0.0008 });
  ring(swing, rate, { freq: f0 * 17.55, gain: 0.012 * force, tau: 0.035, attack: 0.0004 });
  const out = new Float32Array(swing.length);
  const flux = (x) => 1 / (1 + ((x - 0.42) / 0.62) ** 2);
  let before = flux(0);
  for (let i = 0; i < swing.length; i += 1) {
    const now = flux(swing[i]);
    out[i] = (now - before) * (rate / f0) * 0.12;
    before = now;
  }
  const thump = lowPass(noise(Math.round(0.05 * rate), random), rate, 420, 2);
  mixInto(out, shaped(thump, rate, (t) => Math.exp(-t / 0.009)), 0.5 * force);
  lowPass(out, rate, 3400 + 1800 * force);
  highPass(out, rate, 60);
  fadeEnd(out, rate, 0.4);
  level([out], rate, 0.2);
  return take(out, out);
}

/** Nylon guitar: finger on gut, a wooden box, more air than metal. */
function nylon(midi, force, rate, seed) {
  const random = seeded(seed + midi * 13);
  const f0 = hz(midi);
  const sides = [0, 1].map(() => new Float32Array(Math.round(2.6 * rate)));
  const long = 1.1 * 2 ** ((60 - midi) / 18);
  const pluck = 0.24 + random() * 0.05;
  for (const [side, out] of sides.entries()) {
    for (let n = 1; n <= 22; n += 1) {
      const partial = n * f0 * Math.sqrt(1 + 0.00006 * n * n) * (1 + (side - 0.5) * 0.0004);
      if (partial > 7000) break;
      const box = 1 + 0.7 * Math.exp(-(((partial - 220) / 90) ** 2)) + 0.4 * Math.exp(-(((partial - 420) / 120) ** 2));
      const gain = (Math.abs(Math.sin(n * Math.PI * pluck)) / n ** 1.25) * Math.exp(-partial / (900 + 1500 * force)) * box;
      ring(out, rate, { freq: partial, gain, tau: long / (1 + 0.2 * (n - 1) + partial / 2600), slow: 0.15, phase: random() * 0.6, attack: 0.0022 });
    }
    const wood = new Float32Array(Math.round(0.2 * rate));
    for (const freq of [104, 208, 312]) ring(wood, rate, { freq, gain: 0.06, tau: 0.05 });
    mixInto(out, wood, 0.7 * force);
    const flesh = lowPass(noise(Math.round(0.03 * rate), random), rate, 1500, 2);
    mixInto(out, shaped(flesh, rate, (t) => Math.exp(-t / 0.005)), 0.16 * force);
    fadeEnd(out, rate, 0.3);
  }
  level(sides, rate, 0.2);
  return take(...sides);
}

/**
 * One low string, exactly in tune: whole-number partials, so the ear hears a
 * single instrument with the sine that carries its weight. A round electric,
 * played near the neck.
 */
function lowString(midi, rate, seed) {
  const random = seeded(seed + midi * 7);
  const f0 = hz(midi);
  const out = new Float32Array(Math.round(2.6 * rate));
  for (let n = 1; n <= 14; n += 1) {
    const gain = (Math.abs(Math.sin(n * Math.PI * 0.27)) / n ** 1.15) * Math.exp((-n * f0) / 760);
    ring(out, rate, { freq: n * f0, gain, tau: 1.3 / (1 + 0.34 * (n - 1)), slow: 0.25, phase: 0, attack: 0.004 });
  }
  const skin = lowPass(noise(Math.round(0.05 * rate), random), rate, 950, 2);
  mixInto(out, shaped(skin, rate, (t) => Math.exp(-t / 0.01)), 0.17);
  fadeEnd(out, rate, 0.4);
  level([out], rate, 0.24);
  return take(out, out);
}

/* ------------------------------------------------------------ SUSTAINED */

/** Band-limited saw by polyBLEP, one player with its own drift and vibrato. */
function bow(out, rate, freq, random, { cents, vibrato, gain }) {
  let phase = random();
  const detune = 2 ** (((random() * 2 - 1) * cents) / 1200);
  const speed = 4.6 + random() * 1.3;
  const start = random() * TAU;
  const wander = 0.13 + random() * 0.2;
  const wanderAt = random() * TAU;
  let step = 0;
  for (let i = 0; i < out.length; i += 1) {
    if (i % 32 === 0) {
      const t = i / rate;
      const bend = vibrato * Math.sin(TAU * speed * t + start) + 3 * Math.sin(TAU * wander * t + wanderAt);
      step = (freq * detune * 2 ** (bend / 1200)) / rate;
    }
    let value = 2 * phase - 1;
    if (phase < step) { const x = phase / step; value -= x + x - x * x - 1; }
    else if (phase > 1 - step) { const x = (phase - 1) / step; value -= x * x + x + x + 1; }
    out[i] += value * gain;
    phase += step;
    if (phase >= 1) phase -= 1;
  }
}

/** Closes a sustained note on itself with an equal-power crossfade. */
function looped(sides, rate, fade) {
  const n = Math.round(fade * rate);
  const end = sides[0].length;
  for (const side of sides) {
    for (let i = 0; i < n; i += 1) {
      const x = i / n;
      side[end - n + i] = side[end - n + i] * Math.cos(x * Math.PI / 2) + side[i] * Math.sin(x * Math.PI / 2);
    }
  }
  return take(sides[0], sides[1], { start: n, end });
}

function strings(midi, rate, seed) {
  const random = seeded(seed + midi * 11);
  const sides = [0, 1].map(() => {
    const raw = new Float32Array(Math.round(5 * rate));
    for (let player = 0; player < 6; player += 1) bow(raw, rate, hz(midi), random, { cents: 9, vibrato: 7, gain: 0.16 });
    lowPass(raw, rate, 2100 + hz(midi) * 1.5, 2);
    // The wood: a few broad resonances shared by the whole section.
    const wood = [[290, 90, 0.7], [480, 130, 0.5], [1150, 300, 0.4], [2500, 700, 0.25]];
    const out = Float32Array.from(raw, (x) => x * 0.55);
    for (const [freq, width, gain] of wood) mixInto(out, resonate(raw, rate, freq, width, gain));
    const rosin = lowPass(highPass(noise(raw.length, random), rate, 2200), rate, 6000);
    mixInto(out, rosin, 0.008);
    return out;
  });
  level(sides, rate, 0.2);
  return looped(sides, rate, 1.2);
}

/** A small choir on an open "oo": sung source, parallel vowel resonances. */
function choir(midi, rate, seed) {
  const random = seeded(seed + midi * 19);
  const sides = [0, 1].map(() => {
    const raw = new Float32Array(Math.round(5 * rate));
    for (let singer = 0; singer < 5; singer += 1) bow(raw, rate, hz(midi), random, { cents: 11, vibrato: 16, gain: 0.2 });
    mixInto(raw, noise(raw.length, random), 0.03);
    lowPass(raw, rate, 900);
    const out = new Float32Array(raw.length);
    for (const [freq, width, gain] of [[420, 90, 1], [820, 120, 0.7], [2550, 220, 0.5], [3300, 300, 0.25]]) {
      mixInto(out, resonate(raw, rate, freq, width, gain));
    }
    ring(out, rate, { freq: hz(midi), gain: 0.02, tau: 60, attack: 0.05 });
    return out;
  });
  level(sides, rate, 0.2);
  return looped(sides, rate, 1.2);
}

/** One wordless voice between "oh" and "ah", doubled by itself, with its breath. */
function vocal(midi, rate, seed) {
  const random = seeded(seed + midi * 23);
  const f0 = hz(midi);
  const sides = [0, 1].map(() => {
    const raw = new Float32Array(Math.round(5 * rate));
    for (let take_ = 0; take_ < 2; take_ += 1) bow(raw, rate, f0, random, { cents: 6, vibrato: 19, gain: 0.4 });
    lowPass(raw, rate, 700 + f0 * 0.6);
    const breath = lowPass(highPass(noise(raw.length, random), rate, 1200), rate, 5200);
    mixInto(raw, breath, 0.035);
    const out = new Float32Array(raw.length);
    // The first formant follows the note up, as a singer opens the mouth for it.
    const first = Math.max(560, f0 * 1.06);
    for (const [freq, width, gain] of [[first, 110, 1], [980, 130, 0.75], [2650, 200, 0.34], [3250, 260, 0.2]]) {
      mixInto(out, resonate(raw, rate, freq, width, gain));
    }
    mixInto(out, raw, 0.08);
    return out;
  });
  level(sides, rate, 0.2);
  return looped(sides, rate, 1.2);
}

/* ---------------------------------------------------------------- DRUMS */

/** A small wooden room, different on each side: sparse early taps and a tail. */
function inRoom(dry, rate, random, { seconds, amount, tone = 5200 }) {
  return [0, 1].map(() => {
    const out = new Float32Array(dry.length + Math.round(seconds * rate));
    const wet = new Float32Array(out.length);
    for (let tap = 0; tap < 90; tap += 1) {
      const at = (0.003 + random() ** 1.6 * seconds) * rate;
      const gain = (random() < 0.5 ? -1 : 1) * Math.exp((-3.2 * at) / rate / seconds);
      const from = Math.round(at);
      for (let i = 0; i < dry.length && from + i < wet.length; i += 1) wet[from + i] += dry[i] * gain;
    }
    highPass(lowPass(wet, rate, tone), rate, 180);
    mixInto(out, dry);
    mixInto(out, wet, amount);
    return fadeEnd(out, rate, 0.05);
  });
}

function kick(force, rate, seed) {
  const random = seeded(seed);
  const out = new Float32Array(Math.round(0.42 * rate));
  const tune = 47 + random() * 1.5;
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    phase += (tune + 62 * force * Math.exp(-t / 0.028) + 190 * Math.exp(-t / 0.0045)) / rate;
    const body = Math.sin(TAU * phase) * Math.exp(-t / (0.13 + 0.05 * force)) * (1 - Math.exp(-t / 0.0008));
    out[i] = Math.tanh(body * (1.3 + 0.9 * force));
  }
  const beater = lowPass(highPass(noise(Math.round(0.03 * rate), random), rate, 900), rate, 3600, 2);
  mixInto(out, shaped(beater, rate, (t) => Math.exp(-t / 0.0035)), 0.9 * force);
  fadeEnd(out, rate, 0.08);
  const sides = inRoom(out, rate, random, { seconds: 0.12, amount: 0.05, tone: 2400 });
  level(sides, rate, 0.34);
  return take(...sides);
}

function snare(force, rate, seed) {
  const random = seeded(seed);
  const out = new Float32Array(Math.round(0.42 * rate));
  const tune = 178 * (0.98 + random() * 0.04);
  let phase = 0;
  let upper = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    const bend = 1 + 0.22 * Math.exp(-t / 0.012);
    phase += (tune * bend) / rate;
    upper += (tune * 1.61 * bend) / rate;
    out[i] = (1 - Math.exp(-t / 0.0007)) * (Math.sin(TAU * phase) * Math.exp(-t / 0.085) + Math.sin(TAU * upper) * Math.exp(-t / 0.05) * 0.5);
  }
  const wires = noise(out.length, random);
  highPass(wires, rate, 900);
  lowPass(wires, rate, 2300 + 2100 * force, 2);
  // The wires rattle after the stick, not with it: that gap is what a machine lacks.
  shaped(wires, rate, (t) => (1 - 0.6 * Math.exp(-t / 0.004)) * (Math.exp(-t / (0.045 + 0.03 * force)) + 0.12 * Math.exp(-t / 0.14)));
  mixInto(out, wires, 0.78 * (0.45 + 0.55 * force));
  const stick = lowPass(highPass(noise(Math.round(0.02 * rate), random), rate, 700), rate, 3800);
  mixInto(out, shaped(stick, rate, (t) => Math.exp(-t / 0.0022)), 0.5 * force);
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i] * (1.1 + 0.5 * force)) / (1 + force * 0.3);
  fadeEnd(out, rate, 0.08);
  const sides = inRoom(out, rate, random, { seconds: 0.3, amount: 0.08, tone: 3600 });
  level(sides, rate, 0.24);
  return take(...sides);
}

/** Struck metal: a crowd of inharmonic partials over a breath of air. */
function cymbal(rate, seed, { seconds, tau, low, high, air, attack = 0.0004, partials = 26 }) {
  const random = seeded(seed);
  const sides = [0, 1].map(() => {
    const out = new Float32Array(Math.round(seconds * rate));
    for (let n = 0; n < partials; n += 1) {
      const freq = low * (high / low) ** ((n + random() * 0.9) / partials);
      ring(out, rate, { freq, gain: (0.5 + random() * 0.5) / partials * 2.4, tau: tau * (0.5 + random()) * (low / freq) ** 0.35, phase: random() * TAU, attack });
    }
    const breath = highPass(noise(out.length, random), rate, low * 1.1, 2);
    mixInto(out, shaped(breath, rate, (t) => (1 - Math.exp(-t / attack)) * Math.exp(-t / (tau * 0.7))), air);
    lowPass(out, rate, 9500);
    return fadeEnd(out, rate, Math.min(0.1, seconds * 0.3));
  });
  level(sides, rate, 0.14);
  return take(...sides);
}

function shaker(rate, seed) {
  const random = seeded(seed);
  const out = highPass(noise(Math.round(0.13 * rate), random), rate, 3600, 2);
  lowPass(out, rate, 8200);
  const peak = 0.018 + random() * 0.006;
  shaped(out, rate, (t) => (t < peak ? (t / peak) ** 2 : Math.exp(-(t - peak) / 0.022)));
  fadeEnd(out, rate, 0.03);
  level([out], rate, 0.12);
  return take(out, out);
}

function rim(rate, seed) {
  const random = seeded(seed);
  const out = new Float32Array(Math.round(0.14 * rate));
  ring(out, rate, { freq: 1680 * (0.98 + random() * 0.04), gain: 0.6, tau: 0.011, attack: 0.0003 });
  ring(out, rate, { freq: 820, gain: 0.7, tau: 0.016, attack: 0.0004 });
  ring(out, rate, { freq: 410, gain: 0.35, tau: 0.02 });
  const sides = inRoom(out, rate, random, { seconds: 0.24, amount: 0.12, tone: 3600 });
  level(sides, rate, 0.2);
  return take(...sides);
}

function tom(freq, rate, seed) {
  const random = seeded(seed);
  const out = new Float32Array(Math.round(0.5 * rate));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / rate;
    phase += (freq * (1 + 0.35 * Math.exp(-t / 0.03))) / rate;
    out[i] = Math.sin(TAU * phase) * Math.exp(-t / 0.13);
  }
  const skin = lowPass(noise(Math.round(0.05 * rate), random), rate, 1800);
  mixInto(out, shaped(skin, rate, (t) => Math.exp(-t / 0.007)), 0.5);
  fadeEnd(out, rate, 0.1);
  const sides = inRoom(out, rate, random, { seconds: 0.28, amount: 0.07 });
  level(sides, rate, 0.26);
  return take(...sides);
}

/* ----------------------------------------------------------------- BAND */

const zones = (notes, make) => notes.map((midi) => ({ midi, takes: make(midi) }));
const steps = (from, to, every) => Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, index) => from + index * every);
const kit = (count, make) => [{ midi: 60, takes: Array.from({ length: count }, (_, index) => make(index)) }];

/**
 * Half-band low pass, Blackman window: flat to 9 kHz at the full rate. Every
 * second tap of a half-band filter is zero, so only the odd ones are kept.
 */
const HALF = (() => {
  const side = Float64Array.from({ length: 14 }, (_, index) => {
    const n = 2 * index + 1;
    const x = 0.5 + n / 56;
    return (Math.sin((Math.PI * n) / 2) / (Math.PI * n)) * (0.42 - 0.5 * Math.cos(TAU * x) + 0.08 * Math.cos(2 * TAU * x));
  });
  const sum = 0.5 + 2 * side.reduce((total, tap) => total + tap, 0);
  return { centre: 0.5 / sum, side: side.map((tap) => tap / sum) };
})();

/** Every other sample, filtered. A loop is read around its own seam. */
function halved(data, loop) {
  const { centre, side } = HALF;
  const reach = 2 * side.length;
  const { length } = data;
  // The same sound with what comes before and after it, so the filter never asks.
  const wide = new Float32Array(length + 2 * reach);
  wide.set(data, reach);
  if (loop) for (let i = 0; i < reach; i += 1) wide[reach + loop.end + i] = data[loop.start + i];
  const out = new Float32Array(Math.floor(length / 2));
  for (let i = 0; i < out.length; i += 1) {
    const at = reach + 2 * i;
    let sum = wide[at] * centre;
    for (let tap = 0; tap < side.length; tap += 1) sum += (wide[at - 2 * tap - 1] + wide[at + 2 * tap + 1]) * side[tap];
    out[i] = sum;
  }
  return out;
}

const even = (loop) => loop && { start: loop.start & ~1, end: loop.end & ~1 };
function toHalfRate({ left, right, loop }) {
  const seam = even(loop);
  const l = halved(left, seam);
  return { left: l, right: right === left ? l : halved(right, seam), loop: seam && { start: seam.start / 2, end: seam.end / 2 } };
}

function to16Bits({ left, right, loop }) {
  let peak = 1e-9;
  for (const side of [left, right]) for (let i = 0; i < side.length; i += 1) peak = Math.max(peak, Math.abs(side[i]));
  const pack = (side) => { const out = new Int16Array(side.length); for (let i = 0; i < out.length; i += 1) out[i] = Math.round((side[i] / peak) * 32767); return out; };
  const l = pack(left);
  return { left: l, right: right === left ? l : pack(right), loop, scale: peak / 32767 };
}

/**
 * The zones are the notes the song really plays. `full`: keep the whole rate.
 * `direct`: nothing above 10 kHz to begin with, so compute it at half the rate.
 * The others are computed whole and halved, or their saws would fold back.
 */
const BAND = {
  kick: { full: true, make: (rate) => kit(3, (n) => kick([0.55, 0.9, 0.95][n], rate, 701 + n)) },
  snare: { full: true, make: (rate) => kit(5, (n) => snare(0.7 + n * 0.06, rate, 809 + n * 7)) },
  hat: { full: true, make: (rate) => kit(5, (n) => cymbal(rate, 1009 + n * 3, { seconds: 0.12, tau: 0.02 + n * 0.0025, low: 5200, high: 12500, air: 0.35 })) },
  round: { direct: true, make: (rate) => zones(steps(28, 44, 2), (midi) => [0, 1].map((n) => lowString(midi, rate, 419 + n * 31))) },
  // Two forces each: soft first, firm second.
  electric: { make: (rate) => zones(steps(49, 73, 4), (midi) => [electric(midi, 0.3, rate, 211), electric(midi, 0.8, rate, 211)]) },
  vocal: { make: (rate) => zones(steps(64, 79, 3), (midi) => [vocal(midi, rate, 653)]) },
  ghost: { full: true, make: (rate) => kit(4, (n) => snare(0.12 + n * 0.04, rate, 907 + n * 7)) },
  strings: { make: (rate) => zones(steps(46, 78, 4), (midi) => [strings(midi, rate, 503)]) },
  shaker: { full: true, make: (rate) => kit(4, (n) => shaker(rate, 1409 + n)) },
  open: { full: true, make: (rate) => kit(2, (n) => cymbal(rate, 1103 + n * 3, { seconds: 0.5, tau: 0.12, low: 4600, high: 12000, air: 0.3 })) },
  rim: { full: true, make: (rate) => kit(3, (n) => rim(rate, 1511 + n)) },
  nylon: { direct: true, make: (rate) => zones(steps(58, 86, 4), (midi) => [0, 1, 2].map((n) => nylon(midi, 0.35 + n * 0.15, rate, 307 + n * 41))) },
  choir: { make: (rate) => zones(steps(50, 74, 4), (midi) => [choir(midi, rate, 601)]) },
  crash: { full: true, make: (rate) => kit(2, (n) => cymbal(rate, 1301 + n * 3, { seconds: 2.8, tau: 0.8, low: 1500, high: 11000, air: 0.3, attack: 0.004, partials: 48 })) },
  ride: { full: true, make: (rate) => kit(3, (n) => cymbal(rate, 1201 + n * 3, { seconds: 1.3, tau: 0.42, low: 2700, high: 10500, air: 0.07, partials: 34 })) },
  tom: { full: true, make: (rate) => kit(3, (n) => tom([150, 112, 84][n], rate, 1601 + n)) },
  piano: { direct: true, make: (rate) => zones([73, 77], (midi) => [piano(midi, 0.35, rate, 101), piano(midi, 0.85, rate, 101)]) },
};

export const BAKE_RATE = 48000;

/** One instrument, ready to play. The rate is the band's, not the output's. */
export function bakeInstrument(name, rate = BAKE_RATE) {
  const { full, direct, make } = BAND[name];
  const half = !full && rate >= 32000;
  const made = make(half && direct ? rate / 2 : rate);
  return {
    rate: half ? rate / 2 : rate,
    zones: made.map(({ midi, takes }) => ({ midi, takes: takes.map((one) => to16Bits(half && !direct ? toHalfRate(one) : one)) })),
  };
}

const banks = new Map();

/** The whole band at once, for the renders and the tests. Shared per rate. */
export function bakeBand(rate = BAKE_RATE) {
  if (!banks.has(rate)) banks.set(rate, Object.fromEntries(BAND_INSTRUMENTS.map((name) => [name, bakeInstrument(name, rate)])));
  return banks.get(rate);
}
