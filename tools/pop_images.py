#!/usr/bin/env python3
"""PopBuzz : cherche les images (privées) à partir des listes .tmp/work/pop/*.txt et des œuvres de la banque.

Usage : py -3 tools/pop_images.py [ecrans|jeux|wiki|persos|logos ...]   (tout si rien)
Résultat : .tmp/work/pop/img/<thème>/<clé>[~n].jpg (jusqu'à 960 px) et .tmp/work/pop/trouve.json (source, info, manques).
Déjà téléchargé = pas refait (supprimer l'image pour la refaire). Suite : planches à relire, puis tools/pop.py.
"""
import io
import json
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_covers as fc  # réseau poli, comparaison de titres

RACINE = Path(__file__).resolve().parent.parent
POP = RACINE / ".tmp" / "work" / "pop"
IMG = POP / "img"
fc.UA = "QuizImages/1.0 (projet personnel)"
fc.PAUSE_HOTE.update({"store.steampowered.com": 1.6, "graphql.anilist.co": 4, "api.github.com": 0.5, "www.wikidata.org": 1.5, "static.wikia.nocookie.net": 0.25, "images.metahub.space": 0.15, "upload.wikimedia.org": 0.9, "thumb.wikimedia.org": 0.9})
verrou = threading.Lock()
SUIVI = POP / "trouve.json"
suivi = json.loads(SUIVI.read_text(encoding="utf-8")) if SUIVI.exists() else {}


def noter(cle, **x):
    with verrou:
        suivi[cle] = {**suivi.get(cle, {}), **x}


def garder():
    with verrou:
        SUIVI.write_text(json.dumps(suivi, ensure_ascii=False, indent=0), encoding="utf-8")


def cle_de(theme, reponse):
    return f"{theme}/" + (re.sub(r"[^a-z0-9]+", "-", fc.norm(reponse) or reponse.lower()).strip("-") or "x")


def lignes(nom):
    for l in (POP / nom).read_text(encoding="utf-8").splitlines():
        if l.strip() and not l.startswith("#"):
            yield [x.strip() for x in l.split("|")]


