import { useMemo, useRef, useState } from 'react';
import { filtersFor, setApp, settingsFor, useApp } from '../appMode';
import { CATEGORIES, CATEGORY_LIST, useBank } from '../bank';
import { MIN_THEME_TRACKS, THEMES, TIME_THEMES, themeCount, type Theme } from '../themes';
import { go, Modal, getPhoneUrlSetting, setPhoneUrlSetting } from '../components/common';
import { cssVars, tilt } from '../components/fx';
import { TrackRow, usePreviewId } from '../components/TrackBits';
import { describe, parseRequest, pickTracks, type Request } from '../generate';
import { deleteTest, EMPTY_FILTERS, exportTests, importTests, lastSettings, listTests, newTest, saveTest, setTempShared } from '../storage';
import { getSoiree, resetSoiree } from '../soiree';
import { isTime, MODE_LISTEN, type BlindTest, type Filters, type GameMode, type Track } from '../types';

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
  const app = useApp();
  return (
    <div className="toolbar">
      <a className="logo" href="#/host">{app === 'time' ? 'Time' : 'Blind'}<b>Buzz</b></a>
      <button className="btn btn-sm app-switch" onClick={() => setApp(app === 'time' ? 'blind' : 'time')}
        title={app === 'time' ? 'Passer à BlindBuzz : on cherche le titre de la musique' : "Passer à TimeBuzz : on cherche l'année de sortie"}>
        {app === 'time' ? '🎵 BlindBuzz' : '⏱️ TimeBuzz'} ⇄
      </button>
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
        <small className="muted">Laisse vide : sur ce PC, le QR code donne l'adresse du PC sur le Wi-Fi. À remplir si le site est publié en ligne (ex. https://blindbuzz.github.io/).</small>
      </label>
      <div className="row"><span className="spacer" /><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" onClick={() => { setPhoneUrlSetting(url.trim()); onClose(); }}>Enregistrer</button></div>
    </Modal>
  );
}

