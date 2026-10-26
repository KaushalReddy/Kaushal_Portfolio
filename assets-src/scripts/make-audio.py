"""Ambience and cues: synthesised open-ocean loop, a gull loop layered from a CC0 field recording, a soft synthesised
wooden creak for the wheel, the sail reveal's rigging, canvas, wind and constellation cues, and the voyage's wind,
wake and hull layers.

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


def stick_slip(n, rate):
    """Pulse train at a time-varying rate (Hz): the friction ticks behind wood and rope creaks."""
    phase = np.cumsum(rate / SR)
    pulses = np.zeros(n)
    pulses[np.flatnonzero(np.diff(np.floor(phase)) > 0)] = 1.0
    return pulses * (0.6 + 0.4 * rng.random(n))


def stereo(x, peak):
    x = peak * x / np.abs(x).max()
    return np.stack([x, x], axis=1)


def pulley(seconds=1.1):
    """A block's sheave turning as the braces are hauled: quickening wooden ticks through a hollow block, a rope squeak."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ticks = stick_slip(n, 9 + 22 * (t / seconds) ** 0.7)
    block = sum(g * band(ticks, f * 0.9, f * 1.1, 2) for f, g in [(520, 1.0), (1150, 0.5), (2300, 0.15)])
    squeak = band(stick_slip(n, 140 + 60 * np.sin(np.pi * t / seconds)), 900, 1800, 2) * 0.25
    env = np.minimum(1, t / 0.03) * np.exp(-np.maximum(0, t - 0.75) / 0.12)
    return stereo(band((block + squeak) * env, None, 4000, 2), 0.5)


def rope_tension(seconds=1.4):
    """Hemp taking the strain: a slow, low groan (stick-slip slowing 24 → 10 Hz) with fibre crackle."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    groan = stick_slip(n, 24 - 14 * t / seconds)
    body = sum(g * band(groan, f * 0.85, f * 1.15, 2) for f, g in [(170, 1.0), (410, 0.6), (900, 0.2)])
    crackle = band(rng.standard_normal(n), 1500, 5000, 2) * (rng.random(n) > 0.997) * 2.0
    env = np.sin(np.pi * np.minimum(1, t / seconds)) ** 0.8
    return stereo(band((body + 0.3 * crackle) * env, None, 3500, 2), 0.5)


def wind_gust(seconds=2.6):
    """The sail catching the wind: a gust swelling and brightening, and the canvas filling with a soft low thump."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    swell = np.sin(np.pi * np.minimum(1, t / seconds)) ** 1.6
    for ch in range(2):
        white = rng.standard_normal(n)
        low = band(white, 150, 700)
        high = band(white, 700, 3000)
        bright = np.clip((t - 0.2) / 1.0, 0, 1) * swell
        out[:, ch] = (low * swell + 0.6 * high * bright) * (0.8 + 0.2 * slow_noise(n, 0.15))
    k = int(0.45 * SR)
    m = int(0.35 * SR)
    thump = band(rng.standard_normal(m), 60, 220) * np.exp(-np.arange(m) / (0.07 * SR))
    out[k : k + m] += 2.5 * thump[:, None]
    return 0.5 * out / np.abs(out).max()


def sail_rustle_loop(seconds=3.0, fade=0.4):
    """Loose canvas moving: rustle with an irregular 7–13 Hz flutter, seamless; its level follows the sail at runtime."""
    n = int((seconds + fade) * SR)
    t = np.arange(n) / SR
    flutter_rate = 7 + 6 * slow_noise(n, 0.3)
    flutter = 0.55 + 0.45 * np.sin(2 * np.pi * np.cumsum(flutter_rate / SR)) ** 2
    out = np.zeros((n, 2))
    for ch in range(2):
        white = rng.standard_normal(n)
        out[:, ch] = (band(white, 250, 1200) + 0.5 * band(white, 1200, 4000, 2)) * flutter * (
            0.6 + 0.4 * slow_noise(n, 0.25)
        )
    f = int(fade * SR)
    a = np.sqrt(np.linspace(0, 1, f))[:, None]
    out[:f] = out[:f] * a + out[-f:] * np.sqrt(1 - a**2)
    out = out[:-f]
    return 0.5 * out / np.abs(out).max()


