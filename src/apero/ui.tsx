// ApéroBuzz : briques d'affichage partagées par les mini-jeux.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { sfx } from '../audio';
import { Ring, useLatest } from '../components/common';
import { jetons, type Joueur, type Reglages } from './core';
import type { Contenu } from './contenu';

export interface JeuProps { joueurs: Joueur[]; r: Reglages; c: Contenu }

/** Texte d'une carte : prénoms et gorgées mis en valeur */
export function Texte({ t, noms = [], r }: { t: string; noms?: string[]; r: Pick<Reglages, 'unite' | 'force'> }) {
  return <>{jetons(t, noms, r).map((j, i) => (j.type === 'texte' ? j.texte : <b key={i} className={j.type === 'nom' ? 'ap-nom' : 'ap-dose'}>{j.texte}</b>))}</>;
}

/** La grande carte au centre. `k` change = la nouvelle carte arrive avec une petite animation */
export function Carte({ k, titre, emoji, teinte = '#7c4dff', children }: { k: string | number; titre?: ReactNode; emoji?: string; teinte?: string; children: ReactNode }) {
  return (
    <div key={k} className="ap-carte" style={{ ['--teinte' as string]: teinte }}>
      {(titre || emoji) && <div className="ap-carte-titre">{emoji && <span>{emoji}</span>}{titre}</div>}
      <div className="ap-carte-texte">{children}</div>
    </div>
  );
}

export const Actions = ({ children }: { children: ReactNode }) => <div className="ap-actions">{children}</div>;

/** « À Zoé de jouer » */
export function Tour({ j, children }: { j: Joueur; children?: ReactNode }) {
  return <div className="ap-tour" key={j.id}><span className="ap-tour-e">{j.emoji}</span> <b className="ap-nom">{j.name}</b>{children ?? ', à toi !'}</div>;
}

/** Une grille de joueurs à toucher */
export function Qui({ joueurs, onPick, titre, extra }: { joueurs: Joueur[]; onPick: (j: Joueur) => void; titre?: string; extra?: ReactNode }) {
  return (
    <div className="ap-qui">
      {titre && <p className="ap-qui-titre">{titre}</p>}
      <div className="ap-qui-l">
        {joueurs.map((j) => <button key={j.id} className="btn btn-big" onClick={() => onPick(j)}>{j.emoji} {j.name}</button>)}
        {extra}
      </div>
    </div>
  );
}

/** Tour de table : le départ est tiré au sort, puis chacun son tour */
export function useTour(joueurs: Joueur[]) {
  const [i, setI] = useState(() => Math.floor(Math.random() * joueurs.length));
  return { j: joueurs[i % joueurs.length], suivant: useCallback(() => setI((x) => x + 1), []) };
}

/** Compte à rebours en secondes. `sonne` est appelé une seule fois, à zéro. */
export function Minuteur({ duree, onFin, taille = 150 }: { duree: number; onFin: () => void; taille?: number }) {
  const [fin] = useState(() => Date.now() + duree * 1000);
  const [left, setLeft] = useState(duree * 1000);
  const f = useLatest(onFin);
  useEffect(() => {
    let sec = duree;
    const t = window.setInterval(() => {
      const l = fin - Date.now();
      setLeft(Math.max(0, l));
      const s = Math.ceil(l / 1000);
      if (s !== sec) { sec = s; if (s > 0 && s <= 5) sfx.tick(); }
      if (l <= 0) { clearInterval(t); sfx.buzz(); f.current(); }
    }, 80);
    return () => clearInterval(t);
  }, [fin, duree, f]);
  return <div className="ap-minuteur"><Ring left={left} total={duree * 1000} size={taille} /></div>;
}

/** « 3, 2, 1… » pour que tout le monde réponde en même temps */
export function Decompte({ mot, bouton = '3, 2, 1…', onFin }: { mot: string; bouton?: string; onFin?: () => void }) {
  const [n, setN] = useState<number | null>(null);
  const f = useLatest(onFin);
  useEffect(() => {
    if (n === null) return;
    if (n === 0) { sfx.found(); f.current?.(); return; }
    sfx.tick();
    const t = window.setTimeout(() => setN(n - 1), 800);
    return () => clearTimeout(t);
  }, [n, f]);
  if (n === null) return <button className="btn btn-big" onClick={() => { sfx.unlock(); setN(3); }}>{bouton}</button>;
  return <div className="ap-decompte" key={n}>{n || mot}</div>;
}

/** Une information que seule la personne qui tient l'écran doit voir */
export function Secret({ j, quoi, children, onVu }: { j: Joueur; quoi: string; children: ReactNode; onVu: () => void }) {
  const [vu, setVu] = useState(false);
  return (
    <div className="ap-secret">
      {vu ? <>
        <div className="ap-secret-mot">{children}</div>
        <button className="btn btn-primary btn-big" onClick={onVu}>C'est retenu, je cache</button>
      </> : <>
        <div className="big-emoji">{j.emoji}</div>
        <h2>Passe l'écran à <b className="ap-nom">{j.name}</b></h2>
        <p className="muted">Les autres regardent ailleurs.</p>
        <button className="btn btn-primary btn-big" onClick={() => setVu(true)}>{quoi}</button>
      </>}
    </div>
  );
}

/** Raccourcis clavier quand on joue sur un ordinateur : espace / flèche droite = suite, flèche gauche = retour */
export function useClavier(suite: () => void, retour?: () => void) {
  const s = useLatest(suite), b = useLatest(retour);
  const dernier = useRef(0);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.repeat || (e.target instanceof HTMLElement && /INPUT|TEXTAREA|BUTTON/.test(e.target.tagName) && e.key === ' ')) return;
      if (Date.now() - dernier.current < 200) return;
      if (e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); dernier.current = Date.now(); s.current(); }
      if (e.key === 'ArrowLeft') { dernier.current = Date.now(); b.current?.(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [s, b]);
}
