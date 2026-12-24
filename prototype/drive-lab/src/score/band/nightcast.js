// NIGHTCAST: the band's second song. Data only; `core.js` performs it.
//
// Original composition in D minor with a Dorian window: the major fourth, G13,
// whose B natural is the light left on in a dark street. Slow, swung and lazy:
// at town speed the snare falls once a bar, so the beat weighs half its tempo.
//
// The hook is a line that FALLS (F, E, down to C and a long A) and an answer
// that RISES. FRACTURE leaps and sighs; this one comes down the stairs. The
// idioms are common property (the i-IV Dorian vamp, the inner line C-B-Bb-C#,
// the climb i-III-IV-VI), and no single tune is quoted.
//
// Shape, units and rules are those of `song.js`: chords in the key, themes as
// [step, midi, length] on a grid of 64, bass on tones of the chord only.

import { FRACTURE_SONG } from "./song.js";

const chord = (name, root, colour, { third = 3, fifth = 7, seventh = 10 } = {}) => Object.freeze({
  name, root, colour, third, fifth, seventh,
});
const MAJOR = { third: 4, seventh: 11 };
const DOMINANT = { third: 4 };

const chords = {
  i9: chord("Dm9", 0, [3, 7, 10, 14]),
  i6: chord("Dm6/9", 0, [3, 7, 9, 14], { seventh: 9 }),
  iv9: chord("Gm9", 5, [3, 7, 10, 14]),
  // The Dorian window.
  IV: chord("G13", 5, [4, 10, 14, 21], DOMINANT),
  VI: chord("Bbmaj9", 8, [4, 7, 11, 14], MAJOR),
  III: chord("Fmaj9", 3, [4, 7, 11, 14], MAJOR),
  VII: chord("C13sus", 10, [5, 10, 14, 21], { third: 5 }),
  v: chord("Am9", 7, [3, 7, 10, 14]),
  bII: chord("Ebmaj7#11", 1, [4, 7, 11, 18], MAJOR),
  Vsus: chord("A7sus", 7, [5, 10, 14, 19], { third: 5 }),
  V: chord("A7(b9b13)", 7, [4, 10, 13, 20], DOMINANT),
};

