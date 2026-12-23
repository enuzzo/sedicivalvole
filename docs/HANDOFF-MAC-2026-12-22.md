# Handoff to the Mac — December 22, 2026

> **Update, December 23.** The branch below is merged into `main` and removed;
> `20261223-1434.c1b8b93` is [published](DEPLOY.md#immediate-response-and-steadier-scores--2026-12-23).
> Listening, candidates and the two images of sections 3 to 5 are done and wait
> for the owner's choice. Sections 7 and 8 are still open.

The cloud session that wrote this has stopped writing. Continue from the owner's
Mac, on branch `claude/laughing-hopper-ufw41r`. Speak Italian with the owner.
This page holds what lived only in that conversation; numbers and reasons are in
the documents it links.

## Where things stand

- The branch contains all of `main` plus the December 22 work: faster effects and
  braking, beat-driven visuals, steadier scores, three Engine LAB candidates,
  aligned product docs. Details: the December 22–23 entries of the
  [changelog](../CHANGELOG.md).
- **Not published and not merged.** The last recorded publication is
  `20261107-1937.722ae72`. The owner excluded deployment from the cloud task and
  wants to try the work live: publish when they say so in the Mac session.
- Everything was measured on Linux with software graphics. Nobody has listened
  to it, and it has not been on the Tesla.

## 1. Sync first

The owner has a home Mac and an office Mac, and starts from the office one. Only
Git carries work between them, so three things may be missing there:

| Missing | What to do |
| --- | --- |
| The checkout `~/Documents/Mitnick/sedicivalvole` | Clone it there from GitHub. Never work in an old Dropbox copy |
| `_references/` (not in Git) | Go on. The JUNCTION audit then fails as in the cloud; run the rest with `npm run build && node --test tests/*.test.mjs`. JUNCTION and NIGHTSHIFT still play, but their banks cannot be rebuilt |
| `.env` (not in Git) | Publishing stops at `--verify-only`. Tell the owner; do not look for it elsewhere or ask for credentials in chat. Publish from the home Mac |

Look before switching. This Mac may hold work that never reached GitHub.

```bash
git status --short --branch
```
```bash
git fetch origin && git log --oneline --branches --not --remotes
```

If either shows local changes or unpushed commits, tell the owner what they are
and keep them. Do not stash, reset or overwrite them without an answer. If the
tree is clean:

```bash
git switch claude/laughing-hopper-ufw41r && git pull --ff-only
```
```bash
cd prototype/drive-lab && npm ci
```

## 2. Checks only the Mac can finish

| Check | State in the cloud | On the Mac |
| --- | --- | --- |
| `npm test` | 1,202 of 1,203. `the selection audit exposes the current one-choice JUNCTION collapse` needs `_references/`, and `npm test` stops there | With `_references/` it should pass in full; any other failure is real |
| `npm run qa:visual` | 12 of 16 differ, by the same shares on the old source (fonts) | Run it. Aperture, Meridian, PRTCL and UNDERWATER changed on purpose: review each image before updating a baseline |
| `npm run qa:text-fit` | 14 of 14 | Repeat only after interface changes |
| `scripts/qa-engine-lab.mjs` | Rewritten on December 22 and passing, with the Rasp pair ([how to run it](ENGINE-LISTENING-LAB-2026-09-08.md#repeating-the-browser-check)) | Repeat after LAB changes |

Build with `SEDICIVALVOLE_NO_LOCAL_ENV=1`.

## 3. Engine listening

Owner's ear decides; `combustion.v8` stays the default until they choose.

1. Start `npm run dev` in `prototype/drive-lab` and open `/lab.html`: a combustion
   voice, then `Published / Rasp / Torque / Rasp + Torque`. A is the published
   engine, B the candidate, on one route.
2. Order: V8 Cross-plane and V12 with Rasp + Torque, then Flat-Six and Five
   Turbo. The V10 last and carefully: its upshifts dip 1 dB more than before.
3. The same comparison as WAV files, published first, then the candidate:

```bash
npm run qa:engine-acoustics -- drive --candidate v9-full --engines v8-crossplane,v12,flat-six,v10 --excerpt 1-32
```

They land in the ignored `output/engine-acoustics/`. What to listen for and all
measurements: [Listening candidates v9](ENGINE-COMBUSTION-2026-11-06.md#listening-candidates-v9--december-22).

**Codex listens too.** The owner confirms that Codex CLI with Astra 6.3 takes
audio. Use it as a second pair of ears, by the method in section 4. The owner's
ear has the last word.

If a candidate wins, promoting it to the default is a new versioned voice, with
the document, the tests and the LAB pair updated together. Its numbers live in
`src/engine/combustion/candidates.js`; raise `revision` when they change.

## 4. Play the Road: make the self-composing music much better

Owner's request, December 22: rework the music that composes itself while
driving, the alternative to the playlists. They liked it and want a real jump:
**a better rise in BPM, better chords, and so on**, using Codex as a listener and
what was learned on their Inaudita project. The December 22 work only cleaned its
sound and levels; **no composition was changed**.

### What exists

| Score | How it is made | Tempo |
| --- | --- | --- |
| FRACTURE | Fully synthesized live. Ten four-bar sections in F minor, seventh and eleventh chords | 162–176 BPM, half-time below full speed |
| JUNCTION | 24 complete eight-bar recordings | Native ladder, cap 168 BPM |
| NIGHTSHIFT | 18 complete recordings, six states | 85–140 BPM drum families |
| CUTWATER, LOWTIDE, NIGHTCAST, STILLWATER | Declared directions, nothing plays yet | — |

FRACTURE renders without a browser, in about ten seconds:

```bash
node scripts/render-reference.mjs --drive reference --out renders/fracture-before.wav
```

`--drive scenes` holds each speed long enough to judge the material itself.

### Order of work

1. **Listen before writing.** Render FRACTURE on both drives and capture JUNCTION
   and NIGHTSHIFT on a comparable one. Codex and the measurements list the faults
   with timestamps; the owner says what they miss. Pick the three faults that
   matter most.
2. **FRACTURE, next version, as a candidate.** Harmony first (voice leading,
   tension and release, a second key area or a borrowed chord at full speed), then
   the climb, then fills, transitions and bass movement.
3. **One new generative score**, chosen by the owner from two or three
   one-minute sketches. NIGHTCAST, downtempo, is the suggested first: it is the
   furthest from the two jungle scores and suits city speed.
4. JUNCTION and NIGHTSHIFT afterwards: new arrangement and transitions before new
   recorded material.

### The BPM rise

The owner wants to feel it more. An early engine that slid from 110 to 174 BPM
with speed failed because it sounded like a record played faster
([Music craft 3](MUSIC-CRAFT.md#3-tempo-and-why-it-barely-moves)). So make three
versions on the same drive and let the owner choose:

- **A.** Today's narrow range, with a much stronger half-time to full-time jump.
- **B.** A wider climb in steps, each on a phrase boundary and announced by a fill.
- **C.** B, plus a lift in harmony or register at each step.

If a wider range wins, update Music craft 3 and the tempo tests in the same change.

### What to bring from Inaudita

Its method, not its files; that repository is private and stays read-only. If it is
not on this Mac, clone it beside this one, never inside.

- One clock and one chord loop for every part, so nothing can clash.
- A palette per mood: its own chords, tempo, instruments and groove, instead of
  one sound at several intensities.
- Tests that refuse a melody note a semitone away from a sounding chord note.
- Instruments computed once from a fixed seed, then played like samples: felt
  piano, nylon string, vibraphone, drum kits with several takes. No outside audio.
- Each part measured alone and in the mix, and auditions at matched loudness.

Moving actual code from there needs the owner's explicit yes, because this
repository is public.

### How to listen with Codex

1. Render before and after on the same drive, matched in loudness. A louder
   version always seems better.
2. Give neutral file names and swap the order in a second run. Include one pair of
   identical files: if Codex finds a winner there, discard that run.
3. Ask narrow questions and timestamps: where the energy rises, which chord
   change feels wrong, what repeats too soon, what masks the bass, whether the
   tempo rise sounds natural.
4. Check every remark in the score or with a measurement before changing a note.
5. Keep what the owner prefers, not what scores highest.

Send whole mixes only. JUNCTION and NIGHTSHIFT contain licensed recordings: check
their terms before sending them to Codex, and never send isolated loops.

### Limits

- The three accepted scores stay the default until the owner chooses. New
  versions are selectable candidates.
- Energy stays capped at 130 km/h; structure changes only on phrase boundaries;
  braking changes the sound, never the composition.
- FRACTURE has no automatic lead because the owner heard its old one as a
  "keyboard". A new melody must be auditioned first.
- Audio-thread cost stays near today's: FRACTURE takes about 7% of a test core.
- Keep the credit to illobo/textStep and the consonance tests. Read
  [Music contracts](agent-guide/music.md#authored-score) first and record what is
  learned in Music craft.

## 5. Two visual directions

Generate exactly one image for BASALT and one for ORRERY with Codex CLI, from the
prompts in the [briefs](VISUAL-DIRECTION-BRIEFS-2026-12-22.md), then let the owner
choose A, B or neither. No implementation before the choice.

## 6. Publish, when the owner says so

Read [Canonical publication](agent-guide/delivery.md#canonical-publication) and
the [deployment gate](DEPLOY.md#gate-for-every-development-deployment) first.
From the repository root, after tests and build. The first command marks the live
source, so there is a way back:

```bash
git tag pre-revamp-20261222 722ae72 && git push origin pre-revamp-20261222
```
```bash
python3 scripts/readme_dependency_credits.py --check && python3 scripts/deploy_drive_lab_ftp.py --verify-only
```
```bash
python3 scripts/deploy_drive_lab_ftp.py --publish --preserve-existing
```
```bash
python3 scripts/deploy_drive_lab_ftp.py --verify-only
```

Check the bare and the cache-busted canonical URL, then add the record and its
build stamp to `DEPLOY.md`, `CURRENT-STATE.md` and the changelog. Way back:
`scripts/rollback-release.sh pre-revamp-20261222 --publish`. Merging to `main` is
the owner's decision.

## 7. In the Tesla

1. Delay and loudness of the eight pads.
2. UNDERWATER in normal and hard braking, and silence when only lifting off.
3. Balance of FRACTURE, JUNCTION and NIGHTSHIFT, also at low volume.
4. Smoothness and heat after at least 20 minutes.
5. Cabin bass, with the scores and with the Torque candidate.

## 8. Instruction files: proposals waiting for approval

**Apply none of these until the owner approves them by number.** The review
changed no instruction file. Its items 5, 6 and 7 were product documents and are
already done (README, modes, current state, historical notices).

| No. | Where | Proposal | Why |
| --- | --- | --- | --- |
| 1 | `AGENTS.md`, new section | How to test a change: `npm ci`, the focused test, `npm run build`, `npm test`; the JUNCTION audit needs `_references/` | On a clean clone `npm test` cannot pass and nothing says so |
| 2 | `AGENTS.md`, opening | Three sentences: what the product is, for whom, on which screen | It starts from rules and never says what they serve |
| 3 | `engine.md` and `music.md`, "Mounted phone response"; `engine.md`, "still wins when mounted" | One line: historical, not an active input | Contradicts the newer `motion-runtime.md` |
| 4 | `motion-runtime.md`, phone-sensor sections | Move to a historical document and leave a link | About half of the file, read for every motion task |
| 8 | `DEPLOY.md`, "Development policy" | Align with the standing authorization in `AGENTS.md` | Still says private development and approval each time |
| 9 | `interface.md` | Keep the rule in force with its date; history stays in dated documents | About 15 chains of "this supersedes that" |
| 10 | `delivery.md`, Playwright | Say what is needed; keep the macOS path as an example | Paths are valid on one machine only |

**Owner's decisions.** A: keep automatic deployment as it is, or limit it to
requested work whose checks passed (recommended). B: also deny `.env` reads in
`.claude/settings.json` (recommended). C: automatic checks on GitHub, after item
1. D: move the Jev section to `docs/agent-guide/` behind one line (recommended).
E: remove `docs/agent-history/`, which stays in Git (recommended).

Not reviewed: user-level instruction files on the Mac, credentials and agent
settings. Dated documents were only sampled.
