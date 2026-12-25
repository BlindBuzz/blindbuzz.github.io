// Jeux de rapidité : La Bombe, 3 en 5 secondes, Les Enchères, Mot interdit, Chrono aveugle.
import { useEffect, useRef, useState } from 'react';
import { sfx } from '../../audio';
import { doser, melange, nomUnite, nommer, type Joueur } from '../core';
import { piocher } from '../store';
import { useTel } from '../tel';
import { ChronoTel } from './Votes';
import { Actions, Carte, Minuteur, Qui, Texte, Tour, useTour, type JeuProps } from '../ui';

export function Bombe({ joueurs, r, c }: JeuProps) {
  const tirer = () => piocher('bombe', c.BOMBE, (t) => t)!;
  const [cat, setCat] = useState(tirer);
  const [etat, setEtat] = useState<'pret' | 'court' | 'boum'>('pret');
  const [victime, setVictime] = useState<Joueur | null>(null);
  const [rapide, setRapide] = useState(false);
  useEffect(() => {
    if (etat !== 'court') return;
    const debut = Date.now(), duree = 18_000 + Math.random() * 37_000;
    let t = 0;
    const tic = () => {
      const f = (Date.now() - debut) / duree;
      if (f >= 1) { sfx.thud(); sfx.buzz(); navigator.vibrate?.([300, 80, 300]); setEtat('boum'); return; }
      sfx.tick();
      // le tic-tac accélère un peu, mais brouillé : on ne devine pas quand ça saute
      if (f > 0.45) setRapide(true);
      t = window.setTimeout(tic, Math.max(260, 900 - f * 520 + Math.random() * 160));
    };
    tic();
    return () => clearTimeout(t);
  }, [etat]);
  const suite = () => { setCat(tirer()); setVictime(null); setRapide(false); setEtat('pret'); };
  return <>
    <Carte k={cat} titre="Catégorie" emoji="💣" teinte="#e03131">{cat}</Carte>
    {etat === 'pret' && <><p className="ap-regle">Une réponse, puis on passe l'écran (ou un objet) à son voisin. Pas de répétition.</p>
      <Actions><button className="btn btn-huge btn-primary" onClick={() => { sfx.unlock(); setEtat('court'); }}>Allumer la mèche</button><button className="btn" onClick={suite}>Autre catégorie</button></Actions></>}
    {etat === 'court' && <div className={`ap-bombe ${rapide ? 'vite' : ''}`}>💣</div>}
    {etat === 'boum' && <><div className="ap-bombe boum">💥</div>
      {victime ? <><p className="ap-regle fort"><Texte t="{A} [boit 3]." noms={[victime.name]} r={r} /></p><Actions><button className="btn btn-big btn-primary" onClick={suite}>Nouvelle bombe</button></Actions></>
        : <Qui joueurs={joueurs} titre="Qui tenait la bombe ?" onPick={setVictime} />}</>}
  </>;
}

export function Trois({ joueurs, r, c }: JeuProps) {
  const tour = useTour(joueurs);
  const [t, setT] = useState<string | null>(null);
  const [etat, setEtat] = useState<'court' | 'juge' | 'ok' | 'non'>('court');
  const suite = () => { setT(null); tour.suivant(); };
  return <>
    <Tour j={tour.j}>{t ? '' : ', respire un grand coup.'}</Tour>
    {!t ? <Actions><button className="btn btn-huge btn-primary" onClick={() => { sfx.unlock(); setEtat('court'); setT(piocher('trois', c.TROIS, (x) => x)!); }}>Montrer et lancer</button></Actions> : <>
      <Carte k={t} titre="Cite" emoji="⏱️" teinte="#ff6a3d">{t}</Carte>
      {/* 7 s : 2 pour lire, 5 pour répondre */}
      {etat === 'court' && <><Minuteur duree={7} onFin={() => setEtat('juge')} /><Actions><button className="btn btn-big btn-good" onClick={() => { sfx.good(); setEtat('ok'); }}>Réussi !</button></Actions></>}
      {etat === 'juge' && <Actions><button className="btn btn-big btn-good" onClick={() => { sfx.good(); setEtat('ok'); }}>Réussi</button><button className="btn btn-big btn-bad" onClick={() => { sfx.bad(); setEtat('non'); }}>Raté</button></Actions>}
      {(etat === 'ok' || etat === 'non') && <><p className="ap-regle fort"><Texte t={etat === 'ok' ? '{A} [distribue 2].' : '{A} [boit 2].'} noms={[tour.j.name]} r={r} /></p>
        <Actions><button className="btn btn-big btn-primary" onClick={suite}>Au suivant</button></Actions></>}
    </>}
  </>;
}

