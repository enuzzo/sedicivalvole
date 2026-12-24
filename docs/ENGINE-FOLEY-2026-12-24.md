# Generated engine grains and starts (combustion v9, December 24, 2026)

The owner delegated the Engine sound in full: have Codex generate what is needed,
listen, compare, direct. This page records what was generated, how it is used and
how it was judged. **No person has heard it yet, in a room or in the car.**

## What it is

The eight combustion engines stay a synthesizer: every firing, pipe and
gear is still computed. Two things were hard to compute well and now come from
generated sounds:

- **Grains** (`public/engine-audio/*.svf`, 504,548 bytes, shared by all eight): 48
  valve ticks, 32 torn exhaust edges, 9 small pops, 5 bangs. The synthesizer places
  each one on its own valve or firing event, so they follow the revs.
- **Starts** (one stereo WAV per engine, about 4 MB in all, only the chosen one is fetched):
  the starter motor, the first burns, the flare. It cross-fades into the
  synthesizer's own idle.

A start plays only when an engine is loaded **at a standstill**. Moving off, revving,
muting, hiding the page or choosing another engine cuts it short. It has 1.5 s to
arrive; late or damaged, the engine fades in as before. When the speed is not known yet
it waits up to 1.5 s for it, and a car last seen moving never cranks. The grains arrive
after the voice already plays: each request has 20 s, then it is retried after 3, 10, 30,
60 and 180 s, and their level trim eases in over 30 ms. Without them the output is
bit-identical to v8.

Grains are capped per second, so ticks thin out as revs rise, and fall further on a
closed throttle. Each engine gives back in level what the grains add under load
(`trimDb` in `engines.js`): the pull stays as loud as v8.

## Where the sounds come from

Codex's built-in Sound generator, December 24, 2026, one call per clip, raw WAV kept.
The generator was given **text only: no recording, and no brand or model name**.
Recordings were listening references for judging, never an input. The masters and the
listening notes are in `_references/audio/engine/codex-2026-12-24/` (ignored by Git).
`scripts/engine-foley/build-bank.py` cuts them; the result is content-addressed and
listed with SHA-256 in `src/engine/combustion/foley-assets.json`.

| Used for | Clips and seeds | Prompt |
| --- | --- | --- |
| Pops | pop1–3 (11, 12, 13); a1–a4 (101–104) | A single exhaust backfire. One loud sharp gunshot-like crack from a sports car tailpipe with a deep chest thump. Dry outdoor close recording. |
| Pops | pop6 (16) | A short crackle of two or three rapid exhaust pops from a V8 on deceleration, loud and dry. |
| Bangs | pop4, pop5 (14, 15); b1–b3 (111–113) | One gunshot-like bang from a rally car exhaust, anti-lag, raw, distorted, very loud, close microphone. |
| Ticks, V8 and fine | idle1, idle2 (131, 132) | Large V8 engine idling with the bonnet open, close microphone over the valve covers: tappets ticking, injectors, chain and accessory rattle, uneven combustion pulses. Dry, loud, steady speed. |
| Ticks, boxer | flat1 (134); six1 (125) | Air-cooled flat-six idling, engine lid open, close microphone: fan, valve clatter, dry metallic chatter. Loud, steady speed. |
| Ticks, fine | twelve1 (135) | V12 engine idling, bonnet open, close microphone: fine fast valve ticking, chains, smooth. Loud, steady speed. |
| Ticks, V8 | load2 (142) | Race V8 on a dynamometer held at one constant speed at full throttle, microphone at the exhaust tip: raw tearing rasp, ripping metallic edge on every pulse. Very loud, dry, no change of pitch. |
| Torn edges | idle3 (133) | V8 tailpipe at idle, microphone right at the exhaust tip: separate wet popping pulses, sputter and crackle in each one. Dry, loud, steady speed. |
| Torn edges | load3 (143) | Rally five-cylinder turbo engine on a dynamometer at constant full throttle, raw ragged exhaust, gravelly. Very loud, dry, no change of pitch. |
| Torn edges | load4 (144) | V10 racing engine at constant full throttle, exhaust tip, ripping metallic scream, dry, no change of pitch. |
| Start, V8 Cross-plane | ign2 (32) | Classic American V8 muscle car cold start. Starter cranks, engine roars to life with a big rev, then lumpy idle. Close exhaust recording, loud. |
| Start, Five Turbo | ign6 (36) | Turbocharged rally car cold start, starter motor, ragged growl, bark, burbling idle. Loud, close. |
| Start, Flat-Six and Boxer Rumble | six1, six2 (125, 126) | Air-cooled flat-six sports car cold start. Short starter, raspy metallic bark, the revs drop and settle into a chattering pulsing idle that continues. Loud, close, dry. |
| Start, V12 | v12b (124) | V12 grand tourer cold start. A long smooth high starter whirr, a clean rich bark, the revs drop and settle into a smooth even idle that continues. Loud, close, dry. |
| Start, V10 | v10e (203) | Ten-cylinder sports car cold start. Short fast starter, hard metallic bark, the revs drop and settle into a chattering pulsing idle that continues. Loud, close, dry. |
| Start, V8 Flat-plane | fp2 (212) | High-revving flat-plane V8 sports car cold start. Short starter, sharp raspy bark, the revs drop and settle into a chattering pulsing idle that continues. Loud, close, dry. |
| Start, Straight Six | i6a (221) | Straight-six sports sedan cold start. Short starter, smooth throaty bark, the revs drop and settle into a chattering pulsing idle that continues. Loud, close, dry. |

What this does not promise: the generator can give someone else a similar sound, and
a generated sound may not be protected by copyright. According to OpenAI, generated audio
carries an inaudible watermark.

## How it was judged

Codex listened to the same drive in the old and the new version, loudness matched,
under neutral names and in both orders, with an identical pair hidden among them.

- **Levels first.** A ladder of tick and tear levels on the V8 and V12: the version
  without grains came last both times; ticks at 0.03 and tears at 0.8 came first both
  times. The identical pair was recognised.
- **All eight engines.** The new version was preferred 16 times out of 16 (realism
  5–7 against 3–5 out of 10). The identical pair was recognised in both runs.
- **Named flaws, then corrected:** ticks too present on lift and cruise in Flat-plane,
  Flat-Six, V10 and Straight Six; a blunt first bang and short pops on the V8. The
  corrected version was measured, not judged blind again.
- **Left as it was:** a vowel-like "wah-ow" in the Flat-Six under load, in v8 too.

A machine's preference is a second opinion. Rollback tag: `pre-engine-foley-20261224`.
