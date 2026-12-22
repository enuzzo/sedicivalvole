import { APERTURE_BANK_PER_CURVE, apertureCurveTarget, apertureCurveOffset, advanceCurveSpring } from "./motion/aperture-curve.js";
import { useEffect, useRef } from "react";
import { aperturePressureToFlowRate, speedToVisualVelocity } from "./signal-model.js";
import {
  APERTURE_TUNING,
  APERTURE_WALL_SPRING,
  WALL_APPROACH_SPEED_KMH,
  advanceSpring,
  apertureReadout,
  aperturePixelRatio,
  apertureShaderControls,
  apertureSmoothing,
  apertureWall,
  advanceApertureRings,
} from "./aperture-model.js";

export { APERTURE_TUNING, WALL_APPROACH_SPEED_KMH, apertureReadout, apertureWall };

/** Below this the vehicle counts as standing still for recolouring. */
const REST_RECOLOUR_SPEED_KMH = 1;
/** Seconds between resting re-deals. */
const REST_RECOLOUR_INTERVAL_SECONDS = 4.5;

const VERTEX_SHADER = `#version 300 es
  in vec2 a_position;
  out vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `#version 300 es
  precision highp float;

  uniform float u_aspect;
  uniform float u_pixel;
  uniform float u_velocity;
  uniform float u_wallSize;
  uniform float u_wallOpacity;
  uniform float u_terminalVelocity;
  uniform float u_voidActive;
  uniform float u_flow;
  uniform float u_brake;
  uniform float u_bass;
  uniform float u_presence;
  uniform float u_drift;
  uniform vec2 u_rings[3];
  uniform float u_curve;
  uniform float u_bank;
  uniform float u_restRecolour;
  uniform vec3 u_base;
  uniform vec3 u_mid;
  uniform vec3 u_light;
  uniform vec3 u_accent;

  in vec2 v_uv;
  out vec4 outColor;

  float hash21(vec2 point) {
    point = fract(point * vec2(123.34, 456.21));
    point += vec2(dot(point, point + vec2(45.32)));
    return fract(point.x * point.y);
  }

  // "footprint" is the size of one pixel in tile units. Far tiles shrink below
  // a pixel; fading their joints by it keeps the distance calm, not sparkling.
  vec3 shadeGrid(vec2 gridPos, bool isSide, vec2 footprint, float light) {
    float transFract = isSide ? fract(gridPos.y) : fract(gridPos.x);
    float longFract = isSide ? fract(gridPos.x) : fract(gridPos.y);
    float transCell = isSide ? floor(gridPos.y) : floor(gridPos.x);
    vec2 tileId = floor(gridPos);
    float tone = hash21(tileId + vec2(8.0, 29.0));
    float tilePhase = hash21(tileId + vec2(1.23, 4.56));
    float localTime = (u_restRecolour / 4.5) + tilePhase;
    float currentStep = floor(localTime);
    float fade = smoothstep(0.666, 1.0, fract(localTime));
    float colorIndexA = floor(hash21(tileId + vec2(41.0, 13.0) + currentStep) * 4.0);
    float colorIndexB = floor(hash21(tileId + vec2(41.0, 13.0) + currentStep + 1.0) * 4.0);
    float transInset = mix(0.085, 0.44, u_terminalVelocity);
    float longInset = mix(mix(0.085, 0.02, u_velocity), 0.0, u_terminalVelocity);
    vec2 pixel = isSide ? footprint.yx : footprint;
    float transEdge = min(transFract, 1.0 - transFract) - transInset;
    float longEdge = min(longFract, 1.0 - longFract) - longInset;
    float transMask = smoothstep(-0.5 * pixel.x, max(0.02, pixel.x), transEdge);
    float longMask = smoothstep(-0.5 * pixel.y, max(0.02, pixel.y), longEdge);
    transMask = mix(transMask, 1.0 - 2.0 * transInset, smoothstep(0.5, 1.2, pixel.x));
    longMask = mix(longMask, 1.0 - 2.0 * longInset, smoothstep(0.5, 1.2, pixel.y));
    float tileMask = transMask * longMask;
    // A lit bevel just inside each joint: the tiles are plates with thickness.
    float bevel = (1.0 - smoothstep(0.0, 0.05, min(transEdge, longEdge)))
      * (1.0 - smoothstep(0.06, 0.3, max(pixel.x, pixel.y))) * (1.0 - u_terminalVelocity);
    vec3 darkPanel = mix(u_base, u_mid, 0.66);
    vec3 panelA = mix(mix(mix(darkPanel, u_mid, step(0.5, colorIndexA)), u_light, step(1.5, colorIndexA)), u_accent, step(2.5, colorIndexA));
    vec3 panelB = mix(mix(mix(darkPanel, u_mid, step(0.5, colorIndexB)), u_light, step(1.5, colorIndexB)), u_accent, step(2.5, colorIndexB));
    vec3 panel = mix(panelA, panelB, fade);
    panel *= mix(0.95 + tone * 0.10, 0.90 + tone * 0.20, u_velocity);
    float streakHash = hash21(vec2(isSide ? 1.0 : 0.0, transCell) + 19.8);
    vec3 streakColor = mix(u_light, u_accent, step(0.45, streakHash));
    streakColor = mix(streakColor, u_mid, step(0.85, streakHash));
    panel = mix(panel, streakColor, u_terminalVelocity);
    // Satin plates: a soft sheen across each face, steady while it travels.
    panel *= 0.94 + 0.12 * (transFract * 0.6 + longFract * 0.4);
    panel += mix(panel, u_light, 0.5) * bevel * 0.22;
    // With music the plates rest a little darker, so the light has room to rise.
    panel *= 1.0 - u_presence * 0.36;
    // Light rings and bass reach some plates more than others, by their tone.
    vec3 lit = mix(panel, mix(u_light, u_accent, 0.35), 0.4) * (0.55 + tone * 0.9);
    panel += lit * light;
    return mix(u_base, panel, tileMask);
  }

  float ringLight(float depth) {
    float light = 0.0;
    for (int ring = 0; ring < 3; ring += 1) {
      float behind = depth - u_rings[ring].x;
      // A crisp front with a tail that stays behind it, toward the void.
      float front = behind < 0.0 ? exp(behind * 9.0) : exp(-behind * 3.2);
      light += front * u_rings[ring].y;
    }
    return light;
  }

  vec3 shadeTunnel(vec2 uvNorm) {
    float absX = abs(uvNorm.x);
    float absY = abs(uvNorm.y);
    float majorAxis = max(max(absX, absY), 0.0001);
    float depth = (1.0 / majorAxis) - 1.0;
    bool isSide = absX >= absY;
    vec2 gridPos;
    if (isSide) {
      // Every wall shares one exact longitudinal origin. The prior side-wall
      // aspect offset shifted its depth cuts away from the top/bottom cuts,
      // so the four perspective seams no longer met cleanly at the corners.
      gridPos = vec2(sign(uvNorm.x) * (3.5 + depth - u_flow), uvNorm.y * 3.5 / absX);
    } else {
      gridPos = vec2(uvNorm.x * u_aspect * 3.5 / absY, sign(uvNorm.y) * (3.5 + depth - u_flow));
    }
    // The perspective is exact, so one pixel's footprint is too; derivatives
    // would break along the four corners where the walls swap.
    float pixel = u_pixel * (depth + 1.0);
    vec2 footprint = isSide
      ? vec2(pixel * (depth + 1.0) / u_aspect, pixel * 3.5)
      : vec2(pixel * 3.5, pixel * (depth + 1.0));
    float light = ringLight(depth) * (1.05 + u_velocity * 0.65) + u_bass * 0.16;
    vec3 color = shadeGrid(gridPos, isSide, footprint, light);
    // Air in the tunnel: plates lose light with distance before the void.
    color = mix(u_base, color, mix(1.0, exp(-depth * 0.105), u_voidActive));
    float edge = smoothstep(1.25, 0.40, max(absX * 0.75, absY));
    color *= mix(1.0, 0.75 + edge * 0.35, u_velocity);
    float terminusVoid = smoothstep(0.12, 0.17, majorAxis);
    return color * mix(1.0, terminusVoid, u_voidActive);
  }

  // Water swallows light with distance and bends what is left into slow bands.
  vec3 underwater(vec3 color, vec2 point) {
    if (u_brake < 0.002) return color;
    float reach = clamp(1.0 - max(abs(point.x), abs(point.y)), 0.0, 1.0);
    float caustic = sin(point.x * 7.0 + u_drift * 1.6 + sin(point.y * 5.0 + u_drift) * 1.4)
      * sin(point.y * 6.0 - u_drift * 1.3 + sin(point.x * 4.0 - u_drift * 0.8) * 1.6);
    vec3 deep = mix(u_base, color * mix(vec3(1.0), u_mid + 0.35, 0.75), 0.62 - reach * 0.34);
    deep += color * u_light * pow(max(0.0, caustic), 3.0) * 0.55 * (1.0 - reach);
    return mix(color, deep, u_brake);
  }

  void main() {
    vec2 uv_norm = v_uv * 2.0 - 1.0;
    // The tunnel banks into the curve, rotated in square screen space so the
    // rectangle does not shear.
    vec2 banked = vec2(uv_norm.x * u_aspect, uv_norm.y);
    float bankCos = cos(u_bank);
    float bankSin = sin(u_bank);
    banked = vec2(banked.x * bankCos - banked.y * bankSin, banked.x * bankSin + banked.y * bankCos);
    uv_norm = vec2(banked.x / u_aspect, banked.y);
    // A shared depth warp bends all four walls together, preserving their seams.
    // The near field translates gently; the middle and far field bend further.
    float bendDepth = 1.0 - clamp(max(abs(uv_norm.x), abs(uv_norm.y)), 0.0, 1.0);
    uv_norm.x -= u_curve * (0.18 + 0.56 * bendDepth + 0.16 * bendDepth * bendDepth);
    // UNDERWATER: the corridor is pressed inward and seen through moving water.
    // The swell is a refraction of the walls themselves, not an overlay, and it
    // grows toward the viewer so the far end stays the fixed point.
    float near = max(abs(uv_norm.x), abs(uv_norm.y));
    uv_norm += u_brake * near * vec2(
      sin(uv_norm.y * 5.2 + u_drift * 2.3) * 0.030 + sin(uv_norm.y * 11.0 - u_drift * 1.7) * 0.010,
      sin(uv_norm.x * 4.4 - u_drift * 1.9) * 0.026
    );
    uv_norm *= 1.0 + u_brake * (0.16 + 0.05 * bendDepth);

    vec2 wallPixel = vec2(u_pixel * 3.5 / u_wallSize);
    bool insideWall = max(abs(uv_norm.x), abs(uv_norm.y)) <= u_wallSize;
    if (insideWall && u_wallOpacity > 0.995) {
      vec2 wallGrid = vec2(uv_norm.x * u_aspect, uv_norm.y) * (3.5 / u_wallSize);
      vec3 wall = shadeGrid(wallGrid, false, wallPixel, u_bass * 0.6);
      outColor = vec4(underwater(wall, uv_norm), 1.0);
      return;
    }
    vec3 color = shadeTunnel(uv_norm);
    if (insideWall && u_wallOpacity > 0.001) {
      vec2 wallGrid = vec2(uv_norm.x * u_aspect, uv_norm.y) * (3.5 / u_wallSize);
      color = mix(color, shadeGrid(wallGrid, false, wallPixel, u_bass * 0.6), u_wallOpacity);
    }
    outColor = vec4(underwater(color, uv_norm), 1.0);
  }
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Unknown shader compilation error";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function hashCell(column, row) {
  let value = (Math.trunc(column) * 73856093) ^ (Math.trunc(row) * 19349663);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return (value ^ (value >>> 16)) >>> 0;
}

