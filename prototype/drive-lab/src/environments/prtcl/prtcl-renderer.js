import {
  PRTCL_TYPES,
  advancePrtclMacroTransition,
  advancePrtclSpeed,
  createPrtclMacroResponse,
  createPrtclMacroTransitionState,
  normalizePrtclSettings,
  prtclBackdrop,
  prtclMacroTargets,
  prtclMotionProfile,
} from "./prtcl-model.js";
import { visualCurveTarget, advanceCurveSpring } from "../../motion/aperture-curve.js";

const TYPE_INDEX = Object.freeze({ frequency: 0, axiom: 1 });

// The two active procedural families below are GPU adaptations of the selected
// formulas in the user-owned PRTCL checkout at the pinned source commit. The
// renderer itself, its camera/palette bridge, and its lifecycle are authored
// for sedicivalvole; no PRTCL runtime, UI, dependency, font, or asset is bundled.
const VERTEX_SHADER = `#version 300 es
  precision highp float;
  precision highp int;

  uniform mat4 u_view;
  uniform mat4 u_projection;
  uniform float u_time;
  uniform float u_pixelRatio;
  uniform float u_pointScale;
  uniform float u_formScale;
  uniform float u_depthScale;
  uniform float u_colourEnergy;
  uniform float u_pulse;
  uniform float u_beat;
  uniform float u_brightness;
  uniform float u_spreadScale;
  uniform float u_bass;
  uniform float u_eyeDistance;
  uniform float u_roadCurve;
  uniform int u_type;
  uniform vec3 u_mid;
  uniform vec3 u_light;
  uniform vec3 u_accent;
  uniform vec3 u_secondary;

  out vec3 v_light;
  out float v_edge;

  // Below this a sprite would fall between pixel centres and twinkle. A smaller
  // point keeps this size and gives up light instead, so its energy is exact.
  const float SMALLEST_POINT = 1.8;

  float hashIndex(float index, float factor) {
    return fract(sin(index * 1.6180339887 * factor) * 43758.5453);
  }

  vec3 paletteBand(float value, float phase) {
    float band = clamp(value, 0.0, 1.0);
    vec3 lower = mix(u_mid, u_accent, smoothstep(0.02, 0.52, band));
    vec3 upper = mix(u_accent, u_secondary, smoothstep(0.38, 0.92, band));
    vec3 colour = mix(lower, upper, smoothstep(0.35, 0.76, band));
    colour = mix(colour, u_light, smoothstep(0.88, 1.0, band) * 0.68);
    float musical = 0.5 + 0.5 * sin(u_time * 2.1 + phase * 11.0);
    return mix(colour, u_light, musical * u_colourEnergy * 0.16);
  }

  void frequencyParticle(float index, float count, out vec3 position, out vec3 colour, out float luminance) {
    float fraction = index / count;
    float radius = sqrt(fraction);
    float theta = index * 2.399963229728653;
    float baseX = radius * cos(theta);
    float baseY = radius * sin(theta);
    float baseZ = (fraction - 0.5) * 2.0;
    float frequency = 2.253;
    float amplitude = 11.23;
    float fractalDepth = 2.478;
    float time = u_time * 0.455;

    float wave1 = sin(baseX * frequency + time) * cos(baseY * frequency - time);
    float wave2 = sin(baseY * frequency * 2.0 - time * 1.3)
      * cos(baseZ * frequency * 1.5 + time);
    float wave3 = sin(baseZ * frequency * 3.0 + time * 0.7)
      * cos(baseX * frequency * 2.5 - time);
    float wave = (wave1 + wave2 * 0.5 + wave3 * 0.25) / (1.0 + fractalDepth * 0.25);
    float radialPulse = sin(radius * frequency * 10.0 - time * 2.0) * amplitude * 0.2;
    float distortion = wave * amplitude;
    float nextX = baseX * (amplitude + distortion + radialPulse);
    float nextY = baseY * (amplitude + distortion + radialPulse);
    float nextZ = baseZ * (amplitude + distortion) + wave * amplitude * 0.5;
    float cosine = cos(time * 0.2);
    float sine = sin(time * 0.2);

    position = vec3(
      (nextX * cosine - nextY * sine) * 0.06,
      (nextX * sine + nextY * cosine) * 0.06,
      nextZ * 0.06 * u_depthScale
    ) * u_spreadScale;
    float crest = clamp(abs(wave) * 1.18, 0.0, 1.0);
    colour = paletteBand(0.12 + crest * 0.88, fraction);
    luminance = 0.60 + crest * 0.88;
  }

  float axiomSurface(float x, float z, float time, float spread, float height) {
    float frequency = 3.0 / spread;
    float surface = 0.0;
    for (int wave = 1; wave <= 3; wave += 1) {
      float level = float(wave);
      float waveFrequency = level * 0.7;
      float waveAmplitude = 1.0 / level;
      surface += sin(x * frequency * waveFrequency + time * (0.3 + level * 0.15))
        * waveAmplitude * 0.5;
      surface += cos(z * frequency * waveFrequency * 1.3 - time * (0.2 + level * 0.1))
        * waveAmplitude * 0.4;
    }
    return surface * height;
  }

  void axiomParticle(float index, float count, out vec3 position, out vec3 colour, out float luminance, out float agent, out float grain) {
    grain = 1.0;
    float spread = 3.774;
    float waveHeight = 0.611;
    float time = u_time * 0.516;
    float agentCount = floor(count * 0.12174);
    float terrainCount = count - agentCount;
    agent = index < agentCount ? 1.0 : 0.0;

    if (agent < 0.5) {
      float terrainIndex = index - agentCount;
      float gridSize = ceil(sqrt(terrainCount));
      float gridX = mod(terrainIndex, gridSize) / gridSize - 0.5;
      float gridZ = floor(terrainIndex / gridSize) / gridSize - 0.5;
      float x = gridX * spread * 2.0;
      float z = gridZ * spread * 2.0;
      float y = axiomSurface(x, z, time, spread, waveHeight);
      position = vec3(x, y, z * u_depthScale) * u_spreadScale;
      float heightBand = clamp((y / (waveHeight + 0.01) + 1.0) * 0.5, 0.0, 1.0);
      // The slope along the view gives the hills a lit and a shaded flank.
      float ahead = axiomSurface(x + 0.12, z - 0.14, time, spread, waveHeight);
      float lit = clamp(0.5 + (y - ahead) * 3.4, 0.0, 1.0);
      vec3 terrainBase = mix(u_mid, u_accent, 0.86);
      vec3 crestColour = mix(u_secondary, u_light, 0.34);
      colour = mix(terrainBase, crestColour, smoothstep(0.58, 0.98, heightBand));
      // The sheet dissolves before its own border instead of ending in a cut.
      vec2 border = 1.0 - smoothstep(vec2(0.30), vec2(0.5), abs(vec2(gridX, gridZ)));
      luminance = (0.15 + heightBand * 0.42 + lit * lit * 0.6) * border.x * border.y;
      return;
    }

    float h1 = hashIndex(index, 127.1);
    float h2 = hashIndex(index, 269.5);
    float h3 = hashIndex(index, 419.2);
    float cycleDuration = 5.0 + h3 * 8.0;
    float phase = mod(u_time * 1.796 * 0.25 + h1 * cycleDuration, cycleDuration) / cycleDuration;
    float x = (h1 - 0.5) * spread * 1.8;
    float z = (h2 - 0.5) * spread * 1.8;
    float driftTime = phase * cycleDuration;
    float slide = driftTime * driftTime * 1.796 * 0.01;
    float direction = h1 * 6.28318530718;
    x += cos(direction) * slide;
    z += sin(direction) * slide;
    x -= floor(x / (spread * 2.0) + 0.5) * spread * 2.0;
    z -= floor(z / (spread * 2.0) + 0.5) * spread * 2.0;
    float surface = axiomSurface(x, z, time, spread, waveHeight);
    float frequency = 3.0 / spread;
    float slope = 0.0;
    for (int wave = 1; wave <= 3; wave += 1) {
      float level = float(wave);
      float waveFrequency = level * 0.7;
      float waveAmplitude = 1.0 / level;
      slope += cos(x * frequency * waveFrequency + time * (0.3 + level * 0.15))
        * frequency * waveFrequency * waveAmplitude * 0.5;
    }
    float bounce = abs(slope) * 0.3;
    float y;
    if (phase < 0.1) {
      float fall = phase / 0.1;
      y = (1.0 - fall * fall) * (waveHeight * 4.0 + h3 * 2.0)
        + fall * fall * (surface + bounce);
    } else {
      y = surface + bounce + 0.05;
    }
    position = vec3(x, y, z * u_depthScale) * u_spreadScale;
    float musicalPulse = 0.5 + 0.5 * sin(u_time * 3.0 + index * 2.1);
    float pulse = mix(0.58, musicalPulse, u_colourEnergy);
    // Few bright motes over many faint ones: a depth of sparks, not a snowfall.
    float rare = h3 * h3 * h3;
    colour = mix(mix(u_secondary, u_accent, step(0.62, h1)), u_light, 0.30 + rare * 0.6);
    grain = 0.42 + rare * 0.46;
    float life = smoothstep(0.0, 0.08, phase) * (1.0 - smoothstep(0.92, 1.0, phase));
    luminance = (0.26 + rare * 0.8 + pulse * 0.22) * life;
  }

  void main() {
    float index = float(gl_VertexID);
    float count;
    float pointSize;
    vec3 position;
    vec3 colour;
    float luminance;
    float agent = 0.0;
    float grain = 1.0;

    if (u_type == 0) {
      count = 24000.0;
      pointSize = 0.43;
      frequencyParticle(index, count, position, colour, luminance);
    } else {
      count = 37000.0;
      pointSize = 0.93;
      axiomParticle(index, count, position, colour, luminance, agent, grain);
    }

    float reach = length(position) / max(0.001, u_spreadScale);
    // Each onset travels outward through the form as a shell of light, and lifts
    // the points it passes. The bass breathes the crests; the road alone still
    // owns how large the form is.
    float front = (reach - (1.0 - u_beat) * (u_type == 0 ? 1.7 : 4.6)) * (u_type == 0 ? 3.4 : 1.5);
    float shell = exp(-front * front) * u_beat;
    position *= 1.0 + (shell * 0.07 + u_bass * 0.05 * smoothstep(0.5, 1.0, luminance)) * (u_type == 0 ? 1.0 : 0.0);
    position.y += u_type == 0 ? 0.0 : shell * 0.12 * u_spreadScale;

    position *= u_formScale;
    vec4 viewPosition = u_view * vec4(position, 1.0);
    // Deform in view space so the direction stays readable while Fractal's
    // authored camera orbits. Axiom banks as a whole landscape; Fractal twists
    // through depth. Scaling with formScale preserves the braking collapse.
    float depthWeight = clamp((-viewPosition.z - 1.0) / 7.0, 0.0, 1.0);
    float bank = -u_roadCurve * (u_type == 0 ? 0.18 : 0.12);
    float c = cos(bank), s = sin(bank);
    viewPosition.xy = mat2(c, -s, s, c) * viewPosition.xy;
    float torsion = u_type == 0 ? sin(position.y * 1.8 + depthWeight * 2.1) * 0.28 : depthWeight * 0.42;
    viewPosition.x += u_roadCurve * (0.32 + torsion) * u_formScale;

    // Depth cue: the near side is lit, the far side recedes into the palette's
    // second colour. Without it every shell of the form has the same weight.
    float distance = -viewPosition.z;
    if (u_type == 0) {
      float near = smoothstep(-0.85, 0.85, (u_eyeDistance - distance) / max(0.05, u_formScale * u_spreadScale));
      colour = mix(mix(u_mid, u_secondary, 0.72) * 0.8, colour, 0.35 + near * 0.65);
      luminance *= 0.36 + near * 0.92;
    } else {
      luminance *= 1.0 - 0.62 * smoothstep(3.6, 8.6, distance / max(0.05, u_formScale));
    }

    float perspectiveScale = 20.0 / max(0.35, distance);
    float audioPulse = 1.0 + shell * 0.3 + u_beat * 0.05 + u_pulse * (0.04 + 0.05 * sin(u_time * 2.7 + index * 0.013));
    float size = 0.9 * grain * pointSize * u_pixelRatio * u_pointScale * perspectiveScale * audioPulse;
    float drawn = clamp(size, SMALLEST_POINT, 12.0 * u_pixelRatio);
    float coverage = min(1.0, size / SMALLEST_POINT);
    gl_PointSize = drawn;
    gl_Position = u_projection * viewPosition;
    // A large near point gets a crisp rim; a small one stays a soft dot.
    v_edge = clamp(drawn / 6.0, 1.0, 2.6);
    float gain = luminance * u_brightness * coverage * coverage * (1.0 + shell * 0.7 + u_beat * 0.14);
    colour = mix(colour, u_light, shell * 0.3);
    v_light = min(max(colour, vec3(0.0)) * gain, vec3(1.0));
  }
`;

