import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { build } from "esbuild";

import { withReadinessTimeout } from "../src/promise-timeout.js";

test("FRACTURE processor recovery publishes one fallback state", async () => {
  const source = await readFile(new URL("../src/audio-engine.js", import.meta.url), "utf8");
  assert.equal(
    source.match(/arrangement = fallback\.getState\(\);/g)?.length ?? 0,
    1,
    "processor recovery retained a duplicate fallback state assignment",
  );
});

function deferred() {
  let resolvePromise;
  let rejectPromise;
  const promise = new Promise((resolveValue, rejectValue) => {
    resolvePromise = resolveValue;
    rejectPromise = rejectValue;
  });
  return { promise, resolve: resolvePromise, reject: rejectPromise };
}

class FakeTimers {
  constructor() {
    this.nextId = 1;
    this.timeouts = new Map();
    this.intervals = new Map();
  }

  setTimeout = (callback, delay) => {
    const id = this.nextId++;
    this.timeouts.set(id, { callback, delay });
    return id;
  };

  clearTimeout = (id) => { this.timeouts.delete(id); };

  setInterval = (callback, delay) => {
    const id = this.nextId++;
    this.intervals.set(id, { callback, delay });
    return id;
  };

  clearInterval = (id) => { this.intervals.delete(id); };

  runNextTimeout(delay) {
    const entry = [...this.timeouts.entries()].find(([, timer]) => timer.delay === delay);
    assert.ok(entry, `missing ${delay} ms timeout`);
    this.timeouts.delete(entry[0]);
    entry[1].callback();
  }

  runIntervals(delay) {
    for (const timer of this.intervals.values()) {
      if (timer.delay === delay) timer.callback();
    }
  }
}

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.events = [];
  }

  cancelScheduledValues(time) { this.events.push({ type: "cancel", time }); }
  setTargetAtTime(value, time, constant) {
    this.value = value;
    this.events.push({ type: "target", value, time, constant });
  }
  setValueAtTime(value, time) {
    this.value = value;
    this.events.push({ type: "set", value, time });
  }
  linearRampToValueAtTime(value, time) {
    this.value = value;
    this.events.push({ type: "ramp", value, time });
  }
  setValueCurveAtTime(curve, time, duration) {
    this.value = curve[curve.length - 1];
    this.events.push({ type: "curve", curve, time, duration });
  }
}

class FakeNode {
  constructor(label, graphEvents) {
    this.label = label;
    this.graphEvents = graphEvents;
    this.connections = new Set();
  }

  connect(target) {
    this.connections.add(target);
    this.graphEvents.push(`${this.label}:connect:${target.label}`);
    return target;
  }

  disconnect(target) {
    if (target) this.connections.delete(target);
    else this.connections.clear();
    this.graphEvents.push(`${this.label}:disconnect:${target?.label ?? "all"}`);
  }
}

class FakeSource extends FakeNode {
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

class FakeContext {
  constructor(addModule) {
    this.currentTime = 0;
    this.state = "running";
    this.sampleRate = 48_000;
    this.graphEvents = [];
    this.gains = [];
    this.filters = [];
    this.shapers = [];
    this.worklets = [];
    this.destination = new FakeNode("destination", this.graphEvents);
    this.audioWorklet = { addModule };
  }

  node(label) { return new FakeNode(label, this.graphEvents); }
  createGain() {
    const node = Object.assign(this.node(`gain-${this.gains.length}`), { gain: new FakeParam() });
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = Object.assign(this.node(`filter-${this.filters.length}`), {
      frequency: new FakeParam(), Q: new FakeParam(), gain: new FakeParam(),
    });
    this.filters.push(node);
    return node;
  }
  createWaveShaper() {
    const node = Object.assign(this.node(`waveshaper-${this.shapers.length}`), {
      curve: null,
      oversample: "none",
    });
    this.shapers.push(node);
    return node;
  }
  createChannelSplitter() { return this.node("splitter"); }
  createChannelMerger() { return this.node("merger"); }
  createAnalyser() {
    return Object.assign(this.node("analyser"), {
      fftSize: 256,
      smoothingTimeConstant: 0,
      getFloatTimeDomainData(buffer) { buffer.fill(0); },
    });
  }
  createDelay() { return Object.assign(this.node("delay"), { delayTime: new FakeParam() }); }
  createConvolver() { return Object.assign(this.node("convolver"), { buffer: null }); }
  createDynamicsCompressor() {
    return Object.assign(this.node("compressor"), {
      threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(),
      attack: new FakeParam(), release: new FakeParam(),
    });
  }
  createBuffer(channels, length) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData(channel) { return data[channel]; } };
  }
  createOscillator() {
    return Object.assign(new FakeSource("oscillator", this.graphEvents), {
      frequency: new FakeParam(), detune: new FakeParam(),
    });
  }
  createStereoPanner() { return Object.assign(this.node("panner"), { pan: new FakeParam() }); }
  createBufferSource() { return new FakeSource("buffer-source", this.graphEvents); }
  decodeAudioData() { return Promise.resolve({ duration: 1 }); }
  resume() { return Promise.resolve(); }
  close() { this.state = "closed"; return Promise.resolve(); }
}

