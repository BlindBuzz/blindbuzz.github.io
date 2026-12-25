"""Rassemble des preuves pour l'année de chaque musique (TimeBuzz : l'année est la réponse, aucune erreur permise).

Ne modifie jamais la banque. Résultat : .tmp/work/annees/preuves.json {id: {...}} ; chaque étape reprend où elle s'est arrêtée.
  py -3 tools/preuves_annees.py deezer     chansons : dates de sortie des morceaux trouvés sur Deezer
  py -3 tools/preuves_annees.py oeuvres    films, séries, jeux… : article Wikipédia (début, fiche) + Wikidata
  py -3 tools/preuves_annees.py bilan      confirmées / à trancher -> .tmp/work/annees/a-trancher.json
Sources déjà là : years-check.json (MusicBrainz, Wikidata), covers-web.json (iTunes, Cinemeta, TVmaze).
"""
import json, re, sys, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import wiki

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / '.tmp' / 'work'
DIR = WORK / 'annees'
DIR.mkdir(exist_ok=True)
UA = 'QuizYears/1.0 (personal project)'
verrou = threading.Lock()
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
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(min(90, int(e.headers.get('retry-after') or 10) + 1))
                continue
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
    fait = 0

    def un(t):
        nonlocal fait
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
        time.sleep(.13)
        with verrou:
            out[t['id']] = sorted(dates)
            fait += 1
            if fait % 40 == 0:
                ecrire(f, out)
                print('deezer', fait, '/', len(todo), flush=True)

    with ThreadPoolExecutor(3) as ex:
        list(ex.map(un, todo))
    ecrire(f, out)
    print('deezer fini', len(out), 'sans date', sum(not v for v in out.values()))


def plat_q(s):
    return re.sub(r'\([^)]*\)', '', s).replace('"', ' ').strip()


# ---------- Wikipédia (tools/wiki.py : 50 articles par demande) ----------
def oeuvres():
    """œuvres : article déjà associé par popularity.py + son homonyme « (film, 1994) », « (jeu vidéo) »… quand il existe"""
    f, out = DIR / 'wiki.json', {}
    par = {'fr': {}, 'en': {}}
    for t in BANK:
        p = POP.get(t['id']) or {}
        if p.get('page'):
            par['en' if p.get('src') == 'wiki-en' else 'fr'].setdefault(p['page'], []).append(t['id'])
        elif t['category'] != 'chanson':
            par['fr'].setdefault(t['title'], []).append(t['id'])
    for lang, m in par.items():
        r = wiki.lire(lang, sorted(m))
        for page, ids in m.items():
            x = r.get(page)
            if not x:
                continue
            fiche = re.findall(r'^\s*\|\s*((?:date de sortie|sortie|première sortie|date|année|année de sortie|première diffusion|1re diffusion|début|dates? de sortie|released?|first_aired|published|première publication|date de première diffusion|diffusion)[^=|\n]*=[^\n]*\d{4}[^\n]*)', x['texte'], re.I | re.M)
            fiche = [y for y in fiche if not re.search(r'précédent|suivant', y.split('=')[0])]
            for i in ids:
                out[i] = {'lang': lang, 'page': x['title'], 'texte': wiki.debut(x['texte'])[:600], 'fiche': [re.sub(r'\s+', ' ', y)[:140] for y in fiche[:3]],
                          'wikidata': (CHECK.get(i) or {}).get('found')}
    ecrire(f, out)
    print('œuvres', len(out), 'avec fiche datée', sum(bool(v['fiche']) for v in out.values()))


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
        if w.get('wikidata'):
            s['wikidata'] = w['wikidata']
        fy = [int(y) for l in w.get('fiche') or [] if not re.search(r'précédent|suivant|preced|follow|prev|next', l.split('=')[0]) for y in re.findall(r'\b(?:19|20)\d\d\b', l)]
        if fy:
            s['fiche'] = min(fy)
        # première année écrite au début de l'article (« sorti en 1994 »)
        txt = [int(y) for y in re.findall(r'\b(?:19|20)\d\d\b', w.get('texte') or '')]
        if txt:
            s['article'] = t.get('year') if t.get('year') in txt else txt[0]
    return s


def confirme(t):
    """vrai si au moins deux sources donnent notre année et qu'aucune ne donne une année plus ancienne"""
    y, s = t.get('year'), sources(t)
    if not y:
        return False, s
    fortes = {k: v for k, v in s.items() if k != 'article'}
    egales = sum(v == y for v in fortes.values())
    if any(v < y for v in fortes.values()):  # une base donne plus ancien : seulement si trois autres disent comme nous
        return egales >= 2 and s.get('article') == y and t['category'] != 'chanson', s
    if t['id'] in VUS and s.get('deezer', y) == y:  # chansons de 2025-2026, vérifiées une à une le 25/12/2026
        return True, s
    return egales >= 2 or (egales == 1 and s.get('article') == y), s


def bilan():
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
        reste.append(r)
    ecrire(DIR / 'a-trancher.json', reste)
    ecrire(DIR / 'confirmees.json', ok)
    for k, v in sorted(c.items()):
        print(*k, v)
    print('confirmées', len(ok), 'à trancher', len(reste))


VUS = set((WORK / 'ids2026.txt').read_text(encoding='utf-8').split()) if (WORK / 'ids2026.txt').exists() else set()
DEEZER, WIKI = lire(DIR / 'deezer.json', {}), lire(DIR / 'wiki.json', {})
if __name__ == '__main__':
    {'deezer': deezer, 'oeuvres': oeuvres, 'bilan': bilan}[sys.argv[1]]()
