import assert from "node:assert/strict";
import test from "node:test";
import { addWorkletModule } from "../src/worklet-module.js";

/** Like Chromium: an address that failed once fails for ever, without a new request. */
function strictContext() {
  const settled = new Map(), requests = [];
  const context = {
    online: false, requests,
    audioWorklet: { addModule(url) {
      if (!settled.has(url)) { requests.push(url); settled.set(url, context.online); }
      return settled.get(url) ? Promise.resolve() : Promise.reject(new Error("AbortError"));
    } },
  };
  return context;
}

test("a processor lost in a tunnel loads when the network is back", async () => {
  const context = strictContext();
  await assert.rejects(addWorkletModule(context, "/assets/score.js"));
  await assert.rejects(addWorkletModule(context, "/assets/score.js"));
  context.online = true;
  await addWorkletModule(context, "/assets/score.js");
  await addWorkletModule(context, "/assets/score.js");
  assert.deepEqual(context.requests, ["/assets/score.js", "/assets/score.js?retry=1", "/assets/score.js?retry=2"]);
});

test("a slow download is shared, and every context registers its own", () => {
  let calls = 0;
  const make = () => ({ audioWorklet: { addModule: () => { calls += 1; return new Promise(() => {}); } } });
  const first = make(), second = make();
  assert.equal(addWorkletModule(first, "/a.js?v=1"), addWorkletModule(first, "/a.js?v=1"));
  void addWorkletModule(second, "/a.js?v=1");
  assert.equal(calls, 2);
});
