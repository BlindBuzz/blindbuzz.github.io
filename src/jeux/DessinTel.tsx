// DrawBuzz : le dessin, sur le téléphone de l'artiste (`DessinTel`) et sur le grand écran (`Toile`).
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { FluxTel, Msg, PubQ, PubRoom, Trait } from '../net/protocol';
import { useEssais, VerdictEssai, type Avis } from './PopTel';

const COULEURS = ['#1b1b1b', '#e03131', '#f08c00', '#ffd43b', '#2f9e44', '#1c7ed6', '#9c36b5', '#8d5524', '#ff8fab', '#868e96'];
const FOND = '#ffffff';
const TAILLES = [8, 20, 48];
/** 1000 x 1000 unités, quel que soit l'écran */
const N = 1000;

export function tracer(ctx: CanvasRenderingContext2D, traits: readonly Trait[], finDuDernier = Infinity) {
  const k = ctx.canvas.width / N;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = FOND;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  traits.forEach(({ c, w, p }, i) => {
    const n = i === traits.length - 1 ? Math.min(p.length, finDuDernier) : p.length;
    if (n < 2) return;
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    if (n < 4) ctx.lineTo(p[0] + 0.1, p[1]);
    // courbe douce entre les points reçus
    for (let j = 2; j < n - 2; j += 2) ctx.quadraticCurveTo(p[j], p[j + 1], (p[j] + p[j + 2]) / 2, (p[j + 1] + p[j + 3]) / 2);
    if (n >= 4) ctx.lineTo(p[n - 2], p[n - 1]);
    ctx.stroke();
  });
}

