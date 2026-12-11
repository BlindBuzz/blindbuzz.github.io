"""Feuille contact : les vignettes d'une plage de temps, avec l'heure et le volume sonore sous chaque image.
Usage : py -3 tools/sheet.py <slug> <début> <fin> [pas=1] [colonnes=10] [largeur=192]
        (temps en secondes ou en m:ss)  ->  .tmp/work/<slug>/sheets/<début>-<fin>.png
Barre sous l'image : verte = musique, grise = silence (volume de la seconde).
"""
import sys

from PIL import Image, ImageDraw, ImageFont

from common import FONT, WORK, fmt, load_json


def parse_t(s: str) -> float:
    if ':' in s:
        m, sec = s.split(':')
        return int(m) * 60 + float(sec)
    return float(s)


def main():
    slug = sys.argv[1]
    a, b = parse_t(sys.argv[2]), parse_t(sys.argv[3])
    step = float(sys.argv[4]) if len(sys.argv) > 4 else 1
    cols = int(sys.argv[5]) if len(sys.argv) > 5 else 10
    w = int(sys.argv[6]) if len(sys.argv) > 6 else 192
    d = WORK / slug
    loud = load_json(d / 'loud.json', [])
    times = []
    t = a
    while t <= b:
        times.append(int(t))
        t += step
    h = int(w * 9 / 16)
    cell_h = h + 26
    rows = (len(times) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * w, rows * cell_h), (20, 20, 20))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(FONT, 14)
    for i, t in enumerate(times):
        x, y = (i % cols) * w, (i // cols) * cell_h
        p = d / 't' / f'{t:06d}.jpg'
        if p.exists():
            im = Image.open(p).convert('RGB').resize((w, h))
            sheet.paste(im, (x, y))
        # volume moyen de la seconde (4 mesures / s)
        q = loud[t * 4: t * 4 + 4]
        db = sum(q) / len(q) if q else -120
        level = max(0.0, min(1.0, (db + 50) / 45))
        col = (60, 200, 90) if db > -35 else (110, 110, 110)
        draw.rectangle([x + 2, y + h + 2, x + 2 + int((w - 4) * level), y + h + 8], fill=col)
        draw.text((x + 4, y + h + 9), f'{fmt(t)}  ({t}s)', fill=(255, 255, 255), font=font)
    out = d / 'sheets'
    out.mkdir(exist_ok=True)
    f = out / f'{int(a)}-{int(b)}-{step:g}.png'
    sheet.save(f)
    print(f)


if __name__ == '__main__':
    main()
