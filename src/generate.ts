import { pushPlayed } from './cloud';
import { CATEGORIES, normalize, unroman } from './bank';
import type { Category, Difficulty, Filters, Track } from './types';

/**
 * Générateur de blind test « à la demande » : comprend une phrase comme
 * « blind test films et séries difficile, 20 musiques, années 90 » sans IA, par mots-clés.
 */

export interface Request {
  filters: Filters;
  count: number;
  infinite: boolean;
  /** Ce qui a été compris, en clair */
  summary: string;
}

// Studios, styles, consoles (Disney, rap, Nintendo…) ne sont PAS des catégories : ce sont des sous-genres (tags des extraits),
// sinon « dessins animés sans Disney » ou « chansons sans rap » seraient impossibles.
const CAT_WORDS: [RegExp, Category][] = [
  [/\b(films?|cinema|cine|movies?|blockbusters?)\b/, 'film'],
  [/\b(series?|sitcoms?|tv shows?)\b/, 'serie'],
  [/\b(dessins? animes?|cartoons?)\b/, 'dessin-anime'],
  [/\b(animes?|mangas?|japanimation)\b/, 'anime'],
  [/\b(jeux? videos?|jeux(?! tv| televises?)|jv|gaming|video ?games?|retro ?gaming)\b/, 'jeu-video'],
  [/\b(chansons?|tubes?|hits?|musiques? actuelles?)\b/, 'chanson'],
  [/\b(generiques? tv|emissions?|television|jeux tv|jeux televises?)\b/, 'tv'],
  // objets & monuments : TimeBuzz seulement (matches() les écarte sans `needYear`)
  [/\b(objets?|timeline)\b/, 'objet'],
];

/** Mots de TimeBuzz qui visent un thème d'objets (tag) alors que le mot n'est pas le tag : « inventions » = quotidien + technologie + sciences… */
const OBJECT_ALIASES: Record<string, string[]> = {
  invention: ['quotidien', 'technologie', 'sciences'], decouverte: ['sciences'],
  jouet: ['loisirs'], loisir: ['loisirs'], sport: ['loisirs'],
};
const aliasKey = (w: string) => w.replace(/s$/, '');

const STOP = new Set(('blind test tests un une des de du le la les et ou avec sans pour sur que qui je veux voudrais fais fait genere generer cree creer moi nous '
  + 'facile faciles simple simples moyen moyens normal difficile difficiles dur durs hard expert experts compliques complique hardcore tres trop assez '
  + 'musiques musique extraits extrait morceaux morceau titres titre sons son questions question manches manche annees annee ans recents recent anciens ancien vieux '
  + 'infini infinie sans fin melange mix tout tous toutes niveau niveaux partie mais seulement uniquement que juste style genre type').split(' '));

/** Mots qui relient deux sous-genres en « l'un ou l'autre » (« Pixar et DreamWorks ») */
const LINK = new Set(['et', 'ou', 'ni', 'plus']);
/** Mots qui ouvrent une exclusion ; « pas de », « à part », « mais pas » sur deux mots */
const NEG1 = new Set(['sans', 'sauf', 'hors', 'excepte', 'exceptes', 'except', 'without', 'excluding', 'aucun', 'aucune']);
const NEG2 = new Set(['pas de', 'pas d', 'a part', 'mais pas', 'pas les', 'pas du', 'pas des', 'en dehors']);
/** Petits mots qu'on traverse dans une exclusion (« sans les Disney ni les Pixar ») */
const FILL = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'un', 'une', 'et', 'ni', 'ou', 'aucun', 'aucune', 'trucs', 'truc']);

const catOf = (words: string): Category | undefined => {
  const t = ` ${words} `;
  for (const [re, c] of CAT_WORDS) {
    if (c === 'anime' && /dessins? animes?/.test(t)) continue;
    if (re.test(t)) return c;
  }
  return undefined;
};

/** Index des mots de la banque (saga, titre, artiste, tags), pour reconnaître un mot de la demande */
function hayOf(bank: Track[]): string[] {
  return bank.map((t) => ` ${normalize([t.franchise, t.title, t.artist, ...(t.tags ?? []), ...(t.genres ?? [])].filter(Boolean).join(' '))} `);
}
const isKeyword = (w: string, hay: string[]) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w) && (w.length >= 3 || /^(dc|ps\d|gta|rpg|fps|jv)$/.test(w)) && hay.some((h) => h.includes(` ${w}`));

