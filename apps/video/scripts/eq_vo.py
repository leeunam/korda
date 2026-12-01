"""Clean up the ElevenLabs voiceover: remove rumble, cut boxy low-mids, add presence and air.

Usage (from apps/video, with numpy + scipy):  python scripts/eq_vo.py
Reads public/vo/<id>.mp3 and writes public/vo/<id>.wav (44.1 kHz mono, peak -1 dBFS).
"""
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy.signal import sosfilt

SR = 44100
ROOT = Path(__file__).resolve().parents[1]


def biquad(kind: str, f0: float, q: float = 0.707, gain_db: float = 0.0):
    """RBJ audio EQ cookbook biquad as a second-order section."""
    a = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * f0 / SR
    cos, alpha = np.cos(w0), np.sin(w0) / (2 * q)
    if kind == "highpass":
        b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]
        den = [1 + alpha, -2 * cos, 1 - alpha]
    elif kind == "peak":
        b = [1 + alpha * a, -2 * cos, 1 - alpha * a]
        den = [1 + alpha / a, -2 * cos, 1 - alpha / a]
    elif kind == "highshelf":
        s = 2 * np.sqrt(a) * alpha
        b = [a * ((a + 1) + (a - 1) * cos + s), -2 * a * ((a - 1) + (a + 1) * cos), a * ((a + 1) + (a - 1) * cos - s)]
        den = [(a + 1) - (a - 1) * cos + s, 2 * ((a - 1) - (a + 1) * cos), (a + 1) - (a - 1) * cos - s]
    else:
        raise ValueError(kind)
    return np.concatenate([np.array(b) / den[0], np.array(den) / den[0]])


CHAIN = np.array([
    biquad("highpass", 85),                    # rumble
    biquad("peak", 320, q=1.1, gain_db=-4.5),  # "boxy" low-mids
    biquad("peak", 650, q=1.4, gain_db=-1.5),  # nasal honk
    biquad("peak", 3200, q=1.0, gain_db=2.0),  # presence / intelligibility
    biquad("highshelf", 9000, gain_db=2.5),    # air
])


def decode(mp3: Path) -> np.ndarray:
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "in.wav"
        subprocess.run(["npx", "remotion", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(mp3),
                        "-ac", "1", "-ar", str(SR), "-c:a", "pcm_s16le", str(wav)], cwd=ROOT, check=True)
        with wave.open(str(wav)) as w:
            return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768


def band_ratio(x: np.ndarray) -> float:
    """Share of energy in 250–600 Hz vs 2–8 kHz (higher = boxier)."""
    spec = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return spec[(f > 250) & (f < 600)].sum() / spec[(f > 2000) & (f < 8000)].sum()


def main() -> int:
    ids = [s["id"] for s in json.loads((ROOT / "src/script.json").read_text())["scenes"]]
    for sid in ids:
        x = decode(ROOT / f"public/vo/{sid}.mp3")
        y = sosfilt(CHAIN, x)
        y *= 10 ** (-1 / 20) / max(1e-9, np.abs(y).max())
        with wave.open(str(ROOT / f"public/vo/{sid}.wav"), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((y * 32767).astype(np.int16).tobytes())
        print(f"{sid}: low-mid/presence ratio {band_ratio(x):.2f} -> {band_ratio(y):.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
