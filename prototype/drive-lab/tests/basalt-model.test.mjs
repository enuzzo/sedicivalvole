import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  advanceBasaltResponse, advanceBasaltRings, BASALT_EPICENTRE, BASALT_EYE, BASALT_FAR, BASALT_FOG, BASALT_ROW, BASALT_STRIDE,
  basaltBend, basaltColours, basaltCrest, basaltEmber, basaltFog, basaltHash, basaltProfile, basaltRingShape, basaltRise,
  basaltTerrain, basaltView, createBasaltField, createBasaltRings,
} from "../src/environments/basalt/basalt-model.js";
import { buildColumnMesh } from "../src/environments/basalt/basalt-renderer.js";
import { FLUX_THEMES } from "../src/flux-themes.js";
import { ROAD_SPEED_CEILING_KMH } from "../src/signal-model.js";

const NO_RINGS = [];
const beatAt = (count) => ({ level: 0.5, presence: 1, bass: 0.6, beat: 1, beatCount: count, brake: 0 });

/** One still frame of the field, with every visible column decoded. */
function frame({ speedKmh = 0, travel = 0, water = 0, swell = 0, curve = 0, rings = NO_RINGS, field = createBasaltField() } = {}) {
  const profile = basaltProfile(speedKmh);
  const view = basaltView({ profile, width: 966, height: 751, water });
  field.update({ response: { travel, clock: 0, swell, water }, rings, curve, profile, ...view });
  const columns = [];
  for (let index = 0; index < field.count; index += 1) {
    const [column, row, height, ember, shadow, tone, left, frontLeft, frontRight, right, backRight, backLeft] = field.instances.subarray(index * BASALT_STRIDE, (index + 1) * BASALT_STRIDE);
    const world = field.baseRow + row, d = row * BASALT_ROW - field.offset;
    columns.push({ column, world, d, x: column + (world & 1) * 0.5, height, ember, shadow, tone, around: [left, frontLeft, frontRight, right, backRight, backLeft] });
  }
  return { field, columns, view };
}
const byStone = ({ columns }) => new Map(columns.map((stone) => [`${stone.column}:${stone.world}`, stone]));
const spread = (values) => { const mean = values.reduce((a, b) => a + b, 0) / values.length; return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length); };

test("speed owns travel, relief and the canyon, monotonically, up to the shared ceiling", () => {
  assert.equal(basaltProfile(0).travelRate, 0);
  let previous = basaltProfile(0);
  for (let speed = 5; speed <= ROAD_SPEED_CEILING_KMH; speed += 5) {
    const next = basaltProfile(speed);
    for (const key of ["travelRate", "relief", "canyon", "fovDegrees"]) assert.ok(next[key] >= previous[key], `${key} at ${speed}`);
    previous = next;
  }
  assert.deepEqual(basaltProfile(260), basaltProfile(ROAD_SPEED_CEILING_KMH));
  assert.deepEqual(basaltProfile(-20), basaltProfile(0));
  assert.deepEqual(basaltProfile(Number.NaN), basaltProfile(0));
});

test("the first forty kilometres per hour already own a large part of the response", () => {
  const rest = basaltProfile(0), town = basaltProfile(40), full = basaltProfile(130);
  assert.ok(town.travelRate > full.travelRate * 0.4);
  assert.ok((town.relief - rest.relief) / (full.relief - rest.relief) > 0.38);
  // A row passes at least four times a second at 40 km/h, and never fast enough to alias at 30 frames.
  assert.ok(town.travelRate / BASALT_ROW > 4);
  assert.ok(full.travelRate / BASALT_ROW < 15.1);
});

test("the ground is low at a standstill and a canyon at speed: low in the middle, walls at the sides", () => {
  const near = ({ columns }, from, to) => columns.filter(({ d, x }) => d > 9 && d < 15 && Math.abs(x) >= from && Math.abs(x) < to).map(({ height }) => height);
  const rest = near(frame(), 0, 30), fast = frame({ speedKmh: 130 });
  assert.ok(Math.max(...rest) - Math.min(...rest) < 0.75);
  const middle = near(fast, 0, 2), sides = near(fast, 7, 30), mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(mean(sides) > mean(middle) + 0.9);
  assert.ok(spread(near(fast, 0, 30)) > spread(rest) * 3);
});

