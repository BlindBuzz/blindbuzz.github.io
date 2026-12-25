"""Rassemble des preuves pour l'année de chaque musique (TimeBuzz : l'année est la réponse, aucune erreur permise).

Ne modifie jamais la banque. Résultat : .tmp/work/annees/preuves.json {id: {...}} ; chaque étape reprend où elle s'est arrêtée.
  py -3 tools/preuves_annees.py deezer     chansons : dates de sortie des morceaux trouvés sur Deezer
  py -3 tools/preuves_annees.py wiki       œuvres : page Wikipédia (début du texte) + dates Wikidata
  py -3 tools/preuves_annees.py cherche    ce qui n'est pas confirmé : recherche Wikipédia FR puis EN
  py -3 tools/preuves_annees.py bilan      confirmées / à trancher -> .tmp/work/annees/a-trancher.json
Sources déjà là : years-check.json (MusicBrainz, Wikidata), covers-web.json (iTunes, Cinemeta, TVmaze).
"""
import json, re, sys, time, unicodedata, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / '.tmp' / 'work'
DIR = WORK / 'annees'
DIR.mkdir(exist_ok=True)
UA = 'QuizYears/1.0 (personal project)'
SPLIT = re.compile(r',| feat\.?| ft\.?| featuring | & | et | x | with ', re.I)


def lire(p, d):
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else d


def ecrire(p, d):
    t = p.with_suffix('.tmp')
    t.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
    t.replace(p)


def get(url, tries=6, pause=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30) as r:
                d = json.load(r)
            if not (isinstance(d, dict) and d.get('error')):
                return d
        except Exception:
            pass
        time.sleep(pause * (i + 1))
    return None


def plat(s):
    s = unicodedata.normalize('NFD', re.sub(r'\([^)]*\)|\[[^]]*\]| - .*', '', s or '').lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in s if not unicodedata.combining(c)))


BANK = [t for t in json.loads((ROOT / 'public/bank/bank.json').read_text(encoding='utf-8'))['tracks'] if t['category'] not in ('objet', 'autre')]
CHECK = lire(WORK / 'years-check.json', {})
COV = lire(WORK / 'covers-web.json', {})
POP = lire(WORK / 'popularity.json', {})


# ---------- Deezer ----------
def deezer():
    f = DIR / 'deezer.json'
    out = lire(f, {})
    todo = [t for t in BANK if t['category'] == 'chanson' and t['id'] not in out]
    for n, t in enumerate(todo):
        titre, art = t.get('song') or t['title'], SPLIT.split(t.get('artist') or '')[0].strip()
        d = get('https://api.deezer.com/search?' + urllib.parse.urlencode({'q': f'artist:"{art}" track:"{plat_q(titre)}"', 'limit': 25})) or {}
        hits = [h for h in d.get('data', []) if plat(h['title']) == plat(titre) and plat(art)[:6] in plat(h['artist']['name'])]
        if not hits:
            d = get('https://api.deezer.com/search?' + urllib.parse.urlencode({'q': f'{art} {plat_q(titre)}', 'limit': 25})) or {}
            hits = [h for h in d.get('data', []) if plat(h['title']) == plat(titre) and plat(art)[:6] in plat(h['artist']['name'])]
        albums, dates = {}, []
        for h in hits:
            albums.setdefault(h['album']['id'], h)
        for h in list(albums.values())[:6]:
            time.sleep(.13)
            x = get(f"https://api.deezer.com/track/{h['id']}") or {}
            if re.match(r'^[12]\d{3}', x.get('release_date') or ''):
                dates.append([x['release_date'], h['title'], h['album']['title']])
        out[t['id']] = sorted(dates)
        time.sleep(.13)
        if n % 40 == 39:
            ecrire(f, out)
            print('deezer', n + 1, '/', len(todo), flush=True)
    ecrire(f, out)
    print('deezer fini', len(out), 'sans date', sum(not v for v in out.values()))


def plat_q(s):
    return re.sub(r'\([^)]*\)', '', s).replace('"', ' ').strip()


# ---------- Wikipédia / Wikidata ----------
def pages(lang, params):
    q = {'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'extracts|pageprops', 'ppprop': 'wikibase_item', 'exintro': 1,
         'explaintext': 1, 'exlimit': 20, 'redirects': 1, **params}
    d = get(f'https://{lang}.wikipedia.org/w/api.php?' + urllib.parse.urlencode(q)) or {}
    time.sleep(1.2)
    return d.get('query', {})


