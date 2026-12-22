import { createManualEffectsGraph } from "../manual-effects-graph.js";
import {
  SOUNDTRACK_PLAYBACK_INVARIANTS,
  SOUNDTRACK_VEHICLE_MACROS,
} from "./playback-boundary.js";
import {
  applySoundtrackTransitionGains,
  sampleSoundtrackTransition,
} from "./transition-model.js";
import { UNDERWATER_OPEN_HZ } from "../underwater-model.js";
import {
  normalizeSoundtrackManualEffects,
  normalizeSoundtrackVehicleMacros,
  soundtrackEffectParameters,
} from "./effects-model.js";

export {
  normalizeSoundtrackManualEffects,
  normalizeSoundtrackVehicleMacros,
  soundtrackEffectParameters,
} from "./effects-model.js";

export const SOUNDTRACK_EFFECTS_SCHEMA = "sedicivalvole.soundtrack-effects.v1";
export const SOUNDTRACK_AUDIO_LATENCY_HINT = "playback";
/**
 * Braking and pads arrive at 25 Hz or faster, so this only has to hide the steps
 * between two updates. It was 80 ms: most of the wait before a brake was heard.
 */
const VEHICLE_GLIDE_SECONDS = 0.025;
/** 0.92, plus the 1.3 dB of automatic make-up the removed second limiter added. */
const SOUNDTRACK_MASTER_GAIN = 1.07;

const setParam = (param, value, context, seconds = 0.045) => {
  if (!param) return;
  const time = context?.currentTime ?? 0;
  try {
    param.cancelScheduledValues?.(time);
    param.setTargetAtTime?.(value, time, seconds);
    if (typeof param.setTargetAtTime !== "function") param.value = value;
  } catch {
    param.value = value;
  }
};

function createUnavailableController(reason = "web-audio-unavailable") {
  const mediaElements = new Map();
  let transitionFrame = null;
  let vehicleMaster = false;
  let vehicleMacros = normalizeSoundtrackVehicleMacros();
  let manualEffects = normalizeSoundtrackManualEffects();
  let destroyed = false;
  const getSnapshot = () => Object.freeze({
    schema: SOUNDTRACK_EFFECTS_SCHEMA,
    status: destroyed ? "destroyed" : "unavailable",
    reason,
    vehicleMaster,
    vehicleMacros,
    reactiveEffects: SOUNDTRACK_VEHICLE_MACROS,
    manualEffects,
    attachedMediaElements: mediaElements.size,
    playbackRate: SOUNDTRACK_PLAYBACK_INVARIANTS.playbackRate,
  });
  const controller = Object.freeze({
    attachMedia(key, media) {
      if (key && media) mediaElements.set(key, media);
      return getSnapshot();
    },
    detachMedia(key) { mediaElements.delete(key); return getSnapshot(); },
    getAudioContext: () => null,
    getClockTime: () => (globalThis.performance?.now?.() ?? Date.now()) / 1000,
    setImmediateTrackGains(gains = {}) {
      for (const [key, media] of mediaElements) {
        try { media.volume = Math.min(1, Math.max(0, Number(gains[key]) || 0)); } catch { /* best effort */ }
      }
      return Object.freeze({ ok: true, mode: "media-volume", reason: null });
    },
    applyTransition(state) {
      if (transitionFrame != null) {
        if (typeof globalThis.cancelAnimationFrame === "function") globalThis.cancelAnimationFrame(transitionFrame);
        else globalThis.clearTimeout?.(transitionFrame);
      }
      const tick = () => {
        const sampled = sampleSoundtrackTransition(state, controller.getClockTime());
        controller.setImmediateTrackGains(sampled.gains);
        if (sampled.status === "complete" || destroyed) {
          transitionFrame = null;
          return;
        }
        transitionFrame = typeof globalThis.requestAnimationFrame === "function"
          ? globalThis.requestAnimationFrame(tick)
          : globalThis.setTimeout?.(tick, 16);
      };
      tick();
      return Object.freeze({ ok: true, mode: "media-volume", reason: null });
    },
    resume: async () => getSnapshot(),
    setVehicleMaster(value) { vehicleMaster = value === true; return getSnapshot(); },
    setVehicleMacros(values) { vehicleMacros = normalizeSoundtrackVehicleMacros(values); return getSnapshot(); },
    setManualEffects(values) { manualEffects = normalizeSoundtrackManualEffects(values); return getSnapshot(); },
    getSnapshot,
    destroy() {
      destroyed = true;
      if (transitionFrame != null) {
        if (typeof globalThis.cancelAnimationFrame === "function") globalThis.cancelAnimationFrame(transitionFrame);
        else globalThis.clearTimeout?.(transitionFrame);
      }
      mediaElements.clear();
      return getSnapshot();
    },
  });
  return controller;
}

