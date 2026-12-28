import { openHere, urlOf } from "./pwa.js";
// Where notebooks live: this device, and a copy in the owner's private repository (pwa.js).
//   (rule: "dots", or "dots-g" when new pages are large sheets)
//   cadernos/<id>  { name, cover, font, rule, pages: [page id or ""], created, trash }
//   folhas/<id>    { nb, html, pics: [{ id, src, x, y, w, r, k, cap, tape }], at, cont, u }
//   tinta/<page id> { nb, k: [stroke] }   what was written by hand on that page (ink.js); apart, for it is heavy and changes at another pace
//   livros/<id>    { name, n, size, th, created }   a book in PDF: what is said of it; the file itself stays on each device (reader.js)
//   leitura/<id>   { p, y }   where the reading of it stopped
//   marcas/<id>    { b, p, r: [[x, y, w, h]], t, c }   a stretch marked in the book b, in parts of page p
//   fitas/<book>-<page>  { b, p, t }   a page of the book b with a ribbon in it, and the name given to it
//   mesa/ordem     { ids }   the notebooks in the order they lie; apart from them, so moving one never touches what is written in it
// Pictures are uploads; a page only holds their ids. An edit is first noted in this browser (the outbox) and
// leaves it once the database has it, so closing the page mid-word loses nothing.
const OUT = "cad.out";
const listeners = new Set();
let db = null, assets = null, local = null, dead = "";
const pending = new Map();                                  // path -> { data | null, busy, timer }

const readOut = () => { try { return JSON.parse(localStorage.getItem(OUT)) || {}; } catch { return {}; } };
const writeOut = (o) => { try { localStorage.setItem(OUT, JSON.stringify(o)); } catch { /* full or private: the database still gets it */ } };
// The size of the sheet goes in the page's own id, for good: "-g" at the end is a large one. Every version of the app keeps ids as they are.
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export let status = "idle";                                 // idle | saving | trouble
let onStatus = () => {};
export const watchStatus = (fn) => { onStatus = fn; };
function tell(s, why) { status = s; onStatus(s, why); }

// ---------------------------------------------------------------- opening
export async function start() {
  if (window.__localDb) { local = localDb(); db = local; return true; }         // the tests' own storage
  ({ db, assets } = await openHere().catch(() => ({ db: null, assets: null })));
  if (!db) { dead = "null"; return false; }
  for (const [path, e] of Object.entries(readOut())) {      // what an earlier visit could not finish saving
    try {
      const snap = await db.doc(path).get();
      if (snap.exists && (snap.data().u || 0) > (e.data?.u || e.u || 0)) { forget(path, e); continue; }
      push(path, e.data, 0);
    } catch { /* stays in the outbox for the next visit */ }
  }
  return true;
}
export const isLocal = () => !!local;

function forget(path, e) { const o = readOut(); if (o[path] && o[path].u === e.u) { delete o[path]; writeOut(o); } }

function push(path, data, delay = 700) {
  const u = data?.u || Date.now(), e = { data: data ? { ...data, u } : null, u };
  const o = readOut(); o[path] = e; writeOut(o);
  const p = pending.get(path) || { busy: false, tries: 0 };
  p.next = e; pending.set(path, p);
  clearTimeout(p.timer);
  p.timer = setTimeout(() => send(path), delay);
  tell("saving");
}
async function send(path) {
  const p = pending.get(path);
  if (!p || p.busy || !p.next) return;
  const e = p.next; p.next = null; p.busy = true;
  try {
    if (e.data) await db.doc(path).set(e.data); else await db.doc(path).delete();
    p.tries = 0;
    forget(path, e);
  } catch (err) {
    p.busy = false;
    if (!p.next) p.next = e;
    p.tries++;
    tell("trouble", err?.code);
    if (err?.code !== "invalid_argument" && err?.code !== "quota_exceeded") p.timer = setTimeout(() => send(path), Math.min(30000, 1500 * 2 ** p.tries));
    return;
  }
  p.busy = false;
  if (p.next) { clearTimeout(p.timer); send(path); return; }
  pending.delete(path);
  if (!pending.size) tell("idle");
}
export function flush() { for (const id of [...wet.keys()]) dryInk(id); for (const [path, p] of pending) if (p.next && !p.busy) { clearTimeout(p.timer); send(path); } }
addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
addEventListener("pagehide", flush);

