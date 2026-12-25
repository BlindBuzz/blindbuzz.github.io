import { useMemo } from 'react';
import { CAP_TOURNOI, CAPS, BUT_SUITE, EPREUVES, minutage, planEpreuves, pointsSuite, TOUTES } from '../game/epreuves';
import type { PubPlayer, PubSerie, PubState } from '../net/protocol';
import type { Epreuve, GameSettings } from '../types';
import { Ring, useNow } from './common';
import { Burst, cssVars } from './fx';

// QuizzBuzz : écrans des trois épreuves, partagés par le grand écran et les téléphones (`petit`).

const joueur = (pub: PubState, pid?: string) => pub.players.find((p) => p.pid === pid);
export const Nom = ({ p }: { p?: PubPlayer }) => <span className="qz-nom">{p?.emoji} {p?.name ?? '…'}</span>;
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Accueil : partie classique (épreuves au choix, au moins une) ou tournoi (les trois, avec des éliminés) */
export function ChoixEpreuves({ reglages, sansFin, onChange }: { reglages: GameSettings; sansFin: boolean; onChange: (r: Partial<GameSettings>) => void }) {
  const tournoi = !!reglages.tournoi && !sansFin;
  const plan = planEpreuves(tournoi ? TOUTES : reglages.epreuves, sansFin);
  return (
    <div className="col">
      <h2>🎬 La partie</h2>
      <div className="seg" role="group" aria-label="Type de partie">
        <button type="button" aria-pressed={!tournoi} className={`seg-btn ${tournoi ? '' : 'on'}`} onClick={() => onChange({ tournoi: false })}>🎲 Partie classique</button>
        <button type="button" aria-pressed={tournoi} disabled={sansFin} className={`seg-btn ${tournoi ? 'on' : ''}`} onClick={() => onChange({ tournoi: true })}>🏆 Tournoi</button>
      </div>
      <p className="muted small qz-aide">{tournoi ? "Les trois épreuves d'affilée. À la fin de chacune, les derniers sortent et les compteurs repartent à zéro. Les deux meilleurs s'affrontent dans le face à face final. Dès 2 joueurs, idéal à partir de 4." : 'Tout le monde joue du début à la fin. Choisis les épreuves :'}</p>
      {tournoi && (
        <div className="qz-cap">
          <b>🎯 Qualifié d'office au buzz à partir de</b>
          <div className="seg" role="group" aria-label="Points pour être qualifié d'office">
            {[...new Set([...CAPS, reglages.capTournoi ?? CAP_TOURNOI])].sort((a, b) => a - b).map((c) => {
              const on = c === (reglages.capTournoi ?? CAP_TOURNOI);
              return <button key={c} type="button" aria-pressed={on} className={`seg-btn ${on ? 'on' : ''}`} onClick={() => onChange({ capTournoi: c })}>{c ? `${c} pts` : 'Sans cap'}</button>;
            })}
          </div>
        </div>
      )}
      <div className="qz-epreuves">
        {TOUTES.map((e) => {
          const on = plan.includes(e);
          return (
            <button key={e} aria-pressed={on} disabled={sansFin || tournoi} className={`qz-epreuve ${on ? 'on' : ''}`}
              onClick={() => { const l = TOUTES.filter((x) => (x === e ? !on : plan.includes(x))); if (l.length) onChange({ epreuves: l }); }}>
              <span className="qz-ep-rang">{on ? plan.indexOf(e) + 1 : ''}</span>
              <span className="qz-ep-e">{EPREUVES[e].emoji}</span><b>{EPREUVES[e].nom}</b><small>{EPREUVES[e].regle}</small>
            </button>
          );
        })}
      </div>
      {sansFin && <p className="muted small qz-aide">Une partie sans fin (∞) se joue seulement au buzz.</p>}
    </div>
  );
}

