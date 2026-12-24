import processorUrl from "./procedural-processor.js?audio-worklet";
import combustionUrl from "./combustion/combustion-processor.js?audio-worklet";
import { addWorkletModule } from "../worklet-module.js";
// `model: "combustion"` selects the physically informed synthesizer (./combustion).
const PROCESSORS = Object.freeze({
  procedural: { url: processorUrl, name: "sedicivalvole-engine" },
  combustion: { url: combustionUrl, name: "sedicivalvole-combustion" },
});
export function abortableEnginePreparation(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("Engine preparation cancelled or timed out"));
    promise.then(value => { signal.removeEventListener("abort", abort); resolve(value); }, error => { signal.removeEventListener("abort", abort); reject(error); });
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
  });
}
/**
 * Sends the shared grain bank to a voice that is already able to play. It never
 * holds the voice back: without it the synthesizer sounds as it did before.
 */
export async function deliverFoley(port, asset, read, { alive, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  for (const pause of [0, 3000, 10000, 30000, 60000, 180000]) {
    if (pause) await wait(pause);
    if (!alive()) return false;
    // A request that stalls in a tunnel must not block the ones after it.
    const controller = new AbortController(), limit = setTimeout(() => controller.abort(), 20000);
    try {
      const bank = await read(asset, { signal: controller.signal });
      if (!alive()) return false;
      port.postMessage({ type: "foley", bank }, [bank]);
      return true;
    } catch { /* offline, stalled or damaged: try again later */ } finally { clearTimeout(limit); }
  }
  return false;
}
export async function prepareProceduralVoice(context, { foley, ...configuration }, destination, signal, read) {
  if (signal.aborted) throw new Error("Engine preparation cancelled");
  const processor = PROCESSORS[configuration.model ?? "procedural"];
  if (!processor) throw new Error("Unknown Engine voice model");
  await abortableEnginePreparation(addWorkletModule(context, processor.url), signal);
  const source = new AudioWorkletNode(context, processor.name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: configuration });
  const gain = context.createGain(); gain.gain.value = 0;
  source.connect(gain).connect(destination);
  let stopped = false;
  if (foley && read) void deliverFoley(source.port, foley, read, { alive: () => !stopped });
  return { source, gain, params: source.parameters,
    stop() { if (stopped) return; stopped = true; source.onprocessorerror = null; source.port.postMessage("dispose"); source.disconnect(); gain.disconnect(); source.port.close(); },
  };
}
