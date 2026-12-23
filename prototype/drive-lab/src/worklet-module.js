const modules = new WeakMap();

/**
 * Registers one processor module per AudioContext, once.
 *
 * A context remembers a module download that failed and answers every later
 * request for the same address from that memory, without asking the network
 * (measured in Chromium). A new attempt therefore needs a new address, or a
 * processor lost once in a tunnel stays lost for the whole session. A slow
 * download is shared instead of being started twice.
 */
export function addWorkletModule(context, url) {
  let registered = modules.get(context);
  if (!registered) { registered = new Map(); modules.set(context, registered); }
  let entry = registered.get(url);
  if (!entry) { entry = { ready: null, failures: 0 }; registered.set(url, entry); }
  if (!entry.ready) {
    const address = entry.failures ? `${url}${url.includes("?") ? "&" : "?"}retry=${entry.failures}` : url;
    entry.ready = context.audioWorklet.addModule(address).catch((error) => {
      entry.failures += 1;
      entry.ready = null;
      throw error;
    });
  }
  return entry.ready;
}
