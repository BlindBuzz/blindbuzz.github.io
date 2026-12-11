import { useRef, useState } from 'react';
import { CATEGORIES, useBank } from '../bank';
import { go, Modal, getPhoneUrlSetting, setPhoneUrlSetting } from '../components/common';
import { TrackRow, usePreviewId } from '../components/TrackBits';
import { describe, parseRequest, pickTracks, type Request } from '../generate';
import { deleteTest, EMPTY_FILTERS, exportTests, importTests, lastSettings, listTests, newTest, saveTest, setTempShared } from '../storage';
import type { BlindTest, Track } from '../types';

const EXAMPLES = [
  'Films et séries difficile',
  'Dessins animés facile, 15 musiques',
  'Jeux vidéo années 2000',
  'Un peu de tout, sans fin',
  'Animés et jeux vidéo, 30 musiques',
];

export function Nav({ active }: { active: 'tests' | 'bank' }) {
  const { bank } = useBank();
  const [settings, setSettings] = useState(false);
  return (
    <div className="toolbar">
      <a className="logo" href="#/host">Buzz<b>ik</b></a>
      <button className={`btn btn-ghost ${active === 'tests' ? 'active' : ''}`} onClick={() => go('/host')}>🎵 Mes blind tests</button>
      <button className={`btn btn-ghost ${active === 'bank' ? 'active' : ''}`} onClick={() => go('/banque')}>📚 Banque{bank ? ` (${bank.tracks.length})` : ''}</button>
      <span className="spacer" />
      <button className="btn btn-ghost" onClick={() => setSettings(true)} title="Réglages">⚙️</button>
      {settings && <SettingsModal onClose={() => setSettings(false)} />}
    </div>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState(getPhoneUrlSetting);
  return (
    <Modal onClose={onClose}>
      <h2>Réglages</h2>
      <label className="field">
        <span>Adresse pour les téléphones (QR code)</span>
        <input className="input" placeholder="automatique" value={url} onChange={(e) => setUrl(e.target.value)} />
        <small className="muted">Laisse vide : sur ce PC, le QR code donne l'adresse du PC sur le Wi-Fi. À remplir si le site est publié en ligne (ex. https://….github.io/buzzik/).</small>
      </label>
      <div className="row"><span className="spacer" /><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" onClick={() => { setPhoneUrlSetting(url.trim()); onClose(); }}>Enregistrer</button></div>
    </Modal>
  );
}

export function LibraryPage() {
  const { bank, byId } = useBank();
  const [tests, setTests] = useState(listTests);
  const refresh = () => setTests(listTests());
  const file = useRef<HTMLInputElement>(null);

  return (
    <div className="app lib">
      <Nav active="tests" />
      <div className="page col">
        <Generator tracks={bank?.tracks ?? []} />

        <div className="row section-head">
          <h2 className="grow">Mes blind tests</h2>
          <button className="btn" onClick={() => file.current?.click()}>📥 Importer</button>
          {tests.length > 0 && <button className="btn" onClick={() => exportTests(tests)}>📤 Tout exporter</button>}
          <button className="btn btn-primary" onClick={() => { const t = newTest({ settings: lastSettings() }); saveTest(t); go(`/edit/${t.id}`); }}>＋ Nouveau</button>
          <input ref={file} type="file" accept=".json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) { try { const n = await importTests(f); alert(`${n} blind test${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}.`); } catch { alert('Fichier illisible.'); } refresh(); }
            e.target.value = '';
          }} />
        </div>
        {!tests.length && <p className="muted">Aucun blind test enregistré. Génère-en un au-dessus, ou crée le tien avec « Nouveau ».</p>}
        <div className="test-grid">
          {tests.map((t) => {
            const n = t.trackIds.filter((id) => byId.has(id)).length;
            const cats = [...new Set(t.trackIds.map((id) => byId.get(id)?.category).filter(Boolean))] as Track['category'][];
            return (
              <div key={t.id} className="test-card card">
                <div className="tc-cats">{cats.slice(0, 5).map((c) => <span key={c}>{CATEGORIES[c].emoji}</span>)}{t.infinite && <span>∞</span>}</div>
                <h3>{t.name}</h3>
                <div className="muted small">{t.infinite ? `Sans fin · ${describe(t.infinite, 0)}` : `${n} musique${n > 1 ? 's' : ''}`} · {t.settings.mode === 'buzzer' ? '🔴 Buzzer' : '⌨️ Écrit'}</div>
                <div className="row">
                  <button className="btn btn-primary" disabled={!n && !t.infinite} onClick={() => go(`/run/${t.id}`)}>▶ Jouer</button>
                  <button className="btn" onClick={() => go(`/edit/${t.id}`)}>✏️ Modifier</button>
                  <span className="spacer" />
                  <button className="btn btn-ghost icon-btn" title="Exporter" onClick={() => exportTests([t])}>📤</button>
                  <button className="btn btn-ghost icon-btn" title="Supprimer" onClick={() => { if (confirm(`Supprimer « ${t.name} » ?`)) { deleteTest(t.id); refresh(); } }}>🗑</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------- générateur à la demande ----------
function Generator({ tracks }: { tracks: Track[] }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState<{ req: Request; tracks: Track[]; warning?: string } | null>(null);
  const playing = usePreviewId();

  const run = (t = text) => {
    if (!t.trim()) return;
    const req = parseRequest(t, tracks);
    const pick = pickTracks(tracks, req.filters, req.infinite ? 10 : req.count);
    setRes({ req, tracks: pick.tracks, warning: pick.warning });
  };

  const build = (): BlindTest => {
    const name = text.trim().replace(/^(je veux |fais[- ]moi |genere |un |une )+/i, '').replace(/^blind ?test /i, '') || 'Blind test';
    return newTest({
      name: `Blind test ${name.charAt(0).toLowerCase()}${name.slice(1)}`.slice(0, 60),
      trackIds: res!.req.infinite ? [] : res!.tracks.map((t) => t.id),
      infinite: res!.req.infinite ? res!.req.filters : undefined,
      prompt: text.trim(),
      settings: lastSettings(),
    });
  };

  return (
    <div className="card generator glass">
      <h2>✨ Générer un blind test</h2>
      <form className="gen-form" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input className="input input-big" placeholder="Ex. : « Je veux un blind test films et séries difficile »" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary btn-big" disabled={!text.trim() || !tracks.length}>Générer</button>
      </form>
      <div className="chips">
        {EXAMPLES.map((ex) => <button key={ex} className="chip-btn" onClick={() => { setText(ex); run(ex); }}>{ex}</button>)}
        <button className="chip-btn" onClick={() => {
          const t = newTest({ name: 'Partie sans fin (tout)', infinite: { ...EMPTY_FILTERS }, settings: lastSettings() });
          setTempShared(t);
          go(`/run/${t.id}`);
        }}>🎲 Partie sans fin, tout mélangé</button>
      </div>
      {!tracks.length && <p className="warn">La banque est vide pour l'instant : il faut d'abord y ajouter des extraits.</p>}
      {res && (
        <div className="gen-result col">
          <div className="row">
            <b className="grow">Compris : {res.req.summary}</b>
            <button className="btn" onClick={() => run()}>🔀 Regénérer</button>
          </div>
          {res.warning && <p className="warn">{res.warning}</p>}
          {res.tracks.length > 0 && (
            <>
              <div className="gen-list">
                {res.tracks.slice(0, res.req.infinite ? 5 : 200).map((t, i) => <TrackRow key={t.id} t={t} index={i} playing={playing === t.id} />)}
                {res.req.infinite && <p className="muted small">… et ainsi de suite, tirées au sort pendant la partie.</p>}
              </div>
              <div className="row">
                <button className="btn btn-primary btn-big" onClick={() => { const t = build(); setTempShared(t); go(`/run/${t.id}`); }}>▶ Jouer maintenant</button>
                <button className="btn" onClick={() => { const t = build(); saveTest(t); go(`/edit/${t.id}`); }}>💾 Enregistrer et modifier</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
