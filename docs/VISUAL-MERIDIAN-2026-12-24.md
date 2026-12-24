# Meridian: solid portals at dusk (December 24, 2026)

Meridian keeps its composition: one lit portal per station, a second frame every third station, soffits, shoulder
walls, bands of light, outer blades, and a low half-set sun with its reflection, all tied to the vanishing point.
The work is in `src/environments/meridian/`.

## What was weak

- Portals looked like translucent wireframe boxes with visible seams, and near ones faded into ghosts.
- The sky was almost black with visible rings around a washed-out sun; the reflection was a brown smear.
- Side lines were dashed and doubled by aliasing. Shoulder walls were disconnected blocks.
- Braking put large blurred blotches over the sky and the road.

## What changed

- Portals are opaque silhouettes. One strip of light runs along the inner edge and turns the corner without a gap.
  Each onset lights them from the horizon to the viewer.
- The dusk is a dithered gradient: warm along the meridian line, then the palette's second colour. The sun is half set,
  lightest at its crown, and lies on wet road as one long broken column.
- Lines and bands never get thinner than a pixel; they dim instead. The centre line is dashed and tied to the road.
- Portals leave by passing the camera, not by fading. Half of the blades rise from the ground as the car pulls away.
- Braking dims the sky, sways the sun and moves slow nets of light over the road.
- Solids draw first, nearest first, with hidden faces culled; the sky is shaded only where it is seen. This pays for
  the richer light.
- The Canvas2D path now shows the sky, the sun, its reflection and the portals. It had only lines and posts.

## Numbers

Same second of the same drive, `qa/flux-drive.mjs`, desktop GPU (Apple M4 Max), 966 x 751, 10th percentile, two runs.

| State | GPU ms before | after | Strongly reversing pixels before | after |
| --- | --- | --- | --- | --- |
| Rest | 0.049 | 0.042 | 0.17% | 0.10% |
| 40 km/h | 0.045 | 0.040 | 1.49% | 1.66% |
| 90 km/h | 0.044 | 0.039 | 2.45% | 1.55% |
| 130 km/h | 0.043 | 0.040 | 1.62% | 1.17% |
| Braking | 0.053 | 0.049 | not measured | not measured |

At twice the canvas sides the two versions are level within the noise. Draws go from 5 to 6, vertices from 16,503 to
14,655. Under 6x CPU throttle both hold 60 frames per second. The mean change per pixel is higher than before
(1.29 against 1.11 of 255 at 90 km/h): switching elements off one at a time traced about a third of it to the beat
lighting the frames, and none to the lines or the road.

## Not proven

Nothing here was measured or seen on the Tesla's Radeon. The Canvas2D path was checked by eye only, not timed.
Portals become small and low at 130 km/h because the field of view opens; that mapping was left as it is.
