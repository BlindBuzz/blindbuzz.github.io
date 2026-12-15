import { useState } from 'react';
import { CATEGORIES, CATEGORY_LIST, DIFFICULTIES, useBank } from '../bank';
import { CardView } from '../components/common';
import { applyBankFilter, EMPTY_BANK_FILTER, FilterBar, TrackRow, usePreviewId } from '../components/TrackBits';
import type { Track } from '../types';
import { bankUrl } from '../bank';
import { Nav } from './Library';

/** Consulter la banque d'extraits : écouter, voir la fiche, vérifier les infos */
export function BankPage() {
  const { bank } = useBank();
  const [filter, setFilter] = useState(EMPTY_BANK_FILTER);
  const [open, setOpen] = useState<Track | null>(null);
  const playing = usePreviewId();
  const tracks = bank?.tracks ?? [];
  const list = applyBankFilter(tracks, filter);
  const demoOnly = tracks.length > 0 && tracks.every((t) => t.demo);

  return (
    <div className="app lib">
      <Nav active="bank" />
      <div className="page col">
        <div className="row section-head">
          <h2 className="grow">📚 Banque d'extraits</h2>
          {bank?.updated && <span className="muted small">mise à jour le {new Date(bank.updated).toLocaleDateString('fr-FR')}</span>}
        </div>
        {demoOnly && <div className="card warn-card">🧪 Pour l'instant, la banque ne contient que des <b>extraits de démonstration</b> (mélodies synthétisées) pour tester le site. La vraie banque sera construite à partir des vidéos de blind test.</div>}
        <div className="stat-row">
          {CATEGORY_LIST.map((c) => {
            const n = tracks.filter((t) => t.category === c).length;
            return n ? <div key={c} className="stat" style={{ ['--cat' as string]: CATEGORIES[c].color }}><span>{CATEGORIES[c].emoji}</span><b>{n}</b><small>{CATEGORIES[c].plural}</small></div> : null;
          })}
          {([1, 2, 3] as const).map((d) => <div key={d} className="stat"><span>{DIFFICULTIES[d].stars}</span><b>{tracks.filter((t) => t.difficulty === d).length}</b><small>{DIFFICULTIES[d].label}</small></div>)}
        </div>
        <FilterBar value={filter} onChange={setFilter} tracks={tracks} />
        <div className="track-list tall">
          {list.map((t) => (
            <TrackRow key={t.id} t={t} playing={playing === t.id}>
              <button className="btn btn-sm" onClick={() => setOpen(t)}>Fiche</button>
            </TrackRow>
          ))}
          {bank && !list.length && <p className="muted">Aucun extrait.</p>}
        </div>
      </div>
      {open && (
        <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div className="modal wide pop col">
            <CardView card={{ title: open.title, category: open.category, difficulty: open.difficulty, year: open.year, song: open.song, artist: open.artist, detail: open.detail, credit: open.credit, cover: open.cover ? bankUrl(open.cover) : undefined }} big />
            <div className="muted small">
              <div>Identifiant : <code>{open.id}</code>{open.audio ? <> · fichier <code>{open.audio}</code></> : ' · sans musique'}{open.start ? ` à ${open.start} s` : ''}</div>
              {open.aliases?.length ? <div>Réponses acceptées aussi : {open.aliases.join(', ')}</div> : null}
              {open.franchise && <div>Saga : {open.franchise}</div>}
              {open.genres?.length ? <div>Genres : {open.genres.join(', ')}</div> : null}
              <div>
                Difficulté : {DIFFICULTIES[open.difficulty].label}
                {open.baseDifficulty && open.baseDifficulty !== open.difficulty ? ` (au départ ${DIFFICULTIES[open.baseDifficulty].label.toLowerCase()}, corrigée par vos parties)` : ''}
                {open.popularity !== undefined ? ` · popularité ${open.popularity}/100 dans sa catégorie` : ''}
              </div>
              {open.tags?.length ? <div>Mots-clés : {open.tags.join(', ')}</div> : null}
              {open.source && <div>Source : {open.source.video} à {Math.floor(open.source.at / 60)} min {Math.round(open.source.at % 60)} s</div>}
            </div>
            <div className="row"><span className="spacer" /><button className="btn" onClick={() => setOpen(null)}>Fermer</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
