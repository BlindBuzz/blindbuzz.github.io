import { useEffect, useState } from 'react';
import { AppSwitch } from '../components/AppSwitch';
import { EMOJIS, go, Modal, QR, usePhoneBaseUrl } from '../components/common';
import { sfx } from '../audio';
import { loadBank } from '../bank';
import { hasard, MOODS, typoPartout, type Joueur, type Reglages } from '../apero/core';
import type { Contenu } from '../apero/contenu';
import { FAMILLES_APERO, JEUX_APERO, type Jeu } from '../apero/jeux';
import { ecrireJoueurs, ecrireReglages, lireJoueurs, lireReglages, majeurOk, setMajeurOk, useEcranAllume } from '../apero/store';
import { uid } from '../storage';

// ApéroBuzz : #/apero = accueil des mini-jeux, #/apero/<jeu> = une partie. Tout se joue sur UN seul écran.
export default function AperoPage({ jeu }: { jeu?: string }) {
  const [c, setC] = useState<Contenu | null | undefined>(undefined);
  const [joueurs, setJoueurs] = useState(lireJoueurs);
  const [r, setR] = useState(lireReglages);
  const [ok, setOk] = useState(majeurOk);
  useEffect(() => {
    // liens gardés d'avant l'arrivée d'ApéroBuzz : on redemande la banque une fois
    void loadBank().then((b) => (b.apero ? b : loadBank(true))).then((b) => setC(b.apero ? typoPartout(b.apero) : null));
  }, []);
  const majJ = (l: Joueur[]) => { setJoueurs(l); ecrireJoueurs(l); };
  const majR = (n: Reglages) => { setR(n); ecrireReglages(n); };
  const x = JEUX_APERO.find((g) => g.id === jeu);
  if (!ok) return <Entree onOk={(sansAlcool) => { if (sansAlcool) majR({ ...r, unite: 'points' }); setMajeurOk(); setOk(true); }} />;
  if (c === undefined) return <div className="app"><div className="page center muted">Chargement des jeux…</div></div>;
  if (c === null) return <div className="app"><Haut /><div className="page narrow center"><div className="big-emoji">📡</div><h2>Les cartes n'ont pas pu être chargées</h2><p className="muted">Vérifie la connexion Internet, puis recharge la page.</p><button className="btn btn-primary" onClick={() => location.reload()}>Recharger</button></div></div>;
  if (x && joueurs.length >= x.min) return <Partie key={x.id} x={x} joueurs={joueurs} r={r} c={c} />;
  return <Accueil joueurs={joueurs} setJoueurs={majJ} r={r} setR={majR} manque={x} />;
}

function Haut() {
  return <div className="toolbar"><a className="logo" href="#/apero">Apéro<b>Buzz</b></a><AppSwitch apero /></div>;
}

function Entree({ onOk }: { onOk: (sansAlcool: boolean) => void }) {
  return (
    <div className="app"><Haut />
      <div className="page narrow ap-entree">
        <div className="big-emoji">🍻</div>
        <h1>Apéro<b>Buzz</b></h1>
        <p>Vingt mini-jeux de soirée sur un seul écran. Réservé aux adultes : certaines questions sont osées.</p>
        <p className="muted">Une gorgée reste une petite gorgée. On alterne avec de l'eau, on peut toujours dire non, et personne ne reprend le volant après avoir bu.</p>
        <div className="ap-actions">
          <button className="btn btn-primary btn-big" onClick={() => onOk(false)}>Nous avons tous 18 ans ou plus</button>
          <button className="btn btn-big" onClick={() => onOk(true)}>18 ans ou plus, et sans alcool</button>
        </div>
      </div>
    </div>
  );
}

