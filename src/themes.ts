import { normalize } from './bank';
import { matches } from './generate';
import { GENRES } from './genres';
import type { Category, Filters, Track } from './types';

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
  /** Nombre de musiques à partir duquel la carte se montre (`MIN_THEME_TRACKS` par défaut) */
  min?: number;
}

/** Une famille de thèmes = une rangée de cartes sur l'accueil (« Cinéma », « Jeux vidéo »…) */
export interface ThemeFamily {
  id: string;
  name: string;
  emoji: string;
  themes: Theme[];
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

const TIME_FAMILY: ThemeFamily = { id: 'objets', name: 'Objets & monuments', emoji: '🏛️', themes: TIME_THEMES };

const F = (over: Partial<Filters> = {}): Filters => ({ categories: [], difficulties: [], keywords: [], ...over });
/** Sous-genres écrits comme dans la banque -> forme comparable (`normalize`) */
const tags = (...t: string[]) => t.map(normalize);
/** Sous-genres d'un genre « grand public » de genres.ts (« Comédie » = comédie, humour, parodie…) */
const genre = (group: keyof typeof GENRES, name: string) => {
  const g = GENRES[group].find((x) => x.name === name);
  if (!g) throw new Error(`genre inconnu : ${name}`);
  return tags(...g.keys);
};
const SCREEN: Category[] = ['film', 'serie'];
const CARTOON: Category[] = ['dessin-anime', 'anime'];
const ALL: Category[] = ['film', 'serie', 'dessin-anime', 'anime', 'jeu-video', 'chanson', 'tv'];
const decade = (from: number, cats: Category[] = ALL) => F({ categories: cats, yearFrom: from, yearTo: from + 9 });

type Raw = [id: string, name: string, emoji: string, filters: Filters];
/** Couleurs de la famille, données à tour de rôle aux cartes */
function family(id: string, name: string, emoji: string, palette: [string, string][], raw: Raw[]): ThemeFamily {
  return { id, name, emoji, themes: raw.map(([tid, tname, temoji, filters], i) => ({ id: tid, name: tname, emoji: temoji, filters, colors: palette[i % palette.length] })) };
}

/** Une année à part (demande de Gabin, 25/12/2026), dès 20 musiques. Pour l'année suivante : changer `ANNEE`. */
export const ANNEE = 2026;
export const YEAR_FAMILY: ThemeFamily = family('annee', `Musiques de ${ANNEE}`, '🆕', [['#f06595', '#5f3dc4'], ['#22b8cf', '#1864ab']], [
  ['annee-chansons', `Blind test ${ANNEE}`, '🎤', F({ categories: ['chanson'], yearFrom: ANNEE, yearTo: ANNEE })],
  ['annee-tout', `Tout ${ANNEE}`, '🆕', F({ categories: ALL, yearFrom: ANNEE, yearTo: ANNEE })],
]);
YEAR_FAMILY.themes.forEach((t) => { t.min = 20; });
/** Le même en tête de la famille « Chansons » : Gabin le cherche là (25/12/2026) */
const DANS_CHANSONS: Theme = { ...YEAR_FAMILY.themes[0], id: 'chansons-annee', emoji: '🆕', colors: ['#22b8cf', '#5f3dc4'] };

export const FAMILIES: ThemeFamily[] = [
  YEAR_FAMILY,
  family('essentiels', 'Pour commencer', '⭐', [['#69db7c', '#0ca678'], ['#ffa94d', '#e8590c'], ['#845ef7', '#3b1c8c'], ['#f06595', '#a61e4d']], [
    ['tout', 'Tout mélangé', '🎲', F({ categories: ALL })],
    ['facile', 'Tout mélangé facile', '😎', F({ categories: ALL, difficulties: [1] })],
    ['moyen', 'Tout mélangé moyen', '🙂', F({ categories: ALL, difficulties: [2] })],
    ['connaisseurs', 'Spécial connaisseurs', '🧠', F({ categories: ALL, difficulties: [3] })],
    ['cultes', 'Les cultes', '🏆', F({ categories: ALL, tags: tags('culte') })],
    ['famille', 'En famille', '👨‍👩‍👧', F({ categories: ALL, tags: tags('famille', 'enfants') })],
    ['ados', 'Spécial ados', '🛹', F({ categories: ALL, tags: tags('ados') })],
    ['adultes', 'Entre adultes', '🍷', F({ categories: ALL, tags: tags('adulte') })],
  ]),
  family('epoques', 'Par époque (tout confondu)', '📅', [['#f59f00', '#d9480f'], ['#f06595', '#7048e8'], ['#20c997', '#1971c2'], ['#ff6b6b', '#c2255c'], ['#4dabf7', '#5f3dc4'], ['#ff922b', '#e03131']], [
    ['vintage', 'Avant 1970', '📻', F({ categories: ALL, yearTo: 1969 })],
    ['tout-70', 'Années 70', '🕺', decade(1970)],
    ['tout-80', 'Années 80', '📼', decade(1980)],
    ['tout-90', 'Années 90', '💿', decade(1990)],
    ['tout-2000', 'Années 2000', '📱', decade(2000)],
    ['tout-2010', 'Années 2010', '🎧', decade(2010)],
    ['tout-2020', 'Années 2020', '🚀', F({ categories: ALL, yearFrom: 2020 })],
  ]),
  family('chansons', 'Chansons', '🎤', [['#f06595', '#7048e8'], ['#ff922b', '#e03131'], ['#20c997', '#1971c2'], ['#fcc419', '#e8590c'], ['#4dabf7', '#5f3dc4'], ['#e599f7', '#862e9c']], [
    ['chansons', 'Toutes les chansons', '🎶', F({ categories: ['chanson'] })],
    ['annees-70', 'Tubes des années 70', '🕺', decade(1970, ['chanson'])],
    ['annees-80', 'Tubes des années 80', '📼', decade(1980, ['chanson'])],
    ['annees-90', 'Tubes des années 90', '💿', decade(1990, ['chanson'])],
    ['annees-2000', 'Tubes des années 2000', '📱', decade(2000, ['chanson'])],
    ['annees-2010', 'Tubes des années 2010', '🎧', decade(2010, ['chanson'])],
    ['tubes-recents', 'Tubes récents', '🔥', F({ categories: ['chanson'], yearFrom: 2018 })],
    ['en-francais', 'Chansons en français', '💬', F({ categories: ['chanson'], tags: tags('en français', 'chanson française', 'variété française') })],
    ['en-anglais', 'Chansons en anglais', '🌍', F({ categories: ['chanson'], tags: tags('en anglais') })],
    ['pop', 'Pop', '🍭', F({ categories: ['chanson'], tags: genre('musique', 'Pop') })],
    ['rock', 'Rock', '🎸', F({ categories: ['chanson'], tags: genre('musique', 'Rock') })],
    ['variete', 'Variété française', '🪗', F({ categories: ['chanson'], tags: genre('musique', 'Variété française') })],
    ['dance', 'Dance & électro', '🪩', F({ categories: ['chanson'], tags: genre('musique', 'Dance / électro') })],
    ['rap', 'Rap & hip-hop', '🎙️', F({ categories: ['chanson'], tags: genre('musique', 'Rap / hip-hop') })],
    ['rnb', 'R&B & soul', '💜', F({ categories: ['chanson'], tags: genre('musique', 'R&B / soul') })],
    ['ballades', 'Ballades & slows', '🌹', F({ categories: ['chanson'], tags: tags('ballade', 'slow') })],
    ['disco', 'Disco & funk', '🕺', F({ categories: ['chanson'], tags: genre('musique', 'Disco / funk') })],
    ['metal', 'Metal & punk', '🤘', F({ categories: ['chanson'], tags: genre('musique', 'Metal / punk') })],
    ['kpop', 'K-pop', '💫', F({ categories: ['chanson'], tags: tags('k-pop', 'coréen', 'en coréen') })],
    ['reggae', 'Reggae', '🌴', F({ categories: ['chanson'], tags: genre('musique', 'Reggae') })],
    ['groupes', 'Groupes', '👥', F({ categories: ['chanson'], tags: tags('groupe', 'girls band', 'boys band') })],
    ['chanteuses', 'Chanteuses', '👩‍🎤', F({ categories: ['chanson'], tags: tags('chanteuse') })],
    ['chanteurs', 'Chanteurs', '👨‍🎤', F({ categories: ['chanson'], tags: tags('chanteur') })],
    ['duos', 'Duos', '💞', F({ categories: ['chanson'], tags: tags('duo') })],
    ['comedies-musicales', 'Comédies musicales', '🎭', F({ tags: tags('comédie musicale', 'musical') })],
  ]),
  family('cinema', 'Cinéma', '🎬', [['#ff6b81', '#a61e4d'], ['#364fc7', '#101a52'], ['#ffa94d', '#c92a2a'], ['#495057', '#111']], [
    ['cinema', 'Tout le cinéma', '🎬', F({ categories: ['film'] })],
    ['films-cultes', 'Films cultes', '🏆', F({ categories: ['film'], tags: tags('culte') })],
    ['films-80', 'Films des années 80', '📼', decade(1980, ['film'])],
    ['films-90', 'Films des années 90', '💿', decade(1990, ['film'])],
    ['films-2000', 'Films des années 2000', '📀', decade(2000, ['film'])],
    ['films-2010', 'Films des années 2010', '🍿', decade(2010, ['film'])],
    ['action', 'Action', '💥', F({ categories: SCREEN, tags: genre('ecran', 'Action') })],
    ['aventure', 'Aventure', '🗺️', F({ categories: SCREEN, tags: genre('ecran', 'Aventure') })],
    ['comedie', 'Comédie', '😂', F({ categories: SCREEN, tags: genre('ecran', 'Comédie') })],
    ['drame', 'Drame', '🎭', F({ categories: SCREEN, tags: genre('ecran', 'Drame') })],
    ['sf', 'Science-fiction', '🛸', F({ categories: SCREEN, tags: genre('ecran', 'Science-fiction') })],
    ['fantastique', 'Fantastique', '🧙', F({ categories: SCREEN, tags: genre('ecran', 'Fantastique') })],
    ['horreur', 'Horreur', '🔪', F({ categories: SCREEN, tags: genre('ecran', 'Horreur') })],
    ['thriller', 'Thriller', '🕵️', F({ categories: SCREEN, tags: genre('ecran', 'Thriller') })],
    ['romance', 'Romance', '❤️', F({ categories: SCREEN, tags: genre('ecran', 'Romance') })],
    ['policier', 'Policier & enquête', '🚓', F({ categories: SCREEN, tags: genre('ecran', 'Policier / enquête') })],
    ['historique', 'Histoire & guerre', '⚔️', F({ categories: SCREEN, tags: genre('ecran', 'Historique / guerre') })],
    ['western', 'Western', '🤠', F({ categories: SCREEN, tags: genre('ecran', 'Western') })],
    ['super-heros', 'Super-héros', '🦸', F({ tags: genre('ecran', 'Super-héros') })],
    ['espionnage', 'Espionnage & James Bond', '🍸', F({ categories: SCREEN, tags: genre('ecran', 'Espionnage') })],
    ['star-wars', 'Star Wars', '🌌', F({ keywords: ['star wars'] })],
    ['sagas', 'Sagas cultes', '🗡️', F({ keywords: ['star wars', 'harry potter', 'seigneur des anneaux', 'marvel', 'dc', 'james bond', 'batman'] })],
    ['films-francais', 'Films français', '🥐', F({ categories: ['film'], tags: tags('français') })],
    ['films-espace', 'Dans l\'espace', '🪐', F({ categories: SCREEN, tags: tags('espace', 'space opera') })],
  ]),
  family('tele', 'Séries & télé', '📺', [['#339af0', '#1864ab'], ['#ffd43b', '#f08c00'], ['#20c997', '#087f5b']], [
    ['generiques-series', 'Génériques de séries', '📺', F({ categories: ['serie'] })],
    ['series-cultes', 'Séries cultes', '🏆', F({ categories: ['serie'], tags: tags('culte') })],
    ['emissions-tv', 'Émissions TV', '📡', F({ categories: ['tv'] })],
    ['tele-francaise', 'Télé française', '🥖', F({ categories: ['tv', 'serie'], tags: tags('télé française', 'français') })],
    ['divertissement', 'Divertissements & jeux TV', '🎰', F({ categories: ['tv'], tags: tags('divertissement', 'jeu télévisé', 'télé-réalité') })],
    ['pubs', 'Pubs & jingles', '📣', F({ categories: ['tv'], tags: tags('publicité', 'jingle') })],
    ['tele-avant-2000', 'La télé d\'avant 2000', '📼', F({ categories: ['tv', 'serie'], yearTo: 1999 })],
    ['tele-depuis-2000', 'La télé depuis 2000', '📲', F({ categories: ['tv', 'serie'], yearFrom: 2000 })],
  ]),
  family('animation', 'Dessins animés & animés', '🧸', [['#ffa94d', '#e8590c'], ['#4c6ef5', '#9c36b5'], ['#f783ac', '#ae3ec9'], ['#38d9a9', '#0b7285']], [
    ['dessins-animes', 'Dessins animés', '🧸', F({ categories: ['dessin-anime'] })],
    ['disney', 'Disney', '🏰', F({ keywords: ['disney'] })],
    ['animes', 'Animés japonais', '🍥', F({ categories: ['anime'] })],
    ['shonen', 'Shōnen', '🔥', F({ categories: ['anime'], tags: tags('shōnen', 'shonen') })],
    ['films-animation', 'Films d\'animation', '🎞️', F({ categories: CARTOON, tags: tags('film d\'animation') })],
    ['series-animees', 'Séries animées', '📺', F({ categories: CARTOON, tags: tags('série animée') })],
    ['dessins-animes-enfants', 'Pour les enfants', '🎈', F({ categories: CARTOON, tags: tags('enfants') })],
    ['chansons-disney', 'Chansons de dessins animés', '🎵', F({ categories: CARTOON, tags: tags('comédie musicale') })],
    ['generiques-80-90', 'Génériques des années 80-90', '📼', F({ categories: CARTOON, yearFrom: 1980, yearTo: 1999 })],
    ['animation-2000', 'Animation depuis 2000', '✨', F({ categories: CARTOON, yearFrom: 2000 })],
    ['animation-aventure', 'Aventure animée', '🗺️', F({ categories: CARTOON, tags: tags('aventure') })],
    ['animation-action', 'Action animée', '⚡', F({ categories: CARTOON, tags: tags('action') })],
    ['animation-comedie', 'Comédie animée', '😂', F({ categories: CARTOON, tags: tags('comédie') })],
  ]),
  family('jeux', 'Jeux vidéo', '🎮', [['#51cf66', '#2b8a3e'], ['#22b8cf', '#1c7ed6'], ['#fa5252', '#c92a2a'], ['#fcc419', '#e03131'], ['#748ffc', '#3b5bdb']], [
    ['jeux', 'Tous les jeux vidéo', '🎮', F({ categories: ['jeu-video'] })],
    ['jv-retro', 'Jeux vidéo rétro', '🕹️', F({ categories: ['jeu-video'], yearTo: 2004 })],
    ['jv-2000', 'Jeux des années 2000', '📀', decade(2000, ['jeu-video'])],
    ['jv-2010', 'Jeux des années 2010', '💾', decade(2010, ['jeu-video'])],
    ['jv-recents', 'Jeux vidéo récents', '✨', F({ categories: ['jeu-video'], yearFrom: 2015 })],
    ['nintendo', 'Nintendo', '🍄', F({ categories: ['jeu-video'], tags: tags('nintendo') })],
    ['pokemon', 'Pokémon', '⚡', F({ keywords: ['pokemon'] })],
    ['playstation', 'PlayStation', '🎮', F({ categories: ['jeu-video'], tags: tags('playstation', 'ps1', 'ps2', 'ps3', 'ps4', 'ps5', 'sony') })],
    ['xbox', 'Xbox', '🟢', F({ categories: ['jeu-video'], tags: tags('xbox', 'xbox 360') })],
    ['pc', 'Jeux PC', '🖥️', F({ categories: ['jeu-video'], tags: tags('pc') })],
    ['switch', 'Switch', '🔴', F({ categories: ['jeu-video'], tags: tags('switch') })],
    ['rpg', 'RPG', '🐉', F({ categories: ['jeu-video'], tags: genre('jeu', 'RPG') })],
    ['action-aventure', 'Action-aventure', '🗡️', F({ categories: ['jeu-video'], tags: genre('jeu', 'Action-aventure') })],
    ['plateforme', 'Plateforme', '🍄', F({ categories: ['jeu-video'], tags: genre('jeu', 'Plateforme') })],
    ['monde-ouvert', 'Monde ouvert', '🌍', F({ categories: ['jeu-video'], tags: genre('jeu', 'Monde ouvert') })],
    ['jeux-japonais', 'Jeux japonais', '🎌', F({ categories: ['jeu-video'], tags: tags('japonais') })],
    ['independants', 'Jeux indépendants', '🌱', F({ categories: ['jeu-video'], tags: tags('indépendant') })],
    ['multijoueur', 'Multijoueur', '👾', F({ categories: ['jeu-video'], tags: tags('multijoueur', 'party game') })],
    ['jv-fantasy', 'Fantasy', '🧝', F({ categories: ['jeu-video'], tags: tags('fantasy') })],
    ['jv-famille', 'Jeux pour toute la famille', '👨‍👩‍👧', F({ categories: ['jeu-video'], tags: tags('famille') })],
  ]),
];

FAMILIES.find((f) => f.id === 'chansons')!.themes.unshift(DANS_CHANSONS);

/** Tous les thèmes de BlindBuzz, à plat */
export const THEMES: Theme[] = FAMILIES.flatMap((f) => f.themes);

/** Familles affichées : en TimeBuzz, les objets & monuments d'abord, et pas d'année à part (la réponse serait toujours la même) */
export function familiesFor(time: boolean): ThemeFamily[] {
  if (!time) return FAMILIES;
  return [TIME_FAMILY, ...FAMILIES.filter((f) => f !== YEAR_FAMILY).map((f) => (f.themes.includes(DANS_CHANSONS) ? { ...f, themes: f.themes.filter((t) => t !== DANS_CHANSONS) } : f))];
}

/** Nombre minimum de musiques pour qu'un thème soit proposé (demande de Gabin : plus de 50 musiques différentes) */
export const MIN_THEME_TRACKS = 50;

export function themeCount(theme: Theme, bank: Track[]): number {
  return bank.filter((t) => matches(t, theme.filters)).length;
}
