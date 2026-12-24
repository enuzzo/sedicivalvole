// BASALT 12 — the stone field as pure numbers.
//
// One hexagonal column per cell of a pointy-top lattice. This module owns every
// height, every ring, the water and the camera response, so the WebGL2 renderer,
// the Canvas2D fallback and the tests all describe the same ground. It holds no
// graphics state.
//
// Units: a column is one unit across its flats. `d` is the distance ahead of the
// camera and `x` runs to the right.

import { clamp, ROAD_SPEED_CEILING_KMH } from "../../signal-model.js";

/** Distance between two rows of columns. */
export const BASALT_ROW = Math.sqrt(3) / 2;
export const BASALT_NEAR = 1.8;
/** The last row. Fog is complete before it, so a row never appears. */
export const BASALT_FAR = 45;
export const BASALT_FOG = Object.freeze({ start: 11, end: 44 });
/** Where the rings are born: just below the centre of the picture. */
export const BASALT_EPICENTRE = 14;
export const BASALT_EYE = 4.2;
/** Floats per column written by `createBasaltField().update()`. */
export const BASALT_STRIDE = 12;

const RING_SLOTS = 4;
const RAKE_DROP = 0.42;
/** The water follows the rising ground and must stay below eye level all the way to the horizon. */
const WATER_CEILING = 0.85;
const FLOODED_RELIEF = 1.25;

const saturate = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
const smooth = (value) => { const t = saturate(value); return t * t * (3 - 2 * t); };
const normalizedSpeed = (speedKmh) => clamp((Number(speedKmh) || 0) / ROAD_SPEED_CEILING_KMH, 0, 1);

/**
 * Road speed to picture. The first kilometres per hour matter most: at 40 km/h
 * the ground already runs at almost half its full pace and the canyon is open.
 */
export function basaltProfile(speedKmh, reducedMotion = false) {
  const n = normalizedSpeed(speedKmh);
  return {
    /** Columns per second. Zero at a standstill: only a moving car moves the field. */
    travelRate: reducedMotion ? Math.min(0.6, 13 * n) : 13 * n ** 0.72,
    /** Height of the terrain, from a hand's breadth to a canyon. */
    relief: 0.34 + 3 * n ** 0.75,
    /** How far the middle stays low while the sides become walls. */
    canyon: smooth(n / 0.62),
    fovDegrees: reducedMotion ? 46 : 44 + 20 * n ** 0.8,
  };
}

/** The far ground climbs toward eye level, so distant columns stay large enough to draw cleanly. */
export const basaltRise = (d) => 2.9 * smooth((d - 15) / 29);
export const basaltFog = (d) => smooth((d - BASALT_FOG.start) / (BASALT_FOG.end - BASALT_FOG.start));

/** 32-bit integer hash to 0..1. The same column always has the same stone. */
export function basaltHash(a, b) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const modulo = (value, size) => ((value % size) + size) % size;

/** Tileable value noise baked once per cell. Two different periods never line up on a drive. */
function bakeNoise(columns, rows, cell, seed) {
  const table = new Float32Array(columns * rows);
  const latticeColumns = columns / cell, latticeRows = rows / cell;
  const corner = (c, r) => basaltHash(modulo(c, latticeColumns) + seed, modulo(r, latticeRows) - seed);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < columns; c += 1) {
      const u = (c + (r & 1) * 0.5) / cell, v = r / cell;
      const i = Math.floor(u), j = Math.floor(v);
      const s = smooth(u - i), t = smooth(v - j);
      const near = corner(i, j) + (corner(i + 1, j) - corner(i, j)) * s;
      const far = corner(i, j + 1) + (corner(i + 1, j + 1) - corner(i, j + 1)) * s;
      table[r * columns + c] = near + (far - near) * t;
    }
  }
  return { table, columns, rows };
}

let bakedHills = null, bakedKnolls = null;
const sample = ({ table, columns, rows }, column, row) => table[modulo(row, rows) * columns + modulo(column, columns)];

