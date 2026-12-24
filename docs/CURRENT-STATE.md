# Current Project State

This page is the present tense: what exists, what is live, what is verified and
what is still open. It is rewritten, not appended to. The dated section-by-section
history up to September 24, 2026 is preserved verbatim in
[the current-state archive](archive/CURRENT-STATE-HISTORY-2026-09-24.md); its
build, commit and status labels are navigation evidence, not proof of the
current deployment ([Recovery](agent-guide/recovery.md)). Releases are indexed in
the [DEPLOY release table](DEPLOY.md#release-table).

## Live release

- Canonical [https://sedicivalvole.app/](https://sedicivalvole.app/): the last
  recorded publication is **20261224-1705.d004570**, version 0.1.0 (December 24: engines v9
  with generated grains and starts, NIGHTCAST, What's new and its five accepted details), with
  its checks in [DEPLOY](DEPLOY.md#five-accepted-details--2026-12-24). Nobody has heard the
  engines or NIGHTCAST by ear, and none of the day's visuals has been seen in the car. The
  Veduta real-car trial of October 23 remains part of it.
- **In the repository, not in the app:** the first three climbs of FRACTURE, the old
  NIGHTCAST draft and LOWTIDE. The jungle FRACTURE that was
  live until December 23 (`score-core.js` and its modules) stays unbundled as a way back
  until the owner has heard the new one in the car.
- Rollback: `scripts/rollback-release.sh <tag-or-commit> [--publish]`, with the
  source tags `pre-night-instrument-20260924`, `pre-structural-20260924` and
  `pre-engine-20260924`, `pre-revamp-20261222` at prior live `722ae72`,
  `pre-band-20261223` at prior live `c1b8b93`,
  `pre-visuals-20261224` at prior live `7b311ba`,
  `pre-engine-foley-20261224` at prior live `de3e081`, plus
  `pre-veduta-20261023` at prior live `2928503`
  and `pre-veduta-loading-20261023` at `4969ee2`
  ([DEPLOY / Rollback](DEPLOY.md#rollback)).

## Veduta — experimental real-car trial

**VEDUTA 11** is published for the owner's trial as a standalone illustrated travel
view, using admitted real GPS samples, the shared MapLibre runtime, actual
terrain/vector data and original lightweight vehicle symbols. The owner selected
the elevated forward-facing composition on October 23. Anime, Manga, Watercolor,
Model 3 Highland, Model Y, a simple point and six illustrative body colours are
in the view. A terminal whole-scene illustration pass now treats native
terrain, sky, roads and water together with nearby custom geometry. Anime uses
stronger normal-based light/shade, Manga uses ink/retino, and Watercolor retains
structural edges beneath paper/pigment. STYLE/VIEW use the shared two-line keys
and popover. See [scope](VEDUTA-2026-10-23.md) and the
[art iteration](VEDUTA-ART-2026-10-23.md).
Owner inspection changed the default to a small fixed-size GPS dot after
rejecting the enlarged car; optional car symbols no longer use that enlargement.
Source `92cd1d7` prepares complete scenery in cooperative slices and runs exact
merged normals/edges/bounds in an owned worker. A candidate captures its medium
and geographic origin; both switch only when the group is ready. Tile updates
coalesce; hard changes, hide and removal cancel private work. The finish no
longer queries GL state per frame. Geometry, density, shader and resolution
remain unchanged. Compiled `20261023-1706.92cd1d7` passes 1,152 tests, 16/16
chrome, 14/14 text fit and 840 exact hashes. In a matched 150-second >2km
synthetic CPU4× journey, draw submissions improve 55.8 → 59.5Hz, long tasks
38 → 5 and their maximum 626 → 110ms. The final maximum submission gap is
164.5ms; an intermediate 758.4ms outlier remains unexplained. This is not
presented FPS, Tesla emulation or complete hitch removal. See
[performance evidence](VEDUTA-PERFORMANCE-2026-10-23.md).
Browser checks cover medium changes, synthetic travel beyond the 180m scenery
refresh boundary, GPS pause/recovery, optional vehicles, keyboard/outside
dismissal and phone options in both appearances. Artistic P1 findings remain
open in [design QA](../design-qa.md); trial publication does not close physical
endurance or final art acceptance.
Anime then gained a painted cloud sky, light that follows the hour with cast
shadows, reflecting water, varied houses, denser crowns and a moonlit night, on
the owner's choice of December 23. Manga and Watercolor keep their look. See
[Anime art](VEDUTA-ART-2026-12-23.md). Veduta also follows the frames the car
really draws, up to the display's own sharpness; no drive has confirmed it yet.
See [performance for the car](VEDUTA-PERFORMANCE-2026-12-23.md).

## The product

Sedicivalvole is an experimental browser instrument for the Tesla display while
driving — `773 × 601` CSS px beside the vehicle view — with an optional iPhone
passenger remote. GPS speed and heading drive the visuals and the music; firm
braking drives UNDERWATER. The source is public under PolyForm Noncommercial and
the product remains experimental.

## Tesla display

- **Interface.** The owner-selected [Night Instrument](NIGHT-INSTRUMENT-2026-09-24.md):
  plates of keys with LED state, an odometer speed display with a 130 km/h
  gauge, artwork-led footer keys, gallery libraries and a Signal Gate launch.
  Light, Dark and Auto appearance share one geometry; palettes come from the
  shared catalog of **10 themes** (PEARL 01 to SULPHUR 10). Rules:
  [Interface](agent-guide/interface.md), [Design system](DESIGN-SYSTEM.md).
- **Modes.** Music and Engine, chosen in the Launch Cockpit before START.
- **Visuals.** APERTURE, VERTIGO, MERIDIAN, ATLAS, DRIVEY, PRTCL, the GRADIENT
  family (JAPANESE MIST, ACID ORCHARD, CHROMATIC SILK), AIR ATLAS and the VEDUTA
  trial, plus the
  passenger destinations DISCOVER and STATS FOR NERDS. Aperture, Meridian and
  PRTCL bend with fresh, trusted GPS heading and return to neutral on loss or
  reduced motion; in Play the Road they also answer the beat. BASALT 12, a field of
  stone columns, was published on December 24: [Basalt](VISUAL-BASALT-2026-12-24.md). [Visuals](agent-guide/visuals.md).
- **What's new.** A key above the start panel opens one page that is both changelog
  and guide: new now, earlier, how it works. Each item has a picture, the build that
  brought it and "Try it now", which starts that very thing. A compact splash shows
  the four main items once per release (`src/news/news-model.js`, `NEWS_ID`).
- **Play the Road.** JUNCTION (sampled Jungle), FRACTURE (one song played by a
  computed band, `84–130 BPM`, with verse and chorus above `66 km/h`; the owner's
  December 23 choice, which replaces the no-lead, `162–176 BPM` contract) and NIGHTSHIFT (sampled
  Synth-pop, `85–140 BPM`) are ready, with NIGHTCAST, the band's second song
  (D minor, `70–118 BPM`; no person has heard it yet). CUTWATER, LOWTIDE and
  STILLWATER are preparing and do not appear on the driving surface.
  [Music](agent-guide/music.md).
- **Soundtrack.** Illobo Featured recordings and the Jamendo library by pace
  and genre, with exact-track choice and attribution.
- **Performance FX.** Eight pads — FLANGER, REVERB, UNDERWATER, PHASER,
  BITCRUSH, BASS CUT, MID FOCUS, HIGH CUT — where the three band effects are
  clean fourth-order filters; braking UNDERWATER has its own master.
- **Engine.** Eleven voices. Mono, Rosso and Touring come from declared-MIT sample
  banks with a dry full-body voicing, automatic virtual gears, RPM that follows
  a predicted GPS speed between samples, clutch slip on pull-away, a race
  cluster (LED tachometer, closing shift lights, equal plates, oscilloscope
  traces) and one TAMARRO show-off key; the protected LAB compares Refined and
  Full body. Since November 7 eight more voices from an original combustion
  synthesizer are public too (owner decision); since December 24 their valve ticks,
  exhaust pops and parked start come from
  [generated sounds](ENGINE-FOLEY-2026-12-24.md). The LAB compares each against
  Rosso and, since December 22, against three unreleased candidates of itself;
  car listening remains open.
  [Engine](agent-guide/engine.md).
- **Maps and places.** Atlas and Air Atlas on MapLibre, Discover's nearby
  Wikipedia/OSM index with send-to-navigation, and Stats for Nerds, under the
  scoped [geographic privacy](agent-guide/maps.md#geographic-privacy) rules.
- **Diagnostics.** The integrated coordinate-free report; in Dev mode automatic
  reports reach the project mailbox every 15 active minutes.
  [Diagnostics and reports](agent-guide/diagnostics-reports.md).

## Passenger remote and phone

- **Remote.** QR pairing over the encrypted relay; a Now-on-display hero; tabs
  for Visual, Music, FX and Palette (Engine, FX and Palette in Engine mode);
  Soundtrack browsing by source, pace and genre with a playable track list; a
  momentary XY filter pad; live appearance and palette synchronisation; Forget
  this display.
- **Phone as display.** The September 1 queue item
  “Build the queued landscape-first iPhone presentation” is implemented in
  code: a landscape layout with safe-area insets and an inert portrait rotation
  notice that keeps the running session. Its physical Safari acceptance is
  still open.
- **Phone motion input** (`FI-013`) stays an experimental QR/direct-link path;
  GPS remains the speed source.

## Verification in the repository

| Gate | Command | What it proves |
| --- | --- | --- |
| Native tests | `npm test` in `prototype/drive-lab` | Models, audio graph, protocol, source contracts (1,229 cases on December 23; one of them needs the private `_references/` library) |
| Visual regression | `npm run qa:visual` | 16 frozen chrome screens at `773 × 601` and `390 × 844`, both appearances |
| Response | `npm run qa:response` | Tap-to-sound and brake latency, frame pacing, score and FX cost, long-session memory |
| Engine acoustics | `npm run qa:engine-acoustics` | Noise share, shift dips and cruise cut-outs, per voice and per LAB candidate |
| Text fit | `npm run qa:text-fit` | No clipped chrome text across 14 running, muted, brake-off, visual and Engine states |
| Interface QA | `scripts/qa-night-instrument.mjs` | Running chrome, surfaces, geometries and a real local display↔phone pairing |
| Curve QA | `scripts/qa-visual-curves.mjs` | Aperture/Meridian through the real geolocation callback |
| Build identity | `npm run build` | 840 exact static hashes for the October 23 Veduta loading build, `VERSION` and HTML identity |

Browser and office evidence never closes a physical gate
([Delivery](agent-guide/delivery.md)).

## Open physical acceptance

- Night Instrument legibility and touch in the Tesla cabin, and the GPU cost of
  its transitions and the curved fields during sustained driving.
- iPhone Safari: remote pairing and use on the road, and the landscape display.
- Real-road curve sensitivity for Aperture, Meridian and PRTCL.
- Network continuity when the car leaves the iPhone hotspot for its own cellular
  link.
- Low-volume listening across the three ready scores and braking UNDERWATER;
  JUNCTION real-audio pitch admission stays disabled until source provenance
  passes its gates.
- The standing Tesla test codes in
  [`TESLA-TEST-QUEUE-2026-08-31.md`](TESLA-TEST-QUEUE-2026-08-31.md).

## Direction and queue

- Next session, on the Mac: [handoff of December 22](HANDOFF-MAC-2026-12-22.md). It
  includes the owner's request to rework the Play the Road music.
- Waiting for the owner: Engine candidates by ear, and the choice between two new
  visual directions once their images exist
  ([briefs](VISUAL-DIRECTION-BRIEFS-2026-12-22.md)).
- Standing order from [owner decisions](OWNER-DECISIONS-2026-09-07.md):
  reliability, then Engine, then iPhone.
- September 24 owner decisions after the Night Instrument release: structural
  work approved in full (cascade layers and dead-rule removal, `src/app/`
  presentational modules, visual regression gate, one-command rollback,
  this slimmer documentation); Night Instrument on Atlas, Stats, Discover and
  the report; real dark preview frames; one motion system; Soundtrack browsing
  and the XY filter on the remote; a stronger Aperture curve with a smooth
  receding wall; a portal-corridor Meridian that follows curves. Not now:
  personal presets and the end-of-trip summary card (owner, September 24,
  after the stop/end detection proposal). Later: FX hits quantized to the
  score's beat.

## Documentation map

| Kind | Documents | How to use them |
| --- | --- | --- |
| Current | this page, `README.md`, `PRODUCT-SPEC.md`, `TECHNICAL-DIRECTION.md`, `ROADMAP.md`, `MODES.md`, `SESSION-HANDOFF.md` | Describe the repository and verified state now |
| Rules by subsystem | `agent-guide/*.md`, `DESIGN-SYSTEM.md` | Durable decisions and contracts per owner |
| Evidence | `DEPLOY.md`, `DIAGNOSTICS.md`, `CHANGELOG.md`, dated focused records | Release and verification chronology |
| Knowledge | `MUSIC-CRAFT.md`, `LOCAL-SHADERGRADIENT-LAB.md`, licensing and reference studies | Technique, provenance and local instructions |
| Future ideas | `FUTURE-IDEAS.md` | Owner ideas; agent proposals stay separate and unapproved |
| Archive | `archive/` | Verbatim earlier versions of long living documents |

`SESSION_HANDOFF.md` is a retained legacy filename and points to the canonical
hyphenated [`SESSION-HANDOFF.md`](SESSION-HANDOFF.md).
