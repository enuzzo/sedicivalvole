import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_FLUX_ENVIRONMENT_ID,
  DISCOVER_VISUAL_CHOICE,
  FLUX_ENVIRONMENTS,
  FLUX_VISUAL_CHOICES,
  getFluxEnvironment,
  isShaderGradientEnvironmentId,
  migrateLegacyEnvironmentPreference,
  nextFluxEnvironmentId,
  nextShaderGradientEnvironmentId,
  SHADERGRADIENT_ENVIRONMENTS,
  SHADERGRADIENT_VISUAL_CHOICE,
} from "../src/flux-environments.js";
import { readAppSurface } from "./app-surface.mjs";

const appSource = readAppSurface();
const qaSource = readFileSync(new URL("../qa/field-harness.jsx", import.meta.url), "utf8");
const packageSource = readFileSync(new URL("../package.json", import.meta.url), "utf8");
const apertureFieldSource = readFileSync(new URL("../src/flux-field.jsx", import.meta.url), "utf8");
const meridianFieldSource = readFileSync(
  new URL("../src/environments/meridian/meridian-field.jsx", import.meta.url),
  "utf8",
);
const basaltFieldSource = readFileSync(
  new URL("../src/environments/basalt/basalt-field.jsx", import.meta.url),
  "utf8",
);
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("exposes the authored environments in a stable order", () => {
  assert.deepEqual(
    FLUX_ENVIRONMENTS.map(({ id }) => id),
    ["aperture", "vertigo", "meridian", "atlas", "drivey", "prtcl", "japanese-mist", "acid-orchard", "chromatic-silk", "air-atlas", "veduta", "basalt"],
  );
  assert.equal(getFluxEnvironment("vertigo").label, "VERTIGO");
  assert.equal(getFluxEnvironment("meridian").label, "MERIDIAN");
  assert.equal(getFluxEnvironment("meridian").number, "03");
  assert.equal(getFluxEnvironment("atlas").label, "ATLAS");
  assert.equal(getFluxEnvironment("atlas").displayLabel, "Atlas");
  assert.equal(getFluxEnvironment("atlas").number, "04");
  assert.equal(getFluxEnvironment("drivey").label, "DRIVEY");
  assert.equal(getFluxEnvironment("drivey").number, "05");
  assert.equal(getFluxEnvironment("prtcl").label, "PRTCL");
  assert.equal(getFluxEnvironment("prtcl").number, "06");
  assert.equal(getFluxEnvironment("japanese-mist").label, "JAPANESE MIST");
  assert.equal(getFluxEnvironment("japanese-mist").number, "08");
  assert.equal(getFluxEnvironment("acid-orchard").number, "08");
  assert.equal(getFluxEnvironment("chromatic-silk").number, "08");
  assert.equal(getFluxEnvironment("basalt").label, "BASALT");
  assert.equal(getFluxEnvironment("basalt").number, "12");
  assert.equal(getFluxEnvironment("plumb").id, "aperture");
  assert.equal(getFluxEnvironment("register").id, "aperture");
  assert.equal(getFluxEnvironment("latitudes").id, "aperture");
});

test("keeps Discover seventh and exposes one Gradient 08 family", () => {
  assert.deepEqual(
    FLUX_VISUAL_CHOICES.map(({ id }) => id),
    ["aperture", "vertigo", "meridian", "atlas", "drivey", "prtcl", "discover", "shadergradient", "stats", "air-atlas", "veduta", "basalt"],
  );
  assert.equal(DISCOVER_VISUAL_CHOICE.number, "07");
  assert.equal(DISCOVER_VISUAL_CHOICE.kind, "destination");
  assert.equal(FLUX_ENVIRONMENTS.some(({ id }) => id === "discover"), false);
  assert.equal(getFluxEnvironment("discover").id, DEFAULT_FLUX_ENVIRONMENT_ID);
  assert.equal(SHADERGRADIENT_VISUAL_CHOICE.kind, "family");
  assert.equal(SHADERGRADIENT_VISUAL_CHOICE.number, "08");
  assert.equal(SHADERGRADIENT_VISUAL_CHOICE.launchDescription, "Reactive gradient field");
  assert.equal(FLUX_VISUAL_CHOICES.some(({ choiceBadge }) => choiceBadge), false);
  assert.equal(FLUX_ENVIRONMENTS.filter(({ renderer }) => renderer === "shadergradient").every(({ themed }) => themed), true);
  assert.doesNotMatch(appSource, /choiceBadge|launch-choice-badge|launch-choice-number/);
  assert.equal(FLUX_VISUAL_CHOICES.find(item => item.id === 'shadergradient'), SHADERGRADIENT_VISUAL_CHOICE);
  assert.deepEqual(SHADERGRADIENT_ENVIRONMENTS.map(({ id }) => id), [
    "japanese-mist",
    "acid-orchard",
    "chromatic-silk",
  ]);
  assert.equal(isShaderGradientEnvironmentId("japanese-mist"), true);
  assert.equal(isShaderGradientEnvironmentId("acid-orchard"), true);
  assert.equal(isShaderGradientEnvironmentId("chromatic-silk"), true);
  assert.equal(isShaderGradientEnvironmentId("aperture"), false);
  assert.equal(nextShaderGradientEnvironmentId("japanese-mist"), "acid-orchard");
  assert.equal(nextShaderGradientEnvironmentId("acid-orchard"), "chromatic-silk");
  assert.equal(nextShaderGradientEnvironmentId("chromatic-silk"), "japanese-mist");
  assert.equal(nextShaderGradientEnvironmentId("unknown"), "japanese-mist");
});

