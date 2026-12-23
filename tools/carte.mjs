// GéoBuzz : fabrique public/geo/monde.json (fond de carte) et public/geo/drapeaux/*.svg.
// Usage : node tools/carte.mjs <dossier de world-atlas@2> <dossier de flag-icons@7>   (paquets npm décompressés, rien à installer)
// Sources : Natural Earth (domaine public) via world-atlas ; flag-icons (licence MIT, copiée dans public/geo/drapeaux/LICENSE).
import fs from 'node:fs';
import path from 'node:path';

const [atlas, drapeaux] = process.argv.slice(2);
if (!atlas || !drapeaux) { console.error('Il manque les deux dossiers.'); process.exit(1); }

// même projection (Miller) que src/jeux/carte.ts : largeur 10000, du 84e degré nord au 58e degré sud
const L = 10000, NORD = 84, SUD = -58;
const mil = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180));
const X = (lon) => ((lon + 180) / 360) * L;
const Y = (lat) => ((mil(NORD) - mil(Math.max(-85, Math.min(NORD, lat)))) / (2 * Math.PI)) * L;
const H = Math.round(Y(SUD));

const topo = JSON.parse(fs.readFileSync(path.join(atlas, 'countries-50m.json'), 'utf8'));
const { scale: [kx, ky], translate: [tx, ty] } = topo.transform;
/** arcs simplifiés une seule fois : deux pays voisins gardent exactement la même frontière */
const arcs = topo.arcs.map((a) => {
  let x = 0, y = 0;
  const pts = a.map(([dx, dy]) => { x += dx; y += dy; return [Math.round(X(x * kx + tx)), Math.round(Y(y * ky + ty))]; });
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const [px, py] = out[out.length - 1]; if (Math.hypot(pts[i][0] - px, pts[i][1] - py) >= 3) out.push(pts[i]); }
  out.push(pts[pts.length - 1]);
  return out;
});
const anneau = (ids) => {
  const l = [];
  for (const i of ids) { const a = i >= 0 ? arcs[i] : [...arcs[~i]].reverse(); l.push(...(l.length ? a.slice(1) : a)); }
  // pays coupé par la ligne de changement de date (Russie, Fidji) : on le déroule au-delà du bord, la carte se répète sur les côtés
  let saut = 0;
  for (let i = 1, avant = l[0][0]; i < l.length; i++) { const x = l[i][0]; if (x - avant > L / 2) saut -= L; else if (avant - x > L / 2) saut += L; avant = x; l[i] = [x + saut, l[i][1]]; }
  const xs = l.map((p) => p[0]), ys = l.map((p) => p[1]);
  if (l.length < 4 || Math.min(...ys) > H) return '';
  // un îlot plus petit que quelques unités devient un petit losange : il reste visible en zoomant
  if (Math.max(...xs) - Math.min(...xs) < 3 && Math.max(...ys) - Math.min(...ys) < 3) return `M${xs[0]} ${ys[0]}l3 3-3 3-3-3z`;
  let d = `M${l[0][0]} ${l[0][1]}l`, [cx, cy] = l[0], premier = true;
  for (const [x, y] of l.slice(1)) {
    const dx = x - cx, dy = y - cy; if (!dx && !dy) continue;
    d += `${premier || dx < 0 ? '' : ' '}${dx}${dy < 0 ? '' : ' '}${dy}`; premier = false; cx = x; cy = y;
  }
  return premier ? '' : `${d}z`;
};
let d = '';
for (const g of topo.objects.countries.geometries) {
  if (g.properties?.name === 'Antarctica') continue;
  const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
  for (const p of polys) for (const r of p) d += anneau(r);
}
const ici = path.resolve(import.meta.dirname, '..');
const sortie = path.join(ici, 'public', 'geo', 'drapeaux');
fs.mkdirSync(sortie, { recursive: true });
fs.writeFileSync(path.join(ici, 'public', 'geo', 'monde.json'), JSON.stringify({ l: L, h: H, d }));
const src = fs.readFileSync(path.join(ici, 'src', 'jeux', 'pays.ts'), 'utf8');
const codes = [...src.matchAll(/^\s*\['([a-z]{2})', ['"][A-ZÀ-Ý]/gm)].map((m) => m[1]);
for (const c of codes) fs.copyFileSync(path.join(drapeaux, 'flags', '4x3', `${c}.svg`), path.join(sortie, `${c}.svg`));
fs.copyFileSync(path.join(drapeaux, 'LICENSE'), path.join(sortie, 'LICENSE'));
console.log(`carte ${Math.round(d.length / 1000)} Ko (${L} x ${H}), ${codes.length} drapeaux`);
