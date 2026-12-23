// Candidate pieces for the road core. Data only; NOT in the app until chosen.
//
// Original sedicivalvole compositions. Chords are written in the key: `root` is
// semitones above the tonic, `colour` the four upper voices above the chord's
// own root (the bass carries the root itself). Rhythm strings are one bar of
// sixteenths: X accent, x normal, o soft, . rest. Bass events are
// [step, degree, length]: Root, 8ve, 5th, 7th, 3rd, Low fifth, Approach.
//
// The FRACTURE candidate keeps F minor, its kit and its patches, so a listener
// compares writing with writing and not one sound with another.

import { drumParams } from "../dsp/drum-voices.js";
import { synthParams, WAVEFORM } from "../dsp/synth-voice.js";
import { KIT, SYNTHS } from "../jungle-score.js";

const chord = (name, root, colour, { third = 3, fifth = 7, seventh = 10 } = {}) => Object.freeze({
  name, root, colour, third, fifth, seventh,
});
const MAJOR = { third: 4, seventh: 11 };
const DOMINANT = { third: 4 };

const FRACTURE_CHORDS = {
  i9: chord("Fm9", 0, [3, 7, 10, 14]),
  i11: chord("Fm11", 0, [3, 10, 14, 17]),
  // The minor with its major seventh: the line cliche that walks F-E-Eb-D.
  iM7: chord("Fm(maj7)", 0, [3, 7, 11, 14], { seventh: 11 }),
  i6: chord("Fm6/9", 0, [3, 7, 9, 14], { seventh: 9 }),
  iv9: chord("Bbm9", 5, [3, 7, 10, 14]),
  // The major fourth: D natural, the one bright window in a dark key.
  IV9: chord("Bb13", 5, [4, 10, 14, 21], DOMINANT),
  VI: chord("Dbmaj9", 8, [4, 7, 11, 14], MAJOR),
  III: chord("Abmaj9", 3, [4, 7, 11, 14], MAJOR),
  VII: chord("Eb13sus", 10, [5, 10, 14, 21], { third: 5 }),
  ii: chord("Gm7b5", 2, [3, 6, 10, 17], { fifth: 6 }),
  // Neapolitan: a semitone above home, and it wants to fall there.
  bII: chord("Gbmaj7#11", 1, [4, 7, 11, 18], MAJOR),
  Vsus: chord("C7sus", 7, [5, 10, 14, 19], { third: 5 }),
  V: chord("C7(b9b13)", 7, [4, 10, 13, 20], DOMINANT),
  v: chord("Cm9", 7, [3, 7, 10, 14]),
};

/** Question, answer, departure, return: each section ends leaning on the next. */
const FRACTURE_SECTIONS = [
  { id: "home", chords: ["i9", "VI", "iv9", "V"] },
  { id: "walk", chords: ["i9", "iM7", "i6", "IV9"] },
  { id: "lift", chords: ["VI", "IV9", "bII", "V"] },
  { id: "dark", chords: ["i11", "bII", "ii", "V"] },
  { id: "open", chords: ["III", "VII", "IV9", "V"] },
  { id: "fall", chords: ["iv9", "VII", "bII", "V"] },
];

