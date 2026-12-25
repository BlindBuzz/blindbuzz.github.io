// ApéroBuzz : règles des mini-jeux qui ont un vrai déroulé (La Tournée, Le Dernier Debout, L'Intrus, cartes, Derby). Testé dans logic.test.ts.
import { choisir, hasard, melange, nbNoms, nommer, parMood, type Joueur, type Rng } from './core';
import type { CarteTournee, Contenu, Epreuve, Mood, TypeCarte } from './contenu';

// ---------- La Tournée ----------
export interface CarteJouee { k: TypeCarte | 'fin'; t: string; noms: string[]; m: Mood; /** règle : numéro, pour l'enlever à la fin */ regle?: number; /** résumé affiché tant que la règle tient */ court?: string }

/** Toutes les listes où La Tournée peut piocher, déjà sous forme de cartes */
export function preparerTournee(cartes: CarteTournee[], joueurs: Joueur[], moods: Mood[], total: number, vus: Set<string>, rng: Rng = Math.random): CarteJouee[] {
  const pool = cartes.filter((c) => moods.includes(c.m) && nbNoms(c.t + (c.fin ?? '')) <= joueurs.length);
  const parType = new Map<TypeCarte, CarteTournee[]>();
  pool.forEach((c) => parType.set(c.k, [...(parType.get(c.k) ?? []), c]));
  const compte = new Map<string, number>();
  const out: CarteJouee[] = [];
  const enCours: { regle: number; fin: number; carte: CarteTournee; noms: string[] }[] = [];
  const pris = new Set<CarteTournee>();
  let regle = 0;
  let dernier: TypeCarte | null = null;
  while (out.length < total && pris.size < pool.length) {
    // une règle qui arrive à son terme : une carte le dit
    const finie = enCours.findIndex((e) => e.fin <= out.length);
    if (finie >= 0) {
      const [e] = enCours.splice(finie, 1);
      out.push({ k: 'fin', t: e.carte.fin ?? 'La règle est finie.', noms: e.noms, m: e.carte.m, regle: e.regle });
      continue;
    }
    const regleOk = enCours.length < 2 && out.length >= 3 && out.length < total - 6;
    const dispo = (t: TypeCarte) => (parType.get(t) ?? []).filter((c) => !pris.has(c));
    let types = [...parType.keys()].filter((t) => dispo(t).length && (t !== 'regle' || regleOk));
    if (types.length > 1) types = types.filter((t) => t !== dernier);
    if (!types.length) break;
    // un type au hasard selon son poids, puis une carte de ce type
    const poids = types.map((t) => POIDS[t] ?? 1);
    let x = rng() * poids.reduce((a, b) => a + b, 0);
    let type = types[types.length - 1];
    for (let i = 0; i < types.length; i++) { x -= poids[i]; if (x < 0) { type = types[i]; break; } }
    const c = choisir(dispo(type), vus, (y) => y.t, rng)!;
    pris.add(c);
    dernier = type;
    const noms = nommer(joueurs, nbNoms(c.t + (c.fin ?? '')), compte, rng).map((j) => j.name);
    if (type === 'regle') {
      regle++;
      enCours.push({ regle, fin: out.length + 1 + (c.d ?? 6), carte: c, noms });
      out.push({ k: 'regle', t: c.t, noms, m: c.m, regle, court: c.court });
    } else out.push({ k: type, t: c.t, noms, m: c.m });
  }
  return out;
}
const POIDS: Partial<Record<TypeCarte, number>> = { defi: 4, duel: 3, vote: 2, tous: 3, regle: 2.4, sort: 2, jamais: 1.6, qui: 1.8, choix: 1.5, verite: 1.6, trois: 1.5 };

/** Règles encore actives à la carte n° i */
export function reglesActives(cartes: CarteJouee[], i: number): CarteJouee[] {
  const finies = new Set(cartes.slice(0, i + 1).filter((c) => c.k === 'fin').map((c) => c.regle));
  return cartes.slice(0, i + 1).filter((c) => c.k === 'regle' && !finies.has(c.regle));
}

