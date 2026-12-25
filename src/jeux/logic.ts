// Règles pures des jeux à téléphones : Avant ou après, BluffBuzz, DrawBuzz, MimeBuzz, GéoBuzz.
import { acceptedAnswers, checkAnswer, normalize, unroman } from '../bank';
import { ageFactor } from '../game/rules';
import { workKey } from '../generate';
import type { Track } from '../types';
import type { LigneBluff, LigneMot } from './contenu';
import { distance, BONUS_PROCHE, pointsCarte } from './carte';
import { FAMILLES_DRAPEAUX, PAYS, type LignePays } from './pays';

export type Scores = Record<string, number>;
export const ajouter = (s: Scores, g: Scores): Scores => { const r = { ...s }; for (const [k, v] of Object.entries(g)) r[k] = (r[k] ?? 0) + v; return r; };
export function melanger<T>(l: readonly T[], alea = Math.random): T[] {
  const r = [...l];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
/** Place de chacun, ex æquo compris */
export const places = (s: Scores): Record<string, number> => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, 1 + Object.values(s).filter((x) => x > v).length]));

// ---------- Avant ou après ? ----------
export interface Oeuvre { id: string; titre: string; annee: number; cat: Track['category']; sous?: string; cover?: string; credit?: string }
export type FamilleAvant = 'tout' | 'chansons' | 'ecrans' | 'objets';
export const FAMILLES_AVANT: { id: FamilleAvant; nom: string }[] = [{ id: 'tout', nom: '🎲 Tout mélangé' }, { id: 'chansons', nom: '🎤 Chansons' }, { id: 'ecrans', nom: '🎬 Films, séries et jeux' }, { id: 'objets', nom: '🏛️ Objets et monuments' }];

/** Années d'écart entre les deux œuvres : de plus en plus serré */
export const ecartVoulu = (n: number): [number, number] => (n <= 2 ? [20, 60] : n <= 4 ? [10, 25] : n <= 6 ? [6, 14] : n <= 9 ? [3, 8] : [1, 4]);
/** Écart ramené à l'âge : 1000 ans entre deux temples antiques, c'est aussi dur que quelques années entre deux films */
export const ecartReel = (a: number, b: number) => Math.abs(a - b) / Math.max(ageFactor(a), ageFactor(b));

export function reserveAvant(tracks: Track[], f: FamilleAvant): Track[] {
  return tracks.filter((t) => t.year !== undefined && !t.yearDoubt && t.category !== 'quizz' && !/\b(1\d{3}|20\d\d)\b/.test(`${t.title} ${t.detail ?? ''}`)
    && (f === 'tout' || (f === 'objets' ? t.category === 'objet' : f === 'chansons' ? t.category === 'chanson' : !['objet', 'chanson', 'autre'].includes(t.category))));
}
/** Deux œuvres jamais vues dans la partie, pas de la même saga, à la bonne distance ; null s'il n'y en a plus */
export function choisirPaire(reserve: Track[], n: number, vus: ReadonlySet<string>, alea = Math.random): [Track, Track] | null {
  const facile = n <= 6 ? reserve.filter((t) => t.difficulty <= 2) : reserve;
  for (const l of [facile, reserve]) {
    const libres = l.filter((t) => !vus.has(workKey(t)));
    if (libres.length < 2) continue;
    for (const large of [1, 2, 50]) {
      const [min, max] = ecartVoulu(n);
      for (let i = 0; i < 400; i++) {
        const a = libres[Math.floor(alea() * libres.length)], b = libres[Math.floor(alea() * libres.length)];
        if (a.year === b.year || workKey(a) === workKey(b) || (a.franchise && a.franchise === b.franchise)) continue;
        const e = ecartReel(a.year!, b.year!);
        if (e >= min / large && e <= max * large) return [a, b];
      }
    }
  }
  return null;
}
/** Qui perd une vie. Si tout le monde se trompe, personne ne perd rien. */
export function bilanAvant(vies: Scores, reponses: Record<string, string>, bon: 'a' | 'b'): { vies: Scores; rates: string[]; sauves: boolean } {
  const vivants = Object.keys(vies).filter((id) => vies[id] > 0);
  const rates = vivants.filter((id) => reponses[id] !== bon);
  const sauves = rates.length > 0 && rates.length === vivants.length && vivants.every((id) => vies[id] === 1);
  return { rates, sauves, vies: sauves ? vies : Object.fromEntries(Object.entries(vies).map(([id, v]) => [id, rates.includes(id) ? v - 1 : v])) };
}