const FRACTURE_GROOVES = {
  drift: {
    drums: {
      kick: ["x.........o.....", "x..........o...."],
      ghost: ["....o.......o...", "....o..o....o..."],
      hat: ["..o...o...o...o.", "..o...o...o.o..."],
    },
    bass: [[[0, "R", 7], [10, "5", 4]], [[0, "R", 6], [11, "R", 2], [14, "A", 2]]],
  },
  nod: {
    drums: {
      kick: ["X......o..x.....", "X.....x...x.....", "X......o..x.....", "X..x......x..o.."],
      snare: ["....x.......x...", "....x.......x..."],
      ghost: [".......o.o......", "..o....o.....o.o", ".......o.o......", ".o.....o.o....o."],
      hat: ["x.o.x.o.x.o.x.o.", "x.o.x.o.x.oox.o."],
    },
    bass: [
      [[0, "R", 5], [7, "R", 2], [10, "5", 4]],
      [[0, "R", 4], [6, "r", 1], [8, "f", 2], [11, "s", 2], [14, "A", 2]],
      [[0, "R", 5], [7, "3", 2], [10, "5", 4]],
      [[0, "R", 3], [4, "R", 2], [8, "5", 3], [12, "7", 2], [14, "A", 2]],
    ],
    stab: ["......o.........", "...o......o....."],
  },
  skip: {
    drums: {
      kick: ["X..x......x.....", "X.....x...x..x..", "X..x......x.....", "X.x.......x.x..."],
      snare: ["....X.......X...", "....X.......X..o"],
      ghost: [".o.....o.o....o.", "..o....o.......o", ".o.....o.o....o.", "..o....o.oo....."],
      hat: ["x.x.x.x.x.x.x.x.", "x.xox.x.x.xox.x."],
      open: ["..............o.", "................"],
    },
    bass: [
      [[0, "R", 3], [3, "R", 2], [7, "8", 2], [10, "5", 3]],
      [[0, "R", 3], [5, "r", 1], [7, "s", 2], [10, "f", 1], [11, "t", 2], [14, "A", 2]],
      [[0, "R", 3], [3, "5", 2], [7, "8", 2], [10, "7", 3]],
      [[0, "8", 2], [3, "7", 2], [6, "5", 2], [10, "3", 2], [14, "A", 2]],
    ],
    stab: ["......x.........", "...o......x.....", "......x.......o.", "...o......x....."],
  },
  rush: {
    drums: {
      kick: ["X.x.......xx....", "X.x.......x.....", "X.x.......xx....", "..x.......x..x.."],
      snare: ["....X..o.o..X..o", "....X..o.o..X..o", "....X..o.o....X.", ".o..X..o.o....X."],
      hat: ["x.x.x.x.x.x.x.x.", "x.x.x.x.x.x.x.x.", "x.x.x.x.x.x.x.x.", "x.x.x.x.x...x.x."],
      open: ["................", "................", "................", "..........x....."],
    },
    bass: [
      [[0, "R", 6], [10, "R", 2], [12, "5", 3]],
      [[0, "R", 4], [6, "s", 2], [9, "f", 2], [12, "r", 2], [14, "5", 2]],
      [[0, "R", 6], [10, "3", 2], [12, "5", 3]],
      [[0, "8", 3], [4, "7", 3], [8, "5", 3], [12, "3", 2], [14, "A", 2]],
    ],
    stab: ["......x.........", "..............x.", "......x.........", "...x......x....."],
  },
  full: {
    drums: {
      kick: ["X.........X.....", "X.........X..x..", "X.....x...X.....", "X..x......X....."],
      snare: ["....X.......X...", "....X..o....X..o", "....X.......X...", "....X..o.o..X.o."],
      ghost: ["..o....o.o....o.", "..o......o......", "..o....o.o....o.", ".o.....o.o.o...."],
      hat: ["x...x...x...x...", "x.x.x...x.x.x...", "x...x...x...x...", "x.x.x...x.x.x.x."],
      open: ["..x.......x.....", "..............x.", "..x.......x.....", "................"],
      clap: ["............o...", "................"],
    },
    bass: [
      [[0, "R", 7], [8, "R", 2], [11, "8", 4]],
      [[0, "7", 5], [6, "f", 2], [9, "s", 2], [12, "t", 3]],
      [[0, "R", 7], [8, "3", 2], [11, "5", 4]],
      [[0, "8", 4], [5, "s", 1], [7, "r", 2], [10, "f", 3], [14, "A", 2]],
    ],
    stab: ["......x.........", "................", "......x.......o.", "...x......x....."],
  },
};

const GEAR = (id, enter, bpm, groove, density, extra = {}) => Object.freeze({ id, enter, bpm, groove, density, swing: 0.54, ...extra });
const PARKED = GEAR("park", 0, 84, "drift", 0);

