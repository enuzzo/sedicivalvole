import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  advanceAtlasDemoPosition,
  appendAtlasJourneySample,
  appendAtlasSessionJourneySample,
  appendAtlasPositionSample,
  appendAtlasTravelPoint,
  ATLAS_CARDINAL_DIRECTIONS,
  ATLAS_GPS_PRECISE_ACCURACY_M,
  ATLAS_HEADING_SECTOR_COUNT,
  ATLAS_HEADING_TILE_LIMIT,
  ATLAS_JOURNEY_HISTORY_LIMIT,
  ATLAS_JOURNEY_SAMPLE_INTERVAL_MS,
  ATLAS_HISTORY_RANGES,
  ATLAS_SESSION_HISTORY_LIMIT,
  ATLAS_SPEED_BANDS,
  ATLAS_MARKER_UPDATE_INTERVAL_MS,
  ATLAS_MAP_APPEARANCES,
  ATLAS_MAXIMUM_PIXEL_RATIO,
  ATLAS_MANUAL_CAMERA_LIMITS,
  ATLAS_MANUAL_IDLE_MS,
  ATLAS_POSITION_BUFFER_LIMIT,
  ATLAS_POSITION_INTERPOLATION_DELAY_MS,
  ATLAS_POSITION_MAXIMUM_GAP_MS,
  ATLAS_POSITION_STALE_AFTER_MS,
  ATLAS_TRAVEL_POINT_LIMIT,
  atlasCardinalDirection,
  atlasContinuousHeading,
  atlasContrastRatio,
  atlasDriveLabMetrics,
  atlasEffectProfile,
  atlasGpsPresentation,
  atlasHeadingDistribution,
  atlasKeyboardShortcutAvailable,
  atlasJourneyDistanceMetres,
  atlasJourneySamplesForRange,
  atlasJourneyStatistics,
  atlasManualCameraShouldReturn,
  atlasMapPaint,
  atlasMapPixelRatio,
  atlasRoadNameFromFeatures,
  atlasTravelFeature,
  atlasLeadPixels,
  easeAtlasValue,
  createLatestAtlasRequestGate,
  cycleAtlasHistoryRange,
  createAtlasStyle,
  interpolateAtlasPosition,
  manualAtlasCamera,
  normalizeNearbyPages,
  normalizeAtlasMapAppearance,
  normalizeOpenMeteoElevation,
  openMeteoElevationUrl,
  paletteToAtlasMapChannels,
  pinchAtlasZoom,
  resolveAtlasHeading,
  speedToAtlasCamera,
  speedToAtlasEffectCamera,
  validAtlasPosition,
  validAtlasPositionSample,
  wheelAtlasZoom,
  wikipediaNearbyUrl,
} from "../src/environments/atlas/atlas-model.js";
import { FLUX_THEMES } from "../src/flux-themes.js";
import {
  canvasFramebufferSize,
  frameTelemetryIsDue,
  THIRTY_FPS_FRAME_INTERVAL_MS,
} from "../src/render-telemetry.js";
import { readAppSurface } from "./app-surface.mjs";