function cssColor(rgb, alpha = 1) {
  return `rgb(${rgb.map((value) => Math.round(value * 255)).join(" ")} / ${alpha})`;
}

function smoothstep(minimum, maximum, value) {
  const normalized = Math.min(1, Math.max(0, (value - minimum) / (maximum - minimum)));
  return normalized * normalized * (3 - 2 * normalized);
}

function mixColor(from, to, amount) {
  return from.map((value, index) => value + (to[index] - value) * amount);
}

function drawCanvasFallback(context, canvas, pressure, visualVelocity, speedKmh, palette, flow, effect, curve = 0) {
  const ratio = aperturePixelRatio(window.devicePixelRatio, speedKmh);
  const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.fillStyle = cssColor(palette.base);
  context.fillRect(0, 0, width, height);

  const flatDark = mixColor(palette.base, palette.mid, 0.66);
  const flatColors = [flatDark, palette.mid, palette.light, palette.accent];
  const wall = apertureWall(speedKmh);

  // If at standstill or low speed, draw the end wall
  if (wall.proximity > 0.01) {
    const tileSize = (height / 7) * wall.size;
    const cols = Math.ceil(width / tileSize) + 2;
    const rows = 9;
    const centerX = width / 2;
    const centerY = height / 2;

    for (let c = -Math.floor(cols / 2); c <= Math.ceil(cols / 2); c += 1) {
      for (let r = -Math.floor(rows / 2); r <= Math.ceil(rows / 2); r += 1) {
        const px = centerX + (c - 0.5) * tileSize;
        const py = centerY + (r - 0.5) * tileSize;
        if (Math.abs(px - centerX) > (width / 2) * wall.size + tileSize) continue;
        if (Math.abs(py - centerY) > (height / 2) * wall.size + tileSize) continue;

        const colorIndex = hashCell(c + 50, r + 50) % flatColors.length;
        context.fillStyle = cssColor(flatColors[colorIndex], wall.luminance);
        context.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      }
    }
  }

  // Draw perspective bands if wall is receding
  if (wall.proximity < 0.99) {
    const centerX = width / 2;
    const centerY = height / 2;
    const terminalVelocity = smoothstep(118, 130, speedKmh);

    for (let ring = 0; ring < 7; ring += 1) {
      const z = ring + 1 - (flow % 1);
      if (z < 1.0 || z > 8.0) continue;
      const s = 1.0 / z;
      const ringW = width * s;
      const ringH = height * s;
      const ringColor = terminalVelocity > 0.5
        ? (ring % 2 === 0 ? palette.light : palette.accent)
        : flatColors[ring % flatColors.length];

      context.strokeStyle = cssColor(ringColor, 0.7);
      context.lineWidth = terminalVelocity > 0.5 ? 2 : 4;
      context.strokeRect(centerX + apertureCurveOffset(curve, 1 - s) * width * 0.5 - ringW / 2, centerY - ringH / 2, ringW, ringH);
    }
  }

  if (effect === "UNDERWATER") {
    context.fillStyle = cssColor(palette.base, 0.16);
    context.fillRect(0, 0, width, height);
  }
}

