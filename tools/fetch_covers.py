#!/usr/bin/env python3
"""Cherche sur internet une image officielle (affiche, jaquette, pochette) pour chaque extrait.

Usage : py -3 tools/fetch_covers.py [--redo id1 id2 ...] [--force] [--only categorie] [--planches]
  - le cache .tmp/work/covers-web.json évite de refaire les extraits déjà traités ;
  - --redo : refait uniquement ces ids ; --force : refait tout ;
  - --planches : ne fait que régénérer les planches de contrôle.
Sources sans clé : iTunes, Cinemeta, TVmaze, Jikan, Wikipédia. Bibliothèque standard + Pillow.
"""
import argparse
import difflib
import io
import json
import re
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RACINE = Path(__file__).resolve().parent.parent
BANQUE = RACINE / "public" / "bank" / "bank.json"
TRAVAIL = RACINE / ".tmp" / "work"
DOSSIER_SURE = TRAVAIL / "covers-web"
DOSSIER_DOUTEUX = TRAVAIL / "covers-web-douteux"
DOSSIER_PLANCHES = TRAVAIL / "covers-sheets"
CACHE = TRAVAIL / "covers-web.json"

UA = "BuzzikCovers/1.0 (projet personnel)"
# secondes minimales entre deux requêtes (Wikipédia répond 429 si on va trop vite)
PAUSE_HOTE = {"api.jikan.moe": 0.45, "itunes.apple.com": 3.2, "en.wikipedia.org": 2.0, "fr.wikipedia.org": 2.0,
              "upload.wikimedia.org": 0.6, "thumb.wikimedia.org": 0.6}
PAUSE_DEFAUT = 0.2
OUVRIERS = 6
MAX_NOMS = 4  # titre + alias essayés

verrou_cache = threading.Lock()
verrou_hotes = threading.Lock()
dernier_appel = {}
hote_mort = {}
compteur_429 = {}
echecs_hote = {}


# ---------------------------------------------------------------- réseau
def attendre_hote(hote):
    """Pause polie par hôte, partagée entre les fils."""
    pas = PAUSE_HOTE.get(hote, PAUSE_DEFAUT)
    with verrou_hotes:
        maintenant = time.time()
        prevu = max(maintenant, dernier_appel.get(hote, 0) + pas)
        dernier_appel[hote] = prevu
    if prevu > maintenant:
        time.sleep(prevu - maintenant)


def telecharger(url, essais=3):
    """Retourne les octets, ou None après échec (404 = pas de réessai)."""
    hote = urllib.parse.urlparse(url).netloc
    for n in range(essais):
        # disjoncteur : un hôte qui ne répond pas est mis de côté 5 minutes
        if hote_mort.get(hote, 0) > time.time():
            return None
        attendre_hote(hote)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=15) as r:
                echecs_hote[hote] = 0
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (404, 400) or (e.code == 403 and "itunes" not in hote):
                return None
            if e.code in (429, 403):  # iTunes répond 403 quand on va trop vite
                try:
                    attente = float(e.headers.get("Retry-After", ""))
                except ValueError:
                    attente = 20 * (n + 1)
                # pause commune à tous les fils pour cet hôte
                with verrou_hotes:
                    dernier_appel[hote] = max(dernier_appel.get(hote, 0), time.time() + min(attente, 30))
                    compteur_429[hote] = compteur_429.get(hote, 0) + 1
            else:
                time.sleep(1.5 * (n + 1))
        except Exception:
            echecs_hote[hote] = echecs_hote.get(hote, 0) + 1
            if echecs_hote[hote] >= 4:
                hote_mort[hote] = time.time() + 300
                echecs_hote[hote] = 0
            time.sleep(1.5 * (n + 1))
    return None


def json_url(url):
    brut = telecharger(url)
    if brut is None:
        return None
    try:
        return json.loads(brut.decode("utf-8"))
    except Exception:
        return None


# ---------------------------------------------------------------- normalisation
ARTICLES = {"le", "la", "les", "l", "the", "un", "une", "a", "an", "des"}


