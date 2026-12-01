// Cliffhanger Routes API — one Netlify Function backed by Netlify Blobs.
//   GET    /api/state              -> { routes: [...], sends: { routeId: [names] } }
//   POST   /api/routes             -> create or update a route (body = route)
//   DELETE /api/routes/:id         -> take a route down (and its sends)
//   POST   /api/sends              -> { routeId, name }  add a name to a route
//   DELETE /api/sends              -> { routeId, name }  remove a name
// Optional: set the GYM_CODE environment variable in Netlify to require a code for any change.
// Setter mode (5 taps on the logo) sends x-setter-mode: 1, which lets an edit change who set a route.
import { getStore } from "@netlify/blobs";

const COLORS = ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink", "White", "Black"];
const GRADES = ["VB", "V0", "V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V9", "V10", "V11", "V12"];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const nameKey = (name) => Buffer.from(name.toLowerCase(), "utf8").toString("base64url");
const validId = (id) => /^[a-z0-9]{6,32}$/.test(id);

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

async function readState(store) {
  const [r, s] = await Promise.all([store.list({ prefix: "routes/" }), store.list({ prefix: "sends/" })]);
  const routes = (await Promise.all(r.blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
  const live = new Set(routes.map((x) => x.id));
  const names = await Promise.all(s.blobs.map((b) => store.get(b.key, { type: "json" }).then((v) => [b.key, v])));
  const sends = {};
  for (const [key, v] of names) {
    const rid = key.split("/")[1];
    if (!v || !live.has(rid)) continue;
    (sends[rid] ||= []).push({ name: v.name, at: v.at });
  }
  for (const rid in sends) sends[rid] = sends[rid].sort((a, b) => a.at - b.at).map((x) => x.name);
  return { routes, sends };
}

export default async (req) => {
  const store = getStore({ name: "cliffhanger", consistency: "strong" });
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;
  const isAdmin = req.headers.get("x-setter-mode") === "1";

  try {
    if (method === "GET" && parts[0] === "state") return json(await readState(store));

    if (method !== "GET") {
      const code = process.env.GYM_CODE;
      if (code && req.headers.get("x-gym-code") !== code) return bad("Gym code needed", 401);
    }

    if (parts[0] === "routes" && method === "POST") {
      const b = await req.json().catch(() => null);
      if (!b) return bad("Body must be JSON");
      if (!COLORS.includes(b.color)) return bad("Unknown tape colour");
      if (!GRADES.includes(b.grade)) return bad("Unknown grade");
      const marks = cleanMarks(b.marks);
      if (!marks.some((m) => m.t === "start")) return bad("Circle the start on the map");
      let id = clean(b.id, 32);
      let old = null;
      if (id) {
        if (!validId(id)) return bad("Bad route id");
        old = await store.get(`routes/${id}`, { type: "json" });
      } else id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const route = {
        id,
        name: clean(b.name, 60),
        color: b.color,
        grade: b.grade,
        notes: clean(b.notes, 400),
        setter: isAdmin ? clean(b.setter, 30) || old?.setter || "" : old?.setter || clean(b.setter, 30),
        showSetter: b.showSetter !== false,
        createdAt: old?.createdAt || Date.now(),
        updatedAt: Date.now(),
        marks,
      };
      if (JSON.stringify(route).length > 200000) return bad("Too many markings. Simplify the drawing.");
      await store.setJSON(`routes/${id}`, route);
      return json({ id });
    }

    if (parts[0] === "routes" && method === "DELETE" && parts[1]) {
      const id = parts[1];
      if (!validId(id)) return bad("Bad route id");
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
      const key = `sends/${rid}/${nameKey(name)}`;
      if (method === "DELETE") {
        await store.delete(key);
        return json({ ok: true });
      }
      if (!(await store.get(`routes/${rid}`, { type: "json" }))) return bad("That route was taken down", 404);
      const prev = await store.get(key, { type: "json" });
      await store.setJSON(key, { name, at: prev?.at || Date.now() });
      return json({ ok: true });
    }

    return bad("Not found", 404);
  } catch (e) {
    console.error(e);
    return bad("Server error", 500);
  }
};

export const config = { path: "/api/*" };
