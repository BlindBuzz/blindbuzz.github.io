# BlindBuzz (ex-Buzzik) — notes pour Claude

**Adresse** : https://blindbuzz.github.io/ (dépôt `BlindBuzz/blindbuzz.github.io`, organisation créée par Gabin le 15/12/2026,
déploiement à chaque push). L'ancienne adresse gab1point0.github.io/buzzik = dépôt `Gab1point0/buzzik` (copie de
`tools/ancienne-adresse/index.html`) qui redirige en emportant les données du navigateur (`#import=`, lu par `src/migrate.ts`).
Les noms internes restent « buzzik » (clés localStorage `buzzik.*`, bucket, fonction `buzzik-bank`, canal temps réel) : ne pas les changer.

Blind test en direct entre amis (nom provisoire « Buzzik »), même principe que Ouizz (`../Ouizz`) : un **grand écran**
(PC/TV, il joue la musique) + les **téléphones** des joueurs (QR code → `#/j/<PIN>`). Interface en français.
Propriétaire non-développeur → explications simples en français.

## Deux modes de jeu (réglages par blind test, `GameSettings` dans `src/types.ts`)
- **Buzzer** : la musique joue (`listenTime`), le 1er qui buzze → musique en pause, il répond à voix haute
  (`answerTime`), puis voit la réponse sur son téléphone et dit lui-même s'il avait bon (+`pointsRight`, défaut 2) ;
  faux → bloqué pour cette musique, la musique reprend pour les autres. L'animateur peut valider à sa place (boutons sur l'écran).
- **Réponse écrite** : tout le monde tape le titre ; vérif tolérante (`checkAnswer` dans `src/bank.ts` : accents,
  articles, fautes ≈ 1/5 lettres, chiffres romains, alias, titre de la chanson si `acceptSong`). Barèmes :
  rapidité / podium 5-3-2-1 / premier seulement / fixe. Les mauvaises réponses s'affichent en bulles sur le grand écran.
- Chaque musique : intro (« Musique 3/20 ») → écoute → fiche de l'œuvre (`revealTime`, la musique continue) → classement toutes les N musiques → podium.

## Fonctions « soirée » (ajoutées le 11/12/2026)
- Accueil : ⚡ Partie express (10/20/30, buzzer/écrit) + thèmes prêts à jouer (`src/themes.ts`) + carte 🌙 Soirée (`src/soiree.ts`).
- Réglages : équipes (`teams` 0/2/3/4), manches spéciales (`specials` : double, rapide ×1,35, flash 4 s, bonus artiste ;
  règles pures dans `src/game/rules.ts`), finale ×3 (`finalTriple`), gage pour le dernier (`gages`, `src/gages.ts`).
- Sons de buzz par joueur, réactions emoji (`react`), trophées de fin (`src/game/trophies.ts`), télécommande `#/r/<PIN>?k=<clé>`
  (`src/pages/Remote.tsx`, clé jamais dans PubState).
- Animations : tokens et classes dans `styles.css`, utilitaires `src/components/fx.tsx` ; `prefers-reduced-motion` respecté.
- Cloud (`src/cloud.ts`, code Buzzik) : musiques déjà jouées partagées entre PC (`played.json`) ; « ⚠️ Erreur ? » → signalements
  lus avec `py -3 tools/reports.py` (`--done` pour les effacer), corriger via `.tmp/work/corrections.json`.
- Volume égalisé : `tools/loudness.py` (lancé par build_bank) → `gain` dans bank.json + extraits trop faibles remontés dans le fichier.
- `node tests/e2e.mjs [--only=buzzer|ecrit|equipes]` (manches spéciales désactivées dans le test).

## Ajouts du 12-13/12/2026
- **Rejouer** retire de nouvelles musiques si le blind test vient du générateur/express/thème (`BlindTest.gen`) ; **changer de thème**
  en gardant les joueurs (`components/ThemeModal.tsx`, `switchTest` dans engine.ts).
- **Étiquette « ce qu'on cherche »** (`components/Hint.tsx`) quand le blind test mélange les catégories ; « 🗣️ Réplique » / « 🎵 Musique »
  pour les films. Répliques = `kind: 'replique'` (35, repérées par les bandeaux « EXTRAIT/RÉPLIQUE DE FILM » des vidéos TOUT GENRE #3 et 100 ;
  morceau « Réplique » dans extraits.json ; jamais fusionnées avec la musique de l'œuvre, pas d'`acceptSong`).
- **Vote « Encore ! »** sur les téléphones : majorité → la musique joue jusqu'à la fin de l'extrait (max 90 s, `ENCORE_MAX_MS`). Pas encore testé avec du vrai son.
- **Sous-genres** (`tags` de chaque musique) : `.tmp/work/tags-*.json` (règles : `tools/TAGS-CONSIGNES.md`), fusionnés par build_bank.
  Écrits de mémoire par des sous-agents : quelques erreurs possibles, corriger dans ces fichiers. Pixar est aussi étiqueté « disney ».
- **Générateur** : exclusions (« sans / sauf / pas de / à part / hors », « ni »), groupes ET (mots côte à côte) / OU (« et », « ou », virgule),
  pluriels/féminins, « nintendo 64 ». Tests dans `generate.test.ts`.
