// DRIVEY 05 — narrow controls for the original Rezmason Drivey runtime.
//
// Geometry, levels, cameras, car simulation, materials, post-processing and
// rendering remain owned by the byte-identical upstream files under
// public/third-party/drivey. This module only clamps Sedici Valvole inputs and
// maps them onto controls the original runtime already exposes.

import { ROAD_SPEED_CEILING_KMH } from "../../signal-model.js";
import {
  audioMacroAmount,
  createResponseDefinition,
  mapResponseValue,
} from "../../response-mapping.js";

export const DRIVEY_UPSTREAM_COMMIT = "5104cdade2a3158786b05b9b0680a50e942830cf";
export const DRIVEY_UPSTREAM_ENTRY = "third-party/drivey/sedicivalvole.html";

export function driveyRuntimeUrl(origin, buildStamp) {
  const url = new URL(`/${DRIVEY_UPSTREAM_ENTRY}`, origin);
  const identity = String(buildStamp || "dev").trim() || "dev";
  url.searchParams.set("build", identity);
  return url.href;
}

/**
 * The one address of our own page for one release. A proxy may keep a page under its bare address long after a new one
 * is published, so the frame, its preparation and the session cache all ask for it with the release in the address.
 */
export function driveyReleaseUrl(runtimeUrl, build, commit) {
  const url = new URL(runtimeUrl);
  url.searchParams.set("cache-build", `${build}.${commit}`);
  return url.href;
}
export const DRIVEY_LOAD_TIMEOUT_MS = 15000;

export const DRIVEY_FORWARD_CAMERA = "hood";

export const DRIVEY_RENDER_MODES = Object.freeze({
  normal: Object.freeze({ id: "normal", label: "NORMAL" }),
  wireframe: Object.freeze({ id: "wireframe", label: "WIRE" }),
});

export const DEFAULT_DRIVEY_SETTINGS = Object.freeze({
  renderMode: "normal",
});
export const DRIVEY_OPPOSING_TRAFFIC_COUNT = 16;
// The bundled Industrial Zone uses Drivey's default `50 / 3` world-units per
// second cruise value. Drivey's Car physics applies 10 units of drive force
// and 0.1 linear drag, so its steady velocity is the square root of the cruise
// input rather than the input itself. The quadratic road curve below is the
// same compensation used by VERTIGO: after Drivey's native physics, the car's
// world velocity once again matches the measured GPS speed.
export const DRIVEY_NOMINAL_LEVEL_SPEED_MPS = 50 / 3;
const DRIVEY_DRIVE_FORCE = 10;
const DRIVEY_LINEAR_DRAG = 0.1;
const DRIVEY_NPC_IDLE_SPEED_MPS = 0.0001;
export const DRIVEY_ROAD_RESPONSE = createResponseDefinition({
  input: [0, ROAD_SPEED_CEILING_KMH],
  output: [0, 1],
  exponent: 2,
  attackSeconds: 0.32,
  releaseSeconds: 0.24,
  risePerSecond: 2.5,
  fallPerSecond: 3.5,
});

const DRIVEY_RENDER_MODE_SEQUENCE = Object.freeze(Object.keys(DRIVEY_RENDER_MODES));

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

export function driveyCruiseMultiplierForSpeed(
  targetSpeedMps,
  levelSpeedMps = DRIVEY_NOMINAL_LEVEL_SPEED_MPS,
) {
  const speed = Math.max(0, Number(targetSpeedMps) || 0);
  const levelSpeed = Number(levelSpeedMps);
  if (!(levelSpeed > 0)) return 0;
  return (speed * speed * DRIVEY_LINEAR_DRAG) / (DRIVEY_DRIVE_FORCE * levelSpeed);
}

function setCarSpeed(car, targetSpeedMps, settlePrevious) {
  if (!car?.vel?.copy) return false;
  const speed = Math.max(0, Number(targetSpeedMps) || 0);
  const currentDirection = car.vel.length?.() > 0
    ? car.vel.clone?.().normalize?.()
    : car.dir?.();
  if (!currentDirection?.multiplyScalar) return false;
  car.vel.copy(currentDirection.multiplyScalar(speed));
  if (settlePrevious) car.lastVel?.copy?.(car.vel);
  return true;
}

/** Align the original Drivey vehicles with the smoothed GPS-derived velocity. */
export function synchronizeDriveyRoadSpeed(drivey, targetSpeedMps, settlePrevious = false) {
  const player = setCarSpeed(drivey?.myCar, targetSpeedMps, settlePrevious);
  const trafficSpeed = Math.max(
    DRIVEY_NPC_IDLE_SPEED_MPS,
    Math.max(0, Number(targetSpeedMps) || 0),
  );
  for (const car of drivey?.otherCars ?? []) {
    setCarSpeed(car, trafficSpeed, settlePrevious);
  }
  return player;
}

