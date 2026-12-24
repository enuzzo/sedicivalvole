# GRADIENT 08 refinement, December 24, 2026

Scope: the project-owned bridge, `src/environments/shadergradient/`. `@shadergradient/react@2.4.20`, its shaders, the
registered studies and `shaderGradientResponse` are unchanged, and so is the LAB.

## What was weak

- The plane shader uses fold height as an unclamped mix, so palette colours clipped to raw red, blue, yellow and cyan.
- The upstream grain is a halftone pass (about 100 texture reads per pixel), coarse and upscaled from 773 x 601.
- Fold edges were aliased. Silk showed black corners and hues outside the palette.
- One 0.16 s ease dulled every onset. The camera visibly swung into place at start.

## What changed

- The upstream scene renders untouched (`grain="off"`) into a half-float target; one project-owned pass finishes it at
  the panel's pixels, up to 1.6: soft range compression, fine grain, theme-coloured ground, 0.7 s fade-in.
- Colours are written each frame, scaled to the height the fold reaches: hollows land on one theme colour, crests on the
  other. Pairs of similar light (Pearl, Graphite, Mint) receive added relief.
- Silk's hues are led 60% of the way back to the palette. Its target is 0.9 scale without multisampling.
- Silk's white dots are gone. The upstream cosmic shader adds stars thinner than one sample; the halftone used to hide
  them. The finish levels a sample that outshines its neighbours two texels away in all three channels at once.
- Onsets attack in 50 ms and release in 240 ms; the field's rotation follows a critically damped spring.
- Silk's sphere shares its corners: the same triangles at the same positions, 44,220 stored vertices instead of 253,500.
- The Canvas2D fallback uses the same hollow and crest colours.

`shaderGradientPixelDensity()` now returns the panel ratio (1 to 1.6) instead of 1. It still never changes on braking.

## Cost

Same method and limits as [PRTCL](VISUAL-PRTCL-2026-12-24.md). **These are not Tesla numbers.** Medians.

| | GPU ms/frame before | after | Whole frame ms before | after |
| --- | --- | --- | --- | --- |
| Japanese Mist, 130 km/h | 0.19 | 0.20 | 0.17 | 0.11 |
| Japanese Mist, braking | 0.19 | 0.19 | 0.11 | 0.12 |
| Acid Orchard, 130 km/h | 0.12 | 0.09 | 0.085 | 0.098 |
| Acid Orchard, braking | 0.13 | 0.13 | 0.093 | 0.106 |
| Chromatic Silk, 130 km/h | 1.92 | 1.70 | 0.91 | 0.76 |
| Chromatic Silk, braking | 1.88 | 1.52 | 0.81 | 0.64 |

The planes cost about the same with 2.3 times the canvas pixels. A GPU with few texture units should gain more from
losing the halftone pass, but that is reasoning, not a measurement. Under 6x CPU throttle all three hold 60 frames/s.

Clearing the dots came later. All versions were timed again in six interleaved rounds, on a Mac busy with other work, so
compare within this table only. GPU ms/frame, medians:

| | Before | After, with dots | After, cleared | Option |
| --- | --- | --- | --- | --- |
| Chromatic Silk, 130 km/h | 2.26 | 2.45 | 2.14 | 1.32 |
| Chromatic Silk, braking | 2.27 | 2.50 | 1.87 | 0.79 |
| Acid Orchard, 130 km/h | 0.18 | | 0.20 | 0.24 |
| Acid Orchard, braking | 0.18 | | 0.19 | 0.26 |

Clearing cannot be faster than not clearing: the gap between those two columns is the noise, and the cost is below it.

## Left for the owner

Two options alter registered geometry or motion, so they are only on the branch `visual-gradient-options`:

- Silk breaks into spikes and stripes at speed and under braking. Levelling the added strength at 1.1 keeps it a fold,
  and measures clearly cheaper.
- Orchard's mesh is one segment wide and hatches faintly. 1,024 rows instead of 192 remove it, for about 0.05 ms more;
  that is above the original cost. Without it, more grain hides most of the hatching.

## Not proven

- Nothing here was measured or seen on the car, including half-float targets on its GPU.
- Upstream normals ignore the displacement, so folds cannot catch directional light. Only upstream can fix that.
- LIGHT changes the chrome only. The picker thumbnails still show the old look.
