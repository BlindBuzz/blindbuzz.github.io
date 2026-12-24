// La salle de la soirée, côté grand écran : UN code pour toute la soirée, quel que soit le jeu.
// Elle garde la connexion ouverte et la liste des joueurs ; chaque partie (BlindBuzz, TimeBuzz) s'y branche avec `attacher()`
// puis s'en détache ; ApéroBuzz et les jeux de src/jeux y posent des questions avec `poser()`. Les téléphones restent sur la même adresse #/j/<PIN>.
import { useSyncExternalStore } from 'react';
import { normalize } from './bank';
import { cleGardee, INTEGRE } from './integre/etat';
import { lirePoint } from './jeux/carte';
import type { FluxTel, Msg, PriveTel, PubQ, PubRoom, QuestionTel, Verdict } from './net/protocol';
import { openTransport, type NetStatus, type Transport } from './net/transport';

const KEY = cleGardee('buzzik.room');
/** une soirée sans activité depuis 12 h est finie (comme le classement de la soirée) */
export const ROOM_GAP_MS = 12 * 3600_000;
/** hors partie, les téléphones se signalent toutes les 20 s (économie de messages) : absent après 50 s */
export const ROOM_ON_MS = 50_000;
/** pendant une partie ils se signalent toutes les 4 s : on peut reprendre plus vite la place d'un absent */
const RECLAIM_GAME_MS = 8000;
const BEAT_MS = 15_000;
const MAX_JOUEURS = 40;

export interface RoomPlayer { pid: string; name: string; emoji: string; lastSeen: number }
interface RoomS { pin: string; local: boolean; players: RoomPlayer[]; at: number; remoteKey: string; meneur?: string }
/** off = pas de salle ; active = c'est cet onglet qui la tient ; ailleurs = un autre onglet la tient */
export type Statut = 'off' | 'active' | 'ailleurs';
export interface RoomView { statut: Statut; net: NetStatus; pin: string; local: boolean; players: (RoomPlayer & { on: boolean })[]; meneur?: string; enPartie: boolean; q: QuestionPosee | null }
/** la question en cours d'ApéroBuzz, avec les réponses (dans l'ordre d'arrivée) */
export interface QuestionPosee { cle: string; id: string; def: QuestionTel; pv: number; reps: { pid: string; v: string }[] }

const alea = (alphabet: string, n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => alphabet[x % alphabet.length]).join('');
const ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';
const nouveauPin = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

/** Salle de test (onglets du même navigateur) : gardée seulement dans cet onglet, pour ne pas gêner la prochaine vraie soirée */
const magasin = (local: boolean) => (local || INTEGRE ? sessionStorage : localStorage);
/** code à 6 chiffres, ou salle d'une diapo Ouizz (personne ne tape son code) */
const CODE = /^(\d{6}|ouizz-[a-z0-9]{6,20})$/;
function lire(local?: boolean): RoomS | null {
  for (const l of local === undefined ? [true, false] : [local]) {
    try {
      const d = JSON.parse(magasin(l).getItem(KEY) || 'null') as RoomS | null;
      if (d && CODE.test(d.pin) && Array.isArray(d.players) && Date.now() - d.at < ROOM_GAP_MS) return d;
    } catch { /* illisible */ }
  }
  return null;
}
/** Un seul onglet tient la salle. Les salles de test ne gênent pas la vraie. */
const verrou = (s: RoomS) => (s.local || INTEGRE ? `${KEY}:${s.pin}` : KEY);

export class Room {
  private s: RoomS | null = null;
  private statut: Statut = 'off';
  private net: NetStatus = 'connecting';
  private t: Transport | null = null;
  private beat = 0;
  /** la partie branchée sur la salle */
  private jeu: { msg: (m: Msg) => void; status: (s: NetStatus) => void; depuis: number } | null = null;
  private q: QuestionPosee | null = null;
  private apero: PubRoom['jeu'];
  private listeners = new Set<() => void>();
  private vue: RoomView = this.calculer();
  private lacher: (() => void) | null = null;
  private attente: AbortController | null = null;
  /** la demande de verrou qui a donné la salle à cet onglet */
  private prise: object | null = null;
  /** ce que fait le bouton « Suivant » du meneur, pour chaque question posée */
  private suites = new Map<string, () => void>();
  private derniereSuite = 0;
  /** DrawBuzz écoute les traits et les buzz en direct */
  private flux: ((pid: string, x: FluxTel) => void) | null = null;