// ---------- Le Dernier Debout ----------
export const VIES = 4;
export interface EtatDebout { vies: Record<string, number>; manche: number; /** ordre d'élimination */ morts: string[] }
export const debutDebout = (joueurs: Joueur[]): EtatDebout => ({ vies: Object.fromEntries(joueurs.map((j) => [j.id, VIES])), manche: 1, morts: [] });
export const vivants = (e: EtatDebout) => Object.keys(e.vies).filter((id) => e.vies[id] > 0);
/** Mort subite : quand la partie traîne, on perd deux vies d'un coup */
export const mortSubite = (e: EtatDebout) => e.manche > Object.keys(e.vies).length * 3;
export function bouger(e: EtatDebout, id: string, delta: number): EtatDebout {
  const avant = e.vies[id] ?? 0;
  if (avant <= 0) return e;
  const apres = Math.max(0, Math.min(VIES + 1, avant + delta));
  return { ...e, vies: { ...e.vies, [id]: apres }, morts: apres === 0 ? [...e.morts, id] : e.morts };
}
export const gagnantDebout = (e: EtatDebout): string | null => { const v = vivants(e); return v.length === 1 ? v[0] : null; };
/** À deux, seulement des épreuves où quelqu'un perd à coup sûr ; pas de soin en mort subite (sinon ça ne finit jamais) */
export function epreuvesPossibles(l: Epreuve[], e: EtatDebout, moods: Mood[]): Epreuve[] {
  const n = vivants(e).length;
  const possibles = l.filter((x) => (moods.includes(x.m) || x.m === 'apero') && (n > 2 ? true : x.k === 'duel') && !(mortSubite(e) && x.k === 'soin'));
  return possibles.length ? possibles : l.filter((x) => x.k === 'duel');
}

// ---------- L'Intrus ----------
export interface EtatIntrus { mots: Record<string, string | null>; intrus: string[]; sortis: string[]; commun: string; autre: string; ordre: string[] }
export function debutIntrus(joueurs: Joueur[], paire: [string, string], nb: number, sansMot: boolean, rng: Rng = Math.random): EtatIntrus {
  const [commun, autre] = rng() < 0.5 ? paire : [paire[1], paire[0]];
  const ids = joueurs.map((j) => j.id);
  const intrus = melange(ids, rng).slice(0, Math.max(1, Math.min(nb, Math.floor((ids.length - 1) / 2))));
  const debut = Math.floor(rng() * ids.length);
  // sans mot, l'intrus ne doit pas parler le premier (il n'aurait rien pour se cacher)
  let ordre = [...ids.slice(debut), ...ids.slice(0, debut)];
  if (sansMot) { const k = ordre.findIndex((id) => !intrus.includes(id)); ordre = [...ordre.slice(k), ...ordre.slice(0, k)]; }
  return { mots: Object.fromEntries(ids.map((id) => [id, intrus.includes(id) ? (sansMot ? null : autre) : commun])), intrus, sortis: [], commun, autre, ordre };
}
export function issueIntrus(e: EtatIntrus): 'groupe' | 'intrus' | null {
  const dedans = e.ordre.filter((id) => !e.sortis.includes(id));
  const i = dedans.filter((id) => e.intrus.includes(id)).length;
  if (i === 0) return 'groupe';
  return dedans.length - i <= i ? 'intrus' : null;
}

// ---------- Jeu de cartes ----------
export const COULEURS = ['♠', '♥', '♦', '♣'] as const;
export interface CarteJeu { v: number; c: (typeof COULEURS)[number] }
export const paquet = (rng: Rng = Math.random): CarteJeu[] => melange(COULEURS.flatMap((c) => Array.from({ length: 13 }, (_, i) => ({ v: i + 1, c }))), rng);
export const nomValeur = (v: number) => ({ 1: 'A', 11: 'V', 12: 'D', 13: 'R' } as Record<number, string>)[v] ?? String(v);
/** Plus ou moins : l'as est la plus forte */
export const rang = (v: number) => (v === 1 ? 14 : v);