export function Encheres({ joueurs, r, c }: JeuProps) {
  const [compte] = useState(() => new Map<string, number>());
  const nouvelle = () => ({ duo: nommer(joueurs, 2, compte), t: piocher('encheres', c.ENCHERES, (x) => x)!, n: Math.random() });
  const [m, setM] = useState(nouvelle);
  const [mise, setMise] = useState(3);
  const [oseur, setOseur] = useState<Joueur | null>(null);
  const [cites, setCites] = useState(0);
  const [res, setRes] = useState<boolean | null>(null);
  const autre = oseur && m.duo.find((j) => j.id !== oseur.id)!;
  const fini = (ok: boolean) => { if (ok) sfx.good(); setRes(ok); };
  const suite = () => { setM(nouvelle()); setMise(3); setOseur(null); setCites(0); setRes(null); };
  return <>
    <div className="ap-tour"><b className="ap-nom">{m.duo[0].name}</b> contre <b className="ap-nom">{m.duo[1].name}</b></div>
    <Carte k={m.n} titre="Les enchères" emoji="📣" teinte="#f59f00">« Je peux citer <b className="ap-dose">{mise}</b> {m.t}. »</Carte>
    {!oseur && <><p className="ap-regle">Chacun son tour, annoncez plus que l'autre. Quand quelqu'un dit « prouve-le ! », touchez la personne qui doit le faire.</p>
      <Actions><button className="btn btn-big" disabled={mise <= 1} onClick={() => setMise(mise - 1)}>−1</button><button className="btn btn-big btn-primary" onClick={() => { sfx.tick(); setMise(mise + 1); }}>+1 : je surenchéris</button></Actions>
      <Qui joueurs={m.duo} titre="Qui doit le prouver ?" onPick={(j) => { sfx.unlock(); setOseur(j); }} />
      <Actions><button className="btn btn-sm" onClick={suite}>Autre sujet</button></Actions></>}
    {oseur && res === null && <><Minuteur duree={30} onFin={() => fini(false)} />
      <Actions><button className="btn btn-huge btn-good" onClick={() => { sfx.tick(); if (cites + 1 >= mise) fini(true); setCites(cites + 1); }}>Une de plus : {cites} / {mise}</button></Actions></>}
    {oseur && res !== null && <><p className="ap-regle fort"><Texte t={res ? 'Pari tenu ! {B} [boit 3].' : 'Perdu, {A} [boit 3].'} noms={[oseur.name, autre!.name]} r={r} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={suite}>Duel suivant</button></Actions></>}
  </>;
}

