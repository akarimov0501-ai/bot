#!/usr/bin/env python3
"""Diktor ovozini videoga qo'shadi: ../reklama-9x16.mp4 -> ../reklama-9x16-{erkak,ayol}.mp4
Ovoz (vo/*.flac) gemini-3.8-flash-tts bilan yaratilgan; gaplar orasidagi jimlik bo'yicha kesiladi."""
import re, subprocess, tempfile, wave, os
import numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))
SR, D = 48000, 36.5
# Har bir gapning videodagi boshlanish vaqti (soniya)
START = [.15, 1.0, 2.0, 2.95, 4.65, 7.3, 11.9, 16.2, 18.2, 23.95, 27.1, 29.15, 30.55, 33.2]
PRICE = 12  # "Keyin, bir marta, o'n besh ming so'm" — ichida pauza bo'lishi mumkin

def load(f):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", f, "-af", "highpass=f=75", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)

def split(f, x):
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-af", "silencedetect=n=-38dB:d=0.25", "-f", "null", "-"], capture_output=True, text=True).stderr
    s = [float(v) for v in re.findall(r"silence_start: ([\d.]+)", log)]
    e = [float(v) for v in re.findall(r"silence_end: ([\d.]+)", log)]
    seg = [[a, b] for a, b in zip([0.0] + e, s + [len(x) / SR]) if b - a > .15]
    if len(seg) == len(START) + 1:
        seg[PRICE:PRICE + 2] = [[seg[PRICE][0], seg[PRICE + 1][1]]]
    assert len(seg) == len(START), (f, len(seg))
    return seg

for name in ("erkak", "ayol"):
    f = f"vo/{name}.flac"; x = load(f); out = np.zeros(int(SR * D)); prev = 0
    for t, (a, b) in zip(START, split(f, x)):
        y = x[int(max(0, a - .04) * SR):int((b + .10) * SR)].copy()
        k = int(.02 * SR); y[:k] *= np.linspace(0, 1, k); y[-k:] *= np.linspace(1, 0, k)
        y *= .11 / np.sqrt((y ** 2).mean())
        late = prev + .04 - t; assert late < .4, (name, t, prev)  # sahnadan ko'p kechikmasin
        t = max(t, prev + .04); i = int(t * SR); prev = t + len(y) / SR
        out[i:i + len(y)] += y[:len(out) - i]; print(f"{name} {t:6.2f}-{prev:5.2f}")
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        w = wave.open(tmp.name, "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(out, -1, 1) * 32767).astype("<i2").tobytes()); w.close()
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", "../reklama-9x16.mp4", "-i", tmp.name, "-filter_complex",
            "[1:a]acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=2,aformat=channel_layouts=stereo,asplit[v][k];"
            "[0:a]volume=-5dB[m];[m][k]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=260[d];"
            "[d][v]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[a]",
            "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", f"../reklama-9x16-{name}.mp4"], check=True)
