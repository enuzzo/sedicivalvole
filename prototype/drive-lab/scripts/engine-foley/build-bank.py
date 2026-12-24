#!/usr/bin/env python3
"""Cut the Engine foley bank and the engine starts from the generated masters.

The masters are sounds generated from text prompts on December 24, 2026 (see
docs/ENGINE-FOLEY-2026-12-24.md). They stay in the ignored folder
_references/audio/engine/codex-2026-12-24/. No recording of a real engine was
given to the generator or is read here.

    .sample-analysis-venv/bin/python scripts/engine-foley/build-bank.py

Writes public/engine-audio/<hash>.svf and .wav and src/engine/combustion/foley-assets.json.
"""
import hashlib, json, struct, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, resample_poly, find_peaks

LAB = Path(__file__).resolve().parents[2]
MASTERS = LAB.parents[1] / "_references/audio/engine/codex-2026-12-24"
OUT = LAB / "public/engine-audio"
RATE = 32000

def load(name, start=0.0, end=None, stereo=False):
    rate, data = wavfile.read(MASTERS / name)
    assert rate == 48000, name
    data = data.astype(np.float64) / 32768
    if data.ndim == 1: data = data[:, None]
    data = data[int(start * rate): None if end is None else int(end * rate)]
    data = resample_poly(data, 2, 3, axis=0)
    return data if stereo else data.mean(axis=1)

def highpass(x, hz, order=4): return sosfiltfilt(butter(order, hz, "highpass", fs=RATE, output="sos"), x, axis=0)
def lowpass(x, hz, order=2): return sosfiltfilt(butter(order, hz, "lowpass", fs=RATE, output="sos"), x, axis=0)

def envelope(x, seconds):
    n = max(1, int(seconds * RATE))
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, "same"))

