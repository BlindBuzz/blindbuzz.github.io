import { useEffect, useRef, useState } from 'react';
import type { Msg, OptionTel, PriveTel, PubQ, PubRoom } from '../net/protocol';
import type { NetStatus } from '../net/transport';
import { INTEGRE } from '../integre/etat';
import { appuiSuite } from '../room';
import { DessinTel } from '../jeux/DessinTel';
import { CarteTel } from '../jeux/Monde';
import { PopTel, type Avis } from '../jeux/PopTel';

export interface PriveRecu { id: string; pv: number; x: PriveTel }
/** DrawBuzz : traits à renvoyer au grand écran */
export interface Redemande { id: string; l: number[] }
interface Moi { pid: string; name: string; emoji: string }

/** Le téléphone dans la salle, hors partie de BlindBuzz / TimeBuzz : attente, ou question posée par la salle */
export function SalleTel({ salle, me, prive, redemande, avis, net, send, onQuitter, absent }: { avis: Avis | null; redemande: Redemande | null; absent: boolean; salle: PubRoom; me: Moi; prive: PriveRecu | null; net: NetStatus; send: (m: Msg) => void; onQuitter: () => void }) {
  const { q, jeu } = salle;
  const moi = salle.players.find((p) => p.pid === me.pid);
  const n = salle.players.length;
  const dedans = !!q && (!q.joueurs || q.joueurs.includes(me.pid));
  return (
    <div className="app phone salle-tel" data-q={q && dedans ? q.k : ''}>
      <header className="phone-top">
        <span className="pt-me">{me.emoji} {moi?.name ?? me.name}</span>
        <span className="pt-score">{jeu ? `${jeu.emoji} ${jeu.nom}` : `Salle ${salle.pin}`}</span>
        {net !== 'online' && <span className="net net-connecting" />}
      </header>
      <main className="phone-main">
        {absent ? (
          <div className="col center">
            <div className="big-emoji">🌙</div>
            <h2>Le grand écran ne répond plus</h2>
            <p className="muted">Garde cette page ouverte : elle se réveille toute seule.</p>
            {!INTEGRE && <button className="btn" onClick={onQuitter}>Entrer un autre code</button>}
          </div>
        ) : q?.k === 'pop' && q.pop && dedans ? <PopTel q={q} me={me.pid} avis={avis} meneur={salle.meneur === me.pid} send={send} />
          : q && dedans ? <Question key={q.id} q={q} me={me} prive={prive?.id === q.id && q.pp?.includes(me.pid) ? prive : null} redemande={redemande?.id === q.id ? redemande : null} avis={avis} joueurs={salle.players} meneur={salle.meneur === me.pid} send={send} />
          : (
            <div className="col center">
              <div className="big-emoji pop">{jeu ? jeu.emoji : me.emoji}</div>
              <h2>{q ? 'La partie a déjà commencé' : jeu ? jeu.nom : 'Tu es dans la salle !'}</h2>
              <p className="muted">{q ? 'Tu entres dans la prochaine.' : jeu ? 'Tout se passe sur le grand écran.' : `${n} joueur${n > 1 ? 's' : ''} · le prochain jeu arrive tout seul ici.`}</p>
              {!INTEGRE && <><p className="muted small">Garde cette page ouverte : ton téléphone reste connecté toute la soirée.</p>
              <button className="btn btn-ghost small" onClick={onQuitter}>Quitter la salle</button></>}
            </div>
          )}
      </main>
    </div>
  );
}

