import type { Difficulty } from './types';

/**
 * Difficulté qui apprend des vraies parties (demande de Gabin, 14/12/2026).
 * - La difficulté de BASE vient de la banque (popularité réelle Deezer / Wikipédia + avis de l'IA, voir tools/popularity.py).
 * - Chaque partie jouée note un « taux de réussite » pour la musique : en réponse écrite = part des joueurs qui l'ont trouvée,
 *   au buzzer = 1 si quelqu'un l'a trouvée, 0 sinon.
 * - On part de la base comme si elle valait 3 parties « moyennes » (facile ≈ 75 % de réussite, moyen ≈ 45 %, difficile ≈ 15 %),
 *   puis chaque vraie partie compte : au bout de quelques parties, ce sont les joueurs qui décident.
 */

/** [nombre de parties, somme des taux de réussite] */
export type Stat = [number, number];
export type Stats = Record<string, Stat>;

const PRIOR: Record<Difficulty, number> = { 1: 0.75, 2: 0.45, 3: 0.15 };
const PRIOR_WEIGHT = 3;
/** une seule partie ne change rien (un joueur distrait, une mauvaise soirée) */
const MIN_PLAYS = 2;

export function successRate(base: Difficulty, s?: Stat): number {
  const n = s && s[0] >= MIN_PLAYS ? s[0] : 0;
  const sum = n ? s![1] : 0;
  return (PRIOR_WEIGHT * (PRIOR[base] ?? PRIOR[2]) + sum) / (PRIOR_WEIGHT + n);
}

export function playedDifficulty(base: Difficulty, s?: Stat): Difficulty {
  const r = successRate(base, s);
  return r >= 0.6 ? 1 : r >= 0.3 ? 2 : 3;
}

/** Taux de réussite d'une musique dans une partie. null = ne compte pas (aucun joueur, passée trop vite). */
export function roundRate(o: { mode: 'buzzer' | 'ecrit'; players: number; found: number; listenedMs: number; flash: boolean; skipped?: boolean }): number | null {
  if (o.players < 1) return null;
  // « Passer » sans réponse : souvent un son qui ne charge pas ou un extrait raté, pas une musique difficile
  if (!o.found && o.skipped) return null;
  // musique passée avant 8 s d'écoute sans que personne trouve (ou extrait éclair) : ça ne dit rien de sa difficulté
  if (!o.found && (o.listenedMs < 8000 || o.flash)) return null;
  if (o.mode === 'buzzer') return o.found ? 1 : 0;
  return Math.min(1, o.found / o.players);
}

export function validStats(d: unknown): Stats {
  const out: Stats = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const [k, v] of Object.entries(d)) {
    if (!/^[a-z0-9-]{1,120}$/.test(k) || !Array.isArray(v) || v.length !== 2) continue;
    const [n, s] = v;
    if (typeof n === 'number' && typeof s === 'number' && n >= 0 && s >= 0 && s <= n) out[k] = [n, s];
  }
  return out;
}

// ---- résultats gardés dans ce navigateur (copie de ceux du cloud quand il y a un code Buzzik) ----
const KEY = 'buzzik.stats';
export function localStats(): Stats {
  try { return validStats(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {}; }
}
export function saveStats(s: Stats) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* plein */ }
}
/** ajoute le résultat d'une partie dans ce navigateur */
export function addLocalResult(id: string, rate: number) {
  const s = localStats();
  const [n, sum] = Object.hasOwn(s, id) ? s[id] : [0, 0];
  s[id] = [n + 1, sum + rate];
  saveStats(s);
}
