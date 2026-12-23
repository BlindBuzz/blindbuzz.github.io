// Avant ou après ? (dans TimeBuzz) : deux œuvres, laquelle est la plus ancienne ? Une erreur et c'est fini.
import { useMemo } from 'react';
import type { Joueur } from '../apero/core';
import { Attente, ids, useQuestion, useTel } from '../apero/tel';
import { sfx } from '../audio';
import { bankUrl, CATEGORIES } from '../bank';
import { fmtYear } from '../game/rules';
import { workKey } from '../generate';
import type { Track } from '../types';
import { Chrono, finChacun, Manche, Segments, Suite, useEtat, useQuand, type JeuDef, type PartieProps } from './commun';
import { bilanAvant, choisirPaire, FAMILLES_AVANT, reserveAvant, type FamilleAvant, type Scores } from './logic';

interface O { famille: FamilleAvant; vies: number; temps: number }
interface S { m: number; vus: string[]; a: string; b: string; vies: Scores; phase: 'q' | 'r' | 'vide'; fin: number; choix: Record<string, string>; rates: string[]; sauves: boolean; tenues: Scores }

const sous = (t: Track) => (t.category === 'chanson' ? t.artist : t.detail) ?? CATEGORIES[t.category].label;

function Partie({ n, joueurs, o, tracks, fin }: PartieProps<O>) {
  const reserve = useMemo(() => reserveAvant(tracks, o.famille), [tracks, o.famille]);
  const tirer = (m: number, vus: string[]): Pick<S, 'm' | 'vus' | 'a' | 'b' | 'phase' | 'fin'> => {
    const p = choisirPaire(reserve, m, new Set(vus));
    return p ? { m, vus: [...vus, workKey(p[0]), workKey(p[1])], a: p[0].id, b: p[1].id, phase: 'q', fin: Date.now() + o.temps * 1000 } : { m, vus, a: '', b: '', phase: 'vide', fin: 0 };
  };
  const [s, maj] = useEtat<S>(n, () => ({ ...tirer(1, []), vies: Object.fromEntries(joueurs.map((j) => [j.id, o.vies])), choix: {}, rates: [], sauves: false, tenues: {} }));
  const tel = useTel(joueurs);
  const A = tracks.find((t) => t.id === s.a), B = tracks.find((t) => t.id === s.b);
  const bon: 'a' | 'b' = (A?.year ?? 0) < (B?.year ?? 0) ? 'a' : 'b';
  const vivants = joueurs.filter((j) => (s.vies[j.id] ?? 0) > 0);
  const enJeu = s.phase === 'q' ? vivants : vivants.concat(joueurs.filter((j) => s.rates.includes(j.id) && !vivants.includes(j)));
  const termine = s.phase !== 'q' && (vivants.length <= 1 || s.phase === 'vide');
  const suite = () => {
    if (s.phase === 'q') return;
    // le score, c'est le nombre de manches tenues
    if (termine) { fin(finChacun(joueurs, Object.fromEntries(joueurs.map((j) => [j.id, vivants.includes(j) ? s.m : s.tenues[j.id] ?? 0])), (x) => `${x} manche${x > 1 ? 's' : ''}`)); return; }
    maj((e) => (e.phase === 'r' ? { ...e, ...tirer(e.m + 1, e.vus), choix: {}, rates: [], sauves: false } : e));
  };
  const mot = (j: Joueur) => {
    if (!s.vies[j.id] && !s.rates.includes(j.id)) return { titre: 'Hors course', texte: `${s.tenues[j.id] ?? 0} manche${(s.tenues[j.id] ?? 0) > 1 ? 's' : ''}`, sous: 'Ton parcours est fini, regarde la suite sur le grand écran.' };
    if (!s.rates.includes(j.id)) return { titre: 'Bien vu', texte: '✅', sous: 'Tu continues.' };
    return { titre: s.choix[j.id] ? 'Raté' : 'Pas de réponse', texte: '❌', sous: s.sauves ? 'Tout le monde s\'est trompé : personne ne sort !' : s.vies[j.id] ? `Il te reste ${s.vies[j.id]} vie${s.vies[j.id] > 1 ? 's' : ''}.` : 'Ton parcours s\'arrête ici.' };
  };
  const q = useQuestion(`${n}:${s.m}:${s.phase}`, s.phase === 'q'
    ? { k: 'choix', titre: 'Lequel est le plus ancien ?', joueurs: ids(joueurs), pour: ids(vivants), prive: Object.fromEntries(joueurs.filter((j) => !vivants.includes(j)).map((j) => [j.id, mot(j)])), options: [A, B].map((t, i) => ({ v: 'ab'[i], label: t ? `${t.title}${t.category === 'chanson' && t.artist ? ` (${t.artist})` : ''}` : '' })) }
    : { k: 'info', titre: A && B ? `${A.title} : ${fmtYear(A.year!)} · ${B.title} : ${fmtYear(B.year!)}` : 'C\'est fini !', joueurs: ids(joueurs), prive: Object.fromEntries(joueurs.map((j) => [j.id, mot(j)])), suite: termine ? 'Voir le résultat' : 'Suivante' }, suite);
  const reveler = () => maj((e) => {
    if (e.phase !== 'q') return e;
    const choix = Object.fromEntries(q.reps.map((r) => [r.pid, r.v])), x = bilanAvant(e.vies, choix, bon);
    if (x.rates.length) sfx.bad(); else sfx.good();
    const sortis = Object.keys(x.vies).filter((id) => e.vies[id] > 0 && x.vies[id] <= 0);
    return { ...e, phase: 'r', choix, rates: x.rates, sauves: x.sauves, vies: x.vies, tenues: { ...e.tenues, ...Object.fromEntries(sortis.map((id) => [id, e.m - 1])) } };
  });
  useQuand(s.phase === 'q' && q.fini, reveler);

  if (!A || !B) return <><h2>Il n'y a plus d'œuvres à comparer : bravo !</h2><Suite onClick={suite}>Voir le résultat</Suite></>;
  return <>
    <Manche k={s.m}> · {vivants.length} en course</Manche>
    <h1 className="jx-question">Lequel est le plus <b>ancien</b> ?</h1>
    <div className="jx-duel">
      {[A, B].map((t, i) => {
        const l = 'ab'[i], gagne = s.phase === 'r' && bon === l;
        return (
          <div key={t.id} className={`jx-oeuvre ${s.phase === 'r' ? (gagne ? 'bon' : 'non') : ''}`}>
            {t.cover ? <img src={bankUrl(t.cover)} alt="" /> : <div className="jx-sans-image">{CATEGORIES[t.category].emoji}</div>}
            <h2>{t.title}</h2><small>{CATEGORIES[t.category].emoji} {sous(t)}</small>
            {s.phase === 'r' && <div className="jx-annee pop">{fmtYear(t.year!)}</div>}
            {s.phase === 'r' && <div className="chips">{enJeu.filter((j) => s.choix[j.id] === l).map((j) => <span key={j.id} className="ap-att">{j.emoji} {j.name}</span>)}</div>}
          </div>
        );
      })}
    </div>
    {s.phase === 'q' ? <div className="jx-bas"><Chrono fin={s.fin} total={o.temps} onFin={reveler} /><Attente attendus={vivants} reps={q.reps} tel={tel} /></div> : <>
      <p className="jx-verdict-texte">{s.sauves ? 'Tout le monde s\'est trompé : personne ne sort !' : !s.rates.length ? 'Tout le monde a bon !' : s.rates.map((id) => { const j = joueurs.find((x) => x.id === id); return `${j?.emoji} ${j?.name} ${s.vies[id] ? `perd une vie (reste ${s.vies[id]})` : 'sort'}`; }).join(' · ')}</p>
      <Suite key={s.m} auto={termine ? 0 : 9} onClick={suite}>{termine ? '🏆 Voir le résultat' : 'Suivante'}</Suite>
    </>}
  </>;
}

