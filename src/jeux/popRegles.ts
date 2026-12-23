// PopBuzz : thèmes, tirage, vérification des réponses et points (règles pures).
import { acceptedAnswers, checkAnswer, normalize, unroman } from '../bank';
import type { LignePop } from './contenu';
import { drapeauJuste } from './logic';
import { PAYS } from './pays';

export const THEMES_POP = [
  { id: 'film', emoji: '🎬', nom: 'Films', q: 'De quel film vient cette image ?' },
  { id: 'serie', emoji: '📺', nom: 'Séries', q: 'De quelle série vient cette image ?' },
  { id: 'anim', emoji: '🏰', nom: 'Dessins animés', q: "D'où vient cette image ?" },
  { id: 'anime', emoji: '🍥', nom: 'Animés & manga', q: 'Quel est cet animé ?' },
  { id: 'jeu', emoji: '🎮', nom: 'Jeux vidéo', q: 'Quel est ce jeu vidéo ?' },
  { id: 'perso', emoji: '🦸', nom: 'Personnages', q: 'Qui est ce personnage ?' },
  { id: 'star', emoji: '⭐', nom: 'Célébrités', q: 'Qui est-ce ?' },
  { id: 'logo', emoji: '🏷️', nom: 'Logos', q: 'À quoi correspond ce logo ?' },
  { id: 'animal', emoji: '🐾', nom: 'Animaux', q: 'Quel est cet animal ?' },
  { id: 'cuisine', emoji: '🍕', nom: 'Cuisine', q: "Qu'est-ce qu'on mange ?" },
  { id: 'objet', emoji: '🎸', nom: 'Objets', q: 'Comment ça s\'appelle ?' },
  { id: 'monument', emoji: '🗿', nom: 'Monuments', q: 'Quel est ce monument ?' },
  { id: 'art', emoji: '🖼️', nom: "Œuvres d'art", q: 'Quelle est cette œuvre ?' },
  { id: 'pays', emoji: '🌍', nom: 'Pays & drapeaux', q: 'Quel est ce pays ?' },
  { id: 'emoji', emoji: '🧩', nom: 'Rébus emoji', q: 'Quelle œuvre se cache derrière ces emojis ?' },
  { id: 'devine', emoji: '💬', nom: 'Devinettes', q: 'Quelle est la réponse ?' },
] as const;
export const themePop = (id: string) => THEMES_POP.find((t) => t.id === id) ?? THEMES_POP[0];

/** Une question prête à jouer : la ligne et l'image tirée pour elle */
export interface QuestionPop { l: LignePop; im: number }

/** Même clé = même réponse : jamais deux fois dans une partie, même dans deux thèmes différents */
export const clePop = (l: LignePop) => l.w ?? unroman(normalize(l.r));

/** Toutes les questions : celles de la banque, plus les drapeaux du site */
export const reservePop = (pop: LignePop[] = []): LignePop[] => [...pop, ...PAYS.map((p): LignePop => ({ t: 'pays', n: p[2], r: p[1], a: p[3], f: p[0], q: 'De quel pays est ce drapeau ?' }))];
/** Aucun thème choisi = tous */
export const filtrerPop = (l: LignePop[], themes: string[], niveau: number) => l.filter((x) => x.n <= niveau && (!themes.length || themes.includes(x.t)));

/** Choisit le thème de la prochaine question : les gros thèmes un peu plus souvent, jamais deux fois de suite s'il y en a trois ou plus */
export function themeSuivant(l: LignePop[], dernier: string | undefined, alea = Math.random): string | null {
  const n = new Map<string, number>();
  for (const x of l) n.set(x.t, (n.get(x.t) ?? 0) + 1);
  if (n.size > 2 && dernier) n.delete(dernier);
  const poids = [...n].map(([t, k]) => [t, Math.sqrt(k)] as const);
  let r = alea() * poids.reduce((a, x) => a + x[1], 0);
  for (const [t, p] of poids) { r -= p; if (r < 0) return t; }
  return poids[poids.length - 1]?.[0] ?? null;
}

const chiffres = (s: string) => (s.match(/\d+/g) ?? []).join();
const colle = (s: string) => s.replace(/ /g, '');
/** Formes exactes de toutes les réponses d'un thème : « Iran » n'est pas « Irak » avec une faute */
export function formesPop(l: LignePop[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const x of l) { const s = m.get(x.t) ?? new Set<string>(); acceptedAnswers({ title: x.r, aliases: x.a }).forEach((f) => s.add(f)); m.set(x.t, s); }
  return m;
}
export function jugerPop(l: LignePop, dit: string, formes?: ReadonlySet<string>): 'ok' | 'presque' | 'non' {
  if (l.f) return drapeauJuste(l.f, dit) ? 'ok' : 'non';
  const a = unroman(normalize(dit)), bons = acceptedAnswers({ title: l.r, aliases: l.a });
  if (!a) return 'non';
  if (bons.some((b) => colle(b) === colle(a))) return 'ok';
  if (formes?.has(a)) return 'non';
  // « Rocky 2 » n'est pas « Rocky 3 » avec une faute
  const v = checkAnswer(dit, bons.filter((b) => chiffres(b) === chiffres(a)));
  return v === 'non' && checkAnswer(dit, bons) === 'ok' ? 'presque' : v;
}

/** La première bonne réponse vaut 10 ; ensuite 9 points, moins 1 par seconde écoulée depuis la première (1 au moins) */
export const pointsPop = (ms: number, premier: number | undefined, egal: boolean) => (egal || premier === undefined ? 10 : Math.max(1, 9 - Math.floor((ms - premier) / 1000)));
export const secondes = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