const bundle = await build({
  entryPoints: [resolve("src/audio-engine.js")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  define: { __APP_BUILD__: JSON.stringify("audio-runtime-test") },
  plugins: [{
    name: "audio-engine-runtime-fakes",
    setup(builder) {
      builder.onResolve({ filter: /junction-player\.js$/ }, () => ({
        path: "junction-player",
        namespace: "runtime-fake",
      }));
      builder.onLoad({ filter: /.*/, namespace: "runtime-fake" }, () => ({
        contents: "export function createJunctionPlayer(...args) { return globalThis.__SV_TEST_JUNCTION_FACTORY__(...args); }",
      }));
      builder.onResolve({ filter: /\?audio-worklet$/ }, (args) => ({
        path: args.path,
        namespace: "worklet-url-fake",
      }));
      builder.onResolve({ filter: /band\/worker\.js$/ }, () => ({ path: "band-worker", namespace: "band-worker-fake" }));
      builder.onLoad({ filter: /.*/, namespace: "band-worker-fake" }, () => ({
        contents: "export function takeFractureBand() { return globalThis.__SV_TEST_BAND_FACTORY__(); }",
      }));
      builder.onLoad({ filter: /.*/, namespace: "worklet-url-fake" }, (args) => ({
        contents: `export default ${JSON.stringify(args.path)};`,
      }));
    },
  }],
});
const bundledUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const audioModule = await import(bundledUrl);

function fakeJunction(activationResults = []) {
  const calls = [];
  let destroyed = false;
  return {
    calls,
    player: {
      setActive(active) {
        calls.push({ method: "setActive", active });
        if (!active) return Promise.resolve();
        const result = activationResults.shift();
        return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
      },
      setSpeed() {},
      setBrake() {},
      getState() {
        return {
          score: "junction",
          scoreLabel: "JUNCTION",
          section: "PARK",
          motionLane: "PARK",
          tempo: 127,
          perceivedTempo: null,
          transportTempo: null,
          activeLanes: ["harmony", "atmosphere"],
        };
      },
      destroy() { destroyed = true; },
    },
    get destroyed() { return destroyed; },
  };
}

/** A band whose first instruments are ready at once, unless a test says otherwise. */
function fakeBand(first = Promise.resolve()) {
  const band = { player: null, whenFailed: null, disposed: 0, first, dispose() { band.disposed += 1; }, serve(player, whenFailed) { band.player = player; band.whenFailed = whenFailed; } };
  return band;
}

async function withFakeAudioEnvironment(options, run) {
  const originals = {
    window: globalThis.window,
    AudioWorkletNode: globalThis.AudioWorkletNode,
    junctionFactory: globalThis.__SV_TEST_JUNCTION_FACTORY__,
    bandFactory: globalThis.__SV_TEST_BAND_FACTORY__,
    performance: globalThis.performance,
    consoleError: console.error,
  };
  const timers = new FakeTimers();
  const junction = options.junction ?? fakeJunction();
  let clockMs = 0;
  const scoreModule = options.scoreModule ?? Promise.resolve();
  const bloomModule = options.bloomModule ?? new Promise(() => {});
  const context = new FakeContext((url) => (
    String(url).includes("bloom") ? bloomModule : typeof scoreModule === "function" ? scoreModule() : scoreModule
  ));
  class ContextFactory { constructor() { return context; } }
  class FakeWorkletNode extends FakeNode {
    constructor(owner, processorName) {
      super(`worklet-${processorName}`, owner.graphEvents);
      this.processorName = processorName;
      this.port = { onmessage: null, messages: [], postMessage: (message) => this.port.messages.push(message) };
      this.onprocessorerror = null;
      owner.worklets.push(this);
    }
  }
  globalThis.window = {
    AudioContext: ContextFactory,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  };
  globalThis.AudioWorkletNode = FakeWorkletNode;
  globalThis.__SV_TEST_JUNCTION_FACTORY__ = () => junction.player;
  const bands = [];
  globalThis.__SV_TEST_BAND_FACTORY__ = () => { bands.push(options.band?.() ?? fakeBand()); return bands.at(-1); };
  globalThis.performance = { now: () => clockMs };
  console.error = () => {};
  try {
    await run({
      context,
      timers,
      junction,
      bands,
      setClock(value) { clockMs = value; },
      createAudioEngine: audioModule.createAudioEngine,
      timeoutMs: audioModule.AUDIO_WORKLET_READY_TIMEOUT_MS,
    });
  } finally {
    globalThis.window = originals.window;
    globalThis.AudioWorkletNode = originals.AudioWorkletNode;
    globalThis.__SV_TEST_JUNCTION_FACTORY__ = originals.junctionFactory;
    globalThis.__SV_TEST_BAND_FACTORY__ = originals.bandFactory;
    globalThis.performance = originals.performance;
    console.error = originals.consoleError;
  }
}

test("a timed-out readiness promise aborts once and ignores a late completion", async () => {
  const timers = new FakeTimers();
  const pending = deferred();
  let aborted = 0;
  const bounded = withReadinessTimeout(pending.promise, {
    label: "test resource",
    timeoutMs: 12,
    schedule: timers.setTimeout,
    cancel: timers.clearTimeout,
    onTimeout: () => { aborted += 1; },
  });
  timers.runNextTimeout(12);
  await assert.rejects(bounded, /test resource timed out after 12 ms/);
  pending.resolve("late");
  await Promise.resolve();
  assert.equal(aborted, 1);
});

test("destroy invalidates a pending score load without constructing a late fallback graph", async () => {
  const score = deferred();
  await withFakeAudioEnvironment({ scoreModule: score.promise }, async ({ createAudioEngine, context, junction }) => {
    const engine = createAudioEngine();
    assert.equal(engine.getState().scoreStatus, "loading");
    const selection = engine.setScore("fracture");
    engine.destroy();
    score.resolve();
    assert.equal(await selection, "fracture");
    await Promise.resolve();
    assert.equal(context.worklets.length, 0);
    assert.equal(junction.calls.length, 0);
    await assert.rejects(engine.setScore("junction"), /Audio engine is closed/);
  });
});

test("Soundtrack can lend its AudioContext to vehicle macro detection without losing ownership", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine(null, null, null, {
      audioContext: context,
      deferScoreWorklets: true,
    });
    assert.equal(engine.context, context);
    engine.destroy();
    assert.equal(context.state, "running", "the macro engine closed Soundtrack's shared AudioContext");
  });
});

