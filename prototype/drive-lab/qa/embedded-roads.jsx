// Development-only mount for the two embedded roads, VERTIGO and DRIVEY, driven frame by frame by embedded-roads.mjs.
// `window.qaRoad` holds the whole input: a script writes it, the visual reads it exactly as it reads the App.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../src/styles.css";
import { getFluxTheme } from "../src/flux-themes.js";
import { Interstate7Field } from "../src/interstate-7-field.jsx";
import { DriveyField } from "../src/environments/drivey/drivey-field.jsx";

const parameters = new URLSearchParams(window.location.search);
const signal = { brake: 0, level: 0, presence: 0, bass: 0, beat: 0, beatCount: 0 };
const getLiveSignal = () => signal;
const getAudioLevel = () => signal.level;
const report = { renderer: "", error: null, frames: 0, size: "" };
const onRenderer = (label) => { report.renderer = label; };
const onFrame = (_at, _target, _label, width, height) => { report.frames += 1; report.size = `${width}x${height}`; };
const onRuntimeError = (error) => { report.error = String(error?.stack ?? error); };

function Harness() {
  const [state, setState] = useState({
    speed: Number(parameters.get("speed") ?? 0),
    theme: parameters.get("theme") ?? "red",
    render: parameters.get("render") ?? "normal",
    reduced: parameters.get("reduced") === "1",
    effect: null,
  });
  window.qaRoad = { signal, report, state, set: (patch) => flushSync(() => setState((current) => ({ ...current, ...patch }))) };
  const Field = parameters.get("visual") === "drivey" ? DriveyField : Interstate7Field;
  return (
    <Field
      speed={state.speed}
      theme={getFluxTheme(state.theme)}
      reducedMotion={state.reduced}
      effect={state.effect}
      settings={{ renderMode: state.render }}
      getLiveSignal={getLiveSignal}
      getAudioLevel={getAudioLevel}
      onRenderer={onRenderer}
      onFrame={onFrame}
      onRuntimeError={onRuntimeError}
    />
  );
}

createRoot(document.getElementById("qa-root")).render(<Harness />);
