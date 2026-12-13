"""Synthesises the background music and sound effects for the demo video.

python video/music.py  -> video/build/music.wav, video/build/sfx.wav
Reads video/build/timing.json (written by make_hf.py) for the length and cue times.
Soft felt piano in three-four time, paper and scissors for the effects. Nothing is sampled.
"""
import json
from pathlib import Path

import numpy as np
import soundfile as sf

B = Path(__file__).resolve().parent / "build"
T = json.loads((B / "timing.json").read_text())
SR = 44100
DUR = T["total"] + 0.5
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(26)
midi = lambda m: 440.0 * 2 ** ((m - 69) / 12)


def place(buf, sig, at, gain=1.0, pan=0.0):
    i = max(0, int(at * SR)); j = min(len(buf), i + len(sig))
    if j <= i: return
    buf[i:j, 0] += sig[: j - i] * gain * np.sqrt((1 - pan) / 2) * 1.414
    buf[i:j, 1] += sig[: j - i] * gain * np.sqrt((1 + pan) / 2) * 1.414


def band(n, lo, hi):
    X = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    X *= 1 / (1 + (lo / np.maximum(f, 1)) ** 6) / (1 + (f / hi) ** 6)
    x = np.fft.irfft(X, n); return x / np.max(np.abs(x))


def piano(m, length=2.4, vel=1.0):
    n = int(length * SR); tt = np.arange(n) / SR; f = midi(m); x = np.zeros(n)
    for k, a in enumerate([1, 0.42, 0.2, 0.09, 0.05], 1):  # softer, faster-dying overtones
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        x += a * vel ** k * np.exp(-tt * (1.1 + 0.75 * k) * (f / 262) ** 0.4) * np.sin(2 * np.pi * fk * tt)
    knock = band(n, 120, 700) * np.exp(-tt * 70) * 0.10
    return (x + knock) * np.minimum(1, tt / 0.007) * np.minimum(1, (length - tt) / 0.25)


BPM = 92; beat = 60 / BPM; bar = 3 * beat
# D, Bm7, G, A with the melody moving over it; two bars each
CH = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 59, 62], [45, 52, 57, 61]]
TUNE = [[(0, 78), (2, 76)], [(0, 74)], [(0, 73), (1, 74), (2, 76)], [(0, 74)], [(0, 71), (2, 74)], [(0, 78)], [(0, 76), (1, 73)], [(0, 69)]]
music = np.zeros((N, 2)); nb = int(DUR / bar) + 1
for b in range(nb):
    c = CH[(b // 2) % 4]; t0 = b * bar; h = lambda: rng.normal(0, 0.006)
    place(music, piano(c[0], 3.0, 0.7), t0 + h() + 0.01, 0.34, -0.25)
    for k, m in ((1, c[1] + 12), (1.5, c[2] + 12), (2, c[3] + 12), (2.5, c[2] + 12)):
        place(music, piano(m, 1.8, 0.55), t0 + k * beat + h() + 0.01, 0.15, 0.2)
    if (b // 8) % 2 == 1 or b >= nb - 10:  # the tune rests for eight bars at a time
        for k, m in TUNE[b % 8]: place(music, piano(m, 2.6, 0.75), t0 + k * beat + h() + 0.01, 0.2, 0.05)
    seg = int((bar + 0.8) * SR); tt = np.arange(seg) / SR
    env = np.minimum(1, tt / 0.8) * np.minimum(1, (seg / SR - tt) / 0.8)
    for s, pan in ((0.9985, -0.6), (1.0015, 0.6)):
        place(music, sum(np.sin(2 * np.pi * midi(m + 12) * s * tt) for m in c[1:]) * env, t0, 0.018, pan)
# a small room
wet = np.zeros_like(music)
for d, g in ((0.031, 0.3), (0.047, 0.26), (0.071, 0.2), (0.113, 0.15), (0.173, 0.1), (0.257, 0.06)):
    k = int(d * SR); wet[k:] += music[:-k, ::-1] * g
music = (music + wet * 0.7) * (np.minimum(1, t / 0.8) * np.minimum(1, (DUR - t) / 3.0))[:, None]
music *= 0.5 / np.max(np.abs(music))

sfx = np.zeros((N, 2))


def snip():
    out = np.zeros(int(0.3 * SR))
    for at, a in ((0, 0.6), (0.085, 1.0)):
        n = int(0.11 * SR); tt = np.arange(n) / SR; i = int(at * SR); out[i:i + n] += band(n, 2200, 9000) * np.exp(-tt * 55) * a
    return out


def paper(length=0.7):
    n = int(length * SR); tt = np.arange(n) / SR
    return band(n, 500, 4200) * np.sin(np.pi * tt / length) ** 2 * (0.7 + 0.3 * np.sin(2 * np.pi * 17 * tt) ** 2)


def thud():
    n = int(0.22 * SR); tt = np.arange(n) / SR
    return (np.sin(2 * np.pi * 95 * tt) * np.exp(-tt * 26) + band(n, 300, 2500) * np.exp(-tt * 60) * 0.5)


S = T["scenes"]; cue = lambda s, i: S[s]["start"] + S[s]["cues"][i][0]; ln = lambda s, i: S[s]["cues"][i][1]
for sid in ("problem", "demo", "how", "outro"): place(sfx, paper(0.8), S[sid]["start"] - 0.05, 0.10)
for at in (cue("intro", 1) + ln("intro", 1) - 0.1, cue("intro", 2) + 1.05, cue("intro", 2) + 2.7):  # each man cut out
    place(sfx, snip(), at - 0.12, 0.22); place(sfx, paper(0.9), at + 0.5, 0.10)
end = cue("intro", 3) + ln("intro", 3) + 0.65
place(sfx, paper(0.6), end - 0.1, 0.12); place(sfx, thud(), end + 0.35, 0.3)
place(sfx, thud(), cue("problem", 2) + ln("problem", 2) * 0.55 + 0.25, 0.24)
place(sfx, snip(), cue("demo", 2) + 1.0, 0.16)
for i in range(5): place(sfx, thud(), cue("how", 0) + [0.12, 0.27, 0.37, 0.52, 0.66][i] * ln("how", 0) + 0.15, 0.10)
place(sfx, thud(), cue("outro", 0) + ln("outro", 0) * 0.55 + 0.25, 0.28)
sf.write(B / "music.wav", music, SR); sf.write(B / "sfx.wav", np.clip(sfx, -1, 1), SR)
print("music", round(DUR, 2), "s")
