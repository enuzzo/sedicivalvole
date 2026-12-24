# PRTCL refinement, December 24, 2026

Scope: Fractal and Axiom, `src/environments/prtcl/`. The formulas, particle counts (24,000 and 37,000), the curve
treatment and the whole-form braking collapse (22.5% form, 27.5% point scale for Fractal) are unchanged.

## What was weak

- Additive overlaps clipped to white; on a beat most of Fractal was a white blob, in every palette.
- The ground was a CSS radial gradient, muddy and visibly banded.
- No depth cue: near and far points had the same light, so the form read as flat line work.
- Axiom: large white motes hid a terrain that was almost invisible, and its square border was cut hard.
- Speed arrived in 20 Hz steps; bass had no effect of its own.

## What changed

- Points blend as a screen (`ONE, ONE_MINUS_SRC_COLOR`) on an opaque canvas without a depth buffer.
- Points below 1.8 pixels keep that size and give up light instead, so they do not sparkle or alias.
- Near points are brighter and the far side recedes into the second colour. Dark palettes get up to 1.45 times exposure.
- Axiom has lit slopes, a border that dissolves, and rarer, quieter motes.
- An onset travels through the form as a coloured shell; bass swells the crests; the orbit rises and falls slowly.
- Speed and curve pass through critically damped springs in closed form, so the result does not depend on frame rate.
- One dithered shader ground replaces the CSS gradient. Its light follows a bend and gathers around a braking form.

## Cost

Desktop Apple M4 Max, 773 x 601 at DPR 1.53, canvas 966 x 751 before and after, headless Chrome with Metal, runs
interleaved with the old revision, medians. **These are not Tesla numbers.**

| | GPU ms/frame before | after | Sprite megapixels before | after |
| --- | --- | --- | --- | --- |
| Fractal, 130 km/h | 0.071 | 0.050 | 1.29 | 1.25 |
| Fractal, braking | 0.49 | 0.53 | 0.03 | 0.05 |
| Axiom, 130 km/h | 0.085 | 0.059 | 1.27 | 1.13 |
| Axiom, braking | 1.52 | 1.29 | 0.05 | 0.06 |

The sprite counts were taken before the last trim (points 10% smaller, smallest point 2.0 to 1.8 pixels) and leave out
the new ground, which adds one cheap full-canvas pass (0.73 megapixels). Draw calls go from one to two. Under 6x CPU
throttle both hold 60 frames/s, before and after.

## Not proven

- Nothing here was measured or seen on the car.
- Fractal's folds still approach white on a beat, less than before.
- PRTCL does not receive LIGHT/DARK: LIGHT changes the chrome only. A pale ground would be a new visual direction.
- The picker thumbnail still shows the old look.

`qa/scripted-field.mjs` captures, films and times both revisions on one scripted road; `--root` points it at another checkout.
