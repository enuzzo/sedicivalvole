// BASALT 12 — WebGL2 renderer.
//
// Two draw calls. The first draws every visible column from one instanced mesh:
// a six-triangle top, the three walls that can face the camera and, only while
// there is water, their reflection. Each wall ends at the top of the stone in
// front of it, so nothing hidden is drawn, and rows arrive near to far, so the
// depth test rejects the rest. The second draw fills what is left: sky, and the
// water surface when the car brakes.
//
// Edges, gaps and light are analytic and measured in pixels, with four-sample
// antialiasing for silhouettes. There are no textures and no later passes.

import { advanceCurveSpring, visualCurveTarget } from "../../motion/aperture-curve.js";
import {
  advanceBasaltResponse, advanceBasaltRings, BASALT_BEND, BASALT_EPICENTRE, BASALT_EYE, BASALT_FOG, BASALT_ROW,
  BASALT_STRIDE, basaltColours, basaltProfile, basaltRingShape, basaltView, createBasaltField, createBasaltRings,
} from "./basalt-model.js";

const SHARED = `
  const float ROW = ${BASALT_ROW.toFixed(7)};
  const float EYE = ${BASALT_EYE.toFixed(4)};
  float fogAt(float d) { return smoothstep(${BASALT_FOG.start.toFixed(1)}, ${BASALT_FOG.end.toFixed(1)}, d); }
  float riseAt(float d) { return 2.9 * smoothstep(15.0, 44.0, d); }
`;

