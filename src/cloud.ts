import { getCode } from './bank';
import { getConfig } from './config';
import { addLocalResult, saveStats, validStats } from './difficulty';

// Petites données partagées entre tous les ordinateurs qui ont le code Buzzik (fonction buzzik-bank) :
// - les musiques déjà jouées (pour ne pas réentendre les mêmes d'une soirée à l'autre, même sur un autre PC) ;
// - les signalements d'erreur dans une fiche (lus ensuite par Claude avec tools/reports.py).
// Sans code (banque locale du PC) : rien n'est envoyé, tout reste dans ce navigateur.

const PLAYED = 'buzzik.played';
const ID = /^[a-z0-9-]{1,120}$/;

async function call<T>(action: string, extra: Record<string, unknown>): Promise<T | null> {
  const code = getCode();
  if (!code) return null;
  const { url, key } = getConfig();
  try {
    const r = await fetch(`${url}/functions/v1/buzzik-bank`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify({ action, code, ...extra }),
      keepalive: true, // part même si l'onglet se ferme (≤ 64 Ko : 200 identifiants ≈ 25 Ko)
    });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}

function localPlayed(): Record<string, number> {
  try {
    const d = JSON.parse(localStorage.getItem(PLAYED) || '{}');
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  } catch { return {}; }
}

/** Au chargement de la banque : on récupère ce qui a été joué ailleurs et on le mélange à l'historique de ce navigateur */
export async function pullPlayed(): Promise<void> {
  const d = await call<{ played: Record<string, number> }>('played-get', {});
  if (!d?.played) return;
  const m = localPlayed();
  for (const [id, at] of Object.entries(d.played)) if (ID.test(id) && typeof at === 'number' && !(m[id] >= at)) m[id] = at;
  try { localStorage.setItem(PLAYED, JSON.stringify(m)); } catch { /* plein */ }
}

let queue: string[] = [];
let timer = 0;
/** Appelé à chaque musique révélée (generate.ts > markPlayed) : envoi groupé toutes les 20 s */
export function pushPlayed(ids: string[]) {
  queue.push(...ids.filter((id) => ID.test(id)));
  if (timer || !queue.length) return;
  timer = window.setTimeout(flush, 20_000);
}
async function flush() {
  if (timer) clearTimeout(timer);
  timer = 0;
  const ids = [...new Set(queue)].slice(0, 200);
  queue = queue.filter((id) => !ids.includes(id));
  if (ids.length && !(await call('played-add', { ids }))) queue = [...ids, ...queue].slice(0, 1000); // échec : on réessaiera
  if (queue.length && !timer) timer = window.setTimeout(flush, 20_000);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && queue.length) void flush(); });
  window.addEventListener('pagehide', () => { if (queue.length) void flush(); });
}

/** Signaler une erreur dans la fiche d'une musique (mauvais titre, mauvaise année, son coupé…). true = bien reçu */
export async function reportTrack(trackId: string, text: string): Promise<boolean> {
  if (!ID.test(trackId)) return false;
  if (!getCode()) {
    // banque locale (PC de Gabin) : on garde le signalement dans ce navigateur
    try {
      const all = JSON.parse(localStorage.getItem('buzzik.reports') || '[]');
      all.push({ id: trackId, text: text.slice(0, 300), at: Date.now() });
      localStorage.setItem('buzzik.reports', JSON.stringify(all.slice(-300)));
      return true;
    } catch { return false; }
  }
  return !!(await call('report', { id: trackId, text: text.slice(0, 300) }));
}

// ---- résultats des parties : qui trouve quelle musique (la difficulté s'ajuste toute seule, src/difficulty.ts) ----
let results: { id: string; r: number }[] = [];
let rTimer = 0;
/** Appelé à chaque musique révélée d'une vraie partie (pas en mode test) */
export function pushResult(id: string, rate: number) {
  if (!ID.test(id) || !(rate >= 0 && rate <= 1)) return;
  addLocalResult(id, rate);
  if (!getCode()) return; // banque locale : tout reste dans ce navigateur
  results.push({ id, r: Math.round(rate * 100) / 100 });
  if (!rTimer) rTimer = window.setTimeout(flushResults, 20_000);
}
async function flushResults() {
  if (rTimer) clearTimeout(rTimer);
  rTimer = 0;
  const batch = results.slice(0, 200);
  results = results.slice(batch.length);
  if (batch.length && !(await call('stats-add', { results: batch }))) results = [...batch, ...results].slice(0, 1000);
  if (results.length && !rTimer) rTimer = window.setTimeout(flushResults, 20_000);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && results.length) void flushResults(); });
  window.addEventListener('pagehide', () => { if (results.length) void flushResults(); });
}

/** Au chargement de la banque : les résultats de tous les ordinateurs remplacent la copie de ce navigateur */
export async function pullStats(): Promise<boolean> {
  const d = await call<{ stats: unknown }>('stats-get', {});
  if (!d?.stats) return false;
  saveStats(validStats(d.stats));
  return true;
}
