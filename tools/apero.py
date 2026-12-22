"""Questions et cartes d'ApéroBuzz : vérifie .tmp/work/apero/contenu.json et le range dans public/bank/bank.json (clé « apero »).

Usage : node .tmp/work/apero/vedettes.mjs   (réécrit contenu.json depuis listes.json + les cartes écrites dans vedettes.mjs)
        py -3 tools/apero.py [--check]      puis py -3 tools/upload_bank.py
Les textes sont PRIVÉS (choix de Gabin, 23/12/2026) : livrés avec la banque après le code BlindBuzz, jamais dans le dépôt public.
"""
import json
import re
import sys
import unicodedata

from common import ROOT

SRC = ROOT / '.tmp' / 'work' / 'apero' / 'contenu.json'
BANK = ROOT / 'public' / 'bank' / 'bank.json'
MOODS = ('apero', 'corse', 'coquin')
BALISE = re.compile(r'\{[A-C]\}|\[(?:[^\s\]]+ )?\d+\]')


def cle(s: str) -> str:
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub(r'[^a-z0-9]+', ' ', ''.join(c for c in s if not unicodedata.combining(c))).strip()


def verifier(c: dict) -> list[str]:
    pb = []

    def liste(nom, textes, maxi):
        vus = set()
        for t in textes:
            if not isinstance(t, str) or not t.strip():
                pb.append(f'{nom} : entrée vide')
                continue
            if len(t) > maxi:
                pb.append(f'{nom} : trop long ({len(t)}) « {t[:60]}… »')
            if cle(t) in vus:
                pb.append(f'{nom} : doublon « {t[:60]} »')
            vus.add(cle(t))
            if re.search(r'\(e\)|·e|_|[{}\[\]]', BALISE.sub('', t)):
                pb.append(f'{nom} : balise ou accord douteux « {t[:80]} »')
            if '{B}' in t and '{A}' not in t:
                pb.append(f'{nom} : B sans A « {t[:80]} »')

    for nom in ('JAMAIS', 'QUI_DE_NOUS', 'ACTIONS', 'VERITES'):
        liste(nom, [t for m in MOODS for t in c[nom][m]], 170)
    liste('PREFERES', [' / '.join(p) for m in MOODS for p in c['PREFERES'][m]], 200)
    liste('PAIRES', [' / '.join(p) for p in c['PAIRES']], 60)
    liste('BOMBE', c['BOMBE'], 60)
    liste('TROIS', c['TROIS'], 120)
    liste('ENCHERES', c['ENCHERES'], 80)
    liste('MOTS', [x['mot'] for x in c['MOTS']], 30)
    liste('JUMEAUX', c['JUMEAUX'], 80)
    liste('TOURNEE', [x['t'] for x in c['TOURNEE']], 260)
    liste('fins de règle', [x['fin'] for x in c['TOURNEE'] if x['k'] == 'regle'], 200)
    liste('DEBOUT', [x['t'] for x in c['DEBOUT']], 220)
    for nom, champ in (('TRIBUNAL', 't'), ('CURSEUR', 't'), ('FILMS', 't'), ('FILMS', 'r'), ('ROUE', 't')):
        liste(nom, [x[champ] for x in c[nom]], 170)
    liste('CERCLE', [v[1] for v in c['CERCLE'].values()], 200)
    if sorted(map(int, c['CERCLE'])) != list(range(1, 14)):
        pb.append('CERCLE : il faut les 13 valeurs')
    for x in c['TOURNEE'] + c['DEBOUT'] + c['TRIBUNAL'] + c['CURSEUR']:
        if x['m'] not in MOODS:
            pb.append(f"ambiance inconnue : {x['m']}")
    return pb


def run() -> None:
    if not SRC.exists():
        print('ApéroBuzz : pas de contenu ici, rien à ajouter')
        return
    c = json.loads(SRC.read_text(encoding='utf-8'))
    pb = verifier(c)
    if pb:
        raise SystemExit('ApéroBuzz, à corriger :\n' + '\n'.join(pb))
    if '--check' not in sys.argv:
        bank = json.loads(BANK.read_text(encoding='utf-8'))
        bank['apero'] = c
        BANK.write_text(json.dumps(bank, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"ApéroBuzz : contenu vérifié ({len(json.dumps(c, ensure_ascii=False)) // 1000} Ko)")


if __name__ == '__main__':
    run()
