import { ANNEE, MIN_THEME_TRACKS, themeCount, YEAR_FAMILY, type Theme } from '../themes';
import type { Track } from '../types';

/**
 * Le blind test de l'année, à part et tout en haut (demande de Gabin, 25/12/2026) : un clic = une partie,
 * ou un clic = dans la diapo d'Ouizz (`dansOuizz`).
 */
export function AnneeCarte({ tracks, onChoisir, dansOuizz }: { tracks: Track[]; onChoisir: (t: Theme) => void; dansOuizz?: string }) {
  const [chansons, tout] = YEAR_FAMILY.themes.map((theme) => ({ theme, n: themeCount(theme, tracks) }));
  if (chansons.n < (chansons.theme.min ?? MIN_THEME_TRACKS)) return null;
  return (
    <div className="card annee-carte glass">
      <button className="btn btn-huge annee-go" onClick={() => onChoisir(chansons.theme)}>
        🆕 Blind test {ANNEE} <small>{dansOuizz ?? `${chansons.n} chansons sorties en ${ANNEE}, on y va !`}</small>
      </button>
      {tout.n > chansons.n && (
        <button className="btn" onClick={() => onChoisir(tout.theme)}>Avec aussi les films et les jeux de {ANNEE} <small className="muted">{tout.n}</small></button>
      )}
    </div>
  );
}
