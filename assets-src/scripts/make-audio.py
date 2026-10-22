"""Ambience and the helm cue: synthesised open-ocean loop, a gull loop layered from a CC0 field recording, and a soft
synthesised wooden creak for the wheel.

Usage (from the repo root; macOS afconvert does the MP3 decode and AAC encode):
  afconvert -f WAVE -d LEI16 assets-src/gulls/XC707075.mp3 assets-src/gulls/XC707075.wav
  python3 assets-src/scripts/make-audio.py assets-src/gulls/XC707075.wav /tmp/audio-out
  for f in /tmp/audio-out/*.wav; do afconvert -f m4af -d aac -b 96000 "$f" "public/audio/$(basename "${f%.wav}").m4a"; done
"""

import sys
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

SR = 44100
rng = np.random.default_rng(7)


def write(path: Path, x: np.ndarray):
    x = np.clip(x, -1, 1)
    data = (x * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(x.shape[1] if x.ndim > 1 else 1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def read(path: str) -> np.ndarray:
    with wave.open(path) as w:
        assert w.getframerate() == SR
        x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float) / 32768
        return x.reshape(-1, w.getnchannels()).mean(axis=1)


def band(x, lo, hi, order=4):
    if lo is None:
        sos = butter(order, hi, "lowpass", fs=SR, output="sos")
    elif hi is None:
        sos = butter(order, lo, "highpass", fs=SR, output="sos")
    else:
        sos = butter(order, [lo, hi], "bandpass", fs=SR, output="sos")
    return sosfilt(sos, x)


def slow_noise(n, seconds_per_point):
    """Smooth random curve 0…1 (cosine-interpolated random points)."""
    pts = rng.random(int(n / (seconds_per_point * SR)) + 3)
    t = np.arange(n) / (seconds_per_point * SR)
    i = t.astype(int)
    f = (1 - np.cos((t - i) * np.pi)) / 2
    return pts[i] * (1 - f) + pts[i + 1] * f


def ocean(seconds=44.0, fade=4.0):
    """Open sea from the deck: low swell rumble, wash of breaking wavelets, and soft slaps against the hull."""
    n = int(seconds * SR)
    out = np.zeros((n, 2))
    t = np.arange(n) / SR
    for ch in range(2):
        white = rng.standard_normal(n)
        # Swell: two slow, incommensurate periods give an irregular rise and fall.
        swell = 0.55 + 0.25 * np.sin(2 * np.pi * t / 9.3 + ch) + 0.2 * np.sin(2 * np.pi * t / 6.1 + 2 * ch)
        rumble = band(white, None, 380) * swell
        wash = band(white, 400, 1600) * (0.25 + 0.75 * slow_noise(n, 1.6) ** 2) * swell
        hiss = band(white, 2500, 6000, 2) * 0.05 * slow_noise(n, 0.9)
        slaps = np.zeros(n)
        for start in np.cumsum(rng.uniform(1.4, 4.2, 40)):
            s = int(start * SR)
            if s >= n - SR:
                break
            length = int(rng.uniform(0.25, 0.6) * SR)
            env = np.exp(-np.arange(length) / (0.08 * SR)) * (1 - np.exp(-np.arange(length) / (0.006 * SR)))
            slaps[s : s + length] += env * rng.uniform(0.4, 1.0)
        slap = band(rng.standard_normal(n), 120, 700) * slaps
        out[:, ch] = 0.9 * rumble + 0.55 * wash + hiss + 0.7 * slap
    # Seamless loop: cross-fade the tail into the head (equal power), then drop the tail.
    f = int(fade * SR)
    a = np.sqrt(np.linspace(0, 1, f))[:, None]
    out[:f] = out[:f] * a + out[-f:] * np.sqrt(1 - a**2)
    out = out[:-f]
    out *= 0.14 / np.sqrt((out**2).mean())  # loudness by RMS; the rare slap peaks are soft-clipped
    return np.tanh(out * 1.2) / 1.2


def resample(x, rate):
    """Plays `x` `rate` times faster (pitch up), linear interpolation."""
    t = np.arange(0, len(x) - 1, rate)
    return np.interp(t, np.arange(len(x)), x)


def gull_bed(path: str, seconds=60.0, fade=3.0):
    """Continuous gulls: the recording layered three times at different offsets, distances, pitches and pans.

    Nearer birds are louder and brighter; farther ones quieter and low-passed. Seamless loop like the ocean bed.
    """
    rec = sosfiltfilt(butter(2, 350, "highpass", fs=SR, output="sos"), read(path))
    rec /= np.abs(rec).max()
    n = int((seconds + fade) * SR)
    out = np.zeros((n, 2))
    rec = rec[int(1.0 * SR) : int(10.5 * SR)]  # the stretch of continuous calling
    # A new layer every 7 s, each 9.5 s long, so calls always overlap: start (s), gain, pitch rate, pan, low-pass (Hz).
    looks = [(0.9, 1.0, -0.35, 9000), (0.5, 0.94, 0.55, 4000), (0.75, 1.06, 0.1, 7000), (0.45, 0.97, -0.6, 3500)]
    layers = [(7.0 * i, *looks[i % 4]) for i in range(int(seconds / 7) + 1)]
    for start, gain, rate, pan, lp in layers:
        c = band(resample(rec, rate), None, lp, 2) * gain
        fl = int(0.4 * SR)
        c[:fl] *= np.linspace(0, 1, fl)
        c[-fl:] *= np.linspace(1, 0, fl)
        s0 = int(start * SR)
        c = c[: n - s0]
        out[s0 : s0 + len(c), 0] += c * np.sqrt((1 - pan) / 2)
        out[s0 : s0 + len(c), 1] += c * np.sqrt((1 + pan) / 2)
    f = int(fade * SR)
    a = np.sqrt(np.linspace(0, 1, f))[:, None]
    out[:f] = out[:f] * a + out[-f:] * np.sqrt(1 - a**2)
    out = out[:-f]
    return 0.8 * out / np.abs(out).max()


def helm_creak(seconds=0.9):
    """A soft wooden creak: stick-slip pulses (rate gliding 35 → 70 Hz) through a few wood resonances, gently enveloped."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    rate = 35 + 35 * np.sin(np.pi * t / seconds) ** 2
    phase = np.cumsum(rate / SR)
    pulses = np.zeros(n)
    pulses[np.flatnonzero(np.diff(np.floor(phase)) > 0)] = 1.0
    pulses *= 0.6 + 0.4 * rng.random(n)
    body = sum(g * band(pulses, f * 0.85, f * 1.15, 2) for f, g in [(380, 1.0), (820, 0.6), (1650, 0.25)])
    env = np.sin(np.pi * t / seconds) ** 1.5
    x = band(body * env, None, 2500, 2)
    x = 0.5 * x / np.abs(x).max()
    return np.stack([x, x], axis=1)


def helm_creak_loop(seconds=4.0, fade=0.5):
    """The wheel turning: a continuous soft creak (stick-slip pulses wandering 30–65 Hz through wood resonances),
    seamless, for a loop whose loudness and pitch follow the wheel's angular speed at runtime."""
    n = int((seconds + fade) * SR)
    t = np.arange(n) / SR
    rate = 30 + 35 * slow_noise(n, 0.35)
    phase = np.cumsum(rate / SR)
    pulses = np.zeros(n)
    pulses[np.flatnonzero(np.diff(np.floor(phase)) > 0)] = 1.0
    pulses *= (0.5 + 0.5 * slow_noise(n, 0.12)) * (0.7 + 0.3 * rng.random(n))
    body = sum(g * band(pulses, f * 0.85, f * 1.15, 2) for f, g in [(360, 1.0), (790, 0.55), (1600, 0.2)])
    x = band(body, None, 2400, 2)
    f = int(fade * SR)
    a = np.sqrt(np.linspace(0, 1, f))
    x[:f] = x[:f] * a + x[-f:] * np.sqrt(1 - a**2)
    x = x[:-f]
    x = 0.5 * x / np.abs(x).max()
    return np.stack([x, x], axis=1)


if __name__ == "__main__":
    src, out_dir = sys.argv[1], Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    write(out_dir / "ocean-bed.wav", ocean())
    write(out_dir / "gulls-bed.wav", gull_bed(src))
    write(out_dir / "helm-creak.wav", helm_creak())
    write(out_dir / "helm-creak-loop.wav", helm_creak_loop())
