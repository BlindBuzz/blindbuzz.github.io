"""Fusionne les extraits.json de toutes les vidéos dans la banque du site (public/bank/).

Usage : py -3 tools/build_bank.py [--dry]     (--dry : rapport seulement, rien n'est découpé ni écrit)

- Doublons : une œuvre = un seul extrait, SAUF si le morceau est différent (« Cantina Band » ≠ « Thème principal »).
  Un morceau vide ou générique (« thème principal », « générique », « main theme »…) compte comme le même morceau.
- On garde l'extrait le plus fiable (confiance, puis durée d'écoute), on réunit les alias de tous les doublons.
- Audio : de `debut` à `fin`, MP3 128 kb/s, petit fondu ; jaquette : image `image` recadrée (`cover_crop`).
- Les extraits déjà dans la banque gardent leur identifiant (les blind tests enregistrés restent valables).
- Corrections à la main : .tmp/work/corrections.json  { "<id>": { "title": "…", "difficulty": 2, … } , "<id>": null (= retirer) }
- Rapport : .tmp/work/fusion.txt
"""
import json
import math
import re
import shutil
import subprocess
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

from common import FFMPEG, ROOT, VIDEOS, WORK, fmt, load_json, slugify, video_by_name, videos
from similar import fingerprint, similarity

BANK = ROOT / 'public' / 'bank'
DRY = '--dry' in sys.argv
CONF_RANK = {'sure': 0, 'probable': 1, 'incertain': 2}
GENERIC = re.compile(r'^(le |la |l )?(theme|theme principal|main theme|main title|generique|generique de debut|generique de fin|musique|bande originale|ost|soundtrack|intro|titre|publicite)?$')
GENERIC_START = re.compile(r'^(theme|generique|main theme|main title|publicite)\b')
# Vidéos où les morceaux n'étaient pas écrits à l'écran : les sous-agents les ont devinés de mémoire -> on ne s'y fie pas
UNTRUSTED_SONGS = {'blind-test-series-et-films-cultes-releve-le-defi-des-60-extr', 'blind-test-60-musiques-a-reconnaitre-en-8-secondes'}
TRUSTED_ANYWAY = {'sweden'}  # lu sur la pochette (Minecraft)
# Même morceau sous deux noms
SAME_SONG = {'you ve got a friend in me': 'je suis ton ami'}
# Œuvres où les extraits « sans nom de morceau » sont le thème principal, différent du morceau nommé
# (ex. Star Wars : thème principal ≠ Cantina Band ; Mamma Mia : la chanson « Mamma Mia » ≠ « Slipping Through My Fingers »)
UNNAMED_IS_OTHER = {'star wars', 'kill bill', 'shrek', 'mamma mia', 'la land', 'seigneur des anneaux', 'hunger games'}
SAME_AUDIO = 0.6


def norm(s: str | None) -> str:
    s = unicodedata.normalize('NFD', (s or '').lower()).encode('ascii', 'ignore').decode()
    s = re.sub(r'&', ' et ', s)
    s = re.sub(r'[^a-z0-9]+', ' ', s).strip()
    s = re.sub(r'^(le|la|les|l|un|une|the|a)\s+', '', s)
    return s


REPLIQUE = 'replique'  # morceau « Réplique » = quelqu'un parle (vidéos qui l'écrivent à l'écran) -> kind: "replique"


def theme_key(e) -> str:
    m = norm(re.sub(r'\(.*?\)', '', e.get('morceau') or ''))
    m = SAME_SONG.get(m, m)
    if GENERIC.match(m) or GENERIC_START.match(m):
        return ''
    t = norm(e.get('titre'))
    if t and len(t) >= 4 and t in m:  # « Thème de la Panthère rose », « James Bond Theme »
        return ''
    return m


# Même œuvre rangée dans deux catégories selon la vidéo -> une seule catégorie (les homonymes Batman, One Piece, Sherlock Holmes restent séparés)
SAME_CATEGORY = {'maya l abeille': 'dessin-anime', 'princesse mononoke': 'anime', 'panthere rose': 'film', 'shrek': 'dessin-anime',
                 'mission impossible': 'film', 'mortal kombat': 'jeu-video', 'tetris': 'jeu-video'}


