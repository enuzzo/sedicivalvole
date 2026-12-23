import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { keepAudioRunning } from "../src/audio-revival.js";

function rig({ obeys = true } = {}) {
  const context = Object.assign(new EventTarget(), { state: "running", asked: 0, resume() {
    this.asked += 1;
    if (!obeys) return new Promise(() => {});
    this.to("running"); return Promise.resolve();
  }, to(state) { this.state = state; this.dispatchEvent(new Event("statechange")); } });
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" }), host = new EventTarget();
  const timers = new Map(); let id = 0;
  const run = () => { const [first] = timers; if (!first) return false; timers.delete(first[0]); first[1](); return true; };
  const state = { wanted: true, revived: [] };
  const dispose = keepAudioRunning(context, { wanted: () => state.wanted, onRevived: (n) => state.revived.push(n), doc, host,
    schedule: (callback) => { timers.set(++id, callback); return id; }, cancel: (key) => timers.delete(key) });
  return { context, doc, host, timers, run, state, dispose, obey(value) { obeys = value; } };
}

test("a context taken away by the system comes back by itself", () => {
  for (const taken of ["interrupted", "suspended"]) {
    const r = rig(); r.context.to(taken); r.run();
    assert.equal(r.context.state, "running"); assert.deepEqual(r.state.revived, [1]); assert.equal(r.timers.size, 0);
  }
});

test("a deliberate pause is left alone, and ends when playback is wanted again", () => {
  const r = rig(); r.state.wanted = false; r.context.to("suspended");
  for (let i = 0; i < 5; i += 1) r.run();
  r.host.dispatchEvent(new Event("pointerup"));
  assert.equal(r.context.asked, 0);
  r.state.wanted = true; r.run();
  assert.equal(r.context.state, "running");
});

test("nothing is asked while hidden; the return and a touch both ask at once", () => {
  const r = rig({ obeys: false }); r.doc.visibilityState = "hidden"; r.context.to("interrupted"); r.run();
  assert.equal(r.context.asked, 0);
  r.doc.visibilityState = "visible"; r.doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(r.context.asked, 1);
  r.obey(true); r.host.dispatchEvent(new Event("pointerup"));
  assert.equal(r.context.state, "running");
});

test("one request waits at a time, and a disposed or closed context is left alone", () => {
  const r = rig({ obeys: false }); r.context.to("suspended"); r.context.to("suspended");
  assert.equal(r.timers.size, 1);
  r.dispose(); assert.equal(r.timers.size, 0);
  r.host.dispatchEvent(new Event("pointerup")); assert.equal(r.context.asked, 0);
  const closed = rig(); closed.context.to("closed"); assert.equal(closed.timers.size, 0);
});

test("App keeps the shared context alive for every mode, and a mode change ends a paused score", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /keepAudioRunning\(context, \{/);
  for (const name of ["chooseExperienceMode", "switchMusicMode"]) {
    const body = app.slice(app.indexOf(`const ${name} = useCallback`)).slice(0, 900);
    assert.match(body, /setPlayRoadPaused\(false\)/, name);
  }
});
