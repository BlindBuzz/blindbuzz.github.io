// Contrat entre Ouizz (le quiz, qui affiche le cadre) et BlindBuzz (dans le cadre). Copie côté Ouizz : src/blindbuzz.ts — à changer ensemble.
//   #/integre/choix  : dans l'éditeur d'Ouizz, on choisit le jeu et ses réglages -> message « choix »
//   #/integre/partie : sur le grand écran, la partie elle-même -> « fin » avec le classement, puis « suite » quand on clique « Continuer le quiz »
//   #/integre/tel    : sur chaque téléphone, qui entre tout seul avec le pseudo d'Ouizz
import type { Reglages } from '../apero/core';
import { REGLAGES_DEFAUT } from '../apero/core';
import { REGLAGES_QUIZZ } from '../quizz';
import { places } from '../jeux/logic';
import { teamTotals } from '../game/rules';
import { DEFAULT_SETTINGS, type Difficulty, type Filters, type GameSettings } from '../types';

export type JeuTel = 'avant' | 'bluff' | 'draw' | 'mime' | 'geo' | 'pop';
export const JEUX_TEL: JeuTel[] = ['avant', 'bluff', 'draw', 'mime', 'geo', 'pop'];

/** Ce qu'Ouizz garde dans la diapo : il ne le lit pas, il le rend tel quel au moment de jouer */
export type ConfigIntegree =
  | { jeu: 'blind' | 'time'; nom: string; nombre: number; filtres?: Filters; pistes?: string[]; reglages: GameSettings }
  | { jeu: 'quizz'; nom: string; nombre: number; themes: string[]; niveaux: Difficulty[]; reglages: GameSettings }
  | { jeu: JeuTel; o: Record<string, unknown> }
  | { jeu: 'apero'; mini: string; r: Reglages };

/** Ce qu'Ouizz affiche de ce choix. `auto` : BlindBuzz sait dire qui a gagné ; sinon l'animateur le choisit. */
export interface ResumeIntegre { jeu: string; emoji: string; titre: string; details: string[]; min: number; auto: boolean }

/** `on` : son téléphone est connecté à Ouizz en ce moment */
export interface JoueurIntegre { pid: string; name: string; emoji: string; on?: boolean }
/** Classement final. Sans `score` : seule la place compte (tournoi). */
export interface LigneIntegree { pid: string; rang: number; score?: number }

export type Role = 'choix' | 'partie' | 'tel';
export type VersOuizz =
  | { t: 'pret'; role: Role }
  | { t: 'choix'; config: ConfigIntegree; resume: ResumeIntegre }
  | { t: 'fin'; cle: string; lignes: LigneIntegree[] }
  | { t: 'suite'; cle: string };
export type DepuisOuizz =
  | { t: 'init'; role: 'choix'; config?: unknown }
  | { t: 'init'; role: 'partie'; config: unknown; pin: string; local: boolean; cle: string; joueurs: JoueurIntegre[]; muet?: boolean }
  | { t: 'init'; role: 'tel'; pin: string; local: boolean; moi: JoueurIntegre }
  | { t: 'joueurs'; joueurs: JoueurIntegre[] }
  | { t: 'son'; coupe: boolean };

/** Les sites qui ont le droit de piloter BlindBuzz dans un cadre */
export function origineAcceptee(o: string, dev: boolean): boolean {
  if (o === 'https://gab1point0.github.io') return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return true;
  return dev && /^http:\/\/\d{1,3}(\.\d{1,3}){3}:\d+$/.test(o); // téléphones du Wi-Fi pendant le développement
}

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const textes = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
const nombre = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(200, Math.round(x))) : 10);
const NIVEAUX: Difficulty[] = [1, 2, 3];
const niveaux = (x: unknown) => NIVEAUX.filter((n) => Array.isArray(x) && x.includes(n));

