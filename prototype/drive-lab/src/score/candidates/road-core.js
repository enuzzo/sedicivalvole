// Candidate generative core for Play the Road. NOT in the app until chosen.
//
// Original sedicivalvole code on top of the ported textStep voices and effects
// (see ../dsp: illobo/textStep, credited there). The piece is data; this file
// performs it. It answers three faults heard and measured in the live scores
// on 2026-12-23: a climb that is not felt until it arrives all at once, chords
// that move in parallel without tension, and one bar of rhythm repeated.
//
// The rules it keeps:
// - Speed selects a GEAR: a tempo, a groove and a density. Gears change only at
//   the start of a phrase. A request does not wait for the phrase to run out:
//   it ends it, with one written turn bar (dominant, fill, riser, a hole on the
//   last beat), so the arrival is announced and still lands within seconds.
// - Everything reads one chord, one clock and one bar.
// - Pad voices are led: common tones are held, the others move the least they
//   can, and no two sounding notes are 1 or 13 semitones apart.
// - Braking changes the sound, never the composition. Drums and bass go under
//   through the app's own filter; the harmony only darkens, so a long stop
//   keeps its thread instead of sounding like a fault.
// - The per-sample path does not allocate.

import {
  ClapVoice, ClosedHiHatVoice, KickVoice, OpenHiHatVoice, SnareVoice,
} from "../dsp/drum-voices.js";
import {
  LookaheadLimiter, RampedParam, SidechainEnvelope, StereoChorus, StereoReverb,
  StereoWidth, TempoDelay, TubeSaturator,
} from "../dsp/effects.js";
import {
  Noise, OnePoleHighPass, OnePoleLowPass, StateVariableFilter, TAU,
} from "../dsp/primitives.js";
import { midiToHz, SynthVoice } from "../dsp/synth-voice.js";
import { BrakeFilter } from "../dsp/brake-filter.js";
import { createFractureParkAmbience } from "../park-ambience.js";

export const STEPS = 16;
const PAD = 4;
const TINES = 6;
const LOW_CENTRE = 28; // E1: bass roots live in the octave above it
const LEVELS = { X: 1, x: 0.72, o: 0.4, ".": 0 };
const CLIMB_DWELL = 0.35;
const FALL_DWELL = 1.4;
const FALL_MARGIN_KMH = 6;
/** Bars a new gear plays before the next turn may begin. */
const TENURE_BARS = 2;
/** A riser is an event: never two inside this many seconds. */
const RISER_REST_SECONDS = 30;
/** A groove that has just landed is turned over by a fill, never emptied out. */
const LANDING_SECONDS = 12;

const mod = (n, m) => ((n % m) + m) % m;
const pan = (p) => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];

/** Struck tine: two-operator FM, its brightness dying faster than its note. */
class Tine {
  constructor(sampleRate) {
    this.rate = sampleRate;
    this.level = 0;
    this.phase = 0;
    this.modPhase = 0;
  }

  strike(midi, level, patch) {
    this.step = midiToHz(midi) / this.rate;
    this.ratio = patch.ratio;
    this.index = patch.index * (0.5 + level * 0.5);
    this.indexFall = Math.exp(-1 / (patch.bite * this.rate));
    this.fall = Math.exp(-1 / (patch.ring * (60 / midi) * this.rate));
    this.target = level;
    this.rise = 1 / (0.003 * this.rate);
    this.attacking = true;
  }

  tick() {
    if (this.attacking) {
      this.level += (this.target - this.level) * Math.min(1, this.rise * 3);
      if (this.target - this.level < 0.01 * this.target) this.attacking = false;
    } else if (this.level < 1e-5) return 0;
    else this.level *= this.fall;
    this.index *= this.indexFall;
    this.modPhase += this.step * this.ratio;
    if (this.modPhase >= 1) this.modPhase -= Math.floor(this.modPhase);
    this.phase += this.step;
    if (this.phase >= 1) this.phase -= 1;
    return Math.sin(TAU * this.phase + this.index * Math.sin(TAU * this.modPhase)) * this.level;
  }
}

