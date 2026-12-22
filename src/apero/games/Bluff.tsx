// Bluff et complicité : L'Intrus, Le Curseur, Les Jumeaux, Films mal racontés.
import { useState } from 'react';
import { sfx } from '../../audio';
import { de, nommer, type Joueur } from '../core';
import { debutIntrus, issueIntrus, type EtatIntrus } from '../logic';
import { piocher } from '../store';
import { ids, useQuestion, useTel } from '../tel';
import { BuzzTel, CurseurTel, JumeauxTel, VoteIntrusTel } from './Votes';
import { Actions, Carte, Decompte, Qui, Secret, Texte, useClavier, useTour, type JeuProps } from '../ui';

export function Intrus({ joueurs, r, c }: JeuProps) {
  const [nb, setNb] = useState(1);
  const [sansMot, setSansMot] = useState(false);
  const [e, setE] = useState<EtatIntrus | null>(null);
  const [vus, setVus] = useState(0);
  const [vote, setVote] = useState(false);
  const [sorti, setSorti] = useState<Joueur | null>(null);
  const [essai, setEssai] = useState(0);
  const [partie, setPartie] = useState(0);
  const tel = useTel(joueurs);
  const [parTel, setParTel] = useState<string[]>([]);
  // le mot de chacun arrive sur son téléphone et y reste jusqu'à la fin de la partie
  const prive = e ? Object.fromEntries(parTel.map((id) => [id, { titre: 'Ton mot secret', texte: e.mots[id] ?? "Tu es l'intrus !", cache: true, ...(e.mots[id] === null ? { sous: "Tu n'as pas de mot : écoute et improvise." } : {}) }])) : {};
  const fini = !!e && !!issueIntrus(e) && !sorti;
  // vote sur les téléphones seulement si toutes les personnes encore en jeu en ont un
  const [mainLevee, setMainLevee] = useState(false);
  const restants = e ? e.ordre.filter((id) => !e.sortis.includes(id)) : [];
  const voteTel = vote && !sorti && !fini && !mainLevee && restants.length >= 2 && restants.every((id) => tel.avec.some((j) => j.id === id));
  useQuestion(`intrus:${partie}`, e && !fini && parTel.length && !voteTel ? { k: 'info', titre: "L'Intrus", sous: "Lis ton mot, puis donne un indice d'un seul mot quand c'est ton tour.", joueurs: ids(joueurs), prive } : null);
  const jr = (id: string) => joueurs.find((j) => j.id === id)!;
  const lancer = () => { sfx.unlock(); setE(debutIntrus(joueurs, piocher('paires', c.PAIRES, (p) => p.join('/'))!, nb, sansMot)); setVus(0); setVote(false); setSorti(null); setPartie(Math.random()); setParTel(ids(tel.avec)); };
  if (!e) return (
    <div className="ap-depart">
      <p className="ap-intro">Tout le monde reçoit le même mot secret, sauf l'intrus. Chacun donne un indice, puis on vote.</p>
      <div className="col center">
        <div className="seg">
          <button className={`seg-btn ${!sansMot ? 'on' : ''}`} onClick={() => setSansMot(false)}>L'intrus a un mot proche</button>
          <button className={`seg-btn ${sansMot ? 'on' : ''}`} onClick={() => setSansMot(true)}>L'intrus n'a rien</button>
        </div>
        <p className="muted small">{sansMot ? "L'intrus sait qu'il est l'intrus et doit improviser." : "Personne ne sait qui est l'intrus, même pas lui !"}</p>
        {joueurs.length >= 6 && <div className="seg">{[1, 2].map((n) => <button key={n} className={`seg-btn ${nb === n ? 'on' : ''}`} onClick={() => setNb(n)}>{n} intrus</button>)}</div>}
      </div>
      <Actions><button className="btn btn-big btn-primary" onClick={lancer}>Distribuer les mots</button></Actions>
    </div>
  );
  // sans téléphone : l'écran passe de main en main
  const aLire = joueurs.filter((j) => !parTel.includes(j.id));
  if (vus < aLire.length) {
    const j = aLire[vus], mot = e.mots[j.id];
    return <Secret key={j.id} j={j} quoi="Voir mon mot" onVu={() => setVus(vus + 1)}>{mot ?? <>Tu es l'intrus !<small>Tu n'as pas de mot : écoute et improvise.</small></>}</Secret>;
  }
  const dedans = e.ordre.filter((id) => !e.sortis.includes(id)).map(jr);
  const issue = issueIntrus(e);
  if (issue && !sorti) return <>
    <Carte k="fin" titre={issue === 'groupe' ? 'Intrus démasqué' : "L'intrus a gagné"} emoji={issue === 'groupe' ? '🕵️' : '🎭'} teinte={issue === 'groupe' ? '#12b886' : '#e03131'}>
      {e.intrus.map((id) => jr(id).name).join(' et ')}<div className="ap-mots"><span>Le groupe : <b>{e.commun}</b></span>{!e.intrus.some((id) => e.mots[id] === null) && <span>L'intrus : <b>{e.autre}</b></span>}</div>
    </Carte>
    <p className="ap-regle fort"><Texte t={issue === 'groupe' ? (e.intrus.length > 1 ? 'Les intrus [boivent 3].' : "L'intrus [boit 3].") : 'Tous les autres [boivent 2].'} r={r} /></p>
    <Actions><button className="btn btn-big btn-primary" onClick={lancer}>Rejouer</button><button className="btn" onClick={() => setE(null)}>Réglages</button></Actions>
  </>;
  if (sorti) return <>
    <Carte k={sorti.id} titre="Le groupe a tranché" emoji="🗳️" teinte={e.intrus.includes(sorti.id) ? '#12b886' : '#e03131'}><Texte t={e.intrus.includes(sorti.id) ? "{A} était bien l'intrus !" : "{A} n'était pas l'intrus…"} noms={[sorti.name]} r={r} /></Carte>
    <Actions><button className="btn btn-big btn-primary" onClick={() => { setSorti(null); setVote(false); }}>Continuer</button></Actions>
  </>;
  return <>
    <Carte k={`t${e.sortis.length}`} titre={`Tour ${e.sortis.length + 1}`} emoji="🎭" teinte="#7c4dff">Un seul mot d'indice chacun, dans cet ordre.{parTel.length > 0 && <div className="ap-mots"><span>📱 Votre mot secret est sur votre téléphone.</span></div>}</Carte>
    {!vote ? <>
      <ol className="ap-ordre">{dedans.map((j) => <li key={j.id}>{j.emoji} {j.name}</li>)}</ol>
      <Actions><button className="btn btn-big btn-primary" onClick={() => { setMainLevee(false); setVote(true); }}>Passer au vote</button></Actions>
    </> : voteTel ? <VoteIntrusTel cle={`vote:${partie}:${e.sortis.length}:${essai}`} dedans={dedans} joueurs={joueurs} prive={prive} tel={tel}
      onMain={() => setMainLevee(true)} onElimine={(j) => { (e.intrus.includes(j.id) ? sfx.good : sfx.bad)(); setE({ ...e, sortis: [...e.sortis, j.id] }); setSorti(j); }} onEncore={() => { setEssai(essai + 1); setVote(false); }} /> : <>
      <Actions><Decompte mot="Pointez !" /></Actions>
      <Qui joueurs={dedans} titre="Qui est éliminé ?" onPick={(j) => { (e.intrus.includes(j.id) ? sfx.good : sfx.bad)(); setE({ ...e, sortis: [...e.sortis, j.id] }); setSorti(j); }}
        extra={<button className="btn" onClick={() => setVote(false)}>Encore un tour d'indices</button>} />
    </>}
  </>;
}

export function Curseur({ joueurs, r, c }: JeuProps) {
  const tour = useTour(joueurs);
  const nouveau = () => ({ x: piocher('curseur', c.CURSEUR.filter((y) => r.moods.includes(y.m)), (y) => y.t)!, n: 1 + Math.floor(Math.random() * 10) });
  const [m, setM] = useState(nouveau);
  const [phase, setPhase] = useState<'secret' | 'devine' | 'fin'>('secret');
  const [choix, setChoix] = useState(0);
  const ecart = Math.abs(choix - m.n);
  const suite = () => { setM(nouveau()); setPhase('secret'); setChoix(0); tour.suivant(); };
  const echelle = <div className="ap-echelle"><span>1 : {m.x.bas}</span><span>10 : {m.x.haut}</span></div>;
  const tel = useTel(joueurs);
  if (tel.avec.length >= 3 && tel.avec.some((j) => j.id === tour.j.id)) return <CurseurTel key={tour.j.id + m.x.t} m={m} j={tour.j} joueurs={joueurs} tel={tel} r={r} suite={suite} />;
  if (phase === 'secret') return <Secret key={tour.j.id + m.x.t} j={tour.j} quoi="Voir mon nombre" onVu={() => setPhase('devine')}>
    <span className="ap-geant">{m.n}</span><small>{m.x.t}. Trouve un exemple qui vaut {m.n} sur 10 et dis-le à voix haute.</small>{echelle}</Secret>;
  return <>
    <Carte k={m.x.t} titre={`L'exemple ${de(tour.j.name)}`} emoji="🎚️" teinte="#20c997">{m.x.t}{echelle}</Carte>
    <div className="ap-dix">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
      <button key={n} className={`${choix === n ? 'on' : ''} ${phase === 'fin' && n === m.n ? 'bon' : ''}`} disabled={phase === 'fin'} onClick={() => setChoix(n)}>{n}</button>))}</div>
    {phase === 'devine' ? <><p className="ap-regle">Le groupe se met d'accord sur un nombre.</p><Actions><button className="btn btn-big btn-primary" disabled={!choix} onClick={() => { (ecart <= 1 ? sfx.good : sfx.bad)(); setPhase('fin'); }}>Révéler</button></Actions></>
      : <><p className="ap-regle fort"><Texte noms={[tour.j.name]} r={r} t={ecart === 0 ? 'En plein dans le mille : {A} [distribue 4] !' : ecart === 1 ? 'À un près : personne ne boit.' : ecart <= 3 ? 'Pas tout à fait : tout le monde [boit 1].' : 'Très loin : {A} [boit 2], les autres aussi.'} /></p>
        <Actions><button className="btn btn-big btn-primary" onClick={suite}>Au suivant</button></Actions></>}
  </>;
}

