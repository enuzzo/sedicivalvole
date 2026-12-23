import { vedutaHash } from './veduta-model.js';

/** One 120-degree strip of painted sky, repeated three times around the horizon. Visible fields are about 60 degrees. */
export const VEDUTA_CLOUDS = Object.freeze({ width: 2048, height: 256, degrees: 120, elevation: 16 });

/** Cumulus described in degrees: bearing and width along the strip, flat base and height above the horizon. */
function sky() {
  const clouds = [];
  // Distant banks sit on the haze, towers rise from it, loose puffs drift above. Far to near.
  for (let i = 0; i < 16; i++) clouds.push({ x: i * 7.5 + vedutaHash(i, 3) * 4, base: 0.35 + vedutaHash(i, 5) * 0.5, width: 7 + vedutaHash(i, 9) * 6, height: 0.7 + vedutaHash(i, 12) * 1.1, seed: i + 100 });
  for (const [x, base, width, height] of [[17, 1.1, 27, 8.2], [58, 1.3, 20, 5.4], [93, 1.0, 31, 9.4]]) clouds.push({ x, base, width, height, seed: Math.round(x) });
  for (let i = 0; i < 9; i++) clouds.push({ x: 6 + i * 13.3 + vedutaHash(i, 21) * 6, base: 1.6 + vedutaHash(i, 23) * 1.7, width: 6 + vedutaHash(i, 27) * 6, height: 1.2 + vedutaHash(i, 29) * 1.7, seed: i + 200 });
  for (let i = 0; i < 9; i++) clouds.push({ x: 2 + i * 13.1 + vedutaHash(i, 31) * 9, base: 4.4 + vedutaHash(i, 33) * 4.6, width: 2.6 + vedutaHash(i, 37) * 4, height: 0.5 + vedutaHash(i, 39) * 0.8, seed: i + 300 });
  return clouds;
}

/** Billows: a few leaning masses, broad and calm inside, breaking into ever smaller puffs along their upper rim. */
function puffs(cloud, scale) {
  const out = [], { seed } = cloud, half = cloud.width / 2, random = (index, salt) => vedutaHash(index * 1.37 + 3, seed * 0.71 + salt);
  const add = (x, y, r, z, generation, index) => {
    out.push({ x: x * scale, y: y * scale, r: r * scale, z: z * scale });
    if (generation >= 3 || r * scale < 2.2) return;
    const children = [9, 6, 4][generation];
    for (let i = 0; i < children; i++) {
      const key = index * 13 + i + 1, angle = (-0.10 + (i + random(key, 1)) / children * 1.20) * Math.PI;
      const size = r * (0.22 + random(key, 2) ** 1.6 * 0.34), out_ = 1 - size / r * (0.25 + random(key, 3) * 0.55);
      add(x + Math.cos(angle) * r * out_, y + Math.sin(angle) * r * out_, size, z + r * (random(key, 4) - 0.45) * 0.35, generation + 1, key);
    }
    // Billows swelling out of a broad mass, so its face is modelled too.
    if (!generation) for (let i = 0; i < 9; i++) {
      const key = index * 29 + i + 500, angle = random(key, 1) * Math.PI * 2, away = Math.sqrt(random(key, 2)) * r * 0.82, size = r * (0.24 + random(key, 3) * 0.24);
      add(x + Math.cos(angle) * away, y + Math.sin(angle) * away, size, z + Math.sqrt(Math.max(0, r * r - away * away)) - size * 0.42, 2, key);
    }
  };
  // Off-centre crown: the tower leans and never reads as a symmetric dome.
  const lean = (random(1, 5) - 0.5) * 0.8, masses = Math.max(4, Math.round(cloud.width / cloud.height * 2.1));
  for (let i = 0; i < masses; i++) {
    const u = ((i + 0.5 + (random(i, 6) - 0.5) * 0.7) / masses) * 2 - 1, side = Math.abs(u - lean) / (u > lean ? 1 - lean : 1 + lean);
    const crown = cloud.height * Math.max(0.2, (1 - side ** 1.35) * (0.72 + random(i, 7) * 0.36));
    const r = Math.min(crown * (0.42 + random(i, 8) * 0.14), cloud.width * 0.2);
    // One or two masses reach the crown; a skirt of low ones keeps the base long and level.
    add(u * half * 0.92, crown - r, r, random(i, 9) * r * 0.6, 0, i + 1);
    if (crown > r * 2.1) add((u * 0.92 + (random(i, 10) - 0.5) * 0.18) * half, Math.max(r * 0.5, crown - r * 2.2), r * 1.12, r * 0.35, 0, i + 40);
    add((u * 1.02 + (random(i, 11) - 0.5) * 0.1) * half, cloud.height * 0.05, cloud.height * (0.12 + random(i, 12) * 0.09), r * 0.7, 1, i + 80);
  }
  return out;
}

