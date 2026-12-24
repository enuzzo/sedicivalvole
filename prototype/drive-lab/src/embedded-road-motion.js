// Motion and picture size shared by the two embedded roads, VERTIGO and DRIVEY.
//
// Their upstream code draws the road. What the project owns is what reaches it: a speed that arrives about once a
// second and must move the road without a lurch, and a picture no larger than the car's processor can draw in time.

/** Rates of the critically damped follower: settling within about 1.5 s when gaining speed, 1 s when losing it. */
export const ROAD_SPRING = Object.freeze({ rise: 3.4, fall: 5.2 });

/**
 * Speed as the road should show it. The step is the exact solution, so 30, 60 and 120 frames a second travel the same
 * way, and speed and acceleration are both continuous when a new GPS value moves the target.
 */
export function createRoadSpring(initial = 0) {
  let value = Math.max(0, Number(initial) || 0), velocity = 0, last = null;
  return {
    get value() { return value; },
    advance(target, nowMs) {
      const goal = Math.max(0, Number(target) || 0);
      const seconds = last === null ? 0 : Math.min(0.25, Math.max(0, (nowMs - last) / 1000));
      last = nowMs;
      const rate = goal < value ? ROAD_SPRING.fall : ROAD_SPRING.rise;
      const distance = value - goal, slope = velocity + rate * distance, decay = Math.exp(-rate * seconds);
      value = goal + (distance + slope * seconds) * decay;
      velocity = (velocity - rate * slope * seconds) * decay;
      // A stop is a stop: the last crawl of the curve would read as a car that creeps.
      if (value < 0 || (goal === 0 && value < 0.35)) { value = 0; velocity = 0; }
      return value;
    },
  };
}

const LEVELS = Object.freeze([1.25, 1]);
const settled = new Map();

/**
 * Starts at the display's own pixel ratio and gives pixels up only when the frames really come late. A step that
 * brings nothing back is undone, because then pixels were not the cause. The size a road settled at is remembered
 * for the session, so choosing it again does not repeat the search.
 */
export function createPixelLadder(name, devicePixelRatio, memory = settled) {
  const native = Math.min(1.6, Math.max(1, Number(devicePixelRatio) || 1));
  const levels = [native, ...LEVELS.filter((ratio) => ratio < native - 0.01)];
  let index = Math.min(memory.get(name) ?? 0, levels.length - 1);
  let last = null, quietUntil = null, gaps = [], bad = 0, before = null, closed = false;
  const mean = (values) => values.reduce((total, value) => total + value, 0) / values.length;
  const move = (next, now) => { index = next; memory.set(name, next); quietUntil = now + 1200; last = null; gaps = []; bad = 0; return levels[index]; };
  return {
    get ratio() { return levels[index]; },
    /** Call once per drawn frame. Returns the new ratio when it changes, otherwise null. */
    sample(now) {
      quietUntil ??= now + 1500;
      const gap = last === null ? null : now - last;
      last = now;
      // A pause, a hidden tab or a loading stall says nothing about pixels.
      if (closed || gap === null || gap > 250 || now < quietUntil) return null;
      gaps.push(gap);
      if (gaps.length < 90) return null;
      const average = mean(gaps), late = gaps.filter((value) => value > 21).length / gaps.length;
      gaps = [];
      if (before !== null) {
        const helped = average < before * 0.92;
        before = null;
        if (!helped) { closed = true; return move(index - 1, now); }
      }
      bad = late > 0.25 ? bad + 1 : 0;
      if (bad < 2 || index === levels.length - 1) return null;
      before = average;
      return move(index + 1, now);
    },
  };
}

/** An embedded road appears out of the dark it is painted on, rather than switching on. */
export const ROAD_REVEAL = Object.freeze({ transition: "opacity 420ms cubic-bezier(.2, .7, .2, 1)" });