def tech_appear(seconds=2.4):
    """One soft shimmer for the whole constellation: a high, airy chord arpeggiated over 0.3 s, long decays."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for i, (f, pan) in enumerate([(1318.5, -0.4), (1760.0, 0.3), (2093.0, -0.1), (2637.0, 0.5), (3136.0, -0.5)]):
        d = 0.075 * i
        tt = np.maximum(0, t - d)
        tone = np.sin(2 * np.pi * f * tt) * (t >= d) * np.exp(-tt / 0.9) * np.minimum(1, tt / 0.02)
        tone *= 1 + 0.003 * np.sin(2 * np.pi * 5 * tt)  # a breath of movement
        out[:, 0] += tone * np.sqrt((1 - pan) / 2) / (1 + 0.3 * i)
        out[:, 1] += tone * np.sqrt((1 + pan) / 2) / (1 + 0.3 * i)
    air = band(rng.standard_normal(n), 5000, 9000, 2) * np.exp(-t / 0.5) * 0.04
    out += air[:, None]
    return 0.4 * out / np.abs(out).max()


def ui_select(seconds=0.25):
    """Quiet selection feedback: a short, soft two-partial pluck."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    x = (np.sin(2 * np.pi * 1568 * t) + 0.4 * np.sin(2 * np.pi * 2349 * t)) * np.exp(-t / 0.05) * np.minimum(1, t / 0.003)
    return stereo(x, 0.35)


def seamless(out, fade):
    """Crossfades the tail into the head (equal power) and drops the tail: a loop with no seam."""
    f = int(fade * SR)
    a = np.sqrt(np.linspace(0, 1, f))[:, None] if out.ndim > 1 else np.sqrt(np.linspace(0, 1, f))
    out[:f] = out[:f] * a + out[-f:] * np.sqrt(1 - a**2)
    return out[:-f]


def wind_bed(seconds=24.0, fade=3.0):
    """Sailing wind (Phase 4): a steady breath of wind over the deck, slow gusts, and a faint whistle in the rigging
    that rises with them; seamless. Its level follows the ship's speed at runtime."""
    n = int((seconds + fade) * SR)
    gust = 0.55 + 0.45 * slow_noise(n, 2.2)
    out = np.zeros((n, 2))
    for ch in range(2):
        white = rng.standard_normal(n)
        body = band(white, 80, 500) + 0.35 * band(white, 500, 1800)
        whistle_f = 820 + 160 * slow_noise(n, 1.7)
        whistle = band(white, 760, 1050, 2) * (gust**3) * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(whistle_f / SR) * 0.002))
        out[:, ch] = body * gust + 0.25 * whistle
    out = seamless(out, fade)
    return 0.5 * out / np.abs(out).max()


def wake_loop(seconds=14.0, fade=2.0):
    """Water along the hull under way (Phase 4): a rushing wash with the irregular splash of the bow wave and the churn
    astern, seamless. Its level follows the ship's speed at runtime."""
    n = int((seconds + fade) * SR)
    out = np.zeros((n, 2))
    for ch in range(2):
        white = rng.standard_normal(n)
        wash = band(white, 180, 2400) * (0.6 + 0.4 * slow_noise(n, 0.6))
        splash = band(white, 900, 5000, 2) * (slow_noise(n, 0.09) ** 4)
        swoosh = band(white, 60, 220) * (0.5 + 0.5 * slow_noise(n, 1.3))
        out[:, ch] = wash + 0.8 * splash + 0.9 * swoosh
    out = seamless(out, fade)
    return 0.5 * out / np.abs(out).max()


def hull_creak(seconds=1.8):
    """The hull working in a swell (Phase 4): a long, low wooden groan (stick-slip slowing 32 → 14 Hz) through deep
    timber resonances, played now and then, never on a rhythm."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    pulses = stick_slip(n, 32 - 18 * (t / seconds))
    body = sum(g * band(pulses, f * 0.85, f * 1.15, 2) for f, g in [(170, 1.0), (360, 0.55), (720, 0.2)])
    env = np.sin(np.pi * t / seconds) ** 1.2
    return stereo(band(body * env, None, 1600, 2), 0.45)


if __name__ == "__main__":
    src, out_dir = sys.argv[1], Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    write(out_dir / "ocean-bed.wav", ocean())
    write(out_dir / "gulls-bed.wav", gull_bed(src))
    write(out_dir / "helm-creak.wav", helm_creak())
    write(out_dir / "helm-creak-loop.wav", helm_creak_loop())
    write(out_dir / "pulley.wav", pulley())
    write(out_dir / "rope-tension.wav", rope_tension())
    write(out_dir / "wind-gust.wav", wind_gust())
    write(out_dir / "sail-rustle-loop.wav", sail_rustle_loop())
    write(out_dir / "tech-appear.wav", tech_appear())
    write(out_dir / "ui-select.wav", ui_select())
    # Phase 4 (appended, so the files above come out byte-identical: the generator is seeded and order-dependent).
    write(out_dir / "wind-bed.wav", wind_bed())
    write(out_dir / "wake-loop.wav", wake_loop())
    write(out_dir / "hull-creak.wav", hull_creak())
