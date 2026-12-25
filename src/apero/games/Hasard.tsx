// Hasard et survie : Le Dernier Debout, Le Cercle, Plus ou moins, Le Grand Derby.
import { useEffect, useState } from 'react';
import { sfx } from '../../audio';
import { Confetti } from '../../components/common';
import { nbNoms, nommer, nomUnite, type Joueur } from '../core';
import type { Epreuve } from '../contenu';
import { bouger, courir, COUREURS, debutDebout, epreuvesPossibles, gagnantDebout, mortSubite, nomValeur, paquet, PISTE, rang, vivants, type CarteJeu, type EtatDebout } from '../logic';
import { piocher, useGarde } from '../store';
import { Actions, Carte, Qui, Texte, Tour, useTour, type JeuProps } from '../ui';

const EPREUVES: Record<Epreuve['k'], { nom: string; emoji: string; teinte: string }> = {
  duel: { nom: 'Duel', emoji: '⚔️', teinte: '#e03131' }, solo: { nom: 'Épreuve', emoji: '🎯', teinte: '#ff6a3d' }, vote: { nom: 'Conseil', emoji: '🗳️', teinte: '#4dabf7' },
  course: { nom: 'Tous ensemble', emoji: '🏃', teinte: '#f59f00' }, sort: { nom: 'Destin', emoji: '⚡', teinte: '#7c4dff' }, soin: { nom: 'Coup de chance', emoji: '💚', teinte: '#12b886' },
};
type PartieDebout = { qui: string; e: EtatDebout; ep: Epreuve | null; ids: string[] } | null;
export function Debout({ joueurs, r, c }: JeuProps) {
  const [brute, garder] = useGarde<PartieDebout>('debout', null);
  const [info, setInfo] = useState<{ t: string; noms: string[]; suite: EtatDebout } | null>(null);
  const [cible, setCible] = useState(false);
  const [compte] = useState(() => new Map<string, number>());
  const qui = joueurs.map((j) => j.id).sort().join();
  const p = brute?.qui === qui ? brute : null;
  const jr = (id: string) => joueurs.find((j) => j.id === id)!;
  const tirer = (e: EtatDebout): PartieDebout => {
    const ep = piocher('debout', epreuvesPossibles(c.DEBOUT, e, r.moods), (x) => x.t)!;
    return { qui, e, ep, ids: nommer(vivants(e).map(jr), Math.max(nbNoms(ep.t), ep.k === 'duel' ? 2 : 0), compte).map((j) => j.id) };
  };
  if (!p) return <div className="ap-depart"><p className="ap-intro">Quatre vies chacun. Chaque épreuve en coûte une. La dernière personne en vie gagne.</p>
    <Actions><button className="btn btn-big btn-primary" onClick={() => { sfx.unlock(); garder(tirer(debutDebout(joueurs))); }}>Lancer la partie</button></Actions></div>;
  const { e, ep, ids } = p;
  const enVie = vivants(e).map(jr);
  const prix = mortSubite(e) ? 2 : 1;
  const g = info ? null : gagnantDebout(e);
  const perdre = (id: string) => {
    const suite = bouger(e, id, -prix);
    (suite.vies[id] === 0 ? sfx.thud : sfx.bad)();
    setCible(false);
    setInfo({ t: suite.vies[id] === 0 ? '{A} quitte la partie et [boit 3]. Désormais, {A} arbitre.' : '{A} perd {vies} et [boit 1].'.replace('{vies}', prix > 1 ? 'deux vies' : 'une vie'), noms: [jr(id).name], suite });
  };
  const soigner = (id: string) => { sfx.good(); setInfo({ t: '{A} gagne une vie. La chance, ça se partage : {A} [distribue 1].', noms: [jr(id).name], suite: bouger(e, id, 1) }); };
  const suivant = () => { const s = { ...info!.suite, manche: e.manche + 1 }; setInfo(null); garder(gagnantDebout(s) ? { ...p, e: s, ep: null } : tirer(s)); };
  const vies = info?.suite.vies ?? e.vies;
  const tableau = <div className="ap-vies">{joueurs.map((j) => <div key={j.id} className={vies[j.id] > 0 ? '' : 'mort'}><span>{vies[j.id] > 0 ? j.emoji : '👻'} {j.name}</span><small>{'❤️'.repeat(vies[j.id]) || 'éliminé'}</small></div>)}</div>;
  if (g) return <div className="ap-depart"><Confetti /><div className="big-emoji">👑</div><h2><b className="ap-nom">{jr(g).name}</b> est encore debout !</h2><p className="ap-intro"><Texte t="{A} [distribue 5]." noms={[jr(g).name]} r={r} /></p>
    <Actions><button className="btn btn-big btn-primary" onClick={() => garder(tirer(debutDebout(joueurs)))}>Rejouer</button></Actions></div>;
  if (!ep) return null;
  const ty = EPREUVES[ep.k];
  return <>
    {tableau}
    <Carte k={`${e.manche}${ep.t}`} titre={`${ty.nom}${prix > 1 ? ' · mort subite, 2 vies' : ''}`} emoji={ty.emoji} teinte={ty.teinte}><Texte t={ep.t} noms={ids.map((i) => jr(i).name)} r={r} /></Carte>
    {info ? <><p className="ap-regle fort"><Texte t={info.t} noms={info.noms} r={r} /></p><Actions><button className="btn btn-big btn-primary" onClick={suivant}>Continuer</button></Actions></>
      : ep.k === 'soin' ? <Actions><button className="btn btn-big btn-good" onClick={() => soigner(ids[0])}>Merci !</button></Actions>
        : ep.k === 'sort' ? <Actions><button className="btn btn-big btn-bad" onClick={() => perdre(ids[0])}>Aïe</button></Actions>
          : ep.k === 'solo' && !cible ? <><p className="ap-regle"><Texte t="Si {A} réussit, quelqu'un d'autre perd une vie, au choix. Sinon, c'est {A}." noms={[jr(ids[0]).name]} r={r} /></p>
            <Actions><button className="btn btn-big btn-good" onClick={() => { sfx.good(); setCible(true); }}>Réussi</button><button className="btn btn-big btn-bad" onClick={() => perdre(ids[0])}>Raté</button></Actions></>
            : <Qui joueurs={ep.k === 'duel' ? ids.map(jr) : ep.k === 'solo' ? enVie.filter((j) => j.id !== ids[0]) : enVie} titre={ep.k === 'solo' ? 'À qui retires-tu une vie ?' : 'Qui a perdu ?'} onPick={(j) => perdre(j.id)} />}
    <div className="center"><button className="btn btn-sm btn-ghost" onClick={() => { if (confirm('Arrêter cette partie ?')) { setInfo(null); garder(null); } }}>Arrêter la partie</button></div>
  </>;
}

