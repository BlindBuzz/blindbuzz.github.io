import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

// ---------- Petite boîte à outils d'animation ----------
// Les durées, courbes et keyframes sont dans src/styles.css (variables --dur-*, --ease-*).
// Ici : ce que le CSS seul ne sait pas faire (compteur animé, FLIP, particules, machine à écrire, tilt).
// Règle : on n'anime que transform et opacity, et on respecte « réduire les animations ».

export const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Variables CSS dans un style React */
export const cssVars = (o: Record<string, string | number>) => o as CSSProperties;

export const PALETTE = ['#ff3d7f', '#7c4dff', '#ffd43b', '#4dabf7', '#69db7c', '#ffa94d'];

// ---------- budget de particules : jamais plus de ~80 éléments à l'écran en même temps ----------
const MAX_DOM = 80;
let live = 0;

/** Réserve `n` éléments pendant `life` ms. Renvoie false si le budget est dépassé, si c'est fini, ou en mode « réduire les animations ». */
export function useParticleBudget(n: number, life: number): boolean {
  const [run, setRun] = useState(() => !reduced());
  useEffect(() => {
    if (reduced() || live + n > MAX_DOM) { setRun(false); return; }
    live += n;
    let held = true;
    const release = () => { if (held) { held = false; live -= n; } };
    const t = window.setTimeout(() => { release(); setRun(false); }, life);
    return () => { clearTimeout(t); release(); };
  }, [n, life]);
  return run;
}

/** Explosion de particules (confettis ronds ou emojis) autour d'un point. Se retire toute seule. */
export function Burst({ count = 36, colors = PALETTE, emojis, x = '50%', y = '50%', spread = 220, life = 1500, fixed }: {
  count?: number; colors?: string[]; emojis?: string[]; x?: string; y?: string; spread?: number; life?: number; fixed?: boolean;
}) {
  const n = Math.min(count, 60);
  const [parts] = useState(() => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const d = spread * (0.45 + Math.random() * 0.7);
    return {
      dx: Math.round(Math.cos(a) * d), dy: Math.round(Math.sin(a) * d - spread * 0.25), r: Math.round((Math.random() - 0.5) * 720),
      s: +(0.7 + Math.random() * 0.8).toFixed(2), c: colors[i % colors.length], e: emojis?.[i % emojis.length], dl: Math.round(Math.random() * 90),
    };
  }));
  const run = useParticleBudget(n, life);
  if (!run) return null;
  return (
    <div className={`burst ${fixed ? 'fixed' : ''}`} style={{ left: x, top: y }} aria-hidden>
      {parts.map((p, i) => (
        <span key={i} className={p.e ? 'burst-e' : ''} style={cssVars({ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--r': `${p.r}deg`, '--s': p.s, background: p.e ? 'none' : p.c, animationDelay: `${p.dl}ms` })}>{p.e}</span>
      ))}
    </div>
  );
}

/** Pluie d'emojis (trophée gagné) : tombent depuis le haut de l'écran puis disparaissent */
export function EmojiRain({ emojis, count = 24, life = 5200 }: { emojis: string[]; count?: number; life?: number }) {
  const n = Math.min(count, 40);
  const [parts] = useState(() => Array.from({ length: n }, (_, i) => ({
    left: Math.round(Math.random() * 94), delay: Math.round(Math.random() * 1600), dur: 2200 + Math.round(Math.random() * 1400), size: 1.3 + Math.random() * 1.2, e: emojis[i % emojis.length],
  })));
  const run = useParticleBudget(n, life);
  if (!run) return null;
  return (
    <div className="rain" aria-hidden>
      {parts.map((p, i) => <span key={i} style={{ left: `${p.left}%`, fontSize: `${p.size}em`, animationDelay: `${p.delay}ms`, animationDuration: `${p.dur}ms` }}>{p.e}</span>)}
    </div>
  );
}

/** Affiche ses enfants après `ms` millisecondes */
export function Delayed({ ms, children }: { ms: number; children: ReactNode }) {
  const [on, setOn] = useState(ms <= 0);
  useEffect(() => {
    if (ms <= 0) return;
    const t = window.setTimeout(() => setOn(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return on ? <>{children}</> : null;
}

// ---------- compteur animé ----------
/** Valeur affichée qui « défile » vers `target`. `from` : valeur de départ au premier affichage (sinon pas d'animation au départ). */
export function useCountUp(target: number, from?: number, ms = 800): number {
  const [val, setVal] = useState(from ?? target);
  const cur = useRef(val);
  cur.current = val;
  useEffect(() => {
    const start = cur.current;
    if (start === target) return;
    if (reduced()) { setVal(target); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setVal(Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // filet de sécurité (onglet en arrière-plan : requestAnimationFrame est suspendu)
    const fin = window.setTimeout(() => setVal(target), ms + 60);
    return () => { cancelAnimationFrame(raf); clearTimeout(fin); };
  }, [target, ms]);
  return val;
}

export function CountUp({ value, from, ms }: { value: number; from?: number; ms?: number }) {
  return <>{useCountUp(value, from, ms)}</>;
}

/** Une valeur qui passe de `from` à `target` juste après l'affichage (pour une transition CSS, ex. barre de score) */
export function useGrow(target: number, from = 0): number {
  const [v, setV] = useState(reduced() ? target : from);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setV(target)));
    const fin = window.setTimeout(() => setV(target), 120);
    return () => { cancelAnimationFrame(id); clearTimeout(fin); };
  }, [target]);
  return v;
}

// ---------- FLIP : les éléments [data-flip="clé"] glissent vers leur nouvelle place ----------
export function useFlip<T extends HTMLElement>(orderKey: string) {
  const ref = useRef<T>(null);
  const pos = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const next = new Map<string, { x: number; y: number }>();
    root.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
      const key = el.dataset.flip!;
      // offsetTop/Left ignorent les transformations en cours : mesure fiable même pendant une animation d'entrée
      const cur = { x: el.offsetLeft, y: el.offsetTop };
      next.set(key, cur);
      const old = pos.current.get(key);
      if (old && !reduced() && (old.x !== cur.x || old.y !== cur.y)) {
        el.animate([{ transform: `translate(${old.x - cur.x}px, ${old.y - cur.y}px)` }, { transform: 'translate(0, 0)' }], { duration: 750, easing: 'cubic-bezier(.34, 1.4, .64, 1)' });
      }
    });
    pos.current = next;
  }, [orderKey]);
  return ref;
}

