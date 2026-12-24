// BASALT 12 — React host for the stone field.
//
// Owns the canvas, the animation loop, resolution, context-loss reporting and
// the Canvas2D path. Every height, ring and colour comes from basalt-model.js.

import { useEffect, useRef } from "react";
import { advanceCurveSpring, visualCurveTarget } from "../../motion/aperture-curve.js";
import {
  advanceBasaltResponse, advanceBasaltRings, BASALT_EYE, BASALT_ROW, BASALT_STRIDE, basaltBend, basaltColours, basaltFog,
  basaltProfile, basaltRise, basaltView, createBasaltField, createBasaltRings,
} from "./basalt-model.js";
import { basaltWebglAvailable, createBasaltRenderer } from "./basalt-renderer.js";

const MAX_PIXEL_RATIO = 1.25;
const WEBGL_TARGET_FRAME_MS = 1000 / 60;
const FALLBACK_TARGET_FRAME_MS = 1000 / 30;
const FALLBACK_FAR = 24;

function surfaceSize(canvas) {
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  return {
    width: Math.max(1, Math.floor(canvas.clientWidth * ratio)),
    height: Math.max(1, Math.floor(canvas.clientHeight * ratio)),
  };
}

const css = (color) => `rgb(${color.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255)).join(",")})`;
const blend = (from, to, amount) => from.map((value, index) => value + (to[index] - value) * amount);

/** The same ground with flat polygons, far rows first and fewer of them. */
export function drawBasaltFallback(context, { field, view, colours, curve, width, height, water }) {
  const px = (x, d) => width * 0.5 * (1 + (x * view.focal) / view.aspect / d);
  const py = (y, d) => height * 0.5 * (1 - view.horizon - ((y - BASALT_EYE) * view.focal) / d);
  const shape = (color, points) => {
    context.fillStyle = css(color);
    context.beginPath();
    points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.fill();
  };
  context.fillStyle = css(colours.sky);
  context.fillRect(0, 0, width, height);
  if (water > 0.02) {
    context.fillStyle = css(colours.water);
    context.fillRect(0, py(field.waterLevel + basaltRise(FALLBACK_FAR), FALLBACK_FAR), width, height);
  }
  const { instances } = field;
  for (let index = field.count - 1; index >= 0; index -= 1) {
    const at = index * BASALT_STRIDE;
    const row = instances[at + 1], h = instances[at + 2], ember = instances[at + 3];
    const d = row * BASALT_ROW - field.offset;
    const place = basaltBend(instances[at] + ((field.baseRow + row) & 1) * 0.5, d, curve);
    const { x } = place, r = 1 / Math.sqrt(3), z = Math.max(1, place.d);
    const fog = Math.max(basaltFog(d), Math.min(1, Math.max(0, (d - 12) / 11)));
    const reach = 1 / (1 + (x + 9) ** 2 * 0.011);
    const lit = Math.min(1, Math.max(0, (h - instances[at + 4] + 0.25) / 0.75)) * reach;
    const foot = Math.max(Math.min(h, instances[at + 7], instances[at + 8]), field.waterLevel + basaltRise(d));
    const front = Math.max(0.6, z - r), near = Math.max(0.6, z - r / 2), back = z + r / 2;
    const stone = blend(colours.stone, colours.sky, fog);
    const wall = blend(stone, colours.ember, ember * 0.42 * (1 - fog));
    if (h - foot > 0.02) {
      shape(blend(wall, colours.key, lit * 0.16 * (1 - fog)), [[px(x - 0.5, near), py(h, near)], [px(x, front), py(h, front)], [px(x, front), py(foot, front)], [px(x - 0.5, near), py(foot, near)]]);
      shape(blend(wall, colours.sky, 0.45), [[px(x, front), py(h, front)], [px(x + 0.5, near), py(h, near)], [px(x + 0.5, near), py(foot, near)], [px(x, front), py(foot, front)]]);
    }
    shape(blend(stone, colours.key, (0.03 + 0.26 * lit) * (1 - fog)), [[px(x - 0.5, near), py(h, near)], [px(x, front), py(h, front)], [px(x + 0.5, near), py(h, near)], [px(x + 0.5, back), py(h, back)], [px(x, z + r), py(h, z + r)], [px(x - 0.5, back), py(h, back)]]);
    context.strokeStyle = css(blend(colours.sky, colours.ember, ember * (1 - fog) * 0.8));
    context.lineWidth = 1;
    context.stroke();
  }
}

