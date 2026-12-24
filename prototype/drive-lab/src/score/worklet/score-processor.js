// AudioWorklet shell around the band and the songs it knows.
//
// Original sedicivalvole code, and deliberately thin: every musical decision
// lives in `../band/core.js`, which has no AudioContext dependency, so the
// identical code runs here and in the Node offline renders. This file only owns
// what genuinely belongs to the audio thread: the render quantum, the message
// port and the mute gate.
//
// Messages in: SPEED, BRAKE, MUTE, AUDITION, SONG, and INSTRUMENT, one for each
// baked instrument as it is ready. Out: SNAPSHOT.

import { createBandCore } from "../band/core.js";
import { isBandSong } from "../band/song-names.js";
import { BAND_SONGS } from "../band/songs.js";

/** A change of song: the old one leaves in this time, the new one enters in it. */
const SONG_FADE_SECONDS = 0.45;

class ScoreProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.song = "fracture";
    this.wantedSong = "fracture";
    this.songGain = 1;
    this.started = false;
    this.core = createBandCore({ sampleRate, piece: BAND_SONGS.fracture });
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
      } else if (type === "SONG") {
        // Asked for the song that is still leaving, it simply comes back.
        if (isBandSong(payload?.id)) this.wantedSong = payload.id;
      } else if (type === "INSTRUMENT") {
        this.core.load(String(payload?.name ?? ""), payload.instrument);
      } else if (type === "AUDITION") {
        this.core.audition(String(payload?.voice ?? ""));
      }
    };
  }

  /** The next song, with the instruments already in hand and at the speed of the car. */
  changeSong() {
    this.song = this.wantedSong;
    this.core = createBandCore({
      sampleRate, piece: BAND_SONGS[this.song], bank: this.core.bank(), startKmh: this.speedKmh,
    });
    this.snapshotCountdown = 0;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const left = output[0];
    const right = output.length > 1 ? output[1] : null;
    const frames = left.length;

    if (this.wantedSong !== this.song && (this.songGain === 0 || !this.started)) this.changeSong();
    this.started = true;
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
    const leaving = this.wantedSong !== this.song;
    if (leaving || this.songGain < 1) {
      const step = (leaving ? -1 : 1) / (SONG_FADE_SECONDS * sampleRate);
      for (let frame = 0; frame < frames; frame += 1) {
        this.songGain = Math.min(1, Math.max(0, this.songGain + step));
        left[frame] *= this.songGain;
        if (right) right[frame] *= this.songGain;
      }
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
