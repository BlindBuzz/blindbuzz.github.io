// Le site se met à jour tout seul. Le navigateur garde la page jusqu'à 10 minutes, et un onglet resté ouvert ne change jamais :
// sans ceci, une nouveauté publiée reste invisible (Gabin ne trouvait pas le blind test 2026, 25/12/2026).

/** Nom du programme principal cité dans une page du site (« index-B3u2p50H.js ») */
export const programme = (page: string) => /assets\/(index-[\w-]+\.js)/.exec(page)?.[1] ?? '';
/** Version en train de tourner : « dev » pendant le développement */
export const VERSION = programme(typeof document === 'undefined' ? '' : [...document.scripts].map((s) => s.src).join(' ')) || 'dev';

/** Écrans où recharger ne fait rien perdre : à l'ouverture, tout sauf une partie ou un téléphone ; ensuite, l'accueil seulement */
export const rechargeable = (hash: string, ouverture: boolean) =>
  ouverture ? !/^#\/(j|r|run|integre\/(partie|tel))(\/|$|\?)/.test(hash) : /^#\/host\/?$/.test(hash);

const ESSAI = 'buzzik.maj';
let vu = 0;
async function verifier(ouverture: boolean) {
  if (VERSION === 'dev' || !rechargeable(location.hash, ouverture) || Date.now() - vu < 60_000) return;
  vu = Date.now();
  try {
    const r = await fetch(location.pathname, { cache: 'no-store' });
    const neuf = r.ok ? programme(await r.text()) : '';
    // une seule tentative par version : jamais de rechargements en boucle
    if (!neuf || neuf === VERSION || sessionStorage.getItem(ESSAI) === neuf || !rechargeable(location.hash, ouverture)) return;
    sessionStorage.setItem(ESSAI, neuf);
    location.reload();
  } catch { /* pas de réseau : on garde la page actuelle */ }
}

export function surveillerVersion() {
  void verifier(true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void verifier(false); });
}
