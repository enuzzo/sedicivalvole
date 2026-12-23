import { ShapeUtils, Vector2, Color } from 'three';
import { vedutaRoofFacets } from './veduta-model.js';

/** What a triangle is, for the Anime facade shader. */
export const VEDUTA_SURFACE = Object.freeze({ wall: 0, tiles: 1, terrace: 2, plain: 3 });
const colors = list => list.map(value => new Color(value));
const HOUSE_WALLS = colors(['#fbf1dc', '#f7e3bf', '#f4d3b0', '#fffaf0', '#f2dccb', '#e9e6d6', '#f6dc9c', '#dfe6e2']);
const BLOCK_WALLS = colors(['#f3ecdd', '#e8e4da', '#efe0c6', '#dfe3e6', '#f5ead0', '#e7d3bf']);
const ROOFS = colors(['#cc8769', '#c27a62', '#d59a7a', '#b87363', '#d2a98c', '#c98f74', '#a28575', '#8494a8', '#c98370', '#b09a8a', '#8d9e8f']);
const TERRACES = colors(['#d8d3c6', '#c9ccc8', '#dccdb6', '#c4ceca']);
const WHITE = new Color('#fdf8ec');
const pick = (list, value) => list[Math.min(list.length - 1, Math.floor(value * list.length))];

/** Offset a counter-clockwise ring by `distance` (positive inwards) or null when edges would collapse or flip. */
export function vedutaOffsetRing(ring, distance) {
  const n = ring.length, out = [];
  if (n < 3) return null;
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l1 < 1e-3 || l2 < 1e-3) return null;
    const n1 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1], n2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2];
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (k < 0.25) return null;
    out.push([b[0] + (n1[0] + n2[0]) / k * distance, b[1] + (n1[1] + n2[1]) / k * distance]);
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], c = out[i], d = out[(i + 1) % n];
    if ((b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1]) <= 0) return null;
  }
  return out;
}
function ringArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
  return area / 2;
}

/** Growing buffers for one merged illustrated mesh and one ground-light mesh. */
export function createVedutaHouseBuffers() {
  return { position: [], uv: [], color: [], detail: [], ground: [], groundLight: [] };
}
function triangle(buffers, a, b, c, uvs, color, detail) {
  buffers.position.push(...a, ...b, ...c); buffers.uv.push(...uvs[0], ...uvs[1], ...uvs[2]);
  for (let i = 0; i < 3; i++) { buffers.color.push(color.r, color.g, color.b); buffers.detail.push(...detail); }
}
/** Roof coordinates: metres along the ridge and down the slope, so tile courses follow every pitch. */
function slope(buffers, a, b, c, color, seed, surface) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, flat = Math.hypot(nx, ny);
  const dx = flat > 1e-6 ? nx / flat : 1, dy = flat > 1e-6 ? ny / flat : 0;
  const uv = p => [-dy * p[0] + dx * p[1], dx * p[0] + dy * p[1]];
  triangle(buffers, a, b, c, [uv(a), uv(b), uv(c)], color, [0, 0, seed, surface]);
}
function wall(buffers, a, b, low, high, color, seed, surface = VEDUTA_SURFACE.wall) {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]), height = high - low, detail = [width, height, seed, surface];
  const p = [[...a, low], [...b, low], [...a, high], [...b, high]], uv = [[0, 0], [width, 0], [0, height], [width, height]];
  triangle(buffers, p[0], p[1], p[2], [uv[0], uv[1], uv[2]], color, detail);
  triangle(buffers, p[2], p[1], p[3], [uv[2], uv[1], uv[3]], color, detail);
}
function cap(buffers, outer, holes, z, color, seed, surface) {
  const vertices = [...outer, ...holes.flat()];
  for (const face of ShapeUtils.triangulateShape(outer.map(p => new Vector2(...p)), holes.map(hole => hole.map(p => new Vector2(...p))))) {
    slope(buffers, ...face.map(index => [...vertices[index], z]), color, seed, surface);
  }
}
function box(buffers, x, y, low, w, d, h, color, top, seed) {
  const ring = [[x - w, y - d], [x + w, y - d], [x + w, y + d], [x - w, y + d]];
  for (let i = 0; i < 4; i++) wall(buffers, ring[i], ring[(i + 1) % 4], low, low + h, color, seed, VEDUTA_SURFACE.plain);
  cap(buffers, ring, [], low + h, top, seed, VEDUTA_SURFACE.plain);
}

