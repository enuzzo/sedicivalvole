import { useEffect, useMemo, useRef } from "react";
import {
  createInterstateLoadDeadline,
  INTERSTATE7_ENTRY_PHASE_SECONDS,
  interstate7ColorIndex,
  interstate7EffectTargets,
  interstate7Fog,
  interstate7LightGains,
  interstate7StickWave,
  themeToInterstate7Palette,
} from "./interstate-7-bridge.js";
import { createPixelLadder, createRoadSpring, ROAD_REVEAL } from "./embedded-road-motion.js";
import {
  canvasFramebufferSize,
  SIXTY_FPS_FRAME_INTERVAL_MS,
} from "./render-telemetry.js";
import { CONTEXT_RESTORE_GRACE_MS, watchContextLoss } from "./context-loss.js";

const ORIGINAL_INTERSTATE_7_PATH = "third-party/infinite-lights/index7.html";

const RESTING = Object.freeze({ brake: 0, presence: 0, bass: 0, beat: 0, beatCount: 0 });

function setThreeColor(target, rgb) {
  target?.setRGB?.(rgb[0], rgb[1], rgb[2]);
}

/** The palette of one light group, laid out once per theme; every frame only scales it. */
function layoutColors(mesh, colors, paired = false) {
  const attribute = mesh?.geometry?.attributes?.aColor;
  if (!attribute?.array) return null;
  const base = new Float32Array(attribute.count * 3);
  for (let index = 0; index < attribute.count; index += 1) {
    base.set(colors[interstate7ColorIndex(index, colors.length, paired)], index * 3);
  }
  return { attribute, base };
}

function lightGroup(group, hot, heat, gainAt) {
  if (!group) return;
  const { attribute, base } = group;
  for (let index = 0; index < attribute.count; index += 1) {
    const gain = gainAt(index);
    for (let channel = 0; channel < 3; channel += 1) {
      const at = index * 3 + channel;
      attribute.array[at] = (base[at] + (hot[channel] - base[at]) * heat) * gain;
    }
  }
  attribute.needsUpdate = true;
}

function applyTheme(app, theme) {
  if (!theme?.palette || app.__sedicivalvoleTheme?.id === theme.id) return;
  const palette = themeToInterstate7Palette(theme);
  setThreeColor(app.scene?.fog?.color, palette.background);
  setThreeColor(app.fogUniforms?.fogColor?.value, palette.background);
  for (const [mesh, surface] of [[app.road?.leftRoadWay, palette.road], [app.road?.rightRoadWay, palette.road], [app.road?.island, palette.island]]) {
    setThreeColor(mesh?.material?.uniforms?.uColor?.value, surface);
  }
  app.__sedicivalvoleTheme = {
    id: theme.id,
    palette,
    left: layoutColors(app.leftCarLights?.mesh, palette.leftCars, true),
    right: layoutColors(app.rightCarLights?.mesh, palette.rightCars, true),
    sticks: layoutColors(app.leftSticks?.mesh, palette.sticks),
    signature: "",
  };
}

/** Beat, bass and braking reach the picture through the colours the original scene already has, and nothing else. */
function applyLights(app, signal, state, now) {
  const look = app.__sedicivalvoleTheme;
  if (!look) return;
  if (signal.beatCount !== state.beatCount) {
    if (state.beatCount !== null && signal.beat > 0) { state.beatAt = now; state.beatStrength = signal.presence; }
    state.beatCount = signal.beatCount;
  }
  const sinceBeat = (now - state.beatAt) / 1000;
  const wave = state.beatStrength > 0 && sinceBeat < 1.1;
  const gains = interstate7LightGains(signal);
  const signature = [gains.left, gains.right, gains.heat].map((value) => Math.round(value * 250)).join(":");
  if (signature !== look.signature) {
    look.signature = signature;
    lightGroup(look.left, look.palette.hot, gains.heat, () => gains.left);
    lightGroup(look.right, look.palette.hot, gains.heat, () => gains.right);
    const markings = look.palette.markings.map((value) => value * gains.markings);
    for (const mesh of [app.road?.leftRoadWay, app.road?.rightRoadWay]) {
      setThreeColor(mesh?.material?.uniforms?.uBrokenLinesColor?.value, markings);
      setThreeColor(mesh?.material?.uniforms?.uShoulderLinesColor?.value, markings);
    }
    look.sticksRest = false;
  }
  if (!wave && look.sticksRest) return;
  const offsets = app.leftSticks?.mesh?.geometry?.attributes?.aOffset?.array;
  const length = app.options?.length ?? 400, time = app.clock.elapsedTime + app.timeOffset;
  lightGroup(look.sticks, look.palette.hot, gains.heat, (index) => {
    const travelled = (((time * 120 + (offsets?.[index] ?? 0)) % length) + length) % length;
    return gains.sticks + (wave ? interstate7StickWave(length - travelled, sinceBeat, state.beatStrength, length) : 0);
  });
  look.sticksRest = !wave;
}

