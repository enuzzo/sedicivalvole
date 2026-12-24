// MERIDIAN 03 — WebGL2 corridor renderer.
//
// Independently authored for sedicivalvole. No Three.js, no post-processing
// pipeline, and no code, geometry, palette, or scene content from either the
// Codrops/Tympanus Infinite Lights runtime or the existing Aperture renderer.
//
// What the upstream study contributed is grammar, recorded in meridian-model.js:
// a monotonic time rate instead of a position, one depth-parameterized
// displacement function shared by every element, a camera aimed along that
// field's local slope, several mutually incoherent scroll rates layered for
// parallax, and a widening projection carrying acceleration.
//
// The corridor contents are original: longitudinal meridian rails, abstract
// folded light galleries, low shoulder planes, and travelling light. Glow is
// produced analytically inside each primitive rather than by a bloom pass, which
// keeps the frame cost predictable on the target vehicle.

import {
  advanceMeridianVisualResponse,
  advanceTimeOffset,
  distortionAt,
  lookAtFromDistortion,
  MERIDIAN_ROAD_RATE,
  MERIDIAN_TRAVEL_LENGTH,
  meridianDistortionGlsl,
  speedToDistortionField,
  speedToLayerDensity,
  speedToPeripheralDeformation,
  speedToProjection,
  speedToTimeRate,
} from "./meridian-model.js";
import { visualCurveTarget, advanceCurveSpring } from "../../motion/aperture-curve.js";
import { advanceApertureRings } from "../../aperture-model.js";

// Elements wrap past the camera rather than at it, so nothing pops out of
// existence in front of the viewer.
const CORRIDOR_OVERSHOOT = 40;
const CORRIDOR_SPAN = MERIDIAN_TRAVEL_LENGTH + CORRIDOR_OVERSHOOT;
const RAIL_START_Z = 6;
const RAIL_SEGMENTS = 96;
// Painted lines on the road: a dashed centre, two solid edges, then colour.
const RAIL_LANES = [-14.2, -10.2, -6.1, 0, 6.1, 10.2, 14.2];
const RAIL_CENTRE_INDEX = (RAIL_LANES.length - 1) / 2;
const MARKER_COUNT = 32;
const MARKER_LANES = [-16.5, -12.5, 12.5, 16.5];
const MARKER_SCROLL_MIN = 44;
const MARKER_SCROLL_MAX = 82;
const ARCHITECTURE_PAIR_COUNT = 12;

// What a box is made of. Portals carry a light strip along their inner edge.
const MATERIAL_BLADE = 0;
const MATERIAL_WALL = 1;
const MATERIAL_SOFFIT = 2;
const MATERIAL_PORTAL = 3;
const MATERIAL_INNER_PORTAL = 4;
const MATERIAL_BAND = 5;
const MATERIAL_SECOND_BAND = 6;

/** Deterministic generator so every session, capture, and QA pass matches. */
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (random, minimum, maximum) => minimum + random() * (maximum - minimum);

function perspective(fovDegrees, aspect, near, far) {
  const f = 1 / Math.tan((fovDegrees * Math.PI) / 360);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, near * far * range * 2, 0,
  ]);
}

function lookAt(eye, target, up) {
  const zx = eye[0] - target[0];
  const zy = eye[1] - target[1];
  const zz = eye[2] - target[2];
  let length = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / length, zy / length, zz / length];

  let x = [
    up[1] * z[2] - up[2] * z[1],
    up[2] * z[0] - up[0] * z[2],
    up[0] * z[1] - up[1] * z[0],
  ];
  length = Math.hypot(x[0], x[1], x[2]) || 1;
  x = [x[0] / length, x[1] / length, x[2] / length];

  const y = [
    z[1] * x[2] - z[2] * x[1],
    z[2] * x[0] - z[0] * x[2],
    z[0] * x[1] - z[1] * x[0],
  ];

  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
    -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
    -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]),
    1,
  ]);
}

/** Column-major projection of a world point to 0–1 screen coordinates, clamped. */
function projectToUv(matrix, [x, y, z]) {
  const clipX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  const clipY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  const clipW = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (!(clipW > 1e-4)) return [0.5, 0.42];
  return [
    Math.min(0.92, Math.max(0.08, clipX / clipW * 0.5 + 0.5)),
    Math.min(0.8, Math.max(0.2, clipY / clipW * 0.5 + 0.5)),
  ];
}

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

const SHARED_HEADER = `#version 300 es
  precision highp float;
  uniform mat4 u_viewProjection;
  uniform float u_travelLength;
  uniform float u_overshoot;
  uniform float u_depthCompression;
  uniform float u_peripheralStretch;
  uniform float u_peripheralParallax;
  uniform float u_submerge;
  uniform float u_swell;
  uniform float u_travel;      // road covered, wrapped to one corridor
  uniform float u_pixelScale;  // world size of one pixel, per unit of depth
${meridianDistortionGlsl()}

  // The world size of one pixel at a point: thin things never fall below it,
  // they dim instead, so a distant line fades rather than sparkling.
  float pixelAt(vec3 world) {
    return (u_viewProjection * vec4(world, 1.0)).w * u_pixelScale;
  }

  vec3 applySpeedLens(vec3 world, float progress) {
    float edge = smoothstep(5.0, 17.0, abs(world.x));
    float nearWeight = 1.0 - smoothstep(0.1, 0.92, progress);
    world.x *= mix(1.0, u_peripheralStretch, edge * nearWeight);
    world.x += sign(world.x) * u_peripheralParallax * edge * nearWeight * 2.4;
    world.z *= u_depthCompression;
    // UNDERWATER: everything solid sways as if seen through moving water. The
    // road plane stays put, so the axis of travel is never in doubt.
    float height = abs(world.y);
    world.x += u_submerge * sin(world.y * 0.42 + progress * 26.0 + u_swell) * min(1.0, height * 0.3) * 1.15;
    world.y += u_submerge * sin(world.x * 0.24 - u_swell * 0.8 + progress * 18.0) * min(1.0, height * 0.2) * 0.6;
    return world;
  }
`;

