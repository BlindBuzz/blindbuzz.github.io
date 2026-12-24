#!/usr/bin/env python3
"""PopBuzz : logos qui écrivent leur propre nom -> lettres cachées par des pastilles « ? ».

Usage : py -3 tools/pop_masques.py      (relit .tmp/work/pop/masques.txt, repart toujours du logo entier gardé dans src/logos-entiers/)
Ligne : clé | x0 y0 x1 y1 [; autre rectangle…]   (sur 190) ; « garder x0 y0 x1 y1 » = ne garder que ce carré ;
        « cercle cx cy r » = ne garder que ce disque ; « poly x y x y… » = ne garder que ce polygone.
"""
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

POP = Path(__file__).resolve().parent.parent / ".tmp" / "work" / "pop"
IMG, ENTIERS, C = POP / "img" / "logo", POP / "src" / "logos-entiers", 190


def lidl():
    """le logo une couleur n'est pas reconnaissable : formes et couleurs redessinées"""
    im = Image.new("RGB", (1280, 1280), "#0050aa")
    d = ImageDraw.Draw(im)
    d.ellipse((110, 110, 1170, 1170), fill="#fff000", outline="#e60a14", width=62)
    im.resize((640, 640), Image.LANCZOS).save(ENTIERS / "lidl.jpg", quality=92)


def main():
    ENTIERS.mkdir(parents=True, exist_ok=True)
    pris = []
    for l in (POP / "masques.txt").read_text(encoding="utf-8").splitlines():
        if "|" not in l or l.startswith("#"):
            continue
        k, r = [x.strip() for x in l.split("|")]
        src = ENTIERS / f"{k}.jpg"
        if k == "lidl" and not src.exists():
            lidl()
        if not src.exists():
            if not (IMG / f"{k}.jpg").exists():
                print("  pas de logo :", k)
                continue
            shutil.copy(IMG / f"{k}.jpg", src)
        im = Image.open(src).convert("RGB")
        e = im.width / C
        fond = im.getpixel((3, 3))
        for x in filter(None, (y.strip() for y in r.split(";"))):
            m, *v = x.split()
            if m in ("garder", "cercle", "poly"):
                v = [float(y) * e for y in v]
                if m == "garder":
                    im = im.crop(tuple(map(round, v)))
                    continue
                masque = Image.new("L", im.size, 0)
                d = ImageDraw.Draw(masque)
                d.ellipse((v[0] - v[2], v[1] - v[2], v[0] + v[2], v[1] + v[2]), fill=255) if m == "cercle" else d.polygon(v, fill=255)
                im = Image.composite(im, Image.new("RGB", im.size, fond), masque)
                continue
            x0, y0, x1, y1 = [float(y) * e for y in x.split()]
            d = ImageDraw.Draw(im)
            d.rounded_rectangle((x0, y0, x1, y1), radius=min(x1 - x0, y1 - y0) * .22, fill="#8a7fb5")
            h = min(y1 - y0, x1 - x0) * .8
            f = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", max(12, round(h)))
            n = max(1, min(4, round((x1 - x0) / (h * 1.1))))
            for i in range(n):
                d.text((x0 + (i + .5) * (x1 - x0) / n, (y0 + y1) / 2), "?", font=f, fill="white", anchor="mm")
        im.save(IMG / f"{k}.jpg", quality=92)
        pris.append(f"logo/{k}")
    f = POP / "refus.txt"
    f.write_text("\n".join(x if x.startswith("#") else " ".join(y for y in x.split() if y not in pris) for x in f.read_text(encoding="utf-8").splitlines()) + "\n", encoding="utf-8")
    print(len(pris), "logos")


if __name__ == "__main__":
    sys.exit(main())
