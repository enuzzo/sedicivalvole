# Third-Party Notices

The current Drive Lab uses third-party software dependencies, includes code translated from textStep under its author's direct authorization, and ships JUNCTION as original mixed music produced with the royalty-free MusicRadar material documented below. No loose sample, loop, one-shot, multisample, or source-pack file has entered the repository or any build.

Third-party components retain their original licences or direct permissions and
are not relicensed under the project's PolyForm grant.

| Component | Version | Copyright / authors | License | Changes | Location |
|---|---:|---|---|---|---|
| React | 19.2.0 | Meta Platforms, Inc. and contributors | MIT | none | `prototype/drive-lab/` |
| React DOM | 19.2.0 | Meta Platforms, Inc. and contributors | MIT | none | `prototype/drive-lab/` |
| Vite | 6.4.3 | Evan You and contributors | MIT | local configuration | `prototype/drive-lab/` |
| @vitejs/plugin-react | 5.0.4 | Vite contributors | MIT | none | `prototype/drive-lab/` |
| [ShaderGradient React](https://github.com/ruucm/shadergradient) | 2.4.20 | ruucm and stone-skipper | MIT | unmodified package; exact owner-selected starting points are registered by project-owned adapters for three lazy public visuals and both LAB surfaces | `prototype/drive-lab/` production dependencies |
| React Three Fiber | 9.7.0 | Paul Henschel and contributors | MIT | unmodified ShaderGradient rendering peer used only by the lazy ShaderGradient product chunk and LAB surfaces | `prototype/drive-lab/` production dependencies |
| Three.js | 0.169.0 | mrdoob and contributors | MIT | unmodified ShaderGradient rendering peer and Veduta shared-context geometry renderer, distinct from the older r109 VERTIGO vendor copy | `prototype/drive-lab/` production dependencies |
| three-stdlib | 2.36.1 | Paul Henschel and contributors | MIT | unmodified ShaderGradient rendering peer used only by the lazy ShaderGradient product chunk and LAB surfaces | `prototype/drive-lab/` production dependencies |
| camera-controls | 2.9.0 | Yomotsu | MIT | unmodified ShaderGradient rendering peer used only by the lazy ShaderGradient product chunk and LAB surfaces | `prototype/drive-lab/` production dependencies |
| MapLibre GL JS | 6.7.0 | MapLibre contributors | BSD-3-Clause | unmodified ESM renderer and bundled worker for ATLAS, Air Atlas/Fly With and opt-in report maps | `prototype/drive-lab/` |
| qrcode | 1.5.4 | Kazuhiko Arase and contributors | MIT | local passenger-link QR generation | `prototype/drive-lab/` |
| Simple Icons GitHub mark | current path | Simple Icons contributors | CC0-1.0 | small inline monochrome SVG identifying the public source link | `prototype/drive-lab/src/App.jsx` |
| [Tabler Icons — report, navigation, media, appearance, search, chart, map, chevron, external-link, music, engine, and Wikipedia-brand icons](https://github.com/tabler/tabler-icons/tree/v3.46.0/icons) | 3.46.0 (icon metadata 1.0 / 1.39 / 1.46 / 1.96 / 2.0) | Copyright (c) 2020-2026 Paweł Kuna | MIT | official SVGs retained byte-identically; monochrome presentation, live ATLAS rotation, and the Now Playing pulse are applied by product CSS | `prototype/drive-lab/public/third-party/tabler-icons/` |
| Buy Me a Coffee QR and cup identity | user-supplied 2026-08-28 | Buy Me a Coffee / Coffee Inc. | service-generated brand material; trademark rights retained by the owner | supplied QR embedded unchanged; small interface cup redrawn for the shared yellow launch/diagnostic trigger | `prototype/drive-lab/src/assets/bmc_qr.png`, `prototype/drive-lab/src/support-button.jsx`, `prototype/drive-lab/src/App.jsx` |
| Illobo LOBO identity marks | user-supplied 2026-08-31 | Lobo (`illobo`) | direct owner permission to use both supplied variants; all brand and trademark rights remain with Lobo | both SVGs retained byte-identically and presented as the Illobo Featured cover through a project-authored continuous four-second dissolve in each direction; no path or colour data is modified | `prototype/drive-lab/public/brand/illobo-featured-solid.svg`, `prototype/drive-lab/public/brand/illobo-featured-outline.svg` |
| Space Grotesk variable font | Google Fonts snapshot `2026-08-30`, upstream version 2.000 | Florian Karsten and the Space Grotesk Project Authors | SIL Open Font License 1.1 | locally hosted unmodified variable TrueType file for app typography; derived 400/600 CP1252 subsets embedded in Travel Report, with renamed subset families and unchanged outlines | `prototype/drive-lab/public/fonts/`, `prototype/drive-lab/public/report-support/fonts/` |
| Orbitron variable font | Google Fonts v35 | Matt McInerney and the Orbitron Project Authors | SIL Open Font License 1.1 | locally hosted unmodified variable WOFF2 used only for exact textual `sedicivalvole` wordmarks; the selected 16 Road mark retains its `16` converted at weight 750 into stable vector outlines | `prototype/drive-lab/public/fonts/`, `logo/` |
| OpenFreeMap public instance | continuously updated | OpenFreeMap contributors; OpenMapTiles and OpenStreetMap data contributors | service and data terms; attribution retained in-map | Atlas vector styles, buildings and named POIs; Veduta illustrated geographic surfaces and source-based geometry (OpenStreetMap ODbL data) | `prototype/drive-lab/src/environments/atlas/`, `prototype/drive-lab/src/environments/veduta/` |
| [Open-Meteo Elevation API / Copernicus DEM GLO-90](https://open-meteo.com/en/docs/elevation-api) | Copernicus DEM 2021 GLO-90 | Open-Meteo; European Union, Copernicus programme | API data offered under CC BY 4.0; Copernicus acknowledgement retained | runtime-only fallback terrain elevation for an approximately 1 km rounded location cell when GPS height is absent; one App-owned cache serves all visuals and the explicitly exported PDF, with no persistent response storage | `prototype/drive-lab/src/environments/atlas/` |
| Localized Wikipedia API / PageImages / native Minerva article page | continuously updated | Wikimedia contributors and individual media authors | page and media-specific free licenses; selected article and source remain linked | runtime-only Discover and ATLAS POI nearby abstracts, free-license thumbnails and complete localized responsive Minerva article in the browser's supported language or the passenger's explicit selection; dark presentation uses Wikipedia's own accepted Minerva test parameter; no content is stored or bundled | `prototype/drive-lab/src/discover/`, `prototype/drive-lab/src/environments/atlas/` |
| Infinite Lights / Interstate 7 | commit `e58d58520bc0dfde21f9e14e6a1b8c7f0a2a2a9e` | Daniel Velasquez / Anemolo and Codrops/Tympanus | Custom Codrops usage notice in the vendored README | vendored files are byte-identical; external sedicivalvole runtime bridge only | `prototype/drive-lab/public/third-party/infinite-lights/` |
| Three.js | r109, upstream-bundled build | Three.js authors | MIT | none | `prototype/drive-lab/public/third-party/infinite-lights/js/three.min.js` |
| postprocessing | 6.8.5 | Raoul van Rüschen | Zlib | none | `prototype/drive-lab/public/third-party/infinite-lights/js/postprocessing.min.js` |
| textStep (transport, DSP) | commit `cb107d198b730db60cff4a87c7fd5b8d1fae3fb2` | Lobo (`illobo`) | GNU GPL v2.0, plus the author's direct unrestricted authorization | translated from Rust to JavaScript; see the per-file list below | `prototype/drive-lab/src/score/` |

Transitive dependencies and integrity hashes are locked in `prototype/drive-lab/package-lock.json`. A public release must generate and verify the complete dependency notice set.

The ShaderGradient package is admitted unmodified for the tracked local and
protected LAB workbenches and for the three owner-selected public visuals
`JAPANESE MIST 08`, `ACID ORCHARD 09`, and `CHROMATIC SILK 10`. Its MIT
permission notice is retained in `licenses/ShaderGradient-MIT.txt`. MIT permits
use, modification, and redistribution provided that the copyright and
permission notice travels with copied or modified portions. No ShaderGradient
code is relicensed under PolyForm. The project-owned adapters live in
`prototype/drive-lab/src/environments/shadergradient/`; they register the exact
selected settings, map bounded vehicle/audio response, lazy-load the upstream
renderer, report telemetry, and own the independent Canvas2D fallback. No
upstream package source is copied or modified.

No standalone luminous-axis or Braun launch-detail raster is present in the
tracked source tree or production build output. Interface details and active
project-authored fields are code-generated visuals, not copied Product Design
reference assets.

### Visual sources admitted on 2026-08-29

Four external visual sources informed Flux studies. InfiniteTubes remains a
project-authored clean-room boundary; Primordial is now a retired historical
study. PRTCL uses only three
formula adaptations under the repository owner's direct authorization; its
runtime, UI, dependencies, brand and assets remain excluded. After the first
Drivey result was rejected, DRIVEY moved to a source-faithful integration of the
separately licensed upstream runtime. Original licences and usage notices remain
with every referenced or integrated work.

| Source | Audited identity | Authors / credit | Licence or permission evidence | Sedici Valvole treatment |
|---|---|---|---|---|
| [Drivey](https://github.com/Rezmason/drivey) | `5104cdade2a3158786b05b9b0680a50e942830cf` | Rezmason; original Drivey lineage credited upstream | repository includes GNU GPL version 3 text; the unchanged 2018 `js/Drivey.js` header still says non-profit use and that GPLv3 was being considered; bundled three.js r115, expr-eval 2.0.2, and Hundred Rabbits Themes retain their MIT notices | 51 byte-identical modern-runtime files are integrated behind a separate sedicivalvole shell and bridge; `legacy/`, `readme_assets/`, screenshots and unnecessary media are excluded |
| PRTCL | `2a22f33b975e2c40b7ee0bdd2d1acb4cee4f5060` | audited README carried an obsolete studio attribution; project and repository creator is enuzzo | README states MIT but the audited checkout contains no `LICENSE` file; repository owner enuzzo supplied direct reuse and modification authorization for this work | Fractal Frequency, Murmuration, and Axiom formulas are adapted into a bounded project renderer; no PRTCL runtime, original preset file, UI, dependency, font, screenshot, brand asset, or other effect is included |
| [InfiniteTubes](https://github.com/Mamboleoo/InfiniteTubes) | `a3b831b6c95bed4d803dfeed8b66ec76de333996` | Louis Hoebregts for Codrops/Tympanus | custom Codrops integrated-use notice; as-is redistribution and pluginization restricted | Particles, Star Wars, and Triangle mechanics studied; original implementation only; all upstream assets excluded |
| [GLSL: Primordial Soup](https://codepen.io/shubniggurath/pen/NXGbBo) | Pen `NXGbBo`, rechecked 2026-08-29 | Liam Egan; embedded value-noise fragment credits Inigo Quilez | public Pen covered by [CodePen's current MIT default](https://blog.codepen.io/documentation/licensing/); separate terms for the embedded noise fragment were not established | rendered fluid mechanics studied; clean-room shader; no Pen or attributed noise source copied |

The complete admission evidence, rejected assets, selected PRTCL effects, and
runtime boundary are recorded in
[`docs/SOURCE-ADMISSION-2026-08-29.md`](docs/SOURCE-ADMISSION-2026-08-29.md).
The exact Drivey file hashes, bundled-library notices and unresolved header
ambiguity are preserved under
`prototype/drive-lab/public/third-party/drivey/`. Those manifest-listed files
are not relicensed under the sedicivalvole PolyForm grant; the project-authored
`sedicivalvole.html` shell and parent bridge follow the repository's current
PolyForm scope.

Material kept only under `_references/` remains external local source material. It is not automatically approved, redistributable, or part of the product.

### MusicRadar SampleRadar sample libraries

`_references/audio/samples/` holds four free sample libraries published by
[MusicRadar](https://www.musicradar.com/) through its SampleRadar series, and
originating from *Future Music* or *Computer Music* magazine:

| Library | Source | Credited creator |
|---|---|---|
| 207 free '90s jungle samples | <https://www.musicradar.com/news/sampleradar-free-90s-jungle-samples> | Cyclick Samples (`cyclickbob`) for MusicRadar |
| 797 free '90s synth samples | <https://www.musicradar.com/news/sampleradar-free-90s-synth-samples> | MusicRadar |
| 183 free 80s pop drums samples | <https://www.musicradar.com/news/sampleradar-free-80s-pop-drums-samples> | The MusicRadar Team; originally distributed by *Future Music* |
| 502 free '80s samples | <https://www.musicradar.com/news/sampleradar-free-80s-samples-1> | The MusicRadar Team; originally distributed by *Computer Music* |

**These samples are not ours. All rights in them remain with MusicRadar and the
credited creators.**

MusicRadar states the terms on both pages in the same words:

> Because they're royalty-free, you're welcome to use the samples in your music
> in any way you like — all we ask is that you don't re-distribute them.

The permission is to *use them in music*, including commercially. It is not a
permission to redistribute the loops themselves, and that restriction comes from
the rights holder: it cannot be lifted by an exclusion or exception in this
project's own licensing. `LICENSE-SCOPE.md` governs how the project's licence
applies to material the project includes; it cannot grant a right the project
does not hold.

**The project's decision, and how it is honoured technically.**

1. The libraries stay in the git-ignored `_references/` tree. No loop, one-shot
   or multisample from any pack is committed to this repository.
2. They are used the way the terms allow: as source material for composing
   sedicivalvole's own music.
3. What the product ships is that music. JUNCTION renders 192 bars of
   sedicivalvole arrangement — layering, voicing, processing chain and bus —
   into 24 complete eight-bar clips: three interchangeable complete
   performances for each of eight energy states, produced from 76 distinct
   source recordings. It uses the packs' native 127–168 BPM recordings without
   browser-side stretching, then packages the encoded production as one 5.8 MB
   segmented runtime bank. The browser schedules one self-contained synchronous
   performance at a time; it never receives an isolated loop or stem. It is not
   a disguised collection of source samples.

The distinction is the whole point, and it is not about Git. Serving the
individual loops as separate assets would put the pack itself on the network for
anyone to collect, which is redistribution whether or not the files were ever
committed. Serving a rendered arrangement is releasing a record made with
royalty-free samples, which is exactly what the licence describes.

Credit remains with MusicRadar and the credited creators, and the links above
are the canonical source for anyone who wants the original packs. They should be
obtained from MusicRadar, never from this project.

The Codrops/Tympanus `InfiniteLights` repository permits free use when the resource is integrated or built upon in personal or commercial websites, web apps, or templates, while prohibiting sale, redistribution, republication, or pluginization of the resource as-is. `VERTIGO 02` integrates Interstate 7 into the sedicivalvole product with an independently authored speed/FOV bridge; it is not offered as a standalone plugin or resource. The vendor snapshot retains the upstream README and notice, and deterministic hashes verify that its source has not been silently changed or relicensed. Credit belongs to Daniel Velasquez / Anemolo and Codrops/Tympanus for the original High-speed Light Trails experiment. See `docs/REFERENCE-STUDY-INFINITE-LIGHTS.md` for provenance and integration details.

### textStep and Lobo

[textStep](https://github.com/illobo/textStep) was conceived and created by
[Lobo (`illobo`)](https://github.com/illobo). Its original sequencer,
synthesizer, DSP, scene, and live-performance architecture informs the current
Flux sequencer and its planned multi-score extensions. That authorship deserves
explicit credit wherever the integration is described.

The upstream repository is published under GNU GPL version 2.0. The project
maintainer confirms and accepts responsibility for Lobo's additional direct,
unrestricted authorization to reuse its content, which is the basis on which the
translated code is combined with original sedicivalvole material under the
current mixed policy. The direct authorization is load-bearing and must not be
dropped from these notices; the translated code is not relicensed under
PolyForm.

**Derived code is now integrated and shipped.** As required, the exact
provenance follows. Every file carries the same information in its own header.

Translated from textStep at commit
`cb107d198b730db60cff4a87c7fd5b8d1fae3fb2`, all under
`prototype/drive-lab/src/score/`:

| File | Upstream file | Modifications |
|---|---|---|
| `clock.js` | `src/audio/clock.rs` | Rust to a JavaScript class; Ableton Link re-stamping omitted; additionally reports position inside a 32-step pattern and a four-bar phrase |
| `patterns.js` | `src/sequencer/drum_pattern.rs` | the upstream hex step encoding, decoded to velocities |
| `dsp/primitives.js` | `src/audio/drum_voice.rs` | noise, one-pole filters, state-variable filter, comb, drive, extracted as shared primitives |
| `dsp/drum-voices.js` | `src/audio/drum_voice.rs` | kick, snare, closed and open hats, clap; `f32` arithmetic becomes doubles, so output is not bit-identical; ride, cowbell and tom are not ported |
| `dsp/synth-voice.js` | `src/audio/synth_voice.rs` | oscillators with PolyBLEP, ADSR, 24 dB Cytomic filter |
| `dsp/effects.js` | `src/audio/effects.rs` | `RampedParam`, `TubeSaturator` with its 2x oversampler, `SidechainEnvelope`, `LookaheadLimiter` (threshold lowered from 0.95 to 0.72), and the musical delay subdivisions |

The following files in the same directory are **original sedicivalvole work**
and are not derived from textStep: `arranger.js`, `fracture-rhythm.js`, `score-core.js`,
`jungle-score.js`, `genres.js`, `dsp/brake-filter.js`,
`worklet/score-processor.js`, and the `StereoReverb`, `StereoChorus`,
`StereoWidth` and `TempoDelay` classes at the end of `dsp/effects.js`.

No upstream preset data, pattern preset, kit name, or audio asset is included.
Upstream preset families named after specific commercial records are
deliberately not carried across. See `docs/REFERENCE-STUDY-TEXTSTEP.md` for
provenance, architectural findings, and the adoption plan.

### Automatic music transcription development stack

The sample-harmony pilot uses a machine-local, Git-ignored Python environment.
None of these packages, their models, or their generated reports enter the
browser bundle or the published product.

| Package | Pinned version/range | Licence | Purpose and source |
|---|---:|---|---|
| [Spotify Basic Pitch](https://github.com/spotify/basic-pitch) | `0.4.0` | Apache-2.0 | High-recall polyphonic note proposals; never the final harmonic verdict |
| [NumPy](https://github.com/numpy/numpy) | `<2.1` | BSD-3-Clause | Numerical arrays used by the analysis stack |
| [Numba](https://github.com/numba/numba) | `0.60.0` | BSD-2-Clause | Matched CPython 3.11 acceleration dependency for Apple-silicon and Intel macOS |
| [llvmlite](https://github.com/numba/llvmlite) | `0.43.0` | BSD-2-Clause | Matched native macOS backend required by Numba |
| [scikit-learn](https://github.com/scikit-learn/scikit-learn) | `<=1.5.1` | BSD-3-Clause | Version bounded to Core ML Tools' verified conversion range |
| [setuptools](https://github.com/pypa/setuptools) | `<81` | MIT | Compatibility provider for the legacy `pkg_resources` import in Resampy |

Basic Pitch's transitive runtime on macOS includes Core ML Tools, librosa,
SciPy, Resampy, Pretty MIDI, mir_eval, SoundFile, and their declared Python
dependencies. Their installed licence files remain in the ignored virtual
environment. They are development tools only and do not alter the licensing of
the project's source or the external sample packs.

## Oklab conversion matrices — 2026-09-04

- Author: Björn Ottosson.
- Source: https://bottosson.github.io/posts/oklab/ (2021-01-25 sRGB matrix revision).
- The author explicitly dedicates the reference conversion implementation to the public domain (MIT is also offered as an alternative). This project uses the public-domain grant.
- Scope: forward/inverse numeric matrices in `prototype/drive-lab/src/semantic-theme.js`, translated into JavaScript.
- Project-owned additions: contrast calculation, hue-preserving gamut reduction, bounded lightness search, semantic role resolution, caching, and evidence export. No new package or renderer dependency.

### 2026-09-04 rail icon addition

`navigation.svg` is the unmodified outline navigation icon from Tabler Icons v3.46.0, under the existing Paweł Kuna MIT notice. The rail uses official SVG markup with project-owned optical sizing and a common 2 px non-scaling stroke; the upstream files remain unchanged.


## Palette control icon — 2026-09-05

`palette.svg` is retained byte-identically from Tabler Icons v3.46.0 (icon metadata
1.1), under the existing Paweł Kuna MIT notice. Source:
https://raw.githubusercontent.com/tabler/tabler-icons/v3.46.0/icons/outline/palette.svg
SHA-256: `27a5a19ae4b0f73ff4089b7f5a6c8fdf17f19ecc853e19fa04494f083943e778`.
Project CSS supplies size and semantic foreground through a mask; no upstream
geometry was edited.

## Night Glass experience preview — 2026-09-05

`prototype/drive-lab/public/experiences/night-glass.png` is a real browser capture
of the existing Vertigo/Infinite Lights integration with the Graphite palette.
Its underlying Codrops/Tympanus runtime retains the MIT attribution and exact
source inventory recorded above; no upstream source or dependency was changed.
The project-owned experience composition and product screenshot follow the
existing original-code and screenshot exclusions in LICENSE-SCOPE.md. Capture:
773 × 601 browser, field-only region x=0, y=140, width=773, height=420.

## 2026-09-05 — Owner-supplied Lobo round playlist marks

The owner supplied `lobo-round-bgb.svg` and `lobo-round-bgw.svg` directly for the Lobo playlist. Their exact bytes replace the two featured playlist marks, with the existing eight-second crossfade retained. These artist marks are excluded from the original-code license; no broader rights are asserted. Previous marks are retained only as reviewed deployment identities.

## 2026-09-05 — Neon Groove experience preview

`public/experiences/neon-groove.png` is a real capture of the existing project-owned Aperture renderer with the Neon palette at the agreed Tesla viewport. It is a product screenshot, excluded from the original-code license. No new renderer, recording or dependency is introduced.

## 2026-09-05 — Community credit reconciliation

The Night Glass preview paragraph above incorrectly called the Infinite Lights runtime MIT. Its actual governing upstream README carries the custom Codrops integrated-use notice already recorded in this file and LICENSE-SCOPE.md. The pinned source and bundled-library licenses are unchanged. No general MIT grant is claimed for that runtime.

The installed `qrcode@1.5.4` LICENSE states Copyright (c) 2012 Ryan Day, and its package metadata names Ryan Day (soldair) as author. Credit Ryan Day and contributors for node-qrcode, retaining Kazuhiko Arase's separate QR algorithm lineage rather than naming it as the sole package authorship.

SOUNDTRACK also uses Jamendo's runtime catalogue and eligible artist recordings through the existing server-side relay. Recording title, artist, source page and actual recording-specific Creative Commons terms are evaluated in `src/soundtrack/source-policy.js` and remain attached to playback; no universal music license or bundled Jamendo catalogue is claimed. Illobo's 29 recordings and supplied artwork are separately artist-authorized material, linked to https://soundcloud.com/illobo, not PolyForm-covered software. Existing in-product credit and source links remain required.

The README now contains a consolidated community credits table. `docs/COMMUNITY-THANKS.md` records public contact routes and unsent thank-you drafts, separating integrated code/assets, services/data, development tools and historical studies. These outreach drafts create no additional license or endorsement.

## 2026-09-05 02:40 — Complete public credit inventory

The final README section now includes individual acknowledgements for all named offline analysis dependencies above, the libsndfile audio-I/O backend ([upstream](https://github.com/libsndfile/libsndfile)), and Microsoft's Playwright verification tooling ([upstream](https://github.com/microsoft/playwright)). These are development acknowledgements, not new product integrations or redistributed copies. Their installed notices continue to govern their respective tools. No source, audio, model, dependency version or upstream licensing scope changed in this documentation checkpoint.

`docs/community-npm-credits.json` and the generated README appendix cover all 196 npm lockfile entries, including nested versions, transitive utilities and optional platform packages. This is an authorship/source inventory, not a replacement for license texts or a declaration that every locked dependency ships in the browser. Exact-version public registry metadata is retained for reproducibility. The maintainer script rejects missing/stale lockfile credits and a README whose community section is no longer last. Non-npm material still requires manual provenance review.

## Engine audio — Mark Oosting — admitted 2026-09-07

Source: https://github.com/markeasting/engine-audio at
`b8cf9887c914f17c2f006d68427080e39d02d0b0`, MIT, copyright 2025 Mark Oosting.
The owner explicitly authorizes integration of the source and bundled WAVs on
the basis of the repository's declared MIT licence. This supersedes the prior
project-level hold on those files; it does not assert independently verified
recording ownership or transfer responsibility to the upstream author. Preserve
original notices and exact per-file source/hash inventory in
`prototype/drive-lab/src/engine/source-inventory.json`. Upstream recording
provenance remains a follow-up; replace affected assets if contradictory rights
evidence appears. No competitor code or audio is included.

Reuse: engine/drivetrain/mixer primitives, three configurations, ratio/clamp
helpers and active WAVs. Adaptations: shared context/output injection, explicit
imports, corrected RPM units, bounded audio scheduling and original GPS/automatic
gearbox/lifecycle integration. Native upstream keyboard/demo UI is not shipped.


## Launch usability and audio-lifecycle studies — 2026-09-07

Jakob Nielsen / Nielsen Norman Group, [Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/),
and MDN contributors / Mozilla, [Web Audio best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)
and [autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay),
were consulted for contextual controls and explicit audio startup. Study only:
no source, prose excerpt, artwork or documentation is redistributed. These
acknowledgements do not change the project's PolyForm Noncommercial licence.

## Launch Cockpit icon extension — 2026-09-07

The unmodified `music.svg` and `engine.svg` outline icons from Tabler Icons v3.46.0 join the existing Paweł Kuna MIT inventory. Project CSS supplies amber/red masks; upstream SVG bytes remain unchanged. Sources: https://raw.githubusercontent.com/tabler/tabler-icons/v3.46.0/icons/outline/music.svg and https://raw.githubusercontent.com/tabler/tabler-icons/v3.46.0/icons/outline/engine.svg.

## FPDF session report renderer — 2026-09-07

Olivier Plathey's **FPDF 1.9**, released 2026-05-31, supplies the unmodified
PHP PDF writer and Helvetica/Helvetica Bold metrics for on-demand session reports.
Source: [official download](https://www.fpdf.org/en/download.php), archive
`https://www.fpdf.org/en/dl.php?f=zip&v=19`, SHA-256
`7d1ff963a434e05796db4bdbab7f542908fe20c57b225a55173191aea6444f16`.

FPDF uses its own permissive license, **not a claim of MIT licensing**. Its
original `license.txt` is retained beside the exact file/hash inventory under
`prototype/drive-lab/public/report-support/fpdf/`. Original report validation,
layout, verification and delivery orchestration remain sedicivalvole code under
the project's existing PolyForm Noncommercial scope. No FPDF tutorial, unrelated
extension, tFPDF/LGPL code or third-party document is copied into the product.
The renderer uses fixed local font metrics and the existing project-owned mark;
it never accepts user-supplied fonts, images, paths, PDF bytes or HTML.


## Engine acoustics source studies — 2026-09-07

These sources informed the original host analysis and improvement plan. No new
third-party source or recording from this list is included in the runtime.

- **DasEtwas — enginesound**: [https://github.com/DasEtwas/enginesound/tree/e5fcca587397c0c8ba9c9d24874b951fed74d260](https://github.com/DasEtwas/enginesound/tree/e5fcca587397c0c8ba9c9d24874b951fed74d260). MIT procedural cylinder/intake/exhaust and headless loop-export architecture; source study only, no code or example audio shipped.
- **Antonio-R1 — engine-sound-generator**: [https://github.com/Antonio-R1/engine-sound-generator/tree/c76c5adb9e63f5a54fb0def3b97e8e0ac1a7dea1](https://github.com/Antonio-R1/engine-sound-generator/tree/c76c5adb9e63f5a54fb0def3b97e8e0ac1a7dea1). MIT AudioWorklet/C++/WASM waveguide study; no code or assets shipped. The pinned JS/C++ generators read throttle without applying it to excitation. JS filter coefficients assume 44.1 kHz; C++ filters receive the actual rate. These findings informed original load articulation and rate-aware filters, not a donor import.
- **ATG / Dan — VehicleNoiseSynthesizer**: [https://github.com/ATG-Simulator/VehicleNoiseSynthesizer/tree/4241caca5a18be0d47f0b8586df93b1b42d7020d](https://github.com/ATG-Simulator/VehicleNoiseSynthesizer/tree/4241caca5a18be0d47f0b8586df93b1b42d7020d). MIT code study of RPM regions and discrete acoustic events; no Unity code or demo recordings shipped.
- **Ange Yaghi — engine-sim**: [https://github.com/ange-yaghi/engine-sim/tree/85f7c3b959a908ed5232ede4f1a4ac7eafe6b630](https://github.com/ange-yaghi/engine-sim/tree/85f7c3b959a908ed5232ede4f1a4ac7eafe6b630). Physical firing/acoustic paths, wheel/gear kinematics and manual clutch control. Ten declared-MIT repository impulse responses and their licence were downloaded with hashes only into ignored local references; these are filters, not engine loops. No code or IR shipped. The newer Community Edition does not supply application source or an equivalent asset reuse grant.
- **Baldan, Lachambre, Delle Monache and Boussard — engine sound synthesis (2015)**: [https://air.iuav.it/handle/11578/264484](https://air.iuav.it/handle/11578/264484). Institutional abstract and cited implementation study; full-paper equation audit not claimed; no paper text redistributed.
- **Robin Doerfler and Lonce Wyse — Pulse-Train-Resonator / Procedural Engine Sounds**: [https://arxiv.org/abs/2603.09391](https://arxiv.org/abs/2603.09391). 2026 paper and RPM/torque-annotated dataset study; no code/audio imported. CC BY-NC code is not admitted as project software.

Dataset: https://huggingface.co/datasets/rdoerfler/procedural-engine-sounds,
CC BY-NC 4.0 audio; no download or distribution in this checkpoint. Its RPM and
torque control channels are not playable audio. The software and audio licence
boundaries remain separate. The loop audit used the existing bundled NumPy
2.3.5, under its existing BSD-3-Clause notice, without changing the older music
analysis environment or its requirements. Host loop repair and driveline gates
are original project code; admitted Engine source/WAV hashes remain unchanged.

## Engine quality campaign source intake — 2026-09-07

- **February Solutions, MB — Engine Sim Game / Real Engine Simulator**: [authored architecture](https://realenginesimulator.com/about), [changelog](https://realenginesimulator.com/changelog) and [terms/pricing](https://realenginesimulator.com/terms). Owner-confirmed reference; public documentation and ordinary UI clicks were reviewed. The public selector contains 45 presets, and the publisher reserves the custom builder for paid Pro. Observed controls distinguish piston, rotary and turbojet models; automatic driving shows gear changes, converter slip and lockup. These observations and publisher descriptions are not listening or physical validation. Proprietary runtime, assets, configurations and constants are not imported.
- **TheDIYGuy999 — Rc_Engine_Sound_ESP32**: [pinned source](https://github.com/TheDIYGuy999/Rc_Engine_Sound_ESP32/tree/5520d721ef41b50f39dfe9a7081ac4620138702a). Exact revision verified September 7–8, 2026. README and transmission/sound entry-point study of automatic/DCT behavior and load/RPM layers; no licence-like file was found in the recursive tree, and the inspected files do not establish reuse permission. No code, encoded sound library or recording is imported.

## Original Engine acoustic implementation — 2026-09-08

`prototype/drive-lab/src/engine/procedural-dsp.js`, `procedural-processor.js`,
`procedural-voice.js`, `powertrain.js` and the new acoustic profile data are
original sedicivalvole work under the existing PolyForm Noncommercial scope.
They add a cycle-timed layer to Mono and the procedural Otto, Cinque and Turbine
voices. Public physics concepts and the credited studies above informed the
design; no new third-party implementation, preset, recording or IR is admitted.

The virtual control foundation still uses the previously admitted Mark Oosting
Engine/Drivetrain primitives. New profiles reuse that configuration scaffold
with project-authored overrides; it is not presented as wholly independent
powertrain physics. The existing donor source files and WAV bytes retain their
exact recorded hashes. Original acoustic synthesis does not settle or replace
the recorded provenance follow-up for the retained sample banks. See
[the source comparison](docs/ENGINE-SOURCE-COMPARISON-2026-09-08.md) and
[the exact admitted inventory](prototype/drive-lab/src/engine/source-inventory.json).


### Additional September 8 road-audio studies

- **Carles Onielfa — Open Engine Simulator**: [source](https://github.com/carlesonielfa/open-engine-sim/tree/1e226ee7bfbeb1d5012c7696aee82a57355df281). Study only. Independent MIT fork inspected for macOS/browser generation and manual transmission paths; six text files retained only in ignored references. No build, code, audio or constants shipped.
- **pilot01 — Better Impulse Response Library**: [source](https://catalog.engine-sim.parts/parts/1563). Study only. Public description of exposing existing impulse responses; no explicit reuse licence found on that page and no files downloaded or shipped.
- **MDN contributors / Mozilla**: [AudioBufferSourceNode detune](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/detune). Documentation study informing proportional playback pitch; no text or code redistributed.

### September 8 cabin-listening studies

These are credited factual/conceptual studies, not shipped third-party implementations or media. Existing licensing and recording provenance remain unchanged.

- **Porsche AG — 911 GT3 PDK** — [source](https://newsroom.porsche.com/dam/jcr:ca1882c7-1588-4a2e-995c-fe19ef1281fc/pag-911-gt3-pdk-en.pdf.PDF). Official 10/2024 ratios, final drive and driven-tyre dimensions used for explicitly calculated RPM examples; no OEM shift schedule, code or media imported.
- **Toyota GAZOO Racing — GR Yaris / Rally2** — [source](https://toyotagazooracing.com/gr/yaris/). Official road GR-DAT ratios, tyre dimensions and pedal-aware automatic explanation; official Rally2 sequential-transmission distinction. Calculated examples only; no presets, code or media imported.
- **iZotope — modulation education** — [source](https://www.izotope.com/community/blog/understanding-chorus-flangers-and-phasers-in-audio-production). Phase/comb-filter and modulation concepts informed a hypothesis about perceived layered-loop smear. Study only; no algorithm, code or media copied.
- **Matthew P. Allen, Stephen A. Rizzi, Ricardo Burdisso and Selen Okcu — NASA/NTRS 20120010346** — [source](https://ntrs.nasa.gov/citations/20120010346). Study of time-varying tonal/broadband turbofan synthesis, informing subdued irregular shaft detail. No measured data, model constants, code or media imported.

## Atlas and Discover nearby POI lookup — 2026-09-08

OpenStreetMap contributors provide ODbL 1.0 point data through the public
[Overpass API](https://overpass-api.de/), created by Roland Olbricht and contributors
and operated by FOSSGIS. Service use only; no Overpass server code is copied.
The browser queries named nodes within 2 km of a rounded location, at most once
every five minutes after success, with bounded output and backoff. Loaded
OpenFreeMap POIs remain an Atlas fallback. Discover reuses the bounded service query, displays OSM attribution and links points without manufacturing Wikipedia articles. Google Maps URLs are outbound links only
([Google documentation](https://developers.google.com/maps/documentation/urls/get-started));
no Google imagery, runtime or place data is imported.

## Immediate music controls — 2026-09-08

`src/media-glyph.jsx` imports the existing byte-identical Tabler
`player-play-filled.svg`, `player-pause-filled.svg`, `player-skip-back-filled.svg`,
`player-skip-forward-filled.svg` and `chart-bar.svg` as raw markup into the
initial application chunk. This changes delivery, not authorship, upstream SVG
bytes or the retained Paweł Kuna MIT notice. No new asset or dependency enters.

Media Session compatibility was studied against the W3C Media Session
specification (https://www.w3.org/TR/mediasession/) and Tesla's Model 3 media
manual (https://www.tesla.com/ownersmanual/model3/en_gb/GUID-7A85FB6B-9DF6-4C55-A2F9-793207E48E9D.html).
These are documentation references, not imported software/assets. W3C Media
Working Group and Tesla retain their respective material; no rights to their
code, brand or documentation are claimed.


## Recorded Engine source research — 2026-09-08

No candidate source audio, third-party code or binary enters the tracked repository or product. Local excerpts remain ignored under `_references/`; their license/source/change notices accompany them. The numerical analysis uses the existing NumPy development dependency and the installed FFmpeg CLI. Source-visible original project code remains PolyForm Noncommercial; audio candidates retain their own terms.

| Creator / project | Exact study or tool source | License scope / unresolved boundary | Material used |
|---|---|---|---|
| snafic | [Ford Galaxy V8 takes](https://freesound.org/people/snafic/packs/28791/) | CC BY 4.0 | Study only: Two public previews and source metadata |
| cr4sht3st | [Corvette med.wav](https://freesound.org/people/cr4sht3st/sounds/157144/) | CC0 1.0 | Study only: Asset metadata and nominal RPM |
| Jonas Jocys | [Audi R8 recording](https://freesound.org/people/Jonas_Jocys/sounds/457733/) | CC BY 4.0 | Study only: Public preview and microphone-placement description |
| lmartins | [Maserati GranTurismo S Exhaust](https://freesound.org/people/lmartins/sounds/465453/) | CC BY 4.0 | Study only: Public preview and original-format metadata |
| GiocoSound | [BMW 120d state recordings](https://freesound.org/people/GiocoSound/packs/22622/) | Checked steady-state assets: CC0 1.0 | Study only: Five individual steady-state asset pages and pack organization |
| Arto Koivisto / el-bee | [Volvo S60 Engine Ramp Test](https://freesound.org/people/el-bee/packs/35809/) | CC BY-NC 4.0 | Study only: Four asset pages; marker and recording-limit documentation |
| C-V | [Jet Engine Start Cart](https://freesound.org/people/C-V/sounds/704945/) | CC0 1.0 | Study only: Field-recording metadata only |
| imagefilm.berlin | [Cessna turbine start](https://freesound.org/people/imagefilm.berlin/sounds/761480/) | CC BY 4.0 | Study only: Airfield-recording metadata only |
| qubodup | [Opel engine loop and Jet Turbine Noise](https://opengameart.org/content/car-engine-loop-96khz-4s) | Opel loop CC BY 3.0; source BY 4.0 option; jet CC0 declared, provenance unresolved | Study only: Opel original loop bytes; Opel and jet public previews; linked sources in research report |
| kyles | [Industrial turbine spinning](https://freesound.org/people/kyles/sounds/453477/) | CC0 1.0 | Study only: Public preview and asset description |
| US Department of Defense / Wikimedia Commons contributors | [T-9 Jet Engine Test Cell](https://commons.wikimedia.org/wiki/File:T-9_Jet_Engine_Test_Cell.webm) | US public-domain claim; international applicability not cleared | Study only: Source-chain documentation only; no video imported |
| dklon | [Engines - Startup, Idle & Rev](https://opengameart.org/content/engines-startup-idle-rev) | CC BY-SA 3.0 | Study only: Downloaded motorcycle archive, numeric screening only |
| muted.io / Seb; individual recordists unspecified | [Performance Cars](https://muted.io/performance-cars/) | Distributor declares CC0 1.0; per-recording provenance incomplete | Study only: 68 original WAVs inventoried and numerically screened |
| domasx2 | [Racing car engine sound loops](https://opengameart.org/content/racing-car-engine-sound-loops) | CC0 declared; original chain follow-up remains | Study only: Description of six pitch variants and source replacement |
| DerMeehdrescher / Meehdrescher Studios | [Generic V8 Engine Sound](https://opengameart.org/content/generic-v8-engine-sound) | CC BY-SA 4.0; recording mechanism unspecified | Study only: Two original WAVs inventoried |
| pauliuw | [Engine sounds2](https://opengameart.org/content/engine-sounds2) | CC0 declared; origin unspecified | Study only: Two original MP3s inventoried |
| NOX Sound Design | [Essentials Series SFX](https://nox-sound-design.itch.io/essentials-series-sfx-nox-sound) | Advertised CC0; individual files not audited | Study only: Vehicle-pack listing only |
| Speed Dreams contributors / June Ravenmoon; credited recordists cr4sht3st, Ears68, Heigh-hoo, kevp888, cheesepuff, Buildinup6 and Vitmin | [Engine sound credit inventory](https://forge.a-lec.org/speed-dreams/speed-dreams-data/raw/commit/5ee49962064902d70cb702952d567ffccebf752c/data/data/sound/SoundCredits.txt) | Per-entry terms; no blanket asset clearance | Study only: Pinned credit mapping and sound-directory inventory; no audio obtained |
| CryHam / Stunt Rally contributors | [Data development notes](https://github.com/stuntrally/stuntrally3/blob/main/docs/data.md) | Documentation study; unresolved setup-file rights noted by maintainer | Study only: Engine-simulation and licensing history only |
| Jreo | [Jreo SVA / g4-svd](https://jreo.itch.io/jreo-sva) | Audio CC BY 4.0; code MIT | Study only: Synthesis description and repository tree; no code/audio imported |
| Luisa Fernanda Durango Bermúdez / Instituto Tecnológico Metropolitano | [Awesome Car SFX Library](https://hdl.handle.net/20.500.12622/5641) | Thesis publication does not establish audio redistribution rights | Study only: Thesis and recording metadata study only |
| DerrickMckinnon | [Starting of jet engine](https://freesound.org/people/DerrickMckinnon/sounds/789950/) | CC BY 4.0 | Study only: Original-format metadata only |
| craigsmith | [S28-19 Engine room; high whine from turbines](https://freesound.org/people/craigsmith/sounds/675727/) | CC0 upload declaration; archival rights chain unresolved | Study only: Public preview and transfer-history description |
| Robin Doerfler | [Procedural Engine Sounds](https://huggingface.co/datasets/rdoerfler/procedural-engine-sounds/blob/main/README.md) | CC BY-NC 4.0 dataset | Study only: Dataset card and related paper; generated-audio benchmark only |
| Sonniss | [GameAudioGDC license](https://sonniss.com/gdc-bundle-license/) | Custom EULA v2.0; raw redistribution restricted | Study only: License study only; no bundle downloaded |
| VDrift contributors | [Separate software and car-data repositories](https://github.com/VDrift/vdrift) | Software GPL; car audio not individually cleared | Study only: Repository/data-location study only |
| Creative Commons | [CC0, BY, BY-SA and BY-NC deeds](https://creativecommons.org/licenses/) | License documentation; no license substituted for project code | Study only: Exact audio-license versions linked in research report |
| rockittt / Cell31_Sound_Productions | [Explicitly simulated jet effects](https://freesound.org/people/rockittt/sounds/622406/) | No reuse; excluded source-method references | Study only: Descriptions of whistle/rumble and gas-heater substitutes |
| FFmpeg developers | [FFmpeg / ffprobe](https://ffmpeg.org/) | Installed 9.0.1 build: GPL-3.0-or-later; binaries not redistributed | Development only: Local decoding, metadata extraction and audition preparation |

See [the recording report](docs/ENGINE-RECORDING-RESEARCH-2026-09-08.md) for individual assets, alternate license versions and candidate limitations. This study notice is not approval to import or relicense any candidate.

## Game-oriented Engine audio studies — September 8, 2026

One shipped integration, the generated sounds of December 24 (OpenAI row). Original listening-tool code remains under the repository license; third-party audio retains its own terms and stays outside Git.

| Author | Source | Terms | Material used |
|---|---|---|---|
| Attila Szlacki / Skril Studio | [Source](https://skrilstudio.com/asset-products/) | Unity Asset Store EULA; not a raw redistribution grant | Free Rotary X8 and I6 German game engine packs; official product/manual study. No package acquired. |
| Unity | [Source](https://unity.com/legal/as-terms) | Terms documentation; no software imported | Asset Store listings and embedded-product/Extension Asset terms study only. |
| OpenAI, Sound and image generation through Codex | [Terms](https://openai.com/policies/terms-of-use/) | Output assigned to the user as far as the law allows; similar output for others is possible | Shipped, December 24, 2026: engine grains and starts generated from text only, no recording and no brand name given ([record](docs/ENGINE-FOLEY-2026-12-24.md)); the NIGHTCAST cover and the engine picture of the What's new page, generated with the project's own covers as style reference. |
| SFXMint / Stable Audio 3 | [Source](https://sfxmint.com/license) | CC0 declared by SFXMint; AI origin disclosed; independent ownership not verified | Three unchanged generated WAVs, mechanical-engine-01/02/03, local ignored audition only; API metadata and SHA-256 tracked. |
| Alex Cassells / CrunchySFX | [Source](https://crunchysfx.com/) | Generated outputs CC0; application reserved; imported clips retain their rights | Procedural browser generator and WAV export controls study; no code or output imported. |
| Cradlefall / omgaudio | [Source](https://omgaudio.vercel.app/) | Generated outputs CC0 declared | Procedural vehicle/spaceship presets and WAV/MP3 export interface study; no code/audio imported. |
| SoundsFree | [Source](https://www.soundsfree.art/) | Free commercial outputs claimed; exact MIT scope unresolved | Web Audio/WAV generator interface study only; author identity not established. |
| Aleksandr Khilko / AK Audio | [Source](https://akaudio.com/en/portfolio/akenginesynth.html) | Proprietary in-house R&D; no free download established | RPM by throttle wavetable architecture study only; no binary, preset or runtime imported. |
| Andy Farnell / Applied Scientific Press | [Source](https://aspress.co.uk/sd/practical22.html) | Exact patch reuse license unresolved on inspected pages | Pure Data combustion, jitter and exhaust model explanations studied; no patches/audio imported. |
| Flowlab / Nightloop | [Source](https://flowlab.io/nightloop/) | Site grants commercial use of outputs; no runtime imported | Browser sound/music generator and WAV/MP3/MIDI export study only. |

## FMOD evaluation — September 8, 2026

Firelight Technologies: official browser examples and EULA studied at https://www.fmod.com/legal and https://www.fmod.com/assets/html5/core_api/demo.html. No code, library or media copied into the product. FMOD EULA section 1.4 prohibits redistribution of example media, including WAV, OGG, MP3, FSB and bank files. Software eligibility does not override this media restriction. No entitlement acquired or EULA accepted.


## Browser cache/update documentation studies — 2026-09-09

MDN contributors / Mozilla: [Cache API](https://developer.mozilla.org/en-US/docs/Web/API/Cache)
and [caching/eviction](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching).
Chrome for Developers contributors / Google: [service-worker lifecycle](https://developer.chrome.com/docs/workbox/service-worker-lifecycle)
and [update handling](https://developer.chrome.com/docs/workbox/handling-service-worker-updates).
Development documentation studies for seven-day static retention, browser limits,
build isolation and non-disruptive reloads. No text/code redistributed and no
Workbox package admitted; the implementation is original project code.


## 2026-09-09 — UI documentation studies and radar preparation

MapLibre camera-animation documentation and MDN button focus documentation
informed original camera and Safari interaction fixes; no example code copied.
ADSB.lol API documentation (https://www.adsb.lol/docs/open-data/api/) informed an
original inactive bounded radar adapter. ADSB.lol declares its API data ODbL 1.0.
No live request, aircraft data redistribution, runtime integration or imported
Meguru/provider code occurs in this checkpoint. Original code retains the project
license. See docs/ROAD-UI-REFINEMENT-2026-09-09.md.


## Air Atlas sources — 2026-09-09

- ADSB.lol contributors: public position API and detail-only plausible-route service, ODbL 1.0. Route lineage: Virtual Radar Server standing-data contributors. No provider server implementation copied. https://www.adsb.lol/docs/open-data/api/ and https://github.com/vradarserver/standing-data
- Planespotters.net and each named photographer: remote detail-only aircraft thumbnails, author credit and original-photo link required. Photos remain remote copyrighted media, never bundled or admitted to the static session cache. https://www.planespotters.net/legal/termsofuse
- RexKramer1 / AircraftShapesSVG: pinned revision `0743718760c42a5e91801adc053b5b828a434a5e`, GPL-3.0 aircraft artwork. All 182 original SVG files and their licence are distributed separately under `public/third-party/aircraft-shapes/`, with normalized monochrome SVG derivatives and source/hash inventory. These independent artwork files retain GPL rights, including commercial redistribution, without the original app's PolyForm restriction. No upstream program is linked or copied. https://github.com/RexKramer1/AircraftShapesSVG

- AirLabs / Data Products Ltd: optional server-only flight/schedule service, no active requests without configured account key; original adapter, no upstream code/data bundled. Official Free-plan field documentation: https://airlabs.co/docs/flight . The key is read only from the server process environment, never shipped to the browser or read from `.env`.

## Air Atlas telemetry semantic reference — 2026-09-10

The readsb contributors, maintained by wiedehopf, document the JSON field semantics used to interpret ADSB.lol optional telemetry: https://github.com/wiedehopf/readsb/blob/dev/README-json.md . Study/documentation reference only; no readsb source code or assets are imported. ADSB.lol remains the shipped data service under its declared ODbL 1.0 terms.

## Airport country flags — 2026-09-10

Panayiotis Lipiridis and flag-icons contributors, https://github.com/lipis/flag-icons at `086f7e97d657358203916dbe84f61c2bccaa81eb`. MIT-licensed unmodified 4:3 SVG flags and country names are bundled for Air Atlas airport country indicators. Copyright and complete MIT licence are retained in `public/third-party/country-flags/LICENSE`; the per-file hash inventory records the exact subset. Country association comes only from ADSB.lol route `countryiso2`, not aircraft registration or airport-code inference. No paid API, account, remote flag CDN or new runtime dependency.

## Air Atlas aircraft classification data — 2026-09-10

Michael Wolf / Mictronics and readsb-protobuf contributors: unmodified `webapp/src/db/types.json` at revision `845b65eb87e3164ddecd2a2d64ac49b6555550a1`, distributed as a separate data document under `public/third-party/aircraft-types/`. Declared GPL-3.0-or-later; original LICENSE, COPYING and exact hashes retained. No decoder or application source imported, no relabelling under PolyForm. The original adapter reads ICAO type descriptions for category-level silhouettes; it does not claim exact geometry or registration coverage. Source: https://github.com/Mictronics/readsb-protobuf/tree/845b65eb87e3164ddecd2a2d64ac49b6555550a1 .

## Air Atlas terrain service — 2026-09-10

Mapterhorn contributors (https://mapterhorn.com) provide Terrarium-encoded 512 px global elevation tiles at https://tiles.mapterhorn.com/{z}/{x}/{y}.webp for the owner-selected A+C nose-camera view. Service/data integration only; no provider runtime copied. Retain the TileJSON attribution link https://mapterhorn.com/attribution/ and its full source/licence list https://download.mapterhorn.com/attribution.json, including the applicable regional survey and Copernicus terms. Elevation exaggeration is a project display setting of 1.25. Provider tiles are remote transient map resources, not relicensed as project code or included in the static build cache. The October 23 Veduta candidate reuses this admitted provider for its illustrated road landscape at exaggeration 1.0, retaining the same attribution and transient-resource boundary; its camera target and original simplified scenery are project code.


### ADSB.lol service scope update — 2026-09-10

The existing fixed-host adapter now uses viewport-centred `/v2/point/{lat}/{lon}/{radius}` (maximum 250 NM) and selected-aircraft `/v2/hex/{icao_hex}` queries. This adds no imported runtime or dataset. Source: https://api.adsb.lol/api/openapi.json . Existing attribution and unsent acknowledgement remain applicable.


### Intro actual-preview captures — 2026-09-10

Four current-product screenshots include the existing OpenFreeMap/OpenMapTiles/OpenStreetMap maps, ADSB.lol traffic with RexKramer1 shapes, and Wikipedia contributors’ Policlinico of Milan page (CC BY-SA). No new renderer or service is integrated. Exact capture/source/hash inventory: `docs/INTRO-PREVIEW-CAPTURES-2026-09-10.md`. Existing public contacts and unsent acknowledgement drafts remain applicable; no messages sent.

## Space Grotesk report subsets — 2026-09-11

The admitted variable font remains byte-identical at SHA-256
`acad6de1fc93436f5c0f1f4137751ef04f1aea3063e7036535970ffcfbd79f72`.
Original `scripts/build_report_fonts.py` uses FontTools 4.60.1 to instantiate
weights 400 and 600, subset Western CP1252 characters, rename the derived families
`SpaceGroteskReport-Regular` and `SpaceGroteskReport-Semibold`, and generate FPDF
JSON metrics and compressed TrueType data. Glyph outlines are not redrawn.
`prototype/drive-lab/public/report-support/fonts/source-inventory.json` records
the input and every derived byte count/SHA-256; the exact original SIL OFL 1.1
notice accompanies these derivatives. Credit remains Florian Karsten and the
Space Grotesk Project Authors. These fonts remain OFL, outside the original
project's PolyForm licence. FontTools is a temporary build tool, not a bundled
runtime dependency. FPDF upstream files and original core metrics remain unchanged;
Travel Report now selects the embedded Space Grotesk faces.

## MapLibre security migration — 2026-09-12

MapLibre contributors, [MapLibre GL JS v6.7.0](https://github.com/maplibre/maplibre-gl-js/releases/tag/v6.7.0), BSD-3-Clause with the bundled prior Mapbox and d3-color notices retained. Source package: `https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-6.7.0.tgz`; npm integrity `sha512-Y1Q1+UP9WXou0DUrnaFdDsoMqiMCWy6aS968IBUaQ2eZi6H1/kPCfpfZOWXFJZbeKMkX9Wo6OFzY/k48qqPf3Q==`. The downloaded tarball was independently hashed before admission. No upstream source modification; project adapters configure namespace imports, a same-origin bundled module worker and WebGL2 context attributes. The release fixes [GHSA-jrc7-96c5-q579](https://github.com/advisories/GHSA-jrc7-96c5-q579). Geographic services/data and aircraft artwork keep their independent terms. No media rights are inferred from the software license.

The full unmodified MapLibre 6.7.0 license is shipped at `prototype/drive-lab/public/third-party/maplibre/LICENSE.txt`, SHA-256 `ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2`. The reviewed updated dependency subtree includes MapLibre geojson-vt/style-spec (ISC), mlt (MIT OR Apache-2.0), Mapbox unitbezier/vector-tile and pbf (BSD), plus the browserslist build-data subtree (MIT, ISC, Apache-2.0 and caniuse-lite CC-BY-4.0). Exact versions, public author/source metadata and scope are recorded in `docs/community-npm-credits.json`; tarball integrities are retained in `prototype/drive-lab/package-lock.json`. These packages are unmodified; build datasets are not a claim of browser-shipped application code.

The initial 6.4.1 candidate passed normal rendering but failed a forced WebGL2 initialization test: its constructor returned a partial map and cleanup threw. The first later release containing the upstream initialization/cleanup fix is [6.7.0](https://github.com/maplibre/maplibre-gl-js/releases/tag/v6.7.0) (PR #8066); 6.5.0 and 6.6.0 were inspected only in temporary storage and still contain the defect. The final pin is therefore 6.7.0. Its npm tarball SHA-512 and unchanged license were verified before admission; no library patch is maintained.

## Companion telemetry icons — September 20, 2026

Two additional unmodified Tabler Icons v3.46.0 SVGs by Paweł Kuna use the existing
MIT license in `public/third-party/tabler-icons/LICENSE`. Product CSS supplies
size and dark-appearance treatment; upstream bytes remain unchanged.

| File | Exact source | SHA-256 |
| --- | --- | --- |
| `rotate-clockwise.svg` | https://raw.githubusercontent.com/tabler/tabler-icons/v3.46.0/icons/outline/rotate-clockwise.svg | `4bcb2b749f9c9fd35199f3fc8217469cbabcb0a90ceb5b6eaca53cc540fcea20` |
| `arrow-up-right.svg` | https://raw.githubusercontent.com/tabler/tabler-icons/v3.46.0/icons/outline/arrow-up-right.svg | `f31ac53da37951d3f1323e1ce9891480be2c3d68b0556c3986c61a0520226cd1` |

The original Image Gen companion illustrations are separate project artwork, not
Tabler assets or MIT-licensed material. See the [asset inventory](docs/design/phone-onboarding-2026-09-20/assets.json).

## Cloudflare STUN discovery service — September 22, 2026

- Provider: Cloudflare, Inc.; public service `stun:stun.cloudflare.com:3478`.
- Source and terms: https://developers.cloudflare.com/realtime/turn/faq/ and https://developers.cloudflare.com/realtime/turn/ (checked September 22, 2026). The provider documents free, unlimited STUN. Service terms apply; this is not a software-license grant.
- Use: optional automatic WebRTC connectivity discovery after explicit phone pairing; the manually selected local-only QR retains empty ICE servers. Cloudflare receives network connection metadata/IP addresses, not sensor values, GPS coordinates, QR keys or diagnostic reports. Encrypted HTTPS remains the fallback.
- No third-party code or asset is copied, modified or bundled. Remote service version/hash are not applicable. Project-authored integration: `prototype/drive-lab/src/motion/internet-path.js`. TURN is not provisioned or claimed operational.

## Veduta whole-scene illustration studies — October 23, 2026

- Jan Eric Kyprianidis, Henry Kang and Jürgen Döllner, *Image and Video Abstraction by Anisotropic Kuwahara Filtering*, Computer Graphics Forum 28(7), 2009, pp. 1955–1963, [DOI](https://doi.org/10.1111/j.1467-8659.2009.01574.x), [author-hosted paper](https://www.kyprianidis.com/p/pg2009/jkyprian-pg2009.pdf). Research/concept study only. The original Veduta shader uses a smaller, axis-aligned four-region colour/variance abstraction; it is not the paper's anisotropic implementation. No paper text, image, shader or software asset is copied or bundled, and no media/software licence is inferred from access to the paper. Publication version as cited; byte hash is not applicable to an idea-only study.
- MapLibre contributors, [CustomLayerInterface documentation](https://maplibre.org/maplibre-gl-js/docs/API/interfaces/CustomLayerInterface/) and the installed, unchanged 6.7.0 implementation. Public custom-layer integration and public WebGL2 framebuffer-copy operations informed the terminal same-context painter stage. No internal painter/terrain texture access, second context or CPU pixel readback is introduced. Existing BSD-3-Clause dependency notices and integrity pins remain unchanged.
- The owner's separate GeoPoster laboratory was read only for semantic/material and medium-response principles. No laboratory runtime, proof image, private reference asset or source code was imported. The Veduta implementation remains original project code under the existing original-material scope.

## Original combustion synthesizer — 2026-11-06

`prototype/drive-lab/src/engine/combustion/` (`dsp.js`, `engines.js`,
`combustion-processor.js`) and `scripts/render-combustion.mjs` are original
sedicivalvole work under the existing PolyForm Noncommercial scope. Public
engineering facts (firing orders, bank layouts, the speed of sound in hot gas,
expansion-chamber behaviour) and published concepts informed the design: the
physically informed engine model of Baldan, Lachambre, Delle Monache and
Boussard (IEEE SIVE 2015) and its Sound Design Toolkit, Ange Yaghi's engine-sim,
Doerfler and Wyse's pulse-train model (EUSIPCO 2026) and Farnell's *Designing
Sound*. teslasound.io (© 2026 Lifemock, no licence) was studied for concept
only. No third-party code, structure, parameter, preset, car table, recording
or impulse response is admitted. Local recordings in `_references/` were used
only as analysis references.
