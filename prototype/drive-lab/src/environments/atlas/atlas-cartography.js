// The map colours and layers shared by Atlas, Air Atlas, Fly With and the printed report map.
//
// One rule holds in every palette: the ground, built area, vegetation, water and roads step through fixed
// perceptual lightnesses, major roads alone take the theme's secondary hue, water leans to it but stays on the blue side, and the accent belongs only
// to what moves (vehicle, route, aircraft). A theme therefore changes the tint of the map, never its hierarchy.

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const toLinear = value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const toGamma = value => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** sRGB channels in 0..1 to OKLCH: lightness 0..1, chroma, hue in radians. */
export function channelsToOklch(channels) {
  const [r, g, b] = channels.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, c), Math.atan2(c, a)];
}

function oklchToLinear(L, C, hue) {
  const a = C * Math.cos(hue), b = C * Math.sin(hue);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** OKLCH to sRGB channels; chroma gives way before lightness when the colour leaves the screen's gamut. */
export function oklchToChannels(L, C, hue) {
  let chroma = C, linear = oklchToLinear(L, chroma, hue);
  while (chroma > 0.001 && linear.some(value => value < -0.0005 || value > 1.0005)) {
    chroma *= 0.92;
    linear = oklchToLinear(L, chroma, hue);
  }
  return linear.map(value => clamp(toGamma(clamp(value, 0, 1)), 0, 1));
}
const css = channels => `rgb(${channels.map(value => Math.round(value * 255)).join(" ")})`;

/** LIGHT and DARK follow the app; without one, Natural stays the pastel day map and Palette the dark instrument. */
export function atlasMapScheme(natural, scheme) {
  return scheme === "light" || scheme === "dark" ? scheme : natural ? "light" : "dark";
}

const NATURAL = Object.freeze({
  light: Object.freeze({
    ground: "#f4f1e9", built: "#e7e2d8", industry: "#e3dfdb", campus: "#ece2cb", hospital: "#f0dcdc", cemetery: "#d3e0c8",
    farmland: "#eef0e1", grass: "#d5e6c6", wood: "#bcd6b0", wetland: "#d3e3da", sand: "#f0e6cc", rock: "#e4e0d8", ice: "#eef5f8",
    water: "#9ccbe2", waterway: "#8fc2dc",
    motorway: "#f0a35c", trunk: "#f5bd74", primary: "#fad795", street: "#fdebbb", minor: "#ffffff", path: "#d8d0c0",
    casing: "#c98a4b", casingMinor: "#d3ccbe", rail: "#b7b2aa", border: "#8f7f95", runway: "#a9b3bf", apron: "#d9dee4",
    label: "#1f2a30", labelMinor: "#566066", labelWater: "#2f6d8e", halo: "#fbf9f4",
    buildingLow: "#ddd6ca", buildingMid: "#d0c8bb", buildingHigh: "#bfb6a8",
  }),
  dark: Object.freeze({
    ground: "#1c2124", built: "#282d30", industry: "#2a2d31", campus: "#302e29", hospital: "#34292c", cemetery: "#24302a",
    farmland: "#1f2624", grass: "#21302a", wood: "#1f352b", wetland: "#1e2f30", sand: "#322f27", rock: "#2a2c2e", ice: "#33404a",
    water: "#16405a", waterway: "#1f5470",
    motorway: "#e2a25f", trunk: "#c08a55", primary: "#92744f", street: "#756b57", minor: "#4a5154", path: "#363c3e",
    casing: "#14181a", casingMinor: "#171b1d", rail: "#4b5256", border: "#8a7f98", runway: "#7f8d99", apron: "#343c44",
    label: "#eef1ee", labelMinor: "#a9b2b1", labelWater: "#7fb7d3", halo: "#14181a",
    buildingLow: "#33383b", buildingMid: "#40464a", buildingHigh: "#545b60",
  }),
});

/** A pink or green lake reads as land: water keeps the theme's side of blue, from teal to plain blue but never lilac. */
const WATER_HUE = 4.35, WATER_HUE_LOW = 0.72, WATER_HUE_HIGH = 0.28;
function waterHueFrom(hue) {
  const turn = Math.PI * 2, away = ((hue - WATER_HUE + turn * 1.5) % turn) - Math.PI;
  return WATER_HUE + clamp(away, -WATER_HUE_LOW, WATER_HUE_HIGH);
}

function paletteCartography(palette, dark) {
  const [, midChroma, groundHue] = channelsToOklch(palette.mid);
  const [, roadChroma, roadHue] = channelsToOklch(palette.secondary);
  const waterHue = waterHueFrom(roadHue);
  const tint = Math.min(midChroma, 0.016), ink = Math.min(roadChroma, 0.075);
  const neutral = (L, amount = 1) => css(oklchToChannels(L, tint * amount, groundHue));
  const tinted = (L, amount = 1) => css(oklchToChannels(L, ink * amount, roadHue));
  const water = (L, amount = 1) => css(oklchToChannels(L, clamp(ink, 0.05, 0.075) * amount, waterHue));
  // Vegetation keeps a trace of green in every palette: it is read as land cover, not as a theme colour.
  const green = (L, C) => css(oklchToChannels(L, C, 2.6));
  return dark ? {
    ground: neutral(0.215), built: neutral(0.268), industry: neutral(0.275), campus: neutral(0.285), hospital: neutral(0.285), cemetery: green(0.258, 0.016),
    farmland: neutral(0.228), grass: green(0.25, 0.02), wood: green(0.262, 0.03), wetland: green(0.25, 0.014), sand: neutral(0.285), rock: neutral(0.265), ice: neutral(0.34),
    water: water(0.325), waterway: water(0.4),
    motorway: tinted(0.8, 0.8), trunk: tinted(0.68, 0.72), primary: tinted(0.565, 0.6), street: neutral(0.5), minor: neutral(0.385), path: neutral(0.31),
    casing: neutral(0.165), casingMinor: neutral(0.18), rail: neutral(0.385), border: neutral(0.58), runway: neutral(0.66), apron: neutral(0.33),
    label: neutral(0.945, 0.6), labelMinor: neutral(0.735, 0.8), labelWater: water(0.74), halo: neutral(0.165),
    buildingLow: neutral(0.32), buildingMid: neutral(0.385), buildingHigh: tinted(0.5, 0.6),
  } : {
    ground: neutral(0.958, 0.5), built: neutral(0.908, 0.6), industry: neutral(0.9, 0.7), campus: neutral(0.89, 0.8), hospital: neutral(0.89, 0.8), cemetery: green(0.902, 0.022),
    farmland: neutral(0.943, 0.6), grass: green(0.915, 0.028), wood: green(0.868, 0.042), wetland: green(0.9, 0.018), sand: neutral(0.925), rock: neutral(0.9), ice: neutral(0.98, 0.4),
    water: water(0.81), waterway: water(0.75),
    motorway: tinted(0.56, 1.35), trunk: tinted(0.65, 1.15), primary: tinted(0.755, 0.8), street: neutral(0.995, 0.2), minor: neutral(0.995, 0.2), path: neutral(0.83),
    casing: tinted(0.42, 1.1), casingMinor: neutral(0.8), rail: neutral(0.72), border: neutral(0.52), runway: neutral(0.62), apron: neutral(0.85),
    label: neutral(0.255), labelMinor: neutral(0.46), labelWater: water(0.47, 1.2), halo: neutral(0.978, 0.4),
    buildingLow: neutral(0.86), buildingMid: neutral(0.81), buildingHigh: tinted(0.74, 0.6),
  };
}

/** The accent, moved in lightness only until it separates from this ground: a pearl car must not vanish on paper. */
function movingInk(accent, dark) {
  const [L, C, hue] = channelsToOklch(accent);
  return css(oklchToChannels(dark ? Math.max(L, 0.66) : Math.min(L, 0.565), C, hue));
}

/** Every colour of one map: `natural` cartography or the product palette, by day or by night. */
export function atlasCartography(palette, natural, scheme) {
  const dark = atlasMapScheme(natural, scheme) === "dark";
  return {
    ...(natural ? NATURAL[dark ? "dark" : "light"] : paletteCartography(palette, dark)),
    dark, moving: movingInk(palette.accent, dark), movingRim: dark ? "#0c1012" : "#ffffff",
  };
}

const byClass = (values, fallback) => ["match", ["coalesce", ["get", "class"], ""],
  ...Object.entries(values).flatMap(([name, value]) => [name.includes("|") ? name.split("|") : name, value]), fallback];

export const atlasLandcoverColor = c => byClass({
  wood: c.wood, grass: c.grass, farmland: c.farmland, wetland: c.wetland, sand: c.sand, rock: c.rock, ice: c.ice,
}, c.ground);
export const atlasLanduseColor = c => byClass({
  "industrial|railway|garages|quarry|military": c.industry, "school|university|college|kindergarten|library": c.campus,
  hospital: c.hospital, "cemetery|park|zoo|theme_park": c.cemetery, "pitch|playground|stadium|track": c.grass,
}, c.built);
export const atlasRoadColor = c => byClass({
  motorway: c.motorway, trunk: c.trunk, primary: c.primary, "secondary|tertiary": c.street, "path|track": c.path, rail: c.rail,
}, c.minor);
export const atlasRoadCasingColor = c => byClass({ "motorway|trunk|primary": c.casing }, c.casingMinor);
export const atlasBuildingColor = c => ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 5],
  0, c.buildingLow, 40, c.buildingMid, 160, c.buildingHigh];