/** The hardest acceleration the body shows, in m/s2. Beyond it a GPS correction would throw the bonnet about. */
const DRIVEY_BODY_ACCELERATION = 12;

/**
 * Let the car's own suspension feel a change of speed. Upstream keeps last frame's velocity as the same object as this
 * frame's, so a speed set from outside never pitched the body: braking did not dip the bonnet. Returns the speed the
 * body should believe it had a moment ago.
 */
export function driveyBodySpeed(previousMps, nextMps, seconds) {
  const step = DRIVEY_BODY_ACCELERATION * Math.max(0, Number(seconds) || 0);
  return clamp(previousMps, Math.max(0, nextMps - step), nextMps + step);
}

export function feelDriveySpeedChange(drivey, targetSpeedMps) {
  const car = drivey?.myCar;
  if (!car?.vel?.clone) return false;
  const speed = car.vel.length();
  if (!(speed > 0)) return false;
  car.lastVel = car.vel.clone().multiplyScalar(driveyBodySpeed(speed, targetSpeedMps, drivey.lastDelta) / speed);
  return true;
}

/**
 * The upstream steering compares all 10,000 points of the road for every car in every frame. This gives the same
 * index, the first of equals included, after comparing a few dozen: stretches of road whose circle lies farther away
 * than the best point so far cannot hold a nearer one.
 */
export function accelerateNearestPoint(approximation, stretch = 50) {
  const points = approximation?.points, resolution = approximation?.resolution;
  if (!Array.isArray(points) || !(points.length > stretch) || !(resolution > 0)) return false;
  const circles = [];
  for (let start = 0; start < points.length; start += stretch) {
    const end = Math.min(points.length, start + stretch);
    let x = 0, y = 0, radius = 0;
    for (let i = start; i < end; i += 1) { x += points[i].x; y += points[i].y; }
    x /= end - start; y /= end - start;
    for (let i = start; i < end; i += 1) radius = Math.max(radius, Math.hypot(points[i].x - x, points[i].y - y));
    circles.push({ start, end, x, y, radius });
  }
  approximation.getNearest = (to) => {
    let best = Infinity, index = 0, first = circles[0], closest = Infinity;
    for (const circle of circles) {
      circle.reach = Math.hypot(to.x - circle.x, to.y - circle.y) - circle.radius;
      if (circle.reach < closest) { closest = circle.reach; first = circle; }
    }
    const scan = ({ start, end }) => {
      for (let i = start; i < end; i += 1) {
        const dx = points[i].x - to.x, dy = points[i].y - to.y, distance = dx * dx + dy * dy;
        if (distance < best || (distance === best && i < index)) { best = distance; index = i; }
      }
    };
    scan(first);
    for (const circle of circles) {
      if (circle !== first && circle.reach <= Math.sqrt(best) + 1e-6) scan(circle);
    }
    return index / resolution;
  };
  return true;
}

/** How far the shining parts of the picture rise with the music, and sink between two beats. Silence is zero. */
export function driveyPulse({ presence = 0, beat = 0, bass = 0 } = {}) {
  if (!(presence > 0)) return 0;
  return clamp(presence * (Math.max(beat, bass * 0.6) * 0.42 - 0.16), -0.16, 0.26);
}

export function normalizeDriveySettings(value) {
  const renderMode = Object.hasOwn(DRIVEY_RENDER_MODES, value?.renderMode)
    ? value.renderMode
    : DEFAULT_DRIVEY_SETTINGS.renderMode;
  // Discard retired camera and traffic preferences from older saved sessions.
  return { renderMode };
}

function nextSequenceValue(sequence, current, fallback) {
  const index = sequence.indexOf(current);
  if (index < 0) return fallback;
  return sequence[(index + 1) % sequence.length];
}

export function nextDriveyRenderModeId(renderMode) {
  return nextSequenceValue(
    DRIVEY_RENDER_MODE_SEQUENCE,
    renderMode,
    DEFAULT_DRIVEY_SETTINGS.renderMode,
  );
}

export function createDriveyLoadDeadline({
  schedule,
  cancel,
  onTimeout,
  timeoutMs = DRIVEY_LOAD_TIMEOUT_MS,
}) {
  let active = true;
  let timer = schedule(() => {
    if (!active) return;
    active = false;
    timer = null;
    onTimeout();
  }, timeoutMs);

  const clear = () => {
    if (!active) return false;
    active = false;
    if (timer !== null) cancel(timer);
    timer = null;
    return true;
  };

  return { clear };
}

