# Visual direction briefs — December 22, 2026

Two proposals for one new Music visual. **On December 24 the owner chose BASALT**
from the two generated images; ORRERY is set aside. Its implementation is described in
[Basalt](VISUAL-BASALT-2026-12-24.md). The rule stands: exactly two generated images, then the
owner's choice ([Design decisions](agent-guide/interface.md#design-decisions)).

Both start from a gap in the catalogue. Aperture and Meridian are corridors,
Vertigo and Drivey are roads, PRTCL is a cloud, Gradient is a surface, and
Atlas, Air Atlas and Veduta are places. None is a **solid terrain that rises
with the music**, and none is a **single object that keeps time**.

## Shared constraints

- `773 × 601` beside the vehicle view, readable at a glance and quiet at the
  edges where the top bar and footer appear.
- Two palette colours and one light; every one of the ten palettes, in LIGHT and
  DARK, must work. No text, logos, cars, roads or people in the picture.
- Inputs that already exist: road energy (0–130 km/h), curve, `level`, `beat`,
  `bass` and `brake` from `src/live-signal.js`.
- Budget: one or two draw calls, no bloom, no post-processing chain, at most the
  cost of Meridian on the same machine. Canvas2D fallback and reduced motion.
- Firm braking must be unmistakable, in the visual's own language.

## Direction A — BASALT

**Idea.** A field of hexagonal stone columns seen from just above, running to a
dark horizon. The music lifts it: the ground is the score.

| Moment | What happens |
| --- | --- |
| Standstill | Low, nearly flat columns breathe slowly under a raking light |
| Speed | The field runs toward the viewer and its relief grows from a hand's breadth to a canyon |
| Beat | One ring of columns rises around the nearest one and travels outward |
| Bass | The far field lifts as one slow swell |
| Curve | The rows bend; the light swings across the faces |
| Braking | Dark water fills the gaps until only the tallest tops are dry, then drains |

**Why it could work.** One instanced prism, height in the vertex shader, flat
faces that catch light without textures. It is the most physical picture in the
catalogue for the least GPU.

**Retire it if** it reads as a bar equalizer, a city or a game board, or if
0 → 40 km/h is not obvious in peripheral vision.

**Image prompt.**

> Real-time graphics still, 773 by 601 landscape. A vast field of hexagonal
> basalt columns seen from slightly above eye level, running to a near-black
> horizon at the upper third. Column heights form one clear circular ripple that
> starts just below centre and travels outward, tall crest, deep trough. Matte
> stone faces in deep blue-black. A single low raking light from the left edges
> the crest in warm ivory; thin vermilion light glows from the gaps only inside
> the ripple. Strong depth: near columns large and crisp, far columns small and
> dissolving into darkness. Calm, monumental, precise. Large quiet dark area at
> the top and bottom edges. Flat-shaded geometry that a small GPU could draw: no
> texture detail, no bloom, no lens flare, no fog banks, no text, no logo, no
> vehicle, no road, no buildings, no people.

## Direction B — ORRERY

**Idea.** One large instrument of nested rings, floating in the dark, that keeps
time with the music. It never travels: it turns, tilts and opens.

| Moment | What happens |
| --- | --- |
| Standstill | Rings lie almost closed in one plane, drifting a few degrees |
| Speed | They open into a deep sphere and turn faster, each at its own musical division |
| Beat | A bright notch jumps one step along the ring that owns that pulse |
| Bass | The core swells and lights the inner faces |
| Curve | The whole gimbal banks, inner rings first |
| Braking | The rings fall back into one plane, slow and heavy, as if in oil; light sinks to the core |

**Why it could work.** It shows structure, not only energy: a passenger can see
the bar. A handful of thin solids, one light, almost no overdraw, and the
quietest edges of the catalogue.

**Retire it if** it reads as a loading spinner, a clock to be read or a
science-fiction interface, or if speed is not obvious without looking straight
at it.

**Image prompt.**

> Real-time graphics still, 773 by 601 landscape. One monumental precision
> instrument made of seven nested concentric rings, floating in a near-black
> void, filling about 80 percent of the frame height. Each ring is a thin solid
> band with a bevelled edge, tilted on its own axis like a gimbal, opening into a
> deep sphere. Satin graphite metal, one soft key light from the upper left
> drawing long ivory highlights along the bevels. On each ring one small notch
> glows vermilion, each at a different angle, as if marking a rhythm. A small
> warm core in the centre lights the inner faces. Strong foreshortening: near
> parts of the rings pass in front, large and sharp, far parts fall into shadow.
> Silent, exact, sculptural. Empty dark margins at the top and bottom. Simple
> geometry that a small GPU could draw: no bloom, no particles, no holograms, no
> numerals, no tick scales, no text, no logo, no vehicle, no planets, no people.

## On the Mac

1. In the repository, open Codex CLI and ask it to generate **one image per
   prompt**, unchanged, at a landscape size, into the ignored folder
   `prototype/drive-lab/output/visual-directions/`.
2. Look at both at `773 × 601` next to a current capture of Aperture and
   Meridian. If one ignores the constraints, regenerate that one only: the
   choice must stay between exactly two.
3. Choose A, B or neither. The choice opens implementation for that visual only.