/** A: today's narrow tempo. The whole climb is one jump from half to full time. */
export const PLAN_A = [
  PARKED,
  GEAR("drift", 0.8, 82, "drift", 0.15, { swing: 0.57 }),
  GEAR("nod", 24, 84, "nod", 0.35, { swing: 0.57 }),
  GEAR("skip", 42, 87, "skip", 0.55, { swing: 0.56 }),
  GEAR("full", 66, 174, "full", 0.9, { barsPerChord: 2 }),
];

/** B: six even steps, each about a seventh faster than the one before. */
export const PLAN_B = [
  PARKED,
  GEAR("drift", 0.8, 84, "drift", 0.15, { swing: 0.57 }),
  GEAR("nod", 24, 97, "nod", 0.35, { swing: 0.57 }),
  GEAR("skip", 45, 112, "skip", 0.5, { swing: 0.55 }),
  GEAR("skip2", 66, 130, "skip", 0.65),
  GEAR("rush", 88, 150, "rush", 0.8, { barsPerChord: 2 }),
  GEAR("full", 110, 172, "full", 1, { barsPerChord: 2, swing: 0.52 }),
];

/** C: B, and the key and the register climb with it. */
export const PLAN_C = PLAN_B.map((gear, index) => Object.freeze({
  ...gear, transpose: [0, 0, 0, 2, 3, 5, 7][index], lift: [0, 0, 1, 2, 3, 5, 7][index],
}));

export const FRACTURE_NEXT = Object.freeze({
  id: "fracture-next",
  label: "FRACTURE",
  key: 5,
  padCentre: 62,
  chords: FRACTURE_CHORDS,
  sections: FRACTURE_SECTIONS,
  turnUp: "V",
  turnDown: "Vsus",
  grooves: FRACTURE_GROOVES,
  gears: PLAN_B,
  fills: [
    { kick: ["x..X...."], snare: ["....x.xx"], ghost: ["..o.o..."] },
    { kick: ["x..x...."], snare: ["......xX"], hat: ["x.x....."] },
    { kick: ["x......."], ghost: [".o.o.ooo"], snare: ["....X..."] },
  ],
  kit: {
    kick: KIT.kick,
    snare: { ...KIT.snare, snap: 0.6, decay: 0.34 },
    ghost: KIT.ghost,
    hat: { ...KIT.closedHat, snap: 0.28, tune: 0.48, decay: 0.12 },
    open: KIT.openHat,
    clap: KIT.clap,
  },
  drumMix: { hat: 0.3, open: 0.3, ghost: 0.34, clap: 0.35, snare: 0.8 },
  hatCeilingHz: 8000,
  patches: {
    pad: { ...SYNTHS.atmosphere, filterCutoff: 0.58, ampAttack: 0.42, ampRelease: 0.6 },
    sub: SYNTHS.sub,
    mid: { ...SYNTHS.reese, filterCutoff: 0.4, glide: 0.04 },
    stab: synthParams({
      osc1Waveform: WAVEFORM.saw, osc1Level: 0.5, osc2Waveform: WAVEFORM.saw, osc2Level: 0.4, osc2Detune: 0.57,
      ampAttack: 0.1, ampDecay: 0.3, ampSustain: 0.1, ampRelease: 0.3,
      filterCutoff: 0.62, filterResonance: 0.3, filterEnvAmount: 0.14, filterEnvDecay: 0.25, volume: 0.42,
    }),
    tine: { ratio: 2, index: 1.2, bite: 0.12, ring: 0.9 },
  },
  room: 0.5,
  feedback: 0.4,
  mix: { drums: 0.68, sub: 0.76, mid: 1.0, duck: 0.5, pad: 0.8, stab: 2.8, tine: 0, echo: 0.5, room: 0.42, riser: 0.32, crash: 0.22, master: 0.5 },
});

/* ---------------------------------------------------------------- NIGHTCAST */

