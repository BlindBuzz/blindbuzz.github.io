"""PopBuzz : assemble les questions (images trouvées par pop_images.py et pop_logos.mjs + textes) et prépare les images privées.

Usage : py -3 tools/pop.py [--check]      puis py -3 tools/upload_bank.py      (tools/jeux.py et build_bank l'appellent aussi)
- Sources : .tmp/work/pop/ -> trouve-*.json, img/<thème>/<clé>[~n].jpg, textes.txt, prefectures.txt, silhouettes.txt, monuments-banque.txt.
- Relu à l'œil : refus.txt (clés à écarter), recadrer.txt (clé gauche haut droite bas), titres.txt (clé|réponse|alias|niveau : corrections).
- Résultat : clé « jeux.pop » de bank.json (LignePop dans src/jeux/contenu.ts) et public/bank/covers/pop-<empreinte>.jpg. Privé : jamais dans le dépôt.
"""
import hashlib
import io
import json
import re
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

from common import ROOT

POP = ROOT / '.tmp' / 'work' / 'pop'
IMG = POP / 'img'
BANK = ROOT / 'public' / 'bank'
COTE, QUALITE = 600, 62
CONSOLES = {'NES': 'NES', 'SNES': 'Super Nintendo', 'N64': 'Nintendo 64', 'GB': 'Game Boy', 'GBC': 'Game Boy Color', 'GBA': 'Game Boy Advance', 'NDS': 'Nintendo DS', '3DS': 'Nintendo 3DS', 'GC': 'GameCube', 'WII': 'Wii',
            'WIIU': 'Wii U', 'PS1': 'PlayStation', 'PS2': 'PlayStation 2', 'DC': 'Dreamcast', 'MD': 'Mega Drive', 'SMS': 'Master System', '2600': 'Atari 2600'}
QUESTIONS = {'resume': 'Quelle œuvre est mal racontée ?', 'expr': "Complète l'expression", 'qui': 'Qui a dit (ou écrit) ça ?'}
# mots qui ne suffisent pas à eux seuls pour nommer quelqu'un
VIDES = set('capitaine docteur general princesse prince monsieur madame barbe king iron captain black green majin le la les l un une detective chat king professeur roi reine pere mere tante oncle sans son man woman girl boy dark doc jar '
            'jr de du des van von saint san super big little petit petite grand grande bad lady young'.split())


def cle(s):
    from fetch_covers import norm
    return norm(s)


def lignes(nom):
    f = POP / nom
    return [[y.strip() for y in x.split('|')] for x in f.read_text(encoding='utf-8').splitlines() if x.strip() and not x.startswith('#')] if f.exists() else []


def trouve():
    d = {}
    for n in ('ecrans', 'jeux', 'wiki', 'persos', 'logos'):
        f = POP / f'trouve-{n}.json'
        if f.exists():
            d |= json.loads(f.read_text(encoding='utf-8'))
    return d


def unique(l, sauf=''):
    vus, out = {cle(sauf)}, []
    for x in l:
        x = (x or '').strip()
        if x and cle(x) and cle(x) not in vus:
            vus.add(cle(x))
            out.append(x)
    return out


def alias_oeuvre(r):
    """« Matrix 3 : Revolutions » accepte aussi « Matrix 3 », « Revolutions » et « Matrix »"""
    out = []
    m = re.split(r'\s*:\s+|\s+[-–]\s+', r)
    if len(m) > 1:
        out += [x for x in (m[0], m[-1]) if len(cle(x)) >= 4 and cle(x) not in ('mission', 'le film', 'film', 'episode 1')]
    for x in [r, *out[:1]]:
        n = re.sub(r'\s+(\d{1,2}|[IVX]{1,4})$', '', x)
        if n != x and len(cle(n)) >= 3 and not cle(n).isdigit():
            out.append(n)
    m = re.match(r'(Harry Potter|Indiana Jones|Percy Jackson|Pirates des Caraïbes|Le Seigneur des anneaux|Star Wars|Fast (?:&|and) Furious)\b', r)
    return out + ([m.group(1)] if m else [])


def majuscule(s):
    return s[:1].upper() + s[1:]


