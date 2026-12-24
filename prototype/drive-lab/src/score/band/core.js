// The band: performs a written song on the baked instruments: FRACTURE or NIGHTCAST.
//
// Original sedicivalvole code, with no AudioContext and no DOM, so the same code
// runs in the AudioWorklet and in the Node renders. The rules it keeps:
//
// - speed selects a GEAR: a tempo, a groove, a density. Gears change only at the
//   start of a phrase, after a written turn that announces them;
// - above 66 km/h the song has a form, and the road conducts it: pulling away
//   heads for the pre-chorus, arriving lands on the chorus, easing off turns to
//   a falling page; a held speed plays the song through;
// - everything reads one chord, one clock and one bar; voices are led;
// - braking changes the sound, never the composition;
// - the arpeggio's density and the filter follow the speed between the gears.
//
// Instruments may arrive while the music plays: a player whose instrument is
// not there yet rests. Audio is rendered in short runs between steps, with no
// allocation per sample.

import { LookaheadLimiter, RampedParam, TempoDelay } from "../dsp/effects.js";
import { Noise, OnePoleHighPass, OnePoleLowPass, StateVariableFilter, TAU } from "../dsp/primitives.js";
import { BrakeFilter } from "../dsp/brake-filter.js";
import { createFractureParkAmbience } from "../park-ambience.js";
import { SynthVoice } from "../dsp/synth-voice.js";
import { bassNote, bassRoot, hz, leadVoices, PAD, seeded, STEPS } from "./voicing.js";

const RUN = 32;
const LEVELS = { X: 1, x: 0.74, o: 0.42, ".": 0 };
const CLIMB_DWELL = 0.35;
const FALL_DWELL = 1.4;
const FALL_MARGIN_KMH = 6;
const TENURE_BARS = 2;
const RISER_REST_SECONDS = 30;
const LANDING_SECONDS = 12;
/** Pages and arrivals kept for the tests and the renders; a drive lasts hours. */
const HISTORY = 64;
/** Parked this long, every tail is gone: the band stops costing anything. */
const SLEEP_SECONDS = 8;
const AUDITION_SECONDS = 2.4;

const mod = (n, m) => ((n % m) + m) % m;
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));

/** One sounding sample: cubic interpolation, a soft gate, its own low pass. */
class Voice {
  constructor() { this.on = false; this.born = 0; }

  start(take, { ratio, gain, pan, delay = 0, attack, release, hold, soft, rate, born }) {
    this.left = take.left; this.right = take.right; this.loop = take.loop;
    this.at = 0; this.step = ratio;
    const scaled = gain * (take.scale ?? 1) * Math.SQRT2;
    this.gainLeft = scaled * Math.cos((pan + 1) * Math.PI / 4);
    this.gainRight = scaled * Math.sin((pan + 1) * Math.PI / 4);
    this.wait = Math.round(delay);
    this.level = attack > 0 ? 0 : 1;
    this.rise = attack > 0 ? 1 - Math.exp(-3 / (attack * rate)) : 1;
    this.fall = Math.exp(-3 / (release * rate));
    this.remaining = hold > 0 ? Math.round(hold) : -1;
    this.releasing = false;
    this.colour = soft >= 1 ? 1 : 1 - Math.exp((-TAU * (500 + 15000 * soft * soft)) / rate);
    this.lowLeft = 0; this.lowRight = 0;
    this.on = true; this.born = born;
  }

  release() { this.releasing = true; }

  render(busLeft, busRight, frames) {
    const { left, right, loop, colour } = this;
    const last = loop ? loop.end : left.length - 3;
    for (let i = 0; i < frames; i += 1) {
      if (this.wait > 0) { this.wait -= 1; continue; }
      if (this.remaining > 0) { this.remaining -= 1; if (this.remaining === 0) this.releasing = true; }
      if (this.releasing) {
        this.level *= this.fall;
        if (this.level < 2e-4) { this.on = false; return; }
      } else this.level += (1 - this.level) * this.rise;
      let k = this.at | 0;
      const x = this.at - k;
      let k0 = k > 0 ? k - 1 : 0; let k2 = k + 1; let k3 = k + 2;
      if (loop) {
        if (k2 >= last) k2 += loop.start - last;
        if (k3 >= last) k3 += loop.start - last;
      }
      const c0 = -0.5 * x + x * x - 0.5 * x * x * x;
      const c1 = 1 - 2.5 * x * x + 1.5 * x * x * x;
      const c2 = 0.5 * x + 2 * x * x - 1.5 * x * x * x;
      const c3 = -0.5 * x * x + 0.5 * x * x * x;
      const l = left[k0] * c0 + left[k] * c1 + left[k2] * c2 + left[k3] * c3;
      const r = right[k0] * c0 + right[k] * c1 + right[k2] * c2 + right[k3] * c3;
      this.lowLeft += colour * (l - this.lowLeft);
      this.lowRight += colour * (r - this.lowRight);
      busLeft[i] += this.lowLeft * this.level * this.gainLeft;
      busRight[i] += this.lowRight * this.level * this.gainRight;
      this.at += this.step;
      if (this.at >= last) {
        if (!loop) { this.on = false; return; }
        this.at += loop.start - last;
      }
    }
  }
}

/** A player: one instrument, a few voices, a different take every time. */
class Player {
  constructor(bank, count, rate, random, settings) {
    this.bank = bank; this.rate = rate; this.random = random; this.settings = settings;
    this.voices = Array.from({ length: count }, () => new Voice());
    this.stamp = 0; this.lastTake = -1;
    this.options = {};
  }

  play(midi, velocity, { hold = 0, delay = 0, pan = this.settings.pan ?? 0, attack = this.settings.attack ?? 0, soft } = {}) {
    let zone = this.bank.zones[0];
    if (!zone) return null;
    for (const candidate of this.bank.zones) if (Math.abs(candidate.midi - midi) < Math.abs(zone.midi - midi)) zone = candidate;
    let index = 0;
    if (zone.takes.length > 1) {
      if (this.settings.layers) index = velocity > 0.62 ? 1 : 0;
      else { // round robin without an immediate repeat
        index = Math.floor(this.random() * (zone.takes.length - 1));
        if (index >= this.lastTake) index += 1;
        index = Math.min(zone.takes.length - 1, index);
        this.lastTake = index;
      }
    }
    let voice = this.voices[0];
    for (const candidate of this.voices) {
      if (!candidate.on) { voice = candidate; break; }
      if (candidate.born < voice.born) voice = candidate;
    }
    this.stamp += 1;
    const o = this.options;
    o.ratio = (this.settings.fixed ? 1 : 2 ** ((midi - zone.midi) / 12)) * (this.bank.rate / this.rate);
    o.gain = this.settings.gain * velocity ** 1.2;
    o.pan = pan; o.delay = delay; o.attack = attack;
    o.release = this.settings.release ?? 0.12; o.hold = hold;
    o.soft = soft ?? (this.settings.soft ?? 1) * (0.55 + 0.45 * velocity);
    o.rate = this.rate; o.born = this.stamp;
    voice.start(zone.takes[index], o);
    voice.midi = midi;
    return voice;
  }

