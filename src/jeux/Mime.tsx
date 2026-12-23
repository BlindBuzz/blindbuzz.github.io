// MimeBuzz : en équipes, les mêmes cartes en trois manches. On parle, puis un seul mot, puis on mime.
import { useEffect, useState } from 'react';
import { piocher } from '../apero/store';
import { ids, useQuestion } from '../apero/tel';
import { sfx } from '../audio';
import { useLatest } from '../components/common';
import { TEAMS } from '../game/rules';
import type { LigneMot } from './contenu';
import { Chrono, pts, Segments, Suite, useEtat, type JeuDef, type PartieProps } from './commun';
import { equipesDe, MANCHES_MIME, melanger, nbCartes } from './logic';

interface O { equipes: number; temps: number; niveau: 1 | 2 }
interface S {
  phase: 'equipes' | 'pret' | 'joue' | 'bilan';
  equipes: string[][]; deck: LigneMot[];
  manche: number; /** cartes encore à trouver dans cette manche (la première est en main) */ pile: number[];
  /** numéro du tour, équipe qui joue, et combien de fois chaque équipe a déjà joué (pour changer d'acteur) */
  tour: number; e: number; passages: number[];
  /** numéro de la carte montrée : chaque carte est une nouvelle question pour le téléphone */
  k: number; fin: number; trouvees: number[]; scores: number[][];
}