// Road widths in CSS pixels at each zoom: motorway, trunk, primary, secondary, tertiary, the rest; then the casing.
const ROAD_WIDTHS = [
  [8, [1.5, 1, 0.6, 0.3, 0.2, 0], 0.5],
  [10, [2, 1.6, 1.1, 0.6, 0.45, 0.3], 0.9],
  [12, [3.1, 2.7, 2.1, 1.4, 1, 0.5], 1.2],
  [13.4, [4.8, 4.2, 3.5, 2.7, 2.1, 1.1], 1.5],
  [16, [13, 12, 11, 9.5, 8, 5.5], 2.2],
  [19, [44, 42, 38, 34, 30, 22], 3],
];
export function atlasRoadWidth(casing = false) {
  return ["interpolate", ["exponential", 1.5], ["zoom"], ...ROAD_WIDTHS.flatMap(([zoom, [motorway, trunk, primary, secondary, tertiary, rest], edge]) => {
    const extra = casing ? edge : 0;
    // Slip roads are drawn at half weight so an interchange keeps its main line. Local streets get an edge only close up.
    return [zoom, ["*", ["case", ["==", ["get", "ramp"], 1], 0.55, 1], byClass({
      motorway: motorway + extra, trunk: trunk + extra, primary: primary + extra, secondary: secondary + extra, tertiary: tertiary + extra,
      "path|track": rest * 0.3, rail: zoom < 11 ? 0 : 0.35 + rest * 0.3,
    }, rest + (zoom > 13 ? extra : 0))]];
  })];
}
const ROAD_ORDER = byClass({ motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, "path|track|rail": 0 }, 1);
const MAIN_ROADS = ["motorway", "trunk", "primary", "secondary", "tertiary"];
const LOCAL_ROADS = [...MAIN_ROADS, "minor", "busway"];
const roadsByZoom = (...steps) => ["all", ["==", ["geometry-type"], "LineString"], ["!", ["has", "service"]],
  ["step", ["zoom"], ...steps.map(step => Array.isArray(step) ? ["in", ["get", "class"], ["literal", step]] : step)]];
