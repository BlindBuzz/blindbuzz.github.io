"""Catégorie TimeBuzz « Objets et monuments » : vérifie les dates et récupère une image pour chaque élément.

Entrée : .tmp/work/objets/*.json (listes écrites par des sous-agents :
  {"name", "what", "year", "wiki", "theme", "difficulty"}).
Vérification de l'année, pour chaque élément :
  - « wikidata » : l'année (±1) est une des dates Wikidata de l'article (invention/découverte P575, création P571,
    inauguration P1619, publication P577, début P580, fin P582, mise en service P729) ;
  - « texte » : sinon, l'année figure dans l'introduction de l'article Wikipédia français ;
  - « doute » : ni l'un ni l'autre -> à relire (pas mis dans le jeu tant qu'on ne l'a pas validé dans objets-valides.txt).
Image : image principale de l'article (Wikimedia Commons, licence libre), 800 px, -> .tmp/work/objets/img/<id>.jpg.
Sortie : .tmp/work/objets/objets.json (+ rapport objets-doutes.txt).

py -3 tools/objets.py [--force]
"""
import io, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import slugify  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / '.tmp' / 'work' / 'objets'
IMG = DIR / 'img'
OUT = DIR / 'objets.json'
UA = 'BuzzikObjets/1.0 (projet personnel, jeu entre amis)'
PROPS = ('P575', 'P571', 'P1619', 'P577', 'P580', 'P582', 'P729')


def get(url, raw=False, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read() if raw else json.load(r)
        except Exception:
            time.sleep(2 * (i + 1))
    return None


def wiki_info(titles):
    """titre -> {qid, extract, image(nom), thumb(url)} ; suit les redirections"""
    out = {}
    for i in range(0, len(titles), 20):
        chunk = titles[i:i + 20]
        q = urllib.parse.urlencode({
            'action': 'query', 'format': 'json', 'redirects': 1, 'titles': '|'.join(chunk),
            'prop': 'pageprops|extracts|pageimages', 'ppprop': 'wikibase_item',
            'exintro': 1, 'explaintext': 1, 'exlimit': 20,
            'piprop': 'thumbnail|name', 'pithumbsize': 800, 'pilimit': 20,
        })
        d = get(f'https://fr.wikipedia.org/w/api.php?{q}') or {}
        qd = d.get('query', {})
        fwd = {n['from']: n['to'] for n in qd.get('normalized', []) + qd.get('redirects', [])}
        pages = {}
        for p in qd.get('pages', {}).values():
            if 'missing' in p:
                continue
            pages[p['title']] = {'qid': p.get('pageprops', {}).get('wikibase_item'), 'extract': p.get('extract', ''),
                                 'image': p.get('pageimage'), 'thumb': p.get('thumbnail', {}).get('source'), 'page': p['title']}
        for t in chunk:
            x, n = t, 0
            while x in fwd and n < 5:
                x, n = fwd[x], n + 1
            if x in pages:
                out[t] = pages[x]
        time.sleep(0.3)
    return out


def qid_years(qids):
    out = {}
    qids = sorted(set(q for q in qids if q))
    for i in range(0, len(qids), 50):
        q = urllib.parse.urlencode({'action': 'wbgetentities', 'format': 'json', 'props': 'claims', 'ids': '|'.join(qids[i:i + 50])})
        d = get(f'https://www.wikidata.org/w/api.php?{q}') or {}
        for qid, e in d.get('entities', {}).items():
            ys = set()
            for prop in PROPS:
                for c in e.get('claims', {}).get(prop, []):
                    t = c.get('mainsnak', {}).get('datavalue', {}).get('value', {}).get('time', '')
                    m = re.match(r'^([+-])(\d+)-', t)
                    if m:
                        ys.add(int(m.group(2)) * (-1 if m.group(1) == '-' else 1))
            out[qid] = sorted(ys)
        time.sleep(0.3)
    return out


def in_text(year, text):
    if year < 0:
        n = str(-year)
        return bool(re.search(rf'\b{n}\b[^.]{{0,25}}(av\.|avant)', text))
    return bool(re.search(rf'(?<![\d-]){year}(?!\d)', text))


STOP = {'premier', 'première', 'premiers', 'premières', 'invention', 'création', 'brevet', 'lancement', 'construction',
        'commercialisation', 'édition', 'ouverture', 'inauguration', 'mise', 'service', 'France', 'moderne', 'publique'}


def full_extract(title):
    q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'redirects': 1, 'titles': title,
                                'prop': 'extracts', 'explaintext': 1})
    d = get(f'https://fr.wikipedia.org/w/api.php?{q}') or {}
    for p in d.get('query', {}).get('pages', {}).values():
        return p.get('extract', '') or ''
    return ''