/** Downtempo. D minor with a Dorian window, tines, a round bass, dusty drums. */
export const NIGHTCAST = Object.freeze({
  id: "nightcast",
  label: "NIGHTCAST",
  key: 2,
  padCentre: 62,
  chords: {
    i9: chord("Dm9", 0, [3, 7, 10, 14]),
    i69: chord("Dm6/9", 0, [3, 7, 9, 14], { seventh: 9 }),
    iv9: chord("Gm9", 5, [3, 7, 10, 14]),
    IV: chord("G13", 5, [4, 10, 14, 21], DOMINANT),
    VI: chord("Bbmaj9", 8, [4, 7, 11, 14], MAJOR),
    III: chord("Fmaj9", 3, [4, 7, 11, 14], MAJOR),
    v: chord("Am9", 7, [3, 7, 10, 14]),
    bII: chord("Ebmaj7#11", 1, [4, 7, 11, 18], MAJOR),
    Vsus: chord("A7sus", 7, [5, 10, 14, 19], { third: 5 }),
    V: chord("A7(b13)", 7, [4, 10, 13, 20], DOMINANT),
  },
  sections: [
    { id: "lamp", chords: ["i9", "iv9", "VI", "V"] },
    { id: "bridge", chords: ["III", "v", "VI", "Vsus"] },
    { id: "river", chords: ["i9", "i69", "bII", "V"] },
    { id: "dawn", chords: ["IV", "VI", "III", "V"] },
  ],
  turnUp: "V",
  turnDown: "Vsus",
  gears: [
    PARKED,
    GEAR("hush", 0.8, 70, "hush", 0.1, { swing: 0.6 }),
    GEAR("lamp", 24, 80, "lamp", 0.35, { swing: 0.6 }),
    GEAR("stride", 50, 90, "stride", 0.6, { swing: 0.58 }),
    GEAR("run", 80, 104, "run", 0.8, { swing: 0.56 }),
    GEAR("far", 108, 118, "far", 1, { swing: 0.55 }),
  ],
  grooves: {
    hush: {
      drums: { kick: ["x..............."], ghost: ["............o..."], hat: ["....o.......o..."] },
      bass: [[[0, "R", 10]], [[0, "R", 8], [14, "A", 2]]],
      keys: ["x.........o....."],
      sparks: [[], [[6, 2, 0.16], [9, 3, 0.12]]],
    },
    lamp: {
      drums: {
        kick: ["X.........x.....", "X......o..x....."],
        snare: ["....x.......x...", "....x.......x..o"],
        hat: ["o.x.o.x.o.x.o.x.", "o.x.o.x.o.xoo.x."],
      },
      bass: [[[0, "R", 6], [10, "5", 4]], [[0, "R", 4], [7, "8", 2], [10, "7", 3], [14, "A", 2]]],
      keys: ["x.....o.........", "...x......o....."],
      sparks: [[[10, 1, 0.14], [13, 3, 0.18]], [], [[4, 2, 0.16], [7, 3, 0.2], [14, 1, 0.12]], []],
    },
    stride: {
      drums: {
        kick: ["X......x..x.....", "X..x......x....."],
        snare: ["....X.......X...", "....X.......X..o"],
        ghost: [".......o.o......", "..o....o......o."],
        hat: ["x.x.x.xox.x.x.x.", "x.xox.x.x.x.x.xo"],
      },
      bass: [
        [[0, "R", 4], [6, "R", 2], [10, "5", 4]],
        [[0, "R", 3], [4, "8", 2], [8, "7", 3], [12, "5", 2], [14, "A", 2]],
      ],
      keys: ["x.....x...o.....", "...x......x....."],
      sparks: [[[2, 3, 0.16], [10, 1, 0.18], [13, 2, 0.14]], [[6, 3, 0.2]], [[4, 2, 0.16], [7, 3, 0.2], [11, 1, 0.16]], []],
    },
    run: {
      drums: {
        kick: ["X..x......x.....", "X.....x...x..x.."],
        snare: ["....X.......X...", "....X..o....X..o"],
        ghost: [".o.....o.o....o.", "..o....o.....o.."],
        hat: ["x.xox.xox.xox.xo", "x.xox.x.x.xox.x."],
        open: ["..............x.", "................"],
      },
      bass: [
        [[0, "R", 3], [3, "R", 2], [7, "8", 2], [10, "5", 3]],
        [[0, "R", 3], [6, "7", 2], [8, "5", 2], [12, "3", 2], [14, "A", 2]],
      ],
      keys: ["x.....x.....x...", "...x......x....."],
      sparks: [[[2, 3, 0.18], [6, 1, 0.14], [10, 2, 0.18], [13, 3, 0.14]], [[4, 0, 0.14], [7, 2, 0.18]], [[2, 3, 0.18], [6, 2, 0.16], [11, 1, 0.18]], []],
    },
    far: {
      drums: {
        kick: ["X..x......x..x..", "X.....x...x.....", "X..x......x.....", "X.x...x...x.x..."],
        snare: ["....X.......X...", "....X..o....X..o"],
        ghost: [".o.....o.o....o.", "..o....o.o...o.."],
        hat: ["x.xox.xox.xox.xo", "xoxox.xox.xox.x."],
        open: ["......x.......x.", "..............x."],
        clap: ["....o.......o..."],
      },
      bass: [
        [[0, "R", 2], [3, "R", 1], [4, "8", 2], [7, "R", 1], [8, "5", 2], [11, "7", 2], [14, "5", 2]],
        [[0, "R", 2], [3, "s", 1], [5, "f", 2], [8, "R", 2], [10, "3", 2], [12, "5", 1], [14, "A", 2]],
      ],
      keys: ["x..x..x.....x...", "...x......x..x.."],
      sparks: [
        [[0, 3, 0.2], [2, 2, 0.12], [3, 1, 0.16], [6, 3, 0.18], [8, 2, 0.12], [10, 1, 0.18], [13, 2, 0.16]],
        [[1, 2, 0.12], [3, 3, 0.18], [6, 1, 0.14], [9, 2, 0.16], [11, 3, 0.2]],
        [[0, 3, 0.2], [3, 2, 0.16], [6, 0, 0.16], [10, 1, 0.18]],
        [],
      ],
    },
  },
  fills: [
    { kick: ["x......."], snare: ["....x..x"], hat: ["x.x....."] },
    { kick: ["x..x...."], ghost: ["....o.oo"], snare: ["......x."] },
  ],
  kit: {
    kick: drumParams({ tune: 0.2, sweep: 0.26, color: 0.16, snap: 0.3, shape: 0.3, filter: 0.36, drive: 0.2, decay: 0.42 }),
    snare: drumParams({ tune: 0.2, sweep: 0.24, color: 0.3, snap: 0.34, shape: 0.5, filter: 0.3, drive: 0.3, decay: 0.42 }),
    ghost: drumParams({ tune: 0.3, sweep: 0.15, color: 0.5, snap: 0.2, shape: 0.3, filter: 0.5, decay: 0.12 }),
    hat: drumParams({ tune: 0.4, sweep: 0.3, color: 0.3, snap: 0.2, shape: 0.4, filter: 0.5, decay: 0.12 }),
    open: drumParams({ tune: 0.36, sweep: 0.4, color: 0.3, snap: 0.2, shape: 0.35, filter: 0.45, decay: 0.3 }),
    clap: KIT.clap,
  },
  drumMix: { hat: 0.3, open: 0.24, ghost: 0.34, clap: 0.16, snare: 0.6 },
  hatCeilingHz: 6500,
  patches: {
    pad: { ...SYNTHS.atmosphere, filterCutoff: 0.54, ampAttack: 0.5 },
    sub: synthParams({
      osc1Waveform: WAVEFORM.sine, osc1Level: 0.95, osc2Waveform: WAVEFORM.saw, osc2Level: 0.16,
      ampAttack: 0.05, ampDecay: 0.5, ampSustain: 0.7, ampRelease: 0.22, filterCutoff: 0.32, filterEnvAmount: 0.05, glide: 0.03, volume: 0.8,
    }),
    mid: synthParams({
      osc1Waveform: WAVEFORM.saw, osc1Level: 0.5, osc2Waveform: WAVEFORM.sine, osc2Level: 0.5,
      ampAttack: 0.02, ampDecay: 0.34, ampSustain: 0.35, ampRelease: 0.2, filterCutoff: 0.58, filterEnvAmount: 0.1, filterEnvDecay: 0.25, volume: 0.5,
    }),
    stab: { ...SYNTHS.atmosphere },
    tine: { ratio: 1, index: 1.5, bite: 0.35, ring: 0.75 },
  },
  room: 0.6,
  feedback: 0.42,
  mix: { drums: 0.78, sub: 0.8, mid: 1.25, duck: 0.4, pad: 0.7, stab: 0, tine: 0.5, echo: 0.4, room: 0.5, riser: 0.22, crash: 0.14, master: 0.52 },
});

