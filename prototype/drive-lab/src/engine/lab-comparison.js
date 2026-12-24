import { combustionCandidateProfile, engineProfile } from './profiles.js';
import { COMBUSTION_CANDIDATES, combustionCandidate } from './combustion/candidates.js';
import { isCombustionVoice } from './catalogue.js';

export const COMPARISON_ROUTE_ID = 'urban-road-return-v1';
export const COMPARISON_SECONDS = 68;
// September 24: A is the previous public sound (Refined, neutral voicing) and B
// the full-body voicing now published. Both share the same route, ratios and
// motion response; only the voicing differs, so the comparison isolates it.
export const COMPARISON_CALIBRATIONS = Object.freeze({ A: 'Refined · 11:02', B: 'Full body · 24.09' });
const points = [[0,0],[3,0],[7,20],[11,20],[13,30],[18,30],[20,40],[24,40],
  [30,80],[35,80],[40,100],[44,100],[49,130],[54,130],[64,0],[68,0]];
export function comparisonSpeed(seconds) {
  const time = Math.max(0, Math.min(COMPARISON_SECONDS, Number.isFinite(seconds) ? seconds : 0));
  const index = points.findIndex(([at]) => at >= time);
  if (index <= 0) return points[0][1];
  const [a, start] = points[index - 1], [b, end] = points[index];
  return start + (end - start) * (time - a) / (b - a);
}
// November 6: a combustion candidate is heard against the published sound.
// Bump COMBUSTION_CALIBRATION whenever the synthesizer or an engine changes.
export const COMBUSTION_REFERENCE = 'rosso';
export const COMBUSTION_CALIBRATION = 'combustion.v9';
// December 22: a combustion voice can also be heard against one of its own
// candidates. A is then the published voice and B the same engine refined, so
// only the refinement differs. PUBLISHED_PAIR stays the default.
export const PUBLISHED_PAIR = 'published';
export const comparisonPairs = id => isCombustionVoice(id)
  ? [{ id: PUBLISHED_PAIR, label: 'Published' }, ...COMBUSTION_CANDIDATES] : [];
const candidateOf = (id, pair) => (isCombustionVoice(id) && pair !== PUBLISHED_PAIR ? combustionCandidate(pair) : null);
/** Labels for one profile's A/B pair. */
export function comparisonCalibrations(id, pair = PUBLISHED_PAIR) {
  if (!isCombustionVoice(id)) return COMPARISON_CALIBRATIONS;
  const candidate = candidateOf(id, pair);
  if (candidate) return Object.freeze({ A: `Published · ${engineProfile(id).label}`, B: `Candidate · ${candidate.label}` });
  return Object.freeze({ A: 'Published · Rosso', B: `Combustion · ${engineProfile(id).label}` });
}
function sourceCalibrations(id, pair) {
  const candidate = candidateOf(id, pair);
  if (candidate) return { A: `${COMBUSTION_CALIBRATION}:${id}`, B: `combustion.${candidate.id}.${candidate.revision}:${id}` };
  return isCombustionVoice(id) ? { A: `${COMBUSTION_REFERENCE}:full-body.v1`, B: `${COMBUSTION_CALIBRATION}:${id}` } : { A: "b524cd4", B: "full-body.v1" };
}
/**
 * A is the earlier refined voicing; B is the published full-body default.
 * For a combustion voice, A is the published Rosso and B the voice; with a
 * candidate pair, A is the published voice and B its candidate.
 */
export function comparisonProfile(id, calibration, pair = PUBLISHED_PAIR) {
  if (isCombustionVoice(id)) {
    const candidate = candidateOf(id, pair);
    if (candidate && calibration === 'A') return engineProfile(id);
    if (candidate && calibration === 'B') return combustionCandidateProfile(id, candidate.id);
    if (calibration === 'A') return engineProfile(COMBUSTION_REFERENCE);
    if (calibration === 'B') return engineProfile(id);
    throw new RangeError('Unknown listening calibration');
  }
  const profile = engineProfile(id);
  if (calibration === 'B') return profile;
  if (calibration !== 'A') throw new RangeError('Unknown listening calibration');
  return { ...profile, voicing: null };
}

export const COMPARISON_STORAGE_KEY = 'sedicivalvole.engine-listening.v1';
export function readComparisonNotes(storage) {
  try {
    const saved = JSON.parse(storage.getItem(COMPARISON_STORAGE_KEY));
    return Array.isArray(saved) ? saved.filter(note => note?.schema === 'engine-listening.v1'
      && typeof note.id === 'string' && typeof note.profile === 'string'
      && ['A','B','tie'].includes(note.preference) && typeof note.note === 'string'
      && note.note.length <= 4000).slice(-60) : [];
  } catch { return []; }
}
export function makeComparisonNote({ profile, pair = PUBLISHED_PAIR, preference, note, listened, build, sampleRate, now = new Date() }) {
  if (!['A','B','tie'].includes(preference)) throw new Error('Choose a preference before saving.');
  engineProfile(profile);
  return { schema: 'engine-listening.v1', id: now.toISOString(), profile, preference,
    note: String(note).slice(0,4000), route: COMPARISON_ROUTE_ID, calibrations: comparisonCalibrations(profile, pair),
    sourceCalibrations: sourceCalibrations(profile, pair),
    listenedSeconds: Object.fromEntries(['A','B'].map(key => [key, Math.max(0,Math.min(68, Number(listened[key]) || 0))])),
    build, sampleRate, levels: 'Original calibration levels; not loudness matched', coordinates: 'Not collected' };
}