// ---------------------------------------------------------------- reading (an item with a save still on its way is the caller's to skip: isPending)
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
export const isPending = (path) => pending.has(path);
export function watchNotebooks(fn, bad) { return db.collection("cadernos").onSnapshot((s) => fn(rows(s), !s.metadata?.fromCache), bad); }
export function watchPages(nb, fn, bad) { return db.collection("folhas").where("nb", "==", nb).onSnapshot((s) => fn(rows(s), !s.metadata?.fromCache), bad); }
export async function readPages(nb) { return rows(await db.collection("folhas").where("nb", "==", nb).get()); }

// ---------------------------------------------------------------- writing
const NB = ["name", "cover", "font", "rule", "pages", "mark", "tabs", "created", "trash"], PG = ["nb", "html", "pics", "at", "cont"];
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
// u, the time of the edit, goes on the record here too: a late echo of an older save must never replace a newer one.
export const saveNotebook = (n) => { n.u = Date.now(); push("cadernos/" + n.id, { ...pick(n, NB), u: n.u }, 300); };
export const savePage = (p) => { p.u = Date.now(); push("folhas/" + p.id, { ...pick(p, PG), u: p.u }); };
export const watchOrder = (fn) => db.collection("mesa").onSnapshot((s) => { const r = rows(s).find((x) => x.id === "ordem"); if (r && !isPending("mesa/ordem")) fn(Array.isArray(r.ids) ? r.ids : []); });
export const saveOrder = (ids) => push("mesa/ordem", { ids, u: Date.now() }, 300);
export function watchInk(nb, fn) { return db.collection("tinta").where("nb", "==", nb).onSnapshot((s) => fn(rows(s).filter((r) => !wet.has(r.id) && Array.isArray(r.k)))); }
export const readInk = async (nb) => rows(await db.collection("tinta").where("nb", "==", nb).get());
// Every stroke saves its page, too big to go through the outbox each time: straight to this device, half a second later at most.
const wet = new Map();
export function saveInk(id, nb, k) { const w = wet.get(id) || {}; w.data = { nb, k, u: Date.now() }; wet.set(id, w); w.timer ||= setTimeout(() => dryInk(id), 500); }
async function dryInk(id) {
  const w = wet.get(id); if (!w) return; clearTimeout(w.timer); w.timer = 0; const d = w.data;
  try { await db.doc("tinta/" + id).set(d); if (w.data === d) wet.delete(id); else w.timer ||= setTimeout(() => dryInk(id), 200); } catch (e) { tell("trouble", e?.code); w.timer = setTimeout(() => dryInk(id), 3000); }
}
export const dropPage = (id) => push("folhas/" + id, null, 300);
export async function destroyNotebook(n) {                  // for good: the pages, their pictures, then the notebook
  const pages = await readPages(n.id);
  for (const p of pages) {
    for (const pic of p.pics || []) if (assets && !String(pic.src).startsWith("data:")) await assets.delete(pic.src).catch(() => {});
    push("folhas/" + p.id, null, 0);
  }
  for (const r of await readInk(n.id)) await db.doc("tinta/" + r.id).delete();
  push("cadernos/" + n.id, null, 0);
}

