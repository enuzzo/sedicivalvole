import assert from "node:assert/strict";
import test from "node:test";
import {
  BUTTERWORTH_FOURTH_ORDER_Q,
  createManualEffectsGraph,
  MANUAL_EFFECT_IDS,
  manualEffectParameters,
} from "../src/manual-effects-graph.js";

class FakeParam {
  constructor(value = 0) { this.value = value; }
  cancelScheduledValues() {}
  setValueAtTime(value) { this.value = value; this.jumped = true; }
  setTargetAtTime(value) { this.value = value; }
}

class FakeNode {
  constructor(kind) {
    this.kind = kind;
    this.connections = [];
    this.disconnected = false;
  }
  connect(target) { this.connections.push(target); return target; }
  disconnect(target) {
    if (target) { this.connections = this.connections.filter((node) => node !== target); return; }
    this.connections = []; this.disconnected = true;
  }
}

class FakeOscillator extends FakeNode {
  constructor() {
    super("oscillator");
    this.frequency = new FakeParam();
    this.started = false;
    this.stopped = false;
  }
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

function createFakeContext() {
  const nodes = [];
  const make = (kind, values = {}) => {
    const node = Object.assign(new FakeNode(kind), values);
    nodes.push(node);
    return node;
  };
  return {
    currentTime: 0,
    sampleRate: 8_000,
    nodes,
    createGain: () => make("gain", { gain: new FakeParam() }),
    createDelay: () => make("delay", { delayTime: new FakeParam() }),
    createConvolver: () => make("convolver", { buffer: null, normalize: false }),
    createBiquadFilter: () => make("filter", {
      type: "lowpass",
      frequency: new FakeParam(),
      Q: new FakeParam(),
      gain: new FakeParam(),
    }),
    createWaveShaper: () => make("waveshaper", { curve: null, oversample: "none" }),
    createDynamicsCompressor: () => make("compressor", {
      threshold: new FakeParam(),
      knee: new FakeParam(),
      ratio: new FakeParam(),
      attack: new FakeParam(),
      release: new FakeParam(),
    }),
    createOscillator: () => {
      const node = new FakeOscillator();
      nodes.push(node);
      return node;
    },
    createBuffer: (channels, length) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { getChannelData: (channel) => data[channel] };
    },
  };
}

const allAt = (amount) => Object.fromEntries(MANUAL_EFFECT_IDS.map((id) => [id, amount]));
const authoredHits = Object.freeze({
  flanger: 0.78,
  reverb: 0.72,
  underwater: 0.76,
  phaser: 0.78,
  bitcrush: 0.72,
  bassDrive: 0.74,
  radioCut: 0.76,
  highCut: 0.76,
});

test("the performance graph owns exactly eight distinct effects and no retired Chorus", () => {
  assert.deepEqual(MANUAL_EFFECT_IDS, [
    "flanger",
    "reverb",
    "underwater",
    "phaser",
    "bitcrush",
    "bassDrive",
    "radioCut",
    "highCut",
  ]);
  assert.equal(MANUAL_EFFECT_IDS.includes("chorus"), false);
  assert.equal(new Set(MANUAL_EFFECT_IDS).size, 8);
});