- **Affiches officielles** : `py -3 tools/fetch_covers.py` (Cinemeta, TVmaze, Jikan, iTunes, Wikipédia ; cache `.tmp/work/covers-web.json`,
  sûres → `.tmp/work/covers-web/`, douteuses → `covers-web-douteux/`, planches `covers-sheets/`). Douteuses relues à l'œil et promues :
  `.tmp/work/covers-promus.txt`. build_bank prend l'affiche web si elle existe, sinon l'image de la vidéo (retirer une affiche web =
  supprimer aussi `public/bank/covers/<id>.jpg`). Jeux = surtout des logos Wikipédia ; affichage `contain` + fond flouté.

## Ajouts du 13/12/2026 (soir)
- **Règle « jamais deux fois la même œuvre »** dans une partie (`workKey`/`oneSaga` dans `generate.ts`, aussi dans `drawIds` de rules.ts) :
  même film/jeu/émission/chanson interdit même avec un autre morceau ; saga autorisée (Iron Man 1 et 3 OK). Exception : demande sur une
  seule saga (≥ 70 % des extraits demandés = une franchise, ex. « Star Wars », « Pokémon ») → répétitions permises s'il en manque.
- 🙈 « Cacher les musiques tirées » dans le générateur ; **genres** lisibles (`src/genres.ts`, calculés depuis les tags).
- **Vague 3** (20 vidéos, 732 musiques, total 2334) : western, sport, super-héros, horreur, James Bond, Star Wars, Ghibli, Pokémon,
  JV rétro, émissions/jeux TV, rock, metal, disco-funk, jazz-soul, K-pop, reggae, années 70 ×2, comédies musicales.
  Copie de la banque d'avant : `.tmp/work/bank-avant-vague3.json` ; nouvelles musiques : `.tmp/work/v3-*.json`, tags `tags-v3-*.json`.
- build_bank : jeux vidéo **jamais** fusionnés par préfixe (Smash Bros Melee ≠ Ultimate) ; un extrait déjà dans la banque n'est
  jamais retiré ni renommé (clé source `video@debut` normalisée). Après un build, vérifier « disparues = 0 » contre la copie d'avant.
