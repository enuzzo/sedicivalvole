/** The band's instruments in the order they are baked: what plays first, first. */
export const BAND_INSTRUMENTS = Object.freeze([
  "kick", "snare", "hat", "round", "electric", "vocal",
  "ghost", "strings", "shaker", "open", "rim", "nylon", "choir", "crash", "ride", "tom", "piano",
]);

/** With these the song stands up: a beat, a bass, chords and the tune. */
export const FIRST_INSTRUMENTS = Object.freeze(BAND_INSTRUMENTS.slice(0, 6));
