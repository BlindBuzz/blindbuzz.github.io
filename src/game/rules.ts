import type { SpecialKind } from '../net/protocol';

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
  const kinds: SpecialKind[] = ['double', 'rapide', 'flash'];
  if (o.hasArtist) kinds.push('bonus');
  return kinds[Math.min(kinds.length - 1, Math.floor(rng() * kinds.length))];
}

/** Réponses acceptées pour l'artiste (« A & B », « A, B », « A feat. B » : chacun compte) */
export function artistParts(artist: string): string[] {
  const parts = artist.split(/\s*(?:,|&|\/|\bfeat\.?|\bft\.?|\bet\b)\s*/i).map((s) => s.trim()).filter(Boolean);
  return [artist, ...parts];
}
