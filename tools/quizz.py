# QuizzBuzz : contrôle les thèmes écrits dans .tmp/work/quizz/themes et les assemble dans la banque privée.
#   py -3 tools/quizz.py --check <id> …   contrôle ces thèmes
#   py -3 tools/quizz.py --suite <lot> …  contrôle les mini-thèmes de « 4 à la suite » (suite/<A-F>.json)
#   py -3 tools/quizz.py --plus <id> …    contrôle leur niveau 4 et leurs questions longues (plus/<id>.json)
#   py -3 tools/quizz.py                  contrôle tout, puis ajoute « quizz », « quizzLongues » et « quizzSuite » à public/bank/bank.json (privé, jamais sur GitHub)
import collections, json, re, sys, unicodedata
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SRC = RACINE / '.tmp/work/quizz'
sys.stdout.reconfigure(encoding='utf-8')

def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub(r'[^a-z0-9]+', ' ', ''.join(c for c in s if unicodedata.category(c) != 'Mn')).strip()
VIDES = set('le la les l un une des de du d et a au aux en dans sur par pour qui que quoi quel quelle quels quelles est ce c s se son sa ses qu il elle on ne pas plus avec'.split())
mots = lambda s: {m for m in norm(s).split() if m not in VIDES}

# Relecture : corrections.json = { texte exact de la question (ou du 1er indice) d'origine : { champs corrigés : q / i, r, a, x, d } }
# (les questions retirées sont dans refusees.txt)
_corr = SRC / 'corrections.json'
CORR = {norm(k): v for k, v in json.loads(_corr.read_text(encoding='utf-8')).items()} if _corr.exists() else {}
def corrige(x):
    """La question telle qu'elle doit être jouée (un champ vide est retiré)"""
    k = norm(x['i'][0] if x.get('i') else x.get('q') or '')
    return {c: v for c, v in {**x, **CORR[k]}.items() if v or c == 'd'} if k in CORR else x

def controler(idt, mini=100):
    f = SRC / 'themes' / f'{idt}.json'
    if not f.exists(): return [f'fichier absent : {f}'], []
    try: d = json.loads(f.read_text(encoding='utf-8-sig'))
    except Exception as e: return [f'JSON illisible : {e}'], []
    pb, qs, vus = [], [corrige(x) for x in d.get('questions', [])], []
    if d.get('id') != idt: pb.append('id différent du nom de fichier')
    reps, debuts, nb = collections.Counter(), collections.Counter(), collections.Counter()
    for i, x in enumerate(qs, 1):
        ici = f"n°{i} « {str(x.get('q'))[:60]} »"
        q, r = x.get('q'), x.get('r')
        if not isinstance(q, str) or not isinstance(r, str) or x.get('d') not in (1, 2, 3): pb.append(f'{ici} : q, r ou d manquant'); continue
        if set(x) - {'q', 'r', 'a', 'd', 'x'}: pb.append(f'{ici} : champ inconnu')
        if not 15 <= len(q) <= 160: pb.append(f'{ici} : longueur {len(q)}')
        if not re.search(r'(\?|…|\.\.\.)\s*»?$', q): pb.append(f'{ici} : doit finir par ? ou …')
        if not 1 <= len(r) <= 45: pb.append(f'{ici} : réponse trop longue ({len(r)})')
        if len(x.get('x') or '') > 140: pb.append(f'{ici} : précision trop longue')
        if not isinstance(x.get('a', []), list) or any(not isinstance(a, str) for a in x.get('a', [])): pb.append(f'{ici} : « a » doit être une liste de textes')
        if norm(r) and len(norm(r)) > 3 and f' {norm(r)} ' in f' {norm(q)} ': pb.append(f'{ici} : la réponse est dans la question')
        if re.search(r'\b(actuel|actuelle|actuellement|aujourd.hui|à ce jour|dernier en date)\b', q, re.I): pb.append(f'{ici} : pas intemporel')
        if '—' in q + r + (x.get('x') or ''): pb.append(f'{ici} : pas de tiret long')
        m = mots(q)
        for j, (m2, r2) in enumerate(vus, 1):
            if m and m2 and (len(m & m2) / len(m | m2) > (.6 if r2 == norm(r) else .85)): pb.append(f'{ici} : trop proche de la n°{j}'); break
        vus.append((m, norm(r))); reps[norm(r)] += 1; nb[x['d']] += 1
        debuts[' '.join(norm(q).split()[:3])] += 1
    pb += [f'réponse « {r} » utilisée {n} fois' for r, n in reps.items() if n > 3]
    pb += [f'{n} questions commencent par « {t} »' for t, n in debuts.items() if n > 14]
    if len(qs) < mini: pb.append(f'{len(qs)} questions, il en faut au moins {mini}')
    pb += [f'niveau {k} : {nb[k]} questions, il en faut au moins 30' for k in (1, 2, 3) if nb[k] < 30]
    return pb, qs

