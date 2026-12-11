import { useEffect, useState, type ReactNode } from 'react';
import { bankUrl, CATEGORIES, CATEGORY_LIST, DIFFICULTIES, normalize } from '../bank';
import type { Category, Difficulty, Track } from '../types';

// ---------- écoute d'un extrait dans l'éditeur / la banque (un seul à la fois) ----------
let previewEl: HTMLAudioElement | null = null;
let previewId = '';
const subs = new Set<(id: string) => void>();
function setPreview(id: string) { previewId = id; subs.forEach((f) => f(id)); }

export function togglePreview(t: Track) {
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
      <button className={`tr-play ${playing ? 'on' : ''}`} onClick={() => togglePreview(t)} title="Écouter l'extrait">{playing ? '■' : '▶'}</button>
      <div className="tr-cover">{t.cover ? <img src={bankUrl(t.cover)} alt="" loading="lazy" /> : <span>{cat.emoji}</span>}</div>
      <div className="tr-main">
        <div className="tr-title">
          {t.title}{t.year ? <small> · {t.year}</small> : null}
          {t.themes && t.themes > 1 ? <span className="mini-badge" title="Plusieurs morceaux différents de cette œuvre sont dans la banque">🎼 {t.themes} thèmes</span> : null}
          {t.check ? <span className="mini-badge warn-badge" title="Titre reconnu sans être lu à l'écran : à vérifier">à vérifier</span> : null}
        </div>
        <div className="tr-sub">{cat.emoji} {cat.label}{t.song ? ` · ♪ ${t.song}` : ''}{t.artist ? ` — ${t.artist}` : ''}{t.demo ? ' · démo' : ''}</div>
      </div>
      <span className="stars small" title={DIFFICULTIES[t.difficulty].label}>{DIFFICULTIES[t.difficulty].stars}</span>
      {children}
    </div>
  );
}

// ---------- filtres de la banque ----------
export interface BankFilter { q: string; cats: Category[]; diffs: Difficulty[] }
export const EMPTY_BANK_FILTER: BankFilter = { q: '', cats: [], diffs: [] };

export function applyBankFilter(tracks: Track[], f: BankFilter): Track[] {
  const q = normalize(f.q);
  return tracks.filter((t) => (!f.cats.length || f.cats.includes(t.category))
    && (!f.diffs.length || f.diffs.includes(t.difficulty))
    && (!q || normalize([t.title, t.song, t.artist, t.franchise, ...(t.aliases ?? []), ...(t.tags ?? []), String(t.year ?? '')].join(' ')).includes(q)));
}

export function FilterBar({ value: f, onChange, tracks }: { value: BankFilter; onChange: (f: BankFilter) => void; tracks: Track[] }) {
  const toggle = <T,>(arr: T[], x: T) => (arr.includes(x) ? arr.filter((y) => y !== x) : [...arr, x]);
  const counts = new Map<Category, number>();
  tracks.forEach((t) => counts.set(t.category, (counts.get(t.category) ?? 0) + 1));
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
    </div>
  );
}
