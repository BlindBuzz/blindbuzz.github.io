#!/usr/bin/env python3
"""PopBuzz : pour les fiches sans image, propose plusieurs images à trier à l'œil.

Usage : py -3 tools/pop_candidats.py chercher [thème ...]   -> .tmp/work/pop/cand/<thème>/<clé>/<nn>.jpg
        py -3 tools/pop_candidats.py planches [thème ...]   -> .tmp/work/pop/planches/cand-<thème>-<n>.jpg (numéro sous chaque image)
        py -3 tools/pop_candidats.py prendre                -> applique .tmp/work/pop/choix.txt :
            <thème>/<clé> <nn> [gauche haut droite bas]     (recadrage en fractions, facultatif ; UNE image par œuvre ; « thème/clé:nn » = image d'une autre fiche)
Sources : images des bandes-annonces (Cinemeta -> YouTube), TVmaze, AniList, App Store, Steam, articles Wikipédia dans d'autres langues,
et les adresses données à la main dans .tmp/work/pop/cand-urls.txt (« thème/clé | adresse »).
"""
import io
import json
import re
import shutil
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_covers as fc
import pop_images as pi

POP, IMG = pi.POP, pi.IMG
CAND = POP / "cand"
fc.PAUSE_HOTE.update({"i.ytimg.com": 0.05, "api.tvmaze.com": 0.6, "static.tvmaze.com": 0.1})
LANGUES = ("es", "it", "pt", "id", "vi", "tr")
VITE = "--vite" in sys.argv  # sans Wikipédia ni Commons (lents, limités) : à lancer en premier
wiki_pret = {}  # (langue de départ, page) -> images, rempli par lots


def fiches():
    s = {}
    for n in ("ecrans", "jeux", "wiki", "persos", "logos"):
        f = POP / f"trouve-{n}.json"
        if f.exists():
            s |= json.loads(f.read_text(encoding="utf-8"))
    return s


def refus():
    return set(" ".join(x for x in (POP / "refus.txt").read_text(encoding="utf-8").splitlines() if not x.startswith("#")).split())


def manques():
    s, non, ok = fiches(), refus(), set()
    for f in IMG.glob("*/*.jpg"):
        k = f"{f.parent.name}/{f.stem}"
        if k not in non and k.split("~")[0] not in non:
            ok.add(k.split("~")[0])
    return {k: x for k, x in s.items() if x.get("rep") and k not in ok}


# ------------------------------------------------ sources : chacune rend une liste d'adresses
def bandes_annonces(tt, genres=("movie", "series"), combien=3):
    """images prises par YouTube au quart, à la moitié et aux trois quarts de chaque bande-annonce"""
    for g in genres:
        m = pi.fiche_cinemeta(tt, g)
        if m.get("name"):
            v = list(dict.fromkeys([x.get("source") for x in m.get("trailers") or []] + [x.get("ytId") for x in m.get("trailerStreams") or []]))
            return [f"yt:{i}/{n}" for i in v[:combien] if i for n in (1, 2, 3)]
    return []


def par_titre(v):
    """« movie/The Jungle Book/1967 » -> images des bandes-annonces de ce film"""
    g, nom, an = v.split("/")
    r = pi.chercher_cinemeta([nom], int(an), [g])
    if not r:
        print("  Cinemeta ne connaît pas", v, flush=True)
        return []
    return [f"https://images.metahub.space/background/medium/{r[0]}/img", *bandes_annonces(r[0], (g,), 5)]


def tvmaze_fonds(tt):
    d = fc.json_url(f"https://api.tvmaze.com/lookup/shows?imdb={tt}")
    l = fc.json_url(f"https://api.tvmaze.com/shows/{d['id']}/images") if d else None
    return [x["resolutions"]["original"]["url"] for x in l or [] if x.get("type") == "background"][:5]