def controler_plus(idt):
    """Niveau 4 et questions longues"""
    f = SRC / 'plus' / f'{idt}.json'
    if not f.exists(): return [f'fichier absent : {f}'], {}
    try: d = json.loads(f.read_text(encoding='utf-8-sig'))
    except Exception as e: return [f'JSON illisible : {e}'], {}
    d['expert'], d['longues'] = [corrige(x) for x in d.get('expert', [])], [corrige(x) for x in d.get('longues', [])]
    pb, ex, lo = [], d['expert'], d['longues']
    if d.get('id') != idt: pb.append('id différent du nom de fichier')
    base = controler(idt)[1]
    deja = [(mots(x['q']), norm(x['r'])) for x in base]
    for i, x in enumerate(ex, 1):
        q, r = x.get('q') or '', x.get('r') or ''
        ici = f'expert n°{i} « {q[:50]} »'
        if set(x) - {'q', 'r', 'a', 'x'}: pb.append(f'{ici} : champ inconnu')
        if not 15 <= len(q) <= 100: pb.append(f'{ici} : longueur {len(q)}')
        if not re.search(r'(\?|…)\s*»?$', q): pb.append(f'{ici} : doit finir par ? ou …')
        if not 1 <= len(r) <= 45: pb.append(f'{ici} : réponse vide ou trop longue')
        if len(norm(r)) > 3 and f' {norm(r)} ' in f' {norm(q)} ': pb.append(f'{ici} : la réponse est dans la question')
        if '—' in q + r + (x.get('x') or ''): pb.append(f'{ici} : pas de tiret long')
        m = mots(q)
        if any(r2 == norm(r) and m and m2 and len(m & m2) / len(m | m2) > .5 for m2, r2 in deja): pb.append(f'{ici} : déjà posée')
        deja.append((m, norm(r)))
    reps = collections.Counter()
    for i, x in enumerate(lo, 1):
        ind, r = x.get('i') or [], x.get('r') or ''
        ici = f'longue n°{i} « {r} »'
        if set(x) - {'i', 'r', 'a'}: pb.append(f'{ici} : champ inconnu')
        if len(ind) != 4 or any(not isinstance(t, str) for t in ind): pb.append(f'{ici} : il faut 4 indices'); continue
        for k, t in enumerate(ind, 1):
            if not 55 <= len(t) <= 180: pb.append(f'{ici} : indice {k}, longueur {len(t)}')
            if t.rstrip()[-1:] not in '.!?…»': pb.append(f'{ici} : indice {k} sans ponctuation finale')
        tout = f" {norm(' '.join(ind))} "
        for m in mots(r):
            if len(m) > 3 and f' {m} ' in tout: pb.append(f'{ici} : « {m} » est dans les indices')
        if not ind[3].rstrip().endswith('?'): pb.append(f"{ici} : l'indice 4 finit par une question")
        if not 1 <= len(r) <= 45: pb.append(f'{ici} : réponse vide ou trop longue')
        if '—' in ''.join(ind) + r: pb.append(f'{ici} : pas de tiret long')
        if re.search(r'\b(actuel|actuelle|actuellement|aujourd.hui|à ce jour|dernier en date)\b', ' '.join(ind), re.I): pb.append(f'{ici} : pas intemporel')
        reps[norm(r)] += 1
    pb += [f'longues : réponse « {r} » en double' for r, n in reps.items() if n > 1]
    if len(ex) < 15: pb.append(f'{len(ex)} questions expert, il en faut 15')
    if len(lo) < 16: pb.append(f'{len(lo)} questions longues, il en faut 16')
    return pb, d

