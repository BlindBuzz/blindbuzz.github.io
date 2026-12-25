import { VERSION } from './maj';
import { useEffect, useState } from 'react';
import { getConfig } from './config';
import type { Bank, Category, Difficulty, Track } from './types';
import { genresOf } from './genres';
import { localStats, playedDifficulty } from './difficulty';

export const CATEGORIES: Record<Category, { label: string; plural: string; emoji: string; color: string }> = {
  film: { label: 'Film', plural: 'Films', emoji: '🎬', color: '#ff4d6d' },
  serie: { label: 'Série', plural: 'Séries', emoji: '📺', color: '#4dabf7' },
  'dessin-anime': { label: 'Dessin animé', plural: 'Dessins animés', emoji: '🧸', color: '#ffa94d' },
  anime: { label: 'Animé', plural: 'Animés', emoji: '🍥', color: '#f783ac' },
  'jeu-video': { label: 'Jeu vidéo', plural: 'Jeux vidéo', emoji: '🎮', color: '#69db7c' },
  chanson: { label: 'Chanson', plural: 'Chansons', emoji: '🎤', color: '#b197fc' },
  tv: { label: 'Émission TV / pub', plural: 'Émissions TV / pubs', emoji: '📡', color: '#ffd43b' },
  objet: { label: 'Objets & monuments', plural: 'Objets & monuments', emoji: '🏛️', color: '#38d9a9' },
  quizz: { label: 'Question', plural: 'Questions', emoji: '🧠', color: '#5c7cfa' },
  autre: { label: 'Autre', plural: 'Autres', emoji: '🎵', color: '#adb5bd' },
};
/** Familles de la banque de musiques (les questions de QuizzBuzz sont à part) */
export const CATEGORY_LIST = (Object.keys(CATEGORIES) as Category[]).filter((c) => c !== 'quizz');

export const DIFFICULTIES: Record<Difficulty, { label: string; stars: string }> = {
  1: { label: 'Facile', stars: '★☆☆' },
  2: { label: 'Moyen', stars: '★★☆' },
  3: { label: 'Difficile', stars: '★★★' },
};

// ---------- Où est la banque ? ----------
// 1. Sur le PC de Gabin (serveur de dev) : fichiers locaux public/bank/.
// 2. Partout ailleurs (site en ligne) : espace privé Supabase, via la fonction buzzik-bank. Le grand écran tape une fois le
//    « code Buzzik » (gardé dans ce navigateur) et reçoit des liens temporaires (24 h) vers chaque musique et jaquette.
//    « ?cloud » dans l'adresse force la banque en ligne (pour tester depuis le PC).
const CODE_KEY = 'buzzik.code';
const localUrl = (rel: string) => new URL(`bank/${rel}`, location.href.split('#')[0]).href;
let signed: Record<string, string> = {};

/** Adresse d'un fichier de la banque (audio, jaquette) */
export const bankUrl = (rel?: string) => (rel ? signed[rel] ?? localUrl(rel) : '');

/** Images de PopBuzz : trop nombreuses pour recevoir tous les liens à l'ouverture, on les demande au fil de la partie (`demanderImages`) */
const images = new Map<string, { url: string; fin: number }>();
/** Adresse d'une image de PopBuzz ; undefined tant que son lien n'est pas arrivé */
export function imageUrl(rel: string): string | undefined {
  if (!cloud) return localUrl(rel);
  const x = images.get(rel);
  return x && x.fin - Date.now() > 3600_000 ? x.url : undefined;
}
/** Demande les liens qui manquent ; vrai s'il y a du nouveau */
export async function demanderImages(rels: string[]): Promise<boolean> {
  const paths = rels.filter((r) => !imageUrl(r));
  if (!paths.length) return false;
  const { url, key } = getConfig();
  try {
    const r = await fetch(`${url}/functions/v1/buzzik-bank`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key }, body: JSON.stringify({ action: 'images', code: getCode(), paths }) });
    if (!r.ok) return false;
    const d = (await r.json()) as { urls: Record<string, string>; expires: number };
    for (const [k, u] of Object.entries(d.urls)) images.set(k, { url: u, fin: d.expires });
    return true;
  } catch { return false; }
}

