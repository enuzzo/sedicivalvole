# Hostile review — December 24

The app attacked like a hostile car, network and passenger, in real Chrome on the owner's Mac: every defect below was
reproduced first, then fixed with a test that failed before the fix. Published the same day as
`20261224-1030.7b311ba`; nothing was tried in the car. The Mac was under heavy load from other work, so times are upper bounds.

`qa/attack.mjs` is the tool: `node qa/attack.mjs list` names the attacks, `--built <dist>` runs them on a compiled copy.
Diagnostic mail, session reports and analytics are refused in every attack; the live site was never touched.

## What broke, and holds now

| Attack | Before | Now | Commit |
| --- | --- | --- | --- |
| START on a car whose audio does not answer | GPS never asked: no speed all drive | asked in 15 ms | `cded1d7` |
| Graphics context lost for good | Vertigo, Drivey, Atlas, Air Atlas, Gradient stayed black | back in 4 to 7.3 s | `daf9751` |
| Opening a panel without signal | blank page, drive over | the panel offers a retry, the drive goes on | `426cbc5` |
| Sound processor lost to the network | lost for the whole session: Chromium remembers the failure | a new attempt uses a new address | `10ff86a` |
| Long dead zone, then signal | Soundtrack never back; Atlas blank tiles; Veduta "retrying" forever | music 1 to 2.3 s, map 1.6 s after signal | `82f0216` `0b1a77a` |
| The system takes the audio (a call, another app) | Play the Road and Engine silent forever | back in under half a second; an explicit pause stays | `8393ddc` |
| Provider error page, slow or cut track | served as music, or JSON glued into a track | clean error, or the track simply ends | `8a0dc31` |
| Leaving Veduta | each visit left one worker, 7 listeners, 2.4 MB | no worker, no listener, about 1 MB | `70a0ddb` |
| Open water in Veduta's Anime style | a curved edge at 140, 280 and 560 m | no edge | `eca1ecd` |
| Veduta on a display that is always late | fewer pixels that gave 30 frames a second instead of 20 were judged useless and undone; below 7 nothing was tried | kept, and tried | `b00937a` |
| START with Play the Road | FRACTURE's band was computed twice, three times after a failure | once; again only after a failure | `0f98771` |
| A browser that refuses storage | Drivey did not start | it starts, with a temporary storage | `e5e0c2c` |
| Atlas in a town | up to 160 places compared pair by pair twice a second, 2.7 ms | 0.05 ms, same places | `d9504f6` |

The edge on the lake is the horizontal line suspected on December 23. The broad patches of the water doubled in size at
a fixed distance with no transition, while the ripples had one.

## What held

- **Car.** GPS frozen, jumping, inaccurate, refused, at absurd speeds: no invented speed, no error.
- **Hands.** Visual, music and Engine switched faster than they load: no error, no context or timer left.
- **Memory of an hour.** Veduta alone, one simulated hour: heap 19.8 to 25.2 MB with a peak of 30.5, audio nodes 146 throughout.
- **Saved preferences.** Fifteen kinds of damaged storage: the intro opens and the drive starts. Only refused storage broke something, Drivey, above.
- **Veduta.** 24 quick resizes, five display shapes and pixel ratios, 30 quick style changes, jumps to Sydney, Reykjavik,
  Everest and the open Atlantic; night falling and lifting over a parked car, with the same picture each time.
- **Veduta's quality ladder.** Simulated for an hour of changing load it moves at most once every 2.5 minutes and does not swing.
- **Play the Road.** Sound within the first four seconds with the band's worker healthy, dead, dying half way or hung.
  Mute during the hand-over is digital silence. Highest peak 0.59 of full scale.
- **Server entries.** Malformed requests get a JSON 4xx; no mail is attempted.

## Speed on a processor six times slower

`qa/attack.mjs pace` on the compiled copy, 773 × 601 at 1.53, the car at 90 km/h. This slows the processor only, not the graphics.

| Visual | Frames/s | 95th percentile | Long tasks in 8 s | React updates/s |
| --- | ---: | ---: | ---: | ---: |
| Aperture | 60 | 17.9 ms | 0 | 4.1 |
| Vertigo | 60 | 17.8 ms | 0 | 2.5 |
| Meridian | 60 | 18.2 ms | 0 | 2.2 |
| Atlas, before `d9504f6` | 60 | 22.1 ms | 0 | 8.9 |
| Atlas, after | 60 | 19.6 ms | 0 | 9.4 |
| Air Atlas | 60, map drawn 19 times | 18.3 ms | 0 | 6 |
| Veduta | 46 | 36.5 ms | 6 | 2 |
| Drivey | 58 | 21.1 ms | 0 | 2.2 |
| PRTCL | 60 | 18.3 ms | 0 | 2.5 |
| Gradient | 60 | 18.7 ms | 0 | 5 |