LOTS = 'ABCDEFGHIJ'
def titres(lot):
    t = (SRC / 'suite/TITRES.md').read_text(encoding='utf-8').splitlines()
    i = next(k for k, l in enumerate(t) if l.startswith(f'# Lot {lot} '))
    return [re.sub(r'\s*\([^)]*\)\s*$', '', x).strip() for x in t[i + 1].split(' | ')]

def controler_suite(lot):
    """Mini-thèmes de « 4 à la suite »"""
    f = SRC / 'suite' / f'{lot}.json'
    if not f.exists(): return [f'fichier absent : {f}'], []
    try: d = json.loads(f.read_text(encoding='utf-8-sig'))
    except Exception as e: return [f'JSON illisible : {e}'], []
    pb, th = [], d.get('themes', [])
    for t in th: t['questions'] = [corrige(x) for x in t.get('questions', [])]
    vus = {norm(t.get('titre', '')) for t in th}
    pb += [f'titre manquant : {t}' for t in titres(lot) if norm(t) not in vus]
    for t in th:
        n, reps, qs = collections.Counter(), collections.Counter(), set()
        for x in t.get('questions', []):
            q, r = x.get('q') or '', x.get('r') or ''
            ici = f"{t.get('titre')} « {q[:50]} »"
            if set(x) - {'q', 'r', 'a', 'd'}: pb.append(f'{ici} : champ inconnu')
            if x.get('d') not in (1, 2, 3, 4): pb.append(f'{ici} : niveau'); continue
            if not 12 <= len(q) <= 90: pb.append(f'{ici} : longueur {len(q)}')
            if not re.search(r'(\?|…)\s*»?$', q): pb.append(f'{ici} : doit finir par ? ou …')
            if not 1 <= len(r) <= 40: pb.append(f'{ici} : réponse vide ou trop longue')
            if len(norm(r)) > 3 and f' {norm(r)} ' in f' {norm(q)} ': pb.append(f'{ici} : la réponse est dans la question')
            if '—' in q + r: pb.append(f'{ici} : pas de tiret long')
            if re.search(r'\b(actuel|actuelle|actuellement|aujourd.hui|à ce jour|dernier en date)\b', q, re.I): pb.append(f'{ici} : pas intemporel')
            if norm(q) in qs: pb.append(f'{ici} : en double')
            qs.add(norm(q)); n[x['d']] += 1; reps[norm(r)] += 1
        if [n[k] for k in (1, 2, 3, 4)] != [5, 4, 3, 2]: pb.append(f"{t.get('titre')} : niveaux {[n[k] for k in (1, 2, 3, 4)]}, il faut 5, 4, 3, 2")
        pb += [f"{t.get('titre')} : réponse « {r} » {k} fois" for r, k in reps.items() if k > 3]
        if not t.get('emoji'): pb.append(f"{t.get('titre')} : emoji manquant")
    return pb, th