export function Jumeaux({ joueurs, r, c }: JeuProps) {
  const [compte] = useState(() => new Map<string, number>());
  const nouveau = () => ({ duo: nommer(joueurs, 2, compte), t: piocher('jumeaux', c.JUMEAUX, (x) => x)!, n: Math.random() });
  const [m, setM] = useState(nouveau);
  const [phase, setPhase] = useState<'pret' | 'juge' | 'oui' | 'non'>('pret');
  const noms = m.duo.map((j) => j.name);
  const tel = useTel(joueurs);
  const duoTel = m.duo.every((j) => tel.avec.some((x) => x.id === j.id) && tel.on(j.id));
  const [mode, setMode] = useState<{ n: number; tel: boolean }>({ n: m.n, tel: duoTel });
  if (mode.n !== m.n) setMode({ n: m.n, tel: duoTel });
  const juger = (pareil: boolean) => { (pareil ? sfx.good : sfx.bad)(); setPhase(pareil ? 'oui' : 'non'); };
  return <>
    <div className="ap-tour"><b className="ap-nom">{noms[0]}</b> et <b className="ap-nom">{noms[1]}</b>, une réponse, la même, en même temps.</div>
    <Carte k={m.n} titre="Les jumeaux" emoji="👯" teinte="#e64980">{m.t}</Carte>
    {phase === 'pret' && mode.tel && <><JumeauxTel m={m} joueurs={joueurs} tel={tel} onJuge={juger} /><Actions><button className="btn btn-sm btn-ghost" onClick={() => setMode({ n: m.n, tel: false })}>Plutôt à voix haute</button></Actions></>}
    {(phase === 'pret' || phase === 'juge') && !mode.tel && <Actions><Decompte key={m.n} mot="Dites-le !" onFin={() => setPhase('juge')} />
      {phase === 'juge' && <><button className="btn btn-big btn-good" onClick={() => { sfx.good(); setPhase('oui'); }}>Pareil !</button><button className="btn btn-big btn-bad" onClick={() => { sfx.bad(); setPhase('non'); }}>Différent</button></>}</Actions>}
    {(phase === 'oui' || phase === 'non') && <><p className="ap-regle fort"><Texte noms={noms} r={r} t={phase === 'oui' ? 'Télépathie ! {A} et {B} [distribuent 2] chacun.' : '{A} et {B} [boivent 1].'} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={() => { setM(nouveau()); setPhase('pret'); }}>Duo suivant</button></Actions></>}
  </>;
}