const COLUMN_VERTEX = `#version 300 es
  precision highp float;
  precision highp int;
  // part: 0 top, 1 wall, 2 reflected wall | edge or wall index | which end | 0 centre or foot, 1 rim or crown
  layout(location = 0) in vec4 a_vertex;
  layout(location = 1) in vec4 a_cell;
  layout(location = 2) in vec4 a_stone;
  layout(location = 3) in vec4 a_around;
  uniform vec4 u_view;
  uniform vec4 u_road;
  uniform vec4 u_light;
  uniform int u_baseRow;
  uniform float u_water;
  out vec4 v_shape;
  out vec4 v_glow;
  out vec3 v_stone;
  ${SHARED}
  const vec2 CORNERS[7] = vec2[7](vec2(0., -2.), vec2(1., -1.), vec2(1., 1.), vec2(0., 2.), vec2(-1., 1.), vec2(-1., -1.), vec2(0., -2.));

  // Corners are shared by three columns, so all three move them the same way.
  vec2 cornerShift(ivec2 id) {
    uint h = uint(id.x) * 0x27d4eb2du ^ uint(id.y) * 0x165667b1u;
    h = (h ^ (h >> 15)) * 0x85ebca6bu;
    h ^= h >> 13;
    return (vec2(float(h & 1023u), float((h >> 10) & 1023u)) / 1023.0 - 0.5) * 0.2;
  }

  void main() {
    int part = int(a_vertex.x);
    int row = u_baseRow + int(a_cell.y);
    int odd = row & 1;
    float d = a_cell.y * ROW - u_road.x;
    vec2 centre = vec2(a_cell.x + 0.5 * float(odd), d);
    ivec2 lattice = ivec2(2 * int(a_cell.x) + odd, 3 * row);
    float h = a_cell.z;
    float surface = u_water + riseAt(d);
    float k = u_road.y;
    float drift = centre.x + k * d * d * 0.5 - k * d * 6.0;

    int edge = int(a_vertex.y);
    if (part > 0) edge = edge == 0 ? 0 : edge == 1 ? 5 : drift > 0.0 ? 4 : 1;
    float around = edge == 0 ? a_around.x : edge == 1 ? a_around.y : edge == 2 ? a_around.z
      : edge == 3 ? a_around.w : edge == 4 ? a_stone.z : a_stone.w;

    vec2 a = CORNERS[edge], b = CORNERS[edge + 1];
    a = a * vec2(0.5, ROW / 3.0) + cornerShift(lattice + ivec2(a));
    b = b * vec2(0.5, ROW / 3.0) + cornerShift(lattice + ivec2(b));
    vec2 along = normalize(b - a);
    vec2 normal = vec2(along.y, -along.x);

    vec2 local;
    float y = h, foot = min(around, h);
    if (part == 0) {
      local = a_vertex.w < 0.5 ? vec2(0.0) : a_vertex.z < 0.5 ? a : b;
      v_shape = vec4(a_vertex.w < 0.5 ? 0.5 : 0.0, around - h, h - surface, 0.0);
    } else {
      foot = max(foot, surface);
      local = a_vertex.z < 0.5 ? a : b;
      y = mix(foot, h, a_vertex.w);
      v_shape = vec4(y - foot, h - y, y - surface, float(part));
      if (part == 2) y = 2.0 * surface - y;
    }

    float fog = fogAt(d);
    // One low light from the left. It rakes: only what stands above the stones on its way is lit.
    vec2 sun = u_light.xy;
    vec2 ground = centre + local;
    vec2 lamp = vec2(ground.x + 9.0, (d - 15.0) * 0.42);
    float reach = 1.0 / (1.0 + dot(lamp, lamp) * dot(lamp, lamp) * 0.0005) * smoothstep(2.0, 8.0, d) * (1.0 - smoothstep(17.0, 36.0, d));
    // A stone that stands clear of its neighbours catches far more of a raking light.
    float low = min(min(min(a_around.x, a_around.y), min(a_around.z, a_around.w)), min(a_stone.z, a_stone.w));
    float proud = smoothstep(0.25, 1.5, h - low);
    reach = 0.07 * proud * (1.0 - fog) + reach * (0.5 + 0.8 * proud);
    float facing = part == 0 ? 0.46 + 0.5 * dot(local, sun) : 1.25 * max(0.0, dot(normal, sun));
    float lit = part == 0 ? smoothstep(-0.25, 0.5, h - a_stone.x) : (part == 1 ? y : 2.0 * surface - y) - a_stone.x;
    v_glow = vec4(a_cell.w, lit, facing * reach, (max(0.0, dot(normal, sun)) + 0.28) * (0.2 + 1.5 * reach));
    v_stone = vec3(0.72 + 0.56 * a_stone.y + (part == 0 ? 0.32 : 0.34 * dot(normal, vec2(-0.45, -0.6))), fog, d);

    vec2 at = vec2(ground.x + k * ground.y * ground.y * 0.5 - k * ground.y * 6.0,
      ground.y * (1.0 - clamp(k * ground.x, -0.3, 0.3)));
    float depth = max(at.y, 0.05);
    vec2 clip = vec2(at.x * u_view.x, (y - EYE) * u_view.y);
    clip.y += u_view.z * depth;
    float bank = u_road.z, aspect = u_view.y / u_view.x;
    clip = vec2(clip.x * cos(bank) + clip.y * sin(bank) / aspect, clip.y * cos(bank) - clip.x * sin(bank) * aspect);
    gl_Position = vec4(clip, depth * 1.02696 - 1.62157, depth);
  }
`;

