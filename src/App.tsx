import { lazy, Suspense, useEffect } from 'react';
import { BankGate } from './components/BankGate';
import { useHashRoute } from './components/common';
import { BankPage } from './pages/BankPage';
import { EditorPage } from './pages/Editor';
import { HostPage } from './pages/Host';
import { LibraryPage } from './pages/Library';
import { JoinPage, PlayerPage } from './pages/Player';
import { RemotePage } from './pages/Remote';
import { room } from './room';

// chargé seulement quand on ouvre ApéroBuzz
const AperoPage = lazy(() => import('./pages/Apero'));
const QuizzPage = lazy(() => import('./pages/Quizz'));
const PageJeu = lazy(() => import('./jeux/PageJeu'));
const PageIntegre = lazy(() => import('./integre/Page'));

// Adresses :
//   #/            -> rejoindre une partie (téléphones) : saisir le PIN
//   #/j/123456    -> rejoindre directement (lien du QR code) ; ?l=1 = mode test local
//   #/r/123456?k=…  -> télécommande de l'animateur sur téléphone (clé dans le QR code du grand écran)
//   #/host        -> mes blind tests + générateur (animateur)
//   #/banque      -> la banque d'extraits
//   #/edit/<id>   -> construire un blind test
//   #/run/<id>    -> lancer une partie (grand écran)
//   #/quizz       -> QuizzBuzz : choix des thèmes (la partie se joue ensuite dans #/run/<id>)
//   #/avant, #/bluff, #/draw, #/mime, #/geo, #/pop -> jeux à téléphones (src/jeux) ; ?l=1 = salle de test
//   #/apero[/jeu] -> ApéroBuzz, mini-jeux de soirée
//   #/integre/choix, /partie, /tel -> BlindBuzz dans un cadre d'Ouizz (src/integre)
const ANIMATEUR = ['host', 'banque', 'edit', 'run', 'apero', 'quizz', 'avant', 'bluff', 'draw', 'mime', 'geo', 'pop'];

export function App() {
  const { path, query } = useHashRoute();
  const [page, arg] = path;
  const local = query.get('l') === '1';
  // la salle de la soirée reste ouverte d'une page à l'autre : les téléphones suivent
  const anime = ANIMATEUR.includes(page);
  useEffect(() => { if (!anime) return; room.reprendre(); return () => room.pause(); }, [anime]);
  switch (page) {
    case 'host': return <BankGate><LibraryPage /></BankGate>;
    case 'banque': return <BankGate><BankPage /></BankGate>;
    case 'edit': return <BankGate><EditorPage key={arg} testId={arg} /></BankGate>;
    case 'run': return <BankGate><HostPage key={arg} testId={arg} /></BankGate>;
    case 'quizz': return <BankGate><Suspense fallback={null}><QuizzPage /></Suspense></BankGate>;
    case 'avant': case 'bluff': case 'draw': case 'mime': case 'geo': case 'pop':
      return <BankGate><Suspense fallback={null}><PageJeu key={page} jeu={page} local={local} /></Suspense></BankGate>;
    case 'apero': return <BankGate><Suspense fallback={null}><AperoPage jeu={arg} /></Suspense></BankGate>;
    case 'integre': return <Suspense fallback={null}><PageIntegre role={arg} /></Suspense>;
    case 'r': return <RemotePage key={arg} pin={arg} local={local} k={query.get('k') ?? ''} />;
    case 'j': return <PlayerPage key={arg} pin={arg} local={local} />;
    default: return <JoinPage />;
  }
}