def sauver(octets, cle, n=None, pixels=False):
    img = Image.open(io.BytesIO(octets))
    if getattr(img, "is_animated", False):
        img.seek(0)
    if img.mode in ("RGBA", "LA", "P", "PA"):
        img = img.convert("RGBA")
        fond = Image.new("RGB", img.size, (255, 255, 255))
        fond.paste(img, mask=img.split()[-1])
        img = fond
    else:
        img = img.convert("RGB")
    if pixels and max(img.size) < 500:  # vieux jeux : gros pixels nets
        k = max(1, 700 // max(img.size))
        img = img.resize((img.width * k, img.height * k), Image.NEAREST)
    img.thumbnail((960, 960), Image.LANCZOS)
    f = IMG / f"{cle}{'' if n is None else f'~{n}'}.jpg"
    f.parent.mkdir(parents=True, exist_ok=True)
    img.save(f, "JPEG", quality=90)


def a_deja(cle):
    return (IMG / f"{cle}.jpg").exists() or (IMG / f"{cle}~0.jpg").exists()


def prendre(url, cle, n=None, pixels=False):
    b = fc.telecharger(url)
    if not b:
        return False
    try:
        sauver(b, cle, n, pixels)
        return True
    except Exception as e:  # noqa: BLE001
        noter(cle, erreur=str(e)[:80])
        return False


# ------------------------------------------------ films, séries, animation, animés
THEME_CAT = {"film": "film", "serie": "serie", "dessin-anime": "anim", "anime": "anime"}


def fiche_cinemeta(tt, genre):
    d = fc.json_url(f"https://v3-cinemeta.strem.io/meta/{genre}/{tt}.json")
    return (d or {}).get("meta") or {}


def chercher_cinemeta(noms, annee, genres):
    for genre in genres:
        for nom in noms:
            d = fc.json_url(f"https://v3-cinemeta.strem.io/catalog/{genre}/top/search=" + urllib.parse.quote(nom, safe="") + ".json")
            for m in (d or {}).get("metas", [])[:10]:
                an = fc.annee_de(m.get("releaseInfo") or m.get("year"))
                j = fc.juger([nom], annee, [m.get("name", "")], an)
                if j and j[0] == "sure":
                    return m["id"], genre
    return None


def imdb_wikipedia(cherches):
    """{clé: identifiant IMDb} pour des titres français, par paquets de 50 (articles FR -> Wikidata), même année à un an près"""
    essais = {}  # titre d'article -> [(clé, année)]
    for cle, noms, an, _, genres in cherches:
        for nom in noms[:3]:
            film = [f"{nom} (film)", f"{nom} (film, {an})", f"{nom} (film d'animation)"]
            serie = [f"{nom} (série télévisée)", f"{nom} (série télévisée, {an})", f"{nom} (série télévisée d'animation)", f"{nom} (dessin animé)"]
            for t in [nom, *(film if genres[0] == "movie" else serie)]:
                essais.setdefault(t[:1].upper() + t[1:], []).append((cle, an))
    titres, qid = list(essais), {}
    for i in range(0, len(titres), 50):
        d = fc.json_url("https://fr.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "redirects": 1, "prop": "pageprops", "ppprop": "wikibase_item", "titles": "|".join(titres[i:i + 50])}))
        q = (d or {}).get("query") or {}
        ren = {x["from"]: x["to"] for x in q.get("normalized", []) + q.get("redirects", [])}
        pg = {x["title"]: (x.get("pageprops") or {}).get("wikibase_item") for x in q.get("pages", {}).values()}
        for t in titres[i:i + 50]:
            u = t
            for _ in range(3):
                u = ren.get(u, u)
            if pg.get(u):
                qid[t] = pg[u]
    ids, tt = sorted(set(qid.values())), {}
    for i in range(0, len(ids), 50):
        e = fc.json_url("https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode({"action": "wbgetentities", "format": "json", "props": "claims", "ids": "|".join(ids[i:i + 50])})) or {}
        for q, x in e.get("entities", {}).items():
            c = x.get("claims", {})
            val = lambda p: [y["mainsnak"]["datavalue"]["value"] for y in c.get(p, []) if y["mainsnak"].get("datavalue")]
            v = [y for y in val("P345") if str(y).startswith("tt")]
            if v:
                tt[q] = (v[0], [int(y["time"][1:5]) for p in ("P577", "P580", "P571") for y in val(p)])
    out = {}
    for t, l in essais.items():
        v = tt.get(qid.get(t))
        for cle, an in l:
            if v and cle not in out and (not an or any(abs(a - an) <= 1 for a in v[1])):
                out[cle] = v[0]
    return out


TT = {l.split("|")[0]: l.split("|")[1:] for l in (POP / "ecrans-tt.txt").read_text(encoding="utf-8").splitlines() if l.count("|") == 2} if (POP / "ecrans-tt.txt").exists() else {}


def oeuvre(x):
    cle, noms, annee, tt, genres = x
    if cle in TT:
        tt, genres = TT[cle][0], [TT[cle][1]]
    if a_deja(cle) and suivi.get(cle, {}).get("tt"):
        return
    g = None
    if tt:
        for genre in genres:
            m = fiche_cinemeta(tt, genre)
            if m.get("name"):
                g = (tt, genre, m)
                break
    if not g:
        r = chercher_cinemeta(noms, annee, genres)
        if not r:
            noter(cle, manque="introuvable")
            return
        g = (*r, fiche_cinemeta(*r))
    tt, genre, m = g
    ok = prendre(f"https://images.metahub.space/background/medium/{tt}/img", cle)
    noter(cle, tt=tt, genre=genre, nom=m.get("name"), annee=fc.annee_de(m.get("releaseInfo") or m.get("year")), real=(m.get("director") or [])[:2] if isinstance(m.get("director"), list) else [], **({} if ok else {"manque": "image"}))


def ecrans():
    banque = json.loads((RACINE / "public/bank/bank.json").read_text(encoding="utf-8"))["tracks"]
    web = json.loads((RACINE / ".tmp/work/covers-web.json").read_text(encoding="utf-8"))
    taches, vus = [], set()
    for t in banque:
        th = THEME_CAT.get(t["category"])
        if not th or (th == "film" and t.get("difficulty") == 3 and "western" in (t.get("tags") or [])):
            continue
        cle = cle_de(th, t["title"])
        if cle in vus:
            continue
        vus.add(cle)
        w = web.get(t["id"], {})
        m = re.search(r"tt\d{6,}", w.get("url", "")) if w.get("confiance") == "sure" else None
        genres = ["movie", "series"] if th == "film" else ["series", "movie"]
        if m and "cinemeta-movie" in w.get("source", ""):
            genres = ["movie", "series"]
        noter(cle, rep=t["title"], alias=t.get("aliases") or [], niveau=t.get("difficulty") or 2, an_banque=t.get("year"))
        taches.append((cle, [t["title"], *(t.get("aliases") or [])][:4], t.get("year"), m.group(0) if m else None, genres))
    for th, niv, rep, alias, an, titre in lignes("ecrans.txt"):
        cle = cle_de(th, rep)
        if cle in vus:
            continue
        vus.add(cle)
        noter(cle, rep=rep, alias=[a for a in alias.split(";") if a], niveau=int(niv), an_banque=int(an))
        genres = ["movie", "series"] if th == "film" else ["series"] if th == "serie" else ["movie", "series"]
        taches.append((cle, [titre or rep], int(an), None, genres))
    lot(oeuvre, taches)
    reste = [x for x in taches if suivi[x[0]].get("manque") == "introuvable" and not a_deja(x[0])]
    trouves = imdb_wikipedia(reste)
    print(len(reste), "titres inconnus de Cinemeta,", len(trouves), "retrouvés par Wikipédia", flush=True)

    def second(x):  # Cinemeta ne connaît pas toujours l'œuvre, mais l'image existe
        cle, _, _, _, genres = x
        m = next((m for g in genres if (m := fiche_cinemeta(trouves[cle], g)).get("name")), {})
        ok = prendre(f"https://images.metahub.space/background/medium/{trouves[cle]}/img", cle)
        noter(cle, tt=trouves[cle], nom=m.get("name"), annee=fc.annee_de(m.get("releaseInfo") or m.get("year")), real=(m.get("director") or [])[:2] if isinstance(m.get("director"), list) else [], manque=None if ok else "image")
    lot(second, [x for x in reste if x[0] in trouves])


# ------------------------------------------------ jeux
SYS = {"NES": "Nintendo_-_Nintendo_Entertainment_System", "SNES": "Nintendo_-_Super_Nintendo_Entertainment_System", "N64": "Nintendo_-_Nintendo_64", "GB": "Nintendo_-_Game_Boy",
       "GBC": "Nintendo_-_Game_Boy_Color", "GBA": "Nintendo_-_Game_Boy_Advance", "NDS": "Nintendo_-_Nintendo_DS", "3DS": "Nintendo_-_Nintendo_3DS", "GC": "Nintendo_-_GameCube", "WII": "Nintendo_-_Wii",
       "WIIU": "Nintendo_-_Wii_U", "PS1": "Sony_-_PlayStation", "PS2": "Sony_-_PlayStation_2", "DC": "Sega_-_Dreamcast", "MD": "Sega_-_Mega_Drive_-_Genesis", "SMS": "Sega_-_Master_System_-_Mark_III", "2600": "Atari_-_2600"}
arbres = {}


def github(url):
    """gh = accès du PC à GitHub (limite plus haute) ; lecture seule d'un dépôt public"""
    import subprocess
    r = subprocess.run(["gh", "api", url], capture_output=True, text=True, encoding="utf-8")
    return json.loads(r.stdout) if r.returncode == 0 else {}


def arbre(sys_):
    if sys_ not in arbres:
        f = POP / "src" / f"arbre-{sys_}.json"
        if not f.exists():
            d = github(f"repos/libretro-thumbnails/{SYS[sys_]}/git/trees/master")
            sha = next((t["sha"] for t in d.get("tree", []) if t["path"] == "Named_Snaps"), None)
            l = [t["path"] for t in github(f"repos/libretro-thumbnails/{SYS[sys_]}/git/trees/{sha}").get("tree", [])] if sha else []
            f.write_text(json.dumps(l), encoding="utf-8")
        arbres[sys_] = json.loads(f.read_text(encoding="utf-8"))
    return arbres[sys_]


def retro(cle, sys_, motif):
    simple = lambda s: re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
    m = simple(motif)
    c = [f for f in arbre(sys_) if simple(f).startswith(m)]
    if not c:
        noter(cle, manque=f"introuvable {sys_}")
        return
    c.sort(key=lambda f: (("beta" in f.lower()) + ("proto" in f.lower()) + ("demo" in f.lower()), "(USA" not in f and "(World" not in f, "Rev" in f, len(f)))
    nom = c[0]
    for _ in range(3):
        b = fc.telecharger(f"https://raw.githubusercontent.com/libretro-thumbnails/{SYS[sys_]}/master/Named_Snaps/" + urllib.parse.quote(nom))
        if b and len(b) < 300 and b[:4] != b"\x89PNG":
            nom = b.decode("utf-8", "ignore").strip()  # raccourci vers un autre fichier
            continue
        break
    if not b:
        noter(cle, manque="image")
        return
    sauver(b, cle, pixels=True)
    noter(cle, source=f"{sys_} {nom}")


def steam(cle, nom):
    d = {"items": [{"id": int(nom[1:]), "name": nom}]} if nom[:1] == "#" else fc.json_url("https://store.steampowered.com/api/storesearch/?" + urllib.parse.urlencode({"term": nom, "l": "english", "cc": "FR"}))
    l = (d or {}).get("items", [])
    net = lambda s: re.sub(r"[^a-z0-9]+", " ", fc.norm(re.sub(r"[™®©]", "", s))).strip()
    v = next((i for i in l if net(i["name"]) == net(nom)), None) or next((i for i in l if net(i["name"]).startswith(net(nom))), None)
    if not v:
        noter(cle, manque="Steam : " + ", ".join(i["name"] for i in l[:3]))
        return
    f = ((fc.json_url(f"https://store.steampowered.com/api/appdetails?appids={v['id']}&l=french") or {}).get(str(v["id"])) or {}).get("data") or {}
    s = f.get("screenshots") or []
    n = 0
    for k in ([0, 2, 4] if len(s) >= 5 else range(min(3, len(s)))):
        n += prendre(s[k]["path_full"], cle, n)
    noter(cle, source=f"Steam {v['id']} {v['name']}", annee=fc.annee_de((f.get("release_date") or {}).get("date")), studio=(f.get("developers") or [None])[0], manque=None if n else "image")


def fandom(wiki, titres):
    """{titre: url} : image principale de chaque page"""
    out = {}
    for i in range(0, len(titres), 40):
        d = fc.json_url(f"https://{wiki}.fandom.com/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "redirects": 1, "prop": "pageimages", "pithumbsize": 800, "pilimit": 50, "titles": "|".join(titres[i:i + 40])}))
        q = (d or {}).get("query") or {}
        ren = {x["from"]: x["to"] for x in q.get("normalized", []) + q.get("redirects", [])}
        im = {p["title"]: (p.get("thumbnail") or {}).get("source") for p in q.get("pages", {}).values()}
        for t in titres[i:i + 40]:
            u = t
            for _ in range(3):
                u = ren.get(u, u)
            if im.get(u):
                out[t] = im[u]
    return out


def jeu(x):
    niv, rep, alias, src = x
    cle = cle_de("jeu", rep)
    noter(cle, rep=re.sub(r" \(\d{4}\)$", "", rep), alias=[a for a in alias.split(";") if a], niveau=int(niv))
    if a_deja(cle):
        return
    k, r = src.split(":", 1)
    if CORR.get(cle, "").startswith("st:"):
        k, r = "st", CORR[cle][3:]
    if k == "lr":
        retro(cle, *r.split(":", 1))
    elif k == "st":
        steam(cle, r)
    else:
        w, t = r.split("/", 1)
        u = fandom(w, [t]).get(t)
        if not (u and prendre(u, cle)):
            noter(cle, manque="fandom")


def jeux():
    l = list(lignes("jeux.txt"))
    for s in {x[3].split(":")[1] for x in l if x[3].startswith("lr:")}:
        print(s, len(arbre(s)), end=" | ", flush=True)
    lot(jeu, l)


# ------------------------------------------------ pages Wikipédia
def wiki_en(titres):
    """images des articles anglais, y compris celles des personnages (non libres : usage privé)"""
    return wiki_fr(titres, "en")


def wiki_fr(titres, langue="fr"):
    out = {}
    for i in range(0, len(titres), 40):
        d = fc.json_url(f"https://{langue}.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"pilicense": "any", "action": "query", "format": "json", "redirects": 1, "prop": "pageimages|description", "piprop": "thumbnail", "pithumbsize": 900, "pilimit": 50, "titles": "|".join(titres[i:i + 40])}))
        q = (d or {}).get("query") or {}
        ren = {x["from"]: x["to"] for x in q.get("normalized", []) + q.get("redirects", [])}
        pg = {p["title"]: p for p in q.get("pages", {}).values()}
        for t in titres[i:i + 40]:
            u = t
            for _ in range(3):
                u = ren.get(u, u)
            p = pg.get(u)
            if p and "missing" not in p:
                out[t] = ((p.get("thumbnail") or {}).get("source"), p.get("description"), u)
    return out


CORR = dict(l.split("|") for l in (POP / "pages.txt").read_text(encoding="utf-8").split("\n") if "|" in l) if (POP / "pages.txt").exists() else {}


def wiki():
    taches = []
    for fic, th in (("celebrites.txt", "star"), ("animaux.txt", "animal"), ("cuisine.txt", "cuisine"), ("tableaux.txt", "art"), ("objets.txt", "objet"), ("monuments.txt", "monument")):
        l = [(x + [""] * 4)[:4] for x in lignes(fic)]
        l = [(n, r, a, CORR.get(cle_de(th, r)) or p or r) for n, r, a, p in l]
        pages = wiki_fr([p for *_, p in l if not p.startswith("en:")])
        pages |= {f"en:{t}": v for t, v in wiki_en([p[3:] for *_, p in l if p.startswith("en:")]).items()}
        for niv, rep, alias, page in l:
            cle = cle_de(th, rep)
            url, desc, vrai = pages.get(page or rep, (None, None, None))
            noter(cle, rep=rep, alias=[a for a in alias.split(";") if a], niveau=int(niv), info=desc, page=vrai)
            if a_deja(cle):
                continue
            if url:
                taches.append((url, cle))
            else:
                noter(cle, manque="page ou image")
    lot(lambda x: prendre(*x) or noter(x[1], manque="téléchargement"), taches)


# ------------------------------------------------ personnages
def anilist(noms):
    out = {}
    for i in range(0, len(noms), 6):
        q = "{" + " ".join(f'a{j}: Character(search: {json.dumps(n)}, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {{ name {{ full }} image {{ large }} media(perPage: 1) {{ nodes {{ title {{ romaji }} }} }} }}' for j, n in enumerate(noms[i:i + 6])) + "}"
        fc.attendre_hote("graphql.anilist.co")
        d = {}
        try:
            r = urllib.request.urlopen(urllib.request.Request("https://graphql.anilist.co", data=json.dumps({"query": q}).encode(), headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": fc.UA}), timeout=30)
            d = json.loads(r.read())["data"]
        except urllib.error.HTTPError as e:
            if e.code == 429:  # trop vite : on attend la minute suivante, une fois
                time.sleep(min(62, int(e.headers.get("Retry-After") or 60)))
                out.update(anilist(noms[i:i + 6]) if len(noms) > 6 else {})
                continue
            d = (json.loads(e.read() or b"{}") or {}).get("data") or {}
        for j, n in enumerate(noms[i:i + 6]):
            c = d.get(f"a{j}")
            if c:
                out[n] = (c["image"]["large"], f"{c['name']['full']} / {(c['media']['nodes'] or [{'title': {'romaji': '?'}}])[0]['title']['romaji']}")
    return out


def tvmaze(demandes):
    """« série/personnage » -> image de la fiche du personnage"""
    out, casts = {}, {}
    for d in demandes:
        serie, qui = d.split("/", 1)
        if serie not in casts:
            j = fc.json_url("https://api.tvmaze.com/singlesearch/shows?embed=cast&q=" + urllib.parse.quote(serie)) or {}
            casts[serie] = [x["character"] for x in j.get("_embedded", {}).get("cast", [])]
        c = next((x for x in casts[serie] if fc.norm(qui) in fc.norm(x["name"]) and x.get("image")), None)
        if c:
            out[d] = (c["image"]["original"], c["name"])
    return out


def persos():
    # Fandom refuse les robots : ses personnages viennent d'ailleurs (persos-src.txt, sinon l'article anglais du même nom)
    autres = {x[0]: x[1] for x in lignes("persos-src.txt")}
    l = [x if not x[3].startswith("f:") else [*x[:3], "hp:" + x[3].split("/", 1)[1] if x[3].startswith("f:harrypotter") else autres.get(x[1]) or "en:" + x[3].split("/", 1)[1], x[4]] for x in lignes("personnages.txt")]
    par = {}
    for x in l:
        par.setdefault(x[3].split(":", 1)[0], []).append(x)
    urls = {}
    import csv
    noms = {}
    b = fc.telecharger("https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv")
    for r in csv.DictReader(io.StringIO(b.decode("utf-8"))):
        if r["local_language_id"] == "5":
            noms[fc.norm(r["name"])] = r["pokemon_species_id"]
    for x in par.get("pk", []):
        i = noms.get(fc.norm(x[3][3:]))
        if i:
            urls[x[3]] = (f"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/{i}.png", f"n° {i}")
    sh = fc.json_url("https://cdn.jsdelivr.net/gh/akabab/superhero-api@0.3.0/api/all.json") or []
    for x in par.get("sh", []):
        c = [h for h in sh if h["name"] == x[3][3:]]
        c.sort(key=lambda h: h["biography"]["publisher"] not in ("Marvel Comics", "DC Comics"))
        if c:
            urls[x[3]] = (c[0]["images"]["lg"], c[0]["biography"]["fullName"])
    for n, v in anilist([x[3][3:] for x in par.get("an", [])]).items():
        urls["an:" + n] = v
    hp = {c["name"]: c for c in fc.json_url("https://hp-api.onrender.com/api/characters") or [] if c.get("image")}
    for x in par.get("hp", []):
        c = hp.get({"Tom Riddle": "Lord Voldemort", "Ronald Weasley": "Ron Weasley"}.get(x[3][3:], x[3][3:]))
        if c:
            urls[x[3]] = (c["image"], c["name"])
    for n, v in tvmaze([x[3][3:] for x in par.get("tv", [])]).items():
        urls["tv:" + n] = v
    for t, (u, _, v) in wiki_en([x[3][3:] for x in par.get("en", [])]).items():
        if u:
            urls["en:" + t] = (u, v)
    for t, (u, _, v) in wiki_fr([x[3][2:] for x in par.get("w", [])]).items():
        if u:
            urls["w:" + t] = (u, v)
    taches = []
    for niv, rep, alias, src, oeuvre_ in l:
        cle = cle_de("perso", rep if rep not in ("La Chose",) else rep + " " + oeuvre_)
        noter(cle, rep=rep, alias=[a for a in alias.split(";") if a], niveau=int(niv), oeuvre=oeuvre_)
        if a_deja(cle):
            continue
        if src in urls:
            noter(cle, source=str(urls[src][1]))
            taches.append((urls[src][0], cle))
        else:
            noter(cle, manque=src)
    lot(lambda x: prendre(*x) or noter(x[1], manque="téléchargement"), taches)


# ------------------------------------------------ logos (dessinés ensuite par tools/pop_logos.mjs)
def logos():
    import csv  # noqa: F401
    base = "https://cdn.jsdelivr.net/npm/simple-icons@{}/icons/{}.svg"
    si = {}
    for v in ("16.41.0", "13.21.0", "9.21.0", "5.24.0"):  # anciennes versions : logos retirés depuis
        d = fc.json_url(f"https://cdn.jsdelivr.net/npm/simple-icons@{v}/" + ("data/simple-icons.json" if v[:2] == "16" else "_data/simple-icons.json"))
        si[v] = {fc.norm(i["title"]).replace(" ", ""): i["hex"] for i in (d if isinstance(d, list) else (d or {}).get("icons", []))}
    out = []
    for niv, rep, alias, slug in lignes("marques.txt"):
        cle = cle_de("logo", rep)
        noter(cle, rep=rep, alias=[a for a in alias.split(";") if a], niveau=int(niv))
        if slug.startswith("g:"):
            b, hexa = fc.telecharger(f"https://cdn.jsdelivr.net/gh/gilbarbara/logos@main/logos/{slug[2:]}.svg"), None
        else:
            b = hexa = None
            for v in si:
                b = fc.telecharger(base.format(v, slug))
                if b:
                    hexa = si[v].get(slug) or si[v].get(fc.norm(rep).replace(" ", "")) or "222222"
                    break
        if not b:
            noter(cle, manque=f"logo {slug}")
            continue
        out.append({"cle": cle, "svg": b.decode("utf-8"), "hex": hexa})
    (POP / "src" / "logos.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(len(out), "logos")


def lot(f, l, n=6):
    fait = [0]

    def un(x):
        try:
            f(x)
        except Exception as e:  # noqa: BLE001
            print("ERREUR", x, repr(e)[:150], flush=True)
        fait[0] += 1
        if fait[0] % 50 == 0:
            garder()
            print(f"{fait[0]}/{len(l)}", flush=True)
    with ThreadPoolExecutor(n) as p:
        list(p.map(un, l))
    garder()


if __name__ == "__main__":
    ETAPES = {"ecrans": ecrans, "jeux": jeux, "wiki": wiki, "persos": persos, "logos": logos}
    demande = sys.argv[1:] or list(ETAPES)
    SUIVI = POP / f"trouve-{'-'.join(demande)}.json"  # un fichier par étape : on peut les lancer en même temps
    suivi.clear()
    if SUIVI.exists():
        suivi.update(json.loads(SUIVI.read_text(encoding="utf-8")))
    for e in demande:
        t0 = time.time()
        ETAPES[e]()
        garder()
        manque = {k: v["manque"] for k, v in suivi.items() if v.get("manque") and not a_deja(k)}
        print(f"\n{e} : {len(suivi)} entrées, {len(manque)} manquantes, {time.time() - t0:.0f} s")
        for k, v in manque.items():
            print("  -", k, ":", v)