const RAIL_VERTEX = `${SHARED_HEADER}
  in vec3 a_position;
  in float a_laneX;
  in float a_laneTone;
  in float a_laneWeight;

  uniform float u_eyeHeight;

  out float v_across;
  out float v_road;
  out float v_progress;
  out float v_weight;
  out float v_dim;
  flat out float v_tone;

  void main() {
    float progress = clamp(-a_position.z / u_travelLength, 0.0, 1.0);
    vec3 world = vec3(a_laneX, a_position.y, a_position.z);
    world.xy += getDistortion(progress);
    world = applySpeedLens(world, progress);
    // Two pixels of ribbon hold one soft pixel of line at any distance.
    // The outer lines run almost flat across the picture, so the same ribbon
    // covers fewer pixels there: measure across the line, not along the road.
    float above = max(0.5, u_eyeHeight - world.y);
    float pixel = max(0.0, pixelAt(world)) * length(vec2(world.x, above)) / above;
    float drawn = max(a_laneWeight, pixel * 1.1);
    float side = sign(a_position.x);
    world.x += side * (0.5 * drawn + pixel);
    gl_Position = u_viewProjection * vec4(world, 1.0);
    v_across = side * (0.5 * drawn + pixel) / max(pixel, 0.0001);
    v_weight = drawn / max(pixel, 0.0001);
    v_dim = a_laneWeight / drawn;
    v_road = a_position.z - u_travel;
    v_progress = progress;
    v_tone = a_laneTone;
  }
`;

const RAIL_FRAGMENT = `#version 300 es
  precision highp float;

  uniform vec3 u_mid;
  uniform vec3 u_light;
  uniform vec3 u_accent;
  uniform vec3 u_secondary;
  uniform float u_railGlow;
  uniform float u_fogDensity;
  uniform float u_dash;

  in float v_across;
  in float v_road;
  in float v_progress;
  in float v_weight;
  in float v_dim;
  flat in float v_tone;
  out vec4 outColor;

  void main() {
    float line = clamp(0.5 * v_weight + 0.5 - abs(v_across), 0.0, 1.0);
    // The centre line is painted in dashes, two to a portal, on the road itself:
    // it runs exactly as fast as the architecture. Far dashes average out.
    if (v_tone < 0.5) {
      float phase = fract(v_road / u_dash);
      float reach = max(0.5 * fwidth(v_road / u_dash), 0.0005);
      float edge = abs(phase - 0.5);
      line *= clamp((min(edge + reach, 0.21) - (edge - reach)) / (2.0 * reach), 0.0, 1.0);
    }
    float fog = exp(-v_progress * u_fogDensity) * (1.0 - smoothstep(0.38, 0.82, v_progress));
    vec3 tint = v_tone > 2.5 ? u_secondary : (v_tone > 1.5 ? u_accent : u_light);
    float strength = v_tone > 1.5 ? 0.85 : (v_tone > 0.5 ? 0.62 : 0.85);
    // Paint under the bonnet is out of the light; it warms up toward the sun.
    strength *= 0.45 + 0.55 * smoothstep(0.0, 0.12, v_progress);
    outColor = vec4(tint, line * strength * (0.35 + 0.65 * v_dim) * u_railGlow * fog);
  }
`;

const MARK_VERTEX = `${SHARED_HEADER}
  in vec2 a_corner;
  in vec3 a_offset;
  in vec3 a_size;
  in vec2 a_meta;     // scroll speed, visibility key
  in vec3 a_color;

  // u_time is declared by the shared displacement chunk in SHARED_HEADER.
  uniform float u_markerFraction;
  uniform float u_markerStretch;
  uniform float u_windCurve;

  out vec2 v_corner;
  out float v_progress;
  out float v_alpha;
  out vec3 v_color;

  void main() {
    // Markers arrive as a smooth threshold sweep rather than a pop, so the
    // corridor gains detail as one continuous world.
    float alpha = smoothstep(a_meta.y, a_meta.y + 0.16, u_markerFraction);

    // Everything approaches on one wrapped corridor. Nothing is ever created or
    // destroyed, so no speed change can restart the world.
    float travelled = mod(a_offset.z + u_time * a_meta.x, u_travelLength + u_overshoot);
    vec3 world = vec3(a_offset.xy, -u_travelLength + travelled - a_corner.x * a_size.z * u_markerStretch);
    float bendPhase = a_meta.y * 19.0;
    world.x += sin(a_corner.x * 3.14159265 + bendPhase) * u_windCurve * 2.2;
    world.y += (1.0 - cos(a_corner.x * 3.14159265)) * u_windCurve * 0.7;

    float progress = clamp(-world.z / u_travelLength, 0.0, 1.0);
    world.xy += getDistortion(progress);
    world = applySpeedLens(world, progress);
    float drawn = max(a_size.y, max(0.0, pixelAt(world)) * 2.2);
    world.y += (a_corner.y - 0.5) * drawn;

    gl_Position = u_viewProjection * vec4(world, 1.0);
    v_corner = a_corner;
    v_progress = progress;
    v_alpha = alpha * a_size.y / drawn;
    v_color = a_color;
  }
`;

const MARK_FRAGMENT = `#version 300 es
  precision highp float;

  uniform float u_fogDensity;

  in vec2 v_corner;
  in float v_progress;
  in float v_alpha;
  in vec3 v_color;
  out vec4 outColor;

  void main() {
    // Travelling marker: bright head, decaying tail, soft vertical falloff.
    float thickness = 1.0 - abs(v_corner.y * 2.0 - 1.0);
    float tail = 1.0 - v_corner.x;
    float head = smoothstep(0.0, 0.03, v_corner.x);
    float fog = exp(-v_progress * u_fogDensity) * (1.0 - smoothstep(0.38, 0.82, v_progress));
    // Elements passing the camera leave through a fade rather than sweeping
    // across the whole frame as a slash.
    float nearFade = smoothstep(0.0, 0.075, v_progress);
    outColor = vec4(v_color, thickness * thickness * tail * tail * head * v_alpha * fog * nearFade);
  }
`;

