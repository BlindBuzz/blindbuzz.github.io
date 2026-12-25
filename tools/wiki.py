"""Lire Wikipédia à plusieurs sans se faire bloquer (cache + une demande par seconde pour tout le PC).

  py -3 tools/wiki.py lire fr "Titre 1" "Titre 2"      début de l'article + phrases où une année est liée à une sortie / création
  py -3 tools/wiki.py lire fr "Titre" --mot 1874       phrases qui contiennent ce mot (ou cette année)
  py -3 tools/wiki.py cherche en "Trampoline inventor"  5 articles trouvés, avec leur début
"""
import hashlib, json, os, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
DIR = Path(__file__).resolve().parent.parent / '.tmp' / 'work' / 'annees'
CACHE = DIR / 'cache'
CACHE.mkdir(parents=True, exist_ok=True)
VERROU = DIR / 'verrou'
DATE = re.compile(r'(sort(i|ie|ies|ent)\b|diffus|paru|publi|commercialis|invent|créé|création|fond[ée]|inaugur|achev|constru|brevet|lanc[ée]|première|released?|premier|aired|published|invented|founded|opened|completed|patent|built|introduced|single)', re.I)


def attendre():
    """un seul appel par seconde, tous programmes confondus"""
    fin = time.time() + 120
    while time.time() < fin:
        try:
            f = os.open(VERROU, os.O_CREAT | os.O_EXCL)
            os.close(f)
            return
        except OSError:
            try:
                if time.time() - VERROU.stat().st_mtime > 1.0:
                    VERROU.unlink()
            except OSError:
                pass
            time.sleep(.15)


def get(lang, params):
    url = f'https://{lang}.wikipedia.org/w/api.php?' + urllib.parse.urlencode({'format': 'json', 'formatversion': 2, 'action': 'query', **params})
    f = CACHE / (hashlib.sha1(url.encode()).hexdigest() + '.json')
    if f.exists():
        return json.loads(f.read_text(encoding='utf-8'))
    for i in range(6):
        attendre()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'QuizYears/1.0 (personal project)'}), timeout=30) as r:
                d = json.load(r)
            f.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
            return d
        except Exception as e:
            err = e
            time.sleep(5 * (i + 1))
    print('ÉCHEC', err)
    return {}


def main():
    a = sys.argv[1:]
    mot = None
    if '--mot' in a:
        i = a.index('--mot')
        mot = a[i + 1]
        del a[i:i + 2]
    mode, lang, textes = a[0], a[1], a[2:]
    for t in textes:
        if mode == 'cherche':
            d = get(lang, {'generator': 'search', 'gsrsearch': t, 'gsrlimit': 5, 'prop': 'extracts', 'exintro': 1, 'explaintext': 1, 'exlimit': 5})
            print(f'### recherche « {t} »')
            for p in sorted(d.get('query', {}).get('pages', []), key=lambda p: p.get('index', 9)):
                print(f"- {p['title']} : " + re.sub(r'\s+', ' ', p.get('extract') or '')[:350])
            continue
        d = get(lang, {'titles': t, 'prop': 'extracts', 'explaintext': 1, 'redirects': 1})
        p = (d.get('query', {}).get('pages') or [{'missing': True}])[0]
        if p.get('missing'):
            print(f'### {t} : page absente')
            continue
        texte = p.get('extract') or ''
        print(f"### {p['title']} — https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(p['title'].replace(' ', '_'))}")
        if not mot:
            print(re.sub(r'\s+', ' ', texte)[:700])
        phrases = [re.sub(r'\s+', ' ', s).strip() for s in re.split(r'(?<=[.!?])\s+|\n', texte)]
        ok = [s for s in phrases if (mot.lower() in s.lower() if mot else re.search(r'\b\d{3,4}\b', s) and DATE.search(s))]
        for s in ok[: 12 if mot else 7]:
            print('  •', s[:260])


main()
