// The notebooks when this runs as an app of its own (GitHub Pages): kept whole on the device, and copied to one file in
// the owner's private repository, so every device that has the key sees the same ones.
//   cadernos-data.json    { v: 1, rec: { "cadernos/<id>" | "folhas/<id>" | "mesa/ordem" | "livros/<id>" | "leitura/<id>" | "marcas/<id>" | "fitas/<id>": { v: record | null, ts } } }
//   cadernos-img/<name>   the pictures, one file each
//   cadernos-tinta/<page id>.json   { v: { nb, k: [stroke] } | null, ts }   the handwriting, one file per page
// Two devices that wrote on the same page while apart both keep what they wrote: the older version becomes a page at the end.
export const VER = "v25";
const FILE = "cadernos-data.json", IMGS = "cadernos-img/", INKS = "cadernos-tinta", BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const rec = new Map(), base = new Map(), img = new Map(), url = new Map();        // base: path -> the ts the repository had when we last looked
const gone = new Set(), subs = new Set();
const far = (p) => p.startsWith("tinta/");                   // goes in its own file, not in cadernos-data.json
let tsha = {}, inkTag = null, inkList = null, held = false;     // tsha: page id -> the version of its file we last read or wrote
let idb = null, cfg = null, etag = null, seen = null, timer = 0, run = null, again = false, told = () => {};
export const net = { state: "off", last: 0, why: "" };                            // off | ok | busy | bad

// ---------------------------------------------------------------- this device
const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function put(store, key, val) {
  return new Promise((ok, no) => {
    const t = idb.transaction(store, "readwrite"), s = t.objectStore(store);
    if (val === undefined) s.delete(key); else s.put(val, key);
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => no({ code: t.error?.name === "QuotaExceededError" ? "quota_exceeded" : "local" });
  });
}
async function all(store) { const s = idb.transaction(store).objectStore(store), [k, v] = await Promise.all([ask(s.getAllKeys()), ask(s.getAll())]); return k.map((x, i) => [x, v[i]]); }
export async function openHere() {
  const r = indexedDB.open("cadernos", 1);
  r.onupgradeneeded = () => { for (const s of ["kv", "rec", "base", "img"]) r.result.createObjectStore(s); };
  idb = await ask(r);
  for (const [k, v] of await all("rec")) rec.set(k, v);
  for (const [k, v] of await all("base")) base.set(k, v);
  for (const [k, v] of await all("img")) img.set(k, v);
  for (const [k, v] of await all("kv")) if (k === "cfg") cfg = v; else if (k === "tsha") tsha = v; else if (k === "gone") for (const g of v) gone.add(g);
  navigator.storage?.persist?.().catch(() => {});
  if (cfg) { net.state = "ok"; soon(50); }
  return { db, assets };
}
const ping = () => { for (const s of [...subs]) s(); };
const keep = (path, e) => { rec.set(path, e); return put("rec", path, e); };
const stamp = (path, u) => Math.max(u || Date.now(), (rec.get(path)?.ts || 0) + 1, (base.get(path) || 0) + 1);
async function write(path, v) { const ts = stamp(path, v?.u); await keep(path, { v: v && { ...v, u: ts }, ts }); ping(); soon(); }

// The same small interface the notebooks have inside Claude.
const query = (coll, f) => ({
  where: (k, _op, v) => query(coll, (d) => d[k] === v),
  snap() {
    const docs = []; for (const [p, e] of rec) if (e.v && p.startsWith(coll + "/") && (!f || f(e.v))) docs.push({ id: p.slice(coll.length + 1), data: () => e.v });
    return { docs, metadata: { fromCache: false } };
  },
  async get() { return this.snap(); },
  onSnapshot(fn) { const go = () => fn(this.snap()); subs.add(go); setTimeout(() => subs.has(go) && go(), 0); return () => subs.delete(go); },
});
const db = { collection: (c) => query(c, null), doc: (p) => ({
  async get() { const e = rec.get(p); return { exists: !!e?.v, data: () => e?.v }; },
  set: (d) => write(p, d),
  delete: () => (rec.get(p)?.v ? write(p, null) : Promise.resolve()),
}) };

