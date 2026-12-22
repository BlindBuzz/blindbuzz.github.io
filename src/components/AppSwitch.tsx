import { getApp, setApp, useApp } from '../appMode';
import { go } from './common';

const JEUX = [
  { id: 'blind', nom: 'BlindBuzz', emoji: '🎵', aide: 'On cherche le titre de la musique' },
  { id: 'time', nom: 'TimeBuzz', emoji: '⏱️', aide: "On cherche l'année de sortie" },
  { id: 'apero', nom: 'ApéroBuzz', emoji: '🍻', aide: 'Mini-jeux de soirée' },
] as const;

/** Les trois jeux du site, en haut de chaque page de l'animateur */
export function AppSwitch({ apero }: { apero?: boolean }) {
  const app = useApp();
  const ici = apero ? 'apero' : app;
  return (
    <div className="app-tabs" role="tablist" aria-label="Choisir le jeu">
      {JEUX.map((j) => (
        <button key={j.id} role="tab" aria-selected={ici === j.id} className={`app-tab ${ici === j.id ? 'on' : ''}`} title={j.aide}
          onClick={() => {
            if (j.id === 'apero') return go('/apero');
            if (getApp() !== j.id) setApp(j.id);
            if (apero) go('/host');
          }}>
          <span>{j.emoji}</span> {j.nom}
        </button>
      ))}
    </div>
  );
}
