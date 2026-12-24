// Response and cost measurements: how quickly an effect is heard and seen, and
// what the audio graph, the main thread and a long session cost.
//
//   QA_URL=http://localhost:5183/ npm run qa:response -- [dsp] [brake] [tap] [frames] [soak] [--json file]
//
// Needs the dev server: the DSP part imports the real source modules. Run the
// same command against a second checkout to compare two revisions. Frames are
// rendered by software GL here, so frame figures compare revisions on one
// machine and say nothing absolute about a Tesla. Nothing is played aloud.
import fs from "node:fs/promises";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.QA_URL || "http://localhost:5183/";
const args = process.argv.slice(2);
const jsonFile = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const ALL = ["dsp", "brake", "tap", "frames", "soak"];
const chosen = args.filter((arg) => ALL.includes(arg));
const parts = chosen.length ? chosen : ALL.slice(0, 4);
const visuals = (process.env.QA_VISUALS || "Aperture,Vertigo,Meridian,Drivey,Prtcl,Gradient,Basalt").split(",");
const soakSeconds = Number(process.env.QA_SOAK_SECONDS) || 180;
const result = { url: base };
const round = (value, digits = 1) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_EXECUTABLE || undefined,
  args: ["--mute-audio", "--use-gl=angle", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--enable-precise-memory-info"],
});

async function open({ drive = "steady", speed = 72, bare = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 773, height: 601 }, deviceScaleFactor: 1, colorScheme: "dark" });
  const page = await context.newPage();
  await page.route("**/api/**", (route) => route.abort());
  await page.addInitScript(({ drive, speed }) => {
    localStorage.setItem("sedicivalvole.appearance.v1", "dark");
    localStorage.setItem("sedicivalvole.preferences.v2", JSON.stringify({ themeId: "red" }));
    const started = performance.now();
    window.__speed = () => {
      if (drive === "steady") return speed;
      const t = ((performance.now() - started) / 1000) % 40;
      return t < 14 ? t * 9 : t < 22 ? 126 : t < 30 ? 126 - (t - 22) * 14 : 14;
    };
    const fix = () => ({ timestamp: Date.now(), coords: { speed: window.__speed() / 3.6, heading: 90, accuracy: 4, latitude: 45.4642, longitude: 9.19 } });
    Object.defineProperty(navigator, "geolocation", { value: {
      watchPosition(callback) { callback(fix()); return setInterval(() => callback(fix()), 100); },
      clearWatch(id) { clearInterval(id); },
      getCurrentPosition(callback) { callback(fix()); },
    } });
    // Main-thread cost: every animation callback is timed, long tasks counted.
    window.__frames = { work: [], at: [], long: [] };
    const native = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => native((now) => {
      const from = performance.now();
      try { callback(now); } finally {
        const frames = window.__frames;
        if (frames.at.at(-1) !== now) { frames.at.push(now); frames.work.push(0); }
        frames.work[frames.work.length - 1] += performance.now() - from;
        if (frames.at.length > 4000) { frames.at.splice(0, 2000); frames.work.splice(0, 2000); }
      }
    });
    try { new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__frames.long.push(entry.duration); }).observe({ entryTypes: ["longtask"] }); } catch {}
    window.__param = { calls: 0, first: null };
    const target = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function patched(...rest) {
      window.__param.calls += 1;
      window.__param.first ??= performance.now();
      return target.apply(this, rest);
    };
  }, { drive, speed });
  // A bare page shows a module as text: same origin, no App competing for the
  // main thread while a module is measured on its own.
  await page.goto(bare ? new URL("src/signal-model.js", base).href : base);
  return { context, page };
}

async function start(page, { visual = "Aperture", source = "Play the Road" } = {}) {
  await page.getByRole("button", { name: /^START/ }).waitFor();
  await page.locator(".cockpit-sources button", { hasText: source }).click();
  await page.getByRole("button", { name: "Choose visual" }).click();
  await page.locator(".cockpit-picker-options button").filter({ has: page.locator("strong", { hasText: new RegExp(`^${visual}$`) }) }).click();
  const closer = page.locator(".cockpit-picker-options button").first();
  if (visual === "Gradient" && await closer.isVisible().catch(() => false)) await closer.click().catch(() => {});
  await page.locator(".cockpit-start").click();
  await page.locator(".app.phase-running").waitFor({ timeout: 30000 });
}