// ---------------------------------------------------------------- pictures
const EXT = { "image/png": "png", "image/webp": "webp", "image/gif": "gif" }, TYPE = { png: "image/png", webp: "image/webp", gif: "image/gif", jpg: "image/jpeg" };
const typeOf = (id) => TYPE[id.split(".").pop()] || "image/jpeg";
export const goodId = (id) => /^[\w-]+(\.\w+)?$/.test(id);
export function urlOf(id) {                                 // one still on its way is a blank that fills in when it lands
  if (!goodId(id)) return "";
  if (!url.has(id) && img.has(id)) url.set(id, URL.createObjectURL(new Blob([img.get(id).buf], { type: typeOf(id) })));
  return url.get(id) || BLANK + "#" + id;
}
function landed(id) { for (const e of document.querySelectorAll("img")) if (e.getAttribute("src") === BLANK + "#" + id) e.src = urlOf(id); }
async function store(id, buf, up) { const e = { buf, up }; await put("img", id, e); img.set(id, e); landed(id); }
const assets = {
  async upload(blob) { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + "." + (EXT[blob.type] || "jpg"); await store(id, await blob.arrayBuffer(), false); soon(); return { id }; },
  async delete(id) { const had = img.get(id); img.delete(id); await put("img", id, undefined); if (!had || had.up) { gone.add(id); await put("kv", "gone", [...gone]); } },
};

// ---------------------------------------------------------------- the repository
const enc = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
const RAW = "application/vnd.github.raw+json", OBJ = "application/vnd.github.object+json";
async function hub(method, path, { body, accept = "application/vnd.github+json", head } = {}) {
  let r;
  try { r = await fetch("https://api.github.com/repos/" + cfg.repo + path, { method, cache: "no-store", headers: { Authorization: "Bearer " + cfg.tok, Accept: accept, "X-GitHub-Api-Version": "2022-11-28", ...head }, body: body && JSON.stringify(body) }); }
  catch { throw { net: true }; }
  return r;
}
const say = (e) => e?.net ? "Sem conexão agora. Tudo fica guardado neste aparelho e sobe depois."
  : e?.http === 401 ? "O GitHub recusou a chave: ela venceu ou foi apagada."
  : e?.http === 403 || e?.http === 429 ? "O GitHub não deixou agora: a chave não tem permissão de escrita ou passou do limite de uso."
  : e?.http === 404 ? "Não achei esse repositório com essa chave." : e?.http ? "O GitHub respondeu com erro " + e.http + "." : e?.text || "Algo falhou ao sincronizar.";
