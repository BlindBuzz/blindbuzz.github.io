"""Années vérifiées (TimeBuzz, « Avant ou après ? » : l'année est la réponse, aucune erreur permise).

  py -3 tools/annees.py fusion   réponses des agents (.tmp/work/annees/reponses/*.json) + années confirmées par plusieurs sources -> verifiees.json
  py -3 tools/annees.py          applique verifiees.json à la banque (fait aussi par build_bank)
Une année incertaine, jamais vérifiée, ou écrite dans le titre (« Doom (1993) ») reçoit `yearDoubt` : la musique reste dans BlindBuzz mais ne sort plus dans les jeux d'années.
Corriger à la main : .tmp/work/annees/corrections.json {id: {"year": 1994, "sur": true, "source": "…"}} (passe avant tout le reste).
"""
import json, re, sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / '.tmp' / 'work' / 'annees'
BANK = ROOT / 'public' / 'bank' / 'bank.json'


def lire(p, d):
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else d


def fusion():
    tracks = {t['id']: t for t in lire(BANK, {})['tracks']}
    v = {i: {'year': tracks[i]['year'], 'sur': True, 'source': 'plusieurs bases'} for i in lire(DIR / 'confirmees.json', []) if i in tracks}
    objets = lire(ROOT / '.tmp/work/objets/objets.json', [])
    v.update({o['id']: {'year': o['year'], 'sur': True, 'source': 'wikidata'} for o in objets if o.get('check') == 'wikidata' and o['year'] in (o.get('wikidata') or [])})
    for f in sorted((DIR / 'reponses').glob('*.json')):
        for r in lire(f, []):
            v[r['id']] = {k: r[k] for k in ('year', 'sur', 'source', 'note', 'what') if r.get(k) not in (None, '')}
            v[r['id']].setdefault('year', None)
    v.update(lire(DIR / 'corrections.json', {}))
    (DIR / 'verifiees.json').write_text(json.dumps(v, ensure_ascii=False, indent=1), encoding='utf-8')
    print('années vérifiées :', len(v), '| sûres', sum(bool(x.get('sur') and x['year']) for x in v.values()))


def run():
    v = lire(DIR / 'verifiees.json', None)
    if v is None:
        return
    bank = lire(BANK, None)
    change, doute, jamais = [], 0, []
    for t in bank['tracks']:
        r = v.get(t['id'])
        t.pop('yearDoubt', None)
        if r and r.get('year') and r['year'] != t.get('year'):
            change.append((t['id'], t.get('year'), r['year']))
            t['year'] = r['year']
        if r and r.get('what') and t['category'] == 'objet':
            t['detail'] = r['what']
        # « Générique (1994) » : l'année ne doit jamais être écrite sur la fiche, c'est la réponse de TimeBuzz
        if t.get('song'):
            t['song'] = re.sub(r'\s*\((?:19|20)\d\d\)$', '', t['song'])
        ecrite = t.get('year') and re.search(rf"(?<!\d){abs(t['year'])}(?!\d)", ' '.join(str(t.get(k) or '') for k in ('title', 'song', 'detail', 'artist')))
        if t.get('year') and (ecrite or not (r and r.get('sur') and r.get('year'))):
            t['yearDoubt'] = True
            doute += 1
            if not r:
                jamais.append(t['id'])
    BANK.write_text(json.dumps(bank, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'années : {len(change)} corrigées, {doute} incertaines (hors des jeux d\'années)' + (f', dont {len(jamais)} JAMAIS VÉRIFIÉES : {jamais[:8]}' if jamais else ''))
    return change


if __name__ == '__main__':
    fusion() if 'fusion' in sys.argv else run()