test("Soundtrack defers silent score worklets until Play the Road is selected", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine(null, null, null, {
      audioContext: context,
      deferScoreWorklets: true,
    });
    await Promise.resolve();
    assert.equal(context.worklets.length, 0, "Soundtrack started a silent Play the Road processor");
    assert.equal(engine.getState().scoreWorklets, "deferred");

    assert.equal(await engine.setScore("fracture"), "fracture");
    assert.ok(context.worklets.some((worklet) => worklet.processorName === "score-processor"));
    assert.equal(context.worklets.some((worklet) => worklet.processorName === "bloom-processor"), false);
    assert.equal(engine.getState().scoreWorklets, "requested");
    engine.destroy();
  });
});

test("a hung FRACTURE module reaches the JUNCTION safety bed at the bounded deadline", async () => {
  const score = deferred();
  const junction = fakeJunction([undefined]);
  await withFakeAudioEnvironment({ scoreModule: score.promise, junction }, async ({
    createAudioEngine, context, timers, timeoutMs,
  }) => {
    const engine = createAudioEngine();
    const selection = engine.setScore("fracture");
    timers.runNextTimeout(timeoutMs);
    assert.equal(await selection, "junction");
    assert.equal(junction.calls[0].active, true);
    assert.equal(engine.getState().scoreStatus, "error");
    assert.equal(context.gains[3].gain.value, 0);
    assert.equal(context.gains[4].gain.value, 1, "safety bed faded up from an already silent renderer");
    assert.equal(engine.getState().scoreStatus, "error", "fallback degradation was hidden after its crossfade");
    engine.destroy();
  });
});