/** Une diapo peut venir d'un fichier importé ou d'une ancienne version : on ne garde que ce qui a la bonne forme */
export function lireConfig(x: unknown): ConfigIntegree | null {
  if (!objet(x)) return null;
  const nom = typeof x.nom === 'string' && x.nom ? x.nom.slice(0, 80) : 'Tout mélangé';
  if (x.jeu === 'blind' || x.jeu === 'time') {
    const f = objet(x.filtres) ? (x.filtres as Partial<Filters>) : undefined;
    const pistes = textes(x.pistes);
    if (!f && !pistes.length) return null;
    return {
      jeu: x.jeu, nom, nombre: nombre(x.nombre), pistes: pistes.length ? pistes : undefined,
      filtres: f && { ...f, categories: textes(f.categories) as Filters['categories'], difficulties: niveaux(f.difficulties), keywords: textes(f.keywords) },
      reglages: reglagesJeu(x.jeu, objet(x.reglages) ? x.reglages : {}),
    };
  }
  if (x.jeu === 'quizz') {
    const n = niveaux(x.niveaux);
    return { jeu: 'quizz', nom, nombre: nombre(x.nombre), themes: textes(x.themes), niveaux: n.length ? n : NIVEAUX, reglages: reglagesJeu('quizz', objet(x.reglages) ? x.reglages : {}) };
  }
  if (x.jeu === 'apero') return typeof x.mini === 'string' ? { jeu: 'apero', mini: x.mini, r: { ...REGLAGES_DEFAUT, ...(objet(x.r) ? x.r : {}) } } : null;
  if (JEUX_TEL.includes(x.jeu as JeuTel)) return { jeu: x.jeu as JeuTel, o: objet(x.o) ? x.o : {} };
  return null;
}

/** Réglages d'une partie jouée dans une diapo : ni gage ni changement de jeu, le quiz reprend la main à la fin */
export function reglagesJeu(jeu: 'blind' | 'time' | 'quizz', r: Partial<GameSettings>): GameSettings {
  if (jeu === 'quizz') return { ...REGLAGES_QUIZZ, ...r, target: 'culture', mode: 'buzzer', gages: false };
  if (jeu === 'time') return { ...DEFAULT_SETTINGS, ...r, target: 'annee', mode: 'ecrit', gages: false };
  return { ...DEFAULT_SETTINGS, ...r, target: 'titre', gages: false };
}

/** Classement d'une partie de BlindBuzz, TimeBuzz ou QuizzBuzz. En équipes, chacun a la place et le total de son équipe. */
export function lignesDePartie(pub: { players: { pid: string; score: number; rank: number; team?: number }[]; teams: number; tournoi?: unknown }): LigneIntegree[] {
  if (pub.teams) {
    const t = teamTotals(pub.players, pub.teams).filter((e) => e.members > 0);
    return pub.players.map((p) => { const e = t.find((q) => q.team === (p.team ?? 0)); return { pid: p.pid, rang: e ? 1 + t.filter((q) => q.score > e.score).length : pub.players.length, score: e?.score ?? 0 }; });
  }
  return pub.players.map((p) => (pub.tournoi ? { pid: p.pid, rang: p.rank } : { pid: p.pid, rang: p.rank, score: p.score }));
}

/** Classement d'un jeu de src/jeux. MimeBuzz se joue en équipes : ses lignes sont des équipes, chacun prend le total de la sienne. */
export function lignesDeJeu(joueurs: { id: string; name: string }[], r: { lignes: { cle: string; score: number }[]; soiree: { name: string; score: number }[] }): LigneIntegree[] {
  const s = Object.fromEntries(joueurs.map((j) => [j.id, r.lignes.find((l) => l.cle === j.id)?.score ?? r.soiree.find((x) => x.name === j.name)?.score ?? 0]));
  const p = places(s), equipes = !joueurs.some((j) => r.lignes.some((l) => l.cle === j.id));
  // en équipes : la 2e équipe est 2e, même si la première compte trois personnes
  const rang = (id: string) => (equipes ? 1 + new Set(Object.values(s).filter((x) => x > s[id])).size : p[id]);
  return joueurs.map((j) => ({ pid: j.id, rang: rang(j.id), score: s[j.id] }));
}
