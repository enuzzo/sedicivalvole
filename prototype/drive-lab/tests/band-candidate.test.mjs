// The band candidate: baked instruments, one written tune, and a road that
// chooses the page. Not in the app yet; these hold what it was asked to do.
import assert from "node:assert/strict";
import test from "node:test";
import { bakeBand } from "../src/score/candidates/bake.js";
import { createBandCore } from "../src/score/candidates/band-core.js";
import { ROAD_FORM } from "../src/score/candidates/road-form.js";
import { ROAD_SONG } from "../src/score/candidates/road-song.js";

const RATE = 8000;
const BLOCK = 128;

/** Drives `[toKmh, seconds]` legs; `brake` maps seconds to a pedal depth. */
function drive(legs, { seed = 7, brake = null, onBlock = null, rate = RATE, piece = ROAD_SONG } = {}) {
  const notes = [];
  const core = createBandCore({
    sampleRate: rate, piece, seed,
    onNote: (note) => notes.push({ ...note, pad: Array.from(note.pad) }),
  });
  const left = new Float32Array(BLOCK);
  const right = new Float32Array(BLOCK);
  const seen = [];
  let from = 0;
  let seconds = 0;
  let peak = 0;
  for (const [to, length] of legs) {
    const blocks = Math.round((length * rate) / BLOCK);
    for (let block = 0; block < blocks; block += 1) {
      core.observe(from + ((to - from) * block) / blocks, BLOCK / rate);
      if (brake) core.setBrake(brake(seconds));
      core.process(left, right, BLOCK);
      seconds += BLOCK / rate;
      for (let i = 0; i < BLOCK; i += 1) {
        if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) assert.fail(`not a number at ${seconds}`);
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      }
      onBlock?.(seconds, left, right);
      const { gear, gearId, bar, section, turning, lead, form, role, tempo } = core.snapshot();
      seen.push({ seconds, gear, gearId, bar, section, turning, lead, form, role, tempo });
    }
    from = to;
  }
  return { seen, peak, notes, pages: core.snapshot().pages };
}

test("every instrument is baked whole, level and identical each time", () => {
  for (const [name, { zones }] of Object.entries(bakeBand(RATE))) {
    for (const { takes } of zones) {
      for (const { left, right, loop } of takes) {
        let sum = 0;
        for (const sample of left) { assert.ok(Number.isFinite(sample), name); sum += sample * sample; }
        assert.ok(sum > 0, `${name} is silent`);
        assert.equal(left.length, right.length);
        if (loop) assert.ok(loop.start < loop.end && loop.end <= left.length, name);
      }
    }
  }
});

test("the song is written on real chords and one shared motif", () => {
  for (const section of ROAD_SONG.sections) {
    for (const id of section.chords) assert.ok(ROAD_SONG.chords[id], id);
    let before = -1;
    for (const [step, midi, length] of section.theme) {
      assert.ok(step > before && step + length <= 64, `${section.id} at ${step}`);
      assert.ok(midi >= 64 && midi <= 80, `${section.id} sings ${midi}`);
      before = step;
    }
    // Room to breathe: no section fills its phrase with notes.
    assert.ok(section.theme.length <= 12, section.id);
  }
  for (const mood of ["hold", "rise", "fall"]) assert.ok(ROAD_SONG.sections.some((section) => section.mood === mood));
});

test("no note of the tune lands a semitone or a minor ninth from the chord", () => {
  for (const [piece, kmh] of [[ROAD_SONG, 30], [ROAD_SONG, 70], [ROAD_SONG, 125], [ROAD_FORM, 70], [ROAD_FORM, 95], [ROAD_FORM, 125]]) {
    const { notes, seen } = drive([[kmh, 6], [kmh, 70]], { piece });
    assert.ok(notes.length > 15, `only ${notes.length} notes at ${kmh}`);
    const turns = seen.filter(({ turning }) => turning);
    for (const { midi, pad, chord, part, seconds, hold } of notes) {
      if (hold < 0.35 || turns.some((now) => Math.abs(now.seconds - seconds) < 0.05)) continue;
      for (const voice of pad) assert.ok(![1, 13].includes(Math.abs(voice - midi)), `${kmh} km/h ${chord}: ${part} ${midi} over ${voice} at ${seconds}`);
    }
  }
});