/** Two drum voices taken in turn, so a soft hit never changes a ringing one. */
class Drum {
  constructor(Voice, sampleRate, patch, position) {
    this.voices = [new Voice(sampleRate), new Voice(sampleRate)];
    this.levels = [0, 0];
    this.patch = patch;
    this.at = 0;
    [this.left, this.right] = pan(position);
  }

  hit(level) {
    this.at = 1 - this.at;
    this.levels[this.at] = level;
    this.voices[this.at].trigger(this.patch);
  }

  tick() {
    return this.voices[0].tick() * this.levels[0] + this.voices[1].tick() * this.levels[1];
  }
}

/**
 * Lead four voices from `previous` to the chord. Writes into `out`.
 *
 * Tries every pitch class in every octave of a window around `centre`, and
 * keeps the assignment that moves least, stays spread and holds no 1- or
 * 13-semitone pair. A chord is written as pitches above its root.
 */
export function leadVoices(root, colour, previous, centre, out) {
  const scratch = leadVoices.scratch;
  let best = Infinity;
  const options = 3 ** PAD;
  for (let rotation = 0; rotation < PAD; rotation += 1) {
    for (let code = 0; code < options; code += 1) {
      let rest = code;
      let cost = 0;
      for (let voice = 0; voice < PAD; voice += 1) {
        const pitchClass = mod(root + colour[(voice + rotation) % PAD], 12);
        const base = centre - 6 + mod(pitchClass - (centre - 6), 12);
        const note = base + ((rest % 3) - 1) * 12;
        rest = (rest - (rest % 3)) / 3;
        scratch[voice] = note;
        const move = Math.abs(note - previous[voice]);
        cost += move + (move > 4 ? (move - 4) * 2 : 0);
        cost += Math.max(0, Math.abs(note - centre) - 9) * 3;
        for (let other = 0; other < voice; other += 1) {
          const gap = Math.abs(note - scratch[other]);
          if (gap === 1 || gap === 13) cost += 1000;
          else if (gap === 0) cost += 200;
          else if (gap === 2) cost += 1.5;
        }
      }
      if (cost < best) {
        best = cost;
        for (let voice = 0; voice < PAD; voice += 1) out[voice] = scratch[voice];
      }
    }
  }
  return best;
}
leadVoices.scratch = new Int32Array(PAD);

/** Bass root of a chord, folded once into the octave above LOW_CENTRE. */
export const bassRoot = (pitchClass) => LOW_CENTRE + mod(pitchClass - LOW_CENTRE, 12);

/** A written bass degree over a chord; `next` is where the line is going. */
export function bassNote(degree, chord, root, nextRoot) {
  switch (degree) {
    case "R": return root;
    case "8": return root + 12;
    case "5": return root + chord.fifth;
    case "7": return root + chord.seventh;
    case "3": return root + chord.third;
    case "L": return root + chord.fifth - 12 >= 24 ? root + chord.fifth - 12 : root + chord.fifth;
    // The approach: one semitone from the next root, from the side we are on.
    // Lower case: an answer, played by the middle voice alone an octave higher.
    case "r": return root + 12;
    case "f": return root + 12 + chord.fifth;
    case "s": return root + 12 + chord.seventh;
    case "t": return root + 12 + chord.third;
    case "A": return nextRoot > root ? nextRoot - 1 : nextRoot + 1;
    default: throw new Error(`[road core] unknown bass degree ${degree}`);
  }
}

