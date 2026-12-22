import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getShaderGradientStudy,
  shaderGradientPalette,
  shaderGradientPixelDensity,
  shaderGradientResponse,
  shaderGradientBrightness,
  shaderGradientFieldOfView,
  SHADERGRADIENT_STUDY_IDS,
} from "../src/environments/shadergradient/studies.js";
import { getFluxTheme } from "../src/flux-themes.js";
import { createAudioMacroSnapshot } from "../src/response-mapping.js";
import {
  FLUX_VISUAL_CHOICES,
  SHADERGRADIENT_ENVIRONMENTS,
  SHADERGRADIENT_VISUAL_CHOICE,
} from "../src/flux-environments.js";
import { readAppSurface } from "./app-surface.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const fieldSource = await read("../src/environments/shadergradient/shadergradient-field.jsx");
const appSource = readAppSurface();
const packageSource = JSON.parse(await read("../package.json"));

test("three owner-selected ShaderGradient studies power one Gradient 08 family", () => {
  assert.deepEqual(SHADERGRADIENT_STUDY_IDS, ["japanese-mist", "acid-orchard", "chromatic-silk"]);
  assert.equal(getShaderGradientStudy("japanese-mist").type, "waterPlane");
  assert.equal(getShaderGradientStudy("acid-orchard").type, "plane");
  assert.equal(getShaderGradientStudy("chromatic-silk").type, "sphere");
  assert.equal(getShaderGradientStudy("chromatic-silk").shader, "cosmic");
  assert.equal(getShaderGradientStudy("unknown").id, "japanese-mist");
  assert.equal(SHADERGRADIENT_VISUAL_CHOICE.number, "08");
  assert.equal(SHADERGRADIENT_VISUAL_CHOICE.kind, "family");
  assert.equal(FLUX_VISUAL_CHOICES.filter(({ kind }) => kind === "family").length, 1);
  assert.equal(SHADERGRADIENT_ENVIRONMENTS.length, 3);
  assert.deepEqual(new Set(SHADERGRADIENT_ENVIRONMENTS.map(({ number }) => number)), new Set(["08"]));
});

test("every study runs at half base speed at rest and retains its former 130 km/h endpoint", () => {
  for (const studyId of SHADERGRADIENT_STUDY_IDS) {
    const study = getShaderGradientStudy(studyId);
    const rest = shaderGradientResponse(study, { speedKmh: 0, audioLevel: 0, responseMode: "road" });
    const ceiling = shaderGradientResponse(study, { speedKmh: 130, audioLevel: 0, responseMode: "road" });
    const above = shaderGradientResponse(study, { speedKmh: 260, audioLevel: 0, responseMode: "road" });
    assert.ok(Math.abs(rest.uSpeed - study.uSpeed * 0.5) < 1e-12, studyId);
    assert.ok(Math.abs(ceiling.uSpeed - study.uSpeed * 2.8) < 1e-12, studyId);
    assert.deepEqual(above, ceiling, studyId);
  }
});

test("Play the Road admits bounded audio while Soundtrack remains speed-only", () => {
  const study = getShaderGradientStudy("japanese-mist");
  const roadQuiet = shaderGradientResponse(study, { speedKmh: 72, audioLevel: 0, responseMode: "road-audio" });
  const roadLoud = shaderGradientResponse(study, { speedKmh: 72, audioLevel: 1, responseMode: "road-audio" });
  const soundtrackQuiet = shaderGradientResponse(study, { speedKmh: 72, audioLevel: 0, responseMode: "road" });
  const soundtrackLoud = shaderGradientResponse(study, { speedKmh: 72, audioLevel: 1, responseMode: "road" });
  assert.ok(roadLoud.uSpeed > roadQuiet.uSpeed);
  assert.ok(roadLoud.uStrength > roadQuiet.uStrength);
  assert.deepEqual(soundtrackLoud, soundtrackQuiet);
});

test("every Gradient variant carries the shared theme colours plus one in-mood derivative", () => {
  const theme = getFluxTheme("red");
  assert.deepEqual(shaderGradientPalette("japanese-mist", theme), {
    color1: "#ed1209",
    color2: "#ef9083",
    color3: "#0a33b8",
  });
  assert.deepEqual(shaderGradientPalette("acid-orchard", theme), {
    color1: "#ed1209",
    color2: "#0a33b8",
    color3: "#5871c4",
  });
  assert.deepEqual(shaderGradientPalette("chromatic-silk", theme), {
    color1: "#0a33b8",
    color2: "#ed1209",
    color3: "#ee766a",
  });
  const study = getShaderGradientStudy("japanese-mist");
  assert.deepEqual(shaderGradientPalette(study.id, null), {
    color1: study.color1,
    color2: study.color2,
    color3: study.color3,
  });
});

test("reduced motion and braking UNDERWATER remain bounded and recognizable", () => {
  const study = getShaderGradientStudy("acid-orchard");
  const plain = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road" });
  const reduced = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", reducedMotion: true });
  const underwater = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", effect: "UNDERWATER" });
  const open = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", effect: "OPEN" });
  const bloom = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", effect: "BLOOM" });
  assert.equal(reduced.uSpeed, 0);
  assert.ok(underwater.uSpeed < plain.uSpeed * 0.5);
  assert.deepEqual(open, plain);
  assert.deepEqual(bloom, plain);
});

