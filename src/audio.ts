// ---------- Lecteur des extraits (grand écran) ----------
// Un <audio> par extrait, préchargé à l'avance pour que la musique démarre tout de suite.
// Fondu à l'arrêt et à la reprise pour éviter les coupures sèches.

/** Bouton 🔇 d'Ouizz (et son aperçu, muet au départ) : plus aucun son, sans arrêter la partie */
let muet = false;
const lecteurs = new Set<TrackPlayer>();
export const couperSon = (oui: boolean) => { muet = oui; lecteurs.forEach((l) => l.couper(oui)); };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class TrackPlayer {
  private el: HTMLAudioElement | null = null;
  private next: { url: string; el: HTMLAudioElement } | null = null;
  private fade = 0;
  private url = '';
  volume = 0.9;
  /** volume relatif de l'extrait en cours (0..1, `gain` de la banque) : volume réel = volume × gain */
  private gain = 1;
  private rate = 1;
  /** l'extrait suivant est prêt à jouer */
  onState: (s: 'loading' | 'playing' | 'paused' | 'error') => void = () => {};

  constructor() { lecteurs.add(this); }
  couper(oui: boolean) { for (const e of [this.el, this.next?.el]) if (e) e.muted = oui; }

  private make(url: string) {
    const el = new Audio();
    el.preload = 'auto';
    el.muted = muet;
    el.loop = true; // extrait plus court que l'écoute + la fiche (ex. mode écrit, 20 s) : il repart au début au lieu d'un blanc
    el.src = url;
    el.load();
    return el;
  }

  preload(url: string) {
    if (!url || url === this.url || this.next?.url === url) return;
    this.next = { url, el: this.make(url) };
  }

  /** Prépare l'extrait (sans jouer) et se place au début */
  load(url: string, start = 0, gain = 1) {
    this.gain = clamp01(gain);
    if (url === this.url && this.el) { this.applyRate(); return; }
    this.stop(0);
    this.url = url;
    if (this.next?.url === url) { this.el = this.next.el; this.next = null; } else this.el = this.make(url);
    const el = this.el;
    el.volume = 0;
    const seek = () => { try { el.currentTime = start; } catch { /* pas encore prêt */ } };
    if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true });
    el.onerror = () => this.onState('error');
    el.onwaiting = () => this.onState('loading');
    el.onplaying = () => this.onState('playing');
    this.applyRate();
  }

  /** Vitesse de lecture (1 = normale). Au-dessus de 1, la hauteur change aussi (musique accélérée). */
  setRate(rate: number) {
    this.rate = rate;
    this.applyRate();
  }
  private applyRate() {
    const el = this.el;
    if (!el) return;
    el.playbackRate = this.rate;
    el.preservesPitch = this.rate === 1;
  }

  play() {
    const el = this.el;
    if (!el) return;
    void el.play().catch(() => this.onState('error'));
    this.applyRate();
    this.ramp(this.volume * this.gain, 400);
  }

  pause(ms = 250) {
    const el = this.el;
    if (!el) return;
    this.ramp(0, ms, () => { el.pause(); this.onState('paused'); });
  }

  stop(ms = 600) {
    const el = this.el;
    if (!el) return;
    this.url = '';
    this.el = null;
    clearInterval(this.fade);
    if (!ms) { el.pause(); return; }
    const v0 = el.volume;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = v0 * (1 - k);
      if (k >= 1) { clearInterval(id); el.pause(); }
    }, 30);
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.el && !this.el.paused) this.el.volume = clamp01(v * this.gain);
  }

  private ramp(to: number, ms: number, done?: () => void) {
    const el = this.el;
    if (!el) return;
    clearInterval(this.fade);
    const from = el.volume;
    const t0 = performance.now();
    this.fade = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) { clearInterval(this.fade); done?.(); }
    }, 25);
  }

  get playing() { return !!this.el && !this.el.paused; }

  /** Rejouer l'extrait en boucle (par défaut) ou le laisser aller jusqu'à sa fin */
  setLoop(loop: boolean) { if (this.el) this.el.loop = loop; }

  /** Temps restant avant la fin du fichier (ms), ou undefined si on ne le connaît pas */
  remainingMs(): number | undefined {
    const el = this.el;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return undefined;
    if (el.ended) return 0;
    return Math.max(0, ((el.duration - el.currentTime) * 1000) / (this.rate || 1));
  }
}

