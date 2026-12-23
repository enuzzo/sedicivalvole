import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

// The real endpoint files, copied to a temporary folder and served by PHP itself. Providers and mail() are replaced.
const project = fileURLToPath(new URL("..", import.meta.url)), origin = "https://sedicivalvole.app";
const work = mkdtempSync(path.join(tmpdir(), "sv-hostile-")), upstream = path.join(work, "upstream.json"), mailed = path.join(work, "mailed");
const disabled = ["curl_init", "curl_setopt_array", "curl_close", "curl_errno", "curl_getinfo", "curl_exec", "mail"].join();
const available = spawnSync("php", ["-r", "echo PHP_MAJOR_VERSION;"], { encoding: "utf8" }).stdout === "8";
let server, base;

before(async () => {
  if (!available) return;
  for (const folder of ["api", "report-support"]) cpSync(path.join(project, "public", folder), path.join(work, "public", folder), { recursive: true, filter: (from) => !from.endsWith(".local.php") });
  mkdirSync(path.join(work, "tmp"));
  writeFileSync(path.join(work, "public/api/jamendo.local.php"), "<?php return ['client_id' => 'synthetic'];");
  const port = await new Promise((resolve) => { const probe = createServer().listen(0, "127.0.0.1", () => { const { port: free } = probe.address(); probe.close(() => resolve(free)); }); });
  base = `http://127.0.0.1:${port}/api/`;
  server = spawn("php", ["-d", `disable_functions=${disabled}`, "-d", `auto_prepend_file=${path.join(project, "tests/fixtures/hostile-upstream.php")}`,
    "-d", `sys_temp_dir=${path.join(work, "tmp")}`, "-d", `session.save_path=${path.join(work, "tmp")}`, "-d", "display_errors=0", "-S", `127.0.0.1:${port}`, "-t", path.join(work, "public")],
  { stdio: "ignore", env: { PATH: process.env.PATH, HOSTILE_UPSTREAM: upstream, HOSTILE_MAIL: mailed } });
  for (let i = 0; i < 100; i += 1) { if (await fetch(`${base}radar-data.php`).then(() => true, () => false)) return; await new Promise((resolve) => setTimeout(resolve, 100)); }
  throw new Error("PHP did not start");
});
after(() => { server?.kill(); rmSync(work, { recursive: true, force: true }); });

const answers = (...list) => writeFileSync(upstream, JSON.stringify(list.map((item) => ({ ...item, chunks: (item.chunks ?? []).map((chunk) => Buffer.from(chunk).toString("base64")) }))));
const get = async (file, headers = {}) => { const response = await fetch(base + file, { headers }); return { status: response.status, type: response.headers.get("content-type"), body: Buffer.from(await response.arrayBuffer()) }; };
const air = { "X-Air-Atlas": "1" };
const metadata = { match: "api.jamendo.com", status: 200, chunks: [JSON.stringify({ results: [{ id: "7", audio: "https://prod-1.storage.jamendo.com/?trackid=7", license_ccurl: "https://creativecommons.org/licenses/by/4.0/" }] })] };
const options = { skip: !available && "PHP 8 is not installed" };

test("an error page from the audio provider is never handed over as music", options, async () => {
  for (const status of [403, 404, 416, 500]) {
    answers(metadata, { match: "storage.jamendo.com", status, headers: { "Content-Type": "text/html" }, chunks: ["<html>", "no</html>"] });
    const reply = await get("soundtrack-audio.php?track=7");
    assert.equal(reply.status, 502, String(status)); assert.equal(JSON.parse(reply.body).status, "audio_upstream_unavailable");
  }
});

test("a transfer cut half-way ends there: no JSON is glued to the music", options, async () => {
  const sound = Buffer.alloc(5000, 0xff);
  answers(metadata, { match: "storage.jamendo.com", status: 206, headers: { "Content-Type": "audio/mpeg" }, chunks: [sound], cut: true });
  const reply = await get("soundtrack-audio.php?track=7", { Range: "bytes=100-" });
  assert.equal(reply.status, 206); assert.equal(reply.type, "audio/mpeg"); assert.equal(reply.body.compare(sound), 0);
});