/** Le mot tel qu'il existe dans la banque : « comédies » -> « comedie », « françaises » -> « francais », « nintendo 64 » reste entier */
function kwForm(w: string, hay: string[]): string | undefined {
  if (w.includes(' ')) return hay.some((h) => h.includes(` ${w} `)) ? w : undefined;
  if (STOP.has(w)) return undefined;
  const forms = w.length < 4 ? [w] : [...new Set([w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/e$/, ''), w.replace(/es$/, '').replace(/e$/, ''), w.replace(/x$/, ''), w.replace(/aux$/, 'al')])];
  // la forme qui trouve le plus d'extraits (« francaises » -> « francais », pas un titre qui contient « française »)
  let best: string | undefined;
  let n = 0;
  for (const f of forms) {
    if (f.length < 2 || STOP.has(f) || !isKeyword(f, hay)) continue;
    const c = hay.filter((h) => h.includes(` ${f}`)).length;
    if (c > n) { best = f; n = c; }
  }
  return best;
}

/** « nintendo 64 », « final fantasy 7 » : un mot suivi d'un nombre qui forme un sous-genre de la banque ne fait qu'un */
function joinNumbered(words: string[], hay: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const pair = `${words[i]} ${words[i + 1] ?? ''}`;
    // « k-pop », « j-rock » : une lettre seule + le mot suivant forment aussi un seul sous-genre
    const joinable = /^\d+$/.test(words[i + 1] ?? '') ? !STOP.has(words[i]) : /^[a-z]$/.test(words[i]) && !!words[i + 1];
    if (joinable && hay.some((h) => h.includes(` ${pair} `))) { out.push(pair); i++; } else out.push(words[i]);
  }
  return out;
}

/**
 * Lit les exclusions (« sans Disney », « tout sauf les jeux vidéo », « pas de rap ni de rock ») et les retire de la phrase.
 * « sans fin » n'est pas une exclusion (partie infinie).
 */
function readExclusions(words: string[], hay: string[]) {
  const exclude: string[] = [];
  const excludeCategories: Category[] = [];
  const keep = words.map(() => true);
  for (let i = 0; i < words.length; i++) {
    const two = `${words[i]} ${words[i + 1] ?? ''}`;
    const n = NEG2.has(two) ? 2 : NEG1.has(words[i]) ? 1 : 0;
    if (!n || (words[i] === 'sans' && /^(fin|limite)$/.test(words[i + 1] ?? ''))) continue;
    let j = i + n;
    let found = false;
    while (j < words.length) {
      const w = words[j];
      const pair = `${w} ${words[j + 1] ?? ''}`;
      if (FILL.has(w)) { j++; continue; }
      const c2 = catOf(pair);
      if (c2 && (catOf(w) !== c2 || !catOf(words[j + 1] ?? ''))) { if (!excludeCategories.includes(c2)) excludeCategories.push(c2); j += 2; found = true; continue; }
      const c = catOf(w);
      if (c) { if (!excludeCategories.includes(c)) excludeCategories.push(c); j++; found = true; continue; }
      const k = kwForm(w, hay);
      if (k) { if (!exclude.includes(k)) exclude.push(k); j++; found = true; continue; }
      if (FILL.has(w)) { j++; continue; }
      break;
    }
    if (!found) continue;
    // on rend les petits mots de liaison de la fin (« sans Disney et années 90 » : « et » n'appartient pas à l'exclusion)
    while (j > i + n && FILL.has(words[j - 1])) j--;
    for (let k = i; k < j; k++) keep[k] = false;
    i = j - 1;
  }
  return { rest: words.filter((_, k) => keep[k]), exclude, excludeCategories };
}

/** Sous-genres demandés, en groupes : mots collés = ET (« rap français »), reliés par « et / ou / , » = OU (« Pixar et DreamWorks ») */
function keywordGroups(words: string[], hay: string[]): string[][] {
  const groups: string[][] = [];
  let linked = false;
  for (let w of words) {
    if (LINK.has(w)) { linked = true; continue; }
    // « inventions », « sports », « jouets » : on ajoute les thèmes d'objets correspondants (s'ils existent dans la banque)
    const extra = (OBJECT_ALIASES[aliasKey(w)] ?? []).filter((a) => isKeyword(a, hay));
    const k = kwForm(w, hay);
    if (!k && !extra.length) continue;
    const forms = [...new Set([...(k ? [k] : []), ...extra])];
    const last = groups[groups.length - 1];
    if (last && linked) { for (const f of forms) if (!last.includes(f)) last.push(f); }
    else if (!groups.some((g) => forms.every((f) => g.includes(f)))) groups.push(forms);
    linked = false;
  }
  return groups;
}

