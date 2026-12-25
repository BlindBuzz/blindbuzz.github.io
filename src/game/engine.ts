import { cleGardee, INTEGRE } from '../integre/etat';
import { acceptedAnswers, bankUrl, checkAnswer, normalize } from '../bank';
import type { MiniTheme, QuestionSuite, Quizz } from '../quizz';
import { pushResult, reportTrack } from '../cloud';
import { roundRate } from '../difficulty';
import { pickGage } from '../gages';
import { markPlayed, matches, moinsJoues, pickTracks, shuffle } from '../generate';
import type { Card, Msg, PubEncore, Phase, PubGage, PubGrille, PubLecture, PubSerie, PubState, PubTournoi, PubWrong, PubYearRes, RemoteCmd, ShownCard, SpecialKind, Verdict } from '../net/protocol';
import { REACTIONS } from '../net/protocol';
import { openTransport, type NetStatus, type Transport } from '../net/transport';
import { addGame } from '../soiree';
import { setTempShared } from '../storage';
import { DEFAULT_SETTINGS, isQuizz, isTime, type BlindTest, type Category, type Epreuve, type Filters, type GameSettings, type Track } from '../types';
import { ageFactor, artistParts, balanceTeams, bonusPoints, drawIds, encoreState, gameMix, leastFilledTeam, parseYear, pickSpecial, replayIds, scaled, specialMult, teamTotals, toggleVote, trackHint, yearPoints, TEAMS, FLASH_MS, type GameMix } from './rules';
import { APRES_LECTURE, BUT_SUITE, CAP_TOURNOI, choisirArbitre, choisirQuestion, classerTournoi, departager, duellistes, dureeLecture, indiceA, MAX_BARRAGE, niveauSuite, placesTournoi, planEpreuves, pointsDuel, pointsSuite, prochainJoueur, TOUTES } from './epreuves';
import { computeTrophies, type Trophy } from './trophies';

/**
 * Moteur de la partie, côté grand écran (il fait autorité : c'est lui qui décide qui a buzzé le premier,
 * qui a trouvé, et qui compte les points). Les téléphones ne font qu'envoyer des actions et afficher l'état reçu.
 *
 * Déroulé d'une musique :
 *   intro (« Musique 3/20 ») -> listen (la musique joue, chrono)
 *     mode buzzer : un joueur buzze -> buzz (musique en pause, il parle, puis regarde la réponse sur son téléphone
 *                   et dit s'il avait bon) -> bon : reveal ; faux : il est bloqué, retour à listen
 *     mode écrit  : chacun tape ses réponses pendant listen (les mauvaises s'affichent à l'écran)
 *   -> reveal (fiche de l'œuvre, la musique continue) -> [scores toutes les N musiques] -> musique suivante … -> end
 */

const INTRO_MS = 2200;
const SCORES_MS = 7000;
const JUDGE_MS = 25000;
const ONLINE_MS = 12000;
const RECLAIM_MS = 8000;
const GUESS_COOLDOWN = 700;
const REACT_COOLDOWN = 800;
const SPECIAL_INTRO_MS = 1600;
const EPREUVE_MS = 9000;
const GRILLE_MS = 30000;
/** thème choisi : 3, 2, 1 avant la première question */
const PRET_MS = 3600;
const BILAN_MS = 7000;
/** tournoi : qui continue, qui sort */
const VERDICT_MS = 11000;
/** tournoi : téléphone muet depuis aussi longtemps à la fin d'une épreuve = la personne est partie */
const PARTI_MS = 45000;
/** l'indice suivant part un peu en avance : il est déjà là quand la lecture y arrive */
const AVANCE_INDICE_MS = 700;
/** « Encore ! » : la fiche ne dure jamais plus que ça, même si l'extrait est très long */
const ENCORE_MAX_MS = 90000;

const newKey = () => {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  const r = new Uint8Array(16);
  crypto.getRandomValues(r);
  return Array.from(r, (n) => a[n % a.length]).join('');
};

interface PlayerS { pid: string; name: string; emoji: string; score: number; lastSeen: number; joinedAt: number; team?: number }
interface Found { pid: string; pts: number; /** ms depuis le début de l'écoute */ ms?: number }
interface RoundHist { trackId: string; category?: Category; theme?: string; found: Found[]; missed?: string[]; wrongs?: { pid: string; text: string; close: boolean }[] }

interface GameS {
  pin: string;
  local: boolean;
  phase: Phase;
  idx: number;
  trackIds: string[];
  players: PlayerS[];
  deadline: number;
  dur: number;
  pausedLeft?: number;
  /** temps d'écoute restant au moment du buzz */
  listenLeft: number;
  blocked: string[];
  buzzer?: { pid: string; stage: 'speak' | 'judge'; deadline: number };
  found: Found[];
  wrongs: PubWrong[];
  /** historique : qui a trouvé quoi (pour le récapitulatif) */
  history: RoundHist[];
  /** l'audio doit (re)partir du début de l'extrait : change à chaque nouvelle musique */
  roundId: number;
  /** manche spéciale de la musique en cours */
  special?: SpecialKind;
  /** clé de la télécommande (jamais dans l'état public) */
  remoteKey: string;
  /** temps d'écoute déjà écoulé (ms) hors segment en cours, et début du segment en cours */
  elapsedBase?: number;
  segStart?: number;
  /** joueurs qui ont déjà touché le bonus artiste sur cette musique */
  bonused?: string[];
  /** joueurs qui ont voté « Encore ! » sur cette musique */
  encore?: string[];
  /** la fiche reste jusqu'à la fin de l'extrait (majorité atteinte) */
  encoreOn?: boolean;
  /** TimeBuzz : l'année donnée par chaque joueur sur cette musique (une seule réponse chacun) */
  guesses?: { pid: string; year: number; ms: number }[];
  /** TimeBuzz : résultats calculés à la révélation, du plus proche au plus loin */
  yearRes?: PubYearRes[];
  trophies?: Trophy[];
  gage?: PubGage;
  /** la partie a déjà été ajoutée au classement de la soirée */
  recorded?: boolean;
  /** QuizzBuzz : les épreuves. `trackIds` = questions du buzz, puis celles du face à face à partir de `nBuzz` */
  qz?: { plan: Epreuve[]; k: number; base: string[]; nBuzz: number; /** l'épreuve est finie, on montre le classement */ fin?: boolean; duel?: string[]; suite?: SuiteS; tournoi?: TournoiS; barrage?: BarrageS; /** questions de barrage déjà posées */ bonus?: string[] };
}

/** Tournoi : `enCourse` absent = première épreuve, tout le monde joue (même quelqu'un qui arrive en retard) */
interface TournoiS { enCourse?: string[]; elimines: { pid: string; k: number }[]; sortis?: string[] }
interface BarrageS { pids: string[]; places: number; surs: string[]; n: number; q?: string }

/** « 4 à la suite » */
interface SuiteS {
  grille: { id: string; pris?: string }[];
  /** joueurs passés, et combien de fois chacun a arbitré */
  faits: string[]; arbitres: Record<string, number>;
  pid: string; arbitre?: string; choix?: number;
  n: number; q?: string; posees: string[]; suite: number; mieux: number;
  dernier?: { r: string; ok: boolean };
  resultats: { pid: string; titre: string; mieux: number; pts: number }[];
}

export interface HostView {
  s: GameS;
  pub: PubState;
  track?: Track;
  nextTrack?: Track;
  net: NetStatus;
}

const SAVE_KEY = cleGardee('buzzik.game');

export class HostGame {
  private s: GameS;
  private t: Transport;
  private net: NetStatus = 'connecting';
  private timer = 0;
  private beat = 0;
  private dirty = false;
  private lastGuess = new Map<string, number>();
  private wrongId = 0;
  private listeners = new Set<(v: HostView) => void>();
  private lastReact = new Map<string, number>();
  private remotes = new Set<string>();
  /** réglages complétés par les valeurs par défaut (anciens blind tests, anciennes sauvegardes) */
  private cfg: GameSettings;
  /** ce que contient la partie (catégories, répliques) : calculé une fois par liste, sert à l'étiquette des musiques */
  private quizz?: Quizz;
  private mix: GameMix = { multiCat: false, hasReplique: false };
  /** effets sonores demandés à l'écran (buzz, bonne réponse…) ; `pid` = qui a buzzé */
  onSfx: (kind: 'buzz' | 'good' | 'bad' | 'found' | 'tick' | 'join', pid?: string) => void = () => {};
  /** réaction emoji d'un joueur (flotte à l'écran) */
  onReact: (pid: string, emoji: string) => void = () => {};