def clean(e):
    """Corrige ce qu'on sait des sorties des sous-agents"""
    e['categorie'] = SAME_CATEGORY.get(norm(e.get('titre')), e['categorie'])
    if e['_slug'] in UNTRUSTED_SONGS:
        m = norm(e.get('morceau'))
        if m and m not in TRUSTED_ANYWAY and not m.startswith('generique'):
            e['morceau'] = ''
        # « probable » ne portait que sur le morceau deviné : le titre, lui, était lu à l'écran
        if e.get('confiance') == 'probable' and 'morceau' in (e.get('note') or '').lower():
            e['confiance'] = 'sure'
    return e


# Titres courts qui ne doivent PAS absorber les titres plus longs (œuvres différentes, musiques différentes)
NOT_SAME = {'mission', 'labyrinthe', 'rocky', 'blood', 'batman', 'dune', 'avengers', 'black panther', 'aventures de tintin',
            'last of us', 'animal crossing', 'legend of zelda', 'dragon ball', 'experts', 'bronzes', 'lilo et stitch', 'god of war',
            # vague 3 (13/12/2026) : suites de super-héros, sagas d'horreur, jeux Pokémon (chaque film / jeu est une œuvre à part)
            'thor', 'spider man', 'spiderman', 'iron man', 'wonder woman', 'captain america', 'x men', 'superman', 'hulk',
            'guardians of the galaxy', 'les gardiens de la galaxie', 'pokemon', 'halloween', 'scream', 'saw', 'conjuring',
            'annabelle', 'insidious', 'destination finale', 'paranormal activity', 'evil dead', 'massacre a la tronconneuse'}


def same_work(a: str, b: str) -> bool:
    """« Harry Potter » = « Harry Potter à l'école des sorciers » ; mais « Dragon Ball » ≠ « Dragon Ball Z », « Toy Story » ≠ « Toy Story 2 »"""
    if a == b:
        return True
    if ' @ ' in a or ' @ ' in b:  # chansons : titre et artiste exacts
        return False
    short, long_ = sorted((a, b), key=len)
    if short in NOT_SAME or len(short) < 4 or not long_.startswith(short + ' '):
        return False
    rest = long_[len(short) + 1:]
    if len(rest) < 4:  # « Dragon Ball Z », « Toy Story 2 »
        return False
    if re.match(r'^([0-9]+|[ivx]+)\b', rest):  # « Rocky 2 », « Shrek III »
        return False
    return True


def accept_song(song: str | None) -> bool:
    m = norm(song)
    return bool(m) and not GENERIC.match(m) and not re.match(r'^(opening|ending|op|ed|theme|generique)\b', m) and len(m) >= 3


def load_all():
    order = [s for s, _ in videos()]
    items = []
    for d in sorted(WORK.iterdir(), key=lambda p: order.index(p.name) if p.name in order else 999):
        data = load_json(d / 'extraits.json')
        if not data:
            continue
        info = load_json(d / 'info.json', {})
        video = video_by_name(info.get('file', data.get('video', '')))
        for e in data.get('extraits', []):
            items.append(clean({**e, '_slug': d.name, '_video': video, '_crop': data.get('cover_crop')}))
    return items


def main_title(group) -> str:
    """Titre le plus fréquent du groupe (le plus court en cas d'égalité) : « Star Wars » plutôt que « Star Wars : L'Empire contre-attaque »"""
    count = {}
    for e in group:
        count[norm(e['titre'])] = count.get(norm(e['titre']), 0) + 1
    return min(count, key=lambda k: (-count[k], len(k)))


DEJA = set()  # extraits déjà dans la banque : une nouvelle vidéo ajoute, elle ne remplace pas un son en place


def pick_best(group):
    mt = main_title(group)
    return sorted(group, key=lambda e: (f"{e['_video'].name}@{float(e['debut']):g}" not in DEJA, CONF_RANK.get(e.get('confiance'), 3), norm(e['titre']) != mt, -(float(e['revelation']) - float(e['debut']))))[0]


_loud = {}


