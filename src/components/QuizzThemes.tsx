import { useMemo, useState } from 'react';
import { DIFFICULTIES, normalize } from '../bank';
import { garderChoix, lireChoix, nomPartie, type ChoixQuizz, type Quizz } from '../quizz';
import { INTEGRE } from '../integre/etat';
import type { Difficulty } from '../types';

/** 0 = sans fin (pas dans une diapo Ouizz : le quiz doit pouvoir continuer) */
export const NOMBRES = INTEGRE ? [5, 10, 15, 20, 30] : [10, 20, 30, 50, 0];

/** Choisir un ou plusieurs thèmes, les niveaux et le nombre de questions (accueil de QuizzBuzz et « Changer de thème ») */
export function QuizzThemes({ quizz, bouton, onJouer, onNombre }: { quizz: Quizz; bouton: string; onJouer: (c: ChoixQuizz) => void; onNombre?: (n: number) => void }) {
  const tous = useMemo(() => quizz.familles.flatMap((f) => f.themes), [quizz]);
  const [c, setC] = useState<ChoixQuizz>(() => { const l = lireChoix(); return { ...l, themes: l.themes.filter((id) => tous.some((t) => t.id === id)) }; });
  const [q, setQ] = useState('');
  const maj = (p: Partial<ChoixQuizz>) => { const n = { ...c, ...p }; setC(n); garderChoix(n); if (p.nombre !== undefined) onNombre?.(p.nombre); };
  const basculer = (id: string) => maj({ themes: c.themes.includes(id) ? c.themes.filter((x) => x !== id) : [...c.themes, id] });
  const cherche = normalize(q);
  const dispo = (c.themes.length ? tous.filter((t) => c.themes.includes(t.id)) : tous).reduce((s, t) => s + c.niveaux.reduce((a, d) => a + t.parNiveau[d], 0), 0);
  return (
    <div className="col qz">
      <div className="card glass qz-options">
        <div><h3>Questions de buzz</h3><div className="seg">{NOMBRES.map((n) => <button key={n} className={`seg-btn ${c.nombre === n ? 'on' : ''}`} onClick={() => maj({ nombre: n })}>{n || '∞'}</button>)}</div></div>
        <div><h3>Niveaux</h3><div className="chips">{([1, 2, 3] as Difficulty[]).map((d) => {
          const on = c.niveaux.includes(d);
          return <button key={d} aria-pressed={on} className={`chip-btn qz-n${d} ${on ? 'on' : ''}`} onClick={() => {
            const l = ([1, 2, 3] as Difficulty[]).filter((x) => (x === d ? !on : c.niveaux.includes(x)));
            if (l.length) maj({ niveaux: l });
          }}>{DIFFICULTIES[d].label} · {d} pt{d > 1 ? 's' : ''}</button>;
        })}</div></div>
      </div>
      <div className="theme-head">
        <h2>🎯 Les thèmes <small className="muted">{tous.length}</small></h2>
        <input className="theme-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Chercher un thème (Zelda, histoire…)" />
      </div>
      <p className="muted small qz-aide">Touche un ou plusieurs thèmes pour les mélanger. Aucun choisi : tous les thèmes sont en jeu. Le face à face suit tes thèmes ; « 4 à la suite » a les siens, plus pointus.</p>
      {quizz.familles.map((f) => {
        const l = f.themes.filter((t) => !cherche || normalize(`${t.nom} ${f.nom}`).includes(cherche));
        if (!l.length) return null;
        const plein = f.themes.every((t) => c.themes.includes(t.id));
        return (
          <section key={f.nom} className="qz-famille">
            <div className="theme-family-head"><h3>{f.emoji} {f.nom}</h3>
              <button className="btn btn-sm" onClick={() => maj({ themes: plein ? c.themes.filter((id) => !f.themes.some((t) => t.id === id)) : [...new Set([...c.themes, ...f.themes.map((t) => t.id)])] })}>{plein ? 'Tout enlever' : 'Tout prendre'}</button></div>
            <div className="qz-grille">{l.map((t) => {
              const on = c.themes.includes(t.id);
              return <button key={t.id} aria-pressed={on} className={`qz-theme ${on ? 'on' : ''}`} onClick={() => basculer(t.id)}><span>{t.emoji}</span><b>{t.nom}</b><small>{t.n} questions</small></button>;
            })}</div>
          </section>
        );
      })}
      <div className="qz-barre">
        <div className="grow"><b>{nomPartie(quizz, c.themes)}</b><small className="muted">{dispo} questions possibles</small></div>
        {c.themes.length > 0 && <button className="btn btn-ghost" onClick={() => maj({ themes: [] })}>Effacer</button>}
        <button className="btn btn-primary btn-big" disabled={!dispo} onClick={() => onJouer(c)}>{bouton}</button>
      </div>
    </div>
  );
}