function startCanvasFallback(canvas, valuesRef, onRenderer, onFrame, onRuntimeError) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    onRenderer("Basalt unavailable");
    onRuntimeError?.(new Error("BASALT Canvas2D context is unavailable"));
    return undefined;
  }
  const field = createBasaltField({ far: FALLBACK_FAR });
  let animationFrame = 0, stopped = false, lastFrameAt = performance.now();
  let response = null, rings = createBasaltRings(), spring = { value: 0, velocity: 0 };
  onRenderer("Canvas2D · Basalt");

  const fail = (error) => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(animationFrame);
    onRenderer("Basalt unavailable");
    onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
  };
  const render = (now) => {
    if (stopped) return;
    try {
      const elapsed = Math.max(0, Math.min((now - lastFrameAt) / 1000, 0.25));
      if (elapsed >= 1 / 32) {
        lastFrameAt = now;
        const { speed, reducedMotion, palette, daylight, effect, getMotionSample, getLiveSignal } = valuesRef.current;
        const live = getLiveSignal?.() ?? null;
        spring = advanceCurveSpring(spring, visualCurveTarget(getMotionSample?.(), speed, reducedMotion), elapsed);
        response = advanceBasaltResponse(response, { speedKmh: speed, live, effect, reducedMotion }, elapsed);
        const profile = basaltProfile(response.speedKmh, reducedMotion);
        rings = advanceBasaltRings(rings, live, elapsed, { travelRate: profile.travelRate, reducedMotion });
        const { width, height } = surfaceSize(canvas);
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        const view = basaltView({ profile, width, height, water: response.water });
        field.update({ response, rings: rings.rings, curve: spring.value, profile, ...view });
        drawBasaltFallback(context, { field, view, colours: basaltColours(palette, daylight), curve: spring.value, width, height, water: response.water });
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

export function BasaltField({
  getMotionSample, getLiveSignal = null, speed, theme, appearance = "dark", reducedMotion, effect,
  onRenderer, onFrame, onRuntimeError,
}) {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const daylight = appearance === "light" ? 1 : 0;
  const valuesRef = useRef(null);
  valuesRef.current = { speed, reducedMotion, effect, palette: theme.palette, daylight, getMotionSample, getLiveSignal };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (!basaltWebglAvailable()) return startCanvasFallback(canvas, valuesRef, onRenderer, onFrame, onRuntimeError);

    let renderer;
    try {
      renderer = createBasaltRenderer(canvas, valuesRef.current);
      if (!renderer) throw new Error("BASALT WebGL2 renderer is unavailable");
    } catch (error) {
      onRenderer("Basalt unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
      return undefined;
    }
    rendererRef.current = renderer;
    let animationFrame = 0, stopped = false, lastFrameAt = performance.now();
    onRenderer(renderer.label);

    const fail = (error) => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(animationFrame);
      onRenderer("Basalt unavailable");
      onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
    };
    const render = (now) => {
      if (stopped) return;
      try {
        const elapsed = Math.max(0, Math.min((now - lastFrameAt) / 1000, 0.25));
        lastFrameAt = now;
        const { width, height } = surfaceSize(canvas);
        if (canvas.width !== width || canvas.height !== height) renderer.resize(width, height);
        const values = valuesRef.current;
        renderer.render({
          speedKmh: values.speed,
          deltaSeconds: elapsed,
          reducedMotion: values.reducedMotion,
          effect: values.effect,
          motionSample: values.getMotionSample?.(),
          live: values.getLiveSignal?.(),
        });
        onFrame(now, WEBGL_TARGET_FRAME_MS, "WebGL2", width, height);
        animationFrame = requestAnimationFrame(render);
      } catch (error) {
        fail(error);
      }
    };
    const onContextLost = (event) => {
      event.preventDefault();
      fail(new Error("BASALT WebGL2 context lost"));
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
    // The loop reads live values through valuesRef: speed or palette never rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onFrame, onRenderer, onRuntimeError]);

  useEffect(() => { rendererRef.current?.setPalette(theme.palette, daylight); }, [theme, daylight]);

  return <canvas className="field-canvas" ref={canvasRef} aria-hidden="true" />;
}