/** Une carte à jouer dessinée (pas d'image) */
export function CarteJouer({ c, k }: { c: CarteJeu | null; k: number }) {
  if (!c) return <div className="ap-jeu dos">🍻</div>;
  return <div key={k} className={`ap-jeu ${c.c === '♥' || c.c === '♦' ? 'rouge' : ''}`}><i>{nomValeur(c.v)}<br />{c.c}</i><b>{c.c}</b><i className="bas">{nomValeur(c.v)}<br />{c.c}</i></div>;
}

type PartieCercle = { p: CarteJeu[]; i: number; rois: number };
export function Cercle({ joueurs, r, c }: JeuProps) {
  const neuf = (): PartieCercle => ({ p: paquet(), i: 0, rois: 0 });
  const [g, setG] = useGarde<PartieCercle>('cercle', neuf());
  const j = joueurs[Math.max(0, g.i - 1) % joueurs.length];
  const x = g.i > 0 ? g.p[g.i - 1] : null;
  const regle = x && c.CERCLE[String(x.v)];
  const fini = g.rois >= 4 || g.i >= g.p.length;
  const prochain = joueurs[g.i % joueurs.length];
  const tirer = () => {
    if (fini) { setG(neuf()); return; }
    const y = g.p[g.i];
    const rois = g.rois + (y.v === 13 ? 1 : 0);
    sfx.whoosh(); if (rois === 4) sfx.drum();
    setG({ ...g, i: g.i + 1, rois });
  };
  return <>
    <div className="ap-tour">{x ? <><b className="ap-nom">{j.name}</b> a tiré :</> : <><b className="ap-nom">{prochain.name}</b> commence.</>}</div>
    <button className="ap-zone" onClick={tirer} aria-label="Tirer une carte"><CarteJouer c={x} k={g.i} /></button>
    {regle && <p className="ap-regle fort"><b>{regle[0]}.</b> <Texte r={r} t={x.v === 13 ? (g.rois >= 4 ? '{A} a le quatrième roi : [bois 6]. La partie est finie !' : `Roi n° ${g.rois} sur 4 : {A} [distribue 2]. Gare au quatrième.`) : regle[1]} noms={[j.name]} /></p>}
    <Actions><button className="btn btn-big btn-primary" onClick={tirer}>{fini ? 'Nouvelle partie' : `Au tour de ${prochain.name}`}</button></Actions>
    <p className="muted small center">{g.p.length - g.i} cartes restantes · {g.rois} roi{g.rois > 1 ? 's' : ''} sur 4</p>
  </>;
}