test("FRACTURE lost once to the network plays when it is asked for again", async () => {
  let online = false;
  const scoreModule = () => (online ? Promise.resolve() : Promise.reject(new Error("HTTP status: 503")));
  await withFakeAudioEnvironment({ scoreModule, junction: fakeJunction([undefined, undefined]) }, async ({ createAudioEngine }) => {
    const engine = createAudioEngine();
    assert.equal(await engine.setScore("fracture"), "junction");
    assert.equal(await engine.setScore("fracture"), "junction", "still offline");
    online = true;
    assert.equal(await engine.setScore("fracture"), "fracture");
    engine.destroy();
  });
});

test("JUNCTION keeps its harmonic safety bed when both authored renderers fail", async () => {
  const score = deferred();
  const junction = fakeJunction([new Error("native bank unavailable")]);
  await withFakeAudioEnvironment({ scoreModule: score.promise, junction }, async ({
    createAudioEngine, context,
  }) => {
    const engine = createAudioEngine();
    engine.setSpeed(21);
    const selection = engine.setScore("junction");
    score.reject(new Error("AudioWorklet module unavailable"));
    assert.equal(await selection, "junction");
    assert.equal(context.gains[3].gain.value, 0);
    assert.equal(context.gains[4].gain.value, 1);
    assert.equal(engine.getState().scoreStatus, "error");
    assert.match(engine.getState().scoreError, /native bank unavailable/);
    assert.equal(junction.calls.filter((call) => call.active === false).length, 0);
    assert.equal(junction.destroyed, false);
    engine.destroy();
  });
});

test("a failed JUNCTION bank exposes its safety bed while FRACTURE is still loading", async () => {
  const score = deferred();
  const junction = fakeJunction([new Error("native bank unavailable")]);
  await withFakeAudioEnvironment({ scoreModule: score.promise, junction }, async ({
    createAudioEngine, context,
  }) => {
    const engine = createAudioEngine();
    const selection = engine.setScore("junction");
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(await selection, "junction");
    assert.equal(context.gains[3].gain.value, 0);
    assert.equal(context.gains[4].gain.value, 1, "safety bed waited for the FRACTURE timeout");
    assert.equal(context.worklets.length, 0, "the FRACTURE renderer was still pending");
    assert.equal(engine.getState().scoreStatus, "error");
    assert.match(engine.getState().scoreError, /FRACTURE is not yet audible/);

    score.resolve();
    await Promise.resolve();
    engine.destroy();
  });
});

test("FRACTURE failure still preserves JUNCTION's bed when native readiness rejects", async () => {
  const score = deferred();
  const junction = fakeJunction([new Error("native bank unavailable")]);
  await withFakeAudioEnvironment({ scoreModule: score.promise, junction }, async ({
    createAudioEngine, context,
  }) => {
    const engine = createAudioEngine();
    engine.setSpeed(21);
    const selection = engine.setScore("fracture");
    score.reject(new Error("AudioWorklet module unavailable"));
    assert.equal(await selection, "junction");
    assert.equal(context.gains[3].gain.value, 0);
    assert.equal(context.gains[4].gain.value, 1);
    assert.equal(engine.getState().scoreStatus, "error");
    assert.match(engine.getState().scoreError, /JUNCTION native unavailable/);
    assert.equal(junction.calls.filter((call) => call.active === false).length, 0);
    engine.destroy();
  });
});

test("a rejected JUNCTION reselection keeps its bed until the FRACTURE crossfade completes", async () => {
  const junction = fakeJunction([undefined, new Error("native bank unavailable")]);
  await withFakeAudioEnvironment({ junction }, async ({ createAudioEngine, context, timers }) => {
    const engine = createAudioEngine();
    await engine.setScore("fracture");
    await engine.setScore("junction");
    context.currentTime = 4;
    timers.runNextTimeout(4000);
    await Promise.resolve();

    await engine.setScore("junction");
    assert.equal(junction.calls.filter((call) => call.active === false).length, 0);
    assert.equal(engine.getState().scoreStatus, "error");
    context.currentTime = 8;
    timers.runNextTimeout(4000);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(junction.calls.filter((call) => call.active === false).length, 1);
    assert.equal(engine.getState().scoreStatus, "error");
    engine.destroy();
  });
});

