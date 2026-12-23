const LIMIT = 256;
const METADATA = "metadata";

/** Whether a failed tile can still be on screen: the oblique view reaches a few tiles, never the ones driven past. */
export function tileInReach(tile, point, reach = 6) {
  if (!Number.isFinite(tile?.z) || !Number.isFinite(point?.latitude) || !Number.isFinite(point?.longitude)) return true;
  const size = 2 ** tile.z, latitude = Math.max(-85, Math.min(85, point.latitude)) * Math.PI / 180;
  const x = (point.longitude + 180) / 360 * size, y = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 * size;
  const across = Math.abs(tile.x + 0.5 - x);
  return Math.min(across, size - across) <= reach && Math.abs(tile.y + 0.5 - y) <= reach;
}

/**
 * Remembers which tiles a map could not load, and loads exactly those again.
 *
 * In pinned MapLibre 6.7 `refreshTiles(source)` never reloads a vector tile that
 * failed: it marks the tile "loading" and then waits for a load nobody started,
 * so the hole stays until the car leaves it. Naming the tiles takes the path that
 * does ask the network again.
 */
export function createTileFailures() {
  const failures = new Map();
  const key = (sourceId, canonical) => `${sourceId ?? "unknown"}:${canonical ? `${canonical.z}/${canonical.x}/${canonical.y}` : METADATA}`;
  return {
    get size() { return failures.size; },
    /** From a MapLibre `error` event. */
    record({ sourceId, tile } = {}) {
      const canonical = tile?.tileID?.canonical ?? null, id = key(sourceId, canonical);
      failures.delete(id);
      if (failures.size >= LIMIT) failures.delete(failures.keys().next().value);
      failures.set(id, { sourceId, canonical });
    },
    /** From a MapLibre `sourcedata` event. */
    settle({ sourceId, tile, sourceDataType } = {}) {
      if (tile?.state === "loaded") failures.delete(key(sourceId, tile.tileID?.canonical));
      if (sourceDataType === METADATA) failures.delete(key(sourceId, null));
    },
    /** Forgets tiles that can no longer be on screen. */
    keep(visible) {
      for (const [id, { canonical }] of failures) if (canonical && !visible(canonical)) failures.delete(id);
    },
    metadataFailed: (sourceId) => failures.has(key(sourceId, null)),
    /** Asks for every remembered tile once; a new failure is remembered again. */
    retry(map) {
      const bySource = new Map();
      for (const { sourceId, canonical } of failures.values()) {
        if (sourceId && canonical) bySource.set(sourceId, [...(bySource.get(sourceId) ?? []), { z: canonical.z, x: canonical.x, y: canonical.y }]);
      }
      failures.clear();
      for (const [sourceId, tiles] of bySource) if (map.getSource(sourceId)) map.refreshTiles(sourceId, tiles);
    },
  };
}