def silences(e) -> list[tuple[float, float]]:
    """Blancs de plus d'1,5 s (< -60 dB) entre debut et fin, en secondes relatives au début de l'extrait"""
    if e['_slug'] not in _loud:
        _loud[e['_slug']] = load_json(WORK / e['_slug'] / 'loud.json', [])
    db = _loud[e['_slug']]
    a, b = float(e['debut']), float(e['fin'])
    lo, hi = int(a * 4), int(b * 4)
    q = [i < len(db) and (db[i] is None or db[i] < -60) for i in range(lo, hi + 1)]
    for k in range(1, len(q) - 1):  # un « tic » de compte à rebours isolé au milieu d'un blanc compte comme du blanc
        if not q[k] and q[k - 1] and q[k + 1]:
            q[k] = True
    out, start = [], None
    for i in range(lo, hi + 1):
        quiet = q[i - lo]
        if quiet and start is None:
            start = i
        if (not quiet or i == int(b * 4)) and start is not None:
            s0, s1 = start / 4 - a, i / 4 - a
            if s1 - s0 >= 1.5 and s0 > 0.5 and s1 < b - a - 0.5:  # seulement les blancs au milieu
                out.append((s0 + 0.25, s1 - 0.25))
            start = None
    return out


# partie de chaque extrait où il n'y a QUE de la musique (sans compte à rebours ni voix qui donne la réponse), en secondes de la vidéo :
# { "video@debut": [de, a] } (rempli quand le découpage de la vidéo ne suffit pas ; `debut` reste la clé de l'extrait, ne pas le changer)
MUSIQUE = load_json(WORK / 'musique.json', {})
BOUCLE_MIN = 10.0  # plus court : on répète le passage dans le fichier…
BOUCLE_DUREE = 15.0  # …jusqu'à cette durée au moins (ensuite le lecteur reprend au début)


def musique(e):
    return MUSIQUE.get(f"{e['_video'].name}@{float(e['debut']):g}") or e.get('musique')


def cut_audio(e, out: Path):
    m = musique(e)
    if m:
        a, b = m
        d = b - a
        n = 1 if d >= BOUCLE_MIN else math.ceil(BOUCLE_DUREE / d)
        fin = 0.8 if n == 1 else 0.12  # répété : raccord court
        fc = (f'[0:a]atrim=0:{d:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st={d - fin:.3f}:d={fin},asplit={n}' + ''.join(f'[p{i}]' for i in range(n)) + ';'
              + ''.join(f'[p{i}]' for i in range(n)) + f'concat=n={n}:v=0:a=1[o]')
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', f'{a:.3f}', '-t', f'{d + 0.05:.3f}', '-i', str(e['_video']), '-vn', '-filter_complex', fc,
                        '-map', '[o]', '-ac', '2', '-ar', '44100', '-b:a', '128k', str(out)], check=True)
        return
    a, b = float(e['debut']), float(e['fin'])
    dur = b - a
    gaps = silences(e)
    if gaps:  # on retire les blancs du milieu (ex. génériques de dessins animés : 8 s, 4 s de blanc, puis la suite)
        keep, t0 = [], 0.0
        for s0, s1 in gaps:
            keep.append((t0, s0))
            t0 = s1
        keep.append((t0, dur))
        parts = ''.join(f'[0:a]atrim={x:.2f}:{y:.2f},asetpts=PTS-STARTPTS[p{i}];' for i, (x, y) in enumerate(keep))
        dur = sum(y - x for x, y in keep)
        fc = parts + ''.join(f'[p{i}]' for i in range(len(keep))) + f'concat=n={len(keep)}:v=0:a=1,afade=t=in:d=0.15,afade=t=out:st={max(0, dur - 0.8):.2f}:d=0.8[o]'
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', f'{a:.2f}', '-t', f'{b - a:.2f}', '-i', str(e['_video']), '-vn', '-filter_complex', fc,
                        '-map', '[o]', '-ac', '2', '-ar', '44100', '-b:a', '128k', str(out)], check=True)
        return
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', f'{a:.2f}', '-t', f'{dur:.2f}', '-i', str(e['_video']), '-vn', '-ac', '2', '-ar', '44100',
                    '-af', f'afade=t=in:d=0.15,afade=t=out:st={max(0, dur - 0.8):.2f}:d=0.8', '-b:a', '128k', str(out)], check=True)


