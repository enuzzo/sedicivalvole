/** How long a self-restoring renderer may wait for the browser to give its context back. */
export const CONTEXT_RESTORE_GRACE_MS = 3000;

/**
 * Watches one WebGL canvas for a lost graphics context.
 *
 * A lost context draws nothing and raises no exception, so without this the
 * visual stays black while its loop, telemetry and recovery all believe it runs.
 * MapLibre and three.js rebuild themselves when the browser gives the context
 * back, so they get a short wait first; `onGone` runs only if nothing came back.
 * `graceMs: 0` is for a renderer that cannot rebuild itself.
 */
export function watchContextLoss(canvas, onGone, {
  graceMs = 0,
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = (timer) => clearTimeout(timer),
} = {}) {
  if (!canvas?.addEventListener) return () => {};
  let timer = null;
  const clear = () => {
    if (timer != null) cancel(timer);
    timer = null;
  };
  const onLost = () => {
    clear();
    if (graceMs <= 0) onGone();
    else timer = schedule(() => { timer = null; onGone(); }, graceMs);
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", clear);
  return () => {
    clear();
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", clear);
  };
}
