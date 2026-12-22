// ApéroBuzz : forme des questions et cartes. Les TEXTES ne sont pas ici : ils sont privés, livrés avec la banque après le code
// (source .tmp/work/apero/, mis dans bank.json par tools/apero.py). Ne jamais les remettre dans le dépôt, qui est public.
export type Mood = 'apero' | 'corse' | 'coquin';
export type ParMood<T> = Record<Mood, T[]>;

export type TypeCarte = 'defi' | 'duel' | 'tous' | 'vote' | 'sort' | 'regle' | 'jamais' | 'qui' | 'choix' | 'verite' | 'trois';
/** d = durée d'une règle (en cartes), fin = texte quand elle s'arrête, court = rappel affiché pendant qu'elle dure */
export interface CarteTournee { k: TypeCarte; m: Mood; t: string; d?: number; fin?: string; court?: string }
export interface Epreuve { k: 'duel' | 'solo' | 'vote' | 'course' | 'sort' | 'soin'; m: Mood; t: string }

export interface Contenu {
  v: 1;
  JAMAIS: ParMood<string>; QUI_DE_NOUS: ParMood<string>; PREFERES: ParMood<[string, string]>;
  ACTIONS: ParMood<string>; VERITES: ParMood<string>;
  PAIRES: [string, string][]; BOMBE: string[]; TROIS: string[]; ENCHERES: string[];
  MOTS: { mot: string; interdits: string[] }[];
  TOURNEE: CarteTournee[]; DEBOUT: Epreuve[];
  TRIBUNAL: { m: Mood; t: string }[];
  CURSEUR: { m: Mood; t: string; bas: string; haut: string }[];
  JUMEAUX: string[]; FILMS: { t: string; r: string }[];
  /** valeur de la carte (1 = as … 13 = roi) -> [nom, règle] */
  CERCLE: Record<string, [string, string]>;
  ROUE: { e: string; n: string; t: string }[];
}
