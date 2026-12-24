/**
 * What the public GRADIENT adds between the registered studies and the pinned
 * renderer: which colours the shader receives, how far Silk may unfold, and how
 * quickly each value follows the road and the music. The studies themselves and
 * the LAB keep their registered numbers.
 */
const clamp = (value, minimum = 0, maximum = 1) => Math.min(maximum, Math.max(minimum, value));

export function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255];
}

/** Which palette colour lies in the hollows, which on the crests, and which tints one side. */
export function gradientStops(studyId, colors) {
  const [first, second, third] = [colors.color1, colors.color2, colors.color3].map(hexToRgb);
  if (studyId === "acid-orchard") return { hollow: first, crest: second, tint: third };
  if (studyId === "chromatic-silk") {
    return { hollow: first, crest: second, tint: second.map((value, index) => value + (third[index] - value) * 0.35) };
  }
  return { hollow: first, crest: third, tint: second };
}

/** Height at which a fold reaches its full theme colour, for one unit of plane strength. */
const FOLD_HEIGHT = Object.freeze({ waterPlane: 0.3, plane: 0.21 });
/** The slope between the two colours sinks into shade, which is what gives the folds their depth. */
const SLOPE_SHADE = 0.7;
/** Difference in light every pair of theme colours must show between hollow and crest. */
const LEAST_RELIEF = 0.62;
/** Mean colour the upstream cosmic shader adds on top of the three it is given. */
const COSMIC_CAST = [0.2, 0.19, 0.13];

const luminance = (color) => color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722;

/**
 * The plane shader reads colour as `mix(mix(c1, c2, x), c3, z)` with the fold
 * height as an unclamped `z`, so plain palette colours are pushed far outside the
 * screen's range and clip to raw primaries. These three carry the same palette
 * scaled to the height the fold really reaches: hollows land on one theme colour,
 * crests on the other. Two colours of similar light (Pearl, Graphite, Mint) also
 * get the missing relief, so the fold reads by its shape and not by hue alone.
 */
export function gradientShaderColors(study, stops, strength, exposure = 1) {
  const { hollow, crest, tint } = stops;
  if (study.type === "sphere") {
    const lift = (color) => color.map((value, index) => value * exposure - COSMIC_CAST[index] * Math.min(1, exposure));
    return [lift(hollow), lift(crest), lift(tint)];
  }
  const reach = Math.max(0.6, strength * FOLD_HEIGHT[study.type]);
  const middle = hollow.map((value, index) => (value + crest[index]) / 2 * SLOPE_SHADE);
  const contrast = luminance(crest) - luminance(hollow);
  const relief = Math.sign(contrast || 1) * Math.max(0, LEAST_RELIEF - Math.abs(contrast));
  const brightest = Math.max(0.01, ...middle);
  const side = tint.map((value, index) => (value - middle[index]) * 0.55 / (1 + reach));
  return [
    middle.map((value, index) => value - side[index]),
    middle.map((value, index) => value + side[index]),
    middle.map((value, index) => value + (crest[index] - hollow[index] + relief * (0.4 + 0.6 * value / brightest)) / (2 * reach)),
  ];
}

/** Light the cosmic shader so its resting frame sits just below the screen's white. */
export function gradientExposure(study, restingBrightness) {
  return study.type === "sphere" ? 0.9 / (0.2 + restingBrightness * 0.8) : 1;
}

/**
 * Silk is a unit sphere: a displacement beyond its own radius turns the fold into
 * spikes. The road, the beat and the brake still open it, along a curve that
 * levels off while the form is legible. The planes keep the registered response.
 */
export function gradientFold(study, response) {
  if (study.type !== "sphere") return { strength: response.uStrength, density: response.uDensity };
  const level = (value, room) => room * (1 - Math.exp(-Math.max(0, value) / (room * 2.4)));
  return {
    strength: study.uStrength + level(response.uStrength - study.uStrength, 1.1),
    density: study.uDensity + level(response.uDensity - study.uDensity, 0.3),
  };
}

const ATTACK_SECONDS = 0.05;
const RELEASE_SECONDS = 0.24;
const TRAVEL_SECONDS = 0.16;

/** An onset opens the fold at once and lets it settle; travel changes without a step. */
export function advanceGradientMotion(previous, target, seconds) {
  if (!previous) return { ...target, turnVelocity: 0 };
  const dt = clamp(seconds, 0, 0.1);
  const follow = (key, time) => previous[key] + (target[key] - previous[key]) * (1 - Math.exp(-dt / time));
  const pulse = (key) => follow(key, target[key] > previous[key] ? ATTACK_SECONDS : RELEASE_SECONDS);
  // Closed-form critically damped spring: the whole field turns, so a 20 Hz speed sample must not show.
  const omega = 7;
  const offset = previous.rotationZ - target.rotationZ;
  const drive = (previous.turnVelocity ?? 0) + omega * offset;
  const decay = Math.exp(-omega * dt);
  return {
    uSpeed: follow("uSpeed", TRAVEL_SECONDS),
    uFrequency: follow("uFrequency", TRAVEL_SECONDS),
    uStrength: pulse("uStrength"),
    uDensity: pulse("uDensity"),
    brightness: pulse("brightness"),
    rotationZ: target.rotationZ + (offset + drive * dt) * decay,
    turnVelocity: ((previous.turnVelocity ?? 0) - omega * drive * dt) * decay,
  };
}

/**
 * The upstream icosahedron repeats every corner for each of its six triangles.
 * Share them: same triangles, same positions, a sixth of the vertex work. Returns
 * null when the layout is not the expected one, and the geometry stays as it is.
 */
export function sharedIcosahedron(positions, normals, uvs) {
  const triangles = positions.length / 9;
  const columns = Math.round(Math.sqrt(triangles / 20));
  if (columns < 2 || triangles !== 20 * columns * columns) return null;
  const perFace = (columns + 1) * (columns + 2) / 2;
  const index = new Uint32Array(triangles * 3);
  const position = new Float32Array(perFace * 60);
  const normal = new Float32Array(perFace * 60);
  const uv = new Float32Array(perFace * 40);
  const seen = new Uint8Array(perFace * 20);
  // Row i of a face holds columns - i + 1 corners.
  const slot = (row, step) => row * (columns + 1) - row * (row - 1) / 2 + step;
  let source = 0;
  for (let face = 0; face < 20; face += 1) {
    const place = (row, step) => {
      const target = face * perFace + slot(row, step);
      const from = source * 3;
      if (!seen[target]) {
        seen[target] = 1;
        for (let axis = 0; axis < 3; axis += 1) {
          position[target * 3 + axis] = positions[from + axis];
          normal[target * 3 + axis] = normals[from + axis];
        }
        uv[target * 2] = uvs[source * 2];
        uv[target * 2 + 1] = uvs[source * 2 + 1];
      } else if (Math.abs(position[target * 3] - positions[from]) + Math.abs(position[target * 3 + 1] - positions[from + 1])
        + Math.abs(position[target * 3 + 2] - positions[from + 2]) > 1e-5) return false;
      index[source] = target;
      source += 1;
      return true;
    };
    for (let row = 0; row < columns; row += 1) {
      for (let half = 0; half < 2 * (columns - row) - 1; half += 1) {
        const step = half >> 1;
        const fits = half % 2 === 0
          ? place(row, step + 1) && place(row + 1, step) && place(row, step)
          : place(row, step + 1) && place(row + 1, step + 1) && place(row + 1, step);
        if (!fits) return null;
      }
    }
  }
  return { index, position, normal, uv };
}