const COLUMN_FRAGMENT = `#version 300 es
  precision highp float;
  in vec4 v_shape;
  in vec4 v_glow;
  in vec3 v_stone;
  uniform vec3 u_sky, u_stone, u_key, u_ember, u_waterColour;
  uniform float u_ambient, u_wet, u_clock;
  out vec4 outColor;

  // A line of real width that keeps its light, not its width, once it is thinner than a pixel.
  float line(float at, float width, float pixel) {
    return (1.0 - smoothstep(width - pixel * 0.5, width + pixel * 0.7, at)) * min(1.0, width * 1.6 / pixel);
  }

  void main() {
    float pixel = max(fwidth(v_shape.x), 1e-4);
    float fog = v_stone.y, ember = v_glow.x;
    vec3 colour = u_stone * v_stone.x * u_ambient;
    if (v_shape.w < 0.5) {
      float lower = smoothstep(0.02, 0.4, -v_shape.y);
      float edge = line(v_shape.x, 0.02, pixel);
      colour += u_key * v_glow.y * v_glow.z;
      // Bevel on the side that falls away; a gap on the side that meets another stone.
      colour += u_key * edge * lower * v_glow.w * (0.35 + 0.65 * v_glow.y) * 1.15;
      float gap = line(v_shape.x, 0.018, pixel) * (1.0 - lower);
      colour *= 1.0 - 0.62 * gap;
      colour += u_ember * ember * (gap + (1.0 - lower) * 0.2 * exp(-v_shape.x * 13.0)) + u_key * gap * ember * ember * 0.16;
      colour = mix(colour, u_waterColour, u_wet * (1.0 - smoothstep(0.0, 0.22, v_shape.z)));
    } else {
      float foot = v_shape.x;
      colour *= 1.0 - 0.62 * exp(-foot * 2.1);
      colour += u_key * v_glow.z * smoothstep(-0.7, 0.5, v_glow.y);
      colour += u_key * line(v_shape.y, 0.02, max(fwidth(v_shape.y), 1e-4)) * v_glow.w * 0.8 * smoothstep(0.08, 0.4, foot + v_shape.y);
      float slit = line(foot, 0.024, pixel);
      colour += u_ember * ember * (slit * 0.95 + 0.46 * exp(-foot * 3.4) * smoothstep(0.1, 0.8, foot + v_shape.y)) + u_key * slit * ember * ember * 0.16;
      if (u_wet > 0.0) {
        float above = v_shape.z;
        if (v_shape.w > 1.5) {
          float broken = 0.72 + 0.28 * sin(above * 21.0 + v_stone.z * 5.0 - u_clock * 2.6);
          colour = mix(u_waterColour, colour * broken, 0.62 * exp(-above * 0.55));
        } else {
          colour *= mix(1.0, 0.55, u_wet * (1.0 - smoothstep(0.0, 0.3, above)));
          colour += mix(u_key, u_waterColour, 0.3) * line(above, 0.03, max(fwidth(above), 1e-4)) * u_wet * 0.42;
        }
      }
    }
    colour = mix(colour, u_sky, fog);
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    outColor = vec4(colour + grain / 255.0, 1.0);
  }
`;

const REST_VERTEX = `#version 300 es
  out vec2 v_screen;
  void main() {
    v_screen = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
    gl_Position = vec4(v_screen, 1.0, 1.0);
  }
`;

const REST_FRAGMENT = `#version 300 es
  precision highp float;
  in vec2 v_screen;
  uniform vec4 u_view;
  uniform vec4 u_road;
  uniform vec3 u_sky, u_key, u_waterColour;
  uniform float u_water, u_wet, u_clock, u_day;
  uniform vec4 u_rings[2];
  out vec4 outColor;
  ${SHARED}
  void main() {
    float aspect = u_view.y / u_view.x, bank = u_road.z;
    vec2 p = vec2(v_screen.x * cos(bank) - v_screen.y * sin(bank) / aspect, v_screen.y * cos(bank) + v_screen.x * sin(bank) * aspect);
    float slope = (u_view.z - p.y) / u_view.y;
    // The sky is nearly black and lifts by a breath toward the horizon.
    vec3 colour = u_sky * (0.62 + 0.38 * exp(-max(0.0, -slope) * 9.0)) * (1.0 + u_day * 0.5 * max(0.0, -slope));
    if (u_wet > 0.0 && slope > 0.004) {
      // Where this ray meets the water, which climbs with the ground: four Newton steps.
      float d = min((EYE - u_water) / slope, 32.0);
      for (int i = 0; i < 4; i++) {
        float t = clamp((d - 15.0) / 29.0, 0.0, 1.0);
        d = clamp(d + (EYE - u_water - riseAt(d) - slope * d) / (slope + 0.6 * t * (1.0 - t)), 0.5, 60.0);
      }
      float x = p.x / u_view.x * d - u_road.y * (d * d * 0.5 - d * 6.0);
      float along = d + u_road.w;
      // Patches of moving water, and inside them thin bent ripples that catch the light.
      float patches = sin(x * 0.35 - along * 0.8 + u_clock * 0.7) * sin(x * 0.52 + along * 0.47 - u_clock * 0.5);
      float ripple = sin(along * 8.0 + x * 0.7 + 1.9 * sin(x * 0.8 + along * 0.6 + u_clock * 0.8) - u_clock * 2.2);
      float soft = 1.0 / (1.0 + fwidth(along) * fwidth(along) * 60.0);
      float mirror = pow(1.0 - slope / sqrt(1.0 + slope * slope), 6.0);
      vec3 water = u_waterColour * (0.62 + 0.75 * mirror + 0.12 * ripple * soft);
      float left = 1.0 / (1.0 + (x + 9.0) * (x + 9.0) * 0.02);
      water += u_key * left * smoothstep(0.45, 1.0, ripple) * smoothstep(0.05, 0.7, patches) * soft * 0.3;
      for (int i = 0; i < 2; i++) {
        float off = abs(length(vec2(x, d - u_rings[i].z)) - u_rings[i].x);
        water += u_key * u_rings[i].y * 0.34 * (exp(-off * off * 60.0) + 0.3 * exp(-off * off * 5.0)) * smoothstep(2.0, 9.0, d);
      }
      colour = mix(colour, mix(water, u_sky, fogAt(d)), min(1.0, u_wet * 6.0));
    }
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    outColor = vec4(colour + grain / 255.0, 1.0);
  }
`;

