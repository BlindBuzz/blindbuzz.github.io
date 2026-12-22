// Jeux de cartes à lire : La Tournée, Je n'ai jamais, Qui de nous, Tu préfères, Action ou vérité, Le Tribunal, La Roue.
import { useMemo, useState } from 'react';
import { sfx } from '../../audio';
import { Confetti } from '../../components/common';
import { hasard, MOODS, nommer, parMood } from '../core';
import type { Mood, ParMood } from '../contenu';
import { cartesDesListes, preparerTournee, reglesActives, type CarteJouee } from '../logic';
import { garderVus, lireVus, piocher, useGarde } from '../store';
import { ids, useQuestion, useTel } from '../tel';
import { JamaisTel, JuryTel, PreferesTel, QuiTel } from './Votes';
import { Actions, Carte, Decompte, Minuteur, Texte, Tour, useClavier, useTour, type JeuProps } from '../ui';

const TYPES: Record<CarteJouee['k'], { nom: string; emoji: string; teinte: string }> = {
  defi: { nom: 'Défi', emoji: '🎯', teinte: '#ff6a3d' }, duel: { nom: 'Duel', emoji: '⚔️', teinte: '#e03131' },
  tous: { nom: 'Tout le monde', emoji: '🍻', teinte: '#f59f00' }, vote: { nom: 'Vote', emoji: '🗳️', teinte: '#4dabf7' },
  sort: { nom: 'Coup du sort', emoji: '🎲', teinte: '#7c4dff' }, regle: { nom: 'Nouvelle règle', emoji: '📜', teinte: '#12b886' },
  fin: { nom: 'Fin de la règle', emoji: '🔓', teinte: '#12b886' }, jamais: { nom: "Je n'ai jamais", emoji: '🙈', teinte: '#d6336c' },
  qui: { nom: 'Qui de nous', emoji: '👉', teinte: '#4dabf7' }, choix: { nom: 'Tu préfères', emoji: '⚖️', teinte: '#20c997' },
  verite: { nom: 'Vérité', emoji: '💬', teinte: '#ae3ec9' }, trois: { nom: '5 secondes', emoji: '⏱️', teinte: '#ff6a3d' },
};

type PartieTournee = { qui: string; moods: string; cartes: CarteJouee[]; i: number } | null;
export function Tournee({ joueurs, r, c }: JeuProps) {
  const [brute, garder] = useGarde<PartieTournee>('tournee', null);
  const qui = joueurs.map((j) => j.id + j.name).join(), moods = r.moods.join();
  // d'autres joueurs ou une autre ambiance : la partie gardée ne correspond plus
  const p = brute && brute.qui === qui && brute.moods === moods ? brute : null;
  const total = p?.cartes.length ?? 0;
  const lancer = (n: number) => {
    sfx.unlock();
    const vus = lireVus('tournee');
    const cartes = preparerTournee([...c.TOURNEE, ...cartesDesListes(c)], joueurs, r.moods, n, vus);
    garderVus('tournee', vus);
    garder({ qui, moods, cartes, i: 0 });
  };
  const aller = (d: number) => { if (p && p.i + d >= 0 && p.i + d <= total) garder({ ...p, i: p.i + d }); };
  useClavier(() => { if (p && p.i < total) aller(1); }, () => aller(-1));
  useQuestion('tournee', p && p.i < total ? { k: 'info', titre: 'La Tournée', sous: `La carte ${p.i + 1} est sur le grand écran.`, joueurs: ids(joueurs), suite: 'Carte suivante' } : null, () => aller(1));

  if (!p) return (
    <div className="ap-depart">
      <p className="ap-intro">Des cartes qui mélangent défis, duels, votes et règles qui durent. L'écran dit qui doit faire quoi.</p>
      <h3>Combien de temps ?</h3>
      <Actions>
        <button className="btn btn-big" onClick={() => lancer(25)}>Courte<small>25 cartes, environ 15 min</small></button>
        <button className="btn btn-big btn-primary" onClick={() => lancer(50)}>Normale<small>50 cartes, environ 30 min</small></button>
        <button className="btn btn-big" onClick={() => lancer(100)}>Longue<small>100 cartes, environ 1 h</small></button>
      </Actions>
    </div>
  );
  if (p.i >= total) return (
    <div className="ap-depart"><Confetti /><div className="big-emoji">🏁</div><h2>Fin de la tournée</h2><p className="ap-intro">Un grand verre d'eau pour tout le monde, et on se resserre la main.</p>
      <Actions><button className="btn btn-big" onClick={() => aller(-1)}>← Dernière carte</button><button className="btn btn-big btn-primary" onClick={() => garder(null)}>Nouvelle tournée</button></Actions></div>
  );
  const x = p.cartes[p.i];
  const ty = TYPES[x.k];
  const regles = reglesActives(p.cartes, p.i).filter((y) => y !== x);
  return <>
    <div className="ap-barre"><i style={{ width: `${((p.i + 1) / total) * 100}%` }} /></div>
    <button className="ap-zone" onClick={() => aller(1)} aria-label="Carte suivante">
      <Carte k={p.i} titre={ty.nom} emoji={ty.emoji} teinte={ty.teinte}><Texte t={x.t} noms={x.noms} r={r} /></Carte>
    </button>
    {regles.length > 0 && <div className="ap-regles">{regles.map((y) => <span key={y.regle}>📜 <Texte t={y.court ?? y.t} noms={y.noms} r={r} /></span>)}</div>}
    <Actions>
      <button className="btn" disabled={p.i === 0} onClick={() => aller(-1)}>←</button>
      <button className="btn btn-big btn-primary" onClick={() => aller(1)}>Carte suivante</button>
      <button className="btn" title="Arrêter cette tournée" onClick={() => { if (confirm('Arrêter cette tournée ?')) garder(null); }}>✕</button>
    </Actions>
  </>;
}

