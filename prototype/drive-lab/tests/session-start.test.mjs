import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("START asks for location before anything that can hang on sound or network", () => {
  const start = app.indexOf("const runHarness = useCallback(");
  const body = app.slice(start, app.indexOf("\n  }, [", start));
  assert.ok(start > 0 && body.includes("await audioRef.current.resume()"));
  const gps = body.indexOf("startGps();");
  assert.ok(gps > 0 && gps < body.indexOf("await "), "startGps() must run before the first await");
  assert.equal(body.split("startGps();").length, 2, "exactly one location request per start");
});