/** Natural height of one column, 0..1: broad hills, knolls, and the stone's own step. */
export function basaltTerrain(column, row) {
  bakedHills ??= bakeNoise(256, 480, 16, 11);
  bakedKnolls ??= bakeNoise(252, 510, 6, 47);
  return 0.4 * sample(bakedHills, column, row) + 0.38 * sample(bakedKnolls, column, row) + 0.22 * basaltHash(column, row);
}

const EMPTY_RING = Object.freeze({ age: Infinity, strength: 0, speed: 0, life: 1, drift: 0 });
const BEAT_RING = Object.freeze({ speed: 9.5, life: 1.45 });
const CALM_RING = Object.freeze({ speed: 2.6, life: 5.4 });

/** A still field never exists: without music one slow ring at a time keeps it breathing. */
export function createBasaltRings() {
  return {
    rings: [{ ...EMPTY_RING, ...CALM_RING, age: 1.5, strength: 0.72, drift: 0 }, EMPTY_RING, EMPTY_RING, EMPTY_RING],
    next: 1, beatCount: null, sinceBeat: Infinity, sinceCalm: 1.5,
  };
}

export function advanceBasaltRings(state, live, deltaSeconds, { travelRate = 0, reducedMotion = false } = {}) {
  const dt = clamp(Number(deltaSeconds) || 0, 0, 0.25);
  if (reducedMotion) {
    return { ...createBasaltRings(), rings: [{ age: 2.35, strength: 0.62, speed: CALM_RING.speed, life: CALM_RING.life, drift: 0 }, EMPTY_RING, EMPTY_RING, EMPTY_RING], beatCount: live?.beatCount ?? null };
  }
  const beatCount = live?.beatCount ?? 0;
  const beat = state.beatCount != null && beatCount !== state.beatCount && (live?.beat ?? 0) > 0;
  const rings = state.rings.map((ring) => {
    const age = ring.age + dt;
    return age >= ring.life ? EMPTY_RING : { ...ring, age, drift: Math.min(5, ring.drift + travelRate * 0.22 * dt) };
  });
  let { next } = state;
  let sinceBeat = state.sinceBeat + dt, sinceCalm = state.sinceCalm + dt;
  const launch = (kind, strength) => {
    rings[next] = { age: 0, strength, speed: kind.speed, life: kind.life, drift: 0 };
    next = (next + 1) % RING_SLOTS;
  };
  if (beat) {
    // A beat owns the picture: what is left of a calm ring gives way to it.
    for (let i = 0; i < RING_SLOTS; i += 1) if (rings[i].life === CALM_RING.life) rings[i] = { ...rings[i], strength: rings[i].strength * 0.35 };
    launch(BEAT_RING, 1);
    sinceBeat = 0; sinceCalm = 0;
  } else if (sinceBeat > 3 && sinceCalm > CALM_RING.life - 1.6) {
    launch(CALM_RING, 0.72);
    sinceCalm = 0;
  }
  return { rings, next, beatCount, sinceBeat, sinceCalm };
}

/** Radius and height of a ring now. It stands up within two frames and sinks as it widens. */
export function basaltRingShape(ring) {
  if (!(ring.strength > 0) || !(ring.age < ring.life)) return { radius: 0, amplitude: 0 };
  const t = ring.age / ring.life;
  const attack = 1 - Math.exp(-ring.age / (ring.life > 3 ? 0.5 : 0.035));
  const radius = 0.45 + ring.speed * ring.age;
  // Half height while it is still a knot of stones, full height once it is a circle.
  return { radius, amplitude: ring.strength * attack * (0.5 + 0.5 * smooth(radius / 4.5)) * (1 - t * t) };
}

/** Height across a ring: one tall row, two low steps inside it, then the trough. */
export function basaltCrest(offset) {
  if (offset >= 1.05) return 0;
  // A flat top half a column wide each way: some stone of every direction is always at full height.
  const bump = 1 - smooth((Math.abs(offset) - 0.5) / 0.55);
  const steps = offset < 0 && offset > -3.4 ? 0.36 * (1 + offset / 3.4) ** 1.3 : 0;
  return Math.max(bump, steps);
}

/** Light in the gaps: strongest at the foot of the ring, fading toward its centre, never outside. */
export function basaltEmber(offset) {
  if (offset >= 0.9) return 0;
  if (offset > 0) return 1 - offset / 0.9;
  return Math.max(0, 1 + offset / 7) ** 1.6;
}

