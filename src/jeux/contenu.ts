// Contenus de BluffBuzz, DrawBuzz, MimeBuzz et GéoBuzz. PRIVÉS : livrés avec la banque (clé « jeux », tools/jeux.py), jamais dans le dépôt.

/** [emoji, question avec « … » à la place de la réponse, vraie réponse, 3 leurres, autres réponses acceptées] */
export type LigneBluff = [string, string, string, string[], string[]];
/** [mot, catégorie, niveau 1 à 3] */
export type LigneMot = [string, string, number];
/** [nom, pays affiché à la réponse, latitude, longitude, emoji, genre, niveau 1 à 3] */
export type LigneLieu = [string, string, number, number, string, string, number];

export interface ContenuJeux { v: 1; bluff: LigneBluff[]; dessin: LigneMot[]; mime: LigneMot[]; geo: LigneLieu[] }