  constructor(
    public test: BlindTest,
    private byId: Map<string, Track>,
    private bank: Track[],
    opts: {
      pin: string; local: boolean; trackIds: string[]; restore?: GameS;
      /** salle de la soirée : canal prêté, joueurs déjà connectés, clé de la télécommande gardée toute la soirée */
      transport?: Transport; players?: { pid: string; name: string; emoji: string; lastSeen: number }[]; remoteKey?: string;
      /** QuizzBuzz : questions longues et mini-thèmes */
      quizz?: Quizz;
    },
  ) {
    this.cfg = { ...DEFAULT_SETTINGS, ...test.settings };
    this.quizz = opts.quizz;
    // TimeBuzz : réponse écrite uniquement (une seule année par joueur), jamais de buzzer
    if (isTime(this.cfg)) this.cfg.mode = 'ecrit';
    if (isQuizz(this.cfg) && this.cfg.tournoi && !test.infinite) this.cfg.teams = 0; // tournoi : chacun pour soi
    this.s = opts.restore ?? {
      pin: opts.pin, local: opts.local, phase: 'lobby', idx: 0, trackIds: opts.trackIds, players: [],
      deadline: 0, dur: 0, listenLeft: 0, blocked: [], found: [], wrongs: [], history: [], roundId: 0, remoteKey: opts.remoteKey || newKey(),
    };
    if (!opts.restore) for (const p of opts.players ?? []) this.s.players.push({ ...p, score: 0, joinedAt: Date.now(), team: this.cfg.teams ? this.nextTeam() : undefined });
    if (opts.restore) {
      // sauvegardes d'avant les équipes / la télécommande : valeurs par défaut
      this.s.remoteKey ||= newKey();
      this.s.history ??= [];
      // les téléphones se reconnectent : personne n'est « parti » pendant la coupure
      if (this.s.qz?.tournoi) for (const p of this.s.players) p.lastSeen = Math.max(p.lastSeen, Date.now() - ONLINE_MS);
      if (this.cfg.teams) for (const p of this.s.players) if (p.team === undefined || p.team >= this.cfg.teams) p.team = this.nextTeam();
      // après un rechargement : on reprend en pause, l'animateur relance quand il est prêt
      if (this.s.phase !== 'lobby' && this.s.phase !== 'end' && this.s.pausedLeft === undefined) {
        this.fold();
        this.s.pausedLeft = Math.max(0, this.s.deadline - Date.now());
      }
    }
    this.mix = this.computeMix();
    this.t = opts.transport ?? openTransport(this.s.pin, this.s.local);
    this.t.onMessage((m) => this.onMsg(m));
    this.t.onStatus((st) => { this.net = st; this.changed(); });
    this.timer = window.setInterval(() => this.tick(), 120);
    this.beat = window.setInterval(() => this.broadcast(), 3000);
  }

  get settings(): GameSettings { return this.cfg; }
  get state() { return this.s; }
  /** adresse de la télécommande : seulement pour l'écran de l'animateur */
  get remoteKey() { return this.s.remoteKey; }
  track(i = this.s.idx): Track | undefined { const b = this.s.qz?.barrage?.q; return this.byId.get(b && i === this.s.idx ? b : this.s.trackIds[i]); }

  subscribe(cb: (v: HostView) => void) {
    this.listeners.add(cb);
    cb(this.view());
    return () => { this.listeners.delete(cb); };
  }

  destroy() {
    clearInterval(this.timer);
    clearInterval(this.beat);
    this.t.close();
    this.listeners.clear();
  }

  // ---------- état public ----------

  private card(t?: Track): Card | undefined {
    if (!t) return undefined;
    if (t.question) return { title: t.title, category: t.category, difficulty: t.difficulty, detail: t.detail, question: t.question, theme: t.franchise, aliases: t.aliases };
    return { title: t.title, category: t.category, difficulty: t.difficulty, year: t.year, song: t.song, artist: t.artist, detail: t.detail, credit: t.credit, cover: t.cover ? bankUrl(t.cover) : undefined };
  }

  /** TimeBuzz : la fiche de l'œuvre sans l'année ni la difficulté */
  private shown(t?: Track): ShownCard | undefined {
    if (!t) return undefined;
    return { title: t.title, category: t.category, song: t.song, artist: t.artist, detail: t.detail, credit: t.credit, cover: t.cover ? bankUrl(t.cover) : undefined };
  }

  private ranked() {
    const now = Date.now();
    const etage = (p: PlayerS) => this.etage(p.pid); // tournoi : l'épreuve atteinte passe avant les points
    const sorted = [...this.s.players].sort((a, b) => etage(b) - etage(a) || b.score - a.score || a.joinedAt - b.joinedAt);
    return sorted.map((p) => ({
      pid: p.pid, name: p.name, emoji: p.emoji, score: p.score,
      rank: 1 + sorted.filter((q) => etage(q) > etage(p) || (etage(q) === etage(p) && q.score > p.score)).length,
      on: now - p.lastSeen < ONLINE_MS,
      team: this.cfg.teams ? p.team ?? 0 : undefined,
    }));
  }

  /** équipe la moins remplie */
  private nextTeam(): number {
    const n = this.cfg.teams || 1;
    const counts = Array.from({ length: n }, () => 0);
    for (const p of this.s.players) if (p.team !== undefined && counts[p.team] !== undefined) counts[p.team]++;
    return leastFilledTeam(counts);
  }

  /** points d'une bonne réponse au buzzer : réglage de la partie, ou niveau de la question en QuizzBuzz (1 / 2 / 3) */
  private valeur(): number {
    const t = this.track();
    if (t?.indices) return pointsDuel(indiceA(t.indices, this.elapsedMs()), t.indices.length);
    if (this.s.qz?.barrage) return 1;
    return isQuizz(this.cfg) ? t?.difficulty ?? 1 : this.settings.pointsRight;
  }

  pub(): PubState {
    const s = this.s;
    const st = this.settings;
    const yr = isTime(st);
    const qz = isQuizz(st);
    const t = this.track();
    const inRound = s.phase === 'intro' || s.phase === 'listen' || s.phase === 'buzz';
    const barrage = s.qz?.barrage;
    return {
      pin: s.pin, title: this.test.name, mode: st.mode, phase: s.phase, idx: barrage ? Math.max(0, barrage.n - 1) : s.idx - this.debutEpreuve(),
      total: this.test.infinite || barrage ? 0 : this.finEpreuve() - this.debutEpreuve(),
      now: Date.now(), deadline: s.deadline, dur: s.dur, pausedLeft: s.pausedLeft,
      players: this.ranked(), teams: st.teams, special: s.phase === 'lobby' || s.phase === 'end' ? undefined : s.special,
      encore: this.encorePub(),
      hint: qz ? undefined : s.phase === 'intro' || s.phase === 'listen' || s.phase === 'buzz' ? trackHint(this.track(), this.mix) : undefined,
      diff: !yr && inRound && !t?.indices ? this.track()?.difficulty : undefined,
      target: yr ? 'annee' : qz ? 'culture' : undefined,
      question: qz && inRound && t ? { theme: t.franchise ?? '', emoji: t.themeEmoji ?? '🧠', text: s.phase === 'intro' || t.indices ? undefined : t.question } : undefined,
      ...(qz ? this.pubEpreuve() : {}),
      tournoi: this.pubTournoi(),
      shown: yr && inRound ? this.shown(this.track()) : undefined,
      answered: yr && (s.phase === 'listen' || s.phase === 'reveal') ? (s.guesses ?? []).map((g) => g.pid) : undefined,
      yearRes: yr && s.phase === 'reveal' ? s.yearRes : undefined,
      blocked: s.blocked, buzzer: s.buzzer, found: s.found.map((f) => ({ pid: f.pid, pts: f.pts })), wrongs: s.wrongs,
      card: s.phase === 'reveal' ? this.card(this.track()) : undefined,
      rules: { pointsRight: this.valeur(), pointsWrong: st.pointsWrong, typedScoring: st.typedScoring, maxPoints: st.maxPoints, answerTime: st.answerTime },
      trophies: s.phase === 'end' ? s.trophies : undefined,
      gage: s.phase === 'end' ? s.gage : undefined,
    };
  }

  /** vote « Encore ! » : seulement pendant la fiche */
  private encorePub(): PubEncore | undefined {
    const s = this.s;
    if (s.phase !== 'reveal' || !this.track()?.audio) return undefined; // pas de musique (objet) : pas de « Encore ! »
    const now = Date.now();
    const online = s.players.filter((p) => now - p.lastSeen < ONLINE_MS).map((p) => p.pid);
    const votes = (s.encore ?? []).filter((pid) => s.players.some((p) => p.pid === pid));
    return { pids: votes, ...encoreState(votes, online), on: !!s.encoreOn };
  }

