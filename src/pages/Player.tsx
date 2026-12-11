import { useEffect, useRef, useState } from 'react';
import { CardView, EMOJIS, go, Ring, useClockOffset, useNow } from '../components/common';
import type { Card, Msg, PubState, Verdict } from '../net/protocol';
import { openTransport, type NetStatus, type Transport } from '../net/transport';
import { uid } from '../storage';

interface Me { pid: string; name: string; emoji: string }
const meKey = (pin: string) => `buzzik.me.${pin}`;
const lastName = () => localStorage.getItem('buzzik.name') || '';
const lastEmoji = () => localStorage.getItem('buzzik.emoji') || EMOJIS[Math.floor(Math.random() * EMOJIS.length)];

/** En mode test (plusieurs onglets du même navigateur), chaque onglet garde sa propre identité */
const idStore = (local: boolean) => (local ? sessionStorage : localStorage);
function loadMe(pin: string, local: boolean): Me | null {
  try { return JSON.parse(idStore(local).getItem(meKey(pin)) || 'null'); } catch { return null; }
}

// =====================================================================
// Accueil téléphone : saisir le PIN (si on n'est pas arrivé par le QR code)

export function JoinPage() {
  const [pin, setPin] = useState('');
  return (
    <div className="app phone">
      <div className="phone-join col">
        <div className="logo big">Buzz<b>ik</b></div>
        <p className="muted center">Entre le code affiché sur le grand écran</p>
        <input className="input pin-input" inputMode="numeric" maxLength={6} placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        <button className="btn btn-primary btn-big" disabled={pin.length !== 6} onClick={() => go(`/j/${pin}`)}>Continuer</button>
        <a className="small muted center" href="#/host">Je suis l'animateur →</a>
      </div>
    </div>
  );
}

// =====================================================================

