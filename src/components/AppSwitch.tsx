import { getApp, setApp, useApp } from '../appMode';
import { go } from './common';

const JEUX = [
  { id: 'blind', nom: 'BlindBuzz', emoji: '🎵', aide: 'On cherche le titre de la musique' },
  { id: 'time', nom: 'TimeBuzz', emoji: '⏱️', aide: "On cherche l'année de sortie" },
  { id: 'quizz', nom: 'QuizzBuzz', emoji: '🧠', aide: 'Culture générale au buzzer' },
  { id: 'apero', nom: 'ApéroBuzz', emoji: '🍻', aide: 'Mini-jeux de soirée' },
] as const;
/** Onglet montré seulement quand ses questions sont en ligne */
export const QUIZZ_PRET = false;

/** Les quatre jeux du site, en haut de chaque page de l'animateur */
export function AppSwitch({ page }: { page?: 'apero' | 'quizz' }) {
  const app = useApp();
  const ici = page ?? app;
  return (
    <div className="app-tabs" role="tablist" aria-label="Choisir le jeu">
      {JEUX.filter((j) => QUIZZ_PRET || j.id !== 'quizz').map((j) => (
        <button key={j.id} role="tab" aria-selected={ici === j.id} className={`app-tab ${ici === j.id ? 'on' : ''}`} title={j.aide}
          onClick={() => {
            if (j.id === 'apero' || j.id === 'quizz') return go(`/${j.id}`);
            if (getApp() !== j.id) setApp(j.id);
            if (page) go('/host');
          }}>
          <span>{j.emoji}</span> {j.nom}
        </button>
      ))}
    </div>
  );
}
