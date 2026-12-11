"""Empreinte sonore des extraits (chromagramme) pour savoir si deux extraits d'une même œuvre sont la même musique.

Utilisé par build_bank.py. Cache : .tmp/work/<slug>/fp/<debut>.npy
Test : py -3 tools/similar.py <slug> <debut> <slug2> <debut2>
"""
import subprocess
import sys

import numpy as np

from common import FFMPEG, WORK

SR = 11025
NFFT = 4096
HOP = 1024


def _pcm(video, a: float, dur: float) -> np.ndarray:
    raw = subprocess.run([FFMPEG, '-v', 'error', '-ss', f'{a:.2f}', '-t', f'{dur:.2f}', '-i', str(video), '-vn', '-ac', '1', '-ar', str(SR),
                          '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


_freqs = np.fft.rfftfreq(NFFT, 1 / SR)
_ok = (_freqs >= 55) & (_freqs <= 2500)
_pc = (np.round(12 * np.log2(_freqs[_ok] / 440)) % 12).astype(int)


def chroma(x: np.ndarray) -> np.ndarray:
    if len(x) < NFFT:
        return np.zeros((0, 12), np.float32)
    n = 1 + (len(x) - NFFT) // HOP
    win = np.hanning(NFFT).astype(np.float32)
    frames = np.lib.stride_tricks.as_strided(x, (n, NFFT), (x.strides[0] * HOP, x.strides[0])) * win
    mag = np.abs(np.fft.rfft(frames, axis=1))[:, _ok]
    c = np.zeros((n, 12), np.float32)
    for k in range(12):
        c[:, k] = mag[:, _pc == k].sum(axis=1)
    c = np.log1p(c * 10)
    c -= c.mean(axis=1, keepdims=True)
    norms = np.linalg.norm(c, axis=1, keepdims=True)
    loud = norms[:, 0] > 1e-3
    c = c / np.maximum(norms, 1e-6)
    c[~loud] = 0
    return c


def fingerprint(e) -> np.ndarray:
    """Chromagramme de la partie « écoute » de l'extrait (debut -> revelation, 12 s max)"""
    a = float(e['debut'])
    dur = min(12.0, max(3.0, float(e['revelation']) - a))
    f = WORK / e['_slug'] / 'fp' / f'{a:g}.npy'
    if f.exists():
        return np.load(f)
    c = chroma(_pcm(e['_video'], a, dur))
    f.parent.mkdir(exist_ok=True)
    np.save(f, c)
    return c


def similarity(c1: np.ndarray, c2: np.ndarray, min_overlap: int = 30) -> float:
    """Meilleure ressemblance moyenne (0..1 environ) en faisant glisser un extrait sur l'autre"""
    if len(c1) < min_overlap or len(c2) < min_overlap:
        return 0.0
    best = 0.0
    for s in range(-(len(c2) - min_overlap), len(c1) - min_overlap + 1):
        a = c1[max(0, s):min(len(c1), s + len(c2))]
        b = c2[max(0, -s):max(0, -s) + len(a)]
        v = float((a * b).sum(axis=1).mean())
        best = max(best, v)
    return best


if __name__ == '__main__':
    from build_bank import load_all
    items = load_all()
    def find(slug, t):
        return next(e for e in items if e['_slug'].startswith(slug) and abs(float(e['debut']) - float(t)) < 0.01)
    e1, e2 = find(sys.argv[1], sys.argv[2]), find(sys.argv[3], sys.argv[4])
    print(e1['titre'], '/', e2['titre'], round(similarity(fingerprint(e1), fingerprint(e2)), 3))
