// La conversation entre ce cadre et la page d'Ouizz qui l'affiche.
import { useEffect, useRef, useState } from 'react';
import { origineAcceptee, type DepuisOuizz, type Role, type VersOuizz } from './protocole';

/** le site qui nous a parlé en premier, une fois vérifié : on ne répond qu'à lui */
let origine = '';
export const envoyer = (m: VersOuizz) => { if (origine) window.parent.postMessage({ app: 'blindbuzz', ...m }, origine); };

type Init = Extract<DepuisOuizz, { t: 'init' }>;
/** Se signale à Ouizz jusqu'à recevoir de quoi démarrer, puis écoute la suite. `seul` = page ouverte hors d'Ouizz. */
export function usePont<R extends Role>(role: R, surMessage?: (m: Exclude<DepuisOuizz, Init>) => void) {
  const [init, setInit] = useState<Extract<Init, { role: R }> | null>(null);
  const suite = useRef(surMessage);
  suite.current = surMessage;
  const seul = window.parent === window;
  useEffect(() => {
    if (seul) return;
    let recu = false;
    const on = (e: MessageEvent) => {
      if (e.source !== window.parent || !origineAcceptee(e.origin, import.meta.env.DEV) || (origine && origine !== e.origin)) return;
      const m = e.data as ({ app?: string } & DepuisOuizz) | null;
      if (m?.app !== 'ouizz') return;
      origine = e.origin;
      if (m.t !== 'init') { suite.current?.(m); return; }
      if (m.role !== role || recu) return;
      recu = true;
      setInit(m as Extract<Init, { role: R }>);
    };
    window.addEventListener('message', on);
    // rien de privé là-dedans : n'importe quelle page peut le recevoir, mais seul Ouizz obtient une réponse à sa réponse
    const dire = () => { if (!recu) window.parent.postMessage({ app: 'blindbuzz', t: 'pret', role } satisfies { app: string } & VersOuizz, '*'); };
    dire();
    const t = window.setInterval(dire, 600);
    return () => { window.removeEventListener('message', on); clearInterval(t); };
  }, [role, seul]);
  return { init, seul };
}