/**
 * One illustrated building over its real footprint and height. Colours, roof pitch, chimneys and terraces are
 * decoration chosen from a stable geographic seed, never a survey. `ring` is counter-clockwise, `holes` clockwise.
 */
export function pushVedutaHouse(buffers, { ring, holes, base, top, seed, seed2 }) {
  const height = top - base, area = ringArea(ring), low = height < 17;
  const paint = pick(low && area < 420 ? HOUSE_WALLS : BLOCK_WALLS, seed), roof = pick(area > 600 ? ROOFS.slice(0, 6) : ROOFS, seed2);
  const loops = [ring, ...holes];
  const centre = ring.reduce((sum, p) => [sum[0] + p[0] / ring.length, sum[1] + p[1] / ring.length], [0, 0]);
  if (low) {
    for (const loop of loops) for (let i = 0; i < loop.length; i++) wall(buffers, loop[i], loop[(i + 1) % loop.length], base, top, paint, seed);
    const pitch = 0.3 + seed * 0.1, eaves = 0.55, wide = holes.length ? null : vedutaOffsetRing(ring, -eaves);
    // The roof plane crosses the wall head exactly; its overhang hangs below it.
    const gable = wide && vedutaRoofFacets(wide, top + 0.03 - eaves * pitch * 2, pitch, 5.2);
    if (gable) {
      const inner = vedutaRoofFacets(ring, top, pitch, 5.2);
      for (const half of gable.halves) for (let i = 1; i < half.length - 1; i++) slope(buffers, half[0], half[i], half[i + 1], roof, seed, VEDUTA_SURFACE.tiles);
      for (const face of inner?.gables ?? []) triangle(buffers, ...face, [[0, 0], [0, 0], [0, 0]], paint, [0, 0, seed, VEDUTA_SURFACE.plain]);
      if (seed2 > 0.35 && area > 45) {
        const ridge = Math.max(...gable.halves[0].map(p => p[2])), end = gable.halves[0].filter(p => p[2] > ridge - 0.01)[0] ?? [...centre, ridge];
        box(buffers, centre[0] + (end[0] - centre[0]) * 0.5, centre[1] + (end[1] - centre[1]) * 0.5, ridge - 0.7, 0.45, 0.45, 1.7, WHITE, roof, seed);
      }
      return;
    }
    // Any other footprint: a pitched skirt round every edge and a level crown.
    const outside = loops.map(loop => vedutaOffsetRing(loop, -eaves));
    for (const depth of [6, 4.4, 3, 1.8]) {
      const inside = loops.map(loop => vedutaOffsetRing(loop, depth));
      if (outside.some(loop => !loop) || inside.some(loop => !loop) || ringArea(inside[0]) < area * 0.04) continue;
      const crown = top + depth * pitch * 2, foot = top + 0.03 - eaves * pitch * 2;
      for (const [k, loop] of outside.entries()) for (let i = 0; i < loop.length; i++) {
        const j = (i + 1) % loop.length, a = [...loop[i], foot], b = [...loop[j], foot], c = [...inside[k][i], crown], d = [...inside[k][j], crown];
        slope(buffers, a, b, c, roof, seed, VEDUTA_SURFACE.tiles); slope(buffers, c, b, d, roof, seed, VEDUTA_SURFACE.tiles);
      }
      cap(buffers, inside[0], inside.slice(1), crown, roof, seed, VEDUTA_SURFACE.tiles);
      return;
    }
    cap(buffers, ring, holes, top + 0.02, roof, seed, VEDUTA_SURFACE.tiles);
    return;
  }
  // Tall blocks: a pale parapet round a terrace, with the lift housing where it fits.
  const rim = loops.map(loop => vedutaOffsetRing(loop, 0.6)), terrace = pick(TERRACES, seed2), parapet = rim.every(Boolean) ? 1 : 0;
  for (const [k, loop] of loops.entries()) for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length;
    wall(buffers, loop[i], loop[j], base, top + parapet, paint, seed);
    if (!parapet) continue;
    const a = [...loop[i], top + 1], b = [...loop[j], top + 1], c = [...rim[k][i], top + 1], d = [...rim[k][j], top + 1];
    slope(buffers, a, b, c, WHITE, seed, VEDUTA_SURFACE.plain); slope(buffers, c, b, d, WHITE, seed, VEDUTA_SURFACE.plain);
    wall(buffers, rim[k][j], rim[k][i], top, top + 1, WHITE, seed, VEDUTA_SURFACE.plain);
  }
  const inner = parapet ? rim : loops;
  cap(buffers, inner[0], inner.slice(1), top + 0.02, terrace, seed, VEDUTA_SURFACE.terrace);
  if (area > 150 && !holes.length && vedutaRoofFacets(ring, 0, 0.3, 5, 90)) box(buffers, ...centre, top, 2.4, 1.8, 2.6, paint, terrace, seed);
}

