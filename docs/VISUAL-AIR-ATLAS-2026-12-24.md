# Air Atlas — the traffic first

Refinement of the existing radar. Feed, polling, expiry, rounded area, selection, panels, silhouettes, licences and
credits are unchanged; no new dependency, asset or request.

## What was weak

- In LIGHT the map stayed dark: grey-blue patches, speckle, roads almost invisible, dashed province borders louder
  than the city.
- Aircraft had no edge. Their drop shadow was cut away by the mask on the same element, so a red aircraft merged with
  a red or dark area.
- Every aircraft had the same size and nothing hinted at height.

## What changed

- **Map** (`radar-presentation.js`). The Atlas day and night cartography with the competing parts removed: no fields,
  small streets, rail or road edges; woods only from afar; the city as one shape; three road classes blended towards
  the ground. Country borders are solid, regional ones thin, provinces gone, disputed lines always dashed. Airports
  show ground and runways, and only IATA codes from afar.
- **Aircraft** (`radar-sprites.js`). The same licensed silhouettes, drawn once per shape and colour with a thin rim and
  a soft shadow. Fill contrast is at least 3:1 against ground and built area in every palette, by day and by night.
- **Height.** The shadow falls further with the reported altitude, always in the same screen direction. No shadow on
  the ground, and none when the altitude is unknown. It is a cue, not a scale; the figure stays in the panel.
- **Size.** 42 px stays the standard, scaled 0.8 to 1.14 only from the broadcast weight class. The 48 px target is
  unchanged.
- **Trails** fade towards their oldest measured point. Credits and status follow LIGHT and DARK.

## Cost, before and after

Same method as [Atlas](VISUAL-ATLAS-2026-12-24.md), with a synthetic feed and 92 aircraft on screen at 90 km/h.

| | Before | After |
| --- | --- | --- |
| Page processor time | 284, 292, 311 ms | 286, 303, 308, 309, 316 ms |
| GPU process time | 50, 52, 58 ms | 47, 51, 53, 54, 54 ms |
| Page frames per second | 60 | 60 |
| Map vertices per frame | 1,132,641 | 611,597 |
| Map draw calls per frame | 95 | 98 |

Under 6× processor throttling both versions ranged from about 20 to 35 frames per second between equal runs, so that
test does not separate them. The sprites cost the same as the CSS filters they replaced; they are not a proven saving.

## Not proven

- Nothing here ran in the Tesla or on a Radeon Vega 1, and the traffic was synthetic.
- An unknown altitude and an aircraft on the ground look the same on the map; the panel tells them apart.
- Slim silhouettes such as small helicopters stay thin at the standard size.
