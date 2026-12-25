import { useEffect, useMemo, useRef, useState } from 'react';
import { bankUrl, freshLinks, useBank } from '../bank';
import { buzzSound, sfx, TrackPlayer } from '../audio';
import { CardView, Confetti, go, Modal, PlayerChip, QR, Ring, useNow, usePhoneBaseUrl } from '../components/common';
import { Burst, CountUp, cssVars, Delayed, RankArrow, reduced, useFlip, useGrow, useStandings, type StandingRow } from '../components/fx';
import { HintPill } from '../components/Hint';
import { ReportForm } from '../components/ReportForm';
import { SettingsForm } from '../components/SettingsForm';
import { SpecialBadge, SpecialBanner } from '../components/Special';
import { TeamBars } from '../components/Teams';
import { ThemeModal } from '../components/ThemeModal';
import { HostGame, type HostView } from '../game/engine';
import { FLASH_MS, fmtYear, RAPIDE_RATE, TEAMS } from '../game/rules';
import { pickTracks } from '../generate';
import { getGages, resetGages, setGages } from '../gages';
import type { PubGage, PubPlayer, PubState } from '../net/protocol';
import { INTEGRE } from '../integre/etat';
import { envoyer } from '../integre/pont';
import { room, useRoom } from '../room';
import { SalleAilleurs } from '../components/Salle';
import { getSoiree, resetSoiree } from '../soiree';
import { AnnonceEpreuve, Bilan, Dernier, enDanger, Grille, horsCourse, Marches, Nom, placeTournoi, PointsDuel, qualifie, QuestionLue, VerdictTournoi } from '../components/Epreuves';
import { EPREUVES, planEpreuves, TOUTES } from '../game/epreuves';
import { getTest, rememberSettings, saveTest, listTests } from '../storage';
import { reportTrack } from '../cloud';
import { QUIZZ_PRET } from '../components/AppSwitch';
import { garderReglagesQuizz, quizzDe } from '../quizz';
import { isQuizz, type BlindTest } from '../types';

