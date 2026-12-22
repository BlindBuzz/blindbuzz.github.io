import { useSyncExternalStore } from 'react';
import { MODE_LISTEN, type Filters, type GameSettings } from './types';

// Le jeu choisi sur l'accueil : BlindBuzz (on cherche le titre) ou TimeBuzz (on cherche l'année de sortie).
// Retenu dans ce navigateur ; tout ce qui est créé depuis l'accueil suit ce choix.

export type AppMode = 'blind' | 'time';
const KEY = 'buzzik.app';
const listeners = new Set<() => void>();

export function getApp(): AppMode {
  try { return localStorage.getItem(KEY) === 'time' ? 'time' : 'blind'; } catch { return 'blind'; }
}

export function setApp(m: AppMode) {
  try { localStorage.setItem(KEY, m); } catch { /* stockage indisponible */ }
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => { listeners.delete(cb); window.removeEventListener('storage', cb); };
};

/** Le jeu courant (se met à jour quand on bascule) */
export function useApp(): AppMode {
  return useSyncExternalStore(subscribe, getApp, () => 'blind' as AppMode);
}

/** Réglages d'un blind test créé depuis l'accueil : TimeBuzz = réponse écrite, on cherche l'année ; BlindBuzz = comme avant */
export function settingsFor(s: GameSettings, app: AppMode = getApp()): GameSettings {
  if (app === 'time') return { ...s, target: 'annee', mode: 'ecrit', listenTime: s.mode === 'ecrit' ? s.listenTime : MODE_LISTEN.ecrit };
  return s.target && s.target !== 'titre' ? { ...s, target: 'titre' } : s;
}

/** Critères d'un tirage : TimeBuzz écarte les musiques sans année */
export function filtersFor(f: Filters, app: AppMode = getApp()): Filters {
  return app === 'time' ? { ...f, needYear: true } : f;
}