test("a FRACTURE processor error immediately restores JUNCTION instead of fading silence", async () => {
  const pulses = [];
  const recoveries = [];
  const junction = fakeJunction([undefined]);
  await withFakeAudioEnvironment({ junction }, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine(
      (snapshot) => pulses.push(snapshot),
      undefined,
      (recovery) => recoveries.push(recovery),
    );
    await engine.setScore("fracture");
    const fractureNode = context.worklets.find((node) => node.processorName === "score-processor");
    assert.equal(typeof fractureNode.onprocessorerror, "function");
    fractureNode.onprocessorerror(new Event("processorerror"));
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(engine.getState().requestedScoreId, "junction");
    assert.equal(engine.getState().scoreStatus, "error");
    assert.equal(context.gains[3].gain.value, 0);
    assert.equal(context.gains[4].gain.value, 1);
    assert.equal(pulses.at(-1).motionLane, "PARK");
    assert.deepEqual(recoveries, [{
      failedScoreId: "fracture",
      activeScoreId: "junction",
      message: "FRACTURE audio processor stopped unexpectedly",
    }]);
    engine.destroy();
  });
});

const songsSent = (node) => node.port.messages.filter(({ type }) => type === "SONG").map(({ payload }) => payload.id);
const bandNodes = (context) => context.worklets.filter(({ processorName }) => processorName === "score-processor");

test("NIGHTCAST plays on FRACTURE's lane: one processor, one band, its own name", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context, bands }) => {
    const engine = createAudioEngine();
    assert.equal(await engine.setScore("fracture"), "fracture");
    const [node] = bandNodes(context);
    assert.deepEqual(songsSent(node), []);
    assert.equal(await engine.setScore("nightcast"), "nightcast");
    assert.equal(engine.getState().requestedScoreId, "nightcast");
    assert.equal(engine.getState().scoreStatus, "ready");
    node.port.onmessage({ data: { type: "SNAPSHOT", payload: { scoreId: "nightcast", scoreLabel: "NIGHTCAST" } } });
    assert.equal(engine.getState().score, "nightcast");
    assert.equal(engine.getState().scoreLabel, "NIGHTCAST");
    assert.equal(await engine.setScore("nightcast"), "nightcast");
    assert.equal(await engine.setScore("fracture"), "fracture");
    assert.deepEqual(songsSent(node), ["nightcast", "fracture"], "asking twice changes nothing");
    assert.equal(bandNodes(context).length, 1);
    assert.equal(bands.length, 1, "a second song baked a second band");
    engine.destroy();
  });
});

test("NIGHTCAST asked for first is what the new processor is born with", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine(null, null, null, { audioContext: context, deferScoreWorklets: true });
    assert.equal(await engine.setScore("nightcast"), "nightcast");
    assert.deepEqual(songsSent(bandNodes(context)[0]), ["nightcast"]);
    engine.destroy();
  });
});

test("NIGHTCAST hands over to a sampled score and back, and the last of several requests wins", async () => {
  const junction = fakeJunction();
  await withFakeAudioEnvironment({ junction }, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine();
    await engine.setScore("nightcast");
    const [node] = bandNodes(context);
    assert.equal(await engine.setScore("junction"), "junction");
    assert.equal(context.gains[3].gain.value, 0);
    assert.equal(context.gains[4].gain.value, 1);
    assert.equal(await engine.setScore("nightcast"), "nightcast");
    assert.equal(context.gains[3].gain.value, 1);
    assert.equal(context.gains[4].gain.value, 0);

    const answers = await Promise.all([
      engine.setScore("fracture"), engine.setScore("junction"), engine.setScore("fracture"), engine.setScore("nightcast"),
    ]);
    assert.equal(answers.at(-1), "nightcast");
    assert.equal(engine.getState().requestedScoreId, "nightcast");
    assert.deepEqual(songsSent(node), ["nightcast"], "a request that was overtaken still changed the song");
    assert.equal(await engine.setScore("junction"), "junction");
    assert.equal(await engine.setScore("fracture"), "fracture");
    assert.equal(songsSent(node).at(-1), "fracture");
    engine.destroy();
  });
});

test("a failed bank leaves the band playing the song it was on, and says so", async () => {
  const junction = fakeJunction([new Error("native bank unavailable")]);
  await withFakeAudioEnvironment({ junction }, async ({ createAudioEngine }) => {
    const engine = createAudioEngine();
    await engine.setScore("nightcast");
    assert.equal(await engine.setScore("junction"), "nightcast");
    assert.equal(engine.getState().requestedScoreId, "nightcast");
    engine.destroy();
  });
});

