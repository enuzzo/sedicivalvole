import assert from "node:assert/strict";
import test from "node:test";
import { createConnectionWatch } from "../src/connection-watch.js";

function harness() {
  const h = { up: true, awake: true, probes: 0, returns: 0, delays: [], timers: new Map() };
  let id = 0;
  h.watch = createConnectionWatch({
    probe: async () => { h.probes += 1; if (!h.up) throw new Error("no route"); return true; },
    available: () => h.awake, onReturn: () => { h.returns += 1; },
    schedule: (callback, delay) => { h.timers.set(++id, callback); h.delays.push(delay); return id; },
    cancel: (timer) => h.timers.delete(timer),
  });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  h.suspect = async () => { h.watch.suspect(); await settle(); };
  h.tick = async () => { const [[key, callback]] = h.timers; h.timers.delete(key); callback(); await settle(); };
  return h;
}

test("a failing provider on a healthy connection costs one request and re-arms nobody", async () => {
  const h = harness();
  await h.suspect(); await h.suspect();
  assert.equal(h.returns, 0); assert.equal(h.timers.size, 0); assert.equal(h.probes, 2);
});

test("a long dead zone is asked about slowly, and its end is announced once", async () => {
  const h = harness(); h.up = false;
  h.watch.suspect(); h.watch.suspect(); await h.suspect();
  assert.equal(h.probes, 1, "one request at a time however many loaders fail");
  for (let i = 0; i < 20; i += 1) await h.tick();
  assert.deepEqual(h.delays.slice(0, 5), [5000, 10000, 20000, 30000, 30000]);
  h.up = true; await h.tick();
  assert.equal(h.returns, 1); assert.equal(h.timers.size, 0);
  await h.suspect(); assert.equal(h.returns, 1);
});

test("a hidden page asks nothing, and disposal stops everything", async () => {
  const h = harness(); h.up = false; h.awake = false;
  await h.suspect(); assert.equal(h.probes, 0); assert.equal(h.timers.size, 1);
  h.awake = true; await h.tick(); assert.equal(h.probes, 1);
  h.watch.dispose(); assert.equal(h.timers.size, 0);
});
