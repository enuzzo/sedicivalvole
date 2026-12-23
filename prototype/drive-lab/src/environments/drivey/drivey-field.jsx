import { useEffect, useMemo, useRef } from "react";
import { CONTEXT_RESTORE_GRACE_MS, watchContextLoss } from "../../context-loss.js";
import {
  configureDriveyOpposingTraffic,
  createDriveyAutomaticInput,
  createDriveyLoadDeadline,
  DEFAULT_DRIVEY_SETTINGS,
  DRIVEY_FORWARD_CAMERA,
  DRIVEY_ROAD_RESPONSE,
  driveyCruiseMultiplierForSpeed,
  driveyMotionProfile,
  driveyRuntimeUrl,
  holdDriveyPlayerAtRest,
  normalizeDriveySettings,
  stabilizeDriveyRoadFollower,
  synchronizeDriveyRoadSpeed,
  themeToDriveyPalette,
} from "./drivey-model.js";
import {
  advanceResponse,
  createAudioMacroSnapshot,
  createResponseState,
} from "../../response-mapping.js";
import {
  canvasFramebufferSize,
  SIXTY_FPS_FRAME_INTERVAL_MS,
} from "../../render-telemetry.js";

const MAX_DRIVEY_PIXEL_RATIO = 1.25;

function setThreeColor(target, rgb) {
  target?.setRGB?.(rgb[0], rgb[1], rgb[2]);
}

function makeThreeColor(bridge, rgb) {
  return new bridge.Color().setRGB(rgb[0], rgb[1], rgb[2]);
}

function installAutomaticRoadInput(bridge) {
  const { drivey, Input } = bridge;
  if (drivey.__sedicivalvoleInputInstalled) return;
  drivey.controlScheme = createDriveyAutomaticInput(Input);
  drivey.__sedicivalvoleInputInstalled = true;
}

function applyPalette(bridge, palette) {
  const {
    drivey,
    paletteWireframe,
    silhouetteMaterial,
    transparentMaterial,
  } = bridge;
  for (const material of [silhouetteMaterial, transparentMaterial]) {
    setThreeColor(material?.uniforms?.darkTint?.value, palette.dark);
    setThreeColor(material?.uniforms?.fullTint?.value, palette.full);
    setThreeColor(material?.uniforms?.secondaryTint?.value, palette.secondary);
    setThreeColor(material?.uniforms?.lightTint?.value, palette.light);
  }
  setThreeColor(paletteWireframe?.background, palette.background);
  setThreeColor(paletteWireframe?.line, palette.full);
  setThreeColor(paletteWireframe?.highlight, palette.secondary);
  drivey.themeColors = {
    dark: makeThreeColor(bridge, palette.dark),
    full: makeThreeColor(bridge, palette.full),
    light: makeThreeColor(bridge, palette.light),
  };
  drivey.level?.tint?.copy?.(drivey.themeColors.full);
  drivey.screen.backgroundColor = makeThreeColor(bridge, palette.background);
}

function driveyRendererLabel(renderMode) {
  return `WebGL · Original Drivey · ${renderMode === "wireframe" ? "Wireframe" : "Normal"}`;
}

function applyRenderMode(bridge, renderMode) {
  const { drivey, silhouetteMaterial, transparentMaterial } = bridge;
  const wireframe = renderMode === "wireframe";
  drivey.currentEffect = wireframe ? "wireframe" : "ombré";
  drivey.isWireframe = wireframe;
  drivey.screen.setWireframe(wireframe);
  drivey.screen.setCycleColors(false);
  silhouetteMaterial.uniforms.isWireframe.value = wireframe;
  transparentMaterial.uniforms.isWireframe.value = wireframe;
  drivey.updateCamera();
}

function installFrameTelemetry(bridge, valuesRef, appliedState, fail) {
  const { screen } = bridge.drivey;
  if (screen.render.__sedicivalvoleBridge) return;
  const originalRender = screen.render.bind(screen);
  const renderWithTelemetry = function renderWithTelemetry() {
    const active = screen.active;
    try {
      const result = originalRender();
      if (active) {
        const framebuffer = canvasFramebufferSize(screen.renderer?.domElement);
        if (framebuffer) {
          valuesRef.current.onFrame(
            performance.now(),
            SIXTY_FPS_FRAME_INTERVAL_MS,
            appliedState.rendererLabel ?? driveyRendererLabel("normal"),
            framebuffer.width,
            framebuffer.height,
          );
        }
      }
      return result;
    } catch (error) {
      fail(error);
      return undefined;
    }
  };
  Object.defineProperty(renderWithTelemetry, "__sedicivalvoleBridge", { value: true });
  screen.render = renderWithTelemetry;
}

