// PopBuzz sur le téléphone : un champ qui reste ouvert d'une question à l'autre (le clavier ne se referme pas).
import { useEffect, useRef, useState } from 'react';
import type { Msg, PubQ, Verdict } from '../net/protocol';
import { appuiSuite } from '../room';

/** Verdict d'un essai, envoyé par le grand écran */
export interface Avis { id: string; n: number; v: Verdict; pts?: number }
interface Essai { n: number; v: string; r?: Verdict }

export function PopTel({ q, me, avis, meneur, send }: { q: PubQ; me: string; avis: Avis | null; meneur: boolean; send: (m: Msg) => void }) {
  const p = q.pop!;
  const [t, setT] = useState('');
  const [e, setE] = useState<{ id: string; l: Essai[] }>({ id: q.id, l: [] });
  const l = e.id === q.id ? e.l : [];
  const s = useRef(send); s.current = send;
  const der = useRef(0);
  const envoyer = (x: Essai) => s.current({ t: 'flux', pid: me, id: q.id, x: { k: 'essai', n: x.n, v: x.v } });

  useEffect(() => { setT(''); }, [q.id]);
  useEffect(() => {
    if (!avis || avis.id !== q.id) return;
    navigator.vibrate?.(avis.v === 'ok' ? [40, 40, 80] : 60);
    setE((x) => (x.id === q.id ? { ...x, l: x.l.map((y) => (y.n === avis.n ? { ...y, r: avis.v } : y)) } : x));
  }, [avis, q.id]);

  const gain = p.trouves.find((x) => x.pid === me), fini = p.rep !== undefined;
  // essai sans verdict (réseau) : on le renvoie
  const attente = l.filter((x) => !x.r);
  const cle = fini || gain ? '' : attente.map((x) => x.n).join();
  useEffect(() => {
    if (!cle) return;
    const i = window.setInterval(() => attente.forEach(envoyer), 1500);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, q.id]);

  const jouer = () => {
    const v = t.trim();
    if (!v || fini || gain) return;
    der.current = Math.max(Date.now(), der.current + 1);
    const x = { n: der.current, v };
    setE({ id: q.id, l: [...l, x].slice(-20) });
    setT('');
    envoyer(x);
  };
  const dernier = l[l.length - 1];
  return (
    <div className="col center tel-q tel-pop" data-pop={fini ? 'r' : gain ? 'ok' : 'q'}>
      <h2>{fini ? p.rep : q.titre}</h2>
      {fini && p.info && <p className="tel-sous">{p.info}</p>}
      {!fini && p.texte && <p className="tel-pop-texte">{p.texte}</p>}
      {p.image && <img src={p.image} alt="" />}
      <form className="tel-saisie" onSubmit={(ev) => { ev.preventDefault(); jouer(); }}>
        <input className="input input-big" value={t} maxLength={60} autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send"
          placeholder={fini ? 'Prochaine image…' : gain ? 'Trouvé !' : 'Ta réponse'} aria-label="Ta réponse" onChange={(ev) => setT(ev.target.value)} />
        <button className="btn btn-primary btn-big" disabled={!t.trim() || fini || !!gain} onPointerDown={(ev) => ev.preventDefault()}>Envoyer</button>
      </form>
      {gain ? <div className="tel-fait pop">✅ +{gain.pts}<small>{fini ? `Ton total : ${p.scores[me] ?? 0} / ${p.but}` : 'Trouvé ! On attend les autres.'}</small></div>
        : fini ? <div className="tel-fait"><small>Pas trouvé cette fois · ton total : {p.scores[me] ?? 0} / {p.but}</small></div>
          : dernier && <div className={`tel-pop-verdict ${dernier.r ?? 'attente'}`} key={dernier.n}>{dernier.r === 'non' ? `❌ Pas « ${dernier.v} »` : dernier.r === 'presque' ? `🔥 Presque ! « ${dernier.v} »` : `${dernier.v}…`}</div>}
      {q.suite && meneur && <button className="btn btn-big tel-suite" onPointerDown={(ev) => ev.preventDefault()} onClick={() => { navigator.vibrate?.(20); send({ t: 'rep', pid: me, id: q.id, v: appuiSuite(q) }); }}>⏭ {q.suite}</button>}
    </div>
  );
}
