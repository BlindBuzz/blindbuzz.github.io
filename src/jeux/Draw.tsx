// DrawBuzz : une personne dessine sur son téléphone, le dessin apparaît en direct ici, les autres buzzent.
import { useEffect, useMemo, useRef, useState } from 'react';
import { piocher } from '../apero/store';
import { ids, useQuestion } from '../apero/tel';
import { buzzSound, sfx } from '../audio';
import { useLatest, useNow } from '../components/common';
import type { FluxTel, Trait } from '../net/protocol';
import { room, useRoom } from '../room';
import type { LigneMot } from './contenu';
import { Chrono, finChacun, Manche, nomDe, pts, Rangs, Segments, Suite, useEtat, type JeuDef, type PartieProps } from './commun';
import { comparer, recevoirTrait, Toile } from './DessinTel';
import { aide, ajouter, melanger, motsDeLaBanque, type Scores } from './logic';

interface O { tours: number; temps: number; oeuvres: boolean }
interface S {
  m: number; faits: Scores; artiste: string; choix: LigneMot[]; mot: LigneMot | null; phase: 'choix' | 'dessin' | 'fin';
  fin: number; parole?: { pid: string; at: number }; bloques: Scores; gagne?: string; scores: Scores;
}
const CHOIX = 25;
const BLOQUE = 8000;

