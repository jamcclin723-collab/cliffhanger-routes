// NI Routes API — one Netlify Function backed by Netlify Blobs.
//   GET    /api/state              -> { routes: [...], sends: { routeId: [names] }, myNames: [...] }
//   POST   /api/routes             -> create or update a route (body = route)
//   DELETE /api/routes/:id         -> take a route down (and its sends)
//   POST   /api/sends              -> { routeId, name }  add a name to a route
//   DELETE /api/sends              -> { routeId, name }  remove a name
//   POST   /api/claim              -> { name }  claim a name for this phone
//   GET    /api/names              -> setter mode: every claimed name
//   POST   /api/unclaim            -> setter mode: { name }  free a name up for another phone
//   POST   /api/movecode           -> { name }  this phone gets a 6-letter code (15 min) to move its names
//   POST   /api/move               -> { code }  this phone takes over the names, routes and sends of the code's phone
//
// Ownership: each phone sends a random id in x-device. The server only ever stores a hash of it
// and never returns it. The first phone to use a name owns it; a send can be removed by the phone
// that owns the name (or logged it); a route can be edited or taken down by the phone that set it,
// or by whichever phone owns the name in its "Set by" (so routes set for someone else become theirs).
// Setter mode (3 taps on the logo) sends x-setter-mode: 1 and may do all of the above for anyone.
// Optional: set the GYM_CODE environment variable in Netlify to require a code for any change.
import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

const COLORS = ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink", "White", "Black"];
const GRADES = ["VB", "V0", "V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V9", "V10", "V11", "V12"];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const nameKey = (name) => Buffer.from(name.toLowerCase(), "utf8").toString("base64url");
const validId = (id) => /^[a-z0-9]{6,32}$/.test(id);
const hashDevice = (d) => (d && /^[A-Za-z0-9_-]{16,64}$/.test(d) ? createHash("sha256").update("ni-routes:" + d).digest("hex").slice(0, 32) : null);
const TAKEN = (n) => `“${n}” is already used on another phone. Pick a slightly different name, or ask a setter to free it up.`;

function cleanMarks(marks) {
  if (!Array.isArray(marks)) return [];
  return marks.slice(0, 80).flatMap((m) => {
    if (!m || !["start", "end", "line", "move", "foot"].includes(m.t) || !Array.isArray(m.p)) return [];
    const circle = (m.t === "start" || m.t === "end") && m.r != null;
    const point = m.t === "move" || m.t === "foot" || circle;
    const p = m.p.slice(0, point ? 2 : 4000).map(Number);
    if (p.length < (point ? 2 : 4) || p.length % 2 || p.some((n) => !Number.isFinite(n) || n < -0.5 || n > 1.5)) return [];
    const out = { t: m.t, p: p.map((n) => Math.round(n * 10000) / 10000) };
    if (circle) {
      const r = Number(m.r);
      if (!Number.isFinite(r) || r < 0.003 || r > 0.3) return [];
      out.r = Math.round(r * 10000) / 10000;
    }
    return [out];
  });
}

const getAll = async (store, prefix) => {
  const l = await store.list({ prefix });
  return Promise.all(l.blobs.map((b) => store.get(b.key, { type: "json" }).then((v) => [b.key, v])));
};

async function readState(store, dev) {
  const [r, s, n] = await Promise.all([getAll(store, "routes/"), getAll(store, "sends/"), getAll(store, "names/")]);
  const owner = {};
  for (const [, v] of n) if (v && v.dev) owner[nameKey(v.name)] = v.dev;
  const routes = r.map(([, v]) => v).filter(Boolean).map(({ dev: d, ...pub }) => ({
    ...pub,
    mine: !!dev && (d === dev || (!!pub.setter && owner[nameKey(pub.setter)] === dev)),
  }));
  const live = new Set(routes.map((x) => x.id));
  const sends = {};
  for (const [key, v] of s) {
    const rid = key.split("/")[1];
    if (!v || !live.has(rid)) continue;
    (sends[rid] ||= []).push({ name: v.name, at: v.at });
  }
  for (const rid in sends) sends[rid] = sends[rid].sort((a, b) => a.at - b.at).map((x) => x.name);
  const myNames = dev ? n.filter(([, v]) => v && v.dev === dev).map(([, v]) => v.name) : [];
  return { routes, sends, myNames };
}