function Partie({ n, joueurs, o, c, fin }: PartieProps<O>) {
  const nb = Math.min(o.equipes, Math.floor(joueurs.length / 2));
  const [s, maj] = useEtat<S>(n, () => {
    const deck: LigneMot[] = [], pool = c.mime.filter((x) => x[2] <= o.niveau);
    for (let i = 0; i < nbCartes(joueurs.length); i++) { const x = piocher('jeux.mime', pool.filter((y) => !deck.includes(y)), (y) => y[0]); if (x) deck.push(x); }
    return { phase: 'equipes', equipes: equipesDe(ids(joueurs), nb), deck, manche: 0, pile: melanger(deck.map((_, i) => i)), tour: 0, e: 0, passages: Array(nb).fill(0), k: 0, fin: 0, trouvees: [], scores: [0, 1, 2].map(() => Array(nb).fill(0)) };
  });
  const [refus, setRefus] = useState<number[]>([]);
  const J = ids(joueurs), qui = (id: string) => joueurs.find((j) => j.id === id);
  const eq = s.equipes[s.e], acteur = qui(eq[s.passages[s.e] % eq.length]) ?? joueurs[0];
  const M = MANCHES_MIME[s.manche], T = TEAMS[s.e], carte = s.deck[s.pile[0]];
  const totaux = s.equipes.map((_, i) => s.scores.reduce((a, l) => a + l[i], 0));

  const partir = () => maj((e) => (e.phase === 'pret' ? { ...e, phase: 'joue', fin: Date.now() + o.temps * 1000, trouvees: [], k: e.k + 1 } : e));
  const jouer = (ok: boolean, k: number) => maj((e) => {
    if (e.phase !== 'joue' || e.k !== k) return e;
    if (ok) sfx.found(); else sfx.whoosh();
    const [x, ...reste] = e.pile;
    if (!ok) return { ...e, k: k + 1, pile: [...reste, x] };
    return { ...e, k: k + 1, pile: reste, trouvees: [...e.trouvees, x], phase: reste.length ? 'joue' : 'bilan' };
  });
  const stop = () => maj((e) => (e.phase === 'joue' ? { ...e, phase: 'bilan' } : e));
  const suite = () => {
    if (s.phase === 'equipes') { maj((e) => (e.phase === 'equipes' ? { ...e, phase: 'pret' } : e)); return; }
    if (s.phase !== 'bilan') return;
    const bonnes = s.trouvees.filter((x) => !refus.includes(x));
    const scores = s.scores.map((l, m) => (m === s.manche ? l.map((v, i) => (i === s.e ? v + bonnes.length : v)) : l));
    // les cartes refusées retournent dans la pile ; pile vide = manche finie, toutes les cartes reviennent
    const pile = melanger([...s.pile, ...s.trouvees.filter((x) => refus.includes(x))]);
    setRefus([]);
    if (!pile.length && s.manche === 2) {
      const tot = s.equipes.map((_, i) => scores.reduce((a, l) => a + l[i], 0));
      fin({
        lignes: s.equipes.map((_, i) => ({ cle: String(i), emoji: TEAMS[i].emoji, nom: `Équipe ${TEAMS[i].name}`, score: tot[i], texte: pts(tot[i]), couleur: TEAMS[i].color })).sort((a, b) => b.score - a.score),
        soiree: s.equipes.flatMap((l, i) => l.map((id) => ({ name: qui(id)?.name ?? '?', score: tot[i] }))),
        mots: Object.fromEntries(s.equipes.flatMap((l, i) => l.map((id) => [id, `${pts(tot[i])} pour l'équipe ${TEAMS[i].name}`]))),
      });
      return;
    }
    maj((e) => ({ ...e, scores, phase: 'pret', trouvees: [], tour: e.tour + 1, e: (e.e + 1) % e.equipes.length, passages: e.passages.map((v, i) => (i === e.e ? v + 1 : v)), ...(pile.length ? { pile } : { manche: e.manche + 1, pile: melanger(e.deck.map((_, i) => i)) }) }));
  };
  const autre = () => maj((e) => (e.phase === 'pret' ? { ...e, passages: e.passages.map((v, i) => (i === e.e ? v + 1 : v)) } : e));

  const monEquipe = (id: string) => TEAMS[Math.max(0, s.equipes.findIndex((l) => l.includes(id)))];
  const q = useQuestion(`${n}:${s.tour}:${acteur.id}:${s.phase}:${s.phase === 'joue' ? s.k : ''}`,
    s.phase === 'equipes' ? { k: 'info', titre: 'Les équipes', joueurs: J, prive: Object.fromEntries(J.map((id) => [id, { titre: 'Ton équipe', texte: `${monEquipe(id).emoji} ${monEquipe(id).name}` }])), suite: 'C\'est parti' }
      : s.phase === 'pret' ? { k: 'choix', titre: `${M.emoji} ${M.nom}`, sous: `${T.emoji} ${acteur.name} fait deviner à l'équipe ${T.name}`, joueurs: J, pour: [acteur.id], prive: { [acteur.id]: { titre: 'À toi !', texte: M.nom, sous: M.regle, options: [{ v: 'go', label: "C'est parti, chrono !", ton: 'bon' }] } } }
        : s.phase === 'joue' ? { k: 'choix', titre: `${T.emoji} Équipe ${T.name}`, sous: `${M.emoji} ${M.nom}`, joueurs: J, pour: [acteur.id], prive: { [acteur.id]: { titre: carte[1], texte: carte[0], options: [{ v: 'ok', label: 'Trouvé !', emoji: '✅', ton: 'bon' }, ...(s.pile.length > 1 ? [{ v: 'non', label: 'Passer', emoji: '⏭' }] : [])] } } }
          : { k: 'info', titre: `${T.emoji} ${s.trouvees.length} carte${s.trouvees.length > 1 ? 's' : ''}`, sous: 'Vérifiez la liste sur le grand écran.', joueurs: J, suite: 'Suite' }, suite);
  const rep = q.reps.find((r) => r.pid === acteur.id)?.v;
  const agir = useLatest((v: string) => { if (v === 'go') partir(); else jouer(v === 'ok', s.k); });
  useEffect(() => { if (rep !== undefined) agir.current(rep); }, [rep, s.k, s.phase, agir]);

  const Scores = () => <div className="jx-equipes-scores">{s.equipes.map((l, i) => <span key={i} className={i === s.e && s.phase !== 'equipes' ? 'on' : ''} style={{ borderColor: TEAMS[i].color }}>{TEAMS[i].emoji} {TEAMS[i].name} <b>{totaux[i]}</b></span>)}</div>;
  if (s.phase === 'equipes') return <>
    <h1 className="jx-question">Les équipes</h1>
    <div className="jx-equipes">{s.equipes.map((l, i) => (
      <div key={i} style={{ borderColor: TEAMS[i].color }}><h2 style={{ color: TEAMS[i].color }}>{TEAMS[i].emoji} {TEAMS[i].name}</h2>
        {l.map((id) => <button key={id} className="btn" title="Changer d'équipe" disabled={l.length <= 2} onClick={() => maj((e) => ({ ...e, equipes: e.equipes.map((x, k) => (k === i ? x.filter((y) => y !== id) : k === (i + 1) % e.equipes.length ? [...x, id] : x)) }))}>{qui(id)?.emoji} {qui(id)?.name}</button>)}</div>))}</div>
    <p className="muted">Touche un prénom pour l'envoyer dans l'équipe suivante (il faut rester au moins deux par équipe).</p>
    <div className="ap-actions"><button className="btn btn-big" onClick={() => maj((e) => ({ ...e, equipes: equipesDe(J, e.equipes.length) }))}>🔀 Mélanger</button><Suite onClick={suite}>C'est parti</Suite></div>
  </>;
  if (s.phase === 'pret') return <>
    <Scores />
    <div className="jx-regle-mime" key={s.manche}><span>{M.emoji}</span><div><small>Manche {s.manche + 1} / 3</small><h1>{M.nom}</h1><p>{M.regle}</p></div></div>
    <h2 className="jx-question">{T.emoji} <b style={{ color: T.color }}>{acteur.name}</b> fait deviner à l'équipe {T.name}</h2>
    <p className="muted">Encore {s.pile.length} carte{s.pile.length > 1 ? 's' : ''} dans cette manche. {acteur.name} lance le chrono depuis son téléphone.</p>
    <div className="ap-actions"><button className="btn" onClick={partir}>Lancer d'ici</button><button className="btn" onClick={autre}>Passer à quelqu'un d'autre</button></div>
  </>;
  if (s.phase === 'joue') return <>
    <Scores />
    <h1 className="jx-question">{M.emoji} {M.nom}</h1>
    <Chrono fin={s.fin} total={o.temps} onFin={stop} taille={240} />
    <h2>{T.emoji} <b style={{ color: T.color }}>{acteur.name}</b> · {s.trouvees.length} trouvée{s.trouvees.length > 1 ? 's' : ''}</h2>
    <div className="ap-actions"><button className="btn btn-good btn-big" onClick={() => jouer(true, s.k)}>✅ Trouvé</button><button className="btn btn-big" disabled={s.pile.length < 2} onClick={() => jouer(false, s.k)}>⏭ Passer</button></div>
  </>;
  const compte = s.trouvees.length - refus.length, finManche = !s.pile.length && !refus.length;
  return <>
    <Scores />
    <h1 className="jx-question">{T.emoji} {compte} carte{compte > 1 ? 's' : ''} pour l'équipe {T.name}</h1>
    {s.trouvees.length > 0 && <p className="muted">Une carte ne compte pas ? Touche-la : elle retourne dans la pile.</p>}
    <div className="jx-cartes">{s.trouvees.map((x) => <button key={x} className={refus.includes(x) ? 'non' : ''} aria-pressed={!refus.includes(x)} onClick={() => setRefus(refus.includes(x) ? refus.filter((y) => y !== x) : [...refus, x])}>{refus.includes(x) ? '❌' : '✅'} {s.deck[x][0]}</button>)}</div>
    {finManche && <p className="jx-verdict-texte">Toutes les cartes sont trouvées : fin de la manche !</p>}
    <Suite onClick={suite}>{finManche ? (s.manche === 2 ? '🏆 Voir le podium' : 'Manche suivante') : 'Équipe suivante'}</Suite>
  </>;
}

