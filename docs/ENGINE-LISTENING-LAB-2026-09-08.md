# Engine A/B listening LAB — September 8, 2026

The owner selected **A/B listening: the same route, two calibrations, saved
preference and notes** from the three offered directions. This implements that
selection inside the existing protected `/lab` Engine surface. The public
Telemetry design is unchanged.

## Listening flow

1. Open `/lab`, authenticate normally, then choose **Engine** in the LAB selector.
2. Choose the engine and **PLAY A** or **PLAY B**. Each starts from the beginning
   of the same 68-second city/road/return sequence: 0, 20, 30, 40, 80, 100, 130,
   then 0 km/h. Only one Engine runtime plays at once in the existing context.
3. Stop or switch takes whenever useful. The displayed listening duration records
   completed seconds; partial listens are valid feedback and are exported as such.
4. Open **Preference & notes**, select A, B or no preference, write the observation
   and save. The most recent 60 entries persist on this browser/device. Notes
   contain the engine, preference, route/calibration identifiers, build, sample
   rate, actual listening durations and up to 4,000 characters of text.
5. **EXPORT NOTES** downloads JSON for the owner to share. No automatic sending,
   recipient, route coordinates or diagnostic-mail integration is added.

A is the **08:34 reference**; B is the **11:02 refinement**. Both preserve their
original calibration levels: this is explicitly not a loudness-matched or blind
comparison. B remains the public default. The frozen A parameters restore the
older urban shift thresholds, sample weights, hybrid level, pipe/intake feedback,
pressure returns and turbo/turbine tones. Existing source WAVs and licensing are
unchanged. Manual speed/input/gear controls and diagnostics remain in a secondary
disclosure. Manual controls are locked during the authored route.

Switching engines keeps that engine's unsaved in-session draft separately.
Saved notes survive reload; unsaved drafts do not. Unavailable/full storage
shows failure and retains the written draft. Replay stops on hidden/context loss,
a renderer interruption or an unobserved control gap longer than 1.2 seconds;
it does not count a background gap or silently resume later. The route begins
only after the bank is prepared. Starting a take remounts the bench, disposing
its old runtime and resetting speed/load/gear state before the next take.

## Implementation and verification

- `lab-comparison.js` owns the immutable reference overrides, shared route and
  bounded note model. It is imported by the LAB, not the public application.
- `lab.jsx` owns replay, profile-specific drafts, preference storage and export.
  The parent keeps the audio source selected while keyed child runtimes dispose;
  leaving the complete LAB silences Engine and returns source ownership to Flux.
- The runtime accepts a profile resolver only when constructed with protected
  manual-bench capability. A test proves public Engine ignores an injected one.
- Procedural acoustic coefficients are named constructor options with exactly
  the 11:02 defaults. Reference options reproduce the earlier original DSP.
- A same-process comparison against the preserved 0834 and 1102 source snapshots
  verifies all road configuration arrays and **16 six-second stereo DSP cases**:
  A/B × four synthesized voices × 44.1/48 kHz. Every compared sample is identical
  (maximum difference zero), including load and boost changes. Rosso/Touring
  share unchanged sample assets; reference crossfade uses the earlier formula.
- Model checks cover route continuity and its speed ceiling, both urban schedules,
  invalid preferences, bounded notes/history, partial listens and corrupt storage.
- Browser acceptance covers full A and B routes, third versus second at 30 km/h,
  one context/one active worklet, stop/hidden cancellation, saved-note reload,
  export, draft restoration and a simulated storage-quota failure. Synthetic
  diagnostic/report endpoints are intercepted throughout.

The exported feedback supports the next real Tesla listening decision. Browser
playback and signal parity do not establish cabin preference or native Tesla
file-download behavior. Protected server authentication is preserved; local
compiled-LAB QA is distinguished from unauthenticated canonical protection checks.


## Public audio regression evidence

Twelve final 132-second real Chromium renders compare the current public default
to the 1102 source. Otto/Cinque/Turbine WAVs are byte-identical. Mono/Rosso/Touring
16-bit exports differ by at most one PCM step in fewer than 0.01% of samples;
whole-file identity is not claimed for these resampled recordings. All cap,
finite-output and clipping checks pass. [Public audio comparison](qa/2026-09-08-engine-ab/public-audio-identity.json)
and [direct A/B calibration identity](qa/2026-09-08-engine-ab/calibration-identity.json).


## Repeating the browser check

`scripts/qa-engine-lab.mjs` drives the current Listening Console (November 6
layout) in a local browser. From `prototype/drive-lab`, start a server without
local credentials, then run the check:

