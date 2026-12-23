// Banque d'extraits de Buzzik, rangée dans un espace de stockage PRIVÉ (bucket « buzzik », projet Supabase Road2Fit).
// Personne ne peut lire le bucket directement (aucune règle d'accès : seule la clé de service, ici, y accède).
// - action « bank »  (code Buzzik, tapé une fois sur le grand écran) : renvoie bank.json + des liens temporaires (24 h)
//   vers chaque musique et jaquette.
// - action « images » (code Buzzik) : liens temporaires vers quelques images de PopBuzz, demandés pendant la partie (elles sont trop
//   nombreuses pour être toutes signées à l'ouverture).
// - actions « played-get », « played-add » (code Buzzik) : musiques déjà jouées, partagées entre les ordinateurs (played.json).
// - actions « stats-get », « stats-add » (code Buzzik) : qui trouve quelle musique (stats.json) -> la difficulté s'ajuste.
// - action « report » (code Buzzik) : signaler une erreur dans une fiche (reports/<horodatage>-<hasard>.json, 300 au plus).
// - actions « list », « upload », « remove » (code administrateur, seulement pour tools/upload_bank.py) : envoyer la banque.
//   « reports », « reports-done » (code administrateur, tools/reports.py) : lire puis effacer les signalements.
// Secrets du projet : BUZZIK_CODE et BUZZIK_ADMIN (supabase secrets set …). Jamais dans le code ni dans le dépôt.
// Déploiement : supabase functions deploy buzzik-bank --project-ref vvsmienmspftdzqykhnt --no-verify-jwt --use-api

const BUCKET = "buzzik";
const LINK_SECONDS = 24 * 3600;
const ORIGINS = ["https://blindbuzz.github.io", "https://gab1point0.github.io", "http://localhost:5230"];
const MAX_BODY = 200_000;

