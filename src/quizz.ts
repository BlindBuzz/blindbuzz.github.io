// QuizzBuzz : culture générale au buzzer. Les questions viennent de la banque privée (clé « quizz » de bank.json, tools/quizz.py).
// Chaque question devient une « Track » sans musique : tout le moteur de BlindBuzz (buzzer, équipes, télécommande, soirée) sert tel quel.
import type { Bank, Difficulty, Filters, GameSettings, Track } from './types';
import { DEFAULT_SETTINGS } from './types';
import { normalize } from './bank';

/** [question, réponse, niveau, autres réponses (0 = aucune), précision] */
export type LigneQuizz = [string, string, Difficulty] | [string, string, Difficulty, string[] | 0, string];
export interface ThemeQuizzBrut { id: string; nom: string; emoji: string; q: LigneQuizz[] }
export interface FamilleQuizzBrute { nom: string; emoji: string; themes: ThemeQuizzBrut[] }

export interface ThemeQuizz { id: string; nom: string; emoji: string; n: number; parNiveau: Record<Difficulty, number> }
export interface FamilleQuizz { nom: string; emoji: string; themes: ThemeQuizz[] }
/** Face à face : [thème, 4 indices, réponse, autres réponses] */
export type LigneLongue = [string, string[], string] | [string, string[], string, string[]];
/** 4 à la suite : [titre, emoji, [question, réponse, niveau 1 à 4, autres réponses][]] */
export type MiniThemeBrut = [string, string, ([string, string, number] | [string, string, number, string[]])[]];
export interface QuestionSuite { id: string; question: string; reponse: string; niveau: number; aliases?: string[]; /** réponse simplifiée, pour ne pas redemander la même chose */ cle: string }
export interface MiniTheme { id: string; titre: string; emoji: string; questions: QuestionSuite[] }
export interface Quizz {
  familles: FamilleQuizz[];
  /** questions du buzz */
  tracks: Track[];
  /** questions longues du face à face */
  longues: Track[];
  suites: MiniTheme[];
  /** buzz et face à face */
  byId: Map<string, Track>;
}

/** Points d'une question = son niveau : facile 1, moyen 2, difficile 3 */
export const pointsQuizz = (d: Difficulty): number => d;

/** Identifiant stable : il ne change pas quand on ajoute ou retire d'autres questions */
export function idQuestion(theme: string, q: string): string {
  let a = 5381, b = 52711;
  for (let i = 0; i < q.length; i++) { const c = q.charCodeAt(i); a = ((a * 33) ^ c) >>> 0; b = ((b * 31) + c) >>> 0; }
  return `q-${theme}-${a.toString(36)}${b.toString(36)}`;
}
const typo = (s: string) => s.replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');

export function construireQuizz(brut: FamilleQuizzBrute[], brutLongues: LigneLongue[] = [], brutSuites: MiniThemeBrut[] = []): Quizz {
  const tracks: Track[] = [];
  const familles = brut.map((f) => ({
    nom: f.nom, emoji: f.emoji,
    themes: f.themes.map((t) => {
      const parNiveau: Record<Difficulty, number> = { 1: 0, 2: 0, 3: 0 };
      for (const [q, r, d, a, x] of t.q) {
        parNiveau[d]++;
        // `franchise` = le thème : le tirage évite deux questions du même thème d'affilée
        tracks.push({ id: idQuestion(t.id, q), title: typo(r), question: typo(q), category: 'quizz', difficulty: d, aliases: a || undefined, detail: x ? typo(x) : undefined, tags: [t.id], franchise: t.nom, themeEmoji: t.emoji });
      }
      return { id: t.id, nom: t.nom, emoji: t.emoji, n: t.q.length, parNiveau };
    }),
  }));
  const noms = new Map(familles.flatMap((f) => f.themes).map((t) => [t.id, t]));
  const longues: Track[] = brutLongues.map(([theme, indices, r, a]) => ({
    id: idQuestion(`f-${theme}`, indices[0]), title: typo(r), question: typo(indices.join(' ')), indices: indices.map(typo), category: 'quizz', difficulty: 2, aliases: a,
    tags: [theme], franchise: noms.get(theme)?.nom ?? theme, themeEmoji: noms.get(theme)?.emoji ?? '🧠',
  }));
  const suites = brutSuites.map(([titre, emoji, qs]) => ({
    id: idQuestion('m', titre), titre: typo(titre), emoji,
    questions: qs.map(([q, r, niveau, a]) => ({ id: idQuestion('s', q), question: typo(q), reponse: typo(r), niveau, aliases: a, cle: normalize(r) })),
  }));
  return { familles, tracks, longues, suites, byId: new Map([...tracks, ...longues].map((t) => [t.id, t])) };
}