// ---------------------------------------------------------------- the books
const BK = ["name", "n", "size", "th", "created"], MK = ["b", "p", "r", "t", "c"];
export const saveBook = (b) => push("livros/" + b.id, { ...pick(b, BK), u: (b.u = Date.now()) }, 300);
export const watchBooks = (fn) => db.collection("livros").onSnapshot((s) => fn(rows(s), !s.metadata?.fromCache));
export const savePlace = (id, p) => push("leitura/" + id, p, 0);
export const readPlace = async (id) => { const s = await db.doc("leitura/" + id).get(); return s.exists ? s.data() : null; };
export const saveLog = (id, l) => push("diario/" + id, { l, u: Date.now() }, 5000);      // what went wrong on this device: see js/guard.js
export const saveMark = (m) => push("marcas/" + m.id, { ...pick(m, MK), u: Date.now() }, 200);
export const dropMark = (id) => push("marcas/" + id, null, 0);
export const watchMarks = (b, fn) => db.collection("marcas").where("b", "==", b).onSnapshot((s) => { if (![...pending.keys()].some((p) => p.startsWith("marcas/"))) fn(rows(s)); });
export const saveTape = (f) => push("fitas/" + f.b + "-" + f.p, { b: f.b, p: f.p, t: f.t || "", u: Date.now() }, 200);
export const dropTape = (f) => push("fitas/" + f.b + "-" + f.p, null, 0);
export const watchTapes = (b, fn) => db.collection("fitas").where("b", "==", b).onSnapshot((s) => { if (![...pending.keys()].some((p) => p.startsWith("fitas/"))) fn(rows(s)); });
export async function destroyBook(id) {
  for (const f of rows(await db.collection("fitas").where("b", "==", id).get())) push("fitas/" + f.id, null, 0);
  for (const m of rows(await db.collection("marcas").where("b", "==", id).get())) push("marcas/" + m.id, null, 0);
  push("leitura/" + id, null, 0); push("livros/" + id, null, 0);
}

// ---------------------------------------------------------------- pictures
export const srcOf = (src) => (/^data:image\//.test(src) ? src : urlOf(String(src)));
export async function keepPicture(file) {                   // at most 3200 px on the long side, enough for the page at 500%
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, (local ? 900 : 3200) / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  let blob = file;
  if (local || k < 1 || !/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 6000000) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d");
    if (file.type !== "image/png") { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); }
    g.drawImage(bmp, 0, 0, w, h);
    blob = await new Promise((r) => c.toBlob(r, file.type === "image/png" && !local ? "image/png" : "image/jpeg", local ? 0.86 : 0.92));
  }
  bmp.close?.();
  if (!blob) throw new Error("não consegui ler essa imagem");
  if (local) return { src: await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }), k: w / h };
  if (!assets) throw new Error("esta tela não permite guardar imagens");
  const up = await assets.upload(blob, { type: blob.type });
  return { src: up.id, k: w / h };
}

// ---------------------------------------------------------------- the same small interface over this browser's storage
function localDb() {
  const read = () => { try { return JSON.parse(localStorage.getItem("cad.db")) || {}; } catch { return {}; } };
  const write = (o) => localStorage.setItem("cad.db", JSON.stringify(o));
  const subs = new Set(), ping = () => { for (const s of subs) s(); };
  const query = (coll, f) => ({
    where: (k, _op, v) => query(coll, (d) => d[k] === v),
    snap() { const docs = Object.entries(read()).filter(([p, d]) => p.startsWith(coll + "/") && (!f || f(d))).map(([p, d]) => ({ id: p.split("/")[1], data: () => d }));
      return { docs, metadata: { fromCache: false } }; },
    async get() { return this.snap(); },
    onSnapshot(fn) { const go = () => fn(this.snap()); subs.add(go); setTimeout(go, 0); return () => subs.delete(go); },
  });
  return { collection: (c) => query(c, null), doc: (p) => ({
    async get() { const d = read()[p]; return { exists: !!d, data: () => d }; },
    async set(d) { const o = read(); o[p] = d; write(o); ping(); },
    async delete() { const o = read(); delete o[p]; write(o); ping(); },
  }) };
}