test("zero depth is a neutral serial path and full depth reaches bounded extreme endpoints", () => {
  const zero = manualEffectParameters(allAt(0));
  for (const key of [
    "flangerWet", "reverbWet", "manualUnderwaterWet", "phaserWet",
    "bitcrushWet", "bassDriveWet", "radioCutWet", "highCutWet",
  ]) assert.equal(zero[key], 0, `${key} was not bypassed`);
  for (const key of [
    "flangerDry", "reverbDry", "manualUnderwaterDry", "phaserDry",
    "bitcrushDry", "bassDriveDry", "radioCutDry", "highCutDry",
  ]) assert.equal(zero[key], 1, `${key} was not unity`);

  const full = manualEffectParameters(allAt(1));
  assert.equal(Object.values(full.stunt).every((amount) => amount === 1), true);
  assert.ok(full.flangerDry <= 0.201);
  assert.ok(full.flangerWet >= 1.099);
  assert.ok(full.flangerFeedback < 0.7);
  assert.ok(full.reverbDry <= 0.3);
  assert.ok(full.reverbWet >= 1.099);
  assert.equal(full.manualUnderwaterDry, 0);
  assert.ok(full.manualUnderwaterWet >= 0.899);
  assert.ok(full.manualUnderwaterCutoffHz <= 225);
  assert.ok(full.manualUnderwaterSecondCutoffHz <= 350);
  assert.ok(full.manualUnderwaterPressureGainDb >= 8);
  assert.ok(full.manualUnderwaterTextureDrive >= 4);
  assert.ok(full.phaserDry <= 0.2);
  assert.ok(full.phaserWet >= 1.06);
  assert.ok(full.phaserModulationHz >= 1_980);
  assert.ok(full.phaserFeedback < 0.61);
  assert.equal(full.bitcrushDry, 0);
  assert.equal(full.bitcrushLevels, 4);
  assert.ok(full.bitcrushToneHz <= 1_100);
  for (const id of ["bassDrive", "radioCut", "highCut"]) {
    assert.equal(full[`${id}Dry`], 0, `${id} must not blend the unfiltered signal back in`);
    assert.equal(full[`${id}Wet`], 1, `${id} must stay at unity instead of adding drive or makeup`);
  }
  assert.ok(full.bassCutHz >= 1_700, "full Bass Cut leaves only the upper band");
  assert.ok(full.radioCutHighpassHz >= 950);
  assert.ok(full.radioCutLowpassHz <= 1_900);
  assert.ok(full.radioCutPresenceDb <= 6, "Mid Focus presence stays a gentle linear EQ");
  assert.ok(full.highCutCutoffHz <= 420, "full High Cut leaves only the low band");
  for (const key of ["bassCutResonance", "radioCutResonance", "highCutResonance"]) {
    assert.ok(full[key] <= BUTTERWORTH_FOURTH_ORDER_Q[1] + 4, `${key} resonance must stay within 4 dB of Butterworth`);
  }
});

test("the three tone effects are clean serial fourth-order filters at the authored hit", () => {
  const hit = manualEffectParameters(authoredHits);
  for (const id of ["bassDrive", "radioCut", "highCut"]) {
    assert.equal(hit[`${id}Dry`], 0);
    assert.equal(hit[`${id}Wet`], 1);
  }
  assert.ok(hit.bassCutHz > 250 && hit.bassCutHz < 600, `Bass Cut hit was ${hit.bassCutHz}`);
  assert.ok(hit.radioCutHighpassHz > 250 && hit.radioCutLowpassHz < 4_000);
  assert.ok(hit.highCutCutoffHz > 1_000 && hit.highCutCutoffHz < 2_000, `High Cut hit was ${hit.highCutCutoffHz}`);
  assert.equal(hit.bassCutResonance, BUTTERWORTH_FOURTH_ORDER_Q[1]);
  assert.equal(hit.highCutResonance, BUTTERWORTH_FOURTH_ORDER_Q[1]);
  const barely = manualEffectParameters({ highCut: 0.01 });
  assert.ok(barely.highCutWet > 0 && barely.highCutWet < 1);
  assert.ok(barely.highCutCutoffHz > 15_000, "the bypass crossfade completes while the cutoff is still out of band");
});

test("authored hits stay musical while the final slider segment unlocks the stunt zone", () => {
  const hit = manualEffectParameters(authoredHits);
  assert.deepEqual(hit.stunt, allAt(0));

  const justBelow = manualEffectParameters(allAt(0.82));
  assert.deepEqual(justBelow.stunt, allAt(0));

  const rising = manualEffectParameters(allAt(0.91));
  for (const amount of Object.values(rising.stunt)) {
    assert.ok(amount > 0.49 && amount < 0.51);
  }

  const full = manualEffectParameters(allAt(1));
  assert.ok(full.flangerDry < hit.flangerDry - 0.6);
  assert.ok(full.reverbWet > hit.reverbWet + 0.3);
  assert.ok(full.manualUnderwaterCutoffHz < hit.manualUnderwaterCutoffHz * 0.4);
  assert.equal(hit.manualUnderwaterTextureDrive, 0);
  assert.ok(full.manualUnderwaterTextureDrive >= 4);
  assert.ok(full.phaserModulationHz > hit.phaserModulationHz * 2);
  assert.ok(full.bitcrushLevels < hit.bitcrushLevels / 3);
  assert.ok(full.bassCutHz > hit.bassCutHz * 2.5);
  assert.ok(full.radioCutHighpassHz > hit.radioCutHighpassHz * 1.5);
  assert.ok(full.highCutCutoffHz < hit.highCutCutoffHz * 0.4);
});