/** Banque + état du verrou : need = code à taper, bad = code refusé, changed = le code gardé n'est plus le bon,
 *  error = pas de réseau / serveur */
export type BankState = Bank & { locked?: 'need' | 'bad' | 'changed' | 'error' };

export const getCode = () => { try { return localStorage.getItem(CODE_KEY) ?? ''; } catch { return ''; } };
export function setCode(c: string) { try { if (c) localStorage.setItem(CODE_KEY, c); else localStorage.removeItem(CODE_KEY); } catch { /* ignore */ } }

const tidy = (b: Partial<Bank>): Bank => {
  const stats = localStats();
  return { version: 1, updated: b.updated, apero: b.apero, quizz: b.quizz, quizzLongues: b.quizzLongues, quizzSuite: b.quizzSuite, jeux: b.jeux, tracks: Array.isArray(b.tracks) ? b.tracks.map((t) => ({
    ...t, genres: genresOf(t), baseDifficulty: t.difficulty, difficulty: playedDifficulty(t.difficulty, stats[t.id]),
  })) : [] };
};
/** Résultats des parties reçus d'un autre ordinateur : on recalcule la difficulté des musiques déjà chargées */
export async function applyStats(): Promise<void> {
  const b = await loadBank();
  const stats = localStats();
  for (const t of b.tracks) t.difficulty = playedDifficulty(t.baseDifficulty ?? t.difficulty, stats[t.id]);
}

async function fromLocal(): Promise<Bank | null> {
  if (/[?&]cloud\b/.test(location.search)) return null;
  try {
    const r = await fetch(localUrl('bank.json'), { cache: 'no-cache' });
    if (!r.ok) return null;
    const b = tidy(await r.json()); // le serveur peut renvoyer la page du site à la place : JSON invalide -> catch
    return b.tracks.length ? b : null;
  } catch { return null; }
}

type CloudData = { bank: Bank; urls: Record<string, string>; expires: number };
/** Au-delà (ou après une mise à jour du site), la liste des musiques est redemandée : des nouvelles ont pu être ajoutées */
const MEMOIRE_MS = 3 * 3600_000;
const SESSION = 'buzzik.links';
let refresh = 0;
let expires = 0;
let cloud = false;

function useLinks(d: CloudData): Bank {
  signed = d.urls ?? {};
  expires = d.expires;
  // liens valables 24 h : renouvelés une heure avant (et au retour de veille, voir freshLinks)
  clearTimeout(refresh);
  refresh = window.setTimeout(() => { void loadBank(true); }, Math.max(60_000, d.expires - Date.now() - 3600_000));
  return tidy(d.bank);
}