  constructor(private ouvrirCanal: (pin: string, local: boolean) => Transport = openTransport) {}

  // ---------- pour l'affichage ----------
  subscribe = (cb: () => void) => { this.listeners.add(cb); return () => { this.listeners.delete(cb); }; };
  view = () => this.vue;
  private calculer(): RoomView {
    const now = Date.now();
    return {
      statut: this.statut, net: this.net, pin: this.s?.pin ?? '', local: !!this.s?.local, enPartie: !!this.jeu, q: this.q,
      players: (this.s?.players ?? []).map((p) => ({ ...p, on: now - p.lastSeen < ROOM_ON_MS })), meneur: this.chef(),
    };
  }
  private maj() { this.vue = this.calculer(); this.listeners.forEach((l) => l()); }

  /** le meneur a le bouton « Suivant » sur son téléphone : celui choisi, sinon le premier connecté */
  private chef(): string | undefined {
    const on = (this.s?.players ?? []).filter((p) => Date.now() - p.lastSeen < ROOM_ON_MS);
    return (on.find((p) => p.pid === this.s?.meneur) ?? on[0])?.pid;
  }
  nommerMeneur(pid: string) { if (this.s) { this.s.meneur = pid; this.change(); } }

  // ---------- ouvrir, reprendre, fermer ----------

  /** Page de l'animateur ouverte : on reprend la salle de la soirée s'il y en a une (sauf si un autre onglet la tient déjà). */
  reprendre() {
    if (this.statut !== 'off' || this.attente) return;
    const la = lire();
    if (!la) return;
    if (!navigator.locks) { this.activer(la); return; }
    const a = new AbortController();
    const prise = {};
    this.attente = a;
    // la réponse du navigateur est immédiate si la salle est libre ; sinon elle arrive quand l'autre onglet se ferme
    const t = window.setTimeout(() => { if (this.attente === a) { this.statut = 'ailleurs'; this.maj(); } }, 400);
    void navigator.locks.request(verrou(la), { signal: a.signal }, () => {
      clearTimeout(t);
      if (this.attente !== a) return undefined;
      this.attente = null;
      const s = lire(la.local);
      if (!s) { this.statut = 'off'; this.maj(); return undefined; }
      this.activer(s);
      this.prise = prise;
      return new Promise<void>((ok) => { this.lacher = ok; });
    }).catch(() => { clearTimeout(t); this.perdu(prise); });
  }

  /** Clic « Ouvrir la salle » : garde la salle de la soirée si elle convient, sinon en crée une. */
  ouvrir(opts: { local?: boolean; pin?: string; /** ce code-là et pas un autre (diapo Ouizz) */ impose?: boolean } = {}): RoomView {
    const local = !!opts.local;
    const convient = (s: RoomS | null) => (s && (!opts.impose || s.pin === opts.pin) ? s : null);
    if (this.statut === 'active' && this.s?.local === local && convient(this.s)) return this.vue;
    // passage du mode test à la vraie salle (ou l'inverse) : l'autre reste gardée, sans prévenir personne
    if (this.statut === 'active') this.pause();
    if (!local) try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    // `pin` ne sert que s'il n'y a pas de salle : une partie sauvegardée avant garde alors son code
    const s: RoomS = convient(lire(local)) ?? { pin: opts.pin ?? nouveauPin(), local, players: [], at: Date.now(), remoteKey: alea(ALPHA, 16) };
    this.attente?.abort();
    this.attente = null;
    this.activer(s);
    if (navigator.locks && !this.lacher) {
      // l'animateur l'a demandé ici : on prend la main, même si un autre onglet tenait la salle
      const prise = {};
      void navigator.locks.request(verrou(s), { steal: true }, () => {
        if (this.s !== s || this.statut !== 'active') return undefined;
        this.prise = prise;
        return new Promise<void>((ok) => { this.lacher = ok; });
      }).catch(() => this.perdu(prise));
    }
    return this.vue;
  }