function Partie({ n, joueurs, o, c, tracks, fin }: PartieProps<O>) {
  const salle = useRoom();
  const banque = useMemo(() => (o.oeuvres ? motsDeLaBanque(tracks) : []), [tracks, o.oeuvres]);
  const enLigne = (id: string) => !!salle.players.find((p) => p.pid === id)?.on;
  /** la prochaine personne à dessiner : celle qui a le moins dessiné ; null = tout le monde a fait ses tours */
  const prochain = (faits: Scores): string | null => {
    // plus personne en ligne = coupure réseau : on ne termine pas la partie pour autant
    const on = joueurs.filter((j) => enLigne(j.id)), l = (on.length ? on : joueurs).filter((j) => (faits[j.id] ?? 0) < o.tours);
    const min = Math.min(...l.map((j) => faits[j.id] ?? 0));
    return melanger(l.filter((j) => (faits[j.id] ?? 0) === min))[0]?.id ?? null;
  };
  const debut = (m: number, artiste: string): Pick<S, 'm' | 'artiste' | 'choix' | 'mot' | 'phase' | 'fin' | 'parole' | 'bloques' | 'gagne'> => {
    // un mot par niveau ; une fois sur deux, les niveaux 2 et 3 viennent des films, séries et jeux de la banque
    const choix = [1, 2, 3].flatMap((niv) => {
      const film = banque.filter((x) => x[2] === niv), l = niv > 1 && film.length && Math.random() < 0.5 ? film : c.dessin.filter((x) => x[2] === niv);
      const x = piocher(l === film ? 'jeux.dessin-banque' : 'jeux.dessin', l, (y) => y[0]);
      return x ? [x] : [];
    });
    return { m, artiste, choix, mot: null, phase: 'choix', fin: Date.now() + CHOIX * 1000, parole: undefined, bloques: {}, gagne: undefined };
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
  const terminer = (gagne?: string) => maj((e) => {
    if (e.phase !== 'dessin') return e;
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

  const bloques = Object.keys(s.bloques).filter((id) => s.bloques[id] > now);
  const q = useQuestion(`${n}:${s.m}:${s.artiste}:${s.phase}`,
    s.phase === 'choix' ? { k: 'choix', titre: `${artiste} choisit son mot`, joueurs: J, pour: [s.artiste], prive: { [s.artiste]: { titre: 'À toi de dessiner', texte: 'Choisis ton mot', options: s.choix.map((x, i) => ({ v: String(i), label: `${x[0]} · ${pts(x[2])}` })) } } }
      : s.phase === 'dessin' ? { k: 'dessin', titre: `${artiste} dessine`, joueurs: J, dessin: { cle: `${n}:${s.m}`, artiste: s.artiste, parole: s.parole?.pid, bloques }, prive: { [s.artiste]: { titre: 'Fais deviner', texte: s.mot![0], sous: 'Sans lettres, ni chiffres, ni parler' } } }
        : { k: 'info', titre: s.mot![0], sous: s.gagne ? `Trouvé par ${nomDe(joueurs, s.gagne)} : +${s.mot![2]} pour les deux` : 'Personne n\'a trouvé', joueurs: J, suite: suivant ? 'Dessin suivant' : 'Voir le podium' }, suite);
  const rep = q.reps.find((r) => r.pid === s.artiste)?.v;
  const ch = useLatest(choisir);
  useEffect(() => { if (s.phase === 'choix' && rep !== undefined) ch.current(Number(rep)); }, [rep, s.phase, ch]);

  const flux = useLatest((pid: string, x: FluxTel) => {
    if (s.phase !== 'dessin') return;
    if (x.k === 'buzz') {
      if (pid === s.artiste || s.parole || (s.bloques[pid] ?? 0) > Date.now()) return;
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
        <p className="jx-indice"><b>{mot[1]}</b> · {pts(mot[2])}</p>
        {s.phase === 'dessin' ? <>
          <div className="jx-lettres">{moitie ? aide(mot[0]) : 'Première lettre à mi-temps'}</div>
          <Chrono fin={s.fin} total={o.temps} onFin={() => terminer()} fige={s.parole?.at} taille={130} />
          {parle ? <div className="jx-parole pop"><b>{parle.emoji} {parle.name}</b><span>répond à voix haute</span>
            <div className="row"><button className="btn btn-good" onClick={() => juger(true, parle.id)}>Bon</button><button className="btn btn-bad" onClick={() => juger(false, parle.id)}>Faux</button></div></div>
            : <p className="muted">Buzzez sur vos téléphones dès que vous avez trouvé.</p>}
          {!s.parole && <button className="btn btn-sm btn-ghost" onClick={() => terminer()}>Personne ne trouve, passer</button>}
        </> : <>
          <div className="jx-mot pop">{mot[0]}</div>
          <p className="jx-verdict-texte">{s.gagne ? `✅ ${nomDe(joueurs, s.gagne)} a trouvé : +${mot[2]} chacun` : 'Personne n\'a trouvé'}</p>
          <Suite key={s.m} auto={12} onClick={suite}>{suivant ? 'Dessin suivant' : '🏆 Voir le podium'}</Suite>
        </>}
        <Rangs joueurs={joueurs} scores={s.scores} />
      </aside>
    </div>
  );
}

export const DRAW: JeuDef<O> = {
  id: 'draw', nom: 'DrawBuzz', logo: ['Draw', 'Buzz'], emoji: '🎨', min: 3, rejoint: true,
  accroche: 'À tour de rôle, une personne dessine sur son téléphone. Le dessin apparaît en direct ici : le premier buzz répond !',
  regles: ['L\'artiste choisit un mot parmi trois : 1, 2 ou 3 points selon la difficulté.', 'Pas de lettres, pas de chiffres, et on ne parle pas.', 'Tu as trouvé ? Buzze, puis réponds à voix haute. L\'artiste dit si c\'est bon.', 'Mauvaise réponse : 8 secondes sans buzzer.', 'Bonne réponse : l\'artiste et la personne qui a trouvé gagnent les points du mot.'],
  defaut: { tours: 2, temps: 90, oeuvres: true },
  Options: ({ o, set, joueurs }) => <>
    <Segments titre={`Dessins par personne${joueurs > 1 ? ` (${joueurs * o.tours} en tout)` : ''}`} choix={[[1, '1'], [2, '2'], [3, '3']]} v={o.tours} set={(tours) => set({ ...o, tours })} />
    <Segments titre="Temps par dessin" choix={[[60, '1 min'], [90, '1 min 30'], [120, '2 min']]} v={o.temps} set={(temps) => set({ ...o, temps })} />
    <Segments titre="Films, séries et jeux vidéo" choix={[['oui', 'Avec'], ['non', 'Sans']]} v={o.oeuvres ? 'oui' : 'non'} set={(x) => set({ ...o, oeuvres: x === 'oui' })} />
  </>,
  Partie,
};