def in_sentence(year, text, item):
    """l'année figure dans une phrase de l'article qui parle aussi de l'élément (un mot de son nom ou de « what »)"""
    words = {w.lower() for w in re.findall(r"[\wÀ-ÿ'-]{5,}", item['name'] + ' ' + item['what']) if w not in STOP}
    for sent in re.split(r'(?<=[.!?])\s+|\n+', text):
        if in_text(year, sent) and any(w in sent.lower() for w in words):
            return True
    return False


def save_image(url, dest):
    data = get(url, raw=True)
    if not data:
        return False
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(data))
        if im.mode in ('RGBA', 'LA', 'P'):
            im = im.convert('RGBA')
            bg = Image.new('RGB', im.size, (255, 255, 255))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = im.convert('RGB')
        im.thumbnail((800, 800))
        im.save(dest, 'JPEG', quality=84)
        return True
    except Exception:
        return False


def main():
    force = '--force' in sys.argv
    IMG.mkdir(parents=True, exist_ok=True)
    items, seen = [], set()
    for f in sorted(DIR.glob('*.json')):
        if f.name == OUT.name:
            continue
        for it in json.loads(f.read_text(encoding='utf-8')):
            key = slugify(it['name'])
            wkey = 'wiki:' + slugify(it['wiki'])
            if key in seen or wkey in seen:
                continue
            seen.update((key, wkey))
            items.append({**it, 'id': 'objet-' + key})
    print(f'{len(items)} éléments')

    info = wiki_info(sorted({it['wiki'] for it in items}))
    # titre introuvable : on cherche l'article par le titre proposé, puis par le nom
    found = {}
    for it in items:
        if it['wiki'] in info or it['wiki'] in found:
            continue
        for qtext in (it['wiki'], it['name']):
            q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'list': 'search', 'srsearch': qtext, 'srlimit': 1})
            hits = (get(f'https://fr.wikipedia.org/w/api.php?{q}') or {}).get('query', {}).get('search', [])
            if hits:
                found[it['wiki']] = hits[0]['title']
                break
    extra = wiki_info(sorted(set(found.values())))
    for asked, real in found.items():
        if real in extra:
            info[asked] = extra[real]
    years = qid_years([v['qid'] for v in info.values()])
    lines = []
    for it in items:
        w = info.get(it['wiki'])
        y = it['year']
        if not w:
            it['check'] = 'doute'
            it['why'] = 'article introuvable'
        else:
            it['page'] = w['page']
            wy = years.get(w['qid'], [])
            it['wikidata'] = wy
            if any(abs(v - y) <= 1 for v in wy):
                it['check'] = 'wikidata'
            elif in_text(y, w['extract']):
                it['check'] = 'texte'
            elif in_sentence(y, full_extract(w['page']), it):
                it['check'] = 'article'
            else:
                it['check'] = 'doute'
                it['why'] = f'wikidata {wy}'
            dest = IMG / f"{it['id']}.jpg"
            if w.get('thumb') and (force or not dest.exists()):
                if save_image(w['thumb'], dest):
                    it['credit'] = w.get('image')
                time.sleep(0.2)
            elif dest.exists():
                it['credit'] = w.get('image')
            if dest.exists():
                it['image'] = dest.name
        if it['check'] == 'doute':
            lines.append(f"{it['id']}\t{y}\t{it.get('why')}\t{it['name']} — {it['what']} ({it['wiki']})")
    OUT.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding='utf-8')
    (DIR / 'objets-doutes.txt').write_text('\n'.join(lines), encoding='utf-8')
    from collections import Counter
    print('vérification :', dict(Counter(it['check'] for it in items)))
    print('images :', sum(1 for it in items if it.get('image')), '/', len(items))
    print('par thème :', dict(Counter(it['theme'] for it in items)))


if __name__ == '__main__':
    main()