let garde: { brut: FamilleQuizzBrute[]; quizz: Quizz } | null = null;
/** Les questions de la banque (construites une seule fois), ou null si la banque n'en a pas encore */
export function quizzDe(bank: Bank | null): Quizz | null {
  if (!bank?.quizz?.length) return null;
  if (!garde || garde.brut !== bank.quizz) garde = { brut: bank.quizz, quizz: construireQuizz(bank.quizz, bank.quizzLongues, bank.quizzSuite) };
  return garde.quizz;
}

export const filtresQuizz = (themes: string[], niveaux: Difficulty[]): Filters => ({ categories: ['quizz'], difficulties: niveaux.length === 3 ? [] : niveaux, keywords: [], tags: themes.length ? themes.map((t) => t.replace(/-/g, ' ')) : undefined });

/** Nom de la partie : « Marvel », « Marvel + Zelda », « 5 thèmes », « Tous les thèmes » */
export function nomPartie(quizz: Quizz, themes: string[]): string {
  const tous = quizz.familles.flatMap((f) => f.themes);
  if (!themes.length || themes.length === tous.length) return 'Tous les thèmes';
  const f = quizz.familles.find((x) => x.themes.length === themes.length && x.themes.every((t) => themes.includes(t.id)));
  if (f) return f.nom;
  return themes.length > 2 ? `${themes.length} thèmes` : themes.map((id) => tous.find((t) => t.id === id)?.nom ?? id).join(' + ');
}

// ---------- réglages et choix, à part de ceux de BlindBuzz ----------
const CLE = 'buzzik.quizz.reglages';
export const REGLAGES_QUIZZ: GameSettings = { ...DEFAULT_SETTINGS, target: 'culture', mode: 'buzzer', listenTime: 20, revealTime: 7, answerTime: 8, pointsWrong: 0, specials: false, finalTriple: false, scoresEvery: 10, epreuves: ['buzz', 'suite', 'duel'], duelQuestions: 8, tempsSuite: 60, duelTous: false, tournoi: false, capTournoi: 9 };
export function lireReglagesQuizz(): GameSettings {
  try { return { ...REGLAGES_QUIZZ, ...JSON.parse(localStorage.getItem(CLE) || '{}'), target: 'culture', mode: 'buzzer' }; } catch { return REGLAGES_QUIZZ; }
}
export function garderReglagesQuizz(s: GameSettings) { try { localStorage.setItem(CLE, JSON.stringify(s)); } catch { /* plein */ } }

export interface ChoixQuizz { themes: string[]; niveaux: Difficulty[]; nombre: number }
const CHOIX = 'buzzik.quizz.choix';
export function lireChoix(): ChoixQuizz {
  const defaut: ChoixQuizz = { themes: [], niveaux: [1, 2, 3], nombre: 20 };
  try {
    const d = JSON.parse(localStorage.getItem(CHOIX) || 'null') as ChoixQuizz | null;
    return d && Array.isArray(d.themes) && Array.isArray(d.niveaux) && d.niveaux.length ? { ...defaut, ...d } : defaut;
  } catch { return defaut; }
}
export function garderChoix(c: ChoixQuizz) { try { localStorage.setItem(CHOIX, JSON.stringify(c)); } catch { /* plein */ } }
