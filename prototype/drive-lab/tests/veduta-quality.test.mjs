import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createVedutaQuality, vedutaQualityLevels } from '../src/environments/veduta/veduta-quality.js';
import { refreshVedutaDepth, tuneVedutaTerrain, VEDUTA_DEPTH_MESH } from '../src/environments/veduta/veduta-terrain.js';

/** Drives a quality ladder with frames whose lateness depends on the level on display. */
function drive(quality, seconds, lateShare, clock = { now: 0, n: 0 }) {
  const changes = [];
  for (const end = clock.now + seconds * 1000; clock.now < end;) {
    const late = lateShare(quality.level); clock.n++;
    clock.now += Math.floor(clock.n * late) !== Math.floor((clock.n - 1) * late) ? 33.4 : 16.7;
    const level = quality.sample(clock.now, true); if (level) changes.push(level);
  }
  return changes;
}

test('the ladder reaches the car display and never exceeds a phone budget', () => {
  assert.deepEqual(vedutaQualityLevels(1.53), [{ ratio: 1, mesh: 64 }, { ratio: 1.25, mesh: 64 }, { ratio: 1.25, mesh: 128 }, { ratio: 1.53, mesh: 128 }]);
  assert.equal(vedutaQualityLevels(3).at(-1).ratio, 1.6);
  assert.deepEqual(vedutaQualityLevels(1), [{ ratio: 1, mesh: 64 }, { ratio: 1, mesh: 128 }]);
  assert.deepEqual(vedutaQualityLevels(undefined), vedutaQualityLevels(1));
  assert.deepEqual(createVedutaQuality(1.53).level, { ratio: 1.25, mesh: 128 });
});

test('steady frames climb to the native ratio once and stay there', () => {
  const quality = createVedutaQuality(1.53);
  assert.deepEqual(drive(quality, 120, () => 0), [{ ratio: 1.53, mesh: 128 }]);
});

test('a climb that costs frames is undone and not repeated for five minutes', () => {
  const quality = createVedutaQuality(1.53), clock = { now: 0, n: 0 }, cost = level => level.ratio > 1.25 ? 0.4 : 0;
  assert.deepEqual(drive(quality, 200, cost, clock).map(level => level.ratio), [1.53, 1.25]);
  assert.deepEqual(drive(quality, 300, cost, clock).map(level => level.ratio), [1.53, 1.25]);
  assert.deepEqual(drive(quality, 400, cost, clock).map(level => level.ratio), [1.53, 1.25]);
  assert.deepEqual(drive(quality, 1200, cost, clock), [], 'three refusals are final');
});

test('late frames give up terrain detail first, then pixels, while each step helps', () => {
  const quality = createVedutaQuality(1.53), cost = level => level.mesh === 128 ? 0.8 : level.ratio > 1 ? 0.5 : 0.1;
  assert.deepEqual(drive(quality, 60, cost), [{ ratio: 1.25, mesh: 64 }, { ratio: 1, mesh: 64 }]);
});

test('a display short of fill skips the terrain step that did not help', () => {
  const quality = createVedutaQuality(1.53);
  assert.deepEqual(drive(quality, 120, level => level.ratio > 1 ? 0.5 : 0.1), [{ ratio: 1.25, mesh: 64 }, { ratio: 1.25, mesh: 128 }, { ratio: 1, mesh: 64 }]);
});

test('when the picture is not the cause of late frames, it is kept', () => {
  const quality = createVedutaQuality(1.53);
  assert.deepEqual(drive(quality, 120, () => 0.5), [{ ratio: 1.25, mesh: 64 }, { ratio: 1.25, mesh: 128 }, { ratio: 1, mesh: 64 }, { ratio: 1.25, mesh: 128 }]);
  assert.deepEqual(quality.level, { ratio: 1.25, mesh: 128 });
});

test('a parked view and long pauses are not evidence', () => {
  const quality = createVedutaQuality(1.53);
  for (let i = 0; i < 5000; i++) assert.equal(quality.sample(i * 16.7, false), null);
  for (let i = 0; i < 5000; i++) assert.equal(quality.sample(1e6 + i * 400, true), null);
});

