# Aperture: light, corners and curves (December 24, 2026)

Aperture keeps its identity: a flat calm mosaic at rest, a centred rectangular tunnel with energy, a dark void at the
end. The work is in `src/flux-field.jsx` and `src/aperture-model.js`.

## What was weak

- The four diagonal corners were jagged and cut plates in half.
- A bend folded the walls into kinks.
- Every plate had the same flat light; a beat was a pink haze over it.
- Heavy black frames appeared at low speed, and about 11% of the pixels sparkled at 90 km/h.
- At 130 km/h the walls emptied into thin radial lines, close to the starburst this visual must never be.
- Braking was dark and muddy.

## What changed

- Each wall holds a whole number of plates, so corners close on a joint. Plate edges are box-filtered per pixel.
- The bend is solved per wall as a sliding rectangle: straight joints stay clean and the void moves with the road.
- Floor, sides and ceiling are lit differently, with darker corners and air toward the end.
- A beat is light that travels down the tunnel and passes behind the plates, through the joints.
- `apertureShutter` blurs plates along the road with speed, as an open shutter does. At 130 km/h the walls stay full:
  lanes of one colour with readable cross joints.
- At rest plates turn over like flaps instead of fading through a muddy mix.
- Braking (UNDERWATER) keeps the colours and adds nets of light anchored to the walls.
- The Canvas2D path draws filled perspective plates. Reduced motion keeps the mosaic still.

## Numbers

Same second of the same drive, `qa/flux-drive.mjs`, desktop GPU (Apple M4 Max). GPU is the 10th percentile, two runs.

| State | GPU ms before | after | Strongly reversing pixels before | after |
| --- | --- | --- | --- | --- |
| Rest, 773 x 601 | 0.024 | 0.015 | 0.00% | 0.33% |
| 40 km/h, 773 x 601 | 0.029 | 0.018 | 2.46% | 3.63% |
| 90 km/h, 966 x 751 | 0.046 | 0.029 | 11.26% | 4.45% |
| 130 km/h, 966 x 751 | 0.046 | 0.029 | 0.56% | 4.15% |
| Braking, 966 x 751 | 0.055 | 0.041 | not measured | not measured |

One draw, six vertices and the same canvas sizes as before. Under 6x CPU throttle both versions hold 60 frames per
second, so that test shows no regression and nothing more. The reversal count rises at rest (flaps), at 40 (the beat)
and at 130, where the old picture was nearly empty.

## Not proven

Nothing here was measured or seen on the Tesla's Radeon. The gain there may differ from the desktop ratio.
At 130 km/h the lanes still converge, as any tunnel does; whether that reads as calm at a glance needs the car.