// ---------- Bruitages synthétisés (pas de fichier à charger) ----------
let ctx: AudioContext | null = null;
const ac = () => (ctx ??= new AudioContext());

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', gain = 0.25, slide?: number) {
  if (muet) return;
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + at);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + at + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + at);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + at);
  o.stop(c.currentTime + at + dur + 0.05);
}

export const sfx = {
  /** à appeler sur un clic : les navigateurs bloquent le son avant la première interaction */
  unlock() { void ac().resume(); },
  buzz() { tone(220, 0, 0.45, 'square', 0.22); tone(165, 0, 0.45, 'sawtooth', 0.12); },
  good() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.25, 'triangle', 0.25)); },
  bad() { tone(330, 0, 0.25, 'sawtooth', 0.15, 220); tone(220, 0.22, 0.4, 'sawtooth', 0.15, 140); },
  found() { tone(784, 0, 0.12, 'triangle', 0.2); tone(1175, 0.1, 0.3, 'triangle', 0.2); },
  tick() { tone(1000, 0, 0.05, 'square', 0.08); },
  join() { tone(660, 0, 0.1, 'sine', 0.15); tone(990, 0.08, 0.15, 'sine', 0.15); },
  whoosh() { tone(200, 0, 0.35, 'sine', 0.12, 900); },
  /** coup de grosse caisse (une marche du podium) */
  thud() { tone(140, 0, 0.28, 'sine', 0.4, 45); tone(90, 0, 0.2, 'triangle', 0.2, 40); },
  /** roulement de tambour qui accélère (avant la 1re place) */
  drum() { let t = 0; for (let i = 0; i < 14; i++) { tone(180, t, 0.07, 'triangle', 0.18, 90); t += Math.max(0.035, 0.12 - i * 0.007); } },
};

// ---------- Un son de buzz par joueur (8 variantes, choisies d'après le pid) ----------
export function buzzIndex(pid: string): number {
  let h = 0;
  for (let i = 0; i < pid.length; i++) h = (h * 31 + pid.charCodeAt(i)) >>> 0;
  return h % 8;
}

const BUZZ_SOUNDS: (() => void)[] = [
  () => { tone(220, 0, 0.45, 'square', 0.22); tone(165, 0, 0.45, 'sawtooth', 0.12); },                          // buzzer classique
  () => { tone(659, 0, 0.22, 'triangle', 0.28); tone(523, 0.2, 0.4, 'triangle', 0.28); },                       // ding-dong
  () => { tone(1800, 0, 0.35, 'sawtooth', 0.14, 200); },                                                         // laser
  () => { tone(311, 0, 0.5, 'sawtooth', 0.16); tone(330, 0, 0.5, 'square', 0.1); },                             // klaxon
  () => { tone(150, 0, 0.4, 'sine', 0.3, 700); },                                                                // boing
  () => { tone(500, 0, 0.12, 'square', 0.14, 300); tone(500, 0.16, 0.12, 'square', 0.14, 300); },               // coin-coin
  () => { tone(1568, 0, 0.7, 'sine', 0.25); tone(2093, 0, 0.5, 'sine', 0.12); },                                 // clochette
  () => { [0, 0.13, 0.26].forEach((a) => tone(880, a, 0.09, 'square', 0.14)); },                                // alarme
];

/** Son de buzz propre au joueur `pid` */
export function buzzSound(pid?: string) {
  BUZZ_SOUNDS[pid ? buzzIndex(pid) : 0]();
}
