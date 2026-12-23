/**
 * Picture quality that follows the frames the car really draws. It starts at the shared map ratio with full terrain,
 * climbs to the display's own ratio when 60 frames a second leave room, and when frames are late gives up first
 * terrain detail and then pixels. A step that does not help is undone: then the GPU is not the cause, and the
 * picture is kept.
 */
export const VEDUTA_QUALITY = Object.freeze({ start: 1.25, ceiling: 1.6, floor: 1, frames: 180, settle: 1500, late: 21, retry: 300000 });

export function vedutaQualityLevels(devicePixelRatio) {
  const native = Math.max(1, Math.min(VEDUTA_QUALITY.ceiling, Number(devicePixelRatio) > 0 ? Number(devicePixelRatio) : 1));
  const start = Math.min(VEDUTA_QUALITY.start, native), levels = [{ ratio: start, mesh: 64 }, { ratio: start, mesh: 128 }];
  if (start > VEDUTA_QUALITY.floor) levels.unshift({ ratio: VEDUTA_QUALITY.floor, mesh: 64 });
  if (native > start) levels.push({ ratio: native, mesh: 128 });
  return levels;
}

export function createVedutaQuality(devicePixelRatio) {
  const levels = vedutaQualityLevels(devicePixelRatio), refused = new Map(), failures = new Map();
  let index = levels.findIndex(level => level.mesh === 128);
  let last = null, quietUntil = 0, count = 0, late = 0, good = 0, bad = 0, trial = null;
  const move = (next, now, from = null) => {
    trial = from; index = next; count = late = good = bad = 0; last = null; quietUntil = now + VEDUTA_QUALITY.settle;
    return levels[index];
  };
  const refuse = (level, now) => {
    const times = (failures.get(level) ?? 0) + 1; failures.set(level, times);
    refused.set(level, times > 2 ? Infinity : now + VEDUTA_QUALITY.retry);
  };
  const allowed = (level, now) => level >= 0 && level < levels.length && now >= (refused.get(level) ?? 0);
  return {
    get level() { return levels[index]; },
    /** Call once per animation frame; `drawn` is false while the view rests. Returns a new level, or null. */
    sample(now, drawn) {
      if (!drawn) { last = null; return null; }
      const gap = last === null ? null : now - last; last = now;
      // Pauses, tab switches and one-off loading stalls say nothing about resolution.
      if (gap === null || gap > 150 || now < quietUntil) return null;
      count++; if (gap > VEDUTA_QUALITY.late) late++;
      // A window that is already late enough is judged at once: relief must not take longer than the climb.
      if (count < VEDUTA_QUALITY.frames && (count < 60 || late < VEDUTA_QUALITY.frames / 4)) return null;
      const share = late / count; count = late = 0;
      if (trial) {
        const { from, share: before } = trial; trial = null;
        if (index > from && share > Math.max(0.06, before + 0.04)) { refuse(index, now); return move(from, now); }
        if (index < from && share > before * 0.8) { refuse(index, now); return move(from, now); }
        return null;
      }
      good = share < 0.04 ? good + 1 : 0; bad = share > 0.25 ? bad + 1 : 0;
      if (good >= 3 && allowed(index + 1, now)) return move(index + 1, now, { from: index, share });
      if (bad >= 2) {
        // A step that did not help is skipped: too many pixels are not cured by a lighter terrain.
        let next = index - 1; while (next >= 0 && !allowed(next, now)) next--;
        if (next >= 0) return move(next, now, { from: index, share });
      }
      return null;
    },
  };
}
