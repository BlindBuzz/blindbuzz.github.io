import type { Trophy } from '../game/trophies';
import type { Category, Difficulty, Epreuve, GameMode, TypedScoring } from '../types';

// ---------- Ce que voient les téléphones (jamais la réponse avant la révélation) ----------

/**
 * QuizzBuzz ajoute : epreuve = annonce d'une épreuve ; et pour « 4 à la suite » : grille = choix du thème,
 * serie = les questions s'enchaînent, bilan = résultat de ce tour ; verdict = tournoi, qui continue et qui sort
 */
export type Phase = 'lobby' | 'intro' | 'listen' | 'buzz' | 'reveal' | 'scores' | 'end' | 'epreuve' | 'grille' | 'serie' | 'bilan' | 'verdict';

/** Manche spéciale d'une musique */
export type SpecialKind = 'double' | 'rapide' | 'flash' | 'bonus' | 'final';

/** Fiche d'une œuvre (révélation, ou réponse privée de celui qui a buzzé) */
export interface Card {
  title: string;
  category: Category;
  difficulty: Difficulty;
  year?: number;
  song?: string;
  artist?: string;
  /** objets & monuments : ce qui est daté */
  detail?: string;
  /** objets & monuments : fichier Wikimedia Commons de l'image */
  credit?: string;
  /** adresse complète de la jaquette */
  cover?: string;
  /** QuizzBuzz : question, thème et autres réponses acceptées (`title` = la réponse) */
  question?: string;
  theme?: string;
  aliases?: string[];
}

/** Fiche de l'œuvre montrée pendant l'écoute en TimeBuzz : tout sauf l'année (et la difficulté) */
export type ShownCard = Omit<Card, 'year' | 'difficulty'>;

/** TimeBuzz : résultat d'un joueur à la révélation (année donnée, écart avec la vraie année, points) */
export interface PubYearRes { pid: string; guess: number; gap: number; pts: number }

export interface PubPlayer {
  pid: string;
  name: string;
  emoji: string;
  score: number;
  rank: number;
  /** connecté (s'est manifesté il y a moins de 12 s) */
  on: boolean;
  /** numéro d'équipe (0 = Rouge, 1 = Bleu, 2 = Vert, 3 = Jaune), seulement en mode équipes */
  team?: number;
}

export interface PubBuzzer {
  pid: string;
  /** speak = il parle ; judge = il regarde la réponse et dit s'il avait bon */
  stage: 'speak' | 'judge';
  /** fin de l'étape, en heure de l'animateur */
  deadline: number;
}

export interface PubWrong { id: number; pid: string; text: string; close: boolean }

/** Gage de fin de partie */
export interface PubGage {
  /** numéro du tirage (change à chaque « Autre gage ») */
  seq: number;
  text: string;
  /** joueurs concernés (le dernier, ou toute l'équipe dernière) */
  pids: string[];
  /** « Alice » ou « l'équipe Bleu 🔵 » */
  label: string;
}

/** Étiquette « ce qu'on cherche » pendant une musique (catégorie, réplique / musique) : pas un indice sur la réponse, c'est voulu */
export interface PubHint {
  category: Category;
  kind?: 'replique';
  /** afficher la catégorie (la partie mélange plusieurs catégories) */
  showCat: boolean;
  /** afficher « Réplique » ou « Musique » */
  showKind: boolean;
}

/** Vote « 🎶 Encore ! » pendant la fiche de l'œuvre (public : ce n'est pas secret) */
export interface PubEncore {
  /** joueurs qui ont voté */
  pids: string[];
  /** votes de joueurs connectés */
  count: number;
  /** votes nécessaires (majorité stricte des joueurs connectés) */
  need: number;
  /** la majorité est atteinte */
  reached: boolean;
  /** la musique va jusqu'au bout (la fiche reste affichée) */
  on: boolean;
}

