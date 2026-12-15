import type { PubHint, SpecialKind } from '../net/protocol';
import type { Category, Filters, Track } from '../types';

// Règles pures du jeu (sans état, faciles à tester) : manches spéciales, multiplicateurs, équipes.

// ---------- équipes ----------
export const TEAMS = [
  { name: 'Rouge', emoji: '🔴', color: '#ff4d5e' },
  { name: 'Bleu', emoji: '🔵', color: '#4dabf7' },
  { name: 'Vert', emoji: '🟢', color: '#2fd27a' },
  { name: 'Jaune', emoji: '🟡', color: '#ffd43b' },
];

/** Équipe la moins remplie (la première en cas d'égalité) */
export function leastFilledTeam(counts: number[]): number {
  let best = 0;
  counts.forEach((c, i) => { if (c < counts[best]) best = i; });
  return best;
}

/** Répartition équilibrée au hasard : les tailles d'équipes diffèrent d'un joueur au plus */
export function balanceTeams(pids: string[], teams: number, rng: () => number = Math.random): Record<string, number> {
  const a = [...pids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  const start = Math.floor(rng() * teams); // l'équipe qui a le joueur en trop change d'une fois sur l'autre
  const out: Record<string, number> = {};
  a.forEach((pid, i) => { out[pid] = (start + i) % teams; });
  return out;
}

export interface TeamTotal { team: number; score: number; members: number; rank: number }

/** Score d'équipe = somme des scores des membres ; classées de la meilleure à la dernière */
export function teamTotals(players: { team?: number; score: number }[], teams: number): TeamTotal[] {
  const t = Array.from({ length: teams }, (_, team) => ({ team, score: 0, members: 0, rank: 0 }));
  for (const p of players) {
    if (p.team !== undefined && t[p.team]) { t[p.team].score += p.score; t[p.team].members++; }
  }
  t.sort((a, b) => b.score - a.score || a.team - b.team);
  t.forEach((x) => { x.rank = 1 + t.filter((y) => y.score > x.score).length; });
  return t;
}

// ---------- manches spéciales ----------
export const SPECIALS: Record<SpecialKind, { icon: string; label: string; short: string }> = {
  double: { icon: '⚡', label: 'Points doublés', short: 'Tous les points ×2' },
  rapide: { icon: '🐿️', label: 'Musique accélérée', short: 'Elle joue plus vite… et plus aigu !' },
  flash: { icon: '📸', label: 'Extrait éclair', short: '4 secondes de musique seulement · points ×2' },
  bonus: { icon: '🎤', label: 'Bonus artiste', short: "Trouve aussi l'artiste ou l'année pour un bonus" },
  final: { icon: '🔥', label: 'Finale : points ×3', short: 'Dernière musique, tout compte triple !' },
};

export const SPECIAL_CHANCE = 0.25;
export const FLASH_MS = 4000;
export const RAPIDE_RATE = 1.35;

/** Multiplicateur de points (gagnés ET perdus) */
export function specialMult(sp?: SpecialKind): number {
  switch (sp) {
    case 'double': case 'flash': return 2;
    case 'final': return 3;
    default: return 1;
  }
}
export const scaled = (pts: number, sp?: SpecialKind) => pts * specialMult(sp);

/** Points du bonus artiste : +50 % des points max (arrondi), multiplié comme le reste */
export function bonusPoints(maxPts: number, sp?: SpecialKind): number {
  return scaled(Math.max(1, Math.round(maxPts * 0.5)), sp);
}

export interface PickOpts {
  /** numéro de la musique (0 = première) */
  idx: number;
  /** nombre de musiques (0 = partie infinie) */
  total: number;
  /** la musique d'avant avait une manche spéciale */
  prevSpecial: boolean;
  /** la piste a un artiste (bonus artiste possible) */
  hasArtist: boolean;
  specials: boolean;
  finalTriple: boolean;
  /** TimeBuzz : seulement « points doublés » (et la finale), jamais rapide / éclair / bonus */
  yearGame?: boolean;
  rng?: () => number;
}

/** Tire la manche spéciale d'une musique (ou aucune) */
export function pickSpecial(o: PickOpts): SpecialKind | undefined {
  const rng = o.rng ?? Math.random;
  const isLast = o.total > 0 && o.idx === o.total - 1;
  if (isLast && o.finalTriple) return 'final';
  if (!o.specials || isLast) return undefined;
  if (o.idx < 2 || o.prevSpecial) return undefined;
  if (rng() >= SPECIAL_CHANCE) return undefined;
  const kinds: SpecialKind[] = o.yearGame ? ['double'] : ['double', 'rapide', 'flash'];
  if (o.hasArtist && !o.yearGame) kinds.push('bonus');
  return kinds[Math.min(kinds.length - 1, Math.floor(rng() * kinds.length))];
}

/**
 * TimeBuzz : l'année tapée, sinon rien. 1 à 4 chiffres (espaces autour tolérés) ; négative (avant J.-C.) avec « - » devant
 * ou « av », « av. J.-C. », « avant JC » derrière ; « 0 » refusé.
 */
export function parseYear(text: string): number | undefined {
  const m = text.trim().toLowerCase().match(/^(-)?\s*(\d{1,4})\s*(av\.?(?:\s*j\.?\s*-?\s*c\.?)?|avant\s*j\.?\s*-?\s*c\.?)?$/);
  if (!m) return undefined;
  const n = Number(m[2]);
  if (n === 0) return undefined;
  return m[1] || m[3] ? -n : n;
}

/** Une année à montrer : « 1889 », ou « 2560 av. J.-C. » si elle est négative */
export function fmtYear(y: number): string {
  return y < 0 ? `${-y} av. J.-C.` : String(y);
}

/**
 * Objets & monuments : plus la chose est ancienne, plus la fenêtre d'indulgence s'élargit
 * (facteur = âge / 40 ans, au moins 1 : la Tour Eiffel ≈ ×3,4, la pyramide de Khéops ≈ ×115).
 */
export function ageFactor(year: number, nowYear: number = new Date().getFullYear()): number {
  return Math.max(1, (nowYear - year) / 40);
}

/** TimeBuzz : fenêtre d'indulgence (en années) selon la difficulté de la musique : plus c'est difficile, plus on pardonne */
export const YEAR_WINDOW: Record<1 | 2 | 3, number> = { 1: 6, 2: 9, 3: 12 };

/**
 * TimeBuzz : points d'une réponse. Année exacte = `max` ; au-delà de la fenêtre = 0 ; entre les deux, dégressif.
 * `windowScale` élargit la fenêtre (objets anciens, voir `ageFactor`).
 * (Le multiplicateur de la manche spéciale s'applique ensuite avec `scaled`.)
 */
export function yearPoints(guess: number, year: number, difficulty: 1 | 2 | 3, max: number, windowScale = 1): number {
  const w = (YEAR_WINDOW[difficulty] ?? YEAR_WINDOW[2]) * windowScale;
  const gap = Math.abs(guess - year);
  if (gap === 0) return max;
  if (gap >= w) return 0;
  return Math.round(max * (1 - gap / w));
}

/** Réponses acceptées pour l'artiste (« A & B », « A, B », « A feat. B » : chacun compte) */
export function artistParts(artist: string): string[] {
  const parts = artist.split(/\s*(?:,|&|\/|\bfeat\.?|\bft\.?|\bet\b)\s*/i).map((s) => s.trim()).filter(Boolean);
  return [artist, ...parts];
}

// ---------- « Rejouer » : nouvelle liste ----------

/**
 * Tire `count` identifiants en évitant `exclude` (ce qui vient d'être joué).
 * Si l'exclusion en laisse trop peu, on complète avec un tirage sans exclusion (les nouveaux passent en premier).
 */
export function drawIds(pick: (exclude: Set<string>) => string[], count: number, exclude: Set<string>): string[] {
  const fresh = pick(exclude);
  if (fresh.length >= count) return fresh;
  // on exclut ce qui est déjà tiré (et donc ses œuvres) : pas deux fois la même œuvre dans la partie
  const rest = pick(new Set(fresh));
  return [...fresh, ...rest.slice(0, count - fresh.length)];
}

export interface ReplayOpts {
  /** liste de la partie qui vient de finir */
  trackIds: string[];
  infinite: boolean;
  gen?: { filters: Filters; count: number };
  /** extraits réellement joués (à ne pas retirer d'office) */
  played: string[];
  /** tirage selon des critères, sans les `exclude` */
  pick: (filters: Filters, count: number, exclude: Set<string>) => string[];
  shuffle: <T>(a: T[]) => T[];
}

/**
 * Liste de la partie suivante quand on rejoue :
 * partie infinie = vide (le moteur la remplit), partie tirée au sort = nouveau tirage, blind test fait à la main = même liste mélangée.
 */
export function replayIds(o: ReplayOpts): string[] {
  if (o.infinite) return [];
  if (!o.gen) return o.shuffle(o.trackIds);
  const { filters, count } = o.gen;
  return drawIds((ex) => o.pick(filters, count, ex), count, new Set(o.played));
}

// ---------- étiquette « ce qu'on cherche » ----------

/** Catégories où l'extrait est, par défaut, la musique de l'œuvre (et où il peut aussi y avoir des répliques) */
export const MUSIC_OF_WORK: Category[] = ['film', 'serie', 'dessin-anime', 'anime'];

export interface GameMix {
  /** la partie mélange plusieurs catégories */
  multiCat: boolean;
  /** la partie contient au moins une réplique */
  hasReplique: boolean;
}

/**
 * Ce que contient la partie. Avec `filters` (partie infinie), le mélange se déduit des critères :
 * aucune catégorie ou plusieurs = mélange ; `tracks` = les extraits possibles.
 */
export function gameMix(tracks: Pick<Track, 'category' | 'kind'>[], filters?: Filters): GameMix {
  const multiCat = filters ? filters.categories.length !== 1 : new Set(tracks.map((t) => t.category)).size > 1;
  return { multiCat, hasReplique: tracks.some((t) => t.kind === 'replique') };
}

/** Étiquette d'une musique, ou rien s'il n'y a rien à dire */
export function trackHint(t: Pick<Track, 'category' | 'kind'> | undefined, mix: GameMix): PubHint | undefined {
  if (!t) return undefined;
  const replique = t.kind === 'replique';
  const showKind = replique || (MUSIC_OF_WORK.includes(t.category) && (mix.hasReplique || mix.multiCat));
  if (!mix.multiCat && !showKind) return undefined;
  return { category: t.category, kind: replique ? 'replique' : undefined, showCat: mix.multiCat, showKind };
}

/** Morceaux de l'étiquette dans l'ordre d'affichage : catégorie, puis réplique ou musique */
export function hintParts(h: PubHint): { cat?: Category; kind?: 'replique' | 'musique' }[] {
  const out: { cat?: Category; kind?: 'replique' | 'musique' }[] = [];
  if (h.showCat) out.push({ cat: h.category });
  if (h.showKind) out.push({ kind: h.kind === 'replique' ? 'replique' : 'musique' });
  return out;
}

// ---------- vote « Encore ! » ----------

/** Un clic vote, un second clic annule */
export function toggleVote(votes: string[], pid: string): string[] {
  return votes.includes(pid) ? votes.filter((v) => v !== pid) : [...votes, pid];
}

/** Majorité stricte (plus de la moitié) des joueurs connectés ; seuls les votes des joueurs connectés comptent */
export function encoreState(votes: string[], onlinePids: string[]): { count: number; need: number; reached: boolean } {
  const online = new Set(onlinePids);
  const count = new Set(votes.filter((v) => online.has(v))).size;
  const need = Math.floor(online.size / 2) + 1;
  return { count, need, reached: online.size > 0 && count >= need };
}
