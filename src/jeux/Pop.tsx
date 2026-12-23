// PopBuzz : une image (ou une devinette) apparaît, tout le monde écrit la réponse le plus vite possible. Autant d'essais qu'on veut.
import { useEffect, useMemo, useRef, useState } from 'react';
import { piocher } from '../apero/store';
import { ids, useQuestion } from '../apero/tel';
import { sfx } from '../audio';
import { demanderImages, imageUrl } from '../bank';
import { useLatest } from '../components/common';
import { room, useRoom } from '../room';
import type { LignePop } from './contenu';
import { Chrono, finChacun, nomDe, pts, Segments, Suite, useEtat, useQuand, type JeuDef, type PartieProps } from './commun';
import { ajouter, type Scores } from './logic';
import { clePop, filtrerPop, formesPop, jugerPop, pointsPop, reservePop, secondes, themePop, themeSuivant, THEMES_POP, type QuestionPop } from './popRegles';

interface O { themes: string[]; niveau: 1 | 2 | 3; duree: number; but: number; egal: boolean; telImage: boolean; montrer: boolean }
interface Trouve { pid: string; ms: number; pts: number }
interface S {
  m: number; q: QuestionPop; suiv: QuestionPop | null; phase: 'q' | 'r';
  /** 0 tant que l'image n'est pas affichée : le chrono ne part qu'après */
  debut: number; fin: number;
  trouves: Trouve[]; rates: { pid: string; v: string; n: number }[]; scores: Scores; vus: string[];
}

/** fichier privé de la question (rien pour un drapeau, un rébus, une devinette) */
const fichierDe = (q?: QuestionPop | null): string | undefined => (q?.l.i?.length ? `covers/pop-${q.l.i[q.im % q.l.i.length]}.jpg` : undefined);
const imageDe = (q: QuestionPop): string | undefined => { const f = fichierDe(q); return q.l.f ? `geo/drapeaux/${q.l.f}.svg` : f && imageUrl(f); };

