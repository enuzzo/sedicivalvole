// The band: baked instruments, written songs, and a road that conducts them.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { bakeBand, bakeInstrument } from "../src/score/band/bake.js";
import { BAND_VOICES, createBandCore } from "../src/score/band/core.js";
import { BAND_INSTRUMENTS, FIRST_INSTRUMENTS } from "../src/score/band/order.js";
import { BAND_SONG_LABELS } from "../src/score/band/song-names.js";
import { FRACTURE_SONG } from "../src/score/band/song.js";
import { BAND_SONGS } from "../src/score/band/songs.js";
import { createBandSupply, instrumentBuffers, takeBand, warmBand } from "../src/score/band/supply.js";

const RATE = 8000;
const BLOCK = 128;

/** Drives `[toKmh, seconds]` legs; `brake` maps seconds to a pedal depth. */
function drive(legs, { seed = 7, brake = null, onBlock = null, rate = RATE, bank = bakeBand(rate), piece = FRACTURE_SONG, startKmh = 0 } = {}) {
  const notes = [];
  const core = createBandCore({
    sampleRate: rate, piece, bank, seed, startKmh,
    onNote: (note) => notes.push({ ...note, pad: Array.from(note.pad) }),
  });
  const left = new Float32Array(BLOCK);
  const right = new Float32Array(BLOCK);
  const seen = [];
  let from = startKmh;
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

/** What holds for one song of the band holds for all of them. */
const eachSong = (name, run) => {
  for (const song of Object.values(BAND_SONGS)) {
    test(`${song.label}: ${name}`, () => run(song, (legs, options) => drive(legs, { piece: song, ...options })));
  }
};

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

eachSong("the song is written on real chords and one shared motif", (song, drive) => {
  for (const section of song.sections) {
    for (const id of section.chords) assert.ok(song.chords[id], id);
    let before = -1;
    for (const [step, midi, length] of section.theme) {
      assert.ok(step > before && step + length <= 64, `${section.id} at ${step}`);
      assert.ok(midi >= 64 && midi <= 80, `${section.id} sings ${midi}`);
      before = step;
    }
    // Room to breathe: no section fills its phrase with notes.
    assert.ok(section.theme.length <= (section.id.startsWith("chorus") ? 13 : 12), section.id);
  }
  for (const mood of ["hold", "rise", "fall"]) assert.ok(song.sections.some((section) => section.mood === mood));
});

eachSong("no note of the tune lands a semitone or a minor ninth from the chord", (song, drive) => {
  for (const kmh of [10, 30, 55, 70, 95, 125]) {
    const { notes, seen } = drive([[kmh, 6], [kmh, 70]]);
    assert.ok(notes.length > 10, `only ${notes.length} notes at ${kmh}`);
    const turns = seen.filter(({ turning }) => turning);
    for (const { midi, pad, chord, part, seconds, hold } of notes) {
      if (hold < 0.35 || turns.some((now) => Math.abs(now.seconds - seconds) < 0.05)) continue;
      for (const voice of pad) assert.ok(![1, 13].includes(Math.abs(voice - midi)), `${kmh} km/h ${chord}: ${part} ${midi} over ${voice} at ${seconds}`);
    }
  }
});

eachSong("a held speed keeps turning pages: new harmony, new voice, and the tune rests", (song, drive) => {
  const { pages } = drive([[55, 12], [55, 100]]);
  const held = pages.filter(({ gear }) => gear === song.gears[3].id);
  assert.ok(held.length >= 6, `${held.length} pages`);
  assert.ok(new Set(held.map(({ section }) => section)).size >= 3);
  assert.ok(new Set(held.map(({ lead }) => lead)).size >= 3, held.map(({ lead }) => lead).join());
  assert.ok(held.some(({ lead }) => lead === null));
  for (let index = 1; index < held.length; index += 1) assert.notEqual(held[index].section, held[index - 1].section);
});

eachSong("the road picks the page: harmony that climbs going up, that falls slowing down", (song, drive) => {
  const mood = Object.fromEntries(song.sections.map(({ id, mood: value }) => [id, value]));
  const counts = { up: { rise: 0, fall: 0 }, down: { rise: 0, fall: 0 } };
  for (const seed of [1, 2, 3, 4]) {
    const { pages, seen } = drive([[10, 5], [62, 26], [62, 14], [4, 30]], { seed });
    const down = seen.find(({ seconds }) => seconds > 47).seconds;
    for (const page of pages.slice(1)) {
      const side = page.seconds < 31 ? counts.up : page.seconds > down ? counts.down : null;
      if (side && mood[page.section] !== "hold") side[mood[page.section]] += 1;
    }
  }
  assert.ok(counts.up.rise > counts.up.fall, JSON.stringify(counts));
  assert.ok(counts.down.fall > counts.down.rise, JSON.stringify(counts));
});

eachSong("gears still arrive only after an announced turn, on the first bar, under the ceiling", (song, drive) => {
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

eachSong("braking is heard at once and never moves the composition", (song, drive) => {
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

eachSong("the same drive plays the same music; another seed plays it differently", (song, drive) => {
  const sound = (seed) => { let sum = 0; drive([[50, 5], [50, 6]], { seed, onBlock: (_, left) => { for (let i = 0; i < BLOCK; i += 1) sum = (sum * 31 + left[i] * 1e6) % 1e9; } }); return sum; };
  assert.equal(sound(3), sound(3));
  assert.notEqual(sound(3), sound(4));
});

eachSong("the form: the tempo stays under 130 and no chord hurries past the pre-chorus", (song, drive) => {
  const { gears, sections, form, release, chords } = song;
  assert.ok(Math.max(...gears.map(({ bpm }) => bpm)) <= 130);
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

eachSong("the form: reaching the speed lands on the chorus, and holding it plays the whole song", (song, drive) => {
  const { pages, seen } = drive([[125, 12], [125, 170]]);
  const held = pages.filter(({ gear }) => gear === song.gears.at(-1).id).map(({ role }) => role);
  assert.equal(held[0], "chorus");
  for (const role of ["verse", "pre", "chorus", "bridge"]) assert.ok(held.includes(role), `${role} in ${held}`);
  held.forEach((role, index) => { if (role === "pre" && index + 1 < held.length) assert.equal(held[index + 1], "chorus"); });
  assert.ok(seen.every(({ tempo }) => tempo <= 130 + 1e-9));
});

eachSong("the form: pulling away calls the pre-chorus, easing off a falling page", (song, drive) => {
  // A pull that lasts longer than one page always meets a page turn.
  const pull = Math.ceil(960 / song.gears.find(({ form }) => form).bpm) + 1;
  const { pages } = drive([[70, 8], [70, 22], [87, pull], [87, 12], [70, 10], [70, 6]]);
  const during = (from, to) => pages.filter(({ seconds }) => seconds > from && seconds < to).map(({ role }) => role);
  assert.ok(during(31, 39 + pull).some((role) => role === "pre" || role === "chorus"), JSON.stringify(pages));
  const eased = drive([[125, 12], [125, 24], [100, 14], [100, 4]]).pages;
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
    const name = "round";
    for (const { midi, takes } of bakeBand(rate)[name].zones) {
      const slice = Float32Array.from(takes[0].left.subarray(800, 800 + 12000));
      const root = 440 * 2 ** ((midi - 69) / 12);
      for (const partial of [1, 2, 3]) {
        const strength = (cents) => tone(slice, partial * root * 2 ** (cents / 1200), rate);
        const best = [-20, -15, -10, -5, 0, 5, 10, 15, 20].reduce((a, b) => (strength(b) > strength(a) ? b : a));
        assert.ok(Math.abs(best) <= 5, `${name} ${midi} partial ${partial} is ${best} cents out`);
      }
    }
  }
  for (const song of Object.values(BAND_SONGS)) {
    for (const gear of song.gears.slice(1)) {
      for (const id of new Set([gear.groove, ...Object.values(gear.grooves ?? {})])) {
        assert.ok(song.comps[id], `${song.id} has no chords for ${id}`);
        for (const [, degree] of song.grooves[id].bass.flat()) assert.ok(["R", "3", "5", "8"].includes(degree), `${song.id} ${id} plays ${degree}`);
      }
    }
  }
});

/** One 32-bit hash of the left channel, for a render that must not move. */
const print = (options) => {
  let hash = 0x811c9dc5;
  drive([[0, 1], [30, 5], [125, 14], [125, 10], [45, 6]], { ...options, onBlock: (_, left) => { for (const word of new Uint32Array(left.buffer)) hash = Math.imul(hash ^ word, 0x01000193) >>> 0; } });
  return hash;
};

test("NIGHTCAST is another song, not FRACTURE in another key", () => {
  const { fracture, nightcast } = BAND_SONGS;
  assert.deepEqual(Object.keys(BAND_SONG_LABELS), Object.keys(BAND_SONGS));
  for (const [id, song] of Object.entries(BAND_SONGS)) { assert.equal(song.id, id); assert.equal(song.label, BAND_SONG_LABELS[id]); }
  const steps = (song) => new Set(song.sections.map(({ theme }) => theme.slice(1).map(([, midi], index) => midi - theme[index][1]).join()));
  const known = steps(fracture);
  for (const line of steps(nightcast)) assert.ok(!known.has(line), `borrowed line ${line}`);
  const roots = (song) => new Set(song.sections.map(({ chords }) => chords.map((name) => song.chords[name].root).join()));
  const walked = roots(fracture);
  assert.ok([...roots(nightcast)].filter((line) => !walked.has(line)).length >= 8);
  // Heavier and slower from the first gear to the last.
  nightcast.gears.forEach(({ bpm }, index) => assert.ok(bpm < fracture.gears[index].bpm, `gear ${index}`));
  // The hook comes down where FRACTURE's leaps up.
  const [first, second] = nightcast.sections.find(({ refrain }) => refrain).theme;
  assert.ok(second[1] < first[1]);
  const parked = createBandCore({ sampleRate: RATE, piece: nightcast });
  assert.equal(parked.report().chord, "Dm9");
  assert.notEqual(print({ piece: fracture }), print({ piece: nightcast }));
});

test("a song that begins on the move starts in the gear of the road, at its first page", () => {
  for (const piece of Object.values(BAND_SONGS)) {
    const { seen, pages } = drive([[125, 20]], { piece, startKmh: 125 });
    assert.equal(seen[0].gearId, piece.gears.at(-1).id);
    assert.equal(pages[0].section, piece.form[0].section);
    assert.equal(drive([[30, 4]], { piece, startKmh: 30 }).seen[0].gearId, piece.gears[2].id);
  }
});


test("the baked band is light: sixteen bits, the dark instruments at half rate, buffers shared once", () => {
  const { rate, zones } = bakeInstrument("round");
  assert.equal(rate, 24000);
  assert.equal(bakeInstrument("kick").rate, 48000);
  assert.ok(zones.every(({ takes }) => takes.every(({ left, scale }) => left instanceof Int16Array && scale > 0)));
  // A mono take gives its buffer away once: twice would make the transfer throw.
  assert.equal(new Set(instrumentBuffers({ zones })).size, instrumentBuffers({ zones }).length);
  assert.deepEqual([...BAND_INSTRUMENTS].sort(), Object.keys(bakeBand(RATE)).sort());
});

test("the music does not wait: the park plays with no instruments, and each one joins late", () => {
  const core = createBandCore({ sampleRate: RATE, piece: FRACTURE_SONG });
  const left = new Float32Array(BLOCK);
  const right = new Float32Array(BLOCK);
  const play = (kmh, seconds) => {
    let sum = 0;
    for (let block = 0; block < (seconds * RATE) / BLOCK; block += 1) {
      core.observe(kmh, BLOCK / RATE);
      core.process(left, right, BLOCK);
      for (const value of left) { assert.ok(Number.isFinite(value)); sum += value * value; }
    }
    return Math.sqrt(sum / (seconds * RATE));
  };
  assert.ok(play(0, 6) > 1e-4, "PARK is audible at once");
  assert.equal(core.report().instruments, 0);
  const bare = play(50, 12);
  for (const [name, instrument] of Object.entries(bakeBand(RATE))) core.load(name, instrument);
  assert.equal(core.report().instruments, BAND_INSTRUMENTS.length);
  assert.ok(play(50, 12) > bare * 1.5, "the band is heard once it is there");
});

test("PARK is clockless in the interface and returns to its level after a fast drive", () => {
  const level = { before: 0, after: 0 };
  const count = { before: 0, after: 0 };
  drive([[0, 16], [120, 10], [120, 20], [0, 8], [0, 30]], {
    onBlock: (seconds, left) => {
      const side = seconds > 6 && seconds < 16 ? "before" : seconds > 70 ? "after" : null;
      if (side) for (const value of left) { level[side] += value * value; count[side] += 1; }
    },
  });
  const db = 10 * Math.log10((level.after / count.after) / (level.before / count.before));
  assert.ok(Math.abs(db) < 3, `PARK came back ${db.toFixed(1)} dB away`);
  const core = createBandCore({ sampleRate: RATE, piece: FRACTURE_SONG });
  core.observe(0, 0.1);
  const parked = core.report();
  assert.equal(parked.motionLane, "PARK");
  assert.equal(parked.perceivedTempo, null);
  assert.equal(parked.beat, false);
  assert.deepEqual(parked.activeLanes, ["atmosphere"]);
});

test("what the worklet reports stays small however long the drive is", () => {
  const core = createBandCore({ sampleRate: RATE, piece: FRACTURE_SONG, bank: bakeBand(RATE) });
  const left = new Float32Array(BLOCK);
  const right = new Float32Array(BLOCK);
  let most = 0;
  for (let block = 0; block < (240 * RATE) / BLOCK; block += 1) {
    core.observe(60 + 60 * Math.sin(block / 300), BLOCK / RATE);
    core.process(left, right, BLOCK);
    if (block % 200 === 0) most = Math.max(most, JSON.stringify(core.report()).length);
  }
  assert.ok(most < 800, `${most} characters`);
  assert.ok(core.snapshot().pages.length <= 64);
  const report = core.report();
  assert.equal(report.scoreId, "fracture");
  assert.ok(report.tempo >= 84 && report.tempo <= 130);
});

test("every voice of the preview is heard on a stopped car, then leaves it quiet again", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const offered = [...app.slice(app.indexOf("const SCORE_VOICES"), app.indexOf("];", app.indexOf("const SCORE_VOICES"))).matchAll(/id: "(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(offered, BAND_VOICES);
  const rate = 24000; // the hats live above the top of an 8 kHz render
  const render = (voice) => {
    const core = createBandCore({ sampleRate: rate, piece: FRACTURE_SONG, bank: bakeBand(rate) });
    const right = new Float32Array(BLOCK);
    const out = [];
    for (let block = 0; block < (15 * rate) / BLOCK; block += 1) {
      if (block === Math.round((9 * rate) / BLOCK) && voice) assert.equal(core.audition(voice), true, voice);
      const left = new Float32Array(BLOCK);
      core.observe(0, BLOCK / rate);
      core.process(left, right, BLOCK);
      out.push(left);
    }
    return out;
  };
  // The park is the same in every run, so what differs is the voice alone.
  const quiet = render(null);
  const apart = (blocks, from, to) => {
    let peak = 0;
    for (let block = Math.round((from * rate) / BLOCK); block < (to * rate) / BLOCK; block += 1) for (let i = 0; i < BLOCK; i += 1) peak = Math.max(peak, Math.abs(blocks[block][i] - quiet[block][i]));
    return peak;
  };
  for (const voice of BAND_VOICES) {
    const played = render(voice);
    assert.ok(apart(played, 9, 10) > 0.02, `${voice} peaks at ${apart(played, 9, 10)}`);
    assert.ok(apart(played, 14, 15) < 0.004, `${voice} does not end: ${apart(played, 14, 15)}`);
  }
  assert.equal(createBandCore({ sampleRate: rate, piece: FRACTURE_SONG }).audition("nobody"), false);
});

/** A worker that says what it is told to. */
function fakeWorker() {
  return { terminated: 0, terminate() { this.terminated += 1; }, say(data) { this.onmessage({ data }); } };
}

test("the supply keeps what is baked before the player exists, then passes the rest on", async () => {
  const worker = fakeWorker();
  const supply = createBandSupply({ createWorker: () => worker, first: ["kick", "round"] });
  let standing = false;
  void supply.first.then(() => { standing = true; });
  worker.say({ name: "kick", instrument: 1 });
  const heard = [];
  supply.serve((name) => heard.push(name));
  assert.deepEqual(heard, ["kick"]);
  await null;
  assert.equal(standing, false);
  worker.say({ name: "round", instrument: 2 });
  await supply.first;
  worker.say({ name: "piano", instrument: 3 });
  assert.deepEqual(heard, ["kick", "round", "piano"]);
  worker.say({ done: true });
  assert.equal(worker.terminated, 1);
});

test("a worker that cannot start or dies is reported once, and never reused", () => {
  const failures = [];
  createBandSupply({ createWorker: () => { throw new Error("no workers here"); } }).serve(() => {}, (error) => failures.push(error.message));
  const worker = fakeWorker();
  const supply = createBandSupply({ createWorker: () => worker });
  supply.serve(() => {}, (error) => failures.push(error.message));
  worker.onerror({ message: "out of memory" });
  worker.onerror({ message: "again" });
  assert.deepEqual(failures, ["no workers here", "out of memory"]);
  let made = 0;
  const createWorker = () => { made += 1; if (made === 1) throw new Error("first"); return fakeWorker(); };
  warmBand({ createWorker });
  const taken = takeBand({ createWorker });
  assert.equal(taken.failed, null);
  warmBand({ createWorker });
  warmBand({ createWorker });
  assert.equal(made, 3, "the intro starts one supply");
  takeBand({ createWorker });
  assert.equal(made, 3, "and the engine takes that one");
  assert.ok(FIRST_INSTRUMENTS.length < BAND_INSTRUMENTS.length);
});

test("the worklet plays the band, takes instruments by message and mutes", async () => {
  const previous = { base: globalThis.AudioWorkletProcessor, register: globalThis.registerProcessor, rate: globalThis.sampleRate };
  let Processor = null;
  globalThis.sampleRate = RATE;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = { sent: [], postMessage: (message) => this.port.sent.push(message) }; } };
  globalThis.registerProcessor = (_name, constructor) => { Processor = constructor; };
  try {
    await import("../src/score/worklet/score-processor.js");
    const processor = new Processor();
    const say = (type, payload) => processor.port.onmessage({ data: { type, payload } });
    const output = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
    const play = (seconds) => {
      let sum = 0;
      for (let block = 0; block < (seconds * RATE) / BLOCK; block += 1) { processor.process([], [output]); for (const value of output[0]) sum += value * value; }
      return sum;
    };
    for (const [name, instrument] of Object.entries(bakeBand(RATE))) say("INSTRUMENT", { name, instrument });
    say("SPEED", { speed: 70 });
    assert.ok(play(10) > 0);
    const { type, payload } = processor.port.sent.at(-1);
    assert.equal(type, "SNAPSHOT");
    assert.equal(payload.motionLane, "DRIVE");
    assert.equal(payload.instruments, BAND_INSTRUMENTS.length);

    // Another song: the old one leaves, the new one enters with the same instruments.
    const said = (from) => processor.port.sent.slice(from).map(({ payload: { scoreId } }) => scoreId);
    let mark = processor.port.sent.length;
    say("SONG", { id: "nightcast" });
    play(0.3);
    assert.deepEqual([...new Set(said(mark))], ["fracture"], "it is still leaving");
    assert.ok(play(3) > 0);
    const { payload: next } = processor.port.sent.at(-1);
    assert.equal(next.scoreId, "nightcast");
    assert.equal(next.gearId, BAND_SONGS.nightcast.gears.find(({ enter }) => enter === 66).id, "it starts at the speed of the car");
    assert.equal(next.instruments, BAND_INSTRUMENTS.length, "no instrument is asked for twice");
    // Changing one's mind before the old song has left brings it back untouched.
    const { core } = processor;
    say("SONG", { id: "fracture" });
    play(0.2);
    say("SONG", { id: "nightcast" });
    mark = processor.port.sent.length;
    play(2);
    assert.equal(processor.core, core);
    assert.deepEqual([...new Set(said(mark))], ["nightcast"]);
    assert.equal(processor.songGain, 1);
    say("SONG", { id: "nobody" });
    play(1);
    assert.equal(processor.core, core, "an unknown song changes nothing");
    // A late instrument reaches the song that is playing.
    say("INSTRUMENT", { name: "ride", instrument: bakeInstrument("ride", RATE) });
    assert.ok(processor.core.bank().ride.zones.length > 0);
    // Told before its first block, a new processor never plays the other song.
    const fresh = new Processor();
    fresh.port.onmessage({ data: { type: "SONG", payload: { id: "nightcast" } } });
    fresh.process([], [output]);
    assert.deepEqual([...new Set(fresh.port.sent.map(({ payload: { scoreId } }) => scoreId))], ["nightcast"]);

    say("MUTE", { muted: true });
    play(1);
    assert.ok(play(1) < 1e-6, "muted is silent");
  } finally {
    globalThis.AudioWorkletProcessor = previous.base;
    globalThis.registerProcessor = previous.register;
    globalThis.sampleRate = previous.rate;
  }
});

test("a drive with other music lets go of the band the intro prepared", async () => {
  const { releaseBand, takeBand, warmBand } = await import("../src/score/band/supply.js");
  const workers = [];
  const options = { createWorker: () => { const worker = { gone: false, terminate() { this.gone = true; } }; workers.push(worker); return worker; } };
  warmBand(options); releaseBand(); releaseBand();
  assert.equal(workers[0].gone, true);
  const supply = takeBand(options);
  assert.equal(workers.length, 2);
  releaseBand();
  assert.equal(workers[1].gone, false, "a band already handed to a player is not touched");
  supply.dispose();
});

test("the app bakes the band once per drive: prepared while idle, let go once running", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /phase === "idle" && experienceMode !== "engine" && launchMusicId === "play-road"\) warmFractureBand\(\)/);
  assert.match(app, /phase === "running"\) releaseFractureBand\(\)/);
});
