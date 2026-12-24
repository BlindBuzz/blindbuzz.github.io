// Le grand écran d'une diapo : on attend les téléphones, la partie se joue, le classement repart vers Ouizz.
import { useEffect, useMemo, useRef, useState } from 'react';
import { JEUX_APERO } from '../apero/jeux';
import { typoPartout, type Joueur } from '../apero/core';
import { majeurOk, oublierParties, setMajeurOk } from '../apero/store';
import { filtersFor } from '../appMode';
import { buzzSound, couperSon, sfx } from '../audio';
import { loadBank } from '../bank';
import { BankGate } from '../components/BankGate';
import { HostGame } from '../game/engine';
import { pickTracks } from '../generate';
import { lireJeu, ecrireJeu } from '../jeux/commun';
import { JEUX, Table, type Lance } from '../jeux/PageJeu';
import { Entree, Partie as PartieApero } from '../pages/Apero';
import { Stage } from '../pages/Host';
import { filtresQuizz, quizzDe } from '../quizz';
import { room, useRoom } from '../room';
import type { Bank, BlindTest } from '../types';
import { cleGardee } from './etat';
import { infosDe, type Infos } from './infos';
import { envoyer } from './pont';
import { lignesDePartie, lireConfig, type ConfigIntegree, type DepuisOuizz, type JoueurIntegre } from './protocole';

type Init = Extract<DepuisOuizz, { t: 'init'; role: 'partie' }>;
const Souci = ({ texte }: { texte: string }) => <div className="app"><div className="page narrow center"><div className="big-emoji">🤷</div><h2>{texte}</h2><p className="muted">Passe à la suite du quiz, ou modifie cette diapo dans l'éditeur.</p></div></div>;

export default function Partie({ init, joueurs }: { init: Init; joueurs: JoueurIntegre[] }) {
  const config = useMemo(() => lireConfig(init.config), [init]);
  const infos = config && infosDe(config);
  if (!config || !infos) return <Souci texte="Aucun jeu n'est choisi pour cette diapo" />;
  return <BankGate><Salle init={init} config={config} infos={infos} joueurs={joueurs} /></BankGate>;
}

function Salle({ init, config, infos, joueurs }: { init: Init; config: ConfigIntegree; infos: Infos; joueurs: JoueurIntegre[] }) {
  const [b, setB] = useState<Bank | null>(null);
  const jt = 'o' in config;
  useState(() => { if (init.muet) couperSon(true); });
  useEffect(() => {
    // banque gardée d'avant l'arrivée de ces jeux : on la redemande une fois
    void loadBank().then((d) => ((jt ? d.jeux?.pop : config.jeu === 'apero' ? d.apero : config.jeu === 'quizz' ? d.quizz : true) ? d : loadBank(true))).then(setB);
  }, [jt, config]);
  useEffect(() => { room.ouvrir({ local: init.local, pin: init.pin, impose: true }); return () => room.pause(); }, [init]);

  // quelqu'un retiré du quiz sort aussi du jeu
  const avant = useRef(joueurs);
  useEffect(() => {
    for (const j of avant.current) if (!joueurs.some((x) => x.pid === j.pid)) room.kick(j.pid);
    avant.current = joueurs;
  }, [joueurs]);

  if (!b) return <div className="app"><div className="page center muted">Chargement du jeu…</div></div>;
  if (config.jeu === 'apero') return <Apero cle={init.cle} config={config} infos={infos} b={b} joueurs={joueurs} />;
  if (!('o' in config)) return <Buzz cle={init.cle} config={config} infos={infos} b={b} joueurs={joueurs} />;
  return <JeuTel cle={init.cle} config={config} infos={infos} b={b} joueurs={joueurs} />;
}

// ---------- BlindBuzz, TimeBuzz, QuizzBuzz ----------
type Props<C> = { cle: string; config: C; infos: Infos; b: Bank; joueurs: JoueurIntegre[] };