def make_cover(e, out: Path):
    t = float(e.get('image') or (float(e['revelation']) + 1.5))
    vf = 'scale=480:-2'
    c = e.get('_crop')
    if c:
        vf = f'crop=iw*{c[2]}:ih*{c[3]}:iw*{c[0]}:ih*{c[1]},scale=480:-2'
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', str(e['_video']), '-frames:v', '1', '-vf', vf, '-q:v', '4', str(out)], check=True)


def difficulty_from_popularity(tracks: list, pop: dict, corrections: dict) -> str:
    """Note de difficulté = 60 % popularité réelle + 40 % avis de l'IA (demande de Gabin, 14/12/2026).

    Popularité classée DANS chaque catégorie (un jeu n'a pas autant de visites Wikipédia qu'un film) :
    le quart le plus connu -> 1, le quart le moins connu -> 3, le reste -> 2.
    Pour un morceau secondaire d'une œuvre (musique de scène de Star Wars…), la popularité est celle de l'œuvre :
    on ne le rend jamais plus facile que l'avis de l'IA. Une difficulté écrite dans corrections.json reste prioritaire.
    Ensuite, sur le site, les vraies parties corrigent encore la note (src/difficulty.ts).
    """
    import math
    by_cat: dict[str, list] = {}
    for t in tracks:
        sc = (pop.get(t['id']) or {}).get('score')
        if sc:
            by_cat.setdefault(t['category'], []).append((math.log1p(sc), t['id']))
    rank: dict[str, float] = {}
    for cat, lst in by_cat.items():
        lst.sort()
        for i, (_, tid) in enumerate(lst):
            rank[tid] = (i + 0.5) / len(lst)  # 0 = la moins connue de sa catégorie, 1 = la plus connue
    main_song = re.compile(r'th[eè]me|g[ée]n[ée]rique|main|title|opening|intro', re.I)
    changed = measured = 0
    for t in tracks:
        if t['id'] not in rank:
            continue
        measured += 1
        t['popularity'] = round(rank[t['id']] * 100)
        if 'difficulty' in (corrections.get(t['id']) or {}):
            continue
        ai = t['difficulty']
        pd = 1 if rank[t['id']] >= 0.75 else 3 if rank[t['id']] < 0.25 else 2
        d = int(0.6 * pd + 0.4 * ai + 0.5)
        if t['category'] != 'chanson' and t.get('song') and (t.get('themes') or 0) > 1 and not main_song.search(t['song']):
            d = max(d, ai)
        if d != ai:
            changed += 1
        t['difficulty'] = d
    return f'popularité réelle : {measured}/{len(tracks)} extraits mesurés, {changed} difficultés changées'