  release() { for (const voice of this.voices) if (voice.on) voice.release(); }

  render(left, right, frames) { for (const voice of this.voices) if (voice.on) voice.render(left, right, frames); }
}

/** Stereo two-pole low pass (state variable, zero-delay), set per run. */
class Glass {
  constructor(rate) { this.rate = rate; this.s = new Float64Array(4); this.set(8000, 0.7); }

  set(freq, q) {
    this.g = Math.tan((Math.PI * Math.min(freq, this.rate * 0.42)) / this.rate);
    this.k = 1 / q;
    this.a = 1 / (1 + this.g * (this.g + this.k));
  }

  tick(side, x) {
    const s = this.s; const n = side * 2;
    const v3 = x - s[n + 1];
    const v1 = this.a * (s[n] + this.g * v3);
    const v2 = s[n + 1] + this.g * v1;
    s[n] = 2 * v1 - s[n]; s[n + 1] = 2 * v2 - s[n + 1];
    return v2;
  }
}

/**
 * Plate reverb after Dattorro's published topology (J. Audio Eng. Soc., 1997):
 * four input diffusers, then two cross-fed tanks with a slowly moving delay.
 * Written from the paper's figure for this score.
 */
class Plate {
  constructor(rate) {
    const n = (length) => Math.max(2, Math.round((length * rate) / 29761));
    const line = (length) => ({ data: new Float32Array(n(length) + 24), size: n(length), at: 0 });
    this.pre = line(900);
    this.diffuse = [[142, 0.75], [107, 0.75], [379, 0.625], [277, 0.625]].map(([length, gain]) => ({ ...line(length), gain }));
    this.tank = [[672, 4453, 1800, 3720], [908, 4217, 2656, 3163]].map(([a, b, c, d]) => ({ a: line(a), b: line(b), c: line(c), d: line(d), low: 0 }));
    const taps = (list) => list.map(([t, l, at]) => [t, l, n(Math.abs(at)), Math.sign(at)]);
    this.tapsLeft = taps([[1, "b", 266], [1, "b", 2974], [1, "c", -1913], [1, "d", 1996], [0, "b", -1990], [0, "c", -187], [0, "d", -1066]]);
    this.tapsRight = taps([[0, "b", 353], [0, "b", 3627], [0, "c", -1228], [0, "d", 2673], [1, "b", -2111], [1, "c", -335], [1, "d", -121]]);
    this.decay = 0.62; this.damp = 0.35; this.phase = 0; this.turn = 0.7 / rate; this.input = 0; this.out = new Float64Array(2);
  }

  static read(l, back) { let i = l.at - back; if (i < 0) i += l.data.length; return l.data[i]; }

  static write(l, x) { l.data[l.at] = x; l.at += 1; if (l.at >= l.data.length) l.at = 0; }

  static pass(l, x, gain, back = l.size) {
    const held = Plate.read(l, back);
    const fed = x - gain * held;
    Plate.write(l, fed);
    return held + gain * fed;
  }

  tick(x) {
    this.input += 0.55 * (x - this.input);
    let y = Plate.read(this.pre, this.pre.size);
    Plate.write(this.pre, this.input);
    for (const stage of this.diffuse) y = Plate.pass(stage, y, stage.gain);
    this.phase += this.turn; if (this.phase >= 1) this.phase -= 1;
    const [one, two] = this.tank;
    const crossOne = Plate.read(two.d, two.d.size) * this.decay;
    const crossTwo = Plate.read(one.d, one.d.size) * this.decay;
    this.half(one, y + crossOne, Math.round(10 * Math.sin(TAU * this.phase)));
    this.half(two, y + crossTwo, Math.round(10 * Math.cos(TAU * this.phase)));
    let left = 0; let right = 0;
    for (const [t, l, back, sign] of this.tapsLeft) left += sign * Plate.read(this.tank[t][l], back);
    for (const [t, l, back, sign] of this.tapsRight) right += sign * Plate.read(this.tank[t][l], back);
    this.out[0] = left * 0.5; this.out[1] = right * 0.5;
    return this.out;
  }

  half(side, x, wobble) {
    let y = Plate.pass(side.a, x, -0.7, side.a.size + wobble);
    const long = Plate.read(side.b, side.b.size);
    Plate.write(side.b, y);
    side.low += (1 - this.damp) * (long - side.low);
    y = Plate.pass(side.c, side.low * this.decay, 0.5);
    Plate.write(side.d, y);
  }
}

/**
 * The singing voice: a warm mono synth. It slides into a new note while the last
 * one still sounds, opens a little with each attack, and only finds its vibrato
 * once a note is held, the way a player does.
 */
class Singer {
  constructor(rate) {
    this.rate = rate; this.p = [0, 0.4, 0.2]; this.freq = 440; this.to = 440; this.level = 0; this.gate = 0; this.left = 0; this.wait = 0;
    this.glide = 1; this.age = 0; this.force = 0.7; this.bloom = 0; this.clock = 0; this.bend = 1; this.queue = null; this.filter = new Glass(rate); this.out = new Float64Array(2);
  }

  play(midi, velocity, { hold, delay = 0 }) { this.queue = { midi, velocity, hold }; this.wait = Math.round(delay); }

  release() { this.gate = 0; this.queue = null; }

  begin({ midi, velocity, hold }) {
    this.to = hz(midi);
    // It lands on the pitch. Only the sigh at the end of the hook, one step down
    // into a long note, is allowed to slide.
    const step = Math.log2(this.to / this.freq) * 12;
    this.glide = this.level > 0.05 && step < 0 && step > -3.5 ? 0.0006 : 0.02;
    this.gate = 1; this.left = Math.round(hold); this.force = velocity; this.bloom = 1; this.age = 0; this.queue = null;
  }

  tick() {
    if (this.queue) { if (this.wait <= 0) this.begin(this.queue); else this.wait -= 1; }
    if (this.gate) { this.left -= 1; if (this.left <= 0) this.gate = 0; }
    this.level += (this.gate * this.force - this.level) * (this.gate ? 0.00055 : 0.0002);
    if (this.level < 1e-4) { this.out[0] = 0; this.out[1] = 0; return this.out; }
    this.age += 1; this.clock += 1; this.bloom *= 0.99994;
    this.freq += (this.to - this.freq) * this.glide;
    if (this.clock % 32 === 0) {
      const held = clamp((this.age / this.rate - 0.28) / 0.5);
      this.bend = 2 ** ((held * 13 * Math.sin((TAU * 5.1 * this.clock) / this.rate) + 3 * Math.sin((TAU * 0.31 * this.clock) / this.rate)) / 1200);
      this.filter.set(260 + this.freq * 1.15 + 700 * this.level * this.force + 180 * held, 0.7);
    }
    const base = (this.freq * this.bend) / this.rate;
    let l = 0; let r = 0;
    for (let i = 0; i < 2; i += 1) {
      const step = base * (i ? 1.0032 : 0.9974);
      let ph = this.p[i] + step; if (ph >= 1) ph -= 1; this.p[i] = ph;
      let v = 2 * ph - 1;
      if (ph < step) { const x = ph / step; v -= x + x - x * x - 1; } else if (ph > 1 - step) { const x = (ph - 1) / step; v -= x * x + x + x + 1; }
      l += v * (i ? 0.2 : 0.36); r += v * (i ? 0.36 : 0.2);
    }
    // A sine an octave below gives the voice a chest.
    let deep = this.p[2] + base * 0.5; if (deep >= 1) deep -= 1; this.p[2] = deep;
    const chest = Math.sin(TAU * deep) * 0.16;
    this.out[0] = Math.tanh(this.filter.tick(0, l + chest) * 1.4) * this.level;
    this.out[1] = Math.tanh(this.filter.tick(1, r + chest) * 1.4) * this.level;
    return this.out;
  }
}

