// What the interface needs to know of the band's songs, without their notes.

export const BAND_SONG_LABELS = Object.freeze({ fracture: "FRACTURE", nightcast: "NIGHTCAST" });

export const isBandSong = (scoreId) => Object.hasOwn(BAND_SONG_LABELS, scoreId);
