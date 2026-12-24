// Foley for the combustion synthesizer: short recorded-like grains, played by
// the crank. December 24, 2026.
//
// Two blind listenings said the same thing about the pure synthesizer: every
// firing has the same edge, nothing irregular lives above 1 kHz, and the
// afterfire is a click. The grains give each event its matter; the synthesizer
// keeps the pitch, the load and the gears. Nothing here is a loop: a grain only
// sounds because a cylinder fired, so there is no bed of hiss.
//
// The bank is one small file (scripts/engine-foley/build-bank.py). Without it
// the synthesizer plays exactly as before.

const MAGIC = 0x31465653; // "SVF1"
export const FOLEY_KINDS = Object.freeze(["tick", "rip", "pop", "bang", "shift", "start"]);

/** Reads a bank: header length, JSON header, 16-bit mono PCM. */
export function parseFoleyBank(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error("Not an Engine foley bank");
  const headerBytes = view.getUint32(4, true);
  if (headerBytes > buffer.byteLength - 8) throw new Error("Engine foley bank is cut short");
  // AudioWorklet scopes have no TextDecoder; the header is plain ASCII.
  let text = "";
  const bytes = new Uint8Array(buffer, 8, headerBytes);
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  const header = JSON.parse(text);
  const at = 8 + headerBytes + ((8 + headerBytes) % 2);
  const pcm = new Int16Array(buffer, at);
  const kinds = {};
  for (const kind of FOLEY_KINDS) kinds[kind] = [];
  for (const shot of header.shots) {
    if (!kinds[shot.kind]) throw new Error(`Unknown foley kind: ${shot.kind}`);
    if (!(shot.at >= 0) || !(shot.length > 0) || shot.at + shot.length > pcm.length) throw new Error("Foley shot outside its bank");
    kinds[shot.kind].push({ name: shot.name, set: shot.set ?? null, data: pcm.subarray(shot.at, shot.at + shot.length), scale: 1 / 32768, meta: shot });
  }
  return { rate: header.rate, version: header.version, kinds };
}

/** One playing grain. Restarting it never clicks: the cut tail decays in 1 ms. */
class Grain {
  constructor(rate) { this.shot = null; this.at = 0; this.step = 1; this.gain = 0; this.last = 0; this.rest = 0; this.fall = Math.exp(-1 / (rate * 0.001)); }
  start(shot, step, gain) { this.rest += this.last; this.shot = shot; this.at = 0; this.step = step; this.gain = gain * shot.scale; }
  stop() { this.rest += this.last; this.last = 0; this.shot = null; }
  next() {
    this.rest *= this.fall;
    const shot = this.shot;
    if (!shot) return this.rest;
    const i = this.at | 0, data = shot.data;
    if (i + 1 >= data.length) { this.shot = null; this.last = 0; return this.rest; }
    const f = this.at - i;
    this.last = (data[i] + (data[i + 1] - data[i]) * f) * this.gain;
    this.at += this.step;
    return this.last + this.rest;
  }
}

/**
 * The player. `random` is its own stream, so the synthesizer's cycle-to-cycle
 * draws are the same with and without a bank.
 */
