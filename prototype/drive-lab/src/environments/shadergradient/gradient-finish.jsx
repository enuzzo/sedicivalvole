import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

const vertexShader = /* glsl */ `
out vec2 v_uv;
void main() {
  v_uv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = /* glsl */ `
in vec2 v_uv;
out vec4 outColour;
uniform sampler2D u_field;
uniform vec3 u_ground;
uniform vec3 u_glow;
uniform float u_reveal;
uniform float u_grade;
uniform float u_grain;
uniform float u_dust;
uniform vec3 u_hollow;
uniform vec3 u_crest;

const vec3 LIGHT = vec3(0.2126, 0.7152, 0.0722);

// Bring a colour back inside the screen's range: negative channels settle softly
// at zero, and an excess loses saturation instead of clipping one channel.
vec3 withinRange(vec3 colour) {
  colour = 0.5 * (colour + sqrt(colour * colour + 0.004));
  float light = clamp(dot(colour, LIGHT), 0.0, 0.92);
  vec3 away = colour - light;
  float over = max(away.r, max(away.g, away.b)) / (1.0 - light);
  float over2 = over * over, over4 = over2 * over2;
  return light + away * pow(1.0 + over4 * over4, -0.125);
}

// The cosmic shader adds hues of its own. Keep its light and lead the hue home.
vec3 inPalette(vec3 colour) {
  float light = dot(max(colour, 0.0), LIGHT);
  vec3 home = mix(u_hollow, u_crest, smoothstep(0.06, 0.42, light));
  return mix(colour, home * light / max(dot(home, LIGHT), 0.04), u_grade);
}

// The cosmic shader scatters stars thinner than one sample: each lights a single
// pixel and reads as dust. Compare with the second brightest of four neighbours two
// texels away, as far as a filtered dot reaches: an edge or a ridge has two on its
// own side. A star lifts all three channels at once, so a fold's own colour passes.
vec4 withoutDust(vec4 field) {
  vec2 reach = 2.0 / vec2(textureSize(u_field, 0));
  vec3 right = texture(u_field, v_uv + vec2(reach.x, 0.0)).rgb, left = texture(u_field, v_uv - vec2(reach.x, 0.0)).rgb;
  vec3 above = texture(u_field, v_uv + vec2(0.0, reach.y)).rgb, below = texture(u_field, v_uv - vec2(0.0, reach.y)).rgb;
  vec3 second = max(min(max(right, left), max(above, below)), max(min(right, left), min(above, below)));
  vec3 excess = field.rgb - second;
  float star = smoothstep(0.002, 0.012, min(excess.r, min(excess.g, excess.b)));
  return vec4(field.rgb - excess * star, field.a);
}

void main() {
  vec4 field = texture(u_field, v_uv);
  if (u_dust > 0.5) field = withoutDust(field);
  vec2 centred = v_uv - vec2(0.5, 0.52);
  vec3 ground = u_ground + u_glow * exp(-dot(centred, centred) * 5.0);
  vec3 colour = withinRange(inPalette(field.rgb / max(field.a, 0.004)));
  colour = mix(ground, colour, field.a * u_reveal);
  // One fine monochrome grain at the panel's own pixels; it also hides the 8-bit steps.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float speck = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
  colour += (grain - 0.5) / 255.0 + (speck - 0.5) * 0.028 * u_grain * (0.35 + colour * (1.0 - colour) * 2.6);
  outColour = vec4(colour, 1.0);
}`;

/** Samples the driver can resolve for a half-float target. Two are enough for fold edges and keep shared memory quiet. */
function resolvableSamples(gl) {
  const context = gl.getContext();
  const offered = context.getInternalformatParameter?.(context.RENDERBUFFER, context.RGBA16F, context.SAMPLES);
  return Math.min(2, offered?.[0] ?? 0);
}

/** How each study is finished: hue led home, grain, size of the scene target, two samples per pixel, isolated dots removed. */
export const GRADIENT_FINISH = Object.freeze({
  waterPlane: Object.freeze({ grade: 0, grain: 1, scale: 1, smooth: true, dust: false }),
  // The upstream plane is one segment wide; its long strips hatch faintly without more grain.
  plane: Object.freeze({ grade: 0, grain: 2.4, scale: 1, smooth: true, dust: false }),
  // The cosmic shader is heavy and its mesh dense: multisampling would shade it again on every triangle edge.
  sphere: Object.freeze({ grade: 0.6, grain: 1, scale: 0.9, smooth: false, dust: true }),
});

/**
 * Replaces the upstream grain chain (a composer and a halftone pass of about a
 * hundred texture reads per pixel) with one read per pixel. The upstream scene is
 * rendered untouched into a target that keeps colours beyond the screen's range,
 * then finished once on the canvas.
 */
export function GradientFinish({ stops, type }) {
  const gl = useThree((state) => state.gl);
  const { grade, grain, scale, smooth, dust } = GRADIENT_FINISH[type];
  const pass = useMemo(() => {
    const wide = gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float");
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: wide ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: !smooth ? 0 : wide ? resolvableSamples(gl) : 2,
      generateMipmaps: false,
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        u_field: { value: target.texture },
        u_ground: { value: new THREE.Vector3() },
        u_glow: { value: new THREE.Vector3() },
        u_reveal: { value: 0 },
        u_grade: { value: 0 },
        u_grain: { value: 1 },
        u_dust: { value: 0 },
        u_hollow: { value: new THREE.Vector3() },
        u_crest: { value: new THREE.Vector3() },
      },
    });
    const triangle = new THREE.Mesh(geometry, material);
    triangle.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(triangle);
    return { target, geometry, material, scene, camera: new THREE.Camera(), age: 0 };
  }, [gl, smooth]);
  useEffect(() => () => {
    pass.target.dispose();
    pass.geometry.dispose();
    pass.material.dispose();
  }, [pass]);

  // A positive priority hands the frame to this callback: the scene is drawn once, here.
  useFrame(({ scene, camera, size }, deltaSeconds) => {
    const width = Math.max(1, Math.round(size.width * scale));
    const height = Math.max(1, Math.round(size.height * scale));
    if (pass.target.width !== width || pass.target.height !== height) pass.target.setSize(width, height);
    pass.age += Math.min(0.1, Math.max(0, deltaSeconds));
    const { uniforms } = pass.material;
    // The upstream camera takes a few frames to reach its study; the field appears once it is there.
    const rise = Math.min(1, pass.age / 0.7);
    uniforms.u_reveal.value = rise * rise * (3 - 2 * rise);
    uniforms.u_grade.value = grade;
    uniforms.u_grain.value = grain;
    uniforms.u_dust.value = dust ? 1 : 0;
    uniforms.u_hollow.value.fromArray(stops.hollow);
    uniforms.u_crest.value.fromArray(stops.crest);
    uniforms.u_ground.value.fromArray(stops.hollow).multiplyScalar(0.4);
    uniforms.u_glow.value.fromArray(stops.crest).multiplyScalar(0.3);
    gl.setRenderTarget(pass.target);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(pass.scene, pass.camera);
  }, 1);
  return null;
}
