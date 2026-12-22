# Roadmap

> **Historical record.** Kept for its decisions and evidence, not as a queue.
> For what exists, what is live and what is open, read
> [the current state](CURRENT-STATE.md).

## Next-work direction — September 18

Current canonical **20260918-2212.721274c** completes **N01**: Drivey uses the
familiar forward view and one Normal/Wire control with shared palettes. Old
camera choices migrate without losing render mode. Tests **891/891**, focused
Drivey/session **20/20**, all **51** upstream hashes, production **827** hashes
and local/live browser checks pass. [Delivery evidence](HEALTH-CHECK-2026-09-18.md#drivey-forward-only-continuation--september-18).

[The current N01–N04 ledger](OWNER-DIRECTION-2026-09-18.md) keeps dynamic Aerial
retired and **N02 Conditions deferred** at the owner's request to avoid Tesla
weather overlap. **N03/N04** iPhone motion and paired Tesla sensor input remain
feasibility work, not implemented features. Physical acceptance, R06 and the
production-release decision remain open. No upload remains from N01.

## Operational precedence — 2026-09-10

Use the [current milestone reconciliation](MILESTONE-CHECKLIST-2026-08-31.md#current-precedence--2026-09-10)
for implementation, publication and remaining evidence. Dated plans below retain
provenance, not a separate active queue. Road UI, OSM Discover, Air Atlas direction A
and airport flags are published in **20260910-0117.3a1a0e2**. Physical acceptance,
real inbox receipt and existing Engine source-bank research remain separate.
This documentation reconciliation opens no new product work.

The owner-selected [Engine A/B listening LAB](ENGINE-LISTENING-LAB-2026-09-08.md)
compares the 0834 reference and 1102 refinement on one 68-second route, with
local preference/notes and JSON export. The public default retains the 1102
audio calibration. This supersedes the earlier pending-direction proposal.

## September 8 Tesla listening refinement

The owner accepted the improved road behavior of build 0807 and praised the first
three voices at high volume, while requesting drier definition and less synthetic
Otto/Cinque/Turbine. [Current research, acoustic changes and acceptance](ENGINE-LISTENING-REFINEMENT-2026-09-08.md)
record later second-to-third shifts, focused sample mixing, shorter pressure
resonance and subdued blade tones. No added reverb or upstream media edits.
The owner-selected A/B annotation LAB now implements repeated listening and saved feedback.
This note supersedes older claims that all physical Engine listening is untested.


Current executable status is reconciled in [NIGHT-WORK-2026-09-07.md](NIGHT-WORK-2026-09-07.md). Visual recovery, Engine, separate Atlas/Stats and 15-minute default-Dev automatic diagnostics are already published; [DEPLOY.md](DEPLOY.md) records proof. The older phase narrative below preserves decision history, not an instruction to rebuild shipped features.

September 7 owner follow-up: [accepted surfaces, recovery, Engine-first sequence,
travel ATLAS/statistics and future Standard/Dev diagnostics](OWNER-DECISIONS-2026-09-07.md).

For September 7 operational status, use the
[reconciled checklist](MILESTONE-CHECKLIST-2026-08-31.md#operational-reconciliation--2026-09-07)
and [owner answers](OWNER-ANSWERS-2026-09-07.md). Newer Tesla Compact,
Gradient-family and curated-experience decisions supersede older phase wording.
Engine follows the focused reliability checkpoint, not completion of the release
milestone that itself requires Engine in the current dual-mode scope.

The original brief accumulated features before validating the two hardest risks: the real Tesla browser and perceived audio quality. This roadmap gates those risks first.

## Phase 0 — Source safety and direction baseline

Status: **COMPLETE**.

- archive inventory, integrity, hash, and suspicious-path review;
- complete technical and visual reading;
- ignored `_references/` library;
- Git initialization and ignore validation;
- versioned specification, critique, architecture, licensing, and deployment notes;
- secret-safe local deployment configuration.

## Phase 1 — Real Tesla capability profile

Status: **PARTIAL VEHICLE PASS**. Split-view display, WebGL2, Web Audio, AudioWorklet, WASM, storage APIs, touch points, and numeric GPS speed are photographed on the target vehicle. The owner-supplied complete build-`20260831-0853` attachment closes the coordinate-free v3 `GPS → SENT → received` path and establishes approximately 10 Hz / 2.5 m GPS plus phase-specific performance evidence. It also reproduces ATLAS at `23.15 FPS` / `51.7 ms` p95, so fresh post-mitigation frame/thermal evidence, physical reach, and complete audio acceptance remain pending.

Measure:

- CSS viewport, screen, VisualViewport, DPR, safe-area behavior, and orientation;
- Geolocation availability, permission, update cadence, `coords.speed`, null values, and accuracy;
- AudioContext unlock, sample rate, latency hints, AudioWorklet, and background behavior;
- WebGL2/GPU limits, frame pacing, context loss, storage, service-worker, and cache behavior;
- touch reach and physical legibility while parked.

Gate: a repeatable vehicle report with no invented values. If GPS speed is absent or unreliable, Demo/manual mode becomes first-class rather than hidden failure recovery.

## Owner calibration surface

Status: **PUBLISHED; AUTHENTICATED OWNER AND VEHICLE ACCEPTANCE PENDING**.

- selected Focus Canvas interface at desktop, mobile, and exact Tesla viewport;
- server-side PHP authentication, expiring session, logout and protected mail route;
- typed `param`/`command`/`state` protocol with declared parameter manifests;
- all three PRTCL families plus 18 bounded grouped/context controls;
- independent disposable MUTE/generative/sampled test audio, excluded from visual presets;
- one coordinate-free preset for import, copy and explicit authenticated email.

## Phase 2 — Flux visual direction

Status: **SECOND SELECTION REOPENED; CURRENT ACCEPTED BUILD IMPLEMENTED**.

Exactly three revised minimal directions were presented after the luminous-axis rejection. The selected **Modular Aperture** direction uses a flat Braun/Swiss control plane and one continuous square-module field that shrinks and bends from a complete multi-colour mosaic into a centered tunnel. Ten body themes now serve the original renderers. The Laminar alternative is preserved only as an ignored study because its visible resemblance to Infinite Lights requires a stronger independent reinterpretation before use.

After REGISTER was rejected, the required second three-direction gate presented
**PLUMB**, **SLIP**, and **WAKE**. PLUMB reached a local prototype, triggered its
own strings/bars retirement rule at the exact Tesla viewport, and was rejected
before publication. WAKE was selected and implemented, then rejected after
repeated live review and removed from the product; SLIP remains proposal-only.
DRIVEY 05 later entered through a source-faithful integration of
the separately licensed Rezmason runtime. The source checkout now contains six
implemented environments. The rejected PRIMORDIAL field has been removed from
the product while its history and provenance remain recorded. All current
environments use the same ten curated themes; Aperture remains the safe default.

## Phase 3 — Flux signal and music spike

Status: **THREE AUTHORED SCORES AND SOUNDTRACK IMPLEMENTED; VEHICLE LISTENING PENDING**.

Implemented:

- nullable GPS normalization, deadband, smoothing, and bounded Demo input;
- tempo knee with asymptotic ceiling;
- continuous domain response separated from discrete layer/Brake events;
- sample-accurate AudioWorklet transport, bar/phrase-quantized arrangement, hysteresis, asymmetric dwell, crossfades, and limiter;
- FRACTURE: ambience-only launch, ten four-bar sections, production atmosphere/harmony/low-end/rhythm lanes with the recurring riff and response retired, three authored half-time rhythm families before the `88 km/h` full-break gate, offline rendering, development-only voice audition, and measured brake processing;
- one shared braking UNDERWATER gesture; OPEN and BLOOM are retired and ordinary acceleration adds no reactive effect;
- fixed `130 km/h` road-response ceiling, early tunnel visibility near `40 km/h`, and curated `APERTURE 01` environment;
- filtered acceleration/deceleration envelopes with single direction-change cues and steady-state decay;
- deterministic desktop signal tests.

The two earlier synthesized spikes were explicitly rejected. FRACTURE replaces
them with the authored Jungle / Drum & Bass score that now runs in the browser.
Automated checks and a live desktop smoke test pass; musical acceptance still
requires a real Tesla listening session.

Completed in the current working line:

- JUNCTION's 24-clip browser runtime uses one 5.8 MB segmented Opus music bank built from 76 distinct recordings. Its eight performance states each own three interchangeable complete performances under one fixed E-minor harmonic grammar. Only one tonal performance plays at a time, changes stay on complete eight-bar boundaries, recent memory prevents an immediate repeat, 40 km/h remains at 127 BPM, 60 km/h remains at 135 BPM, and rest has no break or bassline;
- JUNCTION and NIGHTSHIFT share one `0.72` sampled-performance entry gain. A
  reproducible FFmpeg/EBU R128 audit measures every encoded asset in both tracked
  banks; the common gain closes NIGHTSHIFT's runtime calibration gap, while
  FRACTURE remains unchanged after its existing full-trajectory test reproduced
  `-16.775 LUFS` and `-1.319 dBTP`;
- the bank contains a mixed, processed production rather than loose source samples; browser-delivered bytes remain downloadable and are not described as secret;
- SOUNDTRACK now uses server-side Jamendo catalogue and exact-ID audio relays,
  short-lived metadata, and three transient previous/current/next media elements
  in both the App and owner LAB. MediaElementSource routing preserves authored
  `1×` playback while a shared footer EFFECTS master applies braking
  UNDERWATER without suppressing its visual envelope; PLAY THE
  ROAD starts enabled and SOUNDTRACK requires fresh-session opt-in. Four independent manual controls apply
  flanger, reverb, chorus, and beat repeat. The visible active-track card carries
  artwork, artist, title, licence, provider credit, and direct source link.
  Effects-disallowed, ND, unknown, incomplete, or stale items fail closed;
  neither audio nor credentials enter persistent browser or repository storage.
  The running Music drawer now has two persistent horizontal top selectors for
  **Play the Road** / **Soundtrack**. Play the Road presents its two sampled
  scores side by side and the responsive-generative score full-width below;
  Soundtrack gives equal hierarchy to a
  compact rotating **Illobo Featured** playlist and **Jamendo Library**, previews
  real covers, rotates its mix every 30 minutes, and starts immediately from a
  chosen Jamendo pace, one of 15 live-verified genres, or an exact track. Pace is a passenger-selected
  editorial filter only and never follows road speed or retimes a recording.
  Illobo Featured now uses both approved supplied LOBO identity variants on an
  unclipped square dark field with a continuous four-second-per-direction
  crossfade between a white-on-black solid state and the original black-on-
  graphite outline state, and active fixed playback publishes
  `16 - Artist - Track title` to the browser page title for the Tesla media
  surface.
  The office implementation now applies nominal `450 ms` equal-power skips and
  rapid retargeting, keeps audible credits synchronized to the gain vector, and
  adds a current-public-track QR handoff. Canonical publication,
  physical-Tesla listening, and target-vehicle effect tuning remain pending.
- the footer palette is now a fixed two-row block at the far right (`138 px` at
  the Tesla breakpoint, `160 px` on desktop), with the recovered centre span
  reserved for future controls. MUTE and EFFECTS changes emit a short centred
  confirmation;
- launcher, footer, and picker catalogue names now use separate Title Case
  display labels while functional micro-labels retain uppercase; footer names
  and numbers share one baseline and one type size without changing registry IDs;

Queued next:

- keep every later score disabled and marked `IN PREPARATION` until it has an authored runtime;
- profile simultaneous AudioWorklet and WebGL rendering on the target Tesla;
- preserve shared speed, per-domain response, brake, safety, and diagnostic contracts when the runtime can switch more than one authored score.

Gate: FRACTURE and JUNCTION accepted during a real drive, no audible jitter or
stop/start phrasing at JUNCTION section changes, all
automated tests green, and no masking of vehicle alerts.

## Phase 4 — Flux generative renderer spike

Status: **NINE SOURCE ENVIRONMENTS IMPLEMENTED; THREE SHADERGRADIENT VISUALS AWAIT TARGET-TESLA ACCEPTANCE**.

Implemented:

- procedural WebGL2 Modular Aperture field with no texture asset;
- bounded road response, palette, aggregate pulse, Brake, and asymmetric deceleration response;
- reduced-motion behavior and continuously redrawn Canvas2D fallback;
- flat Braun/Swiss interface, compact diagnostics, icon-only audio state, vertically ordered Visual/Music controls, and shared `PALETTE` selection at `773 × 601`.
- dark tunnel terminus plus off-canvas resting chrome with a persistent speed readout and wake-first interaction.
- outward high-speed flight, non-linear flow response, true-zero Demo dwell, and an opaque high-contrast speed frame.
- a complete four-color square wall that recedes intact from `0–40 km/h`, disappears at the dark terminus, and reveals the existing tunnel and high-speed Plaid field without full-frame coordinate interpolation;
- selectable `VERTIGO 02` using the byte-identical upstream Interstate 7 scene with its road, repeated side lights, opposing car trails, bloom, fog, camera, deep distortion, and original dependencies;
- an external `0–130 km/h` bridge that slows the original clock from stopped to its non-boosted `1×` rate and maps FOV from `90°` to `150°`, without editing the vendor runtime.
- original `MERIDIAN 03`, rebuilt against the selected reference as a low stable corridor of sparse oblique blades and longitudinal shoulder planes. A frame-rate-independent `0.22 s` acceleration / `0.62 s` braking response prevents GPS steps, while the `50–124°` FOV progression remains visibly active across the complete `0–130 km/h` range. UNDERWATER uses a stronger `−11°` projection, motion/glow compression and fog increase, followed by one continuous `0.50 s` visual surfacing. Bounded field motion, depth compression, peripheral stretch and parallax carry speed without conventional buildings, cloud slabs or a particle field;
- lazy-loaded `ATLAS 04`, with a minimal palette-owned OpenFreeMap vector style, 3D buildings, an explicit no-GPS Milan flight mode, hard-clamped `0–85°` manual pitch, a bounded high-cadence timestamped position feed, a bright complete-session route that compacts old detail instead of losing the origin, and one interpolated vehicle point with a one-second ripple. The selected vertical Drive Lab prioritizes journey telemetry and deliberately contains no Discover/Wikipedia duplication. Repeated real-Tesla evidence around 23 FPS triggered a MapLibre-only `1.25×` framebuffer ceiling and consolidated `8 Hz` marker update; stable measured 30 FPS remains the next vehicle gate. The selected Navigator Plaque now exposes a rendered-tile road name, English cardinal, degrees and a continuously rotating filled arrow without reverse geocoding; target-Tesla glance and motion acceptance remain open;
- source-faithful `DRIVEY 05`, with 51 byte-identical upstream files pinned at
  `5104cdade2a3158786b05b9b0680a50e942830cf`, a separate project-owned iframe
  shell/bridge, upstream automatic road/curve following without random player
  weaving, a shared frame-rate-independent road response, actual timestamped
  audio-macro envelopes, a lane-centred motionless zero hold, deterministic
  opposing-only NPC placement that fails closed to zero traffic, distinct native
  accent/secondary palette channels, compact
  Hood/Rear/Aerial and Normal/Wire cycling controls, and no dropdown panel;
- human-approved and canonically published `PRTCL 06`, with one bounded WebGL2 renderer adapting the
  directly authorized Fractal Frequency, Murmuration, and Axiom formulas;
  `24,000` / `16,000` / `37,000` fixed draw counts; a direct `94 × 34 px`
  text-only TYPE cycle separate from Palette; and native speed, music,
  UNDERWATER, reduced-motion, failure, and cleanup behavior;
- owner-selected `GRADIENT 08` family with Japanese Mist, Acid Orchard, and
  Chromatic Silk variants, using their exact registered ShaderGradient settings in
  one separate lazy product chunk. Each begins at half its LAB base rate at
  rest, reaches its bounded endpoint at `130 km/h`, admits bounded Play the Road
  audio response, keeps Soundtrack speed-only, and owns reduced motion,
  telemetry, error handling, and Canvas2D fallback. The old project-owned
  Gradient renderer is deleted and its saved preference migrates to Japanese
  Mist;
- safe environment preferences: every implemented choice remains intact, while
  PLUMB, WAKE, PRIMORDIAL and other missing, retired or invalid identifiers
  resolve to Aperture;

Queued next:

- decide which visual and score combinations become authored audiovisual environments once more than FRACTURE is selectable;
- retain PLUMB, WAKE and PRIMORDIAL as rejected decision records and SLIP as
  proposal-only;
- validate PRTCL's stronger UNDERWATER collapse/recovery and each of Japanese
  Mist, Acid Orchard, and Chromatic Silk across the speed/audio boundary, frame
  pacing, grain, switching, background/foreground, and thermal behavior on the
  target Tesla;
- keep the standalone and authenticated ShaderGradient LABs as the controlled
  place for tuning and export; any upstream source modification still requires
  a fresh explicit owner decision and retained MIT inventory;
- profile the unmodified Interstate 7 renderer on the target Tesla; any later travel, projection, curvature, density, palette, or geometry changes require a new explicit product decision and must not be folded into the upstream-integrity checkpoint;
- verify each environment at rest, intermediate speed, full road response, and sustained deceleration at `773 × 601` on the target vehicle.

Gate: stable frame budget on the slowest target vehicle, graceful degradation, and no audio degradation while the renderer runs.

## Phase 5 — Engine mode discovery

September 7 update: the owner selected Telemetry (direction 2) and explicitly
admitted the pinned MIT source and WAVs. GEAPS with three profiles, AUTO and
protected LAB MANUAL is implemented; [verification and vehicle gates](ENGINE-INTEGRATION-2026-09-07.md).
The original discovery checklist below is historical; first listening is A12.

Status: **CONFIRMED MODE, DESIGN AND AUDIO SPIKE PENDING**.

- define the synthetic speed/acceleration → RPM/load/shift model without claiming vehicle telemetry;
- evaluate procedural synthesis versus licensed loop/sample packs;
- present exactly three Engine-specific Product Design directions;
- explore instrument-inspired visuals such as an abstract tachometer, throttle/load field, acceleration trace, or mechanical light system;
- define click-free mode switching, preload budget, persistence, and shared master controls;
- validate Engine audibility and safety against vehicle alerts.

Gate: one selected Engine visual direction, one musically credible engine model, deterministic mapping tests, explicit asset provenance, and a safe dual-mode transition.

## Phase 6 — Focused dual-mode MVP

Planned only after vehicle evidence:

- selected visual family with per-layer parameters;
- an always-reachable, unmistakable Engine / Flux selector;
- separate Engine and Flux audio/rendering modules over one normalized speed pipeline;
- proven signal source and Demo fallback;
- musically accepted core arrangement;
- park-first setup, Stop/Mute, and large touch controls;
- local preferences without position persistence;
- warm offline core and visible cache state if supported;
- the prepared quiet-when-healthy network state, with visible offline,
  instrumented transfer/failure/recovery evidence and no device-wide traffic
  claim;
- approved Signal Gate splash and audio-unlock flow, with final brand/version access still subject to release sign-off.
- owner-selected Road Sheet interface grammar: the implemented LIGHT Instrument
  Deck is the reference anatomy; X10 must apply the same geometry, grouping,
  typography, hierarchy, and `6 px` corner language to DARK tokens, then add
  the prepared independent preference/reset and browser/solar AUTO model to an
  explicit visible selector without recolouring the active visual;
- a landscape-first iPhone surface spanning representative `667 × 375` through
  `932 × 430` Safari viewports, with notch/home-indicator safe areas and no
  clipped launcher, top bar, REPORT, contextual control, or footer;
- an accessible full-viewport portrait rotation notice that makes the product
  underneath inert and clears on landscape without reloading or restarting the
  current audio, selection, or renderer state.

Gate: complete main flow, accessibility baseline, long-session stability, and safe passenger/parked validation.

## Phase 7 — Vehicle QA matrix

Record model, year, MCU/browser/software context, viewport, GPS behavior, audio output, touch reach, thermal/frame behavior, denied permission, null/stale GPS, network loss, and cache reset. Add representative iPhone Safari QA at `667 × 375`, `844 × 390` or `852 × 393`, and `932 × 430`, plus portrait counterparts and live portrait-to-landscape rotation. Verify safe-area use, an inert accessible portrait notice, state preservation, and no effect on desktop portrait-like windows or the Tesla `773 × 601` contract.

Gate: visible and audible PASS/FAIL evidence, not automated tests alone.

## Phase 8 — Release and deployment

- update `VERSION`, changelog, README, real screenshots, dependency notices, and final license/brand policy;
- deploy to the canonical root;
- verify live HTML, assets, version, cache headers, and behavior;
- do not infer server stack from hosting UI or cache claims.

During private development, each user-approved build is deployed to the canonical root and verified. A production release remains a separate gate.

## Deferred until the core succeeds

- reactive maps and speed-limit sources;
- optional iPhone motion/accelerometer input for GPS-free or sensor-fused
  friend's-car sessions, tracked as `FI-001` in
  [`FUTURE-IDEAS.md`](FUTURE-IDEAS.md);
- WAV-to-parameter editor;
- large downloadable sound catalog;
- trip postcards or route telemetry;
- accounts, analytics, and social features.

These are hypotheses, not committed roadmap promises.

The complete recoverable idea register, including concepts already promoted to
stable plan IDs and separate unapproved agent proposals, lives in
[`FUTURE-IDEAS.md`](FUTURE-IDEAS.md).