const sections = [
  // The vamp: dark, lit, dark, and a question. The tune falls, waits, falls, answers.
  {
    id: "lamp", mood: "hold", refrain: true, chords: ["i9", "IV", "VI", "Vsus"],
    theme: [
      [2, 77, 2], [4, 76, 2], [6, 72, 3], [9, 69, 10],
      [34, 77, 2], [36, 74, 2], [38, 72, 3], [41, 69, 7],
      [50, 67, 2], [52, 69, 2], [54, 71, 3], [57, 74, 7],
    ],
  },
  {
    id: "street", mood: "hold", chords: ["VI", "III", "iv9", "i9"],
    theme: [
      [2, 74, 2], [4, 72, 2], [6, 69, 3], [9, 65, 9],
      [34, 77, 2], [36, 74, 2], [38, 72, 3], [41, 69, 10],
      [56, 69, 3], [59, 72, 5],
    ],
  },
  {
    id: "open", mood: "hold", chords: ["III", "VII", "VI", "IV"],
    theme: [
      [2, 72, 2], [4, 76, 2], [6, 79, 10],
      [34, 72, 2], [36, 74, 2], [38, 77, 9],
      [50, 76, 2], [52, 74, 3], [55, 71, 9],
    ],
  },
  // Rising pages turn the hook over: three steps up into a long note, higher each time.
  {
    id: "stairs", mood: "rise", chords: ["III", "IV", "VI", "VII"],
    theme: [
      [2, 67, 2], [4, 69, 2], [6, 72, 9],
      [18, 69, 2], [20, 71, 2], [22, 74, 9],
      [34, 72, 2], [36, 74, 2], [38, 77, 9],
      [50, 74, 2], [52, 77, 2], [54, 79, 9],
    ],
  },
  {
    id: "lift", mood: "rise", chords: ["iv9", "VI", "VII", "V"],
    theme: [
      [2, 65, 2], [4, 67, 2], [6, 74, 9],
      [18, 69, 2], [20, 74, 2], [22, 77, 9],
      [34, 72, 2], [36, 77, 2], [38, 79, 9],
      [50, 73, 2], [52, 76, 2], [54, 79, 9],
    ],
  },
  // The inner line walks C, B, Bb, C#: the tune lands on every one of them.
  {
    id: "river", mood: "hold", chords: ["i9", "i6", "bII", "V"],
    theme: [
      [2, 77, 2], [4, 76, 2], [6, 72, 9],
      [18, 77, 2], [20, 76, 2], [22, 71, 9],
      [34, 77, 2], [36, 74, 2], [38, 70, 9],
      [50, 77, 2], [52, 76, 2], [54, 73, 9],
    ],
  },
  {
    id: "fall", mood: "fall", chords: ["VII", "VI", "v", "i9"],
    theme: [
      [0, 79, 6], [6, 77, 9],
      [16, 77, 6], [22, 74, 9],
      [32, 76, 6], [38, 72, 9],
      [48, 74, 6], [54, 69, 9],
    ],
  },
  {
    id: "ease", mood: "fall", chords: ["iv9", "III", "VI", "Vsus"],
    theme: [
      [0, 74, 6], [6, 69, 9],
      [16, 72, 6], [22, 67, 9],
      [32, 72, 6], [38, 65, 9],
      [48, 69, 6], [54, 64, 9],
    ],
  },
  // The chorus sings the whole hook from the downbeat over roots that climb.
  {
    id: "chorus", mood: "form", chords: ["i9", "III", "IV", "VI"],
    theme: [
      [0, 77, 3], [3, 76, 3], [6, 74, 3], [9, 69, 7],
      [16, 76, 3], [19, 72, 3], [22, 67, 9],
      [32, 77, 3], [35, 76, 3], [38, 71, 9],
      [48, 72, 3], [51, 74, 3], [54, 77, 9],
    ],
  },
  {
    id: "chorus2", mood: "form", chords: ["i9", "III", "bII", "V"],
    theme: [
      [0, 77, 3], [3, 76, 3], [6, 74, 3], [9, 69, 7],
      [16, 76, 3], [19, 72, 3], [22, 79, 9],
      [32, 77, 3], [35, 74, 3], [38, 70, 9],
      [48, 77, 3], [51, 76, 3], [54, 73, 9],
    ],
  },
];

const S = (lead, form, extra = {}) => Object.freeze({ lead, form, comp: 1, arp: 0, strings: 0.45, choir: 0, drums: 1, ...extra });
const scenes = {
  hush: [
    S(null, "none", { comp: 0.8, choir: 0.6 }),
    S("strings", "sparse", { comp: 0.8, strings: 0.35 }),
    S("vocal", "sparse", { comp: 0.6, arp: 0.25 }),
  ],
  lamp: [
    S("vocal", "whole", { strings: 0.35 }),
    S(null, "none", { arp: 0.4, choir: 0.6 }),
    S("strings", "whole", { strings: 0.3 }),
    S("singer", "sparse", { arp: 0.3, choir: 0.5 }),
  ],
  stride: [
    S("strings", "whole", { strings: 0.3 }),
    S(null, "none", { arp: 0.55, choir: 0.6 }),
    S("vocal", "whole", { strings: 0.45 }),
    S("singer", "whole", { strings: 0.45, choir: 0.4 }),
  ],
};

const SLOW = { verse: 1, pre: 1, chorus: 1, bridge: 1, release: 1 };
/** At motorway speed the verse keeps moving and only the chorus opens wide. */
const WIDE = { verse: 1, pre: 1, chorus: 2, bridge: 1, release: 1 };

const GEAR = (id, enter, bpm, groove, density, swing, extra = {}) => Object.freeze({ id, enter, bpm, groove, density, swing, ...extra });
const gears = [
  GEAR("park", 0, 70, "hush", 0, 0.6),
  GEAR("hush", 0.8, 70, "hush", 0.15, 0.6),
  GEAR("lamp", 24, 78, "lamp", 0.35, 0.6),
  GEAR("stride", 45, 87, "stride", 0.55, 0.59),
  GEAR("road", 66, 97, "run", 0.7, 0.57, { form: true, pace: SLOW, grooves: { verse: "stride", pre: "pre", chorus: "run", bridge: "run", release: "stride" } }),
  GEAR("drive", 88, 107, "run", 0.85, 0.56, { form: true, pace: WIDE, grooves: { verse: "run", pre: "pre", chorus: "far", bridge: "run", release: "stride" } }),
  GEAR("motorway", 110, 118, "far", 1, 0.55, { form: true, pace: WIDE, grooves: { verse: "run", pre: "pre", chorus: "far", bridge: "far", release: "run" } }),
];