export class Foley {
  constructor(rate, bank, count, random, options = {}) {
    this.random = random; this.count = count;
    this.ratio = bank.rate / rate;
    const pick = kind => {
      const all = bank.kinds[kind], own = all.filter(shot => shot.set === options.set);
      return own.length ? own : all.filter(shot => shot.set == null || shot.set === "v8");
    };
    this.ticks = pick("tick"); this.rips = pick("rip");
    this.pops = bank.kinds.pop; this.bangs = bank.kinds.bang; this.shifts = bank.kinds.shift;
    this.tickLevel = options.tick ?? 0.035; this.ripLevel = options.rip ?? 0.8; this.popLevel = options.pop ?? 1;
    this.pitch = options.pitch ?? 1;
    // The torn edges add level under load; the trim gives it back, so the car is
    // richer and not simply louder.
    // It eases in: a bank can arrive while the engine is pulling.
    this.trimTarget = 10 ** ((options.trimDb ?? 0) / 20) - 1; this.trim = 0;
    this.trimEase = 1 - Math.exp(-1 / (0.03 * rate));
    // Many cylinders at high revs overlap their grains: keep the sum steady.
    this.density = revs => Math.sqrt(8 / (count * (0.35 + 1.9 * revs)));
    const grains = n => Array.from({ length: n }, () => new Grain(rate));
    this.tickGrains = grains(count); this.ripGrains = grains(count); this.shots = grains(4);
    this.nextShot = 0; this.lastPop = -1; this.lastBang = -1; this.lastShift = -1;
    // Each cylinder keeps its own grain for a while: what repeats every cycle is
    // a note of the engine, what is drawn anew every firing is only noise.
    this.tickOf = Uint16Array.from({ length: count }, () => Math.floor(random.next() * Math.max(1, this.ticks.length)));
    this.ripOf = Uint16Array.from({ length: count }, () => Math.floor(random.next() * Math.max(1, this.rips.length)));
    this.tickTrim = Float64Array.from({ length: count }, () => Math.exp(0.5 * random.gauss()));
    this.ripTrim = Float64Array.from({ length: count }, () => Math.exp(0.22 * random.gauss()));
    this.mechanical = 0; this.pipe = 0; this.air = 0;
  }

  /** Cylinder i opens its exhaust: `strength` of the burn, throttle, revs 0..1. */
  fire(i, strength, throttle, revs) {
    const { random } = this;
    if (this.rips.length) {
      if (random.next() < 0.03) this.ripOf[i] = Math.floor(random.next() * this.rips.length);
      const level = this.ripLevel * strength * Math.sqrt(strength) * (0.25 + 0.75 * throttle) * this.density(revs) * this.ripTrim[i] * Math.exp(0.16 * random.gauss());
      this.ripGrains[i].start(this.rips[this.ripOf[i]], this.ratio * this.pitch * (0.92 + 0.3 * revs) * (1 + 0.015 * random.gauss()), level);
    }
  }

  /** Cylinder i closes a valve: the metal answers now and then, never evenly. */
  valve(i, throttle, revs) {
    const { random } = this;
    if (!this.ticks.length) return;
    if (random.next() < 0.05) this.tickOf[i] = Math.floor(random.next() * this.ticks.length);
    // Weak beats pass almost silent, strong ones rattle: a long-tailed draw.
    const beat = Math.exp(0.75 * random.gauss() - 0.28);
    const level = this.tickLevel * this.tickTrim[i] * Math.min(3, beat) * (0.6 + 0.4 * throttle) * (1 - 0.45 * revs * (1 - throttle)) * this.density(revs);
    this.tickGrains[i].start(this.ticks[this.tickOf[i]], this.ratio * this.pitch * (0.97 + 0.12 * revs) * (1 + 0.03 * random.gauss()), level);
  }

  draw(list, last) {
    let at = Math.floor(this.random.next() * list.length);
    if (at === last) at = (at + 1) % list.length;
    return at;
  }

  /** Afterfire: small pops, big bangs and the crack of a hard upshift. */
  shot(kind, amp) {
    const list = kind === "bang" ? this.bangs : kind === "shift" ? this.shifts : this.pops;
    if (!list.length) return false;
    const key = kind === "bang" ? "lastBang" : kind === "shift" ? "lastShift" : "lastPop";
    this[key] = this.draw(list, this[key]);
    const grain = this.shots[this.nextShot = (this.nextShot + 1) % this.shots.length];
    grain.start(list[this[key]], this.ratio * (0.88 + 0.26 * this.random.next()), amp * this.popLevel);
    return true;
  }

  quiet() { for (const grain of this.shots) grain.stop(); }

  /** One sample: `mechanical` by the block, `pipe` into the exhaust, `air` at the tailpipe. */
  step() {
    this.trim += (this.trimTarget - this.trim) * this.trimEase;
    let mechanical = 0, pipe = 0, air = 0;
    for (let i = 0; i < this.count; i++) { mechanical += this.tickGrains[i].next(); pipe += this.ripGrains[i].next(); }
    for (let i = 0; i < 4; i++) air += this.shots[i].next();
    this.mechanical = mechanical; this.pipe = pipe; this.air = air;
  }
}
