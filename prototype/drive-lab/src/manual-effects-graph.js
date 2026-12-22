const clamp01 = (value) => Number.isFinite(value)
  ? Math.min(1, Math.max(0, value))
  : 0;

export const MANUAL_EFFECT_IDS = Object.freeze([
  "flanger",
  "reverb",
  "underwater",
  "phaser",
  "bitcrush",
  "bassDrive",
  "radioCut",
  "highCut",
]);

export const normalizeManualEffects = (values = {}) => Object.freeze(Object.fromEntries(
  MANUAL_EFFECT_IDS.map((id) => [id, clamp01(values[id])]),
));

const performanceCurve = (value) => Math.pow(value, 0.58);
// The three tone effects are clean fourth-order Butterworth filters: two
// cascaded biquads at the same cutoff with linear Q 0.5412 and 1.3066. They
// replace the earlier parallel dry/wet blend and waveshaper drive, which smeared
// phase and crackled instead of cutting a band. Web Audio interprets lowpass and
// highpass Q in decibels, so the values below are 20·log10 of those linear Qs.
export const BUTTERWORTH_FOURTH_ORDER_Q = Object.freeze([-5.3329, 2.3226]);
// Tone filters are serial. The dry path only exists as a bypass for exact zero,
// crossfaded over the first two slider percent while the cutoff is still out of band.
const toneEngage = (value) => {
  const normalized = clamp01(value / 0.02);
  return normalized * normalized * (3 - 2 * normalized);
};
const exponentialRange = (start, end, amount) => start * Math.pow(end / start, amount);
const stuntCurve = (value) => {
  const normalized = clamp01((value - 0.82) / 0.18);
  return normalized * normalized * (3 - 2 * normalized);
};

// Loudness each effect adds or takes on its own, in dB: up to the pad's own hit
// and beyond it. An effect must change the sound, not the volume: uncorrected,
// PHASER clipped, UNDERWATER came up 5 LU and REVERB dropped 8. The three band
// effects are left alone, because removing energy is what they do.
const LEVEL_TRIM_DB = Object.freeze({
  flanger: [-1, 0],
  reverb: [2.2, 3.4],
  underwater: [-4, -2.2],
  phaser: [-5.2, 1],
});
const levelTrim = (id, shaped, stunt) => {
  const trim = LEVEL_TRIM_DB[id];
  return trim ? 10 ** ((trim[0] * shaped[id] + trim[1] * stunt[id]) / 20) : 1;
};

