// FRACTURE on real instruments: the song. Data only; NOT in the app until chosen.
//
// Original composition. It keeps the harmony, the grooves and the six tempo
// gears of plan B, which the owner preferred, and adds what B lacked: a written
// hook that every section turns its own way, and scenes that change who plays
// while the car holds one speed.
//
// Melodies are [step, midi, length] on a grid of 64: four chords of sixteen
// steps. When a gear gives each chord two bars the melody spreads over them, so
// the drums double their pace and the tune keeps breathing at its own.
// The idioms are common property (the minor line cliche that walks F-E-Eb-D, a
// sequence of suspended ninths that climbs by step, the fall over a Neapolitan):
// played again here, blended, and no single tune is quoted.

import { FRACTURE_NEXT, PLAN_B } from "./pieces.js";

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
];

/**
 * Who plays, phrase after phrase, while one gear holds. `lead` names the voice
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
  rush: [
    S("vocal", "whole", { comp: 0.7, strings: 0.8 }),
    S(null, "none", { arp: 0.5, comp: 0.9, choir: 0.7 }),
    S("singer", "sparse", { comp: 0.8, strings: 0.8 }),
  ],
  full: [
    S("vocal", "whole", { double: "strings", comp: 0.5, strings: 0.6 }),
    S(null, "none", { arp: 0.45, comp: 1, choir: 0.9 }),
    // The bridge: the road opens, the drums leave, the voice over the strings.
    S("vocal", "sparse", { drums: 0, comp: 0, strings: 1, choir: 1, bridge: true }),
    S("singer", "whole", { double: "strings", comp: 0.5, strings: 0.7, choir: 0.4 }),
    S(null, "none", { arp: 0.6, comp: 0.8, strings: 0.8 }),
  ],
};

export const ROAD_SONG = Object.freeze({
  ...FRACTURE_NEXT,
  id: "fracture-band",
  label: "FRACTURE",
  sections,
  scenes,
  gears: PLAN_B,
  /** Bars of the electric piano's hand, by gear groove. */
  comps: {
    drift: ["x...............", "......o........."],
    nod: ["x.....o.........", "...x......o.....", "x.........o.....", "...x..o........."],
    skip: ["x..o......x.....", "...x......x...o.", "x.....o...x.....", "..x...x....o...."],
    rush: ["x.....x.........", "...x......x.....", "x.........x.....", "......x.......o."],
    full: ["x.....x...o.....", "................", "...x......x.....", "......o........."],
  },
  /** The voices of a chord sit under the tune, not around it. */
  padCentre: 59,
});
