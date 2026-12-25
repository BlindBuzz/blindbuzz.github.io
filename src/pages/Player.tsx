import { useEffect, useRef, useState } from 'react';
import { CardView, Confetti, EMOJIS, go, Ring, useClockOffset, useNow } from '../components/common';
import { Burst, CountUp, EmojiRain } from '../components/fx';
import { HintPill } from '../components/Hint';
import { SpecialBadge, SpecialBanner } from '../components/Special';
import { TeamBars } from '../components/Teams';
import { fmtYear, parseYear, scaled, TEAMS } from '../game/rules';
import { SalleTel, type PriveRecu, type Redemande } from '../components/SalleTel';
import { INTEGRE } from '../integre/etat';
import type { Avis } from '../jeux/PopTel';
import { AnnonceEpreuve, Bilan, Dernier, enDanger, Grille, horsCourse, Marches, Nom, placeTournoi, PointsDuel, qualifie, QuestionLue, VerdictTournoi } from '../components/Epreuves';
import { REACTIONS, type Card, type Msg, type PubRoom, type PubState, type Verdict } from '../net/protocol';
import { openTransport, type NetStatus, type Transport } from '../net/transport';
import { uid } from '../storage';

export interface Me { pid: string; name: string; emoji: string }
const meKey = (pin: string) => `buzzik.me.${pin}`;
const lastName = () => localStorage.getItem('buzzik.name') || '';
const lastEmoji = () => localStorage.getItem('buzzik.emoji') || EMOJIS[Math.floor(Math.random() * EMOJIS.length)];

/** En mode test (plusieurs onglets du même navigateur), chaque onglet garde sa propre identité */
const idStore = (local: boolean) => (local ? sessionStorage : localStorage);
function loadMe(pin: string, local: boolean): Me | null {
  try { return JSON.parse(idStore(local).getItem(meKey(pin)) || 'null'); } catch { return null; }
}

// ---------- la salle de la soirée : ce téléphone y revient tout seul ----------
const SALLE = 'buzzik.salle';
function derniereSalle(): string | null {
  try {
    const d = JSON.parse(localStorage.getItem(SALLE) || 'null') as { pin: string; at: number } | null;
    return d && /^\d{6}$/.test(d.pin) && Date.now() - d.at < 12 * 3600_000 ? d.pin : null;
  } catch { return null; }
}
const noterSalle = (pin: string) => { try { localStorage.setItem(SALLE, JSON.stringify({ pin, at: Date.now() })); } catch { /* plein */ } };
const oublierSalle = (pin: string) => { if (derniereSalle() === pin) localStorage.removeItem(SALLE); };

// =====================================================================
// Accueil téléphone : saisir le PIN (si on n'est pas arrivé par le QR code)

export function JoinPage() {
  const [pin, setPin] = useState('');
  // site rouvert pendant la soirée : on retourne directement dans la salle (le bouton « Quitter la salle » l'oublie)
  const [retour] = useState(derniereSalle);
  useEffect(() => { if (retour) location.replace(`#/j/${retour}`); }, [retour]);
  if (retour) return null;
  return (
    <div className="app phone">
      <div className="phone-join col">
        <div className="logo big">Blind<b>Buzz</b></div>
        <p className="muted center">Entre le code affiché sur le grand écran</p>
        <input className="input pin-input" inputMode="numeric" maxLength={6} placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        <button className="btn btn-primary btn-big" disabled={pin.length !== 6} onClick={() => go(`/j/${pin}`)}>Continuer</button>
        <a className="small muted center" href="#/host">Je suis l'animateur →</a>
        <a className="small muted center" href="#/apero">🍻 Mini-jeux ApéroBuzz →</a>
      </div>
    </div>
  );
}

// =====================================================================

export function PlayerPage({ pin, local }: { pin: string; local: boolean }) {
  const [me, setMe] = useState<Me | null>(() => loadMe(pin, local));
  const store = idStore(local);
  const [kicked, setKicked] = useState(false);
  const [fini, setFini] = useState(false);
  const sortir = () => { store.removeItem(meKey(pin)); oublierSalle(pin); };
  if (fini) {
    return (
      <div className="app phone"><div className="phone-join col center">
        <div className="big-emoji">🌙</div><h2>La soirée est terminée</h2><p className="muted">Merci d'avoir joué !</p>
        <a className="btn" href="#/">Rejoindre une autre salle</a>
      </div></div>
    );
  }
  if (kicked) {
    return (
      <div className="app phone"><div className="phone-join col center">
        <div className="big-emoji">👋</div><h2>Tu as été retiré de la partie</h2>
        <button className="btn" onClick={() => { setKicked(false); setMe(null); }}>Rejoindre à nouveau</button>
      </div></div>
    );
  }
  if (!me) return <NameForm pin={pin} onDone={(m) => { store.setItem(meKey(pin), JSON.stringify(m)); setMe(m); }} />;
  return <Controller key={me.pid} pin={pin} local={local} me={me}
    onMe={(m) => { store.setItem(meKey(pin), JSON.stringify(m)); setMe(m); }}
    onKicked={() => { sortir(); setKicked(true); }}
    onFini={() => { sortir(); setFini(true); }}
    onQuitter={() => { sortir(); go('/'); }} />;
}

