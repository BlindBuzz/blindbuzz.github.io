"""Extrait 1 vignette par seconde (320 px) de chaque vidéo + l'énergie sonore par seconde.
Usage : py -3 tools/thumbs.py [slug ...]     (sans argument : toutes les vidéos)
Résultat : .tmp/work/<slug>/t/000123.jpg (= seconde 123), loud.json, info.json
"""
import json
import subprocess
import sys

import numpy as np

from common import FFMPEG, WORK, duration, videos


def run(slug, path):
    d = WORK / slug
    t = d / 't'
    t.mkdir(parents=True, exist_ok=True)
    dur = duration(path)
    (d / 'info.json').write_text(json.dumps({'slug': slug, 'file': path.name, 'duration': dur}, ensure_ascii=False), encoding='utf-8')
    if len(list(t.glob('*.jpg'))) < dur - 3:
        # -start_number 0 : le fichier N = l'image à N s (+0,5 s)
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', str(path), '-vf', 'fps=1,scale=320:-2', '-q:v', '6', '-start_number', '0', str(t / '%06d.jpg')], check=True)
    if not (d / 'loud.json').exists():
        # volume par 1/4 de seconde (mono 4 kHz) pour repérer silences et coupures de musique
        r = subprocess.run([FFMPEG, '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', '4000', '-f', 's16le', '-'], capture_output=True, check=True)
        a = np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768
        n = len(a) // 1000
        rms = np.sqrt((a[: n * 1000].reshape(n, 1000) ** 2).mean(axis=1))
        db = (20 * np.log10(rms + 1e-6)).round(1).tolist()
        (d / 'loud.json').write_text(json.dumps(db), encoding='utf-8')
    print('ok', slug, flush=True)


if __name__ == '__main__':
    want = set(sys.argv[1:])
    for slug, path in videos(new_only=not want):
        if not want or slug in want:
            run(slug, path)
