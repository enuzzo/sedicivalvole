# Veduta — Anime by day and by night

## Scope

The owner asked for the existing Anime view to become more beautiful. This is a
refinement inside the direction selected on October 23 and the Lanterne night of
October 24: same horizon-facing composition, real GPS following, 12px point,
real geography, providers and STYLE/VIEW controls. All drawing is original code;
there is no new dependency, asset, provider or request. Nothing here is
published: branch `claude/veduta-anime-d8bfdf`, awaiting the owner's choice.

## What changed

- **Sky.** The finish draws a graded sky with towering clouds from a strip
  painted once in code (2048 × 256, cooperative slices), anchored to compass
  bearing. At night: stars, moonlit clouds and an illustrative moon at bearing 152.
- **Light.** By day the sun position is computed locally from the point and the
  clock. It sets the lit walls, the cast shadows of houses and trees, and a
  golden hour when low. The painted height stays within 28-48 degrees so that
  shapes remain legible, and shadow length is bounded. LIGHT chosen after dark
  keeps a plain afternoon.
- **Water.** Ripples in perspective, a reflection of sky, clouds, hills and
  shore lights, glints and a pale shore line.
- **Houses.** Roof colour and form, chimneys, eaves, shutters, awnings and
  window rhythm vary per building from a stable seed. These are illustration,
  not observations. The 450 nearest building polygons are drawn; ranking is now
  per polygon because one tile feature may merge many buildings.
- **Vegetation.** Clumped crowns and cypresses with a lit side, denser near the
  road, still only in source-mapped vegetation on the fixed global grid.
- **Distance.** Haze by real distance instead of one screen gradient.
- **Night.** Lit windows throw warm light on the ground and lamps keep their
  pools; roofs and crowns take a cool moon side.

Manga and Watercolor keep the previous shader and scenery builder; the golden
hashes of their buffers are unchanged. Two shared corrections are visible in
matched captures: ferry lines are no longer drawn on the water as roads, and
some near buildings that the per-feature ranking skipped are now drawn.

## Contracts

The maintained contracts are in [maps.md](agent-guide/maps.md#veduta). In short:
framebuffer alpha is a light/sky mark in the Anime frame, the clock advances
only on frames the journey draws, and houses stand on MapLibre's own per-polygon
mean height.

## Performance

Environment: Mac Apple M4 Max, headless Chrome for Testing (ANGLE Metal), Vite
dev server, `qa-veduta.html`, 773 × 601 CSS px at DPR 1.25, muted, Lugano. The
Mac was heavily loaded by other work (load average 170-220), so absolute rates
are far below the 56-60 submissions/s recorded on October 24. Before and after
were alternated in the same minutes: compare the columns, not the absolute value.

### Journeys at 6× CPU throttle, 8s moving samples

Mean submissions per second, range in brackets.

| Sample | Runs each | Before | After | Draw span before / after |
| --- | ---: | ---: | ---: | --- |
| Anime day 15 m/s | 3 | 37.5 (35.0-40.9) | 38.0 (37.0-39.6) | 4.0 / 4.1ms |
| Anime day 28 m/s | 3 | 26.3 (25.6-27.3) | 26.7 (25.4-28.1) | 4.8 / 5.0ms |
| Anime night 15 m/s | 3 | 31.2 (30.3-31.9) | 33.7 (31.8-35.8) | 6.0 / 5.7ms |
| Anime night 28 m/s | 6 | 22.6 (18.9-26.1) | 21.8 (16.5-27.1) | 6.1 / 6.4ms |

Every difference is smaller than the spread between equal runs. Night at 28 m/s
was repeated because its third run looked low; the repeats did not confirm it.
These runs precede a final reduction of the night glow from eight extra texture
reads to four, so they do not understate the CPU cost of the delivered source.

### Fixed scene, moving camera, 10× CPU throttle

Submissions per second, one run each: day 33.1 before, 32.1 after; night 30.3
before, 27.9 after (draw span 11.7 and 13.4ms). A small night CPU cost is
possible and is not separable from noise here.

### Parked

Zero frames submitted in 6s, day and night, before and after; also zero under
reduced motion. Clouds and ripples move only while driving.

### First scene

Painting the cloud strip adds about 190ms of work once per view, spread over
about 1,850 cooperative slices; the longest slice was 31.7ms on the loaded Mac.

### GPU

Timer queries at DPR 4 were too noisy on the shared GPU to give a ratio. The
tenth percentile at night after the glow reduction was 0.55 and 0.56ms against
0.48 and 0.50ms before; medians moved in both directions. By texture reads per
pixel: land by day 13 as before, land at night 17 instead of 13, sky at most 6,
water typically 8 to 16.

The tool is `prototype/drive-lab/qa/veduta-shoot.mjs` (`pace`, `spin`, `gpu`,
`still`, `shoot`). It counts WebGL submissions per animation frame, not
compositor presentation. The Tesla GPU is much weaker than this one: the finish
now samples more per pixel, and only a real drive can settle that cost.

## Known limits

- Steep DEM coasts can still fold into curtain-like shapes (Camogli, Lugano's
  promontories). The same shapes exist before this work.
- Beyond the 450 drawn houses the city stays native blocks, softened by haze.
- Physical Tesla and iPhone acceptance are open.

## Verification

Focused Veduta tests 35/35, including sun position, light bounds, cloud strip,
house buffers and the Anime program's single cloud upload. The whole suite and
the credential-free build pass, except `junction-voicing-selection`, which reads
the ignored `_references/` audio library that a separate worktree does not have.
Matched before/after captures of the running app cover lake, city, mountain and
coast by day and night parked, and the lake moving and at sunset. The phone
viewport was inspected after the change only.
