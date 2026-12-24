// The worker is bundled like the audio processors: one self-contained file, at an
// address that also holds inside the packaged LAB.
import workerUrl from "./bake.worker.js?audio-worklet";
import { FIRST_INSTRUMENTS } from "./order.js";
import { releaseBand, takeBand, warmBand } from "./supply.js";

const options = {
  first: FIRST_INSTRUMENTS,
  createWorker: () => new Worker(workerUrl, { type: "module" }),
};

export const warmFractureBand = () => warmBand(options);
export const releaseFractureBand = releaseBand;
export const takeFractureBand = () => takeBand(options);