async function fromCloud(fromMemory: boolean): Promise<BankState> {
  cloud = true;
  const code = getCode();
  if (!code) return { ...tidy({}), locked: 'need' };
  // même onglet rechargé : on réutilise les liens déjà reçus (le navigateur garde alors musiques et jaquettes en cache)
  if (fromMemory) {
    try {
      const [debut, ...reste] = (sessionStorage.getItem(SESSION) ?? 'null').split('\n');
      const keep = JSON.parse(reste.length ? reste.join('\n').split('\t').join(debut) : debut) as (CloudData & { code: string; site?: string; recu?: number }) | null;
      if (keep && keep.code === code && keep.site === VERSION && Date.now() - (keep.recu ?? 0) < MEMOIRE_MS && keep.expires - Date.now() > 3600_000) return useLinks(keep);
    } catch { /* ignore */ }
  }
  const { url, key } = getConfig();
  try {
    const r = await fetch(`${url}/functions/v1/buzzik-bank`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify({ action: 'bank', code }),
    });
    if (r.status === 401) {
      setCode('');
      try { sessionStorage.removeItem(SESSION); } catch { /* ignore */ }
      return { ...tidy({}), locked: fromMemory ? 'changed' : 'bad' };
    }
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as CloudData;
    // la place est comptée (environ 5 millions de caractères) : le début commun des liens n'est écrit qu'une fois
    const debut = /^https:\/\/[^"\\\s]+\/sign\/buzzik\//.exec(Object.values(d.urls)[0] ?? '')?.[0];
    const texte = JSON.stringify({ ...d, code, site: VERSION, recu: Date.now() });
    try { sessionStorage.setItem(SESSION, debut ? `${debut}\n${texte.split(debut).join('\t')}` : texte); } catch { /* trop gros : tant pis */ }
    return useLinks(d);
  } catch {
    clearTimeout(refresh);
    refresh = window.setTimeout(() => { void loadBank(true); }, 5 * 60_000); // nouvel essai dans 5 min
    return { ...tidy({}), locked: 'error' };
  }
}

/** Liens bientôt périmés (PC sorti de veille, onglet resté ouvert) : on les renouvelle. Sans effet avec la banque locale. */
export async function freshLinks(): Promise<void> {
  if (cloud && expires && Date.now() > expires - 3600_000) await loadBank(true);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) void freshLinks(); });

let cache: Promise<BankState> | null = null;

export function loadBank(force = false): Promise<BankState> {
  if (!cache || force) {
    const typed = force; // force = code tout juste tapé ou renouvellement ; sinon premier chargement (code gardé)
    cache = fromLocal().then((b) => b ?? fromCloud(!typed));
  }
  return cache;
}

export function useBank(): { bank: Bank | null; byId: Map<string, Track> } {
  const [bank, setBank] = useState<Bank | null>(null);
  useEffect(() => { void loadBank().then(setBank); }, []);
  return { bank, byId: new Map((bank?.tracks ?? []).map((t) => [t.id, t])) };
}

// ---------- Vérification des réponses écrites ----------

/** minuscules, sans accents, sans ponctuation, sans article au début */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' et ')
    .replace(/[''`´]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(le|la|les|l|un|une|des|the|a|an)\s+/, '')
    .replace(/\s+/g, ' ');
}

/** chiffres romains <-> arabes (« Rocky II » = « Rocky 2 ») */
const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
export const unroman = (s: string) => s.split(' ').map((w) => ROMAN[w] ?? w).join(' ');

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Toutes les formes acceptées pour un extrait (titre, alias, titre sans le sous-titre après « : ») */
export function acceptedAnswers(t: Pick<Track, 'title' | 'aliases' | 'song' | 'acceptSong'>): string[] {
  const out = new Set<string>();
  for (const raw of [t.title, ...(t.aliases ?? []), ...(t.acceptSong && t.song ? [t.song] : [])]) {
    const n = unroman(normalize(raw));
    if (n) out.add(n);
  }
  return [...out];
}

export type Verdict = 'ok' | 'presque' | 'non';

/**
 * Compare une réponse tapée aux réponses acceptées. Tolère les fautes de frappe
 * (≈ 1 erreur pour 5 lettres, 3 au maximum). « presque » = proche mais pas assez : le joueur peut corriger.
 */
export function checkAnswer(input: string, accepted: string[]): Verdict {
  const a = unroman(normalize(input));
  if (a.length < 1) return 'non';
  let best: Verdict = 'non';
  for (const g of accepted) {
    if (a === g) return 'ok';
    const d = levenshtein(a, g);
    const tol = g.length <= 3 ? 0 : Math.min(3, Math.floor(g.length / 5));
    if (d <= tol) return 'ok';
    if (d <= tol + 2 && g.length >= 4) best = 'presque';
  }
  // Les formes courtes (« Seigneur des anneaux » pour « … : la Communauté de l'anneau ») sont des alias dans la banque.
  return best;
}