// ---------- BluffBuzz ----------
export interface ReponseBluff { t: string; auteurs: string[]; vraie?: boolean }
export const TAILLE_BLUFF = 45;

const accepteBluff = (q: LigneBluff) => acceptedAnswers({ title: q[2], aliases: q[4] });
export const aTrouve = (q: LigneBluff, texte: string) => checkAnswer(texte, accepteBluff(q)) === 'ok';

/** Rien dans l'écriture ne doit trahir la vraie réponse : même majuscule au début, pas de point final, pas de cris */
export function habiller(texte: string, vraie: string): string {
  let t = texte.replace(/\s+/g, ' ').trim().replace(/[.!…]+$/, '').trim();
  if (t.length > 4 && t === t.toUpperCase() && t !== t.toLowerCase()) t = t.toLowerCase();
  const maj = vraie[0] !== vraie[0].toLowerCase();
  return t && (maj ? t[0].toUpperCase() : t[0].toLowerCase()) + t.slice(1);
}

/** Les réponses à proposer : la vraie, les bluffs (deux fois le même = un seul, à deux auteurs) et des leurres s'il en manque */
export function preparerVote(q: LigneBluff, textes: Record<string, string>, alea = Math.random): { reponses: ReponseBluff[]; trouve: string[] } {
  const trouve: string[] = [], bluffs = new Map<string, ReponseBluff>();
  for (const [id, brut] of Object.entries(textes)) {
    const t = habiller(brut, q[2]), k = normalize(t) || t;
    if (!t) continue;
    if (aTrouve(q, t)) { trouve.push(id); continue; }
    const deja = bluffs.get(k);
    if (deja) deja.auteurs.push(id); else bluffs.set(k, { t, auteurs: [id] });
  }
  const l: ReponseBluff[] = [{ t: q[2], auteurs: [], vraie: true }, ...bluffs.values()];
  for (const x of melanger(q[3], alea)) if (l.length < 4 && !l.some((y) => normalize(y.t) === normalize(x))) l.push({ t: x, auteurs: [] });
  return { reponses: melanger(l, alea), trouve };
}
/** Vraie réponse : 2 points. Chaque personne piégée : 1 point pour l'auteur du bluff. */
export function pointsBluff(reponses: ReponseBluff[], votes: Record<string, number>, trouve: string[], fois = 1): Scores {
  let g: Scores = Object.fromEntries(trouve.map((id) => [id, 2 * fois]));
  for (const [id, i] of Object.entries(votes)) {
    const r = reponses[i];
    if (r?.vraie) g = ajouter(g, { [id]: 2 * fois });
    else for (const a of r?.auteurs ?? []) if (a !== id) g = ajouter(g, { [a]: fois });
  }
  return g;
}
/** Ordre des révélations : les bluffs qui ont piégé, du moins voté au plus voté, puis la vraie réponse */
export function ordreRevelation(reponses: ReponseBluff[], votes: Record<string, number>): number[] {
  const n = (i: number) => Object.values(votes).filter((v) => v === i).length;
  return [...reponses.keys()].filter((i) => !reponses[i].vraie && n(i)).sort((a, b) => n(a) - n(b)).concat(reponses.findIndex((r) => r.vraie));
}