def main():
    items = load_all()
    old = load_json(BANK / 'bank.json', {'tracks': []})
    old_real = [t for t in old.get('tracks', []) if not t.get('demo')]
    corrections = load_json(WORK / 'corrections.json', {})
    # sous-genres (tools/TAGS-CONSIGNES.md) : .tmp/work/tags-*.json = {id: [tags]}
    tags = {}
    for f in sorted(WORK.glob('tags-*.json')):
        for k, v in load_json(f, {}).items():
            tags[k] = list(dict.fromkeys([*(tags.get(k) or []), *v]))
    report = []

    # ---- regroupement par œuvre ----
    groups: list[tuple[str, str, list]] = []  # (titre normalisé le plus court, catégorie, extraits)
    for e in items:
        wk = norm(e.get('titre'))
        if not wk:
            continue
        if e['categorie'] == 'chanson':
            # chanson : même titre ET même artiste principal (« Cruel Summer » Bananarama ≠ Taylor Swift), pas de fusion par préfixe
            lead = norm(re.split(r',|&|/|\b(?:feat|ft|featuring|et|and|x|vs)\b', (e.get('artiste') or '').lower())[0])
            wk = f'{wk} @ {lead}'
        for i, (k, cat, g) in enumerate(groups):
            # jeux vidéo : jamais de fusion par préfixe (« Super Smash Bros. » ≠ « … Ultimate », « Metroid » ≠ « Metroid Prime »)
            if cat == e['categorie'] and (k == wk if cat == 'jeu-video' else same_work(k, wk)):
                g.append(e)
                if len(wk) < len(k):
                    groups[i] = (wk, cat, g)
                break
        else:
            groups.append((wk, e['categorie'], [e]))
    # ---- puis par morceau : un morceau inconnu ou générique = doublon du morceau connu ----
    old_by_src = {(t.get('source') or {}).get('video', '') + f"@{float((t.get('source') or {}).get('at') or 0):g}": t for t in old_real}
    src_of = lambda e: f"{e['_video'].name}@{float(e['debut']):g}"
    DEJA.update(old_by_src)
    works: dict[str, dict[str, list]] = {}
    for wk, cat, g in groups:
        themes: dict[str, list] = {}
        for e in g:
            tk = theme_key(e)
            if tk:
                themes.setdefault(tk, []).append(e)
        unnamed = [e for e in g if not theme_key(e)]
        if themes and unnamed:
            # le son tranche quand il est net : ressemblance >= 0,6 = même musique (calibré sur les morceaux nommés)
            rest = []
            for u in unnamed:
                score, key = max((similarity(fingerprint(u), fingerprint(n)), k) for k, lst in themes.items() for n in lst)
                (themes[key] if score >= SAME_AUDIO else rest).append(u)
            unnamed = rest
        if not themes:
            themes[''] = unnamed
        elif unnamed and wk in UNNAMED_IS_OTHER:
            themes[''] = unnamed
            report.append(f"{g[0]['titre']} : {len(unnamed)} extrait(s) sans nom gardés comme autre thème (liste UNNAMED_IS_OTHER)")
        elif unnamed and list(themes) == [REPLIQUE]:
            themes[''] = unnamed  # une réplique n'est jamais la même chose que la musique de l'œuvre
        elif unnamed and len(themes) == 1:
            next(iter(themes.values())).extend(unnamed)
        elif unnamed and any(src_of(u) in old_by_src for u in unnamed):
            # déjà dans la banque (blind tests enregistrés, historique) : on ne retire jamais une musique existante
            themes[''] = unnamed
            report.append(f"{g[0]['titre']} : {len(unnamed)} extrait(s) sans nom gardés (déjà dans la banque)")
        elif unnamed:
            report.append(f"{g[0]['titre']} : {len(unnamed)} extrait(s) sans nom de morceau écartés (l'œuvre a déjà {len(themes)} morceaux nommés)")
        works[f'{wk}|{cat}'] = themes

    used_ids = set()
    # identifiants déjà pris par un extrait toujours présent : une nouvelle œuvre de même titre prend « -2 » (Pocahontas de PLK / Disney)
    sources = {src_of(e) for e in items}
    reserved = {t['id'] for k, t in old_by_src.items() if k in sources}
    tracks = []
    for wk, themes in works.items():
        multi = len(themes) > 1
        for tk, group in themes.items():
            best = pick_best(group)
            src_key = f"{best['_video'].name}@{float(best['debut']):g}"
            prev = old_by_src.get(src_key)
            if not prev or prev['id'] in used_ids:  # garder l'identifiant d'un extrait déjà dans la banque, quel qu'il soit
                prev = next((old_by_src[src_of(e)] for e in group if src_of(e) in old_by_src and old_by_src[src_of(e)]['id'] not in used_ids), None)
            base = slugify(best['titre']) + (f"-{slugify(best.get('morceau') or 'theme')}" if multi else '')
            tid = prev['id'] if prev else base
            i = 2
            while tid in used_ids or (not prev and tid in reserved):
                tid = f'{base}-{i}'
                i += 1
            used_ids.add(tid)
            aliases = []
            for e in group:
                for a in [*(e.get('alias') or []), e.get('titre')]:
                    if a and norm(a) != norm(best['titre']) and norm(a) not in [norm(x) for x in aliases]:
                        aliases.append(a)
            diffs = [e['difficulte'] for e in group if e.get('difficulte') in (1, 2, 3)]
            t = {
                'id': tid,
                'title': best['titre'],
                'aliases': aliases or None,
                'category': best['categorie'],
                'difficulty': round(sum(diffs) / len(diffs)) if diffs else 2,
                'year': next((e.get('annee') for e in group if e.get('annee')), None),
                'song': best.get('morceau') or next((e.get('morceau') for e in group if e.get('morceau') and theme_key(e) != REPLIQUE), None) or ('Thème principal' if multi else None),
                'kind': 'replique' if tk == REPLIQUE else None,
                'artist': best.get('artiste') or next((e.get('artiste') for e in group if e.get('artiste')), None),
                'franchise': best.get('saga') or next((e.get('saga') for e in group if e.get('saga')), None),
                'audio': f'audio/{tid}.mp3',
                'cover': f'covers/{tid}.jpg',
                'reveal': round(float(best['revelation']) - float(best['debut'])
                                - sum(max(0, min(y, float(best['revelation']) - float(best['debut'])) - x) for x, y in silences(best)), 1),
                'themes': len(themes) if multi else None,
                'tags': tags.get(tid) or None,
                'source': {'video': best['_video'].name, 'at': float(best['debut'])},
            }
            # chanson : on accepte aussi l'interprète comme réponse (« Michael Jackson » pour « Billie Jean »)
            if t['category'] == 'chanson' and t.get('artist') and norm(t['artist']) not in [norm(a) for a in (t['aliases'] or [])]:
                t['aliases'] = [*(t['aliases'] or []), t['artist']]
            if accept_song(t['song']) and norm(t['song']) != norm(t['title']) and not t['kind']:
                t['acceptSong'] = True
            if best.get('confiance') != 'sure':
                t['check'] = best.get('confiance')
            fix = corrections.get(tid, {})
            if fix is None:
                report.append(f'RETIRÉ (corrections) {tid}')
                continue
            t.update(fix)
            tracks.append({k: v for k, v in t.items() if v is not None})
            if len(group) > 1:
                report.append(f"doublon : {best['titre']}{' / ' + best['morceau'] if best.get('morceau') else ''} ×{len(group)} -> gardé {best['_slug']} @ {fmt(float(best['debut']))}")

    # ---- difficulté avec des chiffres réels (tools/popularity.py : écoutes Deezer, visites Wikipédia) ----
    pop_report = difficulty_from_popularity(tracks, load_json(WORK / 'popularity.json', {}), corrections)
    report.append(pop_report)

    # ---- découpage ----
    (BANK / 'audio').mkdir(parents=True, exist_ok=True)
    (BANK / 'covers').mkdir(parents=True, exist_ok=True)
    done = 0
    if not DRY:
        # registre fichier -> extrait source : un identifiant réutilisé après une fusion ne garde pas l'ancien son
        reg_path = WORK / 'fichiers.json'
        reg = load_json(reg_path, None)
        if reg is None:
            reg = {t['id']: f"{t['source']['video']}@{t['source']['at']:g}" for t in tracks}
        for t in tracks:
            best = next(e for e in items if e['_video'].name == t['source']['video'] and float(e['debut']) == t['source']['at'])
            a = BANK / t['audio']
            c = BANK / t['cover']
            src = f"{t['source']['video']}@{t['source']['at']:g}"
            m = musique(best)
            coupe = src + (f'|{m[0]:g}-{m[1]:g}' if m else '')  # partie gardée changée : on recoupe le son, pas l'image
            if reg.get(t['id']) != coupe:
                a.unlink(missing_ok=True)
                if reg.get(t['id'], '').split('|')[0] != src:
                    c.unlink(missing_ok=True)
                reg[t['id']] = coupe
            if not a.exists():
                cut_audio(best, a)
            web = WORK / 'covers-web' / f"{t['id']}.jpg"  # affiche officielle trouvée par tools/fetch_covers.py
            if web.exists():
                if not c.exists() or c.read_bytes() != web.read_bytes():
                    shutil.copyfile(web, c)
            elif not c.exists():
                make_cover(best, c)
            done += 1
            if done % 50 == 0:
                print(f'{done}/{len(tracks)}', flush=True)
        # fichiers qui ne servent plus (démo, extraits fusionnés depuis)
        keep = {t['audio'] for t in tracks} | {t['cover'] for t in tracks}
        for f in list((BANK / 'audio').iterdir()) + list((BANK / 'covers').iterdir()):
            if f'{f.parent.name}/{f.name}' not in keep and not f.name.startswith('pop-'):  # pop-… : images de PopBuzz, gérées par tools/pop.py
                f.unlink()
        reg_path.write_text(json.dumps({t['id']: reg[t['id']] for t in tracks}, ensure_ascii=False, indent=0), encoding='utf-8')
        tracks.sort(key=lambda t: (t['category'], norm(t['title'])))
        (BANK / 'bank.json').write_text(json.dumps({'version': 1, 'updated': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'tracks': tracks}, ensure_ascii=False, indent=1), encoding='utf-8')
        import loudness  # volume égalisé (gain dans bank.json, extraits trop faibles remontés)
        loudness.run()
        add_objets()
        import annees  # années vérifiées ; les incertaines sortent des jeux d'années
        annees.run()
        import apero  # questions d'ApéroBuzz (privées)
        apero.run()
        import quizz  # questions de QuizzBuzz (privées)
        quizz.run()
        import jeux  # BluffBuzz, DrawBuzz, MimeBuzz, GéoBuzz (privés)
        jeux.run()

    cats = {}
    for t in tracks:
        cats[t['category']] = cats.get(t['category'], 0) + 1
    head = [f'{len(items)} extraits lus dans {len({e["_slug"] for e in items})} vidéos -> {len(tracks)} dans la banque',
            'par catégorie : ' + ', '.join(f'{k} {v}' for k, v in sorted(cats.items())),
            f"à vérifier (pas lus à l'écran) : {sum(1 for t in tracks if t.get('check'))}", '']
    (WORK / 'fusion.txt').write_text('\n'.join(head + report), encoding='utf-8')
    gap_n = sum(1 for e in items if silences(e))
    print('\n'.join(head))
    print(f'extraits avec un blanc retiré au milieu : {gap_n}')
    print(f'rapport : {WORK / "fusion.txt"}')