export function HostPage({ testId }: { testId: string }) {
  const { bank, byId: musiques } = useBank();
  const [test, setTest] = useState<BlindTest | undefined>(() => getTest(testId));
  const [game, setGame] = useState<HostGame | null>(null);
  const [local, setLocal] = useState(() => room.view().local);
  const saved = useMemo(() => HostGame.saved(testId), [testId]);
  const [resumeAsked, setResumeAsked] = useState(!!saved);
  const salle = useRoom();

  useEffect(() => () => game?.destroy(), [game]);

  if (!test) return <div className="page center"><p>Ce blind test n'existe plus.</p><button className="btn" onClick={() => go('/host')}>Retour</button></div>;
  if (!bank) return <div className="page center muted">Chargement de la banque…</div>;

  // QuizzBuzz se joue avec les questions, le reste avec les musiques
  const enQuizz = isQuizz(test.settings);
  const quizz = enQuizz ? quizzDe(bank) : null;
  const byId = quizz?.byId ?? musiques;
  const pioche = quizz?.tracks ?? bank.tracks;
  const accueil = enQuizz ? '/quizz' : '/host';
  const quoi = enQuizz ? 'question' : 'musique';

  const open = (restore?: ReturnType<typeof HostGame.saved>) => {
    sfx.unlock();
    let ids = test.trackIds.filter((id) => byId.has(id));
    if (test.infinite && !ids.length) ids = pickTracks(pioche, test.infinite, 10).tracks.map((t) => t.id);
    // la partie se branche sur la salle de la soirée : même code, mêmes joueurs que le jeu d'avant
    const v = room.ouvrir({ local: restore?.local ?? local, pin: restore?.pin });
    if (restore) room.absorber(restore.players);
    const g = new HostGame(test, byId, pioche, {
      pin: v.pin, local: v.local, trackIds: restore?.trackIds ?? ids, transport: room.attacher(), players: room.presents(), remoteKey: room.remoteKey, quizz: quizz ?? undefined,
      restore: restore && { ...restore, pin: v.pin, remoteKey: room.remoteKey },
    });
    g.onSfx = (k, pid) => (k === 'buzz' ? buzzSound(pid) : sfx[k]());
    setGame(g);
  };

  if (resumeAsked && saved) {
    return (
      <div className="app host-setup"><div className="page narrow col">
        <h1>Une partie était en cours</h1>
        <p className="muted">{enQuizz ? 'Question' : 'Musique'} {saved.idx + 1}, {saved.players.length} joueur{saved.players.length > 1 ? 's' : ''}. Les téléphones se reconnecteront tout seuls.</p>
        <div className="row">
          <button className="btn btn-primary btn-big" onClick={() => { setResumeAsked(false); open(saved); }}>▶ Reprendre la partie</button>
          <button className="btn" onClick={() => { HostGame.clearSaved(); setResumeAsked(false); }}>Nouvelle partie</button>
        </div>
      </div></div>
    );
  }

  if (!game) {
    const ouverte = salle.statut === 'active' && salle.local === local && salle.players.length > 0;
    const count = test.infinite ? '∞' : test.trackIds.filter((id) => byId.has(id)).length;
    const update = (t: BlindTest) => {
      setTest(t);
      if (enQuizz) garderReglagesQuizz(t.settings); else rememberSettings(t.settings);
      if (listTests().some((x) => x.id === t.id)) saveTest(t);
    };
    return (
      <div className="app host-setup">
        <div className="toolbar"><button className="btn btn-ghost" onClick={() => go(accueil)}>{enQuizz ? '← Les thèmes' : '← Mes blind tests'}</button><b className="grow">{test.name}</b></div>
        <div className="page narrow col">
          <h1>Options de la partie</h1>
          <p className="muted">{count} {quoi}{count === 1 ? '' : 's'}{test.prompt ? ` · « ${test.prompt} »` : ''}</p>
          <SettingsForm value={test.settings} onChange={(s) => update({ ...test, settings: s })} />
          <label className="check muted small"><input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} /> Mode test (sans Internet : les « joueurs » sont d'autres onglets de ce navigateur)</label>
          <button className="btn btn-primary btn-big" disabled={count === 0} onClick={() => open()}>{ouverte ? `▶ Continuer avec la salle (${salle.players.length} joueur${salle.players.length > 1 ? 's' : ''})` : '🚪 Ouvrir la salle'}</button>
          {count === 0 && <p className="warn">{enQuizz ? 'Aucune question ne correspond à ce choix.' : 'Ce blind test ne contient aucune musique de la banque.'}</p>}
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

export function Stage({ game }: { game: HostGame }) {
  const v = useGame(game);
  const player = useRef<TrackPlayer | null>(null);
  const [audioState, setAudioState] = useState<'loading' | 'playing' | 'paused' | 'error'>('paused');
  const [volume, setVolume] = useState(game.settings.volume);
  const [, setLinkTick] = useState(0);
  const phoneBase = usePhoneBaseUrl();
  const ailleurs = useRoom().statut === 'ailleurs';
  useEffect(() => { if (ailleurs) game.geler(); }, [ailleurs, game]);
  const [showRemote, setShowRemote] = useState(false);
  const [reporting, setReporting] = useState(false);
  const reportingRef = useRef(false);
  const weAlsoPaused = useRef(false);
  const [reacts, setReacts] = useState<{ id: number; emoji: string; name: string; x: number }[]>([]);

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

  // ----- réactions emoji des téléphones : elles montent en flottant (25 au maximum à l'écran) -----
  useEffect(() => {
    let n = 0;
    game.onReact = (pid, emoji) => {
      const name = game.state.players.find((p) => p.pid === pid)?.name ?? '';
      const id = ++n;
      setReacts((r) => [...r.slice(-24), { id, emoji, name, x: 5 + Math.random() * 88 }]);
      window.setTimeout(() => setReacts((r) => r.filter((x) => x.id !== id)), 2500);
    };
    return () => { game.onReact = () => {}; };
  }, [game]);

  // ----- mauvaise réponse au buzzer : un joueur de plus est bloqué pour cette musique → flash et secousse rouges -----
  const blockedN = v?.pub.blocked.length ?? 0;
  const roundIdx = v?.pub.idx ?? -1;
  const lastBlocked = useRef({ idx: -1, n: 0 });
  const [badK, setBadK] = useState(0);
  const [badOn, setBadOn] = useState(false);
  useEffect(() => {
    const b = lastBlocked.current;
    if (roundIdx === b.idx && blockedN > b.n) { setBadK(Date.now()); setBadOn(true); }
    lastBlocked.current = { idx: roundIdx, n: blockedN };
  }, [blockedN, roundIdx]);
  useEffect(() => {
    if (!badOn) return;
    const t = window.setTimeout(() => setBadOn(false), 650);
    return () => clearTimeout(t);
  }, [badOn, badK]);

  // ----- pilotage de la musique selon la phase -----
  const phase = v?.s.phase;
  const paused = v?.s.pausedLeft !== undefined;
  const special = v?.s.special;
  const url = v?.track ? bankUrl(v.track.audio) : '';
  const nextUrl = v?.nextTrack ? bankUrl(v.nextTrack.audio) : '';
  useEffect(() => {
    const p = player.current!;
    if (!phase) return;
    // objets & monuments : pas de musique (ni chargement, ni message d'erreur audio)
    if (!url) { p.stop(0); setAudioState('paused'); if (nextUrl) p.preload(nextUrl); return; }
    if (phase === 'intro' || phase === 'listen' || phase === 'buzz' || phase === 'reveal') {
      // volume réel = volume général × gain de l'extrait ; musique accélérée = vitesse ×1,35 (hauteur modifiée)
      p.load(url, v?.track?.start ?? 0, v?.track?.gain ?? 1);
      p.setRate(special === 'rapide' && phase !== 'reveal' ? RAPIDE_RATE : 1);
      // extrait éclair : après 4 s la musique ne reprend plus (même après une mauvaise réponse au buzzer)
      const shouldPlay = (phase === 'listen' || phase === 'reveal') && !paused && !(phase === 'listen' && game.flashOver);
      if (shouldPlay && !p.playing) p.play();
      if (!shouldPlay && p.playing) p.pause(phase === 'buzz' ? 120 : 300);
      if (phase === 'reveal' && nextUrl) p.preload(nextUrl);
    } else {
      p.stop();
      if (nextUrl) p.preload(nextUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused, url, v?.s.roundId]);

  // l'image de la question suivante se charge pendant la fiche (objets & monuments, pochettes)
  const nextCover = v?.nextTrack?.cover ? bankUrl(v.nextTrack.cover) : '';
  useEffect(() => { if (nextCover) new Image().src = nextCover; }, [nextCover]);

  // vote « Encore ! » gagné : l'extrait ne reboucle plus, il va jusqu'au bout et l'animateur-moteur repousse la fin de la fiche
  const encoreReached = !!v?.pub.encore?.reached;
  const encoreOn = !!v?.pub.encore?.on;
  useEffect(() => {
    if (phase !== 'reveal' || !encoreReached) return;
    const p = player.current!;
    if (encoreOn) { p.setLoop(false); return; }
    const left = p.remainingMs();
    if (left === undefined) return;
    p.setLoop(false);
    game.extendReveal(left);
  }, [phase, encoreReached, encoreOn, v?.s.roundId, game]);

  // extrait éclair : la musique s'arrête au bout de 4 s d'écoute, le chrono continue
  useEffect(() => {
    if (phase !== 'listen' || special !== 'flash' || paused) return;
    const left = FLASH_MS - game.elapsedMs();
    if (left <= 0) { player.current?.pause(200); return; }
    const id = window.setTimeout(() => player.current?.pause(200), left);
    return () => clearTimeout(id);
  }, [phase, special, paused, v?.s.roundId, game]);

  // ----- formulaire « Erreur ? » : la partie est en pause tant qu'il est ouvert -----
  const openReport = () => {
    weAlsoPaused.current = !game.paused;
    game.setPaused(true);
    reportingRef.current = true;
    setReporting(true);
  };
  const closeReport = () => {
    reportingRef.current = false;
    setReporting(false);
    if (weAlsoPaused.current) game.setPaused(false);
    weAlsoPaused.current = false;
  };

  // ----- clavier -----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || reportingRef.current || room.view().statut === 'ailleurs') return;
      if (e.code === 'Space') { e.preventDefault(); game.togglePause(); }
      if (e.code === 'ArrowRight') game.skip();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [game]);

  if (!v) return null;
  const { pub } = v;
  const joinUrl = `${phoneBase}#/j/${pub.pin}${v.s.local ? '?l=1' : ''}`;
  const remoteUrl = `${phoneBase}#/r/${pub.pin}?k=${game.remoteKey}${v.s.local ? '&l=1' : ''}`;
  const inGame = pub.phase !== 'lobby' && pub.phase !== 'end';
  const teamColor = (team?: number) => (pub.teams ? TEAMS[team ?? 0]?.color : undefined);
  const showSpecial = pub.special && (pub.phase === 'listen' || pub.phase === 'buzz' || pub.phase === 'reveal');

  return (
    <div className={`app stage phase-${pub.phase} mode-${pub.mode} ${pub.special ? `special-${pub.special}` : ''} ${badOn ? 'bad-on' : ''}`} data-phase={pub.phase}>
      <div className="stage-bg" />
      {ailleurs && <SalleAilleurs />}
      {badK > 0 && badOn && <div key={badK} className="bad-flash" />}
      <header className="stage-top">
        <div className="logo">{pub.target === 'annee' ? 'Time' : pub.target === 'culture' ? 'Quizz' : 'Blind'}<b>Buzz</b></div>
        <div className="stage-title">{pub.title}</div>
        {inGame && pub.epreuve && pub.epreuve.n > 1 && <div className="stage-count">{EPREUVES[pub.epreuve.id].emoji} {EPREUVES[pub.epreuve.id].nom}</div>}
        {inGame && pub.tournoi && <div className="stage-count">🏆 {pub.tournoi.barrage ? 'Barrage' : pub.tournoi.qualifies?.length ? `${pub.tournoi.qualifies.length} / ${pub.tournoi.places} places prises` : `${pub.tournoi.enCourse.length} en course`}</div>}
        {inGame && !['epreuve', 'grille', 'serie', 'bilan', 'verdict'].includes(pub.phase) && !pub.tournoi?.barrage && !(pub.epreuve?.id === 'suite') && <div className="stage-count">{pub.target ? 'Question' : 'Musique'} <b>{pub.idx + 1}</b>{pub.total ? ` / ${pub.total}` : ''}</div>}
        {!INTEGRE && <button className="btn btn-sm" onClick={() => setShowRemote(true)}>📱 Télécommande</button>}
        <div className="stage-pin" title={INTEGRE ? undefined : joinUrl}>
          {!INTEGRE && inGame && <QR text={joinUrl} size={54} />}
          {!INTEGRE && <span>PIN <b className="pin">{pub.pin}</b></span>}
          <span className={`net net-${v.net}`} title={v.net === 'online' ? 'Connecté' : 'Connexion…'} />
        </div>
      </header>

      <main className="stage-main">
        {pub.phase === 'reveal' && pub.encore && (pub.encore.count > 0 || pub.encore.on) && (
          pub.encore.on
            ? <div className="encore-banner pop">🎶 On écoute jusqu'au bout !</div>
            : <div key={pub.encore.count} className="encore-count">🎶 {pub.encore.count}/{pub.encore.need}</div>
        )}
        {(pub.hint || pub.diff) && <HintPill key={pub.idx} hint={pub.hint} diff={pub.diff} theme={pub.question} pts={pub.target === 'culture' && !pub.tournoi?.barrage ? pub.rules.pointsRight : undefined} />}
        {showSpecial && pub.special && <SpecialBadge kind={pub.special} />}
        {/* chaque phase est dans un bloc qui apparaît en fondu (~250 ms) ; écoute et buzz partagent le même bloc */}
        <div className="phase-view" key={pub.phase === 'buzz' ? 'listen' : pub.phase}>
          {pub.phase === 'lobby' && <Lobby pub={pub} joinUrl={joinUrl} game={game} />}
          {pub.phase === 'intro' && <Intro pub={pub} />}
          {(pub.phase === 'listen' || pub.phase === 'buzz') && <Listen pub={pub} game={game} audioState={v.track?.audio ? audioState : 'silent'} />}
          {pub.phase === 'reveal' && <Reveal pub={pub} onReport={v.track ? openReport : undefined} />}
          {pub.phase === 'epreuve' && <AnnonceEpreuve pub={pub} />}
          {pub.phase === 'grille' && <Grille key={pub.grille?.pid} pub={pub} onChoisir={(i) => game.choisirTheme(i)} />}
          {pub.phase === 'serie' && <Serie pub={pub} game={game} />}
          {pub.phase === 'bilan' && <Bilan pub={pub} />}
          {pub.phase === 'verdict' && <VerdictTournoi pub={pub} />}
          {pub.phase === 'scores' && <Scores pub={pub} />}
          {pub.phase === 'end' && <End pub={pub} game={game} />}
        </div>
      </main>

      {inGame && (
        <footer className="stage-foot">
          <div className="strip">
            {pub.players.map((p) => (
              <PlayerChip key={p.pid} emoji={p.emoji} name={p.name} score={p.score} dim={!p.on || pub.blocked.includes(p.pid) || (!!pub.duel && !pub.duel.includes(p.pid)) || horsCourse(pub, p.pid) || qualifie(pub, p.pid)} color={teamColor(p.team)}
                hot={pub.found.some((f) => f.pid === p.pid) || pub.buzzer?.pid === p.pid || (pub.grille ?? pub.serie)?.pid === p.pid}>
                {horsCourse(pub, p.pid) && <span title="Hors course">👋</span>}
                {qualifie(pub, p.pid) && <span title="Place assurée">🎯</span>}
                {pub.blocked.includes(p.pid) && <span title="Bloqué pour cette manche">🔒</span>}
                {pub.mode === 'ecrit' && pub.phase === 'listen' && (pub.target === 'annee' ? pub.answered?.includes(p.pid) : pub.found.some((f) => f.pid === p.pid)) && <span>✅</span>}
              </PlayerChip>
            ))}
          </div>
          <div className="controls">
            <button className="btn" onClick={() => game.togglePause()} title="Espace">{paused ? '▶ Reprendre' : '⏸ Pause'}</button>
            <button className="btn" onClick={() => game.skip()} title="Flèche droite">⏭ {pub.phase === 'listen' || pub.phase === 'buzz' ? 'Révéler' : pub.phase === 'serie' ? 'Finir ce tour' : 'Suivant'}</button>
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
      <div className="reacts">
        {reacts.map((r) => (
          <div key={r.id} className="react-float" style={{ left: `${r.x}%` }}><span className="react-e">{r.emoji}</span><span className="react-n">{r.name}</span></div>
        ))}
      </div>
      {showRemote && (
        <Modal onClose={() => setShowRemote(false)}>
          <h2>📱 Télécommande</h2>
          <p className="muted">Scanne ce code avec ton téléphone pour piloter la partie de loin (lancer, pause, valider une réponse…). Ne le montre pas aux joueurs : tu verras la réponse dessus.</p>
          <div className="row center-row"><QR text={remoteUrl} size={240} /></div>
          {v.s.local && <a className="small" href={remoteUrl} target="_blank" rel="noreferrer">Mode test : ouvrir la télécommande dans un nouvel onglet</a>}
          <button className="btn" onClick={() => setShowRemote(false)}>Fermer</button>
        </Modal>
      )}
      {reporting && v.track && (
        <ReportForm onSend={(text) => reportTrack(v.track!.id, text)} onClose={closeReport} />
      )}
    </div>
  );
}

// ---------- salle d'attente ----------
function Lobby({ pub, joinUrl, game }: { pub: PubState; joinUrl: string; game: HostGame }) {
  const local = joinUrl.includes('?l=1');
  const [themes, setThemes] = useState(false);
  const kick = (p: { pid: string; name: string }) => { if (confirm(`Retirer ${p.name} ?`)) game.kick(p.pid); };
  return (
    <div className={`lobby ${INTEGRE ? 'sans-qr' : ''}`}>
      {!INTEGRE && <div className="lobby-join card glass">
        <div className="lobby-step">Scanne pour jouer</div>
        <QR text={joinUrl} size={260} />
        <div className="lobby-url">{joinUrl.replace(/^https?:\/\//, '').replace(/#.*/, '')}</div>
        <div className="lobby-pin">PIN <b>{pub.pin}</b></div>
        {local && <a className="small" href={joinUrl} target="_blank" rel="noreferrer">Mode test : ouvrir un joueur dans un nouvel onglet</a>}
      </div>}
      <div className="lobby-side col">
        <div className="mode-banner">
          {pub.target === 'annee'
            ? <><b>⏱️ TimeBuzz : trouve l'année !</b><span>L'œuvre est affichée. Tape l'année de sortie sur ton téléphone (une seule réponse !). Plus tu es proche, plus tu marques (jusqu'à {pub.rules.maxPoints} pts).</span></>
            : pub.target === 'culture'
            ? <><b>{pub.tournoi ? '🏆 Tournoi QuizzBuzz' : '🧠 QuizzBuzz'}</b>{pub.tournoi && <span>À la fin de chaque épreuve, les derniers sortent. Les deux meilleurs jouent la finale.{pub.tournoi.cap ? ` Au buzz, à ${pub.tournoi.cap} points, on est qualifié d'office et on ne buzze plus.` : ''}</span>}{planEpreuves(pub.tournoi ? TOUTES : game.settings.epreuves, !!game.test.infinite).map((e) => <span key={e}><b>{EPREUVES[e].emoji} {EPREUVES[e].nom}</b> : {EPREUVES[e].regle}</span>)}</>
            : pub.mode === 'buzzer'
            ? <><b>🔴 Mode buzzer</b><span>Le premier qui buzze répond à voix haute. Bonne réponse : +{pub.rules.pointsRight} pts. Mauvaise : bloqué pour la musique.</span></>
            : <><b>⌨️ Réponse écrite</b><span>Tape le nom du film, de la série, du jeu… sur ton téléphone. Tous ceux qui trouvent marquent{pub.rules.typedScoring === 'fixe' ? '' : ', les plus rapides marquent plus'}.</span></>}
        </div>
        <div className="row">
          <h2 className="grow">{pub.players.length ? `${pub.players.length} joueur${pub.players.length > 1 ? 's' : ''}` : 'En attente des joueurs…'}</h2>
          {pub.teams > 0 && <button className="btn" disabled={pub.players.length < 2} onClick={() => game.shuffleTeams()}>🔀 Mélanger les équipes</button>}
        </div>
        {pub.teams > 0 ? (
          <div className="team-lobby">
            {TEAMS.slice(0, pub.teams).map((t, i) => (
              <div key={t.name} className="team-col" style={{ ['--team' as string]: t.color }}>
                <h3>{t.emoji} {t.name}</h3>
                <div className="team-members">
                  {pub.players.filter((p) => (p.team ?? 0) === i).map((p) => (
                    <div key={p.pid} className="lobby-player drop" onClick={() => kick(p)} title="Cliquer pour retirer">
                      <span className="lp-e">{p.emoji}</span><span>{p.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="lobby-players">
            {pub.players.map((p) => (
              <div key={p.pid} className="lobby-player drop" onClick={() => kick(p)} title="Cliquer pour retirer">
                <span className="lp-e">{p.emoji}</span><span>{p.name}</span>
              </div>
            ))}
          </div>
        )}
        <div className="spacer" />
        {!INTEGRE && <div className="row">
          <button className="btn grow" onClick={() => setThemes(true)}>🎨 Changer de thème</button>
          <button className="btn" onClick={() => go(pub.target === 'culture' ? '/quizz' : '/host')} title="La salle reste ouverte">← Changer de jeu</button>
        </div>}
        <button className="btn btn-primary btn-huge" disabled={pub.players.length < (pub.tournoi ? 2 : 1)} onClick={() => { sfx.unlock(); game.start(); }}>
          ▶ {pub.tournoi ? 'Lancer le tournoi' : pub.target === 'culture' ? 'Lancer le quiz' : 'Lancer le blind test'}
        </button>
        {pub.tournoi && pub.players.length < 2 ? <small className="muted center">Il faut au moins 2 joueurs pour un tournoi.</small> : !pub.players.length && <small className="muted center">Il faut au moins un joueur.</small>}
        {themes && <ThemeModal game={game} onClose={() => setThemes(false)} />}
      </div>
    </div>
  );
}

function Intro({ pub }: { pub: PubState }) {
  return (
    <div className="intro">
      <div className="intro-flash" aria-hidden />
      <div className="intro-label slide-in">{pub.tournoi?.barrage ? '⚡ Barrage' : pub.target ? 'Question' : 'Musique'}</div>
      <div className={`intro-num drop-big ${pub.special ? 'with-special' : ''}`}>{pub.idx + 1}</div>
      {pub.total > 0 && <div className="intro-of">sur {pub.total}</div>}
      {pub.question && <div className="qz-intro-theme pop"><span>{pub.question.emoji}</span>{pub.question.theme}</div>}
      {pub.special && <SpecialBanner kind={pub.special} pub={pub} />}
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
  // les 3 dernières secondes : un « tic » par seconde (le son existe déjà dans audio.ts)
  const sec = Math.ceil(left / 1000);
  const paused = pub.pausedLeft !== undefined;
  useEffect(() => { if (listening && !paused && sec >= 1 && sec <= 3) sfx.tick(); }, [sec, listening, paused]);
  return (
    <div className="listen">
      {pub.target === 'annee' && pub.shown ? (
        <div className="shown-zone"><CardView card={pub.shown} big /></div>
      ) : pub.lecture ? (
        <QuestionLue pub={pub} />
      ) : pub.question ? (
        <div className={`qz-question zoom-in ${(pub.question.text?.length ?? 0) > 95 ? 'long' : ''}`}>{pub.question.text}</div>
      ) : (
      <div className={`vinyl-zone ${listening && !paused ? 'spin' : ''}`}>
        <div className="vinyl-glow" aria-hidden />
        <div className="vinyl"><div className="vinyl-label">?</div></div>
        <div className="eq">{Array.from({ length: 24 }, (_, i) => <span key={i} style={cssVars({ animationDelay: `${(i * 137) % 900}ms`, '--d': `${520 + (i * 97) % 520}ms` })} />)}</div>
        <div className="notes" aria-hidden>{['♪', '♫', '♪', '♬', '♫', '♪'].map((n, i) => <span key={i} style={cssVars({ '--i': i })}>{n}</span>)}</div>
      </div>
      )}
      <div className="listen-info">
        {pub.lecture ? <PointsDuel pub={pub} /> : listening && <Ring left={left} total={pub.dur} size={150} />}
        <div className="listen-hint">
          {audioState === 'loading' && listening ? '⏳ Ça charge…'
            : audioState === 'error' ? '⚠️ Fichier audio introuvable'
            : pub.target === 'annee' ? '⏱️ En quelle année est-ce sorti ? Tapez-la sur votre téléphone !'
            : pub.duel ? <>{pub.duel.map((pid, i) => <span key={pid}>{i > 0 && ' contre '}<Nom p={pub.players.find((p) => p.pid === pid)} /></span>)}</>
            : pub.mode === 'buzzer' ? '🔴 Buzzez dès que vous savez !' : '⌨️ Écrivez le titre sur votre téléphone !'}
        </div>
        {pub.target === 'annee' && (
          <div className="answered-count">✅ {(pub.answered ?? []).filter((pid) => pub.players.some((p) => p.pid === pid)).length} / {pub.players.length} ont répondu</div>
        )}
        {pub.mode === 'ecrit' && pub.target !== 'annee' && pub.found.length > 0 && (
          <div className="found-list">
            {pub.found.map((f, i) => {
              const p = pub.players.find((x) => x.pid === f.pid);
              return <span key={f.pid} className="found pop">{i + 1}. {p?.emoji} {p?.name} <b>+{f.pts}</b></span>;
            })}
          </div>
        )}
      </div>
      {pub.mode === 'ecrit' && pub.target !== 'annee' && <WrongBubbles pub={pub} />}

      {pub.phase === 'buzz' && pub.buzzer && buzzer && (
        <div className="buzz-overlay">
          <div className="buzz-flash" />
          <span className="buzz-wave" aria-hidden /><span className="buzz-wave w2" aria-hidden />
          <div className="buzz-card">
            <div className="buzz-emoji">{buzzer.emoji}</div>
            <div className="buzz-name">{buzzer.name}</div>
            {pub.question?.text && <div className="buzz-question">{pub.question.text}</div>}
            {pub.lecture && <div className="buzz-question">Pour {pub.lecture.points} point{pub.lecture.points > 1 ? 's' : ''}</div>}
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
              {pub.special === 'bonus' && <button className="btn btn-good" onClick={() => game.judge(buzzer.pid, true, true)}>✅ + artiste</button>}
              <button className="btn btn-bad" onClick={() => game.judge(buzzer.pid, false)}>❌ Mauvaise réponse</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** « 4 à la suite » : les questions s'enchaînent, l'arbitre valide sur son téléphone (ou ici) */
function Serie({ pub, game }: { pub: PubState; game: HostGame }) {
  const s = pub.serie!;
  const left = useLeft(pub);
  const sec = Math.ceil(left / 1000);
  const paused = pub.pausedLeft !== undefined;
  useEffect(() => { if (!paused && sec >= 1 && sec <= 5) sfx.tick(); }, [sec, paused]);
  const arbitre = pub.players.find((p) => p.pid === s.arbitre);
  return (
    <div className="qz-serie">
      <div className="qz-serie-haut"><Nom p={pub.players.find((p) => p.pid === s.pid)} /><span className="qz-serie-theme">{s.emoji} {s.titre}</span></div>
      <div className="qz-serie-ligne"><Marches s={s} /><Ring left={left} total={pub.dur} size={120} /></div>
      <div key={s.n} className="qz-question zoom-in">{s.q}</div>
      <Dernier s={s} />
      <div className="row center-row">
        <button className="btn btn-good" onClick={() => game.jugerSuite(true, s.n)}>✅ Bonne réponse</button>
        <button className="btn btn-bad" onClick={() => game.jugerSuite(false, s.n)}>❌ Faux ou « je passe »</button>
      </div>
      <small className="muted">{arbitre && s.arbitre !== s.pid ? `⚖️ ${arbitre.name} vérifie les réponses sur son téléphone` : 'La réponse est sur le téléphone ou la télécommande'}</small>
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
function Reveal({ pub, onReport }: { pub: PubState; onReport?: () => void }) {
  if (!pub.card) return null;
  const winners = pub.found.map((f) => ({ ...f, p: pub.players.find((x) => x.pid === f.pid) }));
  return (
    <div className="reveal">
      {winners.length > 0 && <Burst count={44} x="50%" y="38%" spread={300} />}
      <div className="reveal-card zoom-in"><CardView card={pub.card} big yearBig={pub.target === 'annee'} /></div>
      {pub.target === 'annee' && <YearResults pub={pub} />}
      <div className="reveal-who slide-up">
        {winners.length === 0 && <span className="nobody">{pub.target === 'annee' ? "😶 Personne n'était assez proche" : "😶 Personne n'a trouvé"}</span>}
        {pub.mode === 'buzzer' && winners[0] && <span className="winner">🎉 {winners[0].p?.emoji} <b>{winners[0].p?.name}</b> a trouvé ! <b>+{winners[0].pts}</b></span>}
        {pub.mode === 'buzzer' && winners[0] && qualifie(pub, winners[0].pid) && <span className="winner qz-qualif pop">🎯 {pub.tournoi!.cap} points : place assurée pour la suite !</span>}
        {pub.mode === 'ecrit' && pub.target !== 'annee' && winners.length > 0 && (
          <div className="found-list">
            {winners.map((w, i) => <span key={w.pid} className="found">{i + 1}. {w.p?.emoji} {w.p?.name} <b>+{w.pts}</b></span>)}
          </div>
        )}
      </div>
      {onReport && <button className="report-btn" onClick={onReport}>⚠️ Erreur ?</button>}
    </div>
  );
}

/** TimeBuzz : l'année donnée par chacun, du plus proche au plus loin, avec les points */
function YearResults({ pub }: { pub: PubState }) {
  const rows = pub.yearRes ?? [];
  const answered = new Set(rows.map((r) => r.pid));
  const silent = pub.players.filter((p) => !answered.has(p.pid));
  return (
    <div className="year-list">
      {rows.map((r) => {
        const p = pub.players.find((x) => x.pid === r.pid);
        return (
          <div key={r.pid} className={`year-row slide-up ${r.gap === 0 ? 'exact' : ''} ${r.pts === 0 ? 'zero' : ''}`}>
            <span>{p?.emoji} {p?.name}</span>
            <span className="yr-guess">{fmtYear(r.guess)}</span>
            <span className="yr-gap">{r.gap === 0 ? '🎯 pile !' : `à ${r.gap} an${r.gap > 1 ? 's' : ''}`}</span>
            <b className="yr-pts">+{r.pts}</b>
          </div>
        );
      })}
      {silent.length > 0 && <small className="muted center">Pas de réponse : {silent.map((p) => p.name).join(', ')}</small>}
    </div>
  );
}

// ---------- classement ----------
function Scores({ pub, title = 'Classement' }: { pub: PubState; title?: string }) {
  // les lignes arrivent dans l'ancien ordre, les barres poussent, puis les lignes glissent vers leur nouvelle place (FLIP)
  const { rows, settled } = useStandings(pub.players, pub.teams ? 6 : 10);
  const max = Math.max(1, ...rows.map((r) => r.p.score));
  const list = useFlip<HTMLDivElement>(rows.map((r) => r.p.pid).join());
  return (
    <div className={`scores ${pub.teams ? 'with-teams' : ''}`}>
      <h1 className="slide-in">{title}</h1>
      {pub.tournoi && pub.tournoi.places < pub.tournoi.enCourse.length && <p className="muted center">{pub.tournoi.places > 1 ? `Les ${pub.tournoi.places} premiers scores continuent` : 'Le meilleur score gagne le tournoi'} · zone rouge en dessous{pub.tournoi.cap ? ` · 🎯 ${pub.tournoi.cap} points = place assurée` : ''}</p>}
      {pub.teams > 0 && <TeamBars players={pub.players} teams={pub.teams} />}
      <div className="score-bars" ref={list}>
        {rows.map((r, i) => <ScoreLine key={r.p.pid} r={r} i={i} max={max} settled={settled} teams={pub.teams} etat={horsCourse(pub, r.p.pid) ? 'hors' : enDanger(pub, r.p) ? 'danger' : qualifie(pub, r.p.pid) ? 'qualifie' : ''} />)}
      </div>
    </div>
  );
}

function ScoreLine({ r, i, max, settled, teams, etat }: { r: StandingRow<PubPlayer>; i: number; max: number; settled: boolean; teams: number; etat: string }) {
  const { p } = r;
  const w = useGrow(Math.max(4, (p.score / max) * 100), r.prevScore !== undefined ? Math.max(4, (r.prevScore / max) * 100) : 4);
  return (
    <div className={`score-row has-arrow stagger-fade ${etat}`} data-flip={p.pid} style={cssVars({ '--i': i })}>
      <span className="score-rank">{settled ? p.rank : r.prevRank ?? p.rank}</span>
      <span className="score-e">{p.emoji}</span>
      <span className="score-name" style={teams ? { color: TEAMS[p.team ?? 0].color } : undefined}>{etat === 'qualifie' && '🎯 '}{p.name}</span>
      <div className="score-bar"><div style={{ width: `${w}%`, background: teams ? TEAMS[p.team ?? 0].color : undefined }} /></div>
      <b className="score-pts"><CountUp value={p.score} from={r.prevScore ?? 0} ms={900} /></b>
      {settled ? <RankArrow delta={r.delta} /> : <span className="rank-arrow" />}
    </div>
  );
}

// ---------- fin de partie : podium, trophées, gage ----------
function End({ pub, game }: { pub: PubState; game: HostGame }) {
  const steps: string[] = ['podium', ...(pub.trophies?.length ? ['trophees'] : []), ...(pub.gage ? ['gage'] : [])];
  const [n, setN] = useState(0);
  const [soiree, setSoiree] = useState(false);
  const [gagesOpen, setGagesOpen] = useState(false);
  const [themes, setThemes] = useState(false);
  const step = steps[Math.min(n, steps.length - 1)];
  return (
    <div className={`end ${pub.teams ? 'compact' : ''}`}>
      {step === 'podium' && <EndPodium pub={pub} />}
      {step === 'trophees' && <Trophies pub={pub} />}
      {step === 'gage' && pub.gage && <GageSlot gage={pub.gage} onReroll={() => game.rerollGage()} />}
      <div className="row center-row end-actions">
        {n < steps.length - 1 && <button className="btn btn-primary" onClick={() => setN(n + 1)}>{steps[n + 1] === 'trophees' ? '🏅 Les trophées' : '🎲 Le gage'} →</button>}
        {n > 0 && <button className="btn" onClick={() => setN(n - 1)}>← Retour</button>}
        {INTEGRE ? <button className="btn btn-primary btn-big" onClick={() => envoyer({ t: 'suite', cle: game.test.id })}>▶ Continuer le quiz</button> : <>
        <button className="btn" onClick={() => setSoiree(true)}>🌙 Classement de la soirée</button>
        {game.settings.gages && <button className="btn btn-ghost" onClick={() => setGagesOpen(true)}>✏️ Mes gages</button>}
        <button className="btn btn-primary" onClick={() => game.backToLobby()}>🔁 Rejouer avec les mêmes joueurs</button>
        <button className="btn" onClick={() => setThemes(true)}>🎨 Changer de thème</button>
        <button className="btn" onClick={() => { HostGame.clearSaved(); go(pub.target === 'culture' ? '/quizz' : '/host'); }}>{pub.target === 'culture' ? 'Retour aux thèmes' : 'Retour à mes blind tests'}</button>
        {pub.target === 'culture'
          ? <button className="btn" onClick={() => { HostGame.clearSaved(); go('/host'); }}>🎵 Passer à BlindBuzz</button>
          : QUIZZ_PRET && <button className="btn" onClick={() => { HostGame.clearSaved(); go('/quizz'); }}>🧠 Passer à QuizzBuzz</button>}
        <button className="btn" onClick={() => { HostGame.clearSaved(); go('/apero'); }}>🍻 Passer à ApéroBuzz</button></>}
      </div>
      {soiree && <SoireeModal onClose={() => setSoiree(false)} />}
      {gagesOpen && <GagesModal onClose={() => setGagesOpen(false)} />}
      {themes && <ThemeModal game={game} onClose={() => setThemes(false)} />}
    </div>
  );
}

/** Podium : les marches montent une par une (3e, 2e puis 1re), coup de grosse caisse à chaque marche, roulement avant la 1re, confettis */
const STEP_MS = 950;
function EndPodium({ pub }: { pub: PubState }) {
  const [a, b, c] = pub.players;
  const podium = [b, a, c];
  const seq = [c, b, a].filter(Boolean);
  const delayOf = (p?: PubPlayer) => {
    const k = p ? seq.indexOf(p) : -1;
    return Math.max(0, k) * STEP_MS + (k > 0 && k === seq.length - 1 ? 600 : 0);
  };
  useEffect(() => {
    if (reduced()) return;
    const ts: number[] = [];
    seq.forEach((p, k) => {
      const d = delayOf(p);
      const last = k === seq.length - 1;
      if (last) { ts.push(window.setTimeout(() => sfx.drum(), Math.max(0, d - 1050))); ts.push(window.setTimeout(() => { sfx.thud(); sfx.good(); }, d + 380)); }
      else ts.push(window.setTimeout(() => sfx.thud(), d + 380));
    });
    return () => ts.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <h1 className="zoom-in">🏆 {pub.tournoi ? 'Fin du tournoi' : pub.target === 'culture' ? 'Fin du quiz' : 'Fin du blind test'} !</h1>
      {pub.teams > 0 && <div className="end-teams"><TeamBars players={pub.players} teams={pub.teams} /></div>}
      <div className="podium">
        {podium.map((p, i) => p && (
          <div key={p.pid} className={`podium-col p${[2, 1, 3][i]}`} style={cssVars({ '--delay': `${delayOf(p)}ms` })}>
            <div className="podium-e">{p.emoji}</div>
            <div className="podium-n" style={pub.teams ? { color: TEAMS[p.team ?? 0].color } : undefined}>{p.name}</div>
            <div className="podium-s">{pub.tournoi ? placeTournoi(pub, p.pid) : `${p.score} pt${p.score > 1 ? 's' : ''}`}</div>
            <div className="podium-block">{[2, 1, 3][i]}</div>
          </div>
        ))}
      </div>
      {a && <Confetti after={delayOf(a) + 450} />}
      {a && <Delayed ms={delayOf(a) + 400}><Burst fixed x="50%" y="48%" count={50} spread={340} /></Delayed>}
      {pub.players.length > 3 && (
        <div className="rest stagger-fade">{pub.players.slice(3).map((p) => <PlayerChip key={p.pid} emoji={p.emoji} name={`${p.rank}. ${p.name}${pub.tournoi ? ` · ${placeTournoi(pub, p.pid)}` : ''}`} score={pub.tournoi ? undefined : p.score} color={pub.teams ? TEAMS[p.team ?? 0].color : undefined} />)}</div>
      )}
    </>
  );
}

/** Trophées : les cartes apparaissent une par une */
function Trophies({ pub }: { pub: PubState }) {
  return (
    <>
      <h1 className="zoom-in">🏅 Les trophées</h1>
      <div className="trophy-grid">
        {(pub.trophies ?? []).map((t, i) => (
          <div key={t.id} className="trophy-card pop" style={{ animationDelay: `${300 + i * 900}ms` }}>
            <div className="trophy-icon">{t.icon}</div>
            <div className="trophy-title">{t.title}</div>
            <div className="trophy-who">{t.emoji} {t.name}</div>
            <div className="trophy-detail">{t.detail}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/** Gage : machine à sous qui défile puis s'arrête sur le gage tiré au sort */
function GageSlot({ gage, onReroll }: { gage: PubGage; onReroll: () => void }) {
  const [rows, setRows] = useState<string[]>(['', gage.text, '']);
  const [spinning, setSpinning] = useState(true);
  useEffect(() => {
    const list = getGages();
    const rnd = () => list[Math.floor(Math.random() * list.length)] ?? gage.text;
    const t0 = Date.now();
    let id = 0;
    setSpinning(true);
    const step = () => {
      const el = Date.now() - t0;
      if (el > 2600) { setRows([rnd(), gage.text, rnd()]); setSpinning(false); sfx.found(); return; }
      setRows((r) => [r[1], r[2], rnd()]);
      sfx.tick();
      id = window.setTimeout(step, 70 + Math.pow(el / 2600, 2) * 320);
    };
    step();
    return () => clearTimeout(id);
  }, [gage.seq, gage.text]);
  return (
    <>
      <h1 className="zoom-in">🎲 Gage pour {gage.label}</h1>
      <div className={`slot ${spinning ? 'spinning' : 'done'}`}>
        <div className="slot-row dim">{rows[0]}</div>
        <div className="slot-row mid">{rows[1]}</div>
        <div className="slot-row dim">{rows[2]}</div>
      </div>
      <div className="row center-row">
        <button className="btn" disabled={spinning} onClick={onReroll}>🎲 Autre gage</button>
      </div>
    </>
  );
}

function SoireeModal({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState(() => getSoiree());
  return (
    <Modal onClose={onClose}>
      <h2>🌙 Classement de la soirée</h2>
      <p className="muted">{s.games} partie{s.games > 1 ? 's' : ''} · 1er : 10 pts, 2e : 7, 3e : 5, 4e : 3, ensuite 1.</p>
      {s.players.length === 0 ? <p>Pas encore de partie terminée.</p> : (
        <div className="col" style={{ gap: 6 }}>
          {s.players.map((p, i) => (
            <div key={p.key} className="soiree-row">
              <b>{i + 1}</b><span className="grow">{i === 0 && '👑 '}{p.name}</span>
              <small className="muted">{p.wins} victoire{p.wins > 1 ? 's' : ''} · {p.games} partie{p.games > 1 ? 's' : ''}</small>
              <b className="gold">{p.points} pts</b>
            </div>
          ))}
        </div>
      )}
      <div className="row center-row">
        <button className="btn btn-ghost" onClick={() => { if (confirm('Remettre le classement de la soirée à zéro ?')) { resetSoiree(); setS(getSoiree()); } }}>Remettre à zéro</button>
        <button className="btn" onClick={onClose}>Fermer</button>
      </div>
    </Modal>
  );
}

function GagesModal({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState(() => getGages());
  const [text, setText] = useState('');
  const save = (l: string[]) => { setList(l); setGages(l); };
  const add = () => { const t = text.trim(); if (t) { save([...list, t.slice(0, 140)]); setText(''); } };
  return (
    <Modal onClose={onClose}>
      <h2>✏️ Mes gages</h2>
      <p className="muted small">{list.length} gages. Le dernier de la partie en reçoit un au hasard.</p>
      <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input" placeholder="Ajouter un gage…" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary" disabled={!text.trim()}>Ajouter</button>
      </form>
      <div className="gage-list">
        {list.map((g, i) => (
          <div key={`${i}-${g}`} className="gage-item"><span className="grow">{g}</span><button className="btn btn-sm btn-ghost" title="Retirer" onClick={() => save(list.filter((_, j) => j !== i))}>✕</button></div>
        ))}
      </div>
      <div className="row center-row">
        <button className="btn btn-ghost" onClick={() => { resetGages(); setList(getGages()); }}>Remettre la liste de départ</button>
        <button className="btn" onClick={onClose}>Fermer</button>
      </div>
    </Modal>
  );
}