const approach = (current, target, seconds, time) => current + (target - current) * (1 - Math.exp(-seconds / time));

/** Speed, bass and water, all time based: the same drive draws the same picture at 30 and 60 frames. */
export function advanceBasaltResponse(previous, { speedKmh, live = null, effect = null, reducedMotion = false }, deltaSeconds) {
  const dt = clamp(Number(deltaSeconds) || 0, 0, 0.25);
  const speed = clamp(Number(speedKmh) || 0, 0, ROAD_SPEED_CEILING_KMH);
  const brake = clamp(live ? live.brake ?? 0 : effect === "UNDERWATER" ? 1 : 0, 0, 1);
  const bass = reducedMotion ? 0 : clamp(live?.bass ?? 0, 0, 1) * clamp(live?.presence ?? 1, 0, 1);
  if (!previous) return { speedKmh: speed, water: brake, swell: 0, travel: 0, clock: 0 };
  const eased = approach(previous.speedKmh, speed, dt, speed > previous.speedKmh ? 0.24 : 0.5);
  return {
    speedKmh: eased,
    // Water arrives with the pedal and leaves slowly.
    water: approach(previous.water, brake, dt, brake > previous.water ? 0.2 : 0.62),
    swell: approach(previous.swell, bass, dt, bass > previous.swell ? 0.22 : 0.8),
    travel: previous.travel + basaltProfile(eased, reducedMotion).travelRate * dt,
    clock: previous.clock + (reducedMotion ? 0 : dt),
  };
}

/** Lateral bend of the ground at distance `d`. A third of it is taken back by the camera. */
export const BASALT_BEND = 0.021;
export function basaltBend(x, d, curve) {
  const k = curve * BASALT_BEND;
  return { x: x + k * d * d * 0.5 - k * d * 6, d: d * (1 - clamp(k * x, -0.3, 0.3)) };
}

/**
 * The moving window of columns in front of the camera. `update` computes every
 * height once and writes only the columns that can be seen, near rows first.
 *
 * Per column: column, row, height, ember | rake shadow, tone, left, front-left |
 * front-right, right, back-right, back-left (neighbour heights, for the walls).
 */