export function driveyMotionProfile({
  speedKmh = 0,
  roadResponse = null,
  audioLevel = 0,
  effect = null,
  macroSnapshot = null,
  reducedMotion = false,
} = {}) {
  const speed = clamp(Number(speedKmh) || 0, 0, ROAD_SPEED_CEILING_KMH);
  const normalizedSpeed = speed / ROAD_SPEED_CEILING_KMH;
  const mappedRoadResponse = Number.isFinite(roadResponse)
    ? clamp(roadResponse, 0, 1)
    : mapResponseValue(DRIVEY_ROAD_RESPONSE, speed);
  const musicLevel = clamp(Number(audioLevel) || 0, 0, 1);
  const underwater = macroSnapshot != null
    ? audioMacroAmount(macroSnapshot, "underwater")
    : effect === "UNDERWATER" ? 1 : 0;
  const effectSpeedScale = 1 - underwater * 0.28;
  const targetSpeedMps = reducedMotion
    ? 0
    : Math.sqrt(mappedRoadResponse) * (ROAD_SPEED_CEILING_KMH / 3.6) * effectSpeedScale;
  const cruiseSpeed = driveyCruiseMultiplierForSpeed(targetSpeedMps);

  return Object.freeze({
    normalizedSpeed,
    roadResponse: mappedRoadResponse,
    targetSpeedMps,
    cruiseSpeed,
    npcSpeedScale: cruiseSpeed,
    fov: clamp(88 + normalizedSpeed ** 1.5 * 14 - underwater * 8, 78, 112),
    colourEnergy: reducedMotion ? 0 : musicLevel * 0.68,
    lightGain: clamp(1 - underwater * 0.22, 0.7, 1.34),
    macros: Object.freeze({ underwater }),
    effect,
    reducedMotion,
  });
}

export function createDriveyAutomaticInput(InputClass) {
  if (typeof InputClass !== "function") {
    throw new TypeError("Drivey Input constructor is unavailable");
  }
  const input = new InputClass();
  input.slow = false;
  input.fast = false;
  input.gasPedal = 0;
  input.brakePedal = 0;
  input.handbrake = 0;
  input.steer = 0;
  input.minCruiseSpeed = 0;
  input.manualSteerSensitivity = 0;
  input.autoSteerSensitivity = 1;
  input.cruiseSpeedMultiplier = 1;
  input.laneShift = 0;
  return input;
}

export function stabilizeDriveyRoadFollower(car) {
  if (!car) return;
  car.weaving = 0;
}

function canPlaceDriveyCar(car) {
  return typeof car?.place === "function";
}

export function driveyOpposingTrafficPlan(drivey) {
  const playerDirection = Number(drivey?.myCar?.roadDir);
  const level = drivey?.level;
  const reliable = Number.isFinite(playerDirection)
    && Math.abs(playerDirection) === 1
    && Number.isFinite(drivey?.drivingSide)
    && Math.abs(drivey.drivingSide) === 1
    && Number.isFinite(level?.laneWidth)
    && level.laneWidth > 0
    && Number.isFinite(level?.numLanes)
    && level.numLanes > 0
    && typeof level?.mainRoad?.getPoint === "function"
    && typeof level?.mainRoad?.getNormal === "function"
    && drivey?.autoSteerApproximation != null
    && typeof drivey?.setNumOtherCars === "function";
  return Object.freeze({
    mode: reliable ? "opposing" : "none",
    count: reliable ? DRIVEY_OPPOSING_TRAFFIC_COUNT : 0,
    roadDirection: reliable ? -playerDirection : null,
  });
}

export function configureDriveyOpposingTraffic(drivey, random = Math.random) {
  const plan = driveyOpposingTrafficPlan(drivey);
  if (plan.mode === "none") {
    drivey?.setNumOtherCars?.(0);
    return plan;
  }
  try {
    drivey.setNumOtherCars(plan.count);
    const cars = drivey.otherCars?.slice(0, plan.count) ?? [];
    if (cars.length !== plan.count || cars.some((car) => !canPlaceDriveyCar(car))) {
      throw new Error("Drivey opposing traffic cars are unavailable");
    }
    cars.forEach((car) => {
      car.place(
        drivey.level.mainRoad,
        drivey.autoSteerApproximation,
        clamp(Number(random()) || 0, 0, 1),
        drivey.level.laneWidth,
        drivey.level.numLanes,
        drivey.drivingSide,
        plan.roadDirection,
        drivey.level.cruiseSpeed,
      );
      car.weaving = 0;
    });
    if (cars.some((car) => car.roadDir !== plan.roadDirection)) {
      throw new Error("Drivey opposing traffic direction is unverified");
    }
    return plan;
  } catch {
    drivey.setNumOtherCars(0);
    return Object.freeze({ mode: "none", count: 0, roadDirection: null });
  }
}

function zeroVector(vector) {
  vector?.set?.(0, 0);
}