export function parseRequest(raw: string, bank: Track[]): Request {
  const hay = hayOf(bank);
  const norm = normalize(raw.replace(/,/g, ' et ')).replace(/\bjeu video\b/g, 'jeux videos');
  const { rest, exclude, excludeCategories } = readExclusions(joinNumbered(norm.split(' '), hay), hay);
  // les sous-genres avec un nombre (« nintendo 64 ») ne comptent ni comme nombre de musiques ni comme décennie
  const text = ` ${rest.filter((w) => !w.includes(' ')).join(' ')} `;
  const numbered = rest.filter((w) => w.includes(' '));
  const categories: Category[] = [];
  for (const [re, c] of CAT_WORDS) {
    // « dessins animés » ne doit pas compter comme « animés » (japonais)
    const t = c === 'anime' ? text.replace(/dessins? animes?/g, ' ') : text;
    if (re.test(t) && !categories.includes(c)) categories.push(c);
  }

  let difficulties: Difficulty[] = [];
  if (/\b(tres )?(difficiles?|durs?|hard|experts?|compliques?|hardcore|connaisseurs?)\b/.test(text)) difficulties.push(3);
  if (/\b(moyens?|normal|intermediaires?)\b/.test(text)) difficulties.push(2);
  if (/\b(faciles?|simples?|easy|enfants?|debutants?|tranquilles?)\b/.test(text)) difficulties.push(1);
  if (/\btous niveaux\b/.test(text)) difficulties = [];
  difficulties.sort();

  let yearFrom: number | undefined;
  let yearTo: number | undefined;
  const dec = text.match(/\b(?:annees?|ans) ?(\d{2,4})\b|\b(\d{2,4}) ?s\b/);
  if (dec) {
    let d = Number(dec[1] ?? dec[2]);
    if (d < 100) d += d >= 30 ? 1900 : 2000;
    if (d >= 1930 && d <= 2090 && d % 10 === 0) { yearFrom = d; yearTo = d + 9; }
  }
  if (/\brecents?\b/.test(text)) { yearFrom = new Date().getFullYear() - 8; yearTo = undefined; }
  if (/\b(vieux|anciens?|retro|old ?school|nostalgie)\b/.test(text) && !yearFrom) yearTo = 1999;

  const infinite = /\b(infinie?|sans fin|illimitee?)\b/.test(text);
  const num = text.match(/\b(\d{1,3}) ?(musiques?|extraits?|morceaux|titres?|sons?|questions?|manches?|chansons?)\b/) ?? text.match(/\b(\d{1,3})\b(?! ?s\b)/);
  let count = 20;
  if (num) {
    const n = Number(num[1]);
    if (n >= 3 && n <= 300 && !(yearFrom && (n === yearFrom % 100 || n === yearFrom))) count = n;
  }

  // les mots de catégorie ne sont pas des mots-clés (on garde les mots de liaison pour former les groupes)
  const kwText = CAT_WORDS.reduce((t, [re]) => t.replace(new RegExp(re.source, 'g'), ' '), text).replace(/\s+/g, ' ').trim();
  const groups = keywordGroups([...kwText.split(' '), ...numbered], hay);
  const keywords = groups.flat();
  const filters: Filters = { categories, difficulties, yearFrom, yearTo, keywords };
  if (groups.length > 1) filters.groups = groups;
  if (exclude.length) filters.exclude = exclude;
  if (excludeCategories.length) filters.excludeCategories = excludeCategories.filter((c) => !categories.includes(c));
  if (!filters.excludeCategories?.length) delete filters.excludeCategories;
  return { filters, count, infinite, summary: describe(filters, infinite ? 0 : count) };
}