const ARCHITECTURE_VERTEX = `${SHARED_HEADER}
  in vec3 a_position;
  in vec3 a_normal;
  in vec3 a_offset;
  in vec3 a_scale;
  in vec2 a_meta; // material, visibility key
  in vec2 a_rotation; // yaw, roll
  in vec2 a_shear; // x and z shear per unit height

  uniform float u_architectureFraction;
  uniform float u_mirror;
  uniform vec2 u_rings[3];

  out float v_wave;
  out float v_height;
  out vec3 v_normal;
  out vec3 v_local;
  out float v_progress;
  out float v_alpha;
  flat out vec3 v_half;
  flat out float v_side;
  flat out int v_material;

  void main() {
    float travelled = mod(a_offset.z + u_travel, u_travelLength + u_overshoot);
    int material = int(a_meta.x + 0.5);
    vec3 scale = a_scale;
    float present = smoothstep(a_meta.y, a_meta.y + 0.18, u_architectureFraction);
    float dim = 1.0;
    if (material >= ${MATERIAL_BAND}) {
      // A band is a line of light: it keeps two pixels and dims with distance.
      float pixel = max(0.0, u_travelLength - travelled) * u_depthCompression * u_pixelScale;
      float drawn = max(scale.y, pixel * 2.0);
      dim = scale.y / drawn;
      scale.xy = vec2(max(scale.x, drawn), drawn);
    }
    vec3 sheared = a_position;
    sheared.x += sheared.y * a_shear.x;
    sheared.z += sheared.y * a_shear.y;
    vec3 local = sheared * scale;
    float cy = cos(a_rotation.x);
    float sy = sin(a_rotation.x);
    local.xz = mat2(cy, -sy, sy, cy) * local.xz;
    float cr = cos(a_rotation.y);
    float sr = sin(a_rotation.y);
    local.xy = mat2(cr, -sr, sr, cr) * local.xy;
    vec3 world = local + vec3(a_offset.x, a_offset.y, -u_travelLength + travelled);
    float progress = clamp(-world.z / u_travelLength, 0.0, 1.0);
    // The same instances, turned over the road surface, are its reflection.
    // What speed adds rises out of the ground, solid from the first moment:
    // nothing is ever half transparent.
    if (material < ${MATERIAL_BAND}) world.y *= present;
    v_height = world.y;
    world.y *= 1.0 - 2.0 * u_mirror;
    world.xy += getDistortion(progress);
    world = applySpeedLens(world, progress);
    // Each musical onset lights the corridor from the far end to the viewer.
    v_wave = 0.0;
    for (int ring = 0; ring < 3; ring += 1) {
      float behind = progress - u_rings[ring].x;
      v_wave += (behind < 0.0 ? exp(behind * 60.0) : exp(-behind * 15.0)) * u_rings[ring].y;
    }

    gl_Position = u_viewProjection * vec4(world, 1.0);
    vec3 normal = a_normal;
    normal.xz = mat2(cy, -sy, sy, cy) * normal.xz;
    normal.xy = mat2(cr, -sr, sr, cr) * normal.xy;
    v_normal = normal;
    v_local = a_position * scale;
    v_half = scale * 0.5;
    v_side = sign(a_offset.x);
    v_progress = progress;
    v_alpha = present * dim;
    v_material = material;
  }
`;

const ARCHITECTURE_FRAGMENT = `#version 300 es
  precision highp float;

  uniform vec3 u_base;
  uniform vec3 u_mid;
  uniform vec3 u_light;
  uniform vec3 u_accent;
  uniform vec3 u_secondary;
  uniform float u_fogDensity;
  uniform float u_volumeGlow;
  uniform vec3 u_fogColor;
  uniform float u_mirror;
  uniform float u_submerge;
  uniform float u_swell;
  uniform float u_bass;
  uniform float u_presence;

  in float v_wave;
  in float v_height;
  in vec3 v_normal;
  in vec3 v_local;
  in float v_progress;
  in float v_alpha;
  flat in vec3 v_half;
  flat in float v_side;
  flat in int v_material;
  out vec4 outColor;

  // The exact share of one pixel covered by a strip between two distances.
  float strip(float at, float from, float to) {
    float reach = max(0.5 * fwidth(at), 0.0001);
    return clamp((min(at + reach, to) - max(at - reach, from)) / (2.0 * reach), 0.0, 1.0);
  }

  void main() {
    vec3 normal = normalize(v_normal);
    vec3 warm = mix(u_accent, u_light, 0.30);
    // The sun stands behind everything: what faces the viewer is in shadow, what
    // faces the road is grazed by it, and the road returns a little from below.
    float grazed = clamp(-normal.z, 0.0, 1.0) + 0.62 * clamp(-normal.x * v_side, 0.0, 1.0)
      + 0.34 * clamp(-normal.y, 0.0, 1.0);
    float front = clamp(normal.z, 0.0, 1.0);
    float bounce = exp(-max(0.0, v_height) * 0.32);
    vec3 shade = u_base * 0.8 + u_mid * 0.06 + u_secondary * (0.035 + 0.05 * clamp(normal.y, 0.0, 1.0));
    vec3 body = shade + warm * (bounce * 0.10 * front);
    float answer = v_wave * 1.9 + u_bass * 0.35;
    float rest = 1.0 - u_presence * 0.34;
    vec3 emitted = vec3(0.0);

    if (v_material == ${MATERIAL_PORTAL} || v_material == ${MATERIAL_INNER_PORTAL}) {
      // One continuous strip of light runs down the inner edge of the frame and
      // washes the reveal beside it. At the top of a post the distance turns
      // the corner with the frame, so the strip meets the lintel exactly.
      vec3 tone = v_material == ${MATERIAL_PORTAL} ? mix(u_accent, u_light, 0.55) : mix(u_secondary, u_light, 0.25);
      vec3 wash = v_material == ${MATERIAL_PORTAL} ? warm : mix(u_secondary, u_accent, 0.35);
      bool lintel = v_half.x > v_half.y;
      float inward = lintel ? v_local.y + v_half.y : max(v_side < 0.0 ? v_half.x - v_local.x : v_local.x + v_half.x, v_local.y - v_half.y + 2.0 * v_half.x);
      float power = (0.50 + 0.5 * u_volumeGlow) * rest + answer;
      float lit = strip(inward, 0.05, 0.18) * front;
      float spread = exp(-max(0.0, inward - 0.13) * 3.4) * front;
      float reveal = (1.0 - front) * grazed * (0.55 + 0.45 * smoothstep(-v_half.z, v_half.z, v_local.z));
      emitted = tone * lit * power * 1.25 + wash * (spread * 0.16 + reveal * 0.62) * power;
    } else if (v_material >= ${MATERIAL_BAND}) {
      vec3 tone = v_material == ${MATERIAL_BAND} ? mix(u_accent, u_light, 0.12) : mix(u_secondary, u_light, 0.12);
      emitted = tone * v_alpha * smoothstep(0.0, 5.0, v_half.z - abs(v_local.z)) * ((0.55 + 0.35 * u_volumeGlow) * rest + answer * 0.5);
    } else if (v_material == ${MATERIAL_WALL}) {
      // A dark kerb with one lit seam under its top edge.
      float fall = v_half.y - v_local.y;
      float inner = clamp(-normal.x * v_side, 0.0, 1.0);
      body += warm * grazed * 0.05;
      emitted = mix(u_secondary, u_accent, 0.25) * inner * (strip(fall, 0.10, 0.22) * 0.9 + exp(-max(0.0, fall - 0.2) * 2.6) * 0.12) * (rest + answer * 0.6);
    } else {
      // Blades and soffits are silhouettes with a rim where the sun reaches them.
      float inward = v_side < 0.0 ? v_half.x - v_local.x : v_local.x + v_half.x;
      float rim = v_material == ${MATERIAL_BLADE} ? strip(inward, 0.0, 0.07) * front : 0.0;
      emitted = warm * (grazed * 0.34 * (0.4 + 0.6 * bounce) + rim * 0.75) * (rest + answer * 0.35);
    }

    // Distance dissolves into the dusk horizon rather than into black.
    float fog = exp(-v_progress * u_fogDensity) * (1.0 - smoothstep(0.62, 1.0, v_progress));
    if (u_submerge > 0.002) {
      // Water keeps the shape and takes the light; what is left moves in nets.
      float ripple = abs(sin(v_local.y * 1.1 + 1.6 * sin(v_local.x * 0.9 + u_swell * 0.5)) + sin(v_height * 0.8 - u_swell * 0.6 + v_progress * 60.0));
      float net = exp(-ripple * 3.6) * (1.0 - v_progress);
      emitted = mix(emitted, emitted * 0.42 + mix(u_secondary, u_light, 0.35) * net * 0.26, u_submerge);
    }

    if (u_mirror > 0.5) {
      // Wet asphalt returns only light, softened with the height it fell from.
      float wet = exp(-max(0.0, v_height) * 0.22) * smoothstep(0.0, 0.10, v_progress);
      outColor = vec4(emitted * (0.34 * wet * fog), 1.0);
      return;
    }
    if (v_material >= ${MATERIAL_BAND}) {
      outColor = vec4(emitted * fog, 1.0);
      return;
    }
    vec3 colour = mix(u_fogColor * (1.0 - u_submerge * 0.45), body + emitted, fog);
    float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
    outColor = vec4(colour + (grain - 0.5) / 255.0, 1.0);
  }
`;