const SHADE = 0.42;
/** A footprint's cast shadow, draped on the ground: `ground(xy)` gives the height, `cast` the offset per metre. */
export function pushVedutaShadow(buffers, { ring, holes, height, cast, ground }) {
  const lift = p => [p[0], p[1], ground(p) + 0.45], tip = p => [p[0] + cast[0] * height, p[1] + cast[1] * height];
  const push = (p, light) => { buffers.ground.push(...lift(p)); buffers.groundLight.push(light); };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], c = tip(a), d = tip(b);
    for (const [p, light] of [[a, SHADE], [b, SHADE], [c, SHADE + 0.12], [c, SHADE + 0.12], [b, SHADE], [d, SHADE + 0.12]]) push(p, light);
  }
  const vertices = [...ring, ...holes.flat()];
  for (const face of ShapeUtils.triangulateShape(ring.map(p => new Vector2(...p)), holes.map(hole => hole.map(p => new Vector2(...p))))) for (const index of face) push(tip(vertices[index]), SHADE + 0.12);
}
/** The soft oval under a crown, leaning away from the sun. */
export function pushVedutaCrownShadow(buffers, { xy, radius, height, cast, ground }) {
  const length = Math.hypot(...cast) || 1, along = [cast[0] / length, cast[1] / length], stretch = radius * (1 + length * 0.45);
  const middle = [xy[0] + cast[0] * height, xy[1] + cast[1] * height], sides = 7;
  const rim = i => { const angle = i / sides * Math.PI * 2, u = Math.cos(angle) * stretch, v = Math.sin(angle) * radius; return [middle[0] + along[0] * u - along[1] * v, middle[1] + along[1] * u + along[0] * v]; };
  for (let i = 0; i < sides; i++) for (const [p, light] of [[middle, SHADE], [rim(i), SHADE + 0.1], [rim(i + 1), SHADE + 0.1]]) { buffers.ground.push(p[0], p[1], ground(p) + 0.5); buffers.groundLight.push(light); }
}
/** Night: light from the windows falls on the pavement round a lit house and fades within a few metres. */
export function pushVedutaSpill(buffers, { ring, strength, ground }) {
  const wide = vedutaOffsetRing(ring, -5.5); if (!wide) return;
  const inside = 1 - strength * 0.6;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    for (const [p, light] of [[ring[i], inside], [wide[i], 1], [ring[j], inside], [ring[j], inside], [wide[i], 1], [wide[j], 1]]) { buffers.ground.push(p[0], p[1], ground(p) + 0.4); buffers.groundLight.push(light); }
  }
}