def dates(items):
    out = {}
    items = sorted(set(items))
    for i in range(0, len(items), 50):
        d = get('https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode({'action': 'wbgetentities', 'format': 'json', 'props': 'claims', 'ids': '|'.join(items[i:i + 50])})) or {}
        time.sleep(1)
        for qid, e in d.get('entities', {}).items():
            r = {}
            for prop, nom in (('P577', 'sortie'), ('P580', 'début'), ('P571', 'création')):
                ys = []
                for c in e.get('claims', {}).get(prop, []):
                    v = c.get('mainsnak', {}).get('datavalue', {}).get('value', {}).get('time')
                    if v and re.match(r'^\+\d{4}', v):
                        ys.append(int(v[1:5]))
                if ys:
                    r[nom] = sorted(set(ys))
            out[qid] = r
    return out


def fiche(p, wd):
    return {'page': p['title'], 'texte': re.sub(r'\s+', ' ', p.get('extract') or '')[:650], 'wikidata': wd.get((p.get('pageprops') or {}).get('wikibase_item'), {})}


def wiki():
    f = DIR / 'wiki.json'
    out = lire(f, {})
    par = {'fr': {}, 'en': {}}
    for t in BANK:
        p = POP.get(t['id']) or {}
        if p.get('page') and t['id'] not in out:
            par['en' if p.get('src') == 'wiki-en' else 'fr'].setdefault(p['page'], []).append(t['id'])
    for lang, m in par.items():
        titres = sorted(m)
        for i in range(0, len(titres), 20):
            lot = titres[i:i + 20]
            q = pages(lang, {'titles': '|'.join(lot)})
            alias = {x['from']: x['to'] for x in q.get('normalized', []) + q.get('redirects', [])}
            ps = {p['title']: p for p in q.get('pages', []) if not p.get('missing')}
            wd = dates([(p.get('pageprops') or {}).get('wikibase_item') for p in ps.values() if (p.get('pageprops') or {}).get('wikibase_item')])
            for x in lot:
                y = x
                for _ in range(3):
                    y = alias.get(y, y)
                if y in ps:
                    for tid in m[x]:
                        out[tid] = {'lang': lang, **fiche(ps[y], wd)}
            ecrire(f, out)
            print('wiki', lang, i + len(lot), '/', len(titres), flush=True)
    print('wiki fini', len(out))


NOMS = {'film': 'film', 'serie': 'série télévisée', 'anime': 'anime série', 'dessin-anime': 'animation', 'jeu-video': 'jeu vidéo', 'tv': 'émission télévision', 'chanson': 'chanson'}
NAMES = {'film': 'film', 'serie': 'TV series', 'anime': 'anime', 'dessin-anime': 'animated', 'jeu-video': 'video game', 'tv': 'TV show', 'chanson': 'song'}


def cherche():
    f = DIR / 'cherche.json'
    out = lire(f, {})
    todo = [t for t in BANK if not confirme(t)[0] and t['id'] not in out]
    for n, t in enumerate(todo):
        c = t['category']
        base = plat_q(t.get('song') or t['title']) + ' ' + SPLIT.split(t.get('artist') or '')[0] if c == 'chanson' else plat_q(t['title'])
        r = []
        for lang, noms in (('fr', NOMS), ('en', NAMES)):
            q = pages(lang, {'generator': 'search', 'gsrsearch': f'{base} {noms[c]}', 'gsrlimit': 3})
            ps = sorted(q.get('pages', []), key=lambda p: p.get('index', 9))
            wd = dates([(p.get('pageprops') or {}).get('wikibase_item') for p in ps if (p.get('pageprops') or {}).get('wikibase_item')]) if ps else {}
            r += [{'lang': lang, **fiche(p, wd)} for p in ps]
        out[t['id']] = r
        if n % 20 == 19:
            ecrire(f, out)
            print('cherche', n + 1, '/', len(todo), flush=True)
    ecrire(f, out)
    print('cherche fini', len(out))


# ---------- bilan ----------
def sources(t):
    """{source: année} : ce que dit chaque source indépendante"""
    i, s = t['id'], {}
    m = re.search(r'\((\d{4})\)\s*$', (COV.get(i) or {}).get('trouvé') or '')
    if m:
        s[COV[i].get('source') or 'affiche'] = int(m[1])
    if t['category'] == 'chanson':
        y = (CHECK.get(i) or {}).get('found')
        if y:
            s['musicbrainz'] = y
        d = DEEZER.get(i)
        if d:
            s['deezer'] = int(d[0][0][:4])
    else:
        w = WIKI.get(i) or {}
        ys = (w.get('wikidata') or {}).get('sortie') or (w.get('wikidata') or {}).get('début') or (w.get('wikidata') or {}).get('création')
        if ys:
            s['wikidata'] = ys[0]
        # première année écrite au début de l'article (« sorti en 1994 »)
        txt = re.search(r'\b(?:19|20)\d\d\b', w.get('texte') or '')
        if txt:
            s['article'] = int(txt[0])
    return s


def confirme(t):
    """vrai si au moins deux sources donnent notre année et qu'aucune ne donne une année plus ancienne"""
    y, s = t.get('year'), sources(t)
    return bool(y) and sum(v == y for v in s.values()) >= 2 and not any(v < y for v in s.values()), s


def bilan():
    ch = lire(DIR / 'cherche.json', {})
    ok, reste, c = [], [], Counter()
    for t in BANK:
        o, s = confirme(t)
        c[t['category'], 'confirmée' if o else 'à trancher'] += 1
        if o:
            ok.append(t['id'])
            continue
        r = {k: t[k] for k in ('id', 'category', 'title', 'song', 'artist', 'year') if t.get(k) is not None}
        r['sources'] = s
        if t['id'] in WIKI:
            r['wiki'] = WIKI[t['id']]
        if DEEZER.get(t['id']):
            r['deezer'] = DEEZER[t['id']][:4]
        if (COV.get(t['id']) or {}).get('trouvé'):
            r['affiche'] = COV[t['id']]['trouvé']
        if ch.get(t['id']):
            r['recherche'] = ch[t['id']]
        reste.append(r)
    ecrire(DIR / 'a-trancher.json', reste)
    ecrire(DIR / 'confirmees.json', ok)
    for k, v in sorted(c.items()):
        print(*k, v)
    print('confirmées', len(ok), 'à trancher', len(reste))


DEEZER, WIKI = lire(DIR / 'deezer.json', {}), lire(DIR / 'wiki.json', {})
if __name__ == '__main__':
    {'deezer': deezer, 'wiki': wiki, 'cherche': cherche, 'bilan': bilan}[sys.argv[1]]()
