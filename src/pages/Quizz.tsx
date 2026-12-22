import { useBank } from '../bank';
import { sfx } from '../audio';
import { AppSwitch } from '../components/AppSwitch';
import { go } from '../components/common';
import { QuizzThemes } from '../components/QuizzThemes';
import { SalleBar } from '../components/Salle';
import { pickTracks } from '../generate';
import { filtresQuizz, lireReglagesQuizz, nomPartie, quizzDe, type ChoixQuizz } from '../quizz';
import { newTest, setTempShared } from '../storage';

/** QuizzBuzz : #/quizz. On choisit ses thèmes, puis la partie se joue comme un BlindBuzz (#/run/<id>), au buzzer. */
export default function QuizzPage() {
  const { bank } = useBank();
  const quizz = quizzDe(bank);
  const jouer = (c: ChoixQuizz) => {
    if (!quizz) return;
    sfx.unlock();
    const filters = filtresQuizz(c.themes, c.niveaux);
    const base = { name: nomPartie(quizz, c.themes), settings: lireReglagesQuizz() };
    const t = c.nombre
      ? newTest({ ...base, trackIds: pickTracks(quizz.tracks, filters, c.nombre).tracks.map((x) => x.id), gen: { filters, count: c.nombre } })
      : newTest({ ...base, infinite: filters });
    if (c.nombre && !t.trackIds.length) return;
    setTempShared(t);
    go(`/run/${t.id}`);
  };
  return (
    <div className="app lib">
      <div className="toolbar"><a className="logo" href="#/quizz">Quizz<b>Buzz</b></a><AppSwitch page="quizz" /><span className="spacer" /><SalleBar /></div>
      <div className="page col">
        <div className="card glass qz-intro">
          <h1>🧠 Quizz<b>Buzz</b></h1>
          <p>La question s'affiche, <b>le premier qui buzze</b> répond à voix haute. Facile : 1 point, moyen : 2, difficile : 3. Mauvaise réponse : bloqué, les autres peuvent tenter.</p>
        </div>
        {quizz ? <QuizzThemes quizz={quizz} bouton="▶ Jouer" onJouer={jouer} /> : <p className="muted center">{bank ? 'Les questions ne sont pas encore arrivées. Recharge la page.' : 'Chargement des questions…'}</p>}
      </div>
    </div>
  );
}
