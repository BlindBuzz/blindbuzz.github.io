import { useEffect, useMemo, useRef, useState } from 'react';
import { bankUrl, freshLinks, useBank } from '../bank';
import { sfx, TrackPlayer } from '../audio';
import { CardView, Confetti, go, PlayerChip, QR, Ring, useNow, usePhoneBaseUrl } from '../components/common';
import { SettingsForm } from '../components/SettingsForm';
import { HostGame, type HostView } from '../game/engine';
import { pickTracks } from '../generate';
import type { PubState } from '../net/protocol';
import { getTest, rememberSettings, saveTest, listTests } from '../storage';
import type { BlindTest } from '../types';

const newPin = () => String(Math.floor(100000 + Math.random() * 900000));

export function HostPage({ testId }: { testId: string }) {
  const { bank, byId } = useBank();
  const [test, setTest] = useState<BlindTest | undefined>(() => getTest(testId));
  const [game, setGame] = useState<HostGame | null>(null);
  const [local, setLocal] = useState(false);
  const saved = useMemo(() => HostGame.saved(testId), [testId]);
  const [resumeAsked, setResumeAsked] = useState(!!saved);

  useEffect(() => () => game?.destroy(), [game]);

  if (!test) return <div className="page center"><p>Ce blind test n'existe plus.</p><button className="btn" onClick={() => go('/host')}>Retour</button></div>;
  if (!bank) return <div className="page center muted">Chargement de la banque…</div>;

  const open = (restore?: ReturnType<typeof HostGame.saved>) => {
    sfx.unlock();
    let ids = test.trackIds.filter((id) => byId.has(id));
    if (test.infinite && !ids.length) ids = pickTracks(bank.tracks, test.infinite, 10).tracks.map((t) => t.id);
    const g = new HostGame(test, byId, bank.tracks, { pin: restore?.pin ?? newPin(), local: restore?.local ?? local, trackIds: restore?.trackIds ?? ids, restore });
    g.onSfx = (k) => sfx[k]();
    setGame(g);
  };

  if (resumeAsked && saved) {
    return (
      <div className="app host-setup"><div className="page narrow col">
        <h1>Une partie était en cours</h1>
        <p className="muted">Musique {saved.idx + 1}, {saved.players.length} joueur{saved.players.length > 1 ? 's' : ''}. Les téléphones se reconnecteront tout seuls.</p>
        <div className="row">
          <button className="btn btn-primary btn-big" onClick={() => { setResumeAsked(false); open(saved); }}>▶ Reprendre la partie</button>
          <button className="btn" onClick={() => { HostGame.clearSaved(); setResumeAsked(false); }}>Nouvelle partie</button>
        </div>
      </div></div>
    );
  }

  if (!game) {
    const count = test.infinite ? '∞' : test.trackIds.filter((id) => byId.has(id)).length;
    const update = (t: BlindTest) => {
      setTest(t);
      rememberSettings(t.settings);
      if (listTests().some((x) => x.id === t.id)) saveTest(t);
    };
    return (
      <div className="app host-setup">
        <div className="toolbar"><button className="btn btn-ghost" onClick={() => go('/host')}>← Mes blind tests</button><b className="grow">{test.name}</b></div>
        <div className="page narrow col">
          <h1>Options de la partie</h1>
          <p className="muted">{count} musique{count === 1 ? '' : 's'}{test.prompt ? ` · « ${test.prompt} »` : ''}</p>
          <SettingsForm value={test.settings} onChange={(s) => update({ ...test, settings: s })} />
          <label className="check muted small"><input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} /> Mode test (sans Internet : les « joueurs » sont d'autres onglets de ce navigateur)</label>
          <button className="btn btn-primary btn-big" disabled={count === 0} onClick={() => open()}>🚪 Ouvrir la salle</button>
          {count === 0 && <p className="warn">Ce blind test ne contient aucune musique de la banque.</p>}
        </div>
      </div>
    );
  }
  return <Stage game={game} />;
}

