import { DEFAULT_SETTINGS, type BlindTest, type Filters, type GameSettings } from './types';

// Les blind tests construits sont gardés dans le navigateur de l'animateur (ce ne sont que des listes d'identifiants),
// avec export / import en fichier .buzzik.json pour les passer d'un PC à l'autre.

const KEY = 'buzzik.tests';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function listTests(): BlindTest[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '[]') as BlindTest[];
    return all.map((t) => ({ ...t, settings: { ...DEFAULT_SETTINGS, ...t.settings } })).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch { return []; }
}

export function getTest(id: string): BlindTest | undefined {
  return listTests().find((t) => t.id === id) ?? getTemp(id);
}

export function saveTest(t: BlindTest) {
  const all = listTests().filter((x) => x.id !== t.id);
  all.push({ ...t, updatedAt: Date.now() });
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function deleteTest(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listTests().filter((x) => x.id !== id)));
}

/** Blind test généré qu'on lance sans l'enregistrer (gardé le temps de la partie) */
const TEMP = 'buzzik.temp';
export function setTemp(t: BlindTest) { sessionStorage.setItem(TEMP, JSON.stringify(t)); }
function getTemp(id: string): BlindTest | undefined {
  try {
    const t = JSON.parse(sessionStorage.getItem(TEMP) || 'null') as BlindTest | null;
    if (t?.id === id) return { ...t, settings: { ...DEFAULT_SETTINGS, ...t.settings } };
    // la partie a pu être lancée dans un autre onglet : on regarde aussi localStorage
    const l = JSON.parse(localStorage.getItem(TEMP) || 'null') as BlindTest | null;
    return l?.id === id ? { ...l, settings: { ...DEFAULT_SETTINGS, ...l.settings } } : undefined;
  } catch { return undefined; }
}
export function setTempShared(t: BlindTest) { setTemp(t); localStorage.setItem(TEMP, JSON.stringify(t)); }

export function newTest(over: Partial<BlindTest> = {}): BlindTest {
  const now = Date.now();
  return { id: uid(), name: 'Nouveau blind test', trackIds: [], settings: { ...DEFAULT_SETTINGS }, createdAt: now, updatedAt: now, ...over };
}

/** Derniers réglages utilisés (proposés pour les blind tests générés) */
const LAST = 'buzzik.lastSettings';
export function lastSettings(): GameSettings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(LAST) || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
}
export function rememberSettings(s: GameSettings) { localStorage.setItem(LAST, JSON.stringify(s)); }

export const EMPTY_FILTERS: Filters = { categories: [], difficulties: [], keywords: [] };

// ---------- export / import ----------
export function exportTests(tests: BlindTest[]) {
  const blob = new Blob([JSON.stringify({ buzzik: 1, tests }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = tests.length === 1 ? `${tests[0].name.replace(/[^\w\- ]+/g, '').trim() || 'blind-test'}.buzzik.json` : 'blind-tests.buzzik.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function importTests(file: File): Promise<number> {
  const data = JSON.parse(await file.text());
  const tests: BlindTest[] = Array.isArray(data?.tests) ? data.tests : data?.trackIds ? [data] : [];
  for (const t of tests) saveTest({ ...newTest(), ...t, id: uid() });
  return tests.length;
}
