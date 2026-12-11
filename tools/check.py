"""Vérifie le fichier .tmp/work/<slug>/extraits.json écrit pour une vidéo.
Usage : py -3 tools/check.py <slug>      (code de sortie 1 s'il y a des erreurs)
"""
import sys

from common import WORK, fmt, load_json

CATS = {'film', 'serie', 'dessin-anime', 'anime', 'jeu-video', 'chanson', 'tv', 'autre'}
CONF = {'sure', 'probable', 'incertain'}


def main():
    slug = sys.argv[1]
    d = WORK / slug
    info = load_json(d / 'info.json', {})
    data = load_json(d / 'extraits.json')
    if not data:
        sys.exit('extraits.json absent ou illisible (JSON invalide ?)')
    errs, warns = [], []
    ex = data.get('extraits', [])
    if not ex:
        errs.append('aucun extrait')
    crop = data.get('cover_crop')
    if crop is not None and (len(crop) != 4 or not all(0 <= v <= 1 for v in crop)):
        errs.append('cover_crop doit être [x, y, largeur, hauteur] en fractions 0..1')
    prev_end = -1
    dur = info.get('duration', 1e9)
    for i, e in enumerate(ex):
        tag = f"#{e.get('n', i + 1)} ({e.get('titre', '?')})"
        for k in ('debut', 'revelation', 'fin', 'titre', 'categorie', 'difficulte', 'confiance'):
            if e.get(k) in (None, ''):
                errs.append(f'{tag} : champ « {k} » manquant')
        try:
            a, r, b = float(e['debut']), float(e['revelation']), float(e['fin'])
        except Exception:
            continue
        if not a < r < b:
            errs.append(f'{tag} : il faut debut < revelation < fin ({a}, {r}, {b})')
        if a < prev_end - 0.5:
            errs.append(f'{tag} : commence ({fmt(a)}) avant la fin du précédent ({fmt(prev_end)})')
        if b > dur + 1:
            errs.append(f'{tag} : fin après la fin de la vidéo')
        if not 3 <= r - a <= 40:
            warns.append(f'{tag} : écoute de {r - a:.0f} s (inhabituel)')
        if b - a > 60:
            warns.append(f'{tag} : extrait de {b - a:.0f} s (long)')
        if e.get('image') is not None and not (a <= float(e['image']) <= b + 1):
            warns.append(f'{tag} : « image » hors de l\'extrait')
        if e.get('categorie') not in CATS:
            errs.append(f"{tag} : catégorie « {e.get('categorie')} » inconnue ({', '.join(sorted(CATS))})")
        if e.get('difficulte') not in (1, 2, 3):
            errs.append(f'{tag} : difficulte doit valoir 1, 2 ou 3')
        if e.get('confiance') not in CONF:
            errs.append(f"{tag} : confiance doit être {', '.join(sorted(CONF))}")
        if not isinstance(e.get('alias', []), list):
            errs.append(f'{tag} : alias doit être une liste')
        prev_end = b
    unsure = [e for e in ex if e.get('confiance') == 'incertain']
    print(f"{len(ex)} extraits, {len(unsure)} incertains, {len(errs)} erreurs, {len(warns)} avertissements")
    if data.get('attendus') and data['attendus'] != len(ex):
        warns.append(f"le titre de la vidéo annonce {data['attendus']} extraits, {len(ex)} trouvés")
    for w in warns:
        print('  ⚠', w)
    for e in errs:
        print('  ✗', e)
    sys.exit(1 if errs else 0)


if __name__ == '__main__':
    main()
