import { getApp, setApp, useApp } from '../appMode';
import { go } from './common';

export const JEUX = [
  { id: 'blind', nom: 'BlindBuzz', emoji: '🎵', aide: 'On cherche le titre de la musique' },
  { id: 'time', nom: 'TimeBuzz', emoji: '⏱️', aide: "On cherche l'année de sortie" },
  { id: 'quizz', nom: 'QuizzBuzz', emoji: '🧠', aide: 'Culture générale au buzzer' },
  { id: 'pop', nom: 'PopBuzz', emoji: '🍿', aide: 'Une image : écris ce que c\'est avant tout le monde' },
  { id: 'bluff', nom: 'BluffBuzz', emoji: '🎭', aide: 'Invente une fausse réponse et piège les autres' },
  { id: 'draw', nom: 'DrawBuzz', emoji: '🎨', aide: 'Une personne dessine, les autres buzzent' },
  { id: 'mime', nom: 'MimeBuzz', emoji: '🤸', aide: 'En équipes : on parle, un seul mot, puis on mime' },
  { id: 'geo', nom: 'GéoBuzz', emoji: '🌍', aide: 'Des lieux à placer sur la carte et des drapeaux' },
  { id: 'apero', nom: 'ApéroBuzz', emoji: '🍻', aide: 'Mini-jeux de soirée' },
] as const;
/** Onglet montré seulement quand ses questions sont en ligne */
export const QUIZZ_PRET = true;

export type Id = (typeof JEUX)[number]['id'];
/** Tous les jeux du site, en haut de chaque page de l'animateur */
export function AppSwitch({ page }: { page?: Id }) {
  const app = useApp();
  const ici = page ?? app;
  return (
    <div className="app-tabs" role="tablist" aria-label="Choisir le jeu">
      {JEUX.filter((j) => QUIZZ_PRET || j.id !== 'quizz').map((j) => (
        <button key={j.id} role="tab" aria-selected={ici === j.id} className={`app-tab ${ici === j.id ? 'on' : ''}`} title={j.aide}
          onClick={() => {
            if (j.id !== 'blind' && j.id !== 'time') return go(`/${j.id}`);
            if (getApp() !== j.id) setApp(j.id);
            if (page) go('/host');
          }}>
          <span>{j.emoji}</span> {j.nom}
        </button>
      ))}
    </div>
  );
}