const MANCHES = 3;
export function MotInterdit({ joueurs, r, c }: JeuProps) {
  const [eq] = useState(() => { const m = melange(joueurs); return [m.filter((_, i) => i % 2 === 0), m.filter((_, i) => i % 2 === 1)] as const; });
  const [tour, setTour] = useState(0);
  const [pts, setPts] = useState<[number, number]>([0, 0]);
  const [etat, setEtat] = useState<'pret' | 'court' | 'bilan' | 'fin'>('pret');
  const [manche, setManche] = useState(0);
  const tirer = () => piocher('mots', c.MOTS, (x) => x.mot)!;
  const [mot, setMot] = useState(tirer);
  const e = (tour % 2) as 0 | 1;
  const chef = eq[e][Math.floor(tour / 2) % eq[e].length];
  const noms = ['Équipe Citron', 'Équipe Olive'];
  const marquer = (d: number) => {
    if (d > 0) sfx.found(); else sfx.bad();
    setManche(manche + d);
    setPts(e === 0 ? [pts[0] + d, pts[1]] : [pts[0], pts[1] + d]);
    setMot(tirer());
  };
  const suite = () => { if (tour + 1 >= MANCHES * 2) { sfx.good(); setEtat('fin'); } else { setTour(tour + 1); setManche(0); setMot(tirer()); setEtat('pret'); } };
  const ecart = Math.abs(pts[0] - pts[1]), perd = pts[0] < pts[1] ? 0 : 1;
  return <>
    <div className="ap-equipes">{eq.map((l, i) => <div key={i} className={etat !== 'fin' && i === e ? 'on' : ''}><b>{noms[i]} : {pts[i]}</b><small>{l.map((j) => j.name).join(', ')}</small></div>)}</div>
    {etat === 'pret' && <><Tour j={chef}> fait deviner à l'{noms[e].toLowerCase()}.</Tour><p className="ap-regle">Prends l'écran : ton équipe ne doit pas le voir. 45 secondes, aucun mot interdit, aucun mot de la même famille.</p>
      <Actions><button className="btn btn-huge btn-primary" onClick={() => { sfx.unlock(); setEtat('court'); }}>C'est parti</button></Actions></>}
    {etat === 'court' && <><Minuteur duree={45} taille={96} onFin={() => setEtat('bilan')} />
      <Carte k={mot.mot} titre="Fais deviner" emoji="🤐" teinte="#12b886"><b>{mot.mot}</b><ul className="ap-interdits">{mot.interdits.map((x) => <li key={x}>{x}</li>)}</ul></Carte>
      <Actions><button className="btn btn-big btn-good" onClick={() => marquer(1)}>Trouvé !</button><button className="btn btn-big btn-bad" onClick={() => marquer(-1)}>Mot interdit</button><button className="btn" onClick={() => setMot(tirer())}>Passer</button></Actions></>}
    {etat === 'bilan' && <><p className="ap-regle fort">{manche > 0 ? `+${manche} pour l'${noms[e].toLowerCase()}` : manche < 0 ? `${manche} pour l'${noms[e].toLowerCase()}, aïe` : "Zéro, ça arrive aux meilleurs"}</p>
      <Actions><button className="btn btn-big btn-primary" onClick={suite}>{tour + 1 >= MANCHES * 2 ? 'Voir le résultat' : "À l'autre équipe"}</button></Actions></>}
    {etat === 'fin' && <><p className="ap-regle fort">{ecart === 0 ? <Texte t="Égalité ! Tout le monde trinque et [boit 1]." r={r} />
      : <>{noms[1 - perd]} gagne. Chaque membre de l'{noms[perd].toLowerCase()} {r.unite === 'gorgees' ? 'boit' : 'prend'} <b className="ap-dose">{doser(ecart, r.force)} {nomUnite(doser(ecart, r.force), r.unite)}</b>.</>}</p>
      <Actions><button className="btn btn-big btn-primary" onClick={() => { setTour(0); setPts([0, 0]); setManche(0); setEtat('pret'); }}>Revanche</button></Actions></>}
  </>;
}

export function Chrono({ joueurs, r }: JeuProps) {
  const nouvelle = () => 5 + Math.floor(Math.random() * 11);
  const [cible, setCible] = useState(nouvelle);
  const [res, setRes] = useState<{ j: Joueur; s: number }[]>([]);
  const [run, setRun] = useState(false);
  const debut = useRef(0);
  const tel = useTel(joueurs);
  const [fini, setFini] = useState(false);
  // après les téléphones, les personnes qui n'en ont pas passent une par une sur l'écran
  const j: Joueur | undefined = fini ? tel.sans.find((p) => !res.some((x) => x.j.id === p.id)) : joueurs[res.length];
  const ecart = (x: { s: number }) => Math.abs(x.s - cible);
  const tri = [...res].sort((a, b) => ecart(a) - ecart(b));
  const toucher = () => {
    if (!run) { sfx.unlock(); sfx.tick(); debut.current = performance.now(); setRun(true); return; }
    const s = (performance.now() - debut.current) / 1000;
    if (s < 0.4 || !j) return; // double appui involontaire
    sfx.found(); setRun(false); setRes([...res, { j, s }]);
  };
  const fmt = (n: number) => n.toFixed(2).replace('.', ',');
  return <>
    <Carte k={cible} titre="Arrête-toi à" emoji="🕶️" teinte="#4dabf7"><b className="ap-geant">{cible} s</b></Carte>
    {j && tel.tel && !res.length && !run ? <ChronoTel cible={cible} joueurs={joueurs} tel={tel} onFini={(l) => { setRes(l); setFini(true); }} />
      : j ? <><Tour j={j}>, compte dans ta tête.</Tour>
      <Actions><button className={`btn btn-huge ${run ? 'btn-bad' : 'btn-primary'}`} onClick={toucher}>{run ? 'STOP' : 'Démarrer'}</button></Actions></>
      : <><p className="ap-regle fort"><Texte t="{A} [distribue 2], {B} [boit 2]." noms={[tri[0].j.name, tri[tri.length - 1].j.name]} r={r} /></p>
        <Actions><button className="btn btn-big btn-primary" onClick={() => { setRes([]); setFini(false); let n = nouvelle(); while (n === cible) n = nouvelle(); setCible(n); }}>Nouvelle durée</button></Actions></>}
    {res.length > 0 && <ol className="ap-scores">{(j ? res : tri).map((x) => <li key={x.j.id}><span>{x.j.emoji} {x.j.name}</span><b>{fmt(x.s)} s</b><small>{fmt(ecart(x))} d'écart</small></li>)}</ol>}
  </>;
}