/** Pioche simple dans une liste par ambiance, sans jamais revoir une carte tant qu'il en reste */
function usePioche<T>(cle: string, liste: ParMood<T>, moods: Mood[], texte: (x: T) => string) {
  const pool = useMemo(() => parMood(liste, moods), [liste, moods]);
  const tirer = () => piocher(cle, pool, texte)!;
  const [n, setN] = useState(0);
  const [x, setX] = useState<T>(tirer);
  return { x, n, suivant: () => { setX(tirer()); setN((v) => v + 1); } };
}

export function Jamais({ joueurs, r, c }: JeuProps) {
  const p = usePioche('jamais', c.JAMAIS, r.moods, (t) => t);
  const tel = useTel(joueurs);
  useClavier(p.suivant);
  if (tel.tel) return <JamaisTel key={p.n} x={p.x} n={p.n} suivant={p.suivant} joueurs={joueurs} tel={tel} r={r} />;
  return <>
    <Carte k={p.n} titre="Je n'ai jamais" emoji="🙈" teinte="#d6336c">{p.x}</Carte>
    <p className="ap-regle"><Texte t="Ceux qui l'ont déjà fait [boivent 1]. Une seule personne ? Elle raconte." r={r} /></p>
    <Actions><button className="btn btn-big btn-primary" onClick={p.suivant}>Suivante</button></Actions>
  </>;
}

export function QuiDeNous({ joueurs, r, c }: JeuProps) {
  const p = usePioche('qui', c.QUI_DE_NOUS, r.moods, (t) => t);
  const tel = useTel(joueurs);
  useClavier(p.suivant);
  if (tel.tel) return <QuiTel key={p.n} x={p.x} n={p.n} suivant={p.suivant} joueurs={joueurs} tel={tel} r={r} />;
  return <>
    <Carte k={p.n} titre="Qui de nous" emoji="👉" teinte="#4dabf7">{p.x}</Carte>
    <p className="ap-regle"><Texte t="La personne la plus pointée [boit 2]. Égalité : toutes les personnes à égalité." r={r} /></p>
    <Actions><Decompte key={p.n} mot="Pointez !" /><button className="btn btn-big btn-primary" onClick={p.suivant}>Suivante</button></Actions>
  </>;
}