test("absurd aircraft data becomes a clean answer, and the next request still works", options, async () => {
  const nearby = "radar-data.php?kind=nearby&lat=46&lon=9", route = (callsign) => `radar-data.php?kind=route&lat=46&lon=9&callsign=${callsign}`;
  const cases = [
    [nearby, '{"now":1e999,"ac":[{"hex":"abc123","lat":1e999,"lon":9}]}'], [nearby.replace("46", "47"), '{"now":1,"ac":[{"hex":"abc123","gs":-1e999,"flight":["x"]}, 4, null]}'],
    [route("ABC1"), JSON.stringify({ callsign: "ABCDEFGHIJKé", _airports: [{ lat: 1 }, 7] })], [route("ABC2"), "[]"], [route("ABC3"), "not json"],
  ];
  for (const [url, body] of cases) {
    answers({ match: "api.adsb.lol", status: 200, chunks: [body] });
    const reply = await get(url, air);
    assert.ok([200, 503].includes(reply.status), `${url} ${reply.status}`); assert.doesNotThrow(() => JSON.parse(reply.body), url);
    rmSync(path.join(work, "tmp"), { recursive: true, force: true }); mkdirSync(path.join(work, "tmp"));
  }
});

test("malformed requests are refused in JSON, without a crash and without mail", options, async () => {
  answers();
  const queries = ["radar-data.php", "radar-data.php?kind[]=nearby", "radar-data.php?kind=nearby&lat=1e5&lon=9", "radar-data.php?kind=nearby&lat=46&lon=9&radius=999", "radar-photo.php?hex[]=abcdef", "radar-photo.php?hex=abcdef&reg[]=1",
    "radar-flight.php?hex[]=abcdef", "radar-flight.php?hex=../../x", "soundtrack-audio.php?track[]=7", "soundtrack-audio.php?track=7%0d%0aX:1", "soundtrack-audio.php"];
  for (const query of queries) { const reply = await get(query, air); assert.equal(reply.status, 400, query); assert.doesNotThrow(() => JSON.parse(reply.body), query); }
  const deep = "[".repeat(3000) + "]".repeat(3000), v4 = (report) => JSON.stringify({ schema: "sedicivalvole.tesla-diagnostic.v4", report });
  const bodies = ["", "null", "4", "[]", "{", deep, '{"a":1e999}', "\u0000", JSON.stringify({ action: ["x"] }), JSON.stringify({ action: "send" }), JSON.stringify({ action: "verify-code", code: {} }), JSON.stringify({ action: "request-code", recipient: "a@b.ch\r\nBcc: x@y.ch" }),
    JSON.stringify({ action: "preview", snapshot: [] }), JSON.stringify({ action: "join", id: [], token: {} }), JSON.stringify({ action: "create", sdp: 4 }), JSON.stringify({ action: "exchange", id: "a".repeat(32), token: "b".repeat(64), packet: [] }),
    v4({ app: "text", diagnosticDelivery: "x" }), v4({ app: { build: [] }, privacy: "x", diagnosticDelivery: { mode: "dev", trigger: "automatic", automaticEnabled: true, activeMs: "9e99" } }), v4({ a: [{ LAT: 1 }] })];
  for (const file of ["send-diagnostic.php", "session-report.php", "motion-pair.php"]) for (const body of bodies) {
    const response = await fetch(base + file, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body }), text = await response.text();
    assert.ok(response.status >= 400 && response.status < 500, `${file} ${body.slice(0, 80)} → ${response.status}`); assert.doesNotThrow(() => JSON.parse(text), `${file} ${body.slice(0, 80)}`);
  }
  for (const file of ["send-diagnostic.php", "session-report.php", "motion-pair.php"]) {
    const response = await fetch(base + file, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: `"${"x".repeat(2_100_000)}"` });
    assert.equal(response.status, 413, file); await response.arrayBuffer();
  }
  assert.equal(existsSync(mailed), false, "no mail was attempted");
});