/** « Épreuve 2 sur 3 : 4 à la suite » */
export function AnnonceEpreuve({ pub, me }: { pub: PubState; me?: string }) {
  const e = pub.epreuve!;
  const d = EPREUVES[e.id];
  const duel = pub.duel?.map((pid) => joueur(pub, pid));
  return (
    <div className={`qz-annonce ${me ? 'petit' : ''}`}>
      {e.n > 1 && <div className="qz-annonce-k slide-in">Épreuve {e.k + 1} sur {e.n}</div>}
      <div className="qz-annonce-e drop-big">{d.emoji}</div>
      <h1 className="zoom-in">{d.nom}</h1>
      <p className="slide-up">{d.regle}</p>
      {pub.tournoi && <EnjeuTournoi pub={pub} me={me} />}
      {!me && <p className="muted slide-up">{d.detail}</p>}
      {duel && <div className="qz-duel pop">{duel.map((p, i) => <span key={p?.pid ?? i}>{i > 0 && <i>contre</i>}<Nom p={p} /></span>)}</div>}
      {duel && me && !pub.tournoi && <p className="qz-role">{pub.duel!.includes(me) ? '🔥 Tu es dans le face à face !' : 'Les meilleurs scores s\'affrontent. Regarde le grand écran.'}</p>}
    </div>
  );
}

// ---------- 4 à la suite ----------

export function Grille({ pub, onChoisir, me }: { pub: PubState; onChoisir?: (i: number) => void; me?: string }) {
  const g = pub.grille!;
  const now = useNow(200);
  const p = joueur(pub, g.pid);
  const choisi = g.choix !== undefined ? g.themes[g.choix] : undefined;
  if (choisi) {
    return (
      <div className={`qz-annonce ${me ? 'petit' : ''}`}>
        <div className="qz-annonce-k"><Nom p={p} /> a choisi</div>
        <div className="qz-annonce-e drop-big">{choisi.emoji}</div>
        <h1 className="zoom-in">{choisi.titre}</h1>
        <p>{me && me === g.arbitre ? '⚖️ Prépare-toi : tu vas vérifier les réponses.' : 'Prêt ?'}</p>
      </div>
    );
  }
  const left = pub.pausedLeft ?? Math.max(0, pub.deadline - now);
  return (
    <div className={`qz-choix ${me ? 'petit' : ''}`}>
      <h1>{me === g.pid ? 'Choisis ton thème !' : <><Nom p={p} />, choisis ton thème !</>}</h1>
      <div className="qz-mini-grille">
        {g.themes.map((t, i) => (
          <button key={i} className={`qz-mini stagger-fade ${t.pris ? 'pris' : ''}`} style={cssVars({ '--i': i })} disabled={!!t.pris || !onChoisir} onClick={() => onChoisir?.(i)}>
            <span>{t.emoji}</span><b>{t.titre}</b>{t.pris && <small>{joueur(pub, t.pris)?.name}</small>}
          </button>
        ))}
      </div>
      {!me && <Ring left={left} total={pub.dur} size={96} />}
    </div>
  );
}

/** Les 4 marches : réussies d'affilée en ce moment, meilleure série en contour */
export function Marches({ s }: { s: PubSerie }) {
  return (
    <div className="qz-marches">
      {Array.from({ length: BUT_SUITE }, (_, i) => (
        <span key={i} className={`${i < s.suite ? 'ok' : ''} ${i < s.mieux ? 'mieux' : ''} ${i === s.suite ? 'ici' : ''}`}>{i + 1}</span>
      ))}
    </div>
  );
}

export function Dernier({ s }: { s: PubSerie }) {
  if (!s.dernier) return <div className="qz-dernier" />;
  return <div key={s.n} className={`qz-dernier ${s.dernier.ok ? 'ok slide-up' : 'non slide-up'}`}>{s.dernier.ok ? '✅' : '❌ C\'était'} <b>{s.dernier.r}</b></div>;
}

export function Bilan({ pub, petit }: { pub: PubState; petit?: boolean }) {
  const s = pub.serie!;
  const p = joueur(pub, s.pid);
  return (
    <div className={`qz-annonce ${petit ? 'petit' : ''}`}>
      {s.mieux >= BUT_SUITE && <Burst fixed count={44} x="50%" y="38%" spread={petit ? 170 : 320} />}
      <div className="qz-annonce-k"><Nom p={p} /> · {s.emoji} {s.titre}</div>
      <h1 className="zoom-in">{s.mieux >= BUT_SUITE ? '🔥 4 à la suite !' : s.mieux ? `${s.mieux} à la suite` : 'Aucune bonne réponse'}</h1>
      <div className={`my-result ${s.pts ? 'good fx-good' : 'bad pop'}`}>{s.pts ? `+${pluriel(s.pts, 'point')}` : '0 point'}</div>
      <Dernier s={s} />
    </div>
  );
}

