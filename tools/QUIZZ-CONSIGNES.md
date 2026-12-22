# QuizzBuzz : écrire les questions d'un thème

Jeu de culture générale entre amis adultes francophones. La question s'affiche sur un grand écran, le premier qui buzze répond **à voix haute**,
puis la réponse s'affiche. Il n'y a donc **jamais de choix proposés** : la question doit se suffire à elle-même.

## Fichier à produire
`.tmp/work/quizz/themes/<id>.json` (UTF-8), une question par ligne :
```json
{"id":"<id>","questions":[
{"q":"Quel fleuve traverse Paris ?","r":"La Seine","d":1},
{"q":"Quel architecte a dessiné la pyramide du Louvre ?","r":"Ieoh Ming Pei","a":["Pei","I. M. Pei"],"d":2,"x":"Elle a été inaugurée en 1989."}
]}
```
- `q` : la question, 20 à 150 caractères, en français correct avec accents, finie par « ? » (ou « … » pour une phrase à compléter).
- `r` : LA réponse, courte (40 caractères au plus). `a` (facultatif) : autres formes acceptées (nom de famille, titre original, autre orthographe).
- `d` : 1 facile (la plupart des gens savent), 2 moyen (il faut s'y intéresser un peu), 3 difficile (connaisseurs). Pour un thème de niche,
  le niveau se juge parmi les gens qui ont vu / lu / joué l'œuvre une fois : 1 = tout spectateur s'en souvient, 3 = vrai fan.
- `x` (facultatif, une question sur quatre environ) : petite précision amusante de 120 caractères au plus, affichée avec la réponse.

## Quantité
**112 questions par thème : 38 de niveau 1, 37 de niveau 2, 37 de niveau 3.**

## Règles
1. **Exactitude avant tout.** N'écris que ce dont tu es certain. Un doute sur un nom, une date, un chiffre = pas cette question, prends-en une autre.
   Au niveau 3, cherche des faits précis et solides, pas des détails incertains.
2. **Une seule bonne réponse possible.** Si deux réponses se défendent, précise la question (année, pays, « dans le film », « en 2010 »).
3. **Intemporel.** Pas de « actuel », « dernier en date », « record à battre » sans date. Écris « Qui était président en 2010 ? ».
4. La réponse (ou un mot évident de la réponse) n'est pas dans la question.
5. Pas deux questions sur le même fait dans un thème, et pas plus de 3 questions avec la même réponse.
6. Variété : personnes, lieux, objets, dates, citations courtes, « complète », « quel est le point commun entre… », chiffres faciles à dire.
   Dates et nombres : 15 % au plus. Pas plus de 10 questions commençant par les mêmes trois mots.
7. Questions originales, écrites par toi : ne recopie aucun jeu, livre ou site de quiz. Pas de paroles de chansons (au plus 5 mots cités).
8. Rien de dégradant sur une personne réelle, pas de vie privée ni de rumeur.
9. Ton vivant et direct. Formulation neutre quand le genre d'une personne ne compte pas.

## Contrôle
`py -3 tools/quizz.py --check <id> [<id> …]` doit afficher « OK » pour chaque thème (corrige sinon). Puis relis chaque question de niveau 3
en te demandant « suis-je certain ? » et remplace celles qui te laissent un doute.

# Deuxième fichier par thème : niveau 4 et questions longues (`.tmp/work/quizz/plus/<id>.json`)

Le jeu a trois épreuves : le buzz classique (fichier `themes/`), « 4 à la suite » (questions de niveau 1, 2, 3 puis 4) et le
« face à face » (longues questions à indices : plus on buzze tard, moins on marque). Il faut donc, pour chaque thème :

```json
{"id": "zelda",
 "expert": [{"q": "…?", "r": "…", "a": ["…"], "x": "…"}],
 "longues": [{"i": ["indice 1", "indice 2", "indice 3", "indice 4 … Qui suis-je ?"], "r": "…", "a": ["…"]}]}
```

**`expert` : 15 questions de niveau 4.** Plus dures que le niveau 3 : seul un vrai passionné sait, mais la réponse reste courte,
vérifiable et sans ambiguïté. Le joueur a peu de temps : 90 caractères au plus. Mêmes règles que les autres questions, sans reprendre
une question déjà écrite. Ne mets que des faits dont tu es certain : mieux vaut un peu moins difficile que faux.

**`longues` : 16 questions à 4 indices, à la première personne**, lues mot à mot à l'écran.
- Du plus obscur au plus évident. Indice 1 : vrai et précis, mais seul un expert trouve (4 points). Indice 2 : un amateur
  éclairé trouve (3). Indice 3 : la plupart des gens qui connaissent le thème trouvent (2). Indice 4 : presque tout le monde (1).
- Chaque indice : une ou deux phrases complètes, 60 à 170 caractères, plusieurs détails concrets. Les quatre s'enchaînent comme un petit
  portrait, sans se répéter. L'indice 4 finit par « Qui suis-je ? » ou « Que suis-je ? » (ou « Quel film suis-je ? », etc.).
- Dès l'indice 1, on doit comprendre quel genre de chose on cherche (personne, lieu, film, objet, animal…).
- Chaque indice est vrai de la réponse et l'ensemble n'accepte qu'une réponse. Jamais la réponse, ni un mot de la réponse, dans les indices.
- Accorde bien « je » avec la réponse. Personnes, personnages, lieux, œuvres, objets, animaux, événements : varie.
- 16 réponses différentes, connues du grand public ou au cœur du thème (un indice 4 facile doit exister).
- Textes originaux, écrits par toi. Pas de tiret long. Rien qui se périme (« actuel », « dernier en date »).

Contrôle : `py -3 tools/quizz.py --plus <id> …`

# Mini-thèmes de « 4 à la suite » (`.tmp/work/quizz/suite/<lot>.json`)

Épreuve chronométrée (60 s) : la personne choisit un mini-thème dans une grille, puis enchaîne des questions de niveau 1, 2, 3, 4.
Une erreur la ramène au niveau 1. But : quatre bonnes réponses d'affilée. Les titres sont précis et parfois mystérieux.

```json
{"lot": "A", "themes": [{"titre": "Les mots en Y", "emoji": "🔤", "questions": [{"q": "…?", "r": "…", "a": ["…"], "d": 1}]}]}
```

- Les titres sont imposés (fichier `.tmp/work/quizz/suite/TITRES.md`), recopie-les exactement et choisis un emoji simple qui ne dévoile rien
  (pas de drapeau).
- **14 questions par mini-thème : 5 de niveau 1, 4 de niveau 2, 3 de niveau 3, 2 de niveau 4.** Niveau 1 : presque tout le monde sait.
  Niveau 4 : très difficile, mais réponse courte et sans ambiguïté.
- **Chaque question colle strictement au titre.** « Les mots en Y » : toutes les réponses commencent par Y. « Les chansons qui commencent
  par La » : tous les titres commencent par « La ». Le titre doit aider : c'est une règle du jeu, pas une vague ambiance.
- La question se lit en 3 secondes : 20 à 85 caractères. La réponse se dit en 1 à 4 mots, une seule bonne réponse possible (variantes dans `a`).
- 14 réponses différentes dans un mini-thème, sauf si le titre ne laisse que peu de réponses possibles (vainqueurs de la Coupe du monde…).
- Ne mets que des faits dont tu es certain, vrais pour toujours (date ou édition précisée si besoin). Jamais la réponse dans la question.
- Textes originaux. Pas de tiret long. Jamais de paroles de chansons.

Le ton de référence est celui des jeux télévisés de culture générale français : une phrase nette, un détail précis qui aide
(« Quel homme d'État fut ministre de Louis XV pendant douze ans ? »), jamais une question floue. Dans un même mini-thème, varie ce qu'on
cherche (une personne, un lieu, une œuvre, un objet, une année, un mot) tant que le titre reste vrai.

Contrôle : `py -3 tools/quizz.py --suite <lot>`