export function PlusMoins({ joueurs, r }: JeuProps) {
  const tour = useTour(joueurs);
  const [p, setP] = useState(() => ({ l: paquet(), i: 0 }));
  const [serie, setSerie] = useState(0);
  const [mes, setMes] = useState<{ t: string; ok: boolean; nom: string } | null>(null);
  const x = p.l[p.i];
  const avancer = () => (p.i + 2 >= p.l.length ? { l: [p.l[p.i + 1], ...paquet()], i: 0 } : { l: p.l, i: p.i + 1 });
  const parier = (haut: boolean) => {
    const y = p.l[p.i + 1], d = rang(y.v) - rang(x.v), nom = tour.j.name;
    setP(avancer());
    if (d === 0) { sfx.thud(); setMes({ t: 'Même valeur ! Tout le monde [boit 1]. {A} rejoue.', ok: false, nom }); return; }
    if ((d > 0) === haut) { sfx.found(); setSerie(serie + 1); setMes({ t: 'Bien vu ! {A} peut continuer ou passer la main.', ok: true, nom }); return; }
    sfx.bad(); setSerie(0); setMes({ t: `Raté ! {A} [boit ${Math.min(6, serie + 1)}].`, ok: false, nom }); tour.suivant();
  };
  const passer = () => { setMes({ t: `{A} passe et [distribue ${Math.min(5, serie)}].`, ok: true, nom: tour.j.name }); setSerie(0); tour.suivant(); };
  return <>
    <Tour j={tour.j}>, la prochaine carte sera…</Tour>
    <CarteJouer c={x} k={p.i} />
    <p className="ap-regle" style={{ minHeight: '2.6em' }}>{mes ? <Texte t={mes.t} noms={[mes.nom]} r={r} /> : <>L'as est la carte la plus forte. Plus tu enchaînes, plus tu bois si tu te trompes.</>}</p>
    <Actions><button className="btn btn-big btn-primary" onClick={() => parier(true)}>▲ Plus haute</button><button className="btn btn-big btn-primary" onClick={() => parier(false)}>▼ Plus basse</button>
      {serie >= 3 && <button className="btn btn-big btn-good" onClick={passer}>Passer la main</button>}</Actions>
    <p className="muted small center">Série de {tour.j.name} : {serie}{serie < 3 ? ' (on peut passer à partir de 3)' : ''}</p>
  </>;
}

export function Derby({ joueurs, r }: JeuProps) {
  const [paris, setParis] = useState<Record<string, { c: number; m: number }>>({});
  const [qui, setQui] = useState(0);
  const [mise, setMise] = useState(2);
  const [course, setCourse] = useState<ReturnType<typeof courir> | null>(null);
  const [i, setI] = useState(0);
  const j: Joueur | undefined = joueurs[qui];
  const fini = !!course && i >= course.pas.length;
  useEffect(() => {
    if (!course || i >= course.pas.length) return;
    const t = window.setTimeout(() => {
      const pas = course.pas[i];
      if (pas.delta < 0) sfx.bad(); else sfx.tick();
      if (i + 1 >= course.pas.length) sfx.good();
      setI(i + 1);
    }, course.pas[i].delta < 0 ? 1100 : 620);
    return () => clearTimeout(t);
  }, [course, i]);
  const pos = course && i > 0 ? course.pas[i - 1].pos : [0, 0, 0, 0];
  const dernier = course && i > 0 ? course.pas[i - 1] : null;
  const u = (n: number) => <b className="ap-dose">{n} {nomUnite(n, r.unite)}</b>;
  const boit = r.unite === 'gorgees' ? 'boit' : 'prend';
  return <>
    {!course && j && <><Tour j={j}>, sur qui mises-tu ?</Tour>
      <div className="center"><span className="muted">Mise : </span><div className="seg">{[1, 2, 3].map((n) => <button key={n} className={`seg-btn ${mise === n ? 'on' : ''}`} onClick={() => setMise(n)}>{n}</button>)}</div></div>
      <div className="ap-coureurs">{COUREURS.map((x, k) => <button key={k} style={{ ['--teinte' as string]: x.couleur }} onClick={() => { sfx.unlock(); sfx.tick(); setParis({ ...paris, [j.id]: { c: k, m: mise } }); setQui(qui + 1); }}><span>{x.emoji}</span>{x.nom}</button>)}</div></>}
    {(course || !j) && <div className="ap-piste">{COUREURS.map((x, k) => (
      <div key={k} className={`ap-ligne ${dernier?.coureur === k && dernier.delta < 0 ? 'recule' : ''}`}><i style={{ left: `calc(${(Math.max(0, pos[k]) / PISTE) * 100}% - ${(Math.max(0, pos[k]) / PISTE) * 1.6}em)` }}>{x.emoji}</i>
        <small>{joueurs.filter((q) => paris[q.id]?.c === k).map((q) => `${q.name} (${paris[q.id].m})`).join(', ')}</small></div>))}</div>}
    {!course && !j && <Actions><button className="btn btn-huge btn-primary" onClick={() => { sfx.drum(); setI(0); setCourse(courir()); }}>Partez !</button></Actions>}
    {course && !fini && <p className="ap-regle">{dernier?.delta === -1 ? `${COUREURS[dernier.coureur].nom} trébuche et recule !` : 'Allez, allez, allez !'}</p>}
    {course && fini && <><p className="ap-regle fort">{COUREURS[course.gagnant].emoji} {COUREURS[course.gagnant].nom} gagne la course !</p>
      <ul className="ap-scores">{joueurs.map((q) => { const p = paris[q.id]; return p && <li key={q.id}><span>{q.emoji} {q.name}</span>{p.c === course.gagnant ? <span>distribue {u(p.m * 2)}</span> : <span>{boit} {u(p.m)}</span>}</li>; })}</ul>
      <Actions><button className="btn btn-big btn-primary" onClick={() => { setCourse(null); setParis({}); setQui(0); setI(0); }}>Nouvelle course</button></Actions></>}
  </>;
}