# ---------- familles et thèmes (ordre d'affichage) ----------
FAMILLES = [
    ('Culture générale', '🎓', [('histoire-france', 'Histoire de France', '👑'), ('histoire-monde', 'Histoire du monde', '🏺'), ('geo-france', 'Géographie de la France', '🗺️'), ('geo-monde', 'Géographie du monde', '🌍'),
        ('monuments-voyages', 'Monuments et voyages', '🗼'), ('politique-societe', 'Politique et société', '🏛️'), ('litterature', 'Littérature', '📚'), ('arts', 'Arts', '🎨'), ('mythologie', 'Mythologie', '⚡'),
        ('langue-francaise', 'Langue française', '✍️'), ('religions-fetes', 'Fêtes et traditions', '🎄'), ('insolite', 'Insolite', '🤯')]),
    ('Sciences et nature', '🔬', [('sciences', 'Sciences', '🧪'), ('corps-humain', 'Corps humain', '🫀'), ('animaux', 'Animaux', '🦁'), ('nature-climat', 'Nature et climat', '🌋'), ('espace', 'Espace', '🚀'), ('inventions-techno', 'Inventions et techno', '💡')]),
    ('Vie quotidienne et sport', '🍽️', [('gastronomie', 'Gastronomie', '🧀'), ('boissons-cocktails', 'Boissons et cocktails', '🍹'), ('marques-pubs', 'Marques et pubs', '🛍️'), ('jeux-societe', 'Jeux de société', '🎲'), ('sports', 'Sports', '🏅'), ('football', 'Football', '⚽'), ('jeux-olympiques', 'Jeux olympiques', '🥇')]),
    ('Cinéma', '🎬', [('cinema', 'Cinéma', '🎬'), ('cinema-francais', 'Cinéma français', '🥖'), ('films-80-90', 'Films des années 80-90', '📼'), ('films-horreur', 'Horreur et thrillers', '🔪'), ('disney-pixar', 'Disney et Pixar', '🏰'), ('animation-autres', 'DreamWorks, Ghibli et compagnie', '🐉')]),
    ('Grandes sagas', '🪄', [('harry-potter', 'Harry Potter', '🧙'), ('star-wars', 'Star Wars', '🌌'), ('terre-du-milieu', 'Le Seigneur des anneaux', '💍'), ('marvel', 'Marvel', '🕷️'), ('dc-comics', 'Batman, Superman et DC', '🦇'), ('james-bond-espions', 'James Bond et espions', '🕵️')]),
    ('Séries', '📺', [('series', 'Séries', '📺'), ('series-francaises', 'Séries françaises', '🐓'), ('sitcoms', 'Sitcoms', '😂'), ('friends', 'Friends', '☕'), ('game-of-thrones', 'Game of Thrones', '🐺'), ('breaking-bad-crime', 'Breaking Bad et séries de gangsters', '⚗️')]),
    ('Mangas, BD et dessins animés', '💥', [('mangas-animes', 'Mangas et animés', '🍥'), ('one-piece-naruto', 'One Piece et Naruto', '🏴‍☠️'), ('dragon-ball', 'Dragon Ball', '🐲'), ('bd-franco-belge', 'BD franco-belge', '🗯️'), ('dessins-animes-enfance', "Dessins animés d'enfance", '🧸'), ('simpson-south-park', 'Simpson, South Park et compagnie', '🍩')]),
    ('Jeux vidéo', '🎮', [('jeux-video', 'Jeux vidéo', '🎮'), ('nintendo', 'Mario et Nintendo', '🍄'), ('zelda', 'Zelda', '🗡️'), ('pokemon', 'Pokémon', '🔴'), ('jeux-aventure-action', "Jeux d'action et d'aventure", '🏹')]),
    ('Musique, télé et internet', '🎤', [('musique', 'Musique internationale', '🎸'), ('chanson-francaise', 'Chanson française', '🎤'), ('rap-francais', 'Rap français', '🧢'), ('tele-francaise', 'Télé française', '📡'), ('internet-memes', 'Internet et mèmes', '💻'), ('annees-2000', 'Les années 2000', '📟')]),
]

def ligne(x, d):
    l = [x['q'].strip(), x['r'].strip(), d]
    return l + [x.get('a') or 0, (x.get('x') or '').strip()] if x.get('a') or x.get('x') else l