test("Aperture shares one longitudinal grid origin across every tunnel plane", () => {
  assert.match(apertureFieldSource, /Every wall shares one exact longitudinal origin/);
  // One expression now serves all four walls, so no wall can have its own origin.
  assert.equal((apertureFieldSource.match(/3\.5 \+ depth - u_flow/g) ?? []).length, 1);
  assert.doesNotMatch(apertureFieldSource, /3\.5 \* u_aspect \+ depth - u_flow/);
});

test("keeps Aperture as the accepted fresh and invalid-preference default", () => {
  assert.equal(FLUX_ENVIRONMENTS[0].id, "aperture");
  assert.equal(DEFAULT_FLUX_ENVIRONMENT_ID, "aperture");
  assert.equal(getFluxEnvironment("unknown").id, "aperture");
  assert.equal(getFluxEnvironment(undefined).id, "aperture");
  assert.match(appSource, /environmentId: DEFAULT_FLUX_ENVIRONMENT_ID/);
});

test("preserves implemented preferences and retires rejected identifiers to Aperture", () => {
  assert.equal(migrateLegacyEnvironmentPreference("aperture", true), "aperture");
  assert.equal(migrateLegacyEnvironmentPreference("meridian", true), "meridian");
  assert.equal(migrateLegacyEnvironmentPreference("primordial", false), "aperture");
  assert.equal(migrateLegacyEnvironmentPreference("aperture", false), "aperture");
  assert.equal(migrateLegacyEnvironmentPreference("plumb", false), "aperture");
  assert.equal(migrateLegacyEnvironmentPreference("wake", false), "aperture");
  assert.equal(migrateLegacyEnvironmentPreference("gradient", false), "japanese-mist");
  assert.equal(migrateLegacyEnvironmentPreference("unknown", false), "aperture");
});

test("keeps rejected visual renderers outside the active runtime and QA", () => {
  assert.doesNotMatch(appSource, /LatitudesField|RegisterField|PlumbField|WakeField|PrimordialField|renderer === "(?:latitudes|register|plumb|wake|primordial)"/);
  assert.doesNotMatch(qaSource, /environments\/(?:latitudes|register|plumb|wake|primordial)|latitudes:|register:|plumb:|wake:|primordial:/);
  assert.doesNotMatch(packageSource, /tests\/(?:latitudes|register|plumb|wake|primordial)-model\.test\.mjs|test:(?:wake|primordial)/);
});

test("gives every internal environment a unique identifier and renderer study", () => {
  const ids = new Set();
  const rendererStudies = new Set();
  for (const environment of FLUX_ENVIRONMENTS) {
    assert.ok(environment.label && environment.displayLabel && environment.rendererLabel, environment.id);
    assert.equal(environment.label, environment.label.toUpperCase(), environment.id);
    assert.notEqual(environment.displayLabel, environment.label, environment.id);
    assert.equal(typeof environment.themed, "boolean", environment.id);
    ids.add(environment.id);
    rendererStudies.add(`${environment.renderer}:${environment.studyId ?? environment.id}`);
  }
  assert.equal(ids.size, FLUX_ENVIRONMENTS.length);
  assert.equal(rendererStudies.size, FLUX_ENVIRONMENTS.length);
  assert.equal(new Set(FLUX_VISUAL_CHOICES.map(({ number }) => number)).size, FLUX_VISUAL_CHOICES.length);
});

