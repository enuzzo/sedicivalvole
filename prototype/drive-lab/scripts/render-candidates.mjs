// Renders the candidate scores offline, on the same drives as the live ones.
//
//   node scripts/render-candidates.mjs [--drive listen] [name ...]
//
// --solo drums|sub|mid|pad|stab|tine renders one part of the mix alone, to
// balance parts by measurement. Writes renders/<name>-<drive>.wav, prints where every gear lands against the
// car, and the cost of one second of audio.
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createBrakeDepth, DRIVES, drivenSeconds, speedAt, writeWav } from "./render-reference.mjs";
import { CANDIDATES } from "../src/score/candidates/pieces.js";
import { createRoadCore } from "../src/score/candidates/road-core.js";

const RATE = 48000;
const BLOCK = 128;
const args = process.argv.slice(2);
const at = args.indexOf("--drive");
const drive = at < 0 ? "listen" : args.splice(at, 2)[1];
const legs = DRIVES[drive];
if (!legs) throw new Error(`unknown drive "${drive}"`);
const soloAt = args.indexOf("--solo");
const solo = soloAt < 0 ? null : args.splice(soloAt, 2)[1];
const PARTS = ["drums", "sub", "mid", "pad", "stab", "tine"];
if (solo && !PARTS.includes(solo)) throw new Error(`unknown part "${solo}"`);
const only = (piece) => (solo ? { ...piece, mix: { ...piece.mix, riser: 0, crash: 0, ...Object.fromEntries(PARTS.filter((part) => part !== solo).map((part) => [part, 0])) } } : piece);
const names = args.length ? args : Object.keys(CANDIDATES);
const folder = fileURLToPath(new URL("../renders/", import.meta.url));
await mkdir(folder, { recursive: true });

for (const name of names) {
  const core = createRoadCore({ sampleRate: RATE, piece: only(CANDIDATES[name].piece), plan: CANDIDATES[name].plan });
  const frames = Math.ceil(drivenSeconds(legs) * RATE);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const l = new Float32Array(BLOCK);
  const r = new Float32Array(BLOCK);
  const brakeDepth = createBrakeDepth();
  const rows = [];
  let previous = "";
  const began = performance.now();
  for (let start = 0; start < frames; start += BLOCK) {
    const kmh = speedAt(legs, start / RATE);
    core.observe(kmh, BLOCK / RATE);
    core.setBrake(brakeDepth(kmh, BLOCK / RATE));
    const count = Math.min(BLOCK, frames - start);
    core.process(l, r, count);
    left.set(l.subarray(0, count), start);
    right.set(r.subarray(0, count), start);
    const now = core.snapshot();
    const mark = `${now.gearId}${now.turning ?? ""}`;
    if (mark !== previous) {
      previous = mark;
      rows.push(`  ${(start / RATE).toFixed(1).padStart(5)} s ${kmh.toFixed(0).padStart(4)} km/h  ${now.turning ? `turn ${now.turning} (${now.turnKind})` : `${now.gearId} ${now.tempo.toFixed(0)} BPM ${now.section}`}`);
    }
  }
  const cost = (performance.now() - began) / 1000 / (frames / RATE);
  let peak = 0;
  for (let i = 0; i < frames; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  await writeWav(`${folder}${name}-${drive}${solo ? `-${solo}` : ""}.wav`, left, right, RATE);
  console.log(`${name} on "${drive}": peak ${(20 * Math.log10(peak)).toFixed(1)} dB, limited ${(core.snapshot().limited * 100).toFixed(1)}% of the time, ${(cost * 100).toFixed(1)}% of one core\n${rows.join("\n")}`);
}