test("a stone keeps its height, tone and place as it comes nearer, and rows never pop", () => {
  const field = createBasaltField();
  let before = byStone(frame({ speedKmh: 90, travel: 200, field }));
  for (let step = 1; step <= 40; step += 1) {
    const after = byStone(frame({ speedKmh: 90, travel: 200 + step * 0.1, field }));
    let shared = 0;
    for (const [key, stone] of after) {
      const old = before.get(key);
      if (!old) {
        // New stones come from the fog or through the side of the picture, never in the open.
        const edge = Math.abs(stone.x) > stone.d * 0.55 - 1 || basaltFog(stone.d) > 0.98 || stone.d < 7;
        assert.ok(edge, `stone ${key} appeared at ${stone.d.toFixed(1)}`);
        continue;
      }
      shared += 1;
      assert.equal(old.tone, stone.tone);
      assert.ok(Math.abs(old.d - stone.d - 0.1) < 1e-3);
      if (stone.d > 6 && stone.d < 40) assert.ok(Math.abs((old.height - basaltRise(old.d)) - (stone.height - basaltRise(stone.d))) < 0.12);
    }
    assert.ok(shared > 800);
    before = after;
  }
});

test("the field does not repeat within a drive and survives a very long one", () => {
  const strip = (row) => Array.from({ length: 24 }, (_, column) => basaltTerrain(column - 12, row));
  const first = Array.from({ length: 12 }, (_, i) => strip(i)).flat();
  for (const period of [240, 252, 480, 510, 512, 960, 1024]) {
    const later = Array.from({ length: 12 }, (_, i) => strip(i + period)).flat();
    assert.ok(first.reduce((sum, value, i) => sum + Math.abs(value - later[i]), 0) / first.length > 0.04, `repeats after ${period} rows`);
  }
  for (const travel of [1e5, 1e6]) {
    const { columns } = frame({ speedKmh: 130, travel });
    assert.ok(columns.length > 800 && columns.every(({ height }) => Number.isFinite(height)));
  }
  assert.ok(basaltTerrain(-400, -9000) >= 0 && basaltTerrain(-400, -9000) <= 1);
  assert.notEqual(basaltHash(1, 2), basaltHash(2, 1));
});

test("columns arrive near rows first, inside the fog, with the true heights of their six neighbours", () => {
  const { columns } = frame({ speedKmh: 90, travel: 77.3 });
  const stones = new Map(columns.map((stone) => [`${stone.column}:${stone.world}`, stone]));
  assert.ok(columns.every((stone, index) => index === 0 || stone.world >= columns[index - 1].world));
  assert.ok(columns.every(({ d }) => d < BASALT_FAR + 2));
  assert.equal(basaltFog(BASALT_FOG.end), 1);
  assert.ok(BASALT_FOG.end < BASALT_FAR);
  let checked = 0;
  for (const { column, world, around } of columns) {
    const odd = world & 1;
    const places = [[column - 1, world], [column - 1 + odd, world - 1], [column + odd, world - 1], [column + 1, world], [column + odd, world + 1], [column - 1 + odd, world + 1]];
    places.forEach(([c, r], index) => {
      const neighbour = stones.get(`${c}:${r}`);
      if (!neighbour) return;
      assert.equal(around[index], neighbour.height);
      checked += 1;
    });
  }
  assert.ok(checked > 4000);
});

test("one beat raises one ring at the epicentre at once, and it travels outward", () => {
  let rings = { ...createBasaltRings(), beatCount: 4 };
  rings = advanceBasaltRings(rings, beatAt(4), 1 / 60);
  assert.equal(rings.rings.filter(({ life }) => life < 3 && life > 1).length, 0, "the same beat is not counted twice");
  rings = advanceBasaltRings(rings, beatAt(5), 1 / 60);
  const newest = () => rings.rings.reduce((best, ring) => (ring.age < best.age ? ring : best));
  assert.equal(newest().age, 0);
  rings = advanceBasaltRings(rings, beatAt(5), 1 / 60);
  rings = advanceBasaltRings(rings, beatAt(5), 1 / 60);
  const early = basaltRingShape(newest());
  assert.ok(early.amplitude > 0.25, "visible within two frames");
  let radius = early.radius;
  for (let step = 0; step < 40; step += 1) {
    rings = advanceBasaltRings(rings, beatAt(5), 1 / 60);
    const shape = basaltRingShape(newest());
    assert.ok(shape.radius > radius);
    radius = shape.radius;
  }
  assert.ok(radius > 6);
  // The tallest stones of the picture stand on that circle.
  const { columns } = frame({ rings: [newest()] });
  const tallest = columns.filter(({ d }) => d > 7 && d < 21).sort((a, b) => b.height - basaltRise(b.d) - a.height + basaltRise(a.d)).slice(0, 12);
  for (const { x, d } of tallest) assert.ok(Math.abs(Math.hypot(x, d - BASALT_EPICENTRE + newest().drift) - radius) < 1.05);
});