const P = (role, section, lead, form, extra = {}) => Object.freeze({
  role, section, lead, form, comp: 0.9, arp: 0, strings: 0.45, choir: 0, drums: 1, ...extra,
});
const form = [
  P("verse", "lamp", "vocal", "whole", { strings: 0.35 }),
  P("verse", "street", "strings", "whole", { arp: 0.4, strings: 0.25 }),
  P("pre", "lift", "vocal", "whole", { strings: 0.5, comp: 0.8, arp: 0.6 }),
  P("chorus", "chorus", "vocal", "whole", { double: "strings", strings: 0.6, choir: 0.6, comp: 0.85, ride: true }),
  P("chorus", "chorus2", "vocal", "whole", { double: "strings", strings: 0.65, choir: 0.75, comp: 0.6, arp: 0.4, ride: true }),
  P("verse", "open", null, "none", { arp: 0.5, choir: 0.5, strings: 0.55 }),
  P("verse", "lamp", "singer", "whole", { strings: 0.35, arp: 0.25 }),
  P("pre", "stairs", "strings", "whole", { arp: 0.6, strings: 0.3, comp: 0.8 }),
  P("chorus", "chorus", "vocal", "whole", { double: "strings", strings: 0.6, choir: 0.7, comp: 0.85, ride: true }),
  P("bridge", "river", "vocal", "sparse", { drums: 0, comp: 0.35, strings: 0.8, choir: 0.8, bridge: true }),
  P("chorus", "chorus2", "vocal", "whole", { double: "strings", strings: 0.7, choir: 0.8, comp: 0.85, arp: 0.45, ride: true }),
];
const release = [
  P("release", "fall", "strings", "whole", { strings: 0.35, comp: 0.8 }),
  P("release", "ease", "vocal", "sparse", { strings: 0.6, arp: 0.25, comp: 0.8 }),
];

const grooves = {
  // Half time: one snare a bar, on three.
  hush: {
    drums: {
      kick: ["x...............", "x.........o....."],
      clap: ["........o.......", "........o......."],
      hat: ["....o.......o...", "..o...o...o...o."],
    },
    bass: [[[0, "R", 10]], [[0, "R", 7], [10, "5", 5]]],
  },
  lamp: {
    drums: {
      kick: ["X......o..x.....", "X.........x..o..", "X......o..x.....", "X..o......x....."],
      snare: ["........X.......", "........X......."],
      ghost: ["....o......o..o.", "...o.......o....", "....o......o..o.", "...o.......o.o.."],
      hat: ["x.o.x.o.x.o.x.o.", "x.o.x.oox.o.x.o."],
      open: ["................", "..............o."],
    },
    bass: [[[0, "R", 6], [7, "8", 2], [10, "5", 5]], [[0, "R", 5], [6, "3", 3], [10, "R", 5]]],
  },
  // The snare comes home to two and four: the same street, now with a stride.
  stride: {
    drums: {
      kick: ["X......x..x.....", "X..x......x.....", "X......x..x.....", "X..x...x......x."],
      snare: ["....X.......X...", "....X.......X..o"],
      ghost: [".......o.o......", ".o.....o.....oo.", ".......o.o....o.", ".o.......o......"],
      hat: ["x.x.x.xox.x.x.x.", "x.xox.x.x.x.x.xo"],
      open: ["................", "..........x....."],
    },
    bass: [[[0, "R", 4], [7, "R", 2], [10, "5", 4]], [[0, "R", 3], [3, "8", 3], [7, "5", 2], [10, "R", 4]]],
  },
  pre: {
    drums: {
      kick: ["X...x...X...x...", "X...x...X...x.x.", "X...X...X...X...", "X...X...X...X..."],
      snare: ["....X.......X...", "....X.......X..x", "....X.......X..o", "....X.......X..."],
      ghost: [".oo....o.oo....o", ".oo..o.o.oo..o.o", ".oo..o.x.oo..o.x", ".oo..oxoxoxxxxXX"],
      hat: ["x.xox.xox.xox.xo", "x.xox.xox.xox.xo", "xoxoxoxoxoxoxoxo", "xoxoxoxoxox....."],
      open: ["..............x.", "......x.......x."],
    },
    bass: [[0, 2, 4, 6, 8, 10, 12, 14].map((step) => [step, step === 14 ? "5" : "R", 2])],
  },
  run: {
    drums: {
      kick: ["X..x......x..x..", "X.....x...x.....", "X..x......x..x..", "X.x...x...x....."],
      snare: ["....X.......X...", "....X..o....X..o"],
      ghost: [".o.....o.o....o.", "..o....o.o......", ".o.....o.o....oo", "........oo....o."],
      hat: ["x.xox.xox.xox.xo", "xoxox.x.xoxox.x."],
      open: ["..............x.", "................"],
    },
    bass: [[[0, "R", 2], [3, "R", 3], [7, "8", 2], [10, "5", 3], [13, "R", 2]], [[0, "R", 2], [3, "5", 3], [6, "8", 3], [10, "R", 4]]],
  },
  // The kick walks on every beat and the bass runs between: here the night opens.
  far: {
    drums: {
      kick: ["X...X..xX...X...", "X...X.x.X...X..x", "X...X..xX...X...", "X...X.x.X..xX.x."],
      snare: ["....X.......X...", "....X..o....X..o", "....X.......X...", "....X..o.o..X.oo"],
      ghost: [".oo....o.o....o.", "..o....o.oo...o.", ".oo....o.o....oo", ".o....oo.oo....."],
      hat: ["xoxoxoxoxoxoxoxo", "xoxox.xoxoxox.xo"],
      open: ["......x.......x.", "..............x."],
      clap: ["................", "....o.......o..."],
    },
    bass: [
      [[0, "R", 2], [2, "R", 1], [3, "8", 2], [6, "R", 2], [8, "R", 2], [10, "R", 1], [11, "5", 2], [14, "8", 2]],
      [[0, "R", 2], [2, "R", 1], [3, "8", 2], [6, "5", 2], [8, "R", 2], [10, "R", 1], [11, "8", 2], [14, "5", 2]],
    ],
  },
};