def shape(x, attack, release):
    x = x.copy()
    a, r = int(attack * RATE), min(len(x) - 1, int(release * RATE))
    x[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    x[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
    return x

def grains(sources, hz, length, count, gap, low, attack):
    """The `count` clearest events, spread over the sources, at equal energy."""
    found = []
    for name, start, end in sources:
        x = highpass(load(name, start, end), hz)
        if low: x = lowpass(x, low)
        env = envelope(x, 0.002)
        peaks, info = find_peaks(env, distance=int(gap * RATE), prominence=np.median(env) * 0.6)
        size, before = int(length * RATE), int((attack + 0.0015) * RATE)
        own = []
        for peak, prominence in zip(peaks, info["prominences"]):
            at = peak - before
            if at < 0 or at + size > len(x): continue
            own.append((prominence / (np.median(env) + 1e-9), shape(x[at:at + size], attack, length * 0.68)))
        own.sort(key=lambda item: -item[0])
        found.append(own)
    picked = []
    while len(picked) < count and any(found):
        for own in found:
            if own and len(picked) < count: picked.append(own.pop(0)[1])
    return [g / np.sqrt(np.mean(g * g) + 1e-12) for g in picked]

shots, pcm = [], []
def add(kind, name, data, level, group=None):
    data = data * level
    peak = np.abs(data).max()
    if peak > 0.98: data = data * 0.98 / peak
    shots.append({"kind": kind, "name": name, **({"set": group} if group else {}), "at": sum(map(len, pcm)), "length": len(data)})
    pcm.append(np.round(data * 32767).astype("<i2"))

# Metal over the block: tappets, chains, accessories. One grain per valve event.
TICKS = {
    "v8": [("t3/idle1.wav", 0.7, 7.9), ("t4/load2.wav", 0.75, 5.9)],
    "boxer": [("t2/six1.wav", 2.4, 5.0), ("t3/flat1.wav", 2.3, 4.8)],
    "fine": [("t3/twelve1.wav", 0.2, 6.8), ("t3/idle2.wav", 0.6, 3.1)],
}
for group, sources in TICKS.items():
    for index, grain in enumerate(grains(sources, 1100, 0.040, 16, 0.03, 8000, 0.004)): add("tick", f"{group}-{index}", grain, 0.085, group)
# The torn edge of a loaded exhaust pulse, into the pipes.
RIPS = {
    "v8": [("t3/idle3.wav", 0.9, 6.8), ("t4/load3.wav", 4.0, 5.1), ("t4/load3.wav", 6.25, 7.5)],
    "fine": [("t4/load4.wav", 3.2, 3.65), ("t4/load3.wav", 6.25, 7.5)],
}
for group, sources in RIPS.items():
    for index, grain in enumerate(grains(sources, 260, 0.020, 16, 0.012, 6500, 0.0012)): add("rip", f"{group}-{index}", grain, 0.12, group)
POPS = [("s1/pop1.wav", .145, .50), ("s1/pop2.wav", .195, .46), ("s1/pop3.wav", .265, .62), ("s1/pop6.wav", .155, .48), ("s1/pop6.wav", .745, 1.07),
        ("t1/a1.wav", .28, .52), ("t1/a2.wav", .15, .57), ("t1/a3.wav", .23, .49), ("t1/a4.wav", .18, .33)]
BANGS = [("s1/pop5.wav", .205, .85), ("t1/b1.wav", .09, .55), ("t1/b3.wav", .07, .61), ("s1/pop4.wav", .165, .55), ("t1/b2.wav", .02, .52)]
for kind, table, attack in (("pop", POPS, 0.003), ("bang", BANGS, 0.0015)):
    for index, (name, start, end) in enumerate(table):
        x = highpass(load(name, start, end), 32 if kind == "pop" else 62, 2)
        x = shape(x, attack, (end - start) * 0.55)
        # Equal energy in the first 60 ms: the attack is what the ear measures.
        add(kind, f"{kind}-{index}", x, (0.22 if kind == "pop" else 0.15) / np.sqrt(np.mean(x[:int(.06 * RATE)] ** 2)))

def write(data, suffix):
    digest = hashlib.sha256(data).hexdigest()
    path = OUT / f"{digest[:16]}{suffix}"
    path.write_bytes(data)
    return {"url": f"/engine-audio/{path.name}", "sha256": digest, "bytes": len(data)}

# Engine starts: file, from, to, and the moment (from `from`) the synthesizer's
# own idle begins to take over. Levels: the bark sits where the voice pulls, the
# tail where the voice idles, both measured on the synthesizer's fixed scene.
STARTS = {
    "v8-crossplane": ("s3/ign2.wav", 0.0, 3.5, 2.5, -16.0, -25.3),
    "v8-flatplane": ("u2/fp2.wav", 0.10, 4.6, 3.5, -18.7, -30.8),
    "flat-six": ("t2/six1.wav", 0.18, 3.7, 2.5, -20.2, -31.0),
    "v10": ("u1/v10e.wav", 0.10, 4.4, 3.3, -18.5, -28.9),
    "v12": ("t2/v12b.wav", 1.40, 5.0, 2.6, -18.4, -28.0),
    "five-turbo": ("s3/ign6.wav", 0.0, 4.2, 3.0, -19.2, -30.5),
    "boxer-rumble": ("t2/six2.wav", 0.08, 4.4, 3.2, -19.9, -30.3),
    # The key click opens this one, so its first burn is named by hand.
    "straight-six": ("u3/i6a.wav", 0.22, 3.9, 2.6, -22.0, -30.6, 0.6),
}
MIX_DB = 20 * np.log10(6)  # COMBUSTION_MIX in profiles.js

def rms_db(x): return 20 * np.log10(np.sqrt(np.mean(x * x)) + 1e-9)

def start_sound(name, begin, end, handoff, pull_db, idle_db, first_burn=None):
    x = highpass(load(name, begin, end, stereo=True), 24, 2)
    mono = x.mean(axis=1)
    loud = envelope(mono, 0.2)
    top = int(np.argmax(loud))
    # First burn: where the level first rises to a third of the bark.
    catch = int(first_burn * RATE) if first_burn else int(np.argmax(loud > loud[top] * 0.33))
    tail = rms_db(mono[int(handoff * RATE):])
    bark = 20 * np.log10(loud[top])
    # One gain for the bark, sliding to another for the tail.
    up, down = pull_db + 2 - bark, idle_db + 1 - tail
    curve = np.interp(np.arange(len(x)) / RATE, [0, (top / RATE) + 0.15, handoff], [up, up, down])
    x = x * (10 ** (curve / 20))[:, None]
    x[:int(.004 * RATE)] *= np.linspace(0, 1, int(.004 * RATE))[:, None]
    peak = np.abs(x).max()
    data = np.round(x / peak * 0.97 * 32767).astype("<i2").tobytes()
    head = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 2, RATE, RATE * 4, 4, 16) + b"data" + struct.pack("<I", len(data))
    gain = peak / 0.97 * 10 ** (MIX_DB / 20)
    print(f"  {name:14s} catch {catch / RATE:.2f} bark {top / RATE:.2f} up {up:+.1f} dB tail {down:+.1f} dB gain {gain:.2f}")
    return head + data, {"gain": round(gain, 3), "catch": round(catch / RATE, 2), "handoff": handoff, "end": round(len(x) / RATE - 0.03, 2)}

header = json.dumps({"version": 1, "rate": RATE, "shots": shots}, separators=(",", ":")).encode("ascii")
if (8 + len(header)) % 2: header += b" "
bank = b"SVF1" + struct.pack("<I", len(header)) + header + b"".join(p.tobytes() for p in pcm)
if "--dry" in sys.argv:
    Path(sys.argv[sys.argv.index("--dry") + 1]).write_bytes(bank)
else:
    manifest = {"note": "Built by scripts/engine-foley/build-bank.py from sounds generated on 2026-12-24.", "bank": write(bank, ".svf"), "starts": {}}
    for engine, spec in STARTS.items():
        sound, timing = start_sound(*spec)
        manifest["starts"][engine] = {**write(sound, ".wav"), **timing}
    (LAB / "src/engine/combustion/foley-assets.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(len(shots), "shots", len(bank), "bytes", {k: sum(s["kind"] == k for s in shots) for k in ("tick", "rip", "pop", "bang")})