test("a held speed keeps turning pages: new harmony, new voice, and the tune rests", () => {
  const { pages } = drive([[125, 12], [125, 100]]);
  const held = pages.filter(({ gear }) => gear === "full");
  assert.ok(held.length >= 6, `${held.length} pages`);
  assert.ok(new Set(held.map(({ section }) => section)).size >= 3);
  assert.ok(new Set(held.map(({ lead }) => lead)).size >= 3, held.map(({ lead }) => lead).join());
  assert.ok(held.some(({ lead }) => lead === null));
  for (let index = 1; index < held.length; index += 1) assert.notEqual(held[index].section, held[index - 1].section);
});

test("the road picks the page: harmony that climbs going up, that falls slowing down", () => {
  const mood = Object.fromEntries(ROAD_SONG.sections.map(({ id, mood: value }) => [id, value]));
  const counts = { up: { rise: 0, fall: 0 }, down: { rise: 0, fall: 0 } };
  for (const seed of [1, 2, 3, 4]) {
    const { pages, seen } = drive([[40, 5], [130, 26], [130, 14], [30, 30]], { seed });
    const down = seen.find(({ seconds }) => seconds > 47).seconds;
    for (const page of pages.slice(1)) {
      const side = page.seconds < 31 ? counts.up : page.seconds > down ? counts.down : null;
      if (side && mood[page.section] !== "hold") side[mood[page.section]] += 1;
    }
  }
  assert.ok(counts.up.rise > counts.up.fall, JSON.stringify(counts));
  assert.ok(counts.down.fall > counts.down.rise, JSON.stringify(counts));
});

test("gears still arrive only after an announced turn, on the first bar, under the ceiling", () => {
  const { seen, peak } = drive([[0, 1], [30, 6], [30, 6], [125, 14], [125, 8], [0, 8], [0, 2]]);
  let changes = 0;
  for (let index = 1; index < seen.length; index += 1) {
    const before = seen[index - 1];
    const now = seen[index];
    if (now.gear <= before.gear || before.gear === 0) continue;
    changes += 1;
    assert.equal(before.turning, "up");
    assert.equal(now.bar, 0);
  }
  assert.ok(changes >= 3, `only ${changes} arrivals`);
  assert.equal(seen.at(-1).gearId, "park");
  assert.ok(peak <= 0.64 + 1e-6, `peak ${peak}`);
});

test("braking is heard at once and never moves the composition", () => {
  const run = (depth) => {
    let energy = 0;
    let bright = 0;
    let last = 0;
    // At a real rate: the filter's corners sit above the top of an 8 kHz render.
    const { seen } = drive([[70, 6], [70, 16]], {
      rate: 24000,
      brake: (seconds) => (seconds > 16 ? depth : 0),
      onBlock: (seconds, left) => { if (seconds > 16.3 && seconds < 20) for (const value of left) { energy += value * value; bright += (value - last) ** 2; last = value; } },
    });
    return { energy, bright, form: seen.map(({ gear, section, bar, lead }) => `${gear}/${section}/${bar}/${lead}`) };
  };
  const open = run(0);
  const braked = run(1);
  assert.deepEqual(braked.form, open.form);
  assert.ok(braked.energy < open.energy, "braking never gets louder");
  assert.ok(braked.bright < open.bright * 0.6, `the top must close: ${braked.bright / open.bright}`);
  assert.ok(braked.energy > open.energy * 0.05, "the music must not drop out");
});

test("the same drive plays the same music; another seed plays it differently", () => {
  const sound = (seed) => { let sum = 0; drive([[50, 5], [50, 6]], { seed, onBlock: (_, left) => { for (let i = 0; i < BLOCK; i += 1) sum = (sum * 31 + left[i] * 1e6) % 1e9; } }); return sum; };
  assert.equal(sound(3), sound(3));
  assert.notEqual(sound(3), sound(4));
});