/**
 * Paints the strip in finite slices: red = light received, alpha = coverage. Row 0 is the horizon.
 * Colours come later from the light of the hour, so one image serves noon, dusk and night.
 */
export function* paintVedutaCloudsJob({ width, height, degrees } = VEDUTA_CLOUDS) {
  const data = new Uint8Array(width * height * 4), scale = width / degrees;
  const depth = new Float32Array(width * height), tone = new Float32Array(width * height), cover = new Float32Array(width * height);
  // A small tiled noise breaks the seams between billows.
  const ragged = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) {
    const x = i % 64 / 8, y = Math.floor(i / 64) / 8, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, n = (p, q) => vedutaHash((a + p) % 8 + 60, (b + q) % 8 + 9);
    ragged[i] = (n(0, 0) * (1 - u) + n(1, 0) * u) * (1 - v) + (n(0, 1) * (1 - u) + n(1, 1) * u) * v;
  }
  for (const cloud of sky()) {
    yield;
    const left = Math.floor((cloud.x - cloud.width * 0.75) * scale), right = Math.ceil((cloud.x + cloud.width * 0.75) * scale);
    const bottom = Math.max(0, Math.floor((cloud.base - 0.3) * scale)), top = Math.min(height - 1, Math.ceil((cloud.base + cloud.height * 1.35) * scale));
    const wrap = x => ((x % width) + width) % width;
    for (let y = bottom; y <= top; y++) for (let x = left; x <= right; x++) { const i = y * width + wrap(x); depth[i] = -1e9; cover[i] = 0; }
    const cx = cloud.x * scale, cy = cloud.base * scale;
    let count = 0;
    for (const puff of puffs(cloud, scale)) {
      if (++count % 24 === 0) yield;
      const px = cx + puff.x, py = cy + puff.y, reach = puff.r + 1;
      for (let y = Math.max(bottom, Math.floor(py - reach)); y <= Math.min(top, py + reach); y++) for (let x = Math.max(left, Math.floor(px - reach)); x <= Math.min(right, px + reach); x++) {
        const dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
        if (d >= reach) continue;
        const i = y * width + wrap(x), edge = Math.min(1, reach - d);
        if (edge > cover[i]) cover[i] = edge;
        const up = Math.sqrt(Math.max(0, puff.r * puff.r - d * d)), z = puff.z + up + ragged[(y & 63) * 64 + (x & 63)] * puff.r * 0.16;
        if (z <= depth[i] || d > puff.r) continue;
        depth[i] = z;
        // Every puff turns from the light by itself, inside the slower turn of the whole cloud.
        const lit = (-0.46 * dx + 0.74 * dy + 0.4 * up) / puff.r, high = (y - cy) / (cloud.height * scale), across = (x - cx) / (cloud.width * 0.5 * scale);
        tone[i] = Math.min(1, Math.max(0, 0.43 + lit * 0.27 + (high - 0.40) * 0.52 - across * 0.13));
      }
    }
    for (let y = bottom; y <= top; y++) for (let x = left; x <= right; x++) {
      const i = y * width + wrap(x); if (!cover[i]) continue;
      // A flat, slightly ragged base dissolving into the haze.
      const base = cy + (vedutaHash(Math.floor(x / 9), cloud.seed) - 0.5) * 2.5, alpha = cover[i] * Math.min(1, Math.max(0, (y - base) / 3.5));
      if (alpha <= 0) continue;
      const o = i * 4, before = data[o + 3] / 255, after = alpha + before * (1 - alpha);
      data[o] = Math.round((tone[i] * 255 * alpha + data[o] * before * (1 - alpha)) / after); data[o + 3] = Math.round(after * 255);
      cover[i] = 0;
    }
  }
  return { data, width, height };
}