// ---------- Le Grand Derby ----------
export const COUREURS = [
  { nom: 'Le Canard', emoji: '🦆', couleur: '#ffd43b' },
  { nom: 'La Tortue', emoji: '🐢', couleur: '#69db7c' },
  { nom: 'Le Homard', emoji: '🦞', couleur: '#ff8787' },
  { nom: 'La Licorne', emoji: '🦄', couleur: '#e599f7' },
] as const;
export const PISTE = 7;
export interface PasDerby { coureur: number; delta: 1 | -1; pos: number[] }
/** La course est entièrement tirée au départ, puis rejouée pas à pas à l'écran. Obstacle : quand tous ont passé une ligne, un coureur recule. */
export function courir(rng: Rng = Math.random): { pas: PasDerby[]; gagnant: number } {
  const cartes = melange(Array.from({ length: 48 }, (_, i) => i % 4), rng);
  const pos = [0, 0, 0, 0];
  const pas: PasDerby[] = [];
  let ligne = 1;
  for (const c of cartes) {
    pos[c]++;
    pas.push({ coureur: c, delta: 1, pos: [...pos] });
    if (pos[c] >= PISTE) return { pas, gagnant: c };
    if (ligne < PISTE && Math.min(...pos) >= ligne) {
      const o = hasard([0, 1, 2, 3], rng);
      pos[o]--;
      ligne++;
      pas.push({ coureur: o, delta: -1, pos: [...pos] });
    }
  }
  return { pas, gagnant: pos.indexOf(Math.max(...pos)) };
}

// ---------- La Tournée pioche aussi dans les autres jeux ----------
export type Listes = Pick<Contenu, 'JAMAIS' | 'QUI_DE_NOUS' | 'PREFERES' | 'VERITES' | 'TROIS'>;
export function cartesDesListes(l: Listes): CarteTournee[] {
  const m: Mood[] = ['apero', 'corse', 'coquin'];
  return [
    ...m.flatMap((x) => parMood(l.JAMAIS, [x]).map((t): CarteTournee => ({ k: 'jamais', m: x, t: `${t} Ceux qui l'ont déjà fait [boivent 1].` }))),
    ...m.flatMap((x) => parMood(l.QUI_DE_NOUS, [x]).map((t): CarteTournee => ({ k: 'qui', m: x, t: `${t} À 3, tout le monde pointe quelqu'un. La personne la plus pointée [boit 2].` }))),
    ...m.flatMap((x) => parMood(l.PREFERES, [x]).map(([a, b]): CarteTournee => ({ k: 'choix', m: x, t: `Tu préfères ${a} ou ${b} ? Votez à main levée : le camp le moins nombreux [boit 2].` }))),
    ...m.flatMap((x) => parMood(l.VERITES, [x]).map((t): CarteTournee => ({ k: 'verite', m: x, t: `{A}, réponds ou [bois 2] : ${t}` }))),
    ...l.TROIS.map((t): CarteTournee => ({ k: 'trois', m: 'apero', t: `{A}, cite ${t} en 5 secondes. Si tu y arrives, tu [distribues 2]. Sinon, tu [bois 2].` })),
  ];
}

/** Je n'ai jamais, réponses anonymes : la règle selon le nombre de personnes qui l'ont fait */
export function bilanJamais(oui: number, total: number): string {
  if (oui === 0) return 'Personne ? Vous êtes très sages, ou vous mentez tous : tout le monde [boit 1].';
  if (oui === total) return "Tout le monde l'a fait ! Tout le monde [boit 2].";
  if (oui === 1) return "Une seule personne l'a fait… Si elle se dénonce, elle [distribue 3]. Sinon, tout le monde [boit 1].";
  return `${oui} personnes l'ont fait, mais qui ? Si elles se dénoncent, elles [boivent 1]. Sinon, tout le monde [boit 2].`;
}

/** Joueurs d'ApéroBuzz : les téléphones de la salle d'abord, puis les prénoms saisis à la main qui n'y sont pas déjà */
export function avecSalle(salle: { pid: string; name: string; emoji: string }[], aMain: Joueur[]): Joueur[] {
  const cle = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const pris = new Set(salle.map((p) => cle(p.name)));
  return [...salle.map((p) => ({ id: p.pid, name: p.name, emoji: p.emoji })), ...aMain.filter((j) => !pris.has(cle(j.name)))];
}
