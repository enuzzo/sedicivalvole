// MERIDIAN 03 — React host for the corridor renderer.
//
// Owns the canvas, the animation loop, resolution scaling, context-loss
// reporting, and the Canvas2D degradation path. It holds no visual mathematics:
// every mapping comes from meridian-model.js so the WebGL2 and Canvas2D paths
// describe the same world.

import { useEffect, useRef } from "react";
import { visualCurveTarget, advanceApertureCurve } from "../../motion/aperture-curve.js";
import {
  advanceMeridianVisualResponse,
  advanceTimeOffset,
  distortionAt,
  MERIDIAN_ROAD_RATE,
  MERIDIAN_TRAVEL_LENGTH,
  speedToDistortionField,
  speedToLayerDensity,
  speedToProjection,
  speedToTimeRate,
} from "./meridian-model.js";
import { createMeridianRenderer, meridianWebglAvailable } from "./meridian-renderer.js";

const MAX_PIXEL_RATIO = 1.25;
const WEBGL_TARGET_FRAME_MS = 1000 / 60;
const FALLBACK_TARGET_FRAME_MS = 1000 / 30;

function surfaceSize(canvas) {
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  return {
    width: Math.max(1, Math.floor(canvas.clientWidth * ratio)),
    height: Math.max(1, Math.floor(canvas.clientHeight * ratio)),
  };
}

const toCss = (channels, scale = 1) => `rgb(${channels
  .map((channel) => Math.round(Math.min(1, Math.max(0, channel * scale)) * 255))
  .join(",")})`;

const blend = (from, to, share) => from.map((channel, index) => channel + (to[index] - channel) * share);

/**
 * Canvas2D degradation. The same place in its plainest form: a dusk sky with the
 * low half-set sun, its reflection on the road, the painted lines and one lit
 * portal per station, through the same displacement field with a hand-rolled
 * projection, at a reduced frame target.
 */
