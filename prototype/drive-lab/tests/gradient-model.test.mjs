import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
import {
  advanceGradientMotion,
  gradientExposure,
  gradientFold,
  gradientShaderColors,
  gradientStops,
  sharedIcosahedron,
} from "../src/environments/shadergradient/gradient-stage.js";
import { IcosahedronGeometry } from "three";
import { FLUX_THEMES, getFluxTheme } from "../src/flux-themes.js";
import { createAudioMacroSnapshot } from "../src/response-mapping.js";
import {
  FLUX_VISUAL_CHOICES,
  SHADERGRADIENT_ENVIRONMENTS,
  SHADERGRADIENT_VISUAL_CHOICE,
} from "../src/flux-environments.js";
import { readAppSurface } from "./app-surface.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const fieldSource = await read("../src/environments/shadergradient/shadergradient-field.jsx");
const finishSource = await read("../src/environments/shadergradient/gradient-finish.jsx");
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

test("the plane folds carry both theme colours at their real height instead of clipping to raw primaries", () => {
  const luminance = (color) => color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722;
  for (const theme of FLUX_THEMES) {
    for (const id of ["japanese-mist", "acid-orchard"]) {
      const study = getShaderGradientStudy(id);
      const stops = gradientStops(id, shaderGradientPalette(id, theme));
      for (const strength of [study.uStrength, study.uStrength + 2.8, study.uStrength + 6.4]) {
        const [first, second, third] = gradientShaderColors(study, stops, strength);
        const height = strength * (study.type === "plane" ? 0.21 : 0.3);
        // The upstream mix, in the middle of the field, at the hollow and at the crest.
        const at = (z) => first.map((value, index) => (value + second[index]) / 2 * (1 - z) + third[index] * z);
        const values = [...at(-height), ...at(height)];
        assert.ok(values.every((value) => value > -0.6 && value < 1.4), `${theme.id} ${id} ${values}`);
        assert.ok(Math.abs(luminance(at(height)) - luminance(at(-height))) > 0.4, `${theme.id} ${id} relief`);
      }
    }
  }
});

test("Silk opens with road and brake but stays a fold, and the planes keep the registered response", () => {
  const silk = getShaderGradientStudy("chromatic-silk");
  const at = (speedKmh, underwaterAmount) => gradientFold(silk, shaderGradientResponse(silk, { speedKmh, responseMode: "road", underwaterAmount }));
  const [rest, cruise, fast, brake] = [at(0, 0), at(70, 0), at(130, 0), at(130, 1)];
  assert.equal(rest.strength, silk.uStrength);
  assert.ok(rest.strength < cruise.strength && cruise.strength < fast.strength && fast.strength < brake.strength);
  assert.ok(rest.density < fast.density && fast.density < brake.density);
  assert.ok(brake.strength < silk.uStrength + 1.1);
  const orchard = getShaderGradientStudy("acid-orchard");
  const response = shaderGradientResponse(orchard, { speedKmh: 130, responseMode: "road" });
  assert.deepEqual(gradientFold(orchard, response), { strength: response.uStrength, density: response.uDensity });
  assert.equal(gradientExposure(orchard, 1.3), 1);
  assert.doesNotMatch(fieldSource, /PlaneGeometry/);
});

test("an onset opens the fold within 100 ms and settles more slowly, independent of frame rate", () => {
  const rest = { uSpeed: 1, uFrequency: 1, uStrength: 1, uDensity: 1, brightness: 1, rotationZ: 0 };
  const loud = { ...rest, uStrength: 2, brightness: 2, rotationZ: 32 };
  const run = (fps, seconds) => {
    let state = advanceGradientMotion(null, rest, 0);
    for (let frame = 0; frame < Math.round(fps * seconds); frame += 1) state = advanceGradientMotion(state, loud, 1 / fps);
    return state;
  };
  assert.ok(run(60, 0.1).uStrength > 1.8);
  for (const key of ["uStrength", "rotationZ"]) assert.ok(Math.abs(run(30, 0.4)[key] - run(120, 0.4)[key]) < 1e-9, key);
  assert.ok(run(60, 2).rotationZ <= 32 && run(60, 2).rotationZ > 31.9);
  const falling = advanceGradientMotion({ ...loud, turnVelocity: 0 }, rest, 0.05);
  assert.ok(falling.uStrength > 1.75);
});

test("Silk shares the corners of the upstream sphere without moving a triangle", () => {
  const source = new IcosahedronGeometry(1, 64);
  const { position, normal, uv } = source.attributes;
  const shared = sharedIcosahedron(position.array, normal.array, uv.array);
  assert.equal(shared.index.length, position.count);
  assert.ok(shared.position.length / 3 < position.count / 5);
  for (let corner = 0; corner < shared.index.length; corner += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const from = position.array[corner * 3 + axis];
      if (Math.abs(shared.position[shared.index[corner] * 3 + axis] - from) > 1e-5) assert.fail(`corner ${corner}`);
      if (Math.abs(shared.normal[shared.index[corner] * 3 + axis] - normal.array[corner * 3 + axis]) > 1e-5) assert.fail(`normal ${corner}`);
    }
  }
  assert.equal(sharedIcosahedron(new Float32Array(90), new Float32Array(90), new Float32Array(60)), null);
  source.dispose();
});

test("one finishing pass replaces the upstream grain chain and is released with the field", () => {
  assert.match(fieldSource, /grain="off"/);
  assert.match(fieldSource, /<GradientFinish /);
  // One read for every study, and four neighbours that only the dust test takes.
  assert.equal([...finishSource.matchAll(/texture\(/g)].length, 5);
  assert.match(finishSource, /if \(u_dust > 0\.5\) field = withoutDust\(field\);/);
  assert.match(finishSource, /HalfFloatType/);
  assert.match(finishSource, /pass\.target\.dispose\(\)/);
  assert.match(finishSource, /pass\.material\.dispose\(\)/);
});

test("only the cosmic study, whose upstream shader draws sub-pixel stars, is cleared of dust", () => {
  const dusted = [...finishSource.matchAll(/^  (\w+): Object\.freeze\(\{.*dust: true/gm)].map((match) => match[1]);
  assert.deepEqual(dusted, ["sphere"]);
  // When upstream stops adding stars, this pass and its four reads can go.
  const folder = new URL("../node_modules/@shadergradient/react/dist/", import.meta.url);
  assert.ok(readdirSync(folder).some((name) => name.endsWith(".mjs") && readFileSync(new URL(name, folder), "utf8").includes("particleGlow * 2.0")));
});

test("the canvas owns the panel's pixels up to 1.6 and never changes density on its own", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "devicePixelRatio");
  try {
    for (const [ratio, expected] of [[1, 1], [1.53, 1.53], [3, 1.6]]) {
      Object.defineProperty(globalThis, "devicePixelRatio", { value: ratio, configurable: true });
      assert.equal(shaderGradientPixelDensity(0), expected);
      assert.equal(shaderGradientPixelDensity(1, true), expected);
    }
  } finally {
    if (before) Object.defineProperty(globalThis, "devicePixelRatio", before);
    else delete globalThis.devicePixelRatio;
  }
});
