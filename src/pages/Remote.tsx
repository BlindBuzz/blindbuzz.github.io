import { useEffect, useRef, useState } from 'react';
import { ReportForm } from '../components/ReportForm';
import { SpecialBadge } from '../components/Special';
import { fmtYear, SPECIALS } from '../game/rules';
import type { Msg, PubState, RemoteCmd } from '../net/protocol';
import { openTransport, type NetStatus, type Transport } from '../net/transport';
import { uid } from '../storage';

// Télécommande de l'animateur sur téléphone : #/r/<PIN>?k=<clé> (la clé est affichée dans le QR code du grand écran).
// Elle reçoit l'état public comme les joueurs, plus un message privé avec le titre de la musique en cours.

interface Info { title: string; song?: string; artist?: string; year?: number; trackId?: string }

const PHASE_LABEL: Record<PubState['phase'], string> = {
  lobby: 'Salle d\'attente', intro: 'Annonce de la musique', listen: 'Écoute', buzz: 'Quelqu\'un a buzzé', reveal: 'Fiche de l\'œuvre', scores: 'Classement', end: 'Fin de partie',
  epreuve: 'Nouvelle épreuve', grille: 'Choix du thème', serie: '4 à la suite', bilan: 'Résultat du tour', verdict: 'Qui continue ?',
};

