// Listening candidates for the combustion voices (December 22, 2026).
//
// Each one is the published synthesizer plus the `refine` switches of ./dsp.js.
// Without a candidate those switches are off and the published render is
// bit-identical, so a candidate can only be heard in the protected Engine LAB.
// Bump a candidate's `revision` whenever its numbers change: saved listening
// notes carry it. Nothing here is accepted until the owner has listened.
const RASP = { steepen: 45, open: 1.4, jet: 0.3, lift: 0.3 };
const TORQUE = { gasUp: 0.3, gasDown: 0.7, wallUp: 30, wallDown: 60, thump: 5 };
const candidate = (id, revision, label, refine, summary, listen) =>
  Object.freeze({ id, revision, label, refine: Object.freeze(refine), summary, listen: Object.freeze(listen) });

export const COMBUSTION_CANDIDATES = Object.freeze([
  candidate("v9-rasp", 1, "Rasp", RASP,
    "Strong pulses sharpen as they travel down the pipe, so the edge is made of engine notes and less of noise.",
    ["80–130 km/h: more metal and less breath when pulling hard", "City and lifts: should be almost the published sound"]),
  candidate("v9-torque", 1, "Torque", TORQUE,
    "The headers heat with the pedal in a third of a second, and torque coming back after a shift lands in the body.",
    ["Each upshift: one soft push in the chest, never a knock", "0:11 and 0:18: the tone opens with the pedal and settles on the lift"]),
  candidate("v9-full", 1, "Rasp + Torque", { ...RASP, ...TORQUE },
    "Both changes together: the proposed successor of v8.",
    ["Whole route: is it still the engine you accepted, only more alive?", "Return to 0: no boom and no rattle under braking"]),
]);

export function combustionCandidate(id) {
  const found = COMBUSTION_CANDIDATES.find(item => item.id === id);
  if (!found) throw new RangeError(`Unknown combustion candidate: ${id}`);
  return found;
}