function NameForm({ pin, onDone }: { pin: string; onDone: (m: Me) => void }) {
  const [name, setName] = useState(lastName);
  const [emoji, setEmoji] = useState(lastEmoji);
  const [pick, setPick] = useState(false);
  const submit = () => {
    const n = name.trim().slice(0, 16);
    if (!n) return;
    localStorage.setItem('buzzik.name', n);
    localStorage.setItem('buzzik.emoji', emoji);
    onDone({ pid: uid(), name: n, emoji });
  };
  return (
    <div className="app phone">
      <form className="phone-join col" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="logo big">Blind<b>Buzz</b></div>
        <div className="muted center small">Salle {pin} · tu restes connecté pour toute la soirée</div>
        <button type="button" className="avatar-btn" onClick={() => setPick(!pick)}>{emoji}</button>
        {pick && (
          <div className="emoji-grid pop">
            {EMOJIS.map((e) => <button type="button" key={e} className={e === emoji ? 'on' : ''} onClick={() => { setEmoji(e); setPick(false); }}>{e}</button>)}
          </div>
        )}
        <input className="input name-input" placeholder="Ton pseudo" maxLength={16} value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary btn-big" disabled={!name.trim()}>C'est parti !</button>
      </form>
    </div>
  );
}

// =====================================================================

interface Attempt { gid: number; text: string; v?: Verdict; pts?: number }

