// Les versions « un téléphone par joueur » : réponses secrètes, révélées d'un coup sur le grand écran.
import { useEffect, useState } from 'react';
import { sfx } from '../../audio';
import { normalize } from '../../bank';
import { useLatest } from '../../components/common';
import { de, type Joueur } from '../core';
import { bilanJamais } from '../logic';
import { Attente, Barres, compter, ids, nomsDe, optionsJoueurs, premiers, useQuestion, useVote, type Rep, type Tel } from '../tel';
import { Actions, Carte, Texte, Tour, type JeuProps } from '../ui';

type R = Pick<JeuProps, 'r'>;

/** Personne ne répond (téléphones en veille) : l'écran garde toujours une sortie */
const Reveler = ({ reps, onClick, passer, sinon = 'Passer' }: { reps: Rep[]; onClick: () => void; passer: () => void; sinon?: string }) => <Actions><button className="btn btn-big btn-primary" disabled={!reps.length} onClick={onClick}>Révéler</button>{!reps.length && <button className="btn" onClick={passer}>{sinon}</button>}</Actions>;
const SansTel = ({ tel }: { tel: Tel }) => (tel.sans.length ? <p className="muted small center">Sans téléphone : {nomsDe(tel.sans)}.</p> : null);

export function JamaisTel({ x, n, suivant, joueurs, tel, r }: { x: string; n: number; suivant: () => void; joueurs: Joueur[]; tel: Tel } & R) {
  const q = useVote(`jamais:${n}`, { k: 'choix', titre: x, joueurs: ids(joueurs), pour: ids(tel.avec), options: [{ v: 'oui', label: "Je l'ai fait", emoji: '🙋' }, { v: 'non', label: 'Jamais', emoji: '😇' }] }, { suivant });
  const oui = q.reps.filter((y) => y.v === 'oui').length;
  return <>
    <Carte k={n} titre="Je n'ai jamais" emoji="🙈" teinte="#d6336c">{x}{q.revele && <div className="ap-reponse">{oui} sur {q.reps.length}</div>}</Carte>
    {!q.revele ? <><Attente attendus={tel.avec} reps={q.reps} tel={tel} quoi="Répondez sur vos téléphones. Personne ne saura qui a dit quoi." /><Reveler reps={q.reps} onClick={q.reveler} passer={suivant} /></>
      : <><p className="ap-regle fort"><Texte t={bilanJamais(oui, q.reps.length)} r={r} /></p><Actions><button className="btn btn-big btn-primary" onClick={suivant}>Suivante</button></Actions></>}
    <SansTel tel={tel} />
  </>;
}

export function QuiTel({ x, n, suivant, joueurs, tel, r }: { x: string; n: number; suivant: () => void; joueurs: Joueur[]; tel: Tel } & R) {
  const q = useVote(`qui:${n}`, { k: 'choix', titre: 'Qui de nous', sous: x, joueurs: ids(joueurs), pour: ids(tel.avec), options: optionsJoueurs(joueurs) }, { suivant });
  const nom = (id: string) => joueurs.find((j) => j.id === id)?.name ?? '?';
  const tete = q.revele && q.reps.length ? premiers(q.reps) : [];
  return <>
    <Carte k={n} titre="Qui de nous" emoji="👉" teinte="#4dabf7">{x}</Carte>
    {!q.revele ? <><Attente attendus={tel.avec} reps={q.reps} tel={tel} quoi="Votez en secret sur vos téléphones." /><Reveler reps={q.reps} onClick={q.reveler} passer={suivant} /></>
      : <><Barres total={q.reps.length} lignes={compter(q.reps).map((l) => ({ cle: l.v, nom: nom(l.v), n: l.n, fort: tete.includes(l.v) }))} />
        <p className="ap-regle fort"><b className="ap-nom">{tete.map(nom).join(', ')}</b> <Texte t={tete.length > 1 ? '[boivent 2] : égalité.' : '[boit 2].'} r={r} /></p>
        <Actions><button className="btn btn-big btn-primary" onClick={suivant}>Suivante</button></Actions></>}
    <SansTel tel={tel} />
  </>;
}