- Avant d'ajouter une vague : chercher les doublons cachés (« Staying Alive » / « Stayin' Alive ») et unifier les titres dans les extraits.json.
- Générateur : « k-pop », « j-rock » (lettre seule + mot) = un seul sous-genre.
- **Même œuvre sous deux titres** (« Jeu d'enfant » = « Chucky », Vaiana / Vaiana, la légende…) : champ `work` mis dans corrections.json
  (`Track.work`) ; `workKey` compare aussi sans espaces, chiffres romains et « & »/« and ». 33 cas marqués le 15/12/2026.

## Difficulté (14-15/12/2026, demande de Gabin : « des chiffres réels » + « les parties jouées influent »)
- **Popularité réelle** : `py -3 tools/popularity.py` (`--missing` = refaire les échecs, `--force`/`--redo`) → `.tmp/work/popularity.json`.
  Chansons = `rank` Deezer ; œuvres = vues Wikipédia FR sur 12 mois (sinon EN ÷ 5). 2211/2334 mesurées le 15/12.
- build_bank (`difficulty_from_popularity`) : difficulté de départ = 60 % popularité (rang dans sa catégorie : quart du haut → 1,
  quart du bas → 3) + 40 % note IA ; champ `popularity` 0-100. Thèmes secondaires d'une œuvre jamais rendus plus faciles que la note IA.
  `difficulty` dans `corrections.json` reste prioritaire. Copie d'avant : `.tmp/work/bank-avant-popularite.json`.
- **Apprentissage par les parties** (`src/difficulty.ts`, tests `difficulty.test.ts`) : taux de réussite par musique (écrit = trouvés/joueurs
  en ligne ; buzzer = 1 si quelqu'un trouve ; non compté si passé sans réponse, < 8 s, manche flash ou mode test). La note de départ vaut
  3 parties moyennes ; effet dès 2 parties ; ≥ 0,6 → 1, ≥ 0,3 → 2, sinon 3. Stockage : localStorage `buzzik.stats` + `stats.json` du bucket
  (actions `stats-get`/`stats-add` de la fonction, max 200 parties par musique). BankPage affiche « au départ X, corrigée par vos parties ».
- La difficulté de la musique en cours (★ Facile vert / Moyen jaune / Difficile rouge) s'affiche dans l'étiquette `HintPill`, à chaque musique, grand écran et téléphones (`PubState.diff`, 15/12/2026).

## TimeBuzz (15/12/2026, demande de Gabin)
Second jeu : l'œuvre est affichée dès le début, on cherche l'ANNÉE (`Track.year`). Bouton « 🎵 BlindBuzz ⇄ / ⏱️ TimeBuzz ⇄ » à côté du logo
(`src/appMode.ts`, localStorage `buzzik.app`) ; tout le reste est pareil (thèmes, express, soirée, générateur, sans fin, éditeur).
- `GameSettings.target = 'annee'` (absent = BlindBuzz) ; `Filters.needYear` écarte les musiques sans année ; « Mes blind tests » filtré par jeu.
- Toujours en réponse écrite, UNE seule année par joueur, aucune bulle pendant l'écoute (`PubState.answered`, `shown` = fiche sans année).
- Points à la révélation : `yearPoints` (rules.ts) = max × (1 − écart / W), W = 6 / 9 / 12 ans selon la difficulté (facile / moyen / difficile),
  0 au-delà ; ×2 / ×3 des manches double et finale (seule manche spéciale en TimeBuzz). `PubState.yearRes` = classement par écart.
- Pas de `pushResult` en TimeBuzz (n'apprend pas la difficulté). Test : `node tests/e2e.mjs --only=time`.
- **Années toutes vérifiées le 25/12/2026** (demande de Gabin : « TimeBuzz n'a aucun sens s'il y a la moindre erreur ») : 194 corrigées ou ajoutées sur 3069. Règles : `tools/ANNEES-CONSIGNES.md`
  (chanson = première sortie publique par cet artiste, album compris ; film = première sortie en salle ; série, anime, émission = première diffusion ; jeu = première sortie mondiale).
  `Track.yearDoubt` = année incertaine (deux dates défendables, source mince), jamais vérifiée, ou écrite dans le titre : gardée dans BlindBuzz, absente de TimeBuzz et d'« Avant ou après ? ».
  **Toute nouvelle vidéo** : `py -3 tools/preuves_annees.py` (Wikipédia, Wikidata, MusicBrainz, iTunes, Deezer ; passe par `tools/wiki.py`, qui respecte les limites de Wikipédia) -> les cas non confirmés à des agents
  (`.tmp/work/annees/lots/` -> `reponses/`) -> relire -> `py -3 tools/annees.py fusion` -> build_bank. Décisions à la main : `.tmp/work/annees/corrections.json`. Sans cela, une nouvelle musique reste hors des jeux d'années.
  Jamais d'année sur la fiche ni sur l'image (« MAGNUM | 1980-1988 » donnait la réponse) : une image recadrée va dans `covers-web/<id>.jpg`. Contrôle du 25/12 : lecture de texte Windows, `.tmp/work/annees/ocr.ps1`.
- e2e : une page en arrière-plan ne joue pas les animations (fiche vide sur les captures) -> `bringToFront()` avant la capture.
- **Catégorie « objet » (Objets & monuments), TimeBuzz seulement** : 688 objets, inventions, monuments, marques… (8 thèmes = tags :
  quotidien, technologie, monuments, transports, sciences, marques, loisirs, mode ; `TIME_THEMES` dans themes.ts). Pas d'audio,
  `detail` = ce qui est daté, années négatives = av. J.-C. (`parseYear`/`fmtYear`), fenêtre de points × `ageFactor` (max(1, âge/40)).
  `matches()` les refuse sans `needYear` : BlindBuzz ne les voit jamais. Données : listes de sous-agents `.tmp/work/objets/*.json`
  -> `py -3 tools/objets.py` (dates vérifiées Wikidata / article Wikipédia FR, image principale de l'article) -> `objets.json` ;
  `objets-valides.txt` (doutes relus et gardés), `objets-refuses.txt`, `objets-sans-image.txt` (image qui montre l'année ou fausse) ;
  build_bank (`add_objets`, après loudness) les ajoute à bank.json + covers. Test : `node tests/e2e.mjs --only=objets`.
  Nouvelles images : relire une planche (une affiche avec la date donne la réponse !).

## Thèmes prêts à jouer (15/12/2026, demande de Gabin : « toutes les sous-catégories de plus de 50 musiques », lisible)
- `src/themes.ts` : `FAMILIES` (Pour commencer, Par époque, Chansons, Cinéma, Séries & télé, Animation, Jeux vidéo ; + Objets en TimeBuzz via `familiesFor`).
  Un thème n'apparaît que s'il a ≥ 50 musiques (`MIN_THEME_TRACKS`) : les petits (K-pop, reggae, pubs…) se montreront seuls quand la banque grandira.
- **Musiques de 2026** (25/12/2026, demande de Gabin : « que des musiques de 2026 », au moins 20) : famille à part `YEAR_FAMILY` (`ANNEE` à changer l'année suivante), cartes dès 20 musiques (`Theme.min`), absente de TimeBuzz.
  Seulement les vraies sorties de l'année (dates vérifiées sur Deezer / iTunes) : une vidéo « Hits 2026 » contient aussi des titres de 2025, gardés dans la banque avec leur vraie année.
  Gros bouton « Blind test 2026 » tout en haut de l'accueil BlindBuzz et de l'écran de choix d'Ouizz (`components/AnneeCarte.tsx`, là-bas un clic = directement dans la diapo).
  Aussi en première carte de l'onglet « Chansons » (Gabin le cherchait là).
- Filtre `Filters.tags` = sous-genre EXACT (pas un mot du titre) ; `genre()` reprend les regroupements de `genres.ts`.
- Affichage `components/ThemeBrowser.tsx` (accueil + « Changer de thème ») : une rangée qui défile par famille, puces de familles, « Tout voir », recherche.
- Pas de drapeaux emoji (Windows les affiche en lettres « FR »).

## ApéroBuzz (23/12/2026, demande de Gabin : 3e onglet, mini-jeux de soirée)
20 mini-jeux (`#/apero`, `#/apero/<jeu>`), jouables sur un seul écran partagé OU avec un téléphone par joueur (voir « Salle de la soirée »). Onglets de tous les jeux : `components/AppSwitch.tsx`.
- `src/apero/jeux.ts` = liste des jeux (en ajouter un ici) ; `games/{Cartes,Vite,Bluff,Hasard}.tsx` ; `logic.ts` (règles pures, testées) ;
  `core.ts` (texte des cartes : `{A}` `{B}` = prénoms, `[boit 2]` = dose, suit le réglage gorgées / sans alcool et la force, 6 au plus) ; `store.ts` (`buzzik.apero.*`).
- **Textes PRIVÉS (choix de Gabin)** : jamais dans le dépôt (public). Source `.tmp/work/apero/` (`listes.json` + cartes dans `vedettes.mjs`)
  -> `node .tmp/work/apero/vedettes.mjs` -> `py -3 tools/apero.py` (vérifie, met la clé `apero` dans bank.json) -> `py -3 tools/upload_bank.py`.
  Derrière le même code (`BankGate`). build_bank appelle `apero.run()`.
- Textes originaux : s'inspirer des mécaniques d'autres applis (Picolo, La Taverne, Colpi), ne jamais recopier leurs questions.
- **Façon d'écrire les cartes** (relecture complète du 25/12/2026, demande de Gabin : « se mettre à la place de jeunes de 20-30 ans qui jouent ») : français parlé, compris en une lecture à voix haute.
  D'abord ce qu'il faut faire, ensuite qui boit : « Le premier qui bloque [boit 2] », « Si tu refuses, tu [bois 3] », « Votez : qui… ? Cette personne [boit 2] ». Jamais « La panne boit », « Refus : », « la minorité », « la personne désignée »,
  ni de mot que personne ne dit. `{A}` et `{B}` sans adjectif accordé. « Jusqu'à ton prochain tour » n'existe pas dans La Tournée (dire « pendant les 5 prochaines cartes »). Tribunal : commence par « avoir ».
  La Tournée, le Dernier Debout, le Cercle et la Roue sont dans `grands.mjs` (importé par `vedettes.mjs`). Textes d'avant : `*-avant-2512.*`.
- Test : `node tests/e2e-apero.mjs [--only=<jeu>]` depuis PowerShell (robot, temps accéléré ×12, environ 1 min, vérifie que chaque fin est atteinte).
- Avec téléphones (champ `tel` de `jeux.ts`) : `src/apero/tel.tsx` (`useTel`, `useQuestion`, `useVote`) + `games/Votes.tsx`. Chaque jeu garde sa version sans
  téléphone, et chaque écran d'attente garde une sortie (« Passer », « Voter à main levée ») si personne ne répond.

## QuizzBuzz (23/12/2026, demande de Gabin : 4e onglet, culture générale au buzzer)
`#/quizz` (`pages/Quizz.tsx`, `components/QuizzThemes.tsx`) puis la partie se joue dans `#/run/<id>` avec le moteur de BlindBuzz (`GameSettings.target = 'culture'`, `isQuizz()`).
Une question = un `Track` sans audio (`category: 'quizz'`, `title` = réponse, `tags: [thème]`) ; niveaux 1/2/3 = 1/2/3 points. Construction : `src/quizz.ts`.
- **Trois épreuves** (`GameSettings.epreuves`, les trois par défaut, partie ∞ = buzz seul). Règles pures et testées : `src/game/epreuves.ts` ; écrans communs : `components/Epreuves.tsx` ;
  moteur : section « les épreuves » de `engine.ts` (`GameS.qz`, phases `epreuve`, `grille`, `serie`, `bilan`), simulation complète dans `quizz-engine.test.ts`.
  1. **Buzz** : comme BlindBuzz. 2. **4 à la suite** : chacun son tour (le plus petit score d'abord), grille de joueurs + 1 mini-thèmes, questions de niveau 1 à 4, une erreur = retour au niveau 1,
  meilleure série = 1/3/6/10 points ; un autre joueur (« arbitre », à tour de rôle) reçoit la réponse sur son téléphone et valide (`juge` avec le numéro de la question). Seul en jeu : on valide soi-même.
  3. **Face à face** : question en 4 indices lue mot à mot à la vitesse d'une voix (`minutage`), 4/3/2/1 points selon l'indice en cours ; les deux meilleurs scores (ex æquo compris), ou tout le monde (`duelTous`, équipes, moins de 3).
  Les indices suivants ne quittent JAMAIS le grand écran avant d'être lus (`PubLecture`).
- **Tournoi** (`GameSettings.tournoi`, demande de Gabin, 23/12/2026 : « les 3 modes d'affilée avec élimination à chaque fin d'épreuve ») : les trois épreuves obligatoires, ni équipes ni partie sans fin, au moins 2 joueurs.
  `placesTournoi` = combien continuent (4 -> 3 -> 2 -> 1, 8 -> 5 -> 2 -> 1, 6 au plus au « 4 à la suite » ; à 3, personne ne sort après le buzz). Compteurs à zéro après une élimination, gardés si personne ne sort.
  Égalité à la limite = barrage au buzz (`qz.barrage`, 5 questions au plus puis `departager`), en finale avec une question longue. Les personnes sorties arbitrent le « 4 à la suite ». Téléphone muet depuis 45 s en fin d'épreuve = partie.
  Classement = épreuve atteinte, puis points (`etage`), aussi pour la soirée et le gage. Phase `verdict`, état public `PubState.tournoi`. Robot : `node tests/e2e-tournoi.mjs`.
  **Cap de points** (`capTournoi`, demande de Gabin, 25/12/2026 : « un cap de points où la personne est qualifiée ou ne peut plus répondre », 9 par défaut, 0 = sans cap) : seulement à l'épreuve du buzz
  (au « 4 à la suite », tout le monde a un seul tour ; en finale, le meilleur gagne). Cap atteint = place assurée et plus de buzz (`qualifies()`, `quiJoue()`), l'épreuve s'arrête dès que toutes les places sont prises (`placesPrises`),
  sinon les places restantes vont aux meilleurs scores. État public : `PubState.tournoi.cap / qualifies`. Robot : `node tests/e2e-tournoi.mjs --cap`.
- **Questions PRIVÉES** comme les musiques (jamais dans le dépôt) : clés `quizz`, `quizzLongues`, `quizzSuite` de bank.json. Sources `.tmp/work/quizz/` : `themes/` (60 thèmes, au moins 100 questions chacun),
  `plus/` (questions expert + longues), `suite/A..J.json` (212 mini-thèmes, titres dans `TITRES.md`). Consignes de rédaction : `tools/QUIZZ-CONSIGNES.md`.
  `py -3 tools/quizz.py` contrôle tout, retire les doublons et assemble -> `py -3 tools/upload_bank.py`. Appelé aussi par build_bank.
- Corriger une question : `.tmp/work/quizz/corrections.json` (`{ "texte d'origine": { champs corrigés } }`) ; retirer : `refusees.txt`. Signalements des joueurs : `tools/reports.py` les retrouve.
- Relecture complète faite le 23/12/2026 (toutes les questions, faits douteux vérifiés en ligne). Questions originales : ne jamais en recopier d'un autre quiz.
- Test : `node tests/e2e-quizz.mjs --partie=suite` et `--partie=duel` (indépendants, à lancer en même temps, 40 s environ).

## Jeux à téléphones (23/12/2026, demande de Gabin) : Avant ou après, BluffBuzz, DrawBuzz, MimeBuzz, GéoBuzz
Tout est dans `src/jeux/`. Un téléphone par personne, obligatoire. Page commune `PageJeu.tsx` (salle + réglages + podium + points de soirée), un jeu = un `JeuDef` (`commun.tsx`) ;
règles pures dans `logic.ts` et `carte.ts` (tests `jeux.test.ts`). Adresses `#/avant` (entrée depuis l'accueil de TimeBuzz), `#/bluff`, `#/draw`, `#/mime`, `#/geo` ; `?l=1` = salle de test.
- État d'une partie = un seul objet (`useEtat`, clé `buzzik.jeu.etat`) : page rechargée -> « Reprendre la partie en cours ». Arrivée en cours de partie possible sauf Avant et Mime (`rejoint`).
- **Avant ou après** : laquelle des deux œuvres est la plus ancienne ; 1 à 3 vies, l'écart se resserre (`ecartVoulu`, ramené à l'âge) ; si tout le monde se trompe, personne ne sort.
- **BluffBuzz** : vérité 2 points, 1 point par personne piégée, vérité écrite du premier coup = 2 points sans voter ; bluffs identiques regroupés, leurres du jeu s'il y a moins de 4 réponses, dernière question double.
- **DrawBuzz** (nom exact voulu par Gabin) : question `k: 'dessin'`, messages `flux` (traits par paquets de 250 ms ou plus : chaque message part à tous les téléphones, quota partagé avec Road2Fit) ;
  le téléphone annonce la longueur de ses traits (`etat`), le grand écran redemande ce qui manque (`retrait`). Mots de `dessin.txt` + titres connus de la banque.
  **Pour répondre** (`mode`, demande de Gabin, 25/12/2026) : « Au buzzer » (par défaut, l'artiste juge) ou « Réponse écrite » comme PopBuzz : essais libres (`useEssais` de `PopTel.tsx`, partagé avec PopBuzz), jugés par `jugerDessin` ;
  première bonne réponse 10 points, ensuite 9 et moins 1 tous les 1/30 du temps (3 s pour 1 min 30), +2 / +4 pour un mot moyen / difficile, artiste jusqu'à 10 selon la part de gens qui trouvent. Robot : `--only=draw --ecrit`.
- **MimeBuzz** : équipes, mêmes cartes en 3 manches (parler, un mot, mimer), la carte n'est que sur le téléphone de la personne qui fait deviner.
- **GéoBuzz** : `k: 'carte'` (réponse « lat,lon ») et drapeaux (`pays.ts`, 197 pays, niveaux, familles de drapeaux ressemblants ; Tchad/Roumanie et Indonésie/Monaco valent l'un pour l'autre à l'écrit).
  `public/geo/` est public : fond Natural Earth (domaine public) et drapeaux flag-icons (MIT), fabriqués par `tools/carte.mjs`.
- **Textes PRIVÉS** (clé `jeux` de bank.json) : sources `.tmp/work/jeux/{bluff,dessin,mime,geo}.txt` -> `py -3 tools/jeux.py` (contrôle + coordonnées Wikidata, corrections dans `geo-corrections.json`) -> `py -3 tools/upload_bank.py`.
  Anecdotes de BluffBuzz vérifiées en ligne le 23/12/2026 : toute nouvelle doit l'être aussi (une fausse « vraie réponse » casse le jeu).
- Robot : `node tests/e2e-jeux.mjs --only=avant|bluff|draw|mime|geo|drapeaux|pop [--online]` (indépendants, à lancer en même temps ; `--online` = vrai réseau).

## PopBuzz (23/12/2026, demande de Gabin : « blindtest visuel » inspiré de Popsauce)
`#/pop`, un `JeuDef` comme les autres jeux à téléphones : `src/jeux/Pop.tsx` (grand écran), `PopTel.tsx` (téléphone), `popRegles.ts` (règles pures, testées dans `jeux.test.ts`).
- Une image (ou un rébus emoji, une devinette, un drapeau) apparaît, chacun écrit autant d'essais qu'il veut. Premier = 10 points, ensuite 9 moins 1 par seconde de retard, 1 au moins. Premier à 50 / 100 / 150.
  16 thèmes (`THEMES_POP`), 3 niveaux, jamais deux fois la même réponse dans une partie (`clePop`) ni deux fois le même thème de suite. Le chrono part quand l'image est affichée ; image introuvable après 7 s = question remplacée.
- Essais = messages `flux` (`k: 'essai'`), verdict renvoyé à ce seul téléphone par `room.avis` ; un essai sans verdict est renvoyé. `jugerPop` : fautes tolérées, mais pas une autre réponse du même thème (Iran / Irak) ni un autre numéro (Rocky 2 / 3).
- **Questions et images PRIVÉES** : clé `jeux.pop` de bank.json (`LignePop` dans `contenu.ts`), images `covers/pop-<empreinte>.jpg` (600 px, environ 77 Mo en tout ; bucket entier 958 Mo sur 1 Go le 25/12/2026, quota partagé). Sources `.tmp/work/pop/`.
  1. `py -3 tools/pop_images.py ecrans|jeux|wiki|persos|logos` cherche les images (Cinemeta, Steam, Wikipédia, AniList, TVmaze…) -> `img/` + `trouve-*.json`. **Une seule étape « wiki / persos » à la fois** : Wikipédia bloque sinon (429).
     `ecrans-tt.txt` = identifiant IMDb donné à la main, `pages.txt` = page Wikipédia ou numéro Steam. `node tools/pop_logos.mjs` (PowerShell) = logos et silhouettes de pays.
  2. **Relire à l'œil** (planches) : `refus.txt` (image fausse, ou qui écrit la réponse), `recadrer.txt` (clé gauche haut droite bas), `titres.txt` (clé|réponse|alias|niveau ; « -nom » retire un alias).
     **Une seule image par œuvre** (demande de Gabin, 24/12/2026 ; appliqué par `tools/pop.py`).
     Images manquantes ou refusées : `py -3 tools/pop_candidats.py chercher [--vite] [thème | thème/clé]` (bandes-annonces YouTube, App Store, autres Wikipédia, Commons ; sources à la main dans
     `cand-src.txt`, ex. `perso/kaa|yt:<id>`) -> `planches` -> écrire `choix.txt` (`thème/clé nn [gauche haut droite bas]`) -> `prendre`. Un dossier déjà rempli dans `cand/` n'est pas recherché de nouveau.
     Logos qui écrivent leur nom : `py -3 tools/pop_masques.py` (lettres cachées par « ? », rectangles dans `masques.txt`), toujours APRÈS `prendre`.
     Adresse d'image trouvée ailleurs : `cand-urls.txt` (`thème/clé|adresse`).
     Wikimedia n'accepte que certaines tailles d'image (500, 960 px… ; 640 ou 800 = erreur 400) et bloque vite les recherches : une requête toutes les 3 s.
  3. `py -3 tools/jeux.py` (appelle `tools/pop.py`) -> `py -3 tools/upload_bank.py`. `py -3 tools/pop.py --check` = essai sans rien écrire. build_bank ne touche pas aux `pop-*`.
  Questions écrites à la main : `textes.txt` (rébus, devinettes, citations, proverbes), `prefectures.txt`. Originales : ne jamais recopier la base de Popsauce ni d'un autre quiz.
- **Liens des images** : l'ouverture de la banque ne signe que les fichiers des musiques ; ceux de PopBuzz sont demandés une question à l'avance (`demanderImages` dans `bank.ts`, action `images` de la fonction).
- Robot : `node tests/e2e-jeux.mjs --only=pop [--online | --cloud]`. **`--cloud` = vraie banque privée : à lancer avant de publier tout changement d'images** (la banque locale cache ce genre de panne).

## Salle de la soirée (23/12/2026, demande de Gabin : « si on crée une room elle reste pour toute la soirée »)
Un seul code, une seule connexion et les mêmes joueurs pour TOUS les jeux du site : `src/room.ts` (singleton `room`, hook `useRoom()`).
- Gardée 12 h dans `buzzik.room` (sessionStorage en mode test) ; un seul onglet la tient (`navigator.locks` ; l'onglet évincé affiche `SalleAilleurs`,
  sa partie est gelée par `HostGame.geler()` et ne sauvegarde plus rien).
- Une partie se branche avec `room.attacher()` (canal prêté : `close()` ne fait que se détacher). Entre deux parties, la salle diffuse `{t:'room'}` toutes les 15 s.
- ApéroBuzz pose des questions avec `room.poser(cle, def)` ; ce qui est secret part à part (`prive`), jamais dans l'état public. Les réponses sont renvoyées jusqu'au reçu.
- « Meneur » = le téléphone qui a le bouton « Suivant » ; l'appui dit quel bouton il voyait (`appuiSuite`), sinon il est ignoré.
- Même prénom qu'une personne absente : le téléphone demande « C'est toi ? » avant de reprendre sa place (`rejoin`, `neuf`).
- Téléphone : garde sa salle (`buzzik.salle`, 12 h), `#/` y renvoie tout seul ; « Le grand écran ne répond plus » après 45 s de silence.
- Tests : `room.test.ts`, `node tests/e2e-soiree.mjs` (soirée entière BlindBuzz -> ApéroBuzz -> TimeBuzz ; `--online` = vrai réseau).

## Dans Ouizz (24/12/2026, demande de Gabin : « intégrer les jeux de BlindBuzz dans les diaporamas » d'Ouizz)
Une diapo « Jeu BlindBuzz » d'Ouizz (`../Ouizz`) affiche ce site dans un cadre ; aucun jeu n'est recopié là-bas. Tout est dans `src/integre/` :
- `#/integre/choix` (éditeur d'Ouizz : `Choix.tsx`, 10 onglets), `#/integre/partie` (grand écran : `Partie.tsx`, écran d'attente puis le jeu), `#/integre/tel`
  (téléphone : `Controller` avec le pseudo d'Ouizz, sans code à taper). Échanges par `postMessage` : `protocole.ts` = contrat, **copié dans `Ouizz/src/blindbuzz.ts`,
  à changer des deux côtés ensemble**. `origineAcceptee` : seuls Ouizz en ligne et le PC de développement peuvent piloter le cadre.
- `INTEGRE` (`etat.ts`, importé en premier dans `main.tsx`) = on est dans le cadre : clés `buzzik.integre.*` (la vraie soirée n'est jamais touchée), pas de QR code, de PIN,
  de télécommande, de gages ni de classement de la soirée ; la fin n'a qu'un bouton « ▶ Continuer le quiz ». Salle `ouizz-xxxx` choisie par Ouizz.
- La partie se lance seule 3 s après l'arrivée de tout le monde (`DEPART_S`), ou 20 s après avoir assez de joueurs si un téléphone manque. Un téléphone ouvert avant le grand écran se représente dès qu'il voit une salle sans lui (`Player.tsx`).
- **Un nouveau jeu** : l'ajouter à `JEUX_TEL` + `infosTel` (jeu à téléphones), sinon rien à faire pour un nouveau mini-jeu d'ApéroBuzz (pas de score : le gagnant est choisi à la main).
- Tests : `src/integre/protocole.test.ts` et, avec les deux serveurs lancés, `node tests/blindbuzz-e2e.mjs --only=<jeu>` dans le dossier **Ouizz** (12 jeux) :
  à relancer après un changement de `room.ts`, `engine.ts`, `Host.tsx`, `Player.tsx`, `PageJeu.tsx` ou `Apero.tsx`.

## Architecture
Vite + React 19 + TS, routage par « # » (`components/common.tsx`). Temps réel = Supabase broadcast `buzzik:<PIN>`
(projet Road2Fit, même clé publique que Ouizz, aucune table) ou BroadcastChannel en « mode test » (`?l=1`).
- `src/game/engine.ts` : moteur autoritaire côté grand écran (`HostGame`) ; état public `PubState` (`net/protocol.ts`) diffusé
  à chaque changement + toutes les 3 s ; sauvegardé dans localStorage → « Reprendre la partie » après rechargement.
- `src/pages/Host.tsx` (grand écran + lecteur audio `audio.ts`, préchargement de l'extrait suivant, Espace = pause, → = passer),
  `Player.tsx` (téléphone), `Library.tsx` (mes blind tests + générateur), `Editor.tsx`, `BankPage.tsx`.
- Blind tests = listes d'identifiants dans localStorage (`storage.ts`) + export `.buzzik.json`.
- **Générateur sans IA** (`src/generate.ts`) : mots-clés → catégories, difficulté, nombre, décennie, saga ; tire les extraits
  les moins récemment joués, évite deux fois la même saga d'affilée ; « sans fin » = partie infinie (tirage pendant la partie).
- QR code : sur localhost, le serveur de dev donne l'adresse Wi-Fi du PC (`/lan.json`, plugin dans `vite.config.ts`) ;
  réglage ⚙️ « Adresse pour les téléphones » sinon.

## Banque d'extraits (`public/bank/bank.json` + `audio/*.mp3` + `covers/*.jpg`)
Construite à partir des vidéos YouTube de blind test de Gabin (`E:\Banque Blindtest`) :
1. `py -3 tools/thumbs.py` : vignettes 1 image/s + volume → `.tmp/work/<slug>/`.
2. Un sous-agent par vidéo suit `tools/CONSIGNES-DECOUPAGE.md` (outils `timeline.py`, `sheet.py`, `reveals.py`, `frame.py`, `check.py`)
   et écrit `.tmp/work/<slug>/extraits.json`.
3. `py -3 tools/build_bank.py` fusionne : **une œuvre = un extrait, sauf morceau différent** (« Cantina Band » ≠ « Thème principal » ;
   morceau vide ou générique = même morceau) ; garde les identifiants existants ; corrections à la main dans `.tmp/work/corrections.json` ;
   rapport `.tmp/work/fusion.txt`. `--dry` = rapport seul.
   - Même œuvre sous deux titres (« Harry Potter » / « … à l'école des sorciers ») : fusion par préfixe, sauf liste `NOT_SAME`
     (Rocky ≠ Rocky Horror, Mission ≠ Mission : Impossible, Dune ≠ Dune 2…).
   - Extrait sans nom de morceau quand l'œuvre en a un nommé : `tools/similar.py` compare le son (chromagramme) ;
     ressemblance ≥ 0,6 = même musique (calibré : aucun couple de morceaux différents au-dessus de 0,53) ; en dessous on ne sait pas →
     doublon par défaut, sauf œuvres de `UNNAMED_IS_OTHER` (Star Wars, Shrek, Mamma Mia…) où c'est le thème principal.
   - Chansons (`chanson`) : même titre ET même artiste principal, jamais de fusion par préfixe
     (« Cruel Summer » Bananarama ≠ Taylor Swift ; « Music » ≠ « Music Sounds Better With You »).
   - Vidéo « DIFFICILE 60 » (vague 2) : la musique joue pendant le compte à rebours → `debut` = début du compte à rebours.
   - Morceaux devinés de mémoire par les sous-agents (vidéos `UNTRUSTED_SONGS`) ignorés.
   - Blancs/compte à rebours au milieu d'un extrait (vidéo des génériques de dessins animés) retirés au découpage.
   - **Que de la musique dans un extrait** (demande de Gabin, 25/12/2026) : jamais de tic-tac ni de voix qui donne la réponse, au moins 10 s de musique ; si la vidéo n'en donne que 5, on répète ces 5 s, on ne comble pas avec la suite de la vidéo.
     `.tmp/work/musique.json` (`"video@debut": [de, a]`, secondes de la vidéo) dit quelle partie garder ; `cut_audio` la répète jusqu'à 15 s et recoupe seulement les sons dont la partie a changé.
     Vidéo « MUSIQUES 2026 » : 5,1 s de musique, 5 s de tic-tac, puis une voix dit le titre sur les mêmes 5 s (vérifié sur les 50). Les 50 autres vidéos n'ont pas ce découpage (son moyen de chaque vidéo comparé).
     Débuts nettoyés aussi (25/12/2026) : bout du son précédent puis blanc sur 245 extraits. `debut` d'une nouvelle vidéo = la musique elle-même, pas la seconde ronde juste avant.
   - Le lecteur joue l'extrait en boucle (mode écrit : 20 s d'écoute > durée de certains extraits).
   - Vidéo en double ignorée : « TOUT GENRE (cinéma…hits gaming) » = « TOUT GENRE 2 » (pas de `extraits.json`).
   - Deux vidéos différentes avec le même nom de fichier : copier la nouvelle sous un autre nom dans `.tmp/videos/` (`COPIES` de common.py, lue avant le dossier de Gabin). Fait pour « TOUT GENRE n2 » (25/12/2026, 50 nouveautés).
   - Un son déjà dans la banque garde toujours la priorité sur celui d'une nouvelle vidéo (`DEJA` dans build_bank).
   - Une nouvelle œuvre de même titre qu'une ancienne prend « -2 » (`reserved` : Pocahontas de PLK ≠ Disney) : écrire ses tags sous cet identifiant.
   - Pochettes de chansons introuvables sur iTunes : pochette de l'album sur Deezer (`.tmp/work/pochettes2026.py`) -> `covers-web/<id>.jpg`.
**Banque en ligne PRIVÉE (choix de Gabin, 11/12/2026, pour jouer depuis n'importe quel ordinateur)** : bucket Supabase `buzzik`
(projet Road2Fit, `supabase/buzzik-bucket.sql`, aucune règle d'accès) lu seulement par la fonction `supabase/functions/buzzik-bank`
après le « code Buzzik » (secret `BUZZIK_CODE`, tapé une fois sur le grand écran, `src/components/BankGate.tsx`) → liens signés 24 h.
Envoi : `py -3 tools/upload_bank.py` (code admin `.tmp/admin-code.txt`, secret `BUZZIK_ADMIN` ; n'envoie que ce qui a changé).
Les musiques sont protégées par le droit d'auteur : **jamais** dans le dépôt GitHub ni sur le site public (`public/bank` ignoré
par git ; le déploiement échoue si `dist/bank` existe). Serveur de dev = banque locale ; `?cloud` dans l'adresse force la banque en ligne.
Codes : `.tmp/code-buzzik.txt`, `.tmp/buzzik.env` (jamais publiés). Changer de code = `supabase secrets set` puis prévenir les amis.
Quota partagé avec Road2Fit (1 Go, 5 Go de sortie/mois) : une partie ≈ 7 Mo ; surveiller si l'usage paraît anormal.
`npm run demo` recrée la petite banque de démonstration (mélodies du domaine public) si la vraie n'existe pas.

- **Mise à jour toute seule** (`src/maj.ts`, 25/12/2026) : à l'ouverture (et au retour sur l'accueil), la page compare sa version à celle en ligne et se recharge une fois ; jamais pendant une partie ni sur un téléphone.
  La liste des musiques gardée par l'onglet (`buzzik.links`) est redemandée après une mise à jour du site ou au bout de 3 h : avant, des musiques ajoutées restaient invisibles jusqu'à 23 h.
  Donc après un simple envoi de banque sans publication du site, compter jusqu'à 3 h pour un onglet resté ouvert.

## Vérifier
`npm test`, `npx tsc --noEmit`. Serveur : entrée `buzzik` de `Claude dump/.claude/launch.json` (port 5230).
Partie complète : `node tests/e2e.mjs` (mode test local, 2 joueurs, buzzer puis écrit ; captures `.tmp/shots/`) —
lancer depuis PowerShell (Edge ne démarre pas depuis le Bash bac à sable).