function cors(req: Request) {
  const o = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

// Clé de service : l'ancienne (JWT) si elle marche encore, sinon les nouvelles (sb_secret_…, seulement dans l'en-tête apikey)
function serviceKeys(): string[] {
  const out: string[] = [];
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) out.push(legacy);
  try { for (const v of Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"))) if (typeof v === "string" && v) out.push(v); } catch { /* rien */ }
  return out;
}
const SUPA = Deno.env.get("SUPABASE_URL") || "";
async function storage(path: string, init: RequestInit = {}): Promise<Response | null> {
  for (const k of serviceKeys()) {
    const h: Record<string, string> = k.startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` };
    const r = await fetch(`${SUPA}/storage/v1${path}`, { ...init, headers: { "Content-Type": "application/json", ...h, ...((init.headers as Record<string, string>) || {}) } }).catch(() => null);
    if (r && r.status !== 401 && r.status !== 403) return r;
    if (r) await r.body?.cancel();
  }
  return null;
}

// Comparaison en temps constant (ne révèle pas combien de caractères sont justes)
async function same(a: string, b: string | undefined): Promise<boolean> {
  if (!b || b.length < 12) return false; // secret absent ou trop court : tout est refusé
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

// Chemins acceptés : audio/<id>.mp3, covers/<id>.jpg, bank.json
const SAFE = /^(bank\.json|audio\/[a-z0-9-]{1,120}\.mp3|covers\/[a-z0-9-]{1,120}\.jpg)$/;

// Images de PopBuzz
const POP = /^covers\/pop-[a-z0-9]{1,40}\.jpg$/;

async function signAll(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (let i = 0; i < paths.length; i += 400) {
    const r = await storage(`/object/sign/${BUCKET}`, { method: "POST", body: JSON.stringify({ expiresIn: LINK_SECONDS, paths: paths.slice(i, i + 400) }) });
    if (!r || !r.ok) throw new Error("signature impossible");
    for (const s of await r.json()) if (s.signedURL && !s.error) out[s.path] = `${SUPA}/storage/v1${s.signedURL}`;
  }
  return out;
}

async function listAll(prefix: string): Promise<{ name: string; size: number }[]> {
  const out: { name: string; size: number }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await storage(`/object/list/${BUCKET}`, { method: "POST", body: JSON.stringify({ prefix, limit: 1000, offset }) });
    if (!r || !r.ok) throw new Error("liste impossible");
    const page = await r.json();
    for (const o of page) if (o.id) out.push({ name: `${prefix}${o.name}`, size: Number(o.metadata?.size ?? 0) });
    if (page.length < 1000) return out;
  }
}

const ID = /^[a-z0-9-]{1,120}$/;
const REPORT = /^reports\/[0-9]{13}-[0-9a-f]{8}\.json$/;

/** strict : toute erreur autre que « fichier absent » lève une exception (sinon played-add écraserait l'historique) */
async function readJson(path: string, strict: boolean): Promise<unknown> {
  const r = await storage(`/object/${BUCKET}/${path}`, { method: "GET" });
  if (!r) { if (strict) throw new Error("lecture impossible"); return {}; }
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    const missing = (r.status === 400 || r.status === 404) && /not.?found/i.test(txt);
    if (strict && !missing) throw new Error("lecture impossible");
    return {};
  }
  try { return await r.json(); } catch { if (strict) throw new Error("lecture impossible"); return {}; }
}

async function readPlayed(strict: boolean): Promise<Record<string, number>> {
  const d = await readJson("played.json", strict);
  const out: Record<string, number> = {};
  if (d && typeof d === "object" && !Array.isArray(d)) for (const [k, v] of Object.entries(d)) if (ID.test(k) && typeof v === "number") out[k] = v;
  return out;
}

/** résultats des parties : { id: [nombre de parties, somme des taux de réussite] } */
async function readStats(strict: boolean): Promise<Record<string, [number, number]>> {
  const d = await readJson("stats.json", strict);
  const out: Record<string, [number, number]> = {};
  if (d && typeof d === "object" && !Array.isArray(d)) {
    for (const [k, v] of Object.entries(d)) {
      if (ID.test(k) && Array.isArray(v) && v.length === 2 && typeof v[0] === "number" && typeof v[1] === "number" && v[0] >= 0 && v[1] >= 0 && v[1] <= v[0]) out[k] = [v[0], v[1]];
    }
  }
  return out;
}

async function writeJson(path: string, data: unknown) {
  const r = await storage(`/object/${BUCKET}/${path}`, { method: "POST", headers: { "x-upsert": "true", "Content-Type": "application/json", "cache-control": "no-cache" }, body: JSON.stringify(data) });
  if (!r || !r.ok) throw new Error("écriture impossible");
  await r.body?.cancel();
}

Deno.serve(async (req) => {
  const h = { ...cors(req), "Content-Type": "application/json" };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: h });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return reply(405, { error: "POST seulement" });
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return reply(413, { error: "trop gros" });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply(413, { error: "trop gros" });
  let body: any;
  try { body = JSON.parse(raw); } catch { return reply(400, { error: "JSON invalide" }); }
  const code = String(body?.code ?? "");
  const action = String(body?.action ?? "bank");

  try {
    if (action === "bank") {
      if (!(await same(code, Deno.env.get("BUZZIK_CODE")))) {
        await new Promise((r) => setTimeout(r, 800)); // freine les essais au hasard
        return reply(401, { error: "code" });
      }
      const r = await storage(`/object/${BUCKET}/bank.json`, { method: "GET" });
      if (!r || !r.ok) return reply(404, { error: "banque absente" });
      const bank = await r.json();
      const tracks = Array.isArray(bank?.tracks) ? bank.tracks : [];
      const paths = [...new Set(tracks.flatMap((t: any) => [t.audio, t.cover]).filter((p: unknown) => typeof p === "string" && SAFE.test(p)))] as string[];
      const urls = await signAll(paths);
      return reply(200, { bank, urls, expires: Date.now() + LINK_SECONDS * 1000 });
    }

    if (action === "images") {
      if (!(await same(code, Deno.env.get("BUZZIK_CODE")))) {
        await new Promise((r) => setTimeout(r, 800));
        return reply(401, { error: "code" });
      }
      const images: string[] = Array.isArray(body.paths) ? body.paths.map(String) : [];
      if (!images.length || images.length > 40 || images.some((p) => !POP.test(p))) return reply(400, { error: "chemins refusés" });
      return reply(200, { urls: await signAll(images), expires: Date.now() + LINK_SECONDS * 1000 });
    }

    // ---- petites données partagées entre les ordinateurs des joueurs (code Buzzik) ----
    if (action === "played-get" || action === "played-add" || action === "report" || action === "stats-get" || action === "stats-add") {
      if (!(await same(code, Deno.env.get("BUZZIK_CODE")))) {
        await new Promise((r) => setTimeout(r, 800));
        return reply(401, { error: "code" });
      }
      if (action === "played-get") return reply(200, { played: await readPlayed(false) });
      if (action === "played-add") {
        const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
        if (!ids.length || ids.length > 200 || ids.some((id) => !ID.test(id))) return reply(400, { error: "ids refusés" });
        const played = await readPlayed(true);
        const now = Date.now();
        for (const id of ids) played[id] = now;
        // on garde les 5000 plus récents (la banque en compte ~1600)
        const kept = Object.fromEntries(Object.entries(played).sort((a, b) => b[1] - a[1]).slice(0, 5000));
        await writeJson("played.json", kept);
        return reply(200, { ok: true });
      }
      // strict : une panne de lecture renvoie une erreur (sinon les écrans remplaceraient leur copie par une liste vide)
      if (action === "stats-get") return reply(200, { stats: await readStats(true) });
      if (action === "stats-add") {
        const list: { id: string; r: number }[] = Array.isArray(body.results) ? body.results : [];
        if (!list.length || list.length > 200 || list.some((x) => !x || typeof x.id !== "string" || !ID.test(x.id) || typeof x.r !== "number" || !(x.r >= 0 && x.r <= 1))) {
          return reply(400, { error: "résultats refusés" });
        }
        const stats = await readStats(true);
        for (const { id, r } of list) {
          const [n, s] = Object.hasOwn(stats, id) ? stats[id] : [0, 0];
          // plafond : au-delà de 200 parties, les plus anciennes comptent de moins en moins (la difficulté reste vivante)
          stats[id] = n >= 200 ? [200, Math.round((s * 199 / 200 + r) * 100) / 100] : [n + 1, Math.round((s + r) * 100) / 100];
        }
        await writeJson("stats.json", stats);
        return reply(200, { ok: true });
      }
      // report : une fiche erronée signalée depuis un grand écran
      const id = String(body.id ?? "");
      const text = String(body.text ?? "").slice(0, 300);
      if (!ID.test(id)) return reply(400, { error: "id refusé" });
      if ((await listAll("reports/")).length >= 300) return reply(429, { error: "trop de signalements en attente" });
      await writeJson(`reports/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.json`, { id, text, at: new Date().toISOString() });
      return reply(200, { ok: true });
    }

    // ---- envoi de la banque (outil du PC de Gabin) ----
    if (Deno.env.get("BUZZIK_ADMIN") === Deno.env.get("BUZZIK_CODE") || !(await same(code, Deno.env.get("BUZZIK_ADMIN")))) {
      await new Promise((r) => setTimeout(r, 800));
      return reply(401, { error: "code" });
    }
    const paths: string[] = Array.isArray(body.paths) ? body.paths.map(String) : [];
    // signalements (tools/reports.py) : lire tout, puis effacer ceux qui sont traités
    if (action === "reports") {
      const out = [];
      for (const f of await listAll("reports/")) {
        const r = await storage(`/object/${BUCKET}/${f.name}`, { method: "GET" });
        if (r && r.ok) out.push({ path: f.name, ...(await r.json().catch(() => ({}))) }); else await r?.body?.cancel();
      }
      return reply(200, { reports: out });
    }
    if (action === "reports-done") {
      if (!paths.length || paths.length > 300 || paths.some((p) => !REPORT.test(p))) return reply(400, { error: "chemins refusés" });
      const r = await storage(`/object/${BUCKET}`, { method: "DELETE", body: JSON.stringify({ prefixes: paths }) });
      if (!r || !r.ok) return reply(500, { error: "suppression impossible" });
      return reply(200, { removed: paths.length });
    }
    if (paths.length > 500 || paths.some((p) => !SAFE.test(p))) return reply(400, { error: "chemins refusés" });
    if (action === "list") {
      const files = [...(await listAll("audio/")), ...(await listAll("covers/")), ...(await listAll("")).filter((f) => f.name === "bank.json")];
      return reply(200, { files });
    }
    if (action === "upload") {
      const urls: Record<string, string> = {};
      for (const p of paths) {
        const r = await storage(`/object/upload/sign/${BUCKET}/${p}`, { method: "POST", headers: { "x-upsert": "true" }, body: "{}" });
        if (!r || !r.ok) return reply(500, { error: `envoi impossible : ${p}` });
        urls[p] = `${SUPA}/storage/v1${(await r.json()).url}`;
      }
      return reply(200, { urls });
    }
    if (action === "remove") {
      if (!paths.length) return reply(200, { removed: 0 });
      const r = await storage(`/object/${BUCKET}`, { method: "DELETE", body: JSON.stringify({ prefixes: paths }) });
      if (!r || !r.ok) return reply(500, { error: "suppression impossible" });
      return reply(200, { removed: paths.length });
    }
    return reply(400, { error: "action inconnue" });
  } catch (e) {
    console.error(e);
    return reply(500, { error: "erreur serveur" });
  }
});
