import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { CombustionEngine } from "../src/engine/combustion/dsp.js";
import { COMBUSTION_ENGINES, COMBUSTION_ENGINE_IDS } from "../src/engine/combustion/engines.js";
import { parseFoleyBank } from "../src/engine/combustion/foley.js";
import { build } from "esbuild";
import assets from "../src/engine/combustion/foley-assets.json" with { type: "json" };

// The voice module names its worklets by URL, which only the bundler resolves.
const bundled = await build({ stdin: { contents: 'export { deliverFoley } from "./src/engine/procedural-voice.js"; export { ENGINE_PROFILES } from "./src/engine/profiles.js";', resolveDir: new URL("..", import.meta.url).pathname },
  bundle: true, format: "esm", platform: "node", write: false,
  plugins: [{ name: "worklet-url", setup(plugin) {
    plugin.onResolve({ filter: /\?audio-worklet$/ }, (args) => ({ path: args.path, namespace: "worklet-url" }));
    plugin.onLoad({ filter: /.*/, namespace: "worklet-url" }, () => ({ contents: 'export default "/worklet.js";' }));
  } }] });
const { deliverFoley, ENGINE_PROFILES } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);

const file = (url) => readFileSync(new URL(`../public${url}`, import.meta.url));
const bytes = (url) => { const data = file(url); return data.buffer.slice(data.byteOffset, data.byteOffset + data.length); };
const bank = parseFoleyBank(bytes(assets.bank.url));

function drive(id, { foley = true, seconds = 4, events = 1 } = {}) {
  const engine = new CombustionEngine(48000, COMBUSTION_ENGINES[id]);
  if (foley) engine.setFoley(bank);
  const frames = seconds * 48000, left = new Float32Array(frames), right = new Float32Array(frames);
  const rpm = new Float32Array(128), load = new Float32Array(128), boost = new Float32Array(128);
  for (let at = 0; at + 128 <= frames; at += 128) {
    const t = at / 48000, pull = t > 1 && t < 2.6;
    rpm.fill(pull ? 1500 + 3000 * (t - 1) : t >= 2.6 ? Math.max(1200, 6300 - 2600 * (t - 2.6)) : 900);
    load.fill(pull ? 0.95 : 0); boost.fill(pull ? 0.6 : 0);
    engine.process(left.subarray(at, at + 128), right.subarray(at, at + 128), 128, rpm, load, boost, 1, events);
  }
  return { engine, left, right };
}

test("the published grains and starts are the files the manifest names", () => {
  for (const asset of [assets.bank, ...Object.values(assets.starts)]) {
    const data = file(asset.url);
    assert.equal(data.length, asset.bytes);
    assert.equal(createHash("sha256").update(data).digest("hex"), asset.sha256);
  }
  assert.deepEqual(Object.keys(assets.starts).sort(), [...COMBUSTION_ENGINE_IDS].sort());
  for (const start of Object.values(assets.starts)) assert.ok(start.catch < start.handoff && start.handoff < start.end && start.end < 5 && start.gain < 6);
});

test("a damaged bank is refused as a whole", () => {
  const good = bytes(assets.bank.url);
  assert.throws(() => parseFoleyBank(new ArrayBuffer(4)));
  assert.throws(() => parseFoleyBank(good.slice(4)));
  assert.throws(() => parseFoleyBank(good.slice(0, good.byteLength - 4000)));
});

test("every engine stays finite and bounded with its grains, and repeats exactly", () => {
  for (const id of COMBUSTION_ENGINE_IDS) {
    const first = drive(id), again = drive(id);
    let peak = 0;
    for (const value of first.left) { assert.ok(Number.isFinite(value)); peak = Math.max(peak, Math.abs(value)); }
    assert.ok(peak > 0.02 && peak < 0.95, `${id} peak ${peak}`);
    assert.deepEqual(first.left, again.left, id);
    assert.notDeepEqual(first.left, drive(id, { foley: false }).left, `${id} ignores its grains`);
  }
});

test("only the crackling engines crackle, and never on stale evidence", () => {
  for (const id of COMBUSTION_ENGINE_IDS) {
    const crackles = ["v8-crossplane", "five-turbo"].includes(id);
    const { engine } = drive(id, { seconds: 6 });
    assert.equal(engine.popCount + engine.bangs > 0, crackles, id);
    const { engine: stale } = drive(id, { seconds: 6, events: 0 });
    assert.equal(stale.popCount + stale.bangs, 0, id);
  }
});

test("grains reach a voice late, never hold it, and stop when it is gone", async () => {
  const sent = [], port = { postMessage: (message) => sent.push(message.type) };
  let tries = 0;
  const wait = async () => {};
  assert.equal(await deliverFoley(port, assets.bank, async () => { if (++tries < 3) throw new Error("offline"); return new ArrayBuffer(8); }, { alive: () => true, wait }), true);
  assert.deepEqual([tries, sent], [3, ["foley"]]);
  assert.equal(await deliverFoley(port, assets.bank, async () => { throw new Error("offline"); }, { alive: () => true, wait }), false);
  let alive = true;
  assert.equal(await deliverFoley(port, assets.bank, async () => { alive = false; return new ArrayBuffer(8); }, { alive: () => alive, wait }), false);
  assert.equal(sent.length, 1);
  for (const profile of ENGINE_PROFILES.filter(({ voice }) => voice?.model === "combustion")) assert.equal(profile.voice.foley.url, assets.bank.url);
});

test("grains that arrive while the engine is pulling make no step", () => {
  for (const id of ["v12", "straight-six", "v10"]) {
    const engine = new CombustionEngine(48000, COMBUSTION_ENGINES[id]), left = new Float32Array(128), right = new Float32Array(128);
    let last = 0, before = 0, after = 0; const arrival = Math.round(48000 * 1.5 / 128), end = arrival + Math.round(48000 * 0.2 / 128);
    for (let block = 0; block < end; block++) {
      if (block === arrival) engine.setFoley(bank);
      engine.process(left, right, 128, [5500], [1], [0], 1, 0);
      for (const value of left) { const step = Math.abs(value - last); last = value; if (block > arrival - 200 && block < arrival) before = Math.max(before, step); else if (block === arrival) after = Math.max(after, step); }
    }
    assert.ok(after < before * 1.6, `${id}: ${after.toFixed(3)} against ${before.toFixed(3)}`);
  }
});
test("a stalled download is given up and asked for again", async () => {
  const signals = []; const port = { postMessage() {} };
  const sent = await deliverFoley(port, assets.bank, async (_, { signal }) => { signals.push(signal); if (signals.length < 2) throw new Error("stalled"); return new ArrayBuffer(8); }, { alive: () => true, wait: async () => {} });
  assert.equal(sent, true); assert.equal(signals.length, 2); assert.ok(signals.every((signal) => signal instanceof AbortSignal)); assert.notEqual(signals[0], signals[1]);
});