function startCanvasFallback(
  canvas,
  valuesRef,
  reducedMotion,
  onRenderer,
  onFrame,
  onRuntimeError,
) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    onRenderer("Aperture unavailable");
    onRuntimeError?.(new Error("APERTURE Canvas2D context is unavailable"));
    return undefined;
  }
  let animationFrame = 0;
  let stopped = false;
  let flow = 0;
  let curveSpring = { value: 0, velocity: 0 };
  let visualPressure = reducedMotion ? Math.min(valuesRef.current.pressure, 0.28) : valuesRef.current.pressure;
  let visualVelocity = speedToVisualVelocity(
    reducedMotion ? Math.min(valuesRef.current.speed, 20) : valuesRef.current.speed,
  );
  let wallSpring = { value: reducedMotion ? Math.min(valuesRef.current.speed, 20) : valuesRef.current.speed, velocity: 0 };
  let lastFrameAt = performance.now();
  let lastDrawAt = 0;
  onRenderer("Canvas2D · Aperture");

  const fail = (error) => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(animationFrame);
    onRenderer("Aperture unavailable");
    onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
  };

  const render = (now) => {
    if (stopped) return;
    try {
      if (now - lastDrawAt >= 1000 / 30) {
        const deltaSeconds = Math.min(0.05, Math.max(0, (now - lastFrameAt) / 1000));
        lastFrameAt = now;
        lastDrawAt = now;
        const nextPressure = reducedMotion ? Math.min(valuesRef.current.pressure, 0.28) : valuesRef.current.pressure;
        visualPressure += (nextPressure - visualPressure) * (nextPressure >= visualPressure ? 0.12 : 0.065);
        const nextVelocity = speedToVisualVelocity(
          reducedMotion ? Math.min(valuesRef.current.speed, 20) : valuesRef.current.speed,
        );
        visualVelocity += (nextVelocity - visualVelocity) * (nextVelocity >= visualVelocity ? 0.14 : 0.12);
        const nextWallSpeed = reducedMotion
          ? Math.min(valuesRef.current.speed, 20)
          : valuesRef.current.speed;
        wallSpring = advanceSpring(wallSpring, nextWallSpeed, APERTURE_WALL_SPRING, deltaSeconds);
        if (!reducedMotion) flow += deltaSeconds * aperturePressureToFlowRate(visualPressure, valuesRef.current.speed);
        curveSpring = advanceCurveSpring(curveSpring, apertureCurveTarget(valuesRef.current.getMotionSample?.(), valuesRef.current.speed, reducedMotion), deltaSeconds);
        drawCanvasFallback(
          context,
          canvas,
          visualPressure,
          visualVelocity,
          Math.max(0, wallSpring.value),
          valuesRef.current.theme.palette,
          flow,
          valuesRef.current.effect,
          curveSpring.value,
        );
        onFrame(now, 1000 / 30, "Canvas2D", canvas.width, canvas.height);
      }
      animationFrame = requestAnimationFrame(render);
    } catch (error) {
      fail(error);
    }
  };
  animationFrame = requestAnimationFrame(render);
  return () => {
    stopped = true;
    cancelAnimationFrame(animationFrame);
  };
}

