# Découper et identifier une vidéo de blind test

But : pour UNE vidéo YouTube de blind test (déjà téléchargée), écrire `.tmp/work/<slug>/extraits.json` :
la liste de tous les extraits avec leurs temps et l'œuvre à trouver. Un script fusionnera ensuite toutes les vidéos
dans la banque du site Buzzik (découpage audio, jaquettes, doublons) : tu ne touches pas à la banque.

Dossier du projet : le dossier BlindTest (lance les commandes depuis ce dossier, avec `py -3`).
Les vignettes (1 image par seconde) et le volume sonore sont déjà extraits dans `.tmp/work/<slug>/`.

## Outils
- `py -3 tools/timeline.py <slug>` : changements de plan nets et coupures du son, + les écarts les plus fréquents → donne le rythme.
- `py -3 tools/sheet.py <slug> <début> <fin> [pas] [colonnes] [largeur]` : feuille contact (temps sous chaque vignette,
  barre verte = musique). Ex. `0 119` (2 premières minutes, 1 image/s) pour comprendre la mise en page ;
  `120 719 3 10 160` pour survoler 10 minutes. Ouvre l'image produite avec Read.
- `py -3 tools/reveals.py <slug> t1 t2 … --crop x,y,l,h --cols 3 --w 420` : planche d'images nettes (prises dans la vidéo)
  aux instants donnés, recadrées sur la zone du titre (fractions de l'image). 6 à 12 instants par planche : c'est l'outil
  pour LIRE les réponses. Sans `--crop` = image entière.
- `py -3 tools/frame.py <slug> <temps>` : une seule image en grand si un texte reste illisible.
- `py -3 tools/check.py <slug>` : vérifie ton fichier. Il doit finir sans erreur (✗).

## Méthode
1. `timeline.py`, puis une feuille des 2 premières minutes : repère l'introduction (règles, à ignorer), la phase
   « question » (musique + compte à rebours, souvent un vinyle / un « ? ») et la phase « révélation » (titre écrit, extrait du film…).
2. Survole toute la vidéo par feuilles de 10 min (pas de 2 ou 3 s) pour trouver le début de chaque extrait. Le rythme
   peut changer (nouvelle manche, pause, tableau des scores, pub) : vérifie, ne suppose pas une période parfaite.
3. Lis les réponses avec `reveals.py` (zone du titre recadrée). Si la réponse n'est pas écrite, reconnais l'œuvre
   d'après l'image et mets `confiance: "probable"` (ou `"incertain"`).
4. Écris le JSON, lance `check.py`, corrige. Économise les images : des feuilles et des planches, pas des images une par une.

## Format de `extraits.json`
```json
{
  "video": "<nom du fichier vidéo, voir info.json>",
  "attendus": 100,
  "structure": "1 phrase : ex. question 12 s (compte à rebours) puis révélation 6 s, titre à droite",
  "cover_crop": [0.0, 0.2, 0.6, 0.6],
  "extraits": [
    { "n": 1, "debut": 15, "revelation": 27, "fin": 32, "image": 29,
      "titre": "Le Roi Lion", "morceau": "Hakuna Matata", "artiste": "Elton John",
      "categorie": "dessin-anime", "annee": 1994, "saga": "Disney",
      "alias": ["The Lion King"], "difficulte": 1, "confiance": "sure", "note": "" }
  ]
}
```
- `debut` : seconde où la musique de l'extrait commence. `revelation` : seconde où la réponse apparaît.
  `fin` : dernière seconde de la révélation, avant l'extrait suivant (ou avant un écran de transition).
  L'audio de `debut` à `fin` deviendra le fichier de l'extrait : n'y mets pas la musique de l'extrait suivant.
  **Écoute la structure du son avant de découper** : si la musique s'arrête avant la réponse (tic-tac, blanc) ou si une voix dit le titre,
  ajoute `"musique": [de, a]` (secondes de la vidéo, seulement la musique). Ce passage sera répété s'il dure moins de 10 s.
- `image` : un instant de la révélation où l'image (affiche, scène) est belle → jaquette.
  `cover_crop` (une fois pour la vidéo) : zone de cette image à garder, en fractions [x, y, largeur, hauteur].
  Si la révélation montre la scène / l'affiche dans une fenêtre au milieu d'un décor, recadre sur cette fenêtre
  (sans le cadre, sans le texte) ; si l'image entière est déjà la scène, `null`. Vérifie ton cadrage avec
  `reveals.py <slug> <image> --crop …` sur 2-3 extraits.
- `titre` : L'ŒUVRE, sous son titre français usuel en France (« Retour vers le futur », « La Reine des neiges »,
  « Breaking Bad »). Exceptions : pour une chanson (tube) = le titre de la chanson ; pour une pub = la marque ;
  pour une émission = son nom.
- **Vidéo de chansons (tubes)** : `titre` = titre de la chanson tel qu'écrit (« Billie Jean »), `artiste` = interprète
  (OBLIGATOIRE, « Michael Jackson »), `annee` = année de la chanson, `categorie` = `chanson`, `morceau` vide, `saga` vide.
  N'ajoute pas l'artiste dans `alias` (le site l'accepte déjà). Une chanson d'un film/dessin animé présentée comme
  un tube reste `chanson` ; présentée comme « le film » → l'œuvre.
- `morceau` : le nom du morceau s'il est écrit ou si tu en es sûr (« Hakuna Matata », « Cantina Band », « Thème principal »,
  « Générique de début », « Opening 1 »). Très important : il sert à distinguer deux extraits d'une même œuvre.
  Sinon laisse vide.
- `artiste` : compositeur ou interprète si écrit ou certain. `annee` : année de sortie de l'œuvre (si sûr).
- `saga` : licence (Disney, Pixar (pour un Pixar, même dans une vidéo Disney), Star Wars, Marvel, Harry Potter, Pokémon, Zelda, Mario, Dragon Ball…), sinon rien.
- `alias` : autres réponses à accepter quand on tape la réponse : titre original, titre court (« Harry Potter » pour
  « Harry Potter à l'école des sorciers »), sigle courant. Pas de mot trop général.
- `categorie` : `film` (prise de vue réelle), `serie` (série TV en prise de vue réelle), `dessin-anime` (animation
  occidentale : Disney, Pixar, dessins animés TV), `anime` (animation japonaise), `jeu-video`, `chanson` (tube, clip),
  `tv` (émission, jeu TV, pub, générique d'émission), `autre`.
- `difficulte` : 1 = presque tout le monde le reconnaît (Star Wars, Titanic, Le Roi Lion, Mario) ; 2 = connu mais il faut
  un peu de culture ; 3 = pour les connaisseurs.
- `confiance` : `sure` (titre lu à l'écran), `probable`, `incertain`. `note` : tout ce qui est bizarre.
- Ignore ce qui n'est pas un extrait (intro, règles, scores, cartons de manche, abonnement, manches sans musique).
- Astuce : si le rythme est régulier, tu peux générer la liste des temps avec un petit script Python dans ton dossier
  temporaire, puis contrôler les départs de chaque manche sur les feuilles.

## Limites
Ne modifie rien en dehors de `.tmp/work/<slug>/`. Pas d'Internet. Ne travaille que sur ta vidéo.

## Ton compte rendu (court)
Nombre d'extraits trouvés / annoncés, structure de la vidéo, liste des extraits `incertain`, problèmes rencontrés.
