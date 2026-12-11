import { normalize } from './bank';

// Classement de la soirée : chaque partie terminée rapporte des points de soirée selon la place.
// Les joueurs sont reconnus par leur pseudo. Une soirée sans partie depuis 12 h recommence à zéro.

const KEY = 'buzzik.soiree';
export const SOIREE_GAP_MS = 12 * 3600_000;

export interface SoireePlayer { key: string; name: string; points: number; games: number; wins: number }
export interface Soiree { startedAt: number; lastAt: number; games: number; players: SoireePlayer[] }

/** Points de soirée : 1er 10, 2e 7, 3e 5, 4e 3, ensuite 1 */
export const placePoints = (place: number) => [10, 7, 5, 3][place - 1] ?? 1;

const keyOf = (name: string) => normalize(name) || name.trim().toLowerCase();

export const emptySoiree = (now = Date.now()): Soiree => ({ startedAt: now, lastAt: now, games: 0, players: [] });

/** La soirée est-elle terminée (rien depuis 12 h) ? */
export const isStale = (s: Soiree, now: number) => now - s.lastAt > SOIREE_GAP_MS;

/** Ajoute une partie (pure : renvoie une nouvelle soirée). Égalité = même place. */
export function addToSoiree(prev: Soiree | null, players: { name: string; score: number }[], now = Date.now()): Soiree {
  const base = prev && !isStale(prev, now) ? prev : emptySoiree(now);
  const list = base.players.map((p) => ({ ...p }));
  for (const p of players) {
    const place = 1 + players.filter((q) => q.score > p.score).length;
    const key = keyOf(p.name);
    let e = list.find((x) => x.key === key);
    if (!e) { e = { key, name: p.name, points: 0, games: 0, wins: 0 }; list.push(e); }
    e.name = p.name;
    e.points += placePoints(place);
    e.games++;
    if (place === 1) e.wins++;
  }
  list.sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  return { startedAt: base.startedAt, lastAt: now, games: base.games + 1, players: list };
}

function read(): Soiree | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null') as Soiree | null;
    return d && Array.isArray(d.players) ? d : null;
  } catch { return null; }
}

/** La soirée en cours (vide si aucune partie ou si la dernière date de plus de 12 h) */
export function getSoiree(now = Date.now()): Soiree {
  const s = read();
  return s && !isStale(s, now) ? s : emptySoiree(now);
}

/** À appeler une fois à la fin de chaque partie */
export function addGame(players: { name: string; score: number }[], now = Date.now()): Soiree {
  const next = addToSoiree(read(), players, now);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* plein */ }
  return next;
}

export function resetSoiree() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
