import assert from "node:assert/strict";
import test from "node:test";
import { createPixelLadder, createRoadSpring } from "../src/embedded-road-motion.js";

const travel = (fps, seconds, target, from = 0) => {
  const spring = createRoadSpring(from);
  for (let i = 0; i <= fps * seconds; i += 1) spring.advance(target, i * 1000 / fps);
  return spring.value;
};

test("the road reaches the same speed at 30, 60 and 120 frames a second, without passing it", () => {
  const [a, b, c] = [30, 60, 120].map((fps) => travel(fps, 0.7, 90));
  assert.ok(Math.abs(a - b) < 1e-6 && Math.abs(b - c) < 1e-6);
  assert.ok(a > 55 && a < 90);
  const spring = createRoadSpring(0); let last = 0;
  for (let i = 0; i < 400; i += 1) { const value = spring.advance(130, i * 16.7); assert.ok(value >= last && value <= 130); last = value; }
  assert.ok(last > 129.9);
});

test("braking settles faster than accelerating, and a stop is exactly zero", () => {
  assert.ok(130 - travel(60, 0.5, 0, 130) > travel(60, 0.5, 130, 0));
  assert.equal(travel(60, 4, 0, 130), 0);
});

test("a GPS step does not lurch: the first frame moves less than the later ones", () => {
  const spring = createRoadSpring(60); spring.advance(60, 0);
  const first = spring.advance(80, 16.7) - 60, second = spring.advance(80, 33.4) - 60 - first;
  assert.ok(first > 0 && second > first);
});

const feed = (ladder, clock, gap, frames) => { const steps = []; for (let i = 0; i < frames; i += 1) { clock.now += typeof gap === "function" ? gap() : gap; const step = ladder.sample(clock.now); if (step !== null) steps.push(step); } return steps; };

test("a display that keeps up keeps its own pixels, whatever its ratio", () => {
  const ladder = createPixelLadder("test", 1.53, new Map());
  assert.deepEqual(feed(ladder, { now: 0 }, 16.7, 3000), []);
  assert.equal(ladder.ratio, 1.53);
  assert.equal(createPixelLadder("test", 3, new Map()).ratio, 1.6);
  assert.equal(createPixelLadder("test", 1, new Map()).ratio, 1);
});

test("late frames give pixels up one step at a time, and the session remembers it", () => {
  const memory = new Map(), ladder = createPixelLadder("test", 1.53, memory);
  assert.deepEqual(feed(ladder, { now: 0 }, () => (ladder.ratio > 1.3 ? 40 : 16.7), 2000), [1.25]);
  assert.equal(createPixelLadder("test", 1.53, memory).ratio, 1.25);
});

test("a smaller picture that brings no frames back is undone, once", () => {
  const ladder = createPixelLadder("test", 1.53, new Map());
  assert.deepEqual(feed(ladder, { now: 0 }, 40, 3000), [1.25, 1.53]);
});

test("a hidden tab is not a slow graphics processor", () => {
  const ladder = createPixelLadder("test", 1.53, new Map());
  assert.deepEqual(feed(ladder, { now: 0 }, 1000, 500), []);
});
