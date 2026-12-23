"""Contenus de BluffBuzz, DrawBuzz, MimeBuzz, GéoBuzz et PopBuzz (tools/pop.py) : vérifie .tmp/work/jeux/*.txt et les range dans bank.json (clé « jeux »).

Usage : py -3 tools/jeux.py [--check]      puis py -3 tools/upload_bank.py
Textes PRIVÉS comme les autres (jamais dans le dépôt public). Coordonnées des lieux : Wikidata (P625), gardées dans geo-coords.json.
Lieu mal placé : écrire « nom: [lat, lon] » dans geo-corrections.json.
"""
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

from common import ROOT

DIR = ROOT / '.tmp' / 'work' / 'jeux'
BANK = ROOT / 'public' / 'bank' / 'bank.json'
UA = 'QuizMaison/1.0 (jeu entre amis)'


def cle(s: str) -> str:
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub(r'[^a-z0-9]+', ' ', ''.join(c for c in s if not unicodedata.combining(c))).strip()


def lignes(nom):
    return [x.strip() for x in (DIR / nom).read_text(encoding='utf-8').splitlines() if x.strip() and not x.startswith('#')]


def sections(nom):
    """[en-tête|niveau] puis le contenu"""
    tete = None
    for x in lignes(nom):
        if x.startswith('['):
            tete = x.strip('[]').split('|')
        else:
            yield tete, x


def bluff(pb):
    out, vus = [], set()
    for x in lignes('bluff.txt'):
        c = x.split('|')
        if len(c) != 5:
            pb.append(f'bluff : {len(c)} colonnes « {x[:70]} »')
            continue
        e, q, r, l, a = (y.strip() for y in c)
        l, a = [y.strip() for y in l.split(';')], [y.strip() for y in a.split(';') if y.strip()]
        if q.count('…') != 1:
            pb.append(f'bluff : il faut un seul « … » dans « {q[:70]} »')
        if len(l) != 3 or len({cle(y) for y in [r, *l]}) != 4:
            pb.append(f'bluff : 3 leurres différents pour « {q[:70]} »')
        if any(cle(y) in {cle(z) for z in a} for y in l):
            pb.append(f'bluff : un leurre est aussi une bonne réponse « {q[:70]} »')
        if len(q) > 190 or any(len(y) > 45 for y in [r, *l]):
            pb.append(f'bluff : trop long « {q[:70]} »')
        if cle(q) in vus:
            pb.append(f'bluff : doublon « {q[:70]} »')
        vus.add(cle(q))
        out.append([e, q, r, l, a])
    return out


def mots(nom, pb):
    out, vus = [], {}
    for (cat, niv), x in sections(nom):
        for m in (y.strip() for y in x.split(',')):
            if cle(m) in vus:
                pb.append(f'{nom} : doublon « {m} »')
            if len(m) > 50:
                pb.append(f'{nom} : trop long « {m} »')
            vus[cle(m)] = 1
            out.append([m, cat, int(niv)])
    return out


def api(hote, **q):
    url = f'https://{hote}/w/api.php?' + urllib.parse.urlencode({'format': 'json', **q})
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=40) as r:
                return json.load(r)
        except Exception:
            time.sleep(2 * (i + 1))
    raise SystemExit(f'pas de réponse de {hote}')


def coordonnees(titres):
    """titre d'article -> [lat, lon] d'après Wikidata, sinon d'après l'article"""
    out = {}
    for i in range(0, len(titres), 40):
        lot = titres[i:i + 40]
        d = api('fr.wikipedia.org', action='query', redirects=1, titles='|'.join(lot), prop='pageprops|coordinates', ppprop='wikibase_item', colimit=100)['query']
        suite = {n['from']: n['to'] for n in d.get('normalized', []) + d.get('redirects', [])}
        pages = {p['title']: p for p in d['pages'].values() if 'missing' not in p}
        ids = [p['pageprops']['wikibase_item'] for p in pages.values() if 'wikibase_item' in p.get('pageprops', {})]
        ent = api('www.wikidata.org', action='wbgetentities', props='claims', ids='|'.join(ids))['entities'] if ids else {}
        for t in lot:
            x, n = t, 0
            while x in suite and n < 5:
                x, n = suite[x], n + 1
            p = pages.get(x)
            if not p:
                continue
            c = ent.get(p.get('pageprops', {}).get('wikibase_item'), {}).get('claims', {}).get('P625', [])
            c.sort(key=lambda y: y.get('rank') != 'preferred')
            v = c[0].get('mainsnak', {}).get('datavalue', {}).get('value') if c else None
            art = (p.get('coordinates') or [None])[0]
            if v:
                out[t] = [round(v['latitude'], 3), round(v['longitude'], 3)]
                # les deux sources doivent dire la même chose
                if art and abs(art['lat'] - v['latitude']) + min(abs(art['lon'] - v['longitude']), 360 - abs(art['lon'] - v['longitude'])) > 2:
                    print(f"  à vérifier : {t} Wikidata {out[t]} / article {[art['lat'], art['lon']]}")
            elif art:
                out[t] = [round(art['lat'], 3), round(art['lon'], 3)]
        time.sleep(0.3)
    return out


def geo(pb):
    cache_f, corr_f = DIR / 'geo-coords.json', DIR / 'geo-corrections.json'
    cache = json.loads(cache_f.read_text(encoding='utf-8')) if cache_f.exists() else {}
    corr = json.loads(corr_f.read_text(encoding='utf-8')) if corr_f.exists() else {}
    lieux, vus = [], set()
    for (e, genre, niv), x in sections('geo.txt'):
        for y in (z.strip() for z in x.split(';')):
            gauche, _, pays = y.partition(' / ')
            nom, _, titre = (z.strip() for z in gauche.partition(' = '))
            if cle(nom) in vus:
                pb.append(f'geo : doublon « {nom} »')
            vus.add(cle(nom))
            lieux.append((nom, titre or nom, pays.strip(), e, genre, int(niv)))
    manque = [t for _, t, *_ in lieux if t not in cache]
    if manque:
        cache.update(coordonnees(manque))
        cache_f.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding='utf-8')
    out = []
    for nom, titre, pays, e, genre, niv in lieux:
        c = corr.get(nom) or cache.get(titre)
        if not c:
            pb.append(f'geo : pas de coordonnées pour « {nom} » ({titre})')
        else:
            out.append([nom, pays, c[0], c[1], e, genre, niv])
    return out


def run() -> None:
    if not DIR.exists():
        print('Bluff, Draw, Mime, Géo : pas de contenu ici, rien à ajouter')
        return
    pb = []
    c = {'v': 1, 'bluff': bluff(pb), 'dessin': mots('dessin.txt', pb), 'mime': mots('mime.txt', pb), 'geo': geo(pb)}
    import pop  # PopBuzz : questions en images
    if pop.POP.exists():
        c['pop'], octets = pop.construire(pb)
    if pb:
        raise SystemExit('À corriger :\n' + '\n'.join(pb))
    if '--check' not in sys.argv:
        bank = json.loads(BANK.read_text(encoding='utf-8'))
        bank['jeux'] = c
        if 'pop' in c:
            pop.ranger(octets)
        BANK.write_text(json.dumps(bank, ensure_ascii=False, indent=1), encoding='utf-8')
    print('Contenus vérifiés :', {k: len(v) for k, v in c.items() if k != 'v'})


if __name__ == '__main__':
    run()