function applyBridgeState(bridge, values, state) {
  const { drivey } = bridge;
  const settings = normalizeDriveySettings(values.settings);
  const capturedAtMs = performance.now();
  if (!state.roadResponse) {
    state.roadResponse = createResponseState(DRIVEY_ROAD_RESPONSE, 0, capturedAtMs);
  }
  state.roadResponse = values.speed <= 0
    ? createResponseState(DRIVEY_ROAD_RESPONSE, 0, capturedAtMs)
    : advanceResponse(DRIVEY_ROAD_RESPONSE, state.roadResponse, values.speed, capturedAtMs);
  const profile = driveyMotionProfile({
    speedKmh: values.speed,
    roadResponse: state.roadResponse.value,
    audioLevel: values.getAudioLevel?.() ?? values.audioLevel,
    effect: values.effect,
    macroSnapshot: values.macroSnapshot,
    reducedMotion: values.reducedMotion,
  });

  installAutomaticRoadInput(bridge);
  stabilizeDriveyRoadFollower(drivey.myCar);
  drivey.screen.setCycleColors(false);
  const calibratedCruiseSpeed = driveyCruiseMultiplierForSpeed(
    profile.targetSpeedMps,
    drivey.level?.cruiseSpeed,
  );
  drivey.cruiseSpeed = calibratedCruiseSpeed;
  drivey.npcControlScheme.cruiseSpeedMultiplier = calibratedCruiseSpeed;
  drivey.npcControlScheme.steer = 0;
  drivey.npcControlScheme.laneShift = 0;
  if (values.speed <= 0) holdDriveyPlayerAtRest(drivey);

  if (state.trafficMode == null) {
    state.trafficMode = configureDriveyOpposingTraffic(drivey).mode;
  }
  synchronizeDriveyRoadSpeed(drivey, profile.targetSpeedMps, !state.speedSynchronized);
  state.speedSynchronized = true;
  if (state.renderMode !== settings.renderMode) {
    applyRenderMode(bridge, settings.renderMode);
    state.renderMode = settings.renderMode;
    state.rendererLabel = driveyRendererLabel(settings.renderMode);
    values.onRenderer(state.rendererLabel);
  }
  if (Math.abs(drivey.screen.camera.fov - profile.fov) > 0.01) {
    drivey.screen.camera.fov = profile.fov;
    drivey.screen.camera.updateProjectionMatrix();
  }

  const paletteSignature = [
    values.theme.id,
    settings.renderMode,
    values.effect ?? "none",
    Math.round(profile.colourEnergy * 100),
    Math.round(profile.macros.underwater * 100),
  ].join(":");
  if (state.palette !== paletteSignature) {
    applyPalette(bridge, themeToDriveyPalette(values.theme, profile));
    state.palette = paletteSignature;
  }

  const reducedChanged = state.reducedMotion !== profile.reducedMotion;
  state.reducedMotion = profile.reducedMotion;
  drivey.screen.active = !profile.reducedMotion;
  if (profile.reducedMotion && (reducedChanged || state.staticSignature !== paletteSignature)) {
    drivey.screen.renderPass.camera = drivey.screen.camera;
    drivey.screen.composer.render();
    state.staticSignature = paletteSignature;
  }
}