export function Controller({ pin, local, me, onMe, onKicked, onFini, onQuitter }: { pin: string; local: boolean; me: Me; onMe: (m: Me) => void; onKicked: () => void; onFini: () => void; onQuitter: () => void }) {
  const [pub, setPub] = useState<PubState | null>(null);
  // entre deux parties, et pendant ApéroBuzz : l'état de la salle remplace celui de la partie
  const [salle, setSalle] = useState<PubRoom | null>(null);
  const [prive, setPrive] = useState<PriveRecu | null>(null);
  const [redemande, setRedemande] = useState<Redemande | null>(null);
  const [avis, setAvis] = useState<Avis | null>(null);
  const enPartie = useRef(false);
  // même prénom qu'une personne absente : on demande « C'est toi ? » avant de reprendre sa place
  const [retour, setRetour] = useState<{ as: string; emoji?: string } | null>(null);
  const neuf = useRef(INTEGRE); // dans une diapo Ouizz, c'est Ouizz qui sait qui est qui
  const parti = useRef(false);
  const vuEcran = useRef(Date.now());
  const [absent, setAbsent] = useState(false);
  const [net, setNet] = useState<NetStatus>('connecting');
  const [answer, setAnswer] = useState<{ card: Card; round: string; n?: number } | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [buzzSent, setBuzzSent] = useState(0);
  const tr = useRef<Transport | null>(null);
  const meRef = useRef(me);
  meRef.current = me;
  const roundKey = pub ? `${pub.epreuve?.id ?? ''}${pub.tournoi?.barrage ? 'b' : ''}${pub.idx}` : '';
  const roundRef = useRef(roundKey);
  roundRef.current = roundKey;

  useEffect(() => {
    const t = openTransport(pin, local);
    tr.current = t;
    const moi = () => ({ pid: meRef.current.pid, name: meRef.current.name, emoji: meRef.current.emoji, ...(neuf.current ? { neuf: true } : {}) });
    let dernier = 0; // dernier signe de vie envoyé
    const hello = () => { if (!parti.current) t.send({ t: 'hello', ...moi() }); };
    t.onStatus((s) => { setNet(s); if (s === 'online') hello(); });
    t.onMessage((m: Msg) => {
      if (m.t === 'state' || m.t === 'room') { vuEcran.current = Date.now(); setAbsent(false); }
      if (m.t === 'state') {
        setPub(m.s);
        // une partie commence : on se signale tout de suite (hors partie, le téléphone parle moins souvent)
        if (!enPartie.current) { enPartie.current = true; setSalle(null); window.setTimeout(ping, Math.random() * 800); }
        return;
      }
      if (m.t === 'room') {
        enPartie.current = false; setPub(null); setSalle(m.s);
        // diapo Ouizz : ce téléphone a pu s'ouvrir avant le grand écran, qui n'a alors pas entendu son « bonjour »
        if (INTEGRE && !m.s.players.some((p) => p.pid === meRef.current.pid) && Date.now() - dernier > 700) { dernier = Date.now(); window.setTimeout(hello, local ? 0 : Math.random() * 400); }
        return;
      }
      if (m.t === 'closed') { onFini(); return; }
      if (!('to' in m) || m.to !== meRef.current.pid) return;
      if (m.t === 'answer') setAnswer({ card: m.card, round: roundRef.current, n: m.n });
      if (m.t === 'verdict') {
        setAttempts((a) => a.map((x) => (x.gid === m.gid ? { ...x, v: m.v, pts: m.pts } : x)));
        if (m.v === 'ok' || m.v === 'bonus') navigator.vibrate?.([40, 40, 80]);
        else if (m.v === 'non' || m.v === 'presque') navigator.vibrate?.(120);
      }
      if (m.t === 'prive') setPrive({ id: m.id, pv: m.pv, x: m.x });
      if (m.t === 'retrait') setRedemande({ id: m.id, l: m.l });
      if (m.t === 'avis') setAvis({ id: m.id, n: m.n, v: m.v, pts: m.pts });
      if (m.t === 'rejoin' && !neuf.current) setRetour((r) => (r?.as === m.as ? r : { as: m.as, emoji: m.emoji }));
      if (m.t === 'kick') onKicked();
    });
    const ping = () => { dernier = Date.now(); if (!parti.current) t.send({ t: 'ping', ...moi() }); };
    const battement = window.setInterval(() => { if (Date.now() - vuEcran.current > 45_000) setAbsent(true); if (Date.now() - dernier >= (enPartie.current ? 3900 : 19_500)) ping(); }, 1000);
    // téléphone déverrouillé : « je suis de retour », sans attendre
    const visible = () => { if (!document.hidden) { dernier = Date.now(); vuEcran.current = Math.max(vuEcran.current, Date.now() - 35_000); hello(); } };
    document.addEventListener('visibilitychange', visible);
    if (!local && !INTEGRE) noterSalle(pin);
    return () => { clearInterval(battement); document.removeEventListener('visibilitychange', visible); t.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, local]);

  // nouvelle musique : on efface la réponse privée et les essais
  useEffect(() => { setAttempts([]); setBuzzSent(0); }, [roundKey]);

  // vibrations : mon tour de répondre, bonne / mauvaise réponse au buzzer, annonce d'une manche spéciale
  const myTurn = pub?.phase === 'buzz' && pub.buzzer?.pid === me.pid && pub.buzzer.stage === 'speak';
  const iFound = !!pub?.found.some((f) => f.pid === me.pid);
  const iBlocked = !!pub?.blocked.includes(me.pid);
  const vib = useRef({ turn: false, found: false, blocked: false, special: '' });
  useEffect(() => {
    if (myTurn && !vib.current.turn) navigator.vibrate?.([120, 60, 120]);
    vib.current.turn = myTurn;
  }, [myTurn]);
  useEffect(() => {
    if (pub?.mode === 'buzzer' && iFound && !vib.current.found) navigator.vibrate?.([40, 40, 80]);
    vib.current.found = iFound;
  }, [iFound, pub?.mode]);
  useEffect(() => {
    if (iBlocked && !vib.current.blocked) navigator.vibrate?.(250);
    vib.current.blocked = iBlocked;
  }, [iBlocked]);
  const specialKey = pub?.phase === 'intro' && pub.special ? `${pub.idx}:${pub.special}` : '';
  useEffect(() => {
    if (specialKey && vib.current.special !== specialKey) navigator.vibrate?.([60, 50, 60, 50, 140]);
    if (specialKey) vib.current.special = specialKey;
  }, [specialKey]);

  const lastReact = useRef(0);
  const [reactCool, setReactCool] = useState(false);
  // l'emoji touché grossit et s'envole depuis le bouton (6 au maximum à l'écran)
  const [flyers, setFlyers] = useState<{ id: number; e: string; x: number; y: number }[]>([]);
  const react = (e: string, from?: HTMLElement) => {
    if (Date.now() - lastReact.current < 800) return;
    lastReact.current = Date.now();
    if (from) {
      const r = from.getBoundingClientRect();
      const id = Date.now();
      setFlyers((f) => [...f.slice(-5), { id, e, x: r.left + r.width / 2, y: r.top + r.height / 2 }]);
      window.setTimeout(() => setFlyers((f) => f.filter((x) => x.id !== id)), 1100);
    }
    setReactCool(true);
    setTimeout(() => setReactCool(false), 800);
    navigator.vibrate?.(20);
    tr.current?.send({ t: 'react', pid: me.pid, e });
  };

  const send = (m: Msg) => tr.current?.send(m);
  const offset = useClockOffset(pub?.now);

  const quitter = () => {
    if (!confirm('Quitter la salle ? Tu pourras revenir avec le code.')) return;
    parti.current = true;
    send({ t: 'leave', pid: me.pid });
    window.setTimeout(onQuitter, 250); // laisse partir le message
  };

  if (retour) {
    return (
      <div className="app phone"><div className="phone-join col center" data-retour>
        <div className="big-emoji pop">{retour.emoji ?? me.emoji}</div>
        <h2>{me.name} est déjà dans la salle</h2>
        <p className="muted">C'est toi, avec un autre téléphone ou une autre page ?</p>
        <button className="btn btn-primary btn-big" onClick={() => { setRetour(null); onMe({ ...me, pid: retour.as, emoji: retour.emoji ?? me.emoji }); }}>Oui, c'est moi</button>
        <button className="btn btn-big" onClick={() => { neuf.current = true; setRetour(null); send({ t: 'hello', pid: me.pid, name: me.name, emoji: me.emoji, neuf: true }); }}>Non, je suis quelqu'un d'autre</button>
      </div></div>
    );
  }

  if (!pub && salle) return <SalleTel absent={absent} salle={salle} me={me} prive={prive} redemande={redemande} avis={avis} net={net} send={send} onQuitter={quitter} />;

  if (!pub) {
    return (
      <div className="app phone"><div className="phone-join col center">
        <div className="big-emoji spin-slow">{me.emoji}</div>
        <h2>{net === 'online' ? 'En attente du grand écran…' : 'Connexion…'}</h2>
        {INTEGRE ? <p className="muted small">Le jeu arrive, regarde le grand écran.</p> : <>
        <p className="muted small">Salle {pin} · garde cette page ouverte, elle se réveille dès que le site est ouvert sur l'écran.</p>
        <button className="btn btn-ghost small" onClick={quitter}>Quitter la salle</button></>}
      </div></div>
    );
  }

  const mine = pub.players.find((p) => p.pid === me.pid);
  const myFound = pub.found.find((f) => f.pid === me.pid);

  return (
    <div className={`app phone phase-${pub.phase}`} data-phase={pub.phase}>
      <header className="phone-top" style={pub.teams ? { borderBottom: `4px solid ${TEAMS[mine?.team ?? 0].color}` } : undefined}>
        <span className="pt-me">{pub.teams ? TEAMS[mine?.team ?? 0].emoji : me.emoji} {me.name}</span>
        {pub.phase !== 'lobby' && !(pub.target === 'culture' && ['end', 'epreuve', 'verdict'].includes(pub.phase)) && (pub.epreuve?.id !== 'suite' || pub.tournoi?.barrage) && <span className="pt-idx">{pub.tournoi?.barrage ? '⚡ Barrage' : `${pub.idx + 1}${pub.total ? `/${pub.total}` : ''}`}</span>}
        <span className="pt-score">{mine && pub.tournoi && (pub.phase === 'end' || horsCourse(pub, me.pid)) ? (pub.phase === 'end' ? placeTournoi(pub, me.pid) : '👀 Hors course') : mine ? <><CountUp value={mine.score} /> pt{mine.score > 1 ? 's' : ''} · {mine.rank}<sup>{mine.rank === 1 ? 'er' : 'e'}</sup></> : '…'}</span>
        {net !== 'online' && <span className="net net-connecting" />}
      </header>
      <main className="phone-main" key={pub.phase === 'buzz' ? 'listen' : pub.phase}>
        {pub.phase === 'lobby' && (
          <div className="col center">
            <div className="big-emoji pop">{me.emoji}</div>
            <h2>Tu es dans la partie !</h2>
            <p className="muted">{pub.players.length} joueur{pub.players.length > 1 ? 's' : ''} · regarde le grand écran</p>
            {pub.teams > 0 && (
              <div className="team-pick">
                <b>Choisis ton équipe</b>
                {TEAMS.slice(0, pub.teams).map((t, i) => (
                  <button key={t.name} type="button" className={`team-btn ${(mine?.team ?? 0) === i ? 'on' : ''}`} style={{ ['--team' as string]: t.color }}
                    onClick={() => { navigator.vibrate?.(20); send({ t: 'team', pid: me.pid, team: i }); }}>
                    <span>{t.emoji} {t.name}</span><small>{pub.players.filter((p) => (p.team ?? 0) === i).length} joueur{pub.players.filter((p) => (p.team ?? 0) === i).length > 1 ? 's' : ''}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="mode-tip">{pub.tournoi ? '🏆 Tournoi QuizzBuzz : trois épreuves, et les derniers sortent à la fin de chacune. Ton téléphone est ton buzzer.' + (pub.tournoi.cap ? ` Au buzz, à ${pub.tournoi.cap} points, ta place est assurée et tu ne buzzes plus.` : '') : pub.target === 'annee' ? "⏱️ TimeBuzz : l'œuvre s'affiche, tape l'année de sa sortie (une seule réponse). Plus tu es proche, plus tu marques !" : pub.target === 'culture' ? '🧠 QuizzBuzz : des questions de culture générale, avec ton téléphone comme buzzer. Les règles de chaque épreuve arrivent sur le grand écran.' : pub.mode === 'buzzer' ? '🔴 Mode buzzer : buzze dès que tu reconnais la musique, puis réponds à voix haute.' : '⌨️ Réponse écrite : tape le nom du film, de la série, du jeu… le plus vite possible.'}</div>
          </div>
        )}
        {(pub.hint || pub.diff) && !(pub.phase === 'buzz' && pub.buzzer?.pid === me.pid) && <div className="hint-row"><HintPill key={pub.idx} hint={pub.hint} diff={pub.diff} theme={pub.question} pts={pub.target === 'culture' && !pub.tournoi?.barrage ? pub.rules.pointsRight : undefined} small /></div>}
        {pub.phase === 'intro' && (
          <div className="col center">
            <div className="intro-num small-num drop-big">{pub.idx + 1}</div>
            {pub.special ? <SpecialBanner kind={pub.special} pub={pub} small /> : <p className="muted">{qualifie(pub, me.pid) ? '🎯 Ta place est assurée, regarde les autres.' : 'Prépare-toi…'}</p>}
          </div>
        )}
        {pub.question?.text && !(pub.phase === 'buzz' && pub.buzzer?.pid === me.pid && (answer || pub.buzzer.stage === 'judge')) && <div className="qz-tel">{pub.question.text}</div>}
        {pub.phase === 'epreuve' && <AnnonceEpreuve pub={pub} me={me.pid} />}
        {pub.phase === 'grille' && pub.grille && (pub.grille.pid === me.pid || pub.grille.choix !== undefined
          ? <Grille pub={pub} me={me.pid} onChoisir={(i) => { navigator.vibrate?.(40); send({ t: 'theme', pid: me.pid, i }); }} />
          : <div className="col center"><div className="big-emoji pop">🤔</div><h2><Nom p={pub.players.find((p) => p.pid === pub.grille!.pid)} /> choisit son thème</h2>{pub.grille.arbitre === me.pid && <p className="qz-role">⚖️ Cette fois, c'est toi qui vérifies les réponses.</p>}</div>)}
        {pub.phase === 'serie' && pub.serie && (
          <SerieTel pub={pub} me={me.pid} offset={offset} answer={answer?.n === pub.serie.n ? answer.card : null}
            onPeek={() => send({ t: 'peek', pid: me.pid })} onJuge={(ok, n) => { navigator.vibrate?.(30); send({ t: 'juge', pid: me.pid, ok, n }); }} />
        )}
        {pub.phase === 'bilan' && pub.serie && <Bilan pub={pub} petit />}
        {pub.phase === 'verdict' && pub.tournoi && <VerdictTournoi pub={pub} me={me.pid} />}
        {pub.lecture && !(pub.phase === 'buzz' && pub.buzzer?.pid === me.pid) && <div className="qz-lecture-tel"><PointsDuel pub={pub} /><QuestionLue pub={pub} offset={offset} petit /></div>}
        {pub.target === 'annee' && pub.shown && (pub.phase === 'listen' || pub.phase === 'buzz') && (
          <div className="shown-row"><CardView card={pub.shown} compact /></div>
        )}
        {pub.special && (pub.phase === 'listen' || pub.phase === 'buzz' || pub.phase === 'reveal') && !(pub.phase === 'buzz' && pub.buzzer?.pid === me.pid) && (
          <div className="special-row"><SpecialBadge kind={pub.special} /></div>
        )}
        {pub.duel && !pub.duel.includes(me.pid) && pub.phase === 'listen' && <div className="col center"><h2>{pub.duel.map((pid, i) => <span key={pid}>{i > 0 && ' contre '}<Nom p={pub.players.find((p) => p.pid === pid)} /></span>)}</h2><p className="muted">Tu regardes ce {pub.tournoi?.barrage ? 'barrage' : 'face à face'}. Ne souffle pas 🤫</p></div>}
        {pub.phase === 'listen' && qualifie(pub, me.pid) && <div className="col center qz-place"><div className="big-emoji pop">🎯</div><h2>Ta place est assurée !</h2><p className="muted">Tu as atteint les {pub.tournoi!.cap} points : tu ne buzzes plus jusqu'à la prochaine épreuve. Ne souffle pas 🤫</p></div>}
        {pub.mode === 'buzzer' && (pub.phase === 'buzz' || (pub.phase === 'listen' && !qualifie(pub, me.pid) && (!pub.duel || pub.duel.includes(me.pid)))) && (
          <BuzzerPad pub={pub} me={me} offset={offset} sent={buzzSent}
            answer={answer && answer.round === roundKey ? answer.card : null}
            onBuzz={() => { setBuzzSent(Date.now()); navigator.vibrate?.(60); send({ t: 'buzz', pid: me.pid }); }}
            onPeek={() => send({ t: 'peek', pid: me.pid })}
            onJudge={(ok, plus) => send({ t: 'judge', pid: me.pid, ok, plus })} />
        )}
        {pub.target === 'annee' && pub.phase === 'listen' && (
          <YearPad pub={pub} offset={offset} attempts={attempts}
            onGuess={(text) => {
              const gid = Date.now();
              const y = parseYear(text);
              setAttempts((a) => [...a, { gid, text: y !== undefined ? fmtYear(y) : text }]);
              send({ t: 'guess', pid: me.pid, text, gid });
            }} me={me.pid} />
        )}
        {pub.mode === 'ecrit' && pub.target !== 'annee' && pub.phase === 'listen' && (
          <TypePad pub={pub} offset={offset} found={myFound} attempts={attempts}
            onGuess={(text) => {
              const gid = Date.now();
              setAttempts((a) => [...a, { gid, text }]);
              send({ t: 'guess', pid: me.pid, text, gid });
            }} />
        )}
        {pub.phase === 'reveal' && pub.card && (
          <div className="col center">
            {myFound && <Burst fixed x="50%" y="30%" count={34} spread={170} emojis={['⭐', '✨', '🎉', pub.target === 'culture' ? '🧠' : '🎶']} />}
            {pub.target === 'annee' ? <YearMine pub={pub} me={me.pid} /> : (
            <div className={`my-result ${myFound ? 'good fx-good' : pub.blocked.includes(me.pid) ? 'bad fx-bad' : 'bad pop'}`}>{myFound ? `✅ +${myFound.pts} pt${myFound.pts > 1 ? 's' : ''}` : pub.blocked.includes(me.pid) ? '❌ Raté' : qualifie(pub, me.pid) || (pub.duel && !pub.duel.includes(me.pid)) ? '👀 La réponse' : '😶 Pas trouvé'}</div>
            )}
            {myFound && qualifie(pub, me.pid) && <p className="qz-role">🎯 {pub.tournoi!.cap} points : ta place est assurée pour la suite !</p>}
            <CardView card={pub.card} yearBig={pub.target === 'annee'} />
            {pub.encore && (
              pub.encore.on
                ? <div className="encore-banner small pop">🎶 On écoute jusqu'au bout !</div>
                : (
                  <button type="button" className={`encore-btn ${pub.encore.pids.includes(me.pid) ? 'on' : ''}`} aria-pressed={pub.encore.pids.includes(me.pid)}
                    onClick={() => { navigator.vibrate?.(20); send({ t: 'encore', pid: me.pid }); }}>
                    <span key={String(pub.encore.pids.includes(me.pid))} className="encore-ico">🎶</span> Encore !
                    <small>{pub.encore.count}/{pub.encore.need}</small>
                  </button>
                )
            )}
          </div>
        )}
        {pub.phase === 'scores' && mine && (
          <div className="col center"><div className="big-rank pop">{mine.rank}<sup>{mine.rank === 1 ? 'er' : 'e'}</sup></div><p>{mine.score} point{mine.score > 1 ? 's' : ''}</p>{pub.tournoi && (horsCourse(pub, me.pid) ? <p className="muted">👀 Hors course</p> : enDanger(pub, mine) ? <p className="qz-role">🔥 Zone rouge : seuls les {pub.tournoi.places} premiers scores continuent.</p> : qualifie(pub, me.pid) ? <p className="qz-role">🎯 Ta place est assurée.</p> : null)}{pub.teams > 0 && <TeamBars players={pub.players} teams={pub.teams} />}</div>
        )}
        {pub.phase === 'end' && mine && (
          <div className="col center">
            {mine.rank === 1 && <Confetti count={45} />}
            {(pub.trophies ?? []).some((t) => t.pid === me.pid) && <EmojiRain emojis={(pub.trophies ?? []).filter((t) => t.pid === me.pid).map((t) => t.icon)} count={22} />}
            <div className="big-emoji fx-good">{['🏆', '🥈', '🥉'][mine.rank - 1] ?? '🎉'}</div>
            <h2>{mine.rank}<sup>{mine.rank === 1 ? 'er' : 'e'}</sup> sur {pub.players.length}</h2>
            {pub.tournoi && <p className="qz-role">{mine.rank === 1 ? '🏆 Tu gagnes le tournoi !' : placeTournoi(pub, me.pid, true)}</p>}
            <p>{pub.tournoi ? 'Garde' : `${mine.score} points · garde`} ton téléphone, {INTEGRE ? 'le quiz continue' : 'le prochain jeu arrive'} !</p>
            {pub.teams > 0 && <TeamBars players={pub.players} teams={pub.teams} />}
            {pub.gage?.pids.includes(me.pid) && (
              <div className="my-gage" style={{ animationDelay: '3s' }}>
                <div>🎲 Ton gage</div>
                <b>{pub.gage.text}</b>
              </div>
            )}
            {(pub.trophies ?? []).filter((t) => t.pid === me.pid).map((t) => (
              <div key={t.id} className="my-trophy pop">
                <span className="trophy-icon">{t.icon}</span>
                <div><b>{t.title}</b><div className="muted small">{t.detail}</div></div>
              </div>
            ))}
            {(pub.trophies ?? []).some((t) => t.pid !== me.pid) && (
              <div className="other-trophies muted small">
                {(pub.trophies ?? []).filter((t) => t.pid !== me.pid).map((t) => <div key={t.id}>{t.icon} {t.title} : {t.emoji} {t.name}</div>)}
              </div>
            )}
          </div>
        )}
      </main>
      {!(pub.phase === 'buzz' && pub.buzzer?.pid === me.pid) && !(pub.phase === 'serie' && pub.serie?.arbitre === me.pid) && (
        <div className={`react-bar ${pub.mode === 'ecrit' && pub.phase === 'listen' ? 'compact' : ''}`}>
          {REACTIONS.map((e) => <button key={e} type="button" disabled={reactCool} onClick={(ev) => react(e, ev.currentTarget)}>{e}</button>)}
        </div>
      )}
      {flyers.map((f) => <span key={f.id} className="react-fly" style={{ left: f.x, top: f.y }} aria-hidden>{f.e}</span>)}
    </div>
  );
}

// ---------- QuizzBuzz : 4 à la suite ----------
function SerieTel({ pub, me, offset, answer, onPeek, onJuge }: { pub: PubState; me: string; offset: number; answer: Card | null; onPeek: () => void; onJuge: (ok: boolean, n: number) => void }) {
  const s = pub.serie!;
  const now = useNow(150) + offset;
  const left = pub.pausedLeft ?? Math.max(0, pub.deadline - now);
  const joue = s.pid === me, juge = s.arbitre === me, solo = joue && juge;
  const [vu, setVu] = useState(0); // en solo : on a demandé la réponse de la question `vu`
  const [fait, setFait] = useState(0);
  // la réponse n'est pas arrivée (réseau) : on la redemande
  const attend = juge && !answer && (!solo || vu === s.n);
  const demander = useRef(onPeek);
  demander.current = onPeek;
  useEffect(() => { if (!attend) return; const id = window.setInterval(() => demander.current(), 900); return () => clearInterval(id); }, [attend, s.n]);
  const verdict = (ok: boolean) => { if (fait === s.n) return; setFait(s.n); onJuge(ok, s.n); };
  // un verdict perdu en route : les boutons se rallument au bout de 1,5 s
  useEffect(() => { if (!fait || fait !== s.n) return; const id = window.setTimeout(() => setFait(0), 1500); return () => clearTimeout(id); }, [fait, s.n]);
  return (
    <div className="col center qz-serie petit">
      <div className="qz-serie-ligne"><Marches s={s} /><Ring left={left} total={pub.dur} size={64} /></div>
      {joue ? <h2 className="qz-role">🎤 Réponds à voix haute !</h2> : juge ? <h2 className="qz-role">⚖️ Tu vérifies les réponses</h2> : <h2><Nom p={pub.players.find((p) => p.pid === s.pid)} /></h2>}
      <div key={s.n} className="qz-tel zoom-in">{s.q}</div>
      {juge && (solo && vu !== s.n
        ? <button className="btn btn-big" onClick={() => { setVu(s.n); onPeek(); }}>👀 J'ai répondu, voir la réponse</button>
        : <>
            <div className="qz-reponse">{answer ? <><b>{answer.title}</b>{!!answer.aliases?.length && <small>ou {answer.aliases.join(', ')}</small>}</> : '…'}</div>
            <div className="judge-btns">
              <button className="btn btn-good btn-huge" disabled={!answer || fait === s.n} onClick={() => verdict(true)}>✅ Bon</button>
              <button className="btn btn-bad btn-huge" disabled={!answer || fait === s.n} onClick={() => verdict(false)}>❌ Faux</button>
            </div>
            <small className="muted">« Je passe » compte comme faux.</small>
          </>)}
      <Dernier s={s} />
    </div>
  );
}

// ---------- mode buzzer ----------
function BuzzerPad({ pub, me, offset, sent, answer, onBuzz, onPeek, onJudge }: {
  pub: PubState; me: Me; offset: number; sent: number; answer: Card | null;
  onBuzz: () => void; onPeek: () => void; onJudge: (ok: boolean, plus?: boolean) => void;
}) {
  const now = useNow(150) + offset;
  const blocked = pub.blocked.includes(me.pid);
  const b = pub.buzzer;
  const paused = pub.pausedLeft !== undefined;
  const [ripples, setRipples] = useState<number[]>([]);

  if (pub.phase === 'buzz' && b) {
    const who = pub.players.find((p) => p.pid === b.pid);
    if (b.pid !== me.pid) {
      return <div className="col center other-buzz"><div className="big-emoji pop">{who?.emoji}</div><h2>{who?.name} a buzzé !</h2><p className="muted">🤫 Chut, laisse-lui la parole…</p></div>;
    }
    const left = paused ? 0 : Math.max(0, b.deadline - now);
    if (b.stage === 'speak' && !answer) {
      return (
        <div className="col center my-turn">
          <h1 className="pop">🎤 À toi !</h1>
          <p className="big-text">Dis ta réponse à voix haute</p>
          <Ring left={left} total={pub.rules.answerTime * 1000} size={120} />
          <button className="btn btn-big" onClick={onPeek}>👀 J'ai répondu, voir la réponse</button>
        </div>
      );
    }
    return (
      <div className="col center my-turn">
        <p className="muted">La bonne réponse (ne la montre pas !)</p>
        {answer ? <CardView card={answer} /> : <p>Chargement…</p>}
        <h2>Tu avais bon ?</h2>
        <div className="judge-btns">
          <button className="btn btn-good btn-big" onClick={() => onJudge(true)}>✅ Oui (+{scaled(pub.rules.pointsRight, pub.special)})</button>
          <button className="btn btn-bad btn-big" onClick={() => onJudge(false)}>❌ Non</button>
          {pub.special === 'bonus' && <button className="btn btn-good btn-big judge-plus" onClick={() => onJudge(true, true)}>✅ + artiste (+{scaled(pub.rules.pointsRight + 1, pub.special)})</button>}
        </div>
        <small className="muted">Sois honnête 😇</small>
      </div>
    );
  }

  if (blocked) {
    return <div className="col center"><div className="buzzer locked"><span className="lock-ico">🔒</span></div><h2 className="pop">Bloqué pour cette {pub.target === 'culture' ? 'question' : 'musique'}</h2><p className="muted">Les autres peuvent encore buzzer.</p></div>;
  }
  const waiting = sent && Date.now() - sent < 2500;
  return (
    <div className="col center">
      <div className="buzzer-wrap">
        {ripples.map((r) => <span key={r} className="ripple" aria-hidden />)}
        <button className={`buzzer ${waiting ? 'pressed' : ''}`} disabled={paused || !!waiting} onPointerDown={(e) => {
          e.preventDefault();
          const id = Date.now();
          setRipples((l) => [...l.slice(-2), id]);
          window.setTimeout(() => setRipples((l) => l.filter((x) => x !== id)), 800);
          onBuzz();
        }}>
          BUZZ
        </button>
      </div>
      <p className="muted">{paused ? 'Pause…' : waiting ? '…' : 'Appuie dès que tu sais !'}</p>
    </div>
  );
}

// ---------- TimeBuzz : une seule année par joueur ----------
function YearPad({ pub, offset, attempts, onGuess, me }: { pub: PubState; offset: number; attempts: Attempt[]; onGuess: (t: string) => void; me: string }) {
  const [text, setText] = useState('');
  const [bc, setBc] = useState(false); // « av. J.-C. » (objets & monuments)
  const input = useRef<HTMLInputElement>(null);
  const now = useNow(150) + offset;
  const left = pub.pausedLeft ?? Math.max(0, pub.deadline - now);
  const isObject = pub.shown?.category === 'objet';
  const saved = attempts.find((a) => a.v === 'ok' || a.v === 'deja');
  const done = !!saved || !!pub.answered?.includes(me);
  const last = attempts[attempts.length - 1];
  useEffect(() => { if (!done) input.current?.focus(); }, [done]);
  if (done) {
    const year = attempts.find((a) => a.v === 'ok')?.text;
    return (
      <div className="col center year-wait">
        <div className="year-saved fx-good">✅ Réponse enregistrée{year ? ` : ${year}` : ''}</div>
        <p className="muted">Tu ne peux plus la changer. Attends les autres…</p>
        <Ring left={left} total={pub.dur} size={100} />
      </div>
    );
  }
  return (
    <div className="col type-pad">
      <div className="row">
        <Ring left={left} total={pub.dur} size={64} />
        <div className="grow muted small">{isObject ? 'En quelle année ?' : 'En quelle année est sortie cette œuvre ?'} Une seule réponse !</div>
      </div>
      <form className="type-form" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (t) { onGuess(isObject && bc ? `-${t}` : t); setText(''); } }}>
        <input ref={input} className={`input type-input ${last?.v === 'non' ? 'fx-bad' : ''}`} key={last?.gid} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
          placeholder={isObject ? "L'année… (ex. 1889)" : "L'année… (ex. 1994)"} inputMode="numeric" pattern="[0-9]*" autoComplete="off" enterKeyHint="send" maxLength={4} />
        <button className="btn btn-primary btn-big" disabled={!text.trim() || pub.pausedLeft !== undefined}>Envoyer</button>
      </form>
      {isObject && (
        <button type="button" className={`btn bc-toggle ${bc ? 'on' : ''}`} aria-pressed={bc} onClick={() => setBc(!bc)}>
          {bc ? '✔ av. J.-C. (avant Jésus-Christ)' : 'av. J.-C. ?'}
        </button>
      )}
      {last?.v === 'non' && <small className="muted center">Il faut une année en chiffres (ex. 1994).</small>}
      {last?.v === 'trop-tard' && <small className="muted center">Trop tard</small>}
    </div>
  );
}

/** TimeBuzz, à la révélation : ma réponse, l'écart et mes points */
function YearMine({ pub, me }: { pub: PubState; me: string }) {
  const r = pub.yearRes?.find((x) => x.pid === me);
  if (!r) return <div className="my-result bad pop">😶 Pas de réponse</div>;
  return (
    <div className="year-mine">
      <div className={`my-result ${r.pts > 0 ? 'good fx-good' : 'bad fx-bad'}`}>{r.pts > 0 ? `✅ +${r.pts} pts` : '❌ Trop loin'}</div>
      <div>Ta réponse : <b>{fmtYear(r.guess)}</b> · {r.gap === 0 ? '🎯 pile !' : `à ${r.gap} an${r.gap > 1 ? 's' : ''}`}</div>
    </div>
  );
}

// ---------- mode réponse écrite ----------
function TypePad({ pub, offset, found, attempts, onGuess }: {
  pub: PubState; offset: number; found?: { pts: number }; attempts: Attempt[]; onGuess: (t: string) => void;
}) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const now = useNow(150) + offset;
  const left = pub.pausedLeft ?? Math.max(0, pub.deadline - now);
  useEffect(() => { if (!found) input.current?.focus(); }, [found]);
  if (found) {
    return (
      <div className="col center">
        <Burst fixed x="50%" y="28%" count={34} spread={170} emojis={['⭐', '✨', '🎉']} />
        <div className="my-result good fx-good">✅ Trouvé ! +{found.pts} pts</div>
        <p className="muted">Attends les autres…</p>
        <Ring left={left} total={pub.dur} size={100} />
      </div>
    );
  }
  const last = attempts[attempts.length - 1];
  return (
    <div className="col type-pad">
      <div className="row">
        <Ring left={left} total={pub.dur} size={64} />
        <div className="grow muted small">Le nom du film, de la série, du jeu, du dessin animé…</div>
      </div>
      <form className="type-form" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (t) { onGuess(t); setText(''); input.current?.focus(); } }}>
        <input ref={input} className={`input type-input ${last?.v === 'non' ? 'fx-bad' : ''}`} key={last?.gid} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Ta réponse…" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" maxLength={60} />
        <button className="btn btn-primary btn-big" disabled={!text.trim() || pub.pausedLeft !== undefined}>Envoyer</button>
      </form>
      <div className="attempts">
        {[...attempts].reverse().slice(0, 6).map((a) => (
          <div key={`${a.gid}-${a.v ?? 'wait'}`} className={`attempt v-${a.v ?? 'wait'} ${a.v === 'ok' || a.v === 'bonus' ? 'fx-good' : a.v === 'non' ? 'fx-bad' : 'slide-in'}`}>
            <span>{a.v === 'presque' ? '🤏' : a.v === 'non' ? '❌' : a.v === 'ok' ? '✅' : a.v === 'bonus' ? '🎤' : '…'}</span>
            <span className="grow">{a.text}</span>
            {a.v === 'bonus' && <small>{a.pts ? `🎤 Bonus artiste ! +${a.pts}` : '🎤 Bonus déjà pris'}</small>}
            {a.v === 'presque' && <small>Presque ! Vérifie l'orthographe</small>}
            {a.v === 'trop-tard' && <small>Trop tard</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
