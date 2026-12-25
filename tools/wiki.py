"""Lire Wikipédia à plusieurs sans se faire bloquer (cache commun, 50 articles par demande, une demande à la fois).

  py -3 tools/wiki.py lire fr "Titre 1" "Titre 2"      début de l'article + phrases où une année est liée à une sortie / création
  py -3 tools/wiki.py lire fr "Titre" --mot 1874       phrases qui contiennent ce mot (ou cette année)
  py -3 tools/wiki.py cherche en "Trampoline inventor"  5 articles trouvés, avec leur début
"""
import hashlib, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
DIR = Path(__file__).resolve().parent.parent / '.tmp' / 'work' / 'annees'
CACHE = DIR / 'cache'
CACHE.mkdir(parents=True, exist_ok=True)
VERROU = DIR / 'verrou'
PAUSE = DIR / 'pause'
DATE = re.compile(r'(sort(i|ie|ies|ent)\b|diffus|paru|publi|commercialis|invent|créé|création|fond[ée]|inaugur|achev|constru|brevet|lanc[ée]|première|released?|premier|aired|published|invented|founded|opened|completed|patent|built|introduced|single)', re.I)


def attendre():
    """une demande à la fois, au moins 1,2 s d'écart, et rien tant que le site demande d'attendre (fichier « pause »)"""
    fin = time.time() + 400
    while time.time() < fin:
        try:
            if time.time() < float(PAUSE.read_text()):
                time.sleep(1)
                continue
        except (OSError, ValueError):
            pass
        try:
            os.close(os.open(VERROU, os.O_CREAT | os.O_EXCL))
            return
        except OSError:
            try:
                if time.time() - VERROU.stat().st_mtime > 1.2:
                    VERROU.unlink()
                    continue
            except OSError:
                pass
            time.sleep(.1)


def api(lang, params):
    url = f'https://{lang}.wikipedia.org/w/api.php'
    corps = urllib.parse.urlencode({'format': 'json', 'formatversion': 2, 'action': 'query', **params}).encode()
    for i in range(8):
        attendre()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=corps, headers={'User-Agent': 'QuizYears/1.0 (personal project)'}), timeout=40) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                PAUSE.write_text(str(time.time() + min(120, int(e.headers.get('retry-after') or 20) + 1)))
            else:
                time.sleep(3)
        except Exception:
            time.sleep(3)
    return None


def fichier(cle):
    return CACHE / (hashlib.sha1(cle.encode()).hexdigest() + '.json')


def propre(t):
    """wikicode -> texte lisible (la fiche de droite est gardée : « date de sortie = … »)"""
    t = re.sub(r'<!--.*?-->|<ref[^>/]*/>|<ref.*?</ref>', '', t, flags=re.S)
    t = re.sub(r'\{\{\s*(?:date|start date|film date|video game release|vgrelease|date-|dates?)[^|}]*\|([^{}]*)\}\}', lambda m: ' '.join(x for x in m[1].split('|') if '=' not in x), t, flags=re.I)
    t = re.sub(r'\{\{[^{}|]*\|([^{}]*)\}\}', lambda m: ' '.join(m[1].split('|')), t)
    t = re.sub(r'\{\{[^{}]*\}\}', '', t)
    t = re.sub(r'\[\[(?:Fichier|File|Image|Catégorie|Category):[^\]]*\]\]', '', t)
    t = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', t)
    t = re.sub(r"\[https?:\S+ ?([^\]]*)\]|<[^>]+>|'{2,}", r'\1', t)
    return t


def lire(lang, titres):
    """{titre demandé: {'title', 'texte'} ou None}, 50 articles par demande"""
    out, reste = {}, []
    for t in dict.fromkeys(titres):
        f = fichier(f'{lang}|{t}')
        if f.exists():
            out[t] = json.loads(f.read_text(encoding='utf-8'))
        else:
            reste.append(t)
    while reste:
        lot, reste = reste[:50], reste[50:]
        d = api(lang, {'prop': 'revisions', 'rvprop': 'content', 'rvslots': 'main', 'redirects': 1, 'titles': '|'.join(lot)})
        if d is None:
            print('ÉCHEC : le site ne répond pas, réessaie dans une minute')
            continue
        q = d.get('query', {})
        alias = {x['from']: x['to'] for x in q.get('normalized', []) + q.get('redirects', [])}
        ps = {p['title']: p for p in q.get('pages', []) if not p.get('missing') and p.get('revisions')}
        suite = 'continue' in d
        for t in lot:
            y = t
            for _ in range(3):
                y = alias.get(y, y)
            if y not in ps and suite:
                reste.append(t)  # réponse trop grosse : la fin au tour suivant
                continue
            out[t] = {'title': y, 'texte': propre(ps[y]['revisions'][0]['slots']['main']['content'])} if y in ps else None
            fichier(f'{lang}|{t}').write_text(json.dumps(out[t], ensure_ascii=False), encoding='utf-8')
    return out


def debut(texte):
    """la première phrase en gras de l'article arrive après la fiche"""
    lignes = [x.strip() for x in texte.split('\n')]
    return re.sub(r'\s+', ' ', ' '.join(x for x in lignes if len(x) > 80 and not x.startswith(('|', '{', '!', '*')))[:700])


def main():
    a = sys.argv[1:]
    mot = None
    if '--mot' in a:
        i = a.index('--mot')
        mot = a[i + 1]
        del a[i:i + 2]
    mode, lang, textes = a[0], a[1], a[2:]
    if mode == 'cherche':
        for t in textes:
            f = fichier(f'?{lang}|{t}')
            if not f.exists():
                d = api(lang, {'generator': 'search', 'gsrsearch': t, 'gsrlimit': 6, 'prop': 'extracts', 'exintro': 1, 'explaintext': 1, 'exlimit': 6})
                if d is None:
                    print('ÉCHEC : le site ne répond pas, réessaie dans une minute')
                    continue
                f.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
            d = json.loads(f.read_text(encoding='utf-8'))
            print(f'### recherche « {t} »')
            for p in sorted(d.get('query', {}).get('pages', []), key=lambda p: p.get('index', 9)):
                print(f"- {p['title']} : " + re.sub(r'\s+', ' ', p.get('extract') or '')[:350])
        return
    for t, p in lire(lang, textes).items():
        if not p:
            print(f'### {t} : page absente')
            continue
        print(f"### {p['title']} — https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(p['title'].replace(' ', '_'))}")
        texte = p['texte']
        if not mot:
            print(debut(texte))
            for s in re.findall(r'^\s*\|\s*([^=|\n]*(?:date|sortie|année|début|création|release|released|aired|first|published)[^=|\n]*=[^\n]*\d{4}[^\n]*)', texte, re.I | re.M)[:5]:
                print('  [fiche]', re.sub(r'\s+', ' ', s)[:160])
        phrases = [re.sub(r'\s+', ' ', s).strip() for s in re.split(r'(?<=[.!?])\s+|\n', texte)]
        ok = [s for s in phrases if (mot.lower() in s.lower() if mot else not s.startswith('|') and re.search(r'\b\d{3,4}\b', s) and DATE.search(s))]
        for s in ok[: 12 if mot else 7]:
            print('  •', s[:260])


if __name__ == '__main__':
    main()