export const NIGHTCAST_SONG = Object.freeze({
  id: "nightcast",
  label: "NIGHTCAST",
  key: 2,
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
  // A fill decorates the beat, it does not stop it: a held road must not sag.
  fills: [
    { kick: ["X..x..x."], snare: ["....X..x"], ghost: [".oo..oo."], hat: ["x.xox.x."] },
    { kick: ["X..x...."], snare: ["....X.xx"], ghost: ["..oo.o.."], hat: ["x.x.x.x."] },
    { kick: ["X..x..x."], snare: ["..x.X..X"], ghost: ["......o."], hat: ["x.x.x..."] },
  ],
  /** Under a long climb the backbeat stays and the hands close in: the pull never sags. */
  climb: {
    kick: ["X...X...X...X...", "X...X...X.X.X.X."],
    snare: ["....X.......X...", "....X..x..x.x.xx"],
    ghost: ["..o..oo...o..ooo", ".oo..oo.ox.x.x.."],
    hat: ["xoxoxoxoxoxoxoxo", "xoxoxoxoxxxxxxxx"],
  },
  /** The electric piano is this song's room: it answers itself across two bars. */
  comps: {
    hush: ["x...............", "......o........."],
    lamp: ["x.....o.........", "...x......o.....", "x.........x.....", "...x..o.......o."],
    stride: ["x......x........", "..x...x...o.....", "x......x......o.", "..x.......x....."],
    pre: ["x.......x.......", "x.......x.......", "x...x...x...x...", "x...x...x...x..."],
    run: ["x..x......x.....", "..x...x.......x.", "x..x......x...o.", "..x...x...x....."],
    // At speed it leans on the off-beats and leaves the tune room: three touches.
    far: ["x..x......o.....", "..o...x...x.....", "x..x......x.....", "...x..o...x....."],
  },
  /** A little more of the tune, a longer room, and more wind under a climb. */
  mix: { keys: 0.72, lead: 0.76, room: 0.46, wind: 0.42 },
  /** FRACTURE's parked field, a minor third down. */
  park: { transpose: -3, names: ["Dm9", "Bbmaj9", "F6/9", "C6/9", "Am7", "Dm11"] },
  subPatch: FRACTURE_SONG.subPatch,
});
