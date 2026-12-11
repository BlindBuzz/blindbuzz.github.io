"""Repères automatiques d'une vidéo : changements de plan nets et coupures du son.
Usage : py -3 tools/timeline.py <slug> [seuil=18]
Affiche une ligne par seconde où l'image change beaucoup (« plan ») et où le son démarre / s'arrête.
Sert à trouver le rythme de la vidéo (ex. un nouvel extrait toutes les 15 s) avant de regarder les feuilles contact.
"""
import sys

import numpy as np
from PIL import Image

from common import WORK, fmt, load_json


def main():
    slug = sys.argv[1]
    thr = float(sys.argv[2]) if len(sys.argv) > 2 else 18
    d = WORK / slug
    files = sorted((d / 't').glob('*.jpg'))
    prev = None
    diffs = []
    for f in files:
        a = np.asarray(Image.open(f).convert('L').resize((48, 27)), dtype=np.float32)
        diffs.append(0.0 if prev is None else float(np.abs(a - prev).mean()))
        prev = a
    loud = load_json(d / 'loud.json', [])
    sec = [sum(loud[i * 4: i * 4 + 4]) / max(1, len(loud[i * 4: i * 4 + 4])) for i in range(len(files))]
    on = [v > -35 for v in sec]
    events = []
    for t in range(1, len(files)):
        tags = []
        if diffs[t] >= thr:
            tags.append(f'plan {diffs[t]:.0f}')
        if on[t] != on[t - 1]:
            tags.append('son ON' if on[t] else 'son off')
        if tags:
            events.append((t, ', '.join(tags)))
    for t, s in events:
        print(f'{fmt(t):>6} ({t:5d}s)  {s}')
    cuts = [t for t, s in events if 'plan' in s]
    if len(cuts) > 3:
        gaps = np.diff(cuts)
        vals, counts = np.unique(gaps, return_counts=True)
        top = sorted(zip(counts, vals), reverse=True)[:5]
        print('\nÉcarts entre plans les plus fréquents :', ', '.join(f'{v}s ×{c}' for c, v in top))


if __name__ == '__main__':
    main()
