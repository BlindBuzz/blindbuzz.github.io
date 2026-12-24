// BlindBuzz affiché dans un cadre par Ouizz (adresses #/integre/…). Décidé une fois au chargement de la page : un cadre ne change pas de rôle.
export const INTEGRE = typeof location !== 'undefined' && location.hash.startsWith('#/integre');

/** Ce qui est gardé pendant une partie jouée dans Ouizz ne doit pas se mélanger avec la soirée BlindBuzz du même navigateur */
export const cleGardee = (cle: string) => (INTEGRE ? cle.replace(/^buzzik\./, 'buzzik.integre.') : cle);

/** Navigateur réglé pour bloquer le stockage des cadres : on garde les données en mémoire, le temps de la page */
function stockageDeSecours(nom: 'localStorage' | 'sessionStorage') {
  try { window[nom].getItem('x'); return; } catch { /* bloqué */ }
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  try { Object.defineProperty(window, nom, { value: s, configurable: true }); } catch { /* tant pis */ }
}

if (INTEGRE) {
  stockageDeSecours('localStorage');
  stockageDeSecours('sessionStorage');
  document.documentElement.classList.add('integre');
  // Les navigateurs bloquent les fenêtres « Es-tu sûr ? » dans un cadre venu d'un autre site (elles répondent « non » sans s'afficher).
  // On les remplace : premier appui = message, deuxième appui dans les 4 s = oui.
  let attendu = { texte: '', fin: 0 };
  window.confirm = (texte = '') => {
    if (attendu.texte === texte && Date.now() < attendu.fin) { attendu = { texte: '', fin: 0 }; document.querySelector('.integre-toast')?.remove(); return true; }
    attendu = { texte, fin: Date.now() + 4000 };
    document.querySelector('.integre-toast')?.remove();
    const e = document.createElement('div');
    e.className = 'integre-toast';
    e.textContent = `${texte} Appuie encore une fois pour confirmer.`;
    document.body.append(e);
    window.setTimeout(() => e.remove(), 4000);
    return false;
  };
}
