// Contenus de BluffBuzz, DrawBuzz, MimeBuzz et GéoBuzz et PopBuzz. PRIVÉS : livrés avec la banque (clé « jeux », tools/jeux.py), jamais dans le dépôt.

/** [emoji, question avec « … » à la place de la réponse, vraie réponse, 3 leurres, autres réponses acceptées] */
export type LigneBluff = [string, string, string, string[], string[]];
/** [mot, catégorie, niveau 1 à 3, autres réponses acceptées] */
export type LigneMot = [string, string, number, string[]?];
/** [nom, pays affiché à la réponse, latitude, longitude, emoji, genre, niveau 1 à 3] */
export type LigneLieu = [string, string, number, number, string, string, number];

/** PopBuzz : thème, niveau, réponse, autres réponses acceptées, images (« covers/pop-….jpg »), texte affiché, drapeau du site, question particulière, détail montré à la réponse, œuvre (si le même titre existe sous deux noms) */
export interface LignePop { t: string; n: 1 | 2 | 3; r: string; a?: string[]; i?: string[]; x?: string; f?: string; q?: string; d?: string; w?: string }

export interface ContenuJeux { v: 1; bluff: LigneBluff[]; dessin: LigneMot[]; mime: LigneMot[]; geo: LigneLieu[]; pop?: LignePop[] }
