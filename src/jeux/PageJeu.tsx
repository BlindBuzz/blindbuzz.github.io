// La page commune des jeux à téléphones : salle, réglages, partie, podium. Un jeu = une entrée de JEUX (voir JeuDef).
import { useEffect, useMemo, useState } from 'react';
import type { Joueur } from '../apero/core';
import { useEcranAllume } from '../apero/store';
import { useQuestion } from '../apero/tel';
import { sfx } from '../audio';
import { loadBank } from '../bank';
import { AppSwitch } from '../components/AppSwitch';
import { Confetti, go, Modal, QR, usePhoneBaseUrl } from '../components/common';
import { cssVars } from '../components/fx';
import { SalleAilleurs, SalleBar } from '../components/Salle';
import { INTEGRE } from '../integre/etat';
import { envoyer } from '../integre/pont';
import { lignesDeJeu } from '../integre/protocole';
import { room, useRoom } from '../room';
import { addGame } from '../soiree';
import { uid } from '../storage';
import type { Bank } from '../types';
import { AVANT } from './Avant';
import { BLUFF } from './Bluff';
import { ecrireJeu, lireJeu, reglesDe, type JeuDef, type LigneFin, type Resultat } from './commun';
import type { ContenuJeux } from './contenu';
import { DRAW } from './Draw';
import { GEO } from './Geo';
import { places } from './logic';
import { MIME } from './Mime';
import { POP } from './Pop';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const JEUX = Object.fromEntries([AVANT, BLUFF, DRAW, MIME, GEO, POP].map((j) => [j.id, j])) as unknown as Record<string, JeuDef<any>>;

const CLE = 'buzzik.jeu.partie';
export interface Lance { jeu: string; n: string; at: number; joueurs: Joueur[]; o: unknown; r?: Resultat }
const DUREE = 8 * 3600e3;

export default function PageJeu({ jeu, local }: { jeu: string; local: boolean }) {
  const x = JEUX[jeu];
  const [b, setB] = useState<Bank | null>(null);
  const [pret, setPret] = useState(false);
  const [o, setO] = useState<object>(() => ({ ...x.defaut, ...lireJeu<object>(`buzzik.jeu.o.${jeu}`) }));
  // partie commencée puis page rechargée ou quittée : on propose de la reprendre
  const [l, setL] = useState<Lance | null>(() => { const g = lireJeu<Lance>(CLE); return g && g.jeu === jeu && !g.r && Date.now() - g.at < DUREE ? g : null; });
  const [ouvert, setOuvert] = useState(false);
  const salle = useRoom();
  useEffect(() => {
    // liens gardés d'avant l'arrivée de ces jeux : on redemande la banque une fois
    void loadBank().then((d) => (d.jeux?.pop ? d : loadBank(true))).then((d) => { setB(d.jeux ? d : null); setPret(true); });
  }, []);
  useEffect(() => { if (salle.statut === 'active') room.annoncer({ nom: x.nom, emoji: x.emoji }); }, [salle.statut, x]);
  useEffect(() => () => room.annoncer(undefined), []);
  useEffect(() => { window.scrollTo(0, 0); }, [ouvert]);
  const garder = (n: Lance) => { setL(n); ecrireJeu(CLE, n); };

  const presents: Joueur[] = salle.players.filter((p) => p.on).map((p) => ({ id: p.pid, name: p.name, emoji: p.emoji }));
  const lancer = () => { sfx.unlock(); garder({ jeu, n: uid(), at: Date.now(), joueurs: presents, o }); setOuvert(true); };
  const majO = (n: object) => { setO(n); ecrireJeu(`buzzik.jeu.o.${jeu}`, n); };

  if (!pret) return <div className="app"><div className="page center muted">Chargement du jeu…</div></div>;
  if (!b?.jeux) return <div className="app"><Haut x={x} /><div className="page narrow center"><div className="big-emoji">📡</div><h2>Le jeu n'a pas pu être chargé</h2><p className="muted">Vérifie la connexion Internet, puis recharge la page.</p><button className="btn btn-primary" onClick={() => location.reload()}>Recharger</button></div></div>;
  if (ouvert && l) return <Table key={l.n} x={x} l={l} b={b} garder={garder} quitter={() => setOuvert(false)} rejouer={lancer} assez={presents.length >= x.min} />;
  return <Reglages x={x} c={b.jeux} o={o} setO={majO} local={local} lancer={lancer} presents={presents} reprendre={l && !l.r ? () => { sfx.unlock(); setOuvert(true); } : undefined} />;
}

