/**
 * Terrain is most of the geometry of a Veduta frame: pinned MapLibre 6.7 draws every tile as a 128 x 128 mesh twice,
 * once for colour and once into a depth picture that only symbols and circles read. That picture is skipped while no
 * symbol is visible (the street lamps exist by day at zero opacity) and is drawn from a coarser mesh at night. The
 * visible mesh keeps its full detail, because a lighter one moves mountain skylines; a lighter one is available to the
 * quality ladder for a display that cannot keep up. All of this reaches past MapLibre's public API, so it is guarded:
 * on any other shape of the library nothing changes and the native draw stands.
 */
export const VEDUTA_DEPTH_MESH = 32;

export function tuneVedutaTerrain(map, lampsVisible, mesh) {
  const { painter, terrain } = map;
  if (!terrain?._meshCache || !Number.isFinite(terrain.meshSize) || typeof painter?.drawFunctions?.terrainDepth !== 'function') return false;
  if (terrain.meshSize !== mesh) {
    for (const item of Object.values(terrain._meshCache)) item.destroy();
    terrain._meshCache = {}; terrain.meshSize = mesh;
  }
  if (painter.drawFunctions.vedutaDepth) return true;
  const native = painter.drawFunctions.terrainDepth, coarse = new WeakMap();
  const terrainDepth = (owner, current) => {
    if (!lampsVisible()) return;
    const { meshSize, _meshCache } = current;
    if (!coarse.has(current)) coarse.set(current, {});
    current.meshSize = VEDUTA_DEPTH_MESH; current._meshCache = coarse.get(current);
    try { native(owner, current); } finally { current.meshSize = meshSize; current._meshCache = _meshCache; }
  };
  // The table is shared by every map on the page: this map gets its own copy.
  painter.drawFunctions = { ...painter.drawFunctions, terrainDepth, vedutaDepth: true };
  return true;
}
/** A depth picture skipped by day must be drawn once when the lamps appear over a parked view. */
export function refreshVedutaDepth(map) {
  if (map.painter?.terrainFacilitator) map.painter.terrainFacilitator.depthDirty = true;
}
