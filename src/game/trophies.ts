import { CATEGORIES } from '../bank';
import type { Category } from '../types';

// Trophées de fin de partie : fonction pure, calculée à partir de l'historique des manches.

export interface RoundRecord {
  category: Category;
  /** QuizzBuzz : le thème de la question */
  theme?: string;
  /** qui a trouvé, en combien de ms depuis le début de l'écoute, et pour combien de points */
  found: { pid: string; ms: number; pts: number }[];
  /** joueurs qui ont raté leur buzz (mode buzzer) */
  missed: string[];
  /** mauvaises réponses écrites */
  wrongs: { pid: string; text: string; close: boolean }[];
}

export interface TrophyPlayer { pid: string; name: string; emoji: string }

export interface Trophy {
  id: 'eclair' | 'sniper' | 'roi' | 'buzz' | 'wtf' | 'touriste' | 'quatre';
  icon: string;
  title: string;
  pid: string;
  name: string;
  emoji: string;
  /** précision (« 3,2 s en moyenne », « « Pizza » ») */
  detail: string;
}

const sec = (ms: number) => `${(Math.round(ms / 100) / 10).toString().replace('.', ',')} s`;

/** Calcule 4 à 6 trophées (moins s'il manque de données) */
export function computeTrophies(rounds: RoundRecord[], players: TrophyPlayer[], rng: () => number = Math.random): Trophy[] {
  if (!rounds.length || !players.length) return [];
  const by = new Map(players.map((p) => [p.pid, p]));
  const mk = (id: Trophy['id'], icon: string, title: string, pid: string, detail: string): Trophy | null => {
    const p = by.get(pid);
    return p ? { id, icon, title, pid, name: p.name, emoji: p.emoji, detail } : null;
  };

  // statistiques par joueur
  const st = new Map(players.map((p) => [p.pid, { found: 0, ms: 0, miss: 0, buzzMiss: 0 }]));
  for (const r of rounds) {
    for (const f of r.found) { const s = st.get(f.pid); if (s) { s.found++; s.ms += f.ms; } }
    for (const pid of r.missed) { const s = st.get(pid); if (s) { s.miss++; s.buzzMiss++; } }
    const wrongPids = new Set(r.wrongs.map((w) => w.pid));
    for (const pid of wrongPids) {
      if (r.found.some((f) => f.pid === pid)) continue; // il a fini par trouver : pas un raté
      const s = st.get(pid); if (s) s.miss++;
    }
  }
  const out: (Trophy | null)[] = [];

  // 🚀 Éclair : le plus rapide en moyenne (au moins 2 trouvailles)
  const fast = players.map((p) => ({ p, s: st.get(p.pid)! })).filter((x) => x.s.found >= 2)
    .sort((a, b) => a.s.ms / a.s.found - b.s.ms / b.s.found)[0];
  if (fast) out.push(mk('eclair', '🚀', 'Éclair', fast.p.pid, `${sec(fast.s.ms / fast.s.found)} en moyenne`));

  // 🎯 Sniper : meilleur taux de réussite
  const snipe = players.map((p) => ({ p, s: st.get(p.pid)! })).filter((x) => x.s.found >= 2)
    .sort((a, b) => b.s.found / (b.s.found + b.s.miss) - a.s.found / (a.s.found + a.s.miss) || b.s.found - a.s.found)[0];
  if (snipe) out.push(mk('sniper', '🎯', 'Sniper', snipe.p.pid, `${Math.round((100 * snipe.s.found) / (snipe.s.found + snipe.s.miss))} % de réussite`));

  // 👑 Roi / Reine d'une catégorie (au moins 2 trouvailles dedans)
  const cat = new Map<string, { pid: string; category: Category; theme?: string; pts: number; n: number }>();
  for (const r of rounds) {
    for (const f of r.found) {
      const k = `${f.pid}|${r.theme ?? r.category}`;
      const c = cat.get(k) ?? { pid: f.pid, category: r.category, theme: r.theme, pts: 0, n: 0 };
      c.pts += f.pts; c.n++;
      cat.set(k, c);
    }
  }
  const king = [...cat.values()].filter((c) => c.n >= 2 && by.has(c.pid)).sort((a, b) => b.pts - a.pts || b.n - a.n)[0];
  if (king) {
    const plural = (CATEGORIES[king.category] ?? CATEGORIES.autre).plural;
    out.push(mk('roi', '👑', king.theme ? `Incollable : ${king.theme}` : `Roi / Reine des ${plural.charAt(0).toLowerCase()}${plural.slice(1)}`, king.pid, `${king.n} trouvées, ${king.pts} pts`));
  }

  // 🤦 Buzz de l'enfer : le plus de buzz ratés
  const buzz = players.map((p) => ({ p, s: st.get(p.pid)! })).filter((x) => x.s.buzzMiss > 0)
    .sort((a, b) => b.s.buzzMiss - a.s.buzzMiss)[0];
  if (buzz) out.push(mk('buzz', '🤦', 'Buzz de l\'enfer', buzz.p.pid, `${buzz.s.buzzMiss} buzz raté${buzz.s.buzzMiss > 1 ? 's' : ''}`));

  // 🤡 Réponse la plus WTF : une mauvaise réponse écrite au hasard, parmi celles qui n'étaient pas « presque »
  const wtf = rounds.flatMap((r) => r.wrongs).filter((w) => !w.close && by.has(w.pid) && w.text.trim());
  if (wtf.length) {
    const w = wtf[Math.min(wtf.length - 1, Math.floor(rng() * wtf.length))];
    out.push(mk('wtf', '🤡', 'Réponse la plus WTF', w.pid, `« ${w.text} »`));
  }

  // 😴 Touriste : le moins de trouvailles (au moins 3 joueurs)
  if (players.length >= 3) {
    const counts = players.map((p) => ({ p, n: st.get(p.pid)!.found }));
    const min = Math.min(...counts.map((c) => c.n));
    const max = Math.max(...counts.map((c) => c.n));
    if (min < max) {
      const worst = counts.filter((c) => c.n === min);
      const t = worst[Math.min(worst.length - 1, Math.floor(rng() * worst.length))];
      out.push(mk('touriste', '😴', 'Touriste', t.p.pid, min === 0 ? 'Aucune trouvée' : `${min} trouvée${min > 1 ? 's' : ''}`));
    }
  }
  return out.filter((t): t is Trophy => !!t);
}