export function createBasaltField({ far = BASALT_FAR, maxHalfWidth = 1 } = {}) {
  const rows = Math.ceil((far - BASALT_NEAR) / BASALT_ROW) + 1;
  const stride = Math.ceil(2 * (far * maxHalfWidth * 1.1 + 4)) + 8;
  const heights = new Float32Array(rows * stride);
  const embers = new Float32Array(rows * stride);
  const shadows = new Float32Array(rows * stride);
  const firstColumn = new Int32Array(rows);
  const instances = new Float32Array(rows * stride * BASALT_STRIDE);
  // What never changes about a stone is worked out once, when its row comes into the window.
  const half = Math.ceil(stride / 2 + BASALT_BEND * far * far * 0.5);
  const natures = new Float32Array(rows * 2 * half), talls = new Float32Array(rows * 2 * half), tones = new Float32Array(rows * 2 * half);
  const knownRow = new Float64Array(rows).fill(NaN);
  const stonesOf = (row) => {
    const slot = modulo(row, rows), at = slot * 2 * half;
    if (knownRow[slot] !== row) {
      knownRow[slot] = row;
      for (let c = -half; c < half; c += 1) {
        natures[at + half + c] = basaltTerrain(c, row);
        talls[at + half + c] = basaltHash(c + 911, row - 77);
        tones[at + half + c] = basaltHash(c - 31, row + 5);
      }
    }
    return at + half;
  };
  const shapes = Array.from({ length: RING_SLOTS }, () => ({ radius: 0, amplitude: 0, centre: 0 }));
  const field = { instances, count: 0, baseRow: 0, offset: 0, waterLevel: -9, rows, stride, heights, firstColumn };

  field.update = ({ response, rings, curve = 0, profile, halfWidth, focal, horizon }) => {
    const { travel, clock, swell, water } = response;
    const baseRow = Math.floor(travel / BASALT_ROW);
    const offset = travel - baseRow * BASALT_ROW;
    let live = 0;
    for (const ring of rings) {
      const { radius, amplitude } = basaltRingShape(ring);
      if (amplitude <= 0.004) continue;
      const shape = shapes[live++];
      shape.radius = radius; shape.amplitude = amplitude; shape.centre = BASALT_EPICENTRE - ring.drift;
    }
    // The canyon and its hills settle as the water comes: the surface has to stay below the eye and still reach the banks.
    const canyon = profile.canyon * (1 - 0.6 * water);
    const relief = profile.relief + (Math.min(profile.relief, FLOODED_RELIEF) - profile.relief) * water;
    const ringHeight = 1.75 + 0.25 * profile.canyon;
    const firstRow = Math.floor(BASALT_NEAR / BASALT_ROW);
    let sum = 0, squares = 0, counted = 0;
    const stand = Math.max(-0.4, field.waterLevel);

    for (let i = 0; i < rows; i += 1) {
      const row = baseRow + firstRow + i;
      const d = (firstRow + i) * BASALT_ROW - offset;
      const shift = basaltBend(0, d, curve).x;
      const reach = Math.min((stride - 8) / 2, d * halfWidth * (1 + 0.3 * Math.abs(curve)) + 3);
      const start = Math.floor(-reach - shift);
      const columns = Math.min(stride, Math.ceil(2 * reach) + 2);
      firstColumn[i] = start;
      const parity = (row & 1) * 0.5;
      const rise = basaltRise(d);
      const lift = swell * 1.5 * smooth((d - 15) / 13);
      // Keep a tall stone from filling the lens as it passes under the camera.
      const ceiling = BASALT_EYE - 0.95 - 0.9 * saturate((7 - d) / 4);
      // Rings sink before they reach the lens: the lower edge of the picture stays quiet.
      const reachHere = 0.25 + 0.75 * smooth((d - 3.5) / 5);
      const stones = stonesOf(row);
      let shadow = -9;
      for (let j = 0; j < columns; j += 1) {
        const column = start + j;
        const x = column + parity;
        const natural = natures[stones + column];
        const side = Math.abs(x);
        const walls = 0.14 + 1.36 * smooth((side - 1.5) / 7.5);
        const valley = 1 + (walls - 1) * canyon;
        const tall = talls[stones + column];
        let land = relief * (natural + (0.5 - natural) * 0.55 * water) * valley + 0.3 * (tall - 0.35)
          + 0.07 * Math.sin(clock * 0.7 + natural * 9 + d * 0.22) * (1 - profile.canyon);
        // The few stones that keep their heads above the water when it comes.
        if (tall > 0.925 && water > 0.01) land += Math.max(0, stand + 0.1 + 6 * (tall - 0.925) - land) * water;
        else if (d > 4 && d < 24) { sum += land; squares += land * land; counted += 1; }

        let crest = 0, inside = 0, ember = 0;
        for (let k = 0; k < live; k += 1) {
          const shape = shapes[k];
          const away = d - shape.centre;
          const u = Math.sqrt(x * x + away * away) - shape.radius;
          if (u >= 1.15) continue;
          crest = Math.max(crest, shape.amplitude * basaltCrest(u));
          inside = Math.max(inside, shape.amplitude * smooth((0.4 - u) / 1.8) * smooth((u + 11) / 5));
          ember = Math.max(ember, shape.amplitude * basaltEmber(u));
        }
        const dry = 1 - 0.8 * water;
        let height = land * (1 - (0.8 - 0.4 * profile.canyon) * inside * dry) - 0.3 * inside * dry + ringHeight * crest * dry * reachHere;
        height = Math.min(height, ceiling) + rise + lift * (0.75 + 0.5 * natural);
        const cell = i * stride + j;
        heights[cell] = height;
        embers[cell] = ember * (1 - water) * (0.4 + 0.6 * reachHere);
        shadows[cell] = shadow;
        shadow = Math.max(shadow, height) - RAKE_DROP;
      }
      for (let j = columns; j < stride; j += 1) heights[i * stride + j] = -9;
    }

    const mean = counted ? sum / counted : 0;
    const spread = counted ? Math.sqrt(Math.max(0, squares / counted - mean * mean)) : 0;
    const wet = saturate(water * 1.04);
    const waterLevel = wet < 0.015 ? -9 : -0.75 + (Math.min(WATER_CEILING, mean + spread * 0.95) + 0.75) * wet ** 0.62;

    const heightAt = (i, column, own) => {
      if (i < 0 || i >= rows) return own;
      const j = column - firstColumn[i];
      if (j < 0 || j >= stride) return own;
      const value = heights[i * stride + j];
      return value > -8 ? value : own;
    };
    let write = 0;
    for (let i = 0; i < rows; i += 1) {
      const row = baseRow + firstRow + i;
      const d = (firstRow + i) * BASALT_ROW - offset;
      const odd = row & 1;
      const surface = waterLevel + basaltRise(d);
      const stones = stonesOf(row);
      for (let j = 0; j < stride; j += 1) {
        const cell = i * stride + j;
        const height = heights[cell];
        if (height < -8 || height <= surface) continue;
        const column = firstColumn[i] + j;
        const place = basaltBend(column + odd * 0.5, d, curve);
        // Off the sides, or below the lower edge (its walls are lower still).
        const depth = Math.max(0.4, place.d);
        if (Math.abs(place.x) > (depth + 0.6) * halfWidth + 1.1) continue;
        if (horizon + (focal * (height - BASALT_EYE)) / (depth + 0.6) < -1.12) continue;
        const slot = write * BASALT_STRIDE;
        instances[slot] = column;
        instances[slot + 1] = row - baseRow;
        instances[slot + 2] = height;
        instances[slot + 3] = embers[cell];
        instances[slot + 4] = shadows[cell];
        instances[slot + 5] = tones[stones + column];
        instances[slot + 6] = heightAt(i, column - 1, height);
        instances[slot + 7] = heightAt(i - 1, column - 1 + odd, height);
        instances[slot + 8] = heightAt(i - 1, column + odd, height);
        instances[slot + 9] = heightAt(i, column + 1, height);
        instances[slot + 10] = heightAt(i + 1, column + odd, height);
        instances[slot + 11] = heightAt(i + 1, column - 1 + odd, height);
        write += 1;
      }
    }
    field.count = write;
    field.baseRow = baseRow;
    field.offset = offset;
    field.waterLevel = waterLevel;
    return field;
  };
  return field;
}