export function PreferesTel({ x, n, suivant, joueurs, tel, r }: { x: readonly string[]; n: number; suivant: () => void; joueurs: Joueur[]; tel: Tel } & R) {
  // les personnes sans téléphone touchent leur camp sur l'écran
  const [ecran, setEcran] = useState<number[]>([]);
  const q = useVote(`pref:${n}`, { k: 'choix', titre: 'Tu préfères', joueurs: ids(joueurs), pour: ids(tel.avec), options: [{ v: '0', label: x[0] }, { v: '1', label: x[1] }] }, { suivant, attendre: ecran.length < tel.sans.length });
  const camp = (k: number) => q.reps.filter((y) => y.v === String(k)).map((y) => joueurs.find((j) => j.id === y.pid)?.name).filter(Boolean);
  const nb = [0, 1].map((k) => camp(k).length + ecran.filter((y) => y === k).length);
  const mino = nb[0] === nb[1] ? -1 : nb[0] < nb[1] ? 0 : 1;
  return <>
    <div className="ap-choix" key={n}>
      {([0, 1] as const).map((k) => (
        <button key={k} className={`ap-choix-c c${k} ${q.revele && mino === k ? 'perd' : ''}`} disabled={q.revele || ecran.length >= tel.sans.length} onClick={() => { sfx.tick(); setEcran([...ecran, k]); }}>
          <span>{x[k]}</span>{q.revele && <><b>{nb[k]}</b><small>{camp(k).join(', ')}</small></>}
        </button>
      ))}
      <i className="ap-ou">ou</i>
    </div>
    {!q.revele ? <><Attente attendus={tel.avec} reps={q.reps} tel={tel} quoi={tel.sans.length ? `Votez sur vos téléphones. ${nomsDe(tel.sans)} : touchez l'écran (${ecran.length}/${tel.sans.length}).` : 'Votez en secret sur vos téléphones.'} /><Reveler reps={q.reps} onClick={q.reveler} passer={suivant} /></>
      : <><p className="ap-regle"><Texte r={r} t={mino === -1 ? 'Égalité parfaite : tout le monde [boit 1].' : nb[mino] === 0 ? 'Unanimité ! Personne ne boit, vous êtes faits pour vous entendre.' : "La minorité [boit 2] et s'explique."} /></p>
        <Actions><button className="btn btn-big btn-primary" onClick={suivant}>Suivante</button></Actions></>}
  </>;
}

/** Le jury du Tribunal vote en secret */
export function JuryTel({ cle, jury, joueurs, tel, onVerdict, accuse }: { cle: string; jury: Joueur[]; joueurs: Joueur[]; tel: Tel; accuse: string; onVerdict: (coupable: boolean) => void }) {
  const q = useQuestion(cle, { k: 'choix', titre: 'Ton verdict', sous: `Faut-il condamner ${accuse} ?`, joueurs: ids(joueurs), pour: ids(jury), options: [{ v: 'c', label: 'Coupable', ton: 'mauvais' }, { v: 'i', label: 'Innocent', ton: 'bon' }], suite: 'Rendre le verdict' }, () => trancher());
  const c = q.reps.filter((x) => x.v === 'c').length;
  const trancher = () => { if (q.reps.length) onVerdict(c * 2 > q.reps.length); };
  const fin = useLatest(trancher);
  useEffect(() => { if (!q.fini) return; const t = window.setTimeout(() => fin.current(), 700); return () => clearTimeout(t); }, [q.fini, fin]);
  return <><Attente attendus={jury} reps={q.reps} tel={tel} quoi="Le jury vote en secret sur son téléphone. Égalité : innocent." />
    <Actions><button className="btn btn-big btn-primary" disabled={!q.reps.length} onClick={trancher}>Rendre le verdict</button></Actions></>;
}