def add_objets():
    """TimeBuzz : catégorie « objet » (objets, inventions, monuments…) sans musique, venue de tools/objets.py.
    Gardés : date confirmée (Wikidata, intro ou phrase de l'article) ou id listé dans .tmp/work/objets/objets-valides.txt ;
    écartés : ids listés dans .tmp/work/objets/objets-refuses.txt ; image retirée (montre l'année…) : objets-sans-image.txt. Ajoutés après loudness (pas de fichier audio)."""
    src = WORK / 'objets' / 'objets.json'
    if not src.exists():
        return
    def ids(name):
        f = WORK / 'objets' / name
        return {l.split()[0] for l in f.read_text(encoding='utf-8').splitlines() if l.strip() and not l.startswith('#')} if f.exists() else set()
    ok, ko, noimg = ids('objets-valides.txt'), ids('objets-refuses.txt'), ids('objets-sans-image.txt')
    bank = json.loads((BANK / 'bank.json').read_text(encoding='utf-8'))
    tracks = [t for t in bank['tracks'] if t['category'] != 'objet']
    n = 0
    for it in json.loads(src.read_text(encoding='utf-8')):
        if it['id'] in ko or (it.get('check') == 'doute' and it['id'] not in ok):
            continue
        t = {'id': it['id'], 'title': it['name'], 'detail': it['what'], 'category': 'objet',
             'difficulty': int(it.get('difficulty') or 2), 'year': int(it['year']), 'tags': [it['theme']]}
        img = WORK / 'objets' / 'img' / f"{it['id']}.jpg"
        if img.exists() and it['id'] not in noimg:
            dest = BANK / 'covers' / img.name
            if not dest.exists() or dest.read_bytes() != img.read_bytes():
                shutil.copyfile(img, dest)
            t['cover'] = f'covers/{img.name}'
            if it.get('credit'):
                t['credit'] = it['credit']
        tracks.append(t)
        n += 1
    bank['tracks'] = tracks
    (BANK / 'bank.json').write_text(json.dumps(bank, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'objets TimeBuzz : {n} ajoutés')


if __name__ == '__main__':
    main()