```bash
SEDICIVALVOLE_NO_LOCAL_ENV=1 npx vite --host 127.0.0.1 --port 5173 --strictPort
```

```bash
QA_SHORT=1 node scripts/qa-engine-lab.mjs
```

On macOS both can run through the native-toolchain wrapper
(`node scripts/native-toolchain.mjs -- …`); other hosts run them directly. Set
`PLAYWRIGHT_MODULE` and `CHROME_EXECUTABLE` to the available local browser
runtime. `QA_OUTPUT` selects the evidence folder (default
`/tmp/sedicivalvole-engine-ab-qa`).

- **Length.** The default plays both full 68-second takes. `QA_SHORT=1` stops
  each take at 18 seconds, for use once a full route run has passed.
- **Takes.** Mono A and B, with labels read from `lab-comparison.js`; both hold
  second gear at 30 km/h, because the calibrations now share one shift schedule.
  If the source exports `comparisonPairs`, the first candidate pair of the first
  combustion voice is played and saved too, and A and B must be the same engine
  with different settings. Otherwise the log and evidence say that no pair exists.
- **One voice.** One AudioContext for the page, at most one live Engine worklet
  at any moment, exactly the sample loops of the loaded bank, and none of them
  after a stop, a completed route or a hidden page.
- **Verdict.** SAVE VERDICT, the exported JSON, reload, per-engine drafts and a
  simulated full storage.
- **Safety.** The script refuses a non-loopback URL and uses no credentials. The
  diagnostic, report and LAB send endpoints are intercepted, and any attempt to
  reach them fails the check.

For compiled QA, run `npm run build`, serve `dist/client`
(`npx vite preview --host 127.0.0.1 --port 5184`), use
`QA_URL=http://127.0.0.1:5184/lab/` and set `QA_INLINE` to the absolute built
`dist/client/lab/index.php` path. This extracts only the authenticated app branch
and substitutes harmless local bootstrap values; it does not exercise or bypass
canonical owner authentication. It also checks that each processor used is the
packaged one.


## Worklet cache identity

Live inspection of `/lab/procedural-processor.js` found Last-Modified/ETag but no
explicit Cache-Control directive. Because LAB uses fixed processor filenames,
a recently cached older file could outlive its page. The shared build plugin
now appends `?v=<bundled-content SHA-256 prefix>` to each worklet URL. Public
fingerprinted assets retain their names and gain the same identity suffix;
fixed LAB filenames remain compatible with existing deployment guards.
A regression test proves stable bytes keep their URL and a dependency edit
changes the URL even when the entry filename is unchanged. Canonical postflight
checks both query-bearing worklet responses against their packaged hashes.

## Verified final A/B LAB publication — 2026-09-08 11:53 Europe/Rome

Canonical **20260908-1143**, source **e56a0cd**, version read from VERSION
(**0.0.0**). The public sound remains the 1102 refinement;
LAB A restores the 0834 calibration and B uses that refinement. Both share one
68-second city/road/return input sequence, with saved local feedback and export.

- 793 native tests, 19 final package checks, eight documentation checks and
  196 dependency credits pass.
- Full compiled 68-second A/B routes pass; final compiled 18-second partial
  routes additionally verify the final cache-bearing processor URL, both urban
  gear states, one context/worklet, note persistence/export, profile drafts,
  quota failure and hidden cancellation. These are local authenticated-page
  fixtures, not a canonical owner-login claim.
- 16 direct six-second A/B synthesis comparisons exactly match their preserved
  source versions. Twelve full 132-second browser renders retain the public
  calibration: procedural WAVs match exactly; sampled/hybrid 16-bit exports
  differ by at most one PCM step in fewer than 0.01% of samples.
- All 29 canonical public HTML/asset/cache checks and three additional LAB
  protection/content-versioned-worklet checks pass. Canonical six-voice
  Tesla/phone QA passes with one AudioContext, no page/processor errors and no
  synthetic mail. Initial autoplay warnings precede successful START activation.
- Official publication verifies the complete upload; independent postflight
  reports `remote_writes=NONE`. The protected LAB still requires owner access.

New cabin listening preference, native Tesla file download and device endurance
remain physical acceptance. The owner's positive 0807 road/first-three-voice
feedback is recorded separately from acceptance of this refinement.

[Live identity and cache](qa/2026-09-08-engine-ab/live/canonical-evidence.json) · [LAB protection and processor hashes](qa/2026-09-08-engine-ab/live/lab-protection-and-cache.json) · [compiled LAB evidence](qa/2026-09-08-engine-ab/final-compiled-lab-evidence.json).
