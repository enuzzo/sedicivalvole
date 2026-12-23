const RETRY_MS = [250, 1000, 3000, 10000];

/**
 * Keeps an AudioContext running while somebody expects to hear it.
 *
 * A phone call, another app or a lost output device suspends the context from
 * outside ("interrupted" in Safari, "suspended" elsewhere) and nobody asks for it
 * back: the instrument goes silent with its controls still saying it plays. This
 * asks again, only in the foreground and only while `wanted()`; a deliberate pause
 * is never undone. A touch asks at once, because some browsers need a gesture.
 */
export function keepAudioRunning(context, { wanted, onRevived = () => {}, doc = document, host = window,
  schedule = (callback, delay) => setTimeout(callback, delay), cancel = (id) => clearTimeout(id) }) {
  let timer = null, attempts = 0, disposed = false;
  const down = () => context.state !== "running" && context.state !== "closed";
  const wait = () => {
    if (timer !== null || disposed) return;
    timer = schedule(() => { timer = null; ask(); }, RETRY_MS[Math.min(attempts, RETRY_MS.length - 1)]);
  };
  const ask = () => {
    if (disposed || !down()) return;
    // Not wanted now, or hidden: look again later without asking for anything.
    if (doc.visibilityState !== "hidden" && wanted()) {
      attempts++;
      // resume() may stay pending for ever without an output device.
      Promise.resolve(context.resume()).catch(() => {});
    }
    if (down()) wait();
  };
  const changed = () => {
    if (down()) { wait(); return; }
    if (attempts && context.state === "running") onRevived(attempts);
    attempts = 0; cancel(timer); timer = null;
  };
  const now = () => { if (disposed || !down()) return; attempts = 0; cancel(timer); timer = null; ask(); };
  context.addEventListener("statechange", changed);
  doc.addEventListener("visibilitychange", now);
  host.addEventListener("pointerup", now);
  if (down()) wait();
  return () => {
    disposed = true; cancel(timer);
    context.removeEventListener("statechange", changed);
    doc.removeEventListener("visibilitychange", now);
    host.removeEventListener("pointerup", now);
  };
}
