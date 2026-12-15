// Déménagement de l'ancienne adresse (gab1point0.github.io/buzzik) vers blindbuzz.github.io (15/12/2026).
// La page de l'ancienne adresse met les données de ce navigateur (clés « buzzik.* ») dans le lien : « #import=<données> ».
// Le lien ne quitte pas l'ordinateur (la partie après « # » n'est jamais envoyée au serveur). On recopie seulement
// ce qui manque ici, puis on efface le lien.

const PREFIX = '#import=';

function importFromOldSite(): void {
  const h = location.hash;
  if (!h.startsWith(PREFIX)) return;
  try {
    const raw = decodeURIComponent(h.slice(PREFIX.length));
    const data = JSON.parse(raw) as { route?: unknown; items?: unknown };
    const items = data.items && typeof data.items === 'object' ? (data.items as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(items)) {
      if (!k.startsWith('buzzik.') || typeof v !== 'string') continue;
      if (k === 'buzzik.phoneUrl') continue; // l'ancienne adresse enverrait les téléphones au mauvais endroit
      if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    }
    const route = typeof data.route === 'string' && data.route.startsWith('#/') ? data.route : '#/';
    history.replaceState(null, '', location.pathname + location.search + route);
  } catch {
    history.replaceState(null, '', location.pathname + location.search + '#/');
  }
}

importFromOldSite();