export function describe(f: Filters, count: number): string {
  const parts: string[] = [];
  parts.push(f.categories.length ? f.categories.map((c) => CATEGORIES[c].plural).join(' + ') : 'Tout');
  if (f.excludeCategories?.length) parts.push(`sauf ${f.excludeCategories.map((c) => CATEGORIES[c].plural).join(', ')}`);
  if (f.difficulties.length && f.difficulties.length < 3) parts.push(f.difficulties.map((d) => ['', 'facile', 'moyen', 'difficile'][d]).join(' / '));
  if (f.yearFrom && f.yearTo) parts.push(`${f.yearFrom}–${f.yearTo}`);
  else if (f.yearFrom) parts.push(`depuis ${f.yearFrom}`);
  else if (f.yearTo) parts.push(`avant ${f.yearTo + 1}`);
  if (f.groups?.length) parts.push(f.groups.map((g) => `« ${g.join(' ou ')} »`).join(' + '));
  else if (f.keywords.length) parts.push(`« ${f.keywords.join(', ')} »`);
  if (f.exclude?.length) parts.push(`sans « ${f.exclude.join(', ')} »`);
  parts.push(count ? `${count} musiques` : 'sans fin');
  return parts.join(' · ');
}

export function matches(t: Track, f: Filters, opts: { ignoreDifficulty?: boolean } = {}): boolean {
  // les objets & monuments n'existent qu'en TimeBuzz (`needYear`) : BlindBuzz ne les voit jamais
  if (t.category === 'objet' && !f.needYear) return false;
  if (f.categories.length && !f.categories.includes(t.category)) return false;
  if (f.excludeCategories?.includes(t.category)) return false;
  if (f.exclude?.length || f.groups?.length) {
    const hay = ` ${normalize([t.franchise, t.title, t.artist, ...(t.tags ?? []), ...(t.genres ?? [])].filter(Boolean).join(' '))} `;
    if (f.exclude?.some((k) => hay.includes(` ${k}`))) return false;
    if (f.groups?.length) {
      if (!f.groups.every((g) => g.some((k) => hay.includes(` ${k}`)))) return false;
      return matchesRest(t, { ...f, keywords: [] }, opts);
    }
  }
  return matchesRest(t, f, opts);
}

function matchesRest(t: Track, f: Filters, opts: { ignoreDifficulty?: boolean }): boolean {
  if (!opts.ignoreDifficulty && f.difficulties.length && !f.difficulties.includes(t.difficulty)) return false;
  if (f.needYear && (!t.year || t.yearDoubt)) return false;
  if (f.yearFrom && (!t.year || t.year < f.yearFrom)) return false;
  if (f.yearTo && (!t.year || t.year > f.yearTo)) return false;
  if (f.tags?.length) {
    const tg = normTags(t);
    if (!f.tags.some((k) => tg.has(k))) return false;
  }
  if (f.keywords.length) {
    const hay = ` ${normalize([t.franchise, t.title, t.artist, ...(t.tags ?? []), ...(t.genres ?? [])].filter(Boolean).join(' '))} `;
    if (!f.keywords.some((k) => hay.includes(` ${k}`))) return false;
  }
  return true;
}

const TAGS_CACHE = new WeakMap<Track, Set<string>>();
/** Sous-genres d'une musique écrits comme `normalize` (mis en cache : les thèmes les comptent souvent) */
function normTags(t: Track): Set<string> {
  let s = TAGS_CACHE.get(t);
  if (!s) { s = new Set((t.tags ?? []).map(normalize)); TAGS_CACHE.set(t, s); }
  return s;
}

export function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

// ---------- Mémoire des extraits déjà joués (pour varier d'une partie à l'autre) ----------
const PLAYED = 'buzzik.played';
function playedMap(): Record<string, number> {
  try {
    const d = JSON.parse(localStorage.getItem(PLAYED) || '{}');
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  } catch { return {}; }
}
/** Les `n` éléments joués il y a le plus longtemps (jamais joués d'abord), au hasard entre eux */
export function moinsJoues<T extends { id: string }>(l: T[], n: number): T[] {
  const m = playedMap();
  return shuffle(l).sort((a, b) => (m[a.id] ?? 0) - (m[b.id] ?? 0)).slice(0, n);
}
export function markPlayed(ids: string[]) {
  const m = playedMap();
  const now = Date.now();
  for (const id of ids) m[id] = now;
  try { localStorage.setItem(PLAYED, JSON.stringify(m)); } catch { /* plein */ }
  pushPlayed(ids);
}