export function FluxField({
  getMotionSample,
  getLiveSignal = null,
  pressure,
  speed,
  theme,
  reducedMotion,
  brake,
  effect,
  onRenderer,
  onFrame,
  onRuntimeError,
}) {
  const canvasRef = useRef(null);
  const valuesRef = useRef({ pressure, speed, theme, brake, effect, getMotionSample, getLiveSignal });
  valuesRef.current = { pressure, speed, theme, brake, effect, getMotionSample, getLiveSignal };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const probe = document.createElement("canvas");
    const webglAvailable = Boolean(probe.getContext("webgl2"));
    const gl = webglAvailable ? canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
    }) : null;
    if (!gl) {
      return startCanvasFallback(
        canvas,
        valuesRef,
        reducedMotion,
        onRenderer,
        onFrame,
        onRuntimeError,
      );
    }

    let program;
    let vertexShader;
    let fragmentShader;
    try {
      vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      program = gl.createProgram();
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || "Unknown shader link error");
      }
    } catch (error) {
      console.warn("[FluxField] WebGL2 shader setup failed", error);
      onRenderer("Aperture unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
      return undefined;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      aspect: gl.getUniformLocation(program, "u_aspect"),
      velocity: gl.getUniformLocation(program, "u_velocity"),
      wallSize: gl.getUniformLocation(program, "u_wallSize"),
      wallOpacity: gl.getUniformLocation(program, "u_wallOpacity"),
      terminalVelocity: gl.getUniformLocation(program, "u_terminalVelocity"),
      pixel: gl.getUniformLocation(program, "u_pixel"),
      bass: gl.getUniformLocation(program, "u_bass"),
      presence: gl.getUniformLocation(program, "u_presence"),
      drift: gl.getUniformLocation(program, "u_drift"),
      rings: gl.getUniformLocation(program, "u_rings"),
      voidActive: gl.getUniformLocation(program, "u_voidActive"),
      flow: gl.getUniformLocation(program, "u_flow"),
      curve: gl.getUniformLocation(program, "u_curve"),
      bank: gl.getUniformLocation(program, "u_bank"),
      brake: gl.getUniformLocation(program, "u_brake"),
      restRecolour: gl.getUniformLocation(program, "u_restRecolour"),
      base: gl.getUniformLocation(program, "u_base"),
      mid: gl.getUniformLocation(program, "u_mid"),
      light: gl.getUniformLocation(program, "u_light"),
      accent: gl.getUniformLocation(program, "u_accent"),
    };

    let animationFrame = 0;
    let stopped = false;
    let flow = 0;
    let curveSpring = { value: 0, velocity: 0 };
    let pixelRatio = null;
    let visualBrake = brake;
    let drift = 0;
    let rings = null;
    // The resting mosaic re-deals its colours on a slow discrete step. It only
    // advances while the vehicle is effectively stopped, so as soon as it moves
    // every tile's colour is fixed for as long as it stays in the scene.
    let restSeconds = 0;
    let restRecolour = 0;
    let visualPressure = reducedMotion ? Math.min(pressure, 0.28) : pressure;
    let visualVelocity = speedToVisualVelocity(reducedMotion ? Math.min(speed, 20) : speed);
    let wallSpring = { value: reducedMotion ? Math.min(speed, 20) : speed, velocity: 0 };
    let lastFrameAt = performance.now();
    let canvasCssWidth = Math.max(1, canvas.clientWidth);
    let canvasCssHeight = Math.max(1, canvas.clientHeight);
    const updateCanvasSize = () => {
      canvasCssWidth = Math.max(1, canvas.clientWidth);
      canvasCssHeight = Math.max(1, canvas.clientHeight);
    };
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(updateCanvasSize);
    resizeObserver?.observe(canvas);
    if (!resizeObserver) window.addEventListener("resize", updateCanvasSize);
    onRenderer("WebGL2 · Aperture");

    const fail = (error) => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(animationFrame);
      onRenderer("Aperture unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
    };

    const render = (now) => {
      if (stopped) return;
      try {
        const deltaSeconds = Math.min(0.05, Math.max(0, (now - lastFrameAt) / 1000));
        lastFrameAt = now;

        const currentSpeed = valuesRef.current.speed;
        const nextPressure = reducedMotion ? Math.min(valuesRef.current.pressure, 0.28) : valuesRef.current.pressure;
        const smoothing = apertureSmoothing(nextPressure >= visualPressure ? 0.12 : 0.065, deltaSeconds);
        visualPressure += (nextPressure - visualPressure) * smoothing;
        const nextVelocity = speedToVisualVelocity(
          reducedMotion ? Math.min(currentSpeed, 20) : currentSpeed,
        );
        const velocitySmoothing = apertureSmoothing(
          nextVelocity >= visualVelocity ? 0.14 : 0.12,
          deltaSeconds,
        );
        visualVelocity += (nextVelocity - visualVelocity) * velocitySmoothing;
        const nextWallSpeed = reducedMotion ? Math.min(currentSpeed, 20) : currentSpeed;
        wallSpring = advanceSpring(wallSpring, nextWallSpeed, APERTURE_WALL_SPRING, deltaSeconds);
        const visualWallSpeed = Math.max(0, wallSpring.value);
        // Flow integrates the same continuous speed, so tunnel pace never jumps per GPS sample.
        if (!reducedMotion) flow += deltaSeconds * aperturePressureToFlowRate(visualPressure, visualWallSpeed);

        if (currentSpeed < REST_RECOLOUR_SPEED_KMH) restSeconds += deltaSeconds;

        const ratio = aperturePixelRatio(window.devicePixelRatio, visualWallSpeed, pixelRatio);
        pixelRatio = ratio;
        const width = Math.max(1, Math.floor(canvasCssWidth * ratio));
        const height = Math.max(1, Math.floor(canvasCssHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }

        const { palette } = valuesRef.current.theme;
        const shaderControls = apertureShaderControls(
          visualWallSpeed,
        );

        gl.useProgram(program);
        gl.uniform1f(uniforms.aspect, width / height);
        gl.uniform1f(uniforms.velocity, visualVelocity);
        gl.uniform1f(uniforms.wallSize, shaderControls.wallSize);
        gl.uniform1f(uniforms.wallOpacity, shaderControls.wallOpacity);
        gl.uniform1f(uniforms.terminalVelocity, shaderControls.terminalVelocity);
        gl.uniform1f(uniforms.voidActive, shaderControls.voidActive);
        gl.uniform1f(uniforms.flow, flow);
        curveSpring = advanceCurveSpring(curveSpring, apertureCurveTarget(valuesRef.current.getMotionSample?.(), currentSpeed, reducedMotion), deltaSeconds);
        gl.uniform1f(uniforms.curve, curveSpring.value);
        gl.uniform1f(uniforms.bank, reducedMotion ? 0 : curveSpring.value * APERTURE_BANK_PER_CURVE);
        const live = valuesRef.current.getLiveSignal?.();
        // The detector already shapes braking; the renderer only hides its steps.
        const brakeTarget = Math.max(live?.brake ?? 0, valuesRef.current.brake);
        visualBrake += (brakeTarget - visualBrake) * (1 - Math.exp(-deltaSeconds / 0.05));
        if (!reducedMotion) drift += deltaSeconds;
        rings = advanceApertureRings(rings, live, deltaSeconds, !reducedMotion);
        gl.uniform1f(uniforms.brake, visualBrake);
        gl.uniform1f(uniforms.pixel, 2 / height);
        gl.uniform1f(uniforms.drift, drift);
        gl.uniform1f(uniforms.bass, reducedMotion ? 0 : live?.bass ?? 0);
        gl.uniform1f(uniforms.presence, reducedMotion ? 0 : live?.presence ?? 0);
        gl.uniform2fv(uniforms.rings, rings.rings);
        gl.uniform1f(uniforms.restRecolour, restSeconds);
        gl.uniform3fv(uniforms.base, palette.base);
        gl.uniform3fv(uniforms.mid, palette.mid);
        gl.uniform3fv(uniforms.light, palette.light);
        gl.uniform3fv(uniforms.accent, palette.accent);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        onFrame(now, 1000 / 60, "WebGL2", width, height);
        animationFrame = requestAnimationFrame(render);
      } catch (error) {
        fail(error);
      }
    };

    const onContextLost = (event) => {
      event.preventDefault();
      fail(new Error("APERTURE WebGL2 context lost"));
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    animationFrame = requestAnimationFrame(render);

    return () => {
      stopped = true;
      cancelAnimationFrame(animationFrame);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      resizeObserver?.disconnect();
      if (!resizeObserver) window.removeEventListener("resize", updateCanvasSize);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
    };
  }, [onFrame, onRenderer, onRuntimeError, reducedMotion]);

  return <canvas className="field-canvas" ref={canvasRef} aria-hidden="true" />;
}
