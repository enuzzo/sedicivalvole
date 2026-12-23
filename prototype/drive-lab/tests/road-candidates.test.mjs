// The candidate scores are not in the app yet; these hold what the listening
// brief asks of them whichever one the owner chooses.
import assert from "node:assert/strict";
import test from "node:test";
import { CANDIDATES, PLAN_A, PLAN_B, PLAN_C } from "../src/score/candidates/pieces.js";
import { bassNote, bassRoot, leadVoices } from "../src/score/band/voicing.js";
import { createRoadCore } from "../src/score/candidates/road-core.js";

const RATE = 24000;
const BLOCK = 128;

function drive(entry, legs) {
  const core = createRoadCore({ sampleRate: RATE, ...entry });
  const left = new Float32Array(BLOCK);
  const right = new Float32Array(BLOCK);
  const seen = [];
  let from = 0;
  let peak = 0;
  for (const [to, seconds] of legs) {
    const blocks = Math.round((seconds * RATE) / BLOCK);
    for (let index = 0; index < blocks; index += 1) {
      core.observe(from + ((to - from) * index) / blocks, BLOCK / RATE);
      core.process(left, right, BLOCK);
      for (const sample of left) {
        assert.ok(Number.isFinite(sample));
        peak = Math.max(peak, Math.abs(sample));
      }
      seen.push(core.snapshot());
    }
    from = to;
  }
  return { seen, peak };
}

for (const [name, { piece, plan }] of Object.entries(CANDIDATES)) {
  test(`${name}: every bar is written in full and names real chords`, () => {
    for (const { groove } of plan.slice(1)) assert.ok(piece.grooves[groove], `no groove ${groove}`);
    for (const groove of Object.values(piece.grooves)) {
      for (const bars of [...Object.values(groove.drums), groove.stab ?? [], groove.keys ?? []]) {
        for (const bar of bars) assert.match(bar, /^[Xxo.]{16}$/);
      }
    }
    for (const fill of piece.fills) for (const [bar] of Object.values(fill)) assert.match(bar, /^[Xxo.]{8}$/);
    for (const section of piece.sections) for (const id of section.chords) assert.ok(piece.chords[id], id);
  });

  test(`${name}: led voices never beat, hold common tones and stay in range`, () => {
    const notes = Int32Array.from([60, 63, 67, 70]);
    const out = new Int32Array(4);
    let moved = 0;
    let count = 0;
    for (const gear of plan.slice(1)) {
      const key = piece.key + (gear.transpose ?? 0);
      for (const id of [...piece.sections.flatMap((section) => section.chords), piece.turnUp, piece.turnDown]) {
        const chord = piece.chords[id];
        leadVoices(key + chord.root, chord.colour, notes, piece.padCentre + (gear.lift ?? 0), out);
        const root = bassRoot(key + chord.root);
        for (let a = 0; a < 4; a += 1) {
          assert.ok(out[a] >= 48 && out[a] <= 86, `${id} voices ${out[a]}`);
          assert.ok(Math.abs(out[a] - root) !== 13 && Math.abs(out[a] - root) !== 1);
          for (let b = 0; b < a; b += 1) assert.ok(![0, 1, 13].includes(Math.abs(out[a] - out[b])), `${id}: ${[...out]}`);
          moved += Math.abs(out[a] - notes[a]);
          count += 1;
        }
        notes.set(out);
      }
    }
    // The live score moves 5.2 semitones a voice; led voices move under three.
    assert.ok(moved / count < 3, `voices move ${moved / count} semitones on average`);
  });

  test(`${name}: every written bass note is a chord tone or an approach`, () => {
    for (const groove of Object.values(piece.grooves)) {
      for (const [, degree, length] of (groove.bass ?? []).flat()) {
        assert.ok(length > 0);
        for (const chord of Object.values(piece.chords)) {
          const root = bassRoot(piece.key + chord.root);
          const note = bassNote(degree, chord, root, bassRoot(piece.key));
          if (degree === "A") continue;
          const tones = [0, chord.third, chord.fifth, chord.seventh].map((tone) => tone % 12);
          assert.ok(tones.includes((((note - root) % 12) + 12) % 12), `${chord.name} ${degree}`);
        }
      }
    }
  });
}