export function Preferes({ joueurs, r, c }: JeuProps) {
  const p = usePioche('preferes', c.PREFERES, r.moods, (x) => x.join('/'));
  const [votes, setVotes] = useState<[number, number]>([0, 0]);
  const suivant = () => { setVotes([0, 0]); p.suivant(); };
  useClavier(suivant);
  const tel = useTel(joueurs);
  const total = votes[0] + votes[1];
  const fini = total >= joueurs.length;
  const mino = votes[0] === votes[1] ? -1 : votes[0] < votes[1] ? 0 : 1;
  const voter = (k: 0 | 1) => { if (!fini) { sfx.tick(); setVotes(k === 0 ? [votes[0] + 1, votes[1]] : [votes[0], votes[1] + 1]); } };
  if (tel.tel) return <PreferesTel key={p.n} x={p.x} n={p.n} suivant={suivant} joueurs={joueurs} tel={tel} r={r} />;
  return <>
    <div className="ap-choix" key={p.n}>
      {([0, 1] as const).map((k) => (
        <button key={k} className={`ap-choix-c c${k} ${fini && mino === k ? 'perd' : ''}`} onClick={() => voter(k)}>
          <span>{p.x[k]}</span>{total > 0 && <b>{votes[k]}</b>}
        </button>
      ))}
      <i className="ap-ou">ou</i>
    </div>
    <p className="ap-regle">
      {!fini ? <>Chacun vote en touchant son camp ({total}/{joueurs.length}).</>
        : mino === -1 ? <Texte t="Égalité parfaite : tout le monde [boit 1]." r={r} />
          : votes[mino] === 0 ? <Texte t="Unanimité ! Personne ne boit, vous êtes faits pour vous entendre." r={r} />
            : <Texte t="La minorité [boit 2] et s'explique." r={r} />}
    </p>
    <Actions><button className="btn btn-big btn-primary" onClick={suivant}>Suivante</button></Actions>
  </>;
}

export function ActionVerite({ joueurs, r, c }: JeuProps) {
  const tour = useTour(joueurs);
  const [x, setX] = useState<{ k: 'Action' | 'Vérité'; t: string } | null>(null);
  const tirer = (k: 'Action' | 'Vérité') => setX({ k, t: piocher(k === 'Action' ? 'actions' : 'verites', parMood(k === 'Action' ? c.ACTIONS : c.VERITES, r.moods), (t) => t)! });
  const suite = () => { setX(null); tour.suivant(); };
  return <>
    <Tour j={tour.j}>{x ? '' : ', action ou vérité ?'}</Tour>
    {!x ? <Actions>
      <button className="btn btn-huge ap-act" onClick={() => tirer('Action')}>🔥 Action</button>
      <button className="btn btn-huge ap-ver" onClick={() => tirer('Vérité')}>💬 Vérité</button>
      <button className="btn btn-big" onClick={() => tirer(Math.random() < 0.5 ? 'Action' : 'Vérité')}>🎲 Au hasard</button>
    </Actions> : <>
      <Carte k={x.t} titre={x.k} emoji={x.k === 'Action' ? '🔥' : '💬'} teinte={x.k === 'Action' ? '#ff6a3d' : '#ae3ec9'}>{x.t}</Carte>
      <p className="ap-regle"><Texte t="On peut toujours refuser : [boire 3]." r={r} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={suite}>Au suivant</button><button className="btn" onClick={() => tirer(x.k)}>Autre carte</button></Actions>
    </>}
  </>;
}

