import type { Category, Difficulty, GameMode, TypedScoring } from '../types';

// ---------- Ce que voient les téléphones (jamais la réponse avant la révélation) ----------

export type Phase = 'lobby' | 'intro' | 'listen' | 'buzz' | 'reveal' | 'scores' | 'end';

/** Fiche d'une œuvre (révélation, ou réponse privée de celui qui a buzzé) */
export interface Card {
  title: string;
  category: Category;
  difficulty: Difficulty;
  year?: number;
  song?: string;
  artist?: string;
  /** adresse complète de la jaquette */
  cover?: string;
}

export interface PubPlayer {
  pid: string;
  name: string;
  emoji: string;
  score: number;
  rank: number;
  /** connecté (s'est manifesté il y a moins de 12 s) */
  on: boolean;
}

export interface PubBuzzer {
  pid: string;
  /** speak = il parle ; judge = il regarde la réponse et dit s'il avait bon */
  stage: 'speak' | 'judge';
  /** fin de l'étape, en heure de l'animateur */
  deadline: number;
}

export interface PubWrong { id: number; pid: string; text: string; close: boolean }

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
}

// ---------- Messages ----------

export type Verdict = 'ok' | 'presque' | 'non' | 'deja' | 'trop-tard';

export type Msg =
  // téléphone -> animateur
  | { t: 'hello'; pid: string; name: string; emoji: string }
  /** toutes les 4 s : « je suis toujours là » (vaut inscription si l'animateur ne me connaît pas) */
  | { t: 'ping'; pid: string; name: string; emoji: string }
  | { t: 'leave'; pid: string }
  | { t: 'buzz'; pid: string }
  | { t: 'peek'; pid: string }
  | { t: 'judge'; pid: string; ok: boolean }
  | { t: 'guess'; pid: string; text: string; gid: number }
  // animateur -> téléphones (« to » = un seul joueur)
  | { t: 'state'; s: PubState }
  | { t: 'answer'; to: string; card: Card }
  | { t: 'verdict'; to: string; gid: number; v: Verdict; pts?: number }
  | { t: 'rejoin'; to: string; as: string }
  | { t: 'kick'; to: string };