/** Rappel du barème : « 1 · 3 · 6 · 10 » */
export const BaremeSuite = () => <small className="muted">Meilleure série : {[1, 2, 3, 4].map((n) => `${n} = ${pluriel(pointsSuite(n), 'pt')}`).join(', ')}</small>;

// ---------- face à face ----------

/** La question se lit mot à mot, à la vitesse d'une voix ; elle s'arrête net dès que quelqu'un buzze */
export function QuestionLue({ pub, offset = 0, petit }: { pub: PubState; offset?: number; petit?: boolean }) {
  const now = useNow(60);
  const l = pub.lecture!;
  const cle = l.indices.join('\n');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mots = useMemo(() => minutage(l.indices), [cle]);
  const avance = pub.phase === 'listen' && pub.pausedLeft === undefined ? Math.max(0, now + offset - pub.now) : 0;
  const lus = mots.filter((m) => m.t <= l.ecoule + avance);
  const dernier = lus[lus.length - 1]?.indice ?? 0;
  return (
    <div className={`qz-lue ${petit ? 'petit' : ''}`} data-mots={lus.length}>
      {l.indices.map((_, i) => {
        const m = lus.filter((x) => x.indice === i);
        // téléphone : seulement l'indice en cours, pour que le buzzer ne bouge pas
        if (!m.length || (petit && i !== dernier)) return null;
        return <p key={i} className={i === dernier ? 'ici' : ''}>{m.map((x, j) => <span key={j} className="qz-mot">{x.mot} </span>)}</p>;
      })}
    </div>
  );
}

/** Ce que vaut un buzz maintenant : 4, 3, 2 ou 1 */
export function PointsDuel({ pub }: { pub: PubState }) {
  const pts = pub.lecture!.points;
  return (
    <div className="qz-points">
      {[4, 3, 2, 1].map((n) => <span key={n} className={n === pts ? 'ici' : n > pts ? 'perdu' : ''}>{n}{n === pts && <small>pt{n > 1 ? 's' : ''}</small>}</span>)}
    </div>
  );
}

// ---------- tournoi ----------

/** Sortie du tournoi, ou arrivée trop tard : cette personne regarde */
export const horsCourse = (pub: PubState, pid: string) => !!pub.tournoi && pub.phase !== 'lobby' && !pub.tournoi.enCourse.includes(pid);
/** A atteint le cap de points : place assurée, ne buzze plus jusqu'à la fin de l'épreuve */
export const qualifie = (pub: PubState, pid: string) => !!pub.tournoi?.qualifies?.includes(pid);
/** Dans la zone rouge : ne passerait pas si l'épreuve s'arrêtait maintenant */
export const enDanger = (pub: PubState, p: PubPlayer) => !!pub.tournoi && pub.tournoi.places < pub.tournoi.enCourse.length && pub.tournoi.enCourse.includes(p.pid) && p.rank > pub.tournoi.places && !qualifie(pub, p.pid);

const continuent = (n: number) => (n > 1 ? `les ${n} meilleurs scores continuent` : 'le meilleur score gagne le tournoi');

