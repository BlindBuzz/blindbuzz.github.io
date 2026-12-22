import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { CATEGORIES, DIFFICULTIES } from '../bank';
import type { Card } from '../net/protocol';
import { fmtYear } from '../game/rules';
import type { Difficulty } from '../types';
import { PALETTE, Typewriter, useCountUp, useParticleBudget } from './fx';

// ---------- Routage par « # » (compatible GitHub Pages) ----------
export function useHashRoute(): { path: string[]; query: URLSearchParams } {
  const read = () => {
    const h = location.hash.replace(/^#\/?/, '');
    const [p, q] = h.split('?');
    return { path: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q ?? '') };
  };
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
export const go = (path: string) => { location.hash = path.startsWith('#') ? path : `#${path}`; };

/** Adresse de l'application (sans le #) */
export const appUrl = () => location.href.split('#')[0].replace(/index\.html$/, '');

/**
 * Adresse à mettre dans le QR code pour les téléphones.
 * 1. réglage « Adresse pour les téléphones » s'il est rempli ;
 * 2. sur localhost en développement : l'adresse du PC sur le Wi-Fi (donnée par le serveur, /lan.json) ;
 * 3. sinon l'adresse actuelle.
 */
const PHONE_KEY = 'buzzik.phoneUrl';
export const getPhoneUrlSetting = () => localStorage.getItem(PHONE_KEY) || '';
export const setPhoneUrlSetting = (v: string) => (v ? localStorage.setItem(PHONE_KEY, v) : localStorage.removeItem(PHONE_KEY));

export function usePhoneBaseUrl(): string {
  const [url, setUrl] = useState(() => getPhoneUrlSetting() || appUrl());
  useEffect(() => {
    if (getPhoneUrlSetting()) return;
    if (!/^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
    fetch('lan.json').then((r) => (r.ok ? r.json() : null)).then((d: { urls?: string[] } | null) => {
      if (d?.urls?.[0]) setUrl(d.urls[0]);
    }).catch(() => {});
  }, []);
  return url.endsWith('/') ? url : `${url}/`;
}

// ---------- Horloge : les téléphones recalent leur heure sur celle de l'animateur ----------
export function useClockOffset(hostNow: number | undefined): number {
  const off = useRef(0);
  const samples = useRef<number[]>([]);
  if (hostNow) {
    const o = hostNow - Date.now();
    samples.current = [...samples.current.slice(-6), o];
    // on garde le plus grand décalage observé (le message le moins retardé)
    off.current = Math.max(...samples.current);
  }
  return off.current;
}

export function useNow(interval = 100): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

/** Anneau de compte à rebours */
export function Ring({ left, total, size = 120, label, color }: { left: number; total: number; size?: number; label?: ReactNode; color?: string }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const sec = Math.ceil(left / 1000);
  const urgent = sec <= 3 && left > 0;
  const col = color ?? (urgent ? 'var(--hot)' : 'var(--accent)');
  return (
    <div className={`ring ${urgent ? 'urgent' : ''}`} style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgba(0,0,0,.25)" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset .12s linear' }} />
      </svg>
      <span key={urgent ? sec : 'n'} className={urgent ? 'ring-tick' : ''} style={{ fontSize: size / 2.8 }}>{label ?? sec}</span>
    </div>
  );
}

// ---------- QR code ----------
export function QR({ text, size = 200 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then(setSvg).catch(() => setSvg(''));
  }, [text]);
  return <div className="qr" style={{ width: size + 24, height: size + 24 }} dangerouslySetInnerHTML={{ __html: svg.replace('<svg', `<svg width="${size}" height="${size}"`) }} />;
}

// ---------- Fiche d'une œuvre ----------
/** Fiche d'une œuvre. Sans `year` ni `difficulty` (TimeBuzz pendant l'écoute), ils ne sont simplement pas affichés. */
/** QuizzBuzz : la question, sa réponse et une précision */
function CarteQuizz({ card, big }: { card: Omit<Card, 'difficulty'>; big?: boolean }) {
  return (
    <div className={`qz-carte ${big ? 'big' : ''}`}>
      <div className="qz-carte-q">{card.question}</div>
      <h2 className="qz-carte-r">{card.title}</h2>
      {!!card.aliases?.length && <div className="qz-carte-a">Accepté aussi : {card.aliases.join(', ')}</div>}
      {card.detail && <div className="qz-carte-x">{card.detail}</div>}
    </div>
  );
}

export function CardView(p: { card: Omit<Card, 'difficulty'> & { difficulty?: Difficulty }; big?: boolean; yearBig?: boolean; compact?: boolean }) {
  return p.card.question ? <CarteQuizz card={p.card} big={p.big} /> : <CarteOeuvre {...p} />;
}

function CarteOeuvre({ card, big, yearBig, compact }: { card: Omit<Card, 'difficulty'> & { difficulty?: Difficulty }; big?: boolean; yearBig?: boolean; compact?: boolean }) {
  const cat = CATEGORIES[card.category] ?? CATEGORIES.autre;
  const [imgOk, setImgOk] = useState(true);
  const face = card.cover && imgOk
    ? <>{/* pochettes carrées et logos de jeux : image entière, fond flouté derrière */}
        <img className="cover-blur" src={card.cover} alt="" aria-hidden="true" />
        <img className="cover-img" src={card.cover} alt="" onError={() => setImgOk(false)} /></>
    : <div className="work-cover-ph">{cat.emoji}</div>;
  return (
    <div className={`work-card ${big ? 'big' : ''} ${compact ? 'compact' : ''}`} style={{ ['--cat' as string]: cat.color }}>
      <div className="work-cover">
        {big ? (
          // la jaquette se retourne comme une carte : dos « ? » puis face
          <div className="cover-flip">
            <div className="cover-face">{face}</div>
            <div className="cover-back">?</div>
          </div>
        ) : face}
      </div>
      <div className="work-info">
        <div className="row">
          <span className="cat-badge">{cat.emoji} {cat.label}</span>
          {card.difficulty && <span className="stars" title={DIFFICULTIES[card.difficulty]?.label}>{DIFFICULTIES[card.difficulty]?.stars}</span>}
        </div>
        <h2 className="work-title">{big ? <Typewriter text={card.title} delay={750} /> : card.title}</h2>
        {card.detail && <div className="work-detail">{card.detail}</div>}
        {card.year !== undefined && <div className={`work-year ${yearBig ? 'year-huge' : ''} ${fmtYear(card.year).length > 6 ? 'long' : ''}`}>{fmtYear(card.year)}</div>}
        {!card.detail && (card.song || card.artist) && (
          <div className="work-song">♪ {card.song}{card.song && card.artist ? ' — ' : ''}{card.artist}</div>
        )}
        {card.credit && card.cover && <div className="work-credit">Image : Wikimedia Commons</div>}
      </div>
    </div>
  );
}

// ---------- Divers ----------
export function Modal({ children, onClose, wide }: { children: ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`}>{children}</div>
    </div>
  );
}

/** Confettis légers : 70 pièces au plus, retirées du DOM quand elles sont tombées. `after` : attendre N ms avant de les lancer. */
export function Confetti({ count = 70, after = 0, life = 7000 }: { count?: number; after?: number; life?: number }) {
  const [on, setOn] = useState(after <= 0);
  useEffect(() => {
    if (after <= 0) return;
    const t = window.setTimeout(() => setOn(true), after);
    return () => clearTimeout(t);
  }, [after]);
  return on ? <ConfettiPieces count={Math.min(count, 70)} life={life} /> : null;
}

function ConfettiPieces({ count, life }: { count: number; life: number }) {
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 1.2, dur: 2.5 + Math.random() * 2.2, color: PALETTE[i % PALETTE.length],
  })), [count]);
  const run = useParticleBudget(count, life);
  if (!run) return null;
  return <>{pieces.map((p, i) => <span key={i} className="confetti" style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }} />)}</>;
}

export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}

export const EMOJIS = ['🦊', '🐼', '🐸', '🐙', '🦄', '🐯', '🐵', '🐧', '🦖', '🐝', '🦉', '🐳', '🍕', '🌮', '🍩', '👽', '🤖', '👻', '🎃', '⭐', '🔥', '🌈', '🎸', '🥁', '🎺', '🎧', '😎', '🤠', '🥷', '🧙'];

/** Joueurs en pastilles (salle d'attente, bas de l'écran). Quand le score monte : « +N » qui s'envole et score qui défile. */
export function PlayerChip({ emoji, name, score, dim, hot, color, children }: { emoji: string; name: string; score?: number; dim?: boolean; hot?: boolean; color?: string; children?: ReactNode }) {
  const shown = useCountUp(score ?? 0);
  const prev = useRef(score);
  const [fly, setFly] = useState<{ n: number; k: number } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = score;
    if (score === undefined || before === undefined || score <= before) return;
    setFly({ n: score - before, k: Date.now() });
    const t = window.setTimeout(() => setFly(null), 1700);
    return () => clearTimeout(t);
  }, [score]);
  return (
    <div className={`pchip ${dim ? 'dim' : ''} ${hot ? 'hot' : ''} ${color ? 'teamed' : ''}`} style={color ? { ['--team' as string]: color } : undefined}>
      <span className="pchip-e">{emoji}</span>
      <span className="pchip-n">{name}</span>
      {score !== undefined && <b className={`pchip-s ${fly ? 'bump' : ''}`}>{shown}</b>}
      {fly && <span key={fly.k} className="pts-fly">+{fly.n}</span>}
      {children}
    </div>
  );
}
