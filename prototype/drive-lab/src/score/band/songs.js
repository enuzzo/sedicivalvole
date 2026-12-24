// The songs this band knows. One processor plays them all with the same baked
// instruments, so changing song downloads and bakes nothing. Their names, for
// the main thread, are in `song-names.js`.

import { NIGHTCAST_SONG } from "./nightcast.js";
import { FRACTURE_SONG } from "./song.js";

export const BAND_SONGS = Object.freeze({ fracture: FRACTURE_SONG, nightcast: NIGHTCAST_SONG });
