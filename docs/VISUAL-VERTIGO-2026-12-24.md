# VERTIGO refinement, December 24, 2026

The upstream road, lights, bloom, distortion and camera are unchanged and byte-identical. Everything below is in
`src/interstate-7-bridge.js`, `src/interstate-7-field.jsx` and the shared `src/embedded-road-motion.js`.

## What was weak

- Music never reached this road, and braking was a switch that turned the colours grey.
- A third of the lights were muddy mixes with the theme's grey, and each lane had a single colour.
- GPS speed arrives once a second, and each new value was a lurch.
- At speed the far road broke into dots: the original fog ends 200,000 units away, so there is none.
- On a display denser than 1x the original rebuilt its drawing buffer before every picture.
- The first picture shown still wore the original colours.

## What changed

- Traffic, markings and roadside sticks rise with beat and bass and sink between them; each beat sends one wave along
  the sticks. Silence is exactly the palette. This only writes the colour buffers and uniforms the scene already has.
- Braking follows its live depth: the lights ahead burn, everything else sinks, the view narrows.
- The traffic ahead is the accent and a deeper step of the same hue, dealt out across the lanes. Markings are readable.
- Speed goes through a critically damped, frame-rate independent follower.
- The original fog closes over the far road, sooner as the view widens.
- The drawing buffer is resized only when the size or pixel ratio changes. If frames are really late, the pixel ratio
  steps 1.53, 1.25, 1; a step that does not help is undone.

## Numbers

Same method for both, on the development Mac at 773 x 601, DPR 1.53 (`qa/embedded-roads.mjs`).

| | Before | After |
| --- | --- | --- |
| Draws / vertices | 16 / 420,330 | 16 / 420,330 |
| Full-screen passes | 10, 10.86 Mpx | 10, 10.86 Mpx |
| GPU per picture, sustained batches of 400 | 0.66 and 0.76 ms | 0.65 and 0.75 ms |
| Main thread per frame | 0.41 to 0.47 ms | 0.40 to 0.49 ms |
| Pace at 6x CPU throttle | 60.3 /s, p95 18.5 ms | 60.2 /s, p95 18.6 ms |

Short GPU samples are not usable on a busy machine: both versions scattered between 0.5 and 6.9 ms.

## Not proven, and left alone

- Nothing here was measured in the car. The saving from no longer rebuilding the drawing buffer is not in the GPU
  figure, which times the picture alone. The pixel steps are tested by unit tests, not on a slow graphics processor.
- LIGHT and DARK draw the same road: the field receives the palette, which is the same in both.
- Only upstream could change the large empty black, the 150-degree view at 130 km/h, the blocky asphalt grain, and the
  lights that are cut to a point where they pass the camera. Some broken dots remain in the farthest bends at 130 km/h.