test("braking folds and densifies Gradient continuously, then restores the exact road state", () => {
  const study = getShaderGradientStudy("acid-orchard");
  const plain = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", underwaterAmount: 0 });
  const halfBrake = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", underwaterAmount: 0.5 });
  const fullBrake = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", underwaterAmount: 1 });
  const restored = shaderGradientResponse(study, { speedKmh: 80, responseMode: "road", underwaterAmount: 0 });
  assert.ok(halfBrake.uStrength > plain.uStrength);
  assert.ok(fullBrake.uStrength > halfBrake.uStrength);
  assert.ok(halfBrake.uDensity > plain.uDensity);
  assert.ok(fullBrake.uDensity > halfBrake.uDensity);
  assert.ok(fullBrake.uSpeed < plain.uSpeed * 0.5);
  assert.deepEqual(restored, plain);

  const snapshot = createAudioMacroSnapshot({ underwater: 0.76 });
  assert.equal(snapshot.values.underwater, 0.76);
  assert.match(fieldSource, /audioMacroAmount\(macroSnapshot, "underwater"\)/);
});

test("braking keeps one Gradient canvas: density is constant because the pinned canvas is keyed by it", () => {
  for (const underwater of [0, 0.079, 0.08, 1]) assert.equal(shaderGradientPixelDensity(underwater), 1);
  assert.equal(shaderGradientPixelDensity(1, true), 1);
});

test("the public visual lazily loads the exact renderer and owns a Canvas2D fallback", () => {
  assert.match(fieldSource, /from "@shadergradient\/react"/);
  assert.match(fieldSource, /ShaderGradientCanvas/);
  assert.match(fieldSource, /ShaderGradientFallback/);
  assert.match(fieldSource, /getContext\("2d"/);
  assert.match(fieldSource, /pixelDensity=\{pixelDensity\}/);
  assert.match(fieldSource, /const responsiveAudioLevel = responseMode === "road-audio" \? audioLevel : 0/);
  assert.match(appSource, /lazy\(\(\) => import\("\.\/environments\/shadergradient\/shadergradient-field\.jsx"\)\)/);
  assert.match(appSource, /environment\.renderer === "shadergradient"/);
  assert.match(appSource, /studyId=\{environment\.studyId\}/);
  assert.match(appSource, /<ShaderGradientField[\s\S]*?getLiveSignal=\{getLiveSignal\}[\s\S]*?theme=\{theme\}/);
  // The upstream component builds a material per prop change and multiplies
  // elapsed time by its speed, so nothing live may reach it as a prop.
  const upstream = fieldSource.slice(fieldSource.indexOf("const field = useMemo"), fieldSource.indexOf("), [colors, study, theme]);"));
  assert.match(upstream, /<ShaderGradient\n/);
  assert.doesNotMatch(upstream, /effective|speed=|audioLevel|macroSnapshot/);
  assert.match(fieldSource, /phaseRef\.current \+= eased\.uSpeed \* seconds/);
  assert.match(fieldSource, /color1=\{colors\.color1\}/);
  assert.equal(packageSource.dependencies["@shadergradient/react"], "2.4.20");
});

test("Pearl Silk lighting retains colors and road response without clipping the whole field", () => {
  const pearl = getFluxTheme('pearl');
  const colors = shaderGradientPalette('chromatic-silk', pearl);
  const study = getShaderGradientStudy('chromatic-silk');
  const rest = shaderGradientResponse(study, {speedKmh:0, responseMode:'road'});
  const road = shaderGradientResponse(study, {speedKmh:130, responseMode:'road-audio',audioLevel:1});
  const restLight = shaderGradientBrightness(study.id, pearl, rest.brightness);
  const roadLight = shaderGradientBrightness(study.id, pearl, road.brightness);
  assert.ok(restLight > 0 && restLight < 0.7);
  assert.ok(roadLight > restLight && roadLight < 0.9);
  assert.deepEqual(shaderGradientPalette('chromatic-silk', pearl), colors);
  assert.equal(shaderGradientBrightness(study.id, getFluxTheme('red'), road.brightness), road.brightness);
  assert.equal(shaderGradientBrightness('japanese-mist', pearl, rest.brightness), rest.brightness);
});

test("Orchard framing bounds the long frustum edge across rotation and viewport shapes", () => {
  const study = getShaderGradientStudy('acid-orchard');
  const edges = [393/852, 773/601, 1440/900, 852/393, 3440/1440, 4].map(aspect => {
    const fov = shaderGradientFieldOfView(study, aspect);
    const height = 2 * study.cDistance * Math.tan(fov * Math.PI / 360);
    assert.ok(fov > 0 && fov < study.fov);
    return Math.max(height, height * aspect);
  });
  assert.ok(edges.every(edge => Math.abs(edge - edges[0]) < 1e-10));
  assert.ok(edges[0] < 4.2, 'leave a folding margin inside the ten-unit plane');
  assert.equal(shaderGradientFieldOfView(getShaderGradientStudy('chromatic-silk'), 3), 44);
  assert.equal(shaderGradientFieldOfView(getShaderGradientStudy('japanese-mist'), 3), 48);
  assert.equal(shaderGradientFieldOfView(study, NaN), shaderGradientFieldOfView(study, 1));
});
