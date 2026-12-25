"""Égalise le volume des musiques : mesure le volume perçu (LUFS, filtre ebur128 de ffmpeg) de chaque extrait
et écrit dans public/bank/bank.json un « gain » (0..1) que le lecteur multiplie au volume général.
On ne peut que baisser (un <audio> ne monte pas au-delà de 1) : les extraits plus forts que la cible sont baissés,
les plus faibles restent à 1. Mesures gardées dans .tmp/work/loudness.json (on ne remesure que les fichiers changés).

Usage : py -3 tools/loudness.py   (lancé aussi à la fin de build_bank.py)
"""
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor

from common import FFMPEG, ROOT

BANK = ROOT / 'public' / 'bank'
CACHE = ROOT / '.tmp' / 'work' / 'loudness.json'
TARGET = -17.0  # LUFS : environ le volume des extraits les plus calmes (voir la répartition affichée)


def measure(path) -> float | None:
    r = subprocess.run([FFMPEG, '-hide_banner', '-nostats', '-i', str(path), '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    m = re.findall(r'I:\s+(-?[0-9.]+) LUFS', r.stderr)
    return float(m[-1]) if m else None


def boost(path, lufs: float) -> None:
    """Extrait trop faible : on le remonte dans le fichier lui-même (limiteur pour ne pas saturer)"""
    gain = min(14.0, TARGET - lufs)
    tmp = path.with_suffix('.tmp.mp3')
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', str(path), '-af', f'volume={gain:.1f}dB,alimiter=limit=0.89:level=false',
                    '-ac', '2', '-ar', '44100', '-b:a', '128k', str(tmp)], check=True)
    tmp.replace(path)


def mesurer(tracks, cache) -> int:
    """Mesure les fichiers nouveaux ou changés"""
    todo = []
    for t in tracks:
        f = BANK / t['audio']
        st = f.stat()
        key = f'{st.st_size}:{int(st.st_mtime)}'
        if cache.get(t['audio'], {}).get('key') != key:
            todo.append((t['audio'], f, key))
    with ThreadPoolExecutor(8) as ex:
        for (rel, _, key), lufs in zip(todo, ex.map(lambda x: measure(x[1]), todo)):
            cache[rel] = {'key': key, 'lufs': lufs}
    return len(todo)


def run():
    bank = json.loads((BANK / 'bank.json').read_text(encoding='utf-8'))
    tracks = [t for t in bank['tracks'] if t.get('audio')]  # les objets de TimeBuzz n'ont pas de son
    cache = json.loads(CACHE.read_text(encoding='utf-8')) if CACHE.exists() else {}
    n = mesurer(tracks, cache)
    # extraits nettement plus faibles que la cible : remontés dans le fichier, puis remesurés
    weak = [BANK / t['audio'] for t in tracks if cache[t['audio']]['lufs'] is not None and -70 < cache[t['audio']]['lufs'] < TARGET - 1.5]
    with ThreadPoolExecutor(8) as ex:
        list(ex.map(lambda f: boost(f, cache[f'audio/{f.name}']['lufs']), weak))
    if weak:
        print(f'{len(weak)} extraits trop faibles remontés')
        mesurer(tracks, cache)
    CACHE.write_text(json.dumps(cache, indent=0), encoding='utf-8')
    values = []
    for t in tracks:
        lufs = cache.get(t['audio'], {}).get('lufs')
        t.pop('gain', None)
        if lufs is None or lufs < -70:
            continue
        values.append(lufs)
        g = min(1.0, 10 ** ((TARGET - lufs) / 20))
        if g < 0.98:
            t['gain'] = round(max(0.2, g), 3)
    (BANK / 'bank.json').write_text(json.dumps(bank, ensure_ascii=False, indent=1), encoding='utf-8')
    values.sort()
    if values:
        q = lambda p: values[min(len(values) - 1, int(p * len(values)))]
        print(f'volume : {n} mesuré(s) ; LUFS min {values[0]:.1f}, 10 % {q(.1):.1f}, médiane {q(.5):.1f}, 90 % {q(.9):.1f}, max {values[-1]:.1f}'
              f' ; {sum(1 for t in tracks if "gain" in t)} extraits baissés (cible {TARGET} LUFS)')


if __name__ == '__main__':
    run()
