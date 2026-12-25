// Briques communes à Avant ou après, BluffBuzz, DrawBuzz, MimeBuzz et GéoBuzz.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Joueur } from '../apero/core';
import { sfx } from '../audio';
import { Ring, useLatest, useNow } from '../components/common';
import { cleGardee } from '../integre/etat';
import type { Track } from '../types';
import type { ContenuJeux } from './contenu';
import { places, type Scores } from './logic';

export interface LigneFin { cle: string; emoji: string; nom: string; score: number; texte?: string; couleur?: string }
/** Ce qu'une partie renvoie à la fin : le podium, les points de chacun pour la soirée, et un mot pour chaque téléphone */
export interface Resultat { lignes: LigneFin[]; soiree: { name: string; score: number }[]; mots: Record<string, string> }
export interface PartieProps<O> { n: string; joueurs: Joueur[]; o: O; c: ContenuJeux; tracks: Track[]; fin: (r: Resultat) => void }
export interface JeuDef<O> {
  id: 'avant' | 'bluff' | 'draw' | 'mime' | 'geo' | 'pop';
  nom: string; logo: [string, string]; emoji: string; accroche: string;
  min: number;
  /** on peut entrer en cours de partie */
  rejoint: boolean;
  regles: string[] | ((o: O) => string[]);
  defaut: O;
  Options: (p: { o: O; set: (o: O) => void; joueurs: number; c: ContenuJeux }) => ReactNode;
  Partie: (p: PartieProps<O>) => ReactNode;
}

export const reglesDe = <O,>(x: JeuDef<O>, o: O) => (typeof x.regles === 'function' ? x.regles(o) : x.regles);
export const nomDe = (l: Joueur[], id: string) => l.find((j) => j.id === id)?.name ?? 'Quelqu\'un';
export const pts = (n: number) => `${n} point${Math.abs(n) > 1 ? 's' : ''}`;
const place = (n: number) => (n === 1 ? '1re place' : `${n}e place`);

/** Résultat d'une partie où chacun joue pour soi */
export function finChacun(joueurs: Joueur[], scores: Scores, texte: (n: number) => string = pts): Resultat {
  const s: Scores = Object.fromEntries(joueurs.map((j) => [j.id, scores[j.id] ?? 0])), pl = places(s);
  return {
    lignes: joueurs.map((j) => ({ cle: j.id, emoji: j.emoji, nom: j.name, score: s[j.id], texte: texte(s[j.id]) })).sort((a, b) => b.score - a.score),
    soiree: joueurs.map((j) => ({ name: j.name, score: s[j.id] })),
    mots: Object.fromEntries(joueurs.map((j) => [j.id, `${place(pl[j.id])} · ${texte(s[j.id])}`])),
  };
}

const ETAT = cleGardee('buzzik.jeu.etat');
export const lireJeu = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) || 'null') as T | null; } catch { return null; } };
export const ecrireJeu = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* plein */ } };

/** État d'une partie : survit à une page rechargée. `maj` reçoit toujours le dernier état (utile dans les minuteurs). */
export function useEtat<S>(n: string, init: () => S): [S, (f: (s: S) => S) => void] {
  const [s, setS] = useState<S>(() => { const g = lireJeu<{ n: string; s: S }>(ETAT); return g?.n === n ? g.s : init(); });
  const der = useRef(s);
  const maj = useCallback((f: (s: S) => S) => {
    const x = f(der.current);
    if (x === der.current) return;
    der.current = x;
    setS(x);
    ecrireJeu(ETAT, { n, s: x });
  }, [n]);
  return [s, maj];
}

/** Compte à rebours jusqu'à l'heure `fin`. `fige` = arrêté (quelqu'un répond), il affiche alors le temps restant à cet instant. */
export function Chrono({ fin, total, onFin, taille = 110, fige }: { fin: number; total: number; onFin: () => void; taille?: number; fige?: number }) {
  const now = useNow(100);
  const f = useLatest(onFin);
  const reste = Math.max(0, fin - (fige ?? now)), sec = Math.ceil(reste / 1000);
  useEffect(() => {
    if (fige !== undefined) return;
    const t = window.setTimeout(() => { sfx.whoosh(); f.current(); }, Math.max(0, fin - Date.now()));
    return () => clearTimeout(t);
  }, [fin, fige, f]);
  useEffect(() => { if (fige === undefined && sec > 0 && sec <= 5) sfx.tick(); }, [sec, fige]);
  return <Ring left={reste} total={total * 1000} size={taille} />;
}

/** Bouton « suite » qui s'enclenche tout seul après `auto` secondes (0 = jamais) */
export function Suite({ children, auto = 0, onClick }: { children: ReactNode; auto?: number; onClick: () => void }) {
  const f = useLatest(onClick);
  const [fin] = useState(() => Date.now() + auto * 1000);
  const now = useNow(250);
  useEffect(() => {
    if (!auto) return;
    const t = window.setTimeout(() => f.current(), auto * 1000);
    return () => clearTimeout(t);
  }, [auto, f]);
  return <button className="btn btn-primary btn-big jx-suite" onClick={onClick}>{children}{auto > 0 && <small>{Math.max(0, Math.ceil((fin - now) / 1000))}</small>}</button>;
}

/** Appelle `f` un court instant après que `ok` est devenu vrai (tout le monde a répondu) */
export function useQuand(ok: boolean, f: () => void, delai = 700) {
  const g = useLatest(f);
  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => g.current(), delai);
    return () => clearTimeout(t);
  }, [ok, delai, g]);
}

/** Classement en ligne, du premier au dernier, avec ce que chacun vient de gagner */
export function Rangs({ joueurs, scores, gains = {} }: { joueurs: Joueur[]; scores: Scores; gains?: Scores }) {
  const l = [...joueurs].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0));
  return <div className="jx-rangs">{l.map((j) => (
    <span key={j.id} className={gains[j.id] ? 'plus' : ''}>{j.emoji} {j.name} <b>{scores[j.id] ?? 0}</b>{!!gains[j.id] && <em>+{gains[j.id]}</em>}</span>))}</div>;
}

export function Segments<T extends string | number>({ titre, choix, v, set }: { titre: string; choix: readonly (readonly [T, string])[]; v: T; set: (v: T) => void }) {
  return <div><h3>{titre}</h3><div className="seg">{choix.map(([x, nom]) => <button key={x} className={`seg-btn ${v === x ? 'on' : ''}`} aria-pressed={v === x} onClick={() => set(x)}>{nom}</button>)}</div></div>;
}
export const Manche = ({ k, sur, children }: { k: number; sur?: number; children?: ReactNode }) => <div className="jx-manche">Manche <b>{k}</b>{sur ? ` / ${sur}` : ''}{children}</div>;
