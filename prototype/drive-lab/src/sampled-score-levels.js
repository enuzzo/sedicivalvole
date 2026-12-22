// Every encoded adaptive-score performance enters its player at the same
// measured reference gain. Score-specific output buses may shape transitions
// and effects, but must not silently replace this shared sample calibration.
//
// 0.86 sits halfway back from the 0.72 trim. Measured at the output, that trim
// left the sampled scores 3 to 8 LU under FRACTURE, so changing score sounded
// like losing the music. Unity stays out: it is where NIGHTSHIFT was heard as
// too loud on a real drive.
export const SAMPLED_SCORE_PERFORMANCE_LEVEL = 0.86;
