// ApéroBuzz : outils communs à tous les mini-jeux (tirages, noms, texte des gorgées, réglages). Aucun affichage ici.
import type { Mood } from './contenu';

export type Rng = () => number;

export interface Joueur { id: string; name: string; emoji: string }

/** « gorgees » = jeu à boire ; « points » = version sans alcool (des pénalités à la place) */
export type Unite = 'gorgees' | 'points';
/** 1 = tranquille, 2 = normal, 3 = costaud */
export type Force = 1 | 2 | 3;

export interface Reglages { unite: Unite; force: Force; moods: Mood[] }
export const REGLAGES_DEFAUT: Reglages = { unite: 'gorgees', force: 1, moods: ['apero', 'corse'] };

export const MOODS: { id: Mood; nom: string; emoji: string; aide: string }[] = [
  { id: 'apero', nom: 'Apéro', emoji: '🥜', aide: 'Pour briser la glace, même entre inconnus' },
  { id: 'corse', nom: 'Corsé', emoji: '🌶️', aide: 'Dossiers et petites hontes' },
  { id: 'coquin', nom: 'Coquin', emoji: '😏', aide: 'Drague et questions osées' },
];

/** Jamais plus de 6 d'un coup, quel que soit le réglage */
export const MAX_GORGEES = 6;
export function doser(n: number, force: Force): number {
  const v = force === 1 ? Math.ceil(n / 2) : force === 3 ? Math.round(n * 1.5) : n;
  return Math.max(1, Math.min(MAX_GORGEES, v));
}

const VERBES: Record<string, string> = { boit: 'prend', boivent: 'prennent', bois: 'prends', buvez: 'prenez', boire: 'prendre', buvant: 'prenant' };
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const nomUnite = (n: number, u: Unite) => `${u === 'gorgees' ? 'gorgée' : 'pénalité'}${n > 1 ? 's' : ''}`;

/** Typographie : jamais un « ? » ou un « : » tout seul en début de ligne (espace insécable) */
export const typo = (s: string) => s.replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
/** La même chose sur toutes les questions d'un coup */
export function typoPartout<T>(x: T): T {
  if (typeof x === 'string') return typo(x) as T;
  if (Array.isArray(x)) return x.map(typoPartout) as T;
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typoPartout(v)])) as T;
  return x;
}

export type Jeton = { type: 'texte' | 'nom' | 'gorgees'; texte: string };

/**
 * Découpe un texte de carte :
 *  {A} {B} {C}  -> prénoms ;
 *  [2]          -> « 2 gorgées » ;  [boit 2] -> « boit 2 gorgées » (sans alcool : « prend 2 pénalités ») ;
 *  [distribue 3] -> « distribue 3 gorgées ». Le nombre suit le réglage de force.
 */
export function jetons(t: string, noms: string[], r: Pick<Reglages, 'unite' | 'force'>): Jeton[] {
  t = typo(t);
  const out: Jeton[] = [];
  const re = /\{([A-C])\}|\[(?:([^\s\]]+) )?(\d+)\]/g;
  let i = 0;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    if (m.index > i) out.push({ type: 'texte', texte: t.slice(i, m.index) });
    if (m[1]) out.push({ type: 'nom', texte: noms[m[1].charCodeAt(0) - 65] ?? 'quelqu\'un' });
    else {
      const n = doser(Number(m[3]), r.force);
      let v = m[2] ?? '';
      if (v && r.unite === 'points') {
        const alt = VERBES[v.toLowerCase()];
        if (alt) v = v[0] === v[0].toUpperCase() ? majuscule(alt) : alt;
      }
      out.push({ type: 'gorgees', texte: `${v ? `${v} ` : ''}${n} ${nomUnite(n, r.unite)}` });
    }
    i = m.index + m[0].length;
  }
  if (i < t.length) out.push({ type: 'texte', texte: t.slice(i) });
  return out;
}
export const enTexte = (t: string, noms: string[], r: Pick<Reglages, 'unite' | 'force'>) => jetons(t, noms, r).map((j) => j.texte).join('');

/** Combien de joueurs différents la carte nomme ({A}, {B}, {C}) */
export const nbNoms = (t: string) => (t.includes('{C}') ? 3 : t.includes('{B}') ? 2 : t.includes('{A}') ? 1 : 0);

export const hasard = <T,>(l: readonly T[], rng: Rng = Math.random): T => l[Math.min(l.length - 1, Math.floor(rng() * l.length))];
export function melange<T>(l: readonly T[], rng: Rng = Math.random): T[] {
  const r = [...l];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Toutes les entrées des ambiances choisies */
export const parMood = <T,>(l: Record<Mood, T[]>, moods: Mood[]): T[] => moods.flatMap((m) => l[m]);

// ---------- Tirage sans répétition, retenu d'une soirée à l'autre ----------
/** Empreinte courte d'une carte : elle survit à l'ajout de nouvelles cartes dans la liste */
export function empreinte(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Choisit une carte pas encore vue ; quand tout est vu, on oublie et on recommence (sans répéter la dernière). `vus` est modifié. */
export function choisir<T>(pool: readonly T[], vus: Set<string>, cle: (x: T) => string, rng: Rng = Math.random): T | undefined {
  if (!pool.length) return undefined;
  let libres = pool.filter((x) => !vus.has(empreinte(cle(x))));
  if (!libres.length) {
    const derniere = [...vus].pop();
    pool.forEach((x) => vus.delete(empreinte(cle(x))));
    libres = pool.length > 1 ? pool.filter((x) => empreinte(cle(x)) !== derniere) : [...pool];
  }
  const x = hasard(libres, rng);
  const e = empreinte(cle(x));
  vus.delete(e);
  vus.add(e);
  return x;
}

/** Donne la parole à tout le monde : les joueurs les moins nommés passent d'abord. `compte` est modifié. */
export function nommer(joueurs: Joueur[], n: number, compte: Map<string, number>, rng: Rng = Math.random): Joueur[] {
  const ordre = melange(joueurs, rng).sort((a, b) => (compte.get(a.id) ?? 0) - (compte.get(b.id) ?? 0));
  const pris = ordre.slice(0, n);
  pris.forEach((j) => compte.set(j.id, (compte.get(j.id) ?? 0) + 1));
  return pris;
}

/** « de Tom », « d'Alice » */
export const de = (nom: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(nom) ? `d'${nom}` : `de ${nom}`);
