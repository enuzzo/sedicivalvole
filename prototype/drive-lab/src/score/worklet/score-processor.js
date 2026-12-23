// AudioWorklet shell around FRACTURE's band.
//
// Original sedicivalvole code, and deliberately thin: every musical decision
// lives in `../band/core.js`, which has no AudioContext dependency, so the
// identical code runs here and in the Node offline renders. This file only owns
// what genuinely belongs to the audio thread: the render quantum, the message
// port and the mute gate.
//
// Messages in: SPEED, BRAKE, MUTE, AUDITION, and INSTRUMENT, one for each baked
// instrument as it is ready. Out: SNAPSHOT.

import { createBandCore } from "../band/core.js";
import { FRACTURE_SONG } from "../band/song.js";

class ScoreProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.core = createBandCore({ sampleRate, piece: FRACTURE_SONG });
    this.speedKmh = 0;
    this.brake = 0;
    this.muted = false;
    this.muteGain = 1;
    this.snapshotCountdown = 0;

    this.port.onmessage = (event) => {
      const { type, payload } = event.data ?? {};
      if (type === "SPEED") {
        this.speedKmh = Number(payload?.speed) || 0;
      } else if (type === "BRAKE") {
        this.brake = Math.min(1, Math.max(0, Number(payload?.brake) || 0));
      } else if (type === "MUTE") {
        this.muted = Boolean(payload?.muted);
      } else if (type === "INSTRUMENT") {
        this.core.load(String(payload?.name ?? ""), payload.instrument);
      } else if (type === "AUDITION") {
        this.core.audition(String(payload?.voice ?? ""));
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const left = output[0];
    const right = output.length > 1 ? output[1] : null;
    const frames = left.length;

    this.core.observe(this.speedKmh, frames / sampleRate);
    this.core.setBrake(this.brake);
    this.core.process(left, right ?? left, frames);

    // Mute is a short ramp rather than a switch, so STOP never clicks.
    const muteTarget = this.muted ? 0 : 1;
    for (let frame = 0; frame < frames; frame += 1) {
      this.muteGain += (muteTarget - this.muteGain) * 0.002;
      left[frame] *= this.muteGain;
      if (right) right[frame] *= this.muteGain;
    }

    // The arrangement is reported roughly ten times a second: enough for the
    // readouts and the flight recorder, far too little to cost anything.
    this.snapshotCountdown -= frames;
    if (this.snapshotCountdown <= 0) {
      this.snapshotCountdown = sampleRate * 0.1;
      this.port.postMessage({ type: "SNAPSHOT", payload: this.core.report() });
    }

    return true;
  }
}

registerProcessor("score-processor", ScoreProcessor);