export function manualEffectParameters(values = {}) {
  const manual = normalizeManualEffects(values);
  const shaped = Object.freeze(Object.fromEntries(
    MANUAL_EFFECT_IDS.map((id) => [id, performanceCurve(manual[id])]),
  ));
  const stunt = Object.freeze(Object.fromEntries(
    MANUAL_EFFECT_IDS.map((id) => [id, stuntCurve(manual[id])]),
  ));
  const {
    flanger, reverb, underwater, phaser, bitcrush, bassDrive, radioCut, highCut,
  } = shaped;
  return Object.freeze({
    manual,
    shaped,
    stunt,
    flangerDry: Math.max(0.2, 1 - flanger * 0.18 - stunt.flanger * 0.62),
    flangerWet: flanger * 0.88 + stunt.flanger * 0.22,
    flangerDelaySeconds: 0.0012 + flanger * 0.0048,
    flangerModulationSeconds: flanger * 0.0038 + stunt.flanger * 0.0007,
    flangerFeedback: flanger * 0.56 + stunt.flanger * 0.12,
    flangerRateHz: 0.18 + flanger * 0.34 + stunt.flanger * 0.48,
    reverbDry: Math.max(0.29, 1 - reverb * 0.26 - stunt.reverb * 0.45),
    reverbWet: reverb * 0.9 + stunt.reverb * 0.2,
    // No dry signal is left at the authored hit: a quarter of it used to remain,
    // and its untouched highs are what made the effect easy to miss.
    manualUnderwaterDry: Math.max(0, 1 - underwater * 1.32),
    manualUnderwaterWet: Math.min(1, underwater * 1.32) * 0.8 + stunt.underwater * 0.1,
    manualUnderwaterCutoffHz: exponentialRange(18_000, 460, underwater) * (1 - stunt.underwater * 0.52),
    manualUnderwaterSecondCutoffHz: exponentialRange(20_000, 720, underwater) * (1 - stunt.underwater * 0.52),
    manualUnderwaterResonance: 0.7 + underwater * 3.8 + stunt.underwater * 2.5,
    manualUnderwaterPressureGainDb: underwater * 8,
    manualUnderwaterMakeupGain: 0.9 + underwater * 0.12 - stunt.underwater * 0.52,
    manualUnderwaterTextureDrive: stunt.underwater * 4,
    phaserDry: Math.max(0.2, 1 - phaser * 0.24 - stunt.phaser * 0.56),
    phaserWet: phaser * 0.96 + stunt.phaser * 0.1,
    // The sweep stays above 0 Hz up to the authored hit: a stage pushed below it
    // sticks at the bottom and lets a burst through on the way back.
    phaserCenterHz: 420 + phaser * 880 + stunt.phaser * 800,
    phaserModulationHz: phaser * 980 + stunt.phaser * 1_000,
    phaserRateHz: 0.12 + phaser * 0.72 + stunt.phaser * 0.7,
    phaserFeedback: phaser * 0.48 + stunt.phaser * 0.12,
    bitcrushDry: Math.max(0, 1 - bitcrush * 0.92 - stunt.bitcrush * 0.08),
    bitcrushWet: bitcrush,
    levelTrim: Object.freeze(Object.fromEntries(
      MANUAL_EFFECT_IDS.map((id) => [id, levelTrim(id, shaped, stunt)]),
    )),
    bitcrushLevels: Math.max(4, Math.round(64 - bitcrush * 56 - stunt.bitcrush * 4)),
    bitcrushToneHz: exponentialRange(16_000, 3_400, bitcrush) * (1 - stunt.bitcrush * 0.68),
    bassDriveDry: 1 - toneEngage(manual.bassDrive),
    bassDriveWet: toneEngage(manual.bassDrive),
    bassCutHz: exponentialRange(18, 720, bassDrive) * (1 + stunt.bassDrive * 1.5),
    bassCutResonance: BUTTERWORTH_FOURTH_ORDER_Q[1] + stunt.bassDrive * 4,
    radioCutDry: 1 - toneEngage(manual.radioCut),
    radioCutWet: toneEngage(manual.radioCut),
    radioCutHighpassHz: exponentialRange(18, 1_000, radioCut) * (1 + stunt.radioCut * 0.2),
    radioCutLowpassHz: exponentialRange(20_000, 2_600, radioCut) * (1 - stunt.radioCut * 0.3),
    radioCutPresenceDb: radioCut * 4 + stunt.radioCut * 2,
    radioCutResonance: BUTTERWORTH_FOURTH_ORDER_Q[1] + stunt.radioCut * 2,
    highCutDry: 1 - toneEngage(manual.highCut),
    highCutWet: toneEngage(manual.highCut),
    highCutCutoffHz: exponentialRange(20_000, 900, highCut) * (1 - stunt.highCut * 0.55),
    highCutResonance: BUTTERWORTH_FOURTH_ORDER_Q[1] + stunt.highCut * 4,
  });
}

// Time constants. A pad must be heard at once: from rest the wet branch is
// silent, so its processors jump straight to the played setting and only the
// dry/wet crossfade ramps. While an effect is already playing every parameter
// glides, short enough to follow a finger and long enough not to zip.
const ENGAGE_SECONDS = 0.009;
const GLIDE_SECONDS = 0.02;
const RELEASE_SECONDS = 0.03;

