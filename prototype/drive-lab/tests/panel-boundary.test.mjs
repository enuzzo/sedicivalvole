import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const src = new URL("../src/", import.meta.url);
const read = (name) => readFileSync(new URL(name, src), "utf8");

test("no lazily loaded surface can unmount the instrument when its code does not arrive", () => {
  const files = readdirSync(src, { recursive: true }).filter((name) => /\.jsx$/.test(name));
  for (const name of files) {
    const source = read(name);
    for (const [opening] of source.matchAll(/<Suspense\b/g)) {
      assert.ok(opening && /<(?:PanelBoundary|EnvironmentErrorBoundary|InstrumentBoundary)\b/.test(source),
        `${name} suspends without a boundary`);
    }
  }
  const app = read("App.jsx");
  assert.match(app, /<PanelBoundary[^>]*panel=\{StatsPanel\}[^\n]*><Suspense[^\n]*><StatsPanel/);
  assert.match(app, /<EnvironmentErrorBoundary key=\{environmentAttempt\} label="Atlas"[^\n]*><Suspense[^\n]*><AtlasField/);
  assert.match(read("environments/atlas/stats-panel.jsx"), /<PanelBoundary[^>]*panel=\{SessionReportPanel\}/);
  assert.match(read("main.jsx"), /<InstrumentBoundary><React\.Suspense/);
});

test("a panel that failed once is downloaded again, not remembered as broken", () => {
  const boundary = read("app/panel-boundary.jsx");
  assert.match(boundary, /current \?\?= lazy\(load\)/);
  assert.match(boundary, /Panel\.forget = \(\) => \{ current = null; \}/);
  assert.match(boundary, /componentDidCatch\(\) \{\s*this\.props\.panel\?\.forget\?\.\(\);/);
  for (const name of ["App.jsx", "environments/atlas/stats-panel.jsx"]) {
    assert.doesNotMatch(read(name), /^const \w+ = lazy\(/m, `${name} keeps a module-wide lazy that can never retry`);
  }
});