test("a processor that dies under NIGHTCAST is named, and the next one plays NIGHTCAST again", async () => {
  const recoveries = [];
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine(undefined, undefined, (recovery) => recoveries.push(recovery));
    await engine.setScore("nightcast");
    bandNodes(context)[0].onprocessorerror(new Event("processorerror"));
    await Promise.resolve();
    assert.deepEqual(recoveries, [{
      failedScoreId: "nightcast", activeScoreId: "junction", message: "NIGHTCAST audio processor stopped unexpectedly",
    }]);
    assert.equal(await engine.setScore("nightcast"), "nightcast");
    assert.equal(bandNodes(context).length, 2);
    assert.deepEqual(songsSent(bandNodes(context)[1]), ["nightcast"]);
    engine.destroy();
  });
});

test("the vehicle-effects master gates audio without suppressing braking telemetry", async () => {
  const effects = [];
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context, timers }) => {
    const engine = createAudioEngine(undefined, (effect) => effects.push(effect));
    await engine.setScore("fracture");
    const fractureNode = context.worklets.find((node) => node.processorName === "score-processor");

    engine.setVehicleEffectsEnabled(false);

    engine.brake();
    for (let tick = 0; tick < 8; tick += 1) timers.runIntervals(40);
    assert.deepEqual(Object.keys(engine.getMacroSnapshot().values), ["underwater"]);
    assert.ok(engine.getMacroSnapshot().values.underwater > 0.4, "UNDERWATER telemetry stopped");
    assert.equal(effects.includes("UNDERWATER"), true);
    assert.equal(
      fractureNode.port.messages.filter((message) => message.type === "BRAKE").at(-1).payload.brake,
      0,
      "UNDERWATER remained audible with effects off",
    );

    engine.setVehicleEffectsEnabled(true);
    assert.ok(
      fractureNode.port.messages.filter((message) => message.type === "BRAKE").at(-1).payload.brake > 0.4,
      "UNDERWATER did not return when effects were enabled",
    );
    engine.destroy();
  });
});

test("the shared manual chain is audible on every Play the Road score", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine();
    const allEffects = {
      flanger: 1,
      reverb: 1,
      underwater: 1,
      phaser: 1,
      bitcrush: 1,
      bassDrive: 1,
      radioCut: 1,
      highCut: 1,
    };
    const result = engine.setManualEffects(allEffects);
    assert.deepEqual(result.values, allEffects);
    assert.ok(result.parameters.flangerWet >= 0.6);
    assert.ok(result.parameters.reverbWet >= 0.6);
    assert.ok(result.parameters.manualUnderwaterCutoffHz <= 500);
    assert.ok(result.parameters.phaserWet >= 0.9);
    assert.ok(result.parameters.bitcrushLevels <= 8);
    assert.ok(result.parameters.bassCutHz >= 1_000);
    assert.ok(result.parameters.radioCutLowpassHz <= 3_300);
    assert.ok(result.parameters.highCutCutoffHz <= 1_200);
    assert.equal(context.gains[1].connections.has(context.gains[6]), true);
    assert.equal(context.gains.at(-1).connections.has(context.gains[0]), true);
    engine.destroy();
  });
});

test("Play the Road constructs no OPEN graph or BLOOM worklet", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context }) => {
    const engine = createAudioEngine();
    await engine.setScore("fracture");
    assert.deepEqual(context.worklets.map((node) => node.processorName), ["score-processor"]);
    assert.equal(context.gains[1].connections.has(context.gains[6]), true);
    assert.deepEqual(Object.keys(engine.getMacroSnapshot().values), ["underwater"]);
    engine.destroy();
  });
});

test("a stale vehicle-rate sample is published as zero to score consumers", async () => {
  const pulses = [];
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context, timers, setClock }) => {
    const engine = createAudioEngine((snapshot) => pulses.push(snapshot));
    await engine.setScore("fracture");
    const fractureNode = context.worklets.find((node) => node.processorName === "score-processor");
    setClock(1);
    engine.setSpeed(0);
    setClock(101);
    engine.setSpeed(20);
    fractureNode.port.onmessage({ data: { type: "SNAPSHOT", payload: { sceneId: "rest" } } });
    assert.ok(pulses.at(-1).accelerationMps2 > 0);
    setClock(5000);
    timers.runIntervals(40);
    assert.equal(pulses.at(-1).accelerationMps2, 0);
    engine.destroy();
  });
});