/** One column: triangles are ordered top, walls, reflection, so the last part is drawn only over water. */
export function buildColumnMesh() {
  const vertices = [], indices = [];
  for (let edge = 0; edge < 6; edge += 1) {
    const first = vertices.length / 4;
    vertices.push(0, edge, 0, 0, 0, edge, 0, 1, 0, edge, 1, 1);
    indices.push(first, first + 1, first + 2);
  }
  const wall = (part, index) => {
    const first = vertices.length / 4;
    vertices.push(part, index, 0, 0, part, index, 1, 0, part, index, 0, 1, part, index, 1, 1);
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  };
  for (let index = 0; index < 3; index += 1) wall(1, index);
  const dryCount = indices.length;
  for (let index = 0; index < 3; index += 1) wall(2, index);
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), dryCount };
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`BASALT shader: ${info}`);
  }
  return shader;
}

function link(gl, vertexSource, fragmentSource) {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`BASALT program: ${info}`);
  }
  const uniforms = {};
  for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i -= 1) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name.replace("[0]", "")] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

/** Probed on a throwaway canvas: a surface asked for WebGL2 can never fall back to Canvas2D. */
export function basaltWebglAvailable() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

export function createBasaltRenderer(canvas, { palette, daylight = 0 }) {
  const gl = canvas.getContext("webgl2", {
    alpha: false, antialias: true, depth: true, powerPreference: "high-performance", preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  const columns = link(gl, COLUMN_VERTEX, COLUMN_FRAGMENT);
  const rest = link(gl, REST_VERTEX, REST_FRAGMENT);
  const mesh = buildColumnMesh();
  const field = createBasaltField();
  const columnVao = gl.createVertexArray(), restVao = gl.createVertexArray();
  const meshBuffer = gl.createBuffer(), indexBuffer = gl.createBuffer(), instanceBuffer = gl.createBuffer();
  gl.bindVertexArray(columnVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
  for (let i = 0; i < 3; i += 1) {
    gl.enableVertexAttribArray(1 + i);
    gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, BASALT_STRIDE * 4, i * 16);
    gl.vertexAttribDivisor(1 + i, 1);
  }
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  let colours = basaltColours(palette, daylight);
  let day = daylight;
  let response = null;
  let rings = createBasaltRings();
  let curveSpring = { value: 0, velocity: 0 };
  let width = Math.max(1, canvas.width), height = Math.max(1, canvas.height);
  let disposed = false;
  const ringUniform = new Float32Array(8);

  return {
    label: "WebGL2 · Basalt columns",

    setPalette(nextPalette, nextDaylight = day) {
      day = nextDaylight;
      colours = basaltColours(nextPalette, day);
    },

    resize(nextWidth, nextHeight) {
      width = Math.max(1, Math.floor(nextWidth));
      height = Math.max(1, Math.floor(nextHeight));
      canvas.width = width;
      canvas.height = height;
    },

    render({ speedKmh, deltaSeconds, reducedMotion, effect, motionSample, live = null }) {
      if (disposed) return;
      curveSpring = advanceCurveSpring(curveSpring, visualCurveTarget(motionSample, speedKmh, reducedMotion), deltaSeconds);
      const curve = curveSpring.value;
      response = advanceBasaltResponse(response, { speedKmh, live, effect, reducedMotion }, deltaSeconds);
      const profile = basaltProfile(response.speedKmh, reducedMotion);
      rings = advanceBasaltRings(rings, live, deltaSeconds, { travelRate: profile.travelRate, reducedMotion });
      const view = basaltView({ profile, width, height, water: response.water });
      field.update({ response, rings: rings.rings, curve, profile, ...view });

      const wet = field.waterLevel < -8 ? 0 : Math.min(1, response.water * 1.2);
      const bank = reducedMotion ? 0 : curve * 0.05;
      // The light swings across the faces as the road turns.
      const azimuth = 0.32 - curve * 0.85;
      const setShared = ({ uniforms }) => {
        gl.uniform4f(uniforms.u_view, view.focal / view.aspect, view.focal, view.horizon, 0);
        gl.uniform4f(uniforms.u_road, field.offset, curve * BASALT_BEND, bank, response.travel % 1000);
        gl.uniform3fv(uniforms.u_sky, colours.sky);
        gl.uniform3fv(uniforms.u_key, colours.key);
        gl.uniform3fv(uniforms.u_waterColour, colours.water);
        gl.uniform1f(uniforms.u_water, field.waterLevel);
        gl.uniform1f(uniforms.u_wet, wet);
        gl.uniform1f(uniforms.u_clock, response.clock % 1000);
      };

      gl.viewport(0, 0, width, height);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      gl.useProgram(columns.program);
      gl.bindVertexArray(columnVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, field.instances, gl.STREAM_DRAW, 0, field.count * BASALT_STRIDE);
      setShared(columns);
      gl.uniform4f(columns.uniforms.u_light, -Math.cos(azimuth), Math.sin(azimuth), 0, 0);
      gl.uniform1i(columns.uniforms.u_baseRow, field.baseRow);
      gl.uniform3fv(columns.uniforms.u_stone, colours.stone);
      gl.uniform3fv(columns.uniforms.u_ember, colours.ember);
      gl.uniform1f(columns.uniforms.u_ambient, 1 + 0.22 * day);
      gl.drawElementsInstanced(gl.TRIANGLES, wet > 0 ? mesh.indices.length : mesh.dryCount, gl.UNSIGNED_SHORT, 0, field.count);

      gl.useProgram(rest.program);
      gl.bindVertexArray(restVao);
      setShared(rest);
      gl.uniform1f(rest.uniforms.u_day, day);
      const newest = [...rings.rings].filter((ring) => ring.age < ring.life).sort((a, b) => a.age - b.age);
      for (let i = 0; i < 2; i += 1) {
        const shape = newest[i] ? basaltRingShape(newest[i]) : { radius: 0, amplitude: 0 };
        ringUniform[i * 4] = shape.radius;
        ringUniform[i * 4 + 1] = shape.amplitude;
        ringUniform[i * 4 + 2] = BASALT_EPICENTRE - (newest[i]?.drift ?? 0);
      }
      gl.uniform4fv(rest.uniforms.u_rings, ringUniform);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const buffer of [meshBuffer, indexBuffer, instanceBuffer]) gl.deleteBuffer(buffer);
      gl.deleteVertexArray(columnVao);
      gl.deleteVertexArray(restVao);
      gl.deleteProgram(columns.program);
      gl.deleteProgram(rest.program);
    },
  };
}