export function createSoundtrackEffectsController({
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
  audioContext = null,
} = {}) {
  if (!audioContext && typeof AudioContextClass !== "function") return createUnavailableController();
  let context;
  const ownsContext = !audioContext;
  try {
    // Soundtrack is continuous programme audio, not a live instrument. A
    // playback-sized output buffer gives vehicle Chromium more underrun margin
    // while WebGL is rendering and the mobile connection varies.
    context = audioContext ?? new AudioContextClass({ latencyHint: SOUNDTRACK_AUDIO_LATENCY_HINT });
  } catch (error) {
    return createUnavailableController(String(error?.message || "audio-context-failed").slice(0, 80));
  }

  const input = context.createGain();
  const underwaterOne = context.createBiquadFilter();
  const underwaterTwo = context.createBiquadFilter();
  const underwaterPressure = context.createBiquadFilter();
  const vehicleDry = context.createGain();
  const postVehicle = context.createGain();
  const vehicleSum = context.createGain();
  const manualGraph = createManualEffectsGraph(context);
  const output = context.createGain();
  const analyser = context.createAnalyser();
  const master = context.createGain();

  underwaterOne.type = "lowpass";
  underwaterTwo.type = "lowpass";
  underwaterPressure.type = "lowshelf";
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.58;
  master.gain.value = SOUNDTRACK_MASTER_GAIN;
  postVehicle.gain.value = 0;

  // At rest the recording takes the dry path untouched. The braking filters used
  // to stay in line, wide open: a 7 dB loss at 18 kHz for nothing.
  input.connect(vehicleDry);
  vehicleDry.connect(vehicleSum);
  input.connect(underwaterOne);
  underwaterOne.connect(underwaterTwo);
  underwaterTwo.connect(underwaterPressure);
  underwaterPressure.connect(postVehicle);
  postVehicle.connect(vehicleSum);
  vehicleSum.connect(manualGraph.input);
  // The performance graph already ends in the limiter. A second one here only
  // added its own 6 ms look-ahead and another round of gain riding.
  manualGraph.output.connect(output);
  output.connect(analyser);
  analyser.connect(master);
  master.connect(context.destination);

  const mediaSources = new Map();
  const meterBuffer = new Float32Array(analyser.fftSize);
  let vehicleMaster = false;
  let vehicleMacros = normalizeSoundtrackVehicleMacros();
  let manualEffects = normalizeSoundtrackManualEffects();
  let destroyed = false;
  let graphError = null;

  const glideOut = 0.03;
  let braking = false;
  const applyVehicle = () => {
    const values = soundtrackEffectParameters({ vehicleMaster, vehicleMacros, manualEffects });
    const next = values.underwaterCutoffHz < UNDERWATER_OPEN_HZ;
    if (next) {
      const glide = VEHICLE_GLIDE_SECONDS;
      setParam(underwaterOne.frequency, values.underwaterCutoffHz, context, glide);
      setParam(underwaterTwo.frequency, values.underwaterSecondCutoffHz, context, glide);
      setParam(underwaterOne.Q, values.underwaterResonance, context, glide);
      setParam(underwaterTwo.Q, values.underwaterSecondResonance, context, glide);
      setParam(underwaterPressure.gain, values.underwaterPressureGainDb, context, glide);
      setParam(postVehicle.gain, values.underwaterMakeupGain, context, glide);
    } else if (braking) {
      setParam(postVehicle.gain, 0, context, glideOut);
    }
    if (next !== braking) setParam(vehicleDry.gain, next ? 0 : 1, context, next ? 0.012 : glideOut);
    braking = next;
  };
  underwaterPressure.frequency.value = soundtrackEffectParameters().underwaterPressureFrequencyHz;
  applyVehicle();

  const ready = Promise.resolve();

  const getLevel = () => {
    if (destroyed) return 0;
    analyser.getFloatTimeDomainData(meterBuffer);
    let sum = 0;
    for (const sample of meterBuffer) sum += sample * sample;
    return Math.min(1, Math.sqrt(sum / meterBuffer.length) * 2.2);
  };
  const getSnapshot = () => Object.freeze({
    schema: SOUNDTRACK_EFFECTS_SCHEMA,
    status: destroyed ? "destroyed" : context.state,
    graphError,
    vehicleMaster,
    vehicleMacros,
    reactiveEffects: SOUNDTRACK_VEHICLE_MACROS,
    manualEffects,
    attachedMediaElements: mediaSources.size,
    playbackRate: SOUNDTRACK_PLAYBACK_INVARIANTS.playbackRate,
    level: getLevel(),
  });

  const controller = {
    context,
    ready,
    attachMedia(key, media) {
      if (destroyed || !key || !media || mediaSources.has(key)) return getSnapshot();
      try {
        const source = context.createMediaElementSource(media);
        const transitionGain = context.createGain();
        transitionGain.gain.value = 0;
        source.connect(transitionGain);
        transitionGain.connect(input);
        mediaSources.set(key, { media, source, transitionGain });
      } catch (error) {
        graphError = String(error?.message || "media-source-failed").slice(0, 80);
      }
      return getSnapshot();
    },
    detachMedia(key) {
      const record = mediaSources.get(key);
      if (record) {
        try { record.source.disconnect(); } catch { /* teardown is best effort */ }
        try { record.transitionGain.disconnect(); } catch { /* teardown is best effort */ }
        mediaSources.delete(key);
      }
      return getSnapshot();
    },
    async resume() {
      await ready;
      if (!destroyed && context.state === "suspended") await context.resume();
      return getSnapshot();
    },
    getAudioContext: () => context,
    getClockTime: () => context.currentTime,
    setImmediateTrackGains(gains = {}) {
      const at = context.currentTime;
      for (const [key, record] of mediaSources) {
        const gain = Math.min(1, Math.max(0, Number(gains[key]) || 0));
        try {
          record.transitionGain.gain.cancelScheduledValues(at);
          record.transitionGain.gain.setValueAtTime(gain, at);
        } catch {
          record.transitionGain.gain.value = gain;
        }
      }
      return Object.freeze({ ok: true, mode: "audio-param", reason: null });
    },
    applyTransition(state) {
      const params = Object.fromEntries(
        [...mediaSources].map(([key, record]) => [key, record.transitionGain.gain]),
      );
      const result = applySoundtrackTransitionGains(state, params);
      return Object.freeze({ ...result, mode: "audio-param" });
    },
    setVehicleMaster(value) { vehicleMaster = value === true; applyVehicle(); return getSnapshot(); },
    setVehicleMacros(values) { vehicleMacros = normalizeSoundtrackVehicleMacros(values); applyVehicle(); return getSnapshot(); },
    setManualEffects(values) { manualEffects = normalizeSoundtrackManualEffects(values); manualGraph.set(manualEffects); return getSnapshot(); },
    getLevel,
    getSnapshot,
    destroy() {
      if (destroyed) return getSnapshot();
      destroyed = true;
      for (const key of [...mediaSources.keys()]) controller.detachMedia(key);
      manualGraph.destroy();
      input.disconnect();
      underwaterOne.disconnect();
      underwaterTwo.disconnect();
      underwaterPressure.disconnect();
      vehicleDry.disconnect();
      postVehicle.disconnect();
      vehicleSum.disconnect();
      output.disconnect();
      analyser.disconnect();
      master.disconnect();
      if (ownsContext) void context.close?.();
      return getSnapshot();
    },
  };
  return Object.freeze(controller);
}