export function Films({ joueurs, r, c }: JeuProps) {
  const tirer = () => piocher('films', c.FILMS, (x) => x.t)!;
  const [f, setF] = useState(tirer);
  const [vu, setVu] = useState(false);
  const [gagnant, setGagnant] = useState<Joueur | 'personne' | null>(null);
  const tel = useTel(joueurs);
  const suite = () => { setF(tirer()); setVu(false); setGagnant(null); };
  useClavier(() => { if (!vu) setVu(true); else if (gagnant) suite(); });
  return <>
    <Carte k={f.t} titre="Quel est ce film ?" emoji="🎬" teinte="#3b5bdb">{f.t}{vu && <div className="ap-reponse">{f.r}</div>}</Carte>
    {!vu && tel.tel && <BuzzTel key={f.t} cle={`film:${f.t}`} joueurs={joueurs} tel={tel} onGagne={(j) => { setGagnant(j); setVu(true); }} onPersonne={() => { sfx.found(); setVu(true); }} />}
    {!vu && !tel.tel && <><p className="ap-regle">Le premier qui trouve le crie.</p><Actions><button className="btn btn-big btn-primary" onClick={() => { sfx.found(); setVu(true); }}>Voir la réponse</button></Actions></>}
    {vu && !gagnant && <Qui joueurs={joueurs} titre="Qui a trouvé ?" onPick={setGagnant} extra={<button className="btn" onClick={() => setGagnant('personne')}>Personne</button>} />}
    {vu && gagnant && <><p className="ap-regle fort"><Texte r={r} noms={gagnant === 'personne' ? [] : [gagnant.name]} t={gagnant === 'personne' ? 'Personne ? Tout le monde [boit 1].' : '{A} [distribue 2].'} /></p>
      <Actions><button className="btn btn-big btn-primary" onClick={suite}>Film suivant</button></Actions></>}
  </>;
}