// =====================================================================

function useGame(game: HostGame) {
  const [v, setV] = useState<HostView | null>(null);
  useEffect(() => game.subscribe(setV), [game]);
  return v;
}

function Stage({ game }: { game: HostGame }) {
  const v = useGame(game);
  const player = useRef<TrackPlayer | null>(null);
  const [audioState, setAudioState] = useState<'loading' | 'playing' | 'paused' | 'error'>('paused');
  const [volume, setVolume] = useState(game.settings.volume);
  const [, setLinkTick] = useState(0);
  const phoneBase = usePhoneBaseUrl();

  if (!player.current) {
    player.current = new TrackPlayer();
    player.current.volume = game.settings.volume;
    player.current.onState = (st) => {
      setAudioState(st);
      // lien de la banque en ligne périmé (grand écran resté ouvert, veille) : on le renouvelle et on recharge l'extrait
      if (st === 'error') void freshLinks().then(() => setLinkTick((n) => n + 1));
    };
  }
  useEffect(() => () => player.current?.stop(0), []);
  useEffect(() => player.current?.setVolume(volume), [volume]);

  // ----- pilotage de la musique selon la phase -----
  const phase = v?.s.phase;
  const paused = v?.s.pausedLeft !== undefined;
  const url = v?.track ? bankUrl(v.track.audio) : '';
  const nextUrl = v?.nextTrack ? bankUrl(v.nextTrack.audio) : '';
  useEffect(() => {
    const p = player.current!;
    if (!phase) return;
    if (phase === 'intro' || phase === 'listen' || phase === 'buzz' || phase === 'reveal') {
      p.load(url, v?.track?.start ?? 0);
      const shouldPlay = (phase === 'listen' || phase === 'reveal') && !paused;
      if (shouldPlay && !p.playing) p.play();
      if (!shouldPlay && p.playing) p.pause(phase === 'buzz' ? 120 : 300);
      if (phase === 'reveal' && nextUrl) p.preload(nextUrl);
    } else {
      p.stop();
      if (nextUrl) p.preload(nextUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused, url, v?.s.roundId]);

  // ----- clavier -----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); game.togglePause(); }
      if (e.code === 'ArrowRight') game.skip();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [game]);

  if (!v) return null;
  const { pub } = v;
  const joinUrl = `${phoneBase}#/j/${pub.pin}${v.s.local ? '?l=1' : ''}`;
  const inGame = pub.phase !== 'lobby' && pub.phase !== 'end';

  return (
    <div className={`app stage phase-${pub.phase} mode-${pub.mode}`} data-phase={pub.phase}>
      <div className="stage-bg" />
      <header className="stage-top">
        <div className="logo">Buzz<b>ik</b></div>
        <div className="stage-title">{pub.title}</div>
        {inGame && <div className="stage-count">Musique <b>{pub.idx + 1}</b>{pub.total ? ` / ${pub.total}` : ''}</div>}
        <div className="stage-pin" title={joinUrl}>
          {inGame && <QR text={joinUrl} size={54} />}
          <span>PIN <b className="pin">{pub.pin}</b></span>
          <span className={`net net-${v.net}`} title={v.net === 'online' ? 'Connecté' : 'Connexion…'} />
        </div>
      </header>

      <main className="stage-main">
        {pub.phase === 'lobby' && <Lobby pub={pub} joinUrl={joinUrl} game={game} />}
        {pub.phase === 'intro' && <Intro pub={pub} />}
        {(pub.phase === 'listen' || pub.phase === 'buzz') && <Listen pub={pub} game={game} audioState={audioState} />}
        {pub.phase === 'reveal' && <Reveal pub={pub} />}
        {pub.phase === 'scores' && <Scores pub={pub} />}
        {pub.phase === 'end' && <End pub={pub} game={game} />}
      </main>

      {inGame && (
        <footer className="stage-foot">
          <div className="strip">
            {pub.players.map((p) => (
              <PlayerChip key={p.pid} emoji={p.emoji} name={p.name} score={p.score} dim={!p.on || pub.blocked.includes(p.pid)}
                hot={pub.found.some((f) => f.pid === p.pid) || pub.buzzer?.pid === p.pid}>
                {pub.blocked.includes(p.pid) && <span title="Bloqué pour cette musique">🔒</span>}
                {pub.mode === 'ecrit' && pub.phase === 'listen' && pub.found.some((f) => f.pid === p.pid) && <span>✅</span>}
              </PlayerChip>
            ))}
          </div>
          <div className="controls">
            <button className="btn" onClick={() => game.togglePause()} title="Espace">{paused ? '▶ Reprendre' : '⏸ Pause'}</button>
            <button className="btn" onClick={() => game.skip()} title="Flèche droite">⏭ {pub.phase === 'listen' || pub.phase === 'buzz' ? 'Révéler' : 'Suivant'}</button>
            {pub.phase === 'listen' && <button className="btn" onClick={() => game.moreTime(10)}>+10 s</button>}
            <label className="vol" title="Volume">🔊<input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} /></label>
            <button className="btn btn-ghost" onClick={() => { if (confirm('Terminer la partie maintenant ?')) game.endGame(); }}>⏹ Terminer</button>
          </div>
        </footer>
      )}
      {paused && inGame && (
        <div className="pause-veil" onClick={() => { sfx.unlock(); game.togglePause(); }}>
          <div className="pause-box pop">⏸<div>Pause</div><small>Clique ou appuie sur Espace pour reprendre</small></div>
        </div>
      )}
    </div>
  );
}