// ---------- classement : position précédente, flèches ▲▼, ordre « avant » puis « après » ----------
interface Standing { pid: string; score: number; rank: number }
let lastBoard = new Map<string, { score: number; rank: number }>();

export interface StandingRow<P> { p: P; prevScore?: number; prevRank?: number; delta: number }

/**
 * Compare avec le dernier classement affiché. Les lignes apparaissent d'abord dans l'ancien ordre
 * (barres qui poussent), puis glissent vers leur nouvelle place (`settled` passe à true).
 */
export function useStandings<P extends Standing>(all: P[], limit: number) {
  const [prev] = useState(() => {
    const m = new Map(lastBoard);
    if (all.some((p) => (m.get(p.pid)?.score ?? 0) > p.score)) m.clear(); // nouvelle partie : rien à comparer
    return m;
  });
  const top = all.slice(0, limit);
  const hasPrev = top.some((p) => prev.has(p.pid));
  const [settled, setSettled] = useState(!hasPrev || reduced());
  useEffect(() => {
    lastBoard = new Map(all.map((p) => [p.pid, { score: p.score, rank: p.rank }]));
    if (settled) return;
    const t = window.setTimeout(() => setSettled(true), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ordered = settled ? top : [...top].sort((a, b) => (prev.get(a.pid)?.rank ?? 100 + a.rank) - (prev.get(b.pid)?.rank ?? 100 + b.rank));
  const rows: StandingRow<P>[] = ordered.map((p) => {
    const o = prev.get(p.pid);
    return { p, prevScore: o?.score, prevRank: o?.rank, delta: o ? o.rank - p.rank : 0 };
  });
  return { rows, settled };
}

/** ▲2 / ▼1 : progression depuis le classement précédent (rien si la place n'a pas changé) */
export function RankArrow({ delta }: { delta: number }) {
  if (!delta) return <span className="rank-arrow" />;
  return <span className={`rank-arrow ${delta > 0 ? 'up' : 'down'}`} title={delta > 0 ? 'Monte au classement' : 'Descend au classement'}>{delta > 0 ? '▲' : '▼'}{Math.abs(delta)}</span>;
}

// ---------- titre qui s'écrit lettre par lettre ----------
export function Typewriter({ text, delay = 0, total = 1300 }: { text: string; delay?: number; total?: number }) {
  if (reduced()) return <>{text}</>;
  const chars = [...text];
  const step = Math.min(45, total / Math.max(1, chars.length));
  // lettres groupées par mot : la ligne ne se coupe jamais au milieu d'un mot
  const words: { c: string; i: number }[][] = [[]];
  chars.forEach((c, i) => { if (c === ' ') words.push([]); else words[words.length - 1].push({ c, i }); });
  return (
    <>
      {words.map((w, wi) => (
        <Fragment key={wi}>
          {wi > 0 && ' '}
          <span className="tw-word">{w.map(({ c, i }) => <span key={i} className="tw" style={{ animationDelay: `${Math.round(delay + i * step)}ms` }}>{c}</span>)}</span>
        </Fragment>
      ))}
    </>
  );
}

// ---------- tilt 3D au survol (souris seulement) ----------
export const tilt = {
  onPointerMove(e: ReactPointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse' || reduced()) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${((px - 0.5) * 12).toFixed(1)}deg`);
    el.style.setProperty('--rx', `${((0.5 - py) * 12).toFixed(1)}deg`);
    el.style.setProperty('--mx', `${(px * 100).toFixed(0)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(0)}%`);
  },
  onPointerLeave(e: ReactPointerEvent<HTMLElement>) {
    const el = e.currentTarget;
    ['--rx', '--ry', '--mx', '--my'].forEach((k) => el.style.removeProperty(k));
  },
};