/* ------------------------------------------------------------------ LOWTIDE */

/** Dub techno. One minor world, chords thrown into the echo, a kick that walks. */
export const LOWTIDE = Object.freeze({
  id: "lowtide",
  label: "LOWTIDE",
  key: 0,
  padCentre: 61,
  chords: {
    i9: chord("Cm9", 0, [3, 7, 10, 14]),
    i11: chord("Cm11", 0, [3, 10, 14, 17]),
    iv9: chord("Fm9", 5, [3, 7, 10, 14]),
    VI: chord("Abmaj9", 8, [4, 7, 11, 14], MAJOR),
    VII: chord("Bb13sus", 10, [5, 10, 14, 21], { third: 5 }),
    v: chord("Gm9", 7, [3, 7, 10, 14]),
    bII: chord("Dbmaj9", 1, [4, 7, 11, 14], MAJOR),
    Vsus: chord("G7sus", 7, [5, 10, 14, 19], { third: 5 }),
    V: chord("G7(b13)", 7, [4, 10, 13, 20], DOMINANT),
  },
  sections: [
    { id: "ebb", chords: ["i9", "i9", "VI", "v"] },
    { id: "buoy", chords: ["i11", "iv9", "i9", "Vsus"] },
    { id: "shelf", chords: ["VI", "VII", "i9", "bII"] },
  ],
  turnUp: "V",
  turnDown: "Vsus",
  echo: "eighthDotted",
  stabSteps: 2,
  gears: [
    PARKED,
    GEAR("still", 0.8, 96, "still", 0.1, { swing: 0.53, barsPerChord: 2 }),
    GEAR("ebb", 24, 104, "ebb", 0.35, { swing: 0.53, barsPerChord: 2 }),
    GEAR("flow", 50, 112, "flow", 0.6, { swing: 0.53, barsPerChord: 2 }),
    GEAR("race", 80, 120, "race", 0.8, { swing: 0.53, barsPerChord: 2 }),
    GEAR("surge", 108, 128, "surge", 1, { swing: 0.52, barsPerChord: 2 }),
  ],
  grooves: {
    still: {
      drums: { kick: ["x.......o.......", "x..............."], hat: ["....o.......o..."] },
      bass: [[[0, "R", 12]], [[4, "5", 6]]],
      stab: ["......x.........", "..............o."],
    },
    ebb: {
      drums: { kick: ["X...x...X...x..."], hat: ["..o...o...o...o."], clap: ["............o...", "................"] },
      bass: [[[2, "R", 4], [10, "R", 3]], [[2, "R", 4], [11, "5", 3], [14, "7", 2]]],
      stab: ["......x.........", "...x......o.....", "......x.........", "..............x."],
    },
    flow: {
      drums: {
        kick: ["X...X...X...X..."], hat: ["..x...x...x...x.", "..x...x...x..ox."],
        clap: ["....o.......o..."], ghost: [".......o........", "..............oo"],
      },
      bass: [[[2, "R", 3], [6, "R", 2], [10, "8", 3]], [[2, "R", 3], [7, "7", 2], [10, "5", 3], [14, "A", 2]]],
      stab: ["......x...o.....", "...x......x.....", "......x.........", "...x..........x."],
    },
    race: {
      drums: {
        kick: ["X...X...X...X..."], hat: ["oox.oox.oox.oox.", "oox.oox.oox.ooxo"], open: ["..o...o...o...o."],
        clap: ["....x.......x..."], ghost: [".......o..o.....", "...o......o...o."],
      },
      bass: [[[2, "R", 2], [6, "R", 2], [10, "8", 2], [13, "7", 2]], [[2, "R", 2], [6, "5", 2], [10, "3", 2], [14, "A", 2]]],
      stab: ["......x...o.....", "...x......x...o.", "......x...o.....", "...x..x.......x."],
    },
    surge: {
      drums: {
        kick: ["X...X...X...X...", "X...X...X...X.x."], hat: ["x.xox.xox.xox.xo"], open: ["..x...x...x...x."],
        clap: ["....x.......x...", "....x.......x..o"], ghost: ["...o...o..o.....", ".o.....o..o...o."],
      },
      bass: [[[2, "R", 2], [5, "R", 1], [7, "8", 2], [10, "7", 2], [13, "5", 2]], [[2, "R", 2], [6, "5", 2], [9, "3", 1], [11, "5", 2], [14, "A", 2]]],
      stab: ["......x...o..x..", "...x......x...o.", "..x...x...o.....", "...x..x...x...x."],
    },
  },
  fills: [
    { kick: ["X......."], clap: ["....x..x"], ghost: ["..o.o.oo"] },
    { kick: ["X...X..."], hat: ["x.x.x.xx"], clap: ["......x."] },
  ],
  kit: {
    kick: drumParams({ tune: 0.22, sweep: 0.3, color: 0.14, snap: 0.28, shape: 0.3, filter: 0.34, drive: 0.16, decay: 0.36 }),
    snare: KIT.snare,
    ghost: drumParams({ tune: 0.6, sweep: 0.1, color: 0.7, snap: 0.2, shape: 0.2, filter: 0.6, decay: 0.08 }),
    hat: drumParams({ tune: 0.5, sweep: 0.3, color: 0.3, snap: 0.2, shape: 0.4, filter: 0.55, decay: 0.1 }),
    open: drumParams({ tune: 0.4, sweep: 0.4, color: 0.3, snap: 0.2, shape: 0.35, filter: 0.5, decay: 0.26 }),
    clap: drumParams({ tune: 0.36, sweep: 0.5, color: 0.3, snap: 0.4, shape: 0.5, filter: 0.4, decay: 0.32 }),
  },
  drumMix: { hat: 0.24, open: 0.2, ghost: 0.24, clap: 0.42, snare: 0.5 },
  hatCeilingHz: 7000,
  patches: {
    pad: { ...SYNTHS.atmosphere, filterCutoff: 0.54, ampAttack: 0.6 },
    sub: SYNTHS.sub,
    mid: synthParams({
      osc1Waveform: WAVEFORM.sine, osc1Level: 0.8, osc2Waveform: WAVEFORM.square, osc2Level: 0.2,
      ampAttack: 0.03, ampDecay: 0.3, ampSustain: 0.5, ampRelease: 0.2, filterCutoff: 0.52, volume: 0.5,
    }),
    stab: synthParams({
      osc1Waveform: WAVEFORM.saw, osc1Level: 0.5, osc2Waveform: WAVEFORM.saw, osc2Level: 0.45, osc2Detune: 0.58,
      ampAttack: 0.05, ampDecay: 0.32, ampSustain: 0.08, ampRelease: 0.35,
      filterCutoff: 0.6, filterResonance: 0.42, filterEnvAmount: 0.12, filterEnvDecay: 0.3, volume: 0.5,
    }),
    tine: { ratio: 2, index: 1, bite: 0.1, ring: 0.5 },
  },
  room: 0.75,
  feedback: 0.62,
  mix: { drums: 0.76, sub: 0.68, mid: 0.8, duck: 0.6, pad: 0.75, stab: 2.4, tine: 0, echo: 0.7, room: 0.6, riser: 0.2, crash: 0.14, master: 0.5 },
});

/** Everything on the listening bench, by the name used on the command line. */
export const CANDIDATES = Object.freeze({
  "fracture-a": { piece: FRACTURE_NEXT, plan: PLAN_A },
  "fracture-b": { piece: FRACTURE_NEXT, plan: PLAN_B },
  "fracture-c": { piece: FRACTURE_NEXT, plan: PLAN_C },
  nightcast: { piece: NIGHTCAST, plan: NIGHTCAST.gears },
  lowtide: { piece: LOWTIDE, plan: LOWTIDE.gears },
});
