import { ContextualRail, useContextualControls } from "../../contextual-controls.jsx";
import { onConnectionReturn, suspectConnection } from "../../connection-watch.js";
import { createTileFailures, tileInReach } from "../map-tile-failures.js";
import { CONTEXT_RESTORE_GRACE_MS, watchContextLoss } from "../../context-loss.js";
import { AtlasCameraControls } from "./atlas-camera-controls.jsx";
import AtlasPlaces from "./atlas-places.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import "../../vendor-maplibre.css";
import {
  advanceAtlasDemoPosition,
  advanceAtlasFollowCamera,
  ATLAS_DEMO_POSITION,
  appendAtlasTravelPoint,
  ATLAS_MARKER_UPDATE_INTERVAL_MS,
  ATLAS_MANUAL_CAMERA_LIMITS,
  ATLAS_ROAD_LAYER_IDS,
  atlasCardinalDirection,
  atlasContinuousHeading,
  atlasEffectProfile,
  atlasKeyboardShortcutAvailable,
  atlasManualCameraShouldReturn,
  atlasLeadPixels,
  atlasMapPaint,
  atlasMapPixelRatio,
  atlasRoadNameFromFeatures,
  atlasTravelFeature,
  createAtlasStyle,
  easeAtlasValue,
  interpolateAtlasPosition,
  paletteToAtlasCss,
  pinchAtlasZoom,
  speedToAtlasEffectCamera,
  validAtlasPosition,
  wheelAtlasZoom,
} from "./atlas-model.js";
import {
  canvasFramebufferSize,
  SIXTY_FPS_FRAME_INTERVAL_MS,
} from "../../render-telemetry.js";

const ATLAS_LEAD_TIME_CONSTANT_MS = 700;

/** Repaints the loaded map in place. MapLibre skips equal values, so an effect alone touches three opacities. */
function recolourStyle(map, palette, effect = null, mapAppearance = "palette", scheme = "dark") {
  const style = createAtlasStyle(palette, mapAppearance, scheme);
  for (const layer of style.layers) {
    for (const [property, value] of Object.entries(layer.paint)) {
      if (property.endsWith("-color")) map.setPaintProperty(layer.id, property, value);
    }
  }
  map.setLight(style.light);
  const profile = atlasEffectProfile(effect);
  map.setPaintProperty("atlas-water", "fill-opacity", profile.waterOpacity);
  map.setPaintProperty("atlas-roads-underlay", "line-opacity", profile.roadOpacity);
  map.setPaintProperty("atlas-roads", "line-opacity", profile.roadOpacity);
  map.setPaintProperty("sedicivalvole-buildings", "fill-extrusion-opacity", profile.buildingOpacity);
}

/** The vehicle: an arrow while a heading is known, a plain dot while it is not. */
function createVehicleElement() {
  const element = document.createElement("div");
  element.className = "atlas-vehicle";
  element.setAttribute("aria-hidden", "true");
  element.innerHTML = '<i></i><svg viewBox="-20 -20 40 40"><path d="M0-14.5 10.6 11.2Q11.4 13.6 9 12.6L0 8.6-9 12.6Q-11.4 13.6-10.6 11.2Z"/><circle r="7.5"/></svg>';
  return element;
}

/** A centimetre or a twentieth of a degree: less is rounding noise, and must not wake a parked map. */
function vehicleHasMoved(shown, point) {
  return !shown || Math.abs(shown.longitude - point.longitude) > 1e-7 || Math.abs(shown.latitude - point.latitude) > 1e-7
    || Number.isFinite(shown.heading) !== Number.isFinite(point.heading) || Math.abs(shown.heading - point.heading) > 0.05;
}

