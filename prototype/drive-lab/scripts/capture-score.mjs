// Records an adaptive score from the real browser graph on a named drive.
//
// FRACTURE renders offline (render-reference.mjs); JUNCTION and NIGHTSHIFT only
// exist as Web Audio players, so this drives the actual audio engine in headless
// Chromium and taps what reaches the speakers. It runs in real time, silently.
//
//   node scripts/capture-score.mjs --score junction [--drive listen] [--out path.wav]
//
// Needs the dev server (QA_URL, default http://localhost:5183/) and a Playwright
// (PLAYWRIGHT_MODULE, CHROME_EXECUTABLE). Output belongs in the ignored renders/.
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { DRIVES, drivenSeconds, writeWav } from "./render-reference.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.QA_URL || "http://localhost:5183/";
const root = fileURLToPath(new URL("..", import.meta.url));
const option = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : process.argv[index + 1];
};
const score = option("score", "junction");
const drive = option("drive", "listen");
const legs = DRIVES[drive];
if (!legs) throw new Error(`unknown drive "${drive}"`);
const out = resolve(option("out", `${root}/renders/${score}-${drive}.wav`));

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_EXECUTABLE || undefined,
  args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage();
  await page.route("**/api/**", (route) => route.abort());
  // A module as the page: same origin, with no App competing for the thread.
  await page.goto(new URL("src/signal-model.js", base).href);
  const captured = await page.evaluate(async ({ score, legs }) => {
    const context = new AudioContext({ sampleRate: 48000 });
    const tapUrl = URL.createObjectURL(new Blob([`registerProcessor("tap", class extends AudioWorkletProcessor {
      process(inputs) { const [l, r] = inputs[0]; if (l) this.port.postMessage([l.slice(), (r ?? l).slice()]); return true; } })`], { type: "text/javascript" }));
    await context.audioWorklet.addModule(tapUrl);
    const tap = new AudioWorkletNode(context, "tap", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit" });
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function patched(target, ...rest) {
      if (target === context.destination) connect.call(this, tap);
      return connect.call(this, target, ...rest);
    };
    globalThis.__APP_BUILD__ ??= "capture"; // a build constant the App normally supplies
    const { createAudioEngine } = await import("/src/audio-engine.js");
    const engine = createAudioEngine(() => {}, () => {}, () => {}, { audioContext: context });
    await engine.resume();
    engine.setSpeed(0);
    const selected = await engine.setScore(score);
    // Past the score crossfade, so the recording holds this score alone. The
    // port queues what nobody reads, so the wait must be read and dropped.
    let blocks = [];
    tap.port.onmessage = ({ data }) => blocks.push(data);
    await new Promise((done) => setTimeout(done, 6000));
    blocks = [];
    const total = legs.reduce((sum, [, seconds]) => sum + seconds, 0);
    const timeline = [];
    const begin = context.currentTime;
    await new Promise((done) => {
      const timer = setInterval(() => {
        const at = context.currentTime - begin;
        let elapsed = 0; let previous = 0; let speed = legs.at(-1)[0];
        for (const [target, seconds] of legs) {
          if (at < elapsed + seconds) { speed = previous + (target - previous) * (at - elapsed) / seconds; break; }
          elapsed += seconds; previous = target;
        }
        engine.setSpeed(speed);
        const state = engine.getState();
        const row = [state.section ?? state.sceneId, state.tempo && Math.round(state.tempo), state.rhythmId].join(" ");
        if (timeline.at(-1)?.row !== row) timeline.push({ at: Number(at.toFixed(1)), kmh: Math.round(speed), row });
        if (at >= total) { clearInterval(timer); done(); }
      }, 100);
    });
    tap.port.onmessage = null;
    const frames = blocks.length * 128;
    const pcm = new Int16Array(frames * 2);
    blocks.forEach(([left, right], block) => {
      for (let index = 0; index < 128; index += 1) {
        pcm[(block * 128 + index) * 2] = Math.max(-1, Math.min(1, left[index])) * 32767;
        pcm[(block * 128 + index) * 2 + 1] = Math.max(-1, Math.min(1, right[index])) * 32767;
      }
    });
    const bytes = new Uint8Array(pcm.buffer);
    let binary = "";
    for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
    return { base64: btoa(binary), timeline, selected, frames };
  }, { score, legs });
  if (captured.selected !== score) throw new Error(`the engine played ${captured.selected}, not ${score}`);
  const pcm = Buffer.from(captured.base64, "base64");
  const left = new Float32Array(captured.frames);
  const right = new Float32Array(captured.frames);
  for (let frame = 0; frame < captured.frames; frame += 1) {
    left[frame] = pcm.readInt16LE(frame * 4) / 32767;
    right[frame] = pcm.readInt16LE(frame * 4 + 2) / 32767;
  }
  await mkdir(dirname(out), { recursive: true });
  await writeWav(out, left, right, 48000);
  console.log(`${score} on "${drive}": ${(captured.frames / 48000).toFixed(1)} s of ${drivenSeconds(legs)} s -> ${out}`);
  for (const { at, kmh, row } of captured.timeline) console.log(`${String(at).padStart(6)} s ${String(kmh).padStart(4)} km/h  ${row}`);
} finally {
  await browser.close();
}
