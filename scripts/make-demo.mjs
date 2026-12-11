// Crée une petite banque de DÉMONSTRATION (mélodies du domaine public synthétisées, jaquettes dessinées)
// pour tester le site avant d'avoir la vraie banque. Usage : node scripts/make-demo.mjs
// N'écrase pas une vraie banque : s'arrête si bank.json contient des extraits non « demo ».
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('public/bank');
const bankFile = path.join(OUT, 'bank.json');
if (fs.existsSync(bankFile)) {
  const b = JSON.parse(fs.readFileSync(bankFile, 'utf8'));
  if (b.tracks?.some((t) => !t.demo)) { console.log('bank.json contient déjà de vrais extraits : rien fait.'); process.exit(0); }
}
fs.mkdirSync(path.join(OUT, 'audio'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'covers'), { recursive: true });

const RATE = 16000;
const NOTE = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
const freq = (n) => {
  const m = n.match(/^([A-G])(#?)(\d)?$/);
  const semis = NOTE[m[1]] + (m[2] ? 1 : 0) + ((Number(m[3] ?? 4) - 4) * 12);
  return 440 * 2 ** (semis / 12);
};

/** mélodie « C4:1 D4:1 … » (durée en temps) -> échantillons */
function render(melody, bpm, seconds, wave) {
  const notes = melody.trim().split(/\s+/).map((s) => { const [n, d] = s.split(':'); return { n, d: Number(d ?? 1) }; });
  const beat = 60 / bpm;
  const total = Math.floor(RATE * seconds);
  const out = new Float32Array(total);
  let t = 0;
  while (t < total) {
    for (const { n, d } of notes) {
      const len = Math.floor(d * beat * RATE);
      if (n !== 'R') {
        const f = freq(n);
        for (let i = 0; i < len && t + i < total; i++) {
          const x = i / RATE;
          const env = Math.min(1, i / 300) * Math.exp(-x * 2.2) * Math.min(1, (len - i) / 400);
          const ph = 2 * Math.PI * f * x;
          const s = wave === 'square' ? Math.sign(Math.sin(ph)) * 0.35 + Math.sin(ph) * 0.3
            : wave === 'tri' ? Math.asin(Math.sin(ph)) * 0.6
            : Math.sin(ph) * 0.6 + Math.sin(2 * ph) * 0.25 + Math.sin(3 * ph) * 0.1;
          // basse une octave et demie plus bas
          const bass = Math.sin(ph / 4) * 0.25;
          out[t + i] += (s + bass) * env * 0.5;
        }
      }
      t += len;
      if (t >= total) break;
    }
  }
  return out;
}

function wav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => buf.writeInt16LE(Math.max(-1, Math.min(1, s)) * 32000 | 0, 44 + i * 2));
  return buf;
}

