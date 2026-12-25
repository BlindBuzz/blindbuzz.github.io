// DrawBuzz : une personne dessine sur son téléphone, le dessin apparaît en direct ici, les autres buzzent ou écrivent leur réponse.
import { useEffect, useMemo, useRef, useState } from 'react';
import { piocher } from '../apero/store';
import { ids, useQuestion } from '../apero/tel';
import { buzzSound, sfx } from '../audio';
import { useLatest, useNow } from '../components/common';
import type { FluxTel, Trait } from '../net/protocol';
import { room, useRoom } from '../room';
import type { LigneMot } from './contenu';
import { Chrono, finChacun, Manche, nomDe, pts, Rangs, Segments, Suite, useEtat, useQuand, type JeuDef, type PartieProps } from './commun';
import { comparer, recevoirTrait, Toile } from './DessinTel';
import { aide, ajouter, BONUS_MOT, formesDessin, jugerDessin, melanger, motsDeLaBanque, pointsArtiste, pointsDessin, type Scores } from './logic';

interface O { mode: 'buzz' | 'ecrit'; tours: number; temps: number; oeuvres: boolean }
interface Trouve { pid: string; ms: number; pts: number }
interface S {
  m: number; faits: Scores; artiste: string; choix: LigneMot[]; mot: LigneMot | null; phase: 'choix' | 'dessin' | 'fin';
  fin: number; parole?: { pid: string; at: number }; bloques: Scores; gagne?: string; scores: Scores;
  /** réponse écrite : bonnes réponses dans l'ordre, dernières mauvaises réponses, points de l'artiste */
  trouves?: Trouve[]; rates?: { pid: string; v: string; n: number }[]; artistePts?: number;
}
const CHOIX = 25;
const BLOQUE = 8000;

