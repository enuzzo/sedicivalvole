import { ROAD_SPEED_CEILING_KMH } from "../../signal-model.js";
import {
  advanceResponse,
  audioMacroAmount,
  createResponseDefinition,
} from "../../response-mapping.js";

export const PRTCL_SOURCE_COMMIT = "2a22f33b975e2c40b7ee0bdd2d1acb4cee4f5060";
export const PRTCL_POINT_SCALE_CEILING_KMH = 100;

export const PRTCL_TYPES = Object.freeze({
  frequency: Object.freeze({
    id: "frequency",
    label: "FRACTAL",
    fullLabel: "Fractal Frequency",
    particleCount: 24000,
    pointSize: 0.43,
  }),
  axiom: Object.freeze({
    id: "axiom",
    label: "AXIOM",
    fullLabel: "Axiom",
    particleCount: 37000,
    pointSize: 0.93,
  }),
});

export const DEFAULT_PRTCL_SETTINGS = Object.freeze({ type: "frequency" });

const TYPE_IDS = Object.freeze(Object.keys(PRTCL_TYPES));
const PRTCL_MACRO_IDS = Object.freeze(["underwater"]);
export const PRTCL_MACRO_ATTACK_SECONDS = 0.12;
export const PRTCL_MACRO_RELEASE_SECONDS = 0.28;

export function createPrtclMacroResponse({
  attackSeconds = PRTCL_MACRO_ATTACK_SECONDS,
  releaseSeconds = PRTCL_MACRO_RELEASE_SECONDS,
} = {}) {
  return createResponseDefinition({
    input: [0, 1],
    output: [0, 1],
    attackSeconds,
    releaseSeconds,
  });
}

const DEFAULT_PRTCL_MACRO_RESPONSE = createPrtclMacroResponse();

function clamp(value, minimum = 0, maximum = 1) {
  return Math.min(maximum, Math.max(minimum, Number(value) || 0));
}

export function normalizePrtclSettings(value) {
  return {
    type: TYPE_IDS.includes(value?.type) ? value.type : DEFAULT_PRTCL_SETTINGS.type,
  };
}

export function nextPrtclTypeId(typeId) {
  const index = TYPE_IDS.indexOf(typeId);
  if (index < 0) return DEFAULT_PRTCL_SETTINGS.type;
  return TYPE_IDS[(index + 1) % TYPE_IDS.length];
}

export function prtclMacroTargets({ effect = null, macroSnapshot = null } = {}) {
  const hasSnapshot = macroSnapshot != null;
  return Object.freeze(PRTCL_MACRO_IDS.map((macroId) => (
    hasSnapshot
      ? audioMacroAmount(macroSnapshot, macroId)
      : effect === macroId.toUpperCase() ? 1 : 0
  )));
}

export function createPrtclMacroTransitionState(capturedAtMs = 0) {
  return Object.freeze({
    value: Object.freeze([0]),
    target: Object.freeze([0]),
    capturedAtMs,
  });
}

export function advancePrtclMacroTransition(
  previousState,
  targets,
  capturedAtMs,
  response = DEFAULT_PRTCL_MACRO_RESPONSE,
) {
  const safeTargets = Array.from(targets ?? [], (value) => clamp(value));
  const target = safeTargets.length === PRTCL_MACRO_IDS.length
    ? safeTargets
    : [0];
  const current = Array.from(previousState?.value ?? [0]);
  const previousAt = Number(previousState?.capturedAtMs) || 0;
  const now = Math.max(previousAt, Number(capturedAtMs) || 0);
  const values = current.map((value, index) => {
    return advanceResponse(
      response,
      { value, target: value, capturedAtMs: previousAt },
      target[index],
      now,
    ).value;
  });
  return Object.freeze({
    value: Object.freeze(values),
    target: Object.freeze(target),
    capturedAtMs: now,
  });
}

/**
 * PRTCL keeps the two live signals independent. Road speed owns scale, depth,
 * and travel; the score meter owns only colour animation and luminous pulse.
 * The three macro effects then reshape that authored response without adding a
 * generic intensity slider to the driving surface.
 */
export function prtclMotionProfile({
  speedKmh = 0,
  audioLevel = 0,
  beat = 0,
  bass = 0,
  effect = null,
  macroSnapshot = null,
  macroAmounts = null,
  reducedMotion = false,
} = {}) {
  const roadEnergy = clamp(speedKmh, 0, ROAD_SPEED_CEILING_KMH) / ROAD_SPEED_CEILING_KMH;
  const pointScaleEnergy = clamp(speedKmh, 0, PRTCL_POINT_SCALE_CEILING_KMH)
    / PRTCL_POINT_SCALE_CEILING_KMH;
  const colourEnergy = reducedMotion ? 0 : clamp(audioLevel);
  const [underwater] = macroAmounts == null
    ? prtclMacroTargets({ effect, macroSnapshot })
    : Array.from(macroAmounts, (value) => clamp(value));
  const motionScale = 1 - underwater * 0.54;
  const naturalPointScale = 0.82 + pointScaleEnergy * 0.66;
  const naturalFormScale = 0.68 + pointScaleEnergy * 0.47;
  const collapse = 1 - underwater;
  // An onset swells the points and lights the crests; the road alone still owns
  // how large the form is.
  const accent = reducedMotion ? 0 : clamp(beat) * collapse;

  return {
    roadEnergy,
    colourEnergy,
    accent,
    swell: reducedMotion ? 0 : clamp(bass) * collapse,
    pointScale: naturalPointScale * (0.275 + collapse * 0.725),
    formScale: naturalFormScale * (0.225 + collapse * 0.775),
    depthScale: (0.86 + roadEnergy * 0.36) * (0.38 + collapse * 0.62),
    travelRate: reducedMotion ? 0 : (0.42 + roadEnergy * 1.34) * motionScale,
    pulse: reducedMotion ? 0 : colourEnergy * (1 - underwater * 0.42),
    brightness: 1 - underwater * 0.28,
    spreadScale: 0.34 + collapse * 0.66,
    underwater,
  };
}

/**
 * Speed reaches the field in steps, up to twenty a second. A critically damped
 * spring turns them into one continuous growth of the form, a tenth of a second
 * behind the road.
 */
export function advancePrtclSpeed(state, targetKmh, seconds) {
  const target = Number.isFinite(targetKmh) ? targetKmh : 0;
  if (!state) return { value: target, velocity: 0 };
  const omega = 18;
  const dt = clamp(seconds, 0, 0.1);
  const offset = state.value - target;
  const impulse = (state.velocity + omega * offset) * dt;
  const decay = Math.exp(-omega * dt);
  return { value: target + (offset + impulse) * decay, velocity: (state.velocity - omega * impulse) * decay };
}

/**
 * Where the light on the ground sits. It follows the form into a bend, answers
 * each onset, and gathers behind the collapsed form while the car brakes.
 */
export function prtclBackdrop({ typeId, profile, roadCurve = 0, aspect = 1.286 }) {
  const wide = typeId === "axiom";
  const gathered = 1 - profile.underwater * 0.42;
  return {
    heart: [0.5 + roadCurve * (wide ? 0.05 : 0.11), wide ? 0.6 - profile.underwater * 0.05 : 0.5],
    reach: [(wide ? 1.05 : 0.72 / Math.max(0.5, aspect) * 1.286) * gathered, (wide ? 0.46 : 0.78) * gathered],
    gain: 1 + profile.accent * 0.45 + profile.underwater * 0.9,
  };
}