function cover(title, emoji, c1, c2) {
  const words = title.split(' ');
  const lines = [];
  for (const w of words) { const l = lines[lines.length - 1]; if (l && (l + ' ' + w).length <= 12) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w); }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>`
    + `<rect width="200" height="300" fill="url(#g)"/><text x="100" y="130" font-size="90" text-anchor="middle">${emoji}</text>`
    + lines.map((l, i) => `<text x="100" y="${200 + i * 26}" font-family="Arial Black,Arial" font-weight="900" font-size="22" fill="#fff" text-anchor="middle">${l}</text>`).join('')
    + '<text x="100" y="288" font-family="Arial" font-size="12" fill="#fff" opacity=".7" text-anchor="middle">DÉMO</text></svg>';
}

const DEMOS = [
  { id: 'demo-frere-jacques', title: 'Frère Jacques', aliases: ['Frere Jacques', 'Dormez-vous'], category: 'chanson', difficulty: 1, year: 1780, song: 'Frère Jacques', artist: 'Traditionnel', emoji: '🔔', c: ['#ff3d7f', '#7c4dff'], bpm: 132, wave: 'sine',
    m: 'C4 D4 E4 C4 C4 D4 E4 C4 E4 F4 G4:2 E4 F4 G4:2 G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 C4 G3 C4:2 C4 G3 C4:2' },
  { id: 'demo-ode-joie', title: 'Ode à la joie', aliases: ['Hymne à la joie', 'Ode to Joy', '9e symphonie'], category: 'autre', difficulty: 1, year: 1824, song: 'Symphonie n° 9', artist: 'Beethoven', franchise: 'Beethoven', emoji: '🎻', c: ['#4dabf7', '#1c3faa'], bpm: 120, wave: 'tri',
    m: 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:.5 D4:2 E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:.5 C4:2' },
  { id: 'demo-clair-lune', title: 'Au clair de la lune', aliases: ['Au clair de lune'], category: 'dessin-anime', difficulty: 1, year: 1780, song: 'Au clair de la lune', artist: 'Traditionnel', emoji: '🌙', c: ['#ffd43b', '#e8590c'], bpm: 110, wave: 'sine',
    m: 'C4 C4 C4 D4 E4:2 D4:2 C4 E4 D4 D4 C4:4 C4 C4 C4 D4 E4:2 D4:2 C4 E4 D4 D4 C4:4' },
  { id: 'demo-vous-dirai-je', title: 'Ah ! vous dirai-je, maman', aliases: ['Ah vous dirais-je maman', 'Twinkle Twinkle Little Star', 'Vous dirai-je maman'], category: 'film', difficulty: 2, year: 1761, song: 'Variations', artist: 'Mozart (variations)', franchise: 'Mozart', emoji: '⭐', c: ['#69db7c', '#0b7285'], bpm: 116, wave: 'square',
    m: 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2 G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2' },
  { id: 'demo-lettre-elise', title: 'Lettre à Élise', aliases: ['Für Elise', 'Fur Elise', 'La lettre à Élise'], category: 'serie', difficulty: 2, year: 1810, song: 'Bagatelle n° 25', artist: 'Beethoven', franchise: 'Beethoven', emoji: '🎹', c: ['#b197fc', '#5f3dc4'], bpm: 150, wave: 'tri',
    m: 'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4:1.5 C4:.5 E4:.5 A4:.5 B4:1.5 E4:.5 G#4:.5 B4:.5 C5:1.5 R:.5' },
  { id: 'demo-berceuse-brahms', title: 'Berceuse de Brahms', aliases: ['Wiegenlied', 'Brahms lullaby', 'La berceuse'], category: 'jeu-video', difficulty: 3, year: 1868, song: 'Wiegenlied', artist: 'Brahms', emoji: '🧸', c: ['#f783ac', '#a61e4d'], bpm: 120, wave: 'square',
    m: 'E4:.5 E4:.5 G4:2 E4:.5 E4:.5 G4:2 E4:.5 G4:.5 C5 B4:1.5 A4:.5 A4 G4 D4:.5 E4:.5 F4 D4 D4:.5 E4:.5 F4:2 D4:.5 F4:.5 B4:.5 A4:.5 G4 B4 C5:2' },
  { id: 'demo-marseillaise', title: 'La Marseillaise', aliases: ['Marseillaise'], category: 'tv', difficulty: 1, year: 1792, song: 'Chant de guerre pour l\'armée du Rhin', artist: 'Rouget de Lisle', emoji: '🇫🇷', c: ['#1c7ed6', '#e03131'], bpm: 112, wave: 'tri',
    m: 'D4:.5 D4:.75 D4:.25 G4 G4 A4 A4 D5:1.5 B4:.5 G4:.75 G4:.25 B4:.75 G4:.25 E4 C5:2 A4:.75 F#4:.25 G4:2' },
  { id: 'demo-greensleeves', title: 'Greensleeves', aliases: ['Green sleeves'], category: 'anime', difficulty: 3, year: 1580, song: 'Greensleeves', artist: 'Traditionnel anglais', emoji: '🍃', c: ['#2f9e44', '#0b3d1f'], bpm: 160, wave: 'sine',
    m: 'A4 C5:2 D5 E5:1.5 F5:.5 E5 D5:2 B4 G4:1.5 A4:.5 B4 C5:2 A4 A4:1.5 G#4:.5 A4 B4:2 G#4 E4:2' },
];

const tracks = [];
for (const d of DEMOS) {
  fs.writeFileSync(path.join(OUT, 'audio', `${d.id}.wav`), wav(render(d.m, d.bpm, 25, d.wave)));
  fs.writeFileSync(path.join(OUT, 'covers', `${d.id}.svg`), cover(d.title, d.emoji, d.c[0], d.c[1]));
  const { emoji, c, bpm, wave, m, ...t } = d;
  tracks.push({ ...t, audio: `audio/${d.id}.wav`, cover: `covers/${d.id}.svg`, demo: true, tags: ['démo'] });
}
fs.writeFileSync(bankFile, JSON.stringify({ version: 1, updated: new Date().toISOString(), tracks }, null, 2));
console.log(`${tracks.length} extraits de démonstration écrits dans ${OUT}`);