/** Évite deux extraits de la même saga (ou de la même œuvre) d'affilée */
function spread(list: Track[]): Track[] {
  const out: Track[] = [];
  const rest = [...list];
  const key = (t: Track) => normalize(t.franchise || t.title);
  while (rest.length) {
    const prev = out[out.length - 1];
    // on sert d'abord la saga qui a le plus d'extraits restants (sinon ils se retrouvent collés à la fin)
    const left = new Map<string, number>();
    for (const t of rest) left.set(key(t), (left.get(key(t)) ?? 0) + 1);
    let i = -1;
    rest.forEach((t, j) => {
      if (prev && key(t) === key(prev)) return;
      if (i < 0 || left.get(key(t))! > left.get(key(rest[i]))!) i = j;
    });
    if (i < 0) i = 0;
    out.push(rest.splice(i, 1)[0]);
  }
  return out;
}

/** L'œuvre d'un extrait : le film / jeu / émission (titre), ou la chanson (titre + artiste principal) */
export function workKey(t: Track): string {
  // « Rocky II » = « Rocky 2 », « Fast & Furious » = « Fast and Furious », « Baby Sitting » = « Babysitting »
  const title = unroman(normalize(t.work ?? t.title)).replace(/\band\b/g, 'et').replace(/ /g, '');
  return t.category === 'chanson' ? `${title}|${normalize((t.artist ?? '').split(/,| feat\.?| ft\.?| et | & | x /i)[0])}` : title;
}

/** Demande précise sur une saga : au moins 70 % des extraits possibles sont de la même saga (Pokémon, Star Wars…) */
export function oneSaga(list: Track[]): boolean {
  if (!list.length) return false;
  const n = new Map<string, number>();
  for (const t of list) if (t.franchise) { const k = normalize(t.franchise); n.set(k, (n.get(k) ?? 0) + 1); }
  return Math.max(0, ...n.values()) >= 0.7 * list.length;
}

export interface Pick { tracks: Track[]; warning?: string }

/**
 * Tire `count` extraits selon les critères. Les extraits les moins récemment joués passent en premier.
 * S'il en manque au bon niveau, on complète avec les niveaux voisins (et on le dit).
 */
export function pickTracks(bank: Track[], f: Filters, count: number, exclude: Set<string> = new Set()): Pick {
  const played = playedMap();
  const byAge = (list: Track[]) => shuffle(list).sort((a, b) => (played[a.id] ?? 0) - (played[b.id] ?? 0));
  // Règle de Gabin : jamais deux fois la même œuvre (film, jeu, émission, chanson) dans une partie, même avec deux
  // musiques différentes. Les œuvres des extraits exclus (déjà dans la partie) comptent aussi.
  // Seule exception : demande précise sur une saga (« Pokémon », « Star Wars ») qui n'a pas assez d'œuvres différentes.
  const byId = new Map(bank.map((t) => [t.id, t]));
  const usedWorks = new Set([...exclude].map((id) => byId.get(id)).filter((t): t is Track => !!t).map(workKey));
  const pool = bank.filter((t) => !exclude.has(t.id));
  const matching = pool.filter((t) => matches(t, f));
  const allowRepeat = oneSaga(matching);
  const uniq = (list: Track[], n: number, taken: Track[]): Track[] => {
    const works = new Set([...usedWorks, ...taken.map(workKey)]);
    const out: Track[] = [];
    for (const t of list) {
      if (out.length >= n) break;
      if (works.has(workKey(t))) continue;
      works.add(workKey(t)); out.push(t);
    }
    if (out.length < n && allowRepeat) {
      const ids = new Set([...out, ...taken].map((t) => t.id));
      out.push(...list.filter((t) => !ids.has(t.id)).slice(0, n - out.length));
    }
    return out;
  };
  let chosen = uniq(byAge(matching), count, []);
  let warning: string | undefined;
  if (chosen.length < count && f.difficulties.length) {
    const ids = new Set(chosen.map((t) => t.id));
    const target = f.difficulties.reduce((s, d) => s + d, 0) / f.difficulties.length;
    const extra = byAge(pool.filter((t) => !ids.has(t.id) && matches(t, f, { ignoreDifficulty: true })))
      .sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target));
    const before = chosen.length;
    chosen = [...chosen, ...uniq(extra, count - chosen.length, chosen)];
    if (chosen.length > before) warning = `Pas assez d'extraits à ce niveau : ${chosen.length - before} d'un autre niveau ajoutés.`;
  }
  if (chosen.length < count) {
    warning = chosen.length
      ? `La banque n'a que ${chosen.length} extrait${chosen.length > 1 ? 's' : ''} (œuvres toutes différentes) pour ces critères.`
      : 'Aucun extrait ne correspond à ces critères dans la banque.';
  }
  return { tracks: spread(shuffle(chosen)), warning };
}