const BACKGROUND_VERTEX = `#version 300 es
  precision highp float;
  out vec2 v_uv;
  void main() {
    vec2 position = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    v_uv = position;
    gl_Position = vec4(position * 2.0 - 1.0, 1.0, 1.0);
  }
`;

const BACKGROUND_FRAGMENT = `#version 300 es
  precision highp float;
  uniform vec3 u_base;
  uniform vec3 u_mid;
  uniform vec3 u_light;
  uniform vec3 u_accent;
  uniform vec3 u_secondary;
  uniform float u_atmosphere;
  uniform float u_aspect;
  uniform float u_pixel;
  uniform float u_sunSize;
  uniform float u_submerge;
  uniform float u_swell;
  uniform float u_travel;
  uniform float u_bass;
  uniform vec2 u_bank;   // cosine and sine
  uniform vec2 u_vanish;
  in vec2 v_uv;
  out vec4 outColor;
  void main() {
    // The sky banks with the camera around the corridor's vanishing point. That
    // point, projected from the 3D scene, anchors the horizon: when the road
    // bends the sun and its reflection travel with it.
    vec2 at = vec2((v_uv.x - u_vanish.x) * u_aspect, v_uv.y - u_vanish.y);
    at = vec2(at.x * u_bank.x + at.y * u_bank.y, at.y * u_bank.x - at.x * u_bank.y);
    vec2 seen = at;
    if (u_submerge > 0.002) {
      // The sun seen from below the surface sways and breaks into slices.
      seen.x += u_submerge * (0.016 * sin(at.y * 46.0 - u_swell * 1.7) + 0.02 * sin(at.y * 17.0 + u_swell));
    }
    vec3 horizonTone = mix(u_mid, u_accent, 0.6);
    vec3 sunTone = mix(u_accent, u_light, 0.36);
    vec3 colour;
    if (at.y >= 0.0) {
      // Dusk: warm along the meridian, then the palette's second colour, deep
      // and quiet, and the base overhead.
      float rise = at.y / max(0.05, 1.0 - u_vanish.y);
      float warmth = 1.0 / (1.0 + 26.0 * rise * rise);
      // The two hues hand over through the dark, so they never mix into brown.
      vec3 zenith = u_base * 1.2 + u_secondary * 0.13 * smoothstep(0.12, 0.85, rise);
      colour = mix(zenith, horizonTone * (0.40 + u_atmosphere * 0.12), warmth * 0.86);
      vec2 fromSun = vec2(seen.x, at.y - 0.012);
      float spread = fromSun.x * fromSun.x * 0.42 + fromSun.y * fromSun.y;
      colour += sunTone * (0.30 / (1.0 + 90.0 * spread) + 0.17 / (1.0 + 9.0 * spread)) * (0.8 + u_atmosphere * 0.2 + u_bass * 0.22);
      // The disc sets behind the meridian: only its upper part shows, lightest
      // at the crown and deepening into the horizon.
      float height = clamp(at.y / u_sunSize, 0.0, 1.0);
      vec3 disc = mix(mix(u_accent, u_light, 0.16), mix(u_light, u_accent, 0.16), smoothstep(0.0, 0.85, height));
      colour = mix(colour, disc, clamp((u_sunSize - length(fromSun)) / u_pixel + 0.5, 0.0, 1.0));
    } else {
      // Wet road: it holds the horizon at a grazing angle and one long column of
      // sun, broken sideways by the ripples of the surface passing under it.
      float below = -at.y;
      float depth = 1.0 / (below + 0.012);
      colour = mix(u_base * 0.75, horizonTone * 0.30, 1.0 / (1.0 + 130.0 * below * below));
      // Toward the horizon one pixel spans more road than one ripple: there they
      // blend into an even sheen instead of sparkling.
      float broken = clamp(1.3 - depth * depth * u_pixel * 6.0, 0.0, 1.0);
      float ripple = sin(depth * 4.0 + u_travel * 0.9 + at.x * 6.0) + 0.7 * sin(depth * 9.3 + u_travel * 2.1 - at.x * 11.0);
      float width = u_sunSize * (0.62 + 0.20 * broken * ripple) + below * 0.10;
      float across = seen.x / width;
      float column = 1.0 / (1.0 + across * across * across * across * 1.6);
      colour += sunTone * column * (0.66 / (1.0 + 9.0 * below) + 0.07) * (0.88 + 0.12 * broken * ripple + u_bass * 0.2);
      if (u_submerge > 0.002) {
        // Slow nets of light on the bed of the road, in the road's perspective.
        vec2 net = vec2(at.x * depth * 2.6, depth * 1.5 + u_travel * 0.25);
        float web = abs(sin(net.x + 1.7 * sin(net.y + u_swell * 0.4)) + sin(net.y * 1.6 + 1.4 * sin(net.x * 0.8 - u_swell * 0.5)));
        colour += mix(u_mid, sunTone, 0.5) * exp(-web * 2.6) * 0.30 * smoothstep(0.03, 0.28, below) * u_submerge;
      }
    }
    // The meridian itself: one fine lit line with a restrained halo.
    float off = abs(at.y);
    colour += mix(u_light, u_accent, 0.35) * (0.8 * clamp(1.25 - off / u_pixel, 0.0, 1.0) + 0.13 / (1.0 + 5000.0 * off * off)) / (1.0 + at.x * at.x * 1.6);
    colour *= 1.0 - 0.5 * u_submerge * smoothstep(-0.25, 0.35, at.y);
    float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
    outColor = vec4(colour + (grain - 0.5) / 255.0, 1.0);
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`[meridian] shader compilation failed: ${log}`);
  }
  return shader;
}

function link(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`[meridian] program link failed: ${log}`);
  }
  return program;
}

function uniformsOf(gl, program, names) {
  const map = {};
  for (const name of names) map[name] = gl.getUniformLocation(program, name);
  return map;
}

function buildRailGeometry() {
  // Segments shorten toward the viewer, where a bend is seen at close range.
  const at = (index) => RAIL_START_Z - (index / RAIL_SEGMENTS) ** 1.5 * (MERIDIAN_TRAVEL_LENGTH + RAIL_START_Z);
  const positions = [];
  for (let segment = 0; segment < RAIL_SEGMENTS; segment += 1) {
    const near = at(segment);
    const far = at(segment + 1);
    for (const [x, z] of [[-1, near], [1, near], [1, far], [-1, near], [1, far], [-1, far]]) positions.push(x, 0, z);
  }
  return { positions: new Float32Array(positions), vertexCount: positions.length / 3 };
}

function buildMarkInstances(palette) {
  const random = createSeededRandom(0x5ed1c1a);
  const offsets = [];
  const sizes = [];
  const metas = [];
  const colors = [];
  for (let marker = 0; marker < MARKER_COUNT; marker += 1) {
    offsets.push(
      MARKER_LANES[marker % MARKER_LANES.length] + between(random, -0.6, 0.6),
      between(random, 0.35, 4.8),
      random() * CORRIDOR_SPAN,
    );
    sizes.push(0, between(random, 0.06, 0.15), between(random, 16, 42));
    metas.push(between(random, MARKER_SCROLL_MIN, MARKER_SCROLL_MAX), 0.05 + (marker / MARKER_COUNT) * 0.88);
    colors.push(...(marker % 3 === 0 ? palette.accent : palette.light));
  }
  return {
    offsets: new Float32Array(offsets),
    sizes: new Float32Array(sizes),
    metas: new Float32Array(metas),
    colors: new Float32Array(colors),
    count: MARKER_COUNT,
  };
}

function buildCubeGeometry() {
  const positions = [];
  const normals = [];
  const faces = [
    { n: [1, 0, 0], c: [[0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
    { n: [-1, 0, 0], c: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 1, 0], c: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, -1, 0], c: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]] },
    { n: [0, 0, 1], c: [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]] },
    { n: [0, 0, -1], c: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]] },
  ];
  const order = [0, 1, 2, 0, 2, 3];
  for (const face of faces) {
    for (const index of order) {
      const [x, y, z] = face.c[index];
      // Shear is applied per instance, so portal frames stay square while the
      // outer blades keep their directional, skewed silhouette.
      positions.push(x, y, z);
      normals.push(...face.n);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    vertexCount: positions.length / 3,
  };
}

function buildMarkStrip(segments = 12) {
  const corners = [];
  for (let segment = 0; segment < segments; segment += 1) {
    const x0 = segment / segments;
    const x1 = (segment + 1) / segments;
    corners.push(x0, 0, x1, 0, x1, 1, x0, 0, x1, 1, x0, 1);
  }
  return new Float32Array(corners);
}

function buildArchitectureInstances() {
  const random = createSeededRandom(0xa11ce7);
  const offsets = [];
  const scales = [];
  const metas = [];
  const rotations = [];
  const shears = [];
  const push = (offset, scale, material, visibility, rotation = [0, 0], shear = [0, 0]) => {
    offsets.push(...offset);
    scales.push(...scale);
    metas.push(material, visibility);
    rotations.push(...rotation);
    shears.push(...shear);
  };
  const step = CORRIDOR_SPAN / ARCHITECTURE_PAIR_COUNT;
  // A lintel spans the clear opening and rests between its posts, so the light
  // strip turns the corner without a gap or an overlap.
  const portal = (z, halfWidth, height, thickness, depth, material, visibility) => {
    for (const side of [-1, 1]) {
      push([side * (halfWidth + thickness / 2), (height + thickness) / 2, z], [thickness, height + thickness, depth], material, visibility);
    }
    push([0, height + thickness / 2, z], [halfWidth * 2, thickness, depth], material, visibility);
  };
  const lightBand = (side, band, z) => push(
    [side * (8.9 + band * 2.0), 0.45 + band * 0.8, z - 1.0 - band * 1.4],
    [0.12 + band * 0.03, 0.10 + band * 0.02, 18 + band * 1.2],
    band === 2 ? MATERIAL_SECOND_BAND : MATERIAL_BAND, 0.012 + band * 0.012,
  );
  // Nearest station first, so whatever stands behind is never shaded.
  const stations = Array.from({ length: ARCHITECTURE_PAIR_COUNT }, (_, index) => ARCHITECTURE_PAIR_COUNT - 1 - index);
  for (const index of stations) {
    const z = index * step;
    // A dark soffit behind alternate portals carries overhead parallax.
    if (index % 4 === 2) push([0, 11.2, z - 5.3], [25.4, 0.24, 8.2], MATERIAL_SOFFIT, -0.2);
    // Low shoulder walls close the corridor at road level: one panel to a
    // station, with only a joint between them.
    for (const side of [-1, 1]) push([side * 16.2, 0.9, z + step / 2], [1.4, 1.8, step - 0.5], MATERIAL_WALL, -0.2);
    // Sparse outer blades, alternating sides, keep Meridian's folded character
    // at the periphery without cluttering the travel axis.
    const side = index % 2 === 0 ? -1 : 1;
    const height = 13 + (index % 3) * 2.5 + between(random, 0, 1.5);
    push(
      [side * (20.5 + (index % 3) * 1.4), height * 0.46, z + 6.5],
      [1.1, height, 4.8],
      // Half of them stand at rest; the others rise as the car pulls away.
      MATERIAL_BLADE, index % 4 < 2 ? -0.2 : 0.3 + (index % 4) * 0.04,
      [side * 0.12, side * 0.22],
      [-side * 0.34, 0.08],
    );
  }
  // The frames and the lowest light band are what wet asphalt visibly returns.
  const reflectiveStart = metas.length / 2;
  for (const index of stations) {
    const z = index * step;
    // One lit portal per station: the regular rhythm that makes both speed and
    // the bend of the road legible at a glance. Always present, even at rest.
    portal(z, 12.1, 10.1, 0.72, 1.9, MATERIAL_PORTAL, -0.2);
    // Every third station doubles the frame just behind it, in the secondary
    // tone, so the corridor reads as layered depth rather than a repeated sign.
    if (index % 3 === 0) portal(z - 3.6, 10.6, 8.6, 0.42, 1.1, MATERIAL_INNER_PORTAL, -0.2);
  }
  // Longitudinal bands of light make motorway optical flow visible.
  const bandStart = metas.length / 2;
  for (const index of stations) for (const side of [-1, 1]) lightBand(side, 0, index * step);
  const reflectiveEnd = metas.length / 2;
  for (const index of stations) {
    for (const side of [-1, 1]) for (let band = 1; band < 3; band += 1) lightBand(side, band, index * step);
  }
  return {
    offsets: new Float32Array(offsets),
    scales: new Float32Array(scales),
    metas: new Float32Array(metas),
    rotations: new Float32Array(rotations),
    shears: new Float32Array(shears),
    count: metas.length / 2,
    reflectiveStart,
    reflectiveEnd,
    bandStart,
  };
}

function attachInstanced(gl, program, name, data, components) {
  const location = gl.getAttribLocation(program, name);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  if (location >= 0) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, components, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(location, 1);
  }
  return buffer;
}

function attachVertex(gl, program, name, data, components) {
  const location = gl.getAttribLocation(program, name);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  if (location >= 0) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, components, gl.FLOAT, false, 0, 0);
  }
  return buffer;
}

/**
 * Reports whether this browser can create a WebGL2 context at all.
 *
 * The caller must ask before `createMeridianRenderer`: requesting a WebGL2
 * context permanently fixes a canvas's context type, so a canvas that has been
 * handed to WebGL can never fall back to Canvas2D. The probe uses a throwaway
 * canvas so the real surface stays uncommitted.
 */
export function meridianWebglAvailable() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * Creates the MERIDIAN renderer, or returns `null` when the context or the
 * programs cannot be created. A `null` here means the shaders failed, not that
 * Canvas2D is still available on this canvas — see `meridianWebglAvailable`.
 */
export function createMeridianRenderer(canvas, initialPalette) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    depth: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  let palette = initialPalette;
  let railProgram;
  let markProgram;
  let architectureProgram;
  let backgroundProgram;
  try {
    railProgram = link(gl, RAIL_VERTEX, RAIL_FRAGMENT);
    markProgram = link(gl, MARK_VERTEX, MARK_FRAGMENT);
    architectureProgram = link(gl, ARCHITECTURE_VERTEX, ARCHITECTURE_FRAGMENT);
    backgroundProgram = link(gl, BACKGROUND_VERTEX, BACKGROUND_FRAGMENT);
  } catch (error) {
    console.warn(String(error));
    return null;
  }

  const distortionUniforms = [
    "u_viewProjection", "u_travelLength", "u_overshoot", "u_time", "u_swayAmplitude",
    "u_swayFrequency", "u_liftAmplitude", "u_rollAmplitude", "u_rollFrequency",
    "u_depthCompression", "u_peripheralStretch", "u_peripheralParallax", "u_roadCurve",
    "u_submerge", "u_swell", "u_travel", "u_pixelScale",
  ];
  const railUniforms = uniformsOf(gl, railProgram, [
    ...distortionUniforms, "u_mid", "u_light", "u_accent", "u_secondary",
    "u_railGlow", "u_fogDensity", "u_dash", "u_eyeHeight",
  ]);
  const markUniforms = uniformsOf(gl, markProgram, [
    ...distortionUniforms, "u_markerFraction",
    "u_markerStretch", "u_windCurve", "u_fogDensity",
  ]);
  const architectureUniforms = uniformsOf(gl, architectureProgram, [
    ...distortionUniforms, "u_architectureFraction", "u_base", "u_mid", "u_light",
    "u_accent", "u_secondary", "u_fogDensity", "u_volumeGlow", "u_fogColor",
    "u_mirror", "u_bass", "u_presence", "u_rings",
  ]);
  const backgroundUniforms = uniformsOf(gl, backgroundProgram, [
    "u_base", "u_mid", "u_light", "u_accent", "u_secondary", "u_atmosphere", "u_aspect", "u_pixel", "u_vanish", "u_sunSize",
    "u_bank", "u_bass", "u_submerge", "u_swell", "u_travel",
  ]);
  const backgroundVao = gl.createVertexArray();

  const rail = buildRailGeometry();
  const railVao = gl.createVertexArray();
  gl.bindVertexArray(railVao);
  const railBuffers = [
    attachVertex(gl, railProgram, "a_position", rail.positions, 3),
    attachInstanced(gl, railProgram, "a_laneX", new Float32Array(RAIL_LANES), 1),
    attachInstanced(
      gl, railProgram, "a_laneTone",
      new Float32Array(RAIL_LANES.map((_, index) => {
        if (index === RAIL_CENTRE_INDEX) return 0;
        if (index === 0 || index === RAIL_LANES.length - 1) return 2;
        if (index === 1 || index === RAIL_LANES.length - 2) return 3;
        return 1;
      })),
      1,
    ),
    attachInstanced(
      gl, railProgram, "a_laneWeight",
      new Float32Array(RAIL_LANES.map(
        (_, index) => (index === RAIL_CENTRE_INDEX ? 0.15 : 0.13),
      )),
      1,
    ),
  ];

  let marks = buildMarkInstances(palette);
  const markVao = gl.createVertexArray();
  gl.bindVertexArray(markVao);
  const corner = buildMarkStrip();
  const markCornerBuffer = attachVertex(gl, markProgram, "a_corner", corner, 2);
  const markOffsetBuffer = attachInstanced(gl, markProgram, "a_offset", marks.offsets, 3);
  const markSizeBuffer = attachInstanced(gl, markProgram, "a_size", marks.sizes, 3);
  const markMetaBuffer = attachInstanced(gl, markProgram, "a_meta", marks.metas, 2);
  const markColorBuffer = attachInstanced(gl, markProgram, "a_color", marks.colors, 3);
  gl.bindVertexArray(null);

  const cube = buildCubeGeometry();
  const architecture = buildArchitectureInstances();
  // One set of buffers, entered at three places: solids, reflections, bands.
  const architectureVao = gl.createVertexArray();
  gl.bindVertexArray(architectureVao);
  const architectureBuffers = [
    attachVertex(gl, architectureProgram, "a_position", cube.positions, 3),
    attachVertex(gl, architectureProgram, "a_normal", cube.normals, 3),
    attachInstanced(gl, architectureProgram, "a_offset", architecture.offsets, 3),
    attachInstanced(gl, architectureProgram, "a_scale", architecture.scales, 3),
    attachInstanced(gl, architectureProgram, "a_meta", architecture.metas, 2),
    attachInstanced(gl, architectureProgram, "a_rotation", architecture.rotations, 2),
    attachInstanced(gl, architectureProgram, "a_shear", architecture.shears, 2),
  ];
  gl.bindVertexArray(null);
  const architectureVaoFrom = (first) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    ["a_position", "a_normal", "a_offset", "a_scale", "a_meta", "a_rotation", "a_shear"].forEach((name, index) => {
      const location = gl.getAttribLocation(architectureProgram, name);
      if (location < 0) return;
      const components = index < 4 ? 3 : 2;
      gl.bindBuffer(gl.ARRAY_BUFFER, architectureBuffers[index]);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, components, gl.FLOAT, false, 0, index < 2 ? 0 : first * components * 4);
      if (index >= 2) gl.vertexAttribDivisor(location, 1);
    });
    gl.bindVertexArray(null);
    return vao;
  };
  const reflectionVao = architectureVaoFrom(architecture.reflectiveStart);
  const bandVao = architectureVaoFrom(architecture.bandStart);

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.cullFace(gl.BACK);

  let timeOffset = 0;
  let roadCurveSpring = { value: 0, velocity: 0 };
  let visualResponse = null;
  let rings = null;
  let swell = 0;
  let submerge = 0;
  // A recovered renderer may reuse a canvas whose backing size is already set.
  let width = Math.max(1, canvas.width);
  let height = Math.max(1, canvas.height);
  let disposed = false;

  const setDistortionUniforms = (uniforms, field, lens, viewProjection, travel, pixelScale) => {
    gl.uniformMatrix4fv(uniforms.u_viewProjection, false, viewProjection);
    gl.uniform1f(uniforms.u_travelLength, MERIDIAN_TRAVEL_LENGTH);
    gl.uniform1f(uniforms.u_overshoot, CORRIDOR_OVERSHOOT);
    gl.uniform1f(uniforms.u_travel, travel);
    gl.uniform1f(uniforms.u_pixelScale, pixelScale);
    gl.uniform1f(uniforms.u_time, timeOffset);
    gl.uniform1f(uniforms.u_swayAmplitude, field.swayAmplitude);
    gl.uniform1f(uniforms.u_swayFrequency, field.swayFrequency);
    gl.uniform1f(uniforms.u_liftAmplitude, field.liftAmplitude);
    gl.uniform1f(uniforms.u_rollAmplitude, field.rollAmplitude);
    gl.uniform1f(uniforms.u_rollFrequency, field.rollFrequency);
    gl.uniform1f(uniforms.u_roadCurve, field.roadCurve);
    gl.uniform1f(uniforms.u_submerge, submerge);
    gl.uniform1f(uniforms.u_swell, swell);
    gl.uniform1f(uniforms.u_depthCompression, lens.depthCompression);
    gl.uniform1f(uniforms.u_peripheralStretch, lens.peripheralStretch);
    gl.uniform1f(uniforms.u_peripheralParallax, lens.peripheralParallax);
  };

  return {
    label: "WebGL2 · Meridian corridor",

    setPalette(nextPalette) {
      palette = nextPalette;
      marks = buildMarkInstances(palette);
      gl.bindVertexArray(markVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, markColorBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, marks.colors, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
    },

    resize(nextWidth, nextHeight) {
      width = Math.max(1, Math.floor(nextWidth));
      height = Math.max(1, Math.floor(nextHeight));
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },

    render({ speedKmh, deltaSeconds, reducedMotion, effect, motionSample, live = null }) {
      if (disposed) return;
      // The road bend is a continuous spring over coarse GPS heading, slightly
      // stronger than the shared target so the portals visibly swing away.
      roadCurveSpring = advanceCurveSpring(roadCurveSpring, Math.max(-1, Math.min(1, visualCurveTarget(motionSample, speedKmh, reducedMotion) * 1.15)), deltaSeconds);
      const roadCurve = roadCurveSpring.value;

      visualResponse = advanceMeridianVisualResponse(
        visualResponse,
        reducedMotion ? Math.min(speedKmh, 20) : speedKmh,
        effect,
        deltaSeconds,
      );
      const { speedKmh: speed, effectProfile } = visualResponse;
      const submergeTarget = Math.max(live?.brake ?? 0, live ? 0 : effect === "UNDERWATER" ? 1 : 0);
      submerge += (submergeTarget - submerge) * (1 - Math.exp(-Math.max(0, deltaSeconds) / 0.06));
      if (!reducedMotion) swell += deltaSeconds * 2.2;
      const rate = speedToTimeRate(speed) * effectProfile.rateScale;
      timeOffset = advanceTimeOffset(timeOffset, rate, deltaSeconds);
      // Wrapped here in double precision: hours of road stay exact on the GPU.
      const travel = (timeOffset * MERIDIAN_ROAD_RATE) % CORRIDOR_SPAN;

      const baseField = speedToDistortionField(speed);
      const field = {
        ...baseField,
        roadCurve,
        swayAmplitude: baseField.swayAmplitude * effectProfile.swayScale,
        liftAmplitude: baseField.liftAmplitude * effectProfile.swayScale,
      };
      const density = speedToLayerDensity(speed);
      const projection = speedToProjection(speed);
      const peripheral = speedToPeripheralDeformation(speed);
      const lens = {
        depthCompression: projection.depthCompression,
        peripheralStretch: peripheral.stretch,
        peripheralParallax: peripheral.parallax,
      };
      // The camera follows only a third of the bend: the corridor must be seen
      // to curve, not be silently straightened by the view.
      const aim = lookAtFromDistortion(timeOffset, { ...field, roadCurve: roadCurve * 0.34 });
      const bank = reducedMotion ? 0 : roadCurve * 0.075;

      const eye = [0, projection.cameraLift, 0];
      const fov = Math.min(projection.fovDegrees + effectProfile.fovDelta, reducedMotion ? 82 : 180);
      const pixelScale = 2 * Math.tan((fov * Math.PI) / 360) / height;
      const viewProjection = multiply(
        perspective(
          fov,
          width / height,
          0.1,
          MERIDIAN_TRAVEL_LENGTH * 1.6,
        ),
        lookAt(
          eye,
          [
            eye[0] + aim.x * 0.42,
            eye[1] + projection.horizonBias + aim.y * 0.35,
            eye[2] + aim.z,
          ],
          [Math.sin(bank), Math.cos(bank), 0],
        ),
      );
      // Project the far corridor to anchor the horizon, sun and reflection.
      const far = distortionAt(0.97, timeOffset, field);
      const vanish = projectToUv(viewProjection, [
        far.x * 0.97,
        projection.cameraLift + far.y,
        -MERIDIAN_TRAVEL_LENGTH * 0.97 * projection.depthCompression,
      ]);
      const horizonTone = palette.mid.map((value, index) => (value * 0.4 + palette.accent[index] * 0.6) * 0.42);

      const bass = reducedMotion ? 0 : live?.bass ?? 0;

      gl.viewport(0, 0, width, height);
      // The background covers every pixel, so only depth needs clearing.
      gl.clear(gl.DEPTH_BUFFER_BIT);

      // Solids first and opaque, nearest first; then the sky and the road only
      // where nothing stands in front of them; then everything that is light.
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.useProgram(architectureProgram);
      gl.bindVertexArray(architectureVao);
      setDistortionUniforms(architectureUniforms, field, lens, viewProjection, travel, pixelScale);
      gl.uniform1f(architectureUniforms.u_architectureFraction, density.architectureFraction);
      gl.uniform3fv(architectureUniforms.u_base, palette.base);
      gl.uniform3fv(architectureUniforms.u_mid, palette.mid);
      gl.uniform3fv(architectureUniforms.u_light, palette.light);
      gl.uniform3fv(architectureUniforms.u_accent, palette.accent);
      gl.uniform3fv(architectureUniforms.u_secondary, palette.secondary);
      gl.uniform1f(architectureUniforms.u_fogDensity, 1.85 * effectProfile.fogScale);
      gl.uniform1f(architectureUniforms.u_volumeGlow, density.volumeGlow);
      gl.uniform3fv(architectureUniforms.u_fogColor, horizonTone);
      rings = advanceApertureRings(rings, live, deltaSeconds, !reducedMotion);
      gl.uniform2fv(architectureUniforms.u_rings, rings.rings.map((value, index) => (index % 2 ? value : value * 0.1)));
      gl.uniform1f(architectureUniforms.u_bass, bass);
      gl.uniform1f(architectureUniforms.u_presence, reducedMotion ? 0 : live?.presence ?? 0);
      gl.uniform1f(architectureUniforms.u_mirror, 0);
      gl.frontFace(gl.CW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.vertexCount, architecture.bandStart);
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);

      gl.useProgram(backgroundProgram);
      gl.bindVertexArray(backgroundVao);
      gl.uniform3fv(backgroundUniforms.u_base, palette.base);
      gl.uniform3fv(backgroundUniforms.u_mid, palette.mid);
      gl.uniform3fv(backgroundUniforms.u_light, palette.light);
      gl.uniform3fv(backgroundUniforms.u_accent, palette.accent);
      gl.uniform1f(backgroundUniforms.u_aspect, width / height);
      gl.uniform2f(backgroundUniforms.u_vanish, vanish[0], vanish[1]);
      gl.uniform3fv(backgroundUniforms.u_secondary, palette.secondary);
      gl.uniform1f(backgroundUniforms.u_pixel, 1 / height);
      gl.uniform1f(backgroundUniforms.u_sunSize, 0.105 * (1 + effectProfile.atmosphereDelta * 0.5));
      gl.uniform2f(backgroundUniforms.u_bank, Math.cos(bank), Math.sin(bank));
      gl.uniform1f(backgroundUniforms.u_travel, (timeOffset * 9) % (Math.PI * 20));
      gl.uniform1f(backgroundUniforms.u_bass, bass);
      gl.uniform1f(backgroundUniforms.u_submerge, submerge);
      gl.uniform1f(backgroundUniforms.u_swell, swell);
      gl.uniform1f(
        backgroundUniforms.u_atmosphere,
        Math.min(1, density.atmosphereFraction + effectProfile.atmosphereDelta),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.CULL_FACE);
      gl.useProgram(architectureProgram);
      gl.bindVertexArray(bandVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.vertexCount, architecture.count - architecture.bandStart);
      // Turned over the road, the same boxes wind the other way.
      gl.uniform1f(architectureUniforms.u_mirror, 1);
      gl.frontFace(gl.CCW);
      gl.bindVertexArray(reflectionVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.vertexCount, architecture.reflectiveEnd - architecture.reflectiveStart);
      gl.disable(gl.CULL_FACE);

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(railProgram);
      gl.bindVertexArray(railVao);
      setDistortionUniforms(railUniforms, field, lens, viewProjection, travel, pixelScale);
      gl.uniform3fv(railUniforms.u_mid, palette.mid);
      gl.uniform3fv(railUniforms.u_light, palette.light);
      gl.uniform3fv(railUniforms.u_accent, palette.accent);
      gl.uniform3fv(railUniforms.u_secondary, palette.secondary);
      gl.uniform1f(railUniforms.u_eyeHeight, projection.cameraLift);
      gl.uniform1f(railUniforms.u_dash, CORRIDOR_SPAN / ARCHITECTURE_PAIR_COUNT / 2);
      gl.uniform1f(railUniforms.u_railGlow, density.railGlow * effectProfile.railGlowScale);
      gl.uniform1f(railUniforms.u_fogDensity, 2.5 * effectProfile.fogScale);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, rail.vertexCount, RAIL_LANES.length);

      gl.useProgram(markProgram);
      gl.bindVertexArray(markVao);
      setDistortionUniforms(markUniforms, field, lens, viewProjection, travel, pixelScale);
      gl.uniform1f(markUniforms.u_markerFraction, density.streakFraction);
      gl.uniform1f(markUniforms.u_markerStretch, density.streakStretch);
      gl.uniform1f(markUniforms.u_windCurve, density.atmosphereFraction);
      gl.uniform1f(markUniforms.u_fogDensity, 2.4 * effectProfile.fogScale);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, corner.length / 2, marks.count);

      gl.bindVertexArray(null);
      gl.depthMask(true);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const buffer of railBuffers) gl.deleteBuffer(buffer);
      for (const buffer of [
        markCornerBuffer, markOffsetBuffer, markSizeBuffer, markMetaBuffer, markColorBuffer,
      ]) gl.deleteBuffer(buffer);
      gl.deleteVertexArray(railVao);
      gl.deleteVertexArray(markVao);
      for (const buffer of architectureBuffers) gl.deleteBuffer(buffer);
      gl.deleteVertexArray(architectureVao);
      gl.deleteVertexArray(reflectionVao);
      gl.deleteVertexArray(bandVao);
      gl.deleteVertexArray(backgroundVao);
      gl.deleteProgram(railProgram);
      gl.deleteProgram(markProgram);
      gl.deleteProgram(architectureProgram);
      gl.deleteProgram(backgroundProgram);
    },
  };
}
