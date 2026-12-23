import { bakeInstrument } from "./bake.js";
import { BAND_INSTRUMENTS } from "./order.js";
import { instrumentBuffers } from "./supply.js";

for (const name of BAND_INSTRUMENTS) {
  const instrument = bakeInstrument(name);
  self.postMessage({ name, instrument }, instrumentBuffers(instrument));
}
self.postMessage({ done: true });