// ---------- DrawBuzz ----------
/** Tours de dessin : chacun passe une fois avant que quelqu'un recommence */
export const ordreDessin = (ids: string[], tours: number, alea = Math.random): string[] => { const l = melanger(ids, alea); return Array.from({ length: tours }, () => l).flat(); };
/** Titres de la banque assez connus pour être dessinés ou mimés */
export function motsDeLaBanque(tracks: Track[]): LigneMot[] {
  const vus = new Set<string>(), l: LigneMot[] = [];
  for (const t of tracks) {
    if (!['film', 'serie', 'dessin-anime', 'anime', 'jeu-video'].includes(t.category) || t.difficulty > 2 || t.title.length > 28) continue;
    const k = workKey(t);
    if (vus.has(k)) continue;
    vus.add(k);
    l.push([t.title, t.category === 'jeu-video' ? 'jeu vidéo' : t.category === 'film' ? 'film' : 'série ou dessin animé', t.difficulty + 1, ...(t.aliases?.length ? [t.aliases] : [])] as LigneMot);
  }
  return l;
}
/** « _ _ _ _ » avec la première lettre de chaque mot : l'aide à mi-temps */
export const aide = (mot: string) => mot.split(' ').map((m) => [...m].map((c, i) => (/[\p{L}\p{N}]/u.test(c) ? (i ? '_' : c.toUpperCase()) : c)).join(' ')).join('   ');

/** Mots qui ne comptent pas dans une réponse écrite : « vélo » vaut « faire du vélo », « c'est un chat » vaut « chat » */
const VIDES = new Set('c est ca un une le la les l du de des d a au aux en et son sa ses faire avoir etre'.split(' '));
const essentiel = (s: string) => unroman(normalize(s)).split(' ').filter((m) => m && !VIDES.has(m));
/** « elefant » s'entend comme « éléphant » : on écrit vite, sur un téléphone */
const alOreille = (s: string) => s.replace(/ph/g, 'f').replace(/y/g, 'i').replace(/(.)\1/g, '$1').replace(/ /g, '');
/** DrawBuzz à l'écrit. `formes` = tous les autres mots du jeu : « bateau » n'est pas « gâteau » avec une faute */
export function jugerDessin(mot: LigneMot, dit: string, formes?: ReadonlySet<string>): 'ok' | 'presque' | 'non' {
  const bons = acceptedAnswers({ title: mot[0], aliases: mot[3] }), a = unroman(normalize(dit)), e = essentiel(dit);
  if (!a) return 'non';
  if (bons.some((b) => b.replace(/ /g, '') === a.replace(/ /g, '') || (e.length > 0 && essentiel(b).join(' ') === e.join(' ')))) return 'ok';
  const chiffres = (s: string) => (s.match(/\d+/g) ?? []).join();
  if (!formes?.has(a) && bons.some((b) => chiffres(b) === chiffres(a) && alOreille(b) === alOreille(a))) return 'ok';
  const v = formes?.has(a) ? 'non' : checkAnswer(dit, bons);
  if (v === 'ok') return bons.some((b) => chiffres(b) === chiffres(a) && checkAnswer(dit, [b]) === 'ok') ? 'ok' : 'presque';
  // un des mots de la réponse : « feu » pour « feu tricolore »
  return v === 'non' && bons.some((b) => essentiel(b).some((m) => m.length > 2 && e.includes(m))) ? 'presque' : v;
}
export const formesDessin = (l: LigneMot[]) => new Set(l.flatMap((x) => acceptedAnswers({ title: x[0], aliases: x[3] })));
/** Mot moyen ou difficile : points en plus pour qui le trouve et pour l'artiste */
export const BONUS_MOT = [0, 0, 2, 4];
/** À l'écrit : 10 points pour la première bonne réponse ; ensuite 9, moins 1 à chaque « cran » de retard (3 s pour un dessin de 1 min 30), 1 au moins */
export const pointsDessin = (ms: number, premier: number | undefined, temps: number, niveau: number) =>
  BONUS_MOT[niveau] + (premier === undefined ? 10 : Math.max(1, 9 - Math.floor((ms - premier) / (temps * 1000 / 30))));