// ---------- salle d'attente ----------
function Lobby({ pub, joinUrl, game }: { pub: PubState; joinUrl: string; game: HostGame }) {
  const local = joinUrl.includes('?l=1');
  return (
    <div className="lobby">
      <div className="lobby-join card glass">
        <div className="lobby-step">Scanne pour jouer</div>
        <QR text={joinUrl} size={260} />
        <div className="lobby-url">{joinUrl.replace(/^https?:\/\//, '').replace(/#.*/, '')}</div>
        <div className="lobby-pin">PIN <b>{pub.pin}</b></div>
        {local && <a className="small" href={joinUrl} target="_blank" rel="noreferrer">Mode test : ouvrir un joueur dans un nouvel onglet</a>}
      </div>
      <div className="lobby-side col">
        <div className="mode-banner">
          {pub.mode === 'buzzer'
            ? <><b>🔴 Mode buzzer</b><span>Le premier qui buzze répond à voix haute. Bonne réponse : +{pub.rules.pointsRight} pts. Mauvaise : bloqué pour la musique.</span></>
            : <><b>⌨️ Réponse écrite</b><span>Tape le nom du film, de la série, du jeu… sur ton téléphone. Tous ceux qui trouvent marquent{pub.rules.typedScoring === 'fixe' ? '' : ', les plus rapides marquent plus'}.</span></>}
        </div>
        <h2>{pub.players.length ? `${pub.players.length} joueur${pub.players.length > 1 ? 's' : ''}` : 'En attente des joueurs…'}</h2>
        <div className="lobby-players">
          {pub.players.map((p) => (
            <div key={p.pid} className="lobby-player pop" onClick={() => { if (confirm(`Retirer ${p.name} ?`)) game.kick(p.pid); }} title="Cliquer pour retirer">
              <span className="lp-e">{p.emoji}</span><span>{p.name}</span>
            </div>
          ))}
        </div>
        <div className="spacer" />
        <button className="btn btn-primary btn-huge" disabled={!pub.players.length} onClick={() => { sfx.unlock(); game.start(); }}>
          ▶ Lancer le blind test
        </button>
        {!pub.players.length && <small className="muted center">Il faut au moins un joueur.</small>}
      </div>
    </div>
  );
}

function Intro({ pub }: { pub: PubState }) {
  return (
    <div className="intro">
      <div className="intro-label slide-in">Musique</div>
      <div className="intro-num zoom-in">{pub.idx + 1}</div>
      {pub.total > 0 && <div className="intro-of">sur {pub.total}</div>}
    </div>
  );
}

function useLeft(pub: PubState, deadline = pub.deadline) {
  const now = useNow(100);
  if (pub.pausedLeft !== undefined) return pub.pausedLeft;
  return Math.max(0, deadline - now);
}

// ---------- écoute (+ buzz) ----------
function Listen({ pub, game, audioState }: { pub: PubState; game: HostGame; audioState: string }) {
  const left = useLeft(pub);
  const listening = pub.phase === 'listen';
  const buzzer = pub.buzzer ? pub.players.find((p) => p.pid === pub.buzzer!.pid) : undefined;
  return (
    <div className="listen">
      <div className={`vinyl-zone ${listening && pub.pausedLeft === undefined ? 'spin' : ''}`}>
        <div className="vinyl"><div className="vinyl-label">?</div></div>
        <div className="eq">{Array.from({ length: 24 }, (_, i) => <span key={i} style={{ animationDelay: `${(i * 137) % 900}ms` }} />)}</div>
      </div>
      <div className="listen-info">
        {listening && <Ring left={left} total={pub.dur} size={150} />}
        <div className="listen-hint">
          {audioState === 'loading' && listening ? '⏳ Ça charge…'
            : audioState === 'error' ? '⚠️ Fichier audio introuvable'
            : pub.mode === 'buzzer' ? '🔴 Buzzez dès que vous savez !' : '⌨️ Écrivez le titre sur votre téléphone !'}
        </div>
        {pub.mode === 'ecrit' && pub.found.length > 0 && (
          <div className="found-list">
            {pub.found.map((f, i) => {
              const p = pub.players.find((x) => x.pid === f.pid);
              return <span key={f.pid} className="found pop">{i + 1}. {p?.emoji} {p?.name} <b>+{f.pts}</b></span>;
            })}
          </div>
        )}
      </div>
      {pub.mode === 'ecrit' && <WrongBubbles pub={pub} />}

      {pub.phase === 'buzz' && pub.buzzer && buzzer && (
        <div className="buzz-overlay">
          <div className="buzz-flash" />
          <div className="buzz-card pop">
            <div className="buzz-emoji">{buzzer.emoji}</div>
            <div className="buzz-name">{buzzer.name}</div>
            {pub.buzzer.stage === 'speak' ? (
              <>
                <div className="buzz-shh">🤫 Silence ! À toi de répondre</div>
                <BuzzRing pub={pub} />
              </>
            ) : (
              <div className="buzz-shh">👀 vérifie sa réponse sur son téléphone…</div>
            )}
            <div className="row center-row">
              <button className="btn btn-good" onClick={() => game.judge(buzzer.pid, true)}>✅ Bonne réponse</button>
              <button className="btn btn-bad" onClick={() => game.judge(buzzer.pid, false)}>❌ Mauvaise réponse</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BuzzRing({ pub }: { pub: PubState }) {
  const left = useLeft(pub, pub.buzzer?.deadline ?? 0);
  return <Ring left={left} total={pub.rules.answerTime * 1000} size={110} color="#fff" />;
}

/** Mauvaises réponses du mode écrit, en bulles qui flottent */
function WrongBubbles({ pub }: { pub: PubState }) {
  const seen = useRef(new Map<number, { x: number; y: number }>());
  const now = useNow(500);
  const born = useRef(new Map<number, number>());
  return (
    <div className="wrongs">
      {pub.wrongs.map((w) => {
        if (!seen.current.has(w.id)) {
          // en haut ou en bas de l'écran, pour ne pas cacher le chrono ni la consigne
          seen.current.set(w.id, { x: 2 + ((w.id * 37) % 72), y: w.id % 2 ? 2 + ((w.id * 53) % 16) : 66 + ((w.id * 53) % 12) });
          born.current.set(w.id, Date.now());
        }
        if (now - (born.current.get(w.id) ?? now) > 9000) return null;
        const pos = seen.current.get(w.id)!;
        const p = pub.players.find((x) => x.pid === w.pid);
        return (
          <div key={w.id} className={`wrong ${w.close ? 'close' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
            <span className="wrong-who">{p?.emoji} {p?.name}</span>
            <span className="wrong-txt">{w.close ? '🤏 ' : '❌ '}{w.text}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- révélation ----------
function Reveal({ pub }: { pub: PubState }) {
  if (!pub.card) return null;
  const winners = pub.found.map((f) => ({ ...f, p: pub.players.find((x) => x.pid === f.pid) }));
  return (
    <div className="reveal">
      <div className="reveal-card zoom-in"><CardView card={pub.card} big /></div>
      <div className="reveal-who slide-up">
        {winners.length === 0 && <span className="nobody">😶 Personne n'a trouvé</span>}
        {pub.mode === 'buzzer' && winners[0] && <span className="winner">🎉 {winners[0].p?.emoji} <b>{winners[0].p?.name}</b> a trouvé ! <b>+{winners[0].pts}</b></span>}
        {pub.mode === 'ecrit' && winners.length > 0 && (
          <div className="found-list">
            {winners.map((w, i) => <span key={w.pid} className="found">{i + 1}. {w.p?.emoji} {w.p?.name} <b>+{w.pts}</b></span>)}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- classement ----------
function Scores({ pub, title = 'Classement' }: { pub: PubState; title?: string }) {
  const top = pub.players.slice(0, 10);
  const max = Math.max(1, ...top.map((p) => p.score));
  return (
    <div className="scores">
      <h1 className="slide-in">{title}</h1>
      <div className="score-bars">
        {top.map((p, i) => (
          <div key={p.pid} className="score-row slide-up" style={{ animationDelay: `${i * 80}ms` }}>
            <span className="score-rank">{p.rank}</span>
            <span className="score-e">{p.emoji}</span>
            <span className="score-name">{p.name}</span>
            <div className="score-bar"><div style={{ width: `${Math.max(4, (p.score / max) * 100)}%` }} /></div>
            <b className="score-pts">{p.score}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function End({ pub, game }: { pub: PubState; game: HostGame }) {
  const [a, b, c] = pub.players;
  const podium = [b, a, c];
  return (
    <div className="end">
      <Confetti />
      <h1 className="zoom-in">🏆 Fin du blind test !</h1>
      <div className="podium">
        {podium.map((p, i) => p && (
          <div key={p.pid} className={`podium-col p${[2, 1, 3][i]} slide-up`} style={{ animationDelay: `${[400, 900, 0][i]}ms` }}>
            <div className="podium-e">{p.emoji}</div>
            <div className="podium-n">{p.name}</div>
            <div className="podium-s">{p.score} pts</div>
            <div className="podium-block">{[2, 1, 3][i]}</div>
          </div>
        ))}
      </div>
      {pub.players.length > 3 && (
        <div className="rest">{pub.players.slice(3).map((p) => <PlayerChip key={p.pid} emoji={p.emoji} name={`${p.rank}. ${p.name}`} score={p.score} />)}</div>
      )}
      <div className="row center-row">
        <button className="btn btn-primary" onClick={() => game.backToLobby()}>🔁 Rejouer avec les mêmes joueurs</button>
        <button className="btn" onClick={() => { HostGame.clearSaved(); go('/host'); }}>Retour à mes blind tests</button>
      </div>
    </div>
  );
}

