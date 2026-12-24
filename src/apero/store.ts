// ApéroBuzz : ce qui est gardé dans ce navigateur (joueurs, réglages, cartes déjà vues, partie en cours).
import { useEffect, useRef, useState } from 'react';
import { cleGardee } from '../integre/etat';
import { choisir, REGLAGES_DEFAUT, type Joueur, type Reglages } from './core';

const P = cleGardee('buzzik.apero.');
const lire = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(P + k) || 'null') as T | null; } catch { return null; } };
const ecrire = (k: string, v: unknown) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { /* stockage plein ou interdit */ } };

export const majeurOk = () => lire<boolean>('majeur') === true;
export const setMajeurOk = () => ecrire('majeur', true);

export function lireJoueurs(): Joueur[] {
  const l = lire<Joueur[]>('joueurs');
  return Array.isArray(l) ? l.filter((j) => j && typeof j.id === 'string' && typeof j.name === 'string').slice(0, 20) : [];
}
export const ecrireJoueurs = (l: Joueur[]) => ecrire('joueurs', l);

export function lireReglages(): Reglages {
  const r = { ...REGLAGES_DEFAUT, ...lire<Partial<Reglages>>('reglages') };
  if (!Array.isArray(r.moods) || !r.moods.length) r.moods = REGLAGES_DEFAUT.moods;
  return r;
}
export const ecrireReglages = (r: Reglages) => ecrire('reglages', r);

/** Cartes déjà vues de la liste `cle` (la mémoire dure d'une soirée à l'autre) */
export function lireVus(cle: string): Set<string> {
  const tout = lire<Record<string, string[]>>('vus') ?? {};
  return new Set(Array.isArray(tout[cle]) ? tout[cle] : []);
}
export const garderVus = (cle: string, vus: Set<string>) => ecrire('vus', { ...(lire<Record<string, string[]>>('vus') ?? {}), [cle]: [...vus].slice(-900) });

/** Pioche une carte jamais vue */
export function piocher<T>(cle: string, pool: readonly T[], texte: (x: T) => string): T | undefined {
  const vus = lireVus(cle);
  const x = choisir(pool, vus, texte);
  garderVus(cle, vus);
  return x;
}

/** Une autre diapo du quiz commence : les mini-jeux repartent de zéro */
export function oublierParties() {
  for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k?.startsWith(`${P}partie.`)) localStorage.removeItem(k); }
}

const DUREE = 8 * 3600e3;
/** Comme useState, mais la partie survit à une page rechargée (écran verrouillé, appel…) pendant 8 h */
export function useGarde<T>(cle: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    const g = lire<{ at: number; v: T }>(`partie.${cle}`);
    return g && Date.now() - g.at < DUREE ? g.v : init;
  });
  return [v, (n) => { setV(n); ecrire(`partie.${cle}`, { at: Date.now(), v: n }); }];
}

/** Garde l'écran allumé pendant une partie (quand le téléphone le permet) */
export function useEcranAllume() {
  const verrou = useRef<{ release(): Promise<void> } | null>(null);
  useEffect(() => {
    let fini = false;
    const demander = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const v = await navigator.wakeLock?.request('screen');
        if (fini) void v?.release(); else verrou.current = v ?? null;
      } catch { /* refusé (batterie faible) : tant pis */ }
    };
    void demander();
    document.addEventListener('visibilitychange', demander);
    return () => { fini = true; document.removeEventListener('visibilitychange', demander); void verrou.current?.release().catch(() => {}); };
  }, []);
}
