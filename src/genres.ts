// Genres « grand public » calculés à partir des sous-genres (`tags`) de chaque musique.
// Les sous-genres sont détaillés (« épouvante », « slasher », « jrpg »…) : on les regroupe ici en quelques genres
// lisibles, affichés sur le site (lignes de la banque, fiche, filtre) et compris par le générateur.
import type { Category, Track } from './types';

type Group = 'ecran' | 'jeu' | 'musique';
const G = (name: string, keys: string[]) => ({ name, keys });

export const GENRES: Record<Group, { name: string; keys: string[] }[]> = {
  ecran: [
    G('Drame', ['drame', 'biopic', 'psychologique']),
    G('Comédie', ['comédie', 'humour', 'parodie', 'comédie noire', 'comédie romantique', 'sitcom']),
    G('Action', ['action', 'arts martiaux']),
    G('Aventure', ['aventure', 'pirates']),
    G('Thriller', ['thriller', 'mystère']),
    G('Science-fiction', ['science-fiction', 'espace', 'space opera', 'cyberpunk', 'dystopie', 'extra-terrestres', 'robots', 'voyage dans le temps']),
    G('Romance', ['romance', 'comédie romantique']),
    G('Historique / guerre', ['historique', 'guerre', 'seconde guerre mondiale', 'antiquité', 'moyen âge', 'péplum']),
    G('Policier / enquête', ['policier', 'série policière', 'enquêtes', 'enquête', 'gangster', 'mafia']),
    G('Fantastique', ['fantastique', 'fantasy', 'magie', 'dragons']),
    G('Horreur', ['horreur', 'épouvante', 'zombies', 'slasher', 'found footage', 'fantômes', 'gore']),
    G('Comédie musicale', ['musical', 'comédie musicale', 'danse']),
    G('Super-héros', ['super-héros', 'marvel', 'dc', 'superman', 'batman', 'spider-man']),
    G('Western', ['western']),
    G('Espionnage', ['espionnage', '007']),
    G('Médical', ['série médicale', 'hôpital']),
    G('Post-apocalyptique', ['post-apocalyptique', 'post apocalyptique']),
    G('Sport', ['sport', 'football', 'basket']),
  ],
  jeu: [
    G('Action-aventure', ['action-aventure', 'aventure', 'action']),
    G('RPG', ['rpg', 'jrpg', 'action rpg', 'souls-like']),
    G('Plateforme', ['plateforme', 'metroidvania']),
    G('Tir (FPS/TPS)', ['fps', 'tps', 'battle royale']),
    G('Monde ouvert', ['monde ouvert', 'bac à sable']),
    G('Horreur', ['horreur', 'zombies', 'gothique']),
    G('Stratégie', ['stratégie', 'tour par tour', 'temps réel']),
    G('Survie', ['survie']),
    G('Course', ['course', 'mario kart', 'vitesse']),
    G('Puzzle', ['puzzle']),
    G('Combat', ['combat', 'street fighter', 'super smash bros.']),
    G('Beat them all', ['beat them all', 'hack and slash']),
    G('Simulation', ['simulation']),
    G('Roguelike', ['roguelike']),
    G('Sport', ['sport', 'football', 'esport']),
    G('Party game', ['party game']),
    G('Visual novel', ['visual novel', 'choix']),
    G('Infiltration', ['infiltration']),
    G('Shoot them up', ['shoot them up']),
    G('Cartes', ['cartes']),
    G('Rythme', ['rythme']),
    G('MMO', ['mmo', 'en ligne']),
  ],
  musique: [
    G('Pop', ['pop', 'pop rock', 'synthpop', 'j-pop', 'k-pop', 'britpop']),
    G('Rock', ['rock', 'pop rock', 'rock classique', 'hard rock', 'soft rock', 'rock progressif', 'rock psychédélique', 'grunge', 'glam']),
    G('Variété française', ['variété française', 'chanson française', 'années yéyé']),
    G('Dance / électro', ['dance', 'électro', 'house', 'techno', 'eurodance']),
    G('Rap / hip-hop', ['rap', 'hip-hop', 'rap français']),
    G('R&B / soul', ['r&b', 'soul']),
    G('Ballade', ['ballade']),
    G('Disco / funk', ['disco', 'funk', 'funk rock']),
    G('Latino', ['latino', 'reggaeton']),
    G('Folk / country', ['folk', 'country', 'celtique']),
    G('Reggae', ['reggae']),
    G('Jazz / blues', ['jazz', 'blues']),
    G('Metal / punk', ['metal', 'punk', 'punk rock', 'pop punk']),
  ],
};

const GROUP_OF: Partial<Record<Category, Group>> = { film: 'ecran', serie: 'ecran', 'jeu-video': 'jeu', chanson: 'musique' };

/** Genres d'une musique, dans l'ordre de la liste ci-dessus (les plus courants d'abord). */
export function genresOf(t: Pick<Track, 'category' | 'tags'>): string[] {
  const g = GROUP_OF[t.category];
  if (!g || !t.tags?.length) return [];
  const tags = new Set(t.tags.map((x) => x.toLowerCase()));
  return GENRES[g].filter((x) => x.keys.some((k) => tags.has(k))).map((x) => x.name);
}