  /**
   * Le grand écran donne le temps restant de l'extrait (ms) : si une majorité a voté « Encore ! », la fiche reste jusqu'à la fin du fichier.
   * Ne raccourcit jamais la fiche ; plafonné à ENCORE_MAX_MS.
   */
  extendReveal(ms: number) {
    const s = this.s;
    if (s.phase !== 'reveal' || s.encoreOn || !Number.isFinite(ms) || !this.encorePub()?.reached) return;
    const add = Math.min(ENCORE_MAX_MS, Math.max(0, ms) + 400);
    if (s.pausedLeft !== undefined) s.pausedLeft = Math.max(s.pausedLeft, add);
    else s.deadline = Math.max(s.deadline, Date.now() + add);
    s.encoreOn = true;
    this.changed();
  }

  private view(): HostView {
    return { s: this.s, pub: this.pub(), track: this.track(), nextTrack: this.track(this.s.idx + 1), net: this.net };
  }

  private changed() {
    if (this.dirty) return;
    this.dirty = true;
    queueMicrotask(() => {
      this.dirty = false;
      const v = this.view();
      this.listeners.forEach((cb) => cb(v));
      this.t.send({ t: 'state', s: v.pub });
      this.save();
    });
  }

  private broadcast() { this.t.send({ t: 'state', s: this.pub() }); this.listeners.forEach((cb) => cb(this.view())); }

  private gele = false;
  /** Un autre onglet a repris la salle : cette partie s'arrête et ne sauvegarde plus rien (sinon elle écraserait l'autre) */
  geler() {
    if (this.gele) return;
    this.gele = true;
    if (this.s.pausedLeft === undefined) this.togglePause();
  }