function Question({ q, me, prive, redemande, avis, joueurs, meneur, send }: { avis: Avis | null; q: PubQ; me: Moi; prive: PriveRecu | null; redemande: Redemande | null; joueurs: PubRoom['players']; meneur: boolean; send: (m: Msg) => void }) {
  const [rep, setRep] = useState<string | null>(null);
  const recu = q.recu.includes(me.pid);
  const concerne = !q.pour || q.pour.includes(me.pid) || !!prive?.x.options;
  const attendPrive = !!q.pp?.includes(me.pid) && prive?.pv !== q.pv;

  // réponse ou mot secret perdus en route (réseau) : on redemande jusqu'à les avoir
  const s = useRef(send); s.current = send;
  useEffect(() => {
    if (rep === null || recu) return;
    const env = () => s.current({ t: 'rep', pid: me.pid, id: q.id, v: rep });
    env();
    const t = window.setInterval(env, 3000);
    return () => clearInterval(t);
  }, [rep, recu, q.id, me.pid]);
  useEffect(() => {
    if (!attendPrive) return;
    const t = window.setInterval(() => s.current({ t: 'besoin', pid: me.pid }), 1500);
    return () => clearInterval(t);
  }, [attendPrive, me.pid]);

  const repondre = (v: string) => { if (rep !== null || recu) return; navigator.vibrate?.(30); setRep(v); };
  const fait = rep !== null || recu;
  const options = prive?.x.options ?? q.options;
  const total = (q.pour ?? q.joueurs)?.length ?? 0;
  const actif = concerne && q.k !== 'info' && q.k !== 'dessin';
  return (
    <div className="col center tel-q">
      <h2>{q.titre}</h2>
      {q.sous && <p className="tel-sous">{q.sous}</p>}
      {prive ? prive.x.texte && <Prive x={prive.x} /> : attendPrive && <p className="muted">Ça arrive…</p>}
      {actif && !fait && <>
        {q.k === 'choix' && options && <Choix options={options} onPick={repondre} />}
        {q.k === 'nombre' && <div className="ap-dix tel-dix">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} onClick={() => repondre(String(n))}>{n}</button>)}</div>}
        {q.k === 'texte' && <Saisie max={q.max ?? 40} onSend={repondre} />}
        {q.k === 'carte' && <CarteTel onSend={repondre} />}
        {q.k === 'chrono' && <ChronoCache onSend={repondre} />}
        {q.k === 'buzz' && <button className="btn btn-primary tel-buzz" onPointerDown={() => repondre('buzz')}>J'ai trouvé !</button>}
      </>}
      {actif && fait && <div className="tel-fait pop">✅ {q.k === 'buzz' ? 'Buzz envoyé, regarde le grand écran' : 'C\'est envoyé'}{q.k !== 'buzz' && total > 1 && <small>{q.recu.length} réponse{q.recu.length > 1 ? 's' : ''} sur {total}</small>}</div>}
      {q.k === 'dessin' && q.dessin && <DessinTel q={q} d={q.dessin} me={me.pid} joueurs={joueurs} redemande={redemande} avis={avis} send={send} />}
      {q.suite && meneur && <button className="btn btn-big tel-suite" onClick={() => { navigator.vibrate?.(20); send({ t: 'rep', pid: me.pid, id: q.id, v: appuiSuite(q) }); }}>⏭ {q.suite}</button>}
    </div>
  );
}

/** Information privée : cachée tant qu'on ne touche pas, pour que le voisin ne la voie pas */
function Prive({ x }: { x: PriveTel }) {
  const [vu, setVu] = useState(false);
  const montre = !x.cache || vu;
  return (
    <button type="button" className={`tel-prive ${montre ? 'vu' : ''}`} onClick={() => x.cache && setVu(!vu)}>
      {x.titre && <small>{x.titre}</small>}
      <b>{montre ? x.texte : '🙈'}</b>
      {montre ? x.sous && <span>{x.sous}</span> : <span>Touche pour voir, sans montrer aux autres</span>}
      {x.cache && vu && <small>Touche pour cacher</small>}
    </button>
  );
}

function Choix({ options, onPick }: { options: OptionTel[]; onPick: (v: string) => void }) {
  return <div className={`tel-choix ${options.length > 5 ? 'deux' : ''}`}>{options.map((o) => (
    <button key={o.v} className={`btn btn-big ${o.ton === 'bon' ? 'btn-good' : o.ton === 'mauvais' ? 'btn-bad' : ''}`} onClick={() => onPick(o.v)}>{o.emoji && <span>{o.emoji}</span>} {o.label}</button>))}</div>;
}

function Saisie({ max, onSend }: { max: number; onSend: (v: string) => void }) {
  const [t, setT] = useState('');
  return (
    <form className="tel-saisie" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onSend(t.trim()); }}>
      <input className="input input-big" value={t} maxLength={max} autoComplete="off" placeholder="Ta réponse" aria-label="Ta réponse" onChange={(e) => setT(e.target.value)} />
      <button className="btn btn-primary btn-big" disabled={!t.trim()}>Envoyer</button>
    </form>
  );
}

/** Chrono caché, mesuré sur le téléphone : le réseau ne fausse pas le résultat */
function ChronoCache({ onSend }: { onSend: (v: string) => void }) {
  const [run, setRun] = useState(false);
  const debut = useRef(0);
  const toucher = () => {
    if (!run) { debut.current = performance.now(); setRun(true); navigator.vibrate?.(30); return; }
    const s = (performance.now() - debut.current) / 1000;
    if (s < 0.4) return; // double appui involontaire
    onSend(s.toFixed(2));
  };
  return <button className={`btn tel-buzz ${run ? 'btn-bad' : 'btn-primary'}`} onPointerDown={toucher}>{run ? 'STOP' : 'Démarrer'}</button>;
}
