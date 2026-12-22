import { useCallback, useMemo, useState } from 'react';
import { useBank } from '../bank';
import type { HostGame } from '../game/engine';
import { familiesFor, type Theme } from '../themes';
import { filtresQuizz, nomPartie, quizzDe } from '../quizz';
import { isQuizz, isTime, type Filters } from '../types';
import { Modal } from './common';
import { QuizzThemes } from './QuizzThemes';
import { ThemeBrowser } from './ThemeBrowser';

/** Nombres de musiques proposés (0 = sans fin) */
const COUNTS = [10, 20, 30, 0];


/** « Changer de thème » : mêmes joueurs, nouvelle liste de musiques (salle d'attente et écran de fin) */
export function ThemeModal({ game, onClose }: { game: HostGame; onClose: () => void }) {
  const { bank } = useBank();
  const tracks = bank?.tracks ?? [];
  const yr = isTime(game.settings); // TimeBuzz : seulement les musiques qui ont une année
  const [count, setCount] = useState(() => {
    const n = game.test.infinite ? 0 : game.test.gen?.count ?? game.state.trackIds.length;
    return COUNTS.includes(n) ? n : 20;
  });
  const families = useMemo(() => familiesFor(yr), [yr]);
  const adapt = useCallback((f: Filters) => (yr ? { ...f, needYear: true } : f), [yr]);

  const choose = (t: Theme) => {
    const c = { name: t.name, filters: adapt(t.filters) };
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

  const quizz = isQuizz(game.settings) ? quizzDe(bank) : null;
  if (quizz) return (
    <Modal onClose={onClose} wide>
      <h2>🎨 Changer de thème</h2>
      <p className="muted small">Les joueurs et le code restent les mêmes ; les scores repartent à zéro.</p>
      <QuizzThemes quizz={quizz} bouton="✔ Choisir" onJouer={(c) => {
        const filters = filtresQuizz(c.themes, c.niveaux);
        const base = { ...game.test, name: nomPartie(quizz, c.themes), prompt: undefined };
        if (!c.nombre) game.switchTest({ ...base, trackIds: [], infinite: filters, gen: undefined });
        else {
          const ids = game.pickFresh(filters, c.nombre);
          if (!ids.length) return;
          game.switchTest({ ...base, trackIds: ids, infinite: undefined, gen: { filters, count: c.nombre } });
        }
        onClose();
      }} />
      <div className="row center-row"><button className="btn" onClick={onClose}>Annuler</button></div>
    </Modal>
  );

  return (
    <Modal onClose={onClose} wide>
      <h2>🎨 Changer de thème</h2>
      <p className="muted small">Les joueurs, le PIN et les réglages restent les mêmes ; les scores repartent à zéro.</p>
      <div className="seg" role="group" aria-label="Nombre de musiques">
        {COUNTS.map((n) => <button key={n} className={`seg-btn ${count === n ? 'on' : ''}`} onClick={() => setCount(n)}>{n === 0 ? '∞' : n}</button>)}
      </div>
      {!bank && <p className="muted">Chargement de la banque…</p>}
      <ThemeBrowser families={families} tracks={tracks} adapt={adapt} onPlay={choose} />
      <div className="row center-row"><button className="btn" onClick={onClose}>Annuler</button></div>
    </Modal>
  );
}
