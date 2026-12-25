// PopBuzz sur le téléphone : un champ qui reste ouvert d'une question à l'autre (le clavier ne se referme pas).
import { useEffect, useRef, useState } from 'react';
import type { Msg, PubQ, Verdict } from '../net/protocol';
import { appuiSuite } from '../room';

/** Verdict d'un essai, envoyé par le grand écran */
export interface Avis { id: string; n: number; v: Verdict; pts?: number }
export interface Essai { n: number; v: string; r?: Verdict }

/** Essais libres sur une question : envoi en direct, verdict du grand écran, renvoi tant qu'il n'est pas arrivé. `actif` = on peut encore répondre */
export function useEssais({ id, me, avis, actif, send }: { id: string; me: string; avis: Avis | null; actif: boolean; send: (m: Msg) => void }) {
  const [e, setE] = useState<{ id: string; l: Essai[] }>({ id, l: [] });
  const l = e.id === id ? e.l : [];
  const s = useRef(send); s.current = send;
  const der = useRef(0);
  const envoyer = (x: Essai) => s.current({ t: 'flux', pid: me, id, x: { k: 'essai', n: x.n, v: x.v } });
  useEffect(() => {
    if (!avis || avis.id !== id) return;
    navigator.vibrate?.(avis.v === 'ok' ? [40, 40, 80] : 60);
    setE((x) => (x.id === id ? { ...x, l: x.l.map((y) => (y.n === avis.n ? { ...y, r: avis.v } : y)) } : x));
  }, [avis, id]);
  // essai sans verdict (réseau) : on le renvoie
  const attente = l.filter((x) => !x.r);
  const cle = actif ? attente.map((x) => x.n).join() : '';
  useEffect(() => {
    if (!cle) return;
    const i = window.setInterval(() => attente.forEach(envoyer), 1500);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, id]);
  /** false = rien à envoyer */
  const jouer = (texte: string): boolean => {
    const v = texte.trim();
    if (!v || !actif) return false;
    der.current = Math.max(Date.now(), der.current + 1);
    const x = { n: der.current, v };
    setE({ id, l: [...l, x].slice(-20) });
    envoyer(x);
    return true;
  };
  return { dernier: l[l.length - 1] as Essai | undefined, jouer };
}
export const VerdictEssai = ({ x }: { x: Essai }) => <div className={`tel-pop-verdict ${x.r ?? 'attente'}`}>{x.r === 'non' ? `❌ Pas « ${x.v} »` : x.r === 'presque' ? `🔥 Presque ! « ${x.v} »` : `${x.v}…`}</div>;

export function PopTel({ q, me, avis, meneur, send }: { q: PubQ; me: string; avis: Avis | null; meneur: boolean; send: (m: Msg) => void }) {
  const p = q.pop!;
  const [t, setT] = useState('');
  useEffect(() => { setT(''); }, [q.id]);
  const gain = p.trouves.find((x) => x.pid === me), fini = p.rep !== undefined;
  const { dernier, jouer } = useEssais({ id: q.id, me, avis, actif: !fini && !gain, send });
  return (
    <div className="col center tel-q tel-pop" data-pop={fini ? 'r' : gain ? 'ok' : 'q'}>
      <h2>{fini ? p.rep : q.titre}</h2>
      {fini && p.info && <p className="tel-sous">{p.info}</p>}
      {!fini && p.texte && <p className="tel-pop-texte">{p.texte}</p>}
      {p.image && <img src={p.image} alt="" />}
      <form className="tel-saisie" onSubmit={(ev) => { ev.preventDefault(); if (jouer(t)) setT(''); }}>
        <input className="input input-big" value={t} maxLength={60} autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send"
          placeholder={fini ? 'Prochaine image…' : gain ? 'Trouvé !' : 'Ta réponse'} aria-label="Ta réponse" onChange={(ev) => setT(ev.target.value)} />
        <button className="btn btn-primary btn-big" disabled={!t.trim() || fini || !!gain} onPointerDown={(ev) => ev.preventDefault()}>Envoyer</button>
      </form>
      {gain ? <div className="tel-fait pop">✅ +{gain.pts}<small>{fini ? `Ton total : ${p.scores[me] ?? 0} / ${p.but}` : 'Trouvé ! On attend les autres.'}</small></div>
        : fini ? <div className="tel-fait"><small>Pas trouvé cette fois · ton total : {p.scores[me] ?? 0} / {p.but}</small></div>
          : dernier && <VerdictEssai key={dernier.n} x={dernier} />}
      {q.suite && meneur && <button className="btn btn-big tel-suite" onPointerDown={(ev) => ev.preventDefault()} onClick={() => { navigator.vibrate?.(20); send({ t: 'rep', pid: me, id: q.id, v: appuiSuite(q) }); }}>⏭ {q.suite}</button>}
    </div>
  );
}
