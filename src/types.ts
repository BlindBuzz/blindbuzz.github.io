import type { ContenuJeux } from './jeux/contenu';
import type { Contenu } from './apero/contenu';
import type { FamilleQuizzBrute, LigneLongue, MiniThemeBrut } from './quizz';

// ---------- Banque d'extraits (public/bank/bank.json) ----------

/** Familles d'œuvres. 'objet' (objets, inventions, monuments : pas de musique) n'existe qu'en TimeBuzz. Ajouter une famille = une entrée ici + une dans CATEGORIES (bank.ts). */
export type Category = 'film' | 'serie' | 'dessin-anime' | 'anime' | 'jeu-video' | 'chanson' | 'tv' | 'objet' | 'quizz' | 'autre';

/** 1 = facile (tout le monde connaît), 2 = moyen, 3 = difficile (pour les connaisseurs) */
export type Difficulty = 1 | 2 | 3;

export interface Track {
  id: string;
  /** L'œuvre à trouver : « Le Roi Lion », « Breaking Bad », « Super Mario Galaxy »… */
  title: string;
  /** Même œuvre sous un autre titre (« Jeu d'enfant » = « Chucky ») : jamais les deux dans une partie. Écrit dans corrections.json. */
  work?: string;
  /** QuizzBuzz : la question posée (`title` = la réponse, `franchise` = le thème) et l'emoji du thème */
  question?: string;
  themeEmoji?: string;
  /** QuizzBuzz, face à face : la question en 4 indices, du plus dur au plus simple */
  indices?: string[];
  /** Autres réponses acceptées en mode « réponse écrite » (titre original, surnom, abréviation…) */
  aliases?: string[];
  category: Category;
  difficulty: Difficulty;
  /** difficulté de la banque avant correction par les vraies parties (src/difficulty.ts) */
  baseDifficulty?: Difficulty;
  /** popularité réelle dans sa catégorie, 0 à 100 (écoutes Deezer / visites Wikipédia, tools/popularity.py) */
  popularity?: number;
  /** Peut être négatif (avant J.-C.) pour les objets & monuments */
  year?: number;
  /** Année pas confirmée par des sources sûres (tools/annees.py) : la musique ne sort jamais dans les jeux d'années */
  yearDoubt?: boolean;
  /** Objets & monuments : ce qui est daté (« fin de construction », « premier vol »…) */
  detail?: string;
  /** Objets & monuments : fichier Wikimedia Commons de l'image (mention discrète sur la fiche) */
  credit?: string;
  /** Titre du morceau (« Hakuna Matata ») et interprète / compositeur */
  song?: string;
  artist?: string;
  /** Saga / licence (« Disney », « Star Wars », « Pokémon ») : sert au générateur et évite deux extraits de la même saga d'affilée */
  franchise?: string;
  tags?: string[];
  /** Genres lisibles (« Horreur », « RPG »), calculés au chargement à partir de `tags` (src/genres.ts) */
  genres?: string[];
  /** Fichier audio de l'extrait, relatif à bank/ (ex. « audio/roi-lion.mp3 ») */
  audio?: string;
  /** Volume relatif (0..1) pour que toutes les musiques sonnent aussi fort : multiplié au volume général (absent = 1) */
  gain?: number;
  /** Début de l'écoute dans le fichier, en secondes (0 par défaut) */
  start?: number;
  /** Affiche / jaquette, relative à bank/ (ex. « covers/roi-lion.jpg ») */
  cover?: string;
  /** Le titre du morceau est aussi une bonne réponse (chanson connue : « Hakuna Matata » pour Le Roi Lion) */
  acceptSong?: boolean;
  /** Nature de l'extrait : « replique » = quelqu'un parle (dialogue de film, série…), absent = musique */
  kind?: 'replique';
  /** Nombre de thèmes différents de la même œuvre dans la banque (2 = « Thème principal » et « Cantina Band »…) */
  themes?: number;
  /** Secondes après le début du fichier où la vidéo d'origine révélait la réponse */
  reveal?: number;
  /** Identification à vérifier (titre pas lu à l'écran) */
  check?: 'probable' | 'incertain';
  /** Provenance : vidéo d'origine et moment de l'extrait (pour retrouver ou corriger) */
  source?: { video: string; at: number };
  /** Extrait de démonstration (sons synthétisés), à ignorer quand la vraie banque arrive */
  demo?: boolean;
}

export interface Bank {
  version: 1;
  updated?: string;
  tracks: Track[];
  /** questions d'ApéroBuzz (privées, comme les musiques) */
  apero?: Contenu;
  /** questions de QuizzBuzz (privées aussi), src/quizz.ts */
  quizz?: FamilleQuizzBrute[];
  quizzLongues?: LigneLongue[];
  quizzSuite?: MiniThemeBrut[];
  /** contenus de BluffBuzz, DrawBuzz, MimeBuzz et GéoBuzz (privés aussi), src/jeux */
  jeux?: ContenuJeux;
}

// ---------- Blind tests construits (stockés dans le navigateur de l'animateur) ----------

export type GameMode = 'buzzer' | 'ecrit';

