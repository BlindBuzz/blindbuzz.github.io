import { acceptedAnswers, bankUrl, checkAnswer, normalize } from '../bank';
import { markPlayed, pickTracks } from '../generate';
import type { Card, Msg, Phase, PubState, PubWrong, Verdict } from '../net/protocol';
import { openTransport, type NetStatus, type Transport } from '../net/transport';
import type { BlindTest, GameSettings, Track } from '../types';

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

interface PlayerS { pid: string; name: string; emoji: string; score: number; lastSeen: number; joinedAt: number }
interface Found { pid: string; pts: number }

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
  history: { trackId: string; found: Found[] }[];
  /** l'audio doit (re)partir du début de l'extrait : change à chaque nouvelle musique */
  roundId: number;
}

export interface HostView {
  s: GameS;
  pub: PubState;
  track?: Track;
  nextTrack?: Track;
  net: NetStatus;
}

const SAVE_KEY = 'buzzik.game';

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
  /** effets sonores demandés à l'écran (buzz, bonne réponse…) */
  onSfx: (kind: 'buzz' | 'good' | 'bad' | 'found' | 'tick' | 'join') => void = () => {};

  constructor(
    public test: BlindTest,
    private byId: Map<string, Track>,
    private bank: Track[],
    opts: { pin: string; local: boolean; trackIds: string[]; restore?: GameS },
  ) {
    this.s = opts.restore ?? {
      pin: opts.pin, local: opts.local, phase: 'lobby', idx: 0, trackIds: opts.trackIds, players: [],
      deadline: 0, dur: 0, listenLeft: 0, blocked: [], found: [], wrongs: [], history: [], roundId: 0,
    };
    if (opts.restore) {
      // après un rechargement : on reprend en pause, l'animateur relance quand il est prêt
      if (this.s.phase !== 'lobby' && this.s.phase !== 'end' && this.s.pausedLeft === undefined) {
        this.s.pausedLeft = Math.max(0, this.s.deadline - Date.now());
      }
    }
    this.t = openTransport(this.s.pin, this.s.local);
    this.t.onMessage((m) => this.onMsg(m));
    this.t.onStatus((st) => { this.net = st; this.changed(); });
    this.timer = window.setInterval(() => this.tick(), 120);
    this.beat = window.setInterval(() => this.broadcast(), 3000);
  }

  get settings(): GameSettings { return this.test.settings; }
  get state() { return this.s; }
  track(i = this.s.idx): Track | undefined { return this.byId.get(this.s.trackIds[i]); }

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
    return { title: t.title, category: t.category, difficulty: t.difficulty, year: t.year, song: t.song, artist: t.artist, cover: t.cover ? bankUrl(t.cover) : undefined };
  }

  private ranked() {
    const now = Date.now();
    const sorted = [...this.s.players].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
    return sorted.map((p) => ({
      pid: p.pid, name: p.name, emoji: p.emoji, score: p.score,
      rank: 1 + sorted.filter((q) => q.score > p.score).length,
      on: now - p.lastSeen < ONLINE_MS,
    }));
  }

  pub(): PubState {
    const s = this.s;
    const st = this.settings;
    return {
      pin: s.pin, title: this.test.name, mode: st.mode, phase: s.phase, idx: s.idx,
      total: this.test.infinite ? 0 : s.trackIds.length,
      now: Date.now(), deadline: s.deadline, dur: s.dur, pausedLeft: s.pausedLeft,
      players: this.ranked(), blocked: s.blocked, buzzer: s.buzzer, found: s.found, wrongs: s.wrongs,
      card: s.phase === 'reveal' ? this.card(this.track()) : undefined,
      rules: { pointsRight: st.pointsRight, pointsWrong: st.pointsWrong, typedScoring: st.typedScoring, maxPoints: st.maxPoints, answerTime: st.answerTime },
    };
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

  private save() {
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
    if (!this.s.trackIds.length) this.refill();
    if (!this.s.trackIds.length) return;
    this.s.idx = 0;
    this.s.history = [];
    this.s.players.forEach((p) => { p.score = 0; });
    this.beginRound();
  }

  private beginRound() {
    this.s.blocked = [];
    this.s.buzzer = undefined;
    this.s.found = [];
    this.s.wrongs = [];
    this.s.roundId++;
    this.lastGuess.clear();
    this.setPhase('intro', INTRO_MS);
  }

  private startListening() {
    this.setPhase('listen', this.settings.listenTime * 1000);
  }

  private reveal() {
    this.s.buzzer = undefined;
    const t = this.track();
    if (t) {
      this.s.history.push({ trackId: t.id, found: [...this.s.found] });
      markPlayed([t.id]);
    }
    this.onSfx(this.s.found.length ? 'found' : 'bad');
    this.setPhase('reveal', this.settings.revealTime * 1000);
  }

  /** Partie infinie : on ajoute des extraits tirés au sort selon les critères */
  private refill() {
    const f = this.test.infinite;
    if (!f) return;
    const used = new Set(this.s.trackIds);
    let more = pickTracks(this.bank, f, 10, used).tracks;
    if (!more.length) more = pickTracks(this.bank, f, 10, new Set(this.s.trackIds.slice(-5))).tracks; // tout a été joué : on recommence
    this.s.trackIds.push(...more.map((t) => t.id));
  }

  private afterReveal() {
    const last = this.s.idx + 1 >= this.s.trackIds.length;
    if (last && this.test.infinite) this.refill();
    if (this.s.idx + 1 >= this.s.trackIds.length) return this.setPhase('end', 0);
    const every = this.settings.scoresEvery;
    if (every > 0 && (this.s.idx + 1) % every === 0 && this.s.phase !== 'scores') return this.setPhase('scores', SCORES_MS);
    this.s.idx++;
    this.beginRound();
  }

  private tick() {
    const s = this.s;
    if (s.pausedLeft !== undefined) return;
    const now = Date.now();
    if (s.phase === 'buzz' && s.buzzer && now >= s.buzzer.deadline) {
      if (s.buzzer.stage === 'speak') this.toJudge();
      else this.judge(s.buzzer.pid, false); // pas de réponse : compté faux
      return;
    }
    if (!s.deadline || now < s.deadline) return;
    switch (s.phase) {
      case 'intro': return this.startListening();
      case 'listen': return this.reveal();
      case 'reveal': return this.afterReveal();
      case 'scores': { s.idx++; return this.beginRound(); }
    }
  }

  // ---------- commandes de l'animateur ----------

  togglePause() {
    const s = this.s;
    if (s.phase === 'lobby' || s.phase === 'end') return;
    if (s.pausedLeft === undefined) {
      s.pausedLeft = Math.max(0, s.deadline - Date.now());
      if (s.buzzer) s.buzzer = { ...s.buzzer, deadline: s.buzzer.deadline + 3600_000 };
    } else {
      s.deadline = Date.now() + s.pausedLeft;
      if (s.buzzer) s.buzzer = { ...s.buzzer, deadline: Date.now() + (s.buzzer.stage === 'speak' ? this.settings.answerTime * 1000 : JUDGE_MS) };
      s.pausedLeft = undefined;
    }
    this.changed();
  }
  get paused() { return this.s.pausedLeft !== undefined; }

  /** Passer : pendant l'écoute -> révélation ; ailleurs -> étape suivante */
  skip() {
    const s = this.s;
    s.pausedLeft = undefined;
    if (s.phase === 'intro') return this.startListening();
    if (s.phase === 'listen' || s.phase === 'buzz') return this.reveal();
    if (s.phase === 'reveal') return this.afterReveal();
    if (s.phase === 'scores') { s.idx++; return this.beginRound(); }
  }

  /** Ajoute du temps d'écoute (+10 s) */
  moreTime(sec = 10) {
    if (this.s.phase !== 'listen') return;
    if (this.s.pausedLeft !== undefined) this.s.pausedLeft += sec * 1000;
    else this.s.deadline += sec * 1000;
    this.s.dur += sec * 1000;
    this.changed();
  }

  endGame() { this.s.pausedLeft = undefined; this.setPhase('end', 0); }

  backToLobby() {
    this.s.idx = 0;
    this.s.players.forEach((p) => { p.score = 0; });
    this.s.history = [];
    this.s.found = [];
    this.s.wrongs = [];
    this.s.blocked = [];
    this.s.buzzer = undefined;
    this.setPhase('lobby', 0);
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

  private onBuzz(pid: string) {
    const s = this.s;
    if (this.settings.mode !== 'buzzer' || s.phase !== 'listen' || s.pausedLeft !== undefined) return;
    if (s.blocked.includes(pid) || !s.players.some((p) => p.pid === pid)) return;
    s.listenLeft = Math.max(0, s.deadline - Date.now());
    s.buzzer = { pid, stage: 'speak', deadline: Date.now() + this.settings.answerTime * 1000 };
    this.onSfx('buzz');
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
  judge(pid: string, ok: boolean) {
    const s = this.s;
    if (s.phase !== 'buzz' || !s.buzzer || s.buzzer.pid !== pid) return;
    const p = s.players.find((x) => x.pid === pid);
    if (ok) {
      const pts = this.settings.pointsRight;
      if (p) p.score += pts;
      s.found = [{ pid, pts }];
      this.onSfx('good');
      return this.reveal();
    }
    if (p) p.score += this.settings.pointsWrong;
    s.blocked = [...s.blocked, pid];
    s.buzzer = undefined;
    this.onSfx('bad');
    const now = Date.now();
    const left = s.players.filter((x) => now - x.lastSeen < ONLINE_MS && !s.blocked.includes(x.pid));
    if (!left.length) return this.reveal();
    this.setPhase('listen', Math.max(4000, s.listenLeft));
    this.s.dur = this.settings.listenTime * 1000;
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

  private onGuess(pid: string, text: string, gid: number) {
    const s = this.s;
    const reply = (v: Verdict, pts?: number) => this.t.send({ t: 'verdict', to: pid, gid, v, pts });
    if (this.settings.mode !== 'ecrit') return;
    const p = s.players.find((x) => x.pid === pid);
    if (!p) return;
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
      const pts = this.points(s.found.length, frac);
      p.score += pts;
      s.found = [...s.found, { pid, pts }];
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
    reply(v);
    if (normalize(clean)) {
      s.wrongs = [...s.wrongs, { id: ++this.wrongId, pid, text: clean, close: v === 'presque' }].slice(-14);
      this.changed();
    }
  }

  // ---------- messages des téléphones ----------

  private onMsg(m: Msg) {
    const s = this.s;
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
        s.players.push({ pid: m.pid, name: finalName, emoji: m.emoji, score: 0, lastSeen: now, joinedAt: now });
        this.onSfx('join');
        this.changed();
        break;
      }
      case 'leave': s.players = s.players.filter((x) => x.pid !== m.pid); this.changed(); break;
      case 'buzz': this.onBuzz(m.pid); break;
      case 'peek': if (s.buzzer?.pid === m.pid && s.buzzer.stage === 'speak') this.toJudge(); else if (s.buzzer?.pid === m.pid) { const c = this.card(this.track()); if (c) this.t.send({ t: 'answer', to: m.pid, card: c }); } break;
      case 'judge': this.judge(m.pid, m.ok); break;
      case 'guess': this.onGuess(m.pid, m.text, m.gid); break;
    }
  }
}

export type { GameS };
