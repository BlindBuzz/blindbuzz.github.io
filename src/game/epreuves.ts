import type { Epreuve } from '../types';

// QuizzBuzz : règles pures des trois épreuves (sans état, faciles à tester).

export const EPREUVES: Record<Epreuve, { nom: string; emoji: string; regle: string; detail: string }> = {
  buzz: { nom: 'Buzz', emoji: '🔴', regle: 'Le premier qui buzze répond à voix haute.', detail: 'Facile : 1 point, moyen : 2, difficile : 3. Mauvaise réponse : bloqué pour la question.' },
  suite: { nom: '4 à la suite', emoji: '🔗', regle: 'Chacun son tour : choisis un thème, puis enchaîne 4 bonnes réponses.', detail: "Les questions montent du niveau 1 au niveau 4. Une erreur et on repart du niveau 1. La meilleure série compte : 1, 3, 6 ou 10 points." },
  duel: { nom: 'Face à face', emoji: '⚔️', regle: "La question se dévoile peu à peu, avec des indices de plus en plus simples.", detail: 'Buzze tôt pour 4 points, puis 3, 2 et 1 seulement au dernier indice.' },
};
export const TOUTES: Epreuve[] = ['buzz', 'suite', 'duel'];

/** Épreuves de la partie, dans l'ordre. Une partie sans fin n'a que le buzz. */
export function planEpreuves(choix: Epreuve[] | undefined, sansFin: boolean): Epreuve[] {
  if (sansFin) return ['buzz'];
  const l = TOUTES.filter((e) => (choix ?? TOUTES).includes(e));
  return l.length ? l : ['buzz'];
}

// ---------- 4 à la suite ----------
export const BUT_SUITE = 4;
/** 1, 3, 6 ou 10 points : la somme des niveaux réussis d'affilée */
export const pointsSuite = (serie: number): number => [0, 1, 3, 6, 10][Math.max(0, Math.min(BUT_SUITE, serie))];
export const niveauSuite = (serie: number): 1 | 2 | 3 | 4 => Math.min(BUT_SUITE, serie + 1) as 1 | 2 | 3 | 4;

/** Prochaine question : du bon niveau si possible, sinon du niveau restant le plus proche ; `eviter` = réponses déjà entendues dans la partie */
export function choisirQuestion<T extends { id: string; niveau: number; cle: string }>(questions: T[], posees: string[], niveau: number, eviter: Set<string>, rng: () => number = Math.random): T | undefined {
  const reste = questions.filter((q) => !posees.includes(q.id));
  if (!reste.length) return undefined;
  const ecart = Math.min(...reste.map((q) => Math.abs(q.niveau - niveau)));
  const bons = reste.filter((q) => Math.abs(q.niveau - niveau) === ecart);
  const neufs = bons.filter((q) => !eviter.has(q.cle));
  const l = neufs.length ? neufs : bons;
  return l[Math.floor(rng() * l.length)];
}

/** À qui le tour : le plus petit score parmi ceux qui n'ont pas joué (égalité : l'ordre d'arrivée) */
export function prochainJoueur<T extends { pid: string; score: number; joinedAt: number }>(joueurs: T[], faits: string[]): T | undefined {
  return joueurs.filter((p) => !faits.includes(p.pid)).sort((a, b) => a.score - b.score || a.joinedAt - b.joinedAt)[0];
}

/** Qui vérifie les réponses : quelqu'un d'autre, d'une autre équipe si possible, à tour de rôle. Seul en jeu : la personne elle-même. */
export function choisirArbitre(joueurs: { pid: string; team?: number }[], joueur: string, deja: Record<string, number>): string | undefined {
  const moi = joueurs.find((p) => p.pid === joueur);
  const autres = joueurs.filter((p) => p.pid !== joueur);
  if (!autres.length) return moi?.pid;
  const rang = (p: { pid: string; team?: number }) => (deja[p.pid] ?? 0) + (moi?.team !== undefined && p.team === moi.team ? 100 : 0);
  return [...autres].sort((a, b) => rang(a) - rang(b))[0].pid;
}

// ---------- face à face : la question se lit peu à peu ----------
/** Vitesse d'une personne qui lit à voix haute, posément */
const MS_PAR_LETTRE = 62;
const ENTRE_INDICES = 1100;
/** Temps pour réfléchir quand tout a été lu */
export const APRES_LECTURE = 7000;

export interface Mot { t: number; mot: string; indice: number }