test("rings are the same at 30 and 60 frames, and a calm ring breathes without music", () => {
  const after = (fps) => {
    let rings = advanceBasaltRings({ ...createBasaltRings(), beatCount: 0 }, beatAt(1), 1 / fps);
    for (let step = 0; step < fps * 0.5; step += 1) rings = advanceBasaltRings(rings, beatAt(1), 1 / fps, { travelRate: 6 });
    return basaltRingShape(rings.rings.reduce((best, ring) => (ring.age < best.age ? ring : best)));
  };
  assert.ok(Math.abs(after(30).radius - after(60).radius) < 1e-6);
  let quiet = createBasaltRings();
  for (let step = 0; step < 60 * 30; step += 1) {
    quiet = advanceBasaltRings(quiet, null, 1 / 60);
    const alive = quiet.rings.filter(({ age, life }) => age < life);
    assert.ok(alive.length >= 1 && alive.length <= 2, `rings at ${step}`);
  }
});

test("light stays in the gaps inside the ripple", () => {
  assert.equal(basaltEmber(0.9), 0);
  assert.equal(basaltEmber(5), 0);
  assert.equal(basaltEmber(0), 1);
  assert.ok(basaltEmber(-3) < basaltEmber(-1));
  assert.equal(basaltEmber(-12), 0);
  assert.equal(basaltCrest(0), 1);
  assert.equal(basaltCrest(1.1), 0);
  assert.ok(basaltCrest(-1.2) > 0.1 && basaltCrest(-1.2) < 0.4);
  const { columns } = frame({ rings: [{ age: 0.6, strength: 1, speed: 9.5, life: 1.45, drift: 0 }] });
  const radius = 0.45 + 9.5 * 0.6;
  for (const { x, d, ember } of columns) if (Math.hypot(x, d - BASALT_EPICENTRE) > radius + 0.95) assert.equal(ember, 0);
});

test("firm braking floods the field to a few dry tops, and the water then drains", () => {
  const live = (brake) => ({ ...beatAt(0), beat: 0, bass: 0, brake });
  let response = advanceBasaltResponse(null, { speedKmh: 60, live: live(0) }, 1 / 60);
  const field = createBasaltField();
  const show = () => frame({ speedKmh: response.speedKmh, water: response.water, travel: response.travel, field });
  const dry = show().columns.length;
  assert.ok(field.waterLevel < -8);
  let half = null;
  for (let step = 1; step <= 90; step += 1) {
    response = advanceBasaltResponse(response, { speedKmh: 40, live: live(1) }, 1 / 60);
    if (response.water >= 0.5) half ??= step / 60;
    show();
  }
  assert.ok(half < 0.2, "half the water is there within a fifth of a second");
  const flooded = show();
  const near = (set) => set.filter(({ d }) => d < 18).length;
  assert.ok(near(flooded.columns) > 4, "some tops stay dry");
  assert.ok(flooded.columns.length < dry * 0.45, `${flooded.columns.length} of ${dry} still dry`);
  // The surface stays under the horizon all the way out.
  for (let d = 2; d < BASALT_FAR; d += 1) assert.ok(field.waterLevel + basaltRise(d) < BASALT_EYE);
  let drained = 0;
  while (response.water > 0.014 && drained < 10) { response = advanceBasaltResponse(response, { speedKmh: 40, live: live(0) }, 1 / 60); drained += 1 / 60; }
  assert.ok(drained > 1 && drained < 4);
  show();
  assert.ok(field.waterLevel < -8);
});

test("without a live signal the braking effect alone still brings the water", () => {
  let response = advanceBasaltResponse(null, { speedKmh: 50 }, 1 / 60);
  for (let step = 0; step < 60; step += 1) response = advanceBasaltResponse(response, { speedKmh: 50, effect: "UNDERWATER" }, 1 / 60);
  assert.ok(response.water > 0.98);
});

test("bass lifts the far field and leaves the near one alone", () => {
  const still = byStone(frame()), lifted = byStone(frame({ swell: 1 }));
  for (const [key, { d, height }] of lifted) {
    const before = still.get(key);
    if (!before) continue;
    if (d < 14) assert.ok(Math.abs(height - before.height) < 1e-6);
    if (d > 27 && d < 29) assert.ok(height - before.height > 0.3);
  }
});

test("response is time based and starts at the current road state", () => {
  assert.equal(advanceBasaltResponse(null, { speedKmh: 88 }, 1 / 60).speedKmh, 88);
  const reach = (fps) => {
    let response = advanceBasaltResponse(null, { speedKmh: 0 }, 1 / fps);
    for (let step = 0; step < fps; step += 1) response = advanceBasaltResponse(response, { speedKmh: 100 }, 1 / fps);
    return response;
  };
  assert.ok(Math.abs(reach(30).speedKmh - reach(60).speedKmh) < 1e-6);
  assert.ok(Math.abs(reach(30).travel - reach(60).travel) < 0.12);
  const hidden = advanceBasaltResponse(reach(60), { speedKmh: 100 }, 40);
  assert.ok(hidden.travel - reach(60).travel < 3, "a hidden tab does not jump");
});

