"""Planche d'images en bonne définition à plusieurs instants (pour lire les titres des révélations).
Usage : py -3 tools/reveals.py <slug> <t1> <t2> ... [--crop x,y,l,h] [--cols 3] [--w 560]
  --crop : ne garder qu'une zone de l'image, en fractions (ex. 0.6,0.2,0.4,0.6 = le tiers droit, au milieu)
  temps en secondes (décimales permises) ou m:ss
  ->  .tmp/work/<slug>/reveals/<t1>-<tn>.png  (chaque case porte son temps en haut à gauche)
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from common import FFMPEG, FONT, WORK, fmt, video_by_slug


def parse_t(s: str) -> float:
    if ':' in s:
        m, sec = s.split(':')
        return int(m) * 60 + float(sec)
    return float(s)


def main():
    args = sys.argv[1:]
    slug = args.pop(0)
    crop = None
    cols = 3
    width = 560
    times = []
    while args:
        a = args.pop(0)
        if a == '--crop':
            crop = [float(x) for x in args.pop(0).split(',')]
        elif a == '--cols':
            cols = int(args.pop(0))
        elif a == '--w':
            width = int(args.pop(0))
        else:
            times.append(parse_t(a))
    path = video_by_slug(slug)
    font = ImageFont.truetype(FONT, 18)
    tiles = []
    with tempfile.TemporaryDirectory() as tmp:
        for t in times:
            f = Path(tmp) / f'{t}.png'
            subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', str(t), '-i', str(path), '-frames:v', '1', str(f)], check=True)
            im = Image.open(f).convert('RGB')
            if crop:
                W, H = im.size
                x, y, w, h = crop
                im = im.crop((int(x * W), int(y * H), int((x + w) * W), int((y + h) * H)))
            im = im.resize((width, max(1, int(im.height * width / im.width))))
            d = ImageDraw.Draw(im)
            label = f'{fmt(t)} ({t:g}s)'
            d.rectangle([0, 0, 12 + len(label) * 10, 26], fill=(0, 0, 0))
            d.text((6, 3), label, fill=(255, 230, 0), font=font)
            tiles.append(im)
    if not tiles:
        sys.exit('aucun temps donné')
    th = max(t.height for t in tiles)
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * width + (cols - 1) * 6, rows * th + (rows - 1) * 6), (40, 40, 40))
    for i, im in enumerate(tiles):
        sheet.paste(im, ((i % cols) * (width + 6), (i // cols) * (th + 6)))
    out = WORK / slug / 'reveals'
    out.mkdir(exist_ok=True)
    f = out / f'{times[0]:g}-{times[-1]:g}{"-crop" if crop else ""}.png'
    sheet.save(f)
    print(f)


if __name__ == '__main__':
    main()
