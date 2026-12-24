# Basalt — December 24, 2026

BASALT 12 is Direction A of the
[visual direction briefs](VISUAL-DIRECTION-BRIEFS-2026-12-22.md), chosen by the
owner from two generated pictures. It is a field of matte hexagonal stone columns
running to a near-black horizon, under one low light from the left.

## What the car does to it

| Input | Picture |
| --- | --- |
| Standstill | Low stones breathe; without a beat, one slow ring at a time crosses them |
| Speed | The field runs toward the viewer. 40 km/h already has 43% of the full pace, 41% of the relief gain and half the canyon |
| Beat | One ring of columns rises, visible within two frames, and travels outward. Palette light exists only in the gaps at its foot and inside it |
| Bass | The far field lifts as one slow swell; the near ground does not move |
| Curve | Rows bend, the picture banks slightly and the light swings across the faces |
| Firm braking | Dark water: half of it within 0.2 s. The ground settles, about one near stone in five stays dry, rings become ripples. On release it drains in under three seconds |
| Reduced motion | One still ring, no beat, bass or bank; speed stays legible as height |

## How it is built

`basalt-model.js` owns every height, ring, colour and the water as plain numbers.
The WebGL2 renderer, the Canvas2D fallback and the tests read the same ground.
Two draw calls, no textures, no later passes, no library:

1. one instanced mesh for all visible columns, near rows first. Each wall ends at
   the top of the stone in front of it, so hidden walls are never drawn;
2. a sheet of water, only while there is any, and the sky, both only where no
   stone has been drawn.

The distant ground climbs toward eye level so far columns stay large enough to
draw cleanly, and fog is complete before the last row: no row can appear. Stones
come from an integer hash of their own row and column, over two noise tables
with different periods, so the ground does not repeat within a drive.

## What was weak on the way

- Glowing tiles read as a game board. The ember now lives only in the gaps, stone
  corners are irregular and the lines are thin.
- Rings flattened the canyon at speed. The eye went up, the epicentre further out.
- The first water left half the canyon dry and showed round smudges of light. The
  ground now settles under it and the light is thin moving ripples.
- Loud secondary colours (Neon, Acid) painted the stone. They now stay in the gaps
  as far as the palette allows.

## Cost

Desktop Apple GPU, `966 × 751` canvas, timer queries alternated with Meridian
(tenth percentile, because other work shared the machine):

| State | Basalt | Meridian | Basalt vertices |
| --- | --- | --- | --- |
| Rest | 0.037 ms | 0.043 ms | 40,638 |
| 90 km/h | 0.040 ms | 0.041 ms | 54,998 |
| 130 km/h | 0.043 ms | 0.038 ms | 60,618 |
| Braking | 0.047 ms | 0.047 ms | 57,546 |

Meridian uses 5 draws and 16,503 vertices. JavaScript is about 0.1 ms per frame
against 0.02 ms. At nine times the pixels Basalt costs about 1.6 to 1.8 times
Meridian, so its price is in pixels and antialiased edges, not in draw calls.

In the real app both hold 60 frames without throttling. Under 6× CPU throttling
both miss the same number of frames at 90 km/h: median 16.7 ms, 95th percentile
67 ms, 55 of 240 intervals over 34 ms each.

`node qa/basalt-shoot.mjs states|strip|film|cost|fallback` repeats the captures
and the measurements.

## Not proven

No Tesla run: pace on its GPU, legibility in daylight and in peripheral vision are
open. The film and the captures use a scripted beat, not a recorded score.
