import { useMemo, useRef, useState } from 'react';
import { normalize } from '../bank';
import { MIN_THEME_TRACKS, themeCount, type Theme, type ThemeFamily } from '../themes';
import type { Filters, Track } from '../types';
import { cssVars, tilt } from './fx';

interface Item { theme: Theme; n: number }

/**
 * Thèmes prêts à jouer, rangés par familles (accueil et « Changer de thème »).
 * - « Tous » : une rangée par famille, qui défile de côté (flèches ‹ › sur ordinateur) + « Tout voir ».
 * - Une famille choisie, ou une recherche : toutes ses cartes en grille.
 * Seuls les thèmes d'au moins `MIN_THEME_TRACKS` musiques (ou `theme.min`) sont montrés.
 */
export function ThemeBrowser({ families, tracks, adapt, onPlay, onEndless }: {
  families: ThemeFamily[];
  tracks: Track[];
  /** Filtres réellement utilisés (TimeBuzz : `needYear`) */
  adapt: (f: Filters) => Filters;
  onPlay: (t: Theme) => void;
  onEndless?: (t: Theme) => void;
}) {
  const [fam, setFam] = useState<string>('');
  const [q, setQ] = useState('');
  const groups = useMemo(() => families.map((f) => ({
    family: f,
    items: f.themes.map((theme) => ({ theme, n: themeCount({ ...theme, filters: adapt(theme.filters) }, tracks) })).filter((x) => x.n >= (x.theme.min ?? MIN_THEME_TRACKS)),
  })).filter((g) => g.items.length), [families, tracks, adapt]);

  const total = groups.reduce((s, g) => s + g.items.length, 0);
  if (!total) return null;
  const query = normalize(q);
  const found = query ? groups.flatMap((g) => g.items.filter((x) => normalize(`${x.theme.name} ${g.family.name}`).includes(query))) : [];
  const open = groups.find((g) => g.family.id === fam);
  const card = (x: Item, i: number) => <ThemeCard key={x.theme.id} i={i} item={x} onPlay={onPlay} onEndless={onEndless} />;

  return (
    <div className="col theme-browser">
      <div className="theme-head">
        <h2>🎯 Thèmes prêts à jouer <small className="muted">{total}</small></h2>
        <input className="theme-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Chercher un thème (rock, Disney, années 80…)" />
      </div>
      {!query && (
        <div className="chips theme-chips" role="tablist" aria-label="Familles de thèmes">
          <button className={`chip-btn ${!open ? 'on' : ''}`} onClick={() => setFam('')}>Tous</button>
          {groups.map((g) => (
            <button key={g.family.id} className={`chip-btn ${open === g ? 'on' : ''}`} onClick={() => setFam(open === g ? '' : g.family.id)}>
              {g.family.emoji} {g.family.name} <small>{g.items.length}</small>
            </button>
          ))}
        </div>
      )}
      {query ? (
        found.length ? <div className="theme-grid">{found.map(card)}</div> : <p className="muted">Aucun thème ne correspond. Essaie le générateur plus bas !</p>
      ) : open ? (
        <div className="theme-grid">{open.items.map(card)}</div>
      ) : groups.map((g) => (
        <section key={g.family.id} className="theme-family">
          <div className="theme-family-head">
            <h3>{g.family.emoji} {g.family.name} <small className="muted">{g.items.length} thème{g.items.length > 1 ? 's' : ''}</small></h3>
            {g.items.length > 4 && <button className="btn btn-sm" onClick={() => { setFam(g.family.id); }}>Tout voir ›</button>}
          </div>
          <Row>{g.items.map(card)}</Row>
        </section>
      ))}
    </div>
  );
}

/** Rangée qui défile de côté, avec des flèches pour la souris */
function Row({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="theme-row-wrap">
      <button className="theme-arrow left" onClick={() => scroll(-1)} aria-label="Thèmes précédents">‹</button>
      <div className="theme-row" ref={ref}>{children}</div>
      <button className="theme-arrow right" onClick={() => scroll(1)} aria-label="Thèmes suivants">›</button>
    </div>
  );
}

function ThemeCard({ item: { theme, n }, i, onPlay, onEndless }: { item: Item; i: number; onPlay: (t: Theme) => void; onEndless?: (t: Theme) => void }) {
  return (
    <div className="theme-card stagger-up" style={{ background: `linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]})`, ...cssVars({ '--i': Math.min(i, 16) }) }} {...tilt}>
      <button className="theme-main" onClick={() => onPlay(theme)} title={`Jouer ${theme.name}`}>
        <span className="theme-emoji">{theme.emoji}</span>
        <b>{theme.name}</b>
        <small>{n} musique{n > 1 ? 's' : ''}</small>
      </button>
      {onEndless && <button className="theme-endless" onClick={() => onEndless(theme)} title="Partie sans fin sur ce thème">∞</button>}
    </div>
  );
}