const setParam = (param, value, context, seconds = GLIDE_SECONDS) => {
  if (!param) return;
  const time = context?.currentTime ?? 0;
  try {
    param.cancelScheduledValues?.(time);
    if (seconds === 0 && typeof param.setValueAtTime === "function") param.setValueAtTime(value, time);
    else param.setTargetAtTime?.(value, time, seconds);
    if (typeof param.setTargetAtTime !== "function") param.value = value;
  } catch {
    param.value = value;
  }
};

// Soundtrack and Play the Road share one AudioContext, so they share the room.
const impulses = new WeakMap();
function sharedImpulse(context) {
  if (!impulses.has(context)) impulses.set(context, makeImpulse(context));
  return impulses.get(context);
}

function makeImpulse(context, seconds = 2.65) {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let seed = 0x6d2b79f5 ^ (channel * 0x9e3779b9);
    for (let index = 0; index < length; index += 1) {
      seed = Math.imul(seed ^ (seed >>> 15), seed | 1);
      seed ^= seed + Math.imul(seed ^ (seed >>> 7), seed | 61);
      const noise = (((seed ^ (seed >>> 14)) >>> 0) / 0xffffffff) * 2 - 1;
      const envelope = (1 - index / length) ** 2.35;
      data[index] = noise * envelope;
    }
  }
  return buffer;
}

function makeQuantizedCurve(levels) {
  const curve = new Float32Array(4_097);
  const steps = Math.max(2, levels - 1);
  for (let index = 0; index < curve.length; index += 1) {
    const value = index / (curve.length - 1) * 2 - 1;
    curve[index] = Math.round(value * steps) / steps;
  }
  return curve;
}

function makeDriveCurve(amount) {
  const curve = new Float32Array(4_097);
  const drive = Math.max(0, amount);
  const normalizer = drive > 0 ? Math.tanh(drive) : 1;
  for (let index = 0; index < curve.length; index += 1) {
    const value = index / (curve.length - 1) * 2 - 1;
    curve[index] = drive > 0 ? Math.tanh(value * drive) / normalizer : value;
  }
  return curve;
}

// Transfer curves are rebuilt only for a setting not seen before: a drag used to
// allocate two 4,097-point curves on every pointer move, whatever it moved.
const curves = new Map();
function cachedCurve(kind, setting, make) {
  const key = `${kind}:${setting}`;
  if (!curves.has(key)) curves.set(key, make(setting));
  return curves.get(key);
}