test("Engine bypasses all Flux effects and retains shared mute", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context, junction }) => {
    const engine = createAudioEngine();
    await engine.setScore("junction");
    engine.setSourceMode("engine");
    assert.equal(context.gains[1].gain.value, 0);
    assert.equal(engine.engineInput.gain.value, 1);
    assert.equal(engine.engineInput.connections.has(context.gains[0]), true);
    assert.equal(engine.engineInput.connections.has(context.gains[6]), false);
    const fluxOutput = context.gains.find(gain => gain !== engine.engineInput && gain.connections.has(context.gains[0]));
    assert.equal(fluxOutput.gain.value, 0, "Flux effect tails must not leak into Engine");
    assert.equal(junction.calls.at(-1).active, false);
    engine.setMuted(true);
    assert.equal(context.gains[0].gain.value, 0);
    engine.setSourceMode("flux");
    assert.equal(engine.engineInput.gain.value, 0);
    assert.equal(context.gains[1].gain.value, 1);
    assert.equal(fluxOutput.gain.value, 1);
    engine.destroy();
  });
});


test("Engine clears active UNDERWATER and cannot retrigger it while braking", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, timers }) => {
    const effects = [];
    const engine = createAudioEngine(undefined, effect => effects.push(effect));
    engine.brake();
    for (let i = 0; i < 8; i++) timers.runIntervals(40);
    assert.equal(effects.at(-1), "UNDERWATER");
    engine.setSourceMode("engine");
    assert.equal(effects.at(-1), null);
    engine.setVehicleEffectsEnabled(true);
    engine.brake();
    for (let i = 0; i < 20; i++) timers.runIntervals(40);
    assert.equal(engine.getMacroSnapshot().values.underwater, 0);
    assert.equal(effects.at(-1), null);
    engine.setSourceMode("flux");
    for (let i = 0; i < 8; i++) timers.runIntervals(40);
    assert.equal(effects.at(-1), "UNDERWATER");
    engine.destroy();
  });
});

test("mounted braking drives the actual Flux macro and releases on sensor loss at constant GPS speed", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, timers, setClock }) => {
    const engine = createAudioEngine();
    let sample = {frame:'tare-relative',generation:1,ageMs:0,road:{longitudinalMps2:-5,yawRate:0}};
    engine.setPhoneMotionProvider(()=>sample);
    setClock(1);engine.setSpeed(50);
    for(let t=41;t<=1201;t+=40){setClock(t);timers.runIntervals(40);}
    assert.ok(engine.getMacroSnapshot().values.underwater > .5, 'mounted deceleration must reach the real macro');
    sample=null;
    for(let t=1241;t<=5001;t+=40){setClock(t);timers.runIntervals(40);}
    assert.ok(engine.getMacroSnapshot().values.underwater < .01, 'lost sensor cannot hold underwater');
    engine.destroy();
  });
});

test('speed-source reset removes phone response before Demo takes ownership',async()=>{
 await withFakeAudioEnvironment({},async({createAudioEngine,timers,setClock})=>{
  const engine=createAudioEngine();let active=true;
  engine.setPhoneMotionProvider(()=>active?{frame:'tare-relative',generation:1,ageMs:0,road:{longitudinalMps2:-5,yawRate:0}}:null);
  setClock(1);engine.setSpeed(50);
  for(let t=41;t<=1201;t+=40){setClock(t);timers.runIntervals(40);}
  assert.ok(engine.getMacroSnapshot().values.underwater>.5);
  active=false;engine.resetMotionInput();assert.equal(engine.getMacroSnapshot().values.underwater,0);
  setClock(1241);engine.setSpeed(50);timers.runIntervals(40);
  assert.equal(engine.getMacroSnapshot().values.underwater,0);engine.destroy();
 });
});

/** Whole-km/h measurements, as the car reports them, against the real detector. */
async function brakeFromMeasurements({ decelerationMps2, periodMs, brakeMs = 2000, afterMs = 4000 }) {
  const trace = [], sent = [];
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, timers, setClock }) => {
    const engine = createAudioEngine(undefined, undefined, undefined, { onMacro: ({ values }) => sent.push(values.underwater) });
    const brakeAt = 4000;
    for (let at = 20; at <= brakeAt + brakeMs + afterMs; at += 20) {
      setClock(at);
      if (at % periodMs === 0) {
        const kmh = Math.round(90 - decelerationMps2 * 3.6 * Math.min(brakeMs, Math.max(0, at - brakeAt)) / 1000);
        engine.observeMeasuredSpeed(kmh, at);
        engine.setSpeed(kmh);
      }
      if (at % 40 === 0) {
        timers.runIntervals(40);
        trace.push({ at: at - brakeAt, amount: engine.getMacroSnapshot().values.underwater });
      }
    }
    engine.destroy();
  });
  return { trace, sent, brakeMs };
}