export function LibraryPage() {
  const { bank, byId } = useBank();
  const [all, setTests] = useState(listTests);
  const app = useApp();
  // « Mes blind tests » : seulement ceux du jeu courant (réglage absent = BlindBuzz)
  const tests = all.filter((t) => isTime(t.settings) === (app === 'time'));
  const refresh = () => setTests(listTests());
  const file = useRef<HTMLInputElement>(null);

  return (
    <div className="app lib">
      <Nav active="tests" />
      <div className="page col">
        {app === 'time' && (
          <div className="card time-banner glass">
            <h1>⏱️ Time<b>Buzz</b></h1>
            <p>Ici, <b>l'œuvre est affichée dès le début</b> : il faut trouver <b>l'année de sortie</b> ! Chacun tape une seule année sur son téléphone : plus on est proche, plus on marque.</p>
          </div>
        )}
        <QuickStart tracks={bank?.tracks ?? []} />
        <SoireeCard />
        <Generator tracks={bank?.tracks ?? []} />

        <div className="row section-head">
          <h2 className="grow">Mes blind tests</h2>
          <button className="btn" onClick={() => file.current?.click()}>📥 Importer</button>
          {tests.length > 0 && <button className="btn" onClick={() => exportTests(tests)}>📤 Tout exporter</button>}
          <button className="btn btn-primary" onClick={() => { const t = newTest({ settings: settingsFor(lastSettings()) }); saveTest(t); go(`/edit/${t.id}`); }}>＋ Nouveau</button>
          <input ref={file} type="file" accept=".json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) { try { const n = await importTests(f); alert(`${n} blind test${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}.`); } catch { alert('Fichier illisible.'); } refresh(); }
            e.target.value = '';
          }} />
        </div>
        {!tests.length && <p className="muted">Aucun blind test enregistré. Génère-en un au-dessus, ou crée le tien avec « Nouveau ».</p>}
        <div className="test-grid">
          {tests.map((t, ti) => {
            const n = t.trackIds.filter((id) => byId.has(id)).length;
            const cats = [...new Set(t.trackIds.map((id) => byId.get(id)?.category).filter(Boolean))] as Track['category'][];
            return (
              <div key={t.id} className="test-card card stagger-up" style={cssVars({ '--i': Math.min(ti, 12) })}>
                <div className="tc-cats">{cats.slice(0, 5).map((c) => <span key={c}>{CATEGORIES[c].emoji}</span>)}{t.infinite && <span>∞</span>}</div>
                <h3>{t.name}</h3>
                <div className="muted small">{t.infinite ? `Sans fin · ${describe(t.infinite, 0)}` : `${n} musique${n > 1 ? 's' : ''}`} · {isTime(t.settings) ? '⏱️ Année' : t.settings.mode === 'buzzer' ? '🔴 Buzzer' : '⌨️ Écrit'}</div>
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

// ---------- partie express + thèmes prêts à jouer ----------
const EXPRESS_COUNTS = [10, 20, 30];
const KEY_COUNT = 'buzzik.express.count';
const KEY_MODE = 'buzzik.express.mode';
const KEY_HIDE = 'buzzik.gen.hide';

function QuickStart({ tracks }: { tracks: Track[] }) {
  const app = useApp();
  const time = app === 'time';
  const [count, setCount] = useState<number>(() => {
    const n = Number(localStorage.getItem(KEY_COUNT));
    return EXPRESS_COUNTS.includes(n) ? n : 20;
  });
  const [mode, setMode] = useState<GameMode>(() => (localStorage.getItem(KEY_MODE) === 'ecrit' ? 'ecrit' : 'buzzer'));
  const pickCount = (n: number) => { setCount(n); localStorage.setItem(KEY_COUNT, String(n)); };
  const pickMode = (m: GameMode) => { setMode(m); localStorage.setItem(KEY_MODE, m); };

  const themes = useMemo(
    () => (time ? [...TIME_THEMES, ...THEMES] : THEMES).map((t) => ({ theme: t, n: themeCount({ ...t, filters: filtersFor(t.filters, app) }, tracks) })).filter((x) => x.n >= MIN_THEME_TRACKS),
    [tracks, app, time],
  );

  const settings = () => {
    const s = lastSettings();
    return settingsFor(s.mode === mode ? s : { ...s, mode, listenTime: MODE_LISTEN[mode] }, app);
  };
  const launch = (name: string, base: Filters, n: number, infinite = false) => {
    const filters = filtersFor(base, app);
    const t = infinite
      ? newTest({ name, infinite: filters, settings: settings() })
      : newTest({ name, trackIds: pickTracks(tracks, filters, n).tracks.map((x) => x.id), gen: { filters, count: n }, settings: settings() });
    if (!infinite && !t.trackIds.length) return;
    setTempShared(t);
    go(`/run/${t.id}`);
  };
  const express = () => launch('Partie express', {
    categories: CATEGORY_LIST.filter((c) => c !== 'autre'), difficulties: [1, 2], keywords: [],
  }, count);

  return (
    <>
      <div className="card express glass">
        <button className="btn btn-primary btn-huge express-go" disabled={!tracks.length} onClick={express}>
          ⚡ Partie express <small>{time ? `${count} musiques : trouve l'année !` : `${count} musiques, on y va !`}</small>
        </button>
        <div className="express-opts">
          <div className="seg" role="group" aria-label="Nombre de musiques">
            {EXPRESS_COUNTS.map((n) => <button key={n} className={`seg-btn ${count === n ? 'on' : ''}`} onClick={() => pickCount(n)}>{n}</button>)}
          </div>
          {time
            ? <span className="muted small">⏱️ Chacun tape l'année sur son téléphone</span>
            : (
              <div className="seg" role="group" aria-label="Mode de jeu">
                <button className={`seg-btn ${mode === 'buzzer' ? 'on' : ''}`} onClick={() => pickMode('buzzer')}>🔴 Buzzer</button>
                <button className={`seg-btn ${mode === 'ecrit' ? 'on' : ''}`} onClick={() => pickMode('ecrit')}>⌨️ Écrit</button>
              </div>
            )}
        </div>
      </div>

      {themes.length > 0 && (
        <div className="col">
          <h2>🎯 Thèmes prêts à jouer</h2>
          <div className="theme-grid">
            {themes.map(({ theme, n }, i) => <ThemeCard key={theme.id} i={i} theme={theme} n={n} onPlay={() => launch(theme.name, theme.filters, theme.count ?? 20)} onEndless={() => launch(`${theme.name} (sans fin)`, theme.filters, 0, true)} />)}
          </div>
        </div>
      )}
    </>
  );
}

function ThemeCard({ theme, n, i, onPlay, onEndless }: { theme: Theme; n: number; i: number; onPlay: () => void; onEndless: () => void }) {
  return (
    <div className="theme-card stagger-up" style={{ background: `linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]})`, ...cssVars({ '--i': Math.min(i, 16) }) }} {...tilt}>
      <button className="theme-main" onClick={onPlay} title={`Jouer ${theme.name}`}>
        <span className="theme-emoji">{theme.emoji}</span>
        <b>{theme.name}</b>
        <small>{n} musique{n > 1 ? 's' : ''}</small>
      </button>
      <button className="theme-endless" onClick={onEndless} title="Partie sans fin sur ce thème">∞</button>
    </div>
  );
}

// ---------- classement de la soirée (caché tant qu'aucune partie n'est finie) ----------
function SoireeCard() {
  const [s, setS] = useState(() => getSoiree());
  if (s.games === 0) return null;
  return (
    <div className="card soiree-card glass stagger-up">
      <div className="row">
        <h2 className="grow">🌙 Soirée en cours</h2>
        <span className="muted">{s.games} partie{s.games > 1 ? 's' : ''}</span>
      </div>
      <div className="col" style={{ gap: 6 }}>
        {s.players.slice(0, 5).map((p, i) => (
          <div key={p.key} className="soiree-row" style={cssVars({ '--i': i })}>
            <b>{i + 1}</b><span className="grow">{i === 0 && '👑 '}{p.name}</span>
            <small className="muted">{p.wins} victoire{p.wins > 1 ? 's' : ''}</small>
            <b className="gold">{p.points} pts</b>
          </div>
        ))}
      </div>
      <div className="row">
        <span className="spacer" />
        <button className="btn btn-ghost" onClick={() => { if (confirm('Commencer une nouvelle soirée ? Le classement actuel sera remis à zéro.')) { resetSoiree(); setS(getSoiree()); } }}>Nouvelle soirée</button>
      </div>
    </div>
  );
}

// ---------- générateur à la demande ----------
function Generator({ tracks }: { tracks: Track[] }) {
  const app = useApp();
  const [text, setText] = useState('');
  const [res, setRes] = useState<{ req: Request; tracks: Track[]; warning?: string } | null>(null);
  const playing = usePreviewId();
  // « Pas de spoil » : on n'affiche pas les musiques tirées (seulement combien, et de quelles catégories). Retenu sur ce PC.
  const [hide, setHide] = useState(() => localStorage.getItem(KEY_HIDE) === '1');
  const toggleHide = (v: boolean) => { setHide(v); localStorage.setItem(KEY_HIDE, v ? '1' : '0'); };

  const run = (t = text) => {
    if (!t.trim()) return;
    const parsed = parseRequest(t, tracks);
    const req = { ...parsed, filters: filtersFor(parsed.filters, app) };
    const pick = pickTracks(tracks, req.filters, req.infinite ? 10 : req.count);
    setRes({ req, tracks: pick.tracks, warning: pick.warning });
  };

  const build = (): BlindTest => {
    const name = text.trim().replace(/^(je veux |fais[- ]moi |genere |un |une )+/i, '').replace(/^blind ?test /i, '') || 'Blind test';
    return newTest({
      name: `Blind test ${name.charAt(0).toLowerCase()}${name.slice(1)}`.slice(0, 60),
      trackIds: res!.req.infinite ? [] : res!.tracks.map((t) => t.id),
      infinite: res!.req.infinite ? res!.req.filters : undefined,
      gen: res!.req.infinite ? undefined : { filters: res!.req.filters, count: res!.req.count },
      prompt: text.trim(),
      settings: settingsFor(lastSettings(), app),
    });
  };

  return (
    <div className="card generator glass">
      <h2>✨ Générer un blind test{app === 'time' ? ' (TimeBuzz : on cherche l\'année)' : ''}</h2>
      <form className="gen-form" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input className="input input-big" placeholder="Ex. : « Je veux un blind test films et séries difficile »" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary btn-big" disabled={!text.trim() || !tracks.length}>Générer</button>
      </form>
      <div className="chips">
        {EXAMPLES.map((ex) => <button key={ex} className="chip-btn" onClick={() => { setText(ex); run(ex); }}>{ex}</button>)}
        <button className="chip-btn" onClick={() => {
          const t = newTest({ name: 'Partie sans fin (tout)', infinite: filtersFor({ ...EMPTY_FILTERS }, app), settings: settingsFor(lastSettings(), app) });
          setTempShared(t);
          go(`/run/${t.id}`);
        }}>🎲 Partie sans fin, tout mélangé</button>
      </div>
      <label className="check muted small"><input type="checkbox" checked={hide} onChange={(e) => toggleHide(e.target.checked)} /> 🙈 Cacher les musiques tirées (pas de spoil)</label>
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
              {hide ? (
                <div className="gen-hidden">
                  <div className="gen-hidden-ico">🙈</div>
                  <b>{res.req.infinite ? 'Musiques tirées au sort pendant la partie' : `${res.tracks.length} musique${res.tracks.length > 1 ? 's' : ''} cachée${res.tracks.length > 1 ? 's' : ''}`}</b>
                  {!res.req.infinite && (
                    <div className="chips">
                      {CATEGORY_LIST.map((c) => {
                        const n = res.tracks.filter((t) => t.category === c).length;
                        return n ? <span key={c} className="chip-btn" style={{ cursor: 'default' }}>{CATEGORIES[c].emoji} {CATEGORIES[c].plural} <small>×{n}</small></span> : null;
                      })}
                    </div>
                  )}
                </div>
              ) : (
              <div className="gen-list">
                {res.tracks.slice(0, res.req.infinite ? 5 : 200).map((t, i) => <TrackRow key={t.id} t={t} index={i} playing={playing === t.id} />)}
                {res.req.infinite && <p className="muted small">… et ainsi de suite, tirées au sort pendant la partie.</p>}
              </div>
              )}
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
