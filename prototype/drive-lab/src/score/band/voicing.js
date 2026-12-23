// How the road scores move their harmony: pitch, voice leading and the written
// bass. Pure arithmetic, shared by the band and by the older road core.

export const STEPS = 16;
/** Voices in a sounding chord. */
export const PAD = 4;
/** The bass is folded once into the octave above this note. */
export const LOW_CENTRE = 28;

const mod = (n, m) => ((n % m) + m) % m;

export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Seeded generator, 0..1. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lead four voices from `previous` to the chord. Writes into `out`.
 *
 * Tries every pitch class in every octave of a window around `centre`, and
 * keeps the assignment that moves least, stays spread and holds no 1- or
 * 13-semitone pair. A chord is written as pitches above its root.
 */
export function leadVoices(root, colour, previous, centre, out) {
  const scratch = leadVoices.scratch;
  let best = Infinity;
  const options = 3 ** PAD;
  for (let rotation = 0; rotation < PAD; rotation += 1) {
    for (let code = 0; code < options; code += 1) {
      let rest = code;
      let cost = 0;
      for (let voice = 0; voice < PAD; voice += 1) {
        const pitchClass = mod(root + colour[(voice + rotation) % PAD], 12);
        const base = centre - 6 + mod(pitchClass - (centre - 6), 12);
        const note = base + ((rest % 3) - 1) * 12;
        rest = (rest - (rest % 3)) / 3;
        scratch[voice] = note;
        const move = Math.abs(note - previous[voice]);
        cost += move + (move > 4 ? (move - 4) * 2 : 0);
        cost += Math.max(0, Math.abs(note - centre) - 9) * 3;
        for (let other = 0; other < voice; other += 1) {
          const gap = Math.abs(note - scratch[other]);
          if (gap === 1 || gap === 13) cost += 1000;
          else if (gap === 0) cost += 200;
          else if (gap === 2) cost += 1.5;
        }
      }
      if (cost < best) {
        best = cost;
        for (let voice = 0; voice < PAD; voice += 1) out[voice] = scratch[voice];
      }
    }
  }
  return best;
}
leadVoices.scratch = new Int32Array(PAD);

/** Bass root of a chord, folded once into the octave above LOW_CENTRE. */
export const bassRoot = (pitchClass) => LOW_CENTRE + mod(pitchClass - LOW_CENTRE, 12);

/** A written bass degree over a chord; `next` is where the line is going. */
export function bassNote(degree, chord, root, nextRoot) {
  switch (degree) {
    case "R": return root;
    case "8": return root + 12;
    case "5": return root + chord.fifth;
    case "7": return root + chord.seventh;
    case "3": return root + chord.third;
    case "L": return root + chord.fifth - 12 >= 24 ? root + chord.fifth - 12 : root + chord.fifth;
    // The approach: one semitone from the next root, from the side we are on.
    // Lower case: an answer, played by the middle voice alone an octave higher.
    case "r": return root + 12;
    case "f": return root + 12 + chord.fifth;
    case "s": return root + 12 + chord.seventh;
    case "t": return root + 12 + chord.third;
    case "A": return nextRoot > root ? nextRoot - 1 : nextRoot + 1;
    default: throw new Error(`[score] unknown bass degree ${degree}`);
  }
}