function Accueil({ joueurs, setJoueurs, r, setR, manque }: { joueurs: Joueur[]; setJoueurs: (l: Joueur[]) => void; r: Reglages; setR: (r: Reglages) => void; manque?: Jeu }) {
  const [nom, setNom] = useState('');
  const [qr, setQr] = useState(false);
  const base = usePhoneBaseUrl();
  const ajouter = () => {
    // plusieurs prénoms d'un coup : « Léa, Tom, Inès »
    const noms = nom.split(/[,;\n]+/).map((n) => n.trim().slice(0, 16)).filter(Boolean);
    const l = [...joueurs];
    for (const n of noms) {
      if (l.length >= 20 || l.some((j) => j.name.toLowerCase() === n.toLowerCase())) continue;
      const libres = EMOJIS.filter((e) => !l.some((j) => j.emoji === e));
      l.push({ id: uid(), name: n, emoji: hasard(libres.length ? libres : EMOJIS) });
    }
    setJoueurs(l); setNom('');
  };
  const jouables = JEUX_APERO.filter((g) => g.min <= joueurs.length);
  const lancer = (g: Jeu) => { sfx.unlock(); go(`/apero/${g.id}`); };
  return (
    <div className="app"><Haut />
      <div className="page">
        <section className="card glass ap-config">
          <h2>Qui joue ?</h2>
          <form className="row" onSubmit={(e) => { e.preventDefault(); ajouter(); }}>
            <input className="input input-big" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Léa, Tom, Inès…" maxLength={200} autoComplete="off" aria-label="Ajouter des joueurs" />
            <button className="btn btn-primary btn-big" disabled={!nom.trim()}>Ajouter</button>
          </form>
          <div className="chips">
            {joueurs.map((j) => <button key={j.id} className="chip-btn ap-j" title={`Retirer ${j.name}`} onClick={() => setJoueurs(joueurs.filter((q) => q.id !== j.id))}>{j.emoji} {j.name} <small>✕</small></button>)}
            {!joueurs.length && <span className="muted">Ajoute au moins deux personnes pour commencer.</span>}
          </div>
          <div className="ap-reglages">
            <div><h3>On joue pour</h3><div className="seg">
              <button className={`seg-btn ${r.unite === 'gorgees' ? 'on' : ''}`} onClick={() => setR({ ...r, unite: 'gorgees' })}>🍺 Gorgées</button>
              <button className={`seg-btn ${r.unite === 'points' ? 'on' : ''}`} onClick={() => setR({ ...r, unite: 'points' })}>🥤 Sans alcool</button></div></div>
            <div><h3>Dosage</h3><div className="seg">{([[1, 'Tranquille'], [2, 'Normal'], [3, 'Costaud']] as const).map(([f, n]) => <button key={f} className={`seg-btn ${r.force === f ? 'on' : ''}`} onClick={() => setR({ ...r, force: f })}>{n}</button>)}</div></div>
            <div><h3>Ambiance</h3><div className="chips">{MOODS.map((m) => {
              const on = r.moods.includes(m.id);
              return <button key={m.id} className={`chip-btn ${on ? 'on' : ''}`} aria-pressed={on} title={m.aide} onClick={() => {
                const l = MOODS.map((q) => q.id).filter((id) => (id === m.id ? !on : r.moods.includes(id)));
                if (l.length) setR({ ...r, moods: l });
              }}>{m.emoji} {m.nom}</button>;
            })}</div></div>
          </div>
        </section>
        {manque && <p className="ap-manque">Pour jouer à « {manque.nom} », il faut au moins {manque.min} personnes.</p>}
        <div className="row ap-raccourcis">
          <button className="btn btn-primary btn-big" disabled={!jouables.length} onClick={() => lancer(hasard(jouables))}>🎲 Un jeu au hasard</button>
          <button className="btn btn-big" onClick={() => setQr(true)}>📱 Jouer sur un téléphone</button>
        </div>
        {FAMILLES_APERO.map((f) => (
          <section key={f.nom} className="ap-famille"><h2>{f.nom}</h2>
            <div className="ap-grille">{f.jeux.map((g) => {
              const bloque = joueurs.length < g.min;
              return <button key={g.id} className="ap-jeu-c" disabled={bloque} onClick={() => lancer(g)}>
                <span className="ap-jeu-e">{g.emoji}</span><b>{g.nom}</b><small>{g.accroche}</small>
                {bloque ? <em>dès {g.min} personnes</em> : g.passe && <em>📱 l'écran circule</em>}
              </button>;
            })}</div>
          </section>
        ))}
        <p className="muted small center">À consommer avec modération. On peut toujours passer son tour.</p>
      </div>
      {qr && <Modal onClose={() => setQr(false)}>
        <h2>Jouer sur un téléphone</h2>
        <p className="muted">Un seul téléphone suffit pour tout le groupe. Scanne, tape le code BlindBuzz une fois, puis ajoute les prénoms.</p>
        <div className="ap-qr"><QR text={`${base}#/apero`} size={210} /></div>
        <button className="btn" onClick={() => setQr(false)}>Fermer</button>
      </Modal>}
    </div>
  );
}

function Partie({ x, joueurs, r, c }: { x: Jeu; joueurs: Joueur[]; r: Reglages; c: Contenu }) {
  const [aide, setAide] = useState(false);
  useEcranAllume();
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="app ap-partie" data-jeu={x.id}>
      <header className="ap-entete">
        <button className="btn btn-sm" onClick={() => go('/apero')}>← Les jeux</button>
        <b>{x.emoji} {x.nom}</b>
        <button className="btn btn-sm" onClick={() => setAide(true)}>Règles</button>
      </header>
      <main className="ap-scene"><x.C joueurs={joueurs} r={r} c={c} /></main>
      {aide && <Modal onClose={() => setAide(false)}><h2>{x.emoji} {x.nom}</h2><ul className="ap-aide">{x.regles.map((t) => <li key={t}>{t}</li>)}</ul><button className="btn btn-primary" onClick={() => setAide(false)}>Compris</button></Modal>}
    </div>
  );
}