function Buzz({ cle, config, infos, b, joueurs }: Props<Extract<ConfigIntegree, { jeu: 'blind' | 'time' | 'quizz' }>>) {
  const [game, setGame] = useState<HostGame | null>(null);
  const [vide, setVide] = useState(false);
  const lancer = (reprise?: ReturnType<typeof HostGame.saved>) => {
    sfx.unlock();
    const quizz = config.jeu === 'quizz' ? quizzDe(b) : null;
    const pioche = quizz?.tracks ?? b.tracks;
    const byId = quizz?.byId ?? new Map(b.tracks.map((t) => [t.id, t]));
    const filtres = config.jeu === 'quizz' ? filtresQuizz(config.themes, config.niveaux) : config.filtres && filtersFor(config.filtres, config.jeu);
    const pistes = config.jeu === 'quizz' ? undefined : config.pistes?.filter((id) => byId.has(id));
    const ids = reprise?.trackIds ?? (pistes?.length ? pistes : filtres ? pickTracks(pioche, filtres, config.nombre || 10).tracks.map((t) => t.id) : []);
    if (!ids.length) { setVide(true); return; }
    const test: BlindTest = { id: cle, name: config.nom, trackIds: ids, settings: config.reglages, gen: filtres && !pistes?.length ? { filters: filtres, count: ids.length } : undefined, createdAt: 0, updatedAt: 0 };
    const v = room.view();
    if (reprise) room.absorber(reprise.players);
    const g = new HostGame(test, byId, pioche, {
      pin: v.pin, local: v.local, trackIds: ids, transport: room.attacher(), players: room.presents(), remoteKey: room.remoteKey, quizz: quizz ?? undefined,
      restore: reprise && { ...reprise, pin: v.pin, remoteKey: room.remoteKey },
    });
    g.onSfx = (k, pid) => (k === 'buzz' ? buzzSound(pid) : sfx[k]());
    // en équipes, chacun choisit d'abord la sienne sur son téléphone : l'animateur lance ensuite
    if (!reprise && !test.settings.teams) g.start();
    setGame(g);
  };
  useEffect(() => {
    if (!game) return;
    let dit = false;
    const fin = game.subscribe((v) => {
      if (v.pub.phase === 'end' && !dit) { dit = true; envoyer({ t: 'fin', cle, lignes: lignesDePartie(v.pub) }); }
    });
    return () => { fin(); game.destroy(); };
  }, [game, cle]);
  // page de l'animateur rechargée en pleine partie : on la reprend, en pause
  const pret = useRoom().statut === 'active';
  const repris = useRef(false);
  useEffect(() => {
    if (!pret || repris.current) return;
    repris.current = true;
    const g = HostGame.saved(cle);
    if (g) lancer(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pret]);
  if (vide) return <Souci texte={config.jeu === 'quizz' ? 'Aucune question ne correspond à ce choix' : 'Aucune musique ne correspond à ce choix'} />;
  return game ? <Stage game={game} /> : <Attente infos={infos} joueurs={joueurs} lancer={() => lancer()} />;
}

// ---------- jeux à téléphones ----------
const CLE = cleGardee('buzzik.jeu.partie');
function JeuTel({ cle, config, infos, b, joueurs }: Props<Extract<ConfigIntegree, { o: Record<string, unknown> }>>) {
  const x = JEUX[config.jeu];
  const [l, setL] = useState<Lance | null>(() => { const g = lireJeu<Lance>(CLE); return g?.n === cle ? g : null; });
  const garder = (n: Lance) => { setL(n); ecrireJeu(CLE, n); };
  const actif = useRoom().statut === 'active';
  useEffect(() => { if (actif) room.annoncer({ nom: x.nom, emoji: x.emoji }); }, [actif, x]);
  if (!b.jeux) return <Souci texte="Le jeu n'a pas pu être chargé" />;
  if (l) return <Table x={x} l={l} b={b} garder={garder} quitter={() => {}} rejouer={() => {}} assez />;
  return <Attente infos={infos} joueurs={joueurs} lancer={(presents) => { sfx.unlock(); garder({ jeu: config.jeu, n: cle, at: Date.now(), joueurs: presents, o: { ...x.defaut, ...config.o } }); }} />;
}

// ---------- ApéroBuzz ----------
function Apero({ cle, config, infos, b, joueurs }: Props<Extract<ConfigIntegree, { jeu: 'apero' }>>) {
  const marque = cleGardee('buzzik.apero.cle');
  const [l, setL] = useState<Joueur[] | null>(() => { const g = lireJeu<{ cle: string; joueurs: Joueur[] }>(marque); return g?.cle === cle ? g.joueurs : null; });
  const [ok, setOk] = useState(majeurOk);
  const c = useMemo(() => b.apero && typoPartout(b.apero), [b]);
  const x = JEUX_APERO.find((g) => g.id === config.mini);
  if (!x || !c) return <Souci texte="Les cartes n'ont pas pu être chargées" />;
  if (!ok) return <Entree onOk={(sansAlcool) => { if (sansAlcool) config.r.unite = 'points'; setMajeurOk(); setOk(true); }} />;
  if (l) return <PartieApero x={x} joueurs={l} r={config.r} c={c} terminer={() => envoyer({ t: 'suite', cle })} />;
  return <Attente infos={infos} joueurs={joueurs} lancer={(presents) => { sfx.unlock(); oublierParties(); ecrireJeu(marque, { cle, joueurs: presents }); setL(presents); }} />;
}

// ---------- avant de jouer : les règles, pendant que les téléphones arrivent ----------
/** Tout le monde est là : la partie se lance presque tout de suite (demande de Gabin, 24/12/2026) */
const DEPART_S = 3;
/** Un téléphone n'arrive pas : on ne bloque pas les autres plus longtemps */
const PATIENCE_MS = 20_000;
function Attente({ infos, joueurs, lancer }: { infos: Infos; joueurs: JoueurIntegre[]; lancer: (presents: Joueur[]) => void }) {
  const v = useRoom();
  const la = v.players.filter((p) => p.on);
  const presents: Joueur[] = la.map((p) => ({ id: p.pid, name: p.name, emoji: p.emoji }));
  const attendus = joueurs.filter((j) => j.on !== false || la.some((p) => p.pid === j.pid));
  const assez = presents.length >= infos.min;
  const complets = assez && attendus.every((j) => la.some((p) => p.pid === j.pid));
  const [stop, setStop] = useState(false);
  const [reste, setReste] = useState(DEPART_S);
  const [assezAttendu, setAssezAttendu] = useState(false);
  useEffect(() => {
    if (!assez) { setAssezAttendu(false); return; }
    const t = window.setTimeout(() => setAssezAttendu(true), PATIENCE_MS);
    return () => clearTimeout(t);
  }, [assez]);
  const auto = (complets || (assez && assezAttendu)) && !stop;
  useEffect(() => {
    if (!auto) { setReste(DEPART_S); return; }
    const t = window.setInterval(() => setReste((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, [auto]);
  const parti = useRef(false);
  const go = () => { if (parti.current) return; parti.current = true; lancer(presents); };
  useEffect(() => { if (auto && reste <= 0) go(); });
  const manque = infos.min - presents.length;
  return (
    <div className="app in-attente" data-integre="attente">
      <div className="in-emoji pop">{infos.emoji}</div>
      <h1>{infos.titre}</h1>
      <p className="in-details">{[...(infos.jeu !== infos.titre ? [infos.jeu] : []), ...infos.details].join(' · ')}</p>
      <ul className="in-regles">{infos.regles.map((t) => <li key={t}>{t}</li>)}</ul>
      <div className="chips in-joueurs">{attendus.map((j) => { const ok = la.some((p) => p.pid === j.pid); return <span key={j.pid} className={`ap-att ${ok ? 'ok' : ''}`}>{j.emoji} {j.name}{ok ? '' : '…'}</span>; })}</div>
      <div className="ap-actions">
        <button className="btn btn-primary btn-huge" disabled={!assez} onClick={go}>▶ {auto ? `C'est parti (${Math.max(0, reste)})` : 'Commencer'}</button>
        {auto && <button className="btn btn-big" onClick={() => setStop(true)}>⏸ Attendre</button>}
      </div>
      <p className="muted">{manque > 0 ? `Il faut au moins ${infos.min} téléphone${infos.min > 1 ? 's' : ''} connecté${infos.min > 1 ? 's' : ''} pour ce jeu (encore ${manque}).` : complets ? 'Tout le monde est là.' : 'Les téléphones se connectent tout seuls. Tu peux commencer sans les absents.'}</p>
    </div>
  );
}
