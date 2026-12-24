# DRIVEY refinement, December 24, 2026

The upstream runtime is byte-identical. Changes are in our host page
(`public/third-party/drivey/sedicivalvole.html`), `src/environments/drivey/` and `src/embedded-road-motion.js`.
The camera stays forward-only, there is no lane weaving, and 5, 40, 90 and 130 km/h keep their exact equilibrium.

## What was weak

- The road moved on a timer and was drawn on the display's clock: about once in 26 pictures it moved twice as far.
- The passes ran at 1.53 behind a 1.25 canvas: full price for a soft picture.
- Between two saturated colours the sky sank into brown. The lower half was bare black.
- Wire lines were thick, stepped and clogged the vanishing point, and both colours met as mud at the horizon.
- Braking hardly showed, and music moved one tint by 12%.
- Every car compared all 10,000 road points in every frame.

## What changed

- Every picture moves the road by exactly the time since the last one.
- Normal is drawn straight to a multisampled canvas at the display's ratio, without the three smoothing passes (they
  return if the browser refuses multisampling). The same pixel steps as VERTIGO protect a slow graphics processor.
- Colours blend by light with an eased join; silhouettes stay black. Sky, lines and lights breathe with beat and bass.
- The sky's colour lies faintly on the asphalt under the horizon. It fills the background only; it is not road geometry.
- Wire finds and smooths its lines in one pass instead of four. Far lines thin out; accent stays above the horizon and
  secondary below it.
- Braking dips the bonnet through the car's own suspension, limited to 12 m/s2. The stop glides to the lane centre.
- The nearest-point search returns the same index as upstream after comparing far fewer points.
- A still picture (reduced motion) is drawn again when the window changes size.

## Our page and the provider's proxy

The proxy kept the previous host page under its bare address. The frame, its preparation and the session cache now all
ask for it with the release in the address. `qa/embedded-roads-release.mjs` runs the compiled app behind a server that
serves a stale page at the bare address: it is never requested. VERTIGO's entry is unchanged upstream, so it has no
such problem.

## Numbers

Development Mac, 773 x 601, DPR 1.53, `qa/embedded-roads.mjs`.

| | Before | After |
| --- | --- | --- |
| Road travel per picture, spread at 40 and 130 km/h | 19.22%, largest 1.92x | 0%, largest 1.00x |
| Visible canvas | 966 x 751 | 1182 x 919, 4 samples |
| Normal: full-screen passes | 3, 2.90 Mpx | 1, 1.09 Mpx |
| Wire: full-screen passes | 5, 5.07 Mpx | 1, 1.09 Mpx |
| GPU per picture, Normal / Wire | 0.35 / 0.41 ms | 0.33 / 0.30 ms |
| Main thread per frame, Normal / Wire | 0.97 / 0.95 ms | 0.46 / 0.46 ms |
| Pace at 6x CPU throttle, Normal | 60.3 /s, p95 19.4 ms | 60.3 /s, p95 18.1 ms |

Draws depend on where the road happens to be (20 to 79 in both versions) and are not a comparison.

## Not proven

- Multisampling is nearly free on this Mac's tile-based graphics processor. The car's Radeon Vega 1 pays for it in memory
  bandwidth, so the GPU figure must be checked there; the pixel steps are the safeguard.
- LIGHT and DARK draw the same road, because the field receives the palette, which is the same in both.
- The low-detail city, the view beside the bridges and distant one-pixel cables belong to upstream.