// Does this phone own the route: it set it, or it owns the name in "Set by"?
async function ownsRoute(store, route, dev) {
  if (!dev || !route) return false;
  if (route.dev === dev) return true;
  if (!route.setter) return false;
  const c = await store.get(`names/${nameKey(route.setter)}`, { type: "json" });
  return !!c && c.dev === dev;
}

// Re-point the sends logged under a name to a new owner (or to nobody).
async function setSendOwner(store, nk, dev) {
  const all = await getAll(store, "sends/");
  await Promise.all(all.filter(([k, v]) => v && k.endsWith("/" + nk)).map(([k, v]) => store.setJSON(k, { ...v, dev })));
}

export default async (req) => {
  const store = getStore({ name: "cliffhanger", consistency: "strong" });
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;
  const isAdmin = req.headers.get("x-setter-mode") === "1";
  const dev = hashDevice(req.headers.get("x-device"));

  try {
    if (method === "GET" && parts[0] === "state") return json(await readState(store, dev));

    if (method === "GET" && parts[0] === "names") {
      if (!isAdmin) return bad("Setter mode only", 403);
      const n = await getAll(store, "names/");
      return json({ names: n.map(([, v]) => v && { name: v.name, at: v.at }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)) });
    }

    if (method !== "GET") {
      const code = process.env.GYM_CODE;
      if (code && req.headers.get("x-gym-code") !== code) return bad("Gym code needed", 401);
      if (!dev && !isAdmin) return bad("This browser can't save changes. Try turning off private browsing.", 400);
    }

    if (parts[0] === "claim" && method === "POST") {
      const b = await req.json().catch(() => ({}));
      const name = clean(b.name, 30);
      if (!name) return bad("Type a name");
      if (!dev) return bad("This browser can't save changes. Try turning off private browsing.");
      const nk = nameKey(name);
      const claim = await store.get(`names/${nk}`, { type: "json" });
      if (claim && claim.dev && claim.dev !== dev) return bad(TAKEN(claim.name), 409);
      if (!claim || !claim.dev) {
        await store.setJSON(`names/${nk}`, { name, dev, at: Date.now() });
        // take over any sends left under this name after a setter freed it up
        const all = await getAll(store, "sends/");
        await Promise.all(all.filter(([k, v]) => v && !v.dev && k.endsWith("/" + nk)).map(([k, v]) => store.setJSON(k, { ...v, dev })));
      }
      return json({ ok: true });
    }

    if (parts[0] === "unclaim" && method === "POST") {
      if (!isAdmin) return bad("Setter mode only", 403);
      const b = await req.json().catch(() => ({}));
      const name = clean(b.name, 30);
      if (!name) return bad("Type a name");
      const nk = nameKey(name);
      await store.delete(`names/${nk}`);
      await setSendOwner(store, nk, null);
      return json({ ok: true });
    }

    if (parts[0] === "movecode" && method === "POST") {
      if (!dev) return bad("This browser can't save changes. Try turning off private browsing.");
      const b = await req.json().catch(() => ({}));
      const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let code = "";
      for (let i = 0; i < 6; i++) code += abc[Math.floor(Math.random() * abc.length)];
      await store.setJSON(`moves/${code}`, { dev, name: clean(b.name, 30), exp: Date.now() + 15 * 60 * 1000 });
      return json({ code, minutes: 15 });
    }

    if (parts[0] === "move" && method === "POST") {
      if (!dev) return bad("This browser can't save changes. Try turning off private browsing.");
      const b = await req.json().catch(() => ({}));
      const code = clean(b.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const mv = code.length === 6 ? await store.get(`moves/${code}`, { type: "json" }) : null;
      if (!mv || mv.exp < Date.now()) return bad("That code didn't work or has expired. Make a new one on the old phone.", 404);
      await store.delete(`moves/${code}`);
      const from = mv.dev;
      if (from !== dev) {
        const [n, r, s2] = await Promise.all([getAll(store, "names/"), getAll(store, "routes/"), getAll(store, "sends/")]);
        const fix = (list) => Promise.all(list.filter(([, v]) => v && v.dev === from).map(([k, v]) => store.setJSON(k, { ...v, dev })));
        await Promise.all([fix(n), fix(r), fix(s2)]);
      }
      const mine = (await getAll(store, "names/")).filter(([, v]) => v && v.dev === dev).map(([, v]) => v.name);
      return json({ ok: true, name: mv.name || mine[0] || "", names: mine });
    }

    if (parts[0] === "routes" && method === "POST") {
      const b = await req.json().catch(() => null);
      if (!b) return bad("Body must be JSON");
      if (!COLORS.includes(b.color)) return bad("Unknown tape colour");
      if (!GRADES.includes(b.grade)) return bad("Unknown grade");
      const marks = cleanMarks(b.marks);
      if (!marks.some((m) => m.t === "start")) return bad("Mark the start on the map");
      let id = clean(b.id, 32);
      let old = null;
      if (id) {
        if (!validId(id)) return bad("Bad route id");
        old = await store.get(`routes/${id}`, { type: "json" });
        if (old && !isAdmin && !(await ownsRoute(store, old, dev))) return bad("Only the phone that set this route can edit it.", 403);
      } else id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const setter = isAdmin ? clean(b.setter, 30) || old?.setter || "" : old?.setter || clean(b.setter, 30);
      let routeDev = old ? old.dev || null : dev;
      if (isAdmin && setter && (!old || nameKey(setter) !== nameKey(old.setter || ""))) {
        const c = await store.get(`names/${nameKey(setter)}`, { type: "json" });
        routeDev = c && c.dev === dev ? dev : null; // belongs to whoever owns that name
      }
      const route = {
        id,
        name: clean(b.name, 60),
        color: b.color,
        grade: b.grade,
        notes: clean(b.notes, 400),
        setter,
        showSetter: b.showSetter !== false,
        createdAt: old?.createdAt || Date.now(),
        updatedAt: Date.now(),
        dev: routeDev,
        marks,
      };
      if (JSON.stringify(route).length > 200000) return bad("Too many markings. Simplify the drawing.");
      await store.setJSON(`routes/${id}`, route);
      return json({ id });
    }

    if (parts[0] === "routes" && method === "DELETE" && parts[1]) {
      const id = parts[1];
      if (!validId(id)) return bad("Bad route id");
      const old = await store.get(`routes/${id}`, { type: "json" });
      if (old && !isAdmin && !(await ownsRoute(store, old, dev))) return bad("Only the phone that set this route can take it down.", 403);
      await store.delete(`routes/${id}`);
      const s = await store.list({ prefix: `sends/${id}/` });
      await Promise.all(s.blobs.map((b) => store.delete(b.key)));
      return json({ ok: true });
    }

    if (parts[0] === "sends" && (method === "POST" || method === "DELETE")) {
      const b = await req.json().catch(() => null);
      const rid = clean(b?.routeId, 32);
      const name = clean(b?.name, 30);
      if (!validId(rid) || !name) return bad("routeId and name are required");
      const nk = nameKey(name);
      const key = `sends/${rid}/${nk}`;
      const claim = await store.get(`names/${nk}`, { type: "json" });
      const prev = await store.get(key, { type: "json" });
      if (method === "DELETE") {
        if (prev && !isAdmin && prev.dev !== dev && !(claim && claim.dev === dev))
          return bad("Only the person who logged this send can remove it.", 403);
        await store.delete(key);
        return json({ ok: true });
      }
      if (!(await store.get(`routes/${rid}`, { type: "json" }))) return bad("That route was taken down", 404);
      let owner = claim?.dev || null;
      if (!isAdmin) {
        if (claim && claim.dev && claim.dev !== dev) return bad(TAKEN(claim.name), 409);
        if (!claim || !claim.dev) await store.setJSON(`names/${nk}`, { name, dev, at: Date.now() });
        owner = dev;
      }
      await store.setJSON(key, { name, at: prev?.at || Date.now(), dev: prev?.dev || owner });
      return json({ ok: true });
    }

    return bad("Not found", 404);
  } catch (e) {
    console.error(e);
    return bad("Server error", 500);
  }
};

export const config = { path: "/api/*" };
