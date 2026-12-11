// ---------- Lecteur des extraits (grand écran) ----------
// Un <audio> par extrait, préchargé à l'avance pour que la musique démarre tout de suite.
// Fondu à l'arrêt et à la reprise pour éviter les coupures sèches.

export class TrackPlayer {
  private el: HTMLAudioElement | null = null;
  private next: { url: string; el: HTMLAudioElement } | null = null;
  private fade = 0;
  private url = '';
  volume = 0.9;
  /** l'extrait suivant est prêt à jouer */
  onState: (s: 'loading' | 'playing' | 'paused' | 'error') => void = () => {};

  private make(url: string) {
    const el = new Audio();
    el.preload = 'auto';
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
  load(url: string, start = 0) {
    if (url === this.url && this.el) return;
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
  }

  play() {
    const el = this.el;
    if (!el) return;
    void el.play().catch(() => this.onState('error'));
    this.ramp(this.volume, 400);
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
    if (this.el && !this.el.paused) this.el.volume = v;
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
}

// ---------- Bruitages synthétisés (pas de fichier à charger) ----------
let ctx: AudioContext | null = null;
const ac = () => (ctx ??= new AudioContext());

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', gain = 0.25, slide?: number) {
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
};
