import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createTileFailures, tileInReach } from "../src/environments/map-tile-failures.js";

const tile = (x, state) => ({ tileID: { canonical: { z: 14, x, y: 5828 } }, state });

test("only the tiles that failed are asked for again, by name", () => {
  const failures = createTileFailures(), calls = [];
  const map = { getSource: (id) => id !== "removed", refreshTiles: (...args) => calls.push(args) };
  failures.record({ sourceId: "roads", tile: tile(1) });
  failures.record({ sourceId: "roads", tile: tile(2) });
  failures.record({ sourceId: "terrain", tile: tile(3) });
  failures.record({ sourceId: "removed", tile: tile(4) });
  failures.settle({ sourceId: "roads", tile: tile(2, "loaded") });
  failures.retry(map);
  assert.deepEqual(calls, [["roads", [{ z: 14, x: 1, y: 5828 }]], ["terrain", [{ z: 14, x: 3, y: 5828 }]]]);
  assert.equal(failures.size, 0);
});

test("a source description that failed is known apart from its tiles, and a long drive stays bounded", () => {
  const failures = createTileFailures();
  failures.record({ sourceId: "roads" });
  assert.equal(failures.metadataFailed("roads"), true);
  failures.keep(() => false);
  assert.equal(failures.metadataFailed("roads"), true, "a source is never out of view");
  failures.settle({ sourceId: "roads", sourceDataType: "metadata" });
  assert.equal(failures.size, 0);
  for (let x = 0; x < 1000; x += 1) failures.record({ sourceId: "roads", tile: tile(x) });
  assert.equal(failures.size, 256);
  failures.keep(({ x }) => x > 997);
  assert.equal(failures.size, 2);
});

test("no map relies on the refresh that pinned MapLibre never completes", () => {
  for (const name of ["atlas/atlas-field.jsx", "veduta/veduta-field.jsx"]) {
    const source = readFileSync(new URL(`../src/environments/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /refreshTiles\(/, name);
    assert.match(source, /createTileFailures\(\)/, name);
  }
});

test('a tile that failed kilometres ago no longer keeps the map interrupted', () => {
  const lugano = { latitude: 46.0037, longitude: 8.9511 }, tile = { z: 14, x: 8599, y: 5828 };
  assert.equal(tileInReach(tile, lugano), true);
  assert.equal(tileInReach(tile, { ...lugano, latitude: 46.16 }), false);
  assert.equal(tileInReach(undefined, lugano), true, 'a failure without a tile is about the whole source');
  assert.equal(tileInReach({ z: 14, x: 0, y: 8192 }, { latitude: 0, longitude: 179.99 }), true, 'the date line is not a border');
});