export const AVANT: JeuDef<O> = {
  id: 'avant', nom: 'Avant ou après ?', logo: ['Avant ou ', 'après ?'], emoji: '⏳', min: 2, rejoint: false,
  accroche: 'Deux œuvres apparaissent : laquelle est la plus ancienne ? Au début c\'est facile, puis l\'écart se resserre.',
  regles: ['Chacun choisit sur son téléphone avant la fin du chrono. Pas de réponse = erreur.', 'Une erreur fait perdre une vie. Sans vie, le parcours s\'arrête.', 'Si tout le monde se trompe en même temps, personne ne sort.', 'La dernière personne en course gagne.'],
  defaut: { famille: 'tout', vies: 1, temps: 15 },
  Options: ({ o, set }) => <>
    <Segments titre="On compare" choix={FAMILLES_AVANT.map((f) => [f.id, f.nom] as const)} v={o.famille} set={(famille) => set({ ...o, famille })} />
    <Segments titre="Vies" choix={[[1, 'Une seule'], [2, 'Deux'], [3, 'Trois']]} v={o.vies} set={(vies) => set({ ...o, vies })} />
    <Segments titre="Temps pour répondre" choix={[[10, '10 s'], [15, '15 s'], [25, '25 s']]} v={o.temps} set={(temps) => set({ ...o, temps })} />
  </>,
  Partie,
};
