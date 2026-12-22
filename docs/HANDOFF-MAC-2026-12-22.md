# Handoff to the Mac — December 22, 2026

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

Look before switching. The Mac may hold work that never reached GitHub.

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
| `npm test` | 1,202 of 1,203. `the selection audit exposes the current one-choice JUNCTION collapse` needs `_references/`, and `npm test` stops there | Should pass in full; if not, it is a real failure |
| `npm run qa:visual` | 12 of 16 differ, by the same shares on the old source (fonts) | Run it. Aperture, Meridian, PRTCL and UNDERWATER changed on purpose: review each image before updating a baseline |
| `npm run qa:text-fit` | 14 of 14 | Repeat only after interface changes |
| `scripts/qa-engine-lab.mjs` | Cannot run: it looks for headings from before the November 6 LAB redesign | Repair it, keeping the checks it makes |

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

**Codex.** Whether the installed Codex CLI can take audio as input was not
checked. Check that first. If it cannot, give it spectrograms and the
measurements, and call the result an analysis, not listening. Its opinion never
replaces the owner's.

If a candidate wins, promoting it to the default is a new versioned voice, with
the document, the tests and the LAB pair updated together. Its numbers live in
`src/engine/combustion/candidates.js`; raise `revision` when they change.

## 4. Two visual directions

Generate exactly one image for BASALT and one for ORRERY with Codex CLI, from the
prompts in the [briefs](VISUAL-DIRECTION-BRIEFS-2026-12-22.md), then let the owner
choose A, B or neither. No implementation before the choice.

## 5. Publish, when the owner says so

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

## 6. In the Tesla

1. Delay and loudness of the eight pads.
2. UNDERWATER in normal and hard braking, and silence when only lifting off.
3. Balance of FRACTURE, JUNCTION and NIGHTSHIFT, also at low volume.
4. Smoothness and heat after at least 20 minutes.
5. Cabin bass, with the scores and with the Torque candidate.

## 7. Instruction files: proposals waiting for approval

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
