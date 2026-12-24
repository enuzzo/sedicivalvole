// What the "What's new" page says and what each "Try it now" starts.
//
// Every release with something to see or hear gets a new NEWS_ID: the compact
// splash then opens once on each browser. Move the old items to "Earlier", keep
// each line short, and use a real capture (scripts/capture-visual-previews.mjs).
// `build` is the first published build that had the thing (docs/DEPLOY.md); an item
// without one is new in the running build, so write it in when it stops being new.

export const NEWS_ID = "2026-12-24";
export const NEWS_SEEN_ENTRY = "sedicivalvole.news-seen.v1";

const art = (name) => `/artwork/news/${name}.webp`;
const engine = (engineProfileId) => ({ mode: "engine", engineProfileId });
const score = (scoreId, environmentId, after = null) => ({ mode: "flux", musicId: "play-road", scoreId, environmentId, after });

export const NEWS_CHAPTERS = Object.freeze([
  {
    id: "new", label: "New now",
    items: [
      { id: "engines", title: "Living engines", image: art("engine"), whole: "right", launch: engine("v8-crossplane"),
        short: "They crank, tick and crackle.", action: "Start the V8",
        text: "Parked, the engine cranks and catches when you start. Valves tick at idle, the exhaust tears under load and pops when you lift." },
      { id: "nightcast", title: "Nightcast", image: art("nightcast"), whole: true, launch: score("nightcast", "vertigo"),
        short: "A new song for the night.", action: "Play Nightcast",
        text: "The band after dark. Slow and heavy in town, with a chorus that opens on the fast road." },
      { id: "fracture", build: "20261223-2018", title: "Fracture, live", image: art("fracture"), whole: true, launch: score("fracture", "aperture"),
        short: "A band that plays your speed.", action: "Play Fracture",
        text: "One song, and the road conducts it. Pull away and it builds. Ease off and it breathes." },
      { id: "basalt", build: "20261224-1416", title: "Basalt", image: art("basalt"), launch: score("fracture", "basalt"),
        short: "Stone that moves with music.", action: "Open Basalt",
        text: "A field of stone columns. The music lifts them, the road rolls through them." },
      { id: "visuals", build: "20261224-1416", title: "Sharper visuals", image: art("aperture"), launch: score("fracture", "aperture"),
        short: "Cleaner light, smoother motion.",
        text: "Aperture, Vertigo, Meridian and the others were redrawn with cleaner light and smoother motion." },
    ],
  },
  {
    id: "earlier", label: "Earlier",
    items: [
      { id: "veduta", build: "20261023-1537", title: "Veduta", date: "October", image: art("veduta"), launch: score("nightcast", "veduta"),
        text: "The streets around you, drawn in 3D as anime, manga or watercolour. Lit windows after dark." },
      { id: "remote", build: "20260923-1534", title: "Your phone as a remote", date: "September", image: art("remote"), whole: true, launch: score("fracture", "aperture", "remote"),
        text: "Scan the code and a passenger runs music, visuals and effects from their phone. No app to install." },
      { id: "air-atlas", build: "20260909-2352", title: "Air Atlas", date: "September", image: "/artwork/visuals/air-atlas-2.webp", launch: score("nightcast", "air-atlas"),
        text: "The planes above you, live. Touch one for its photo and its route." },
      { id: "atlas", build: "20260907-1833", title: "Atlas", date: "September", image: art("atlas"), launch: score("nightcast", "atlas"),
        text: "A living map of the drive, with the places around you worth a look." },
    ],
  },
  {
    id: "how", label: "How it works", ordered: true,
    items: [
      { id: "hear", title: "Pick a sound", image: art("fracture"), whole: true, launch: score("fracture", "aperture"),
        text: "Soundtrack plays recordings. Play the Road is music that follows your speed. Engine gives the car a voice." },
      { id: "see", title: "Pick a visual", image: art("vertigo"), launch: score("fracture", "vertigo"),
        text: "Each one moves with the road. The palette changes all of them at once." },
      { id: "drive", title: "Start and drive", image: art("controls"), whole: true, launch: score("fracture", "vertigo"),
        text: "Allow location, because your speed runs everything. Controls tuck away by themselves. Touch the screen to bring them back." },
      { id: "brake", title: "Brake and listen", image: art("brake"), launch: score("fracture", "meridian"),
        text: "Slow down and the sound dives underwater, then surfaces when you go again." },
      { id: "rev", title: "Parked? Rev it", image: art("rev"), whole: true, launch: engine("five-turbo"),
        text: "In Engine, press the TAMARRO key while standing still. It goes away as soon as you move." },
    ],
  },
].map((chapter) => Object.freeze(chapter)));

/** The four pictures of the one-time splash. */
export const SPLASH_ITEMS = Object.freeze(NEWS_CHAPTERS[0].items.slice(0, 4));

export function newsSeen(storage) {
  try { return storage.getItem(NEWS_SEEN_ENTRY) === NEWS_ID; } catch { return false; }
}

export function rememberNews(storage) {
  try { storage.setItem(NEWS_SEEN_ENTRY, NEWS_ID); } catch { /* The splash will simply come back next time. */ }
}

/**
 * The splash opens by itself once per release. A browser driven by a script is
 * never interrupted, unless the address asks for the page with `?news=1`.
 */
export function newsOpensAtStart({ storage, search = "", automated = false }) {
  if (new URLSearchParams(search).get("news") === "1") return true;
  return !automated && !newsSeen(storage);
}
