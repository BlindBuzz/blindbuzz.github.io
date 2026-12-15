import { useEffect, useState, type ReactNode } from 'react';
import { bankUrl, CATEGORIES, CATEGORY_LIST, DIFFICULTIES, normalize } from '../bank';
import { fmtYear } from '../game/rules';
import type { Category, Difficulty, Track } from '../types';

// ---------- écoute d'un extrait dans l'éditeur / la banque (un seul à la fois) ----------
let previewEl: HTMLAudioElement | null = null;
let previewId = '';
const subs = new Set<(id: string) => void>();
function setPreview(id: string) { previewId = id; subs.forEach((f) => f(id)); }

export function togglePreview(t: Track) {
  if (!t.audio) return; // objets & monuments : pas de musique
  if (previewEl && previewId === t.id) { previewEl.pause(); setPreview(''); return; }
  previewEl?.pause();
  previewEl = new Audio(bankUrl(t.audio));
  previewEl.currentTime = t.start ?? 0;
  previewEl.volume = 0.8;
  previewEl.onended = () => setPreview('');
  void previewEl.play().catch(() => setPreview(''));
  setPreview(t.id);
}
export function stopPreview() { previewEl?.pause(); setPreview(''); }

export function usePreviewId() {
  const [id, setId] = useState(previewId);
  useEffect(() => { subs.add(setId); return () => { subs.delete(setId); stopPreview(); }; }, []);
  return id;
}

// ---------- une ligne d'extrait ----------
export function TrackRow({ t, playing, children, dim, index }: { t: Track; playing: boolean; children?: ReactNode; dim?: boolean; index?: number }) {
  const cat = CATEGORIES[t.category] ?? CATEGORIES.autre;
  return (
    <div className={`track-row ${dim ? 'dim' : ''}`} style={{ ['--cat' as string]: cat.color }}>
      {index !== undefined && <span className="tr-idx">{index + 1}</span>}
      {t.audio ? <button className={`tr-play ${playing ? 'on' : ''}`} onClick={() => togglePreview(t)} title="Écouter l'extrait">{playing ? '■' : '▶'}</button> : <span className="tr-play" aria-hidden style={{ visibility: 'hidden' }} />}
      <div className="tr-cover">{t.cover ? <img src={bankUrl(t.cover)} alt="" loading="lazy" /> : <span>{cat.emoji}</span>}</div>
      <div className="tr-main">
        <div className="tr-title">
          {t.title}{t.year ? <small> · {fmtYear(t.year)}</small> : null}
          {t.themes && t.themes > 1 ? <span className="mini-badge" title="Plusieurs morceaux différents de cette œuvre sont dans la banque">🎼 {t.themes} thèmes</span> : null}
          {t.check ? <span className="mini-badge warn-badge" title="Titre reconnu sans être lu à l'écran : à vérifier">à vérifier</span> : null}
        </div>
        <div className="tr-sub">{cat.emoji} {cat.label}{t.detail ? ` · ${t.detail}` : ''}{t.song ? ` · ♪ ${t.song}` : ''}{t.artist ? ` — ${t.artist}` : ''}{t.demo ? ' · démo' : ''}</div>
        {t.genres?.length ? <div className="tr-genres">{t.genres.slice(0, 3).map((g) => <span key={g} className="genre-tag">{g}</span>)}</div> : null}
      </div>
      <span className="stars small" title={DIFFICULTIES[t.difficulty].label}>{DIFFICULTIES[t.difficulty].stars}</span>
      {children}
    </div>
  );
}

// ---------- filtres de la banque ----------
export interface BankFilter { q: string; cats: Category[]; diffs: Difficulty[]; genres?: string[] }
export const EMPTY_BANK_FILTER: BankFilter = { q: '', cats: [], diffs: [], genres: [] };

export function applyBankFilter(tracks: Track[], f: BankFilter): Track[] {
  const q = normalize(f.q);
  return tracks.filter((t) => (!f.cats.length || f.cats.includes(t.category))
    && (!f.diffs.length || f.diffs.includes(t.difficulty))
    && (!f.genres?.length || f.genres.some((g) => t.genres?.includes(g)))
    && (!q || normalize([t.title, t.song, t.artist, t.franchise, ...(t.aliases ?? []), ...(t.tags ?? []), String(t.year ?? '')].join(' ')).includes(q)));
}

export function FilterBar({ value: f, onChange, tracks }: { value: BankFilter; onChange: (f: BankFilter) => void; tracks: Track[] }) {
  const toggle = <T,>(arr: T[], x: T) => (arr.includes(x) ? arr.filter((y) => y !== x) : [...arr, x]);
  const counts = new Map<Category, number>();
  tracks.forEach((t) => counts.set(t.category, (counts.get(t.category) ?? 0) + 1));
  const gc = new Map<string, number>();
  tracks.filter((t) => !f.cats.length || f.cats.includes(t.category)).forEach((t) => t.genres?.forEach((g) => gc.set(g, (gc.get(g) ?? 0) + 1)));
  // un genre coché reste visible même si on change de catégorie (pour pouvoir le décocher)
  (f.genres ?? []).forEach((g) => { if (!gc.has(g)) gc.set(g, 0); });
  const genreCounts = [...gc].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return (
    <div className="col filter-bar">
      <input className="input" placeholder="🔎 Chercher un titre, une saga, un compositeur, une année…" value={f.q} onChange={(e) => onChange({ ...f, q: e.target.value })} />
      <div className="chips">
        {CATEGORY_LIST.filter((c) => counts.get(c)).map((c) => (
          <button key={c} className={`chip-btn ${f.cats.includes(c) ? 'on' : ''}`} style={{ ['--cat' as string]: CATEGORIES[c].color }} onClick={() => onChange({ ...f, cats: toggle(f.cats, c) })}>
            {CATEGORIES[c].emoji} {CATEGORIES[c].plural} <small>{counts.get(c)}</small>
          </button>
        ))}
        <span className="sep" />
        {([1, 2, 3] as Difficulty[]).map((d) => (
          <button key={d} className={`chip-btn ${f.diffs.includes(d) ? 'on' : ''}`} onClick={() => onChange({ ...f, diffs: toggle(f.diffs, d) })}>
            {DIFFICULTIES[d].stars} {DIFFICULTIES[d].label}
          </button>
        ))}
      </div>
      {/* Genres des catégories choisies (ou de toute la banque), du plus fourni au moins fourni */}
      {genreCounts.length > 0 && (
        <div className="chips genre-chips">
          <span className="muted small">Genres :</span>
          {genreCounts.map(([g, n]) => (
            <button key={g} className={`chip-btn small-chip ${f.genres?.includes(g) ? 'on' : ''}`} onClick={() => onChange({ ...f, genres: toggle(f.genres ?? [], g) })}>
              {g} <small>{n}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
