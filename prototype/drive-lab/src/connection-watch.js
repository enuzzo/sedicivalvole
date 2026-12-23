/**
 * Notices that the signal is back when the browser never says so.
 *
 * In a car the display stays joined to the car's own network, so
 * `navigator.onLine` is still true in a valley without signal and no `online`
 * event follows. Every loader gives up after its bounded window and would then
 * stay silent for the rest of the drive. A loader that fails calls `suspect()`.
 * Only if our own address really does not answer does this keep asking, one tiny
 * request at a time; the first answer tells every loader once. A healthy
 * connection costs one request and re-arms nobody, so a provider that is down on
 * its own keeps the bounded recovery it already has.
 */
export function createConnectionWatch({ probe, available, onReturn,
  schedule = (callback, delay) => setTimeout(callback, delay), cancel = (timer) => clearTimeout(timer) }) {
  let watching = false, lost = false, timer = null, attempts = 0, revision = 0;
  const later = (delay) => { timer = schedule(ask, delay); };
  async function ask() {
    timer = null;
    if (!available()) { later(30000); return; }
    const asked = revision;
    let answered = false;
    try { answered = await probe(); } catch { /* No answer is the answer. */ }
    if (asked !== revision) return;
    if (!answered) { lost = true; later(Math.min(30000, 5000 * 2 ** Math.min(attempts++, 3))); return; }
    const returned = lost;
    watching = lost = false; attempts = 0;
    if (returned) onReturn();
  }
  return {
    suspect() { if (!watching) { watching = true; void ask(); } },
    dispose() { revision += 1; watching = lost = false; attempts = 0; if (timer != null) cancel(timer); timer = null; },
  };
}

const RETURNED = "sedicivalvole:connection-returned";
const PROBE_TIMEOUT_MS = 10000;

async function probeOwnAddress() {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(`/?connection-check=${Date.now()}`, { method: "HEAD", cache: "no-store", credentials: "same-origin", signal: controller.signal });
    return response.ok;
  } finally { clearTimeout(deadline); }
}

let shared = null;
/** Call when a load fails. */
export function suspectConnection() {
  if (typeof window === "undefined") return;
  shared ??= createConnectionWatch({
    probe: probeOwnAddress,
    available: () => navigator.onLine !== false && document.visibilityState !== "hidden",
    onReturn: () => window.dispatchEvent(new Event(RETURNED)),
  });
  shared.suspect();
}
/** Runs `callback` when a connection that was really lost answers again. */
export function onConnectionReturn(callback) {
  window.addEventListener(RETURNED, callback);
  return () => window.removeEventListener(RETURNED, callback);
}