/** « 4 à la suite » : la grille des thèmes (`pris` = qui l'a joué), puis le tour en cours */
export interface PubGrille { pid: string; arbitre?: string; choix?: number; themes: { titre: string; emoji: string; pris?: string }[] }
export interface PubSerie {
  pid: string;
  /** qui valide les réponses sur son téléphone (la personne elle-même si elle joue seule) */
  arbitre?: string;
  titre: string; emoji: string;
  /** numéro de la question : un verdict donné pour une autre question est ignoré */
  n: number;
  niveau: number;
  /** bonnes réponses d'affilée en ce moment, et la meilleure série du tour */
  suite: number; mieux: number;
  q?: string;
  /** la question d'avant : sa réponse et le verdict */
  dernier?: { r: string; ok: boolean };
  /** au bilan : points gagnés */
  pts?: number;
}
/** Face à face : seulement les indices déjà lus (et celui qui commence), et le temps de lecture écoulé à l'heure `now` */
export interface PubLecture { indices: string[]; ecoule: number; points: number }

/** Tournoi : qui est encore en course, combien continueront après cette épreuve */
export interface PubTournoi {
  enCourse: string[];
  places: number;
  /** épreuve du buzz : points à atteindre pour être qualifié d'office (absent = pas de cap), et qui y est déjà */
  cap?: number;
  qualifies?: string[];
  /** sortis du tournoi, et à quelle épreuve (0 = la première) */
  elimines: { pid: string; k: number }[];
  /** écran « verdict » : qui vient de sortir */
  sortis?: string[];
  /** égalité à la limite : ces personnes jouent les places restantes au buzz (`n` = numéro de la question, 0 = annonce) */
  barrage?: { pids: string[]; places: number; surs: string[]; n: number };
}

export interface PubState {
  pin: string;
  title: string;
  mode: GameMode;
  phase: Phase;
  /** numéro de la musique (0 = première) */
  idx: number;
  /** nombre de musiques (0 = partie infinie) */
  total: number;
  /** heure de l'animateur au moment de l'envoi : sert à recaler les horloges des téléphones */
  now: number;
  /** fin du chrono de la phase (heure de l'animateur), 0 = pas de chrono */
  deadline: number;
  /** durée totale du chrono (ms) */
  dur: number;
  /** temps restant figé si la partie est en pause */
  pausedLeft?: number;
  players: PubPlayer[];
  /** nombre d'équipes (0 = chacun pour soi) */
  teams: number;
  /** manche spéciale de cette musique */
  special?: SpecialKind;
  /** vote « Encore ! » (seulement pendant la fiche) */
  encore?: PubEncore;
  /** étiquette de la musique en cours (intro / écoute / buzz) */
  hint?: PubHint;
  /** difficulté de la musique en cours (intro, écoute, buzz), affichée à côté de l'étiquette */
  diff?: Difficulty;
  /** 'annee' = TimeBuzz (on cherche l'année), absent = BlindBuzz */
  target?: 'annee' | 'culture';
  /** QuizzBuzz : thème annoncé dès l'intro, texte de la question à partir de l'écoute */
  question?: { theme: string; emoji: string; text?: string };
  /** QuizzBuzz : épreuve en cours (`k` = rang dans la partie, 0 = première, sur `n`) */
  epreuve?: { id: Epreuve; k: number; n: number };
  grille?: PubGrille;
  serie?: PubSerie;
  lecture?: PubLecture;
  tournoi?: PubTournoi;
  /** face à face ou barrage : qui joue (absent = tout le monde) */
  duel?: string[];
  /** TimeBuzz : l'œuvre affichée dès le début (intro, écoute), sans l'année */
  shown?: ShownCard;
  /** TimeBuzz : joueurs qui ont déjà donné leur année (sans dire laquelle) */
  answered?: string[];
  /** TimeBuzz : résultats de chacun à la révélation, du plus proche au plus loin */
  yearRes?: PubYearRes[];
  /** joueurs bloqués pour cette musique (mauvaise réponse au buzzer) */
  blocked: string[];
  buzzer?: PubBuzzer;
  /** joueurs qui ont trouvé cette musique, dans l'ordre, avec leurs points */
  found: { pid: string; pts: number }[];
  /** dernières mauvaises réponses écrites (affichées sur le grand écran) */
  wrongs: PubWrong[];
  /** la fiche, seulement à la révélation */
  card?: Card;
  rules: { pointsRight: number; pointsWrong: number; typedScoring: TypedScoring; maxPoints: number; answerTime: number };
  /** à la fin : trophées et gage */
  trophies?: Trophy[];
  gage?: PubGage;
}