if (parts.includes("dsp")) {
  const { context, page } = await open({ bare: true });
  result.dsp = await page.evaluate(async () => {
    const { createManualEffectsGraph, MANUAL_EFFECT_IDS } = await import("/src/manual-effects-graph.js");
    const { MANUAL_EFFECT_CONTROLS } = await import("/src/manual-effects-controls.js");
    const rate = 48_000;
    // Deterministic programme: noise tilted like a master, bass and a chord.
    const programme = (context, seconds) => {
      const buffer = context.createBuffer(2, rate * seconds, rate);
      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        let seed = 12345 + channel * 777, low = 0;
        for (let i = 0; i < data.length; i += 1) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
          const white = seed / 2147483648;
          low += (white - low) * 0.12;
          data[i] = low * 0.55 + white * 0.05 + Math.sin(i * 2 * Math.PI * 55 / rate) * 0.12 + Math.sin(i * 2 * Math.PI * 440 / rate) * 0.05;
        }
      }
      return buffer;
    };
    const seconds = 3, setAt = 1;
    let shared = null;
    const render = async (values, at = 0, length = seconds) => {
      const context = new OfflineAudioContext(2, rate * length, rate);
      const graph = createManualEffectsGraph(context);
      const source = context.createBufferSource();
      shared ??= programme(context, seconds);
      source.buffer = shared; source.loop = true;
      source.connect(graph.input); graph.output.connect(context.destination);
      source.start();
      if (at > 0) context.suspend(at).then(() => { graph.set(values); return context.resume(); });
      else graph.set(values);
      const from = performance.now();
      const buffer = await context.startRendering();
      return { buffer, ms: performance.now() - from };
    };
    const rms = (data, from, to) => { let sum = 0; for (let i = from; i < to; i += 1) sum += data[i] * data[i]; return Math.sqrt(sum / (to - from)); };
    const dry = (await render({})).buffer.getChannelData(0);
    const effects = {};
    for (const { id, performanceAmount } of MANUAL_EFFECT_CONTROLS) {
      const values = { [id]: performanceAmount };
      const steady = (await render(values)).buffer.getChannelData(0);
      const switched = (await render(values, setAt)).buffer.getChannelData(0);
      const difference = (signal) => { const out = new Float32Array(signal.length); for (let i = 0; i < out.length; i += 1) out[i] = signal[i] - dry[i]; return out; };
      const settled = rms(difference(steady), rate * 2, rate * 3);
      const change = difference(switched);
      const reach = (share) => {
        for (let ms = 0; ms < 1500; ms += 2) {
          const from = Math.round(rate * (setAt + ms / 1000));
          if (rms(change, from, from + rate * 0.02) >= settled * share) return ms + 10;
        }
        return null;
      };
      effects[id] = { heardAt50Ms: reach(0.5), heardAt90Ms: reach(0.9), wetVsDryDb: 20 * Math.log10(settled / rms(dry, rate * 2, rate * 3)) };
    }
    const cost = async (values) => { const times = []; for (let i = 0; i < 3; i += 1) times.push((await render(values, 0, 12)).ms); return Math.min(...times) / 12_000 * 100; };
    const all = Object.fromEntries(MANUAL_EFFECT_IDS.map((id) => [id, 1]));
    const costPercent = { idle: await cost({}), oneFilter: await cost({ highCut: 0.76 }), reverb: await cost({ reverb: 0.72 }), all: await cost(all) };
    const context = new OfflineAudioContext(2, rate, rate), graph = createManualEffectsGraph(context);
    const from = performance.now();
    for (let i = 0; i < 400; i += 1) graph.set({ flanger: (i % 100) / 100 });
    const applyMs = (performance.now() - from) / 400;
    const latency = {};
    for (const hint of ["interactive", "balanced", "playback"]) {
      const live = new AudioContext({ latencyHint: hint });
      await live.resume(); await new Promise((resolve) => setTimeout(resolve, 400));
      latency[hint] = { baseMs: live.baseLatency * 1000, outputMs: (live.outputLatency || 0) * 1000 };
      await live.close();
    }
    return { effects, costPercent, applyMs, latency };
  });
  await context.close();
}

if (parts.includes("brake")) {
  // A real engine instance, driven like a Tesla GPS: whole km/h at 10 Hz.
  const { context, page } = await open({ bare: true });
  result.brake = await page.evaluate(async () => {
    Object.assign(globalThis, { __APP_BUILD__: "qa", __APP_COMMIT__: "qa", __APP_VERSION__: "0.0.0" });
    const { createAudioEngine } = await import("/src/audio-engine.js");
    const { smoothGpsSpeed } = await import("/src/signal-model.js");
    const trial = async (decelerationMps2, hz) => {
      const engine = createAudioEngine(() => {}, () => {}, () => {}, { deferScoreWorklets: true });
      const period = 1000 / hz;
      let smooth = 90, lastRaw = 90;
      const startAt = performance.now(), brakeAt = startAt + 1500;
      const marks = { audible: null, badge: null, released: null, peak: 0, held: 0, samples: 0 };
      await new Promise((resolve) => {
        const feed = setInterval(() => {
          const t = Math.max(0, performance.now() - brakeAt) / 1000;
          const braking = Math.min(t, 2.5);
          const raw = Math.round(90 - braking * decelerationMps2 * 3.6);
          smooth = smoothGpsSpeed(smooth, raw, period / 1000, lastRaw); lastRaw = raw;
          engine.observeMeasuredSpeed?.(raw, performance.now());
          engine.setSpeed(smooth);
        }, period);
        const poll = setInterval(() => {
          const now = performance.now(), amount = engine.getMacroSnapshot().values.underwater;
          marks.peak = Math.max(marks.peak, amount);
          if (now > brakeAt + 1200 && now < brakeAt + 2500) { marks.samples += 1; if (amount >= 0.4) marks.held += 1; }
          if (now >= brakeAt) {
            if (marks.audible == null && amount >= 0.1) marks.audible = now - brakeAt;
            if (marks.badge == null && amount >= 0.4) marks.badge = now - brakeAt;
            if (marks.released == null && now > brakeAt + 2500 && marks.badge != null && amount < 0.15) marks.released = now - brakeAt - 2500;
          }
          if (now > brakeAt + 5000) { clearInterval(feed); clearInterval(poll); resolve(); }
        }, 4);
      });
      engine.destroy();
      marks.heldPercent = marks.held / marks.samples * 100; delete marks.held; delete marks.samples;
      return marks;
    };
    const [firm10, hard10, emergency10, firm1, regen] = await Promise.all([trial(3.6, 10), trial(5, 10), trial(7, 10), trial(3.6, 1), trial(1.6, 10)]);
    return { firm10, hard10, emergency10, firm1, liftOffRegen: regen };
  });
  await context.close();
}