async function look() {                                     // what the repository holds now; null when nothing moved since the last look
  const r = await hub("GET", "/contents/" + FILE, { accept: OBJ, head: etag ? { "If-None-Match": etag } : undefined });
  if (r.status === 304 && seen) return seen;
  if (r.status === 404) { etag = null; return (seen = { sha: null, rec: {} }); }
  if (!r.ok) throw { http: r.status };
  const j = await r.json(), tag = r.headers.get("ETag");
  let text;
  if (j.content && j.encoding === "base64") text = new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  else { const q = await hub("GET", "/git/blobs/" + j.sha, { accept: RAW }); if (!q.ok) throw { http: q.status }; text = await q.text(); }
  let data; try { data = JSON.parse(text).rec; } catch { /* below */ }
  if (!data || typeof data !== "object") throw { text: "O arquivo cadernos-data.json do repositório está estragado. Não mexi nele." };
  etag = tag;
  return (seen = { sha: j.sha, rec: data });
}
const bare = (h) => { const t = document.createElement("template"); t.innerHTML = String(h || "").replace(/<(div|p|br|li)/gi, " <$1"); return t.content.textContent.replace(/[\s\u200b]+/g, " ").trim(); };
const full = (p, id) => !!p && (!!bare(p.html) || p.pics?.length > 0 || rec.get("tinta/" + id)?.v?.k?.length > 0);
const within = (a, b) => bare(b.html).includes(bare(a.html)) && (a.pics || []).every((x) => (b.pics || []).some((y) => y.id === x.id));   // a says nothing b does not
async function merge(remote) {
  let moved = false; const torn = [];
  for (const [path, r] of Object.entries(remote)) {
    if (!r || typeof r.ts !== "number") continue;
    const l = rec.get(path), was = base.get(path);
    if (was === r.ts) continue;                             // the repository has nothing new here
    if (l && l.ts !== r.ts && was !== l.ts) torn.push([path, l, r]);         // written here and there since the last look
    if (!l || (l.ts !== r.ts && (was === l.ts || r.ts > l.ts))) { await keep(path, r); moved = true; }
    base.set(path, r.ts); await put("base", path, r.ts);
  }
  const extra = new Map(), add = (nb, id) => extra.set(nb, [...(extra.get(nb) || []), id]);
  for (const [path, l, r] of torn) {
    const win = r.ts > l.ts ? r : l, lose = win === r ? l : r;
    if (path.startsWith("folhas/") && full(lose.v) && (!win.v || !within(lose.v, win.v))) {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + (path.endsWith("-g") ? "-g" : "");
      await keep("folhas/" + id, { v: { ...lose.v, cont: null, u: Date.now() }, ts: Date.now() }); add(lose.v.nb, id);
    }
  }
  for (const [path, l, r] of torn) if (path.startsWith("cadernos/") && l.v && r.v) {
    const win = rec.get(path).v, lose = r.ts > l.ts ? l.v : r.v;
    for (const id of lose.pages || []) if (id && !win.pages?.includes(id) && full(rec.get("folhas/" + id)?.v, id)) add(path.slice(9), id);
  }
  for (const [nb, ids] of extra) {
    const path = "cadernos/" + nb, e = rec.get(path);
    if (!e?.v) continue;
    const list = [...(e.v.pages || [])]; while (list.length && !list[list.length - 1]) list.pop();
    await write(path, { ...e.v, pages: [...list, ...ids], u: 0 }); moved = true;
  }
  if (moved) ping();
}
const dirty = () => [...rec].some(([p, e]) => !far(p) && base.get(p) !== e.ts);
async function passInk() {                                  // page by page: only the files that changed come or go
  const r = await hub("GET", "/contents/" + INKS, { head: inkTag ? { "If-None-Match": inkTag } : undefined });
  if (r.status !== 304) { if (r.status === 404) { inkList = []; inkTag = null; } else if (!r.ok) throw { http: r.status }; else { inkList = await r.json(); inkTag = r.headers.get("ETag"); } }
  let moved = false;
  for (const f of inkList || []) {
    const id = /^([\w-]+)\.json$/.exec(f.name)?.[1], path = "tinta/" + id;
    if (!id || tsha[id] === f.sha) continue;
    const q = await hub("GET", "/contents/" + INKS + "/" + f.name, { accept: RAW }); if (!q.ok) throw { http: q.status };
    let there; try { there = JSON.parse(await q.text()); } catch { /* below */ }
    if (typeof there?.ts === "number") {
      const l = rec.get(path), was = base.get(path);
      if (l && l.ts !== there.ts && was !== l.ts && was !== there.ts && l.v?.k && there.v?.k) {      // both wrote on it while apart: every stroke stays
        const have = new Set(there.v.k), ts = Math.max(l.ts, there.ts, Date.now()) + 1;
        await keep(path, { v: { ...there.v, k: [...there.v.k, ...l.v.k.filter((x) => !have.has(x))], u: ts }, ts }); moved = true;
      } else if (!l || (l.ts !== there.ts && (was === l.ts || there.ts > l.ts))) { await keep(path, { v: there.v ?? null, ts: there.ts }); moved = true; }
      base.set(path, there.ts); await put("base", path, there.ts);
    }
    tsha[id] = f.sha; await put("kv", "tsha", tsha);
  }
  if (moved) ping();
  for (const [p, e] of [...rec]) if (far(p) && base.get(p) !== e.ts) {
    const id = p.slice(6), w = await hub("PUT", `/contents/${INKS}/${id}.json`, { body: { message: "cadernos: escrita", content: enc(new TextEncoder().encode(JSON.stringify(e))), ...(tsha[id] ? { sha: tsha[id] } : {}) } });
    if (w.status === 409 || w.status === 422) { inkTag = null; delete tsha[id]; throw { retry: true }; }
    if (!w.ok) throw { http: w.status };
    tsha[id] = (await w.json()).content.sha; inkTag = null;
    base.set(p, e.ts); await put("base", p, e.ts); await put("kv", "tsha", tsha);
  }
}
export const hold = (v) => { held = v; if (!v) soon(400); };        // while the pen is out, the copy waits for a pause
async function pass() {
  for (const [id, e] of [...img]) if (!e.up) {              // pictures first: a page never points at one that is not there yet
    const r = await hub("PUT", "/contents/" + IMGS + id, { body: { message: "cadernos: imagem", content: enc(e.buf) } });
    if (!r.ok && r.status !== 422) { if (r.status === 409) throw { retry: true }; throw { http: r.status }; }
    if (img.has(id)) { e.up = true; await put("img", id, e); }
  }
  const there = await look();
  await merge(there.rec);
  if (dirty()) {
    const out = { ...there.rec }; for (const [p, e] of rec) if (!far(p)) out[p] = e;
    const r = await hub("PUT", "/contents/" + FILE, { body: { message: "cadernos: sync", content: enc(new TextEncoder().encode(JSON.stringify({ v: 1, rec: out }))), ...(there.sha ? { sha: there.sha } : {}) } });
    if (r.status === 409 || r.status === 422) { etag = null; throw { retry: true }; }
    if (!r.ok) throw { http: r.status };
    const j = await r.json(); etag = null; seen = null; void j;
    for (const [p, e] of Object.entries(out)) if (base.get(p) !== e.ts) { base.set(p, e.ts); await put("base", p, e.ts); }
  }
  await passInk();
  const want = new Set(); for (const [p, e] of rec) if (p.startsWith("folhas/")) for (const pic of e.v?.pics || []) if (goodId(String(pic.src))) want.add(pic.src);
  for (const id of want) if (!img.has(id)) {
    const r = await hub("GET", "/contents/" + IMGS + id, { accept: RAW });
    if (r.ok) await store(id, await r.arrayBuffer(), true); else if (r.status !== 404) throw { http: r.status };
  }
  for (const id of [...gone]) if (!want.has(id)) {
    const r = await hub("GET", "/contents/" + IMGS + id, { accept: OBJ });
    if (r.ok) { const d = await hub("DELETE", "/contents/" + IMGS + id, { body: { message: "cadernos: imagem apagada", sha: (await r.json()).sha } }); if (!d.ok && d.status !== 404) { if (d.status === 409) throw { retry: true }; throw { http: d.status }; } }
    else if (r.status !== 404) throw { http: r.status };
    gone.delete(id); await put("kv", "gone", [...gone]);
  }
}
const set = (state, why = "") => { net.state = state; net.why = why; if (state === "ok") net.last = Date.now(); told(net); };
export const watchNet = (fn) => { told = fn; };
export function soon(ms = 2500) { if (!cfg) return; if (held && ms) ms = Math.max(ms, 20000); clearTimeout(timer); timer = setTimeout(sync, ms); }
export function sync() {
  if (!cfg) return Promise.resolve();
  if (run) { again = true; return run; }
  clearTimeout(timer);
  return (run = (async () => {
    set("busy");
    try {
      for (let n = 0; ; n++) {
        try { await pass(); break; } catch (e) { if (!e?.retry) throw e; if (n > 4) throw { http: 409 }; await new Promise((r) => setTimeout(r, 300 + 700 * n * Math.random())); }
      }
      set("ok");
    } catch (e) { if (cfg) set("bad", say(e)); if (e instanceof Error) console.error(e); }
    run = null; if (again) { again = false; soon(400); }
  })());
}
addEventListener("online", () => soon(200));
document.addEventListener("visibilitychange", () => soon(document.hidden ? 0 : 200));
setInterval(() => { if (!document.hidden && navigator.onLine) soon(0); }, 45000);