const appSource = readAppSurface();
const atlasSource = readFileSync(new URL("../src/environments/atlas/atlas-field.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const navigationIcon = readFileSync(
  new URL("../public/third-party/tabler-icons/navigation-filled.svg", import.meta.url),
  "utf8",
);

test("Atlas accepts only bounded finite coordinates kept outside diagnostics", () => {
  assert.equal(validAtlasPosition({ latitude: 45.46, longitude: 9.19 }), true);
  assert.equal(validAtlasPosition({ latitude: 95, longitude: 9.19 }), false);
  assert.equal(validAtlasPosition({ latitude: 45.46, longitude: Number.NaN }), false);
});

test("Atlas GPS presentation covers denial, timeout, inaccurate fixes and recovery", () => {
  assert.deepEqual(atlasGpsPresentation("permission denied", null), {
    live: false, requiresHelp: true, status: "DENIED", accuracy: "±— m", tone: "offline",
  });
  assert.equal(ATLAS_GPS_PRECISE_ACCURACY_M, 4);
  assert.equal(atlasGpsPresentation("timeout", null).requiresHelp, true);
  assert.equal(atlasGpsPresentation("signal unavailable", null).requiresHelp, true);
  assert.deepEqual(atlasGpsPresentation("live", 247.7), {
    live: true, requiresHelp: false, status: "LIVE", accuracy: "±248 m", tone: "imprecise",
  });
  assert.deepEqual(atlasGpsPresentation("live", 3.2), {
    live: true, requiresHelp: false, status: "LIVE", accuracy: "±3 m", tone: "precise",
  });
  assert.equal(atlasGpsPresentation("live", 4.1).tone, "imprecise");
  assert.equal(atlasGpsPresentation("permission denied", null, "DEMO").tone, "offline");
  assert.match(appSource, /className=\{`gps-state is-\$\{gpsPresentation\.tone\}`\}/);
  assert.match(appSource, /<RailIcon name="navigation"[\s\S]*?<span className="visually-hidden">GPS<\/span>[\s\S]*?<small className="visually-hidden">\{gpsPresentation\.accuracy\}<\/small>/);
  assert.doesNotMatch(appSource, /<strong>\{gpsPresentation\.status\}<\/strong>/);
  assert.match(styles, /\.gps-state\.is-precise \{ color: #55d991; \}/);
  assert.match(styles, /\.gps-state\.is-imprecise \{ color: #f3a84c; \}/);
  assert.match(styles, /\.gps-state\.is-offline \{ color: #ff6b64; \}/);
});

test("Atlas camera widens with speed for travel context", () => {
  const rest = speedToAtlasCamera(0);
  const urban = speedToAtlasCamera(40);
  const road = speedToAtlasCamera(130);
  assert.ok(road.zoom < rest.zoom);
  assert.ok(rest.pitch <= 25 && road.pitch <= 25, "travel framing stays flat enough to read places");
  assert.ok(urban.zoom > road.zoom);
  assert.ok(road.zoom >= 11.5 && rest.zoom <= 13.5, "framing shows a useful surrounding area");
  assert.ok(road.durationMs < rest.durationMs);
  assert.ok(road.buildingScale > rest.buildingScale);
});

test("Atlas expresses only UNDERWATER through map-native camera and layer properties", () => {
  const idle = atlasEffectProfile(null);
  const open = atlasEffectProfile("OPEN");
  const underwater = atlasEffectProfile("UNDERWATER");
  const bloom = atlasEffectProfile("BLOOM");
  assert.deepEqual(open, idle);
  assert.ok(underwater.waterOpacity > idle.waterOpacity);
  assert.ok(underwater.buildingOpacity < idle.buildingOpacity);
  assert.deepEqual(bloom, idle);
  assert.deepEqual(speedToAtlasEffectCamera(60, "BLOOM"), speedToAtlasCamera(60));
});

test("Atlas reports every actual render without threshold aliasing", () => {
  assert.deepEqual(canvasFramebufferSize({ width: 1546, height: 1202 }), { width: 1546, height: 1202 });
  assert.match(atlasSource, /map\.on\("render"/);
  assert.doesNotMatch(atlasSource, /frameTelemetryIsDue/);
});

test("an abandoned Atlas import cannot fail the newly selected environment", () => {
  const catchAt = atlasSource.indexOf("})().catch((error) => {");
  const disposedAt = atlasSource.indexOf("if (disposed) return;", catchAt);
  const errorAt = atlasSource.indexOf('onRenderer("Atlas unavailable")', catchAt);
  assert.ok(catchAt >= 0);
  assert.ok(disposedAt > catchAt && disposedAt < errorAt);
});

test("Atlas reports fatal map and animation failures once through the app fallback", () => {
  assert.match(atlasSource, /let failed = false;/);
  assert.match(atlasSource, /const fail = \(error\) => \{[\s\S]*?if \(disposed \|\| failed\) return;[\s\S]*?onRuntimeError\?\./);
  assert.match(atlasSource, /map\.on\("error", \(event\) =>/);
  assert.match(atlasSource, /map\.on\("render", \(\) => \{[\s\S]*?catch \(error\) \{\s*fail\(error\);/);
  assert.match(atlasSource, /const animate = \(now\) => \{[\s\S]*?catch \(error\) \{\s*fail\(error\);/);
});

test("Atlas demo steering yields to modal and interactive keyboard contexts", () => {
  const interactiveTarget = { closest: () => ({ tagName: "BUTTON" }) };
  const passiveTarget = { closest: () => null };
  assert.equal(atlasKeyboardShortcutAvailable({ target: passiveTarget }, false), false);
  assert.equal(atlasKeyboardShortcutAvailable({ target: interactiveTarget }), false);
  assert.equal(atlasKeyboardShortcutAvailable({ target: passiveTarget, defaultPrevented: true }), false);
  assert.equal(atlasKeyboardShortcutAvailable({ target: passiveTarget, altKey: true }), false);
  assert.equal(atlasKeyboardShortcutAvailable({ target: passiveTarget }), true);
  assert.match(atlasSource, /keyboardShortcutsEnabled = true/);
  assert.match(atlasSource, /!demo \|\| !demoPosition \|\| !keyboardShortcutsEnabled/);
  assert.match(atlasSource, /atlasKeyboardShortcutAvailable\(event, keyboardShortcutsEnabled\)/);
});

test("Atlas follows reported heading or infers it from successive trusted positions", () => {
  const milan = { latitude: 45.4642, longitude: 9.19, heading: 18 };
  assert.equal(resolveAtlasHeading(milan, milan, 271), 271);
  assert.equal(resolveAtlasHeading(milan, { latitude: milan.latitude, longitude: milan.longitude + 0.001 }, null), 90);
  assert.equal(resolveAtlasHeading(milan, { latitude: milan.latitude + 0.001, longitude: milan.longitude }, null), 0);
  assert.equal(resolveAtlasHeading(milan, { ...milan, longitude: milan.longitude + 0.000001 }, null), 18);
  assert.match(appSource, /heading: resolveAtlasHeading\(previousPosition, position\.coords, position\.coords\.heading\)/);
  assert.match(appSource, /const nextMapPosition = \{[\s\S]*?capturedAtMs,[\s\S]*?\};/);
  assert.match(atlasSource, /Number\.isFinite\(point\.heading\) \? point\.heading : map\.getBearing\(\)/);
});

test("Atlas converts heading into deterministic English cardinal sectors", () => {
  assert.deepEqual(ATLAS_CARDINAL_DIRECTIONS, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
  assert.equal(atlasCardinalDirection(0), "N");
  assert.equal(atlasCardinalDirection(22.499), "N");
  assert.equal(atlasCardinalDirection(22.5), "NE");
  assert.equal(atlasCardinalDirection(44.999), "NE");
  assert.equal(atlasCardinalDirection(90), "E");
  assert.equal(atlasCardinalDirection(180), "S");
  assert.equal(atlasCardinalDirection(225), "SW");
  assert.equal(atlasCardinalDirection(315), "NW");
  assert.equal(atlasCardinalDirection(337.499), "NW");
  assert.equal(atlasCardinalDirection(337.5), "N");
  assert.equal(atlasCardinalDirection(-45), "NW");
  assert.equal(atlasCardinalDirection(720), "N");
  assert.equal(atlasCardinalDirection(Number.NaN), null);
  assert.equal(atlasCardinalDirection(null), null);
});

test("Atlas unwraps pointer heading across north without a long reverse spin", () => {
  assert.equal(atlasContinuousHeading(null, 22), 22);
  assert.equal(atlasContinuousHeading(358, 2), 362);
  assert.equal(atlasContinuousHeading(2, 358), -2);
  assert.equal(atlasContinuousHeading(725, 10), 730);
  assert.equal(atlasContinuousHeading(42, Number.NaN), 42);
  assert.equal(atlasContinuousHeading(null, Number.NaN), null);
});

test("Atlas derives a bounded street label only from rendered transportation features", () => {
  const features = [
    {
      layer: { id: "sedicivalvole-buildings", "source-layer": "building" },
      properties: { name: "Not a road" },
    },
    {
      layer: { id: "atlas-roads", "source-layer": "transportation" },
      properties: { name: "  Corso   Buenos\nAires  ", "name:en": "Buenos Aires Avenue" },
    },
  ];
  assert.equal(atlasRoadNameFromFeatures(features, "en-US"), "Corso Buenos Aires");
  assert.equal(atlasRoadNameFromFeatures([{
    sourceLayer: "transportation",
    properties: { "name:it": "Via Torino" },
  }], ["it", "en"]), "Via Torino");
  assert.equal(atlasRoadNameFromFeatures([{
    sourceLayer: "transportation_name",
    properties: { name: "Corso di Porta Romana" },
  }], ["it", "en"]), "Corso di Porta Romana");
  assert.equal(atlasRoadNameFromFeatures([{
    layer: { id: "atlas-road-name-probe" },
    properties: { ref: "A1" },
  }]), "A1");
  assert.equal(atlasRoadNameFromFeatures([{
    sourceLayer: "place",
    properties: { name: "Milano" },
  }]), null);
  assert.equal(atlasRoadNameFromFeatures([{
    sourceLayer: "transportation",
    properties: { name: "\u0000\u0007" },
  }]), null);
  assert.equal(atlasRoadNameFromFeatures(null), null);
  assert.ok(atlasRoadNameFromFeatures([{
    sourceLayer: "transportation",
    properties: { name: "x".repeat(120) },
  }]).length <= 80);
  assert.doesNotMatch(atlasRoadNameFromFeatures.toString(), /fetch|XMLHttpRequest|https?:/);
});

test("Atlas wires the selected navigator plaque to rendered tiles and the live bearing", () => {
  assert.match(atlasSource, /map\.queryRenderedFeatures\(projected/);
  assert.match(atlasSource, /roadFeatures = \[\.\.\.exactFeatures, \.\.\.nearbyRoadFeatures\]/);
  assert.match(atlasSource, /layers: ATLAS_ROAD_LAYER_IDS/);
  assert.match(atlasSource, /atlasRoadNameFromFeatures\(roadFeatures, preferredLanguages\)/);
  assert.match(atlasSource, /atlasCardinalDirection\(heading\)/);
  assert.match(atlasSource, /className="atlas-navigation-pointer"/);
  assert.match(atlasSource, /--atlas-pointer-heading/);
  assert.match(atlasSource, /className="atlas-cardinal-direction"/);
  assert.match(atlasSource, /className="atlas-road-name"/);
  assert.match(styles, /mask: url\("\/third-party\/tabler-icons\/navigation-filled\.svg"\)/);
  assert.match(styles, /transition: transform 260ms/);
  assert.match(navigationIcon, /version: "2\.0"/);
  assert.match(navigationIcon, /<path d="M11\.092 2\.581a1 1 0 0 1 1\.754/);
  assert.ok(createAtlasStyle(FLUX_THEMES[0].palette).layers.some((layer) => (
    layer.id === "atlas-road-name-probe"
      && layer["source-layer"] === "transportation_name"
      && layer.paint["line-opacity"] === 0
  )));
  assert.doesNotMatch(atlasSource, /reverse.?geocod/i);
});

test("Atlas retains a bounded chronological position buffer without accepting bad fixes", () => {
  assert.equal(ATLAS_POSITION_BUFFER_LIMIT, 8);
  let samples = [];
  for (let index = 0; index < 12; index += 1) {
    samples = appendAtlasPositionSample(samples, {
      latitude: 45.46 + index * 0.00001,
      longitude: 9.19 + index * 0.00001,
      heading: index === 0 ? 350 : 10,
    }, 1000 + index * 100);
  }
  assert.equal(samples.length, ATLAS_POSITION_BUFFER_LIMIT);
  assert.equal(samples[0].capturedAtMs, 1400);
  assert.equal(samples.at(-1).capturedAtMs, 2100);
  assert.equal(validAtlasPositionSample(samples.at(-1)), true);

  const unchanged = appendAtlasPositionSample(samples, { latitude: 95, longitude: 9.2 }, 2200);
  assert.equal(unchanged, samples);
  assert.equal(appendAtlasPositionSample(samples, { latitude: 45.5, longitude: 9.2 }, 2100), samples);
  assert.equal(appendAtlasPositionSample(samples, { latitude: 45.5, longitude: 9.2 }, Number.NaN), samples);
});

test("Atlas keeps a bounded, truthful live journey history", () => {
  assert.equal(ATLAS_JOURNEY_SAMPLE_INTERVAL_MS, 2000);
  assert.equal(ATLAS_JOURNEY_HISTORY_LIMIT, 1800);
  let samples = appendAtlasJourneySample([], {
    capturedAtMs: 1000,
    speedKmh: 42,
    altitudeM: 121.4,
  });
  assert.deepEqual(samples, [{
    capturedAtMs: 1000, speedKmh: 42, altitudeM: 121.4, groundElevationM: null,
    terrainCell: null,
    headingDegrees: null, accelerationGainKmh: 0, brakingLossKmh: 0,
  }]);
  assert.equal(appendAtlasJourneySample(samples, {
    capturedAtMs: 2999,
    speedKmh: 50,
    altitudeM: 122,
  }), samples, "sub-interval UI ticks must not inflate the chart buffer");
  samples = appendAtlasJourneySample(samples, {
    capturedAtMs: 3000,
    speedKmh: 50,
    altitudeM: null,
  });
  assert.deepEqual(samples.at(-1), {
    capturedAtMs: 3000, speedKmh: 50, altitudeM: null, groundElevationM: null,
    terrainCell: null,
    headingDegrees: null, accelerationGainKmh: 8, brakingLossKmh: 0,
  });
  assert.equal(appendAtlasJourneySample(samples, { capturedAtMs: Number.NaN }), samples);
  for (let index = 0; index < 1900; index += 1) {
    samples = appendAtlasJourneySample(samples, {
      capturedAtMs: 5000 + index * 2000,
      speedKmh: index,
      altitudeM: index % 2 ? 130 + index : null,
    });
  }
  assert.equal(samples.length, ATLAS_JOURNEY_HISTORY_LIMIT);
  assert.equal(samples.at(-1).speedKmh, 1899);

  const route = [
    { latitude: 45.46, longitude: 9.19 },
    { latitude: 45.461, longitude: 9.19 },
    { latitude: 95, longitude: 9.19 },
    { latitude: 45.462, longitude: 9.19 },
  ];
  assert.ok(Math.abs(atlasJourneyDistanceMetres(route) - 222.64) < 0.5);
});

test("Atlas cycles 15 minute, one hour and bounded all-session histories", () => {
  assert.deepEqual(ATLAS_HISTORY_RANGES.map(({ id, label }) => ({ id, label })), [
    { id: "15m", label: "15 MIN" },
    { id: "1h", label: "1 H" },
    { id: "session", label: "SESSION" },
  ]);
  assert.equal(cycleAtlasHistoryRange("15m").id, "1h");
  assert.equal(cycleAtlasHistoryRange("1h").id, "session");
  assert.equal(cycleAtlasHistoryRange("session").id, "15m");

  const recent = [
    { capturedAtMs: 0, speedKmh: 10 },
    { capturedAtMs: 46 * 60 * 1000, speedKmh: 20 },
    { capturedAtMs: 56 * 60 * 1000, speedKmh: 30 },
  ];
  assert.deepEqual(
    atlasJourneySamplesForRange(recent, [], "15m", 60 * 60 * 1000).map((sample) => sample.speedKmh),
    [20, 30],
  );
  assert.equal(atlasJourneySamplesForRange(recent, [], "1h", 60 * 60 * 1000).length, 3);

  let session = [];
  for (let index = 0; index < ATLAS_SESSION_HISTORY_LIMIT + 40; index += 1) {
    session = appendAtlasSessionJourneySample(session, {
      capturedAtMs: index * ATLAS_JOURNEY_SAMPLE_INTERVAL_MS,
      speedKmh: index % 100,
      groundElevationM: 100 + (index % 30),
    });
  }
  assert.ok(session.length <= ATLAS_SESSION_HISTORY_LIMIT);
  const statistics = atlasJourneyStatistics(session);
  assert.equal(statistics.maximumSpeedKmh, 99);
  assert.equal(statistics.minimumGroundElevationM, 100);
  assert.equal(statistics.maximumGroundElevationM, 129);
  assert.ok(statistics.averageSpeedKmh > 45 && statistics.averageSpeedKmh < 55);
  assert.ok(statistics.movingAverageSpeedKmh > statistics.averageSpeedKmh);
});

test("Atlas Drive Lab derives truthful motion, speed-band and heading telemetry", () => {
  assert.deepEqual(ATLAS_SPEED_BANDS.map((band) => band.label), ["0–30", "30–60", "60–90", "90–130", "130+"]);
  let samples = [];
  for (const [index, speedKmh, headingDegrees] of [
    [0, 0, 350], [1, 20, 355], [2, 10, 2], [3, 70, 8],
  ]) {
    samples = appendAtlasJourneySample(samples, {
      capturedAtMs: index * ATLAS_JOURNEY_SAMPLE_INTERVAL_MS,
      speedKmh,
      headingDegrees,
      groundElevationM: 100 + index,
    });
  }
  const metrics = atlasDriveLabMetrics(samples);
  assert.equal(metrics.accelerationGainKmh, 80);
  assert.equal(metrics.brakingLossKmh, 10);
  assert.equal(metrics.movingSampleCount, 3);
  assert.equal(metrics.stoppedSampleCount, 1);
  assert.deepEqual(metrics.speedBands.map((band) => band.count), [3, 0, 1, 0, 0]);
  assert.equal(samples.at(-1).headingDegrees, 8);
  const steady = atlasDriveLabMetrics([{ capturedAtMs: 0, speedKmh: 0 }]);
  assert.equal(steady.accelerationShare, 0);
  assert.equal(steady.brakingShare, 0);
});

test("Atlas obtains coarse terrain elevation separately from browser GPS altitude", () => {
  const url = new URL(openMeteoElevationUrl({ latitude: 45.46421, longitude: 9.19003 }));
  assert.equal(url.origin, "https://api.open-meteo.com");
  assert.equal(url.pathname, "/v1/elevation");
  assert.equal(url.searchParams.get("latitude"), "45.464");
  assert.equal(url.searchParams.get("longitude"), "9.19");
  assert.equal(openMeteoElevationUrl(null), null);
  assert.equal(normalizeOpenMeteoElevation({ elevation: [122] }), 122);
  assert.equal(normalizeOpenMeteoElevation({ elevation: [12000] }), null);
  assert.equal(normalizeOpenMeteoElevation({}), null);
  assert.match(styles, /\.atlas-history-range/);
});

test("Atlas feeds position samples at GPS cadence without driving React camera state at that cadence", () => {
  const appendAt = appSource.indexOf("atlasPositionSamplesRef.current = appendAtlasPositionSample");
  const nullSpeedAt = appSource.indexOf("if (kmh == null)", appendAt);
  assert.ok(appendAt >= 0 && nullSpeedAt > appendAt, "coordinates must survive a null GPS speed sample");
  assert.match(appSource, /const atlasPositionSamplesRef = useRef\(\[\]\)/);
  assert.match(appSource, /const mapPositionUpdatedAtRef = useRef\(Number\.NEGATIVE_INFINITY\)/);
  assert.match(appSource, /capturedAtMs - mapPositionUpdatedAtRef\.current >= 2500/);
  assert.match(appSource, /positionSamplesRef=\{atlasPositionSamplesRef\}/);
  assert.match(appSource, /sessionJourneyRef=\{atlasSessionJourneyRef\}/);
  assert.match(appSource, /const atlasSessionJourneyRef = useRef\(\{/);
  assert.match(appSource, /recentSamples: appendAtlasJourneySample|const recentSamples = appendAtlasJourneySample/);
  assert.match(appSource, /travelPoints: appendAtlasTravelPoint\(previousJourney\.travelPoints, nextMapPosition\)/);
  assert.match(atlasSource, /positionSamplesRef = null/);
  assert.match(atlasSource, /sessionJourneyRef = null/);
  assert.match(atlasSource, /valuesRef\.current = \{[\s\S]*?positionSamplesRef/);
  assert.match(
    appSource,
    /atlasPositionSamplesRef\.current = \[\];[\s\S]*?atlasSessionJourneyRef\.current = \{[\s\S]*?mapPositionUpdatedAtRef\.current = Number\.NEGATIVE_INFINITY;[\s\S]*?if \(!navigator\.geolocation\)/,
  );
  assert.match(atlasSource, /const seededJourney = valuesRef\.current\.sessionJourneyRef\?\.current/);

  const reportStart = appSource.indexOf("const buildDiagnosticReport");
  const reportEnd = appSource.indexOf("const sendDiagnostic", reportStart);
  assert.ok(reportStart >= 0 && reportEnd > reportStart);
  assert.doesNotMatch(
    appSource.slice(reportStart, reportEnd),
    /atlasPositionSamplesRef|atlasSessionJourneyRef|latitude|longitude/,
    "the high-rate coordinate buffer must stay outside the diagnostic report",
  );
});

test("Atlas position interpolation is timestamped, frame-rate independent and bounded", () => {
  assert.equal(ATLAS_POSITION_INTERPOLATION_DELAY_MS, 100);
  assert.equal(ATLAS_POSITION_MAXIMUM_GAP_MS, 750);
  assert.equal(ATLAS_POSITION_STALE_AFTER_MS, 1500);
  let samples = [];
  for (let index = 0; index <= 10; index += 1) {
    samples = appendAtlasPositionSample(samples, {
      latitude: 45.46,
      longitude: 9.19 + index * 0.0001,
      heading: index < 5 ? 350 : 10,
    }, 1000 + index * 100);
  }

  const midpoint = interpolateAtlasPosition(samples, 1750);
  assert.ok(Math.abs(midpoint.longitude - 9.19065) < 1e-10);
  assert.equal(midpoint.interpolating, true);
  assert.equal(midpoint.stale, false);

  const thirtyFps = Array.from({ length: 16 }, (_, index) => (
    interpolateAtlasPosition(samples, 1400 + index * (1000 / 30)).longitude
  ));
  const sixtyFps = Array.from({ length: 31 }, (_, index) => (
    interpolateAtlasPosition(samples, 1400 + index * (1000 / 60)).longitude
  ));
  thirtyFps.forEach((value, index) => {
    assert.ok(Math.abs(value - sixtyFps[index * 2]) < 1e-12);
    if (index > 0) assert.ok(value > thirtyFps[index - 1]);
  });

  const held = interpolateAtlasPosition(samples, 2150);
  assert.equal(held.longitude, samples.at(-1).longitude);
  assert.equal(held.interpolating, false, "the marker must not extrapolate beyond the latest fix");
  const stale = interpolateAtlasPosition(samples, 3501);
  assert.equal(stale.longitude, samples.at(-1).longitude);
  assert.equal(stale.stale, true);
  assert.equal(stale.interpolating, false);
  assert.equal(interpolateAtlasPosition([], 1000), null);
  assert.equal(interpolateAtlasPosition(samples, Number.NaN), null);
});

test("Atlas interpolates cyclic values by the short route and never cuts across a long sample gap", () => {
  let samples = appendAtlasPositionSample([], {
    latitude: 0,
    longitude: 179.999,
    heading: 350,
  }, 1000);
  samples = appendAtlasPositionSample(samples, {
    latitude: 0,
    longitude: -179.999,
    heading: 10,
  }, 1100);
  const midpoint = interpolateAtlasPosition(samples, 1150);
  assert.ok(Math.abs(Math.abs(midpoint.longitude) - 180) < 1e-9);
  assert.ok(midpoint.heading < 0.001 || midpoint.heading > 359.999);

  const gap = [
    { latitude: 45.46, longitude: 9.19, heading: 0, capturedAtMs: 0 },
    { latitude: 45.56, longitude: 9.29, heading: 90, capturedAtMs: 2000 },
  ];
  const recovered = interpolateAtlasPosition(gap, 2050);
  assert.equal(recovered.latitude, gap[1].latitude);
  assert.equal(recovered.longitude, gap[1].longitude);
  assert.equal(recovered.interpolating, false);
});


test("Atlas Direction History preserves weighted moving headings as radial tiles", () => {
  assert.equal(ATLAS_HEADING_SECTOR_COUNT, 8);
  assert.equal(ATLAS_HEADING_TILE_LIMIT, 5);
  const distribution = atlasHeadingDistribution([
    { speedKmh: 18, headingDegrees: 359 },
    { speedKmh: 22, headingDegrees: 1 },
    { speedKmh: 30, headingDegrees: 47 },
    { speedKmh: 0, headingDegrees: 180 },
    { headingSectorCounts: [3, 0, 0, 0, 0, 0, 0, 1] },
  ]);
  assert.equal(distribution.sectorSizeDegrees, 45);
  assert.equal(distribution.total, 7, "stopped headings must not influence direction history");
  assert.equal(distribution.dominant.label, "N");
  assert.equal(distribution.dominant.count, 5);
  assert.equal(distribution.dominant.tileCount, 5);
  assert.equal(distribution.sectors[1].label, "NE");
  assert.equal(distribution.sectors[1].count, 1);
  assert.equal(distribution.sectors[7].count, 1);
  assert.equal(distribution.sectors[4].count, 0);
  assert.equal(atlasHeadingDistribution([{ speedKmh: 0, headingDegrees: 90 }]).dominant, null);
});

test("Atlas grants touch and desktop exploration for six seconds, then returns to fresh automatic camera", () => {
  assert.deepEqual(ATLAS_MANUAL_CAMERA_LIMITS, {
    minimumZoom: 3,
    maximumZoom: 20.5,
    minimumPitch: 0,
    maximumPitch: 85,
  });
  assert.equal(atlasManualCameraShouldReturn(null, ATLAS_MANUAL_IDLE_MS), false);
  assert.equal(atlasManualCameraShouldReturn(1000, 1000 + ATLAS_MANUAL_IDLE_MS - 1), false);
  assert.equal(atlasManualCameraShouldReturn(1000, 1000 + ATLAS_MANUAL_IDLE_MS), true);
  const moved = manualAtlasCamera({ bearing: 350, pitch: 60, zoom: 16 }, 50, 40);
  assert.ok(moved.bearing < 20);
  assert.ok(moved.pitch < 60);
  assert.equal(
    manualAtlasCamera({ bearing: 0, pitch: 60, zoom: 16 }, 0, 1000).pitch,
    0,
    "dragging toward vertical must stop exactly at the approved floor",
  );
  assert.equal(
    manualAtlasCamera({ bearing: 0, pitch: 60, zoom: 16 }, 0, -1000).pitch,
    85,
    "dragging toward the horizon must stop exactly at the approved ceiling",
  );
  assert.equal(
    manualAtlasCamera({ bearing: 0, pitch: 85, zoom: 16 }, 0, -20).pitch,
    85,
    "the manual camera must not elastically overshoot the MapLibre ceiling",
  );
  assert.ok(pinchAtlasZoom(16, 100, 160) > 16);
  assert.ok(pinchAtlasZoom(16, 100, 40) < 16);
  assert.ok(pinchAtlasZoom(20, 100, 1000) <= 20.5);
  assert.ok(wheelAtlasZoom(16, -120) > 16);
  assert.ok(wheelAtlasZoom(16, 120) < 16);
  assert.equal(wheelAtlasZoom(20, -1000), 20.5);
  assert.ok(wheelAtlasZoom(16, -3, 1) > 16, "line-mode mouse wheels should zoom in");
  assert.match(atlasSource, /canvas\.style\.touchAction = "none"/);
  assert.match(atlasSource, /event\.pointerType === "mouse" && event\.button !== 0/);
  assert.match(atlasSource, /event\.pointerType === "mouse" && \(event\.buttons & 1\) === 0/);
  assert.match(atlasSource, /manual\.pointers\.size === 1/);
  assert.match(atlasSource, /pinchAtlasZoom\(map\.getZoom\(\)/);
  assert.match(atlasSource, /map\.scrollZoom\.disable\(\)/);
  assert.match(atlasSource, /minPitch: ATLAS_MANUAL_CAMERA_LIMITS\.minimumPitch/);
  assert.match(atlasSource, /maxPitch: ATLAS_MANUAL_CAMERA_LIMITS\.maximumPitch/);
  assert.match(atlasSource, /canvas\.addEventListener\("wheel", wheelManual, \{ passive: false \}\)/);
  assert.match(atlasSource, /wheelAtlasZoom\(map\.getZoom\(\), event\.deltaY, event\.deltaMode\)/);
  assert.match(
    styles,
    /\.app\[data-environment="atlas"\] \.experience(?:,\s*\.app\[data-environment="[^"]+"\] \.experience)* \{ z-index: 8; pointer-events: none; \}/,
  );
  assert.match(styles, /\.app\[data-environment="atlas"\]\.controls-awake \.experience \.control-layer,[\s\S]*?pointer-events: auto;/);
  assert.match(atlasSource, /atlasManualCameraShouldReturn\(manual\.lastInteractionAt, now\)/);
  assert.match(atlasSource, /if \(cameraStep \|\| lead !== preferences\.lead\) \{[\s\S]*?map\.jumpTo\(\{ \.\.\.cameraStep, padding[\s\S]*?map\.redraw\(\)/);
});

test("Atlas keeps a bounded complete-session route with one pulsing vehicle point", () => {
  const first = { latitude: 45.4642, longitude: 9.19 };
  const second = { latitude: 45.4643, longitude: 9.1901 };
  let points = appendAtlasTravelPoint([], first);
  points = appendAtlasTravelPoint(points, second);
  assert.deepEqual(atlasTravelFeature(points).features[0].geometry.coordinates, [
    [first.longitude, first.latitude],
    [second.longitude, second.latitude],
  ]);
  assert.equal(appendAtlasTravelPoint(points, second), points, "sub-metre noise should not extend the line");
  let compacted = [];
  for (let index = 0; index < 7; index += 1) {
    compacted = appendAtlasTravelPoint(compacted, {
      latitude: first.latitude + index * 0.0001,
      longitude: first.longitude,
    }, 4);
  }
  assert.deepEqual(compacted[0], first, "bounded compaction must retain the trip origin");
  assert.deepEqual(compacted.at(-1), {
    latitude: first.latitude + 0.0006,
    longitude: first.longitude,
  });
  assert.ok(compacted.length <= 4);
  assert.equal(ATLAS_TRAVEL_POINT_LIMIT, 4096);
  assert.match(atlasSource, /travelPointsRef = useRef\(\[\]\)/);
  assert.match(atlasSource, /travelPointsRef\.current = \[\];/);
  assert.doesNotMatch(atlasSource, /\["line-progress"\]/);
  // The vehicle is a page element moved every frame; only the head of its route is map data.
  assert.match(atlasSource, /vehicle\.setLngLat\(\[point\.longitude, point\.latitude\]\)/);
  assert.match(atlasSource, /getSource\("atlasTravelHead"\)\?\.setData\(atlasTravelFeature\(last \? \[last, point\] : \[\]\)\)/);
  assert.doesNotMatch(appSource, /travelPointsRef|atlasTravelFeature/);
});

test("Atlas bounds map density and consolidates marker animation work", () => {
  assert.equal(ATLAS_MAXIMUM_PIXEL_RATIO, 1.25);
  assert.equal(ATLAS_MARKER_UPDATE_INTERVAL_MS, 125);
  assert.equal(atlasMapPixelRatio(1), 1);
  assert.equal(atlasMapPixelRatio(1.53), 1.25);
  assert.equal(atlasMapPixelRatio(3), 1.25);
  assert.equal(atlasMapPixelRatio(null), 1);
  assert.match(atlasSource, /pixelRatio: atlasMapPixelRatio\(window\.devicePixelRatio\)/);
  assert.match(atlasSource, /renderWorldCopies: false/);
  assert.match(atlasSource, /cancelPendingTileRequestsWhileZooming: true/);
  // A vehicle in map data would repaint a parked map eight times a second.
  assert.doesNotMatch(atlasSource, /atlas-vehicle-(ripple|dot)|atlasVehicle"/);
  assert.match(atlasSource, /ATLAS_MARKER_UPDATE_INTERVAL_MS/);
});

test("a place at the kerb never hides the car, and still takes the tap", () => {
  const layer = (selector) => Number(styles.match(new RegExp(`\\${selector} \\{[^}]*z-index: (\\d+)`))[1]);
  assert.ok(layer(".atlas-vehicle") > layer(".atlas-pois"));
  assert.match(styles, /\.atlas-vehicle \{[^}]*pointer-events: none/);
});

test("Atlas shows an integrated compass and coordinate-free GPS recovery without a blocking waiting splash", () => {
  assert.doesNotMatch(atlasSource, /NavigationControl/);
  assert.match(atlasSource, /className=\{`atlas-navigation-plaque/);
  assert.match(appSource, /id="gps-help-popover"/);
  assert.match(appSource, /RETRY LOCATION/);
  assert.match(appSource, /EXPLORE MILAN DEMO/);
  assert.match(appSource, /Position stays in this ATLAS session and never enters the session report/);
  assert.match(appSource, /!mapPosition && !atlasDemoActive/);
  assert.match(appSource, /setAtlasDemoActive\(true\)/);
  assert.doesNotMatch(atlasSource, /Waiting for a reliable GPS position/);
  assert.match(atlasSource, /className="atlas-field is-unlocated"/);
});

test("every shared palette gets map-specific road and label contrast", () => {
  for (const theme of FLUX_THEMES) {
    const colors = paletteToAtlasMapChannels(theme.palette);
    assert.ok(atlasContrastRatio(colors.foreground, colors.background) >= 7, `${theme.id} labels`);
    assert.ok(atlasContrastRatio(colors.secondary, colors.background) >= 3.2, `${theme.id} roads`);
    assert.ok(atlasContrastRatio(colors.accent, colors.background) >= 2.8, `${theme.id} pulse`);
  }
  assert.doesNotMatch(atlasSource, /mapRef\.current\?\.loaded\(\).*recolourStyle/);
  assert.match(atlasSource, /recolourStyle\(mapRef\.current, theme\.palette, effect, mapAppearance, appearance\)/);
});

test("Atlas standard map colors are semantic, reversible and keep trip state in the product palette", () => {
  const palette = FLUX_THEMES[0].palette;
  assert.deepEqual(ATLAS_MAP_APPEARANCES, ["palette", "standard"]);
  assert.equal(normalizeAtlasMapAppearance("standard"), "standard");
  assert.equal(normalizeAtlasMapAppearance("satellite"), "palette");

  const palettePaint = atlasMapPaint(palette, "palette");
  const standardPaint = atlasMapPaint(palette, "standard");
  assert.equal(palettePaint.standard, false);
  assert.equal(standardPaint.standard, true);
  assert.equal(standardPaint.accent, palettePaint.accent);
  assert.equal(standardPaint.secondary, palettePaint.secondary);
  assert.notEqual(standardPaint.background, palettePaint.background);
  assert.ok(Array.isArray(standardPaint.landcover));
  assert.ok(Array.isArray(standardPaint.landuse));
  assert.ok(Array.isArray(standardPaint.road));
  assert.match(JSON.stringify(standardPaint.landcover), /wood|grass|farmland/);
  assert.match(JSON.stringify(standardPaint.landuse), /park|hospital|school/);
  assert.match(JSON.stringify(standardPaint.road), /motorway|primary|secondary/);

  const style = createAtlasStyle(palette, "standard");
  assert.deepEqual(style.layers.find((layer) => layer.id === "atlas-roads").paint["line-color"], standardPaint.road);
  assert.equal(style.layers.find((layer) => layer.id === "atlas-water").paint["fill-color"], standardPaint.water);
});

test("Atlas keeps one map hierarchy in every palette, by day and by night", async () => {
  const { atlasCartography, channelsToOklch } = await import("../src/environments/atlas/atlas-cartography.js");
  const channels = (css) => css.startsWith("#")
    ? [1, 3, 5].map((at) => parseInt(css.slice(at, at + 2), 16) / 255)
    : css.match(/\d+/g).map((value) => Number(value) / 255);
  for (const theme of FLUX_THEMES) for (const natural of [true, false]) for (const scheme of ["light", "dark"]) {
    const name = `${theme.id} ${natural ? "natural" : "palette"} ${scheme}`;
    const colors = atlasCartography(theme.palette, natural, scheme);
    const ratio = (first, second) => atlasContrastRatio(channels(first), channels(second));
    const lightness = (key) => channelsToOklch(channels(colors[key]))[0];
    const step = (first, second) => Math.abs(lightness(first) - lightness(second));
    assert.ok(ratio(colors.label, colors.ground) >= 7, `${name}: town names`);
    assert.ok(ratio(colors.labelMinor, colors.built) >= 4.5, `${name}: small names over built area`);
    assert.ok(ratio(colors.moving, colors.ground) >= 2.8, `${name}: the vehicle on the ground`);
    assert.ok(step("ground", "built") >= 0.035, `${name}: built area stands off the ground`);
    assert.ok(step("ground", "water") >= 0.09, `${name}: water stands off the ground`);
    assert.ok(step("motorway", "ground") > step("primary", "ground"), `${name}: motorways lead`);
    assert.ok(step("ground", "farmland") <= 0.03, `${name}: fields stay quiet`);
    const hue = channelsToOklch(channels(colors.water))[2] * 180 / Math.PI;
    assert.ok((hue + 360) % 360 > 190 && (hue + 360) % 360 < 275, `${name}: water reads as water (${hue})`);
    assert.equal(scheme === "dark", lightness("ground") < 0.4, `${name}: follows the app`);
  }
  // Without a scheme the report keeps its day map and Fly With its dark palette.
  assert.equal(atlasMapPaint(FLUX_THEMES[0].palette, "standard").scheme, "light");
  assert.equal(atlasMapPaint(FLUX_THEMES[0].palette, "palette").scheme, "dark");
});

test("Atlas looks further ahead with speed, heading up only, at any frame rate", () => {
  assert.equal(atlasLeadPixels(130, 600, true), 0);
  assert.equal(atlasLeadPixels(130, undefined), 0);
  assert.ok(atlasLeadPixels(40, 600) > atlasLeadPixels(0, 600));
  assert.ok(atlasLeadPixels(130, 600) <= 84.1);
  assert.equal(atlasLeadPixels(130, 600), atlasLeadPixels(90, 600));
  const run = (frames) => Array.from({ length: frames }).reduce((value) => easeAtlasValue(value, 80, 1000 / frames, 700), 0);
  assert.ok(Math.abs(run(20) - run(60)) < 1e-9);
});

test("Atlas exposes a persistent map-only color control without rebuilding MapLibre", () => {
  assert.match(appSource, /atlasMapAppearance: normalizeAtlasMapAppearance\(value\?\.atlasMapAppearance \?\? "standard"\)/);
  assert.match(appSource, /setAtlasMapAppearance\("standard"\)/);
  assert.match(appSource, /mapAppearance=\{atlasMapAppearance\}/);
  const cameraSource = readFileSync(new URL("../src/environments/atlas/atlas-camera-controls.jsx", import.meta.url), "utf8");
  assert.match(atlasSource, /<AtlasCameraControls/);
  assert.match(cameraSource, /aria-pressed=\{natural\}/);
  assert.match(cameraSource, /Map colors: standard cartographic/);
  assert.match(cameraSource, /Map colors: product palette/);
  assert.match(cameraSource, /<RailIcon name="palette"/);
  assert.match(cameraSource, /aria-label="Map camera"/);
  assert.doesNotMatch(atlasSource, /setStyle\(/);
  assert.doesNotMatch(atlasSource, /className="atlas-map-appearance"/);
});

test("Atlas and Stats have independent catalogue entry points", () => {
  assert.doesNotMatch(atlasSource, /onOpenStats|atlas-view-switch/);
  assert.match(appSource, /onOpenStats=\{\(\) => setStatsOpen\(true\)\}/);
  assert.doesNotMatch(atlasSource, /<AtlasDriveLabPanel/);
  assert.match(appSource, /statsOpen \|\| passengerAtlasOpen \? null : experienceMode/);
});

test("Atlas Milan demo travels by speed and heading without accepting malformed coordinates", () => {
  const milan = { latitude: 45.4642, longitude: 9.19, heading: 0 };
  const north = advanceAtlasDemoPosition(milan, 60, 0, 1);
  assert.ok(north.latitude > milan.latitude);
  assert.ok(Math.abs(north.longitude - milan.longitude) < 1e-9);
  const east = advanceAtlasDemoPosition(milan, 60, 90, 1);
  assert.ok(east.longitude > milan.longitude);
  assert.equal(advanceAtlasDemoPosition(null, 60, 0, 1), null);
  assert.deepEqual(advanceAtlasDemoPosition(milan, 0, 0, 1), milan);
});

test("Atlas nearby query is explicit and normalizes passenger content", () => {
  const url = wikipediaNearbyUrl({ latitude: 45.46, longitude: 9.19 });
  assert.match(url, /^https:\/\/it\.wikipedia\.org\/w\/api\.php\?/);
  assert.match(url, /generator=geosearch/);
  assert.match(url, /prop=extracts%7Cinfo%7Cpageimages/);
  assert.match(url, /pithumbsize=320/);
  assert.match(url, /pilicense=free/);
  assert.equal(wikipediaNearbyUrl(null), null);
  assert.deepEqual(normalizeNearbyPages({ query: { pages: [{
    pageid: 7,
    title: "Duomo",
    extract: "A  short\nsummary.",
    fullurl: "https://it.wikipedia.org/wiki/Duomo_di_Milano",
    thumbnail: { source: "//upload.wikimedia.org/duomo.jpg", width: 320, height: 214 },
  }] } }), [{
    id: "7",
    title: "Duomo",
    summary: "A short summary.",
    url: "https://it.wikipedia.org/wiki/Duomo_di_Milano",
    thumbnail: "https://upload.wikimedia.org/duomo.jpg",
    thumbnailWidth: 320,
    thumbnailHeight: 214,
  }]);
});

test("Atlas exposes up to six normalized nearby pages", () => {
  const pages = Array.from({ length: 8 }, (_, index) => ({
    pageid: index + 1,
    title: `Place ${index + 1}`,
    extract: "Readable context.",
    fullurl: `https://it.wikipedia.org/wiki/Place_${index + 1}`,
  }));
  assert.equal(normalizeNearbyPages({ query: { pages } }).length, 6);
});

test("Atlas leaves place discovery and Wikipedia reading to Discover", () => {
  assert.doesNotMatch(atlasSource, /wikipediaNearbyUrl|normalizeNearbyPages|setQrUrl|qrcode/);
  assert.doesNotMatch(atlasSource, /WHERE YOU ARE|NEARBY|OPEN PLACE ARTICLE/);
});

test("Atlas owns a minimal palette-driven OpenFreeMap style with mandatory attribution", () => {
  const palette = { base: [0, 0, 0], mid: [0.2, 0.2, 0.2], light: [1, 1, 1], accent: [1, 0, 0], secondary: [0, 0, 1] };
  const style = createAtlasStyle(palette);
  assert.match(style.sources.openfreemap.url, /^https:\/\/tiles\.openfreemap\.org\/planet$/);
  assert.match(style.sources.openfreemap.attribution, /OpenStreetMap/);
  assert.ok(style.layers.some((layer) => layer.type === "fill-extrusion"));
  assert.ok(style.layers.some((layer) => layer.id === "atlas-travel-route"));
  assert.ok(style.layers.some((layer) => layer.id === "atlas-travel-head"));
  const placeLabels = style.layers.find((layer) => layer.id === "atlas-place-labels");
  // Towns lead by size now; no name at any zoom falls under the 14 px floor.
  const sizes = JSON.stringify(placeLabels.layout["text-size"].slice(4).filter((_, index) => index % 2 === 0)).match(/\d+/g).map(Number);
  assert.ok(sizes.length >= 12 && Math.min(...sizes) >= 14 && Math.max(...sizes) <= 28, String(sizes));
  assert.equal(style.layers.some((layer) => layer.type === "raster"), false);
  assert.match(atlasSource, /AttributionControl\(\{ compact: false \}\)/);
  assert.match(styles, /\.atlas-field \.maplibregl-ctrl-attrib \{[^}]*font-size: var\(--type-meta\);[^}]*opacity: \.68;/);
});

test("Atlas Drive Lab charts follow the product appearance with readable light contrast", () => {
  assert.match(appSource, /<StatsPanel journeyRef=\{atlasSessionJourneyRef\}/);
  assert.match(atlasSource, /appearance = "dark"/);
  assert.match(styles, /\.app\[data-appearance\] \.atlas-panel \{ color: var\(--ui-text\);/);
});

test('OSM POIs retain exact point geometry and deduplicate nearby Wikipedia identities', async () => {
  const { normalizeOsmPlaces, combineAtlasPlaces } = await import('../src/environments/atlas/osm-places.js');
  const point={geometry:{type:'Point',coordinates:[9.19,45.46]},properties:{name:'Museum',class:'attraction',subclass:'museum'}};
  const origin={longitude:9.19,latitude:45.46};
  const places=normalizeOsmPlaces([point,point,{...point,geometry:{type:'Polygon',coordinates:[]}}, {...point,properties:{}}, {...point,geometry:{type:'Point',coordinates:[Infinity,45]}}],origin);
  assert.equal(places.length,1);assert.equal(places[0].longitude,9.19);assert.equal(places[0].latitude,45.46);
  assert.equal(places[0].source,'OpenStreetMap');assert.match(places[0].mapUrl,/^https:\/\/www.openstreetmap.org\//);
  assert.equal(combineAtlasPlaces([{id:1,title:'Museum',...origin}],places).length,1);
  assert.equal(combineAtlasPlaces([],places).length,1);
});

test('nearby OSM queries are bounded rounded nodes and safe links preserve exact place coordinates', async () => {
  const {nearbyOsmUrl,normalizeNearbyOsm,combineAtlasPlaces}=await import('../src/environments/atlas/osm-places.js');
  const origin={latitude:45.461234,longitude:9.191234};
  const query=new URL(nearbyOsmUrl(origin)).searchParams.get('data');
  assert.match(query,/around:2000,45.46,9.19/); assert.match(query,/out body 100/);
  assert.equal(nearbyOsmUrl({latitude:NaN,longitude:9}),null);
  const places=normalizeNearbyOsm({elements:[{type:'node',lat:45.462,lon:9.192,tags:{name:'Museum',wikipedia:'it:Test & place',tourism:'museum'}},
    {type:'way',center:origin,tags:{name:'Not a point'}}]},origin,'en');
  assert.equal(places.length,1); assert.equal(places[0].latitude,45.462);
  assert.equal(new URL(places[0].wikipediaUrl).hostname,'it.wikipedia.org');
  assert.match(new URL(places[0].googleMapsUrl).searchParams.get('query'),/45.462,9.192/);
  const mixed=combineAtlasPlaces([{title:'Wiki 1'},{title:'Wiki 2'}],places);
  assert.equal(mixed[0].source,'OpenStreetMap');assert.equal(mixed[1].source,'Wikipedia');
  assert.throws(()=>normalizeNearbyOsm({elements:[],remark:'timeout'},origin,'en'));
});

test('place loader pauses offline, retries failures, prevents overlap and discards disposed results', async () => {
  const {createPlaceLoader}=await import('../src/environments/atlas/place-loader.js');
  let online=false,time=0,attempts=0,finish; const timers=new Set(),results=[];
  const loader=createPlaceLoader({readPosition:()=>({latitude:45,longitude:9}),canLoad:()=>online,
    now:()=>time,schedule:(fn)=>{timers.add(fn);return fn;},cancel:fn=>timers.delete(fn),
    load:()=>{attempts++;return new Promise(resolve=>{finish=resolve;});},onResult:r=>results.push(r),onState:()=>{}});
  await loader.start();assert.equal(attempts,0);
  online=true;loader.wake();loader.wake();assert.equal(attempts,1);
  finish([{id:'one'}]);await new Promise(resolve=>setImmediate(resolve));assert.equal(results.length,1);
  loader.wake();assert.equal(attempts,1);
  time=300001;loader.wake();assert.equal(attempts,2);
  loader.dispose();finish([{id:'stale'}]);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(results.length,1);assert.equal(timers.size,0);
});


test("follow camera crosses north and the dateline by the shortest arc and settles at rest", async () => {
  const { advanceAtlasFollowCamera: advance } = await import('../src/environments/atlas/atlas-model.js');
  const current = {longitude:179.99,latitude:45,bearing:359,pitch:30,zoom:14};
  const target = {...current,longitude:-179.99,bearing:1,zoom:15};
  const step = advance(current,target,16);
  assert.ok(step.center[0] > 179.99 && step.center[0] < 180.01);
  assert.ok(step.bearing > 359 && step.bearing < 361);
  assert.equal(advance(current,current,16),null);
  const run = fps => {
    let state = {...current};
    for(let i=0;i<fps;i++) {
      const next=advance(state,target,1000/fps);
      if(next) state={longitude:next.center[0],latitude:next.center[1],bearing:next.bearing,pitch:next.pitch,zoom:next.zoom};
    }
    return state;
  };
  const at30=run(30),at60=run(60);
  assert.ok(Math.abs(at30.longitude-at60.longitude)<1e-9);
  assert.ok(Math.abs(at30.bearing-at60.bearing)<1e-9);
  const north=advance(current,{...current,bearing:0},16);
  assert.ok(north.bearing>359 && north.bearing<360);
});
// Pinned MapLibre 6.7 forces a full symbol placement every frame when fadeDuration
// is 0 (see veduta-model.test.mjs); place and airport labels keep a short fade.
test("Atlas, Air Atlas and Fly With maps avoid per-frame symbol placement", () => {
  for (const file of ["atlas/atlas-field.jsx", "radar/air-atlas-field.jsx", "radar/radar-flight-view.jsx"]) {
    const source = readFileSync(new URL(`../src/environments/${file}`, import.meta.url), "utf8");
    assert.match(source, /fadeDuration: ?100,/, file);
  }
});

test('Atlas combines crowded places without lowering each title again for every pair', async () => {
  const { combineAtlasPlaces, samePlacesOr } = await import('../src/environments/atlas/osm-places.js');
  let lowered = 0;
  const native = String.prototype.toLocaleLowerCase; String.prototype.toLocaleLowerCase = function () { lowered++; return native.call(this); };
  try {
    const osm = Array.from({ length: 160 }, (_, i) => ({ id: `osm:${i}`, title: `Place ${i % 100}`, latitude: 46 + (i % 100) * 0.001 + (i > 139 ? 0.01 : 0), longitude: 9, source: 'OpenStreetMap' }));
    const wiki = [{ id: 1, title: 'PLACE 3', latitude: 46.003, longitude: 9 }];
    const found = combineAtlasPlaces(wiki, osm);
    // Places 100-139 repeat 0-39 on the same spot, 140-159 are namesakes a kilometre away, Place 3 is in Wikipedia.
    assert.equal(found.length, 1 + 99 + 20);
    assert.ok(lowered <= 2 * 161, `${lowered} lowered titles`);
  } finally { String.prototype.toLocaleLowerCase = native; }
  const before = [{ id: 'a' }, { id: 'b' }];
  assert.equal(samePlacesOr(before, [{ id: 'a' }, { id: 'b' }]), before);
  assert.notEqual(samePlacesOr(before, [{ id: 'b' }, { id: 'a' }]), before);
});
