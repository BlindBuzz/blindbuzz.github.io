// Dans l'éditeur d'Ouizz : choisir un jeu de BlindBuzz et ses réglages pour une diapo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FAMILLES_APERO } from '../apero/jeux';
import { lireReglages, majeurOk, setMajeurOk } from '../apero/store';
import { filtersFor, settingsFor } from '../appMode';
import { CATEGORY_LIST, DIFFICULTIES, loadBank, useBank } from '../bank';
import { JEUX as ONGLETS, type Id } from '../components/AppSwitch';
import { BankGate } from '../components/BankGate';
import { AnneeCarte } from '../components/AnneeCarte';
import { ChoixEpreuves } from '../components/Epreuves';
import { QuizzThemes } from '../components/QuizzThemes';
import { SettingsForm } from '../components/SettingsForm';
import { ThemeBrowser } from '../components/ThemeBrowser';
import { matches, parseRequest } from '../generate';
import { reglesDe } from '../jeux/commun';
import { JEUX } from '../jeux/PageJeu';
import { Entree, ReglagesApero } from '../pages/Apero';
import { garderChoix, garderReglagesQuizz, lireReglagesQuizz, nomPartie, quizzDe } from '../quizz';
import { importTests, lastSettings, listTests } from '../storage';
import { familiesFor, type Theme } from '../themes';
import { isTime, MODE_LISTEN, type Difficulty, type Filters, type GameSettings } from '../types';
import { infosDe, resumeDe } from './infos';
import { envoyer } from './pont';
import { lireConfig, reglagesJeu, type ConfigIntegree, type JeuTel } from './protocole';

type C<J> = Extract<ConfigIntegree, { jeu: J }>;
const valider = (config: ConfigIntegree) => { const i = infosDe(config); if (i) envoyer({ t: 'choix', config, resume: resumeDe(i) }); };

export default function Choix({ depart }: { depart: unknown }) {
  const config = useMemo(() => lireConfig(depart), [depart]);
  // l'ordre du site, avec « Avant ou après ? » (chez lui, un bouton de TimeBuzz) comme un jeu à part
  const onglets = useMemo(() => { const l: { id: Id | 'avant'; nom: string; emoji: string; aide: string }[] = [...ONGLETS]; l.splice(2, 0, { id: 'avant', nom: JEUX.avant.nom, emoji: JEUX.avant.emoji, aide: JEUX.avant.accroche }); return l; }, []);
  const [jeu, setJeu] = useState<Id | 'avant'>(config?.jeu ?? 'blind');
  const ici = config?.jeu === jeu ? config : null;
  useEffect(() => { window.scrollTo(0, 0); }, [jeu]);
  return (
    <BankGate>
      <div className="app in-choix">
        <div className="toolbar"><div className="app-tabs" role="tablist" aria-label="Choisir le jeu">{onglets.map((o) => (
          <button key={o.id} role="tab" aria-selected={jeu === o.id} className={`app-tab ${jeu === o.id ? 'on' : ''}`} title={o.aide} onClick={() => setJeu(o.id)}><span>{o.emoji}</span> {o.nom}</button>))}</div></div>
        <div className="page col" key={jeu} data-jeu={jeu}>
          <p className="muted in-aide">{onglets.find((o) => o.id === jeu)?.aide}</p>
          {jeu === 'blind' || jeu === 'time' ? <Musiques jeu={jeu} config={ici as C<'blind' | 'time'> | null} />
            : jeu === 'quizz' ? <Questions config={ici as C<'quizz'> | null} />
            : jeu === 'apero' ? <Aperos config={ici as C<'apero'> | null} />
            : <Telephones jeu={jeu} config={ici as C<JeuTel> | null} />}
        </div>
      </div>
    </BankGate>
  );
}

/** Barre collée en bas : ce qui est choisi, et le bouton qui l'envoie dans la diapo */
function Barre({ config, note }: { config: ConfigIntegree | null; note?: string }) {
  const i = config && infosDe(config);
  return (
    <div className="qz-barre in-barre">
      <div className="grow"><b>{i ? `${i.emoji} ${i.titre}` : 'Choisis un jeu'}</b><small className="muted">{[...(i?.details ?? []), ...(i && i.min > 1 ? [`dès ${i.min} joueurs`] : []), ...(note ? [note] : [])].join(' · ')}</small></div>
      <button className="btn btn-primary btn-big" disabled={!i} onClick={() => config && valider(config)}>✅ Mettre dans la diapo</button>
    </div>
  );
}

// ---------- BlindBuzz et TimeBuzz ----------
const NOMBRES = [5, 10, 15, 20, 30];
const MELANGE: Filters = { categories: CATEGORY_LIST.filter((c) => c !== 'autre'), difficulties: [], keywords: [] };