test("firm and emergency braking engage UNDERWATER quickly, hold it and let go", async () => {
  for (const decelerationMps2 of [3.6, 5, 7, 9]) {
    const { trace, sent, brakeMs } = await brakeFromMeasurements({ decelerationMps2, periodMs: 100 });
    const label = `${decelerationMps2} m/s2`;
    const engaged = trace.find(({ amount }) => amount >= 0.4)?.at;
    assert.ok(engaged <= 640, `${label} engaged after ${engaged} ms`);
    const held = trace.filter(({ at }) => at > 1000 && at < brakeMs);
    assert.ok(held.every(({ amount }) => amount >= 0.4), `${label} dropped the effect while still braking`);
    assert.ok(trace.find(({ at, amount }) => at > brakeMs && amount < 0.15)?.at - brakeMs <= 1000, `${label} did not let go`);
    assert.equal(sent.at(-1), 0, "the listener was not told that braking ended");
    assert.ok(Math.max(...sent) > 0.9);
  }
});

test("a once-a-second provider still triggers UNDERWATER, and lift-off never does", async () => {
  const slow = await brakeFromMeasurements({ decelerationMps2: 4, periodMs: 1000, brakeMs: 4000 });
  assert.ok(slow.trace.some(({ amount }) => amount >= 0.4), "1 Hz braking was never heard");
  for (const periodMs of [100, 160, 200, 240, 500, 1000]) {
    const lift = await brakeFromMeasurements({ decelerationMps2: 1.6, periodMs, brakeMs: 5000 });
    assert.ok(lift.trace.every(({ amount }) => amount < 0.4), `lift-off at ${periodMs} ms read as braking`);
  }
});

test("braking depth is sent once per change, not on every tick", async () => {
  await withFakeAudioEnvironment({}, async ({ createAudioEngine, context, timers }) => {
    const engine = createAudioEngine();
    await engine.setScore("fracture");
    const node = context.worklets.find(({ processorName }) => processorName === "score-processor");
    const count = () => node.port.messages.filter(({ type }) => type === "BRAKE").length;
    const before = count();
    for (let tick = 0; tick < 50; tick += 1) timers.runIntervals(40);
    assert.ok(count() - before <= 1, `${count() - before} BRAKE messages while nothing changed`);
    engine.destroy();
  });
});

test("FRACTURE starts without waiting for its instruments, and they reach its processor by transfer", async () => {
  const first = deferred();
  await withFakeAudioEnvironment({ band: () => fakeBand(first.promise) }, async ({ createAudioEngine, context, bands }) => {
    const engine = createAudioEngine();
    assert.equal(await engine.setScore("fracture"), "fracture");
    const [worklet] = context.worklets;
    worklet.port.postMessage = (message, transfer) => worklet.port.messages.push({ ...message, transfer });
    const side = new Int16Array(4);
    bands[0].player("kick", { rate: 48000, zones: [{ midi: 60, takes: [{ left: side, right: side }] }] });
    const sent = worklet.port.messages.at(-1);
    assert.equal(sent.type, "INSTRUMENT");
    assert.deepEqual(sent.transfer, [side.buffer]);
    engine.destroy();
    assert.equal(bands[0].disposed, 1);
  });
});

test("a band worker that dies hands over to JUNCTION, and the next request gets a new band", async () => {
  const junction = fakeJunction([undefined, undefined, undefined]);
  await withFakeAudioEnvironment({ junction }, async ({ createAudioEngine, context, bands }) => {
    const engine = createAudioEngine();
    assert.equal(await engine.setScore("fracture"), "fracture");
    bands[0].whenFailed(new Error("out of memory"));
    await Promise.resolve();
    assert.equal(engine.getState().requestedScoreId, "junction");
    assert.match(engine.getState().scoreError, /out of memory/);
    assert.equal(bands[0].disposed, 1);
    void engine.setScore("fracture");
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
    assert.equal(bands.length, 2);
    assert.equal(context.worklets.length, 2);
    engine.destroy();
  });
});