function fakeMap() {
  const drawn = [], destroyed = [];
  const terrain = { meshSize: 128, _meshCache: { m__: { destroy: () => destroyed.push(128) } } };
  const shared = { terrainDepth: (painter, current) => { drawn.push(current.meshSize); current._meshCache.m__ ??= { destroy() {} }; }, terrain: () => {} };
  return { map: { terrain, painter: { drawFunctions: shared, terrainFacilitator: { depthDirty: false } } }, drawn, destroyed, shared };
}

test('the depth picture is drawn only for visible lamps, coarsely, on this map alone', () => {
  const { map, drawn, destroyed, shared } = fakeMap(), native = shared.terrainDepth, mesh = map.terrain._meshCache.m__; let night = false;
  assert.equal(tuneVedutaTerrain(map, () => night, 128), true);
  map.painter.drawFunctions.terrainDepth(map.painter, map.terrain); assert.deepEqual(drawn, []);
  night = true; map.painter.drawFunctions.terrainDepth(map.painter, map.terrain); assert.deepEqual(drawn, [VEDUTA_DEPTH_MESH]);
  assert.equal(map.terrain.meshSize, 128); assert.equal(map.terrain._meshCache.m__, mesh, 'the visible mesh is untouched');
  assert.equal(shared.terrainDepth, native, 'other maps keep the library table');
  const own = map.painter.drawFunctions; tuneVedutaTerrain(map, () => night, 64);
  assert.equal(map.painter.drawFunctions, own); assert.equal(map.terrain.meshSize, 64); assert.deepEqual(destroyed, [128]);
  refreshVedutaDepth(map); assert.equal(map.painter.terrainFacilitator.depthDirty, true);
});

test('an unknown library shape keeps the native draw', () => {
  for (const map of [{}, { terrain: null, painter: {} }, { terrain: { meshSize: 128 }, painter: { drawFunctions: { terrainDepth() {} } } }]) assert.equal(tuneVedutaTerrain(map, () => true, 64), false);
  refreshVedutaDepth({});
});

test('pinned MapLibre still reads terrain depth only for symbols and circles', () => {
  const read = path => readFileSync(new URL(`../node_modules/maplibre-gl/src/${path}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies['maplibre-gl'], '6.7.0');
  for (const name of ['fill_extrusion', 'line', 'fill', 'terrain', 'hillshade', 'background']) assert.doesNotMatch(read(`shaders/glsl/${name}.vertex.glsl`), /calculate_visibility|u_depth/);
  assert.match(read('shaders/glsl/symbol_icon.vertex.glsl'), /calculate_visibility/);
  assert.match(read('render/painter.ts'), /this\.drawFunctions\.terrainDepth\(this, this\.style\.map\.terrain\)/);
  assert.match(read('render/terrain.ts'), /const meshSize = this\.meshSize/);
});

test('a display that crawls below seven frames a second is helped too', () => {
  const quality = createVedutaQuality(1.53); let now = 0; const seen = [];
  // 1.25 is far too heavy for this display, 1.0 with light terrain is merely slow.
  while (now < 90000) { now += quality.level.ratio > 1 ? 220 : 60; const level = quality.sample(now, true); if (level) seen.push([Math.round(now / 1000), level.ratio, level.mesh]); }
  assert.equal(quality.level.ratio, 1, JSON.stringify(seen));
});
test('single stalls while the city loads still say nothing', () => {
  const quality = createVedutaQuality(1.25); let now = 0;
  for (let i = 0; i < 3000; i++) { now += i % 4 ? 16.7 : 400; assert.equal(quality.sample(now, true)?.ratio === 1, false); }
});
test('fewer pixels that turn twenty frames a second into thirty are kept', () => {
  const quality = createVedutaQuality(1.53); let now = 0;
  while (now < 60000) { now += quality.level.ratio > 1 ? 50 : 33.3; quality.sample(now, true); }
  assert.equal(quality.level.ratio, 1);
});
