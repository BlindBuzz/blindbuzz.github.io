// La liste des mini-jeux d'ApéroBuzz : c'est ici qu'on en ajoute un.
import type { ComponentType } from 'react';
import type { JeuProps } from './ui';
import { Curseur, Films, Intrus, Jumeaux } from './games/Bluff';
import { ActionVerite, Jamais, Preferes, QuiDeNous, Roue, Tournee, Tribunal } from './games/Cartes';
import { Cercle, Debout, Derby, PlusMoins } from './games/Hasard';
import { Bombe, Chrono, Encheres, MotInterdit, Trois } from './games/Vite';

export interface Jeu {
  id: string; nom: string; emoji: string; accroche: string; min: number; regles: string[];
  /** l'écran passe de main en main : un téléphone est plus pratique que l'ordinateur */
  passe?: boolean;
  /** ce que les téléphones apportent quand la salle est ouverte */
  tel?: string;
  C: ComponentType<JeuProps>;
}
export interface Famille { nom: string; jeux: Jeu[] }

export const FAMILLES_APERO: Famille[] = [
  { nom: 'Les grands jeux', jeux: [
    { id: 'tournee', nom: 'La Tournée', emoji: '🍻', accroche: 'Défis, duels, votes et règles qui durent', min: 3, C: Tournee,
      regles: ['Posez l\'écran au milieu et touchez la carte pour passer à la suivante.', "Chaque carte dit qui joue et ce qu'il risque.", 'Les règles vertes restent actives jusqu\'à la carte « Fin de la règle » ; elles sont rappelées en bas.', 'Si la page se ferme, la partie reprend où elle en était.'] },
    { id: 'debout', nom: 'Le Dernier Debout', emoji: '👑', accroche: 'Quatre vies, une seule personne survit', min: 3, C: Debout,
      regles: ['Chacun commence avec 4 vies.', 'Chaque épreuve désigne quelqu\'un qui perd une vie : touchez son prénom.', 'Si la partie traîne, la mort subite retire 2 vies d\'un coup.', 'La dernière personne en vie gagne.'] },
    { id: 'roue', nom: 'La Roue', emoji: '🎡', accroche: 'On tourne, on assume', min: 2, C: Roue,
      regles: ['Chacun son tour, on tourne la roue et on applique la case.', '« Double ou rien » : on retourne, et l\'effet suivant compte double.'] },
  ] },
  { nom: 'Se dévoiler', jeux: [
    { id: 'jamais', tel: "réponses anonymes", nom: "Je n'ai jamais", emoji: '🙈', accroche: "Qui l'a déjà fait ?", min: 2, C: Jamais, regles: ['Lisez la phrase à voix haute.', "Les personnes qui l'ont déjà fait prennent la pénalité."] },
    { id: 'qui', tel: "votes secrets", nom: 'Qui de nous', emoji: '👉', accroche: 'À trois, tout le monde pointe', min: 3, C: QuiDeNous, regles: ['Lisez la question, lancez le 3, 2, 1, puis pointez tous en même temps.', 'La personne la plus désignée prend la pénalité.'] },
    { id: 'preferes', tel: "votes secrets", nom: 'Tu préfères', emoji: '⚖️', accroche: 'Deux camps, la minorité trinque', min: 3, C: Preferes, regles: ['Chacun touche son camp sur l\'écran.', 'Quand tout le monde a voté, la minorité prend la pénalité et s\'explique.'] },
    { id: 'verite', nom: 'Action ou vérité', emoji: '🔥', accroche: 'Le classique', min: 2, C: ActionVerite, regles: ['Chacun son tour, on choisit action ou vérité.', 'On peut toujours refuser, contre une pénalité.'] },
    { id: 'tribunal', tel: "le jury vote en secret", nom: 'Le Tribunal', emoji: '👨‍⚖️', accroche: 'Accusations absurdes, défense improvisée', min: 3, C: Tribunal, regles: ['Une personne est accusée, une autre accuse : 20 secondes chacune.', 'Le jury vote. Coupable : l\'accusé trinque. Innocent : c\'est l\'accusation.'] },
  ] },
  { nom: 'Vite, vite', jeux: [
    { id: 'bombe', nom: 'La Bombe', emoji: '💣', accroche: 'Réponds et passe avant que ça saute', min: 3, passe: true, C: Bombe, regles: ['Donnez une réponse de la catégorie, puis passez l\'écran ou un objet.', 'La mèche est secrète : entre 18 et 55 secondes.', 'La personne qui tient la bombe à l\'explosion prend la pénalité.'] },
    { id: 'trois', nom: '3 en 5 secondes', emoji: '⏱️', accroche: 'Trois réponses, zéro réflexion', min: 2, C: Trois, regles: ['Le chrono part dès que la question s\'affiche : 2 secondes pour lire, 5 pour répondre.', 'Le groupe juge si les réponses comptent.'] },
    { id: 'encheres', nom: 'Les Enchères', emoji: '📣', accroche: '« Je peux en citer huit ! »', min: 2, C: Encheres, regles: ['Deux personnes surenchérissent sur le nombre de réponses.', 'Quand l\'une dit « prouve-le ! », l\'autre a 30 secondes.'] },
    { id: 'motinterdit', nom: 'Mot interdit', emoji: '🤐', accroche: 'Faire deviner sans dire les mots évidents', min: 4, passe: true, C: MotInterdit, regles: ['Deux équipes, tirées au sort, trois passages chacune.', '45 secondes pour faire deviner un maximum de mots.', 'Un mot interdit prononcé retire un point.'] },
    { id: 'chrono', tel: "tous en même temps", nom: 'Chrono aveugle', emoji: '🕶️', accroche: 'Arrête-toi pile à la bonne seconde', min: 2, C: Chrono, regles: ['Chacun lance le chrono caché et l\'arrête quand il pense être à la bonne durée.', 'Le plus précis distribue, le plus loin prend la pénalité.'] },
  ] },
  { nom: 'Bluff et complicité', jeux: [
    { id: 'intrus', tel: "mot secret sur chaque téléphone", nom: "L'Intrus", emoji: '🎭', accroche: 'Une personne a un autre mot que vous', min: 3, passe: true, C: Intrus, regles: ['L\'écran passe de main en main : chacun lit son mot en secret.', 'Chacun donne un indice d\'un mot, puis on vote.', 'Le groupe gagne si l\'intrus est éliminé, l\'intrus gagne s\'il reste autant d\'intrus que d\'innocents.'] },
    { id: 'curseur', tel: "chacun devine en secret", nom: 'Le Curseur', emoji: '🎚️', accroche: 'De 1 à 10, à quel point ?', min: 3, passe: true, C: Curseur, regles: ['Une personne voit un nombre secret et donne un exemple qui correspond.', 'Le groupe devine le nombre.'] },
    { id: 'jumeaux', tel: "réponses écrites en secret", nom: 'Les Jumeaux', emoji: '👯', accroche: 'Dire la même chose en même temps', min: 2, C: Jumeaux, regles: ['Deux personnes répondent en même temps, à la fin du décompte.', 'Même réponse : elles distribuent. Sinon, elles trinquent.'] },
    { id: 'films', tel: "buzzer sur chaque téléphone", nom: 'Films mal racontés', emoji: '🎬', accroche: 'Vrai film, très mauvais résumé', min: 2, C: Films, regles: ['Lisez le résumé à voix haute.', 'La première personne qui trouve le film distribue.'] },
  ] },
  { nom: 'Cartes et hasard', jeux: [
    { id: 'cercle', nom: 'Le Cercle', emoji: '🃏', accroche: 'Une carte, une règle, quatre rois', min: 2, C: Cercle, regles: ['Chacun son tour, on tire une carte et on applique sa règle.', 'Le quatrième roi met fin à la partie.'] },
    { id: 'plusmoins', nom: 'Plus ou moins', emoji: '🔼', accroche: 'La prochaine sera plus haute ?', min: 2, C: PlusMoins, regles: ['Devinez si la carte suivante est plus haute ou plus basse.', 'Plus la série est longue, plus l\'erreur coûte cher.', 'À partir de 3 bonnes réponses, on peut passer la main et distribuer.'] },
    { id: 'derby', nom: 'Le Grand Derby', emoji: '🏇', accroche: 'Pariez sur un canard', min: 2, C: Derby, regles: ['Chacun mise sur un coureur.', 'Quand tous les coureurs ont passé une ligne, l\'un d\'eux trébuche et recule.', 'Les gagnants distribuent le double de leur mise, les autres la prennent.'] },
  ] },
];
export const JEUX_APERO = FAMILLES_APERO.flatMap((f) => f.jeux);