export function createRoadCore({ sampleRate, piece, plan }) {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new TypeError("[road core] a real sample rate is required");
  const gears = plan ?? piece.gears;
  // A plan that holds one tempo and doubles it keeps its riser for the doubling.
  const doubling = gears.some((gear, index) => index > 1 && gear.bpm / gears[index - 1].bpm > 1.7);
  const kit = {
    kick: new Drum(KickVoice, sampleRate, piece.kit.kick, 0),
    snare: new Drum(SnareVoice, sampleRate, piece.kit.snare, 0),
    ghost: new Drum(SnareVoice, sampleRate, piece.kit.ghost, -0.35),
    hat: new Drum(ClosedHiHatVoice, sampleRate, piece.kit.hat, 0.3),
    open: new Drum(OpenHiHatVoice, sampleRate, piece.kit.open, -0.25),
    clap: new Drum(ClapVoice, sampleRate, piece.kit.clap, 0.15),
  };
  const drumIds = Object.keys(kit);
  const drumMix = { kick: 1, snare: 1, ghost: 1, hat: 1, open: 1, clap: 1, ...piece.drumMix };
  const hatAir = new OnePoleLowPass();
  hatAir.setFrequency(piece.hatCeilingHz ?? 9000, sampleRate);

  const pad = Array.from({ length: PAD }, () => new SynthVoice(sampleRate));
  const padPatch = { ...piece.patches.pad };
  const padNotes = Int32Array.from([60, 63, 67, 70]);
  const padWanted = new Int32Array(PAD);
  const sub = new SynthVoice(sampleRate);
  const subPatch = { ...piece.patches.sub };
  const mid = new SynthVoice(sampleRate);
  const midPatch = { ...piece.patches.mid };
  const stab = Array.from({ length: PAD }, () => new SynthVoice(sampleRate));
  const stabPatch = { ...piece.patches.stab };
  const tines = Array.from({ length: TINES }, () => new Tine(sampleRate));
  let tineAt = 0;
  const motion = { sub: -1, stab: -1 };
  let stabLevel = 0;

  const park = createFractureParkAmbience({ sampleRate });
  const saturator = new TubeSaturator(sampleRate);
  const duck = new SidechainEnvelope(sampleRate);
  const delay = new TempoDelay(sampleRate);
  const room = new StereoReverb(sampleRate);
  const chorus = new StereoChorus(sampleRate);
  const width = new StereoWidth(sampleRate);
  const limiter = new LookaheadLimiter(sampleRate, 0.64);
  const midHigh = new OnePoleHighPass();
  const highLeft = new OnePoleHighPass();
  const highRight = new OnePoleHighPass();
  midHigh.setFrequency(80, sampleRate);
  highLeft.setFrequency(150, sampleRate);
  highRight.setFrequency(150, sampleRate);
  const colourHighLeft = new OnePoleHighPass();
  const colourHighRight = new OnePoleHighPass();
  colourHighLeft.setFrequency(150, sampleRate);
  colourHighRight.setFrequency(150, sampleRate);

  const under = new BrakeFilter(sampleRate);
  const veilLeft = new OnePoleLowPass();
  const veilRight = new OnePoleLowPass();
  let braking = false;
  let underGain = 1;
  let veilLift = 1;
  let subLevel = piece.mix.sub;

  // The riser and the arrival share one noise source and one filter each.
  const air = new Noise(977);
  const riserFilter = new StateVariableFilter();
  const crashFilter = new OnePoleHighPass();
  crashFilter.setFrequency(3200, sampleRate);
  let riser = 0;
  let riserStep = 0;
  let crash = 0;
  const crashFall = Math.exp(-1 / (0.55 * sampleRate));

  const music = new RampedParam(0);
  const beat = new RampedParam(0);
  const low = new RampedParam(0);
  const ramp = Math.round(0.03 * sampleRate);

  let speed = 0;
  let gear = 0;
  let wanted = 0;
  let above = 0;
  let below = 0;
  let turning = null; // { to, bars } while a turn is being played
  let bpm = gears[1].bpm;
  let bpmFrom = bpm;
  let bpmTo = bpm;
  let glideFrom = 0;
  let phase = 1; // steps are counted in samples as a fraction; 1 fires the first
  let step = STEPS - 1;
  let stepsPlayed = 0;
  let bar = -1; // bar inside the phrase
  let phrase = 0;
  let barsInGear = 0;
  let section = 0;
  let chord = null;
  let root = 0;
  let nextRoot = 0;
  let key = piece.key;
  let currentDensity = 0;
  const log = [];
  let seconds = 0;
  let riserAt = -Infinity;
  let turns = 0;
  let landedAt = -Infinity;
  let stabShift = 0;
  let limitedFrames = 0;
  let playedFrames = 0;

  const chordOf = (name) => {
    const found = piece.chords[name];
    if (!found) throw new Error(`[road core] ${piece.id} has no chord ${name}`);
    return found;
  };
  const rootOf = (name) => bassRoot(piece.key + chordOf(name).root + (key - piece.key));
  const barsPerChord = () => gears[gear].barsPerChord ?? 1;
  const phraseBars = () => piece.sections[section].chords.length * barsPerChord();
  const nameAt = (atBar) => piece.sections[section].chords[Math.floor(atBar / barsPerChord())];

  function gearFor(kmh, current) {
    let next = current;
    while (next < gears.length - 1 && kmh >= gears[next + 1].enter) next += 1;
    while (next > 0 && kmh < gears[next].enter - (next === 1 ? 0 : FALL_MARGIN_KMH)) next -= 1;
    return next;
  }

  function sound(name, following) {
    chord = chordOf(name);
    root = rootOf(name);
    nextRoot = rootOf(following);
    leadVoices(key + chord.root, chord.colour, padNotes, (piece.padCentre ?? 63) + (gears[gear].lift ?? 0), padWanted);
    for (let voice = 0; voice < PAD; voice += 1) {
      if (padWanted[voice] === padNotes[voice] && !pad[voice].isIdle()) continue; // a held common tone
      padNotes[voice] = padWanted[voice];
      pad[voice].trigger(padPatch, padNotes[voice]);
    }
  }

  function strike(midi, level) {
    tines[tineAt].strike(midi, level, piece.patches.tine);
    tineAt = (tineAt + 1) % TINES;
  }

  function drumsAt(groove, atBar, atStep, scale) {
    for (const id of drumIds) {
      const bars = groove.drums[id];
      if (!bars) continue;
      const level = LEVELS[bars[atBar % bars.length][atStep]];
      if (level > 0) {
        kit[id].hit(level * scale);
        if (id === "hat") kit.open.voices[0].choke(), kit.open.voices[1].choke();
      }
    }
  }

  function startPhrase(advance) {
    bar = 0;
    phrase += 1;
    if (advance) section = (section + 1) % piece.sections.length;
  }

  function arrive() {
    const { to, kind } = turning;
    const climbed = to > gear;
    gear = to;
    turning = null;
    bpm = gears[gear].bpm;
    bpmFrom = bpm;
    bpmTo = bpm;
    startPhrase(true);
    barsInGear = 0;
    riser = 0;
    landedAt = seconds;
    if (climbed) crash = kind === "rise" ? 0.5 : 0.22;
    log.push({ gear, bpm, speed });
  }

  /** Point the turn at a gear: its dominant sounds and the tempo leans to it. */
  function aim(to) {
    turning.to = to;
    key = piece.key + (gears[to].transpose ?? 0);
    sound(to > gear ? piece.turnUp : piece.turnDown, piece.sections[(section + 1) % piece.sections.length].chords[0]);
    // Doubling is a change of grid, not of tempo: it needs no glide.
    const ratio = gears[to].bpm / bpmFrom;
    bpmTo = ratio > 1.7 || ratio < 0.6 ? bpmFrom : gears[to].bpm;
  }

  function onStep() {
    step = (step + 1) % STEPS;
    stepsPlayed += 1;
    if (step === 0) {
      if (turning && turning.bars === 0) arrive();
      else if (turning) turning.bars -= 1;
      else {
        bar += 1;
        barsInGear += 1;
        if (bar >= phraseBars()) startPhrase(true);
      }
      if (!turning && wanted !== gear && gear > 0 && wanted > 0 && barsInGear >= TENURE_BARS) {
        // The turn: one bar slow, two when a bar is under two seconds.
        turning = { to: wanted, bars: (240 / bpm < 1.9 ? 2 : 1) - 1, total: 240 / bpm < 1.9 ? 2 : 1 };
        const up = wanted > gear;
        bpmFrom = bpm;
        glideFrom = turning.total * STEPS / 2;
        aim(wanted);
        // Three ways up, so the climb is announced without a formula: a riser
        // for the big arrivals, a drum fill, or a bar that empties out.
        const big = (doubling ? gears[wanted].bpm / bpm > 1.7 : wanted >= gears.length - 2)
          && seconds - riserAt > RISER_REST_SECONDS;
        turns += 1;
        turning.kind = !up ? "down" : big ? "rise" 
          : seconds - landedAt < LANDING_SECONDS || turns % 2 === 0 ? "fill" : "drop";
        if (turning.kind === "rise") {
          riserAt = seconds;
          riser = 0.0001;
          riserStep = 1 / (turning.total * 240 / bpm * sampleRate);
        }
      }
      if (gear === 0 && wanted > 0) {
        // Pulling away: no turn, the first groove simply begins.
        gear = wanted > 1 ? 1 : wanted;
        key = piece.key + (gears[gear].transpose ?? 0);
        bpm = gears[gear].bpm;
        bpmTo = bpm;
        bpmFrom = bpm;
        bar = 0;
        barsInGear = 0;
        log.push({ gear, bpm, speed });
      }
      if (gear === 0) return;
      if (!turning) {
        const here = nameAt(bar);
        const following = bar + 1 < phraseBars()
          ? nameAt(bar + 1)
          : piece.sections[(section + 1) % piece.sections.length].chords[0];
        if (bar % barsPerChord() === 0) sound(here, following);
        else nextRoot = rootOf(following);
      }
    }
    if (gear === 0) return;

    const groove = piece.grooves[gears[gear].groove];
    const absolute = turning ? (turning.total - 1 - turning.bars) * STEPS + step : -1;
    const turnLength = turning ? turning.total * STEPS : 0;
    const climbing = turning && turning.to > gear;
    const left = turning ? turnLength - absolute : 99;

    if (turning && absolute >= glideFrom && bpmTo !== bpmFrom) {
      bpm = bpmFrom + (bpmTo - bpmFrom) * (absolute - glideFrom + 1) / (turnLength - glideFrom);
    }
    // The car may still be climbing while the turn plays: aim at where it is now
    // rather than arrive in a gear it has already left.
    if (turning && absolute > 0 && absolute < glideFrom && step % 4 === 0
      && wanted !== turning.to && (wanted > gear) === climbing && wanted !== gear && wanted > 0) aim(wanted);
    delay.setTime(piece.echo ?? "eighthDotted", bpm, 2048);

    // The hole before the arrival: beat and bass leave for the last beat.
    const hole = climbing && left <= (turning.kind === "fill" ? 1 : 4);
    beat.set(hole ? 0.12 : 1, hole ? ramp : 64);
    low.set(hole ? 0 : 1, hole ? ramp : 64);

    // 1. Drums. A turn thins the groove and plays its own fill.
    if (!turning) {
      const last = bar === phraseBars() - 1;
      const fill = last && step >= 8 ? piece.fills[phrase % piece.fills.length] : null;
      // Every other phrase opens with two bars without hats: room to breathe.
      const rest = phrase % 2 === 1 && bar < 2;
      // Once every four phrases the bass has two bars to itself over the kick.
      const solo = phrase % 4 === 3 && bar < 2;
      if (fill) drumsAt({ drums: fill }, 0, step - 8, 1);
      else {
        for (const id of drumIds) {
          if (rest && (id === "hat" || id === "open")) continue;
          if (solo && id !== "kick" && !(id === "snare" && bar === 1)) continue;
          const bars = groove.drums[id];
          if (!bars) continue;
          const level = LEVELS[bars[bar % bars.length][step]];
          if (level > 0) {
            kit[id].hit(level);
            if (id === "hat") { kit.open.voices[0].choke(); kit.open.voices[1].choke(); }
          }
        }
      }
    } else if (turning.kind === "drop") {
      // Everything leaves but one kick and the held dominant.
      if (absolute === 0) kit.kick.hit(1);
      if (left > 4 && step % 8 === 4) kit.open.hit(0.8);
      if (left <= 3) kit.ghost.hit(0.5 + (3 - left) * 0.25);
    } else if (turning.kind === "fill") {
      // The groove runs on and the drummer turns it over.
      if (left > 8) drumsAt(groove, barsInGear, step, 1);
      else drumsAt({ drums: piece.fills[turns % piece.fills.length] }, 0, 8 - left, 1);
    } else if (climbing) {
      // Quarters, eighths, sixteenths: the roll closes in on the arrival.
      const place = absolute / turnLength;
      const every = place < 0.5 ? 4 : place < 0.75 ? 2 : 1;
      if (!hole && step % every === 0) kit[place < 0.5 ? "snare" : "ghost"].hit(0.35 + place * 0.65);
      if (!hole && place < 0.5 && step % 8 === 0) kit.kick.hit(0.9);
    } else {
      // Slowing: the groove dissolves to its hats and one soft kick.
      if (step % 4 === 0) kit.hat.hit(0.5);
      if (step === 0) kit.kick.hit(0.7);
    }

    // 2. Bass.
    if (motion.sub >= 0 && stepsPlayed >= motion.sub) {
      sub.release();
      mid.release();
      motion.sub = -1;
    }
    if (turning) {
      if (absolute === 0) {
        sub.trigger(subPatch, root);
        mid.trigger(midPatch, root + 12);
        motion.sub = stepsPlayed + turnLength - 4;
      }
    } else if (groove.bass) {
      const line = groove.bass[bar % groove.bass.length];
      for (let index = 0; index < line.length; index += 1) {
        const note = line[index];
        if (note[0] !== step) continue;
        const midi = bassNote(note[1], chord, root, nextRoot);
        // The deep voice stays below the octave jumps; the mid voice makes them.
        if (note[1] >= "a") {
          mid.trigger(midPatch, midi + 12);
          motion.sub = stepsPlayed + note[2];
          continue;
        }
        sub.trigger(subPatch, midi > LOW_CENTRE + 16 ? midi - 12 : midi);
        mid.trigger(midPatch, midi + 12);
        motion.sub = stepsPlayed + note[2];
      }
    }

    // 3. Chord stabs and tines.
    if (motion.stab >= 0 && stepsPlayed >= motion.stab) {
      for (const voice of stab) voice.release();
      motion.stab = -1;
    }
    if (!turning && groove.stab && phrase % 3 !== 2) {
      // The figure starts elsewhere each phrase and answers itself an octave up.
      const level = LEVELS[groove.stab[(bar + phrase) % groove.stab.length][step]];
      stabShift = phrase % 2 === 1 && bar % 4 >= 2 ? 12 : 0;
      if (level > 0) {
        for (let voice = 0; voice < PAD; voice += 1) stab[voice].trigger(stabPatch, padNotes[voice] + stabShift);
        stabLevel = level;
        motion.stab = stepsPlayed + (piece.stabSteps ?? 1);
      }
    }
    if (!turning && groove.keys) {
      const level = LEVELS[groove.keys[bar % groove.keys.length][step]];
      if (level > 0) for (let voice = 0; voice < PAD; voice += 1) strike(padNotes[voice], level * 0.42);
    }
    if (!turning && groove.sparks) {
      const cell = groove.sparks[(bar + phrase) % groove.sparks.length];
      for (let index = 0; index < cell.length; index += 1) {
        if (cell[index][0] === step) strike(padNotes[cell[index][1] % PAD] + 12, cell[index][2]);
      }
    }
  }

  /** Slow controls, once per block. */
  function refresh() {
    const setting = gears[gear];
    const density = gear === 0 ? 0 : setting.density;
    currentDensity += (density - currentDensity) * 0.01;
    const open = 0.5 * currentDensity + 0.5 * Math.min(1, speed / 130);
    padPatch.filterCutoff = piece.patches.pad.filterCutoff + 0.16 * open + (riser > 0 ? 0.12 * riser : 0);
    midPatch.filterCutoff = piece.patches.mid.filterCutoff + 0.22 * open;
    stabPatch.filterCutoff = piece.patches.stab.filterCutoff + 0.2 * open;
    saturator.setDrive(0.08 + 0.4 * currentDensity);
    delay.setFeedback(piece.feedback ?? 0.36);
    room.set((piece.room ?? 0.5) - 0.18 * currentDensity, 0.55 - 0.25 * open);
  }

  return {
    observe(kmh, elapsed) {
      const target = Math.max(0, Number(kmh) || 0);
      seconds += elapsed;
      speed += (target - speed) * Math.min(1, 6 * elapsed);
      if (target < 0.8) speed = Math.min(speed, target);
      const next = gearFor(speed, gear);
      above = next > gear ? above + elapsed : 0;
      below = next < gear ? below + elapsed : 0;
      if (gear > 0 && speed < 0.8 && wanted !== 0) {
        // Standing still: PARK's clockless field takes over at once.
        wanted = 0;
        gear = 0;
        turning = null;
        riser = 0;
        for (const voice of pad) voice.release();
        for (const voice of stab) voice.release();
        sub.release();
        mid.release();
      } else if (above > CLIMB_DWELL || below > FALL_DWELL) {
        if (next > 0) wanted = next;
      } else if (next === gear) wanted = gear;
      park.setActive(gear === 0 && speed < 0.8);
      music.set(gear === 0 ? 0 : 1, sampleRate * 0.4);
      refresh();
    },

    /** Brake depth 0..1, as the app already sends it to the worklet. */
    setBrake(depth) {
      under.set(depth);
    },

    process(left, right, frames) {
      // The emptier the groove, the more the deep voice carries it.
      subLevel = piece.mix.sub * (1 + 0.45 * (1 - currentDensity));
      const wasBraking = braking;
      braking = under.refresh();
      underGain = under.gain();
      if (braking) {
        const corner = 9000 * (1400 / 9000) ** under.smoothed;
        veilLift = 1 + 0.6 * under.smoothed;
        veilLeft.setFrequency(corner, sampleRate);
        veilRight.setFrequency(corner, sampleRate);
        if (!wasBraking) { veilLeft.reset(); veilRight.reset(); }
      }
      const mix = piece.mix;
      for (let frame = 0; frame < frames; frame += 1) {
        // Even sixteenths lengthen by the swing and odd ones shorten with it.
        const swing = gears[gear].swing ?? 0.5;
        const share = step % 2 === 0 ? swing * 2 : (1 - swing) * 2;
        phase += (bpm * 4) / (60 * sampleRate * share);
        if (phase >= 1) {
          phase -= 1;
          onStep();
        }
        const play = music.next();
        const beatLevel = beat.next();
        const lowLevel = low.next();

        const kick = kit.kick.tick() * drumMix.kick;
        const snare = kit.snare.tick() * drumMix.snare;
        const ghost = kit.ghost.tick() * drumMix.ghost;
        const hat = hatAir.tick(kit.hat.tick() * drumMix.hat);
        const open = kit.open.tick() * drumMix.open;
        const clap = kit.clap.tick() * drumMix.clap;
        const centre = saturator.tick(kick + snare) * mix.drums * beatLevel;
        const sideLevel = mix.drums * beatLevel;
        const detailLeft = (ghost * kit.ghost.left + hat * kit.hat.left + open * kit.open.left + clap * kit.clap.left) * sideLevel;
        const detailRight = (ghost * kit.ghost.right + hat * kit.hat.right + open * kit.open.right + clap * kit.clap.right) * sideLevel;

        duck.tick(kick * beatLevel);
        const ducked = duck.duckGain(mix.duck);
        const bass = (sub.tick(subPatch) * subLevel + midHigh.tick(mid.tick(midPatch)) * mix.mid) * ducked * lowLevel;

        let padSum = 0;
        let stabSum = 0;
        for (let voice = 0; voice < PAD; voice += 1) {
          padSum += pad[voice].tick(padPatch);
          stabSum += stab[voice].tick(stabPatch);
        }
        let tineSum = 0;
        for (let voice = 0; voice < TINES; voice += 1) tineSum += tines[voice].tick();
        // The pad breathes with the kick, less than the bass does.
        const padFrame = chorus.tickStereo(padSum * mix.pad * (1 + 0.5 * currentDensity) * (1 - (1 - ducked) * 0.55) + tineSum * mix.tine * 0.5);
        const stabs = stabSum * stabLevel * mix.stab;
        const tine = tineSum * mix.tine;

        let sweep = 0;
        if (riser > 0) {
          riser = Math.min(1, riser + riserStep);
          if (frame % 32 === 0) riserFilter.setFrequency(500 * 14 ** riser, 0.45, sampleRate);
          riserFilter.tick(air.next());
          sweep = riserFilter.bandPass * riser * riser * mix.riser;
        }
        let splash = 0;
        if (crash > 1e-4) {
          crash *= crashFall;
          splash = crashFilter.tick(air.next()) * crash * mix.crash;
        }
        park.tick();

        const colourLeft = padFrame[0] + stabs * 0.8 + tine * 0.75 + sweep + splash * 0.8;
        const colourRight = padFrame[1] + stabs * 0.62 + tine * 0.6 + sweep * 0.8 + splash;
        const echo = delay.tickStereo(
          stabs * mix.echo + tine * mix.echo * 0.6 + ghost * 0.08 * sideLevel,
          stabs * mix.echo * 0.5 + tine * mix.echo * 0.7,
        );
        const echoLeft = echo[0];
        const echoRight = echo[1];
        const veiledLeft = braking ? veilLeft.tick(colourLeft + echoLeft) * veilLift : colourLeft + echoLeft;
        const veiledRight = braking ? veilRight.tick(colourRight + echoRight) * veilLift : colourRight + echoRight;
        const wet = room.tickStereo(
          (detailLeft + snare * 0.45 * sideLevel + colourLeft * 0.6 + echoLeft * 0.3) * mix.room,
          (detailRight + snare * 0.45 * sideLevel + colourRight * 0.6 + echoRight * 0.3) * mix.room,
        );
        let grooveLeft = centre + bass + highLeft.tick(detailLeft + wet[0]);
        let grooveRight = centre + bass + highRight.tick(detailRight + wet[1]);
        if (braking) {
          grooveLeft = under.tick(0, grooveLeft) * underGain;
          grooveRight = under.tick(1, grooveRight) * underGain;
        }
        const busLeft = grooveLeft + colourHighLeft.tick(veiledLeft);
        const busRight = grooveRight + colourHighRight.tick(veiledRight);
        const wide = width.tickStereo(busLeft * play + park.left, busRight * play + park.right, 1.15);
        const level = mix.master;
        const out = limiter.tickStereo(wide[0] * level, wide[1] * level);
        playedFrames += 1;
        if (limiter.gain < 0.84) limitedFrames += 1;
        left[frame] = out[0];
        right[frame] = out[1];
      }
    },

    snapshot() {
      return {
        scoreId: piece.id,
        gear,
        gearId: gears[gear].id,
        wanted,
        tempo: bpm,
        section: piece.sections[section].id,
        chord: chord?.name ?? "PARK",
        bar,
        step,
        phrase,
        turning: turning ? (turning.to > gear ? "up" : "down") : null,
        turnKind: turning?.kind ?? null,
        padNotes: Array.from(padNotes),
        bassRoot: root,
        key,
        // Share of the drive held more than 1.5 dB down by the limiter.
        limited: playedFrames ? limitedFrames / playedFrames : 0,
        arrivals: log,
      };
    },
  };
}