  /** Un autre onglet a pris la salle : celui-ci se tait (sinon les téléphones recevraient deux états contraires) */
  private perdu(prise: object) {
    if (this.prise !== prise || !this.lacher) return; // une ancienne demande annulée n'est pas une éviction
    this.lacher = null;
    this.debrancher();
    this.statut = 'ailleurs';
    this.jeu?.status('offline');
    this.maj();
  }

  private activer(s: RoomS) {
    this.s = s;
    this.statut = 'active';
    this.net = 'connecting';
    const t = this.ouvrirCanal(s.pin, s.local);
    this.t = t;
    t.onMessage((m) => this.recu(m));
    t.onStatus((st) => { if (this.t !== t) return; this.net = st; this.jeu?.status(st); if (st === 'online') this.diffuser(); this.maj(); });
    clearInterval(this.beat);
    this.beat = window.setInterval(() => {
      // PC laissé en veille jusqu'au lendemain : la soirée est finie
      if (!this.jeu && this.s && Date.now() - this.s.at > ROOM_GAP_MS) { this.terminer(); return; }
      this.garder(); this.diffuser(); this.maj(); }, BEAT_MS);
    this.garder();
    this.maj();
  }
  private debrancher() { clearInterval(this.beat); this.t?.close(); this.t = null; }
  private arreter(prevenir: boolean) {
    if (prevenir) this.t?.send({ t: 'closed' });
    const t = this.t;
    this.t = null;
    clearInterval(this.beat);
    // laisse partir le message « soirée finie » avant de couper
    if (prevenir) window.setTimeout(() => t?.close(), 600); else t?.close();
    this.statut = 'off';
    this.q = null;
  }

  /** L'onglet quitte les pages de l'animateur : la salle reste gardée, mais plus personne ne la tient. */
  pause() {
    this.attente?.abort();
    this.attente = null;
    if (this.statut === 'active') { this.garder(); this.arreter(false); }
    this.statut = 'off';
    const l = this.lacher;
    this.lacher = null;
    l?.();
    this.maj();
  }

  /** « Terminer la soirée » : les téléphones sont prévenus, la prochaine salle aura un nouveau code. */
  terminer() {
    if (this.statut !== 'active' || !this.s) return;
    try { magasin(this.s.local).removeItem(KEY); } catch { /* ignore */ }
    this.arreter(true);
    this.s = null;
    const l = this.lacher;
    this.lacher = null;
    l?.();
    this.maj();
  }

  private garder() {
    if (!this.s || this.statut !== 'active') return; // un onglet évincé ne réécrit pas sa vieille copie
    try { magasin(this.s.local).setItem(KEY, JSON.stringify(this.s)); } catch { /* plein */ }
  }

  // ---------- une partie se branche ----------

  get remoteKey() { return this.s?.remoteKey ?? ''; }
  /** Joueurs à mettre tout de suite dans une nouvelle partie (les autres reviendront dès que leur téléphone se réveille) */
  presents(): RoomPlayer[] {
    const now = Date.now();
    return (this.s?.players ?? []).filter((p) => now - p.lastSeen < 10 * 60_000).map((p) => ({ ...p }));
  }
  /** Joueurs d'une partie sauvegardée : la salle doit les reconnaître */
  absorber(l: { pid: string; name: string; emoji: string; lastSeen: number }[]) {
    if (!this.s) return;
    for (const p of l) if (!this.s.players.some((x) => x.pid === p.pid)) this.s.players.push({ pid: p.pid, name: this.libre(p.name), emoji: p.emoji, lastSeen: p.lastSeen });
    this.garder();
    this.maj();
  }

  /** Canal prêté à une partie : même connexion, mais `close()` ne fait que se détacher (les téléphones restent dans la salle). */
  attacher(): Transport {
    const j = { msg: (() => {}) as (m: Msg) => void, status: (() => {}) as (s: NetStatus) => void, depuis: Date.now() };
    this.jeu = j;
    this.q = null;
    this.maj();
    return {
      send: (m) => {
        if (this.jeu !== j) return;
        if (m.t === 'kick') this.oter(m.to);
        this.t?.send(m);
      },
      onMessage: (cb) => { j.msg = cb; },
      onStatus: (cb) => { j.status = cb; const st = this.net; queueMicrotask(() => { if (this.jeu === j) cb(st); }); },
      close: () => { if (this.jeu !== j) return; this.jeu = null; this.change(); },
    };
  }

  // ---------- joueurs ----------

