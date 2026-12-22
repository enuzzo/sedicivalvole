import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { APERTURE_RING_COUNT, advanceApertureRings } from "../src/aperture-model.js";
import { createLiveSignal, createPulseFollower } from "../src/live-signal.js";
import { prtclMotionProfile } from "../src/environments/prtcl/prtcl-model.js";

const RATE = 48_000;
const WINDOW = 1024;
const FRAME = 800;

/** A kick on every beat over a constant pad, at the given gain. */
function kickLoop({ bpm = 120, gain = 0.4, seconds = 12, kick = true }) {
  const samples = new Float32Array(RATE * seconds);
  const beat = Math.round(RATE * 60 / bpm);
  for (let index = 0; index < samples.length; index += 1) {
    const t = (index % beat) / RATE;
    samples[index] = gain * (0.12 * Math.sin(2 * Math.PI * 440 * index / RATE)
      + (kick ? Math.exp(-t * 18) * Math.sin(2 * Math.PI * 55 * t) : 0));
  }
  return samples;
}

function follow(samples, from = 4) {
  const follower = createPulseFollower();
  let first = null, last = null;
  for (let index = 0; index + WINDOW < samples.length; index += FRAME) {
    last = follower.advance(samples.subarray(index, index + WINDOW), RATE, FRAME / RATE);
    if (first == null && index >= RATE * from) first = last.beatCount;
  }
  return { ...last, beats: last.beatCount - first };
}

test("one kick is one beat, whatever the mix level", () => {
  for (const gain of [0.1, 0.4, 0.9]) {
    const { beats } = follow(kickLoop({ gain }));
    assert.ok(Math.abs(beats - 16) <= 1, `${beats} beats at gain ${gain}`);
  }
});

test("a pad without onsets and silence never pulse", () => {
  assert.equal(follow(kickLoop({ kick: false })).beats, 0);
  const silence = follow(new Float32Array(RATE * 6));
  assert.equal(silence.beats, 0);
  assert.equal(silence.level + silence.bass + silence.presence, 0);
});

test("one frame reads the sound once, and muted music leaves only the brake", () => {
  let at = 0, reads = 0, samples = kickLoop({ seconds: 1 }).subarray(0, WINDOW), brake = 0;
  const read = createLiveSignal({
    now: () => at,
    readSamples: () => { reads += 1; return samples && { samples, sampleRate: RATE }; },
    readBrake: () => brake,
  });
  at = 100;
  assert.equal(read(), read());
  assert.equal(reads, 1);
  samples = null;
  brake = 0.7;
  at = 117;
  const muted = read();
  assert.equal(muted.brake, 0.7);
  assert.equal(muted.level + muted.bass + muted.beat + muted.presence, 0);
});

test("each onset sends one ring from the far end to the viewer", () => {
  let state = advanceApertureRings(null, { beatCount: 7 }, 0.016);
  assert.ok(state.rings.every((value, index) => index % 2 === 0 || value === 0), "joining a score starts dark");
  state = advanceApertureRings(state, { beatCount: 8 }, 0.016);
  const depths = [];
  for (let frame = 0; frame < 60; frame += 1) {
    state = advanceApertureRings(state, { beatCount: 8 }, 0.016);
    if (state.rings[1] > 0) depths.push(state.rings[0]);
  }
  assert.ok(depths.every((depth, index) => index === 0 || depth < depths[index - 1]));
  assert.ok(depths.at(-1) < 1);
  for (let count = 9; count < 20; count += 1) state = advanceApertureRings(state, { beatCount: count }, 0.05);
  assert.equal(state.rings.length, APERTURE_RING_COUNT * 2);
  const still = advanceApertureRings(state, { beatCount: 30 }, 0.016, false);
  assert.ok(still.rings.every((value, index) => index % 2 === 0 || value === 0), "reduced motion has no rings");
});

test("PRTCL accents stay out of reduced motion and yield to UNDERWATER", () => {
  assert.equal(prtclMotionProfile({ speedKmh: 60, beat: 1 }).accent, 1);
  assert.equal(prtclMotionProfile({ speedKmh: 60, beat: 1, reducedMotion: true }).accent, 0);
  assert.equal(prtclMotionProfile({ speedKmh: 60, beat: 1, effect: "UNDERWATER" }).accent, 0);
});

test("a playing score does not re-render the App for its meter", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /if \(drawerOpenRef\.current\) setAudioLevel\(level\)/);
  assert.doesNotMatch(app, /audioLevel=\{audioLevel\}/);
});
