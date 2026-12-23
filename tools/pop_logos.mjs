// PopBuzz : dessine les logos (.tmp/work/pop/src/logos.json) et les silhouettes de pays en images, avec Edge.
// Usage : node tools/pop_logos.mjs   (depuis PowerShell) ; silhouettes : Natural Earth (domaine public) via world-atlas, .tmp/work/pop/src/monde50.json
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const P = '.tmp/work/pop/', T = 640;
const b = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const p = await b.newPage(); await p.setViewport({ width: T, height: T });
const page = async (svg, fond, fichier) => {
  // image isolée (<img>) : aucun script d'un SVG téléchargé ne peut s'exécuter
  await p.setContent(`<style>*{margin:0}body{width:${T}px;height:${T}px;display:grid;place-items:center;background:${fond}}img{width:${T * 0.7}px;height:${T * 0.7}px;object-fit:contain}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`, { waitUntil: 'load' });
  await p.screenshot({ path: fichier, type: 'jpeg', quality: 90 });
};
fs.mkdirSync(`${P}img/logo`, { recursive: true }); fs.mkdirSync(`${P}img/pays`, { recursive: true });
for (const l of JSON.parse(fs.readFileSync(`${P}src/logos.json`, 'utf8'))) {
  const [r, g, v] = l.hex ? [0, 2, 4].map((i) => parseInt(l.hex.slice(i, i + 2), 16)) : [0, 0, 0], clair = (r * 299 + g * 587 + v * 114) / 1000 > 190;
  await page(l.hex ? l.svg.replace('<svg', `<svg fill="#${l.hex}"`) : l.svg, l.hex && clair ? '#26262e' : '#ffffff', `${P}img/${l.cle}.jpg`);
}
// silhouettes : projection locale (chaque pays gardé droit), petites îles lointaines retirées
const topo = JSON.parse(fs.readFileSync(`${P}src/monde50.json`, 'utf8')), { scale: [kx, ky], translate: [tx, ty] } = topo.transform;
const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * kx + tx, y * ky + ty]; }); });
const anneau = (ids) => ids.flatMap((i, k) => { const a = i >= 0 ? arcs[i] : [...arcs[~i]].reverse(); return k ? a.slice(1) : a; });
const aire = (l) => Math.abs(l.reduce((s, [x, y], i) => { const [u, v] = l[(i + 1) % l.length]; return s + (x * v - u * y) * Math.cos((y * Math.PI) / 180); }, 0) / 2);
const VOULUS = fs.readFileSync(`${P}silhouettes.txt`, 'utf8').split(/\r?\n/).filter((x) => x && !x.startsWith('#')).map((x) => x.split('|'));
for (const [code, nom] of VOULUS) {
  const g = topo.objects.countries.geometries.find((x) => x.properties.name === nom);
  if (!g) { console.log('silhouette introuvable :', nom); continue; }
  let polys = (g.type === 'Polygon' ? [g.arcs] : g.arcs).map((q) => q.map(anneau));
  // pays à cheval sur la date (Russie, Fidji, Nouvelle-Zélande) : longitudes remises bout à bout
  if (['ru', 'fj', 'nz'].includes(code)) polys = polys.map((q) => q.map((l) => l.map(([x, y]) => [x < 0 ? x + 360 : x, y])));
  const grand = polys.reduce((m, q) => (aire(q[0]) > aire(m[0]) ? q : m)), c = grand[0].reduce((s, [x, y]) => [s[0] + x / grand[0].length, s[1] + y / grand[0].length], [0, 0]);
  const xs0 = grand[0].map((q) => q[0]), ys0 = grand[0].map((q) => q[1]), tl = Math.max(...xs0) - Math.min(...xs0), th = Math.max(...ys0) - Math.min(...ys0), loin = Math.max(tl, th);
  const garde = polys.filter((q) => q === grand || (aire(q[0]) > aire(grand[0]) / 900 && Math.hypot(q[0][0][0] - c[0], q[0][0][1] - c[1]) < loin * 1.15));
  const k = Math.cos((c[1] * Math.PI) / 180), pts = garde.map((q) => q.map((l) => l.map(([x, y]) => [x * k, -y]))), tous = pts.flat(2);
  const x0 = Math.min(...tous.map((q) => q[0])), x1 = Math.max(...tous.map((q) => q[0])), y0 = Math.min(...tous.map((q) => q[1])), y1 = Math.max(...tous.map((q) => q[1])), e = 1000 / Math.max(x1 - x0, y1 - y0);
  const d = pts.map((q) => q.map((l) => `M${l.map(([x, y]) => `${((x - x0) * e).toFixed(1)} ${((y - y0) * e).toFixed(1)}`).join('L')}Z`).join('')).join('');
  await page(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(x1 - x0) * e} ${(y1 - y0) * e}" width="${(x1 - x0) * e}" height="${(y1 - y0) * e}"><path fill-rule="evenodd" fill="#ffd43b" d="${d}"/></svg>`, '#1d1430', `${P}img/pays/${code}.jpg`);
}
await b.close(); console.log('fini');