/** Barème du mode « réponse écrite » */
export type TypedScoring =
  | 'rapidite'   // plus on répond vite, plus on gagne (jusqu'à `maxPoints`, au moins la moitié)
  | 'podium'     // 1er : 5 pts, 2e : 3 pts, 3e : 2 pts, ensuite 1 pt
  | 'premier'    // seul le premier marque (`maxPoints`)
  | 'fixe';      // tous ceux qui trouvent marquent `maxPoints`

/** Ce qu'on cherche : le titre de l'œuvre (BlindBuzz), l'année de sortie (TimeBuzz) ou la réponse à une question (QuizzBuzz) */
export type GameTarget = 'titre' | 'annee' | 'culture';

/** Épreuves de QuizzBuzz (src/game/epreuves.ts) */
export type Epreuve = 'buzz' | 'suite' | 'duel';

export interface GameSettings {
  /** QuizzBuzz : épreuves jouées (absent = les trois), questions du face à face, chrono du 4 à la suite (s), face à face ouvert à tous */
  epreuves?: Epreuve[];
  duelQuestions?: number;
  tempsSuite?: number;
  duelTous?: boolean;
  /** QuizzBuzz : les trois épreuves d'affilée, avec des éliminés à la fin de chacune (sans équipes) */
  tournoi?: boolean;
  /** Tournoi : points à atteindre au buzz pour être qualifié d'office et ne plus répondre (absent = 9, 0 = sans cap) */
  capTournoi?: number;
  mode: GameMode;
  /** Le jeu : BlindBuzz (absent ou 'titre') ou TimeBuzz ('annee') */
  target?: GameTarget;
  /** Durée d'écoute avant la révélation (s). Le chrono s'arrête pendant qu'un joueur répond au buzzer. */
  listenTime: number;
  /** Durée d'affichage de la fiche (la musique continue) */
  revealTime: number;
  // --- buzzer ---
  /** Temps pour dire sa réponse à voix haute après avoir buzzé */
  answerTime: number;
  pointsRight: number;
  /** Points en cas de mauvaise réponse (0 ou négatif) */
  pointsWrong: number;
  // --- réponse écrite ---
  typedScoring: TypedScoring;
  maxPoints: number;
  /** Afficher les mauvaises réponses des joueurs sur le grand écran */
  showWrong: boolean;
  // --- commun ---
  /** Classement toutes les N musiques (0 = seulement à la fin) */
  scoresEvery: number;
  /** Volume de la musique 0..1 */
  volume: number;
  /** Équipes : 0 = chacun pour soi, sinon 2 à 4 équipes (Rouge, Bleu, Vert, Jaune) */
  teams: 0 | 2 | 3 | 4;
  /** Manches spéciales tirées au sort (points doublés, musique accélérée, extrait éclair, bonus artiste) */
  specials: boolean;
  /** La dernière musique d'une partie rapporte ×3 */
  finalTriple: boolean;
  /** Un gage pour le dernier à la fin */
  gages: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  mode: 'buzzer',
  listenTime: 12,
  revealTime: 6,
  answerTime: 8,
  pointsRight: 2,
  pointsWrong: 0,
  typedScoring: 'rapidite',
  maxPoints: 10,
  showWrong: true,
  scoresEvery: 10,
  volume: 0.9,
  teams: 0,
  specials: true,
  finalTriple: true,
  gages: true,
};

/** TimeBuzz : on cherche l'année de sortie (l'œuvre est affichée dès le début) */
export const isTime = (s?: Pick<GameSettings, 'target'> | null): boolean => s?.target === 'annee';

/** QuizzBuzz : une question au lieu d'une musique, 1 / 2 / 3 points selon le niveau */
export const isQuizz = (s?: Pick<GameSettings, 'target'> | null): boolean => s?.target === 'culture';

/** Durée d'écoute conseillée quand on change de mode */
export const MODE_LISTEN: Record<GameMode, number> = { buzzer: 12, ecrit: 20 };

/** Critères d'un blind test généré (ou d'une partie infinie) */
export interface Filters {
  categories: Category[];
  difficulties: Difficulty[];
  yearFrom?: number;
  yearTo?: number;
  /** Mots libres (saga, tag, titre) : un extrait doit en contenir au moins un */
  keywords: string[];
  /** Demande en phrase : chaque groupe doit être trouvé (ET), un mot du groupe suffit (OU). Remplace `keywords` pour le tri.
   *  « rap et rock français » -> [["rap","rock"],["francais"]] */
  groups?: string[][];
  /** « sans Disney » : un extrait qui contient un de ces mots (saga, tag, titre, artiste) est écarté */
  exclude?: string[];
  /** « tout sauf les jeux vidéo » */
  excludeCategories?: Category[];
  /** TimeBuzz : une musique sans année est écartée */
  needYear?: boolean;
  /** Thèmes prêts à jouer : la musique doit avoir un de ces sous-genres exactement (écrits comme `normalize`) */
  tags?: string[];
}

export interface BlindTest {
  id: string;
  name: string;
  /** Identifiants des extraits de la banque, dans l'ordre */
  trackIds: string[];
  settings: GameSettings;
  /** Partie infinie : pas de liste fixe, on tire au sort selon ces critères */
  infinite?: Filters;
  /** Liste tirée au sort au départ (thème, express, générateur) : « Rejouer » en tire une nouvelle avec ces critères */
  gen?: { filters: Filters; count: number };
  /** Demande d'origine si généré (« films et séries difficile ») */
  prompt?: string;
  createdAt: number;
  updatedAt: number;
}
