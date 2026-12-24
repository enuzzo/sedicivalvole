// Drives the Basalt (or Meridian) renderer frame by frame with scripted time, speed, sound and brake,
// so a state or a drive is the same picture on every run. Development only; used by qa/basalt-shoot.mjs.
import { getFluxTheme } from "../src/flux-themes.js";
import { createBasaltRenderer } from "../src/environments/basalt/basalt-renderer.js";
import { createMeridianRenderer } from "../src/environments/meridian/meridian-renderer.js";
import { drawBasaltFallback } from "../src/environments/basalt/basalt-field.jsx";
import * as model from "../src/environments/basalt/basalt-model.js";

/** A plain kick at `bpm`: the shape live-signal.js gives to a renderer. */
function pulse(bpm) {
  let count = 0, since = Infinity;
  return (dt, brake) => {
    if (!bpm) return { level: 0, presence: 0, bass: 0, beat: 0, beatCount: 0, brake };
    since += dt;
    if (since >= 60 / bpm) { since = since === Infinity ? 0 : since - 60 / bpm; count += 1; }
    const beat = Math.exp(-since / 0.17);
    return { level: 0.4 + 0.3 * beat, presence: 1, bass: 0.15 + 0.6 * Math.exp(-since / 0.2), beat, beatCount: count, brake };
  };
}

let stage = null;
window.basaltQa = {
  stage({ visual = "basalt", theme = "red", daylight = 0, bpm = 0, reducedMotion = false, width = 966, height = 751 }) {
    const canvas = document.createElement("canvas"), { palette } = getFluxTheme(theme), sound = pulse(bpm);
    const renderer = visual === "meridian" ? createMeridianRenderer(canvas, palette) : createBasaltRenderer(canvas, { palette, daylight });
    renderer.resize(width, height);
    return {
      canvas, renderer,
      step({ dt = 1 / 60, speed = 0, brake = 0, turn = 0, bass = null }) {
        const live = sound(dt, brake);
        renderer.render({
          speedKmh: speed, deltaSeconds: dt, reducedMotion, effect: null, live: bass === null ? live : { ...live, bass, presence: 1 },
          motionSample: { generation: 1, frame: "gps-heading", turnRate: turn, ageMs: 100, quality: 1 },
        });
      },
    };
  },
  open(options) {
    stage?.renderer.dispose();
    stage = this.stage(options);
    document.querySelector("canvas").replaceWith(stage.canvas);
  },
  step(values) { stage.step(values); },
  run(seconds, options, fps = 60) { for (let i = 0; i < Math.round(seconds * fps); i += 1) this.step({ dt: 1 / fps, ...options }); },
  picture: (quality = 0.95) => stage.canvas.toDataURL("image/jpeg", quality),
  fallback({ theme = "red", speed = 0, daylight = 0, brake = 0, seconds = 1 }) {
    const width = 966, height = 751, canvas = Object.assign(document.createElement("canvas"), { width, height });
    const field = model.createBasaltField({ far: 24 });
    let response = null, rings = model.createBasaltRings();
    for (let i = 0; i < seconds * 30; i += 1) {
      response = model.advanceBasaltResponse(response, { speedKmh: speed, live: { brake } }, 1 / 30);
      rings = model.advanceBasaltRings(rings, null, 1 / 30, {});
    }
    const profile = model.basaltProfile(response.speedKmh), view = model.basaltView({ profile, width, height, water: response.water });
    field.update({ response, rings: rings.rings, profile, ...view });
    const started = performance.now();
    drawBasaltFallback(canvas.getContext("2d"), { field, view, colours: model.basaltColours(getFluxTheme(theme).palette, daylight), curve: 0, width, height, water: response.water });
    return { picture: canvas.toDataURL("image/jpeg", 0.95), ms: performance.now() - started, columns: field.count };
  },
};