/** Grand écran : les points arrivent par paquets, on les déroule pour que le trait avance sans à-coups */
export function Toile({ traits }: { traits: readonly Trait[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const der = useRef(traits); der.current = traits;
  useEffect(() => {
    let raf = 0, n = -1, vu = 0, avant: unknown = null;
    const pas = () => {
      const l = der.current, bout = l[l.length - 1]?.p.length ?? 0;
      const ctx = ref.current?.getContext('2d');
      if (ctx && (l !== avant || vu < bout)) {
        if (l.length !== n) { vu = l.length === n + 1 ? 0 : bout; n = l.length; }
        vu = Math.min(bout, vu + Math.max(2, 2 * Math.ceil((bout - vu) / 24)));
        tracer(ctx, l, vu);
        avant = l;
      }
      raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="jx-toile" width={N} height={N} />;
}

/** Ajoute un morceau reçu ; null = il manque quelque chose avant (le prochain « etat » le fera renvoyer) */
export function recevoirTrait(l: readonly Trait[], x: Extract<FluxTel, { k: 'trait' }>): Trait[] | null {
  if (!Array.isArray(x.p) || !Number.isInteger(x.i) || x.i < 0 || x.i > 600 || x.p.length > 6000 || !/^#[0-9a-f]{6}$/.test(x.c)) return null;
  const p = x.p.map((v) => Math.max(0, Math.min(N, Math.round(Number(v) || 0)))), w = Math.max(2, Math.min(80, Number(x.w) || 8));
  const r = [...l];
  while (r.length < x.i) r.push({ c: FOND, w: 2, p: [] }); // trait perdu : sa place l'attend
  const d = r[x.i]?.p ?? [];
  if (x.o > d.length) return null;
  r[x.i] = { c: x.c, w, p: [...d.slice(0, x.o), ...p] };
  return r;
}
/** L'artiste dit combien de points a chaque trait : on coupe ce qui a été annulé, et on liste ce qui manque */
export function comparer(l: readonly Trait[], longueurs: number[]): { traits: Trait[]; manque: number[] } {
  const traits = l.slice(0, longueurs.length) as Trait[];
  return { traits, manque: longueurs.flatMap((n, i) => (traits[i]?.p.length === n ? [] : [i])).slice(0, 60) };
}

interface Props { q: PubQ; d: NonNullable<PubQ['dessin']>; me: string; joueurs: PubRoom['players']; redemande: { id: string; l: number[] } | null; avis: Avis | null; send: (m: Msg) => void }

export function DessinTel(p: Props) {
  const { d, me, joueurs, q, send } = p;
  const flux = (x: FluxTel) => send({ t: 'flux', pid: me, id: q.id, x });
  const parle = d.parole ? joueurs.find((j) => j.pid === d.parole) : undefined;
  if (d.artiste === me) return <>
    <Atelier {...p} />
    {parle && <div className="jx-verdict pop" key={parle.pid}>
      <b>{parle.emoji} {parle.name} répond à voix haute</b>
      <div className="row">
        <button className="btn btn-good btn-big" onClick={() => flux({ k: 'juge', ok: true, qui: parle.pid })}>✅ Bon</button>
        <button className="btn btn-bad btn-big" onClick={() => flux({ k: 'juge', ok: false, qui: parle.pid })}>❌ Faux</button>
      </div>
    </div>}
  </>;
  if (d.ecrit) return <Reponse {...p} trouves={d.ecrit} />;
  if (d.parole === me) return <div className="tel-fait pop"><div className="big-emoji">🗣️</div>À toi ! Dis ta réponse à voix haute.</div>;
  const bloque = d.bloques.includes(me);
  return <>
    <button className="btn btn-primary tel-buzz" disabled={!!d.parole || bloque} onPointerDown={() => { navigator.vibrate?.(40); flux({ k: 'buzz' }); }}>{bloque ? 'Raté…' : parle ? `${parle.emoji} ${parle.name}` : "J'ai trouvé !"}</button>
    <p className="muted">{bloque ? 'Tu pourras buzzer à nouveau dans quelques secondes.' : 'Regarde le dessin sur le grand écran.'}</p>
  </>;
}

/** Réponse écrite : autant d'essais qu'on veut, pendant que le dessin avance */
function Reponse({ q, me, avis, send, trouves }: Props & { trouves: { pid: string; pts: number }[] }) {
  const [t, setT] = useState('');
  const gain = trouves.find((x) => x.pid === me);
  const { dernier, jouer } = useEssais({ id: q.id, me, avis, actif: !gain, send });
  if (gain) return <div className="tel-fait pop">✅ +{gain.pts}<small>Trouvé ! Ne dis rien, les autres cherchent encore.</small></div>;
  return <>
    <form className="tel-saisie" onSubmit={(e) => { e.preventDefault(); if (jouer(t)) setT(''); }}>
      <input className="input input-big" value={t} maxLength={60} autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send" placeholder="C'est quoi ?" aria-label="Ta réponse" onChange={(e) => setT(e.target.value)} />
      <button className="btn btn-primary btn-big" disabled={!t.trim()} onPointerDown={(e) => e.preventDefault()}>Envoyer</button>
    </form>
    {dernier ? <VerdictEssai key={dernier.n} x={dernier} /> : <p className="muted">Regarde le grand écran. Autant d'essais que tu veux, plus tu es rapide, plus tu gagnes.</p>}
  </>;
}

function Atelier({ q, d, me, joueurs, redemande, send }: Props) {
  const cle = `buzzik.dessin.${d.cle}`;
  const ref = useRef<HTMLCanvasElement>(null);
  const [couleur, setCouleur] = useState(COULEURS[0]);
  const [taille, setTaille] = useState(TAILLES[0]);
  const traits = useRef<Trait[]>([]);
  const [n, setN] = useState(0);
  const enCours = useRef<number | null>(null);
  const envoye = useRef(0);
  const s = useRef(send); s.current = send;
  const flux = useCallback((x: FluxTel) => s.current({ t: 'flux', pid: me, id: q.id, x }), [me, q.id]);
  const dessiner = useCallback(() => { const ctx = ref.current?.getContext('2d'); if (ctx) tracer(ctx, traits.current); }, []);
  const etat = useCallback(() => flux({ k: 'etat', l: traits.current.map((t) => t.p.length) }), [flux]);

  useEffect(() => {
    // page rechargée ou réveillée en plein dessin : on le retrouve (et on oublie les dessins d'avant)
    try { for (const k of Object.keys(sessionStorage)) if (k.startsWith('buzzik.dessin.') && k !== cle) sessionStorage.removeItem(k); } catch { /* ignore */ }
    try { traits.current = JSON.parse(sessionStorage.getItem(cle) || '[]') as Trait[]; } catch { traits.current = []; }
    setN(traits.current.length);
    dessiner();
    etat();
    const t = window.setInterval(() => { if (enCours.current === null) etat(); }, 5000);
    return () => clearInterval(t);
  }, [cle, dessiner, etat]);

  useEffect(() => { for (const i of redemande?.l ?? []) { const t = traits.current[i]; if (t && i !== enCours.current) flux({ k: 'trait', i, o: 0, ...t }); } }, [redemande, flux]);

  // plus il y a de téléphones, plus on espace les envois (chaque message part à tout le monde)
  const rythme = Math.max(250, joueurs.length * 30);
  const pousser = useCallback(() => {
    const i = traits.current.length - 1, t = traits.current[i];
    if (enCours.current === null || !t || t.p.length <= envoye.current) return;
    flux({ k: 'trait', i, o: envoye.current, c: t.c, w: t.w, p: t.p.slice(envoye.current) });
    envoye.current = t.p.length;
  }, [flux]);
  useEffect(() => { const t = window.setInterval(pousser, rythme); return () => clearInterval(t); }, [pousser, rythme]);

  const point = (e: PointerEvent | globalThis.PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    const c = (v: number) => Math.max(0, Math.min(N, Math.round(v * N)));
    return [c((e.clientX - r.left) / r.width), c((e.clientY - r.top) / r.height)];
  };
  const garder = () => { try { sessionStorage.setItem(cle, JSON.stringify(traits.current)); } catch { /* plein */ } setN(traits.current.length); };
  const debut = (e: PointerEvent) => {
    if (enCours.current !== null || traits.current.length >= 600) return;
    e.preventDefault();
    ref.current!.setPointerCapture(e.pointerId);
    traits.current.push({ c: couleur, w: taille, p: point(e) });
    enCours.current = traits.current.length - 1;
    envoye.current = 0;
    pointeur.current = e.pointerId;
    dessiner();
  };
  const pointeur = useRef(-1);
  const bouge = (e: PointerEvent) => {
    if (enCours.current === null || e.pointerId !== pointeur.current) return;
    const p = traits.current[enCours.current].p;
    if (p.length > 4000) return;
    for (const x of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const [a, b] = point(x);
      if (Math.hypot(a - p[p.length - 2], b - p[p.length - 1]) >= 7) p.push(a, b);
    }
    dessiner();
  };
  const fin = (e: PointerEvent) => {
    if (enCours.current === null || e.pointerId !== pointeur.current) return;
    pousser();
    enCours.current = null;
    garder();
    etat();
  };
  const annuler = (tout: boolean) => { if (enCours.current !== null) return; traits.current = tout ? [] : traits.current.slice(0, -1); garder(); dessiner(); etat(); };
  return (
    <div className="jx-atelier">
      <canvas ref={ref} className="jx-toile" width={N} height={N} onPointerDown={debut} onPointerMove={bouge} onPointerUp={fin} onPointerCancel={fin} />
      <div className="jx-couleurs">{COULEURS.map((c) => <button key={c} aria-label={`Couleur ${c}`} className={couleur === c ? 'on' : ''} style={{ background: c }} onClick={() => setCouleur(c)} />)}</div>
      <div className="jx-outils">
        {TAILLES.map((t, i) => <button key={t} aria-label={['Trait fin', 'Trait moyen', 'Trait épais'][i]} className={`btn ${taille === t ? 'on' : ''}`} onClick={() => setTaille(t)}><i style={{ width: 6 + i * 8, height: 6 + i * 8 }} /></button>)}
        <button className={`btn ${couleur === FOND ? 'on' : ''}`} onClick={() => setCouleur(FOND)} aria-label="Gomme">🧽</button>
        <button className="btn" disabled={!n} onClick={() => annuler(false)} aria-label="Annuler le dernier trait">↩️</button>
        <button className="btn" disabled={!n} onClick={() => annuler(true)} aria-label="Tout effacer">🗑️</button>
      </div>
    </div>
  );
}
