// FRACTURE: the song. Data only; `core.js` performs it.
//
// Original composition in F minor. One written hook that every section turns its
// own way, six tempo gears, and a form. The idioms are common property (the
// minor line cliche that walks F-E-Eb-D, a sequence of suspended ninths that
// climbs by step, the fall over a Neapolitan): played again here, blended, and
// no single tune is quoted.
//
// The tempo follows the speed only to 130 BPM at motorway speed. What grows
// above 66 km/h is the form: verse, pre-chorus, chorus, bridge. The road
// conducts it. Accelerating goes to the pre-chorus; arriving lands on the first
// chorus, the one with a second half; easing off turns to a falling page and
// then a verse.
//
// Chords are written in the key: `root` is semitones above the tonic, `colour`
// the four upper voices above the chord's own root. Rhythm strings are one bar
// of sixteenths: X accent, x normal, o soft, . rest. Bass events are
// [step, degree, length]: Root, 8ve, 5th. Melodies are [step, midi, length] on
// a grid of 64: four chords of sixteen steps. When a gear gives each chord two
// bars the melody spreads over them, so the drums double their pace and the
// tune keeps breathing at its own.

import { synthParams, WAVEFORM } from "../dsp/synth-voice.js";

const chord = (name, root, colour, { third = 3, fifth = 7, seventh = 10 } = {}) => Object.freeze({
  name, root, colour, third, fifth, seventh,
});
const MAJOR = { third: 4, seventh: 11 };
const DOMINANT = { third: 4 };

