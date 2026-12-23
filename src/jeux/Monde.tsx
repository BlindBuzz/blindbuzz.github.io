// GéoBuzz : la carte du monde (fond Natural Earth, domaine public, fabriqué par tools/carte.mjs), sur le grand écran et sur les téléphones.
import { useCallback, useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { reduced } from '../components/fx';
import { L, versLat, versLon, versX, versY } from './carte';

interface Fond { h: number; d: Path2D }
let fond: Promise<Fond> | null = null;
export const chargerFond = (): Promise<Fond> => (fond ??= fetch('geo/monde.json').then((r) => { if (!r.ok) throw new Error('carte'); return r.json(); })
  .then((j: { h: number; d: string }) => ({ h: j.h, d: new Path2D(j.d) })).catch((e) => { fond = null; throw e; }));

/** centre de la vue (en unités de la carte) et pixels par unité */
interface Vue { x: number; y: number; z: number }
export interface Epingle { lat: number; lon: number; emoji: string; cible?: boolean }

const modulo = (x: number) => ((x % L) + L) % L;

function peindre(cv: HTMLCanvasElement, f: Fond, v: Vue, epingles: Epingle[]) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#16324f';
  ctx.fillRect(0, 0, w, h);
  const z = v.z * dpr, gauche = v.x - w / z / 2, haut = v.y - h / z / 2;
  // un tour de plus de chaque côté : la Russie dépasse le bord de la carte
  for (let k = Math.floor(gauche / L) - 1; k * L < gauche + w / z + L; k++) {
    ctx.setTransform(z, 0, 0, z, (k * L - gauche) * z, -haut * z);
    ctx.fillStyle = '#7fb77e';
    ctx.fill(f.d, 'evenodd');
    ctx.strokeStyle = '#2f5d50';
    ctx.lineWidth = (1.1 * dpr) / z;
    ctx.stroke(f.d);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // chaque épingle est placée sur le tour du monde le plus proche du centre
  const px = (e: Epingle): [number, number] => { let x = modulo(versX(e.lon) - v.x); if (x > L / 2) x -= L; return [w / 2 + x * z, h / 2 + (versY(e.lat) - v.y) * z]; };
  const cible = epingles.find((e) => e.cible);
  const t = Math.max(26, Math.min(44, r.width / 26)) * dpr;
  if (cible) {
    const [cx, cy] = px(cible);
    ctx.setLineDash([8 * dpr, 7 * dpr]); ctx.lineWidth = 2.5 * dpr; ctx.strokeStyle = 'rgba(18,8,31,.55)';
    for (const e of epingles) if (!e.cible) { const [x, y] = px(e); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  for (const e of [...epingles].sort((a, b) => Number(!!a.cible) - Number(!!b.cible))) {
    const [x, y] = px(e);
    ctx.beginPath(); ctx.arc(x, y, 5 * dpr, 0, 7); ctx.fillStyle = e.cible ? '#ffd43b' : '#ff3d7f'; ctx.fill();
    ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#12081f'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - t * 0.32, y - t * 0.75); ctx.lineTo(x + t * 0.32, y - t * 0.75); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - t * 1.05, t * 0.52, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `${t * 0.62}px "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#12081f';
    ctx.fillText(e.emoji, x, y - t * 1.02);
  }
}

function useFond() {
  const [f, setF] = useState<Fond | null>(null);
  const [rate, setRate] = useState(false);
  const [essai, setEssai] = useState(0);
  useEffect(() => { let ici = true; setRate(false); chargerFond().then((x) => { if (ici) setF(x); }).catch(() => { if (ici) setRate(true); }); return () => { ici = false; }; }, [essai]);
  return { f, rate, encore: () => setEssai((n) => n + 1) };
}

/** Vue qui montre toutes les épingles (avec de la marge), en passant par le chemin le plus court autour du globe */
function cadrer(ep: Epingle[], w: number, h: number, hMonde: number): Vue {
  const base = Math.max(w / L, h / hMonde);
  if (!ep.length) return { x: versX(12), y: hMonde / 2, z: base };
  const c = ep.find((e) => e.cible) ?? ep[0], x0 = versX(c.lon);
  const xs = ep.map((e) => { let d = modulo(versX(e.lon) - x0); if (d > L / 2) d -= L; return x0 + d; }), ys = ep.map((e) => versY(e.lat));
  const [a, b, d, e] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const z = Math.max(base, Math.min(1.1, (w * 0.8) / Math.max(1, b - a), (h * 0.62) / Math.max(1, e - d)));
  return borner({ x: (a + b) / 2, y: (d + e) / 2 - (h * 0.06) / z, z }, h, hMonde);
}
const borner = (v: Vue, h: number, hMonde: number): Vue => { const m = Math.min(hMonde / 2, h / v.z / 2); return { ...v, y: Math.max(m, Math.min(hMonde - m, v.y)) }; };

/** Grand écran : le monde entier, puis un zoom vers les réponses */
export function MondeEcran({ epingles }: { epingles: Epingle[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { f, rate, encore } = useFond();
  const vue = useRef<Vue | null>(null);
  const cle = JSON.stringify(epingles);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !f) return;
    const ep = JSON.parse(cle) as Epingle[];
    let raf = 0;
    const but = () => { const r = cv.getBoundingClientRect(); return cadrer(ep, r.width, r.height, f.h); };
    const de = vue.current, t0 = performance.now(), duree = !de || !ep.length || reduced() ? 0 : 1600;
    const pas = (t: number) => {
      const a = but(), k = duree ? Math.min(1, Math.max(0, (t - t0) / duree)) : 1, s = k * k * (3 - 2 * k);
      let dx = modulo(a.x - (de?.x ?? a.x)); if (dx > L / 2) dx -= L;
      vue.current = k < 1 && de ? { x: de.x + dx * s, y: de.y + (a.y - de.y) * s, z: de.z * (a.z / de.z) ** s } : a;
      peindre(cv, f, vue.current, ep);
      if (k < 1) raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    const ro = new ResizeObserver(() => { if (vue.current) { vue.current = but(); peindre(cv, f, vue.current, ep); } });
    ro.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [f, cle]);
  return <div className="jx-monde">{rate && <p className="jx-monde-rate">La carte n'a pas pu être chargée. <button className="btn btn-sm" onClick={encore}>Réessayer</button></p>}<canvas ref={ref} /></div>;
}

/** Téléphone : on déplace, on pince pour zoomer, on touche pour poser l'épingle, on valide */
export function CarteTel({ onSend }: { onSend: (v: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { f, rate, encore } = useFond();
  const vue = useRef<Vue | null>(null);
  const [pose, setPose] = useState<[number, number] | null>(null);
  const der = useRef(pose); der.current = pose;
  const doigts = useRef(new Map<number, { x: number; y: number }>());
  const geste = useRef({ bouge: 0, ecart: 0, multi: false });
  const mini = useCallback(() => { const r = ref.current!.getBoundingClientRect(); return Math.max(r.height / f!.h, r.width / L); }, [f]);
  const redessiner = useCallback(() => {
    const cv = ref.current;
    if (!cv || !f) return;
    const r = cv.getBoundingClientRect();
    vue.current ??= { x: versX(12), y: versY(35), z: mini() };
    const z = Math.max(mini(), Math.min(1.6, vue.current.z));
    vue.current = borner({ ...vue.current, z, x: modulo(vue.current.x) }, r.height, f.h);
    peindre(cv, f, vue.current, der.current ? [{ lat: der.current[0], lon: der.current[1], emoji: '📍' }] : []);
  }, [f, mini]);
  useEffect(() => { redessiner(); }, [redessiner, pose]);
  useEffect(() => { const ro = new ResizeObserver(() => redessiner()); if (ref.current) ro.observe(ref.current); return () => ro.disconnect(); }, [redessiner]);

  /** zoom qui garde sous le doigt le point (px, py), mesuré depuis le centre */
  const zoomer = (k: number, px = 0, py = 0) => {
    const v = vue.current;
    if (!v || !f) return;
    const z = Math.max(mini(), Math.min(1.6, v.z * k));
    vue.current = { x: v.x + px / v.z - px / z, y: v.y + py / v.z - py / z, z };
    redessiner();
  };
  const centre = () => { const r = ref.current!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const debut = (e: PointerEvent) => {
    ref.current!.setPointerCapture(e.pointerId);
    if (!doigts.current.size) geste.current = { bouge: 0, ecart: 0, multi: false };
    doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (doigts.current.size > 1) geste.current = { ...geste.current, multi: true, ecart: 0 };
  };
  const bouge = (e: PointerEvent) => {
    const d = doigts.current.get(e.pointerId), v = vue.current;
    if (!d || !v) return;
    const dx = (e.clientX - d.x) / doigts.current.size, dy = (e.clientY - d.y) / doigts.current.size;
    d.x = e.clientX; d.y = e.clientY;
    geste.current.bouge += Math.abs(dx) + Math.abs(dy);
    // un toucher tremble toujours un peu : on ne déplace la carte qu'après quelques pixels
    if (geste.current.bouge < 8 && !geste.current.multi) return;
    vue.current = { ...v, x: v.x - dx / v.z, y: v.y - dy / v.z };
    if (doigts.current.size === 2) {
      const [a, b] = [...doigts.current.values()], ecart = Math.hypot(a.x - b.x, a.y - b.y), c = centre();
      if (geste.current.ecart) zoomer(ecart / geste.current.ecart, (a.x + b.x) / 2 - c.x, (a.y + b.y) / 2 - c.y);
      geste.current.ecart = ecart;
    }
    redessiner();
  };
  const fin = (e: PointerEvent) => {
    if (!doigts.current.delete(e.pointerId)) return;
    geste.current.ecart = 0;
    const v = vue.current;
    if (doigts.current.size || geste.current.multi || geste.current.bouge >= 8 || !v || e.type === 'pointercancel') return;
    const c = centre();
    const lat = versLat(v.y + (e.clientY - c.y) / v.z), lon = versLon(v.x + (e.clientX - c.x) / v.z);
    navigator.vibrate?.(15);
    setPose([Math.max(-58, Math.min(84, lat)), lon]);
  };
  const molette = (e: WheelEvent) => { const c = centre(); zoomer(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - c.x, e.clientY - c.y); };
  const plus = () => {
    // le bouton + rapproche l'épingle du centre : on affine sans la perdre de vue
    if (pose && vue.current) vue.current = { ...vue.current, x: versX(pose[1]), y: versY(pose[0]) };
    zoomer(1.9);
  };
  return (
    <div className="jx-carte-tel">
      <div className="jx-carte-cadre">
        {rate && <p className="jx-monde-rate">La carte n'a pas pu être chargée. <button className="btn btn-sm" onClick={encore}>Réessayer</button></p>}
        <canvas ref={ref} onPointerDown={debut} onPointerMove={bouge} onPointerUp={fin} onPointerCancel={fin} onWheel={molette} />
        <div className="jx-zoom"><button className="btn" aria-label="Zoomer" onClick={plus}>+</button><button className="btn" aria-label="Dézoomer" onClick={() => zoomer(1 / 1.9)}>−</button></div>
      </div>
      <button className="btn btn-primary btn-big" disabled={!pose} onClick={() => pose && onSend(`${pose[0].toFixed(3)},${pose[1].toFixed(3)}`)}>{pose ? '📍 Valider' : 'Touche la carte pour poser ton épingle'}</button>
    </div>
  );
}
