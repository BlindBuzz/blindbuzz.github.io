import { matches } from './generate';
import type { Filters, Track } from './types';

/** Thèmes « prêts à jouer » de la page d'accueil : un clic = une partie. Les mots-clés sont écrits sans accent, en minuscules. */
export interface Theme {
  id: string;
  name: string;
  emoji: string;
  /** Deux couleurs du dégradé de la carte */
  colors: [string, string];
  filters: Filters;
  /** Nombre de musiques de la partie (20 par défaut) */
  count?: number;
}

/** Thèmes d'objets & monuments : seulement en TimeBuzz (les filtres sont à utiliser avec `needYear`) */
export const TIME_THEMES: Theme[] = [
  { id: 'objets-tout', name: 'Objets & monuments', emoji: '🏛️', colors: ['#38d9a9', '#0b7285'], filters: { categories: ['objet'], difficulties: [], keywords: [] } },
  { id: 'objets-quotidien', name: 'Objets du quotidien', emoji: '🪥', colors: ['#ffa94d', '#d9480f'], filters: { categories: ['objet'], difficulties: [], keywords: ['quotidien'] } },
  { id: 'objets-technologie', name: 'Technologie', emoji: '💻', colors: ['#4dabf7', '#1864ab'], filters: { categories: ['objet'], difficulties: [], keywords: ['technologie'] } },
  { id: 'objets-monuments', name: 'Monuments', emoji: '🗼', colors: ['#e599f7', '#862e9c'], filters: { categories: ['objet'], difficulties: [], keywords: ['monuments'] } },
  { id: 'objets-transports', name: 'Transports', emoji: '🚂', colors: ['#74c0fc', '#1c7ed6'], filters: { categories: ['objet'], difficulties: [], keywords: ['transports'] } },
  { id: 'objets-sciences', name: 'Sciences & découvertes', emoji: '🔬', colors: ['#69db7c', '#2b8a3e'], filters: { categories: ['objet'], difficulties: [], keywords: ['sciences'] } },
  { id: 'objets-marques', name: 'Marques & produits', emoji: '🏷️', colors: ['#ff8787', '#c92a2a'], filters: { categories: ['objet'], difficulties: [], keywords: ['marques'] } },
  { id: 'objets-loisirs', name: 'Jeux, sports & loisirs', emoji: '🎲', colors: ['#ffd43b', '#e8590c'], filters: { categories: ['objet'], difficulties: [], keywords: ['loisirs'] } },
  { id: 'objets-mode', name: 'Mode & culture', emoji: '👗', colors: ['#f783ac', '#a61e4d'], filters: { categories: ['objet'], difficulties: [], keywords: ['mode'] } },
];

const F = (over: Partial<Filters> = {}): Filters => ({ categories: [], difficulties: [], keywords: [], ...over });

export const THEMES: Theme[] = [
  { id: 'annees-70', name: 'Années 70', emoji: '🕺', colors: ['#f59f00', '#d9480f'], filters: F({ categories: ['chanson'], yearFrom: 1970, yearTo: 1979 }) },
  { id: 'annees-80', name: 'Années 80', emoji: '📼', colors: ['#f06595', '#7048e8'], filters: F({ categories: ['chanson'], yearFrom: 1980, yearTo: 1989 }) },
  { id: 'annees-90', name: 'Années 90', emoji: '💿', colors: ['#20c997', '#1971c2'], filters: F({ categories: ['chanson'], yearFrom: 1990, yearTo: 1999 }) },
  { id: 'annees-2000', name: 'Années 2000', emoji: '📱', colors: ['#ff6b6b', '#c2255c'], filters: F({ categories: ['chanson'], yearFrom: 2000, yearTo: 2009 }) },
  { id: 'annees-2010', name: 'Années 2010', emoji: '🎧', colors: ['#4dabf7', '#5f3dc4'], filters: F({ categories: ['chanson'], yearFrom: 2010, yearTo: 2019 }) },
  { id: 'tubes-recents', name: 'Tubes récents', emoji: '🔥', colors: ['#ff922b', '#e03131'], filters: F({ categories: ['chanson'], yearFrom: 2018 }) },
  { id: 'disney', name: 'Disney', emoji: '🏰', colors: ['#4c6ef5', '#9c36b5'], filters: F({ keywords: ['disney'] }) },
  { id: 'dessins-animes', name: 'Dessins animés', emoji: '🧸', colors: ['#ffa94d', '#e8590c'], filters: F({ categories: ['dessin-anime'] }) },
  { id: 'generiques-series', name: 'Génériques de séries', emoji: '📺', colors: ['#339af0', '#1864ab'], filters: F({ categories: ['serie'] }) },
  { id: 'animes', name: 'Animés', emoji: '🍥', colors: ['#f783ac', '#ae3ec9'], filters: F({ categories: ['anime'] }) },
  { id: 'jv-retro', name: 'Jeux vidéo rétro', emoji: '🕹️', colors: ['#51cf66', '#2b8a3e'], filters: F({ categories: ['jeu-video'], yearTo: 2004 }) },
  { id: 'jv-recents', name: 'Jeux vidéo récents', emoji: '🎮', colors: ['#22b8cf', '#1c7ed6'], filters: F({ categories: ['jeu-video'], yearFrom: 2015 }) },
  { id: 'cinema', name: 'Cinéma', emoji: '🎬', colors: ['#ff6b81', '#a61e4d'], filters: F({ categories: ['film'] }) },
  { id: 'emissions-tv', name: 'Émissions TV', emoji: '📡', colors: ['#ffd43b', '#f08c00'], filters: F({ categories: ['tv'] }) },
  { id: 'facile', name: 'Tout mélangé facile', emoji: '😎', colors: ['#69db7c', '#0ca678'], filters: F({ difficulties: [1] }) },
  { id: 'connaisseurs', name: 'Spécial connaisseurs', emoji: '🧠', colors: ['#845ef7', '#3b1c8c'], filters: F({ difficulties: [3] }) },
  { id: 'sagas', name: 'Sagas cultes', emoji: '⚔️', colors: ['#364fc7', '#101a52'], filters: F({ keywords: ['star wars', 'harry potter', 'seigneur des anneaux', 'marvel', 'dc', 'james bond', 'batman'] }) },
  { id: 'pokemon', name: 'Pokémon', emoji: '⚡', colors: ['#fcc419', '#e03131'], filters: F({ keywords: ['pokemon'] }) },
  { id: 'nintendo', name: 'Nintendo', emoji: '🍄', colors: ['#fa5252', '#c92a2a'], filters: F({ keywords: ['mario', 'zelda', 'pokemon', 'animal crossing', 'smash', 'kirby', 'metroid'] }) },
];

/** Nombre minimum de musiques pour qu'un thème soit proposé */
export const MIN_THEME_TRACKS = 10;

export function themeCount(theme: Theme, bank: Track[]): number {
  return bank.filter((t) => matches(t, theme.filters)).length;
}