/**
 * The original compares the canvas with its CSS size, so on any display denser than 1x it rebuilt the drawing buffer
 * before every picture. The unchanged tick now asks this instead: resize when the size or the pixel ratio changed.
 */
function installResize(frameWindow, state) {
  frameWindow.resizeRendererToDisplaySize = (renderer, setSize) => {
    const canvas = renderer.domElement, width = canvas.clientWidth, height = canvas.clientHeight;
    const key = `${width}x${height}@${state.pixels.ratio}`;
    if (key === state.sizeKey || !(width > 0) || !(height > 0)) return false;
    state.sizeKey = key;
    renderer.setPixelRatio(state.pixels.ratio);
    setSize(width, height, false);
    return true;
  };
}

export function Interstate7Field({
  speed,
  theme,
  reducedMotion,
  effect,
  getLiveSignal = null,
  onRenderer,
  onFrame,
  onRuntimeError,
}) {
  const frameRef = useRef(null);
  const valuesRef = useRef({ speed, theme, reducedMotion, effect, getLiveSignal, onRenderer, onFrame, onRuntimeError });
  valuesRef.current = { speed, theme, reducedMotion, effect, getLiveSignal, onRenderer, onFrame, onRuntimeError };
  const source = useMemo(
    () => new URL(`/${ORIGINAL_INTERSTATE_7_PATH}?cache-build=${__APP_BUILD__}.${__APP_COMMIT__}`, window.location.origin).href,
    [],
  );

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;

    let animationFrame = 0;
    let stopped = false;
    let bridgeState = "waiting";
    let stopContextWatch = null;
    let drawnFrames = 0;
    const road = createRoadSpring(valuesRef.current.speed);
    const state = {
      pixels: createPixelLadder("vertigo", window.devicePixelRatio),
      sizeKey: "", beatCount: null, beatAt: -Infinity, beatStrength: 0,
    };

    const fail = (error) => {
      if (stopped || bridgeState === "failed") return;
      bridgeState = "failed";
      loadDeadline.clear();
      cancelAnimationFrame(animationFrame);
      frame.classList.remove("is-ready");
      valuesRef.current.onRenderer("Interstate 7 unavailable");
      valuesRef.current.onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
    };

    const installBridge = () => {
      const frameWindow = frame.contentWindow;
      if (!frameWindow || bridgeState !== "waiting") return;
      bridgeState = "installing";

      try {
        const styleSelector = "style[data-sedicivalvole-integration='true']";
        if (!frameWindow.document.querySelector(styleSelector)) {
          const integrationStyle = frameWindow.document.createElement("style");
          integrationStyle.dataset.sedicivalvoleIntegration = "true";
          integrationStyle.textContent = `
            html, body, main, .content, #app {
              width: 100% !important;
              height: 100% !important;
              margin: 0 !important;
              overflow: hidden !important;
            }
            .frame, .content__title-wrap { display: none !important; }
            .content { position: relative !important; }
          `;
          frameWindow.document.head.append(integrationStyle);
        }

        installResize(frameWindow, state);
        const Interstate7App = frameWindow.eval("App");
        const originalUpdate = Interstate7App?.prototype?.update;
        if (typeof originalUpdate !== "function") throw new Error("Interstate 7 update hook is unavailable");
        if (!originalUpdate.__sedicivalvoleBridge) {
          const updateFromRoadSpeed = function updateFromRoadSpeed(delta) {
            try {
              const signal = frameWindow.__SEDICIVALVOLE_SIGNAL__ ?? RESTING;
              const { playbackRate, speedUpTarget, fovTarget } = interstate7EffectTargets(
                frameWindow.__SEDICIVALVOLE_SPEED_KMH__ ?? 0, null, signal.brake,
              );
              if (!this.__sedicivalvoleEntryFramed) {
              // Enter at an attractive existing phase of the untouched upstream
              // distortion, where the road already fills the Tesla viewport.
              // Seeding the current controls also prevents the original fast
              // startup from flashing before the vehicle-speed bridge settles.
              this.timeOffset += INTERSTATE7_ENTRY_PHASE_SECONDS;
              this.speedUp = speedUpTarget;
              this.camera.fov = fovTarget;
              this.camera.updateProjectionMatrix();
                this.__sedicivalvoleEntryFramed = true;
              }
              this.speedUpTarget = speedUpTarget;
              this.fovTarget = fovTarget;
              applyTheme(this, frameWindow.__SEDICIVALVOLE_THEME__);
              if (this.fogUniforms) {
                const fog = interstate7Fog(playbackRate);
                this.fogUniforms.fogNear.value = fog.near;
                this.fogUniforms.fogFar.value = fog.far;
              }
              const result = originalUpdate.call(this, delta);
              applyLights(this, signal, state, performance.now());
              // The first picture was drawn before this theme and speed reached it: reveal the one after.
              drawnFrames += 1;
              if (drawnFrames === 2) frame.classList.add("is-ready");
              state.pixels.sample(performance.now());
            // Count the upstream renderer's own update, not the parent frame's
            // requestAnimationFrame loop. If the vendor renderer stalls,
            // diagnostics must stall too instead of reporting an invented 60 FPS.
              // three.js rebuilds itself when the browser gives the context back; if it never does, the road stays black.
              if (!stopContextWatch && this.renderer?.domElement) {
                stopContextWatch = watchContextLoss(this.renderer.domElement, () => fail(new Error("Interstate 7 WebGL context lost")),
                  { graceMs: CONTEXT_RESTORE_GRACE_MS });
              }
              const framebuffer = canvasFramebufferSize(
                frameWindow.document.querySelector("#app canvas"),
              );
              if (framebuffer) {
                valuesRef.current.onFrame(
                  performance.now(),
                  SIXTY_FPS_FRAME_INTERVAL_MS,
                  "WebGL · Original Interstate 7",
                  framebuffer.width,
                  framebuffer.height,
                );
              }
              return result;
            } catch (error) {
              fail(error);
              return undefined;
            }
          };
          Object.defineProperty(updateFromRoadSpeed, "__sedicivalvoleBridge", { value: true });
          Interstate7App.prototype.update = updateFromRoadSpeed;
        }
        bridgeState = "ready";
        valuesRef.current.onRenderer("WebGL · Original Interstate 7");
      } catch (error) {
        if (frame.dataset.sedicivalvoleBridgeWarningReported !== "true") {
          frame.dataset.sedicivalvoleBridgeWarningReported = "true";
          console.warn("[Interstate7Field] Original runtime bridge unavailable", error);
        }
        fail(error);
      }
    };

    const render = (now) => {
      if (stopped) return;
      animationFrame = requestAnimationFrame(render);
      try {
        const frameWindow = frame.contentWindow;
        if (!frameWindow) return;

        const { reducedMotion: calm, effect: held } = valuesRef.current;
        const live = valuesRef.current.getLiveSignal?.() ?? RESTING;
        const brake = valuesRef.current.getLiveSignal ? live.brake : held === "UNDERWATER" ? 1 : 0;
        frameWindow.__SEDICIVALVOLE_SPEED_KMH__ = road.advance(calm ? Math.min(valuesRef.current.speed, 20) : valuesRef.current.speed, performance.now());
        frameWindow.__SEDICIVALVOLE_THEME__ = valuesRef.current.theme;
        // Reduced motion keeps braking, which is information, and drops the pulse.
        frameWindow.__SEDICIVALVOLE_SIGNAL__ = calm ? { ...RESTING, brake } : { ...live, brake };
      } catch (error) {
        fail(error);
      }
    };

    const loadDeadline = createInterstateLoadDeadline({
      schedule: (callback, delay) => window.setTimeout(callback, delay),
      cancel: (timer) => window.clearTimeout(timer),
      onTimeout: () => fail(new Error("Interstate 7 load timed out")),
    });

    const onLoad = () => {
      if (!loadDeadline.clear()) return;
      bridgeState = "waiting";
      drawnFrames = 0;
      frame.classList.remove("is-ready");
      installBridge();
    };
    frame.addEventListener("load", onLoad);
    try {
      if (frame.contentDocument?.readyState === "complete" && frame.contentWindow?.location.href === source) {
        onLoad();
      }
    } catch {
      // The configured runtime is same-origin; a transient navigation simply
      // falls through to the bounded load handler above.
    }
    animationFrame = requestAnimationFrame(render);

    return () => {
      stopped = true;
      loadDeadline.clear();
      stopContextWatch?.();
      cancelAnimationFrame(animationFrame);
      frame.removeEventListener("load", onLoad);
    };
  }, [source]);

  return (
    <iframe
      className="interstate-seven-frame"
      ref={frameRef}
      src={source}
      title="Original Interstate 7 visual environment"
      aria-hidden="true"
      tabIndex={-1}
      style={ROAD_REVEAL}
    />
  );
}