GENERIQUE = re.compile(r"^(une? )?(sous-genre|espèces?|genre|famille|variété|nom commun|mustelidae|type|plante|légume$|fruit$)( |$)|homonymie|vernaculaire| in |wikim|dans l'univers|disambiguation|\([a-z]+ [a-z]+\)", re.I)
ANGLAIS = re.compile(r'\b(of|in|with|used|based|the|by|breed|game|stew|dish|species|vegetable|instrument$)\b', re.I)
FRANCAIS = re.compile(r"\b(de|du|des|une?|et|à)\b|\b[dl]'", re.I)


def info(s, r):
    """courte description de Wikipédia ; rien si elle est vide, trop longue ou redonne la réponse"""
    s = re.sub(r'\s+', ' ', s or '').strip().rstrip('.')
    if GENERIQUE.search(s) or (ANGLAIS.search(s) and not FRANCAIS.search(s)):
        return ''
    s = re.sub(r'\bet oligarque ', '', s)
    s = re.split(r', (?:condamn|accus|connu|notamment|que l|qui |dont )', s)[0]
    if len(s) > 85:
        s = re.split(r'\s*[(,;]', s)[0]
    return '' if len(s) > 85 or len(s) < 4 else majuscule(s)


def reponses(l, refus, titres):
    """dictionnaire clé -> ligne, sans les images"""
    out, par_tt = {}, {}
    fichiers = defaultdict(list)
    for f in sorted(IMG.glob('*/*.jpg')):
        k = f'{f.parent.name}/{f.stem}'
        if k not in refus and k.split('~')[0] not in refus:
            fichiers[k.split('~')[0]].append(f)
    noms = Counter()  # morceaux de noms (célébrités, personnages) : gardés seulement s'ils désignent une seule personne
    mots = {}
    for k, x in l.items():
        t = k.split('/')[0]
        if t in ('star', 'perso'):
            m = [y for y in re.split(r'[\s]+', re.sub(r'\([^)]*\)', '', x['rep'])) if y]
            c = []
            if len(m) > 1:
                fin = [y for y in m if cle(y) not in ('jr',) and not re.fullmatch(r'[IVX]+', y)]
                c = ([fin[-1]] if cle(fin[-1]) != cle(m[0]) else []) + ([m[0]] if t == 'perso' else [])
            mots[k] = [y for y in c if len(cle(y)) > 2 and cle(y) not in VIDES]
            noms.update({(t, cle(y)) for y in [*mots[k], x['rep'], *m, *x.get('alias', [])]})
    for k, fic in fichiers.items():
        t = k.split('/')[0]
        x = l.get(k)
        if t == 'pays' or not x:
            if t != 'pays':
                print('  image sans fiche :', k)
            continue
        r, a, n = x['rep'], list(x.get('alias') or []), int(x.get('niveau') or 2)
        if k in titres:
            r2, a2, n2 = (titres[k] + ['', '', ''])[:3]
            a2 = a2.split(';')
            a, r, n = [y for y in [*a, *a2] if y[:1] != '-' and '-' + y not in a2], r2 or r, int(n2 or n)  # « -nom » retire un alias
        r = re.sub(r'\s*\((?:19|20)\d\d\)$', '', r)
        q = d = ''
        if t in ('film', 'serie', 'anim', 'anime'):
            a += alias_oeuvre(r)
            if x.get('nom'):
                a += [x['nom'], *alias_oeuvre(x['nom'])]
            an = x.get('an_banque') or x.get('annee')
            d = ' · '.join(str(y) for y in (an, (x.get('real') or [None])[0]) if y)
        elif t == 'jeu':
            a += alias_oeuvre(r)
            s = (x.get('source') or '').split(' ')[0]
            d = CONSOLES.get(s, '') or re.sub(r',? (?:Inc|Ltd|LLC|Co)\b\.?.*$', '', x.get('studio') or '')  # l'année de Steam est souvent celle d'une réédition
            if r.startswith('Pokémon') and 'Snap' not in r and 'Stadium' not in r:
                a.append('Pokémon')
                a += ['Pokémon ' + y for y in r.replace('Pokémon ', '').split(' et ')]
        elif t in ('star', 'perso'):
            a += [y for y in mots[k] if noms[(t, cle(y))] == 1]
            if t == 'star':
                d = info(x.get('info'), r)
            else:
                d = x.get('oeuvre') or ''
                if d == 'Pokémon':
                    q = 'Quel est ce Pokémon ?'
        elif t in ('animal', 'cuisine', 'art', 'objet', 'monument'):
            d = info(x.get('info'), r)
            a += [x['page']] if x.get('page') and '(' not in x['page'] and t != 'animal' and len(x['page']) < 40 and not re.search(r'page', x.get('info') or '') else []
        if d and cle(d) == cle(r):
            d = ''
        e = {'t': t, 'n': n, 'r': r, 'a': unique(a, r), 'f': fic, 'k': k}
        if q:
            e['q'] = q
        if d:
            e['d'] = d
        tt = x.get('tt')
        if tt and tt in par_tt:  # même œuvre sous deux titres : on garde le plus court
            g = par_tt[tt]
            gagne, perd = (e, g) if len(r) < len(g['r']) else (g, e)
            gagne['a'] = unique([*gagne['a'], perd['r'], *perd['a']], gagne['r'])
            gagne['n'] = min(gagne['n'], perd['n'])
            out.pop(perd['k'], None)
            out[gagne['k']] = par_tt[tt] = gagne
            continue
        if tt:
            par_tt[tt] = e
        out[k] = e
    fusion = {}
    for e in out.values():  # même réponse dans le même thème (« Tomb Raider » de 1996 et de 2013) : une question, plusieurs images
        g = fusion.setdefault((e['t'], cle(e['r'])), e)
        if g is not e:
            g['f'] += e['f']
            g['a'] = unique([*g['a'], *e['a']], g['r'])
            g.pop('d', None)
    return list(fusion.values())


