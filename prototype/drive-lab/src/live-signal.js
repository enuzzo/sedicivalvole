// The live inputs a visual reads once per frame.
//
// React state carries slow facts (theme, mode, chosen score). Sound and braking
// are not slow: the meter used to reach the visuals through a 180 ms poll and a
// render of the whole App, so a kick was drawn a sixth of a second late, if at
// all. A renderer now asks for the current moment while it draws.

const clamp01 = (value) => Math.min(1, Math.max(0, Number(value) || 0));

export const SILENT_SIGNAL = Object.freeze({ brake: 0, level: 0, presence: 0, bass: 0, beat: 0, beatCount: 0 });

/** Below this RMS the low band is noise or a fade, never a beat. */
const BASS_FLOOR = 0.004;
/** Closer onsets are ghost notes; drawing each one would read as flicker. */
const BEAT_GAP_SECONDS = 0.29;

/**
 * Follows the low band of the mix. `bass` is its loudness against its own recent
 * average, so a quiet score moves the picture as much as a loud one; `beat`
 * jumps to one on an onset and decays; `beatCount` lets a renderer start one
 * event per onset however often it draws.
 */
export function createPulseFollower() {
  let low = 0, lower = 0;
  let average = 0;
  let trough = 0;
  let presence = 0;
  let level = 0, bass = 0, beat = 0, beatCount = 0;
  let sinceBeat = 1;
  return {
    reset() { low = lower = average = trough = presence = level = bass = beat = 0; sinceBeat = 1; },
    advance(samples, sampleRate, deltaSeconds) {
      const seconds = Math.min(0.25, Math.max(0, Number(deltaSeconds) || 0));
      const pole = 1 - Math.exp(-2 * Math.PI * 140 / sampleRate);
      let total = 0, lowTotal = 0;
      for (let index = 0; index < samples.length; index += 1) {
        const sample = samples[index];
        low += (sample - low) * pole;
        lower += (low - lower) * pole;
        total += sample * sample;
        lowTotal += lower * lower;
      }
      const loudness = Math.sqrt(total / Math.max(1, samples.length));
      const energy = Math.sqrt(lowTotal / Math.max(1, samples.length));
      const ease = (time) => 1 - Math.exp(-seconds / time);
      level += (clamp01(loudness * 3.5) - level) * ease(loudness * 3.5 > level ? 0.03 : 0.18);
      // Whether music is playing at all: a renderer keeps its full brightness in
      // silence and gives some of it back to the beat when there is one.
      presence += ((energy > BASS_FLOOR ? 1 : 0) - presence) * ease(0.7);
      average += (energy - average) * ease(energy > average ? 1.2 : 0.7);
      const relative = energy > BASS_FLOOR ? clamp01(energy / Math.max(BASS_FLOOR, average * 1.4) - 0.45) : 0;
      bass += (relative - bass) * ease(relative > bass ? 0.012 : 0.16);
      sinceBeat += seconds;
      beat *= Math.exp(-seconds / 0.17);
      if (energy > BASS_FLOOR && energy > average * 1.3 && energy > trough * 1.5 && sinceBeat > BEAT_GAP_SECONDS) {
        beat = 1;
        beatCount += 1;
        sinceBeat = 0;
      }
      // The quietest recent moment: a beat has to climb out of it.
      trough = Math.min(energy, trough + (energy - trough) * ease(0.12));
      return { level, presence, bass, beat, beatCount };
    },
  };
}

/**
 * `readSamples` fills and returns the current output window, or null when the
 * picture must not follow the sound (Soundtrack, Engine, silence by mute).
 * Every caller within one frame receives the same object.
 */
export function createLiveSignal({ readSamples, readBrake, now = () => performance.now() }) {
  const follower = createPulseFollower();
  let sampledAt = -Infinity;
  let current = SILENT_SIGNAL;
  return () => {
    const at = now();
    const elapsed = at - sampledAt;
    if (elapsed < 4) return current;
    sampledAt = at;
    const window = readSamples();
    if (!window || elapsed > 1000) follower.reset();
    const music = window
      ? follower.advance(window.samples, window.sampleRate, elapsed / 1000)
      : { level: 0, presence: 0, bass: 0, beat: 0, beatCount: current.beatCount };
    current = { ...music, brake: clamp01(readBrake()) };
    return current;
  };
}