function Partie({ n, joueurs, o, c, tracks, fin }: PartieProps<O>) {
  const salle = useRoom(), ecrit = o.mode === 'ecrit';
  const banque = useMemo(() => (o.oeuvres ? motsDeLaBanque(tracks) : []), [tracks, o.oeuvres]);
  const formes = useMemo(() => (ecrit ? formesDessin([...c.dessin, ...banque]) : undefined), [ecrit, c.dessin, banque]);
  const enLigne = (id: string) => !!salle.players.find((p) => p.pid === id)?.on;
  /** la prochaine personne à dessiner : celle qui a le moins dessiné ; null = tout le monde a fait ses tours */
  const prochain = (faits: Scores): string | null => {
    // plus personne en ligne = coupure réseau : on ne termine pas la partie pour autant
    const on = joueurs.filter((j) => enLigne(j.id)), l = (on.length ? on : joueurs).filter((j) => (faits[j.id] ?? 0) < o.tours);
    const min = Math.min(...l.map((j) => faits[j.id] ?? 0));
    return melanger(l.filter((j) => (faits[j.id] ?? 0) === min))[0]?.id ?? null;
  };
  const debut = (m: number, artiste: string): Pick<S, 'm' | 'artiste' | 'choix' | 'mot' | 'phase' | 'fin' | 'parole' | 'bloques' | 'gagne' | 'trouves' | 'rates' | 'artistePts'> => {
    // un mot par niveau ; une fois sur deux, les niveaux 2 et 3 viennent des films, séries et jeux de la banque
    const choix = [1, 2, 3].flatMap((niv) => {
      const film = banque.filter((x) => x[2] === niv), l = niv > 1 && film.length && Math.random() < 0.5 ? film : c.dessin.filter((x) => x[2] === niv);
      const x = piocher(l === film ? 'jeux.dessin-banque' : 'jeux.dessin', l, (y) => y[0]);
      return x ? [x] : [];
    });
    return { m, artiste, choix, mot: null, phase: 'choix', fin: Date.now() + CHOIX * 1000, parole: undefined, bloques: {}, gagne: undefined, trouves: [], rates: [], artistePts: undefined };
  };
  const [s, maj] = useEtat<S>(n, () => ({ ...debut(1, prochain({}) ?? joueurs[0].id), faits: {}, scores: {} }));
  const [traits, setTraits] = useState<Trait[]>([]);
  const T = useRef<Trait[]>([]);
  const poserTraits = (l: Trait[]) => { T.current = l; setTraits(l); };
  const now = useNow(500);
  const artiste = nomDe(joueurs, s.artiste), J = ids(joueurs);
  const suivant = s.phase === 'fin' ? prochain(s.faits) : null;
  const total = joueurs.length * o.tours;

  const suite = () => {
    if (s.phase !== 'fin') return;
    if (!suivant) { fin(finChacun(joueurs, s.scores)); return; }
    poserTraits([]);
    maj((e) => (e.phase === 'fin' ? { ...e, ...debut(e.m + 1, suivant) } : e));
  };
  const choisir = (i: number) => { poserTraits([]); maj((e) => (e.phase === 'choix' && e.choix[i] ? { ...e, mot: e.choix[i], phase: 'dessin', fin: Date.now() + o.temps * 1000 } : e)); };
  const passerArtiste = () => maj((e) => (e.phase === 'choix' ? { ...e, ...debut(e.m, prochain({ ...e.faits, [e.artiste]: 99 }) ?? e.artiste) } : e));
  const trouves = s.trouves ?? [];
  const terminer = (gagne?: string) => maj((e) => {
    if (e.phase !== 'dessin') return e;
    if (ecrit) {
      const t = e.trouves ?? [], n = joueurs.filter((j) => j.id !== e.artiste && (enLigne(j.id) || t.some((x) => x.pid === j.id))).length, artistePts = pointsArtiste(t.length, n, e.mot![2]);
      if (t.length) sfx.good(); else sfx.bad();
      return { ...e, phase: 'fin', artistePts, faits: ajouter(e.faits, { [e.artiste]: 1 }), scores: ajouter(e.scores, { ...Object.fromEntries(t.map((x) => [x.pid, x.pts])), [e.artiste]: artistePts }) };
    }
    if (gagne) sfx.good(); else sfx.bad();
    const p = e.mot![2];
    return { ...e, phase: 'fin', gagne, parole: undefined, faits: ajouter(e.faits, { [e.artiste]: 1 }), scores: gagne ? ajouter(e.scores, { [gagne]: p, [e.artiste]: p }) : e.scores };
  });
  const juger = (ok: boolean, qui: string) => {
    if (s.parole?.pid !== qui) return;
    if (ok) { terminer(qui); return; }
    sfx.bad();
    maj((e) => (e.parole?.pid === qui ? { ...e, parole: undefined, fin: e.fin + Date.now() - e.parole.at, bloques: { ...e.bloques, [qui]: Date.now() + BLOQUE } } : e));
  };

  /** ce que rapporte un mot, selon la façon de jouer */
  const prix = (niv: number) => (ecrit ? ['', 'facile', `moyen, +${BONUS_MOT[2]}`, `difficile, +${BONUS_MOT[3]}`][niv] : pts(niv));
  const gains: Scores = s.phase === 'fin' && ecrit && trouves.length ? { ...Object.fromEntries(trouves.map((x) => [x.pid, x.pts])), [s.artiste]: s.artistePts ?? 0 } : {};
  const devineurs = J.filter((id) => id !== s.artiste && enLigne(id));
  const bilan = !trouves.length ? 'Personne n\'a trouvé' : trouves.length === 1 ? `${nomDe(joueurs, trouves[0].pid)} a trouvé` : `${trouves.length} personnes ont trouvé, ${nomDe(joueurs, trouves[0].pid)} en premier`;
  // à l'écrit : fini dès que tout le monde a trouvé
  useQuand(ecrit && s.phase === 'dessin' && devineurs.length > 0 && devineurs.every((id) => trouves.some((x) => x.pid === id)), () => terminer());

  // un essai renvoyé par le téléphone (réseau) reçoit le même verdict
  const vus = useRef(new Map<string, 'ok' | 'presque' | 'non'>());
  const essai = (pid: string, k: number, dit: string) => maj((e) => {
    if (e.phase !== 'dessin' || pid === e.artiste) return e;
    const l = e.trouves ?? [], cle = `${e.m}:${pid}:${k}`, deja = vus.current.get(cle), t = l.find((x) => x.pid === pid);
    if (deja || t) { room.avis(pid, k, deja ?? 'ok', t?.pts); return e; }
    const v = jugerDessin(e.mot!, dit, formes), ms = Date.now() - (e.fin - o.temps * 1000), p = v === 'ok' ? pointsDessin(ms, l[0]?.ms, o.temps, e.mot![2]) : undefined;
    vus.current.set(cle, v);
    room.avis(pid, k, v, p);
    if (p !== undefined) { sfx.found(); return { ...e, trouves: [...l, { pid, ms, pts: p }] }; }
    // « presque » ne s'affiche pas : ça donnerait la réponse aux autres
    return v === 'non' ? { ...e, rates: [...(e.rates ?? []), { pid, v: dit, n: k }].slice(-5) } : e;
  });

  const bloques = Object.keys(s.bloques).filter((id) => s.bloques[id] > now);
  const q = useQuestion(`${n}:${s.m}:${s.artiste}:${s.phase}`,
    s.phase === 'choix' ? { k: 'choix', titre: `${artiste} choisit son mot`, joueurs: J, pour: [s.artiste], prive: { [s.artiste]: { titre: 'À toi de dessiner', texte: 'Choisis ton mot', options: s.choix.map((x, i) => ({ v: String(i), label: `${x[0]} · ${prix(x[2])}` })) } } }
      : s.phase === 'dessin' ? { k: 'dessin', titre: `${artiste} dessine`, joueurs: J, dessin: { cle: `${n}:${s.m}`, artiste: s.artiste, parole: s.parole?.pid, bloques, ...(ecrit ? { ecrit: trouves.map(({ pid, pts: p }) => ({ pid, pts: p })) } : {}) }, prive: { [s.artiste]: { titre: 'Fais deviner', texte: s.mot![0], sous: 'Sans lettres, ni chiffres, ni parler' } } }
        : { k: 'info', titre: s.mot![0], sous: ecrit ? bilan : s.gagne ? `Trouvé par ${nomDe(joueurs, s.gagne)} : +${s.mot![2]} pour les deux` : 'Personne n\'a trouvé', joueurs: J, ...(ecrit ? { prive: Object.fromEntries(Object.entries(gains).map(([id, p]) => [id, { titre: id === s.artiste ? 'Ton dessin' : 'Ta réponse', texte: `+${pts(p)}` }])) } : {}), suite: suivant ? 'Dessin suivant' : 'Voir le podium' }, suite);
  const rep = q.reps.find((r) => r.pid === s.artiste)?.v;
  const ch = useLatest(choisir);
  useEffect(() => { if (s.phase === 'choix' && rep !== undefined) ch.current(Number(rep)); }, [rep, s.phase, ch]);

  const flux = useLatest((pid: string, x: FluxTel) => {
    if (s.phase !== 'dessin') return;
    if (x.k === 'essai' && ecrit && typeof x.v === 'string' && x.v.trim() && Number.isFinite(x.n)) essai(pid, x.n, x.v.trim().slice(0, 60));
    if (x.k === 'buzz') {
      if (ecrit || pid === s.artiste || s.parole || (s.bloques[pid] ?? 0) > Date.now()) return;
      buzzSound(pid);
      maj((e) => (e.phase === 'dessin' && !e.parole ? { ...e, parole: { pid, at: Date.now() } } : e));
    }
    if (pid !== s.artiste) return;
    if (x.k === 'juge') juger(!!x.ok, x.qui);
    if (x.k === 'trait') { const l = recevoirTrait(T.current, x); if (l) poserTraits(l); }
    if (x.k === 'etat' && Array.isArray(x.l)) { const e = comparer(T.current, x.l.slice(0, 600)); poserTraits(e.traits); if (e.manque.length) room.redemanderTraits(pid, e.manque); }
  });
  useEffect(() => { room.surFlux((pid, x) => flux.current(pid, x)); return () => room.surFlux(null); }, [flux]);

  if (s.phase === 'choix') return <>
    <Manche k={s.m} sur={total} />
    <div className="big-emoji pop">🎨</div>
    <h1 className="jx-question"><b>{artiste}</b> choisit son mot…</h1>
    <Chrono key={s.artiste} fin={s.fin} total={CHOIX} onFin={() => choisir(0)} />
    <button className="btn" onClick={passerArtiste}>Passer à quelqu'un d'autre</button>
    <Rangs joueurs={joueurs} scores={s.scores} />
  </>;
  const mot = s.mot!, moitie = s.phase === 'dessin' && s.fin - (s.parole?.at ?? now) < o.temps * 500;
  const parle = s.parole && joueurs.find((j) => j.id === s.parole!.pid);
  return (
    <div className="jx-dessin">
      <Toile traits={traits} />
      <aside>
        <Manche k={s.m} sur={total} />
        <h2>🎨 {artiste}</h2>
        <p className="jx-indice"><b>{mot[1]}</b> · {prix(mot[2])}</p>
        {s.phase === 'dessin' ? <>
          <div className="jx-lettres">{moitie ? aide(mot[0]) : 'Première lettre à mi-temps'}</div>
          <Chrono fin={s.fin} total={o.temps} onFin={() => terminer()} fige={s.parole?.at} taille={130} />
          {parle ? <div className="jx-parole pop"><b>{parle.emoji} {parle.name}</b><span>répond à voix haute</span>
            <div className="row"><button className="btn btn-good" onClick={() => juger(true, parle.id)}>Bon</button><button className="btn btn-bad" onClick={() => juger(false, parle.id)}>Faux</button></div></div>
            : ecrit ? <>
              <div className="jx-trouves" aria-live="polite">{trouves.map((x) => <span key={x.pid} className="pop">✅ {nomDe(joueurs, x.pid)} <b>+{x.pts}</b></span>)}</div>
              {trouves.length === 0 && !s.rates?.length && <p className="muted">Écrivez votre réponse sur vos téléphones : plus c'est rapide, plus ça rapporte.</p>}
              <div className="jx-pop-rates jx-rates-dessin" aria-live="off">{s.rates?.map((r) => <span key={`${r.pid}${r.n}`}>{joueurs.find((j) => j.id === r.pid)?.emoji} <s>{r.v}</s></span>)}</div>
            </> : <p className="muted">Buzzez sur vos téléphones dès que vous avez trouvé.</p>}
          {!s.parole && <button className="btn btn-sm btn-ghost" onClick={() => terminer()}>{trouves.length ? 'Montrer la réponse' : 'Personne ne trouve, passer'}</button>}
        </> : <>
          <div className="jx-mot pop">{mot[0]}</div>
          <p className="jx-verdict-texte">{ecrit ? `${trouves.length ? '✅ ' : ''}${bilan}` : s.gagne ? `✅ ${nomDe(joueurs, s.gagne)} a trouvé : +${mot[2]} chacun` : 'Personne n\'a trouvé'}</p>
          <Suite key={s.m} auto={12} onClick={suite}>{suivant ? 'Dessin suivant' : '🏆 Voir le podium'}</Suite>
        </>}
        <Rangs joueurs={joueurs} scores={s.scores} gains={gains} />
      </aside>
    </div>
  );
}

export const DRAW: JeuDef<O> = {
  id: 'draw', nom: 'DrawBuzz', logo: ['Draw', 'Buzz'], emoji: '🎨', min: 3, rejoint: true,
  accroche: 'À tour de rôle, une personne dessine sur son téléphone. Le dessin apparaît en direct ici : à vous de trouver, au buzzer ou en écrivant !',
  regles: (o) => (o.mode === 'ecrit' ? [
    'L\'artiste choisit un mot parmi trois. Pas de lettres, pas de chiffres, et on ne parle pas.',
    'Tu as trouvé ? Écris-le sur ton téléphone, autant de fois que tu veux : les petites fautes passent.',
    'La première bonne réponse rapporte 10 points. Les suivantes, de 9 points à 1 point : plus tu traînes, moins tu gagnes.',
    'Mot moyen : +2 points. Mot difficile : +4.',
    'L\'artiste gagne jusqu\'à 10 points : plus il y a de monde qui trouve, plus ça rapporte.',
  ] : ['L\'artiste choisit un mot parmi trois : 1, 2 ou 3 points selon la difficulté.', 'Pas de lettres, pas de chiffres, et on ne parle pas.', 'Tu as trouvé ? Buzze, puis réponds à voix haute. L\'artiste dit si c\'est bon.', 'Mauvaise réponse : 8 secondes sans buzzer.', 'Bonne réponse : l\'artiste et la personne qui a trouvé gagnent les points du mot.']),
  defaut: { mode: 'buzz', tours: 2, temps: 90, oeuvres: true },
  Options: ({ o, set, joueurs }) => <>
    <Segments titre="Pour répondre" choix={[['buzz', '🔴 Au buzzer'], ['ecrit', '⌨️ Réponse écrite']] as const} v={o.mode} set={(mode) => set({ ...o, mode })} />
    <Segments titre={`Dessins par personne${joueurs > 1 ? ` (${joueurs * o.tours} en tout)` : ''}`} choix={[[1, '1'], [2, '2'], [3, '3']]} v={o.tours} set={(tours) => set({ ...o, tours })} />
    <Segments titre="Temps par dessin" choix={[[60, '1 min'], [90, '1 min 30'], [120, '2 min']]} v={o.temps} set={(temps) => set({ ...o, temps })} />
    <Segments titre="Films, séries et jeux vidéo" choix={[['oui', 'Avec'], ['non', 'Sans']]} v={o.oeuvres ? 'oui' : 'non'} set={(x) => set({ ...o, oeuvres: x === 'oui' })} />
  </>,
  Partie,
};
