"""Vérifie l'année de sortie de chaque musique de la banque (utile pour TimeBuzz, où l'année est la réponse).

Œuvres (films, séries, jeux…) : page Wikipédia trouvée par tools/popularity.py -> Wikidata (date de publication P577,
début P580, création P571 : la plus ancienne). Chansons : MusicBrainz (première sortie de l'enregistrement).
Résultat : .tmp/work/years-check.json {id: {ours, found, src, match}} et la liste des désaccords dans .tmp/work/years-diff.txt.
Ne modifie rien : les corrections se font dans les extraits.json / corrections.json après relecture.

py -3 tools/check_years.py [--force]
"""
import json, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / '.tmp' / 'work'
OUT = WORK / 'years-check.json'
UA = 'BuzzikAnnees/1.0 (projet personnel, blind test entre amis)'


def get(url, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception:
            time.sleep(2 * (i + 1))
    return None


def wiki_items(lang, titles):
    """titres de pages -> identifiant Wikidata (suit les redirections)"""
    out = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'prop': 'pageprops', 'ppprop': 'wikibase_item',
                                    'redirects': 1, 'titles': '|'.join(chunk)})
        d = get(f'https://{lang}.wikipedia.org/w/api.php?{q}') or {}
        qd = d.get('query', {})
        back = {}
        for n in qd.get('normalized', []) + qd.get('redirects', []):
            back[n['to']] = back.get(n['from'], n['from'])
        for p in qd.get('pages', {}).values():
            item = p.get('pageprops', {}).get('wikibase_item')
            if item:
                src = p['title']
                while src in back and back[src] != src:
                    src = back[src]
                out[src] = item
                out[p['title']] = item
    return out


def item_years(items):
    out = {}
    items = sorted(set(items))
    for i in range(0, len(items), 50):
        q = urllib.parse.urlencode({'action': 'wbgetentities', 'format': 'json', 'props': 'claims', 'ids': '|'.join(items[i:i + 50])})
        d = get(f'https://www.wikidata.org/w/api.php?{q}') or {}
        for qid, e in d.get('entities', {}).items():
            years = []
            for prop in ('P577', 'P580', 'P571'):
                for c in e.get('claims', {}).get(prop, []):
                    t = c.get('mainsnak', {}).get('datavalue', {}).get('value', {}).get('time')
                    if t and re.match(r'^\+\d{4}', t):
                        years.append(int(t[1:5]))
            if years:
                out[qid] = min(years)
    return out


SPLIT = re.compile(r',| feat\.?| ft\.?| featuring | & | et | x | with ', re.I)


def song_year(t):
    title = (t.get('song') or t['title']).strip()
    artist = SPLIT.split(t.get('artist') or '')[0].strip()
    q = f'recording:"{title}"' + (f' AND artist:"{artist}"' if artist else '')
    d = get('https://musicbrainz.org/ws/2/recording?' + urllib.parse.urlencode({'query': q, 'fmt': 'json', 'limit': 25}))
    time.sleep(1.1)  # MusicBrainz : 1 requête par seconde
    if not d:
        return None, None
    years = []
    for r in d.get('recordings', []):
        if r.get('score', 0) < 90:
            continue
        frd = r.get('first-release-date') or ''
        if re.match(r'^\d{4}', frd):
            years.append(int(frd[:4]))
    if not years:
        return None, None
    return min(years), f'{title} / {artist}'


def main():
    force = '--force' in sys.argv
    bank = json.loads((ROOT / 'public' / 'bank' / 'bank.json').read_text(encoding='utf-8'))['tracks']
    pop = json.loads((WORK / 'popularity.json').read_text(encoding='utf-8'))
    res = {} if force or not OUT.exists() else json.loads(OUT.read_text(encoding='utf-8'))

    works = [t for t in bank if t['category'] != 'chanson' and t['id'] not in res]
    by_lang = {'fr': {}, 'en': {}}
    for t in works:
        p = pop.get(t['id']) or {}
        if p.get('page'):
            lang = 'en' if p.get('src') == 'wiki-en' else 'fr'
            by_lang[lang][t['id']] = p['page']
    for lang, m in by_lang.items():
        items = wiki_items(lang, sorted(set(m.values())))
        years = item_years(items.values())
        for tid, page in m.items():
            y = years.get(items.get(page))
            res[tid] = {'found': y, 'src': f'wikidata-{lang}', 'match': page}
        print(f'{lang} : {len(m)} œuvres, {sum(1 for v in m if res[v]["found"])} années trouvées')
    for t in works:
        res.setdefault(t['id'], {'found': None, 'src': None, 'match': None})
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')

    songs = [t for t in bank if t['category'] == 'chanson' and t['id'] not in res]
    for i, t in enumerate(songs):
        y, m = song_year(t)
        res[t['id']] = {'found': y, 'src': 'musicbrainz', 'match': m}
        if i % 50 == 49:
            print(f'chansons {i + 1}/{len(songs)}', flush=True)
            OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')

    lines, n_ok, n_found = [], 0, 0
    for t in bank:
        r = res.get(t['id']) or {}
        ours, found = t.get('year'), r.get('found')
        if found:
            n_found += 1
            if ours == found:
                n_ok += 1
                continue
        if found or not ours:
            gap = abs((ours or 0) - (found or 0)) if ours and found else 99
            lines.append((gap, f"{t['id']}\t{t['category']}\tnous {ours}\ttrouvé {found}\t{r.get('src')}\t{r.get('match')}\t{t['title']} | {t.get('song') or ''} | {t.get('artist') or ''}"))
    lines.sort(key=lambda x: -x[0])
    (WORK / 'years-diff.txt').write_text('\n'.join(l for _, l in lines), encoding='utf-8')
    print(f'{len(bank)} musiques : année trouvée {n_found}, identique {n_ok}, désaccords/manquantes {len(lines)} -> years-diff.txt')


if __name__ == '__main__':
    main()