// The sprite writes light already multiplied by its coverage and is composed as
// a screen: each layer covers part of what is still dark, so overlapping shells
// approach the colour they share instead of clipping to flat white.
const FRAGMENT_SHADER = `#version 300 es
  precision mediump float;
  in vec3 v_light;
  in float v_edge;
  out vec4 outColour;

  void main() {
    vec2 offset = gl_PointCoord - vec2(0.5);
    float disc = max(0.0, 1.0 - 4.0 * dot(offset, offset));
    float cover = min(1.0, disc * v_edge);
    outColour = vec4(v_light * cover * cover, 1.0);
  }
`;

const BACKDROP_VERTEX_SHADER = `#version 300 es
  void main() {
    vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
  }
`;

// The ground the form floats in: accent light at its heart, the second colour
// far out, dithered because a dark ramp this wide shows every 8-bit step.
const BACKDROP_FRAGMENT_SHADER = `#version 300 es
  precision highp float;
  uniform vec2 u_resolution;
  uniform vec2 u_heart;
  uniform vec2 u_reach;
  uniform vec3 u_core;
  uniform vec3 u_far;
  uniform vec3 u_edge;
  out vec4 outColour;

  void main() {
    vec2 offset = (gl_FragCoord.xy / u_resolution - u_heart) / u_reach;
    float distance = dot(offset, offset);
    float inner = 1.0 / (1.0 + distance * 5.0);
    float outer = 1.0 / (1.0 + distance * 1.1);
    vec3 colour = u_edge + u_core * inner * inner + u_far * outer * outer;
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    outColour = vec4(colour + (noise - 0.5) / 255.0, 1.0);
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "PRTCL shader compilation failed";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function link(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = compile(gl, type, source);
    gl.attachShader(program, shader);
    // The program keeps it alive; it goes when the program does.
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "PRTCL program link failed");
  }
  return program;
}

function normalize(vector) {
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}

function subtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function lookAt(eye, target, preferredUp = [0, 1, 0]) {
  const forward = normalize(subtract(eye, target));
  const right = normalize(cross(preferredUp, forward));
  const up = cross(forward, right);
  return new Float32Array([
    right[0], up[0], forward[0], 0,
    right[1], up[1], forward[1], 0,
    right[2], up[2], forward[2], 0,
    -dot(right, eye), -dot(up, eye), -dot(forward, eye), 1,
  ]);
}

function perspective(aspect, zoom = 1) {
  const near = 0.01;
  const far = 100;
  const factor = zoom / Math.tan(Math.PI / 6);
  return new Float32Array([
    factor / Math.max(0.01, aspect), 0, 0, 0,
    0, factor, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ]);
}

function cameraForType(typeId, time) {
  if (typeId === "axiom") {
    return {
      eye: [3.271, 0.862, -3.755],
      target: [-0.013, -0.29, -0.005],
      up: [0, 1, 0],
      zoom: 1,
    };
  }
  const angle = time * 0.1;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const sourceEye = [1.944, 0, -1.447];
  // The source orbit stays level, so the form only ever turned around one axis.
  // A slow rise and fall of the same radius shows it from above and below.
  const elevation = Math.sin(time * 0.137) * 0.34;
  const level = Math.cos(elevation);
  return {
    eye: [
      (sourceEye[0] * cosine + sourceEye[2] * sine) * level,
      Math.hypot(sourceEye[0], sourceEye[2]) * Math.sin(elevation),
      (-sourceEye[0] * sine + sourceEye[2] * cosine) * level,
    ],
    target: [0, 0, 0],
    up: [0, 1, 0],
    zoom: 1.2,
  };
}

/** Dark finishes (Graphite, Silver) get more light, so every palette reads at a glance; bright ones keep theirs. */
export function prtclExposure(palette) {
  const peak = Math.max(...palette.accent, ...palette.secondary, 0.01);
  return Math.min(1.45, Math.max(1, 0.85 / peak));
}

/** Colours of the ground for one palette: a lit heart, a far second tone, a deep edge. */
export function prtclBackdropColours(palette) {
  const luminance = ([red, green, blue]) => red * 0.2126 + green * 0.7152 + blue * 0.0722;
  // Bright neutral palettes (Pearl, Silver, Mint) would turn the ground grey.
  const restrained = (colour, strength) => colour.map((value) => value * strength / (1 + luminance(colour) * 1.6));
  return {
    core: restrained(palette.accent, 0.26),
    far: restrained(palette.secondary, 0.1),
    edge: palette.base.map((value) => value * 0.62),
  };
}

export function prtclWebglAvailable() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

export function createPrtclRenderer(canvas, initialPalette, initialTypeId = "frequency") {
  const gl = canvas.getContext("webgl2", {
    // The ground is drawn here, so the browser has no transparent layer to blend
    // and there is no depth buffer to clear: neither was ever read.
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  const program = link(gl, VERTEX_SHADER, FRAGMENT_SHADER);
  const backdropProgram = link(gl, BACKDROP_VERTEX_SHADER, BACKDROP_FRAGMENT_SHADER);
  const vertexArray = gl.createVertexArray();
  const uniform = (name) => gl.getUniformLocation(program, name);
  const uniforms = {
    view: uniform("u_view"),
    projection: uniform("u_projection"),
    time: uniform("u_time"),
    pixelRatio: uniform("u_pixelRatio"),
    pointScale: uniform("u_pointScale"),
    formScale: uniform("u_formScale"),
    depthScale: uniform("u_depthScale"),
    colourEnergy: uniform("u_colourEnergy"),
    pulse: uniform("u_pulse"),
    beat: uniform("u_beat"),
    brightness: uniform("u_brightness"),
    spreadScale: uniform("u_spreadScale"),
    bass: uniform("u_bass"),
    eyeDistance: uniform("u_eyeDistance"),
    roadCurve: uniform("u_roadCurve"),
    type: uniform("u_type"),
    mid: uniform("u_mid"),
    light: uniform("u_light"),
    accent: uniform("u_accent"),
    secondary: uniform("u_secondary"),
  };
  const backdropUniforms = Object.fromEntries(["resolution", "heart", "reach", "core", "far", "edge"]
    .map((name) => [name, gl.getUniformLocation(backdropProgram, `u_${name}`)]));
  let palette = initialPalette;
  let ground = prtclBackdropColours(palette);
  let exposure = prtclExposure(palette);
  let typeId = normalizePrtclSettings({ type: initialTypeId }).type;
  let width = 1;
  let height = 1;
  let pixelRatio = 1;
  let time = 0;
  let curveState = { value: 0, velocity: 0 };
  let speedState = null;
  let transitionAtMs = 0;
  let macroState = createPrtclMacroTransitionState();
  let macroResponse = createPrtclMacroResponse();
  let macroAttackSeconds = null;
  let macroReleaseSeconds = null;
  let disposed = false;

  gl.disable(gl.DEPTH_TEST);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
  gl.bindVertexArray(vertexArray);

  return {
    get label() { return `WebGL2 · PRTCL ${PRTCL_TYPES[typeId].fullLabel}`; },
    resize(nextWidth, nextHeight, nextPixelRatio = 1) {
      width = Math.max(1, Math.floor(nextWidth));
      height = Math.max(1, Math.floor(nextHeight));
      pixelRatio = Math.max(1, nextPixelRatio);
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    setPalette(nextPalette) {
      palette = nextPalette;
      ground = prtclBackdropColours(palette);
      exposure = prtclExposure(palette);
    },
    setType(nextTypeId) {
      typeId = normalizePrtclSettings({ type: nextTypeId }).type;
    },
    render({
      speedKmh,
      audioLevel,
      beat = 0,
      bass = 0,
      effect,
      macroSnapshot = null,
      reducedMotion,
      deltaSeconds,
      calibration = null,
      motionSample = null,
    }) {
      if (disposed) return;
      const multiplier = (name, fallback = 1, minimum = 0, maximum = 3) => {
        const value = Number(calibration?.[name]);
        return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
      };
      const attackSeconds = multiplier("attackMs", 120, 0, 2000) / 1000;
      const releaseSeconds = multiplier("releaseMs", 280, 0, 3000) / 1000;
      if (attackSeconds !== macroAttackSeconds || releaseSeconds !== macroReleaseSeconds) {
        macroAttackSeconds = attackSeconds;
        macroReleaseSeconds = releaseSeconds;
        macroResponse = createPrtclMacroResponse({ attackSeconds, releaseSeconds });
      }
      const frameSeconds = Math.max(0, Math.min(0.1, deltaSeconds));
      curveState = advanceCurveSpring(curveState, visualCurveTarget(motionSample, speedKmh, reducedMotion), frameSeconds);
      const roadCurve = curveState.value;
      speedState = advancePrtclSpeed(speedState, speedKmh, frameSeconds);
      transitionAtMs += frameSeconds * 1000;
      macroState = advancePrtclMacroTransition(
        macroState,
        prtclMacroTargets({ effect, macroSnapshot }),
        transitionAtMs,
        macroResponse,
      );
      const profile = prtclMotionProfile({
        speedKmh: speedState.value,
        audioLevel,
        beat,
        bass,
        macroAmounts: macroState.value,
        reducedMotion,
      });
      const flowScale = multiplier("flowScale") * multiplier("driftScale");
      time += frameSeconds * profile.travelRate * flowScale;
      const camera = cameraForType(typeId, time);
      const cameraDepth = multiplier("cameraDepth", 1, 0.5, 2);
      const eye = camera.eye.map((value) => value * cameraDepth);
      const view = lookAt(eye, camera.target, camera.up);
      const aspect = width / Math.max(1, height);
      const responsiveZoom = camera.zoom * Math.min(1, Math.max(0.64, aspect / 0.9));
      const projection = perspective(aspect, responsiveZoom);
      gl.bindVertexArray(vertexArray);
      const backdrop = prtclBackdrop({ typeId, profile, roadCurve, aspect });
      gl.disable(gl.BLEND);
      gl.useProgram(backdropProgram);
      gl.uniform2f(backdropUniforms.resolution, width, height);
      gl.uniform2fv(backdropUniforms.heart, backdrop.heart);
      gl.uniform2fv(backdropUniforms.reach, backdrop.reach);
      gl.uniform3fv(backdropUniforms.core, ground.core.map((value) => value * backdrop.gain));
      gl.uniform3fv(backdropUniforms.far, ground.far);
      gl.uniform3fv(backdropUniforms.edge, ground.edge);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      gl.useProgram(program);
      gl.uniformMatrix4fv(uniforms.view, false, view);
      gl.uniformMatrix4fv(uniforms.projection, false, projection);
      gl.uniform1f(uniforms.time, time);
      gl.uniform1f(uniforms.pixelRatio, pixelRatio);
      gl.uniform1f(uniforms.pointScale, profile.pointScale * multiplier("pointScale"));
      gl.uniform1f(uniforms.formScale, profile.formScale * multiplier("formScale"));
      gl.uniform1f(uniforms.depthScale, profile.depthScale * multiplier("depthScale"));
      gl.uniform1f(uniforms.colourEnergy, profile.colourEnergy);
      gl.uniform1f(uniforms.pulse, profile.pulse);
      gl.uniform1f(uniforms.beat, profile.accent);
      gl.uniform1f(uniforms.brightness, profile.brightness * exposure);
      gl.uniform1f(uniforms.spreadScale, profile.spreadScale);
      gl.uniform1f(uniforms.bass, profile.swell);
      gl.uniform1f(uniforms.eyeDistance, Math.hypot(...subtract(eye, camera.target)));
      gl.uniform1f(uniforms.roadCurve, roadCurve);
      gl.uniform1i(uniforms.type, TYPE_INDEX[typeId]);
      gl.uniform3fv(uniforms.mid, palette.mid);
      gl.uniform3fv(uniforms.light, palette.light);
      gl.uniform3fv(uniforms.accent, palette.accent);
      gl.uniform3fv(uniforms.secondary, palette.secondary);
      const densityScale = multiplier("densityScale", 1, 0.1, 1);
      gl.drawArrays(gl.POINTS, 0, Math.max(1, Math.round(PRTCL_TYPES[typeId].particleCount * densityScale)));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gl.deleteVertexArray(vertexArray);
      gl.deleteProgram(program);
      gl.deleteProgram(backdropProgram);
    },
  };
}