def image(f, coupe):
    im = Image.open(f).convert('RGB')
    if coupe:
        g, h, d, b = coupe
        im = im.crop((round(g * im.width), round(h * im.height), round(d * im.width), round(b * im.height)))
    im.thumbnail((COTE, COTE), Image.LANCZOS)
    t = io.BytesIO()
    im.save(t, 'JPEG', quality=QUALITE, optimize=True, progressive=True)
    o = t.getvalue()
    return hashlib.sha1(o).hexdigest()[:12], o


def pays():
    """code -> (nom, autres noms) : la liste du jeu de drapeaux"""
    s = (ROOT / 'src' / 'jeux' / 'pays.ts').read_text(encoding='utf-8')
    out = {}
    for m in re.finditer(r"^  \['(\w\w)', (\"[^\"]+\"|'(?:[^'\\]|\\.)+'), (\d)(?:, \[(.*?)\])?\],", s, re.M):
        out[m.group(1)] = (m.group(2)[1:-1].replace("\\'", "'"), [y[1:-1].replace("\\'", "'") for y in re.findall(r"\"[^\"]+\"|'(?:[^'\\]|\\.)+'", m.group(4) or '')])
    return out


def textes(pb):
    out = []
    for x in lignes('textes.txt'):
        g, n, t, r, a, d = (x + [''] * 6)[:6]
        if g not in ('rebus', *QUESTIONS) or n not in '123' or not t or not r:
            pb.append(f'pop : ligne mal formée « {t[:60]} »')
            continue
        e = {'t': 'emoji' if g == 'rebus' else 'devine', 'n': int(n), 'r': r, 'a': unique([*a.split(';'), *(alias_oeuvre(r) if g in ('rebus', 'resume') else [])], r), 'x': t}
        if g != 'rebus':
            e['q'] = QUESTIONS[g]
        if d:
            e['d'] = d
        out.append(e)
    for num, dep, ville, n in lignes('prefectures.txt'):
        nu = re.sub(r"^(l'|le |la |les )", '', dep)
        out.append({'t': 'pays', 'n': int(n), 'r': ville, 'a': [], 'x': f'{majuscule(nu)} ({num})', 'q': 'Quelle est la préfecture de ce département ?', 'w': f'dep {num}'})
    return out