/** Keep the player exactly stopped on its current lane centre without vendor edits. */
export function holdDriveyPlayerAtRest(drivey) {
  const car = drivey?.myCar;
  if (!car) return false;
  const road = car.road;
  const approximation = car.approximation;
  const direction = Number(car.roadDir);
  const laneOffset = Number(car.laneOffset);
  const drivingSide = Number(drivey?.drivingSide);
  if (
    typeof approximation?.getNearest !== "function"
    || typeof road?.getPoint !== "function"
    || typeof road?.getNormal !== "function"
    || typeof road?.getTangent !== "function"
    || !Number.isFinite(direction)
    || !Number.isFinite(laneOffset)
    || !Number.isFinite(drivingSide)
  ) return false;

  const along = approximation.getNearest(car.pos);
  const centre = road.getPoint(along);
  const normal = road.getNormal(along);
  const tangent = road.getTangent(along);
  if (!centre?.add || !normal?.multiplyScalar || !tangent?.multiplyScalar) return false;
  centre.add(normal.multiplyScalar(laneOffset * direction * drivingSide));
  tangent.multiplyScalar(direction);
  car.pos?.copy?.(centre);
  car.lastPos?.copy?.(centre);
  zeroVector(car.vel);
  zeroVector(car.lastVel);
  car.angle = Math.atan2(Number(tangent.y) || 0, Number(tangent.x) || 0);
  car.weaving = 0;
  car.roadPos = 0;
  car.steer = 0;
  car.steerPos = 0;
  car.steerTo = 0;
  car.steerV = 0;
  car.accelerate = 0;
  car.handbrake = 0;
  car.sliding = false;
  car.spin = 0;
  car.tilt = 0;
  car.pitch = 0;
  car.tiltV = 0;
  car.pitchV = 0;
  drivey.updateCarExterior?.(car, drivey.myCarExterior);
  return true;
}

/** How far from the lane centre a stopping car may still glide home; farther is a new place, and it goes at once. */
const DRIVEY_GLIDE_LIMIT = 2;

/**
 * The hold above is exact, and used alone it moves the car sideways and lifts its nose in one frame. This brings the
 * same car to the same place over about half a second. `rest` is null on the first frame of a stop; pass back what
 * this returned on the next.
 */
export function settleDriveyPlayer(drivey, rest, nowMs) {
  const car = drivey?.myCar;
  if (!car) return null;
  const arriving = rest ? null : { x: car.pos?.x, y: car.pos?.y, angle: car.angle, pitch: car.pitch, tilt: car.tilt };
  if (rest) car.pos?.set?.(rest.x, rest.y);
  if (!holdDriveyPlayerAtRest(drivey)) return null;
  if (arriving) {
    const dx = arriving.x - car.pos.x, dy = arriving.y - car.pos.y, turn = arriving.angle - car.angle;
    const near = Math.hypot(dx, dy) < DRIVEY_GLIDE_LIMIT;
    rest = {
      since: nowMs, x: car.pos.x, y: car.pos.y, dx: near ? dx : 0, dy: near ? dy : 0,
      turn: near ? Math.atan2(Math.sin(turn), Math.cos(turn)) || 0 : 0, pitch: arriving.pitch || 0, tilt: arriving.tilt || 0,
    };
  }
  const time = Math.max(0, nowMs - rest.since) / 1000 * 9, left = (1 + time) * Math.exp(-time);
  if (left < 0.001) return rest;
  car.pos.set(rest.x + rest.dx * left, rest.y + rest.dy * left);
  car.angle += rest.turn * left;
  car.pitch = rest.pitch * left;
  car.tilt = rest.tilt * left;
  drivey.updateCarExterior?.(car, drivey.myCarExterior);
  return rest;
}

function mixRgb(from, to, amount) {
  return from.map((value, index) => value + (to[index] - value) * amount);
}

function gainRgb(color, gain) {
  return color.map((value) => clamp(value * gain, 0, 1));
}

export function themeToDriveyPalette(theme, profile) {
  const { base, mid, light, accent, secondary } = theme.palette;
  const underwater = clamp(Number(profile.macros?.underwater) || 0, 0, 1);
  let dark = mixRgb(base, mid, 0.06);
  const full = [...accent];
  const partner = [...secondary];
  const colourLift = clamp(profile.colourEnergy * 0.12, 0, 0.12);
  let bright = mixRgb(
    light,
    secondary,
    0.04 + colourLift,
  );

  dark = mixRgb(dark, mixRgb(base, secondary, 0.12), underwater);
  bright = mixRgb(bright, secondary, underwater * 0.22);
  bright = gainRgb(bright, profile.lightGain);
  return Object.freeze({
    background: gainRgb(dark, 0.9 - underwater * 0.16),
    dark,
    full,
    secondary: partner,
    light: bright,
  });
}