// ---------------------------------------------------------------- connecting
export const connected = () => cfg?.repo || "";
export const waiting = () => (cfg ? [...rec].filter(([p, e]) => base.get(p) !== e.ts).length + [...img.values()].filter((e) => !e.up).length : 0);
export async function rastroKey() {                         // the key Rastro already has on this device, where the browser lets apps share it
  try {
    const r = indexedDB.open("rastro"); let made = false; r.onupgradeneeded = () => { made = true; r.transaction.abort(); };
    const d = await ask(r); if (made) return null;
    const c = d.objectStoreNames.contains("kv") ? await ask(d.transaction("kv").objectStore("kv").get("cfg")) : null; d.close();
    return c?.repo && c?.tok ? { repo: c.repo, tok: c.tok } : null;
  } catch { return null; }
}
export async function connect(repo, tok) {
  repo = repo.trim().replace(/^https?:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, ""); tok = tok.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || tok.length < 20) return "Confira o repositório (dono/nome) e a chave.";
  const old = cfg; cfg = { repo, tok };
  try {
    const r = await hub("GET", "");
    if (!r.ok) throw { http: r.status };
    if (!(await r.json()).private) throw { text: "Esse repositório é público. Seus cadernos só vão para um repositório privado." };
  } catch (e) { cfg = old; return say(e); }
  if (old?.repo !== repo) { base.clear(); tsha = {}; await put("kv", "tsha", tsha); await new Promise((ok) => { const t = idb.transaction("base", "readwrite"); t.objectStore("base").clear(); t.oncomplete = ok; }); for (const [id, e] of img) { e.up = false; await put("img", id, e); } }
  etag = seen = inkTag = inkList = null;
  await put("kv", "cfg", cfg); await sync();
  return net.state === "bad" ? net.why : "";
}
export async function disconnect() { cfg = null; clearTimeout(timer); await put("kv", "cfg", undefined); set("off"); }