const NAME = ["coalesce", ["get", "name:it"], ["get", "name"]];
const vector = (id, type, layer, extra) => ({ id, type, source: "openfreemap", "source-layer": layer, ...extra });

/** Ground to roads, in drawing order. Fills are opaque and skip MapLibre's second, outlined pass. */
export function atlasGroundLayers(c) {
  return [
    { id: "atlas-background", type: "background", paint: { "background-color": c.ground } },
    vector("atlas-landuse", "fill", "landuse", {
      // Administrative quarters and suburbs are areas with a name, not ground: drawn, they overlap in random patches.
      filter: ["!", ["in", ["get", "class"], ["literal", ["quarter", "suburb", "neighbourhood"]]]],
      paint: { "fill-color": atlasLanduseColor(c), "fill-opacity": 1, "fill-antialias": false },
    }),
    vector("atlas-landcover", "fill", "landcover", {
      paint: { "fill-color": atlasLandcoverColor(c), "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.45, 11, 1], "fill-antialias": false },
    }),
    vector("atlas-waterways", "line", "waterway", {
      minzoom: 9, filter: ["in", ["get", "class"], ["literal", ["river", "canal"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.waterway, "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 9, 0.5, 13, 1.4, 17, 5] },
    }),
    vector("atlas-water", "fill", "water", { paint: { "fill-color": c.water, "fill-opacity": 0.92 } }),
    vector("atlas-borders", "line", "boundary", {
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1]],
      layout: { "line-join": "round" },
      paint: { "line-color": c.border, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 12, 1.6], "line-opacity": 0.75 },
    }),
    // Edges belong to the roads that carry traffic; from afar a street with an edge is only drawn twice.
    vector("atlas-roads-underlay", "line", "transportation", {
      filter: roadsByZoom(MAIN_ROADS, 13, LOCAL_ROADS, 14, [...LOCAL_ROADS, "service"]), layout: { "line-sort-key": ROAD_ORDER },
      paint: { "line-color": atlasRoadCasingColor(c), "line-width": atlasRoadWidth(true), "line-opacity": 1 },
    }),
    vector("atlas-roads", "line", "transportation", {
      filter: roadsByZoom([...LOCAL_ROADS, "rail"], 13, [...LOCAL_ROADS, "rail", "service"], 14, [...LOCAL_ROADS, "rail", "service", "path", "track"]),
      layout: { "line-cap": "round", "line-sort-key": ROAD_ORDER },
      paint: { "line-color": atlasRoadColor(c), "line-width": atlasRoadWidth(), "line-opacity": 1 },
    }),
  ];
}

const PLACE_RANK = ["+", byClass({ city: 0, town: 100, village: 200, suburb: 300 }, 400), ["coalesce", ["get", "rank"], 50]];

/** Names in three voices: towns, everything smaller, and water in its own ink. */
export function atlasLabelLayers(c) {
  const halo = { "text-halo-color": c.halo, "text-halo-width": 1.6, "text-halo-blur": 0.4 };
  const size = (city, town, rest) => byClass({ "city|country": city, town }, rest);
  const only = (...classes) => ["in", ["get", "class"], ["literal", ["country", "city", ...classes]]];
  return [
    vector("atlas-water-names", "symbol", "water_name", {
      minzoom: 8, filter: ["==", ["geometry-type"], "LineString"],
      layout: { "symbol-placement": "line-center", "text-field": NAME, "text-font": ["Noto Sans Regular"],
        "text-size": 14, "text-letter-spacing": 0.12, "text-max-width": 7, "text-padding": 12 },
      paint: { "text-color": c.labelWater, ...halo },
    }),
    vector("atlas-place-labels", "symbol", "place", {
      filter: ["step", ["zoom"], only(), 8, only("town"), 10, only("town", "village"), 11, only("town", "village", "suburb"),
        12, only("town", "village", "suburb", "hamlet", "quarter"), 14, only("town", "village", "suburb", "hamlet", "quarter", "neighbourhood", "isolated_dwelling")],
      layout: {
        "text-field": NAME, "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 5, size(15, 14, 14), 10, size(20, 15, 14), 13.4, size(26, 18, 15), 16, size(28, 20, 16)],
        "text-max-width": 8, "text-padding": 9, "symbol-sort-key": PLACE_RANK,
      },
      paint: { "text-color": byClass({ "city|country|town": c.label }, c.labelMinor), ...halo, "text-opacity": 1 },
    }),
  ];
}

/** Moves a map colour towards another one; an opaque blend never shows its overlaps, as a see-through line does. */
export function blendMapColor(from, to, amount) {
  const read = value => value.startsWith("#") ? [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16)) : value.match(/\d+/g).slice(0, 3).map(Number);
  const [a, b] = [read(from), read(to)];
  return `rgb(${a.map((value, i) => Math.round(value + (b[i] - value) * amount)).join(" ")})`;
}
