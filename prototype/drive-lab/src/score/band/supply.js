// Brings the band's instruments from the worker that bakes them to the player.
//
// The intro starts a supply silently, so the band is usually ready before START.
// Instruments are handed over, not copied: a supply serves one player, and a
// second player gets a fresh one. Nothing is downloaded and nothing is stored.

/** Every sample buffer of an instrument once, for a transfer. */
export function instrumentBuffers({ zones }) {
  const buffers = new Set();
  for (const { takes } of zones) for (const { left, right } of takes) { buffers.add(left.buffer); buffers.add(right.buffer); }
  return [...buffers];
}

/** `first` resolves once the `first` instruments are there; if the worker dies, never. */
export function createBandSupply({ createWorker, first: needed = [] }) {
  const waiting = [];
  const missing = new Set(needed);
  let deliver = null;
  let failed = null;
  let onFailure = null;
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  let worker = null;

  function fail(error) {
    if (failed) return;
    failed = error instanceof Error ? error : new Error(String(error?.message || "The band's instruments could not be made"));
    worker?.terminate();
    onFailure?.(failed);
  }

  try {
    worker = createWorker();
    worker.onmessage = ({ data }) => {
      if (data.done) { worker.terminate(); return; }
      if (deliver) deliver(data.name, data.instrument); else waiting.push(data);
      missing.delete(data.name);
      if (missing.size === 0) resolveFirst();
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
  } catch (error) { fail(error); }

  return {
    first,
    /** Sends everything baked so far, and then each new instrument, to `player`. */
    serve(player, whenFailed) {
      deliver = player; onFailure = whenFailed;
      for (const { name, instrument } of waiting.splice(0)) deliver(name, instrument);
      if (failed) onFailure?.(failed);
    },
    get failed() { return failed; },
    /** Nobody is listening any more: stop baking. */
    dispose() { deliver = null; onFailure = null; waiting.length = 0; worker?.terminate(); },
  };
}

let warm = null;

/** Starts baking before anyone asks, for the intro. A second call does nothing. */
export function warmBand(options) {
  if (!warm || warm.failed) warm = createBandSupply(options);
}

/** The drive began with other music: stop baking and let go of what is ready (27 MB when complete). */
export function releaseBand() { warm?.dispose(); warm = null; }

/** The supply the intro started, once, or a new one. */
export function takeBand(options) {
  const supply = warm && !warm.failed ? warm : createBandSupply(options);
  warm = null;
  return supply;
}
