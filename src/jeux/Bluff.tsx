// BluffBuzz : une question improbable, chacun invente une fausse réponse, puis on cherche la vraie.
import { typo } from '../apero/core';
import { piocher } from '../apero/store';
import { Attente, ids, useQuestion, useTel } from '../apero/tel';
import { sfx } from '../audio';
import type { LigneBluff } from './contenu';
import { Chrono, finChacun, Manche, nomDe, pts, Rangs, Segments, Suite, useEtat, useQuand, type JeuDef, type PartieProps } from './commun';
import { ajouter, ordreRevelation, pointsBluff, preparerVote, TAILLE_BLUFF, type ReponseBluff, type Scores } from './logic';

interface O { manches: number; temps: number }
interface S {
  m: number; qs: LigneBluff[]; scores: Scores; phase: 'ecrit' | 'vote' | 'revele'; fin: number;
  reponses: ReponseBluff[]; trouve: string[]; votes: Record<string, number>; etape: number; gains: Scores;
}
const VOTE = 40;

export function Trou({ q, r }: { q: string; r?: string }) {
  const [a, b] = typo(q).split('…');
  return <>{a}{r ? <b className="jx-trou plein">{r}</b> : <span className="jx-trou" />}{b}</>;
}

function Partie({ n, joueurs, o, c, fin }: PartieProps<O>) {
  const [s, maj] = useEtat<S>(n, () => {
    const qs: LigneBluff[] = [];
    // les questions déjà vues les autres soirs reviennent en dernier, jamais deux fois dans la partie
    for (let i = 0; i < Math.min(o.manches, c.bluff.length); i++) { const x = piocher('jeux.bluff', c.bluff.filter((y) => !qs.includes(y)), (y) => y[1]); if (x) qs.push(x); }
    return { m: 0, qs, scores: {}, phase: 'ecrit', fin: Date.now() + o.temps * 1000, reponses: [], trouve: [], votes: {}, etape: 0, gains: {} };
  });
  const tel = useTel(joueurs);
  const L = s.qs[s.m], derniere = s.m === s.qs.length - 1, fois = derniere && s.qs.length > 1 ? 2 : 1;
  const ordre = s.phase === 'revele' ? ordreRevelation(s.reponses, s.votes) : [];
  const fini = s.phase === 'revele' && s.etape >= ordre.length - 1;
  const votants = joueurs.filter((j) => !s.trouve.includes(j.id));

  const suite = () => {
    if (s.phase !== 'revele') return;
    if (!fini) { avancer(); return; }
    if (derniere) { fin(finChacun(joueurs, s.scores)); return; }
    maj((e) => (e.phase === 'revele' ? { ...e, m: e.m + 1, phase: 'ecrit', fin: Date.now() + o.temps * 1000, reponses: [], trouve: [], votes: {}, etape: 0, gains: {} } : e));
  };
  const avancer = () => maj((e) => {
    if (e.phase !== 'revele' || e.etape >= ordre.length - 1) return e;
    const etape = e.etape + 1, bout = etape === ordre.length - 1;
    if (bout) sfx.good(); else sfx.bad();
    return { ...e, etape, scores: bout ? ajouter(e.scores, e.gains) : e.scores };
  });
  const bilan = (id: string) => {
    const pieges = Object.entries(s.votes).filter(([v, i]) => v !== id && s.reponses[i]?.auteurs.includes(id)).map(([v]) => nomDe(joueurs, v));
    const juste = s.trouve.includes(id) || s.reponses[s.votes[id]]?.vraie;
    return { titre: juste ? '✅ Tu as la vraie réponse' : 'Cette manche', texte: `+${s.gains[id] ?? 0}`, sous: pieges.length ? `Tu as piégé ${pieges.join(', ')}.` : juste ? undefined : 'La prochaine sera la bonne.' };
  };
  const J = ids(joueurs);
  const q = useQuestion(`${n}:${s.m}:${s.phase}`,
    s.phase === 'ecrit' ? { k: 'texte', max: TAILLE_BLUFF, titre: typo(L[1]), sous: 'Invente une réponse fausse mais crédible.', joueurs: J, pour: J }
      : s.phase === 'vote' ? {
        k: 'choix', titre: 'Quelle est la vraie réponse ?', joueurs: J, pour: ids(votants),
        prive: Object.fromEntries(joueurs.map((j) => {
          if (s.trouve.includes(j.id)) return [j.id, { titre: 'Bien joué', texte: 'Tu as écrit la vraie réponse !', sous: `+${2 * fois} points. Tu ne votes pas : garde le secret.` }];
          const mien = s.reponses.find((r) => r.auteurs.includes(j.id));
          return [j.id, { titre: mien && 'Ton bluff', texte: mien?.t ?? '', options: s.reponses.flatMap((r, i) => (r === mien ? [] : [{ v: String(i), label: r.t }])) }];
        })),
      }
        : { k: 'info', titre: fini ? L[2] : 'Regarde le grand écran', joueurs: J, prive: fini ? Object.fromEntries(joueurs.map((j) => [j.id, bilan(j.id)])) : undefined, suite: fini ? (derniere ? 'Voir le podium' : 'Question suivante') : 'Révéler la suite' }, suite);

  const versVote = () => maj((e) => {
    if (e.phase !== 'ecrit') return e;
    sfx.found();
    const v = preparerVote(L, Object.fromEntries(q.reps.map((r) => [r.pid, r.v])));
    return { ...e, ...v, phase: 'vote', fin: Date.now() + VOTE * 1000 };
  });
  const versRevele = () => maj((e) => {
    if (e.phase !== 'vote') return e;
    const votes = Object.fromEntries(q.reps.map((r) => [r.pid, Number(r.v)]));
    const gains = pointsBluff(e.reponses, votes, e.trouve, fois), seul = ordreRevelation(e.reponses, votes).length === 1;
    if (seul) sfx.good(); else sfx.bad();
    return { ...e, phase: 'revele', votes, gains, etape: 0, scores: seul ? ajouter(e.scores, gains) : e.scores };
  });
  useQuand(s.phase === 'ecrit' && q.fini, versVote);
  // tout le monde a écrit la vraie réponse : plus personne pour voter
  useQuand(s.phase === 'vote' && (q.fini || !votants.length), versRevele);

  const vu = s.phase === 'revele' ? ordre[Math.min(s.etape, ordre.length - 1)] : -1;
  return <>
    <Manche k={s.m + 1} sur={s.qs.length}>{fois > 1 && <b className="jx-double"> · points doublés</b>}</Manche>
    <div className="jx-bluff-q"><span>{L[0]}</span><Trou q={L[1]} r={fini ? L[2] : undefined} /></div>
    {s.phase === 'ecrit' && <>
      <div className="jx-bas"><Chrono fin={s.fin} total={o.temps} onFin={versVote} /><Attente attendus={joueurs} reps={q.reps} tel={tel} quoi="Inventez une fausse réponse crédible sur vos téléphones." /></div>
      <div className="ap-actions"><button className="btn" onClick={() => maj((e) => (e.phase === 'ecrit' ? { ...e, fin: e.fin + 30_000 } : e))}>+ 30 s</button><button className="btn" onClick={versVote}>Passer au vote</button></div>
    </>}
    {s.phase !== 'ecrit' && <div className={`jx-reponses ${s.reponses.length > 6 ? 'serre' : ''}`}>{s.reponses.map((r, i) => {
      const montre = s.phase === 'revele' && ordre.indexOf(i) >= 0 && ordre.indexOf(i) <= s.etape;
      const qui = Object.entries(s.votes).filter(([, v]) => v === i).map(([id]) => joueurs.find((j) => j.id === id)).filter((j) => !!j);
      return (
        <div key={i} className={`jx-reponse ${montre ? (r.vraie ? 'bon' : 'faux') : ''} ${vu === i ? 'vu' : ''}`}>
          <b>{r.t}</b>
          {montre && <>
            <small>{r.vraie ? '✅ La vraie réponse' : r.auteurs.length ? `🎭 Bluff de ${r.auteurs.map((id) => nomDe(joueurs, id)).join(' et ')}` : '🤖 Inventé par le jeu'}</small>
            {qui.length > 0 && <span>{qui.map((j) => `${j.emoji} ${j.name}`).join(', ')}</span>}
          </>}
        </div>
      );
    })}</div>}
    {s.phase === 'vote' && <div className="jx-bas"><Chrono fin={s.fin} total={VOTE} onFin={versRevele} taille={90} /><Attente attendus={votants} reps={q.reps} tel={tel} quoi="Quelle est la vraie réponse ? Votez." /></div>}
    {s.phase === 'revele' && fini && s.trouve.length > 0 && <p className="jx-verdict-texte">✍️ {s.trouve.map((id) => nomDe(joueurs, id)).join(', ')} : la vraie réponse écrite du premier coup, +{pts(2 * fois)}</p>}
    {s.phase === 'revele' && (fini
      ? <><Rangs joueurs={joueurs} scores={s.scores} gains={s.gains} /><Suite key={`f${s.m}`} onClick={suite}>{derniere ? '🏆 Voir le podium' : 'Question suivante'}</Suite></>
      : <Suite key={s.etape} auto={5} onClick={suite}>Révéler la suite</Suite>)}
  </>;
}

export const BLUFF: JeuDef<O> = {
  id: 'bluff', nom: 'BluffBuzz', logo: ['Bluff', 'Buzz'], emoji: '🎭', min: 2, rejoint: true,
  accroche: 'Une histoire vraie et improbable, avec un trou. Invente une fausse réponse, piège les autres, et trouve la vraie.',
  regles: ['Chacun écrit une fausse réponse sur son téléphone.', 'Toutes les réponses s\'affichent, mélangées à la vraie. Chacun vote.', 'Trouver la vraie réponse : 2 points. Chaque personne piégée par ton bluff : 1 point.', 'Si tu écris la vraie réponse sans le savoir, tu gagnes 2 points tout de suite.', 'La dernière question compte double. C\'est encore mieux à 4 ou plus.'],
  defaut: { manches: 8, temps: 75 },
  Options: ({ o, set }) => <>
    <Segments titre="Questions" choix={[[5, '5'], [8, '8'], [12, '12']]} v={o.manches} set={(manches) => set({ ...o, manches })} />
    <Segments titre="Temps pour écrire" choix={[[45, '45 s'], [75, '1 min 15'], [120, '2 min']]} v={o.temps} set={(temps) => set({ ...o, temps })} />
  </>,
  Partie,
};