  kick(pid: string) { this.t?.send({ t: 'kick', to: pid }); this.oter(pid); this.jeu?.msg({ t: 'leave', pid }); this.change(); }
  private oter(pid: string) { if (this.s) { this.s.players = this.s.players.filter((p) => p.pid !== pid); this.garder(); this.maj(); } }
  private libre(name: string): string {
    let n = name;
    for (let i = 2; this.s!.players.some((x) => normalize(x.name) === normalize(n)); i++) n = `${name} ${i}`;
    return n;
  }

  private recu(m: Msg) {
    const s = this.s;
    if (!s || this.statut !== 'active') return;
    if (m.t === 'remote' || m.t === 'remote-hello' || m.t === 'remote-report') { this.jeu?.msg(m); return; }
    if (!('pid' in m) || typeof m.pid !== 'string' || !m.pid || m.pid.length > 60) return;
    const now = Date.now();
    s.at = now;
    let p = s.players.find((x) => x.pid === m.pid);
    if (m.t === 'hello' || m.t === 'ping') {
      const name = String(m.name ?? '').trim().slice(0, 16) || 'Joueur';
      if (!p) {
        // même prénom que quelqu'un d'absent : c'est lui qui revient (autre téléphone, navigateur vidé…)
        // (le téléphone demande d'abord « C'est toi ? » ; « non » arrive avec `neuf` et crée « Léa 2 »)
        const seuil = this.jeu && now - this.jeu.depuis > 15_000 ? RECLAIM_GAME_MS : ROOM_ON_MS;
        const absent = m.neuf ? undefined : s.players.find((x) => normalize(x.name) === normalize(name) && now - x.lastSeen > seuil);
        if (absent) { this.t?.send({ t: 'rejoin', to: m.pid, as: absent.pid, emoji: absent.emoji }); return; }
        if (s.players.length >= MAX_JOUEURS) return;
        p = { pid: m.pid, name: this.libre(name), emoji: String(m.emoji ?? '⭐').slice(0, 8), lastSeen: now };
        s.players.push(p);
        this.change();
      } else {
        const revenu = now - p.lastSeen > ROOM_ON_MS;
        p.lastSeen = now;
        // un téléphone qui vient d'arriver a besoin de l'état tout de suite, sans attendre le prochain battement
        if (revenu) this.change(); else if (m.t === 'hello') this.diffuser();
      }
      if (m.t === 'hello') this.envoyerPrive(m.pid);
      // la salle décide des noms : la partie reçoit toujours le nom définitif
      this.jeu?.msg({ ...m, name: p.name, emoji: p.emoji });
      return;
    }
    if (p) p.lastSeen = now;
    if (m.t === 'leave') { this.oter(m.pid); this.jeu?.msg(m); this.change(); return; }
    if (m.t === 'besoin') { if (p) this.envoyerPrive(m.pid); return; }
    if (m.t === 'rep') { if (p) this.repondre(m.pid, String(m.id), String(m.v)); return; }
    if (m.t === 'flux') { if (p && !this.jeu && this.q?.id === m.id && m.x && (!this.q.def.joueurs || this.q.def.joueurs.includes(m.pid))) this.flux?.(m.pid, m.x); return; }
    this.jeu?.msg(m);
  }

  /** DrawBuzz : reçoit les messages en direct de la question en cours (null = plus rien) */
  surFlux(f: ((pid: string, x: FluxTel) => void) | null) { this.flux = f; }
  redemanderTraits(to: string, l: number[]) { if (this.q && !this.jeu) this.t?.send({ t: 'retrait', to, id: this.q.id, l }); }

  /** PopBuzz : verdict d'un essai, pour son téléphone */
  avis(to: string, n: number, v: Verdict, pts?: number) { if (this.q && !this.jeu) this.t?.send({ t: 'avis', to, id: this.q.id, n, v, pts }); }

  // ---------- questions d'ApéroBuzz ----------

  /** Annonce le mini-jeu ouvert (ou rien : les téléphones attendent) */
  annoncer(jeu: PubRoom['jeu']) { this.apero = jeu; if (!jeu) this.q = null; this.change(); }