type Def = JeuDef<object>;
const Haut = ({ x }: { x: Def }) => <div className="toolbar"><a className="logo" href={`#/${x.id}`}>{x.logo[0]}<b>{x.logo[1]}</b></a><AppSwitch page={x.id === 'avant' ? 'time' : x.id} /><span className="spacer" /><SalleBar /></div>;

function Reglages({ x, c, o, setO, local, lancer, presents, reprendre }: { x: Def; c: ContenuJeux; o: object; setO: (o: object) => void; local: boolean; lancer: () => void; presents: Joueur[]; reprendre?: () => void }) {
  const v = useRoom();
  const base = usePhoneBaseUrl();
  const url = `${base}#/j/${v.pin}${v.local ? '?l=1' : ''}`;
  const manque = x.min - presents.length;
  return (
    <div className="app"><Haut x={x} />
      <div className="page jx-page" data-jeu={x.id}>
        <header className="jx-titre"><h1>{x.emoji} {x.logo[0]}<b>{x.logo[1]}</b></h1><p>{x.accroche}</p></header>
        {reprendre && <button className="btn btn-big jx-reprendre" onClick={reprendre}>▶ Reprendre la partie en cours</button>}
        <div className="jx-colonnes">
          <section className="card glass jx-salle">
            {v.statut === 'active' ? <>
              <QR text={url} size={190} />
              <div className="salle-pin">PIN <b>{v.pin}</b></div>
              <small className="muted">{base.replace(/^https?:\/\//, '').replace(/\/$/, '')}</small>
              {v.local && <a className="small" href={url} target="_blank" rel="noreferrer">Mode test : ouvrir un joueur dans un nouvel onglet</a>}
            </> : <>
              <div className="big-emoji">📱</div>
              <p>Ce jeu se joue avec un téléphone par personne.</p>
              <button className="btn btn-primary btn-big" onClick={() => room.ouvrir({ local: local || v.local })}>{v.statut === 'ailleurs' ? 'Reprendre la salle ici' : 'Ouvrir la salle'}</button>
            </>}
          </section>
          <section className="card glass jx-config">
            <div className="chips">{presents.map((j) => <span key={j.id} className="ap-att ok">{j.emoji} {j.name}</span>)}{!presents.length && <span className="muted">En attente des téléphones…</span>}</div>
            <div className="jx-options"><x.Options o={o} set={setO} joueurs={presents.length} c={c} /></div>
            <button className="btn btn-primary btn-big jx-lancer" disabled={manque > 0} onClick={lancer}>▶ Lancer la partie</button>
            {manque > 0 && <p className="muted small">Il faut au moins {x.min} téléphones connectés (encore {manque}).</p>}
            <ul className="ap-aide">{reglesDe(x, o).map((t) => <li key={t}>{t}</li>)}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}

export function Table({ x, l, b, garder, quitter, rejouer, assez }: { x: Def; l: Lance; b: Bank; garder: (l: Lance) => void; quitter: () => void; rejouer: () => void; assez: boolean }) {
  const v = useRoom();
  const [aide, setAide] = useState(false);
  useEcranAllume();
  // celles et ceux qui arrivent en cours de route entrent tout de suite, si le jeu le permet
  const nouveaux = v.players.filter((p) => p.on && !l.joueurs.some((j) => j.id === p.pid));
  const cle = nouveaux.map((p) => p.pid).join();
  useEffect(() => {
    if (x.rejoint && cle && !l.r) garder({ ...l, joueurs: [...l.joueurs, ...nouveaux.map((p) => ({ id: p.pid, name: p.name, emoji: p.emoji }))] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, l.r]);
  const joueurs = l.joueurs;
  const fin = (r: Resultat) => {
    if (l.r) return;
    if (INTEGRE) envoyer({ t: 'fin', cle: l.n, lignes: lignesDeJeu(joueurs, r) }); else addGame(r.soiree);
    garder({ ...l, r });
  };
  return (
    <div className="app ap-partie jx-partie" data-jeu={x.id}>
      <header className="ap-entete">
        {INTEGRE ? <span /> : <button className="btn btn-sm" onClick={quitter}>← Quitter</button>}
        <b>{x.emoji} {x.nom}</b>
        <span className="row">{!INTEGRE && <small className="muted">PIN {v.pin}</small>}<button className="btn btn-sm" onClick={() => setAide(true)}>Règles</button></span>
      </header>
      {!x.rejoint && !l.r && nouveaux.length > 0 && <p className="ap-bandeau">{nouveaux.map((j) => `${j.emoji} ${j.name}`).join(', ')} : dans la prochaine partie.</p>}
      {v.statut === 'off' && !INTEGRE && <p className="ap-bandeau">📱 La salle est fermée. <button className="btn btn-sm" onClick={() => room.ouvrir({ local: v.local })}>Ouvrir la salle</button></p>}
      <main className="ap-scene jx-scene">{l.r ? <Fin n={l.n} r={l.r} joueurs={joueurs} rejouer={assez ? rejouer : undefined} quitter={quitter} /> : <x.Partie n={l.n} joueurs={joueurs} o={l.o as object} c={b.jeux!} tracks={b.tracks} fin={fin} />}</main>
      {v.statut === 'ailleurs' && <SalleAilleurs />}
      {aide && <Modal onClose={() => setAide(false)}><h2>{x.emoji} {x.nom}</h2><ul className="ap-aide">{reglesDe(x, l.o as object).map((t) => <li key={t}>{t}</li>)}</ul><button className="btn btn-primary" onClick={() => setAide(false)}>Compris</button></Modal>}
    </div>
  );
}

function Fin({ n, r, joueurs, rejouer, quitter }: { n: string; r: Resultat; joueurs: Joueur[]; rejouer?: () => void; quitter: () => void }) {
  const rang = useMemo(() => places(Object.fromEntries(r.lignes.map((l) => [l.cle, l.score]))), [r]);
  const [a, b, c] = r.lignes as (LigneFin | undefined)[];
  useQuestion('fin', { k: 'info', titre: a ? `🏆 ${r.lignes.filter((l) => rang[l.cle] === 1).map((l) => l.nom).join(' et ')}` : 'Fin de la partie', joueurs: joueurs.map((j) => j.id), prive: Object.fromEntries(Object.entries(r.mots).map(([id, texte]) => [id, { titre: 'Ton résultat', texte }])), suite: rejouer && 'Rejouer' }, rejouer);
  useEffect(() => { sfx.good(); }, []);
  return (
    <>
      <h1 className="zoom-in">🏆 Fin de la partie !</h1>
      <div className="podium">{[b, a, c].map((p, i) => p && (
        <div key={p.cle} className={`podium-col p${Math.min(3, rang[p.cle])}`} style={cssVars({ '--delay': `${[500, 1100, 0][i]}ms` })}>
          <div className="podium-e">{p.emoji}</div>
          <div className="podium-n" style={p.couleur ? { color: p.couleur } : undefined}>{p.nom}</div>
          <div className="podium-s">{p.texte ?? p.score}</div>
          <div className="podium-block">{rang[p.cle]}</div>
        </div>))}</div>
      {r.lignes.length > 3 && <div className="jx-rangs">{r.lignes.slice(3).map((p) => <span key={p.cle}>{rang[p.cle]}. {p.emoji} {p.nom} <b>{p.texte ?? p.score}</b></span>)}</div>}
      <Confetti after={1200} />
      {INTEGRE ? <div className="ap-actions"><button className="btn btn-primary btn-big" onClick={() => envoyer({ t: 'suite', cle: n })}>▶ Continuer le quiz</button></div> : <div className="ap-actions">
        {rejouer && <button className="btn btn-primary btn-big" onClick={rejouer}>↻ Rejouer</button>}
        <button className="btn btn-big" onClick={quitter}>Changer les réglages</button>
        <button className="btn btn-big" onClick={() => go('/host')}>Un autre jeu</button>
      </div>}
    </>
  );
}