function Musiques({ jeu, config }: { jeu: 'blind' | 'time'; config: C<'blind' | 'time'> | null }) {
  const { bank } = useBank();
  const tracks = useMemo(() => bank?.tracks ?? [], [bank]);
  const [nombre, setNombre] = useState(config?.nombre ?? 10);
  const [reglages, setReglages] = useState<GameSettings>(() => config?.reglages ?? reglagesJeu(jeu, settingsFor(lastSettings(), jeu)));
  const [niveaux, setNiveaux] = useState<Difficulty[]>(() => (config?.filtres?.difficulties.length ? config.filtres.difficulties : config ? [1, 2, 3] : [1, 2]));
  const [choix, setChoix] = useState<{ nom: string; filtres?: Filters; pistes?: string[] }>(() => (config ? { nom: config.nom, filtres: config.filtres, pistes: config.pistes } : { nom: 'Un peu de tout', filtres: MELANGE }));
  const [texte, setTexte] = useState('');
  const [tests, setTests] = useState(listTests);
  const fichier = useRef<HTMLInputElement>(null);
  const adapt = useCallback((f: Filters) => filtersFor(f, jeu), [jeu]);
  const families = useMemo(() => familiesFor(jeu === 'time'), [jeu]);

  const filtres = choix.filtres && { ...choix.filtres, difficulties: niveaux.length === 3 ? [] : niveaux };
  const n = useMemo(() => (filtres ? tracks.filter((t) => matches(t, adapt(filtres))).length : choix.pistes?.length ?? 0), [filtres && JSON.stringify(filtres), tracks, adapt, choix]); // eslint-disable-line react-hooks/exhaustive-deps
  const pret: ConfigIntegree | null = n ? { jeu, nom: choix.nom, nombre: Math.min(nombre, n), filtres, pistes: choix.pistes, reglages: reglagesJeu(jeu, reglages) } : null;
  const chercher = () => {
    if (!texte.trim()) return;
    const r = parseRequest(texte, tracks);
    if (/\d+ ?(musiques?|extraits?|morceaux|titres?|chansons?)/i.test(texte)) setNombre(r.count);
    setNiveaux(r.filters.difficulties.length ? r.filters.difficulties : [1, 2, 3]);
    setChoix({ nom: texte.trim().slice(0, 60), filtres: r.filters });
  };
  const miens = tests.filter((t) => isTime(t.settings) === (jeu === 'time') && t.trackIds.length);

  // le blind test de l'année : un clic et il est dans la diapo (tous les niveaux, le nombre de musiques affiché)
  const annee = (t: Theme) => valider({ jeu, nom: t.name, nombre: Math.min(nombre, tracks.filter((x) => matches(x, t.filters)).length), filtres: t.filters, reglages: reglagesJeu(jeu, reglages) });
  return (
    <>
      {jeu === 'blind' && <AnneeCarte tracks={tracks} onChoisir={annee} dansOuizz={`un clic et ${nombre} chansons vont dans la diapo`} />}
      <div className="card glass in-options">
        <div><h3>Musiques</h3><div className="seg">{NOMBRES.map((x) => <button key={x} className={`seg-btn ${nombre === x ? 'on' : ''}`} aria-pressed={nombre === x} onClick={() => setNombre(x)}>{x}</button>)}</div></div>
        <div><h3>Niveaux</h3><div className="chips">{([1, 2, 3] as Difficulty[]).map((d) => {
          const on = niveaux.includes(d);
          return <button key={d} aria-pressed={on} className={`chip-btn ${on ? 'on' : ''}`} onClick={() => { const l = ([1, 2, 3] as Difficulty[]).filter((x) => (x === d ? !on : niveaux.includes(x))); if (l.length) setNiveaux(l); }}>{DIFFICULTIES[d].label}</button>;
        })}</div></div>
        {jeu === 'blind' && <div><h3>Pour répondre</h3><div className="seg">{([['buzzer', '🔴 Buzzer'], ['ecrit', '⌨️ Écrit']] as const).map(([m, nom]) => <button key={m} className={`seg-btn ${reglages.mode === m ? 'on' : ''}`} aria-pressed={reglages.mode === m} onClick={() => setReglages({ ...reglages, mode: m, listenTime: reglages.mode === m ? reglages.listenTime : MODE_LISTEN[m] })}>{nom}</button>)}</div></div>}
      </div>
      <form className="gen-form" onSubmit={(e) => { e.preventDefault(); chercher(); }}>
        <input className="input input-big" placeholder="Décris ce que tu veux : « films et séries des années 90 »" value={texte} onChange={(e) => setTexte(e.target.value)} />
        <button className="btn btn-big" disabled={!texte.trim() || !tracks.length}>Chercher</button>
        <button type="button" className="btn btn-big" onClick={() => setChoix({ nom: 'Un peu de tout', filtres: MELANGE })}>🎲 Un peu de tout</button>
      </form>
      <ThemeBrowser families={families} tracks={tracks} adapt={adapt} onPlay={(t) => setChoix({ nom: t.name, filtres: t.filters })} />
      <details className="card glass"><summary>⚙️ Réglages de la partie (durées, points, équipes…)</summary><SettingsForm value={reglages} onChange={setReglages} /></details>
      <details className="card glass" open={!!miens.length}><summary>💿 Un de mes blind tests BlindBuzz</summary>
        <p className="muted small">Sur BlindBuzz, clique 📤 Exporter sur ton blind test, puis importe ici le fichier obtenu.</p>
        <div className="chips">{miens.map((t) => <button key={t.id} className={`chip-btn ${choix.pistes?.join() === t.trackIds.join() ? 'on' : ''}`} onClick={() => { setChoix({ nom: t.name, pistes: t.trackIds }); setReglages(reglagesJeu(jeu, t.settings)); }}>{t.name} <small>{t.trackIds.length}</small></button>)}
          <button className="chip-btn" onClick={() => fichier.current?.click()}>📥 Importer un fichier</button></div>
        <input ref={fichier} type="file" accept=".json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { await importTests(f).catch(() => 0); setTests(listTests()); } }} />
      </details>
      <Barre config={pret} note={n ? `${n.toLocaleString('fr-FR')} musiques possibles` : 'aucune musique ne correspond'} />
    </>
  );
}