/** Moment (ms depuis le début) où chaque mot apparaît */
export function minutage(indices: string[]): Mot[] {
  const out: Mot[] = [];
  let t = 0;
  indices.forEach((texte, indice) => {
    if (indice) t += ENTRE_INDICES;
    for (const mot of texte.split(/ +/).filter(Boolean)) {
      out.push({ t, mot, indice });
      t += 70 + mot.length * MS_PAR_LETTRE + (/[.!?…]»?$/.test(mot) ? 350 : /[,;:]$/.test(mot) ? 230 : 0);
    }
  });
  return out;
}
/** Début de chaque indice (ms) */
export const debuts = (indices: string[]): number[] => { const m = minutage(indices); return indices.map((_, i) => m.find((x) => x.indice === i)?.t ?? 0); };
export function dureeLecture(indices: string[]): number {
  const m = minutage(indices);
  const fin = m[m.length - 1];
  return fin ? fin.t + 70 + fin.mot.length * MS_PAR_LETTRE : 0;
}
/** Indice en cours de lecture (0 = le premier) */
export function indiceA(indices: string[], ms: number): number {
  const d = debuts(indices);
  let i = 0;
  while (i + 1 < d.length && ms >= d[i + 1]) i++;
  return i;
}
/** Plus on attend, moins on gagne : 4 points au premier indice, 1 au dernier */
export const pointsDuel = (indice: number, total = 4): number => Math.max(1, total - indice);

/** Les deux meilleurs scores (les ex æquo de la 2e place jouent aussi), ou tout le monde à moins de 3 */
export function duellistes(joueurs: { pid: string; score: number }[]): string[] {
  if (joueurs.length < 3) return joueurs.map((p) => p.pid);
  const deuxieme = [...joueurs].sort((a, b) => b.score - a.score)[1].score;
  return joueurs.filter((p) => p.score >= deuxieme).map((p) => p.pid);
}

// ---------- tournoi : les derniers sortent à la fin de chaque épreuve ----------
/** Au plus 6 personnes au « 4 à la suite » (chacun son tour : au-delà, l'attente est trop longue) */
const MAX_SUITE = 6;
/** Questions de barrage avant de départager autrement */
export const MAX_BARRAGE = 5;

/** Combien de personnes continuent après l'épreuve `k` (0, 1, 2) quand `n` la jouent. Toujours deux finalistes ; à 3, personne ne sort après le buzz. */
export function placesTournoi(k: number, n: number): number {
  if (k >= 2) return Math.min(1, n);
  if (k === 1) return Math.min(2, n);
  return n <= 3 ? n : Math.min(MAX_SUITE, n - Math.floor((n - 2) / 2));
}

/** Points à atteindre au buzz pour être qualifié d'office (réglage `capTournoi`) */
export const CAP_TOURNOI = 9;
export const CAPS = [0, 6, 9, 12, 15, 20];

/** Qui continue à coup sûr, et qui doit jouer un barrage (égalité à la limite) pour les `places` restantes */
export function classerTournoi(joueurs: { pid: string; score: number }[], places: number): { surs: string[]; barrage: string[]; places: number } {
  const l = [...joueurs].sort((a, b) => b.score - a.score);
  if (l.length <= places) return { surs: l.map((p) => p.pid), barrage: [], places: 0 };
  const limite = l[places - 1].score;
  if (l[places].score < limite) return { surs: l.slice(0, places).map((p) => p.pid), barrage: [], places: 0 };
  const surs = l.filter((p) => p.score > limite).map((p) => p.pid);
  return { surs, barrage: l.filter((p) => p.score === limite).map((p) => p.pid), places: places - surs.length };
}

/** Barrage sans vainqueur : le plus de bonnes réponses dans la partie, puis le moins d'erreurs, puis la rapidité */
export function departager(pids: string[], manches: { found: { pid: string; ms?: number }[]; missed?: string[] }[]): string[] {
  const bilan = (pid: string) => {
    const f = manches.flatMap((m) => m.found.filter((x) => x.pid === pid));
    return { bon: f.length, faux: manches.filter((m) => m.missed?.includes(pid)).length, ms: f.length ? f.reduce((t, x) => t + (x.ms ?? 0), 0) / f.length : 0 };
  };
  return pids.map((pid) => ({ pid, b: bilan(pid) })).sort((x, y) => y.b.bon - x.b.bon || x.b.faux - y.b.faux || x.b.ms - y.b.ms).map((x) => x.pid);
}
