# Primary Experience Modes

Status: **both modes implemented and published; cabin acceptance is still open**
where noted. This page is the present tense. How Engine arrived here is in
[Engine integration](ENGINE-INTEGRATION-2026-09-07.md),
[road progression](ENGINE-ROAD-PROGRESSION-2026-09-08.md) and the
[combustion synthesizer](ENGINE-COMBUSTION-2026-11-06.md).

## The two modes

Two equal modes, chosen on the launch screen and switchable while running. The
active one is always unmistakable. Public selectors say **Music / Engine**;
**Flux** is the internal and historical name of Music.

| Mode | Sound | Picture |
| --- | --- | --- |
| **Engine** | Eleven voices: Mono, Rosso and Touring from declared-MIT recordings, and eight from an original combustion synthesizer: V8 Cross-plane, V8 Flat-plane, Flat-Six, V10, V12, Five Turbo, Boxer Rumble, Straight Six | A race cluster: LED tachometer, shift lights, plates and oscilloscope traces, with one TAMARRO key |
| **Music** | *Play the Road*: four adaptive scores, FRACTURE, JUNCTION, NIGHTSHIFT and NIGHTCAST. *Soundtrack*: Illobo Featured and the Jamendo library, always at authored speed | Aperture, Vertigo, Meridian, Atlas, Drivey, PRTCL, the Gradient family, Air Atlas, the Veduta trial and Basalt, plus the passenger destinations Discover and Stats for Nerds |

## What they share

- one GPS/Demo speed stream and motion-event contract, with a fixed 130 km/h
  energy ceiling;
- one location permission, one AudioContext and one unlock gesture;
- master mute, output limiting and vehicle-alert safety;
- diagnostics, privacy rules, reduced motion and graceful degradation.

They do not blend. Engine is dry: it bypasses every Music effect, the braking
UNDERWATER included. On a switch, speed and filter state carry on, only the
incoming mode prepares, the crossfade is bounded, and the mode left behind
stops its scheduling and expensive rendering.

## Engine tells the truth about its signals

The browser knows GPS speed. RPM, load, gear, boost and shifts are derived
acoustic values, never labelled as real Tesla RPM, throttle, gear, CAN data or
motor load. Public Engine shifts by itself; the protected LAB adds a manual
bench and the A/B listening route.

## Music effects

- **Braking UNDERWATER** is the only automatic effect. Firm braking muffles the
  sound and bends every visual. Turning its key off silences the audio part and
  keeps the picture (`VISUAL ONLY`). OPEN and BLOOM are retired.
- **Eight pads** belong to the passenger: Flanger, Reverb, Underwater, Phaser,
  Bitcrush, Bass Cut, Mid Focus and High Cut. They play over both Play the Road
  and Soundtrack.

## Boundaries

- Engine pictures borrow the grammar of instruments without copying a protected
  cluster.
- Music pictures stay abstract, except the geographic views, which follow real
  places. Vertigo and Drivey keep their upstream files byte-identical behind
  external bridges.
- Aperture is the default for a fresh session or an unknown saved choice.
- An entirely new visual direction goes through two generated proposals and the
  owner's choice. BASALT came that way:
  [briefs](VISUAL-DIRECTION-BRIEFS-2026-12-22.md), [Basalt](VISUAL-BASALT-2026-12-24.md).

## Still open

Car listening of the combustion voices and of the balance between the four
scores; sustained frame rate and heat on the Tesla; real-road sensitivity of the
curves. Three later scores (CUTWATER, LOWTIDE, STILLWATER) are in
preparation and do not appear while driving. Nobody has yet heard NIGHTCAST or the
[generated engine grains and starts](ENGINE-FOLEY-2026-12-24.md) in the car.