export function PlayerPage({ pin, local }: { pin: string; local: boolean }) {
  const [me, setMe] = useState<Me | null>(() => loadMe(pin, local));
  const store = idStore(local);
  const [kicked, setKicked] = useState(false);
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
    onKicked={() => { store.removeItem(meKey(pin)); setKicked(true); }} />;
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
        <div className="logo big">Buzz<b>ik</b></div>
        <div className="muted center small">Partie {pin}</div>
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

function Controller({ pin, local, me, onMe, onKicked }: { pin: string; local: boolean; me: Me; onMe: (m: Me) => void; onKicked: () => void }) {
  const [pub, setPub] = useState<PubState | null>(null);
  const [net, setNet] = useState<NetStatus>('connecting');
  const [answer, setAnswer] = useState<{ card: Card; round: string } | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [buzzSent, setBuzzSent] = useState(0);
  const tr = useRef<Transport | null>(null);
  const meRef = useRef(me);
  meRef.current = me;
  const roundKey = pub ? `${pub.idx}` : '';
  const roundRef = useRef(roundKey);
  roundRef.current = roundKey;

  useEffect(() => {
    const t = openTransport(pin, local);
    tr.current = t;
    const hello = () => t.send({ t: 'hello', pid: meRef.current.pid, name: meRef.current.name, emoji: meRef.current.emoji });
    t.onStatus((s) => { setNet(s); if (s === 'online') hello(); });
    t.onMessage((m: Msg) => {
      if (m.t === 'state') { setPub(m.s); return; }
      if (!('to' in m) || m.to !== meRef.current.pid) return;
      if (m.t === 'answer') setAnswer({ card: m.card, round: roundRef.current });
      if (m.t === 'verdict') {
        setAttempts((a) => a.map((x) => (x.gid === m.gid ? { ...x, v: m.v, pts: m.pts } : x)));
        if (m.v === 'ok') navigator.vibrate?.([40, 40, 80]);
        else if (m.v === 'non' || m.v === 'presque') navigator.vibrate?.(120);
      }
      if (m.t === 'rejoin') onMe({ ...meRef.current, pid: m.as });
      if (m.t === 'kick') onKicked();
    });
    const ping = window.setInterval(() => t.send({ t: 'ping', pid: meRef.current.pid, name: meRef.current.name, emoji: meRef.current.emoji }), 4000);
    return () => { clearInterval(ping); t.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, local]);

  // nouvelle musique : on efface la réponse privée et les essais
  useEffect(() => { setAttempts([]); setBuzzSent(0); }, [roundKey]);

  const send = (m: Msg) => tr.current?.send(m);
  const offset = useClockOffset(pub?.now);

  if (!pub) {
    return (
      <div className="app phone"><div className="phone-join col center">
        <div className="big-emoji spin-slow">{me.emoji}</div>
        <h2>{net === 'online' ? 'En attente du grand écran…' : 'Connexion…'}</h2>
        <p className="muted small">Partie {pin} · vérifie que le blind test est bien ouvert sur l'écran.</p>
        <button className="btn btn-ghost small" onClick={() => { send({ t: 'leave', pid: me.pid }); onKicked(); }}>Changer de pseudo</button>
      </div></div>
    );
  }

  const mine = pub.players.find((p) => p.pid === me.pid);
  const myFound = pub.found.find((f) => f.pid === me.pid);

  return (
    <div className={`app phone phase-${pub.phase}`} data-phase={pub.phase}>
      <header className="phone-top">
        <span className="pt-me">{me.emoji} {me.name}</span>
        {pub.phase !== 'lobby' && <span className="pt-idx">{pub.idx + 1}{pub.total ? `/${pub.total}` : ''}</span>}
        <span className="pt-score">{mine ? <>{mine.score} pts · {mine.rank}<sup>{mine.rank === 1 ? 'er' : 'e'}</sup></> : '…'}</span>
        {net !== 'online' && <span className="net net-connecting" />}
      </header>
      <main className="phone-main">
        {pub.phase === 'lobby' && (
          <div className="col center">
            <div className="big-emoji pop">{me.emoji}</div>
            <h2>Tu es dans la partie !</h2>
            <p className="muted">{pub.players.length} joueur{pub.players.length > 1 ? 's' : ''} · regarde le grand écran</p>
            <div className="mode-tip">{pub.mode === 'buzzer' ? '🔴 Mode buzzer : buzze dès que tu reconnais la musique, puis réponds à voix haute.' : '⌨️ Réponse écrite : tape le nom du film, de la série, du jeu… le plus vite possible.'}</div>
          </div>
        )}
        {pub.phase === 'intro' && <div className="col center"><div className="intro-num small-num zoom-in">{pub.idx + 1}</div><p className="muted">Prépare-toi…</p></div>}
        {pub.mode === 'buzzer' && (pub.phase === 'listen' || pub.phase === 'buzz') && (
          <BuzzerPad pub={pub} me={me} offset={offset} sent={buzzSent}
            answer={answer && answer.round === roundKey ? answer.card : null}
            onBuzz={() => { setBuzzSent(Date.now()); navigator.vibrate?.(60); send({ t: 'buzz', pid: me.pid }); }}
            onPeek={() => send({ t: 'peek', pid: me.pid })}
            onJudge={(ok) => send({ t: 'judge', pid: me.pid, ok })} />
        )}
        {pub.mode === 'ecrit' && pub.phase === 'listen' && (
          <TypePad pub={pub} offset={offset} found={myFound} attempts={attempts}
            onGuess={(text) => {
              const gid = Date.now();
              setAttempts((a) => [...a, { gid, text }]);
              send({ t: 'guess', pid: me.pid, text, gid });
            }} />
        )}
        {pub.phase === 'reveal' && pub.card && (
          <div className="col center">
            <div className={`my-result pop ${myFound ? 'good' : 'bad'}`}>{myFound ? `✅ +${myFound.pts} pts` : pub.blocked.includes(me.pid) ? '❌ Raté' : '😶 Pas trouvé'}</div>
            <CardView card={pub.card} />
          </div>
        )}
        {pub.phase === 'scores' && mine && (
          <div className="col center"><div className="big-rank pop">{mine.rank}<sup>{mine.rank === 1 ? 'er' : 'e'}</sup></div><p>{mine.score} points</p></div>
        )}
        {pub.phase === 'end' && mine && (
          <div className="col center">
            <div className="big-emoji pop">{['🏆', '🥈', '🥉'][mine.rank - 1] ?? '🎉'}</div>
            <h2>{mine.rank}<sup>{mine.rank === 1 ? 'er' : 'e'}</sup> sur {pub.players.length}</h2>
            <p>{mine.score} points · merci d'avoir joué !</p>
          </div>
        )}
      </main>
    </div>
  );
}

// ---------- mode buzzer ----------
function BuzzerPad({ pub, me, offset, sent, answer, onBuzz, onPeek, onJudge }: {
  pub: PubState; me: Me; offset: number; sent: number; answer: Card | null;
  onBuzz: () => void; onPeek: () => void; onJudge: (ok: boolean) => void;
}) {
  const now = useNow(150) + offset;
  const blocked = pub.blocked.includes(me.pid);
  const b = pub.buzzer;
  const paused = pub.pausedLeft !== undefined;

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
          <button className="btn btn-good btn-big" onClick={() => onJudge(true)}>✅ Oui (+{pub.rules.pointsRight})</button>
          <button className="btn btn-bad btn-big" onClick={() => onJudge(false)}>❌ Non</button>
        </div>
        <small className="muted">Sois honnête 😇</small>
      </div>
    );
  }

  if (blocked) {
    return <div className="col center"><div className="buzzer locked">🔒</div><h2>Bloqué pour cette musique</h2><p className="muted">Les autres peuvent encore buzzer.</p></div>;
  }
  const waiting = sent && Date.now() - sent < 2500;
  return (
    <div className="col center">
      <button className={`buzzer ${waiting ? 'pressed' : ''}`} disabled={paused || !!waiting} onPointerDown={(e) => { e.preventDefault(); onBuzz(); }}>
        BUZZ
      </button>
      <p className="muted">{paused ? 'Pause…' : waiting ? '…' : 'Appuie dès que tu sais !'}</p>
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
        <div className="my-result good pop">✅ Trouvé ! +{found.pts} pts</div>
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
        <input ref={input} className={`input type-input ${last?.v === 'non' ? 'shake' : ''}`} key={last?.gid} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Ta réponse…" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" maxLength={60} />
        <button className="btn btn-primary btn-big" disabled={!text.trim() || pub.pausedLeft !== undefined}>Envoyer</button>
      </form>
      <div className="attempts">
        {[...attempts].reverse().slice(0, 6).map((a) => (
          <div key={a.gid} className={`attempt v-${a.v ?? 'wait'}`}>
            <span>{a.v === 'presque' ? '🤏' : a.v === 'non' ? '❌' : a.v === 'ok' ? '✅' : '…'}</span>
            <span className="grow">{a.text}</span>
            {a.v === 'presque' && <small>Presque ! Vérifie l'orthographe</small>}
            {a.v === 'trop-tard' && <small>Trop tard</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