const mix = (a, b, t) => a.map((value, index) => value + (b[index] - value) * t);
const scale = (a, by) => a.map((value) => value * by);
const chroma = (color) => Math.max(...color) - Math.min(...color);

/**
 * Palette roles. Stone and sky come from the base, the raking light from the
 * light tone, the gaps from the accent; a palette whose accent is grey lends its
 * secondary colour to the gaps so they still read as light.
 */
export function basaltColours(palette, daylight = 0) {
  const source = chroma(palette.accent) >= 0.2 ? palette.accent : palette.secondary;
  const ember = scale(source, 0.98 / Math.max(0.01, ...source));
  // A loud secondary (Neon, Acid) would paint the stone; a deep one (Red) belongs in its shadow.
  const loud = chroma(palette.secondary) * (0.21 * palette.secondary[0] + 0.72 * palette.secondary[1] + 0.07 * palette.secondary[2]);
  const cool = mix(palette.mid, palette.secondary, 0.46 * saturate(1 - loud * 1.4));
  const sky = mix(scale(palette.base, 0.3), scale(cool, 1 / Math.max(0.3, ...cool)), 0.018 + 0.026 * daylight);
  return {
    sky,
    stone: mix(palette.base, cool, 0.19 + 0.09 * daylight),
    // Low sun: the palette's own light, warmed the way a horizon warms it.
    key: mix(palette.light, source, 0.06).map((value, index) => value * [1.04, 0.84, 0.68][index] * (1 + 0.3 * daylight)),
    ember,
    water: mix(scale(palette.base, 0.7), cool, 0.1 + 0.05 * daylight),
  };
}

export function basaltView({ profile, width, height, water = 0 }) {
  const focal = 1 / Math.tan((profile.fovDegrees * Math.PI) / 360);
  const aspect = width / Math.max(1, height);
  return { focal, aspect, halfWidth: aspect / focal, horizon: 0.42 - 0.03 * water };
}