// ---------- Salle de la soirée (entre les parties, ApéroBuzz et les jeux de src/jeux) ----------

/** Bouton proposé sur un téléphone */
export interface OptionTel { v: string; label: string; emoji?: string; ton?: 'bon' | 'mauvais' }
/** Ce qu'un seul joueur doit voir (mot secret, nombre, résultat personnel). `cache` = il faut toucher pour lire */
export interface PriveTel { titre?: string; texte: string; sous?: string; cache?: boolean; options?: OptionTel[] }
/**
 * Question posée par la salle : choix = boutons, nombre = 1 à 10, texte = une réponse à taper, chrono = chrono caché, buzz = premier arrivé, info = rien à faire,
 * carte = un point sur la carte du monde (« lat,lon »), dessin = une personne dessine, les autres buzzent ou écrivent, pop = autant d'essais qu'on veut (tout passe par `flux`).
 * `prive` ne part jamais dans l'état public : chaque part est envoyée à son joueur.
 */
export interface QuestionTel {
  k: 'choix' | 'nombre' | 'texte' | 'chrono' | 'buzz' | 'info' | 'carte' | 'dessin' | 'pop';
  titre: string;
  sous?: string;
  options?: OptionTel[];
  /** qui doit répondre (absent = tous les joueurs de la partie) */
  pour?: string[];
  /** joueurs de la partie en cours : les autres attendent la prochaine */
  joueurs?: string[];
  /** libellé du bouton du meneur (« Carte suivante ») */
  suite?: string;
  /** texte : longueur permise (40 si absent) */
  max?: number;
  /** dessin : qui dessine, qui a la parole, qui vient de se tromper */
  dessin?: { /** la même après un rechargement du grand écran : le téléphone retrouve son dessin */ cle: string; artiste: string; parole?: string; bloques: string[]; /** réponse écrite : qui a déjà trouvé (absent = au buzzer) ; les essais passent par `flux` */ ecrit?: { pid: string; pts: number }[] };
  /** PopBuzz : essais libres (par `flux`), qui a trouvé, puis la réponse (`rep`) */
  pop?: { but: number; scores: Record<string, number>; trouves: { pid: string; pts: number }[]; texte?: string; image?: string; rep?: string; info?: string };
  prive?: Record<string, PriveTel>;
}
/** Un trait, en coordonnées 0-1000. `p` = x1, y1, x2, y2… */
export interface Trait { c: string; w: number; p: number[] }
/**
 * DrawBuzz, téléphone -> grand écran. trait = suite du trait `i` à partir de la coordonnée `o` (0 = tout le trait) ;
 * etat = longueur de chaque trait (sert aussi à annuler et effacer) : le grand écran redemande ce qui manque.
 */
export type FluxTel =
  | { k: 'trait'; i: number; o: number; c: string; w: number; p: number[] }
  | { k: 'etat'; l: number[] }
  | { k: 'buzz' }
  | { k: 'juge'; ok: boolean; qui: string }
  /** PopBuzz, et DrawBuzz à l'écrit : un essai ; `n` = son numéro, le même quand il est renvoyé */
  | { k: 'essai'; n: number; v: string };