export function RemotePage({ pin, local, k }: { pin: string; local: boolean; k: string }) {
  const [pub, setPub] = useState<PubState | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [net, setNet] = useState<NetStatus>('connecting');
  const [reporting, setReporting] = useState(false);
  const tr = useRef<Transport | null>(null);
  const rid = useRef(sessionStorage.getItem('buzzik.rid') || '');
  if (!rid.current) { rid.current = `r${uid()}`; sessionStorage.setItem('buzzik.rid', rid.current); }
  const pubRef = useRef<PubState | null>(null);
  pubRef.current = pub;
  const weAlsoPaused = useRef(false);

  useEffect(() => {
    const t = openTransport(pin, local);
    tr.current = t;
    const hello = () => t.send({ t: 'remote-hello', key: k, rid: rid.current });
    t.onStatus((s) => { setNet(s); if (s === 'online') hello(); });
    t.onMessage((m: Msg) => {
      if (m.t === 'state') { setPub(m.s); return; }
      if (m.t === 'room' || m.t === 'closed') { setPub(null); setInfo(null); return; } // entre deux parties
      if (m.t === 'remote-info' && m.to === rid.current) setInfo({ title: m.title, song: m.song, artist: m.artist, year: m.year, trackId: m.trackId });
    });
    const beat = window.setInterval(hello, 5000); // si l'écran a été rechargé, il nous retrouve
    return () => { clearInterval(beat); t.close(); };
  }, [pin, local, k]);

  const cmd = (c: RemoteCmd) => { navigator.vibrate?.(25); tr.current?.send({ t: 'remote', key: k, cmd: c }); };
  const paused = pub?.pausedLeft !== undefined;

  const openReport = () => {
    weAlsoPaused.current = !paused;
    if (!paused) cmd('pause');
    setReporting(true);
  };
  const closeReport = () => {
    setReporting(false);
    if (weAlsoPaused.current && pubRef.current?.pausedLeft !== undefined) cmd('pause');
    weAlsoPaused.current = false;
  };

  if (!k) {
    return <div className="app phone"><div className="phone-join col center"><div className="big-emoji">📱</div><h2>Télécommande</h2><p className="muted">Scanne le QR code « 📱 Télécommande » affiché sur le grand écran.</p></div></div>;
  }
  if (!pub) {
    return (
      <div className="app phone"><div className="phone-join col center">
        <div className="big-emoji spin-slow">📱</div>
        <h2>{net === 'online' ? 'En attente du grand écran…' : 'Connexion…'}</h2>
        <p className="muted small">Salle {pin} · la télécommande s'allume dès qu'un blind test est ouvert sur l'écran.</p>
      </div></div>
    );
  }

  const inGame = pub.phase !== 'lobby' && pub.phase !== 'end';
  const buzzer = pub.buzzer ? pub.players.find((p) => p.pid === pub.buzzer!.pid) : undefined;
  const showInfo = inGame && info && info.title;

  return (
    <div className={`app phone remote phase-${pub.phase}`} data-phase={pub.phase}>
      <header className="phone-top">
        <span className="pt-me">📱 Télécommande{pub.target === 'annee' ? ' · TimeBuzz' : pub.target === 'culture' ? ' · QuizzBuzz' : ''}</span>
        <span className="pt-idx">{pub.tournoi?.barrage ? '⚡ Barrage' : inGame && pub.epreuve?.id !== 'suite' && pub.phase !== 'verdict' ? `${pub.target ? 'Question' : 'Musique'} ${pub.idx + 1}${pub.total ? ` / ${pub.total}` : ''}` : ''}</span>
        {net !== 'online' && <span className="net net-connecting" />}
      </header>
      <main className="phone-main" key={pub.phase === 'buzz' ? 'listen' : pub.phase}>
        <div className="col" style={{ width: '100%', maxWidth: 440, margin: '0 auto' }}>
          <div className="remote-phase">{PHASE_LABEL[pub.phase]}{paused && inGame ? ' · ⏸ en pause' : ''}</div>
          {pub.special && inGame && <div className="special-row"><SpecialBadge kind={pub.special} /></div>}
          {showInfo && (
            <div className="remote-answer">
              <small className="muted">🔒 La réponse (pour toi seul)</small>
              {pub.target === 'annee' && info.year && <b className="year-huge work-year">{fmtYear(info.year)}</b>}
              {(pub.serie?.q || pub.question?.text) && <span>{pub.serie?.q ?? pub.question?.text}</span>}
              <b>{info.title}</b>
              {(info.song || info.artist) && <span>♪ {info.song}{info.song && info.artist ? ' — ' : ''}{info.artist}</span>}
            </div>
          )}

          {pub.phase === 'lobby' && (
            <>
              <p className="center">{pub.players.length} joueur{pub.players.length > 1 ? 's' : ''} dans la salle</p>
              <button className="btn btn-primary btn-huge" disabled={pub.players.length < (pub.tournoi ? 2 : 1)} onClick={() => cmd('start')}>▶ Lancer{pub.tournoi ? ' le tournoi' : ''}</button>
              {pub.teams > 0 && <button className="btn btn-big" onClick={() => cmd('shuffle-teams')}>🔀 Mélanger les équipes</button>}
            </>
          )}

          {pub.phase === 'serie' && (
            <div className="remote-buzz">
              <h2>{pub.players.find((p) => p.pid === pub.serie?.pid)?.name} · {pub.serie?.suite} à la suite</h2>
              <div className="remote-judge">
                <button className="btn btn-good btn-huge" onClick={() => cmd('ok')}>✅ Bonne réponse</button>
                <button className="btn btn-bad btn-huge" onClick={() => cmd('no')}>❌ Faux ou « je passe »</button>
              </div>
            </div>
          )}

          {pub.phase === 'buzz' && buzzer && (
            <div className="remote-buzz">
              <div className="big-emoji">{buzzer.emoji}</div>
              <h2>{buzzer.name} a buzzé</h2>
              <div className="remote-judge">
                <button className="btn btn-good btn-huge" onClick={() => cmd('ok')}>✅ Bonne réponse</button>
                {pub.special === 'bonus' && <button className="btn btn-good btn-big" onClick={() => cmd('okplus')}>✅ + artiste</button>}
                <button className="btn btn-bad btn-huge" onClick={() => cmd('no')}>❌ Mauvaise réponse</button>
              </div>
            </div>
          )}

          {inGame && (
            <div className="remote-btns">
              <button className="btn btn-big" onClick={() => cmd('pause')}>{paused ? '▶ Reprendre' : '⏸ Pause'}</button>
              <button className="btn btn-big" onClick={() => cmd('skip')}>⏭ {pub.phase === 'listen' || pub.phase === 'buzz' ? 'Révéler' : pub.phase === 'serie' ? 'Finir ce tour' : 'Suivant'}</button>
              {pub.phase === 'listen' && <button className="btn btn-big" onClick={() => cmd('more')}>+10 s</button>}
            </div>
          )}

          {pub.phase === 'end' && <p className="center muted">La partie est terminée. Les résultats sont sur le grand écran 🎉</p>}

          {inGame && (
            <div className="row center-row" style={{ marginTop: 12 }}>
              {info?.trackId && <button className="report-btn static" onClick={openReport}>⚠️ Erreur ?</button>}
              <button className="btn btn-ghost" onClick={() => { if (confirm('Terminer la partie maintenant ?')) cmd('end'); }}>⏹ Terminer</button>
            </div>
          )}
          {pub.special && inGame && <small className="muted center">{SPECIALS[pub.special].short}</small>}
        </div>
      </main>
      {reporting && info?.trackId && (
        <ReportForm
          onSend={(text) => { tr.current?.send({ t: 'remote-report', key: k, text }); return true; }}
          onClose={closeReport} />
      )}
    </div>
  );
}