test("the graph updates every processor, creates transfer curves, and tears down cleanly", () => {
  const context = createFakeContext();
  const graph = createManualEffectsGraph(context);
  const oscillators = context.nodes.filter((node) => node.kind === "oscillator");
  assert.equal(oscillators.length, 2);
  assert.equal(oscillators.every((node) => node.started), true);

  const result = graph.set(allAt(1));
  assert.deepEqual(result.values, allAt(1));
  const shapers = context.nodes.filter((node) => node.kind === "waveshaper");
  assert.equal(shapers.length, 2, "only Underwater texture and Bitcrush use transfer curves");
  assert.equal(shapers.every((node) => node.curve instanceof Float32Array), true);
  assert.equal(shapers.every((node) => node.curve.length === 4_097), true);

  graph.destroy();
  assert.deepEqual(graph.getSnapshot(), { values: allAt(1), destroyed: true });
  assert.equal(oscillators.every((node) => node.stopped), true);
  assert.equal(context.nodes.every((node) => node.disconnected), true);
  assert.equal(graph.set(allAt(0)), null);
});

test("an idle effect is not rendered, and a released one rings out before it is unplugged", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = createFakeContext();
  const graph = createManualEffectsGraph(context);
  const convolver = context.nodes.find((node) => node.kind === "convolver");
  const heads = () => context.nodes.filter((node) => node.connections.some((target) => target.kind === "delay" && target.connections.includes(convolver))).length;
  assert.deepEqual(graph.getActiveBranches(), []);
  assert.equal(heads(), 0, "the room was fed at rest");

  graph.set({ reverb: 0.72 });
  assert.deepEqual(graph.getActiveBranches(), ["reverb"]);
  assert.equal(heads(), 1);

  graph.set({ reverb: 0 });
  const advance = (seconds) => { context.currentTime += seconds; t.mock.timers.tick(seconds * 1000); };
  advance(0.5);
  assert.equal(heads(), 0, "a released room kept being fed");
  assert.deepEqual(graph.getActiveBranches(), ["reverb"], "the tail was cut");
  advance(4);
  assert.deepEqual(graph.getActiveBranches(), []);

  // A tap during the release must win over the pending unplug.
  graph.set({ reverb: 0.72 });
  graph.set({ reverb: 0 });
  advance(0.1);
  graph.set({ reverb: 0.72 });
  advance(10);
  assert.deepEqual(graph.getActiveBranches(), ["reverb"]);
  assert.equal(heads(), 1);
  graph.destroy();
});

test("a suspended context never cuts an effect that has not faded yet", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = createFakeContext();
  const graph = createManualEffectsGraph(context);
  graph.set({ highCut: 0.76 });
  graph.set({ highCut: 0 });
  t.mock.timers.tick(5_000);
  assert.deepEqual(graph.getActiveBranches(), ["highCut"], "the audio clock had not moved");
  graph.destroy();
});

test("from rest the processors start in place and only the mix ramps", () => {
  const context = createFakeContext();
  const graph = createManualEffectsGraph(context);
  graph.set({ highCut: 0.76 });
  const cutoff = manualEffectParameters({ highCut: 0.76 }).highCutCutoffHz;
  const moved = context.nodes.filter((node) => node.kind === "filter" && node.frequency.value === cutoff);
  assert.equal(moved.length, 2);
  assert.ok(moved.every((node) => node.frequency.jumped), "a pad swept down from the open position");
  graph.destroy();
});

test("the authored UNDERWATER hit leaves no untouched highs in the mix", () => {
  assert.equal(manualEffectParameters(authoredHits).manualUnderwaterDry, 0);
});

test("an effect changes the sound without jumping the volume, and rest is exact unity", () => {
  assert.deepEqual(manualEffectParameters({}).levelTrim, allAt(1));
  const full = manualEffectParameters(allAt(1)).levelTrim;
  // The uncorrected phaser peaked at +2 dBTP and underwater rose 5 LU.
  assert.ok(full.phaser < 0.7);
  assert.ok(full.underwater < 0.6);
  assert.ok(full.reverb > 1.6 && full.reverb < 2);
  for (const id of ["bassDrive", "radioCut", "highCut"]) assert.equal(full[id], 1);
});

test("the phaser sweep stays above 0 Hz up to its authored hit", () => {
  for (let value = 0.05; value <= 0.8; value += 0.05) {
    const { phaserCenterHz: centre, phaserModulationHz: sweep } = manualEffectParameters({ phaser: value });
    for (let stage = 0; stage < 4; stage += 1) {
      assert.ok(centre * (1 + stage * 0.34) - sweep * (1 + stage * 0.2) > 100, `${value} stage ${stage}`);
    }
  }
});
