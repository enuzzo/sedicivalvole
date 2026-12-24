// Development-only: PRTCL or GRADIENT alone, fed by a scripted drive and a synthetic beat.
// Driven by qa/scripted-field.mjs; never part of a build.
import { lazy, Suspense, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "../src/styles.css";
import { getFluxTheme } from "../src/flux-themes.js";
import { PrtclField } from "../src/environments/prtcl/prtcl-field.jsx";
import { driveAt } from "./scripted-drive.js";

const ShaderGradientField = lazy(() => import("../src/environments/shadergradient/shadergradient-field.jsx"));
const query = new URLSearchParams(location.search);
const kind = query.get("kind") ?? "frequency";
const status = window.qaField = { renderer: "", errors: [], frames: [], size: "" };
let state = driveAt("hold", 0, { speed: Number(query.get("speed") ?? 0) });
const getLiveSignal = () => state.live;
const getMotionSample = () => state.motion;
const onRenderer = (label) => { status.renderer = label; };
const onFrame = (now, _target, _label, width, height) => { status.frames.push(now); status.size = `${width}x${height}`; };
const onRuntimeError = (error) => status.errors.push(String(error?.message ?? error));

function Stage() {
  const [speed, setSpeed] = useState(state.speed);
  const [theme, setTheme] = useState(query.get("theme") ?? "red");
  const [reduced, setReduced] = useState(query.get("reduced") === "1");
  status.set = (next) => { state = next; if (next.speed !== speed) flushSync(() => setSpeed(next.speed)); };
  status.setTheme = (id) => flushSync(() => setTheme(id));
  status.setReduced = (value) => flushSync(() => setReduced(value));
  const shared = { speed, getLiveSignal, theme: getFluxTheme(theme), reducedMotion: reduced, effect: null, onRenderer, onFrame, onRuntimeError };
  return (
    <div className="app" data-appearance={query.get("appearance") ?? "dark"}>
      {["frequency", "axiom"].includes(kind)
        ? <PrtclField {...shared} getMotionSample={getMotionSample} settings={{ type: kind }} />
        : <Suspense fallback={null}><ShaderGradientField {...shared} studyId={kind} musicMode="play-road" /></Suspense>}
    </div>
  );
}

status.drive = (name, seconds, options) => status.set(driveAt(name, seconds, options));
createRoot(document.getElementById("root")).render(<Stage />);

// With a running clock the script plays by itself, for pacing samples.
if (query.get("clock") !== "hand" && query.get("play")) {
  const from = performance.now();
  const play = (now) => { status.drive(query.get("play"), ((now - from) / 1000) % 10, { speed: Number(query.get("speed") ?? 90) }); requestAnimationFrame(play); };
  requestAnimationFrame(play);
}
