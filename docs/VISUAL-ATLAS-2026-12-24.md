# Atlas — one map hierarchy, by day and by night

Refinement of the existing Atlas. Same provider, tiles, font, view modes, places, privacy rules and credits; no new
dependency, asset or request. MapLibre stays at 6.7.0.

## What was weak

- LIGHT kept a dark map under light chrome. Palette maps mixed grey-blue land use patches with speckle, and roads
  were weaker than borders.
- Colours came from the palette without a lightness order, so water could turn pink or green and fields could be
  louder than the city.
- The vehicle was map data refreshed eight times a second: it stepped at speed and kept a parked map repainting.
- The accent was shared by places, route and vehicle, so nothing led.

## What changed

- **Cartography** (`atlas-cartography.js`). Natural and Palette each have a day and a night version on one fixed OKLCH
  lightness ladder: ground, built area, green, water, roads by class, names. Water keeps a blue hue in all ten
  palettes. Roads take the secondary colour. The accent is kept for what moves and is only made lighter or darker,
  until it separates from the ground.
- **Roads and names by zoom.** Width and presence follow class and zoom; only roads that carry traffic have an edge
  from afar. Towns, smaller places and water have three distinct voices. No name is under 14 px.
- **Vehicle.** A page element moved on every frame: an arrow with a known heading, a dot without one. Its pulse stops
  when the position is not live and with reduced motion. A short head line joins it to the recorded route.
- **Camera.** Heading-up views look up to 14% of the map height further ahead between 0 and 90 km/h, with one time
  constant at any frame rate. North-up, Area and Trip do not. The follow function shared with Veduta is unchanged.
- **UNDERWATER** changes constant opacities only, so braking never makes MapLibre rebuild tiles.

LIGHT with the Natural map keeps the pastel character selected earlier. The trip report map and Fly With call the same
functions without a day/night argument and keep their day and dark maps; both take the new colours.

## Cost, before and after

Apple M4 Max, headless Chromium, 773 × 601 at DPR 1.53 (canvas 966 × 751), Natural map in LIGHT, three alternating runs
of six seconds. Processor time is per second of wall time, because frame rate and GPU timers moved more between equal
runs than between versions while the machine was shared.

| | Before | After |
| --- | --- | --- |
| Parked: map frames per second | 8.3 | 0 |
| Parked: page processor time | 100, 103, 111 ms | 93, 94, 97 ms |
| 90 km/h: page processor time | 227, 231, 256 ms | 230, 231, 239 ms |
| 90 km/h: GPU process time | 94, 96, 115 ms | 99, 103, 103 ms |
| 90 km/h: map frames per second | 60 | 60 |
| 90 km/h: draw calls per frame | 78 | 82 |
| 90 km/h: vertices per frame | 325,769 | 372,555 |

A first version cost 122 draws: route layers that alternated between two sources made MapLibre mask every tile again.
Layers of one source now stay together, and the head line is drawn only from zoom 14, where it can be seen.

Because a parked map rests, diagnostics count its long pauses as observation gaps, not as slow frames.

## Not proven

- Nothing here ran in the Tesla or on a Radeon Vega 1. Parity is measured on a much faster GPU.
- Day and night legibility were judged on captures, not in the car.
- Captures use public places in Milan and Lugano; dense or poorly mapped regions were not reviewed.

Repeat with `qa/atlas-shoot.mjs` (`shoot`, `film`, `cost`, `pace`, `bench`, `layers`).