  /** Pose une question. Même `cle` = la même question mise à jour (les réponses restent) ; autre `cle` = nouvelle question. */
  poser(cle: string, def: QuestionTel) {
    const avant = this.q;
    if (avant && avant.cle === cle) {
      const prive = JSON.stringify(avant.def.prive) !== JSON.stringify(def.prive);
      this.q = { ...avant, def, pv: avant.pv + (prive ? 1 : 0) };
      if (prive) this.envoyerPrives();
    } else {
      this.q = { cle, id: alea(ALPHA, 10), def, pv: 1, reps: [] };
      this.envoyerPrives();
    }
    this.change();
  }

  /** Retire la question, seulement si c'est toujours celle-là (la suivante a pu être posée entre-temps) */
  retirer(cle: string) { if (this.q?.cle === cle) { this.q = null; this.change(); } }
  surSuite(cle: string, f: (() => void) | null) { if (f) this.suites.set(cle, f); else this.suites.delete(cle); }

  private envoyerPrives() { for (const pid of Object.keys(this.q?.def.prive ?? {})) this.envoyerPrive(pid); }
  private envoyerPrive(pid: string) {
    const x: PriveTel | undefined = this.q?.def.prive?.[pid];
    if (this.q && x && !this.jeu) this.t?.send({ t: 'prive', to: pid, id: this.q.id, pv: this.q.pv, x });
  }

  private repondre(pid: string, id: string, v: string) {
    const q = this.q;
    if (!q || q.id !== id || this.jeu) return;
    if (v.startsWith(SUITE)) {
      // appui parti juste avant que l'écran change : il visait le bouton d'avant, on l'ignore
      if (!q.def.suite || v !== appuiSuite(q.def) || this.chef() !== pid || Date.now() - this.derniereSuite < 700) return; // double appui
      this.derniereSuite = Date.now();
      this.suites.get(q.cle)?.();
      return;
    }
    if (q.def.joueurs && !q.def.joueurs.includes(pid)) return;
    if (q.reps.some((r) => r.pid === pid)) return;
    const net = reponseValide(q.def, pid, v);
    if (net === null) return;
    this.q = { ...q, reps: [...q.reps, { pid, v: net }] };
    this.change();
  }

  // ---------- diffusion ----------

  pub(): PubRoom {
    const v = this.calculer();
    let q: PubQ | undefined;
    if (this.q) {
      const { prive, ...reste } = this.q.def;
      q = { ...reste, id: this.q.id, recu: this.q.reps.map((r) => r.pid), pv: this.q.pv, pp: prive ? Object.keys(prive) : undefined };
    }
    return { pin: v.pin, players: v.players.map(({ pid, name, emoji, on }) => ({ pid, name, emoji, on })), meneur: v.meneur, jeu: this.apero, q };
  }
  /** pendant une partie, c'est elle qui envoie son propre état */
  private diffuser() { if (this.s && !this.jeu) this.t?.send({ t: 'room', s: this.pub() }); }
  private prevu = false;
  private change() {
    this.garder();
    this.maj();
    if (this.prevu) return;
    this.prevu = true;
    queueMicrotask(() => { this.prevu = false; this.diffuser(); });
  }
}

export const SUITE = '__suite';
/** L'appui du meneur dit quel bouton il voyait */
export const appuiSuite = (q: { suite?: string; titre: string; sous?: string }) => `${SUITE}:${q.suite}|${q.titre}|${q.sous ?? ''}`;

/** Réponse vérifiée par le grand écran (null = refusée) */
export function reponseValide(def: QuestionTel, pid: string, v: string): string | null {
  const options = def.prive?.[pid]?.options ?? def.options;
  if (options) return (!def.pour || def.pour.includes(pid) || !!def.prive?.[pid]?.options) && options.some((o) => o.v === v) ? v : null;
  if (def.pour && !def.pour.includes(pid)) return null;
  switch (def.k) {
    case 'nombre': return /^([1-9]|10)$/.test(v) ? v : null;
    case 'chrono': { const n = Number(v); return Number.isFinite(n) && n >= 0.4 && n < 300 ? n.toFixed(2) : null; }
    case 'texte': { const s = v.trim().slice(0, def.max ?? 40); return s || null; }
    case 'buzz': return 'buzz';
    case 'carte': return lirePoint(v) ? v : null;
    default: return null;
  }
}

export const room = new Room();
export const useRoom = (): RoomView => useSyncExternalStore(room.subscribe, room.view);
