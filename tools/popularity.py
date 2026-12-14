"""Popularité réelle de chaque extrait (pour noter la difficulté avec des chiffres, pas seulement l'avis de l'IA).

- chansons : « rank » Deezer du titre (popularité d'écoute, 0 à 1 000 000), API publique sans clé ;
- films, séries, dessins animés, animés, jeux, émissions : visites de la page Wikipédia FRANÇAISE de l'œuvre
  sur les 12 derniers mois (API Wikimedia) ; si l'œuvre n'a pas de page française, page anglaise ÷ 5.

Résultat : .tmp/work/popularity.json = { id: { "src": "deezer"|"wiki-fr"|"wiki-en", "score": nombre, "page": "...", "match": "..." } }
Cache : un extrait déjà mesuré n'est pas refait (--force pour tout refaire, --redo id… pour quelques-uns).
build_bank lit ce fichier pour la difficulté de base (voir difficulty_from_popularity dans build_bank.py).
"""
import argparse
import difflib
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
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / '.tmp' / 'work'
BANK = ROOT / 'public' / 'bank' / 'bank.json'
OUT = WORK / 'popularity.json'
UA = 'BuzzikPopularite/1.0 (projet personnel, blind test entre amis)'
LOCK = threading.Lock()

KIND = {
    'film': 'film', 'serie': 'série télévisée', 'dessin-anime': 'animation', 'anime': 'anime',
    'jeu-video': 'jeu vidéo', 'tv': 'émission de télévision', 'autre': '',
}


def get(url: str, tries: int = 6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode('utf-8'))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(5 + 10 * i)
                continue
            return None
        except Exception:
            time.sleep(1 + 2 * i)
    return None


def norm(s: str) -> str:
    s = unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'\(.*?\)', ' ', s)
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', s).split())


def close(a: str, b: str) -> float:
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0
    if a == b or a in b or b in a:
        return 1
    return difflib.SequenceMatcher(None, a, b).ratio()


# ---------- chansons : Deezer ----------
def deezer(t: dict):
    title = t['title']
    artist = re.split(r',| feat\.?| ft\.?| featuring | & | et | x | with ', t.get('artist') or '', flags=re.I)[0].strip()
    queries = [f'artist:"{artist}" track:"{title}"', f'{title} {artist}'] if artist else [f'track:"{title}"']
    best = None
    for q in queries:
        d = get('https://api.deezer.com/search?' + urllib.parse.urlencode({'q': q, 'limit': 10}))
        for r in (d or {}).get('data', []) if isinstance(d, dict) else []:
            ok_t = close(title, r.get('title_short') or r.get('title') or '')
            ok_a = close(artist, (r.get('artist') or {}).get('name', '')) if artist else 1
            if ok_t >= 0.8 and ok_a >= 0.7:
                if not best or r.get('rank', 0) > best['score']:
                    best = {'src': 'deezer', 'score': int(r.get('rank', 0)), 'match': f"{r.get('title')} / {(r.get('artist') or {}).get('name')}"}
        if best:
            return best
    return None


# ---------- œuvres : Wikipédia ----------
def wiki_page(lang: str, t: dict):
    kind = KIND.get(t['category'], '')
    year = t.get('year') or ''
    for q in (f'{t["title"]} {kind} {year}', f'{t["title"]} {kind}', t['title']):
        d = get(f'https://{lang}.wikipedia.org/w/api.php?' + urllib.parse.urlencode(
            {'action': 'query', 'list': 'search', 'srsearch': q.strip(), 'srlimit': 5, 'format': 'json', 'srnamespace': 0}))
        for r in ((d or {}).get('query') or {}).get('search', []):
            name = r['title']
            if name.lower().startswith(('liste ', 'list of', 'discographie')):
                continue
            if close(t['title'], re.sub(r'\s*\(.*\)$', '', name)) >= 0.75:
                return name
    return None


def views(lang: str, page: str) -> int:
    end = date.today().replace(day=1)
    start = end.replace(year=end.year - 1)
    url = (f'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/{lang}.wikipedia/all-access/user/'
           f'{urllib.parse.quote(page.replace(" ", "_"), safe="")}/monthly/{start:%Y%m%d}00/{end:%Y%m%d}00')
    d = get(url)
    return sum(i.get('views', 0) for i in (d or {}).get('items', [])) if isinstance(d, dict) else 0


def wiki(t: dict):
    page = wiki_page('fr', t)
    if page:
        return {'src': 'wiki-fr', 'score': views('fr', page), 'page': page}
    page = wiki_page('en', t)
    if page:
        return {'src': 'wiki-en', 'score': views('en', page) // 5, 'page': page}
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--redo', nargs='*', default=[])
    ap.add_argument('--missing', action='store_true', help='refaire ceux sans chiffre (0 ou introuvable : souvent un refus temporaire du site)')
    a = ap.parse_args()
    tracks = [t for t in json.loads(BANK.read_text(encoding='utf-8'))['tracks'] if not t.get('demo')]
    cache = {} if a.force else (json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {})
    for i in a.redo:
        cache.pop(i, None)
    if a.missing:
        cache = {k: v for k, v in cache.items() if (v or {}).get('score')}
    # une œuvre (hors chanson) = une seule mesure, partagée par ses morceaux
    work_of = lambda t: f"{t['category']}|{norm(t['title'])}"
    todo = [t for t in tracks if t['id'] not in cache]
    print(f'{len(todo)} extraits à mesurer sur {len(tracks)}')
    works: dict[str, dict] = {}
    done = [0]

    def one(t):
        if t['category'] == 'chanson':
            res = deezer(t)
        else:
            k = work_of(t)
            with LOCK:
                cached = works.get(k)
            res = cached if cached is not None else wiki(t)
            with LOCK:
                works[k] = res or {}
        with LOCK:
            cache[t['id']] = res or {'src': None, 'score': None}
            done[0] += 1
            if done[0] % 50 == 0:
                print(f'  {done[0]}/{len(todo)}', flush=True)
                OUT.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding='utf-8')

    # les chansons d'abord en parallèle, puis les œuvres (même œuvre = une seule recherche)
    with ThreadPoolExecutor(2) as ex:
        list(ex.map(one, sorted(todo, key=lambda t: (t['category'] != 'chanson', work_of(t)))))
    OUT.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding='utf-8')
    found = sum(1 for t in tracks if (cache.get(t['id']) or {}).get('score'))
    print(f'mesurés : {found}/{len(tracks)} -> {OUT}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
