import { useMemo } from 'react';
import { BUT_SUITE, EPREUVES, minutage, planEpreuves, pointsSuite, TOUTES } from '../game/epreuves';
import type { PubPlayer, PubSerie, PubState } from '../net/protocol';
import type { Epreuve, GameSettings } from '../types';
import { Ring, useNow } from './common';
import { Burst, cssVars } from './fx';

// QuizzBuzz : écrans des trois épreuves, partagés par le grand écran et les téléphones (`petit`).

const joueur = (pub: PubState, pid?: string) => pub.players.find((p) => p.pid === pid);
export const Nom = ({ p }: { p?: PubPlayer }) => <span className="qz-nom">{p?.emoji} {p?.name ?? '…'}</span>;
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Accueil : quelles épreuves jouer (au moins une) */
export function ChoixEpreuves({ reglages, sansFin, onChange }: { reglages: GameSettings; sansFin: boolean; onChange: (e: Epreuve[]) => void }) {
  const plan = planEpreuves(reglages.epreuves, sansFin);
  return (
    <div className="col">
      <h2>🎬 Les épreuves</h2>
      <div className="qz-epreuves">
        {TOUTES.map((e) => {
          const on = plan.includes(e);
          return (
            <button key={e} aria-pressed={on} disabled={sansFin} className={`qz-epreuve ${on ? 'on' : ''}`}
              onClick={() => { const l = TOUTES.filter((x) => (x === e ? !on : plan.includes(x))); if (l.length) onChange(l); }}>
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
      {!me && <p className="muted slide-up">{d.detail}</p>}
      {duel && <div className="qz-duel pop">{duel.map((p, i) => <span key={p?.pid ?? i}>{i > 0 && <i>contre</i>}<Nom p={p} /></span>)}</div>}
      {duel && me && <p className="qz-role">{pub.duel!.includes(me) ? '🔥 Tu es dans le face à face !' : 'Les meilleurs scores s\'affrontent. Regarde le grand écran.'}</p>}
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