const chords = {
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

/**
 * One hook runs through every section: a leap up and a sigh of one step down,
 * 3 + 3 and a long one. Over the walking bass line of the refrain it is the very
 * same three notes while the harmony moves under them; the climbing sections
 * lift it chord by chord, the falling ones turn it into a chain of sighs. Bars
 * are left empty on purpose: the echo answers there.
 *
 * `mood` says where the road takes a section: rise when the car accelerates,
 * fall when it slows, hold at a steady speed.
 */
const sections = [
  {
    id: "walk", mood: "hold", refrain: true, chords: ["i9", "iM7", "i6", "IV9"],
    theme: [
      [0, 72, 3], [3, 80, 3], [6, 79, 10],
      [32, 72, 3], [35, 80, 3], [38, 79, 9],
      [48, 72, 3], [51, 77, 3], [54, 74, 9],
    ],
  },
  {
    id: "climb", mood: "rise", chords: ["iv9", "v", "VI", "VII"],
    theme: [
      [0, 65, 3], [3, 73, 3], [6, 72, 9],
      [16, 67, 3], [19, 75, 3], [22, 74, 9],
      [32, 68, 3], [35, 77, 3], [38, 75, 9],
      [48, 70, 3], [51, 80, 3], [54, 77, 9],
    ],
  },
  {
    id: "lift", mood: "rise", chords: ["VI", "IV9", "bII", "V"],
    theme: [
      [0, 68, 3], [3, 77, 3], [6, 75, 10],
      [16, 70, 3], [19, 80, 3], [22, 79, 10],
      [48, 72, 3], [51, 80, 3], [54, 79, 9],
    ],
  },
  {
    id: "home", mood: "hold", chords: ["VI", "VII", "i9", "III"],
    theme: [
      [0, 68, 3], [3, 77, 3], [6, 75, 10],
      [32, 72, 3], [35, 80, 3], [38, 79, 10],
      [52, 75, 4], [56, 72, 8],
    ],
  },
  {
    id: "dark", mood: "hold", chords: ["i11", "bII", "ii", "V"],
    theme: [
      [0, 72, 3], [3, 80, 3], [6, 79, 9],
      [16, 65, 3], [19, 73, 3], [22, 72, 9],
      [48, 67, 3], [51, 77, 3], [54, 76, 10],
    ],
  },
  {
    id: "open", mood: "hold", chords: ["III", "VII", "IV9", "V"],
    theme: [
      [0, 75, 3], [3, 80, 3], [6, 79, 10],
      [16, 70, 3], [19, 80, 3], [22, 77, 10],
      [48, 67, 3], [51, 77, 3], [54, 76, 10],
    ],
  },
  {
    id: "fall", mood: "fall", chords: ["iv9", "VII", "bII", "V"],
    theme: [
      [0, 80, 3], [3, 77, 3], [6, 73, 10],
      [32, 77, 3], [35, 73, 3], [38, 70, 9],
      [48, 73, 6], [54, 72, 10],
    ],
  },
  {
    id: "ease", mood: "fall", chords: ["VI", "v", "iv9", "i9"],
    theme: [
      [0, 77, 6], [6, 75, 10],
      [16, 75, 6], [22, 74, 10],
      [32, 73, 6], [38, 72, 10],
      [48, 68, 6], [54, 67, 10],
    ],
  },
  // The chorus: the hook, then its answer. Two endings, one that rests, one that asks.
  {
    id: "chorus", mood: "form", chords: ["VI", "VII", "i9", "III"],
    theme: [
      [0, 72, 3], [3, 80, 3], [6, 77, 6], [12, 75, 4],
      [16, 77, 6], [22, 75, 3], [25, 70, 7],
      [32, 72, 3], [35, 80, 3], [38, 79, 6], [44, 77, 4],
      [48, 79, 6], [54, 75, 9],
    ],
  },
  {
    id: "chorus2", mood: "form", chords: ["VI", "VII", "iv9", "V"],
    theme: [
      [0, 72, 3], [3, 80, 3], [6, 77, 6], [12, 75, 4],
      [16, 77, 6], [22, 80, 9],
      [32, 80, 3], [35, 77, 3], [38, 73, 6], [44, 75, 4],
      [48, 72, 6], [54, 76, 9],
    ],
  },
];

/**
 * Who plays, phrase after phrase, while one of the low gears holds. `lead` names the voice
 * of the hook and `form` how much of it: whole; sparse (the sighs alone); none.
 * No keyboard ever carries the tune: a bright line of keys is what listeners
 * heard as an amateur. Keys only accompany, and the tune rests every other page.
 */
const S = (lead, form, extra = {}) => Object.freeze({ lead, form, comp: 1, arp: 0, strings: 0.6, choir: 0, drums: 1, ...extra });
const scenes = {
  drift: [
    S(null, "none", { comp: 0.5, choir: 0.6 }),
    S("vocal", "sparse", { comp: 0.6 }),
    S("piano", "sparse", { comp: 0, choir: 0.5, strings: 0.8 }),
  ],
  nod: [
    S("vocal", "whole", { comp: 0.8, strings: 0.5 }),
    S(null, "none", { comp: 1, arp: 0.35, choir: 0.6 }),
    S("singer", "whole", { comp: 0.8 }),
    S("piano", "sparse", { comp: 0.5, choir: 0.8 }),
  ],
  skip: [
    S("singer", "whole", { comp: 0.9, strings: 0.5 }),
    S(null, "none", { arp: 0.5, comp: 1, choir: 0.6 }),
    S("vocal", "whole", { comp: 0.9, strings: 0.6 }),
    S("strings", "sparse", { comp: 1, arp: 0.3, choir: 0.5, strings: 0.3 }),
  ],
};

/** Bars each chord lasts. In a verse or a chorus no chord is under two seconds. */
const SLOW = { verse: 1, pre: 1, chorus: 1, bridge: 1, release: 1 };
const WIDE = { verse: 2, pre: 1, chorus: 2, bridge: 1, release: 1 };

const GEAR = (id, enter, bpm, groove, density, swing, extra = {}) => Object.freeze({ id, enter, bpm, groove, density, swing, ...extra });
const gears = [
  GEAR("park", 0, 84, "drift", 0, 0.54),
  GEAR("drift", 0.8, 84, "drift", 0.15, 0.57),
  GEAR("nod", 24, 94, "nod", 0.35, 0.57),
  GEAR("skip", 45, 104, "skip", 0.5, 0.55),
  GEAR("road", 66, 114, "skip", 0.65, 0.54, { form: true, pace: SLOW, grooves: { verse: "skip", pre: "pre", chorus: "run", bridge: "run", release: "skip" } }),
  GEAR("drive", 88, 122, "run", 0.8, 0.53, { form: true, pace: WIDE, grooves: { verse: "run", pre: "pre", chorus: "run", bridge: "run", release: "skip" } }),
  GEAR("motorway", 110, 130, "wide", 1, 0.52, { form: true, pace: WIDE, grooves: { verse: "run", pre: "pre", chorus: "wide", bridge: "wide", release: "run" } }),
];

const P = (role, section, lead, form, extra = {}) => Object.freeze({
  role, section, lead, form, comp: 0.8, arp: 0, strings: 0.5, choir: 0, drums: 1, ...extra,
});

/** One time round is a song of about two minutes at motorway speed. */
const form = [
  P("verse", "walk", "vocal", "whole", { strings: 0.4 }),
  P("verse", "home", "strings", "sparse", { arp: 0.45, choir: 0.4, comp: 0.7, strings: 0.3 }),
  // Dry and driving: what opens in the chorus has to be missing here.
  P("pre", "climb", "vocal", "whole", { strings: 0.35, comp: 0.5, arp: 0.5 }),
  P("chorus", "chorus", "vocal", "whole", { double: "strings", strings: 0.6, choir: 0.5, comp: 1 }),
  P("chorus", "chorus2", "vocal", "whole", { double: "strings", strings: 0.65, choir: 0.7, comp: 1, ride: true }),
  P("verse", "open", null, "none", { arp: 0.35, comp: 0.7, strings: 0.6, choir: 0.5 }),
  P("verse", "walk", "singer", "whole", { strings: 0.4, comp: 0.8 }),
  P("pre", "climb", null, "none", { arp: 0.6, strings: 0.4, comp: 0.5 }),
  P("chorus", "chorus", "vocal", "whole", { double: "strings", strings: 0.6, choir: 0.6, comp: 1 }),
  P("bridge", "dark", "vocal", "sparse", { drums: 0, comp: 0, strings: 0.9, choir: 0.8, bridge: true }),
  P("chorus", "chorus2", "vocal", "whole", { double: "strings", strings: 0.7, choir: 0.8, comp: 1, arp: 0.35, ride: true }),
];

/** Pages the road turns to when the car eases off, outside the form. */
const release = [
  P("release", "fall", "singer", "sparse", { strings: 0.7 }),
  P("release", "ease", "vocal", "sparse", { strings: 0.7, comp: 0.6 }),
];

/**
 * The bass is one string and one sine at the same pitch, on roots, fifths and
 * octaves that leave the kick its place. The owner heard the one before it as
 * out of tune, too loud and apart from the band, and it was: two detuned saws
 * 12 to 18 cents above their own sub, about 10 dB over the rest of the low
 * middle, with chromatic approach notes held under the chords.
 */
const SINE = synthParams({
  osc1Waveform: WAVEFORM.sine, osc1Level: 1, osc2Level: 0, subLevel: 0,
  ampAttack: 0.18, ampDecay: 0.55, ampSustain: 0.5, ampRelease: 0.32, filterCutoff: 0.5, filterEnvAmount: 0, volume: 0.78,
});
const grooves = {
  drift: {
    drums: {
      kick: ["x.........o.....", "x..........o...."],
      ghost: ["....o.......o...", "....o..o....o..."],
      hat: ["..o...o...o...o.", "..o...o...o.o..."],
    },
    bass: [[[0, "R", 9]], [[0, "R", 7], [10, "5", 5]]],
  },
  nod: {
    drums: {
      kick: ["X......o..x.....", "X.....x...x.....", "X......o..x.....", "X..x......x..o.."],
      snare: ["....x.......x...", "....x.......x..."],
      ghost: [".......o.o......", "..o....o.....o.o", ".......o.o......", ".o.....o.o....o."],
      hat: ["x.o.x.o.x.o.x.o.", "x.o.x.o.x.oox.o."],
    },
    bass: [[[0, "R", 6], [10, "R", 4]], [[0, "R", 6], [10, "5", 5]]],
  },
  skip: {
    drums: {
      kick: ["X..x......x.....", "X.....x...x..x..", "X..x......x.....", "X.x.......x.x..."],
      snare: ["....X.......X...", "....X.......X..o"],
      ghost: [".o.....o.o....o.", "..o....o.......o", ".o.....o.o....o.", "..o....o.oo....."],
      hat: ["x.x.x.x.x.x.x.x.", "x.xox.x.x.xox.x."],
      open: ["..............o.", "................"],
    },
    bass: [[[0, "R", 3], [6, "R", 3], [10, "5", 4]], [[0, "R", 3], [6, "8", 2], [10, "5", 5]]],
  },
  // It pushes and never thins out: the car is pulling when this plays.
  pre: {
    drums: {
      kick: ["X...x...X...x...", "X...x...X...x.x.", "X...X...X...X...", "X...X...X...X..."],
      snare: ["....x.......x...", "....x.......x...", "....X.......X...", "....X..........."],
      ghost: [".......o.o......", ".......o.o....o.", "..o....o.o.o..o.", "..o....oxoxoxxXX"],
      hat: ["x.x.x.x.x.x.x.x.", "x.x.x.x.x.x.x.x.", "x.x.x.x.x.x.x.x.", "x.x.x.x.x.x....."],
    },
    bass: [[0, 2, 4, 6, 8, 10, 12, 14].map((step) => [step, "R", 2])],
  },
  run: {
    drums: {
      kick: ["X.....x...X.....", "X..x......X..x..", "X.....x...X.....", "X.....x..xX....."],
      snare: ["....X.......X...", "....X.......X...", "....X.......X...", "....X.......X..o"],
      ghost: [".......o.o......", "..o....o.o....o.", ".......o.o....o.", ".o.....o......o."],
      hat: ["x.x.x.x.x.x.x.x.", "x.xox.x.x.xox.x.", "x.x.x.x.x.x.x.x.", "x.xox.x.xoxox.x."],
      open: ["................", "..............x."],
    },
    bass: [[[0, "R", 3], [3, "R", 2], [7, "R", 2], [10, "R", 4]], [[0, "R", 3], [3, "R", 2], [6, "8", 3], [10, "5", 4]]],
  },
  wide: {
    drums: {
      kick: ["X..x..x...X.....", "X.....x...X..x..", "X..x..x...X.....", "X.....x..xX..x.."],
      snare: ["....X.......X...", "....X.......X..o"],
      ghost: ["..o....o.o....o.", ".......o.o.o....", "..o....o.o....o.", ".o.....o......o."],
      hat: ["x.x.x.x.x.x.x.x.", "x.xox.xox.x.x.xo", "x.x.x.x.x.x.x.x.", "xox.x.xox.xoxoxo"],
      open: ["..............x.", "......x........."],
      clap: ["............o...", "....o.......o..."],
    },
    bass: [[[0, "R", 3], [3, "R", 2], [6, "8", 2], [8, "R", 2], [11, "5", 3]], [[0, "R", 3], [3, "R", 2], [6, "8", 3], [10, "5", 2], [13, "R", 2]]],
  },
};

export const FRACTURE_SONG = Object.freeze({
  id: "fracture",
  label: "FRACTURE",
  key: 5,
  /** The voices of a chord sit under the tune, not around it. */
  padCentre: 59,
  chords,
  sections,
  scenes,
  gears,
  form,
  release,
  turnUp: "V",
  turnDown: "Vsus",
  grooves,
  fills: [
    { kick: ["x..X...."], snare: ["....x.xx"], ghost: ["..o.o..."] },
    { kick: ["x..x...."], snare: ["......xX"], hat: ["x.x....."] },
    { kick: ["x......."], ghost: [".o.o.ooo"], snare: ["....X..."] },
  ],
  /** Bars of the electric piano's hand, by groove. */
  comps: {
    drift: ["x...............", "......o........."],
    nod: ["x.....o.........", "...x......o.....", "x.........o.....", "...x..o........."],
    skip: ["x..o......x.....", "...x......x...o.", "x.....o...x.....", "..x...x....o...."],
    pre: ["x...............", "x...............", "x.......x.......", "x...x...x...x..."],
    run: ["x.....x.........", "...x......x.....", "x.....x.......o.", "...x......x....."],
    wide: ["x.....x...x.....", "...x......x.....", "x.....x...x.....", "...x......x...o."],
  },
  subPatch: SINE,
});