export function DriveyField({
  speed,
  audioLevel = 0,
  getAudioLevel = null,
  macroSnapshot = null,
  getLiveSignal = null,
  theme,
  effect,
  settings = DEFAULT_DRIVEY_SETTINGS,
  reducedMotion,
  onRenderer,
  onFrame,
  onRuntimeError,
}) {
  const frameRef = useRef(null);
  const valuesRef = useRef({
    speed,
    audioLevel,
    getAudioLevel,
    macroSnapshot,
    getLiveSignal,
    theme,
    effect,
    settings,
    reducedMotion,
    onFrame,
    onRenderer,
  });
  valuesRef.current = {
    speed,
    audioLevel,
    getAudioLevel,
    macroSnapshot,
    getLiveSignal,
    theme,
    effect,
    settings,
    reducedMotion,
    onFrame,
    onRenderer,
  };
  const source = useMemo(
    () => `${driveyRuntimeUrl(window.location.origin, __APP_BUILD__)}&cache-build=${__APP_BUILD__}.${__APP_COMMIT__}`,
    [],
  );

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;

    let animationFrame = 0;
    let readinessFrame = 0;
    let childWindow = null;
    let bridge = null;
    let bridgeState = "waiting";
    let stopped = false;
    let stopContextWatch = null;
    const appliedState = {
      trafficMode: null,
      roadResponse: null,
      renderMode: null,
      rendererLabel: null,
      palette: null,
      reducedMotion: null,
      speedSynchronized: false,
      staticSignature: null,
    };

    const fail = (error) => {
      if (stopped || bridgeState === "failed") return;
      bridgeState = "failed";
      if (bridge?.drivey?.screen) bridge.drivey.screen.active = false;
      loadDeadline.clear();
      cancelAnimationFrame(animationFrame);
      cancelAnimationFrame(readinessFrame);
      frame.classList.remove("is-ready");
      onRenderer("Drivey unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
    };

    const onChildError = (event) => {
      fail(event.error ?? new Error(event.message || "Original Drivey runtime error"));
    };
    const onChildRejection = (event) => {
      fail(event.reason instanceof Error ? event.reason : new Error(String(event.reason)));
    };

    const finishBridge = (candidate) => {
      bridge = candidate;
      const { drivey } = bridge;
      drivey.setCameraMount(DRIVEY_FORWARD_CAMERA);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_DRIVEY_PIXEL_RATIO);
      drivey.screen.renderer.setPixelRatio(pixelRatio);
      drivey.screen.setResolution(1);
      installFrameTelemetry(bridge, valuesRef, appliedState, fail);
      // three.js rebuilds itself when the browser gives the context back; if it never does, the road stays black.
      stopContextWatch = watchContextLoss(drivey.screen.renderer.domElement, () => fail(new Error("Drivey WebGL context lost")),
        { graceMs: CONTEXT_RESTORE_GRACE_MS });
      applyBridgeState(bridge, valuesRef.current, appliedState);
      bridgeState = "ready";
      loadDeadline.clear();
      frame.classList.add("is-ready");
    };

    const waitForRuntime = () => {
      if (stopped || bridgeState !== "loading") return;
      try {
        const candidate = childWindow?.__SEDICIVALVOLE_DRIVEY__;
        const ready = candidate?.drivey?.level
          && candidate.drivey.screen?.renderer?.domElement
          && candidate.drivey.cameraMountsByName;
        if (ready) {
          finishBridge(candidate);
          return;
        }
        readinessFrame = requestAnimationFrame(waitForRuntime);
      } catch (error) {
        fail(error);
      }
    };

    const loadDeadline = createDriveyLoadDeadline({
      schedule: (callback, delay) => window.setTimeout(callback, delay),
      cancel: (timer) => window.clearTimeout(timer),
      onTimeout: () => fail(new Error("Original Drivey load timed out")),
    });

    const onLoad = () => {
      if (stopped || bridgeState === "failed") return;
      try {
        childWindow?.removeEventListener("error", onChildError);
        childWindow?.removeEventListener("unhandledrejection", onChildRejection);
        childWindow = frame.contentWindow;
        if (!childWindow) throw new Error("Original Drivey window is unavailable");
        childWindow.addEventListener("error", onChildError);
        childWindow.addEventListener("unhandledrejection", onChildRejection);
        bridgeState = "loading";
        readinessFrame = requestAnimationFrame(waitForRuntime);
      } catch (error) {
        fail(error);
      }
    };

    const sync = () => {
      if (stopped) return;
      animationFrame = requestAnimationFrame(sync);
      if (bridgeState !== "ready" || !bridge) return;
      try {
        // Braking is read in the frame that draws it, not from the 180 ms poll.
        const brake = valuesRef.current.getLiveSignal?.().brake;
        applyBridgeState(bridge, brake == null ? valuesRef.current : {
          ...valuesRef.current, macroSnapshot: createAudioMacroSnapshot({ underwater: brake }),
        }, appliedState);
      } catch (error) {
        fail(error);
      }
    };

    frame.addEventListener("load", onLoad);
    try {
      if (frame.contentDocument?.readyState === "complete" && frame.contentWindow?.location.href === source) {
        onLoad();
      }
    } catch {
      // The configured runtime is same-origin; navigation is bounded by the load deadline.
    }
    animationFrame = requestAnimationFrame(sync);

    return () => {
      stopped = true;
      stopContextWatch?.();
      if (bridge?.drivey?.screen) bridge.drivey.screen.active = false;
      loadDeadline.clear();
      cancelAnimationFrame(animationFrame);
      cancelAnimationFrame(readinessFrame);
      frame.removeEventListener("load", onLoad);
      childWindow?.removeEventListener("error", onChildError);
      childWindow?.removeEventListener("unhandledrejection", onChildRejection);
    };
  }, [onRenderer, onRuntimeError, source]);

  return (
    <iframe
      className="drivey-upstream-frame"
      ref={frameRef}
      src={source}
      title="Original Rezmason Drivey visual environment"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
