import { BankGate } from './components/BankGate';
import { useHashRoute } from './components/common';
import { BankPage } from './pages/BankPage';
import { EditorPage } from './pages/Editor';
import { HostPage } from './pages/Host';
import { LibraryPage } from './pages/Library';
import { JoinPage, PlayerPage } from './pages/Player';
import { RemotePage } from './pages/Remote';

// Adresses :
//   #/            -> rejoindre une partie (téléphones) : saisir le PIN
//   #/j/123456    -> rejoindre directement (lien du QR code) ; ?l=1 = mode test local
//   #/r/123456?k=…  -> télécommande de l'animateur sur téléphone (clé dans le QR code du grand écran)
//   #/host        -> mes blind tests + générateur (animateur)
//   #/banque      -> la banque d'extraits
//   #/edit/<id>   -> construire un blind test
//   #/run/<id>    -> lancer une partie (grand écran)
export function App() {
  const { path, query } = useHashRoute();
  const [page, arg] = path;
  const local = query.get('l') === '1';
  switch (page) {
    case 'host': return <BankGate><LibraryPage /></BankGate>;
    case 'banque': return <BankGate><BankPage /></BankGate>;
    case 'edit': return <BankGate><EditorPage key={arg} testId={arg} /></BankGate>;
    case 'run': return <BankGate><HostPage key={arg} testId={arg} /></BankGate>;
    case 'r': return <RemotePage key={arg} pin={arg} local={local} k={query.get('k') ?? ''} />;
    case 'j': return <PlayerPage key={arg} pin={arg} local={local} />;
    default: return <JoinPage />;
  }
}