def assembler():
    """Tout contrôler, retirer les doublons entre thèmes, écrire la clé « quizz » de bank.json."""
    banque = RACINE / 'public/bank/bank.json'
    fam, mal, vues, total, longues, reps_longues = [], 0, [], collections.Counter(), [], {}
    refus = SRC / 'refusees.txt'  # questions relues et refusées : une par ligne (le texte exact de « q »)
    refusees = {norm(l) for l in refus.read_text(encoding='utf-8').splitlines() if l.strip()} if refus.exists() else set()
    for nom, emoji, themes in FAMILLES:
        lt = []
        for idt, tn, te in themes:
            pb, qs = controler(idt)
            if pb: mal += 1; print(f'{idt} :', *pb[:6], sep='\n   - ')
            garde = []
            for x in qs:
                if norm(x['q']) in refusees: continue
                m, r = mots(x['q']), norm(x['r'])
                double = next((v for v in vues if v[2] != idt and v[1] == r and m and len(m & v[0]) / len(m | v[0]) > .5), None)
                if double: print(f"doublon retiré de {idt} (déjà dans {double[2]}) : {x['q']}"); continue
                vues.append((m, r, idt)); total[x['d']] += 1
                garde.append(ligne(x, x['d']))
            # les questions « expert » renforcent le niveau difficile du buzz ; les longues servent au face à face
            pb, plus = controler_plus(idt)
            if pb: mal += 1; print(f'{idt} (plus) :', *pb[:6], sep='\n   - ')
            for x in plus.get('expert', []):
                m, r = mots(x['q']), norm(x['r'])
                if norm(x['q']) in refusees or any(v[1] == r and m and len(m & v[0]) / len(m | v[0]) > .5 for v in vues): continue
                vues.append((m, r, idt)); total[3] += 1; garde.append(ligne(x, 3))
            for x in plus.get('longues', []):
                r = norm(x['r'])
                if norm(x['i'][0]) in refusees: continue
                if r in reps_longues: print(f"longue retirée de {idt} (« {x['r']} » déjà dans {reps_longues[r]})"); continue
                reps_longues[r] = idt
                longues.append([idt, [t.strip() for t in x['i']], x['r'].strip()] + ([x['a']] if x.get('a') else []))
            if len(garde) < 100: mal += 1; print(f'{idt} : plus que {len(garde)} questions')
            lt.append({'id': idt, 'nom': tn, 'emoji': te, 'q': garde})
        fam.append({'nom': nom, 'emoji': emoji, 'themes': lt})
    suite, qsuite = [], {}
    for lot in LOTS:
        pb, th = controler_suite(lot)
        if pb: mal += 1; print(f'lot {lot} :', *pb[:6], sep='\n   - ')
        for t in th:
            l = []
            for x in t['questions']:
                n = norm(x['q'])
                if n in refusees: continue
                if n in qsuite: print(f"mini-thèmes : question en double ({qsuite[n]} / {t['titre']}) : {x['q']}"); continue
                qsuite[n] = t['titre']
                l.append([x['q'].strip(), x['r'].strip(), x['d']] + ([x['a']] if x.get('a') else []))
            if any(not any(y[2] == d for y in l) for d in (1, 2, 3, 4)): mal += 1; print(f"{t['titre']} : un niveau est vide")
            suite.append([t['titre'], t['emoji'], l])
    if mal: raise SystemExit(f'{mal} thème(s) à corriger, rien n\'a été écrit')
    b = json.loads(banque.read_text(encoding='utf-8'))
    b['quizz'], b['quizzLongues'], b['quizzSuite'] = fam, longues, suite
    banque.write_text(json.dumps(b, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f"QuizzBuzz : {sum(len(f['themes']) for f in fam)} thèmes, {sum(total.values())} questions (niveaux {dict(sorted(total.items()))}), {len(json.dumps([fam, longues, suite], ensure_ascii=False)) // 1000} Ko ; {len(longues)} questions longues ; {len(suite)} mini-thèmes, {len(qsuite)} questions")

def run():
    if not (SRC / 'themes').exists(): print('QuizzBuzz : pas de contenu ici, rien à ajouter'); return
    assembler()

if __name__ == '__main__':
    if '--check' in sys.argv:
        mal = 0
        for idt in [a for a in sys.argv[1:] if not a.startswith('--')]:
            pb, qs = controler(idt)
            mal += bool(pb)
            print(f"{idt} : {'OK' if not pb else str(len(pb)) + ' problème(s)'} ({len(qs)} questions)")
            for p in pb[:40]: print('   -', p)
        sys.exit(1 if mal else 0)
    if '--suite' in sys.argv:
        mal = 0
        for lot in [a for a in sys.argv[1:] if not a.startswith('--')]:
            pb, th = controler_suite(lot)
            mal += bool(pb)
            print(f"lot {lot} : {'OK' if not pb else str(len(pb)) + ' problème(s)'} ({len(th)} mini-thèmes)")
            for p in pb[:40]: print('   -', p)
        sys.exit(1 if mal else 0)
    if '--plus' in sys.argv:
        mal = 0
        for idt in [a for a in sys.argv[1:] if not a.startswith('--')]:
            pb, d = controler_plus(idt)
            mal += bool(pb)
            print(f"{idt} : {'OK' if not pb else str(len(pb)) + ' problème(s)'} ({len(d.get('expert', []))} expert, {len(d.get('longues', []))} longues)")
            for p in pb[:40]: print('   -', p)
        sys.exit(1 if mal else 0)
    run()