function startCanvasFallback(canvas, valuesRef, onRenderer, onFrame, onRuntimeError) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    onRenderer("Meridian unavailable");
    onRuntimeError?.(new Error("MERIDIAN Canvas2D context is unavailable"));
    return undefined;
  }

  const lanes = [-14.2, -6.1, 0, 6.1, 14.2];
  const stations = 12;
  let animationFrame = 0;
  let stopped = false;
  let timeOffset = 0;
  let roadCurve = 0;
  let visualResponse = null;
  let lastFrameAt = performance.now();
  onRenderer("Canvas2D · Meridian");

  const fail = (error) => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(animationFrame);
    onRenderer("Meridian unavailable");
    onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
  };

  const render = (now) => {
    if (stopped) return;
    try {
      const elapsed = Math.max(0, Math.min((now - lastFrameAt) / 1000, 0.25));
      if (elapsed >= 1 / 32) {
        lastFrameAt = now;

        const { speed, reducedMotion, palette, effect, getMotionSample, getLiveSignal } = valuesRef.current;
        const live = reducedMotion ? null : getLiveSignal?.();
        roadCurve = advanceApertureCurve(roadCurve, visualCurveTarget(getMotionSample?.(), speed, reducedMotion), elapsed);
        visualResponse = advanceMeridianVisualResponse(
          visualResponse,
          reducedMotion ? Math.min(speed, 20) : speed,
          effect,
          elapsed,
        );
        const { speedKmh: effectiveSpeed, effectProfile } = visualResponse;
        timeOffset = advanceTimeOffset(
          timeOffset,
          speedToTimeRate(effectiveSpeed) * effectProfile.rateScale,
          elapsed,
        );

        const { width, height } = surfaceSize(canvas);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const rawField = speedToDistortionField(effectiveSpeed);
        const field = {
          ...rawField,
          roadCurve,
          swayAmplitude: rawField.swayAmplitude * effectProfile.swayScale,
          liftAmplitude: rawField.liftAmplitude * effectProfile.swayScale,
        };
        const density = speedToLayerDensity(effectiveSpeed);
        const projection = speedToProjection(effectiveSpeed);
        const focal = height / (2 * Math.tan(((projection.fovDegrees + effectProfile.fovDelta) * Math.PI) / 360));
        const eyeY = projection.cameraLift;

        const project = (x, y, z) => {
          const depth = 6 - z;
          if (depth < 0.4) return null;
          return {
            sx: width / 2 + (focal * x) / depth,
            sy: height / 2 - (focal * (y - eyeY)) / depth,
          };
        };

        const far = distortionAt(0.97, timeOffset, field);
        const vanish = project(far.x, eyeY + far.y, -MERIDIAN_TRAVEL_LENGTH * 0.97);
        const horizon = Math.max(1, Math.min(height - 1, vanish.sy));
        const warm = blend(palette.mid, palette.accent, 0.6);
        const sunTone = blend(palette.accent, palette.light, 0.4);

        const sky = context.createLinearGradient(0, 0, 0, horizon);
        sky.addColorStop(0, toCss(blend(palette.base, palette.secondary, 0.14)));
        sky.addColorStop(0.55, toCss(blend(palette.base, warm, 0.14)));
        sky.addColorStop(1, toCss(warm, 0.5));
        context.fillStyle = sky;
        context.fillRect(0, 0, width, horizon);

        const sunRadius = height * 0.105;
        const sun = context.createLinearGradient(0, horizon - sunRadius, 0, horizon);
        sun.addColorStop(0, toCss(blend(palette.light, palette.accent, 0.14)));
        sun.addColorStop(1, toCss(blend(palette.accent, palette.light, 0.16)));
        context.fillStyle = sun;
        context.beginPath();
        context.arc(vanish.sx, horizon, sunRadius, Math.PI, 0);
        context.fill();

        const road = context.createLinearGradient(0, horizon, 0, height);
        road.addColorStop(0, toCss(warm, 0.3));
        road.addColorStop(0.3, toCss(palette.base, 0.8));
        road.addColorStop(1, toCss(palette.base, 0.75));
        context.fillStyle = road;
        context.fillRect(0, horizon, width, height - horizon);

        // The sun's column on the road: slices that lengthen toward the viewer.
        for (let slice = 0; slice < 28; slice += 1) {
          const near = (slice + 1) / 28;
          const top = horizon + (height - horizon) * (slice / 28) ** 1.7;
          const bottom = horizon + (height - horizon) * near ** 1.7;
          const sway = 1 + 0.1 * Math.sin(slice * 1.3 + timeOffset * 5) + 0.06 * Math.sin(slice * 2.9 - timeOffset * 3);
          const half = (sunRadius * 0.62 + (bottom - horizon) * 0.1) * sway;
          context.fillStyle = toCss(blend(palette.base, sunTone, 0.42 * (1 - near) ** 1.4 + 0.05));
          context.fillRect(vanish.sx - half, top, half * 2, bottom - top);
        }

        context.fillStyle = toCss(blend(palette.light, palette.accent, 0.35), 0.75);
        context.fillRect(0, Math.round(horizon), width, 1);

        for (const lane of lanes) {
          context.beginPath();
          let started = false;
          for (let step = 0; step <= 46; step += 1) {
            const z = 5 - (step / 46) ** 1.5 * (MERIDIAN_TRAVEL_LENGTH + 5);
            const progress = Math.max(0, -z / MERIDIAN_TRAVEL_LENGTH);
            const displacement = distortionAt(progress, timeOffset, field);
            const point = project(
              lane + displacement.x,
              displacement.y,
              z,
            );
            if (!point) continue;
            if (started) context.lineTo(point.sx, point.sy);
            else { context.moveTo(point.sx, point.sy); started = true; }
          }
          context.strokeStyle = toCss(Math.abs(lane) > 10 ? palette.accent : palette.light, density.railGlow * 0.6);
          context.lineWidth = lane === 0 ? 2 : 1.4;
          context.stroke();
        }

        // Portals from the horizon to the viewer: a solid dark frame against the
        // dusk with one strip of light along its inner edge, lit by the beat.
        const stationSpan = MERIDIAN_TRAVEL_LENGTH / stations;
        const shift = (timeOffset * MERIDIAN_ROAD_RATE) % stationSpan;
        const wrapped = Math.floor((timeOffset * MERIDIAN_ROAD_RATE) / stationSpan);
        const glow = Math.min(1, 0.55 + density.volumeGlow * 0.25 + (live?.beat ?? 0) * 0.35);
        const outline = (halfWidth, top, displacement, z) => [
          [-halfWidth, 0], [-halfWidth, top], [halfWidth, top], [halfWidth, 0],
        ].map(([x, y]) => project(x + displacement.x, y + displacement.y, z));
        const trace = (points) => points.forEach((point, index) => {
          if (index === 0) context.moveTo(point.sx, point.sy);
          else context.lineTo(point.sx, point.sy);
        });
        for (let station = 0; station < stations; station += 1) {
          const z = -(MERIDIAN_TRAVEL_LENGTH - station * stationSpan - shift);
          const progress = Math.min(1, -z / MERIDIAN_TRAVEL_LENGTH);
          const displacement = distortionAt(progress, timeOffset, field);
          const inner = outline(12.1, 10.1, displacement, z);
          const outer = outline(12.82, 10.82, displacement, z);
          if (inner.includes(null) || outer.includes(null)) continue;
          const fog = Math.exp(-progress * 1.85);
          const second = (((station - wrapped) % 3) + 3) % 3 === 0;
          context.fillStyle = toCss(blend(blend(warm, [0, 0, 0], 0.58), palette.base, fog));
          context.beginPath();
          trace(outer);
          trace(inner.reverse());
          context.fill();
          context.beginPath();
          trace(inner);
          context.strokeStyle = toCss(second ? palette.secondary : sunTone, glow * (0.35 + 0.65 * fog));
          context.lineWidth = Math.max(1, (focal * 0.13) / (6 - z));
          context.stroke();
        }

        onFrame(now, FALLBACK_TARGET_FRAME_MS, "Canvas2D", width, height);
      }
      animationFrame = requestAnimationFrame(render);
    } catch (error) {
      fail(error);
    }
  };

  animationFrame = requestAnimationFrame(render);
  return () => {
    stopped = true;
    cancelAnimationFrame(animationFrame);
  };
}