/** Creates one identical eight-effect performance chain in any AudioContext. */
export function createManualEffectsGraph(context) {
  const input = context.createGain();

  const flangerDry = context.createGain();
  const flangerDelay = context.createDelay(0.02);
  const flangerWet = context.createGain();
  const flangerFeedback = context.createGain();
  const flangerSum = context.createGain();
  const flangerLfo = context.createOscillator();
  const flangerDepth = context.createGain();

  const reverbDry = context.createGain();
  const reverbPreDelay = context.createDelay(0.08);
  const reverb = context.createConvolver();
  const reverbHighpass = context.createBiquadFilter();
  const reverbTone = context.createBiquadFilter();
  const reverbWet = context.createGain();
  const reverbSum = context.createGain();

  const underwaterDry = context.createGain();
  const underwaterOne = context.createBiquadFilter();
  const underwaterTwo = context.createBiquadFilter();
  const underwaterPressure = context.createBiquadFilter();
  const underwaterTexture = context.createWaveShaper();
  const underwaterWet = context.createGain();
  const underwaterSum = context.createGain();

  const phaserDry = context.createGain();
  const phaserStages = Array.from({ length: 4 }, () => context.createBiquadFilter());
  const phaserWet = context.createGain();
  const phaserFeedback = context.createGain();
  const phaserSum = context.createGain();
  const phaserLfo = context.createOscillator();
  const phaserDepths = phaserStages.map(() => context.createGain());

  const bitcrushDry = context.createGain();
  const bitcrushShaper = context.createWaveShaper();
  const bitcrushTone = context.createBiquadFilter();
  const bitcrushWet = context.createGain();
  const bitcrushSum = context.createGain();

  const bassDriveDry = context.createGain();
  const bassCutOne = context.createBiquadFilter();
  const bassCutTwo = context.createBiquadFilter();
  const bassDriveWet = context.createGain();
  const bassDriveSum = context.createGain();

  const radioCutDry = context.createGain();
  const radioCutHighpass = context.createBiquadFilter();
  const radioCutHighpassTwo = context.createBiquadFilter();
  const radioCutLowpass = context.createBiquadFilter();
  const radioCutLowpassTwo = context.createBiquadFilter();
  const radioCutPresence = context.createBiquadFilter();
  const radioCutWet = context.createGain();
  const radioCutSum = context.createGain();

  const highCutDry = context.createGain();
  const highCutOne = context.createBiquadFilter();
  const highCutTwo = context.createBiquadFilter();
  const highCutWet = context.createGain();
  const highCutSum = context.createGain();

  const limiter = context.createDynamicsCompressor();
  const output = context.createGain();

  reverb.normalize = true;
  reverb.buffer = sharedImpulse(context);
  reverbPreDelay.delayTime.value = 0.034;
  reverbHighpass.type = "highpass";
  reverbHighpass.frequency.value = 120;
  reverbTone.type = "lowpass";
  reverbTone.frequency.value = 7_200;
  underwaterOne.type = "lowpass";
  underwaterTwo.type = "lowpass";
  underwaterPressure.type = "lowshelf";
  underwaterPressure.frequency.value = 180;
  underwaterTexture.oversample = "2x";
  phaserStages.forEach((stage, index) => {
    stage.type = "allpass";
    stage.frequency.value = 420 * (1 + index * 0.34);
    stage.Q.value = 0.9 + index * 0.18;
  });
  bitcrushShaper.oversample = "none";
  bitcrushTone.type = "lowpass";
  for (const [one, two, type, frequency] of [
    [bassCutOne, bassCutTwo, "highpass", 18],
    [radioCutHighpass, radioCutHighpassTwo, "highpass", 18],
    [radioCutLowpass, radioCutLowpassTwo, "lowpass", 20_000],
    [highCutOne, highCutTwo, "lowpass", 20_000],
  ]) {
    one.type = type;
    two.type = type;
    one.frequency.value = frequency;
    two.frequency.value = frequency;
    one.Q.value = BUTTERWORTH_FOURTH_ORDER_Q[0];
    two.Q.value = BUTTERWORTH_FOURTH_ORDER_Q[1];
  }
  radioCutPresence.type = "peaking";
  radioCutPresence.frequency.value = 1_400;
  radioCutPresence.Q.value = 0.8;
  flangerLfo.type = "sine";
  flangerLfo.frequency.value = 0.23;
  phaserLfo.type = "sine";
  phaserLfo.frequency.value = 0.24;
  limiter.threshold.value = -2.5;
  limiter.knee.value = 7;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.14;
  output.gain.value = 0.94;

  for (const gain of [
    flangerWet.gain, flangerFeedback.gain, flangerDepth.gain, reverbWet.gain,
    underwaterWet.gain, phaserWet.gain,
    phaserFeedback.gain, ...phaserDepths.map((depth) => depth.gain),
    bitcrushWet.gain, bassDriveWet.gain, radioCutWet.gain, highCutWet.gain,
  ]) gain.value = 0;

  // Dry spine: always connected, and the only path while nothing is playing.
  input.connect(flangerDry).connect(flangerSum);
  flangerSum.connect(reverbDry).connect(reverbSum);
  reverbSum.connect(underwaterDry).connect(underwaterSum);
  underwaterSum.connect(phaserDry).connect(phaserSum);
  phaserSum.connect(bitcrushDry).connect(bitcrushSum);
  bitcrushSum.connect(bassDriveDry).connect(bassDriveSum);
  bassDriveSum.connect(radioCutDry).connect(radioCutSum);
  radioCutSum.connect(highCutDry).connect(highCutSum);
  highCutSum.connect(limiter).connect(output);

  // Wet branches, each built up to its wet gain and left unplugged from the
  // spine. A branch that reaches no output is not rendered, so an idle effect
  // costs the audio thread nothing; see `plug` and `unplug`.
  flangerDelay.connect(flangerWet);
  flangerDelay.connect(flangerFeedback).connect(flangerDelay);
  flangerLfo.connect(flangerDepth).connect(flangerDelay.delayTime);
  reverbPreDelay.connect(reverb).connect(reverbHighpass).connect(reverbTone).connect(reverbWet);
  underwaterOne.connect(underwaterTwo).connect(underwaterPressure).connect(underwaterTexture).connect(underwaterWet);
  phaserStages.forEach((stage, index) => {
    if (index < phaserStages.length - 1) stage.connect(phaserStages[index + 1]);
    phaserLfo.connect(phaserDepths[index]).connect(stage.frequency);
  });
  phaserStages.at(-1).connect(phaserWet);
  phaserStages.at(-1).connect(phaserFeedback).connect(phaserStages[0]);
  bitcrushShaper.connect(bitcrushTone).connect(bitcrushWet);
  bassCutOne.connect(bassCutTwo).connect(bassDriveWet);
  radioCutHighpass.connect(radioCutHighpassTwo).connect(radioCutLowpass).connect(radioCutLowpassTwo).connect(radioCutPresence).connect(radioCutWet);
  highCutOne.connect(highCutTwo).connect(highCutWet);

  // `tail` is how long a branch keeps ringing once its input is unplugged. It
  // stays rendered for that long, so the next tap never replays an old tail.
  const branches = {
    flanger: { from: input, head: flangerDelay, wet: flangerWet, sum: flangerSum, tail: 0.4 },
    reverb: { from: flangerSum, head: reverbPreDelay, wet: reverbWet, sum: reverbSum, tail: 2.9 },
    underwater: { from: reverbSum, head: underwaterOne, wet: underwaterWet, sum: underwaterSum, tail: 0.3 },
    phaser: { from: underwaterSum, head: phaserStages[0], wet: phaserWet, sum: phaserSum, tail: 0.4 },
    bitcrush: { from: phaserSum, head: bitcrushShaper, wet: bitcrushWet, sum: bitcrushSum, tail: 0.1 },
    bassDrive: { from: bitcrushSum, head: bassCutOne, wet: bassDriveWet, sum: bassDriveSum, tail: 0.3 },
    radioCut: { from: bassDriveSum, head: radioCutHighpass, wet: radioCutWet, sum: radioCutSum, tail: 0.3 },
    highCut: { from: radioCutSum, head: highCutOne, wet: highCutWet, sum: highCutSum, tail: 0.3 },
  };
  for (const branch of Object.values(branches)) Object.assign(branch, { fed: false, heard: false, releasedAt: 0, timer: null });

  flangerLfo.start();
  phaserLfo.start();

  let current = normalizeManualEffects();
  let destroyed = false;
  const plug = (branch) => {
    globalThis.clearTimeout(branch.timer);
    branch.timer = null;
    if (!branch.fed) branch.from.connect(branch.head);
    if (!branch.heard) branch.wet.connect(branch.sum);
    branch.fed = true;
    branch.heard = true;
  };
  // Follows the audio clock: a suspended context has not faded anything yet.
  const unplug = (branch, first = true) => {
    if (first) branch.releasedAt = context.currentTime;
    const faded = RELEASE_SECONDS * 10;
    globalThis.clearTimeout(branch.timer);
    const wait = branch.fed ? faded : faded + branch.tail;
    branch.timer = globalThis.setTimeout(() => {
      if (destroyed) return;
      const elapsed = context.currentTime - branch.releasedAt;
      if (branch.fed && elapsed >= faded) {
        try { branch.from.disconnect(branch.head); } catch { /* already unplugged */ }
        branch.fed = false;
      }
      if (!branch.fed && elapsed >= faded + branch.tail) {
        try { branch.wet.disconnect(branch.sum); } catch { /* already unplugged */ }
        branch.heard = false;
        branch.timer = null;
        return;
      }
      unplug(branch, false);
    }, Math.max(60, wait * 1000));
    branch.timer?.unref?.();
  };

  // Each writer receives the glide time of its processors, zero from rest.
  const writers = {
    flanger(p, at) {
      setParam(flangerDelay.delayTime, p.flangerDelaySeconds, context, at);
      setParam(flangerDepth.gain, p.flangerModulationSeconds, context, at);
      setParam(flangerFeedback.gain, p.flangerFeedback, context, at);
      setParam(flangerLfo.frequency, p.flangerRateHz, context, at);
    },
    reverb() {},
    underwater(p, at) {
      setParam(underwaterOne.frequency, p.manualUnderwaterCutoffHz, context, at);
      setParam(underwaterTwo.frequency, p.manualUnderwaterSecondCutoffHz, context, at);
      setParam(underwaterOne.Q, p.manualUnderwaterResonance, context, at);
      setParam(underwaterTwo.Q, p.manualUnderwaterResonance * 0.82, context, at);
      setParam(underwaterPressure.gain, p.manualUnderwaterPressureGainDb, context, at);
      const drive = Math.round(p.manualUnderwaterTextureDrive * 20) / 20;
      // No curve at all below the stunt zone: an identity curve would still
      // pay for (and be delayed by) the 2x oversampling.
      const curve = drive > 0 ? cachedCurve("drive", drive, makeDriveCurve) : null;
      if (underwaterTexture.curve !== curve) underwaterTexture.curve = curve;
    },
    phaser(p, at) {
      setParam(phaserFeedback.gain, p.phaserFeedback, context, at);
      setParam(phaserLfo.frequency, p.phaserRateHz, context, at);
      phaserStages.forEach((stage, index) => {
        setParam(stage.frequency, p.phaserCenterHz * (1 + index * 0.34), context, at);
        setParam(phaserDepths[index].gain, p.phaserModulationHz * (1 + index * 0.2), context, at);
      });
    },
    bitcrush(p, at) {
      setParam(bitcrushTone.frequency, p.bitcrushToneHz, context, at);
      const curve = cachedCurve("levels", p.bitcrushLevels, makeQuantizedCurve);
      if (bitcrushShaper.curve !== curve) bitcrushShaper.curve = curve;
    },
    bassDrive(p, at) {
      setParam(bassCutOne.frequency, p.bassCutHz, context, at);
      setParam(bassCutTwo.frequency, p.bassCutHz, context, at);
      setParam(bassCutTwo.Q, p.bassCutResonance, context, at);
    },
    radioCut(p, at) {
      setParam(radioCutHighpass.frequency, p.radioCutHighpassHz, context, at);
      setParam(radioCutHighpassTwo.frequency, p.radioCutHighpassHz, context, at);
      setParam(radioCutLowpass.frequency, p.radioCutLowpassHz, context, at);
      setParam(radioCutLowpassTwo.frequency, p.radioCutLowpassHz, context, at);
      setParam(radioCutHighpassTwo.Q, p.radioCutResonance, context, at);
      setParam(radioCutLowpassTwo.Q, p.radioCutResonance, context, at);
      setParam(radioCutPresence.gain, p.radioCutPresenceDb, context, at);
    },
    highCut(p, at) {
      setParam(highCutOne.frequency, p.highCutCutoffHz, context, at);
      setParam(highCutTwo.frequency, p.highCutCutoffHz, context, at);
      setParam(highCutTwo.Q, p.highCutResonance, context, at);
    },
  };
  const mixes = {
    flanger: [flangerDry, (p) => p.flangerDry, (p) => p.flangerWet],
    reverb: [reverbDry, (p) => p.reverbDry, (p) => p.reverbWet],
    underwater: [underwaterDry, (p) => p.manualUnderwaterDry, (p) => p.manualUnderwaterWet * p.manualUnderwaterMakeupGain],
    phaser: [phaserDry, (p) => p.phaserDry, (p) => p.phaserWet],
    bitcrush: [bitcrushDry, (p) => p.bitcrushDry, (p) => p.bitcrushWet],
    bassDrive: [bassDriveDry, (p) => p.bassDriveDry, (p) => p.bassDriveWet],
    radioCut: [radioCutDry, (p) => p.radioCutDry, (p) => p.radioCutWet],
    highCut: [highCutDry, (p) => p.highCutDry, (p) => p.highCutWet],
  };

  const apply = (values = current) => {
    const previous = current;
    current = normalizeManualEffects(values);
    const parameters = manualEffectParameters(current);
    for (const id of MANUAL_EFFECT_IDS) {
      if (current[id] === previous[id]) continue;
      const branch = branches[id];
      const [dry, dryLevel, wetLevel] = mixes[id];
      const fromRest = previous[id] === 0;
      if (current[id] > 0) {
        // Still ringing from a release: glide, because the branch is audible.
        const silent = fromRest && !branch.heard;
        plug(branch);
        writers[id](parameters, silent ? 0 : GLIDE_SECONDS);
        const seconds = fromRest ? ENGAGE_SECONDS : GLIDE_SECONDS;
        setParam(dry.gain, dryLevel(parameters), context, seconds);
        setParam(branch.wet.gain, wetLevel(parameters), context, seconds);
        setParam(branch.sum.gain, parameters.levelTrim[id], context, seconds);
      } else {
        // The character holds while it fades; only the mix moves.
        if (id === "flanger") setParam(flangerFeedback.gain, 0, context, RELEASE_SECONDS);
        if (id === "phaser") setParam(phaserFeedback.gain, 0, context, RELEASE_SECONDS);
        setParam(dry.gain, 1, context, RELEASE_SECONDS);
        setParam(branch.wet.gain, 0, context, RELEASE_SECONDS);
        setParam(branch.sum.gain, 1, context, RELEASE_SECONDS);
        unplug(branch);
      }
    }
    return Object.freeze({ values: current, parameters });
  };

  const nodes = [
    input, flangerDry, flangerDelay, flangerWet, flangerFeedback, flangerSum,
    flangerLfo, flangerDepth, reverbDry, reverbPreDelay, reverb, reverbHighpass,
    reverbTone, reverbWet, reverbSum, underwaterDry, underwaterOne, underwaterTwo,
    underwaterPressure, underwaterTexture, underwaterWet, underwaterSum, phaserDry, ...phaserStages,
    phaserWet, phaserFeedback, phaserSum, phaserLfo, ...phaserDepths, bitcrushDry,
    bitcrushShaper, bitcrushTone, bitcrushWet, bitcrushSum, bassDriveDry,
    bassCutOne, bassCutTwo, bassDriveWet, bassDriveSum,
    radioCutDry, radioCutHighpass, radioCutHighpassTwo, radioCutLowpass, radioCutLowpassTwo,
    radioCutPresence, radioCutWet, radioCutSum, highCutDry, highCutOne, highCutTwo,
    highCutWet, highCutSum, limiter, output,
  ];

  return Object.freeze({
    input,
    output,
    set(values) { return destroyed ? null : apply(values); },
    getSnapshot: () => Object.freeze({ values: current, destroyed }),
    /** Effects the audio thread is rendering now, ringing tails included. */
    getActiveBranches: () => MANUAL_EFFECT_IDS.filter((id) => branches[id].heard),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const branch of Object.values(branches)) globalThis.clearTimeout(branch.timer);
      try { flangerLfo.stop(); } catch { /* already stopped */ }
      try { phaserLfo.stop(); } catch { /* already stopped */ }
      for (const node of nodes) {
        try { node.disconnect(); } catch { /* best-effort teardown */ }
      }
    },
  });
}