/** L'artiste : 10 points si tout le monde trouve, 5 si la moitié trouve… */
export const pointsArtiste = (trouves: number, devineurs: number, niveau: number) => (trouves ? Math.max(1, Math.round((10 * trouves) / Math.max(trouves, devineurs))) + BONUS_MOT[niveau] : 0);

// ---------- MimeBuzz ----------
export const MANCHES_MIME = [
  { nom: 'On parle', emoji: '🗣️', regle: 'Décris la carte avec toutes les phrases que tu veux. Interdit de dire un mot de la carte.' },
  { nom: 'Un seul mot', emoji: '☝️', regle: "Les mêmes cartes ! Un seul mot pour faire deviner, et l'équipe n'a qu'une proposition." },
  { nom: 'On mime', emoji: '🤸', regle: 'Toujours les mêmes cartes, sans parler et sans bruitage.' },
];
export const nbCartes = (joueurs: number) => Math.max(20, Math.min(40, joueurs * 5));
export const equipesDe = (ids: string[], nb: number, alea = Math.random): string[][] => { const e: string[][] = Array.from({ length: nb }, () => []); melanger(ids, alea).forEach((id, i) => e[i % nb].push(id)); return e; };

// ---------- GéoBuzz ----------
/** Drapeaux impossibles à distinguer à l'œil : jamais proposés ensemble, et l'un vaut pour l'autre à l'écrit */
const SOSIES = [['ro', 'td'], ['id', 'mc']];
const sosies = (code: string) => SOSIES.find((s) => s.includes(code)) ?? [code];
export const paysDe = (code: string) => PAYS.find((p) => p[0] === code)!;

/** Quatre pays à proposer : le bon, deux drapeaux ressemblants si possible, et un pays du même niveau */
export function choixDrapeau(code: string, alea = Math.random): string[] {
  const interdits = new Set(sosies(code)), l = [code];
  const prendre = (codes: string[], n: number) => { for (const c of melanger(codes, alea)) { if (l.length >= n) break; if (!interdits.has(c) && !l.some((x) => sosies(x).includes(c))) l.push(c); } };
  prendre(FAMILLES_DRAPEAUX.filter((f) => f.includes(code)).flat(), 3);
  prendre(PAYS.filter((p) => p[2] <= paysDe(code)[2]).map((p) => p[0]), 4);
  return melanger(l, alea);
}
const nomsPays = (p: LignePays) => [p[1], ...(p[3] ?? [])].map(normalize);
export function drapeauJuste(code: string, texte: string): boolean {
  const bons = sosies(code).map(paysDe), dit = normalize(texte);
  // « Islande » n'est pas « Irlande » avec une faute : le nom exact d'un autre pays est toujours faux
  if (!bons.some((p) => nomsPays(p).includes(dit)) && PAYS.some((p) => nomsPays(p).includes(dit))) return false;
  return checkAnswer(texte, bons.flatMap((p) => acceptedAnswers({ title: p[1], aliases: p[3] }))) === 'ok';
}

/** Drapeau trouvé : 10 points pour la réponse la plus rapide, puis 8, 7, 6 et 5 */
export const pointsRapidite = (rang: number) => [10, 8, 7, 6][rang] ?? 5;
export function bilanCarte(lat: number, lon: number, reps: { pid: string; p: [number, number] }[]): { pid: string; km: number; pts: number }[] {
  const l = reps.map((r) => ({ pid: r.pid, km: distance(lat, lon, ...r.p) })).sort((a, b) => a.km - b.km);
  // seul en jeu, pas de bonus ; à l'autre bout du monde non plus
  return l.map((x) => { const pts = pointsCarte(x.km); return { ...x, pts: pts + (l.length > 1 && pts > 0 && Math.round(x.km) === Math.round(l[0].km) ? BONUS_PROCHE : 0) }; });
}