export default function AtlasField({
  speed,
  theme,
  position,
  positionSamplesRef = null,
  sessionJourneyRef = null,
  reducedMotion,
  effect,
  onRenderer,
  onFrame,
  onRuntimeError,
  keyboardShortcutsEnabled = true,
  demoRequestToken = 0,
  mapAppearance = "palette",
  appearance = "dark",
  onMapAppearanceChange,
  onReadPlace,
}) {
  const contextual = useContextualControls();
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const manualRef = useRef(null);
  const valuesRef = useRef({ speed, theme, position, positionSamplesRef, sessionJourneyRef, reducedMotion, effect, mapAppearance, appearance });
  const [demoPosition, setDemoPosition] = useState(null);
  const panelCollapsed = true;
  const [mapObject, setMapObject] = useState(null);
  const [framing, setFraming] = useState("follow");
  const framingRef = useRef("follow");
  const [northUp, setNorthUp] = useState(false);
  const cameraPreferences = useRef({ northUp: false, zoomOffset: 0, lead: 0 });
  const [displayCamera, setDisplayCamera] = useState(null);
  const [roadName, setRoadName] = useState(null);
  const travelPointsRef = useRef([]);
  valuesRef.current = {
    speed, theme, position, positionSamplesRef, sessionJourneyRef, reducedMotion, effect, mapAppearance, appearance, demoPosition,
  };

  const effectivePosition = useMemo(() => {
    if (validAtlasPosition(position)) return position;
    return demoPosition;
  }, [position, demoPosition]);
  const canStart = Boolean(effectivePosition);
  const demo = !validAtlasPosition(position) && Boolean(effectivePosition);
  useEffect(() => {
    const seededJourney = valuesRef.current.sessionJourneyRef?.current;
    travelPointsRef.current = [...(seededJourney?.travelPoints ?? [])];
  }, [canStart]);

  useEffect(() => {
    if (!demoRequestToken || validAtlasPosition(position)) return;
    setDemoPosition({ ...ATLAS_DEMO_POSITION });
  }, [demoRequestToken, position]);

  useEffect(() => {
    let disposed = false;
    let failed = false;
    let frame = 0;
    let loadTimeout = null;
    let interactionCleanup = () => {};
    let stopContextWatch = null, stopConnectionWatch = null;
    let reloadTimer = null, reloads = 0, reloadFailedResources = () => {};
    const failedTiles = createTileFailures();
    setRoadName(null);
    if (!hostRef.current || !effectivePosition) {
      onRenderer("Atlas · waiting for GPS");
      return undefined;
    }

    (async () => {
      const maplibregl = await import("../../maplibre-runtime.js");
      if (disposed || !hostRef.current) return;
      const camera = speedToAtlasEffectCamera(valuesRef.current.speed, valuesRef.current.effect);
      const map = new maplibregl.Map({
        container: hostRef.current,
        style: createAtlasStyle(valuesRef.current.theme.palette, valuesRef.current.mapAppearance, valuesRef.current.appearance),
        center: [effectivePosition.longitude, effectivePosition.latitude],
        zoom: camera.zoom,
        pitch: camera.pitch,
        minPitch: ATLAS_MANUAL_CAMERA_LIMITS.minimumPitch,
        maxPitch: ATLAS_MANUAL_CAMERA_LIMITS.maximumPitch,
        bearing: Number.isFinite(effectivePosition.heading) ? effectivePosition.heading : 22,
        attributionControl: false,
        canvasContextAttributes: { antialias: false },
        // At 0, pinned MapLibre 6.7 places every symbol on every frame (about 13% of
        // main-thread time while following). 100ms bounds placement to ten per
        // second and keeps label changes close to the former instant swap.
        fadeDuration: 100,
        pixelRatio: atlasMapPixelRatio(window.devicePixelRatio),
        renderWorldCopies: false,
        cancelPendingTileRequestsWhileZooming: true,
      });
      mapRef.current = map;
      setMapObject(map);
      const manual = {
        pointers: new Map(),
        previousPinchDistance: null,
        lastInteractionAt: null,
      };
      manualRef.current = manual;
      let continuousHeading = Number.isFinite(effectivePosition.heading)
        ? effectivePosition.heading
        : 22;
      const fail = (error) => {
        if (disposed || failed) return;
        failed = true;
        cancelAnimationFrame(frame);
        onRenderer("Atlas unavailable");
        onRuntimeError?.(error instanceof Error ? error : new Error(String(error)));
      };
      // MapLibre rebuilds itself when the browser gives the context back; if it never does, the map stays black.
      stopContextWatch = watchContextLoss(map.getCanvas(), () => fail(new Error("Atlas WebGL context lost")),
        { graceMs: CONTEXT_RESTORE_GRACE_MS });
      let mapReady = false;
      loadTimeout = setTimeout(() => fail(new Error("Atlas map loading timed out")), 45000);
      map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-left");
      map.on("load", () => {
        try {
          map.setPaintProperty("sedicivalvole-buildings", "fill-extrusion-height", [
            "*", ["coalesce", ["get", "render_height"], 5], camera.buildingScale,
          ]);
          recolourStyle(
            map,
            valuesRef.current.theme.palette,
            valuesRef.current.effect,
            valuesRef.current.mapAppearance,
            valuesRef.current.appearance,
          );
          mapReady = true;
          clearTimeout(loadTimeout);
          map.dragPan.disable();
          map.dragRotate.disable();
          map.touchZoomRotate.disable();
          map.scrollZoom.disable();
          map.doubleClickZoom.disable();
          onRenderer("WebGL2 · OpenFreeMap");
        } catch (error) {
          fail(error);
        }
      });
      let lastDisplayAt = -Infinity;
      map.on("move", () => {
        const now = performance.now();
        if (now - lastDisplayAt < 200) return;
        lastDisplayAt = now;
        const heading = Math.round(((map.getBearing() % 360) + 360) % 360);
        continuousHeading = atlasContinuousHeading(continuousHeading, heading);
        setDisplayCamera({
          heading,
          pointerHeading: continuousHeading,
          pitch: Math.round(map.getPitch()),
          zoom: Math.round(map.getZoom() * 10) / 10,
        });
      });

      const canvas = map.getCanvas();
      canvas.style.touchAction = "none";
      canvas.style.cursor = "grab";
      const pointerDistance = () => {
        const [first, second] = [...manual.pointers.values()];
        return first && second ? Math.hypot(second.x - first.x, second.y - first.y) : null;
      };
      const beginManual = (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        event.preventDefault();
        try {
          canvas.setPointerCapture?.(event.pointerId);
        } catch {
          // Synthetic QA events and older embedded browsers may not expose an
          // active pointer capture even though their pointer stream is usable.
        }
        manual.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        manual.previousPinchDistance = manual.pointers.size >= 2 ? pointerDistance() : null;
        manual.lastInteractionAt = performance.now();
        framingRef.current = "manual"; setFraming("manual");
        map.stop();
        if (event.pointerType === "mouse") canvas.style.cursor = "grabbing";
      };
      const moveManual = (event) => {
        const previous = manual.pointers.get(event.pointerId);
        if (!previous) return;
        if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
          manual.pointers.delete(event.pointerId);
          manual.previousPinchDistance = null;
          canvas.style.cursor = "grab";
          return;
        }
        event.preventDefault();
        manual.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (manual.pointers.size === 1) {
          map.panBy([previous.x - event.clientX, previous.y - event.clientY], { duration: 0 });
        } else {
          const nextDistance = pointerDistance();
          if (manual.previousPinchDistance && nextDistance) {
            map.jumpTo({ zoom: pinchAtlasZoom(map.getZoom(), manual.previousPinchDistance, nextDistance) });
          }
          manual.previousPinchDistance = nextDistance;
        }
        manual.lastInteractionAt = performance.now();
        framingRef.current = "manual"; setFraming("manual");
      };
      const endManual = (event) => {
        if (!manual.pointers.has(event.pointerId)) return;
        manual.pointers.delete(event.pointerId);
        manual.previousPinchDistance = manual.pointers.size >= 2 ? pointerDistance() : null;
        manual.lastInteractionAt = performance.now();
        framingRef.current = "manual"; setFraming("manual");
        if (event.pointerType === "mouse") canvas.style.cursor = "grab";
      };
      const wheelManual = (event) => {
        if (!mapReady) return;
        event.preventDefault();
        manual.lastInteractionAt = performance.now();
        framingRef.current = "manual"; setFraming("manual");
        map.stop();
        map.jumpTo({ zoom: wheelAtlasZoom(map.getZoom(), event.deltaY, event.deltaMode) });
      };
      canvas.addEventListener("pointerdown", beginManual, { passive: false });
      canvas.addEventListener("pointermove", moveManual, { passive: false });
      canvas.addEventListener("pointerup", endManual);
      canvas.addEventListener("pointercancel", endManual);
      canvas.addEventListener("lostpointercapture", endManual);
      canvas.addEventListener("wheel", wheelManual, { passive: false });
      interactionCleanup = () => {
        canvas.removeEventListener("pointerdown", beginManual);
        canvas.removeEventListener("pointermove", moveManual);
        canvas.removeEventListener("pointerup", endManual);
        canvas.removeEventListener("pointercancel", endManual);
        canvas.removeEventListener("lostpointercapture", endManual);
        canvas.removeEventListener("wheel", wheelManual);
      };
      map.on("error", (event) => {
        // A failed tile or glyph after load leaves a gap, not a dead map: keep the
        // camera, framing and places, and reload sources when the network returns.
        if (mapReady && (event?.tile || event?.sourceId || Number.isFinite(event?.error?.status))) {
          failedTiles.record(event);
          suspectConnection();
          // One provider hiccup must not leave a hole for the rest of the drive.
          if (!reloadTimer && reloads < 5) reloadTimer = setTimeout(retryFailedTiles, 5000 * 2 ** reloads++);
          return;
        }
        const error = event?.error instanceof Error ? event.error : new Error("Atlas map runtime error");
        fail(error);
      });
      map.on("sourcedata", (event) => failedTiles.settle(event));
      map.on("idle", () => {
        failedTiles.keep((tile) => tileInReach(tile, valuesRef.current.position));
        if (!failedTiles.size) reloads = 0;
      });
      const retryFailedTiles = () => {
        clearTimeout(reloadTimer);
        reloadTimer = null;
        if (!failed && mapReady && navigator.onLine !== false) failedTiles.retry(map);
      };
      reloadFailedResources = () => { reloads = 0; retryFailedTiles(); };
      window.addEventListener("online", reloadFailedResources);
      stopConnectionWatch = onConnectionReturn(reloadFailedResources);
      map.on("render", () => {
        if (failed || !mapReady) return;
        try {
          const canvas = map.getCanvas();
          const framebuffer = canvasFramebufferSize(canvas);
          const capturedAt = performance.now();
          // Count every actual MapLibre render; throttling here aliases 30 FPS
          // callbacks into 15 FPS. UI publication is already sampled separately.
          if (!framebuffer) return;
          onFrame(
            capturedAt,
            SIXTY_FPS_FRAME_INTERVAL_MS,
            "WebGL2 · MapLibre",
            framebuffer.width,
            framebuffer.height,
          );
        } catch (error) {
          fail(error);
        }
      });

      const vehicleElement = createVehicleElement();
      const vehicle = new maplibregl.Marker({
        element: vehicleElement, anchor: "center", rotationAlignment: "map", pitchAlignment: "map", subpixelPositioning: true,
      }).setLngLat([effectivePosition.longitude, effectivePosition.latitude]).addTo(map);
      let shownVehicle = null;
      cameraPreferences.current.lead = 0;
      let lastMoveAt = 0;
      let previousFrameAt = 0;
      let lastMarkerAt = 0;
      let headIsStale = true;
      let drawnTravel = null;
      let lastBuildingScale = camera.buildingScale;
      const animate = (now) => {
        if (disposed || failed) return;
        frame = requestAnimationFrame(animate);
        try {
          const current = valuesRef.current;
          const dt = Math.min(64, Math.max(0, now - (previousFrameAt || now)));
          previousFrameAt = now;
          if (!mapReady || document.visibilityState === "hidden") return;
          const interpolatedPosition = validAtlasPosition(current.position)
            ? interpolateAtlasPosition(current.positionSamplesRef?.current, now)
            : null;
          const point = interpolatedPosition
            ?? (validAtlasPosition(current.position) ? current.position : current.demoPosition);
          if (!point) return;
          // The vehicle is a page element moved with each camera frame: no tile work, and a parked map stays still.
          const live = Boolean(interpolatedPosition) || !validAtlasPosition(current.position);
          if (vehicleElement.dataset.live !== String(live)) vehicleElement.dataset.live = String(live);
          if (vehicleHasMoved(shownVehicle, point)) {
            const known = Number.isFinite(point.heading);
            vehicle.setLngLat([point.longitude, point.latitude]);
            if (known) vehicle.setRotation(point.heading);
            vehicleElement.dataset.heading = known ? "known" : "unknown";
            shownVehicle = { longitude: point.longitude, latitude: point.latitude, heading: point.heading };
            headIsStale = true;
          }
          if (headIsStale && now - lastMarkerAt >= ATLAS_MARKER_UPDATE_INTERVAL_MS) {
            lastMarkerAt = now;
            headIsStale = false;
            const last = travelPointsRef.current.at(-1);
            map.getSource("atlasTravelHead")?.setData(atlasTravelFeature(last ? [last, point] : []));
          }
          const nextCamera = speedToAtlasEffectCamera(
            current.reducedMotion ? Math.min(current.speed, 20) : current.speed, current.effect,
          );
          if (now - lastMoveAt >= 1100) {
            lastMoveAt = now;
            if (mapReady) {
              const projected = map.project([point.longitude, point.latitude]);
              const exactFeatures = map.queryRenderedFeatures(projected, {
                layers: ATLAS_ROAD_LAYER_IDS,
              });
              const nearbyRoadFeatures = map.queryRenderedFeatures([
                [projected.x - 28, projected.y - 28],
                [projected.x + 28, projected.y + 28],
              ], { layers: ATLAS_ROAD_LAYER_IDS });
              const roadFeatures = [...exactFeatures, ...nearbyRoadFeatures];
              const preferredLanguages = navigator.languages?.length
                ? navigator.languages
                : [navigator.language];
              const nextRoadName = atlasRoadNameFromFeatures(roadFeatures, preferredLanguages);
              setRoadName((currentRoadName) => currentRoadName === nextRoadName
                ? currentRoadName
                : nextRoadName);
            }
            if (map.getZoom() > 13 && Math.abs(nextCamera.buildingScale - lastBuildingScale) >= 0.035) {
              lastBuildingScale = nextCamera.buildingScale;
              map.setPaintProperty("sedicivalvole-buildings", "fill-extrusion-height", [
                "*", ["coalesce", ["get", "render_height"], 5], nextCamera.buildingScale,
              ]);
            }
            travelPointsRef.current = current.sessionJourneyRef?.current?.travelPoints?.length
              ? current.sessionJourneyRef.current.travelPoints
              : appendAtlasTravelPoint(travelPointsRef.current, point);
            const travel = travelPointsRef.current;
            const end = travel.at(-1);
            if (drawnTravel?.length !== travel.length || drawnTravel.end !== end) {
              drawnTravel = { length: travel.length, end };
              headIsStale = true;
              map.getSource("atlasTravel")?.setData(atlasTravelFeature(travel));
            }
          }
          if (framingRef.current !== "follow") return;
          if (manual.pointers.size > 0
            || (manual.lastInteractionAt != null && !atlasManualCameraShouldReturn(manual.lastInteractionAt, now))) {
            return;
          }
          manual.lastInteractionAt = null;
          // One time-based camera owner: no repeatedly restarted easing curves.
          const center = map.getCenter();
          const cameraStep = advanceAtlasFollowCamera({
            longitude: center.lng, latitude: center.lat, bearing: map.getBearing(),
            pitch: map.getPitch(), zoom: map.getZoom(),
          }, {
            longitude: point.longitude, latitude: point.latitude,
            bearing: cameraPreferences.current.northUp ? 0
              : Number.isFinite(point.heading) ? point.heading : map.getBearing(),
            pitch: nextCamera.pitch, zoom: nextCamera.zoom + cameraPreferences.current.zoomOffset,
          }, dt, current.reducedMotion);
          // Heading up, the vehicle sits lower the faster it goes, so the road ahead gets the room.
          const preferences = cameraPreferences.current;
          const targetLead = atlasLeadPixels(current.reducedMotion ? 0 : current.speed, map.getContainer().clientHeight, preferences.northUp);
          const eased = easeAtlasValue(preferences.lead, targetLead, dt, ATLAS_LEAD_TIME_CONSTANT_MS);
          const lead = Math.abs(eased - targetLead) < 0.2 ? targetLead : eased;
          if (cameraStep || lead !== preferences.lead) {
            preferences.lead = lead;
            map.jumpTo({ ...cameraStep, padding: { top: lead * 2, right: 0, bottom: 0, left: 0 } });
            // Draw this camera frame now instead of queuing a second RAF owner.
            map.redraw();
          }
        } catch (error) {
          fail(error);
        }
      };
      frame = requestAnimationFrame(animate);
    })().catch((error) => {
      if (disposed) return;
      onRenderer("Atlas unavailable");
      onRuntimeError?.(error);
    });

    return () => {
      disposed = true;
      clearTimeout(loadTimeout);
      cancelAnimationFrame(frame);
      interactionCleanup();
      stopContextWatch?.();
      window.removeEventListener("online", reloadFailedResources);
      stopConnectionWatch?.();
      clearTimeout(reloadTimer);
      mapRef.current?.remove();
      mapRef.current = null;
      setMapObject(null);
      travelPointsRef.current = [];
    };
  }, [canStart, onFrame, onRenderer, onRuntimeError]);

  useEffect(() => {
    if (!demo || !demoPosition || !keyboardShortcutsEnabled) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (!atlasKeyboardShortcutAvailable(event, keyboardShortcutsEnabled)) return;
      event.preventDefault();
      const turn = event.key === "ArrowLeft" ? -7 : 7;
      setDemoPosition((current) => current ? {
        ...current,
        heading: ((current.heading ?? 22) + turn + 360) % 360,
      } : current);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [demo, Boolean(demoPosition), keyboardShortcutsEnabled]);

  useEffect(() => {
    if (!demo || !demoPosition) return undefined;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const deltaSeconds = Math.min(0.3, Math.max(0, (now - previous) / 1000));
      previous = now;
      setDemoPosition((current) => advanceAtlasDemoPosition(
        current,
        valuesRef.current.reducedMotion ? Math.min(valuesRef.current.speed, 20) : valuesRef.current.speed,
        current?.heading ?? 22,
        deltaSeconds,
      ));
    }, 200);
    return () => window.clearInterval(timer);
  }, [demo, Boolean(demoPosition)]);

  useEffect(() => {
    if (!mapRef.current) return;
    try {
      recolourStyle(mapRef.current, theme.palette, effect, mapAppearance, appearance);
    } catch {
      // The map's load handler applies the latest ref values if the style is
      // still constructing. Continuous travel-pulse repaints must not make a
      // legitimate later palette change wait for MapLibre's `loaded()` flag.
    }
  }, [appearance, effect, mapAppearance, theme]);

  useEffect(() => {
    const resize = () => mapRef.current?.resize();
    const frame = requestAnimationFrame(resize);
    const settled = window.setTimeout(resize, 360);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settled);
    };
  }, [panelCollapsed]);

  if (!effectivePosition) {
    return (
      <section className="atlas-field is-unlocated" aria-label="Atlas is waiting for location permission">
        <div className="atlas-unlocated-field" aria-hidden="true" />
      </section>
    );
  }

  const adjustZoom = (delta) => {
    const map = mapRef.current;
    if (!map) return;
    if (framingRef.current === "follow") {
      cameraPreferences.current.zoomOffset = Math.max(-4, Math.min(4, cameraPreferences.current.zoomOffset + delta));
    } else map.easeTo({ zoom: Math.max(ATLAS_MANUAL_CAMERA_LIMITS.minimumZoom,
      Math.min(ATLAS_MANUAL_CAMERA_LIMITS.maximumZoom, map.getZoom() + delta)), duration: reducedMotion ? 0 : 250 });
  };
  const heading = displayCamera?.heading ?? Math.round(effectivePosition.heading ?? 0);
  const pointerHeading = displayCamera?.pointerHeading ?? heading;
  const cardinalDirection = atlasCardinalDirection(heading) ?? "—";

  return (
    <section
      className={`atlas-field${panelCollapsed ? " is-panel-collapsed" : ""}`}
      style={{
        "--atlas-accent": paletteToAtlasCss(theme.palette).accent,
        "--atlas-secondary": paletteToAtlasCss(theme.palette).secondary,
        "--atlas-moving": atlasMapPaint(theme.palette, mapAppearance, appearance).moving,
      }}
    >
      <div className="atlas-map" ref={hostRef} />

      <ContextualRail className="atlas-contextual-rail">
      <nav {...contextual} onPointerDown={event => event.stopPropagation()} className="atlas-framing" aria-label="Map framing">{["follow", "area", "trip"].map(mode => <button key={mode} aria-pressed={framing === mode} onClick={() => {
        framingRef.current = mode; setFraming(mode);
        if (manualRef.current) manualRef.current.lastInteractionAt = null;
        const map = mapRef.current; if (!map) return;
        map.stop();
        if (mode === "follow") return;
        // Give the whole view back to the overview without moving what is on screen.
        const { clientWidth, clientHeight } = map.getContainer();
        map.jumpTo({ center: map.unproject([clientWidth / 2, clientHeight / 2]), padding: { top: 0, right: 0, bottom: 0, left: 0 } });
        cameraPreferences.current.lead = 0;
        if (mode === "trip") {
          const points = sessionJourneyRef?.current?.travelPoints ?? travelPointsRef.current;
          if (points.length > 1) {
            const origin = points[0].longitude;
            const longitudes = points.map(p => origin + ((p.longitude - origin + 540) % 360) - 180);
            map.fitBounds([[Math.min(...longitudes), Math.min(...points.map(p => p.latitude))], [Math.max(...longitudes), Math.max(...points.map(p => p.latitude))]], { padding: {top:150,bottom:140,left:50,right:50}, maxZoom:14, duration:reducedMotion ? 0 : 800, pitch:0, bearing:0 });
            return;
          }
        }
        map.easeTo({center:[effectivePosition.longitude,effectivePosition.latitude],zoom:mode === "follow" ? 13.4 : 11.8,pitch:0,bearing:0,duration:reducedMotion ? 0 : 700});
      }}>{mode === "follow" && framing === "manual" ? "Follow" : mode[0].toUpperCase()+mode.slice(1)}</button>)}</nav>
      <AtlasCameraControls
        northUp={northUp} mapAppearance={mapAppearance} onZoom={adjustZoom}
        onMapAppearanceChange={value => onMapAppearanceChange?.(value)}
        onReset={() => {
          cameraPreferences.current.zoomOffset = 0;
          if (manualRef.current) manualRef.current.lastInteractionAt = null;
          framingRef.current = "follow"; setFraming("follow");
          mapRef.current?.stop();
        }}
        onNorthUpChange={next => {
          cameraPreferences.current.northUp = next; setNorthUp(next);
          if (framingRef.current !== "follow") mapRef.current?.easeTo({ bearing: next ? 0 : effectivePosition.heading ?? 0, duration: reducedMotion ? 0 : 300 });
        }}
      />
      </ContextualRail>
      <AtlasPlaces demo={demo} map={mapObject} position={effectivePosition} onReadMore={onReadPlace} />
      <div
        className={`atlas-navigation-plaque${roadName ? "" : " is-roadless"}`}
        aria-label={`Heading ${cardinalDirection}, ${heading} degrees${roadName ? `, ${roadName}` : ""}`}
        data-pitch={displayCamera?.pitch ?? ""}
        data-zoom={displayCamera?.zoom ?? ""}
      >
        <span
          className="atlas-navigation-pointer"
          style={{ "--atlas-pointer-heading": `${pointerHeading}deg` }}
          aria-hidden="true"
        />
        <strong className="atlas-cardinal-direction">{cardinalDirection}</strong>
        <span className="atlas-heading-degrees">{String(heading).padStart(3, "0")}°</span>
        {roadName ? <span className="atlas-road-name">{roadName}</span> : null}
      </div>
      {demo ? <div className="atlas-demo-hint">DEMO LOCATION · NOT A RECORDED JOURNEY</div> : null}


    </section>
  );
}