const MIX = {
  drums: 0.95, sub: 0.35, string: 0.42, keys: 0.7, lead: 0.66, singer: 0.3, pluck: 0.6, strings: 0.6, choir: 0.62,
  room: 0.44, echo: 0.34, near: 0.62, wind: 0.3, master: 0.74,
};
export const BAND_PARTS = ["drums", "bass", "keys", "lead", "pluck", "strings", "choir"];

/** Voices the interface can play on demand: a drum, or one note of the chord. */
export const BAND_VOICES = ["kick", "snare", "ghost", "hat", "ride", "bass", "electric", "vocal", "singer", "nylon", "strings", "choir"];

/**
 * `bank` is what `bakeBand` returns, or any part of it: the rest may follow
 * through `load`. `piece` is the song. `startKmh` is the speed of a car already
 * moving when the song begins: it starts in that gear instead of climbing to it.
 */
export function createBandCore({ sampleRate, piece, bank = {}, solo = null, seed = 20261223, onNote = null, startKmh = 0 }) {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new TypeError("[band core] a real sample rate is required");
  const rate = sampleRate;
  const { gears } = piece;
  const mix = { ...MIX, ...piece.mix };
  const instruments = {};
  const instrument = (name) => { instruments[name] ??= { rate, zones: [], ...bank[name] }; return instruments[name]; };
  const random = seeded(seed);
  // The bass player's own hand, so changing the bass never changes the song.
  const bassHand = seeded(seed + 5);
  const player = (name, count, settings, hand = random) => new Player(instrument(name), count, rate, hand, settings);

  const drums = {
    kick: player("kick", 3, { gain: 1, fixed: true, release: 0.03 }),
    snare: player("snare", 3, { gain: 0.72, fixed: true, release: 0.05 }),
    ghost: player("ghost", 4, { gain: 0.55, fixed: true, pan: -0.12, release: 0.05 }),
    hat: player("hat", 3, { gain: 0.46, soft: 0.8, fixed: true, pan: 0.28, release: 0.02 }),
    open: player("open", 2, { gain: 0.5, fixed: true, pan: 0.28, release: 0.04 }),
    clap: player("rim", 2, { gain: 0.5, fixed: true, pan: 0.2, release: 0.05 }),
    shaker: player("shaker", 3, { gain: 0.5, fixed: true, pan: -0.42, release: 0.03 }),
    ride: player("ride", 4, { gain: 0.36, fixed: true, pan: 0.4, release: 0.2 }),
    crash: player("crash", 2, { gain: 0.5, fixed: true, pan: -0.2, release: 0.5 }),
    tom: player("tom", 3, { gain: 0.8, fixed: true, release: 0.1 }),
  };
  const drumList = Object.values(drums);
  const comp = player("electric", 10, { gain: 0.42, layers: true, release: 0.4, soft: 0.5 });
  // The tune comes from across the room: soft, dark and mostly reflections.
  const leads = {
    vocal: player("vocal", 4, { gain: 0.8, attack: 0.11, release: 0.5, soft: 0.8 }),
    piano: player("piano", 8, { gain: 0.8, layers: true, release: 0.9, soft: 0.42 }),
    strings: player("strings", 4, { gain: 0.62, attack: 0.16, release: 0.5, soft: 0.8 }),
  };
  const leadList = Object.values(leads);
  const arp = player("nylon", 10, { gain: 0.5, release: 0.25, soft: 0.5 });
  const strings = player("strings", 8, { gain: 0.5, attack: 0.9, release: 1.1 });
  const choir = player("choir", 8, { gain: 0.5, attack: 1.1, release: 1.3 });
  const string = player("round", 3, { gain: 1, release: 0.09, soft: 1 }, bassHand);
  const singer = new Singer(rate);
  const air = new Noise(0x51de); const wind = [new StateVariableFilter(), new StateVariableFilter()];
  let rising = 0; let riseStep = 0; let riseLevel = 0;
  // The bass is one string and one sine at the same pitch. The string leaves its
  // fundamental to the sine: two of them would beat.
  const sub = new SynthVoice(rate); const { subPatch } = piece;
  const stringThin = new OnePoleHighPass(); stringThin.setFrequency(95, rate);

  const park = createFractureParkAmbience({ sampleRate, ...piece.park });
  const delay = new TempoDelay(rate);
  const plate = new Plate(rate);
  const padGlass = new Glass(rate);
  const limiter = new LookaheadLimiter(rate, 0.64);
  const under = new BrakeFilter(rate);
  const veil = [new OnePoleLowPass(), new OnePoleLowPass()];
  const thin = [new OnePoleHighPass(), new OnePoleHighPass(), new OnePoleHighPass(), new OnePoleHighPass()];
  thin[0].setFrequency(190, rate); thin[1].setFrequency(190, rate);
  thin[2].setFrequency(120, rate); thin[3].setFrequency(120, rate);

  const bus = {};
  for (const name of ["drums", "keys", "lead", "pluck", "pads", "string"]) bus[name] = [new Float32Array(RUN), new Float32Array(RUN)];
  const music = new RampedParam(0);
  const beat = new RampedParam(1);
  const low = new RampedParam(1);
  let duck = 0; let duckTo = 0;
  const duckFall = Math.exp(-1 / (0.13 * rate));

  let speed = 0; let last = 0; let push = 0; let steady = 0; let seconds = 0;
  let gear = 0; let wanted = 0; let above = 0; let below = 0;
  let turning = null;
  let bpm = gears[1].bpm; let bpmFrom = bpm; let bpmTo = bpm; let glideFrom = 0;
  let untilStep = 0; let step = STEPS - 1; let played = 0;
  let bar = -1; let phrase = 0; let barsInGear = 0; let pagesInGear = 0;
  let section = 0; const recent = [];
  let scene = piece.scenes[gears[0].groove][0];
  let chord = null; let root = bassRoot(piece.key); let nextRoot = root;
  let riserAt = -Infinity; let landedAt = -Infinity; let turns = 0;
  let open = 0; let limited = 0; let frames_ = 0; let bassOff = -1;
  let parkedFor = 0; let playing = 0; // seconds: at rest, and left of an audition
  let pressed = 0; let braking = false; let underGain = 1; let veilLift = 1;
  const padNotes = Int32Array.from([60, 63, 67, 70]);
  const padWanted = new Int32Array(PAD);
  const padVoices = new Array(PAD).fill(null);
  const choirVoices = new Array(PAD).fill(null);
  const arpNotes = new Int32Array(8);
  let arpAt = 0;
  const log = []; const heard = [];
  const keep = (list, entry) => { list.push(entry); if (list.length > HISTORY) list.shift(); };

  const chordOf = (name) => { const found = piece.chords[name]; if (!found) throw new Error(`[band core] no chord ${name}`); return found; };
  const rootOf = (name) => bassRoot(piece.key + chordOf(name).root);
  const barsPerChord = () => (formed() ? gears[gear].pace[scene.role] : gears[gear].barsPerChord) ?? 1;
  const phraseBars = () => piece.sections[section].chords.length * barsPerChord();
  const nameAt = (atBar) => piece.sections[section].chords[Math.floor(atBar / barsPerChord())];
  const grooveName = () => (formed() && gears[gear].grooves[scene.role]) || gears[gear].groove;
  /** The low gears turn their own pages; the others play the written form. */
  const formed = (at = gear) => Boolean(gears[at].form);
  const sixteenth = () => (15 * rate) / bpm;
  /** A player's hand: a few milliseconds early or late, never on a grid. */
  const human = (spreadMs, lateMs = 0) => Math.max(0, ((random() + random() - 1) * spreadMs + lateMs + spreadMs) * 0.001 * rate);

  function gearFor(kmh, current) {
    let next = current;
    while (next < gears.length - 1 && kmh >= gears[next + 1].enter) next += 1;
    while (next > 0 && kmh < gears[next].enter - (next === 1 ? 0 : FALL_MARGIN_KMH)) next -= 1;
    return next;
  }

  /** The road picks the page: rising harmony on the way up, falling on the way down. */
  function nextSection() {
    const mood = push > 0.22 ? "rise" : push < -0.22 ? "fall" : "hold";
    // Home base: after two other pages at a steady speed the refrain returns.
    const refrain = piece.sections.findIndex((candidate) => candidate.refrain);
    if (mood === "hold" && !recent.slice(-2).includes(refrain)) { recent.push(refrain); if (recent.length > 3) recent.shift(); return refrain; }
    const options = [];
    for (let i = 0; i < piece.sections.length; i += 1) {
      if (recent.includes(i)) continue;
      const own = piece.sections[i].mood;
      const fit = own === mood ? 3 : own === "hold" || (mood === "hold" && own === "rise") ? 1 : 0;
      for (let n = 0; n < fit; n += 1) options.push(i);
    }
    const chosen = options.length ? options[Math.floor(random() * options.length)] : mod(section + 1, piece.sections.length);
    recent.push(chosen); if (recent.length > 3) recent.shift();
    return chosen;
  }
  if (startKmh > 0) { speed = startKmh; last = startKmh; wanted = gearFor(startKmh, 0); }
  const entrance = Math.max(1, wanted);
  let upcoming = 0;
  let place = -1; let planned = null; let releases = 0;
  const seek = (role) => { for (let n = 1; n <= piece.form.length; n += 1) { const at = (Math.max(place, -1) + n) % piece.form.length; if (piece.form[at].role === role) return at; } return 0; };

  /** The road always gets the page that sings, not its instrumental turn. */
  const first = (role) => piece.form.findIndex((page) => page.role === role);

  /**
   * Where the song goes next. Pulling away heads for the pre-chorus, reaching the
   * speed for the chorus, easing off for a falling page; a held speed goes on.
   */
  function planNext(arrival = null, to = gear) {
    let at = (place + 1) % piece.form.length;
    if (push < -0.22) at = -1;
    else if (arrival === "down") at = seek("verse");
    else if (arrival === "up") at = push > 0.22 && to < gears.length - 1 ? first("pre") : first("chorus");
    else if (push > 0.22) at = scene.role === "verse" || scene.role === "release" ? first("pre") : seek("chorus");
    planned = { at, page: at < 0 ? piece.release[releases % piece.release.length] : piece.form[at] };
    upcoming = piece.sections.findIndex(({ id }) => id === planned.page.section);
  }
  const visits = new Int32Array(gears.length);

  /**
   * An accompanist listens: where the tune sings a note a semitone or a minor
   * ninth from an inner voice, that voice takes another tone of the chord.
   */
  function makeRoom() {
    const tune = [];
    const at = Math.floor(bar / barsPerChord()) * STEPS;
    const add = (lines, shift) => { for (const [when, midi, length] of lines) if (when < at + STEPS && when + length + 1 > at) tune.push(midi + shift); };
    if (scene.lead && scene.form !== "none") add(piece.sections[section].theme, 0);
    const beats = (a, b) => { const apart = Math.abs(a - b); return apart === 1 || apart === 13; };
    const tones = [0, chord.third, chord.fifth, chord.seventh, ...chord.colour].map((tone) => mod(piece.key + chord.root + tone, 12));
    for (let voice = 0; voice < PAD; voice += 1) {
      const midi = padWanted[voice];
      if (!tune.some((note) => beats(note, midi))) continue;
      for (const move of [-2, 2, -1, 1, -3, 3, -4, 4, -5, 5, -7]) {
        const other = midi + move;
        if (!tones.includes(mod(other, 12)) || tune.some((note) => beats(note, other))) continue;
        if (padWanted.some((held, index) => index !== voice && (held === other || beats(held, other)))) continue;
        padWanted[voice] = other;
        break;
      }
    }
  }

  function sound(name, following, swell = 1) {
    chord = chordOf(name);
    root = rootOf(name); nextRoot = rootOf(following);
    leadVoices(piece.key + chord.root, chord.colour, padNotes, piece.padCentre ?? 62, padWanted);
    if (!turning) makeRoom();
    for (let voice = 0; voice < PAD; voice += 1) {
      const held = padWanted[voice] === padNotes[voice] && padVoices[voice]?.on && !padVoices[voice].releasing && padVoices[voice].midi === padWanted[voice];
      padNotes[voice] = padWanted[voice];
      const stringLevel = scene.strings * swell;
      if (!held) {
        padVoices[voice]?.release();
        padVoices[voice] = stringLevel > 0 ? strings.play(padNotes[voice], clamp(0.5 + 0.5 * stringLevel), { pan: (voice - 1.5) * 0.36 }) : null;
        choirVoices[voice]?.release();
        choirVoices[voice] = scene.choir > 0 && voice > 0 ? choir.play(padNotes[voice], clamp(0.4 + 0.6 * scene.choir), { pan: (1.5 - voice) * 0.4 }) : null;
      }
    }
    // Arpeggio: the chord as voiced, then the same notes an octave up.
    const sorted = Array.from(padNotes).sort((a, b) => a - b);
    for (let i = 0; i < 8; i += 1) arpNotes[i] = sorted[i % 4] + (i >= 4 ? 12 : 0) + 12;
  }

  function hitDrum(id, velocity, extra = 0) {
    const late = id === "snare" ? 4 : id === "ghost" ? 3 : id === "hat" || id === "shaker" ? 1 : 0;
    const spreadMs = id === "kick" ? 1 : id === "snare" ? 1.5 : 3.5;
    const wobble = id === "kick" || id === "snare" ? 0.96 + random() * 0.08 : 0.8 + random() * 0.3;
    // Hands have accents: the off-beat leans, what sits between barely touches.
    if (id === "hat") velocity *= step % 4 === 2 ? 1 : step % 4 === 0 ? 0.72 : 0.5;
    if (id === "snare") {
      velocity *= step === 12 ? 1 : 0.84;
      if (bar % 4 === 3 && step === 12) drums.clap.play(60, 0.4, { delay: human(4, 6) });
    }
    drums[id].play(60, clamp(velocity * wobble, 0.05, 1), { delay: human(spreadMs, late) + extra });
    if (id === "kick") duckTo = Math.max(duckTo, velocity);
    if (id === "hat") drums.open.release();
  }

  function drumsAt(set, atBar, atStep, scale) {
    for (const id of ["kick", "snare", "ghost", "hat", "open", "clap"]) {
      const bars = set[id];
      if (!bars) continue;
      const value = LEVELS[bars[atBar % bars.length][atStep]];
      if (value > 0) hitDrum(id, value * scale);
    }
  }

  function turnPage(advance) {
    bar = 0; phrase += 1; pagesInGear += 1;
    if (formed()) {
      if (!planned) planNext("up");
      if (planned.at < 0) releases += 1; else place = planned.at;
      section = upcoming; scene = planned.page; rising = 0;
      planNext();
      keep(heard, { seconds, section: piece.sections[section].id, gear: gears[gear].id, lead: scene.lead, form: scene.form, role: scene.role });
      return;
    }
    if (advance) { section = upcoming; upcoming = nextSection(); }
    const pages = piece.scenes[grooveName()];
    // Pushing on, the tune does not go away: a resting page waits for a steady road.
    if (push > 0.25 && !pages[pagesInGear % pages.length].lead) pagesInGear += 1;
    scene = pages[pagesInGear % pages.length];
    keep(heard, { seconds, section: piece.sections[section].id, gear: gears[gear].id, lead: scene.lead, form: scene.form });
  }

  function arrive() {
    const { to, kind } = turning;
    const climbed = to > gear; rising = 0;
    gear = to; turning = null;
    bpm = gears[gear].bpm; bpmFrom = bpm; bpmTo = bpm;
    pagesInGear = 2 * (visits[gear] % 2) - 1; visits[gear] += 1;
    turnPage(true);
    barsInGear = 0; landedAt = seconds;
    if (climbed) drums.crash.play(60, kind === "rise" ? 0.5 : 0.34);
    keep(log, { gear, bpm, speed, seconds });
  }

  function aim(to) {
    turning.to = to;
    if (formed(to)) planNext(to > gear ? "up" : "down", to);
    sound(to > gear ? piece.turnUp : piece.turnDown, piece.sections[upcoming].chords[0], to > gear ? 1.4 : 0.8);
    const ratio = gears[to].bpm / bpmFrom;
    bpmTo = ratio > 1.7 || ratio < 0.6 ? bpmFrom : gears[to].bpm;
  }

  function sing(name, midi, velocity, hold) {
    const force = clamp(velocity * (0.92 + random() * 0.14), 0.1, 1);
    (name === "singer" ? singer : leads[name]).play(midi, force, { hold, delay: human(5, 2) });
    // The synth never sings alone: the same voice, an arm's length behind it.
    if (name === "singer") leads.vocal.play(midi, force * 0.62, { hold, delay: human(9, 6) });
    onNote?.({ part: name, midi, seconds, hold: hold / rate, pad: padNotes, bass: root, chord: chord.name });
  }

  /** The hook. The bars it leaves empty belong to the echo. */
  function melody() {
    if (!scene.lead || scene.form === "none") return;
    const stretch = barsPerChord();
    const at = bar * STEPS + step;
    if (at % stretch !== 0) return;
    const grid = at / stretch;
    const page = piece.sections[section];
    // The second time a voice takes a tune it leans back: everything but the
    // downbeat comes a step late.
    const lazy = pagesInGear >= 3 && scene.role !== "chorus" && scene.lead !== "strings" ? 1 : 0;
    for (const [when, midi, length] of page.theme) {
      if (when + (when % 16 === 0 ? 0 : lazy) !== grid) continue;
      if (scene.form === "sparse" && length < 7) continue;
      if (scene.form === "call" && when % 32 >= 16) continue;
      const velocity = (length >= 7 ? 0.8 : when % 16 === 0 ? 0.72 : 0.6) + 0.012 * (midi - 74);
      const legato = scene.lead === "singer" || scene.lead === "strings" ? 1.04 : 1.1;
      const hold = (length - (length >= 7 ? lazy : 0)) * stretch * sixteenth() * legato;
      sing(scene.lead, midi, velocity, hold);
      if (scene.double) sing(scene.double, midi, 0.4, hold);
    }
  }

  function arpeggio(density) {
    // The road's own density: one note in four at a crawl, nearly all at speed.
    const pattern = [0, 8, 4, 12, 6, 14, 2, 10, 3, 11, 7, 15, 1, 9, 5, 13];
    const fast = bpm > 125 && !scene.role;
    const slot = fast ? Math.floor(step / 2) * 2 : step;
    if (fast && step % 2 === 1) return;
    if (pattern.indexOf(slot) >= density * 16) return;
    const order = [0, 2, 1, 3, 4, 2, 5, 3, 6, 4, 7, 5, 3, 4, 1, 2];
    arpAt = (arpAt + 1) % order.length;
    const midi = arpNotes[order[(arpAt + phrase * 3) % order.length]];
    arp.play(midi, 0.34 + 0.2 * random() + (step % 4 === 0 ? 0.12 : 0), { pan: arpAt % 2 ? 0.45 : -0.45, delay: human(3) });
  }

  function bass(note) {
    const midi = bassNote(note[1], chord, root, nextRoot);
    const hold = Math.max(1, note[2]) * sixteenth() * 0.94;
    const deep = midi > 44 ? midi - 12 : midi;
    sub.trigger(subPatch, deep);
    string.release();
    string.play(deep, note[0] === 0 ? 0.85 : 0.7, { hold, delay: Math.max(0, ((bassHand() + bassHand() - 1) * 2 + 3) * 0.001 * rate) });
    bassOff = played + note[2];
  }

  function onStep() {
    step = (step + 1) % STEPS; played += 1;
    if (step === 0) {
      if (turning && turning.bars === 0) arrive();
      else if (turning) turning.bars -= 1;
      else {
        bar += 1; barsInGear += 1;
        if (bar >= phraseBars() && gear > 0) turnPage(true);
      }
      if (!turning && wanted !== gear && gear > 0 && wanted > 0 && barsInGear >= TENURE_BARS) {
        const total = 240 / bpm < 1.9 || (formed(wanted) && wanted === gears.length - 1) ? 2 : 1;
        turning = { to: wanted, bars: total - 1, total };
        const up = wanted > gear;
        bpmFrom = bpm; glideFrom = (total * STEPS) / 2;
        // Look again at the road: the page after a climb should climb.
        upcoming = nextSection();
        aim(wanted);
        if (!up) rising = 0;
        const big = wanted >= gears.length - 2 && seconds - riserAt > RISER_REST_SECONDS;
        turns += 1;
        turning.kind = !up ? "down" : big ? "rise" : seconds - landedAt < LANDING_SECONDS || turns % 2 === 0 ? "fill" : "drop";
        if (turning.kind === "rise") riserAt = seconds;
        if (up) { rising = 1e-6; riseStep = 1 / (total * STEPS * sixteenth()); riseLevel = turning.kind === "rise" ? 1.3 : 0.7; }
      }
      if (gear === 0 && wanted > 0) {
        gear = log.length ? 1 : entrance; bpm = gears[gear].bpm; bpmTo = bpm; bpmFrom = bpm;
        bar = 0; barsInGear = 0; pagesInGear = -1; upcoming = 0;
        if (formed()) planNext();
        turnPage(true);
        keep(log, { gear, bpm, speed, seconds });
      }
      if (gear > 0 && !turning) {
        const here = nameAt(bar);
        if (formed()) {
          // Read the road again before the page turns, and lean into the chorus.
          if (bar === phraseBars() - 1) planNext();
          if (scene.role === "pre" && bar === phraseBars() - 2) { rising = 1e-6; riseStep = 1 / (2 * STEPS * sixteenth()); riseLevel = 0.8; }
        }
        // Pull away in the middle of a resting page and the tune comes in with you.
        if (formed()) {
          if (!scene.lead && push > 0.3 && bar > 0 && bar % barsPerChord() === 0) scene = { ...scene, lead: "singer", form: "whole" };
        } else if (!scene.lead && push > 0.3 && bar > 0 && bar % barsPerChord() === 0) {
          const pages = piece.scenes[grooveName()];
          do pagesInGear += 1; while (!pages[pagesInGear % pages.length].lead);
          scene = pages[pagesInGear % pages.length];
        }
        const following = bar + 1 < phraseBars() ? nameAt(bar + 1) : piece.sections[upcoming].chords[0];
        if (bar % barsPerChord() === 0) sound(here, following, 1 + 0.4 * Math.max(0, push));
        else nextRoot = rootOf(following);
      }
    }
    if (bassOff >= 0 && played >= bassOff) { sub.release(); bassOff = -1; }
    if (gear === 0) return;

    const groove = piece.grooves[grooveName()];
    const absolute = turning ? (turning.total - 1 - turning.bars) * STEPS + step : -1;
    const turnLength = turning ? turning.total * STEPS : 0;
    const climbing = turning && turning.to > gear;
    const left = turning ? turnLength - absolute : 99;
    if (turning && absolute >= glideFrom && bpmTo !== bpmFrom) bpm = bpmFrom + ((bpmTo - bpmFrom) * (absolute - glideFrom + 1)) / (turnLength - glideFrom);
    if (turning && absolute > 0 && absolute < glideFrom && step % 4 === 0 && wanted !== turning.to && wanted > gear === climbing && wanted !== gear && wanted > 0) aim(wanted);
    delay.setTime("eighthDotted", bpm, 2048);
    const ramp = Math.round(0.03 * rate);
    const hole = climbing && left <= (turning.kind === "drop" ? 2 : 1);
    beat.set(hole ? 0.2 : 1, hole ? ramp : 64);
    low.set(hole ? 0 : 1, hole ? ramp : 64);

    /* Drums */
    const lastBar = bar === phraseBars() - 1;
    if (!turning) {
      const fill = lastBar && step >= 8 && scene.role !== "pre" ? piece.fills[phrase % piece.fills.length] : null;
      const scale = scene.drums;
      if (scale === 0) {
        // The bridge breathes on one soft pulse, then the roll brings the band back.
        if (formed() ? step % 8 === 0 : step === 0 && bar % 2 === 0) hitDrum("kick", 0.5);
        if (step % 4 === 2) hitDrum("shaker", 0.35);
        if (lastBar && step >= 8) hitDrum("ghost", 0.3 + (step - 8) * 0.09);
      } else if (fill) {
        drumsAt(fill, 0, step - 8, scale);
        if (phrase % 3 === 1 && step >= 12) drums.tom.play(60, 0.6, { pan: (step - 13.5) * 0.3 });
      } else {
        const rest = phrase % 4 === 2 && bar < 1 && !scene.role;
        for (const id of ["kick", "snare", "ghost", "hat", "open", "clap"]) {
          const bars = groove.drums[id];
          if (!bars || (rest && id !== "kick" && id !== "hat")) continue;
          let value = LEVELS[bars[bar % bars.length][step]];
          // Lifting off lets the hands go first; pushing on fills the gaps.
          if (id === "hat" && push < -0.25 && step % 4 !== 2) value = 0;
          if (id === "ghost" && value === 0 && step % 2 === 1 && random() < 0.03 + 0.1 * Math.max(0, push)) value = 0.3;
          if (value > 0) hitDrum(id, value * scale);
        }
        if (gear >= 2 && (scene.role ? scene.role === "chorus" : phrase % 2 === 1) && step % 2 === 0) hitDrum("shaker", step % 4 === 2 ? 0.7 : 0.4);
        if ((scene.ride || (gears[gear].bpm >= 150 && phrase % 3 !== 0)) && step % 4 === 0) drums.ride.play(60, step === 0 ? 0.7 : 0.5, { delay: human(2) });
        if (bar === 0 && step === 0 && (scene.role ? scene.role === "chorus" && seconds - landedAt > 1 : phrase % 4 === 0 && gear >= 3)) drums.crash.play(60, scene.role ? 0.45 : 0.32);
      }
    } else if (turning.kind === "drop") {
      if (absolute === 0) hitDrum("kick", 1);
      if (left > 4 && step % 4 === 2) hitDrum("shaker", 0.5);
      if (left <= 4) hitDrum("ghost", 0.35 + (4 - left) * 0.16);
    } else if (turning.kind === "fill") {
      if (left > 8) drumsAt(groove.drums, barsInGear, step, 1);
      else drumsAt(piece.fills[turns % piece.fills.length], 0, 8 - left, 1);
    } else if (climbing && piece.climb) {
      if (!hole) drumsAt(piece.climb, turning.total - 1 - turning.bars, step, 0.8 + (0.2 * absolute) / turnLength);
    } else if (climbing) {
      const place = absolute / turnLength;
      const every = place < 0.5 ? 4 : place < 0.75 ? 2 : 1;
      if (!hole && step % every === 0) hitDrum("ghost", 0.35 + place * 0.6);
      // The pulse never stops under the climb, or it reads as a brake.
      if (!hole && step % 4 === 0) hitDrum("kick", 0.7 + 0.25 * place);
      if (!hole && step % 2 === 0) hitDrum("shaker", 0.35 + 0.4 * place);
    } else {
      if (step % 4 === 0) hitDrum("shaker", 0.5);
      if (step === 0) hitDrum("kick", 0.6);
    }

    /* Bass */
    if (turning) {
      // A form keeps its engine running under the climb; the plain gears hold.
      if (formed() && climbing) { if (step % 2 === 0 && left > 1) bass([0, "R", 2]); }
      else if (absolute === 0) bass([0, "R", turnLength - 4]);
    } else if (scene.bridge) {
      if (formed()) { if (step % 4 === 0) bass([0, "R", 3]); }
      else if (step === 0 && bar % barsPerChord() === 0) bass([0, "R", STEPS * barsPerChord() - 2]);
    } else if (groove.bass) {
      const line = groove.bass[bar % groove.bass.length];
      for (const note of line) if (note[0] === step) bass(note);
    }
    if (turning) return;

    /* Chords, theme, arpeggio */
    if (scene.comp > 0) {
      const bars = piece.comps[grooveName()];
      const value = LEVELS[bars[(bar + phrase) % bars.length][step]];
      if (value > 0) {
        for (let voice = 0; voice < PAD; voice += 1) {
          comp.play(padNotes[voice], clamp(value * scene.comp * (0.8 + 0.2 * random())), {
            pan: (voice - 1.5) * 0.18, delay: human(3) + voice * 0.004 * rate, hold: sixteenth() * (value > 0.6 ? 7 : 3),
          });
        }
      }
    }
    melody();
    if (scene.arp > 0) arpeggio(clamp(scene.arp * (0.25 + 0.55 * speed / 130 + 0.25 * Math.max(0, push))));
  }

  function refresh() {
    const density = gear === 0 ? 0 : gears[gear].density;
    const target = clamp(0.45 * density + 0.35 * Math.min(1, speed / 130) + 0.35 * push + 0.35 * rising);
    open += (target - open) * 0.01;
    padGlass.set(900 * 2 ** (3.1 * open), 0.65);
    // The faster it goes, the more the chords leave the low middle to the bass.
    for (const side of [0, 1]) thin[side].setFrequency(130 + 90 * density, rate);
    delay.setFeedback(0.34);
    plate.decay = 0.72 - 0.16 * density;
  }

  const want = (part) => (solo === null || solo === part ? 1 : 0);

  /** Only the park: the band is silent and all its tails have died away. */
  function rest(left, right, offset, frames) {
    for (let i = 0; i < frames; i += 1) {
      const out = limiter.tickStereo(park.tickLeft(), park.right);
      left[offset + i] = out[0]; right[offset + i] = out[1];
    }
  }

  function run(left, right, offset, frames) {
    if (parkedFor > SLEEP_SECONDS) { rest(left, right, offset, frames); return; }
    for (const [l, r] of Object.values(bus)) { l.fill(0, 0, frames); r.fill(0, 0, frames); }
    for (const p of drumList) p.render(bus.drums[0], bus.drums[1], frames);
    comp.render(bus.keys[0], bus.keys[1], frames);
    for (const p of leadList) p.render(bus.lead[0], bus.lead[1], frames);
    arp.render(bus.pluck[0], bus.pluck[1], frames);
    string.render(bus.string[0], bus.string[1], frames);
    const drumGain = mix.drums * want("drums");
    const keyGain = mix.keys * want("keys"); const leadGain = mix.lead * want("lead"); const pluckGain = mix.pluck * want("pluck"); const singGain = mix.singer * want("lead");
    const [pl, pr] = bus.pads;
    if (want("strings")) strings.render(pl, pr, frames);
    for (let i = 0; i < frames; i += 1) { pl[i] *= mix.strings; pr[i] *= mix.strings; }
    if (want("choir")) { choirBus[0].fill(0, 0, frames); choirBus[1].fill(0, 0, frames); choir.render(choirBus[0], choirBus[1], frames); for (let i = 0; i < frames; i += 1) { pl[i] += choirBus[0][i] * mix.choir; pr[i] += choirBus[1][i] * mix.choir; } }
    const bassGain = want("bass");

    for (let i = 0; i < frames; i += 1) {
      const play = music.next();
      const beatLevel = beat.next() * drumGain;
      const lowLevel = low.next() * bassGain;
      duck += (duckTo - duck) * 0.02; duckTo *= duckFall;
      const dip = 1 - 0.62 * duck;
      let gust = 0; let gustRight = 0;
      if (rising > 0) {
        rising = Math.min(1, rising + riseStep);
        if (i % 32 === 0) { wind[0].setFrequency(420 * 13 ** rising, 0.4, rate); wind[1].setFrequency(380 * 14 ** rising, 0.4, rate); }
        const breath = air.next(); wind[0].tick(breath); wind[1].tick(-breath);
        const swell = rising * rising * riseLevel * mix.wind * want("wind");
        gust = wind[0].bandPass * swell; gustRight = wind[1].bandPass * swell;
      }
      // Drums glued by one soft curve, so hits sit together like a recorded kit.
      const dl = Math.tanh(bus.drums[0][i] * beatLevel * 1.25) * 0.8;
      const dr = Math.tanh(bus.drums[1][i] * beatLevel * 1.25) * 0.8;
      const deep = sub.tick(subPatch) * mix.sub * (scene.role === "chorus" ? 1.12 : 1.05 - 0.1 * gears[gear].density) * dip * lowLevel;
      const gut = stringThin.tick(bus.string[0][i]) * mix.string * (1 - 0.35 * duck) * lowLevel;
      const low_ = deep + gut;
      const padDip = 1 - 0.3 * duck;
      const sl = thin[0].tick(padGlass.tick(0, pl[i])) * padDip;
      const sr = thin[1].tick(padGlass.tick(1, pr[i])) * padDip;
      const kl = bus.keys[0][i] * keyGain; const kr = bus.keys[1][i] * keyGain;
      const sung = singer.tick();
      const ml = bus.lead[0][i] * leadGain + sung[0] * singGain; const mr = bus.lead[1][i] * leadGain + sung[1] * singGain;
      const al = bus.pluck[0][i] * pluckGain; const ar = bus.pluck[1][i] * pluckGain;
      const echo = delay.tickStereo((ml * 0.95 + al + kl * 0.25) * mix.echo, (mr * 0.95 + ar + kr * 0.25) * mix.echo);
      const el = echo[0]; const er = echo[1];
      const wet = plate.tick((ml + mr) * 0.72 + (al + ar) * 0.5 + (gust + gustRight) * 0.3 + (sl + sr) * 0.36 + (kl + kr) * 0.26 + (el + er) * 0.3 + (dl + dr) * 0.085 + gut * 0.22);
      let hl = thin[2].tick(kl + ml * mix.near + al) + gust + sl + el + wet[0] * mix.room;
      let hr = thin[3].tick(kr + mr * mix.near + ar) + gustRight + sr + er + wet[1] * mix.room;
      let gl = dl + low_; let gr = dr + low_;
      if (braking) {
        gl = under.tick(0, gl) * underGain; gr = under.tick(1, gr) * underGain;
        hl = veil[0].tick(hl) * veilLift; hr = veil[1].tick(hr) * veilLift;
      }
      const xl = (gl + hl) * play * mix.master + park.tickLeft(); const xr = (gr + hr) * play * mix.master + park.right;
      const out = limiter.tickStereo(xl, xr);
      frames_ += 1; if (limiter.gain < 0.84) limited += 1;
      left[offset + i] = out[0]; right[offset + i] = out[1];
    }
  }
  const choirBus = [new Float32Array(RUN), new Float32Array(RUN)];
  park.tickLeft = () => { park.tick(); return park.left; };

  return {
    /** Hands over one baked instrument. The music does not wait for it. */
    load(name, baked) { Object.assign(instrument(name), baked); },
    /** The instruments it holds, for the next song on the same band. */
    bank: () => instruments,
    /** Plays one voice by itself, also while the car is parked. */
    audition(voice) {
      if (!BAND_VOICES.includes(voice)) return false;
      playing = AUDITION_SECONDS; parkedFor = 0;
      const hold = 1.4 * rate;
      if (drums[voice]) drums[voice].play(60, 0.85);
      else if (voice === "bass") bass([0, "R", 6]);
      else if (voice === "electric") for (const midi of padNotes) comp.play(midi, 0.8, { hold });
      else if (voice === "strings" || voice === "choir") for (const midi of padNotes) (voice === "strings" ? strings : choir).play(midi, 0.9, { hold });
      else if (voice === "nylon") arp.play(padNotes[3] + 12, 0.8);
      else if (voice === "singer") singer.play(padNotes[3], 0.8, { hold });
      else leads[voice].play(padNotes[3], 0.8, { hold });
      return true;
    },
    observe(kmh, elapsed) {
      const target = Math.max(0, Number(kmh) || 0);
      seconds += elapsed;
      speed += (target - speed) * Math.min(1, 6 * elapsed);
      if (target < 0.8) speed = Math.min(speed, target);
      // Push: acceleration as -1..1, about 6 km/h per second at either end.
      const change = (speed - last) / Math.max(1e-6, elapsed); last = speed;
      push += (clamp(change / 6, -1, 1) - push) * Math.min(1, 1.6 * elapsed);
      steady = Math.abs(push) < 0.1 ? steady + elapsed : 0;
      const next = gearFor(speed, gear);
      above = next > gear ? above + elapsed : 0;
      below = next < gear ? below + elapsed : 0;
      if (gear > 0 && speed < 0.8 && wanted !== 0) {
        wanted = 0; gear = 0; turning = null;
        strings.release(); choir.release(); sub.release(); string.release(); comp.release(); singer.release();
        for (const p of leadList) p.release();
      } else if (above > CLIMB_DWELL || below > FALL_DWELL) { if (next > 0) wanted = next; } else if (next === gear) wanted = gear;
      park.setActive(gear === 0 && speed < 0.8 && solo === null);
      playing = Math.max(0, playing - elapsed);
      parkedFor = gear === 0 && playing === 0 ? parkedFor + elapsed : 0;
      const on = gear === 0 && playing === 0 ? 0 : 1;
      if (music.target !== on) music.set(on, rate * (on ? 0.05 : 0.9));
      refresh();
    },
    /** The first touch is heard at once; the rest of the depth grows under the foot. */
    setBrake(depth) {
      pressed = depth > 0.05 ? pressed + 1 : 0;
      under.set(depth * Math.min(0.82, 0.5 + (pressed * 128) / rate / 9));
    },
    process(left, right, frames) {
      const was = braking;
      braking = under.refresh(); underGain = under.gain() * (1 - 0.32 * under.smoothed); // its own drive adds level at part depth
      if (braking) {
        const corner = 9000 * (1400 / 9000) ** under.smoothed;
        veilLift = 1 + 0.25 * under.smoothed;
        for (const filter of veil) { filter.setFrequency(corner, rate); if (!was) filter.reset(); }
      }
      let done = 0;
      while (done < frames) {
        if (untilStep < 1) {
          onStep();
          // Even sixteenths lengthen by the swing and odd ones shorten with it.
          const swing = gears[gear].swing ?? 0.5;
          untilStep += sixteenth() * (step % 2 === 0 ? swing * 2 : (1 - swing) * 2);
        }
        const count = Math.min(frames - done, RUN, Math.max(1, Math.floor(untilStep)));
        run(left, right, done, count);
        done += count; untilStep -= count;
      }
    },
    /** What the interface and the diagnostics read, ten times a second. */
    report() {
      const parked = gear === 0;
      const rest = park.state();
      const { id } = gears[gear];
      return {
        scoreId: piece.id, scoreLabel: piece.label,
        scene: gear, sceneId: parked ? "park" : scene.role ?? id, gearId: id,
        section: piece.sections[section].id, chord: parked ? rest.voicing : chord?.name ?? "-",
        halfTime: false, tempo: bpm, transportTempo: bpm, perceivedTempo: parked ? null : Math.round(bpm),
        motionLane: parked ? "PARK" : "DRIVE", rhythmLabel: parked ? "no beat" : grooveName(),
        beat: !parked && scene.drums > 0, bass: !parked,
        activeLanes: parked ? ["atmosphere"] : ["drums", "bass", ...(scene.comp > 0 ? ["keys"] : []), ...(scene.lead ? [scene.lead] : []), ...(scene.arp > 0 ? ["nylon"] : []), ...(scene.strings > 0 ? ["strings"] : []), ...(scene.choir > 0 ? ["choir"] : [])],
        decelerationState: push > 0.22 ? "pulling away" : push < -0.22 ? "easing off" : "cruise",
        turning: turning ? (turning.to > gear ? "up" : "down") : null,
        instruments: Object.values(instruments).filter(({ zones }) => zones.length > 0).length,
        parkVoicing: rest.voicing, parkVoicingChanges: rest.changes,
      };
    },
    snapshot() {
      return {
        scoreId: piece.id, gear, gearId: gears[gear].id, wanted, tempo: bpm, section: piece.sections[section].id,
        chord: chord?.name ?? "PARK", bar, step, phrase, push, steady, lead: scene.lead, form: scene.form, role: scene.role ?? null,
        turning: turning ? (turning.to > gear ? "up" : "down") : null, turnKind: turning?.kind ?? null,
        padNotes: Array.from(padNotes), bassRoot: root, limited: frames_ ? limited / frames_ : 0, arrivals: log, pages: heard,
      };
    },
  };
}
