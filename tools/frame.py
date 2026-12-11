"""Image en haute définition à un instant précis (pour lire un titre écrit à l'écran).
Usage : py -3 tools/frame.py <slug> <temps> [largeur=1280]   (temps en s ou m:ss)
        ->  .tmp/work/<slug>/frames/<temps>.jpg
Plusieurs instants d'un coup : py -3 tools/frame.py <slug> 12 45.5 1:20 ... (largeur par défaut)
"""
import subprocess
import sys

from common import FFMPEG, WORK, video_by_slug


def parse_t(s: str) -> float:
    if ':' in s:
        m, sec = s.split(':')
        return int(m) * 60 + float(sec)
    return float(s)


def main():
    slug = sys.argv[1]
    args = sys.argv[2:]
    width = 1280
    if len(args) == 2 and args[1].isdigit() and int(args[1]) >= 320 and ':' not in args[0]:
        # ancienne forme « <temps> <largeur> »
        width = int(args[1])
        args = args[:1]
    path = video_by_slug(slug)
    out = WORK / slug / 'frames'
    out.mkdir(parents=True, exist_ok=True)
    for a in args:
        t = parse_t(a)
        f = out / f'{t:07.1f}.jpg'
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', str(t), '-i', str(path), '-frames:v', '1', '-vf', f'scale={width}:-2', '-q:v', '3', str(f)], check=True)
        print(f)


if __name__ == '__main__':
    main()