export interface PubQ extends Omit<QuestionTel, 'prive'> {
  id: string;
  /** joueurs dont la réponse est arrivée (sans dire laquelle) */
  recu: string[];
  /** joueurs qui ont une part privée, et sa version : un téléphone qui ne l'a pas la redemande (`besoin`) */
  pp?: string[];
  pv: number;
}
export interface PubRoom {
  pin: string;
  players: { pid: string; name: string; emoji: string; on: boolean }[];
  meneur?: string;
  jeu?: { nom: string; emoji: string };
  q?: PubQ;
}

// ---------- Messages ----------

export type Verdict = 'ok' | 'presque' | 'non' | 'deja' | 'trop-tard' | 'bonus';

/** Commandes de la télécommande de l'animateur */
export type RemoteCmd = 'start' | 'pause' | 'skip' | 'more' | 'ok' | 'no' | 'okplus' | 'end' | 'shuffle-teams';

export type Msg =
  // téléphone -> animateur
  | { t: 'hello'; pid: string; name: string; emoji: string; neuf?: boolean }
  /** toutes les 4 s : « je suis toujours là » (vaut inscription si l'animateur ne me connaît pas) */
  | { t: 'ping'; pid: string; name: string; emoji: string; neuf?: boolean }
  | { t: 'leave'; pid: string }
  | { t: 'buzz'; pid: string }
  | { t: 'peek'; pid: string }
  | { t: 'judge'; pid: string; ok: boolean; plus?: boolean }
  /** 4 à la suite : thème choisi dans la grille ; verdict de l'arbitre sur la question `n` */
  | { t: 'theme'; pid: string; i: number }
  | { t: 'juge'; pid: string; ok: boolean; n: number }
  | { t: 'guess'; pid: string; text: string; gid: number }
  | { t: 'team'; pid: string; team: number }
  | { t: 'react'; pid: string; e: string }
  /** vote « Encore ! » (un clic = voter, un second = annuler) */
  | { t: 'encore'; pid: string }
  /** ApéroBuzz : réponse à la question `id`, et « je n'ai pas reçu ma part privée » */
  | { t: 'rep'; pid: string; id: string; v: string }
  | { t: 'besoin'; pid: string }
  /** DrawBuzz : traits, buzz et verdict, pour la question `id` */
  | { t: 'flux'; pid: string; id: string; x: FluxTel }
  // télécommande -> animateur
  | { t: 'remote'; key: string; cmd: RemoteCmd }
  | { t: 'remote-hello'; key: string; rid: string }
  | { t: 'remote-report'; key: string; text: string }
  // animateur -> téléphones (« to » = un seul joueur)
  | { t: 'state'; s: PubState }
  | { t: 'answer'; to: string; card: Card; /** 4 à la suite : numéro de la question */ n?: number }
  | { t: 'verdict'; to: string; gid: number; v: Verdict; pts?: number }
  | { t: 'rejoin'; to: string; as: string; emoji?: string }
  | { t: 'kick'; to: string }
  /** salle de la soirée, hors partie de BlindBuzz / TimeBuzz */
  | { t: 'room'; s: PubRoom }
  | { t: 'prive'; to: string; id: string; pv: number; x: PriveTel }
  /** DrawBuzz : traits perdus en route, à renvoyer */
  | { t: 'retrait'; to: string; id: string; l: number[] }
  /** PopBuzz et DrawBuzz à l'écrit : verdict de l'essai `n` */
  | { t: 'avis'; to: string; id: string; n: number; v: Verdict; pts?: number }
  /** l'animateur a terminé la soirée */
  | { t: 'closed' }
  /** réponse privée pour la télécommande (« to » = identifiant de la télécommande) */
  | { t: 'remote-info'; to: string; title: string; song?: string; artist?: string; year?: number; trackId?: string };

/** Les 6 réactions permises */
export const REACTIONS = ['😂', '🔥', '😱', '👏', '🤯', '💀'];