The dense city, measured for the first time (`qa/veduta-shoot.mjs pace`, 100 km/h, same slowdown):

| Place | Day | Night |
| --- | ---: | ---: |
| Milan, centre | 56 frames/s | 53 |
| Milan, Duomo | 57 to 59 | 55 |

## The checks themselves

- `npm test` runs every group, three at a time, and a red group no longer hides the later ones.
- `radar-home-trail.test.mjs` existed but never ran. It does now.
- `qa:text-fit` no longer loads Google Analytics and waits longer on a busy machine.
- `npm run build -- --outDir X` does not build into X: the option reaches the last command of the chain. Use `npx vite build --outDir X`.

## Final checks

On the final state, `e5e0c2c`, unless noted.

- **Suite.** 1,306 tests: 1,305 pass in this worktree. The remaining one reads the private `_references/` library and passes with it.
  The whole run took 1:25 instead of 5:15 before the review; the machine's load differed, so read it as an order of size.
- **Text fit** 14 of 14 and **visual regression** 16 of 16, against the baselines unchanged, on the compiled copy of `d9504f6`.
  The one commit after it only touches Drivey's host page.
- **Attacks.** All fourteen behaviour attacks hold on the compiled copy: thirteen on `d9504f6`, the saved preferences on `e5e0c2c`.
- **An hour through every visual**, simulated, with Soundtrack:

  | At the end of the hour | Before | After |
  | --- | ---: | ---: |
  | Workers alive | 7 | 1 |
  | Listeners | 321 | 279, flat from minute 10 |
  | Heap | 30.8 MB | 21.8 MB |
  | Audio nodes | 198 | 196: one for each track played, see below |

## Not proven, or left alone

- **The car.** Nothing here was tried on a Tesla, and the pace figures do not cover its graphics.
- **One audio player per track stays in memory.** Chromium keeps every player that was ever connected to the audio graph,
  even disconnected and emptied; seven ways of closing it were measured and none frees it. The track itself is released:
  one audio node and two page nodes stay for each track, gone when the app closes. Reusing two or three players would avoid it and is a
  larger change to the Soundtrack.
- **A band worker that hangs without an error.** The music plays on with the instruments it has and never completes. Not
  seen in practice; a dead worker does fall back to JUNCTION.
- **Atlas** may still say "OSM retrying" for a while after a dead zone: the public Overpass server answered 502 during the test.
- **Server.** While one radar, photo or flight request waits for its provider, others get "busy" (503); motion pairing is
  limited to 64 sessions for everybody; the small rate-limit files are never cleaned. Fine at today's traffic.
- **Veduta's sharpness** follows the display it started on. Moving the window to another display keeps the old ratio until Veduta is reopened.

## Correction: Veduta's credits on a phone

The first version of this report said that a 390 px phone cuts Veduta's line of map credits after "OpenStree". That was
measured in a narrow desktop window. With a phone's own user agent and touch, landscape (844 x 390) shows the whole line,
and portrait is covered by "Turn your phone sideways". Only a desktop window narrower than about 420 px cuts it. No change is needed.

## Proposed changes to the agent guide

Not applied; for the session that owns the guide.

- **Motion and runtime, recovery.** In the car `navigator.onLine` stays true without signal. Recovery listens to
  `connection-watch.js`, which asks the app's own address, and not only to the browser's online event.
- **Motion and runtime, recovery.** A failed media element never plays again and a failed worklet address never loads
  again: replace the element, change the address.
- **Motion and runtime, lifecycle.** An audio context suspended by the system is resumed by `audio-revival.js`; explicit pause wins.
- **Maps.** Pinned MapLibre 6.7 does not call `onRemove` on custom layers when a map is removed: their owner closes them.
  To reload failed tiles, name them: a refresh of the whole source never finishes for a tile in error.
- **Visuals.** A lost graphics context gets three seconds to come back, then the visual is mounted again.
- **Interface.** Every panel loaded on demand sits inside `PanelBoundary`.
- **Diagnostics or delivery.** Relays check the provider's content type before sending a byte, and add nothing to a started stream.