export function MeridianField({
  getMotionSample,
  getLiveSignal = null,
  speed,
  theme,
  reducedMotion,
  effect,
  onRenderer,
  onFrame,
  onRuntimeError,
}) {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const valuesRef = useRef({ speed, reducedMotion, effect, palette: theme.palette, getMotionSample, getLiveSignal });
  valuesRef.current = { speed, reducedMotion, effect, palette: theme.palette, getMotionSample, getLiveSignal };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    // Probe before touching the real canvas: asking it for WebGL2 would rule out
    // Canvas2D on the same surface even if the request failed.
    if (!meridianWebglAvailable()) {
      return startCanvasFallback(canvas, valuesRef, onRenderer, onFrame, onRuntimeError);
    }

    let renderer;
    try {
      renderer = createMeridianRenderer(canvas, valuesRef.current.palette);
    } catch (error) {
      onRenderer("Meridian unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
      return undefined;
    }
    if (!renderer) {
      onRenderer("Meridian unavailable");
      onRuntimeError?.(new Error("MERIDIAN WebGL2 renderer is unavailable"));
      return undefined;
    }
    rendererRef.current = renderer;

    let animationFrame = 0;
    let stopped = false;
    let lastFrameAt = performance.now();
    onRenderer(renderer.label);

    const fail = (error) => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(animationFrame);
      onRenderer("Meridian unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
    };

    const render = (now) => {
      if (stopped) return;
      try {
        const elapsed = Math.max(0, Math.min((now - lastFrameAt) / 1000, 0.25));
        lastFrameAt = now;

        const { width, height } = surfaceSize(canvas);
        if (canvas.width !== width || canvas.height !== height) renderer.resize(width, height);

        renderer.render({
          speedKmh: valuesRef.current.speed,
          deltaSeconds: elapsed,
          reducedMotion: valuesRef.current.reducedMotion,
          effect: valuesRef.current.effect,
          motionSample: valuesRef.current.getMotionSample?.(),
          live: valuesRef.current.getLiveSignal?.(),
        });

        onFrame(now, WEBGL_TARGET_FRAME_MS, "WebGL2", width, height);
        animationFrame = requestAnimationFrame(render);
      } catch (error) {
        fail(error);
      }
    };

    const onContextLost = (event) => {
      event.preventDefault();
      fail(new Error("MERIDIAN WebGL2 context lost"));
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    animationFrame = requestAnimationFrame(render);

    return () => {
      stopped = true;
      rendererRef.current = null;
      cancelAnimationFrame(animationFrame);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      renderer.dispose();
    };
    // The renderer owns its own loop and reads live values through valuesRef, so
    // it must not be rebuilt when speed or theme change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onFrame, onRenderer, onRuntimeError]);

  useEffect(() => {
    rendererRef.current?.setPalette(theme.palette);
  }, [theme]);

  return <canvas className="field-canvas" ref={canvasRef} aria-hidden="true" />;
}