def construire(pb):
    refus = set(' '.join(x for x in (POP / 'refus.txt').read_text(encoding='utf-8').splitlines() if not x.startswith('#')).split())
    coupes = {x.split()[0]: [float(y) for y in x.split()[1:]] for x in (POP / 'recadrer.txt').read_text(encoding='utf-8').splitlines() if x.strip() and not x.startswith('#')}
    titres = {x[0]: x[1:] for x in lignes('titres.txt')}
    l = reponses(trouve(), refus, titres)
    noms = pays()
    for code, _, n in lignes('silhouettes.txt'):
        f = IMG / 'pays' / f'{code}.jpg'
        if f'pays/{code}' in refus or not f.exists():
            continue
        r, a = noms.get(code) or {'gl': ('Groenland', [])}[code]
        l.append({'t': 'pays', 'n': int(n), 'r': r, 'a': a, 'f': [f], 'k': f'pays/{code}', 'q': 'Quel pays a cette forme ?' if code != 'gl' else 'Quel territoire a cette forme ?'})
    banque = {t['title']: t for t in json.loads((BANK / 'bank.json').read_text(encoding='utf-8'))['tracks'] if t['category'] == 'objet'}
    for titre, n, r, a in lignes('monuments-banque.txt'):
        t = banque.get(titre)
        f = BANK / t['cover'] if t and t.get('cover') else None
        if not f or not f.exists():
            pb.append(f'pop : monument « {titre} » absent de la banque')
            continue
        l.append({'t': 'monument', 'n': int(n), 'r': r, 'a': unique(a.split(';'), r), 'f': [f], 'k': 'monument/' + cle(r)})
    for e in l:  # une seule image par œuvre (demande de Gabin, 24/12/2026)
        e['f'] = e['f'][:1]
    # images
    travaux = [(f, coupes.get(f'{f.parent.name}/{f.stem}')) for e in l for f in e['f']]
    with ThreadPoolExecutor(8) as p:
        faites = dict(zip([f for f, _ in travaux], p.map(lambda x: image(*x), travaux)))
    deja, octets = {}, {}
    for e in l:
        e['i'] = []
        for f in e.pop('f'):
            h, o = faites[f]
            if h in deja and deja[h] != e['k'] and e['t'] != 'logo':
                print(f'  même image : {deja[h]} et {e["k"]}')
            deja[h] = e['k']
            octets[h] = o
            if h not in e['i']:
                e['i'].append(h)
        del e['k']
    l += textes(pb)
    # doublons dans un même thème (la partie ne pose jamais deux fois la même réponse, mais autant le savoir)
    vus = {}
    for e in l:
        if not e['a']:
            del e['a']
        k = (e['t'], cle(e['r']), e.get('q'), e.get('x'))
        if k in vus:
            pb.append(f'pop : deux fois « {e["r"]} » dans {e["t"]}')
        vus[k] = 1
    return l, octets


def ranger(octets):
    """écrit les images, retire celles qui ne servent plus"""
    d = BANK / 'covers'
    for h, o in octets.items():
        f = d / f'pop-{h}.jpg'
        if not f.exists():
            f.write_bytes(o)
    for f in d.glob('pop-*.jpg'):
        if f.stem[4:] not in octets:
            f.unlink()
    return sum(len(o) for o in octets.values())


if __name__ == '__main__':
    pb = []
    l, octets = construire(pb)
    if pb:
        raise SystemExit('À corriger :\n' + '\n'.join(pb))
    print(len(l), 'questions', dict(Counter(e['t'] for e in l)), 'niveaux', dict(Counter(e['n'] for e in l)))
    if '--check' in sys.argv:
        print(f'{len(octets)} images, {sum(map(len, octets.values())) / 1e6:.0f} Mo')
    else:
        b = json.loads((BANK / 'bank.json').read_text(encoding='utf-8'))
        b['jeux']['pop'] = l
        print(f'{len(octets)} images, {ranger(octets) / 1e6:.0f} Mo')
        (BANK / 'bank.json').write_text(json.dumps(b, ensure_ascii=False, indent=1), encoding='utf-8')
