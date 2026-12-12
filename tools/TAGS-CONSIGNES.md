# Sous-genres (tags) des extraits — consignes

But : le générateur de blind test comprend des demandes comme « dessins animés mais sans Disney »,
« films d'horreur », « rap français années 2000 », « jeux Nintendo 64 », « animés shōnen ».
Chaque extrait de `public/bank/bank.json` reçoit une liste de **tags** (sous-genres), écrite dans
`.tmp/work/tags-<partie>.json` sous la forme `{ "<id>": ["tag", "tag", …], … }` (UTF-8, tous les ids de la partie).

## Règles
- Tags **en français, en minuscules, sans article**, mots simples ou courts groupes : « science-fiction », « super-héros ».
  Accents autorisés (le site les ignore à la comparaison).
- **Exhaustif mais vrai** : mets tous les tags qui s'appliquent clairement (souvent 4 à 10), aucun au hasard.
  En cas de doute sur un fait (studio, console d'origine, pays), ne mets pas le tag.
- Les tags parlent de **l'œuvre** (le film, la série, le jeu, la chanson), pas de l'extrait.
- Pas besoin de répéter la catégorie, l'année, le titre ou l'artiste : le site les connaît déjà
  (mais la décennie n'est PAS un tag ; l'année suffit).
- Utilise de préférence le vocabulaire ci-dessous (pour que les demandes se retrouvent) ; ajoute d'autres tags utiles
  seulement s'ils sont des mots qu'un joueur taperait (ex. « pirates », « dinosaures », « espace », « zombies »).

## Vocabulaire conseillé
**Studios / licences / éditeurs** : disney, pixar, dreamworks, ghibli, illumination, blue sky, aardman, warner, universal,
marvel, dc, star wars, lucasfilm, netflix, hbo, nintendo, sega, sony, playstation, xbox, microsoft, ubisoft, square enix,
capcom, konami, bandai namco, blizzard, rockstar, ea, valve, riot, mojang.

**Pays / langue** : français, américain, britannique, japonais, coréen, italien, espagnol, belge, québécois, canadien, allemand.
(Pour une chanson : la langue chantée → « en français », « en anglais », « en espagnol »… ET le pays de l'artiste.)

**Films / séries / dessins animés / animés — genres** : comédie, action, aventure, science-fiction, fantastique, fantasy,
horreur, épouvante, thriller, policier, espionnage, drame, romance, comédie romantique, comédie musicale, guerre, western,
historique, biopic, super-héros, catastrophe, arts martiaux, sport, musical, animation, film d'animation, live-action,
famille, enfants, ados, adulte, culte, noël, saga, remake, sitcom, série policière, série médicale, teen, mini-série,
dessin animé du matin / club dorothée (seulement si vrai), shōnen, shōjo, seinen, mecha, isekai, magical girl, slice of life.

**Jeux vidéo** : plateforme, rpg, jrpg, action-aventure, aventure, course, combat, fps, tps, stratégie, simulation,
sport, football, puzzle, party game, rythme, horreur, survie, monde ouvert, metroidvania, roguelike, mmo, bac à sable, arcade,
point and click, rétro, indépendant ; **consoles / supports d'origine** : nes, snes, nintendo 64, gamecube, wii, wii u, switch,
game boy, game boy advance, nintendo ds, 3ds, master system, mega drive, dreamcast, playstation, ps1, ps2, ps3, ps4, ps5,
psp, xbox, xbox 360, pc, mobile ; **mascottes / séries** : mario, zelda, pokémon, sonic, kirby, metroid, final fantasy,
kingdom hearts, street fighter, tekken, mortal kombat, resident evil, metal gear, call of duty, gta, the elder scrolls…

**Chansons** : pop, rock, hard rock, metal, punk, grunge, rap, hip-hop, r&b, soul, funk, disco, dance, électro, house, techno,
eurodance, reggae, reggaeton, latino, k-pop, j-pop, variété, variété française, chanson française, rap français, country, folk,
jazz, blues, gospel, classique, slow, ballade, tube de l'été, années yéyé, new wave, synthpop, boys band, girls band,
comédie musicale, bande originale (si chanson de film), dessin animé (si chanson de dessin animé), danse, soirée, karaoké,
duo, eurovision ; artistes **groupe** / **chanteur** / **chanteuse** selon le cas.

**Émissions TV / pubs** : jeu télévisé, télé-réalité, divertissement, talk-show, information, sport, émission jeunesse,
publicité, jingle, télé française, culte, cuisine, musique.

**Autre** (cris d'animaux…) : animaux, bruitage.

## Vérification
`py -3 -c "import json;d=json.load(open('.tmp/work/tags-<partie>.json',encoding='utf-8'));print(len(d))"` = nombre d'extraits de la partie.