test("the form: the tempo stops at 130 and no chord hurries past the pre-chorus", () => {
  const { gears, sections, form, release, chords } = ROAD_FORM;
  assert.equal(Math.max(...gears.map(({ bpm }) => bpm)), 130);
  for (let index = 2; index < gears.length; index += 1) assert.ok(gears[index].bpm > gears[index - 1].bpm);
  for (const { bpm, form: formed, pace } of gears.slice(1)) {
    const bar = 240 / bpm;
    if (!formed) { assert.ok(bar > 2); continue; }
    for (const role of ["verse", "chorus"]) assert.ok(bar * pace[role] > 2, `${role} at ${bpm}`);
  }
  for (const page of [...form, ...release]) assert.ok(sections.some(({ id }) => id === page.section), page.section);
  for (const { id, chords: names, theme } of sections) {
    for (const name of names) assert.ok(chords[name], `${id} ${name}`);
    for (const [step, midi, length] of theme) assert.ok(step + length <= 64 && midi >= 64 && midi <= 80, `${id} at ${step}`);
  }
  // Every pre-chorus keeps its promise.
  form.forEach(({ role }, index) => { if (role === "pre") assert.equal(form[index + 1].role, "chorus"); });
});

test("the form: reaching the speed lands on the chorus, and holding it plays the whole song", () => {
  const { pages, seen } = drive([[125, 12], [125, 170]], { piece: ROAD_FORM });
  const held = pages.filter(({ gear }) => gear === "motorway").map(({ role }) => role);
  assert.equal(held[0], "chorus");
  for (const role of ["verse", "pre", "chorus", "bridge"]) assert.ok(held.includes(role), `${role} in ${held}`);
  held.forEach((role, index) => { if (role === "pre" && index + 1 < held.length) assert.equal(held[index + 1], "chorus"); });
  assert.ok(seen.every(({ tempo }) => tempo <= 130 + 1e-9));
});

test("the form: pulling away calls the pre-chorus, easing off a falling page", () => {
  const { pages } = drive([[70, 8], [70, 22], [87, 9], [87, 12], [70, 10], [70, 6]], { piece: ROAD_FORM });
  const during = (from, to) => pages.filter(({ seconds }) => seconds > from && seconds < to).map(({ role }) => role);
  assert.ok(during(31, 48).some((role) => role === "pre" || role === "chorus"), JSON.stringify(pages));
  const eased = drive([[125, 12], [125, 24], [100, 14], [100, 4]], { piece: ROAD_FORM }).pages;
  assert.ok(eased.some(({ seconds, role }) => seconds > 36 && role === "release"), JSON.stringify(eased));
});

/** Strength of one frequency in a buffer (Goertzel). */
const tone = (data, hertz, rate) => {
  let re = 0; let im = 0;
  for (let i = 0; i < data.length; i += 1) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / data.length); re += w * data[i] * Math.cos((2 * Math.PI * hertz * i) / rate); im += w * data[i] * Math.sin((2 * Math.PI * hertz * i) / rate); }
  return Math.hypot(re, im);
};

test("the bass is one instrument in tune, on tones of the chord only", () => {
  const rate = 8000;
  {
    const name = ROAD_FORM.bassInstrument;
    for (const { midi, takes } of bakeBand(rate)[name].zones) {
      const slice = takes[0].left.subarray(800, 800 + 12000);
      const root = 440 * 2 ** ((midi - 69) / 12);
      for (const partial of [1, 2, 3]) {
        const strength = (cents) => tone(slice, partial * root * 2 ** (cents / 1200), rate);
        const best = [-20, -15, -10, -5, 0, 5, 10, 15, 20].reduce((a, b) => (strength(b) > strength(a) ? b : a));
        assert.ok(Math.abs(best) <= 5, `${name} ${midi} partial ${partial} is ${best} cents out`);
      }
    }
  }
  for (const gear of ROAD_FORM.gears.slice(1)) {
    for (const id of new Set([gear.groove, ...Object.values(gear.grooves ?? {})])) {
      for (const [, degree] of ROAD_FORM.grooves[id].bass.flat()) assert.ok(["R", "3", "5", "8"].includes(degree), `${id} plays ${degree}`);
    }
  }
});

test("changing the bass never changes the song", () => {
  const louder = { ...ROAD_FORM, bassInstrument: undefined, bandMix: {}, patches: ROAD_SONG.patches };
  const told = [ROAD_FORM, louder].map((piece) => JSON.stringify(drive([[70, 8], [70, 10], [125, 8], [125, 12]], { piece }).pages));
  assert.equal(new Set(told).size, 1);
});
