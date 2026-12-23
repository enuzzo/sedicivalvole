# Veduta — performance for the car's own processor, December 23

## The target, from the car

Two diagnostics the owner sent from the car on August 30 name its hardware. Only
these technical fields were read; both files stay outside the repository.

| Field | Value |
| --- | --- |
| Processor | AMD, x86-64, 8 threads |
| Graphics | `AMD Radeon Vega 1 Graphics (radeonsi raven ACO), OpenGL 4.6`, integrated |
| Browser | Chromium 148 on Linux, 2 GB reported |
| Viewport | 773 × 601 CSS px at pixel ratio 1.53 (1182 × 919 device px) |
| Atlas, same drive | 1182 × 919, average 41 frames/s, median interval 43.9ms |
| Light WebGL2 view | 966 × 751, average 56 frames/s, median interval 16.7ms |

They predate Veduta and two Atlas fixes, so they describe the machine, not this view.

## Where a frame goes

`qa/veduta-shoot.mjs draws`, Lugano, Anime, vertices submitted per frame:

| Work | Before | After, day | After, night |
| --- | ---: | ---: | ---: |
| Terrain, colour | 1.81-1.82M | unchanged | unchanged |
| Terrain, depth picture | 1.81-1.82M | **0** | **0.12M** |
| Native city blocks | 0.73M | unchanged | unchanged |
| Houses, trees, shadows, outlines | 0.20-0.22M | unchanged | unchanged |
| Total | 4.6M | 2.8M | 2.9M |

The compiled build holds 60 submissions/s at 28 m/s under 6× CPU throttle, before
and after: on this evidence the CPU is not the limit, so the work went to the GPU.

## Changes

- **No terrain depth picture by day.** Pinned MapLibre 6.7 draws all terrain twice;
  the second picture is read only by symbols and circles. Veduta's only symbols are
  the street lamps, present by day at zero opacity. At night it is drawn from a
  32 × 32 mesh. The visible mesh stays 128 × 128: 64 and 96 were tried and both
  moved the skyline at Lauterbrunnen. This reaches past MapLibre's public API, so
  `veduta-terrain.js` is guarded and a test pins the library facts it relies on.
- **Quality that follows real frames.** `veduta-quality.js` starts at pixel ratio
  1.25, climbs to the display's own (up to 1.6) after about ten steady seconds, and
  when frames are late gives up terrain detail, then pixels. A step that does not
  help is undone and refused for five minutes, for good after three refusals. The
  canvas size in the diagnostics tells which level the car reached.
- **Cheaper noise in the Anime finish.** Each value-noise call was four sine hashes;
  it is now one filtered read of a 256 × 256 table painted once.

## Measurements

Mac Apple M4 Max, headless Chrome for Testing, loaded by other work. Compiled build,
28 m/s, 25s, 6× CPU throttle, pixel ratio 1.53:

| Sample | Before | After |
| --- | --- | --- |
| Day | 60.0/s at 966 × 751 | 59.8/s at **1182 × 919** |
| Night | 60.0/s at 966 × 751 | 59.9/s at **1182 × 919** |

Same frame rate with 50% more pixels.

`--fill` makes each frame cost a fixed time per pixel, a stand-in for a slow GPU. At
20ms per megapixel the view climbs, meets late frames and returns to 1.25. At 30ms
it settles at 1.0 and recovers a 16.7ms median.

## Limits

- No desktop number here is a Tesla number. The Mac GPU showed no difference for the
  noise table (0.10ms either way); that saving is reasoned from the hardware, where
  sine is a slow instruction, not measured.
- The 28 m/s sample starts in Lugano and ends over open water, a lighter scene than
  a city. The same route served before and after, but a dense city at speed is untested.
- Headless Chrome does not wait for the GPU. That is why `--fill` exists.
- Native city blocks are now the second largest cost and were left alone.
- Only a drive can settle it. After one, read `canvasWidth` in the diagnostics:
  1182 means full sharpness held, 966 the start, 773 that the car was short of GPU.