/** Annonce d'une épreuve : combien de personnes restent, combien passeront */
function EnjeuTournoi({ pub, me }: { pub: PubState; me?: string }) {
  const t = pub.tournoi!, n = t.enCourse.length, finale = pub.epreuve!.k === pub.epreuve!.n - 1;
  if (me && horsCourse(pub, me)) return <p className="qz-role">{pub.epreuve!.id === 'suite' ? '⚖️ Tu ne joues plus, mais tu peux être arbitre : garde ton téléphone\u00a0!' : '👀 Tu ne joues plus. Regarde le grand écran.'}</p>;
  return <p className="qz-role slide-up">🏆 {finale ? 'La finale : le meilleur score gagne le tournoi\u00a0!' : t.places < n ? `${n} en course : ${continuent(t.places)}.` : `À ${n}, personne ne sort ici : les points comptent pour la suite.`}{t.cap && <><br />🎯 À {t.cap} points, tu es qualifié d'office et tu ne buzzes plus.</>}</p>;
}

const Liste = ({ pub, pids }: { pub: PubState; pids: string[] }) => <>{pids.map((pid, i) => <span key={pid}>{i > 0 && (i === pids.length - 1 ? ' et ' : ', ')}<Nom p={joueur(pub, pid)} /></span>)}</>;

/** Fin d'une épreuve : qui continue, qui sort, ou barrage en cas d'égalité */
export function VerdictTournoi({ pub, me }: { pub: PubState; me?: string }) {
  const t = pub.tournoi!, b = t.barrage;
  const petit = me ? 'petit' : '';
  if (b) {
    const reste = `${pluriel(b.places, 'place')} à prendre`;
    return (
      <div className={`qz-annonce ${petit}`}>
        <div className="qz-annonce-e drop-big">⚡</div>
        <h1 className="zoom-in">Barrage !</h1>
        {me && <p className="qz-role">{b.pids.includes(me) ? '🔥 Tu joues ta place : prépare ton buzzer\u00a0!' : b.surs.includes(me) ? '✅ Ta place est assurée.' : horsCourse(pub, me) ? '👀 Regarde le grand écran.' : '⏳ Ton score ne suffit pas cette fois.'}</p>}
        <p className="slide-up">Égalité entre <Liste pub={pub} pids={b.pids} /></p>
        <p className="muted slide-up">{reste} : la première bonne réponse au buzz {b.places > 1 ? 'en prend une' : 'la prend'}.</p>
      </div>
    );
  }
  const sortis = t.sortis ?? [];
  if (me) {
    const sort = sortis.includes(me), dehors = horsCourse(pub, me);
    return (
      <div className="qz-annonce petit">
        <div className="qz-annonce-e drop-big">{sort ? '👋' : dehors ? '👀' : '✅'}</div>
        <h1 className="zoom-in">{sort ? "Ton tournoi s'arrête ici" : dehors ? 'Tu regardes' : 'Tu continues !'}</h1>
        <p className="muted">{sort || dehors ? 'Garde ton téléphone : tu peux devenir arbitre, et envoyer des réactions.' : sortis.length ? 'Les compteurs repartent à zéro.' : 'Personne ne sort : tu gardes tes points.'}</p>
      </div>
    );
  }
  const lignes = pub.players.filter((p) => t.enCourse.includes(p.pid) || sortis.includes(p.pid));
  return (
    <div className="qz-verdict">
      <h1 className="zoom-in">{sortis.length ? `${pluriel(t.enCourse.length, 'place')} pour la suite` : 'Personne ne sort !'}</h1>
      <div className="qz-verdict-liste">
        {lignes.map((p, i) => {
          const sort = sortis.includes(p.pid);
          return <div key={p.pid} className={`qz-verdict-ligne stagger-fade ${sort ? 'sort' : 'passe'}`} style={cssVars({ '--i': i })}><Nom p={p} /><small>{pluriel(p.score, 'point')}</small><b>{sort ? '👋 Sort du tournoi' : '✅ Continue'}</b></div>;
        })}
      </div>
      <p className="muted">{sortis.length ? 'Les compteurs repartent à zéro.' : "Les points sont gardés pour l'épreuve suivante."}</p>
    </div>
  );
}

/** Fin du tournoi : ce qu'on écrit à la place des points */
export function placeTournoi(pub: PubState, pid: string, long = false): string {
  const e = pub.tournoi?.elimines.find((x) => x.pid === pid);
  return pub.tournoi?.enCourse.includes(pid) ? (pub.tournoi.enCourse.length === 1 ? 'Victoire !' : 'En course') : !e ? 'Hors tournoi' : e.k === 2 ? 'En finale' : long ? `Jusqu'à l'épreuve ${e.k + 1}` : `Épreuve ${e.k + 1}`;
}