function Partie({ n, joueurs, o, c, fin }: PartieProps<O>) {
  const tout = useMemo(() => reservePop(c.pop), [c.pop]);
  const formes = useMemo(() => formesPop(tout), [tout]);
  const reserve = useMemo(() => filtrerPop(tout, o.themes, o.niveau), [tout, o.themes, o.niveau]);
  const tirer = (vus: string[], dernier?: string): QuestionPop | null => {
    const libres = reserve.filter((x) => !vus.includes(clePop(x))), t = themeSuivant(libres, dernier);
    const l = t && piocher(`pop.${t}`, libres.filter((x) => x.t === t), (x: LignePop) => `${x.r}|${x.x ?? x.f ?? ''}`);
    return l ? { l, im: Math.floor(Math.random() * 99) } : null;
  };
  const [s, maj] = useEtat<S>(n, () => {
    const q = tirer([]) ?? { l: tout[0], im: 0 }, vus = [clePop(q.l)], suiv = tirer(vus, q.l.t);
    return { m: 0, q, suiv, phase: 'q', debut: 0, fin: 0, trouves: [], rates: [], scores: {}, vus: suiv ? [...vus, clePop(suiv.l)] : vus };
  });
  const salle = useRoom();
  // les liens privés de cette image et de la suivante (déjà là avec la banque locale)
  const [, relire] = useState(0), fic = fichierDe(s.q), ficSuiv = fichierDe(s.suiv);
  useEffect(() => {
    let ici = true;
    void demanderImages([fic, ficSuiv].filter((x) => x !== undefined)).then((neuf) => { if (neuf && ici) relire((x) => x + 1); });
    return () => { ici = false; };
  }, [fic, ficSuiv]);
  const { l } = s.q, visuel = !!(l.f || fic), image = imageDe(s.q), theme = themePop(l.t), titre = l.q ?? theme.q;
  const J = ids(joueurs), gagne = Math.max(0, ...Object.values(s.scores)) >= o.but, derniere = gagne || !s.suiv;
  const trouve = (id: string) => s.trouves.find((t) => t.pid === id);

  /** question suivante ; `sauter` = celle-ci n'a pas pu s'afficher, elle ne compte pas */
  const avancer = (sauter = false) => maj((e) => {
    if (!e.suiv || (e.phase === 'r') === sauter) return e;
    const suiv = tirer(e.vus, e.suiv.l.t);
    return { ...e, m: sauter ? e.m : e.m + 1, q: e.suiv, suiv, phase: 'q', debut: 0, fin: 0, trouves: [], rates: [], vus: suiv ? [...e.vus, clePop(suiv.l)] : e.vus };
  });
  const terminer = () => fin(finChacun(joueurs, s.scores));
  const suite = () => { if (s.phase !== 'r') return; if (derniere) terminer(); else avancer(); };
  const reveler = () => maj((e) => {
    if (e.phase !== 'q' || !e.debut) return e;
    if (e.trouves.length) sfx.good(); else sfx.bad();
    return { ...e, phase: 'r', scores: ajouter(e.scores, Object.fromEntries(e.trouves.map((t) => [t.pid, t.pts]))) };
  });

  // le chrono part quand l'image est vraiment à l'écran ; si elle n'arrive pas, on passe à une autre question
  const partir = () => maj((e) => (e.debut || e.phase !== 'q' ? e : { ...e, debut: Date.now(), fin: Date.now() + o.duree * 1000 }));
  const depart = useLatest(partir), saut = useLatest(() => avancer(true));
  useEffect(() => {
    if (s.debut || s.phase !== 'q') return;
    const t = window.setTimeout(() => (visuel ? saut : depart).current(), visuel ? 7000 : 0);
    return () => clearTimeout(t);
  }, [s.vus.length, s.m, s.debut, s.phase, visuel, image, depart, saut]);
  const prochaine = s.suiv ? imageDe(s.suiv) : undefined;
  useEffect(() => { if (prochaine) new Image().src = prochaine; }, [prochaine]);

  useQuestion(`${n}:${s.m}:${clePop(l)}:${s.phase}`, {
    k: 'pop', titre, joueurs: J, suite: s.phase === 'r' ? (derniere ? 'Voir le podium' : 'Suivante') : undefined,
    pop: { but: o.but, scores: s.scores, trouves: s.trouves.map(({ pid, pts: p }) => ({ pid, pts: p })), texte: l.x, image: o.telImage && image ? image : undefined, ...(s.phase === 'r' ? { rep: l.r, info: l.d } : {}) },
  }, suite);

  // les essais arrivent en direct ; un essai renvoyé par le téléphone (réseau) reçoit le même verdict
  const faits = useRef(new Map<string, { v: 'ok' | 'presque' | 'non'; pts?: number }>());
  const recevoir = useLatest((pid: string, k: number, dit: string) => maj((e) => {
    if (e.phase !== 'q' || !e.debut) return e;
    const cle = `${e.m}:${pid}:${k}`, deja = faits.current.get(cle), t = e.trouves.find((x) => x.pid === pid);
    if (deja || t) { room.avis(pid, k, deja?.v ?? 'ok', deja?.pts ?? t?.pts); return e; }
    const v = jugerPop(e.q.l, dit, formes.get(e.q.l.t)), ms = Date.now() - e.debut;
    const p = v === 'ok' ? pointsPop(ms, e.trouves[0]?.ms, o.egal) : undefined;
    faits.current.set(cle, { v, pts: p });
    room.avis(pid, k, v, p);
    if (p !== undefined) { sfx.found(); return { ...e, trouves: [...e.trouves, { pid, ms, pts: p }] }; }
    return v === 'non' ? { ...e, rates: [...e.rates, { pid, v: dit, n: k }].slice(-7) } : e;
  }));
  useEffect(() => {
    room.surFlux((pid, x) => { if (x.k === 'essai' && typeof x.v === 'string' && x.v.trim() && Number.isFinite(x.n)) recevoir.current(pid, x.n, x.v.trim().slice(0, 60)); });
    return () => room.surFlux(null);
  }, [recevoir]);

  const presents = J.filter((id) => salle.players.find((p) => p.pid === id)?.on);
  useQuand(s.phase === 'q' && presents.length > 0 && presents.every(trouve), reveler);

  const emoji = (id: string) => joueurs.find((j) => j.id === id)?.emoji ?? '🙂';
  const total = (id: string) => (s.scores[id] ?? 0) + (s.phase === 'q' ? trouve(id)?.pts ?? 0 : 0);
  const rangs = [...joueurs].sort((a, b) => total(b.id) - total(a.id));
  const premier = s.trouves[0];
  return (
    <div className="jx-pop">
      <section>
        <div className="jx-manche">Question <b>{s.m + 1}</b> · {theme.emoji} {theme.nom}</div>
        {s.phase === 'q' ? <h1 className="jx-question">{titre}</h1> : <h1 className="jx-question jx-pop-rep"><b className="pop">{l.r}</b>{l.d && <small>{l.d}</small>}</h1>}
        <div className={`jx-pop-scene ${l.t} ${visuel ? '' : 'texte'}`}>
          {image ? <img key={image} src={image} alt="Image à reconnaître" className={l.f ? 'drapeau' : ''} onLoad={partir} onError={() => avancer(true)} />
            : !visuel && <p className={l.t === 'emoji' ? 'rebus' : ''}>{l.x}</p>}
        </div>
        {s.phase === 'q' ? <div className="jx-pop-rates" aria-live="off">{o.montrer && s.rates.map((r) => <span key={`${r.pid}${r.n}`}>{emoji(r.pid)} <s>{r.v}</s></span>)}</div>
          : <div className="jx-bas">
            <p className="jx-verdict-texte">{premier ? `⚡ ${nomDe(joueurs, premier.pid)} a trouvé en ${secondes(premier.ms)}` : "Personne n'a trouvé"}</p>
            <Suite key={s.m} auto={7} onClick={suite}>{derniere ? '🏆 Voir le podium' : 'Suivante'}</Suite>
          </div>}
      </section>
      <aside>
        <div className="jx-pop-chrono">{s.phase === 'q' && s.debut > 0 ? <Chrono key={s.m} fin={s.fin} total={o.duree} onFin={reveler} taille={112} /> : <span className="big-emoji">{s.phase === 'r' ? (premier ? '🎉' : '🙈') : '👀'}</span>}</div>
        <small className="muted">Premier à {pts(o.but)}</small>
        <ol className="jx-pop-rangs">{rangs.map((j) => { const t = trouve(j.id); return (
          <li key={j.id} className={t ? 'plus' : ''}><i style={{ width: `${Math.min(100, (total(j.id) / o.but) * 100)}%` }} /><span>{j.emoji} {j.name}</span>{t && <em>+{t.pts}</em>}<b>{total(j.id)}</b></li>); })}</ol>
        {s.phase === 'q' ? <button className="btn btn-sm btn-ghost" onClick={reveler}>Montrer la réponse</button> : !derniere && <button className="btn btn-sm btn-ghost" onClick={terminer}>Finir la partie ici</button>}
      </aside>
    </div>
  );
}