export const MIME: JeuDef<O> = {
  id: 'mime', nom: 'MimeBuzz', logo: ['Mime', 'Buzz'], emoji: '🤸', min: 4, rejoint: false,
  accroche: 'En équipes, faites deviner les mêmes cartes trois fois : en parlant, avec un seul mot, puis en mimant.',
  regles: ['Une personne voit une carte sur son téléphone et la fait deviner à son équipe avant la fin du chrono.', 'Manche 1 : on parle librement, sans dire les mots de la carte.', 'Manche 2 : les mêmes cartes, un seul mot par carte.', 'Manche 3 : toujours les mêmes cartes, en mimant.', 'Une carte trouvée = 1 point. Une carte passée revient plus tard.'],
  defaut: { equipes: 2, temps: 40, niveau: 1 },
  Options: ({ o, set, joueurs }) => <>
    <Segments titre="Équipes" choix={([2, 3, 4] as const).filter((x) => x === 2 || joueurs >= x * 2).map((x) => [x, String(x)] as const)} v={Math.min(o.equipes, Math.max(2, Math.floor(joueurs / 2)))} set={(equipes) => set({ ...o, equipes })} />
    <Segments titre="Temps par tour" choix={[[30, '30 s'], [40, '40 s'], [60, '1 min']]} v={o.temps} set={(temps) => set({ ...o, temps })} />
    <Segments titre="Cartes" choix={[[1, 'Faciles'], [2, 'Toutes']] as const} v={o.niveau} set={(niveau) => set({ ...o, niveau })} />
  </>,
  Partie,
};
