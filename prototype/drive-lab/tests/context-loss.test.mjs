import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CONTEXT_RESTORE_GRACE_MS, watchContextLoss } from "../src/context-loss.js";

function harness(options = {}) {
  const canvas = new EventTarget(), timers = new Map();
  let id = 0, gone = 0;
  const stop = watchContextLoss(canvas, () => { gone += 1; }, {
    schedule: (callback, delay) => { timers.set(++id, { callback, delay }); return id; },
    cancel: (timer) => timers.delete(timer),
    ...options,
  });
  return {
    timers, stop,
    gone: () => gone,
    fire: (type) => canvas.dispatchEvent(new Event(type)),
    elapse: () => { for (const [key, { callback }] of [...timers]) { timers.delete(key); callback(); } },
  };
}

test("a renderer that cannot rebuild itself is reported at once", () => {
  const h = harness();
  h.fire("webglcontextlost");
  assert.equal(h.gone(), 1);
  assert.equal(h.timers.size, 0);
});

test("a context given back within the grace period is not a failure", () => {
  const h = harness({ graceMs: CONTEXT_RESTORE_GRACE_MS });
  h.fire("webglcontextlost");
  assert.equal([...h.timers.values()][0].delay, CONTEXT_RESTORE_GRACE_MS);
  h.fire("webglcontextrestored");
  h.elapse();
  assert.equal(h.gone(), 0);
});

test("a context never given back is reported once, and nothing survives the owner", () => {
  const h = harness({ graceMs: 10 });
  h.fire("webglcontextlost");
  h.fire("webglcontextlost");
  assert.equal(h.timers.size, 1);
  h.elapse();
  assert.equal(h.gone(), 1);
  h.fire("webglcontextlost");
  h.stop();
  assert.equal(h.timers.size, 0);
  h.fire("webglcontextlost");
  h.elapse();
  assert.equal(h.gone(), 1);
});

test("every WebGL visual hears its own lost context", async () => {
  const fields = [
    "flux-field.jsx", "interstate-7-field.jsx", "environments/drivey/drivey-field.jsx",
    "environments/meridian/meridian-field.jsx", "environments/prtcl/prtcl-field.jsx",
    "environments/atlas/atlas-field.jsx", "environments/radar/air-atlas-field.jsx",
    "environments/veduta/veduta-field.jsx", "environments/shadergradient/shadergradient-field.jsx",
    "environments/basalt/basalt-field.jsx",
  ];
  for (const field of fields) {
    const source = await readFile(new URL(`../src/${field}`, import.meta.url), "utf8");
    assert.ok(/watchContextLoss\(|"webglcontextlost"|'webglcontextlost'/.test(source), `${field} never hears a lost context`);
  }
});
