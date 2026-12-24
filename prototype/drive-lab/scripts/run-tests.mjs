// The whole suite: every group runs, three at a time, and one red group no longer hides the ones after it.
//
//   npm test                     all groups
//   npm test -- unit sites       only these
//
// Each group stays an ordinary script (`npm run test:unit`). Its output is printed in one piece when it ends.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const wanted = process.argv.slice(2);
// Longest first, so the short ones fill the remaining lanes. `native` wraps this very command; `motion` is part of `unit`.
const first = ["test:engine-road", "test:unit"];
const all = Object.keys(scripts).filter((name) => name.startsWith("test:") && !["test:native", "test:motion"].includes(name));
const queue = [...first, ...all.filter((name) => !first.includes(name))].filter((name) => !wanted.length || wanted.includes(name.slice(5)));
const running = new Set(), results = [];
if (wanted.length && queue.length !== wanted.length) { console.error(`Unknown test group among: ${wanted.join(", ")}`); process.exit(2); }

const run = (name) => new Promise((resolve) => {
  const started = Date.now(), output = [];
  const child = spawn("npm", ["run", "--silent", name], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  running.add(child);
  child.stdout.on("data", (chunk) => output.push(chunk)); child.stderr.on("data", (chunk) => output.push(chunk));
  const end = (passed) => { running.delete(child); process.stdout.write(Buffer.concat(output)); results.push({ name, passed, seconds: Math.round((Date.now() - started) / 1000) }); resolve(); };
  child.on("error", (error) => { output.push(Buffer.from(`${error.message}\n`)); end(false); });
  child.on("close", (code) => end(code === 0));
});
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { for (const child of running) child.kill(signal); process.exit(1); });

await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(queue.shift()); }));
console.log("\nSuite");
for (const { name, passed, seconds } of results) console.log(`${passed ? "pass" : "FAIL"} ${name} ${seconds} s`);
process.exitCode = results.every(({ passed }) => passed) ? 0 : 1;