export const POP: JeuDef<O> = {
  id: 'pop', nom: 'PopBuzz', logo: ['Pop', 'Buzz'], emoji: '🍿', min: 2, rejoint: true,
  accroche: 'Une image apparaît : écris ce que c\'est avant tout le monde.',
  regles: ['Écris ta réponse sur ton téléphone, autant de fois que tu veux : les fautes de frappe sont tolérées.', 'La première bonne réponse rapporte 10 points. Les suivantes rapportent de 9 points à 1 point, selon le retard sur la première.', 'La partie se termine quand quelqu\'un atteint le nombre de points choisi.', 'On peut entrer en cours de partie.'],
  defaut: { themes: [], niveau: 2, duree: 20, but: 100, egal: false, telImage: false, montrer: true },
  Options: ({ o, set, c }) => {
    const l = reservePop(c.pop), n = (t: string) => filtrerPop(l, [t], o.niveau).length;
    const basculer = (t: string) => { const x = o.themes.includes(t) ? o.themes.filter((y) => y !== t) : [...o.themes, t]; set({ ...o, themes: x.length === THEMES_POP.length ? [] : x }); };
    return <>
      <div className="jx-pop-themes"><h3>Thèmes ({filtrerPop(l, o.themes, o.niveau).length} questions)</h3><div className="chips">
        <button className={`chip-btn ${o.themes.length ? '' : 'on'}`} aria-pressed={!o.themes.length} onClick={() => set({ ...o, themes: [] })}>🎲 Tout</button>
        {THEMES_POP.filter((t) => n(t.id)).map((t) => <button key={t.id} className={`chip-btn ${o.themes.includes(t.id) ? 'on' : ''}`} aria-pressed={o.themes.includes(t.id)} onClick={() => basculer(t.id)}>{t.emoji} {t.nom} <small>{n(t.id)}</small></button>)}
      </div></div>
      <Segments titre="Difficulté" choix={[[1, 'Facile'], [2, 'Moyen'], [3, 'Expert']] as const} v={o.niveau} set={(niveau) => set({ ...o, niveau })} />
      <Segments titre="Temps par question" choix={[[10, '10 s'], [15, '15 s'], [20, '20 s'], [30, '30 s']]} v={o.duree} set={(duree) => set({ ...o, duree })} />
      <Segments titre="Premier à" choix={[[50, '50 points'], [100, '100'], [150, '150']]} v={o.but} set={(but) => set({ ...o, but })} />
      <Segments titre="Points" choix={[['vite', 'Plus vite = plus de points'], ['egal', '10 pour tout le monde']]} v={o.egal ? 'egal' : 'vite'} set={(v) => set({ ...o, egal: v === 'egal' })} />
      <Segments titre="L'image" choix={[['ecran', 'Sur le grand écran'], ['tel', 'Aussi sur les téléphones']]} v={o.telImage ? 'tel' : 'ecran'} set={(v) => set({ ...o, telImage: v === 'tel' })} />
      <Segments titre="Mauvaises réponses" choix={[['oui', 'Affichées'], ['non', 'Cachées']]} v={o.montrer ? 'oui' : 'non'} set={(v) => set({ ...o, montrer: v === 'oui' })} />
    </>;
  },
  Partie,
};
