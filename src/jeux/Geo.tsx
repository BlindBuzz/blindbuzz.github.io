// GéoBuzz : placer des lieux sur la carte du monde, reconnaître des drapeaux.
import { piocher } from '../apero/store';
import { Attente, ids, useQuestion, useTel, type Rep } from '../apero/tel';
import { sfx } from '../audio';
import type { LigneLieu } from './contenu';
import { Chrono, finChacun, Manche, nomDe, pts, Rangs, Segments, Suite, useEtat, useQuand, type JeuDef, type PartieProps } from './commun';
import { fmtKm, lirePoint } from './carte';
import { ajouter, bilanCarte, choixDrapeau, drapeauJuste, paysDe, pointsRapidite, type Scores } from './logic';
import { MondeEcran } from './Monde';
import { PAYS } from './pays';

interface O { mode: 'carte' | 'drapeaux' | 'melange'; nombre: number; niveau: 1 | 2 | 3; ecrit: boolean }
type Item = { lieu: LigneLieu } | { code: string; choix: string[] };
interface S { m: number; items: Item[]; phase: 'q' | 'r'; fin: number; scores: Scores; gains: Scores; reps: Rep[]; km: Record<string, number> }

const drapeau = (code: string) => `geo/drapeaux/${code}.svg`;

function Partie({ n, joueurs, o, c, fin }: PartieProps<O>) {
  const duree = (x: Item) => ('lieu' in x ? 40 : o.ecrit ? 30 : 15);
  const [s, maj] = useEtat<S>(n, () => {
    const lieux: LigneLieu[] = [], codes: string[] = [];
    for (let i = 0; i < o.nombre; i++) {
      if (o.mode === 'carte' || (o.mode === 'melange' && i % 2 === 0)) { const x = piocher('jeux.geo', c.geo.filter((y) => y[6] <= o.niveau && !lieux.includes(y)), (y) => y[0]); if (x) lieux.push(x); }
      else { const x = piocher('jeux.drapeaux', PAYS.filter((p) => p[2] <= o.niveau && !codes.includes(p[0])), (p) => p[0]); if (x) codes.push(x[0]); }
    }
    const items: Item[] = [];
    for (let i = 0; i < Math.max(lieux.length, codes.length); i++) { if (lieux[i]) items.push({ lieu: lieux[i] }); if (codes[i]) items.push({ code: codes[i], choix: choixDrapeau(codes[i]) }); }
    return { m: 0, items, phase: 'q', fin: Date.now() + duree(items[0]) * 1000, scores: {}, gains: {}, reps: [], km: {} };
  });
  const tel = useTel(joueurs);
  const x = s.items[s.m], derniere = s.m === s.items.length - 1, J = ids(joueurs), carte = 'lieu' in x;
  const reponse = carte ? x.lieu[0] : paysDe(x.code)[1];

  const suite = () => {
    if (s.phase !== 'r') return;
    if (derniere) { fin(finChacun(joueurs, s.scores)); return; }
    maj((e) => (e.phase === 'r' ? { ...e, m: e.m + 1, phase: 'q', fin: Date.now() + duree(e.items[e.m + 1]) * 1000, gains: {}, reps: [], km: {} } : e));
  };
  const mot = (id: string) => {
    const r = s.reps.find((y) => y.pid === id), g = s.gains[id] ?? 0;
    if (!r) return { titre: 'Tes points', texte: '+0', sous: 'Pas de réponse cette fois.' };
    return { titre: 'Tes points', texte: `+${g}`, sous: carte ? fmtKm(s.km[id]).replace(/^\d/, 'À $&') : g ? 'Bonne réponse !' : `Tu as répondu « ${o.ecrit ? r.v : paysDe(r.v)[1]} »` };
  };
  const q = useQuestion(`${n}:${s.m}:${s.phase}`,
    s.phase === 'r' ? { k: 'info', titre: carte && x.lieu[1] ? `${reponse}, ${x.lieu[1]}` : reponse, joueurs: J, prive: Object.fromEntries(J.map((id) => [id, mot(id)])), suite: derniere ? 'Voir le podium' : 'Suivante' }
      : carte ? { k: 'carte', titre: `${x.lieu[4]} ${x.lieu[0]}`, joueurs: J, pour: J }
        : o.ecrit ? { k: 'texte', titre: 'Quel est ce pays ?', sous: 'Regarde le drapeau sur le grand écran.', joueurs: J, pour: J }
          : { k: 'choix', titre: 'Quel est ce pays ?', joueurs: J, pour: J, options: x.choix.map((k) => ({ v: k, label: paysDe(k)[1] })) }, suite);
  const reveler = () => maj((e) => {
    if (e.phase !== 'q') return e;
    let gains: Scores = {};
    const km: Record<string, number> = {};
    if (carte) {
      for (const r of bilanCarte(x.lieu[2], x.lieu[3], q.reps.flatMap((r) => { const p = lirePoint(r.v); return p ? [{ pid: r.pid, p }] : []; }))) { gains[r.pid] = r.pts; km[r.pid] = r.km; }
    } else {
      // l'ordre d'arrivée des bonnes réponses fait les points
      q.reps.filter((r) => (o.ecrit ? drapeauJuste(x.code, r.v) : r.v === x.code)).forEach((r, i) => { gains = ajouter(gains, { [r.pid]: pointsRapidite(i) }); });
    }
    if (Object.values(gains).some((g) => g > 0)) sfx.good(); else sfx.bad();
    return { ...e, phase: 'r', reps: q.reps, km, gains, scores: ajouter(e.scores, gains) };
  });
  useQuand(s.phase === 'q' && q.fini, reveler);

  const emoji = (id: string) => joueurs.find((j) => j.id === id)?.emoji ?? '📍';
  const ordre = [...s.reps].sort((a, b) => (carte ? s.km[a.pid] - s.km[b.pid] : (s.gains[b.pid] ?? 0) - (s.gains[a.pid] ?? 0)));
  return <>
    <Manche k={s.m + 1} sur={s.items.length} />
    {carte ? <>
      <h1 className="jx-question">{s.phase === 'q' ? 'Où se trouve ' : ''}<b>{x.lieu[4]} {x.lieu[0]}</b>{s.phase === 'q' ? ' ?' : x.lieu[1] ? `, ${x.lieu[1]}` : ''}</h1>
      <MondeEcran epingles={s.phase === 'q' ? [] : [...s.reps.flatMap((r) => { const p = lirePoint(r.v); return p ? [{ lat: p[0], lon: p[1], emoji: emoji(r.pid) }] : []; }), { lat: x.lieu[2], lon: x.lieu[3], emoji: x.lieu[4], cible: true }]} />
    </> : <>
      <h1 className="jx-question">{s.phase === 'q' ? 'Quel est ce pays ?' : <b className="pop">{reponse}</b>}</h1>
      <div className="jx-drapeau"><img key={x.code} src={drapeau(x.code)} alt="Drapeau à reconnaître" /></div>
      {!o.ecrit && <div className="jx-choix">{x.choix.map((k) => <span key={k} className={s.phase === 'r' ? (k === x.code ? 'bon' : 'non') : ''}>{paysDe(k)[1]}</span>)}</div>}
    </>}
    {s.phase === 'q' ? <div className="jx-bas"><Chrono key={s.m} fin={s.fin} total={duree(x)} onFin={reveler} taille={90} /><Attente attendus={joueurs} reps={q.reps} tel={tel} quoi={carte ? 'Posez votre épingle sur la carte de votre téléphone.' : 'Répondez sur vos téléphones : la première bonne réponse rapporte 10 points.'} /></div> : <>
      <div className="jx-rangs">{ordre.map((r) => <span key={r.pid} className={s.gains[r.pid] ? 'plus' : ''}>{emoji(r.pid)} {nomDe(joueurs, r.pid)} <small>{carte ? fmtKm(s.km[r.pid]) : s.gains[r.pid] ? '✅' : o.ecrit ? r.v : paysDe(r.v)[1]}</small>{!!s.gains[r.pid] && <em>+{s.gains[r.pid]}</em>}</span>)}{!ordre.length && <span>Personne n'a répondu</span>}</div>
      <Suite key={s.m} auto={carte ? 14 : 9} onClick={suite}>{derniere ? '🏆 Voir le podium' : 'Suivante'}</Suite>
      <Rangs joueurs={joueurs} scores={s.scores} />
    </>}
  </>;
}

export const GEO: JeuDef<O> = {
  id: 'geo', nom: 'GéoBuzz', logo: ['Géo', 'Buzz'], emoji: '🌍', min: 2, rejoint: true,
  accroche: 'Place des villes, des monuments et des merveilles naturelles sur la carte du monde, ou reconnais des drapeaux.',
  regles: ['Carte : déplace la carte de ton téléphone, zoome, touche pour poser ton épingle, puis valide.', `Plus tu es proche, plus tu marques : jusqu'à 10 points, et ${pts(2)} de plus pour l'épingle la plus proche.`, 'Drapeaux : la première bonne réponse rapporte 10 points, puis 8, 7, 6 et 5.', 'Une seule réponse par question.'],
  defaut: { mode: 'melange', nombre: 10, niveau: 2, ecrit: false },
  Options: ({ o, set }) => <>
    <Segments titre="On joue" choix={[['carte', '🗺️ Sur la carte'], ['drapeaux', '🏳️ Drapeaux'], ['melange', '🎲 Les deux']] as const} v={o.mode} set={(mode) => set({ ...o, mode })} />
    <Segments titre="Questions" choix={[[10, '10'], [16, '16'], [24, '24']]} v={o.nombre} set={(nombre) => set({ ...o, nombre })} />
    <Segments titre="Difficulté" choix={[[1, 'Facile'], [2, 'Moyen'], [3, 'Expert']] as const} v={o.niveau} set={(niveau) => set({ ...o, niveau })} />
    {o.mode !== 'carte' && <Segments titre="Réponse aux drapeaux" choix={[['choix', '4 choix'], ['ecrit', 'Écrite']]} v={o.ecrit ? 'ecrit' : 'choix'} set={(v) => set({ ...o, ecrit: v === 'ecrit' })} />}
  </>,
  Partie,
};
