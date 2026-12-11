import { pushPlayed } from './cloud';
import { CATEGORIES, normalize } from './bank';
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

const CAT_WORDS: [RegExp, Category][] = [
  [/\b(films?|cinema|cine|movies?|blockbusters?)\b/, 'film'],
  [/\b(series?|sitcoms?|tv shows?)\b/, 'serie'],
  [/\b(dessins? animes?|disney|pixar|dreamworks|cartoons?|animation)\b/, 'dessin-anime'],
  [/\b(animes?|mangas?|japanimation)\b/, 'anime'],
  [/\b(jeux? videos?|jv|gaming|video ?games?|nintendo|playstation|retro ?gaming)\b/, 'jeu-video'],
  [/\b(chansons?|tubes?|hits?|pop|rap|rock|variete|musiques? actuelles?)\b/, 'chanson'],
  [/\b(generiques? tv|emissions?|pubs?|publicites?|television)\b/, 'tv'],
];

const STOP = new Set(('blind test tests un une des de du le la les et ou avec sans pour sur que qui je veux voudrais fais fait genere generer cree creer moi nous '
  + 'facile faciles simple simples moyen moyens normal difficile difficiles dur durs hard expert experts compliques complique hardcore tres trop assez '
  + 'musiques musique extraits extrait morceaux morceau titres titre sons son questions question manches manche annees annee ans recents recent anciens ancien vieux '
  + 'infini infinie sans fin melange mix tout tous toutes niveau niveaux partie').split(' '));

/** Les mots de la demande qui correspondent à une saga / un tag / un titre de la banque */
function keywordsIn(text: string, bank: Track[]): string[] {
  const words = text.split(' ').filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
  const hay = bank.map((t) => normalize([t.franchise, t.title, t.artist, ...(t.tags ?? [])].filter(Boolean).join(' ')));
  return [...new Set(words.filter((w) => hay.some((h) => ` ${h} `.includes(` ${w}`))))];
}

export function parseRequest(raw: string, bank: Track[]): Request {
  const text = ` ${normalize(raw).replace(/\bjeu video\b/g, 'jeux videos')} `;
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

  // les mots de catégorie ne sont pas des mots-clés
  const kwText = CAT_WORDS.reduce((t, [re]) => t.replace(new RegExp(re.source, 'g'), ' '), text);
  const keywords = keywordsIn(kwText.trim(), bank);
  const filters: Filters = { categories, difficulties, yearFrom, yearTo, keywords };
  return { filters, count, infinite, summary: describe(filters, infinite ? 0 : count) };
}

export function describe(f: Filters, count: number): string {
  const parts: string[] = [];
  parts.push(f.categories.length ? f.categories.map((c) => CATEGORIES[c].plural).join(' + ') : 'Tout');
  if (f.difficulties.length && f.difficulties.length < 3) parts.push(f.difficulties.map((d) => ['', 'facile', 'moyen', 'difficile'][d]).join(' / '));
  if (f.yearFrom && f.yearTo) parts.push(`${f.yearFrom}–${f.yearTo}`);
  else if (f.yearFrom) parts.push(`depuis ${f.yearFrom}`);
  else if (f.yearTo) parts.push(`avant ${f.yearTo + 1}`);
  if (f.keywords.length) parts.push(`« ${f.keywords.join(', ')} »`);
  parts.push(count ? `${count} musiques` : 'sans fin');
  return parts.join(' · ');
}

export function matches(t: Track, f: Filters, opts: { ignoreDifficulty?: boolean } = {}): boolean {
  if (f.categories.length && !f.categories.includes(t.category)) return false;
  if (!opts.ignoreDifficulty && f.difficulties.length && !f.difficulties.includes(t.difficulty)) return false;
  if (f.yearFrom && (!t.year || t.year < f.yearFrom)) return false;
  if (f.yearTo && (!t.year || t.year > f.yearTo)) return false;
  if (f.keywords.length) {
    const hay = ` ${normalize([t.franchise, t.title, t.artist, ...(t.tags ?? [])].filter(Boolean).join(' '))} `;
    if (!f.keywords.some((k) => hay.includes(` ${k}`))) return false;
  }
  return true;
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

export interface Pick { tracks: Track[]; warning?: string }

/**
 * Tire `count` extraits selon les critères. Les extraits les moins récemment joués passent en premier.
 * S'il en manque au bon niveau, on complète avec les niveaux voisins (et on le dit).
 */
export function pickTracks(bank: Track[], f: Filters, count: number, exclude: Set<string> = new Set()): Pick {
  const played = playedMap();
  const byAge = (list: Track[]) => shuffle(list).sort((a, b) => (played[a.id] ?? 0) - (played[b.id] ?? 0));
  const pool = bank.filter((t) => !exclude.has(t.id));
  let chosen = byAge(pool.filter((t) => matches(t, f))).slice(0, count);
  let warning: string | undefined;
  if (chosen.length < count && f.difficulties.length) {
    const ids = new Set(chosen.map((t) => t.id));
    const target = f.difficulties.reduce((s, d) => s + d, 0) / f.difficulties.length;
    const extra = byAge(pool.filter((t) => !ids.has(t.id) && matches(t, f, { ignoreDifficulty: true })))
      .sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target));
    const before = chosen.length;
    chosen = [...chosen, ...extra.slice(0, count - chosen.length)];
    if (chosen.length > before) warning = `Pas assez d'extraits à ce niveau : ${chosen.length - before} d'un autre niveau ajoutés.`;
  }
  if (chosen.length < count) {
    warning = chosen.length
      ? `La banque n'a que ${chosen.length} extrait${chosen.length > 1 ? 's' : ''} pour ces critères.`
      : 'Aucun extrait ne correspond à ces critères dans la banque.';
  }
  return { tracks: spread(shuffle(chosen)), warning };
}