test("connects every implemented environment to body-colour theming", () => {
  assert.equal(getFluxEnvironment("vertigo").themed, true);
  assert.equal(getFluxEnvironment("aperture").themed, true);
  assert.equal(getFluxEnvironment("meridian").themed, true);
  assert.equal(getFluxEnvironment("atlas").themed, true);
  assert.equal(getFluxEnvironment("drivey").themed, true);
  assert.equal(getFluxEnvironment("prtcl").themed, true);
  assert.equal(getFluxEnvironment("japanese-mist").themed, true);
  assert.equal(getFluxEnvironment("acid-orchard").themed, true);
  assert.equal(getFluxEnvironment("chromatic-silk").themed, true);
  assert.equal(getFluxEnvironment("basalt").themed, true);
});

test("cycles every environment deterministically and returns to the start", () => {
  let id = FLUX_ENVIRONMENTS[0].id;
  const visited = [id];
  for (let step = 1; step < FLUX_ENVIRONMENTS.length; step += 1) {
    id = nextFluxEnvironmentId(id);
    visited.push(id);
  }
  assert.deepEqual(visited, FLUX_ENVIRONMENTS.map((environment) => environment.id));
  assert.equal(nextFluxEnvironmentId(id), FLUX_ENVIRONMENTS[0].id);
  assert.equal(nextFluxEnvironmentId("unknown"), DEFAULT_FLUX_ENVIRONMENT_ID);
});

test("short landscape keeps the control slab on one low row without changing portrait mobile", () => {
  assert.match(
    stylesSource,
    /@media \(min-width: 500px\) and \(max-width: 650px\) and \(max-height: 480px\) and \(orientation: landscape\) \{[\s\S]*?\.control-slab \{[\s\S]*?min-height: 64px;[\s\S]*?grid-template-columns: 59px 59px 20vw 23vw minmax\(0, 1fr\) 112px;[\s\S]*?grid-template-rows: auto;[\s\S]*?\.control-slab \.effects-button,[\s\S]*?\.control-slab \.palette-control \{[\s\S]*?grid-column: auto;[\s\S]*?grid-row: auto;[\s\S]*?\.control-slab \.palette-control \{ justify-self: stretch; width: auto; border-top: 0; \}[\s\S]*?\.atlas-panel \{ bottom: 73px; \}[\s\S]*?\}/,
  );
  assert.match(
    stylesSource,
    /@media \(max-width: 650px\) \{[\s\S]*?\.control-slab,[\s\S]*?\.control-slab\.is-soundtrack \{ min-height: 224px;[\s\S]*?grid-template-rows: 106px 118px; \}/,
  );
});

test("Aperture, Meridian and Basalt stop failed animation loops and enter the shared fallback", () => {
  for (const [label, source] of [
    ["APERTURE", apertureFieldSource],
    ["MERIDIAN", meridianFieldSource],
    ["BASALT", basaltFieldSource],
  ]) {
    assert.match(source, /const fail = \(error\) => \{/i, `${label} has no fail-once path`);
    assert.match(source, /catch \(error\) \{\s*fail\(error\);/i, `${label} does not catch frame errors`);
    assert.match(source, /const onContextLost = \(event\) => \{[\s\S]*?fail\(new Error\(/i, `${label} ignores context loss`);
    assert.match(source, /addEventListener\("webglcontextlost", onContextLost\)/i);
    assert.match(source, /onRuntimeError\?\./, `${label} does not report the runtime failure`);
    const renderAt = source.indexOf("const render = (now) =>");
    const catchAt = source.indexOf("catch (error)", renderAt);
    const renderBody = source.slice(renderAt, catchAt);
    assert.ok(
      renderBody.lastIndexOf("requestAnimationFrame(render)")
        > renderBody.lastIndexOf("onFrame(now"),
      `${label} schedules another frame before the current frame succeeds`,
    );
  }
  assert.match(appSource, /<MeridianField[\s\S]*?onRuntimeError=\{handleEnvironmentError\}/);
  assert.match(appSource, /<BasaltField[\s\S]*?onRuntimeError=\{handleEnvironmentError\}/);
  assert.match(appSource, /<FluxField[\s\S]*?onRuntimeError=\{handleEnvironmentError\}/);
  assert.match(appSource, /environmentRuntimeError \? \(\s*<FieldFailure/);
});
