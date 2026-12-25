import { useEffect, useState } from 'react';
import { useBank } from '../bank';
import { go } from '../components/common';
import { SettingsForm } from '../components/SettingsForm';
import { applyBankFilter, EMPTY_BANK_FILTER, FilterBar, TrackRow, usePreviewId } from '../components/TrackBits';
import { describe, shuffle } from '../generate';
import { getTest, rememberSettings, saveTest } from '../storage';
import { isTime, type BlindTest, type Filters } from '../types';
import { Nav } from './Library';

/** Construire son blind test à la main à partir de la banque */
export function EditorPage({ testId }: { testId: string }) {
  const { bank, byId } = useBank();
  const [t, setT] = useState<BlindTest | undefined>(() => getTest(testId));
  const [filter, setFilter] = useState(EMPTY_BANK_FILTER);
  const [drag, setDrag] = useState<number | null>(null);
  const playing = usePreviewId();

  // enregistrement automatique
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => { saveTest(t); rememberSettings(t.settings); }, 300);
    return () => clearTimeout(id);
  }, [t]);

  if (!t) return <div className="page"><p>Ce blind test n'existe plus.</p><button className="btn" onClick={() => go('/host')}>Retour</button></div>;
  const set = (p: Partial<BlindTest>) => setT({ ...t, ...p });
  const chosen = new Set(t.trackIds);
  // les objets & monuments n'existent qu'en TimeBuzz
  const pool = (bank?.tracks ?? []).filter((x) => isTime(t.settings) || x.category !== 'objet');
  const results = applyBankFilter(pool, filter);
  const move = (from: number, to: number) => {
    const ids = [...t.trackIds];
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    set({ trackIds: ids });
  };

  return (
    <div className="app editor">
      <Nav active="tests" />
      <div className="page wide col">
        <div className="row">
          <input className="input input-big grow" value={t.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nom du blind test" />
          <button className="btn btn-primary btn-big" disabled={!t.trackIds.length && !t.infinite} onClick={() => { saveTest(t); go(`/run/${t.id}`); }}>▶ Jouer</button>
        </div>
        {t.infinite && (
          <div className="card warn-card row">
            <span className="grow">∞ Partie sans fin : les musiques sont tirées au sort pendant la partie ({describe(t.infinite, 0)}).</span>
            <button className="btn" onClick={() => set({ infinite: undefined })}>En faire une liste fixe</button>
          </div>
        )}

        <div className="editor-cols">
          <section className="card col">
            <h3>📚 Banque <small className="muted">({results.length})</small></h3>
            <FilterBar value={filter} onChange={setFilter} tracks={pool} />
            <div className="row small">
              <button className="btn btn-sm" disabled={!results.some((x) => !chosen.has(x.id))} onClick={() => set({ trackIds: [...t.trackIds, ...results.filter((x) => !chosen.has(x.id)).map((x) => x.id)] })}>＋ Tout ajouter</button>
            </div>
            <div className="track-list">
              {results.map((x) => (
                <TrackRow key={x.id} t={x} playing={playing === x.id} dim={chosen.has(x.id)}>
                  {chosen.has(x.id)
                    ? <button className="btn btn-sm" onClick={() => set({ trackIds: t.trackIds.filter((id) => id !== x.id) })}>✓</button>
                    : <button className="btn btn-sm btn-primary" onClick={() => set({ trackIds: [...t.trackIds, x.id] })}>＋</button>}
                </TrackRow>
              ))}
              {bank && !bank.tracks.length && <p className="muted">La banque est vide.</p>}
            </div>
          </section>

          <section className="card col">
            <div className="row">
              <h3 className="grow">🎵 Mon blind test <small className="muted">({t.trackIds.length} musiques)</small></h3>
              <button className="btn btn-sm" disabled={t.trackIds.length < 2} onClick={() => set({ trackIds: shuffle(t.trackIds) })}>🔀 Mélanger</button>
              <button className="btn btn-sm btn-ghost" disabled={!t.trackIds.length} onClick={() => { if (confirm('Vider la liste ?')) set({ trackIds: [] }); }}>Vider</button>
            </div>
            <p className="muted small">Glisse les lignes pour changer l'ordre.</p>
            <div className="track-list">
              {t.trackIds.map((id, i) => {
                const x = byId.get(id);
                return (
                  <div key={id} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
                    onDragOver={(e) => { e.preventDefault(); if (drag !== null && drag !== i) { move(drag, i); setDrag(i); } }}
                    className={drag === i ? 'dragging' : ''}>
                    {x
                      ? <TrackRow t={x} index={i} playing={playing === id}><button className="btn btn-sm btn-ghost" onClick={() => set({ trackIds: t.trackIds.filter((y) => y !== id) })}>✕</button></TrackRow>
                      : <div className="track-row dim"><span className="grow">Extrait introuvable ({id})</span><button className="btn btn-sm btn-ghost" onClick={() => set({ trackIds: t.trackIds.filter((y) => y !== id) })}>✕</button></div>}
                  </div>
                );
              })}
              {!t.trackIds.length && <p className="muted">Ajoute des musiques depuis la banque avec ＋.</p>}
            </div>
          </section>
        </div>

        <section className="card col">
          <h3>⚙️ Règles de la partie</h3>
          <SettingsForm value={t.settings} onChange={(s) => {
            // TimeBuzz : les tirages (« Rejouer », partie sans fin) écartent les musiques sans année
            const yr = isTime(s);
            const fix = (f: Filters): Filters => ({ ...f, needYear: yr || undefined });
            set({ settings: s, ...(t.gen ? { gen: { ...t.gen, filters: fix(t.gen.filters) } } : {}), ...(t.infinite ? { infinite: fix(t.infinite) } : {}) });
          }} />
          {isTime(t.settings) && t.trackIds.some((id) => byId.has(id) && (!byId.get(id)?.year || byId.get(id)?.yearDoubt)) && <p className="muted small">⏱️ Les musiques sans année de sortie sûre seront sautées automatiquement pendant la partie.</p>}
        </section>
      </div>
    </div>
  );
}