if (parts.includes("tap")) {
  const { context, page } = await open();
  await start(page, { visual: "Aperture" });
  await page.waitForTimeout(1500);
  await page.mouse.click(386, 300);
  await page.waitForTimeout(400);
  await page.locator(".mix-button").click();
  await page.waitForTimeout(500);
  const samples = [];
  for (let index = 0; index < 8; index += 1) {
    const box = await page.locator(".fx-pad").nth(index).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate((nth) => {
      const pad = document.querySelectorAll(".fx-pad")[nth];
      window.__tap = { down: null, audio: null, seen: null };
      pad.addEventListener("pointerdown", () => { window.__tap.down = performance.now(); window.__param.first = null; }, { capture: true, once: true });
      new MutationObserver((_, observer) => {
        if (!pad.classList.contains("is-active")) return;
        observer.disconnect();
        requestAnimationFrame(() => { window.__tap.seen = performance.now(); });
      }).observe(pad, { attributes: true });
    }, index);
    await page.mouse.down();
    await page.waitForTimeout(90);
    await page.mouse.up();
    await page.waitForTimeout(400);
    samples.push(await page.evaluate(() => ({ audioMs: window.__param.first - window.__tap.down, seenMs: window.__tap.seen - window.__tap.down })));
  }
  const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];
  result.tap = {
    note: "from finger down; the synthetic tap lasts 90 ms",
    audioParameterMs: round(median(samples.map(({ audioMs }) => audioMs))),
    padLitMs: round(median(samples.map(({ seenMs }) => seenMs))),
  };
  await context.close();
}

async function sampleFrames(page, milliseconds) {
  await page.evaluate(() => { window.__frames.at.length = 0; window.__frames.work.length = 0; window.__frames.long.length = 0; });
  await page.waitForTimeout(milliseconds);
  return page.evaluate(() => {
    const { at, work, long } = window.__frames;
    const gaps = at.slice(1).map((value, index) => value - at[index]).sort((a, b) => a - b);
    const busy = [...work].sort((a, b) => a - b);
    const pick = (list, share) => list[Math.min(list.length - 1, Math.floor(list.length * share))] ?? null;
    return { fps: gaps.length ? 1000 / (gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length) : 0,
      p95FrameMs: pick(gaps, 0.95), scriptMedianMs: pick(busy, 0.5), scriptP95Ms: pick(busy, 0.95), longTasks: long.length, longestMs: Math.max(0, ...long) };
  });
}

if (parts.includes("frames")) {
  result.frames = {};
  for (const visual of visuals) {
    const { context, page } = await open({ speed: 96 });
    const from = Date.now();
    try {
      await start(page, { visual });
      const toRunningMs = Date.now() - from;
      await page.waitForTimeout(2500);
      result.frames[visual] = { toRunningMs, ...(await sampleFrames(page, 5000)) };
    } catch (error) { result.frames[visual] = { error: String(error.message).slice(0, 160) }; }
    await context.close();
  }
}

if (parts.includes("soak")) {
  // Repeated launches, braking and effect moves; the heap is read after a GC.
  const { context, page } = await open({ drive: "cycle" });
  const cdp = await context.newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  await start(page, { visual: visuals[0] });
  const read = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
    return { heapMb: round(usedSize / 1048576, 2), nodes, jsEventListeners };
  };
  await page.waitForTimeout(8000);
  const readings = [await read()];
  for (let step = 0; step < 4; step += 1) {
    await page.waitForTimeout(soakSeconds * 250);
    readings.push(await read());
  }
  result.soak = { seconds: soakSeconds, readings, ...(await sampleFrames(page, 3000)) };
  await context.close();
}

await browser.close();
const text = JSON.stringify(result, (_, value) => (typeof value === "number" ? round(value, 2) : value), 2);
if (jsonFile) await fs.writeFile(jsonFile, `${text}\n`);
console.log(text);