def norm(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = s.replace("&", " and ").replace("’", "'")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    mots = s.split()
    if len(mots) > 1 and mots[0] in ARTICLES:
        mots = mots[1:]
    return " ".join(mots)


def sans_parentheses(s):
    s = re.sub(r"\s*[\(\[][^\)\]]*[\)\]]", "", s or "")
    s = re.sub(r"\s+-\s+.*$", "", s)  # « - Remastered », « - Single Version »
    return s.strip()


def variantes_courtes(s):
    """Partie avant « : » ou « - » (sous-titre retiré)."""
    m = re.split(r"\s*[:–—-]\s+", s or "", maxsplit=1)
    return m[0] if len(m) > 1 else None


def annee_de(v):
    m = re.search(r"(1[89]\d\d|20\d\d)", str(v or ""))
    return int(m.group(1)) if m else None


def annees_ok(a, b):
    return a is None or b is None or abs(a - b) <= 1


def juger(voulus, annee, cand_noms, cand_annee, cand_fin=None):
    """Retourne (confiance, score) ou None. voulus/cand_noms : listes de titres bruts."""
    V = {norm(x) for x in voulus if x}
    C = {norm(x) for x in cand_noms if x}
    V.discard("")
    C.discard("")
    ok_annee = annees_ok(annee, cand_annee)
    if cand_fin and annee and cand_annee and cand_annee - 1 <= annee <= cand_fin + 1:
        ok_annee = True
    if V & C:
        return ("sure" if ok_annee else "douteux", 1.0)
    # variantes sans sous-titre : exige les deux années connues et compatibles
    V2 = {norm(variantes_courtes(x)) for x in voulus if x and variantes_courtes(x)}
    C2 = {norm(variantes_courtes(x)) for x in cand_noms if x and variantes_courtes(x)}
    if annee and cand_annee and ok_annee and ((V2 & C) or (V & C2) or (V2 & C2 - {""})):
        return ("sure", 0.95)
    meilleur = 0.0
    for v in V:
        for c in C:
            meilleur = max(meilleur, difflib.SequenceMatcher(None, v, c).ratio())
    if meilleur >= 0.8:
        return ("douteux", meilleur)
    return None


# ---------------------------------------------------------------- sources
# Chaque source reçoit (piste, noms) et retourne une liste de candidats :
# {noms:[...], annee, fin, url, source, trouve}
def src_itunes(p, noms):
    out = []
    artiste = p.get("artist") or ""
    requetes = [f"{p['title']} {artiste}".strip()]
    if artiste:
        requetes.append(p["title"])
    for terme in requetes:
        url = ("https://itunes.apple.com/search?" +
               urllib.parse.urlencode({"term": terme, "entity": "song", "country": "FR", "limit": 10}))
        d = json_url(url)
        for r in (d or {}).get("results", []):
            art = r.get("artworkUrl100")
            if not art:
                continue
            out.append({
                "noms": [sans_parentheses(r.get("trackName", "")), r.get("trackName", "")],
                "artiste": r.get("artistName", ""),
                "annee": annee_de(r.get("releaseDate")),
                "url": re.sub(r"\d+x\d+bb", "600x600bb", art),
                "source": "itunes",
                "trouve": f"{r.get('trackName')} - {r.get('artistName')} ({annee_de(r.get('releaseDate'))})",
            })
        if out:
            break
    return out


def artiste_ok(p, cand):
    voulus = [p.get("artist")] + [a for a in p.get("aliases", [])]
    c = norm(cand)
    for v in voulus:
        n = norm(v or "")
        if n and (n in c or c in n):
            return True
    return False


def src_cinemeta(genre):
    def f(p, noms):
        out = []
        for nom in noms:
            url = (f"https://v3-cinemeta.strem.io/catalog/{genre}/top/search=" +
                   urllib.parse.quote(nom, safe="") + ".json")
            d = json_url(url)
            for m in (d or {}).get("metas", [])[:8]:
                if not m.get("poster"):
                    continue
                info = str(m.get("releaseInfo") or m.get("year") or "")
                ans = re.findall(r"(?:1[89]|20)\d\d", info)
                debut = int(ans[0]) if ans else None
                fin = int(ans[-1]) if ans else None
                out.append({
                    "noms": [m.get("name", "")], "annee": debut, "fin": fin,
                    "url": m["poster"], "source": f"cinemeta-{genre}",
                    "trouve": f"{m.get('name')} ({info})",
                })
            if any(juger(noms, p.get("year"), c["noms"], c["annee"], c["fin"]) == ("sure", 1.0) for c in out):
                break
        return out
    return f


def src_tvmaze(p, noms):
    out = []
    for nom in noms:
        d = json_url("https://api.tvmaze.com/search/shows?q=" + urllib.parse.quote(nom, safe=""))
        for r in (d or [])[:6]:
            s = r.get("show", {})
            img = (s.get("image") or {}).get("original")
            if not img:
                continue
            a = annee_de(s.get("premiered"))
            fin = annee_de(s.get("ended")) or a
            out.append({"noms": [s.get("name", "")], "annee": a, "fin": fin, "url": img,
                        "source": "tvmaze", "trouve": f"{s.get('name')} ({a})"})
        if any(juger(noms, p.get("year"), c["noms"], c["annee"], c["fin"]) == ("sure", 1.0) for c in out):
            break
    return out


def src_jikan(p, noms):
    out = []
    for nom in noms:
        d = json_url("https://api.jikan.moe/v4/anime?limit=6&q=" + urllib.parse.quote(nom, safe=""))
        for a in (d or {}).get("data", []):
            img = (a.get("images", {}).get("jpg", {}) or {}).get("large_image_url")
            if not img:
                continue
            titres = [a.get("title"), a.get("title_english"), a.get("title_japanese")]
            titres += [t.get("title") for t in a.get("titles", [])]
            titres = [t for t in titres if t]
            an = a.get("year") or annee_de(((a.get("aired") or {}).get("from")))
            out.append({"noms": titres, "annee": an, "url": img, "source": "jikan",
                        "trouve": f"{a.get('title')} ({an})"})
        if any(juger(noms, p.get("year"), c["noms"], c["annee"]) == ("sure", 1.0) for c in out):
            break
    return out


def src_wikipedia(lang, suffixe, n=2):
    def f(p, noms):
        out = []
        for nom in noms[:n]:
            q = f"{nom} {suffixe}".strip()
            url = (f"https://{lang}.wikipedia.org/w/api.php?" + urllib.parse.urlencode({
                "action": "query", "format": "json", "generator": "search", "gsrsearch": q,
                "gsrlimit": 6, "prop": "pageimages", "piprop": "thumbnail", "pithumbsize": 600,
                "redirects": 1}))
            d = json_url(url)
            pages = ((d or {}).get("query") or {}).get("pages", {})
            for pg in sorted(pages.values(), key=lambda x: x.get("index", 99)):
                th = (pg.get("thumbnail") or {}).get("source")
                if not th:
                    continue
                titre = pg.get("title", "")
                out.append({"noms": [sans_parentheses(titre)], "annee": annee_de(
                    " ".join(re.findall(r"\(([^)]*)\)", titre))), "url": th,
                    "source": f"wikipedia-{lang}", "trouve": titre})
            if any(juger(noms, p.get("year"), c["noms"], c["annee"]) == ("sure", 1.0) for c in out):
                break
        return out
    return f


CHAINES = {
    "chanson": [src_itunes],
    "film": [src_cinemeta("movie"), src_cinemeta("series")],
    "dessin-anime": [src_cinemeta("series"), src_cinemeta("movie"), src_tvmaze],
    "serie": [src_tvmaze, src_cinemeta("series")],
    "anime": [src_jikan, src_cinemeta("series"), src_tvmaze],
    "jeu-video": [src_wikipedia("en", "video game"), src_wikipedia("fr", "jeu vidéo", 1)],
    "tv": [src_wikipedia("fr", "")],
}


# ---------------------------------------------------------------- traitement
def sauver_image(octets, chemin):
    img = Image.open(io.BytesIO(octets))
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        fond = Image.new("RGB", img.size, (255, 255, 255))
        fond.paste(img, mask=img.split()[-1])
        img = fond
    else:
        img = img.convert("RGB")
    if img.width > 600:
        img = img.resize((600, round(img.height * 600 / img.width)), Image.LANCZOS)
    chemin.parent.mkdir(parents=True, exist_ok=True)
    img.save(chemin, "JPEG", quality=85)


def traiter(p):
    cat = p["category"]
    noms = [p["title"]] + [a for a in p.get("aliases", []) if a != p["title"]]
    noms = noms[:MAX_NOMS]
    annee = p.get("year")
    meilleur = None  # (rang, confiance, cand)
    for source in CHAINES[cat]:
        try:
            cands = source(p, noms)
        except Exception as e:  # une source qui plante ne bloque pas les autres
            cands = []
        for c in cands:
            if cat == "chanson":
                if not artiste_ok(p, c.get("artiste", "")):
                    continue
            j = juger(noms, annee, c["noms"], c["annee"], c.get("fin"))
            if not j:
                continue
            rang = (j[0] == "sure", j[1])
            if meilleur is None or rang > meilleur[0]:
                meilleur = (rang, j[0], c)
        if meilleur and meilleur[1] == "sure":
            break
    if not meilleur:
        return {"introuvable": "aucun candidat correspondant"}
    _, conf, c = meilleur
    octets = telecharger(c["url"])
    if octets is None and "/poster/small/" in c["url"]:
        pass
    try:
        if octets is None:
            raise ValueError("téléchargement impossible")
        dossier = DOSSIER_SURE if conf == "sure" else DOSSIER_DOUTEUX
        sauver_image(octets, dossier / f"{p['id']}.jpg")
    except Exception as e:
        return {"introuvable": f"image inutilisable ({e}) : {c['url']}"}
    return {"source": c["source"], "url": c["url"], "trouvé": c["trouve"], "confiance": conf}


def ecrire_cache(cache):
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE.with_suffix(".tmp")
    tmp.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(CACHE)


# ---------------------------------------------------------------- planches
def police(taille):
    for nom in ("arial.ttf", "segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(nom, taille)
        except Exception:
            pass
    return ImageFont.load_default()


def couper(txt, f, largeur, d):
    while txt and d.textlength(txt, font=f) > largeur:
        txt = txt[:-1]
    return txt


def faire_planches(pistes, cache):
    DOSSIER_PLANCHES.mkdir(parents=True, exist_ok=True)
    for ancien in DOSSIER_PLANCHES.glob("*.jpg"):
        ancien.unlink()
    COL, LIG = 8, 5
    LC, HC, HT = 150, 225, 34
    f = police(11)
    groupes = {}
    for p in pistes:
        e = cache.get(p["id"])
        if not e or "confiance" not in e:
            continue
        groupes.setdefault((p["category"], e["confiance"]), []).append(p)
    chemins = []
    for (cat, conf), liste in sorted(groupes.items()):
        dossier = DOSSIER_SURE if conf == "sure" else DOSSIER_DOUTEUX
        for n in range(0, len(liste), COL * LIG):
            lot = liste[n:n + COL * LIG]
            lignes = (len(lot) + COL - 1) // COL
            planche = Image.new("RGB", (COL * (LC + 4), lignes * (HC + HT + 4)), (30, 30, 30))
            d = ImageDraw.Draw(planche)
            for i, p in enumerate(lot):
                x, y = (i % COL) * (LC + 4) + 2, (i // COL) * (HC + HT + 4) + 2
                try:
                    im = Image.open(dossier / f"{p['id']}.jpg").convert("RGB")
                    im.thumbnail((LC, HC))
                    planche.paste(im, (x + (LC - im.width) // 2, y + (HC - im.height) // 2))
                except Exception:
                    d.rectangle([x, y, x + LC, y + HC], outline=(200, 0, 0))
                marque = "? " if conf == "douteux" else ""
                an = p.get("year") or ""
                d.text((x, y + HC + 2), couper(marque + p["title"], f, LC, d), fill=(255, 255, 255), font=f)
                d.text((x, y + HC + 16), f"{an}  {p['id'][:18]}", fill=(255, 200, 0) if marque else (170, 170, 170), font=f)
            suffixe = "-douteux" if conf == "douteux" else ""
            chemin = DOSSIER_PLANCHES / f"{cat}{suffixe}-{n // (COL * LIG) + 1}.jpg"
            planche.save(chemin, "JPEG", quality=82)
            chemins.append(chemin)
    return chemins


# ---------------------------------------------------------------- principal
def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--redo", nargs="*", default=[])
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", help="limiter à une catégorie")
    ap.add_argument("--planches", action="store_true", help="seulement régénérer les planches")
    a = ap.parse_args()

    pistes = json.loads(BANQUE.read_text(encoding="utf-8"))["tracks"]
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    cibles = [p for p in pistes if p["category"] in CHAINES and (not a.only or p["category"] == a.only)]

    if not a.planches:
        todo = [p for p in cibles if a.force or p["id"] in a.redo or p["id"] not in cache]
        for p in todo:  # on retire les anciennes images avant de refaire
            for dos in (DOSSIER_SURE, DOSSIER_DOUTEUX):
                (dos / f"{p['id']}.jpg").unlink(missing_ok=True)
        print(f"{len(todo)} extraits à traiter sur {len(cibles)}", flush=True)
        fait = [0]

        def tache(p):
            try:
                res = traiter(p)
            except Exception as e:
                res = {"introuvable": f"erreur interne : {e}"}
            with verrou_cache:
                cache[p["id"]] = res
                ecrire_cache(cache)
                fait[0] += 1
                if fait[0] % 25 == 0:
                    print(f"  {fait[0]}/{len(todo)}", flush=True)

        with ThreadPoolExecutor(OUVRIERS) as ex:
            list(ex.map(tache, todo))

    chemins = faire_planches(pistes, cache)

    cats = ["chanson", "jeu-video", "film", "dessin-anime", "anime", "serie", "tv"]
    print(f"\n{'categorie':<14}{'total':>6}{'sure':>6}{'douteux':>9}{'introuvable':>13}")
    tot = [0, 0, 0, 0]
    for c in cats:
        ids = [p["id"] for p in pistes if p["category"] == c]
        s = sum(1 for i in ids if cache.get(i, {}).get("confiance") == "sure")
        d = sum(1 for i in ids if cache.get(i, {}).get("confiance") == "douteux")
        n = sum(1 for i in ids if "introuvable" in cache.get(i, {}))
        print(f"{c:<14}{len(ids):>6}{s:>6}{d:>9}{n:>13}")
        for k, v in enumerate((len(ids), s, d, n)):
            tot[k] += v
    print(f"{'TOTAL':<14}{tot[0]:>6}{tot[1]:>6}{tot[2]:>9}{tot[3]:>13}")
    print(f"\n{len(chemins)} planches dans {DOSSIER_PLANCHES}")


if __name__ == "__main__":
    main()