test("a gear only arrives after an announced turn, on the first bar of a phrase", () => {
  const { seen, peak } = drive(CANDIDATES["fracture-b"], [[0, 1], [30, 6], [30, 6], [125, 14], [125, 8]]);
  let changes = 0;
  for (let index = 1; index < seen.length; index += 1) {
    const before = seen[index - 1];
    const now = seen[index];
    if (now.gear === before.gear || before.gear === 0) continue;
    changes += 1;
    assert.equal(before.turning, "up");
    assert.equal(now.bar, 0);
    assert.equal(now.section === before.section, false);
  }
  assert.ok(changes >= 3, `only ${changes} arrivals`);
  assert.equal(seen.at(-1).gearId, "full");
  assert.ok(peak <= 0.64 + 1e-6);
});

test("a short brake changes no gear; a settled one steps down; a stop is PARK", () => {
  const brake = drive(CANDIDATES["fracture-b"], [[70, 8], [70, 14], [50, 1], [70, 1], [70, 4]]).seen;
  const settled = brake.slice(-1)[0].gear;
  assert.ok(brake.slice(-Math.round((6 * RATE) / BLOCK)).every(({ gear }) => gear === settled));
  const slow = drive(CANDIDATES["fracture-b"], [[70, 8], [70, 6], [28, 3], [28, 10], [0, 3], [0, 2]]).seen;
  assert.ok(slow.some(({ turning }) => turning === "down"));
  assert.equal(slow.at(-1).gearId, "park");
});

test("speed jitter at a threshold never moves the gear back and forth", () => {
  const core = createRoadCore({ sampleRate: RATE, ...CANDIDATES["fracture-b"] });
  const left = new Float32Array(BLOCK);
  let changes = 0;
  let previous = 0;
  for (let index = 0; index < (40 * RATE) / BLOCK; index += 1) {
    core.observe(45 + Math.sin(index / 30) * 2, BLOCK / RATE);
    core.process(left, left, BLOCK);
    const { gear } = core.snapshot();
    if (gear !== previous) changes += 1;
    previous = gear;
  }
  assert.ok(changes <= 3, `${changes} changes`);
});

test("the three plans share one composition and differ only as declared", () => {
  assert.deepEqual(PLAN_B.map(({ bpm, enter }) => [bpm, enter]), PLAN_C.map(({ bpm, enter }) => [bpm, enter]));
  assert.ok(PLAN_A.at(-1).bpm / PLAN_A.at(-2).bpm === 2, "A doubles the grid, not the tempo");
  for (let index = 2; index < PLAN_B.length; index += 1) {
    const ratio = PLAN_B[index].bpm / PLAN_B[index - 1].bpm;
    assert.ok(ratio > 1.12 && ratio < 1.18, `step ${index} is ${ratio}`);
  }
});

test("braking darkens the sound, keeps the harmony audible and never moves the composition", () => {
  const run = (depth) => {
    const core = createRoadCore({ sampleRate: RATE, ...CANDIDATES["fracture-b"] });
    const left = new Float32Array(BLOCK);
    const right = new Float32Array(BLOCK);
    const form = [];
    let energy = 0;
    const blocks = Math.round((24 * RATE) / BLOCK);
    for (let block = 0; block < blocks; block += 1) {
      core.observe(70, BLOCK / RATE);
      if (block > blocks / 2) core.setBrake(depth);
      core.process(left, right, BLOCK);
      const { gear, bar, section } = core.snapshot();
      form.push(`${gear}/${section}/${bar}`);
      if (block > blocks * 0.6) for (const value of left) energy += value * value;
    }
    return { form, energy };
  };
  const open = run(0);
  const braked = run(1);
  assert.deepEqual(braked.form, open.form);
  assert.ok(braked.energy < open.energy, "braking must be heard");
  assert.ok(braked.energy > open.energy * 0.05, "the music must not drop out");
});