  private save() {
    if (this.gele) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ testId: this.test.id, at: Date.now(), s: this.s }));
    } catch { /* plein */ }
  }
  static saved(testId: string): GameS | undefined {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (d && d.testId === testId && Date.now() - d.at < 4 * 3600_000 && d.s.phase !== 'lobby' && d.s.phase !== 'end') return d.s;
    } catch { /* ignore */ }
    return undefined;
  }
  static clearSaved() { localStorage.removeItem(SAVE_KEY); }

  // ---------- déroulé ----------

  private setPhase(phase: Phase, ms: number) {
    this.s.phase = phase;
    this.s.dur = ms;
    this.s.deadline = ms ? Date.now() + ms : 0;
    this.s.pausedLeft = undefined;
    this.changed();
  }

  start() {
    if (this.tournoi && this.s.players.length < 2) return;
    // TimeBuzz : une musique sans année est sautée (retirée de la liste)
    if (isTime(this.cfg)) this.s.trackIds = this.s.trackIds.filter((id) => { const t = this.byId.get(id); return !!t?.year && !t.yearDoubt; });
    if (!this.s.trackIds.length) this.refill();
    if (isQuizz(this.cfg)) this.preparerQuizz();
    if (!this.s.trackIds.length && !this.s.qz) return;
    this.s.idx = 0;
    this.s.history = [];
    this.s.special = undefined;
    this.s.trophies = undefined;
    this.s.gage = undefined;
    this.s.recorded = false;
    this.s.players.forEach((p) => { p.score = 0; });
    if (this.s.qz && this.s.qz.plan.join() !== 'buzz') return this.annoncer();
    this.beginRound();
  }

  private beginRound() {
    const s = this.s;
    s.blocked = [];
    s.buzzer = undefined;
    s.found = [];
    s.wrongs = [];
    s.bonused = [];
    s.encore = [];
    s.encoreOn = false;
    s.guesses = [];
    s.yearRes = undefined;
    s.roundId++;
    this.lastGuess.clear();
    s.special = s.qz?.barrage ? undefined : pickSpecial({
      idx: s.idx, total: this.test.infinite || !this.derniereEpreuve() ? 0 : s.trackIds.length, prevSpecial: !!s.special,
      hasArtist: !!this.track()?.artist, specials: this.settings.specials && !this.enDuel, finalTriple: this.settings.finalTriple, yearGame: isTime(this.cfg) || isQuizz(this.cfg),
    });
    this.setPhase('intro', INTRO_MS + (s.special ? SPECIAL_INTRO_MS : 0));
    this.pushRemoteInfo();
  }

  private startListening() {
    this.s.elapsedBase = 0;
    this.s.segStart = Date.now();
    this.setPhase('listen', this.dureeEcoute());
  }

  /** temps pour buzzer (ms) : le réglage, ou la lecture de la question longue et quelques secondes de plus */
  private dureeEcoute(): number {
    const i = this.track()?.indices;
    return i ? dureeLecture(i) + APRES_LECTURE : this.settings.listenTime * 1000;
  }

  /** temps d'écoute écoulé sur cette musique (ms) : sert aux trophées et à l'extrait éclair */
  elapsedMs(): number {
    const s = this.s;
    let e = s.elapsedBase ?? 0;
    if (s.phase === 'listen' && s.pausedLeft === undefined && s.segStart) e += Date.now() - s.segStart;
    return e;
  }
  /** fige le temps écoulé (avant une pause ou un buzz) */
  private fold() {
    this.s.elapsedBase = this.elapsedMs();
    this.s.segStart = 0;
  }
  /** l'extrait éclair est terminé : la musique ne doit plus jouer pendant l'écoute */
  get flashOver(): boolean { return this.s.special === 'flash' && this.elapsedMs() >= FLASH_MS; }

  private reveal(skipped = false) {
    this.s.buzzer = undefined;
    const t = this.track();
    if (t && isTime(this.cfg) && t.year) this.scoreYears(t);
    if (t) {
      this.s.history.push({
        trackId: t.id, category: t.category, theme: t.question ? t.franchise : undefined, found: [...this.s.found],
        missed: this.settings.mode === 'buzzer' ? [...this.s.blocked] : [],
        wrongs: this.s.wrongs.map((w) => ({ pid: w.pid, text: w.text, close: w.close })),
      });
      markPlayed([t.id]);
      // la difficulté apprend des vraies parties (pas du mode test)
      const rate = isTime(this.cfg) || isQuizz(this.cfg) ? null : roundRate({
        mode: this.settings.mode, players: this.s.players.filter((p) => Date.now() - p.lastSeen < ONLINE_MS).length,
        found: this.s.found.length, listenedMs: this.elapsedMs(), flash: this.s.special === 'flash', skipped,
      });
      if (rate !== null && !this.s.local) pushResult(t.id, rate);
    }
    this.onSfx(this.s.found.length ? 'found' : 'bad');
    this.setPhase('reveal', this.settings.revealTime * 1000);
  }

  /** TimeBuzz : points de chacun selon l'écart avec la vraie année (calculés à la révélation) */
  private scoreYears(t: Track) {
    const s = this.s;
    const year = t.year!;
    const scale = t.category === 'objet' ? ageFactor(year) : 1; // objet ancien = fenêtre plus large
    const res = (s.guesses ?? [])
      .filter((g) => s.players.some((p) => p.pid === g.pid))
      .map((g) => ({ pid: g.pid, guess: g.year, gap: Math.abs(g.year - year), pts: scaled(yearPoints(g.year, year, t.difficulty, this.settings.maxPoints, scale), s.special), ms: g.ms }))
      .sort((a, b) => a.gap - b.gap || a.ms - b.ms);
    for (const r of res) {
      const p = s.players.find((x) => x.pid === r.pid);
      if (p && r.pts > 0) p.score += r.pts;
    }
    // « a trouvé » = a marqué des points (trophées, statistiques de fin)
    s.found = res.filter((r) => r.pts > 0).map((r) => ({ pid: r.pid, pts: r.pts, ms: r.ms }));
    s.yearRes = res.map(({ pid, guess, gap, pts }) => ({ pid, guess, gap, pts }));
  }

  /** Partie infinie : on ajoute des extraits tirés au sort selon les critères */
  private refill() {
    const f = this.test.infinite;
    if (!f) return;
    const used = new Set(this.s.trackIds);
    const ff = isTime(this.cfg) ? { ...f, needYear: true } : f;
    let more = pickTracks(this.bank, ff, 10, used).tracks;
    if (!more.length) more = pickTracks(this.bank, ff, 10, new Set(this.s.trackIds.slice(-5))).tracks; // tout a été joué : on recommence
    this.s.trackIds.push(...more.map((t) => t.id));
  }

  private afterReveal() {
    if (this.s.qz?.barrage) return this.apresBarrage();
    if (this.placesPrises()) return this.finEpreuveCourante();
    if (this.s.qz && this.s.idx + 1 >= this.finEpreuve() && !this.test.infinite) return this.finEpreuveCourante();
    const last = this.s.idx + 1 >= this.s.trackIds.length;
    if (last && this.test.infinite) this.refill();
    if (this.s.idx + 1 >= this.s.trackIds.length) return this.finish();
    const every = this.settings.scoresEvery;
    if (every > 0 && (this.s.idx + 1) % every === 0 && this.s.phase !== 'scores') return this.setPhase('scores', SCORES_MS);
    this.s.idx++;
    this.beginRound();
  }

  private afterScores() {
    const qz = this.s.qz;
    if (qz?.fin) { qz.fin = false; qz.k++; return this.annoncer(); }
    this.s.idx++;
    this.beginRound();
  }

  // ---------- QuizzBuzz : les épreuves (buzz, 4 à la suite, face à face) ----------

  private lectureVue = '';
  private get epreuve(): Epreuve | undefined { return this.s.qz?.plan[this.s.qz.k]; }
  private get enDuel(): boolean { return this.epreuve === 'duel'; }
  private derniereEpreuve() { return !this.s.qz || this.s.qz.k + 1 >= this.s.qz.plan.length; }
  /** première et dernière question (exclue) de l'épreuve en cours, dans `trackIds` */
  private debutEpreuve() { return this.enDuel ? this.s.qz!.nBuzz : 0; }
  private finEpreuve() { return this.epreuve === 'buzz' && this.s.qz!.plan.length > 1 ? this.s.qz!.nBuzz : this.s.trackIds.length; }

  /** Choix des épreuves et tirage des questions du face à face, au lancement */
  private preparerQuizz() {
    const s = this.s;
    const base = s.trackIds;
    let plan = planEpreuves(this.tournoi ? TOUTES : this.cfg.epreuves, !!this.test.infinite);
    const longues = this.quizz?.longues ?? [];
    if (!base.length) plan = plan.filter((e) => e !== 'buzz');
    if (!this.quizz?.suites.length) plan = plan.filter((e) => e !== 'suite');
    if (!longues.length) plan = plan.filter((e) => e !== 'duel');
    if (!plan.length) { s.qz = undefined; return; }
    const buzz = plan.includes('buzz') ? base : [];
    let duel: string[] = [];
    if (plan.includes('duel')) {
      // mêmes thèmes que le buzz, jamais une réponse déjà demandée
      const n = this.cfg.duelQuestions ?? 8;
      const vues = new Set(buzz.map((id) => normalize(this.byId.get(id)?.title ?? '')));
      const f: Filters = { categories: ['quizz'], difficulties: [], keywords: [], tags: this.test.gen?.filters.tags };
      const pris = new Set(longues.filter((t) => vues.has(normalize(t.title))).map((t) => t.id));
      duel = pickTracks(longues, f, n, pris).tracks.map((t) => t.id);
      if (duel.length < n) duel.push(...pickTracks(longues, { ...f, tags: undefined }, n - duel.length, new Set([...pris, ...duel])).tracks.map((t) => t.id));
    }
    s.trackIds = [...buzz, ...duel];
    s.qz = { plan, k: 0, base, nBuzz: buzz.length, tournoi: this.tournoi && plan.length === 3 ? { elimines: [] } : undefined, bonus: [] };
  }

  private enLigne() { const now = Date.now(); return this.s.players.filter((p) => now - p.lastSeen < ONLINE_MS); }

  private annoncer() {
    const qz = this.s.qz!;
    if (this.enDuel && !qz.tournoi) {
      const l = this.enLigne();
      const d = this.cfg.duelTous || this.cfg.teams || qz.plan.length === 1 ? l.map((p) => p.pid) : duellistes(l);
      qz.duel = d.length < l.length ? d : undefined;
    }
    Object.assign(this.s, { idx: this.debutEpreuve(), special: undefined, found: [], blocked: [], buzzer: undefined });
    this.setPhase('epreuve', EPREUVE_MS);
  }

  private entrer() {
    const s = this.s;
    if (this.epreuve === 'suite') {
      s.qz!.suite = { grille: [], faits: [], arbitres: {}, pid: '', n: 0, posees: [], suite: 0, mieux: 0, resultats: [] };
      return this.prochainTour();
    }
    s.idx = this.debutEpreuve();
    this.beginRound();
  }

  /** Fin d'une épreuve : classement puis épreuve suivante, ou fin de la partie */
  private finEpreuveCourante() {
    if (this.s.qz!.tournoi) return this.classer();
    if (this.derniereEpreuve()) return this.finish();
    this.s.qz!.fin = true;
    this.setPhase('scores', SCORES_MS);
  }

  // --- tournoi : les derniers sortent à la fin de chaque épreuve ---

  /** la partie est réglée en tournoi (sans équipes, pas en partie sans fin) */
  get tournoi(): boolean { return isQuizz(this.cfg) && !!this.cfg.tournoi && !this.cfg.teams && !this.test.infinite; }
  private enCourse(): PlayerS[] { const c = this.s.qz?.tournoi?.enCourse; return c ? this.s.players.filter((p) => c.includes(p.pid)) : this.s.players; }
  /** encore en course > sorti à la 3e épreuve > à la 2e > à la 1re > arrivé trop tard pour jouer */
  private etage(pid: string): number {
    const t = this.s.qz?.tournoi;
    return !t?.enCourse || t.enCourse.includes(pid) ? 99 : t.elimines.find((e) => e.pid === pid)?.k ?? -1;
  }
  /** qui a le droit de buzzer en ce moment (absent = tout le monde) */
  private quiJoue(): string[] | undefined {
    const qz = this.s.qz;
    if (qz?.barrage) return qz.barrage.pids;
    const q = this.qualifies();
    if (q.length) return this.enCourse().map((p) => p.pid).filter((pid) => !q.includes(pid));
    return qz?.tournoi ? qz.tournoi.enCourse : this.enDuel ? qz!.duel : undefined;
  }

  /** cap de points de l'épreuve du buzz (0 = pas de cap, ou une autre épreuve) */
  private cap(): number {
    const qz = this.s.qz;
    return qz?.tournoi && this.epreuve === 'buzz' && !qz.barrage ? this.cfg.capTournoi ?? CAP_TOURNOI : 0;
  }
  /** ont atteint le cap : place assurée, et plus le droit de buzzer jusqu'à la fin de l'épreuve */
  private qualifies(): string[] {
    const cap = this.cap();
    return cap > 0 ? this.enCourse().filter((p) => p.score >= cap).map((p) => p.pid) : [];
  }
  /** en jeu : téléphone pas muet depuis trop longtemps, ou place déjà gagnée (on peut poser son téléphone une fois qualifié) */
  private restants(): PlayerS[] {
    const now = Date.now(), tous = this.enCourse(), q = this.qualifies();
    const la = tous.filter((p) => q.includes(p.pid) || now - p.lastSeen < PARTI_MS);
    return la.length ? la : tous;
  }
  /** toutes les places sont prises avant la dernière question : l'épreuve s'arrête */
  private placesPrises(): boolean {
    const n = this.qualifies().length;
    return n > 0 && n >= placesTournoi(this.s.qz!.k, this.restants().length);
  }

  private pubTournoi(): PubTournoi | undefined {
    const s = this.s, t = s.qz?.tournoi, b = s.qz?.barrage;
    if (s.phase === 'lobby') return this.tournoi ? { enCourse: s.players.map((p) => p.pid), places: placesTournoi(0, s.players.length), cap: (this.cfg.capTournoi ?? CAP_TOURNOI) || undefined, elimines: [] } : undefined;
    if (!t) return undefined;
    const enCourse = this.enCourse().map((p) => p.pid);
    return {
      enCourse, places: placesTournoi(s.qz!.k, enCourse.length), cap: this.cap() || undefined, qualifies: this.cap() ? this.qualifies() : undefined, elimines: t.elimines, sortis: s.phase === 'verdict' ? t.sortis : undefined,
      barrage: b && { pids: b.pids, places: b.places, surs: b.surs, n: b.n },
    };
  }

  /** Fin d'une épreuve : qui continue ? Une égalité à la limite se joue au buzz (barrage). */
  private classer() {
    const qz = this.s.qz!, l = this.restants();
    this.s.special = undefined;
    // des départs peuvent réduire le nombre de places : une place gagnée au cap reste gagnée
    const r = classerTournoi(l, Math.max(placesTournoi(qz.k, l.length), this.qualifies().length));
    if (!r.barrage.length) return this.conclure(r.surs);
    qz.barrage = { pids: r.barrage, places: r.places, surs: r.surs, n: 0 };
    this.onSfx('join');
    this.setPhase('verdict', VERDICT_MS);
  }

  private conclure(continuent: string[]) {
    const qz = this.s.qz!, t = qz.tournoi!;
    t.sortis = this.enCourse().map((p) => p.pid).filter((pid) => !continuent.includes(pid));
    t.elimines.push(...t.sortis.map((pid) => ({ pid, k: qz.k })));
    t.enCourse = continuent;
    this.s.special = undefined;
    qz.barrage = undefined;
    if (this.derniereEpreuve() || continuent.length < 2) return this.finish();
    this.onSfx(t.sortis.length ? 'bad' : 'good');
    this.setPhase('verdict', VERDICT_MS);
  }

  private apresVerdict() {
    const qz = this.s.qz!, t = qz.tournoi!;
    if (qz.barrage) return this.questionBarrage();
    // compteurs à zéro ; si personne n'est sorti, les points restent pour l'épreuve suivante
    if (t.sortis?.length) for (const p of this.enCourse()) p.score = 0;
    t.sortis = undefined;
    qz.k++;
    this.annoncer();
  }

  /** réponses déjà entendues dans la partie (toutes épreuves) */
  private entendues(): Set<string> {
    const qz = this.s.qz, u = qz?.suite;
    const vues = new Set([...this.s.trackIds, ...(qz?.bonus ?? [])].map((id) => normalize(this.byId.get(id)?.title ?? '')));
    if (u) for (const g of u.grille) for (const q of this.mini(g.id)?.questions ?? []) if (u.posees.includes(q.id)) vues.add(q.cle);
    return vues;
  }

  private questionBarrage() {
    const qz = this.s.qz!, b = qz.barrage!;
    b.pids = b.pids.filter((pid) => this.s.players.some((p) => p.pid === pid));
    if (b.pids.length <= b.places) return this.conclure([...b.surs, ...b.pids]);
    let q: Track | undefined;
    if (b.n < MAX_BARRAGE + b.surs.length) {
      const vues = this.entendues(), g = this.test.gen?.filters;
      const pool = (this.enDuel ? this.quizz?.longues ?? [] : this.bank).filter((t) => !vues.has(normalize(t.title)));
      const f: Filters = { categories: ['quizz'], difficulties: this.enDuel ? [] : g?.difficulties ?? [], keywords: [], tags: g?.tags };
      q = pickTracks(pool, f, 1).tracks[0] ?? pickTracks(pool, { ...f, tags: undefined }, 1).tracks[0];
    }
    if (!q) return this.conclure([...b.surs, ...departager(b.pids, this.s.history).slice(0, b.places)]);
    b.q = q.id;
    b.n++;
    (qz.bonus ??= []).push(q.id);
    this.beginRound();
  }

  /** la première bonne réponse prend une place */
  private apresBarrage() {
    const b = this.s.qz!.barrage!, pid = this.s.found[0]?.pid;
    if (pid && b.pids.includes(pid)) { b.surs = [...b.surs, pid]; b.pids = b.pids.filter((x) => x !== pid); b.places--; }
    return b.places ? this.questionBarrage() : this.conclure(b.surs);
  }

  /** Face à face : ce qui a été lu jusqu'ici */
  private lecture(): PubLecture | undefined {
    const i = this.track()?.indices;
    if (!i) return undefined;
    const ms = this.elapsedMs();
    return { indices: i.slice(0, indiceA(i, ms + AVANCE_INDICE_MS) + 1), ecoule: ms, points: this.valeur() };
  }

  private pubEpreuve(): Partial<PubState> {
    const s = this.s, qz = s.qz;
    if (!qz || s.phase === 'lobby' || s.phase === 'end') return {};
    const enJeu = s.phase === 'listen' || s.phase === 'buzz';
    return {
      epreuve: { id: this.epreuve!, k: qz.k, n: qz.plan.length },
      duel: this.enDuel || qz.barrage ? this.quiJoue() : undefined,
      lecture: enJeu && this.enDuel ? this.lecture() : undefined,
      grille: s.phase === 'grille' ? this.pubGrille() : undefined,
      serie: s.phase === 'serie' || s.phase === 'bilan' ? this.pubSerie() : undefined,
    };
  }

  // --- 4 à la suite ---

  private mini(id?: string): MiniTheme | undefined { return this.quizz?.suites.find((t) => t.id === id); }
  private get miniEnCours() { const u = this.s.qz?.suite; return u && u.choix !== undefined ? this.mini(u.grille[u.choix]?.id) : undefined; }
  private get questionSuite(): QuestionSuite | undefined { const q = this.s.qz?.suite?.q; return q ? this.miniEnCours?.questions.find((x) => x.id === q) : undefined; }

  private pubGrille(): PubGrille {
    const u = this.s.qz!.suite!;
    return { pid: u.pid, arbitre: u.arbitre, choix: u.choix, themes: u.grille.map((g) => { const t = this.mini(g.id); return { titre: t?.titre ?? '?', emoji: t?.emoji ?? '❓', pris: g.pris }; }) };
  }
  private pubSerie(): PubSerie {
    const u = this.s.qz!.suite!, t = this.miniEnCours, bilan = this.s.phase === 'bilan';
    return {
      pid: u.pid, arbitre: u.arbitre, titre: t?.titre ?? '', emoji: t?.emoji ?? '❓', n: u.n, niveau: this.questionSuite?.niveau ?? 1, suite: u.suite, mieux: u.mieux,
      q: bilan ? undefined : this.questionSuite?.question, dernier: u.dernier, pts: bilan ? pointsSuite(u.mieux) : undefined,
    };
  }

  private prochainTour() {
    const s = this.s, u = s.qz!.suite!;
    const enCourse = this.enCourse();
    const l = this.enLigne().filter((x) => enCourse.includes(x));
    const p = prochainJoueur(l, u.faits);
    if (!p) return this.finEpreuveCourante();
    // une grille pour toute l'épreuve : autant de thèmes que de joueurs + 1 (complétée si quelqu'un arrive en cours de route)
    const manque = Math.max(0, l.filter((x) => !u.faits.includes(x.pid)).length + 1 - u.grille.filter((g) => !g.pris).length);
    if (manque) {
      const vus = new Set(u.grille.map((g) => g.id));
      u.grille.push(...moinsJoues(this.quizz!.suites.filter((t) => !vus.has(t.id)), manque).map((t) => ({ id: t.id })));
    }
    Object.assign(u, { pid: p.pid, choix: undefined, q: undefined, suite: 0, mieux: 0, dernier: undefined });
    this.nommerArbitre();
    this.onSfx('join');
    this.setPhase('grille', GRILLE_MS);
    this.pushRemoteInfo();
  }

  private nommerArbitre() {
    const u = this.s.qz!.suite!;
    // tournoi : les personnes déjà sorties arbitrent, elles restent dans le jeu et n'ont rien à y gagner
    const l = this.enLigne(), dehors = l.filter((p) => this.etage(p.pid) < 99);
    u.arbitre = choisirArbitre((dehors.length ? l.filter((p) => p.pid === u.pid || dehors.includes(p)) : l).map((p) => ({ pid: p.pid, team: this.cfg.teams ? p.team : undefined })), u.pid, u.arbitres);
    if (u.arbitre) u.arbitres[u.arbitre] = (u.arbitres[u.arbitre] ?? 0) + 1;
  }

  /** Pendant un tour : la personne qui joue est partie -> au suivant ; l'arbitre a disparu -> un autre. Vrai si le tour a changé. */
  private surveillerTour(now: number): boolean {
    const s = this.s, u = s.qz!.suite!;
    if (!s.players.some((p) => p.pid === u.pid)) { u.faits.push(u.pid); this.prochainTour(); return true; }
    if (u.arbitre && u.arbitre !== u.pid) {
      const a = s.players.find((p) => p.pid === u.arbitre);
      if (!a || now - a.lastSeen > ONLINE_MS) { this.nommerArbitre(); this.montrerReponse(); this.changed(); }
    }
    return false;
  }

  /** Thème choisi (sur le téléphone de la personne qui joue, ou en cliquant sur le grand écran) */
  choisirTheme(i: number) {
    const s = this.s, u = s.qz?.suite;
    if (this.gele || s.phase !== 'grille' || !u || u.choix !== undefined || s.pausedLeft !== undefined || !u.grille[i] || u.grille[i].pris) return;
    u.choix = i;
    u.grille[i].pris = u.pid;
    markPlayed([u.grille[i].id]);
    this.onSfx('buzz', u.pid);
    this.setPhase('grille', PRET_MS);
  }

  private finGrille() {
    const u = this.s.qz!.suite!;
    if (u.choix !== undefined) {
      u.faits.push(u.pid);
      this.setPhase('serie', (this.cfg.tempsSuite ?? 60) * 1000);
      return this.poserQuestion();
    }
    const libres = u.grille.map((g, i) => (g.pris ? -1 : i)).filter((i) => i >= 0); // temps écoulé : au hasard
    if (!libres.length) { u.faits.push(u.pid); return this.prochainTour(); }
    this.choisirTheme(libres[Math.floor(Math.random() * libres.length)]);
  }

  private poserQuestion() {
    const u = this.s.qz!.suite!;
    const q = choisirQuestion(this.miniEnCours?.questions ?? [], u.posees, niveauSuite(u.suite), this.entendues());
    if (!q) return this.finTour();
    u.q = q.id;
    u.posees.push(q.id);
    u.n++;
    if (u.arbitre !== u.pid) this.montrerReponse();
    this.changed();
    this.pushRemoteInfo();
  }

  private carteSuite(): Card | undefined {
    const q = this.questionSuite;
    return q && { title: q.reponse, category: 'quizz', difficulty: Math.min(3, q.niveau) as 1 | 2 | 3, question: q.question, theme: this.miniEnCours?.titre, aliases: q.aliases };
  }
  /** La réponse part seulement sur le téléphone de l'arbitre */
  private montrerReponse() {
    const u = this.s.qz?.suite, card = this.s.phase === 'serie' ? this.carteSuite() : undefined;
    if (u?.arbitre && card) this.t.send({ t: 'answer', to: u.arbitre, card, n: u.n });
  }

  /** Verdict sur la question `n` : bonne -> niveau suivant, mauvaise ou « passe » -> retour au niveau 1 */
  jugerSuite(ok: boolean, n: number) {
    const s = this.s, u = s.qz?.suite, q = this.questionSuite;
    if (this.gele || s.phase !== 'serie' || s.pausedLeft !== undefined || !u || !q || n !== u.n) return;
    u.dernier = { r: q.reponse, ok };
    u.suite = ok ? u.suite + 1 : 0;
    u.mieux = Math.max(u.mieux, u.suite);
    this.onSfx(ok ? 'good' : 'bad');
    if (u.suite >= BUT_SUITE) return this.finTour();
    this.poserQuestion();
  }

  private finTour() {
    const s = this.s, u = s.qz!.suite!;
    const pts = pointsSuite(u.mieux);
    const p = s.players.find((x) => x.pid === u.pid);
    if (p) p.score += pts;
    u.resultats.push({ pid: u.pid, titre: this.miniEnCours?.titre ?? '', mieux: u.mieux, pts });
    if (u.mieux >= BUT_SUITE) this.onSfx('found');
    this.setPhase('bilan', BILAN_MS);
  }

  private tick() {
    const s = this.s;
    if (this.gele || s.pausedLeft !== undefined) return;
    const now = Date.now();
    // tournoi : il ne reste qu'une personne (les autres ont quitté la salle)
    if (s.qz?.tournoi && s.phase !== 'lobby' && s.phase !== 'end' && this.enCourse().length < 2) return this.conclure(this.enCourse().map((p) => p.pid));
    if (s.phase === 'buzz' && s.buzzer && now >= s.buzzer.deadline) {
      if (s.buzzer.stage === 'speak') this.toJudge();
      else this.judge(s.buzzer.pid, false); // pas de réponse : compté faux
      return;
    }
    if (s.phase === 'grille' || s.phase === 'serie') { if (this.surveillerTour(now)) return; }
    if (s.phase === 'listen' && this.enDuel) {
      const l = this.lecture()!; // nouvel indice ou points qui baissent : tout le monde est prévenu
      const vu = `${s.idx}:${l.indices.length}:${l.points}`;
      if (vu !== this.lectureVue) { this.lectureVue = vu; this.changed(); }
    }
    if (!s.deadline || now < s.deadline) return;
    switch (s.phase) {
      case 'intro': return this.startListening();
      case 'listen': return this.reveal();
      case 'reveal': return this.afterReveal();
      case 'scores': return this.afterScores();
      case 'epreuve': return this.entrer();
      case 'grille': return this.finGrille();
      case 'serie': return this.finTour();
      case 'bilan': return this.prochainTour();
      case 'verdict': return this.apresVerdict();
    }
  }

  // ---------- commandes de l'animateur ----------

  togglePause() {
    const s = this.s;
    if (s.phase === 'lobby' || s.phase === 'end') return;
    if (s.pausedLeft === undefined) {
      this.fold();
      s.pausedLeft = Math.max(0, s.deadline - Date.now());
      if (s.buzzer) s.buzzer = { ...s.buzzer, deadline: s.buzzer.deadline + 3600_000 };
    } else {
      if (s.phase === 'listen') s.segStart = Date.now();
      s.deadline = Date.now() + s.pausedLeft;
      if (s.buzzer) s.buzzer = { ...s.buzzer, deadline: Date.now() + (s.buzzer.stage === 'speak' ? this.settings.answerTime * 1000 : JUDGE_MS) };
      s.pausedLeft = undefined;
    }
    this.changed();
  }
  get paused() { return this.s.pausedLeft !== undefined; }
  /** met en pause / relance explicitement (formulaire « Erreur ? », télécommande) */
  setPaused(p: boolean) { if (p !== this.paused) this.togglePause(); }

  /** Passer : pendant l'écoute -> révélation ; ailleurs -> étape suivante */
  skip() {
    if (this.gele) return;
    const s = this.s;
    s.pausedLeft = undefined;
    if (s.phase === 'intro') return this.startListening();
    if (s.phase === 'listen' || s.phase === 'buzz') return this.reveal(true);
    if (s.phase === 'reveal') return this.afterReveal();
    if (s.phase === 'scores') return this.afterScores();
    if (s.phase === 'epreuve') return this.entrer();
    if (s.phase === 'grille') return this.finGrille();
    if (s.phase === 'serie') return this.finTour();
    if (s.phase === 'bilan') return this.prochainTour();
    if (s.phase === 'verdict') return this.apresVerdict();
  }

  /** Ajoute du temps d'écoute (+10 s) */
  moreTime(sec = 10) {
    if (this.s.phase !== 'listen') return;
    if (this.s.pausedLeft !== undefined) this.s.pausedLeft += sec * 1000;
    else this.s.deadline += sec * 1000;
    this.s.dur += sec * 1000;
    this.changed();
  }

  endGame() {
    if (this.gele || this.s.phase === 'end') return;
    this.s.pausedLeft = undefined;
    this.finish();
  }

  /** Fin de partie : trophées, gage, classement de la soirée */
  private finish() {
    const s = this.s;
    this.setPhase('end', 0);
    const players = this.ranked();
    const suites = s.qz?.suite?.resultats ?? [];
    s.trophies = computeTrophies(
      s.history.map((h) => ({ category: h.category ?? 'autre', theme: h.theme, found: h.found.map((f) => ({ pid: f.pid, pts: f.pts, ms: f.ms ?? 0 })), missed: h.missed ?? [], wrongs: h.wrongs ?? [] })),
      players,
    );
    // plusieurs épreuves : quelqu'un qui a marqué ailleurs qu'au buzz n'est pas un touriste
    if ((s.qz?.plan.length ?? 0) > 1) s.trophies = s.trophies.filter((t) => t.id !== 'touriste' || !players.find((p) => p.pid === t.pid)?.score);
    if (s.qz?.tournoi) s.trophies = s.trophies.filter((t) => t.id !== 'touriste'); // peu de réponses = sorti tôt, pas touriste
    const quatre = suites.find((r) => r.mieux >= BUT_SUITE);
    const qui = quatre && players.find((p) => p.pid === quatre.pid);
    if (qui) s.trophies.push({ id: 'quatre', icon: '🔗', title: '4 à la suite !', pid: qui.pid, name: qui.name, emoji: qui.emoji, detail: `« ${quatre.titre} »` });
    s.gage = this.makeGage();
    if (!s.recorded && !INTEGRE && (s.history.length || suites.length)) { // dans une diapo Ouizz, c'est le quiz qui compte
      s.recorded = true;
      try { addGame(s.qz?.tournoi ? players.filter((p) => this.etage(p.pid) >= 0).map((p) => ({ name: p.name, score: -p.rank })) : players.map((p) => ({ name: p.name, score: p.score }))); } catch { /* stockage indisponible */ }
    }
  }

  /** Gage pour le dernier (ou l'équipe dernière) ; `prev` = tirage précédent (on en change) */
  private makeGage(prev?: PubGage): PubGage | undefined {
    if (!this.settings.gages) return undefined;
    const players = this.ranked().filter((p) => this.etage(p.pid) >= 0);
    let pids: string[] = [];
    let label = '';
    if (this.settings.teams) {
      const tt = teamTotals(players, this.settings.teams).filter((t) => t.members > 0);
      if (tt.length < 2 || tt[tt.length - 1].score === tt[0].score) return undefined;
      const last = tt.filter((t) => t.score === tt[tt.length - 1].score);
      pids = players.filter((p) => last.some((t) => t.team === p.team)).map((p) => p.pid);
      label = last.map((t) => `l'équipe ${TEAMS[t.team].name} ${TEAMS[t.team].emoji}`).join(' et ');
    } else if (this.s.qz?.tournoi) {
      const rang = Math.max(...players.map((p) => p.rank)); // dans un tournoi, le dernier est sorti le premier
      if (rang === 1) return undefined;
      const last = players.filter((p) => p.rank === rang);
      pids = last.map((p) => p.pid);
      label = last.map((p) => p.name).join(' et ');
    } else {
      if (players.length < 2) return undefined;
      const min = Math.min(...players.map((p) => p.score));
      if (min === Math.max(...players.map((p) => p.score))) return undefined;
      const last = players.filter((p) => p.score === min);
      pids = last.map((p) => p.pid);
      label = last.map((p) => p.name).join(' et ');
    }
    const text = pickGage(undefined, prev?.text);
    if (!text) return undefined;
    return { seq: (prev?.seq ?? 0) + 1, text, pids, label };
  }

  rerollGage() {
    if (this.s.phase !== 'end') return;
    this.s.gage = this.makeGage(this.s.gage) ?? this.s.gage;
    this.changed();
  }

  /** Tire `count` extraits selon les critères, en évitant ceux de la partie qui vient d'être jouée (si la banque le permet) */
  pickFresh(filters: Filters, count: number): string[] {
    const played = new Set(this.s.history.map((h) => h.trackId));
    const fl = isTime(this.cfg) ? { ...filters, needYear: true } : filters;
    return drawIds((ex) => pickTracks(this.bank, fl, count, ex).tracks.map((t) => t.id), count, played);
  }

  private computeMix(): GameMix {
    const f = this.test.infinite;
    if (f) return gameMix(this.bank.filter((t) => matches(t, f)), f);
    return gameMix(this.s.trackIds.map((id) => this.byId.get(id)).filter((t): t is Track => !!t));
  }

  /** Salle d'attente : mêmes joueurs, scores à zéro, même PIN */
  private resetToLobby() {
    this.s.idx = 0;
    this.s.qz = undefined;
    this.s.players.forEach((p) => { p.score = 0; });
    this.s.history = [];
    this.s.special = undefined;
    this.s.trophies = undefined;
    this.s.gage = undefined;
    this.s.recorded = false;
    this.s.found = [];
    this.s.wrongs = [];
    this.s.blocked = [];
    this.s.buzzer = undefined;
    this.mix = this.computeMix();
    this.setPhase('lobby', 0);
  }

  /** Rejouer : mêmes joueurs, nouvelle liste (nouveau tirage, ou même liste mélangée pour un blind test fait à la main) */
  backToLobby() {
    if (this.s.qz) this.s.trackIds = this.s.qz.base;
    this.s.trackIds = replayIds({
      trackIds: this.s.trackIds, infinite: !!this.test.infinite, gen: this.test.gen,
      played: this.s.history.map((h) => h.trackId),
      pick: (f, n, ex) => pickTracks(this.bank, isTime(this.cfg) ? { ...f, needYear: true } : f, n, ex).tracks.map((t) => t.id),
      shuffle,
    });
    this.resetToLobby();
  }

  /**
   * Changer de thème en gardant les joueurs : le contenu du blind test est remplacé, mais pas son `id`
   * (la sauvegarde de partie et l'adresse #/run/<id> en dépendent) ni ses réglages (mode, équipes…).
   */
  switchTest(next: BlindTest) {
    this.test = { ...next, id: this.test.id, settings: this.test.settings, createdAt: this.test.createdAt, updatedAt: Date.now() };
    this.s.trackIds = this.test.infinite ? [] : this.test.trackIds.filter((id) => this.byId.has(id));
    try { setTempShared(this.test); } catch { /* stockage plein */ }
    this.resetToLobby();
  }

  adjust(pid: string, delta: number) {
    const p = this.s.players.find((x) => x.pid === pid);
    if (p) { p.score += delta; this.changed(); }
  }

  kick(pid: string) {
    this.s.players = this.s.players.filter((p) => p.pid !== pid);
    this.t.send({ t: 'kick', to: pid });
    this.changed();
  }

  // ---------- buzzer ----------

  /** face à face, barrage, tournoi : cette personne regarde */
  private horsDuel(pid: string) { const d = this.quiJoue(); return !!d && !d.includes(pid); }

  private onBuzz(pid: string) {
    const s = this.s;
    if (this.settings.mode !== 'buzzer' || s.phase !== 'listen' || s.pausedLeft !== undefined) return;
    if (s.blocked.includes(pid) || !s.players.some((p) => p.pid === pid) || this.horsDuel(pid)) return;
    s.listenLeft = Math.max(0, s.deadline - Date.now());
    this.fold();
    s.buzzer = { pid, stage: 'speak', deadline: Date.now() + this.settings.answerTime * 1000 };
    this.onSfx('buzz', pid);
    this.setPhase('buzz', 0);
  }

  /** Le joueur qui a buzzé regarde la réponse sur son téléphone */
  private toJudge() {
    const b = this.s.buzzer;
    if (!b) return;
    this.s.buzzer = { pid: b.pid, stage: 'judge', deadline: Date.now() + JUDGE_MS };
    const card = this.card(this.track());
    if (card) this.t.send({ t: 'answer', to: b.pid, card });
    this.changed();
  }

  /** Verdict (donné par le joueur sur son téléphone, ou par l'animateur à sa place) */
  judge(pid: string, ok: boolean, plus = false) {
    const s = this.s;
    if (s.phase !== 'buzz' || !s.buzzer || s.buzzer.pid !== pid) return;
    const p = s.players.find((x) => x.pid === pid);
    if (ok) {
      // « ✅ + artiste » (manche bonus) : 1 point de plus ; tout est multiplié par la manche spéciale
      const pts = scaled(this.valeur() + (plus && s.special === 'bonus' ? 1 : 0), s.special);
      if (p) p.score += pts;
      s.found = [{ pid, pts, ms: this.elapsedMs() }];
      this.onSfx('good');
      return this.reveal();
    }
    if (p) p.score += scaled(this.settings.pointsWrong, s.special);
    s.blocked = [...s.blocked, pid];
    s.buzzer = undefined;
    this.onSfx('bad');
    const now = Date.now();
    const left = s.players.filter((x) => now - x.lastSeen < ONLINE_MS && !s.blocked.includes(x.pid) && !this.horsDuel(x.pid));
    if (!left.length) return this.reveal();
    this.s.segStart = now;
    this.setPhase('listen', Math.max(4000, s.listenLeft));
    this.s.dur = this.dureeEcoute();
  }

  // ---------- réponse écrite ----------

  private points(rank: number, leftFrac: number): number {
    const st = this.settings;
    switch (st.typedScoring) {
      case 'rapidite': return Math.max(1, Math.round(st.maxPoints * (0.5 + 0.5 * leftFrac)));
      case 'podium': return [5, 3, 2][rank] ?? 1;
      case 'premier': return rank === 0 ? st.maxPoints : 0;
      case 'fixe': return st.maxPoints;
    }
  }

  /** TimeBuzz : une seule année par joueur, rien n'est révélé avant la révélation (le verdict n'est qu'un accusé) */
  private onYearGuess(pid: string, text: string, reply: (v: Verdict, pts?: number) => void) {
    const s = this.s;
    if (s.phase !== 'listen' || s.pausedLeft !== undefined) return reply('trop-tard');
    if ((s.guesses ??= []).some((g) => g.pid === pid)) return reply('deja');
    const now = Date.now();
    if (now - (this.lastGuess.get(pid) ?? 0) < GUESS_COOLDOWN) return;
    this.lastGuess.set(pid, now);
    const year = parseYear(text);
    if (year === undefined) return reply('non'); // pas une année à 4 chiffres : il peut réessayer
    s.guesses.push({ pid, year, ms: this.elapsedMs() });
    reply('ok');
    this.onSfx('tick');
    // tout le monde (connecté) a répondu : on révèle sans attendre
    const online = s.players.filter((x) => now - x.lastSeen < ONLINE_MS);
    if (online.every((x) => s.guesses!.some((g) => g.pid === x.pid))) s.deadline = Math.min(s.deadline, now + 1200);
    this.changed();
  }

  private onGuess(pid: string, text: string, gid: number) {
    const s = this.s;
    const reply = (v: Verdict, pts?: number) => this.t.send({ t: 'verdict', to: pid, gid, v, pts });
    if (this.settings.mode !== 'ecrit') return;
    const p = s.players.find((x) => x.pid === pid);
    if (!p) return;
    if (isTime(this.cfg)) return this.onYearGuess(pid, text, reply);
    if (s.phase !== 'listen' || s.pausedLeft !== undefined) return reply('trop-tard');
    if (s.found.some((f) => f.pid === pid)) return reply('deja');
    const now = Date.now();
    if (now - (this.lastGuess.get(pid) ?? 0) < GUESS_COOLDOWN) return;
    this.lastGuess.set(pid, now);
    const t = this.track();
    if (!t) return;
    const clean = text.trim().slice(0, 60);
    const v = checkAnswer(clean, acceptedAnswers(t));
    if (v === 'ok') {
      const frac = s.dur ? Math.max(0, (s.deadline - now) / s.dur) : 0;
      const pts = scaled(this.points(s.found.length, frac), s.special);
      p.score += pts;
      s.found = [...s.found, { pid, pts, ms: this.elapsedMs() }];
      reply('ok', pts);
      this.onSfx('good');
      // tout le monde (connecté) a trouvé : on révèle sans attendre
      const online = s.players.filter((x) => now - x.lastSeen < ONLINE_MS);
      if (online.every((x) => s.found.some((f) => f.pid === x.pid))) {
        s.deadline = Math.min(s.deadline, now + 1200);
      }
      this.changed();
      return;
    }
    // manche « bonus artiste » : l'artiste ou l'année exacte rapporte un bonus (une fois par joueur), sans donner le titre
    if (s.special === 'bonus' && t.artist) {
      const parts = artistParts(t.artist);
      const artistOk = checkAnswer(clean, acceptedAnswers({ title: parts[0], aliases: parts.slice(1) })) === 'ok';
      const yearOk = t.year !== undefined && /^\d{4}$/.test(clean) && Number(clean) === t.year;
      if (artistOk || yearOk) {
        const done = (s.bonused ??= []).includes(pid);
        if (done) return reply('bonus', 0);
        const pts = bonusPoints(this.settings.typedScoring === 'podium' ? 5 : this.settings.maxPoints, s.special);
        p.score += pts;
        s.bonused.push(pid);
        reply('bonus', pts);
        this.onSfx('found');
        this.changed();
        return;
      }
    }
    reply(v);
    if (normalize(clean)) {
      s.wrongs = [...s.wrongs, { id: ++this.wrongId, pid, text: clean, close: v === 'presque' }].slice(-14);
      this.changed();
    }
  }

  // ---------- messages des téléphones ----------

  // ---------- télécommande ----------

  shuffleTeams() {
    if (!this.settings.teams || this.s.phase !== 'lobby') return;
    const map = balanceTeams(this.s.players.map((p) => p.pid), this.settings.teams);
    this.s.players.forEach((p) => { p.team = map[p.pid]; });
    this.changed();
  }

  /** Infos privées pour la télécommande (la réponse de la musique en cours) */
  private sendRemoteInfo(to: string) {
    if (this.s.phase === 'serie') { const q = this.questionSuite; this.t.send({ t: 'remote-info', to, title: q?.reponse ?? '', trackId: q?.id }); return; }
    const t = ['lobby', 'end', 'epreuve', 'grille', 'bilan', 'verdict'].includes(this.s.phase) ? undefined : this.track();
    this.t.send({ t: 'remote-info', to, title: t?.title ?? '', song: t?.song, artist: t?.artist, year: isTime(this.cfg) ? t?.year : undefined, trackId: t?.id });
  }
  private pushRemoteInfo() { this.remotes.forEach((rid) => this.sendRemoteInfo(rid)); }

  /** télécommande : pas deux verdicts en un seul geste (elle ne dit pas pour quelle question) */
  private dernierVerdict = 0;
  private verdictLibre() { const now = Date.now(); if (now - this.dernierVerdict < 700) return false; this.dernierVerdict = now; return true; }

  private onRemote(cmd: RemoteCmd) {
    const s = this.s;
    switch (cmd) {
      case 'start': if (s.phase === 'lobby' && s.players.length) this.start(); break;
      case 'pause': this.togglePause(); break;
      case 'skip': this.skip(); break;
      case 'more': this.moreTime(10); break;
      case 'ok': case 'no': if (s.phase === 'serie') { if (this.verdictLibre()) this.jugerSuite(cmd === 'ok', s.qz?.suite?.n ?? 0); } else if (s.buzzer) this.judge(s.buzzer.pid, cmd === 'ok'); break;
      case 'okplus': if (s.buzzer) this.judge(s.buzzer.pid, true, true); break;
      case 'end': this.endGame(); break;
      case 'shuffle-teams': this.shuffleTeams(); break;
    }
  }

  private onReactMsg(pid: string, e: string) {
    if (!REACTIONS.includes(e) || !this.s.players.some((p) => p.pid === pid)) return;
    const now = Date.now();
    if (now - (this.lastReact.get(pid) ?? 0) < REACT_COOLDOWN) return;
    this.lastReact.set(pid, now);
    this.onReact(pid, e);
  }

  private onMsg(m: Msg) {
    const s = this.s;
    if (m.t === 'remote' || m.t === 'remote-hello' || m.t === 'remote-report') {
      if (typeof m.key !== 'string' || m.key !== s.remoteKey) return;
      if (m.t === 'remote') this.onRemote(m.cmd);
      else if (m.t === 'remote-hello') { const rid = String(m.rid).slice(0, 40); this.remotes.add(rid); this.t.send({ t: 'state', s: this.pub() }); this.sendRemoteInfo(rid); }
      else { const id = s.phase === 'serie' ? this.questionSuite?.id : this.track()?.id; if (id && s.phase !== 'lobby') void reportTrack(id, String(m.text ?? '').slice(0, 300)); }
      return;
    }
    if (!('pid' in m)) return;
    const now = Date.now();
    const p = s.players.find((x) => x.pid === m.pid);
    if (p) p.lastSeen = now;
    switch (m.t) {
      case 'hello':
      case 'ping': {
        const name = m.name.trim().slice(0, 16) || 'Joueur';
        if (p) {
          if (m.t === 'hello' && (p.name !== name || p.emoji !== m.emoji)) { p.name = name; p.emoji = m.emoji; this.changed(); }
          break;
        }
        // même pseudo qu'un joueur parti depuis un moment : c'est lui qui revient (autre téléphone, navigateur vidé…)
        const ghost = s.players.find((x) => normalize(x.name) === normalize(name) && now - x.lastSeen > RECLAIM_MS);
        if (ghost) {
          ghost.lastSeen = now;
          this.t.send({ t: 'rejoin', to: m.pid, as: ghost.pid });
          this.changed();
          break;
        }
        let finalName = name;
        for (let i = 2; s.players.some((x) => normalize(x.name) === normalize(finalName)); i++) finalName = `${name} ${i}`;
        s.players.push({ pid: m.pid, name: finalName, emoji: m.emoji, score: 0, lastSeen: now, joinedAt: now, team: this.settings.teams ? this.nextTeam() : undefined });
        this.onSfx('join');
        this.changed();
        break;
      }
      case 'leave': s.players = s.players.filter((x) => x.pid !== m.pid); this.changed(); break;
      case 'buzz': this.onBuzz(m.pid); break;
      case 'theme': if (s.qz?.suite?.pid === m.pid) this.choisirTheme(m.i); break;
      case 'juge': if (s.qz?.suite?.arbitre === m.pid) this.jugerSuite(!!m.ok, m.n); break;
      case 'peek': if (s.phase === 'serie') { if (s.qz?.suite?.arbitre === m.pid) this.montrerReponse(); break; } if (s.buzzer?.pid === m.pid && s.buzzer.stage === 'speak') this.toJudge(); else if (s.buzzer?.pid === m.pid) { const c = this.card(this.track()); if (c) this.t.send({ t: 'answer', to: m.pid, card: c }); } break;
      case 'judge': this.judge(m.pid, m.ok, !!m.plus); break;
      case 'guess': this.onGuess(m.pid, m.text, m.gid); break;
      case 'team':
        if (p && s.phase === 'lobby' && this.settings.teams && Number.isInteger(m.team) && m.team >= 0 && m.team < this.settings.teams) { p.team = m.team; this.changed(); }
        break;
      case 'react': this.onReactMsg(m.pid, m.e); break;
      case 'encore':
        if (p && s.phase === 'reveal' && !s.encoreOn) { s.encore = toggleVote(s.encore ?? [], m.pid); this.changed(); }
        break;
    }
  }
}

export type { GameS };