// ---------- QuizzBuzz ----------
function Questions({ config }: { config: C<'quizz'> | null }) {
  const { bank } = useBank();
  const quizz = quizzDe(bank);
  const [reglages, setReglages] = useState(() => config?.reglages ?? reglagesJeu('quizz', { ...lireReglagesQuizz(), epreuves: ['buzz'], tournoi: false }));
  useState(() => garderChoix(config ? { themes: config.themes, niveaux: config.niveaux, nombre: config.nombre || 10 } : { themes: [], niveaux: [1, 2, 3], nombre: 10 }));
  const maj = (r: GameSettings) => { setReglages(r); garderReglagesQuizz(r); };
  if (!quizz) return <p className="muted center">Chargement des questions…</p>;
  return (
    <>
      <ChoixEpreuves reglages={reglages} sansFin={false} onChange={(p) => maj({ ...reglages, ...p })} />
      <details className="card glass"><summary>⚙️ Réglages de la partie (durées, équipes…)</summary><SettingsForm value={reglages} onChange={maj} /></details>
      <QuizzThemes quizz={quizz} bouton="✅ Mettre dans la diapo" onJouer={(c) => valider({ jeu: 'quizz', nom: nomPartie(quizz, c.themes), nombre: c.nombre || 10, themes: c.themes, niveaux: c.niveaux, reglages: reglagesJeu('quizz', reglages) })} />
    </>
  );
}

// ---------- jeux à téléphones ----------
function Telephones({ jeu, config }: { jeu: JeuTel; config: C<JeuTel> | null }) {
  const x = JEUX[jeu];
  const { bank } = useBank();
  const [o, setO] = useState<object>(() => ({ ...x.defaut, ...config?.o }));
  useEffect(() => { if (bank && !bank.jeux?.pop) void loadBank(true); }, [bank]);
  if (!bank?.jeux) return <p className="muted center">{bank ? 'Ce jeu n\'a pas pu être chargé. Recharge la page.' : 'Chargement du jeu…'}</p>;
  return (
    <>
      <div className="card glass jx-options"><x.Options o={o} set={setO} joueurs={8} c={bank.jeux} /></div>
      <ul className="ap-aide">{reglesDe(x, o).map((t) => <li key={t}>{t}</li>)}</ul>
      <Barre config={{ jeu, o: o as Record<string, unknown> }} />
    </>
  );
}

// ---------- ApéroBuzz ----------
function Aperos({ config }: { config: C<'apero'> | null }) {
  const [ok, setOk] = useState(majeurOk);
  const [r, setR] = useState(() => config?.r ?? lireReglages());
  const [mini, setMini] = useState(config?.mini ?? '');
  if (!ok) return <Entree onOk={(sansAlcool) => { if (sansAlcool) setR({ ...r, unite: 'points' }); setMajeurOk(); setOk(true); }} />;
  return (
    <>
      <p className="muted small">Ces mini-jeux n'ont pas de score final : à la fin, tu choisis toi-même qui gagne les points dans Ouizz.</p>
      <section className="card glass"><ReglagesApero r={r} setR={setR} /></section>
      {FAMILLES_APERO.map((f) => <section key={f.nom} className="ap-famille"><h2>{f.nom}</h2><div className="ap-grille">{f.jeux.map((g) => (
        <button key={g.id} className={`ap-jeu-c ${mini === g.id ? 'on' : ''}`} aria-pressed={mini === g.id} onClick={() => setMini(g.id)}><span className="ap-jeu-e">{g.emoji}</span><b>{g.nom}</b><small>{g.accroche}</small><em>dès {g.min} personnes</em></button>))}</div></section>)}
      <Barre config={mini ? { jeu: 'apero', mini, r } : null} />
    </>
  );
}
