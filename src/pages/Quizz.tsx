import { useState } from 'react';
import { useBank } from '../bank';
import { sfx } from '../audio';
import { AppSwitch } from '../components/AppSwitch';
import { go } from '../components/common';
import { ChoixEpreuves } from '../components/Epreuves';
import { QuizzThemes } from '../components/QuizzThemes';
import { SalleBar } from '../components/Salle';
import { pickTracks } from '../generate';
import { filtresQuizz, garderReglagesQuizz, lireChoix, lireReglagesQuizz, nomPartie, quizzDe, type ChoixQuizz } from '../quizz';
import { newTest, setTempShared } from '../storage';

/** QuizzBuzz : #/quizz. On choisit ses thèmes, puis la partie se joue comme un BlindBuzz (#/run/<id>), au buzzer. */
export default function QuizzPage() {
  const { bank } = useBank();
  const quizz = quizzDe(bank);
  const [reglages, setReglages] = useState(lireReglagesQuizz);
  const [nombre, setNombre] = useState(() => lireChoix().nombre);
  const jouer = (c: ChoixQuizz) => {
    if (!quizz) return;
    sfx.unlock();
    const filters = filtresQuizz(c.themes, c.niveaux);
    const base = { name: nomPartie(quizz, c.themes), settings: reglages };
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
          <p>Culture générale et pop culture, avec les téléphones comme buzzers. {quizz ? `${quizz.tracks.length.toLocaleString('fr-FR')} questions, ${quizz.suites.length} thèmes surprises et ${quizz.longues.length} face à face.` : ''}</p>
        </div>
        {quizz && <ChoixEpreuves reglages={reglages} sansFin={!nombre} onChange={(epreuves) => { const r = { ...reglages, epreuves }; setReglages(r); garderReglagesQuizz(r); }} />}
        {quizz ? <QuizzThemes quizz={quizz} bouton="▶ Jouer" onJouer={jouer} onNombre={setNombre} /> : <p className="muted center">{bank ? 'Les questions ne sont pas encore arrivées. Recharge la page.' : 'Chargement des questions…'}</p>}
      </div>
    </div>
  );
}
