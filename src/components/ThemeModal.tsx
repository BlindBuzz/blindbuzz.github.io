import { useMemo, useState } from 'react';
import { useBank } from '../bank';
import { matches } from '../generate';
import type { HostGame } from '../game/engine';
import { MIN_THEME_TRACKS, THEMES, TIME_THEMES, themeCount } from '../themes';
import { EMPTY_FILTERS } from '../storage';
import { isTime, type Filters } from '../types';
import { Modal } from './common';
import { cssVars, tilt } from './fx';

/** Nombres de musiques proposés (0 = sans fin) */
const COUNTS = [10, 20, 30, 0];

interface Card { id: string; name: string; emoji: string; colors: [string, string]; filters: Filters; n: number }

/** « Changer de thème » : mêmes joueurs, nouvelle liste de musiques (salle d'attente et écran de fin) */
export function ThemeModal({ game, onClose }: { game: HostGame; onClose: () => void }) {
  const { bank } = useBank();
  const tracks = bank?.tracks ?? [];
  const yr = isTime(game.settings); // TimeBuzz : seulement les musiques qui ont une année
  const [count, setCount] = useState(() => {
    const n = game.test.infinite ? 0 : game.test.gen?.count ?? game.state.trackIds.length;
    return COUNTS.includes(n) ? n : 20;
  });
  const cards = useMemo<Card[]>(() => [
    { id: 'tout', name: 'Tout mélangé', emoji: '🎲', colors: ['#868e96', '#343a40'] as [string, string], filters: yr ? { ...EMPTY_FILTERS, needYear: true } : EMPTY_FILTERS, n: tracks.filter((t) => matches(t, yr ? { ...EMPTY_FILTERS, needYear: true } : EMPTY_FILTERS)).length },
    ...(yr ? [...TIME_THEMES, ...THEMES] : THEMES).map((t) => {
      const filters = yr ? { ...t.filters, needYear: true } : t.filters;
      return { id: t.id, name: t.name, emoji: t.emoji, colors: t.colors, filters, n: themeCount({ ...t, filters }, tracks) };
    }).filter((c) => c.n >= MIN_THEME_TRACKS),
  ], [tracks, yr]);

  const choose = (c: Card) => {
    const base = { ...game.test, name: c.name, prompt: undefined };
    if (count === 0) {
      game.switchTest({ ...base, trackIds: [], infinite: c.filters, gen: undefined });
    } else {
      const ids = game.pickFresh(c.filters, count);
      if (!ids.length) return;
      game.switchTest({ ...base, trackIds: ids, infinite: undefined, gen: { filters: c.filters, count } });
    }
    onClose();
  };

  return (
    <Modal onClose={onClose} wide>
      <h2>🎨 Changer de thème</h2>
      <p className="muted small">Les joueurs, le PIN et les réglages restent les mêmes ; les scores repartent à zéro.</p>
      <div className="seg" role="group" aria-label="Nombre de musiques">
        {COUNTS.map((n) => <button key={n} className={`seg-btn ${count === n ? 'on' : ''}`} onClick={() => setCount(n)}>{n === 0 ? '∞' : n}</button>)}
      </div>
      {!bank && <p className="muted">Chargement de la banque…</p>}
      <div className="theme-grid">
        {cards.map((c, i) => (
          <div key={c.id} className="theme-card stagger-up" style={{ background: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})`, ...cssVars({ '--i': Math.min(i, 16) }) }} {...tilt}>
            <button className="theme-main" onClick={() => choose(c)} title={`Jouer ${c.name}`}>
              <span className="theme-emoji">{c.emoji}</span>
              <b>{c.name}</b>
              <small>{c.n} musique{c.n > 1 ? 's' : ''}</small>
            </button>
          </div>
        ))}
      </div>
      <div className="row center-row"><button className="btn" onClick={onClose}>Annuler</button></div>
    </Modal>
  );
}
