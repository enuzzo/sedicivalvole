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
  apertureShutter,
  apertureSmoothing,
  apertureWall,
  advanceApertureRings,
} from "./aperture-model.js";

export { APERTURE_TUNING, WALL_APPROACH_SPEED_KMH, apertureReadout, apertureWall };

/** Below this the vehicle counts as standing still for recolouring. */
const REST_RECOLOUR_SPEED_KMH = 1;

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
  uniform float u_shutter;
  uniform float u_brake;
  uniform float u_bass;
  uniform float u_presence;
  uniform float u_drift;
  uniform vec2 u_rings[3];
  uniform float u_curve;
  uniform float u_bank;
  uniform float u_restRecolour;
  uniform float u_restSettle;
  uniform vec3 u_base;
  uniform vec3 u_mid;
  uniform vec3 u_light;
  uniform vec3 u_accent;

  in vec2 v_uv;
  out vec4 outColor;

  // Plates down each side wall. Ceiling and floor take the nearest whole number
  // for the screen, so every wall ends on a joint and the four corners close.
  const float SIDE_LANES = 7.0;
  // Half-width of a joint. One step of depth is 3.5 plates long, so the same
  // physical gap across the tunnel is 3.5 times thinner in depth units.
  const float JOINT = 0.085;
  const float DEPTH_JOINT = 0.032;

  float hash21(vec2 point) {
    point = fract(point * vec2(123.34, 456.21));
    point += vec2(dot(point, point + vec2(45.32)));
    return fract(point.x * point.y);
  }

  // The exact share of a box "width" wide that is plate, not joint, when its
  // centre lies "edge" from the nearest joint. It stays right below one pixel,
  // so far joints dim evenly instead of sparkling.
  float plateCover(float edge, float joint, float width) {
    float reach = 0.5 * width;
    return 1.0 - clamp((min(edge + reach, joint) - max(edge - reach, -joint)) / width, 0.0, 1.0);
  }

  // Dark plates are the field, white and accent plates the figures on it.
  vec3 plateColour(float pick) {
    if (pick < 0.33) return mix(u_base, u_mid, 0.62);
    if (pick < 0.59) return u_mid;
    return pick < 0.79 ? u_light : u_accent;
  }

  float ringLight(float depth) {
    float light = 0.0;
    for (int ring = 0; ring < 3; ring += 1) {
      float behind = depth - u_rings[ring].x;
      // A crisp front with a tail that stays behind it, toward the void.
      light += exp(behind < 0.0 ? behind * 7.0 : behind * -2.6) * u_rings[ring].y;
    }
    return light;
  }

  // One lit plate wall. "cover" is plate against joint; light passes behind the
  // plates, so the joints carry it whole and each plate answers in its own colour.
  vec3 lightPlate(vec3 plate, float cover, float light) {
    plate *= 1.0 - u_presence * 0.2;
    plate += (plate * 1.15 + u_light * 0.035) * light;
    vec3 joint = u_base + mix(u_accent, u_light, 0.45) * min(1.0, light * light) * 0.55;
    return mix(joint, plate, cover);
  }

  // The standing mosaic, and the end wall it becomes as it backs away.
  vec3 shadeWall(vec2 point, float lanes) {
    vec2 grid = (point / u_wallSize * 0.5 + 0.5) * vec2(lanes, SIDE_LANES);
    vec2 id = floor(grid);
    vec2 inside = fract(grid);
    float pixel = u_pixel * 0.5 * SIDE_LANES / u_wallSize;
    float seed = hash21(id + vec2(8.0, 29.0));
    float turn = u_restRecolour / 4.5 + seed;
    float deal = floor(turn);
    float fade = smoothstep(0.80, 1.0, fract(turn));
    // Moving off completes every half-made change, so no mixed colour travels.
    fade = mix(fade, step(0.5, fade), u_restSettle);
    vec3 plate = plateColour(hash21(id + vec2(41.0, 13.0) + deal + step(0.5, fade)));
    // A change is a flap turning over: the plate closes to a line and opens in
    // its next colour, so two colours are never mixed into a third.
    float open = max(0.03, abs(2.0 * fade - 1.0));
    plate *= 0.55 + 0.45 * open;
    inside.y = (inside.y - 0.5) / open + 0.5;
    vec2 edge = min(inside, 1.0 - inside) * vec2(1.0, open);
    vec2 plateEdge = clamp((edge - JOINT * vec2(1.0, open)) / pixel + 0.5, 0.0, 1.0);
    float cover = plateEdge.x * plateEdge.y;
    float tone = fract(seed * 57.31);
    // Lit from above: a satin fall down each plate and one across the wall.
    plate *= (0.90 + tone * 0.12) * (0.93 + 0.13 * inside.y) * (0.95 + 0.07 * point.y);
    float line = 1.6 * pixel;
    float lip = clamp((inside.y - (1.0 - JOINT - line)) / pixel, 0.0, 1.0) - 0.5 * clamp((JOINT + line - inside.y) / pixel, 0.0, 1.0);
    plate += (plate * 0.5 + 0.02) * lip * smoothstep(0.12, 0.03, pixel);
    // A beat opens from the middle, whole plates at a time, at the radius it
    // would have in the tunnel: the same light, seen on a closed door.
    vec2 centre = abs((id + 0.5) / vec2(lanes, SIDE_LANES) * 2.0 - 1.0) * u_wallSize;
    float light = ringLight(1.0 / max(0.09, max(centre.x, centre.y)) - 1.0) * 0.62 + u_bass * 0.15;
    return lightPlate(plate, cover, light) * mix(1.0, exp(0.13 - 0.13 / u_wallSize), u_voidActive);
  }

  // One wall of the tunnel. "size" is the half-size of the opening at this depth.
  vec3 shadeTunnel(float across, float size, float wall, float lanes) {
    float depth = 1.0 / size - 1.0;
    float lane = (across * 0.5 + 0.5) * lanes;
    // Every wall shares one exact longitudinal origin, so the cuts across
    // ceiling, floor and sides meet at the corners.
    float along = 3.5 + depth - u_flow;
    float step_ = floor(along);
    float inside = along - step_;
    float laneId = floor(lane) + wall * 23.0;
    float laneInside = fract(lane);
    // One pixel in plate units; along the road the open shutter adds its travel.
    float lanePixel = u_pixel * 0.5 * SIDE_LANES / size;
    float blur = u_pixel / (size * size * (wall < 2.0 ? u_aspect : 1.0)) + u_shutter;

    float seed = hash21(vec2(laneId, step_) + vec2(8.0, 29.0));
    float edge = min(inside, 1.0 - inside);
    // The shutter also carries one plate's colour into the next.
    float spill = clamp(0.5 - edge / blur, 0.0, 0.5);
    float nextSeed = hash21(vec2(laneId, step_ + (inside > 0.5 ? 1.0 : -1.0)) + vec2(8.0, 29.0));
    vec3 plate = plateColour(fract(seed * 91.7)) * (0.86 + 0.2 * seed);
    if (spill > 0.0) plate = mix(plate, plateColour(fract(nextSeed * 91.7)) * (0.86 + 0.2 * nextSeed), spill);

    // Near the ceiling speed each lane becomes one band of light in one colour;
    // the plates survive as its changing strength.
    float laneSeed = hash21(vec2(laneId, 19.8));
    vec3 band = laneSeed < 0.42 ? u_light : (laneSeed < 0.8 ? u_accent : u_mid);
    plate = mix(plate, band * (0.24 + 0.95 * mix(seed, nextSeed, spill)), u_terminalVelocity);

    // Each plate is a louvre: brighter at the edge that leads toward the viewer.
    plate *= 1.12 - 0.34 * mix(inside, inside > 0.5 ? 0.0 : 1.0, spill);
    float joint = mix(JOINT, 0.15, u_terminalVelocity);
    float cover = plateCover(min(laneInside, 1.0 - laneInside), joint, lanePixel)
      * plateCover(edge, DEPTH_JOINT, blur);
    float lip = clamp((DEPTH_JOINT + 0.02 - inside) / 0.02, 0.0, 1.0) * smoothstep(0.09, 0.03, blur);
    plate += (plate * 0.55 + 0.03) * lip;

    float light = ringLight(depth) * (0.95 + u_velocity * 0.5) + u_bass * 0.2;
    vec3 colour = lightPlate(plate, cover, light);
    // The box has a floor, sides and a ceiling, and its corners hold shadow.
    float corner = across * across;
    corner *= corner;
    colour *= (wall < 2.0 ? 0.90 : (wall < 2.5 ? 0.72 : 1.04)) * (1.0 - 0.40 * corner * corner);
    // Air: plates lose light with distance and are gone before the void.
    colour = mix(u_base * 0.6, colour, mix(1.0, exp(-depth * 0.15), u_voidActive));
    colour *= mix(1.0, 0.72 + 0.34 * smoothstep(1.2, 0.5, size), u_velocity);
    return colour * mix(1.0, smoothstep(0.122, 0.18, size), u_voidActive);
  }

  // Water swallows the light with distance and returns it in slow, thin nets.
  // The nets lie on the walls, in the walls' own perspective.
  vec3 underwater(vec3 colour, vec2 net, float size) {
    net += vec2(u_drift * 0.35, -u_drift * 0.5);
    float ripple = abs(sin(net.x + 1.7 * sin(net.y + u_drift * 0.5)) + sin(net.y * 1.3 + 1.4 * sin(net.x * 0.8 - u_drift * 0.7)));
    float caustic = exp(-ripple * 3.6);
    float reach = smoothstep(0.10, 0.6, size);
    vec3 deep = mix(u_base + u_mid * 0.05, colour * (u_mid * 0.8 + 0.40), 0.3 + 0.6 * reach);
    deep += (colour * 1.2 + mix(u_mid, u_light, 0.2) * 0.09) * caustic * reach;
    return mix(colour, deep, u_brake);
  }

  // How far the opening at "travel" (0 at the viewer, 1 at the end) has slid sideways.
  float curveOffset(float travel) {
    return u_curve * (0.18 + travel * (0.56 + 0.16 * travel));
  }

  void main() {
    vec2 point = v_uv * 2.0 - 1.0;
    // The tunnel banks into the curve, rotated in square screen space so the
    // rectangle does not shear.
    float bankCos = cos(u_bank);
    float bankSin = sin(u_bank);
    point.x *= u_aspect;
    point = vec2(point.x * bankCos - point.y * bankSin, point.x * bankSin + point.y * bankCos);
    point.x /= u_aspect;
    if (u_brake > 0.002) {
      // UNDERWATER: the corridor is pressed inward and seen through moving water.
      // The swell refracts the walls themselves and grows toward the viewer, so
      // the far end stays the fixed point.
      float near = max(abs(point.x), abs(point.y));
      point += u_brake * near * vec2(
        sin(point.y * 5.2 + u_drift * 2.3) * 0.030 + sin(point.y * 11.0 - u_drift * 1.7) * 0.010,
        sin(point.x * 4.4 - u_drift * 1.9) * 0.026
      );
      point *= 1.0 + u_brake * (0.21 - 0.05 * near);
    }

    float lanes = max(3.0, floor(SIDE_LANES * u_aspect + 0.5));
    // Every opening stays an upright rectangle and only slides sideways with
    // depth, so a bend is a true curve and the corners stay closed. Ceiling and
    // floor give the depth directly; a side wall solves the same offset for it.
    float size = abs(point.y);
    float centred = point.x - curveOffset(1.0 - size);
    float wall = point.y > 0.0 ? 2.0 : 3.0;
    float across = centred / max(size, 0.0001);
    if (abs(centred) > size) {
      float side = sign(centred);
      float a = -side * 0.16 * u_curve;
      float b = 1.0 - side * 0.56 * u_curve;
      float c = side * (point.x - 0.18 * u_curve) - 1.0;
      size = 1.0 + 2.0 * c / (b + sqrt(max(0.0, b * b - 4.0 * a * c)));
      across = point.y / max(size, 0.0001);
      wall = side > 0.0 ? 0.0 : 1.0;
    }
    size = max(size, 0.0001);

    vec2 onWall = vec2(point.x - curveOffset(1.0 - u_wallSize), point.y);
    bool insideWall = u_wallOpacity > 0.001 && max(abs(onWall.x), abs(onWall.y)) <= u_wallSize;
    vec3 colour = insideWall && u_wallOpacity > 0.995
      ? vec3(0.0)
      : shadeTunnel(across, size, wall, wall < 2.0 ? SIDE_LANES : lanes);
    if (insideWall) colour = mix(colour, shadeWall(onWall, lanes), u_wallOpacity);
    if (u_brake > 0.002) colour = insideWall
      ? underwater(colour, onWall / u_wallSize * 2.6, 1.0)
      : underwater(colour, vec2(across * 2.6 + wall * 1.7, 2.9 / size), size);
    // Half a step of ordered noise keeps the long gradients free of bands.
    float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
    outColor = vec4(colour + (grain - 0.5) / 255.0, 1.0);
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

function mixColor(from, to, amount) {
  return from.map((value, index) => value + (to[index] - value) * amount);
}

/**
 * The same plates, lanes and depth as the shader, filled as flat shapes: no
 * shutter, no light and no water, at half the frame rate.
 */
function drawCanvasFallback(context, canvas, speedKmh, palette, flow, effect, curve = 0) {
  const ratio = aperturePixelRatio(window.devicePixelRatio, speedKmh);
  const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const { wallSize, wallOpacity, voidActive } = apertureShaderControls(speedKmh);
  const colours = [mixColor(palette.base, palette.mid, 0.62), palette.mid, palette.light, palette.accent];
  const sideLanes = 7;
  const lanes = Math.max(3, Math.round(sideLanes * width / height));
  const joint = 0.085;
  // An opening of half-size "size", slid sideways by the bend at its depth.
  const spot = (x, y, size) => [
    (x * size + apertureCurveOffset(curve, 1 - Math.min(1, size))) * width / 2 + width / 2,
    height / 2 - y * size * height / 2,
  ];
  const plate = (corners, colour) => {
    context.fillStyle = cssColor(colour);
    context.beginPath();
    for (const [x, y] of corners) context.lineTo(x, y);
    context.fill();
  };

  context.fillStyle = cssColor(palette.base);
  context.fillRect(0, 0, width, height);
  if (wallSize < 0.999) {
    const first = Math.floor(-flow);
    for (let step = first; step <= first + 7; step += 1) {
      const near = Math.max(-0.4, step + 0.032 + flow);
      const far = Math.min(7, step + 0.968 + flow);
      if (far <= near) continue;
      const nearSize = 1 / (1 + near);
      const farSize = 1 / (1 + far);
      const air = 1 - voidActive * (1 - Math.exp(-near * 0.22));
      for (let wall = 0; wall < 4; wall += 1) {
        const count = wall < 2 ? sideLanes : lanes;
        const shade = air * [0.9, 0.9, 0.72, 1][wall];
        for (let lane = 0; lane < count; lane += 1) {
          const from = (lane + joint) / count * 2 - 1;
          const to = (lane + 1 - joint) / count * 2 - 1;
          const at = (across, size) => (wall === 0 ? spot(1, across, size) : wall === 1 ? spot(-1, across, size)
            : spot(across, wall === 2 ? 1 : -1, size));
          const colour = colours[hashCell(lane + wall * 23 + 50, step + 5000) % colours.length];
          plate([at(from, nearSize), at(to, nearSize), at(to, farSize), at(from, farSize)], mixColor(palette.base, colour, shade));
        }
      }
    }
  }
  if (wallOpacity > 0.005) {
    // The end wall is a closed door: nothing behind it shows through its joints.
    plate([spot(-1, -1, wallSize), spot(1, -1, wallSize), spot(1, 1, wallSize), spot(-1, 1, wallSize)], palette.base);
    for (let column = 0; column < lanes; column += 1) {
      for (let row = 0; row < sideLanes; row += 1) {
        const x0 = (column + joint) / lanes * 2 - 1;
        const x1 = (column + 1 - joint) / lanes * 2 - 1;
        const y0 = (row + joint) / sideLanes * 2 - 1;
        const y1 = (row + 1 - joint) / sideLanes * 2 - 1;
        const colour = colours[hashCell(column + 50, row + 50) % colours.length];
        plate([spot(x0, y0, wallSize), spot(x1, y0, wallSize), spot(x1, y1, wallSize), spot(x0, y1, wallSize)],
          mixColor(palette.base, colour, wallOpacity));
      }
    }
  }

  if (effect === "UNDERWATER") {
    context.fillStyle = cssColor(palette.base, 0.42);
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
        const nextWallSpeed = reducedMotion
          ? Math.min(valuesRef.current.speed, 20)
          : valuesRef.current.speed;
        wallSpring = advanceSpring(wallSpring, nextWallSpeed, APERTURE_WALL_SPRING, deltaSeconds);
        if (!reducedMotion) flow += deltaSeconds * aperturePressureToFlowRate(visualPressure, valuesRef.current.speed);
        curveSpring = advanceCurveSpring(curveSpring, apertureCurveTarget(valuesRef.current.getMotionSample?.(), valuesRef.current.speed, reducedMotion), deltaSeconds);
        drawCanvasFallback(
          context,
          canvas,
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
      restSettle: gl.getUniformLocation(program, "u_restSettle"),
      shutter: gl.getUniformLocation(program, "u_shutter"),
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
    let restSettle = !reducedMotion && speed < REST_RECOLOUR_SPEED_KMH ? 0 : 1;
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
        const flowRate = reducedMotion ? 0 : aperturePressureToFlowRate(visualPressure, visualWallSpeed);
        flow += deltaSeconds * flowRate;

        // A plate turning over is motion: reduced motion keeps the mosaic still.
        const resting = !reducedMotion && currentSpeed < REST_RECOLOUR_SPEED_KMH;
        if (resting) restSeconds += deltaSeconds;
        restSettle += ((resting ? 0 : 1) - restSettle) * (1 - Math.exp(-deltaSeconds / 0.18));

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
        gl.uniform1f(uniforms.restSettle, restSettle);
        gl.uniform1f(uniforms.shutter, apertureShutter(flowRate, shaderControls.terminalVelocity));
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