export function Tribunal({ joueurs, r, c }: JeuProps) {
  const [compte] = useState(() => new Map<string, number>());
  const nouvelle = () => ({ duo: nommer(joueurs, 2, compte), t: piocher('tribunal', c.TRIBUNAL.filter((x) => r.moods.includes(x.m)), (x) => x.t)!.t, n: Math.random() });
  const [a, setA] = useState(nouvelle);
  const [phase, setPhase] = useState<'acte' | 'accuse' | 'defend' | 'verdict' | 'coupable' | 'innocent'>('acte');
  const [accuse, procureur] = a.duo;
  const noms = [accuse.name, procureur.name];
  const tel = useTel(joueurs);
  const jury = tel.avec.filter((j) => j.id !== accuse.id && j.id !== procureur.id);
  const verdict = (coupable: boolean) => { (coupable ? sfx.bad : sfx.good)(); setPhase(coupable ? 'coupable' : 'innocent'); };
  const suite = () => { setA(nouvelle()); setPhase('acte'); };
  return <>
    <Carte k={a.n} titre="Le tribunal est ouvert" emoji="⚖️" teinte="#b08968"><Texte t={`{A}, le parquet t'accuse d'${a.t}.`} noms={noms} r={r} /></Carte>
    {phase === 'acte' && <><p className="ap-regle"><Texte t="{B} accuse pendant 20 secondes, puis {A} se défend. Inventez tout, soyez de mauvaise foi." noms={noms} r={r} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={() => { sfx.unlock(); setPhase('accuse'); }}>La parole à l'accusation</button></Actions></>}
    {(phase === 'accuse' || phase === 'defend') && <>
      <p className="ap-regle"><Texte t={phase === 'accuse' ? '{B} accuse !' : '{A} se défend !'} noms={noms} r={r} /></p>
      <Minuteur key={phase} duree={20} onFin={() => setPhase(phase === 'accuse' ? 'defend' : 'verdict')} />
      <Actions><button className="btn" onClick={() => setPhase(phase === 'accuse' ? 'defend' : 'verdict')}>Passer</button></Actions></>}
    {phase === 'verdict' && jury.length >= 2 && <JuryTel cle={`jury:${a.n}`} jury={jury} joueurs={joueurs} tel={tel} accuse={accuse.name} onVerdict={verdict} />}
    {phase === 'verdict' && jury.length < 2 && <><p className="ap-regle">Le jury vote à main levée. Égalité : innocent.</p>
      <Actions><button className="btn btn-big btn-bad" onClick={() => verdict(true)}>Coupable</button><button className="btn btn-big btn-good" onClick={() => verdict(false)}>Innocent</button></Actions></>}
    {(phase === 'coupable' || phase === 'innocent') && <><p className="ap-regle fort"><Texte t={phase === 'coupable' ? 'Coupable ! {A} [boit 3].' : 'Relaxe ! {B} [boit 2] pour accusation abusive.'} noms={noms} r={r} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={suite}>Affaire suivante</button></Actions></>}
  </>;
}

export function Roue({ joueurs, r, c }: JeuProps) {
  const tour = useTour(joueurs);
  const [angle, setAngle] = useState(0);
  const [etat, setEtat] = useState<'pret' | 'tourne' | number>('pret');
  const [double, setDouble] = useState(false);
  const n = c.ROUE.length, part = 360 / n;
  const lancer = () => {
    sfx.unlock(); sfx.whoosh();
    // pas deux « double ou rien » de suite
    const k = hasard(c.ROUE.map((_, i) => i).filter((i) => !(double && estDouble(i))));
    const cible = 360 - (k + 0.5) * part + (Math.random() - 0.5) * part * 0.7;
    setAngle((a) => a - (a % 360) + 360 * 5 + cible);
    setEtat('tourne');
    window.setTimeout(() => { sfx.found(); setEtat(k); }, 3300);
  };
  const estDouble = (i: number) => c.ROUE[i].e === '🎲';
  const x = typeof etat === 'number' ? c.ROUE[etat] : null;
  const texte = x && double ? x.t.replace(/(\[[^\]]*?)(\d+)\]/g, (_, a: string, d: string) => `${a}${Number(d) * 2}]`) : x?.t;
  const suite = () => {
    if (typeof etat === 'number' && estDouble(etat)) { setDouble(true); setEtat('pret'); return; }
    setDouble(false); setEtat('pret'); tour.suivant();
  };
  return <>
    <Tour j={tour.j}>{double ? ', double effet !' : undefined}</Tour>
    <div className="ap-roue-z">
      <i className="ap-fleche">▼</i>
      <div className="ap-roue" style={{ transform: `rotate(${angle}deg)`, background: `conic-gradient(${c.ROUE.map((_, i) => `${['#ff3d7f', '#7c4dff', '#ff6a3d', '#3b5bdb'][i % 4]} ${i * part}deg ${(i + 1) * part}deg`).join(',')})` }}>
        {c.ROUE.map((s, i) => <span key={i} style={{ transform: `rotate(${(i + 0.5) * part}deg) translateY(calc(var(--rayon) * -.76))` }}>{s.e}</span>)}
      </div>
    </div>
    {x ? <><p className="ap-regle fort"><b>{x.e} {x.n}.</b> <Texte t={texte!} r={r} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={suite}>{estDouble(etat as number) ? 'Tourner encore' : 'Au suivant'}</button></Actions></>
      : <Actions><button className="btn btn-huge btn-primary" disabled={etat === 'tourne'} onClick={lancer}>{etat === 'tourne' ? 'Suspense…' : 'Tourner la roue'}</button></Actions>}
  </>;
}

export const nomsMoods = (moods: Mood[]) => MOODS.filter((m) => moods.includes(m.id)).map((m) => m.nom).join(' + ');