def anilist_oeuvre(nom):
    q = 'query($s:String){Media(search:$s,type:ANIME){bannerImage characters(sort:[ROLE,FAVOURITES_DESC],perPage:3){nodes{image{large}}}}}'
    fc.attendre_hote("graphql.anilist.co")
    try:
        r = urllib.request.urlopen(urllib.request.Request("https://graphql.anilist.co", data=json.dumps({"query": q, "variables": {"s": nom}}).encode(), headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": fc.UA}), timeout=30)
        m = json.loads(r.read())["data"]["Media"]
    except Exception as e:  # noqa: BLE001
        print("  anilist", nom, repr(e)[:80])
        return []
    return [x for x in [m.get("bannerImage"), *[c["image"]["large"] for c in m["characters"]["nodes"]]] if x]


def app_store(nom):
    d = fc.json_url("https://itunes.apple.com/search?" + urllib.parse.urlencode({"term": nom, "entity": "software", "country": "fr", "limit": 5})) or {}
    net = lambda s: re.sub(r"[^a-z0-9]+", " ", fc.norm(s)).strip()
    for x in d.get("results", []):
        if net(x["trackName"]).startswith(net(nom)):
            return [re.sub(r"/\d+x\d+bb", "/1200x1200bb", u) for u in (x.get("ipadScreenshotUrls") or x.get("screenshotUrls") or [])[:10]]
    return []


def steam(appid, n=8):
    f = ((fc.json_url(f"https://store.steampowered.com/api/appdetails?appids={appid}&l=french") or {}).get(str(appid)) or {}).get("data") or {}
    return [s["path_full"] for s in (f.get("screenshots") or [])[:n]]


def preparer_wiki(depart, pages):
    """image principale des mêmes articles dans plusieurs langues : quelques requêtes pour toutes les pages à la fois"""
    pages = sorted(set(pages))
    for p, (u, *_) in pi.wiki_fr(pages, depart).items():
        if u:
            wiki_pret.setdefault((depart, p), []).append(u)

    def une(lang):
        noms = {}
        for i in range(0, len(pages), 40):
            q = (fc.json_url(f"https://{depart}.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "redirects": 1, "prop": "langlinks", "lllang": lang, "lllimit": 500, "titles": "|".join(pages[i:i + 40])})) or {}).get("query") or {}
            ren = {x["from"]: x["to"] for x in q.get("normalized", []) + q.get("redirects", [])}
            l = {x["title"]: x["langlinks"][0]["*"] for x in q.get("pages", {}).values() if x.get("langlinks")}
            for t in pages[i:i + 40]:
                u = t
                for _ in range(3):
                    u = ren.get(u, u)
                if u in l:
                    noms[t] = l[u]
        im = pi.wiki_fr(sorted(set(noms.values())), lang)
        return {t: im[n][0] for t, n in noms.items() if im.get(n) and im[n][0]}
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(une, LANGUES):
            for t, u in r.items():
                l = wiki_pret.setdefault((depart, t), [])
                if u.split("/")[-1] not in [x.split("/")[-1] for x in l]:
                    l.append(u)


def langues(page, depart="en"):
    return wiki_pret.get((depart, page), [])


def commons(terme, n=5):
    if VITE:
        return []
    d = fc.json_url("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6, "gsrlimit": n, "gsrsearch": terme, "prop": "imageinfo", "iiprop": "url|mime", "iiurlwidth": 960})) or {}
    l = sorted(((d.get("query") or {}).get("pages") or {}).values(), key=lambda x: x.get("index", 99))
    return [x["imageinfo"][0]["thumburl"] for x in l if x.get("imageinfo") and x["imageinfo"][0].get("mime", "").startswith("image/") and x["imageinfo"][0].get("thumburl")]


def donnees(k):
    return [x[1] for x in (pi.lignes("cand-urls.txt") if (POP / "cand-urls.txt").exists() else []) if x[0] == k]


def sources(k, x):
    """« source:valeur » dans cand-src.txt, sinon selon le thème"""
    t = k.split("/")[0]
    src = [y[1] for y in (pi.lignes("cand-src.txt") if (POP / "cand-src.txt").exists() else []) if y[0] == k]
    out = donnees(k)
    for s in src:
        g, v = s.split(":", 1)
        out += {"ba": par_titre, "tt": bandes_annonces, "app": app_store, "steam": steam, "com": commons, "tvm": tvmaze_fonds, "ani": anilist_oeuvre,
                "yt": lambda i: [f"yt:{i}/{n}" for n in (1, 2, 3)], "w": langues, "wfr": lambda p: langues(p, "fr"), "fond": lambda i: [f"https://images.metahub.space/background/medium/{i}/img"]}[g](v)
    if src:
        return out
    if t in ("film", "serie", "anim", "anime") and x.get("tt"):
        out += bandes_annonces(x["tt"], ("movie", "series") if t == "film" else ("series", "movie"))
        if t != "film":
            out += tvmaze_fonds(x["tt"])
    if t == "anime":
        out += anilist_oeuvre(x.get("nom") or x["rep"])
    if t == "jeu":
        out += app_store(x["rep"])
    if t in ("star", "animal", "cuisine", "art", "objet", "monument"):
        out += langues(x.get("page") or x["rep"], "fr") + commons(x["rep"], 5)
    if t == "perso" and str(x.get("manque", "")).startswith("en:"):
        out += langues(x["manque"][3:])
    return out


def octets(u):
    if not u.startswith("yt:"):
        return fc.telecharger(u)
    i, n = u[3:].split("/")
    for q in ("maxres", "sd", "hq"):
        b = fc.telecharger(f"https://i.ytimg.com/vi/{i}/{q}{n}.jpg")
        if b and len(b) > 3000:
            return b
    return None


def sans_bandes(im):
    """retire les bandes noires des images de vidéos"""
    g = im.convert("L").point(lambda v: 255 if v > 22 else 0)
    b = g.getbbox()
    if not b or (b[2] - b[0]) < im.width * .4 or (b[3] - b[1]) < im.height * .4:
        return im
    return im.crop(b)


def chercher(themes):
    m = {k: x for k, x in manques().items() if not themes or k.split("/")[0] in themes or k in themes}
    print(len(m), "fiches", flush=True)
    fait = [0]
    src = [y for y in pi.lignes("cand-src.txt") if y[0] in m] if (POP / "cand-src.txt").exists() else []
    m = {k: x for k, x in m.items() if not (CAND / k).exists()} if VITE else m
    en = [y[1][2:] for y in src if y[1].startswith("w:")]
    fr = [x.get("page") or x["rep"] for k, x in m.items() if k.split("/")[0] in ("star", "animal", "cuisine", "art", "objet", "monument")]
    for dep, l in (("en", en), ("fr", fr)):
        if l and not VITE:
            preparer_wiki(dep, l)
    print("wiki prêt", len(wiki_pret), flush=True)

    def un(kx):
        k, x = kx
        d = CAND / k
        if d.exists() and any(d.iterdir()):
            return
        vus, n = set(), 0
        try:
            l = sources(k, x)
        except Exception as e:  # noqa: BLE001
            print("ERREUR", k, repr(e)[:150], flush=True)
            return
        for u in dict.fromkeys(l):
            b = octets(u)
            if not b or hash(b) in vus:
                continue
            vus.add(hash(b))
            try:
                im = Image.open(io.BytesIO(b))
                if im.mode in ("RGBA", "LA", "P", "PA"):
                    im = im.convert("RGBA")
                    f = Image.new("RGB", im.size, (255, 255, 255))
                    f.paste(im, mask=im.split()[-1])
                    im = f
                im = im.convert("RGB")
                if u.startswith("yt:"):
                    im = sans_bandes(im)
                im.thumbnail((960, 960), Image.LANCZOS)
            except Exception:  # noqa: BLE001
                continue
            d.mkdir(parents=True, exist_ok=True)
            im.save(d / f"{n:02d}.jpg", quality=90)
            n += 1
        fait[0] += 1
        if fait[0] % 20 == 0:
            print(f"{fait[0]}", end=" ", flush=True)
    with ThreadPoolExecutor(10) as p:
        list(p.map(un, m.items()))
    print("\nsans candidat :", " ".join(k for k in m if not (CAND / k).exists()))


def planches(themes):
    par = defaultdict(list)
    m = manques()
    for f in sorted(CAND.glob("*/*/*.jpg")):
        k = f"{f.parent.parent.name}/{f.parent.name}"
        if k in m and (not themes or f.parent.parent.name in themes or k in themes):
            par[f.parent.parent.name].append(f)
    fo = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 13)
    W, H, T, col, lig = 210, 140, 17, 9, 9
    (POP / "planches").mkdir(exist_ok=True)
    for f in (POP / "planches").glob("cand-*.jpg"):
        if not themes or f.stem.split("-")[1] in themes:
            f.unlink()
    for t, l in par.items():
        for k in range(0, len(l), col * lig):
            im = Image.new("RGB", (W * col, (H + T) * lig), (25, 25, 30))
            d = ImageDraw.Draw(im)
            for j, f in enumerate(l[k:k + col * lig]):
                x, y = (j % col) * W, (j // col) * (H + T)
                a = Image.open(f)
                a.thumbnail((W - 4, H - 2))
                im.paste(a, (x + (W - a.width) // 2, y))
                d.text((x + 3, y + H - 1), f"{f.stem} {f.parent.name[:25]}", font=fo, fill=(255, 255, 255))
            im.save(POP / "planches" / f"cand-{t}-{k // (col * lig) + 1:02d}.jpg", quality=85)
        print(t, len(l), "images", -(-len(l) // (col * lig)), "planches")


def prendre():
    """copie les images choisies dans img/ ; la clé sort de refus.txt"""
    pris = set()
    for l in (POP / "choix.txt").read_text(encoding="utf-8").splitlines():
        if not l.strip() or l.startswith("#"):
            continue
        k, n, *c = l.split()
        src = CAND / (n.replace(":", "/") if ":" in n else f"{k}/{n}")
        if not src.with_suffix(".jpg").exists():
            print("  image absente :", l)
            continue
        im = Image.open(src.with_suffix(".jpg"))
        if c:
            g, h, d, b = map(float, c)
            im = im.crop((round(g * im.width), round(h * im.height), round(d * im.width), round(b * im.height)))
        for f in [*IMG.glob(f"{k}.jpg"), *IMG.glob(f"{k}~*.jpg")]:
            f.unlink()
        (IMG / k).parent.mkdir(parents=True, exist_ok=True)
        im.save(IMG / f"{k}.jpg", quality=90)
        pris.add(k)
    r = POP / "refus.txt"
    if not (POP / "refus.avant.txt").exists():
        shutil.copy(r, POP / "refus.avant.txt")
    r.write_text("\n".join(x if x.startswith("#") else " ".join(y for y in x.split() if y.split("~")[0] not in pris) for x in r.read_text(encoding="utf-8").splitlines()) + "\n", encoding="utf-8")
    print(len(pris), "fiches")


if __name__ == "__main__":
    t0 = time.time()
    quoi, *reste = [a for a in sys.argv[1:] if a != "--vite"]
    {"chercher": chercher, "planches": planches}[quoi](reste) if quoi != "prendre" else prendre()
    print(f"{time.time() - t0:.0f} s")
