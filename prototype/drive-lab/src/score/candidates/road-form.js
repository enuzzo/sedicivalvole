// FRACTURE as a song with a form: the band, its tune and its low gears, under a
// tempo that stops at 130. Data only; NOT in the app until chosen.
//
// The owner heard the reference (`road-song.js`) go wrong around 130: there the
// chords changed every 1.8 s, faster than anywhere else on the climb, over a
// groove written for 112, and the next gear suddenly halved them. So the tempo
// now follows the speed only to 130 BPM at motorway speed, and what grows above
// 66 km/h is the form: verse, pre-chorus, chorus, bridge.
//
// The road conducts that form. Accelerating goes to the pre-chorus; arriving
// lands on the first chorus, the one with a second half; easing off turns to a falling page and then a verse.

import { synthParams, WAVEFORM } from "../dsp/synth-voice.js";
import { ROAD_SONG } from "./road-song.js";

/** Bars each chord lasts. Only the pre-chorus hurries: that is its job. */
const SLOW = { verse: 1, pre: 1, chorus: 1, bridge: 1, release: 1 };
const WIDE = { verse: 2, pre: 1, chorus: 2, bridge: 1, release: 1 };

const [parked, drift, nod, skip, , rush, full] = ROAD_SONG.gears;
const gears = [
  parked,
  drift,
  { ...nod, bpm: 94 },
  { ...skip, bpm: 104 },
  { ...skip, id: "road", enter: 66, bpm: 114, density: 0.65, swing: 0.54, form: true, pace: SLOW, grooves: { verse: "skip", pre: "pre", chorus: "run", bridge: "run", release: "skip" } },
  { ...rush, id: "drive", bpm: 122, groove: "run", swing: 0.53, form: true, pace: WIDE, barsPerChord: undefined, grooves: { verse: "run", pre: "pre", chorus: "run", bridge: "run", release: "skip" } },
  { ...full, id: "motorway", bpm: 130, groove: "wide", swing: 0.52, form: true, pace: WIDE, barsPerChord: undefined, grooves: { verse: "run", pre: "pre", chorus: "wide", bridge: "wide", release: "run" } },
].map(Object.freeze);

/** The chorus: the hook, then its answer. Two endings, one that rests, one that asks. */
const chorusA = {
  id: "chorus", mood: "form", chords: ["VI", "VII", "i9", "III"],
  theme: [
    [0, 72, 3], [3, 80, 3], [6, 77, 6], [12, 75, 4],
    [16, 77, 6], [22, 75, 3], [25, 70, 7],
    [32, 72, 3], [35, 80, 3], [38, 79, 6], [44, 77, 4],
    [48, 79, 6], [54, 75, 9],
  ],
};
const chorusB = {
  id: "chorus2", mood: "form", chords: ["VI", "VII", "iv9", "V"],
  theme: [
    [0, 72, 3], [3, 80, 3], [6, 77, 6], [12, 75, 4],
    [16, 77, 6], [22, 80, 9],
    [32, 80, 3], [35, 77, 3], [38, 73, 6], [44, 75, 4],
    [48, 72, 6], [54, 76, 9],
  ],
};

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
const walking = {
  drift: [[[0, "R", 9]], [[0, "R", 7], [10, "5", 5]]],
  nod: [[[0, "R", 6], [10, "R", 4]], [[0, "R", 6], [10, "5", 5]]],
  skip: [[[0, "R", 3], [6, "R", 3], [10, "5", 4]], [[0, "R", 3], [6, "8", 2], [10, "5", 5]]],
};

const grooves = {
  ...Object.fromEntries(Object.entries(ROAD_SONG.grooves).map(([name, groove]) => [name, walking[name] ? { ...groove, bass: walking[name] } : groove])),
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

export const ROAD_FORM = Object.freeze({
  ...ROAD_SONG,
  id: "fracture-form",
  sections: [...ROAD_SONG.sections, chorusA, chorusB],
  gears,
  grooves,
  bassInstrument: "round",
  bandMix: { sub: 0.35, mid: 0, finger: 0.42 },
  patches: { ...ROAD_SONG.patches, sub: SINE },
  form,
  release,
  comps: {
    ...ROAD_SONG.comps,
    pre: ["x...............", "x...............", "x.......x.......", "x...x...x...x..."],
    run: ["x.....x.........", "...x......x.....", "x.....x.......o.", "...x......x....."],
    wide: ["x.....x...x.....", "...x......x.....", "x.....x...x.....", "...x......x...o."],
  },
});