export function CurseurTel({ m, j, joueurs, tel, r, suite }: { m: { x: { t: string; bas: string; haut: string }; n: number }; j: Joueur; joueurs: Joueur[]; tel: Tel; suite: () => void } & R) {
  const votants = tel.avec.filter((y) => y.id !== j.id);
  const echelle = `1 : ${m.x.bas} · 10 : ${m.x.haut}`;
  const cle = `curseur:${j.id}:${m.x.t}`;
  const q = useVote(cle, {
    k: 'nombre', titre: m.x.t, sous: `${echelle}. Écoute l'exemple ${de(j.name)}, puis devine son nombre.`, joueurs: ids(joueurs), pour: ids(votants),
    prive: { [j.id]: { titre: 'Ton nombre secret', texte: String(m.n), sous: `Donne à voix haute un exemple qui vaut ${m.n} sur 10.`, cache: true } },
  }, { suivant: suite, apres: 'Au suivant', fin: { titre: `C'était ${m.n}` } });
  const l = q.reps.map((y) => ({ y, nom: joueurs.find((p) => p.id === y.pid)?.name ?? '?', e: Math.abs(Number(y.v) - m.n) })).sort((a, b) => a.e - b.e);
  return <>
    <Tour j={j}>, regarde ton nombre sur ton téléphone et donne un exemple.</Tour>
    <Carte k={cle} titre="Le Curseur" emoji="🎚️" teinte="#20c997">{m.x.t}<div className="ap-echelle"><span>1 : {m.x.bas}</span><span>10 : {m.x.haut}</span></div>{q.revele && <div className="ap-reponse">C'était {m.n}</div>}</Carte>
    {!q.revele ? <><Attente attendus={votants} reps={q.reps} tel={tel} quoi="Les autres devinent le nombre sur leur téléphone." /><Reveler reps={q.reps} onClick={q.reveler} passer={suite} /></>
      : <><ol className="ap-scores">{l.map(({ y, nom, e }) => <li key={y.pid}><span>{nom}</span><b>{y.v}</b><small><Texte r={r} t={e === 0 ? '[distribue 3]' : e === 1 ? 'à un près, rien' : e <= 3 ? '[boit 1]' : '[boit 2]'} /></small></li>)}</ol>
        {l.every((y) => y.e > 1) && <p className="ap-regle fort"><Texte r={r} t="Personne n'a compris l'exemple : {A} [boit 2]." noms={[j.name]} /></p>}
        <Actions><button className="btn btn-big btn-primary" onClick={suite}>Au suivant</button></Actions></>}
  </>;
}

export function JumeauxTel({ m, joueurs, tel, onJuge }: { m: { duo: Joueur[]; t: string; n: number }; joueurs: Joueur[]; tel: Tel; onJuge: (pareil: boolean) => void }) {
  const q = useQuestion(`jumeaux:${m.n}`, { k: 'texte', titre: m.t, sous: `Même réponse que ton jumeau, sans vous parler.`, joueurs: ids(joueurs), pour: ids(m.duo) });
  if (q.reps.length < 2) return <Attente attendus={m.duo} reps={q.reps} tel={tel} quoi="Chacun écrit sa réponse en secret sur son téléphone." />;
  const rep = (j: Joueur) => q.reps.find((y) => y.pid === j.id)?.v ?? '';
  const pareil = normalize(rep(m.duo[0])) === normalize(rep(m.duo[1]));
  return <>
    <div className="ap-duo">{m.duo.map((j) => <div key={j.id}><small>{j.emoji} {j.name}</small><b>{rep(j)}</b></div>)}</div>
    <Actions><button className={`btn btn-big btn-good ${pareil ? '' : 'pale'}`} onClick={() => onJuge(true)}>Pareil !</button><button className={`btn btn-big btn-bad ${pareil ? 'pale' : ''}`} onClick={() => onJuge(false)}>Différent</button></Actions>
  </>;
}

/** Tout le monde compte en même temps, chacun sur son téléphone */
export function ChronoTel({ cible, joueurs, tel, onFini }: { cible: number; joueurs: Joueur[]; tel: Tel; onFini: (l: { j: Joueur; s: number }[]) => void }) {
  const q = useQuestion(`chrono:${cible}`, { k: 'chrono', titre: `Arrête-toi à ${cible} secondes`, sous: 'Le chrono est caché : compte dans ta tête.', joueurs: ids(joueurs), pour: ids(tel.avec), suite: 'Voir les résultats' }, () => fin());
  const fin = () => { const l = q.reps.flatMap((y) => { const j = joueurs.find((p) => p.id === y.pid); return j ? [{ j, s: Number(y.v) }] : []; }); if (l.length >= 2) { sfx.found(); onFini(l); } };
  const f = useLatest(fin);
  useEffect(() => { if (!q.fini) return; const t = window.setTimeout(() => f.current(), 700); return () => clearTimeout(t); }, [q.fini, f]);
  return <><Attente attendus={tel.avec} reps={q.reps} tel={tel} quoi="Chacun lance et arrête son chrono caché sur son téléphone." />
    <Actions><button className="btn btn-big btn-primary" disabled={q.reps.length < 2} onClick={fin}>Voir les résultats</button></Actions></>;
}

/** Films mal racontés : le premier téléphone qui buzze répond à voix haute */
export function BuzzTel({ cle, joueurs, tel, onGagne, onPersonne }: { cle: string; joueurs: Joueur[]; tel: Tel; onGagne: (j: Joueur) => void; onPersonne: () => void }) {
  const [rates, setRates] = useState(0);
  const q = useQuestion(cle, { k: 'buzz', titre: 'Films mal racontés', sous: 'Buzze dès que tu as trouvé, puis dis le titre à voix haute.', joueurs: ids(joueurs), pour: ids(tel.avec) });
  const x = q.reps[rates];
  const j = x && joueurs.find((p) => p.id === x.pid);
  useEffect(() => { if (x) sfx.buzz(); }, [x]);
  if (!j) return <><p className="ap-regle">{rates ? 'Raté ! Les autres peuvent encore buzzer.' : 'Buzzez sur vos téléphones dès que vous avez trouvé.'}</p><Actions><button className="btn btn-big" onClick={onPersonne}>Voir la réponse</button></Actions></>;
  return <><Tour j={j}>, quel est ce film ?</Tour>
    <Actions><button className="btn btn-big btn-good" onClick={() => { sfx.good(); onGagne(j); }}>Trouvé !</button><button className="btn btn-big btn-bad" onClick={() => { sfx.bad(); setRates(rates + 1); }}>Raté</button></Actions></>;
}

/** L'Intrus : vote secret. Égalité = personne ne sort */
export function VoteIntrusTel({ cle, dedans, joueurs, prive, tel, onElimine, onEncore, onMain }: { onMain: () => void; cle: string; dedans: Joueur[]; joueurs: Joueur[]; prive: Record<string, { titre: string; texte: string; cache: boolean }>; tel: Tel; onElimine: (j: Joueur) => void; onEncore: () => void }) {
  const votants = dedans.filter((j) => tel.avec.includes(j));
  const q = useVote(cle, { k: 'choix', titre: "Qui est l'intrus ?", joueurs: ids(joueurs), pour: ids(votants), options: optionsJoueurs(dedans), prive });
  if (!q.revele) return <><Attente attendus={votants} reps={q.reps} tel={tel} quoi="Votez en secret : qui est l'intrus ?" /><Reveler reps={q.reps} onClick={q.reveler} passer={onMain} sinon="Voter à main levée" /></>;
  const tete = premiers(q.reps);
  const nom = (id: string) => dedans.find((j) => j.id === id)?.name ?? '?';
  const elu = tete.length === 1 ? dedans.find((j) => j.id === tete[0]) : undefined;
  return <><Barres total={q.reps.length} lignes={compter(q.reps).map((l) => ({ cle: l.v, nom: nom(l.v), n: l.n, fort: tete.includes(l.v) }))} />
    {elu ? <Actions><button className="btn btn-big btn-primary" onClick={() => onElimine(elu)}>Éliminer {elu.name}</button></Actions>
      : <><p className="ap-regle">Égalité : personne n'est éliminé.</p><Actions><button className="btn btn-big btn-primary" onClick={onEncore}>Encore un tour d'indices</button></Actions></>}</>;
}