// ---------------------------------------------------------------- a backup file
export async function backup() {
  const o = { app: "cadernos", v: 1, at: new Date().toISOString(), rec: {}, img: {} };
  for (const [p, e] of rec) if (e.v) o.rec[p] = e;
  for (const [id, e] of img) o.img[id] = enc(e.buf);
  return new Blob([JSON.stringify(o)], { type: "application/json" });
}
export async function restore(file) {                       // only adds, or brings back a newer version: nothing here is erased by it
  let o; try { o = JSON.parse(await file.text()); } catch { /* below */ }
  if (o?.app !== "cadernos" || !o.rec) return -1;
  for (const [id, b] of Object.entries(o.img || {})) if (goodId(id) && !img.has(id)) await store(id, Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer, false);
  let n = 0;
  for (const [p, e] of Object.entries(o.rec)) if (/^(cadernos|folhas|mesa|tinta|livros|leitura|marcas|fitas)\/[\w-]+$/.test(p) && e?.v && typeof e.ts === "number") {
    const l = rec.get(p); if (l?.v && l.ts >= e.ts) continue;
    const ts = Math.max(e.ts, (l?.ts || 0) + 1); await keep(p, { v: { ...e.v, u: ts }, ts }); if (p.startsWith("cadernos/")) n++;
  }
  ping(); soon(200);
  return n;
}

// ---------------------------------------------------------------- the app itself, for use with no connection
export function install(idle) {                             // idle(): nothing is open, so a new version may take over
  if (!("serviceWorker" in navigator)) return;
  const had = !!navigator.serviceWorker.controller; let fresh = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { fresh = had; });
  setInterval(() => { if (fresh && idle()) { fresh = false; location.reload(); } }, 1500);
  navigator.serviceWorker.register("sw.js").then((r) => {
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
  }, () => {});
  navigator.serviceWorker.ready.then(() => setTimeout(async () => {       // every cover, once, so each opens offline too
    for (const c of ["black", "navy", "red", "green", "tan"]) for (const f of ["cover", "open", "open-plain", ...Array.from({ length: 20 }, (_, i) => "lift-" + String(i).padStart(2, "0"))]) await fetch(`art/out/${c}-${f}.webp`).catch(() => {});
  }, 6000));
}