test("a curve bends the rows and keeps the centre of the near ground in place", () => {
  assert.deepEqual(basaltBend(3, 12, 0), { x: 3, d: 12 });
  assert.ok(basaltBend(0, 30, 1).x > 2, "a right-hand bend carries the far ground right");
  assert.ok(basaltBend(0, 30, -1).x < -2);
  assert.ok(Math.abs(basaltBend(0, 6, 1).x) < 0.5);
  assert.ok(basaltBend(6, 12, 1).d < 12 && basaltBend(-6, 12, 1).d > 12);
  for (const curve of [-1, 1]) {
    // No hole at either side of any row that can still be seen.
    const { columns, view } = frame({ speedKmh: 90, curve, travel: 5 });
    const rows = new Map();
    for (const stone of columns) { const place = basaltBend(stone.x, stone.d, curve); const row = rows.get(stone.world) ?? { d: stone.d, places: [] }; row.places.push(place); rows.set(stone.world, row); }
    for (const { d, places } of rows.values()) {
      if (d < 9 || basaltFog(d) > 0.9) continue;
      assert.ok(places.some((place) => place.x < -(place.d - 0.7) * view.halfWidth) && places.some((place) => place.x > (place.d - 0.7) * view.halfWidth), `gap at ${d.toFixed(1)} on curve ${curve}`);
    }
  }
});

test("reduced motion holds one still ring, drops beats and bass, and almost stops the ground", () => {
  let rings = advanceBasaltRings(createBasaltRings(), beatAt(1), 1 / 60, { reducedMotion: true });
  const held = basaltRingShape(rings.rings[0]);
  for (let step = 0; step < 120; step += 1) rings = advanceBasaltRings(rings, beatAt(step), 1 / 60, { reducedMotion: true });
  assert.deepEqual(basaltRingShape(rings.rings[0]), held);
  assert.equal(rings.rings.filter(({ strength }) => strength > 0).length, 1);
  assert.ok(basaltProfile(130, true).travelRate <= 0.6);
  assert.equal(basaltProfile(130, true).fovDegrees, basaltProfile(0, true).fovDegrees);
  assert.equal(basaltProfile(130, true).relief, basaltProfile(130).relief, "speed is still legible as height");
  const response = advanceBasaltResponse(advanceBasaltResponse(null, { speedKmh: 50, reducedMotion: true }, 1 / 60), { speedKmh: 50, live: beatAt(2), reducedMotion: true }, 1 / 60);
  assert.equal(response.swell, 0);
  assert.equal(response.clock, 0);
});

test("every palette gives a dark sky, darker stone than light, and gaps bright enough to read", () => {
  const luma = ([r, g, b]) => 0.21 * r + 0.72 * g + 0.07 * b;
  for (const { id, palette } of FLUX_THEMES) for (const daylight of [0, 1]) {
    const { sky, stone, key, ember, water } = basaltColours(palette, daylight);
    for (const color of [sky, stone, key, ember, water]) assert.ok(color.every((value) => Number.isFinite(value) && value >= 0), id);
    assert.ok(luma(sky) < 0.05 && luma(sky) < luma(stone), id);
    assert.ok(luma(stone) < 0.2 && luma(key) > luma(stone) * 4, id);
    assert.ok(Math.max(...ember) > 0.9 && Math.max(...ember) - Math.min(...ember) > 0.2, id);
  }
});

test("the renderer keeps its budget: two draw calls, no textures, no passes, no foreign code", async () => {
  const source = await readFile(new URL("../src/environments/basalt/basalt-renderer.js", import.meta.url), "utf8");
  assert.equal((source.match(/gl\.draw(?:Arrays|Elements)\w*\(/g) ?? []).length, 2);
  assert.doesNotMatch(source, /createFramebuffer|createTexture|from "three"|discard|gl\.enable\(gl\.BLEND\)/);
  const mesh = buildColumnMesh();
  assert.equal(mesh.dryCount, 36);
  assert.equal(mesh.indices.length, 54);
  assert.ok(Math.max(...mesh.indices) < mesh.vertices.length / 4);
  for (const speedKmh of [0, 130]) assert.ok(frame({ speedKmh }).columns.length * mesh.dryCount / 3 < 32000);
  // The shader and the model must agree on the ground they share.
  assert.match(source, /return 2\.9 \* smoothstep\(15\.0, 44\.0, d\)/);
  assert.ok(Math.abs(basaltRise(44) - 2.9) < 1e-6 && basaltRise(15) === 0);
});
