// Books in PDF, read inside the app: over the whole screen, or beside the open notebook. The file stays on the device it was
// brought to and is read in slices, never whole, so a book of hundreds of megabytes does not fill the memory. What is said
// about it (title, page, marks) goes in the same records as the notebooks and is copied with them.
import { $, make, clamp, ui, prefs } from "./util.js";
import * as store from "./store.js";

const MAX = 5, MIN = 0.5, GAP = 10, SIDE = 8, WIDE = 980, CAP = 6e6, LENS = 10e6, FACE = "vendor/pdf/";
export const INKS = [["#ffe27a", "amarelo"], ["#b9e6a8", "verde"], ["#ffc0b8", "rosa"], ["#b4d6f7", "azul"]];
const root = $("reader"), dpr = () => Math.min(3, devicePixelRatio || 1);
let api = null, lib = null, R = null;                       // R: the book in view
let view, inner, bar, chip, panel, list, foot, crop, note;

// ---------------------------------------------------------------- the files, in a store of their own on this device: cut in
// pieces of a megabyte, for Safari is not to be trusted with one big stored file. file: id -> { size, n }; part: "id:k" -> bytes
let shelf = null;
const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const base = () => (shelf ||= (() => { const r = indexedDB.open("cadernos-livros", 1); r.onupgradeneeded = () => { for (const s of ["file", "part", "text"]) r.result.createObjectStore(s); }; return ask(r).catch((e) => { shelf = null; throw e; }); })());
async function put(name, key, val) {
  const d = await base();
  return new Promise((ok, no) => { const t = d.transaction(name, "readwrite"), s = t.objectStore(name); if (val === undefined) s.delete(key); else s.put(val, key); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error("disco")); });
}
const get = async (name, key) => ask((await base()).transaction(name).objectStore(name).get(key));
export const here = async () => new Set(await ask((await base()).transaction("file").objectStore("file").getAllKeys()));
export async function dropFile(id) { if (R?.id === id) close(); const f = await get("file", id); await put("file", id); await put("text", id); if (f) await put("part", IDBKeyRange.bound(id + ":", id + ";")); }
const PART = 1048576;
async function keepFile(id, file, tell) {
  const n = Math.ceil(file.size / PART); await put("part", IDBKeyRange.bound(id + ":", id + ";"));
  try { for (let k = 0; k < n; k++) { await put("part", id + ":" + k, await file.slice(k * PART, (k + 1) * PART).arrayBuffer()); if (n > 20 && k % 5 === 0) tell?.(k / n); } await put("file", id, { size: file.size, n }); }
  catch (e) { await dropFile(id).catch(() => {}); throw e; }
}
function kept(id, f) {                                       // the stored book, read as if it were a file
  const near = new Map(), part = (k) => { let p = near.get(k); if (p) near.delete(k); else p = get("part", id + ":" + k).then((b) => { if (!b) throw new Error("falta um pedaço do livro"); return new Uint8Array(b); }); near.set(k, p); p.catch(() => near.delete(k)); if (near.size > 8) near.delete(near.keys().next().value); return p; };
  return { size: f.size, async read(a, b) { const out = new Uint8Array(b - a); for (let k = Math.floor(a / PART); k * PART < b; k++) { const p = await part(k), s = Math.max(a, k * PART); out.set(p.subarray(s - k * PART, Math.min(p.length, b - k * PART)), s - a); } return out; } };
}

// ---------------------------------------------------------------- opening a file with pdf.js
async function engine() {
  if (!lib) { lib = await import("../vendor/pdf/pdf.min.js"); lib.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdf/pdf.worker.min.js", import.meta.url).href; }
  return lib;
}
const raw = (file) => ({ size: file.size, read: async (a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer()) });
async function load(src) {
  const L = await engine(), range = new L.PDFDataRangeTransport(src.size, null);
  let bad; const broken = new Promise((_, no) => { bad = no; }); broken.catch(() => {});
  range.requestDataRange = (a, b) => src.read(a, Math.min(b, src.size)).then((x) => range.onDataRange(a, x), bad);
  const root2 = new URL("../" + FACE, import.meta.url).href;
  const task = L.getDocument({ range, rangeChunkSize: 262144, disableAutoFetch: true, disableStream: true, isEvalSupported: false, cMapUrl: root2 + "cmaps/", cMapPacked: true, standardFontDataUrl: root2 + "standard_fonts/" });
  try { return await Promise.race([task.promise, broken]); } catch (e) { task.destroy().catch(() => {}); throw e; }
}
const why = (e) => (e?.name === "PasswordException" ? "Esse PDF tem senha. Salve uma cópia sem senha e traga de novo." : e?.name === "QuotaExceededError" ? "Não há espaço neste aparelho para esse livro." : e?.name === "InvalidPDFException" ? "Esse arquivo não é um PDF, ou está estragado." : "Não consegui abrir esse PDF.");
async function print(blob) {                                 // the same file is the same book on every device
  const h = 262144, b = new Blob([String(blob.size), blob.slice(0, h), blob.slice(Math.max(0, blob.size - h))]);
  return "l" + [...new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer()))].slice(0, 9).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function facePage(doc) {
  const p = await doc.getPage(1), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: 132 / v0.width }), c = make("canvas"); c.width = 132; c.height = Math.min(220, Math.round(v.height));
  await p.render({ canvasContext: c.getContext("2d", { alpha: false }), viewport: v, background: "#fff" }).promise;
  const out = c.toDataURL("image/jpeg", 0.72); c.width = 0; return out;
}
// Brings a file in. as: the book it is the file of, when that one is known here but its file is not.
export async function bring(file, known, as = null, tell = null) {
  let doc;
  try {
    doc = await load(raw(file));
    const id = await print(file), was = as || known(id);
    if (as && id !== as.id && doc.numPages !== as.n) return { bad: `Esse não parece ser o mesmo livro: tem ${doc.numPages} páginas, e o outro tem ${as.n}.` };
    const meta = await doc.getMetadata().catch(() => null), t = String(meta?.info?.Title || "").trim(), name = file.name.replace(/\.pdf$/i, "").replace(/[_\s]+/g, " ").trim();
    const rec = was || { id, name: (/\p{L}{3}/u.test(name) || !t ? name : t).slice(0, 90) || "sem nome", n: doc.numPages, size: file.size, th: await facePage(doc).catch(() => ""), created: new Date().toISOString() };
    await keepFile(rec.id, file, tell);
    if (!was) store.saveBook(rec);
    return { rec };
  } catch (e) { console.warn(e); return { bad: why(e) }; } finally { doc?.destroy().catch(() => {}); }
}

// ---------------------------------------------------------------- one book in view
export const reading = () => R?.id || "";
export const shown = () => !!R && !root.hidden;
export const split = () => ui.rd > 0;
export const canSplit = () => innerWidth >= 820 && innerWidth > innerHeight;
export async function open(rec) {
  if (R?.id === rec.id) { R.rec = rec; show(); return; }
  close();
  const me = (R = { id: rec.id, rec, doc: null, n: rec.n || 1, ratio: [], tops: [], w0: 0, k: 1, cards: new Map(), job: null, texts: [], items: new Map(), marks: [], tapes: [], hits: null, labels: null, at: 0 });
  inner.replaceChildren(); show(); say("Abrindo o livro…"); label();
  try {
    const file = await get("file", rec.id);
    if (R !== me) return;
    if (!file) return missing();
    me.doc = await load(kept(rec.id, file));
    if (R !== me) return void me.doc.destroy();
    me.n = me.doc.numPages;
    const p = await me.doc.getPage(1), v = p.getViewport({ scale: 1 }); me.one = v.height / v.width;
    me.labels = await me.doc.getPageLabels().catch(() => null); if (me.labels?.every((x, i) => x === String(i + 1))) me.labels = null;
    if (R !== me) return;
    say(""); me.off = store.watchMarks(rec.id, (rows) => { if (R !== me) return; me.marks = rows.filter((m) => Array.isArray(m.r) && Number.isInteger(m.p)); for (const [i, c] of me.cards) paintMarks(i, c); if (panel.dataset.m === "marks") marksList(); });
    me.off2 = store.watchTapes(rec.id, (rows) => { if (R !== me) return; me.tapes = rows.filter((f) => Number.isInteger(f.p)); for (const f of me.tapes) if (f.t && f.t !== neat(f.t)) { f.t = neat(f.t); store.saveTape(f); } ribbons(); });
    const far = await store.readPlace(rec.id), near = prefs.get("lido." + rec.id, null), at = far && (!near || (far.u || 0) > (near.u || 0)) ? far : near;
    me.ready = true; lay(); go(clamp(at?.p || 0, 0, me.n - 1), at?.y || 0);
  } catch (e) { console.warn(e); if (R === me) say(why(e)); }
}
function missing() {
  say("Este livro ainda não está neste aparelho. A página em que você parou e as marcas já estão."); const b = make("button", "rgo", "trazer o arquivo"); b.type = "button"; b.onclick = () => api.fetch(R.rec); note.append(b);
}
function say(t) { note.replaceChildren(...(t ? [make("p", "", t)] : [])); note.hidden = !t; }
export function show() { root.hidden = false; if (R?.ready) requestAnimationFrame(() => { lay(); update(); }); }
export function hide() { if (root.hidden) return; keepPlace(true); endCrop(); pickMark(null); open2(""); root.hidden = true; }
export function close() {
  if (!R) return; const r = R; keepPlace(true); hide(); R = null; r.off?.(); r.off2?.(); r.job?.task?.cancel(); clearTimeout(r.lt); clearTimeout(r.pt);
  for (const c of r.cards.values()) wipe(c); inner.replaceChildren(); say(""); r.doc?.destroy().catch(() => {});
}
function keepPlace(now) {                                    // here at once; to the other devices only when the reading stops
  if (!R?.ready || !view.clientHeight) return;
  const p = { p: R.at, y: +clamp((view.scrollTop / R.k - R.tops[R.at]) / (R.w0 * ratio(R.at)), 0, 1).toFixed(3), u: Date.now() }, was = prefs.get("lido." + R.id, null);
  if (!was || was.p !== p.p || Math.abs(was.y - p.y) > 0.02) prefs.set("lido." + R.id, p);
  const last = prefs.get("lido." + R.id, p); if (now && last.p !== R.sent) { R.sent = last.p; store.savePlace(R.id, last); }
}
addEventListener("pagehide", () => keepPlace(true)); document.addEventListener("visibilitychange", () => { if (document.hidden) keepPlace(true); });

// ---------------------------------------------------------------- where the pages lie: everything in units of zoom 1, times k
const ratio = (i) => R.ratio[i] || R.one;
function lay() {
  if (!R?.ready || !view.clientWidth) return;
  const w = Math.min(WIDE, view.clientWidth - SIDE * 2), at = R.w0 ? hold() : null; R.w0 = w;
  let y = GAP; for (let i = 0; i < R.n; i++) { R.tops[i] = y; y += w * ratio(i) + GAP; } R.h0 = y;
  size(); if (at) restore(at);
}
const hold = () => ({ i: R.at, y: (view.scrollTop / R.k - R.tops[R.at]) / R.w0, x: view.scrollLeft / (view.scrollWidth || 1) });
function restore(a) { view.scrollTop = (R.tops[a.i] + a.y * R.w0) * R.k; view.scrollLeft = a.x * view.scrollWidth; }
const offX = (k) => Math.max(0, (view.clientWidth - (R.w0 + SIDE * 2) * k) / 2);
function size() {
  inner.style.cssText = `width:${(R.w0 + SIDE * 2) * R.k}px;height:${R.h0 * R.k}px;margin-left:${offX(R.k)}px`;
  for (const [i, c] of R.cards) spot(i, c);
}
function spot(i, c) { const w = R.w0 * R.k; c.el.style.cssText = `left:${SIDE * R.k}px;top:${R.tops[i] * R.k}px;width:${w}px;height:${w * ratio(i)}px`; if (c.pw) c.el.style.setProperty("--scale-factor", w / c.pw); }
function pageAtY(y) { let a = 0, b = R.n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (R.tops[m] <= y) a = m; else b = m - 1; } return a; }
export function go(i, y = 0) { if (!R?.ready) return; R.at = clamp(i, 0, R.n - 1); label(); homeWord(); view.scrollTop = (R.tops[R.at] + (y ? y * R.w0 * ratio(R.at) : -GAP / 2)) * R.k; update(); }

let frame = 0;
function update() {
  if (!R?.ready || root.hidden || !view.clientHeight) return;
  const y0 = view.scrollTop / R.k, y1 = y0 + view.clientHeight / R.k, a = pageAtY(y0), b = pageAtY(y1), mid = pageAtY(y0 + (y1 - y0) * 0.4);
  if (mid !== R.at || !R.told) { R.at = mid; R.told = true; label(); homeWord(); }
  for (const [i, c] of R.cards) if (i < a - 1 || i > b + 1) { wipe(c); c.el.remove(); R.cards.delete(i); }
  for (let i = Math.max(0, a - 1); i <= Math.min(R.n - 1, b + 1); i++) if (!R.cards.has(i)) {
    const el = make("div", "rpg"), c = { el, cv: null, lens: null, marks: make("div", "rmarks"), hits: make("div", "rhits"), k: 0 }; el.dataset.i = i; el.classList.toggle("taped", !!tapeAt(i)); el.append(c.marks, c.hits);
    R.cards.set(i, c); spot(i, c); inner.append(el); paintMarks(i, c);
  }
  R.span = [a, b]; next(); clearTimeout(R.lt); R.lt = setTimeout(sharpen, 200); clearTimeout(R.pt); R.pt = setTimeout(() => keepPlace(false), 500);
}
function wipe(c) { c.task?.cancel(); c.lt?.cancel(); c.dead = true; for (const x of [c.cv, c.lens]) if (x) { x.width = x.height = 0; } c.page?.cleanup(); }
async function next() {                                      // one page drawn at a time, the ones in sight first
  const me = R; if (!me || me.job || me.pinch || me.slide) return;
  const [a, b] = me.span, due = [...me.cards].filter(([, c]) => c.k !== me.k || c.w !== me.w0).sort(([i], [j]) => (i < a ? a - i + 9 : i > b ? i - b + 9 : i - a) - (j < a ? a - j + 9 : j > b ? j - b + 9 : j - a))[0];
  if (!due) return;
  const [i, c] = due; me.job = c;
  try { await paint(me, i, c); } catch (e) { if (e?.name !== "RenderingCancelledException") { console.warn(e); c.k = me.k; c.w = me.w0; } }
  me.job = null; if (R === me) next();
}
async function paint(me, i, c) {
  const k = me.k, w0 = me.w0; c.page ||= await me.doc.getPage(i + 1); if (c.dead || R !== me) return;
  const v1 = c.page.getViewport({ scale: 1 }); c.pw = v1.width; const r = v1.height / v1.width;
  if (Math.abs(r - ratio(i)) > 0.002) { me.ratio[i] = r; const at = hold(); lay(); restore(at); }
  spot(i, c);
  const w = w0 * k, s = Math.min(dpr(), Math.sqrt(CAP / (w * w * r))), vp = c.page.getViewport({ scale: (w * s) / v1.width }), cv = make("canvas", "rbase"); cv.width = Math.round(w * s); cv.height = Math.round(w * r * s);
  c.task = c.page.render({ canvasContext: cv.getContext("2d", { alpha: false }), viewport: vp, background: "#fff" }); await c.task.promise; c.task = null;
  if (c.dead || R !== me) { cv.width = 0; return; }
  if (c.cv) { c.cv.replaceWith(cv); c.cv.width = 0; } else c.el.prepend(cv);
  c.cv = cv; c.soft = s < dpr() - 0.05; c.k = k; c.w = w0; unlens(c);
  if (!c.text) {
    c.text = make("div", "textLayer"); const src = await words(me, i, c.page); if (c.dead || R !== me) return;
    const t = (c.tl = new lib.TextLayer({ textContentSource: src, container: c.text, viewport: v1 })); await t.render(); if (c.dead) return;
    c.text.append(make("div", "rend")); c.el.append(c.text); paintHits(i, c);
  }
  if (c.soft) { clearTimeout(me.lt); me.lt = setTimeout(sharpen, 60); }
}
async function words(me, i, page) { if (!me.items.has(i)) { me.items.set(i, await (page || (await me.doc.getPage(i + 1))).getTextContent()); if (me.items.size > 12) me.items.delete(me.items.keys().next().value); } return me.items.get(i); }
// Brought close, the part in sight is drawn over again with every dot the screen has.
function unlens(c) { if (c.lens) { c.lens.remove(); c.lens.width = 0; c.lens = null; } }
async function sharpen() {
  const me = R; if (!me?.ready || me.pinch || me.slide || root.hidden) return;
  const V = view.getBoundingClientRect();
  for (const [, c] of me.cards) if (c.soft && c.k === me.k && !c.dead) {
    const q = c.el.getBoundingClientRect(), m = 60, x0 = Math.max(0, V.left - q.left - m), y0 = Math.max(0, V.top - q.top - m), x1 = Math.min(q.width, V.right - q.left + m), y1 = Math.min(q.height, V.bottom - q.top + m);
    if (x1 <= x0 || y1 <= y0) { unlens(c); continue; }
    if (c.lens && c.box && c.box[0] <= Math.max(0, x0 + m - 4) && c.box[1] <= Math.max(0, y0 + m - 4) && c.box[2] >= Math.min(q.width, x1 - m + 4) && c.box[3] >= Math.min(q.height, y1 - m + 4)) continue;
    const s = Math.min(dpr(), Math.sqrt(LENS / ((x1 - x0) * (y1 - y0)))), cv = make("canvas", "rlens"); cv.width = Math.round((x1 - x0) * s); cv.height = Math.round((y1 - y0) * s);
    cv.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`;
    c.lt?.cancel(); const k = me.k, t = (c.lt = c.page.render({ canvasContext: cv.getContext("2d", { alpha: false }), viewport: c.page.getViewport({ scale: (q.width * s) / c.pw }), transform: [1, 0, 0, 1, -x0 * s, -y0 * s], background: "#fff" }));
    try { await t.promise; } catch { cv.width = 0; continue; }
    if (c.dead || R !== me || me.k !== k) { cv.width = 0; return; }
    unlens(c); c.lens = cv; c.box = [x0, y0, x1, y1]; c.cv.after(cv);
  }
}

// ---------------------------------------------------------------- closer and farther
function aim(k, bx, by, mx, my) {                            // where to scroll so that the point bx, by of the book is at mx, my of the window
  const W = (R.w0 + SIDE * 2) * k, H = R.h0 * k;
  return { k, l: clamp(bx * k + offX(k) - mx, 0, Math.max(0, W - view.clientWidth)), t: clamp(by * k - my, 0, Math.max(0, H - view.clientHeight)) };
}
const under = (mx, my) => [(view.scrollLeft + mx - offX(R.k)) / R.k, (view.scrollTop + my) / R.k];
function begin(mx, my) { R.job?.task?.cancel(); R.pinch = { k0: R.k, l0: view.scrollLeft, t0: view.scrollTop, o0: offX(R.k), b: under(mx, my), to: null }; view.style.overflow = "hidden"; }
function live(k, mx, my) {
  const p = R.pinch; k = clamp(k, MIN, MAX); if (Math.abs(k - 1) < 0.04) k = 1; p.to = aim(k, ...p.b, mx, my);
  inner.style.transformOrigin = "0 0"; inner.style.transform = `translate(${offX(k) - p.o0 - p.to.l + p.l0}px, ${p.t0 - p.to.t}px) scale(${k / p.k0})`; label(k);
}
function commit() {
  const p = R?.pinch; if (!p) return; R.pinch = null; view.style.overflow = ""; inner.style.transform = "";
  if (p.to) { R.k = p.to.k; for (const c of R.cards.values()) unlens(c); size(); view.scrollLeft = p.to.l; view.scrollTop = p.to.t; }
  label(); update();
}
export function zoom(k) { if (!R?.ready) return; const mx = view.clientWidth / 2, my = view.clientHeight / 2; begin(mx, my); live(k, mx, my); commit(); }

// ---------------------------------------------------------------- the titles printed on a page, in the order they are read
const STRONG = /bold|cmbx|sfbx|medi(um)?($|[-_ ,])|black|heavy|semib|demi|(^|[-_ ,])(bd|blk|hv)\b/i, SLANT = /ital|obliq/i, CAPTION = /^(figuras?|fig\.|tabelas?|quadros?|table|figure|box|fonte)\s*[\d.:]/i;
// Some books keep their titles, printed in capitals, as a jumble inside the file ("REgulAçãO dA funçãO"): those are written over as a plain sentence.
const SIGLA = new Map("GnRH LH FSH TSH ACTH GH IGF GHRH HDL LDL VLDL ATP ADP AMP AMPc GMPc DNA RNA mRNA RNAm NADH FADH GABA PTH ADH CRH TRH hCG IMC HbA1c pH CoA mTOR AMPK SNC SNA SHBG DHEA DHT POMC MSH VIP PRL CCK GLP GIP TNF".split(" ").map((w) => [w.toLowerCase(), w]));
const jumbled = (t) => { const w = (t.match(/\p{L}+/gu) || []).filter((x) => x.length > 4); return w.length > 0 && w.filter((x) => /\p{Ll}\p{Lu}/u.test(x) && !/^\p{Ll}{1,2}\p{Lu}+$/u.test(x)).length * 2 >= w.length; };
function neat(t) {
  if (!jumbled(t)) return t; let was = "", first = true;
  return t.replace(/[\p{L}\p{N}]+/gu, (w) => {
    let o = w.toLowerCase(); const kind = SIGLA.get(o);
    if (kind) o = kind; else if (/^(ii|iii|iv|vi|vii|viii|ix|xi|xii)$/.test(o) || /^\p{L}\d+$/u.test(o) || (/^[b-df-np-z]$/.test(o)) || (was === "vitamina" && o.length === 1)) o = o.toUpperCase();
    else if (first && /\p{L}/u.test(o)) o = o[0].toUpperCase() + o.slice(1);
    if (/\p{L}/u.test(o)) first = false; was = o.toLowerCase(); return o;
  });
}
async function titles(me, i) {
  const page = await me.doc.getPage(i + 1), v = page.getViewport({ scale: 1 }), { items } = await page.getTextContent(); await page.getOperatorList();    // the second brings the real names of the fonts
  const face = (f) => { try { return page.commonObjs.has(f) ? page.commonObjs.get(f)?.name || "" : ""; } catch { return ""; } }, lines = [], bulk = new Map(); let l = null;
  for (const it of items) {
    if (it.str === undefined) continue; const t = it.transform, z = Math.hypot(t[2], t[3]);
    if (it.str.trim() && Math.abs(t[1]) < 0.01 && z) {
      const [x, y] = v.convertToViewportPoint(t[4], t[5]), k = it.fontName + "|" + Math.round(z * 2) / 2, n = it.str.trim().length; bulk.set(k, (bulk.get(k) || 0) + n);
      if (l && Math.abs(y - l.y) < l.z * 0.35 && x - l.x1 < l.z * 2.5 && x > l.x0) { if (x - l.x1 > l.z * 0.12 && !/\s$/.test(l.t)) l.t += " "; l.t += it.str; l.x1 = x + it.width; l.f.set(it.fontName, (l.f.get(it.fontName) || 0) + n); l.z = Math.max(l.z, z); }
      else lines.push((l = { t: it.str, x0: x, x1: x + it.width, y, z, f: new Map([[it.fontName, n]]) }));
    } else if (l && it.str && !/\s$/.test(l.t)) l.t += " ";
  }
  if (!me.cards.has(i)) page.cleanup();
  const most = [...bulk].sort((a, b) => b[1] - a[1])[0]; if (!most) return []; const [bf, bz0] = most[0].split("|"), bz = +bz0, bodyStrong = STRONG.test(face(bf)), out = []; let last = null;
  for (const q of lines) {
    const fs = [...q.f.keys()], t = q.t.replace(/\s+/g, " ").trim(), letters = (t.match(/\p{L}/gu) || []).length, edge = q.y < v.height * 0.075 || q.y > v.height * 0.945, big = q.z >= bz * 1.15, own = !q.f.has(bf);
    const bold = !bodyStrong && fs.every((f) => STRONG.test(face(f))), caps = own && (t === t.toUpperCase() || jumbled(t)) && letters > 5, odd = own && fs.every((f) => !face(f)) && q.z >= bz * 0.98;
    const ok = letters >= 3 && q.z >= bz * 0.93 && (big || bold || caps || odd) && !(edge && q.z < bz * 1.5) && !(fs.every((f) => SLANT.test(face(f))) && !big && !bold);
    if (!ok) { last = null; continue; }
    if (last && Math.abs(last.z - q.z) < 0.6 && fs.some((f) => last.f.has(f)) && q.y > last.y && q.y - last.y < q.z * 1.9 && q.x0 < last.x1 && last.x0 < q.x1) { last.s = /\p{L}-$/u.test(last.s) && (/^\p{Ll}/u.test(t) || jumbled(last.s) || jumbled(t)) ? last.s.slice(0, -1) + t : last.s + " " + t; last.y = q.y; last.x1 = Math.max(last.x1, q.x1); continue; }
    out.push((last = { s: t, y: q.y, z: q.z, f: q.f, x0: q.x0, x1: q.x1 }));
  }
  return [...new Set(out.map((o) => neat(o.s.normalize("NFKC")).replace(/[\s:]+$/, "")).filter((s) => /^[\p{Lu}\p{N}“"(]|^\p{Ll}?[A-Z\p{Script=Greek}]/u.test(s) && s.length <= 160 && !CAPTION.test(s) && !/[.;,]$/.test(s)))];
}
// What the page is about: its last title or, when it has none, the last one before it.
async function titleOf(me, i) {
  for (let k = i; k >= 0 && k > i - 16 && R === me; k--) { const t = (await titles(me, k)).at(-1); if (t) return t; }
  const o = (me.toc ||= await me.doc.getOutline().catch(() => null)) || []; let best = "";
  for (const x of o) { try { const d = typeof x.dest === "string" ? await me.doc.getDestination(x.dest) : x.dest, n = typeof d?.[0] === "number" ? d[0] : await me.doc.getPageIndex(d[0]); if (n <= i) best = String(x.title || "").replace(/\s+/g, " ").trim(); } catch { /* leads nowhere */ } }
  return best;
}
const fit = (t) => (t.length > 120 ? t.slice(0, 119).replace(/\s+\S*$/, "") + "…" : t);

// ---------------------------------------------------------------- ribbons: pages to come back to
const tapeAt = (i) => R?.tapes.find((f) => f.p === i);
function lightTape() { const b = $("rd-tape"), on = !!tapeAt(R.at); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.lastChild.textContent = on ? "marcada" : "marcar"; b.title = on ? "Tirar a fita desta página" : "Marcar esta página com uma fita"; b.setAttribute("aria-label", b.title); }
function ribbons() { for (const [i, c] of R.cards) c.el.classList.toggle("taped", !!tapeAt(i)); lightTape(); if (panel.dataset.m === "toc" && !list.contains(document.activeElement?.closest?.("input"))) toc(); }
function tape(i = R.at) {
  const f = tapeAt(i);
  if (f) { R.tapes = R.tapes.filter((x) => x !== f); store.dropTape(f); api.say(`Fita tirada da página ${pageName(i)}.`, 5000, "desfazer", () => { if (R?.id !== f.b || tapeAt(i)) return; R.tapes.push(f); store.saveTape(f); ribbons(); }); }
  else {
    const me = R, n = { b: R.id, p: i, t: "" }, name = pageName(i); R.tapes.push(n); store.saveTape(n); api.say(`Página ${name} marcada. Ela fica no topo do sumário.`, 3000);
    titleOf(me, i).catch((e) => { console.warn(e); return ""; }).then((t) => {
      const f = R === me && tapeAt(i); if (!t || !f || f.t || me.naming === i) return; f.t = fit(t); store.saveTape(f); ribbons();
      api.say(`Página ${name} marcada: “${f.t}”.`, 6000, "mudar", () => { if (R !== me || !tapeAt(i)) return; me.name = i; if (panel.dataset.m !== "toc") open2("toc"); else toc(); });
    });
  }
  ribbons();
}
function tapeRows() {
  const fs = [...R.tapes].sort((a, b) => a.p - b.p); if (!fs.length) return [make("p", "", "Nenhuma página marcada. Toque em “marcar” para guardar a página em que você está.")];
  return fs.map((f) => {
    const r = make("div", "rtape" + (f.p === R.at ? " here" : "")), go1 = btn("", () => jump(f.p, 0)), rename = () => {
      const me = R, i = make("input"), more = make("div", "rsug"); i.value = f.t || ""; i.maxLength = 120; i.placeholder = "nome desta página"; i.setAttribute("aria-label", "Nome da página " + pageName(f.p)); me.naming = f.p; let done = false;
      const keep = (v) => { if (done) return; done = true; if (me.naming === f.p) me.naming = -1; if (v !== (f.t || "")) { f.t = v; store.saveTape(f); } i.remove(); if (R === me && panel.dataset.m === "toc") toc(); };
      i.onkeydown = (e) => { if (e.key === "Enter") keep(i.value.trim()); }; i.onblur = () => keep(i.value.trim()); r.classList.add("naming"); r.replaceChildren(i, more); i.focus();
      titles(me, f.p).then(async (ts) => { if (!ts.length) { const t = await titleOf(me, f.p); if (t) ts = [t]; } if (done) return; more.replaceChildren(...ts.slice(-8).map((t) => { const b = btn(t, () => keep(fit(t))); for (const n of ["pointerdown", "mousedown"]) b.addEventListener(n, (e) => e.preventDefault()); return b; })); }).catch(() => {});
    }, name = btn("nome", rename, "quiet", "Dar um nome à página " + pageName(f.p)), off = btn("×", () => tape(f.p), "quiet x", "Tirar a fita da página " + pageName(f.p));
    if (R.name === f.p) { R.name = -1; setTimeout(() => { if (r.isConnected) { rename(); r.scrollIntoView({ block: "nearest" }); } }); }
    go1.append(make("b", "", f.t || "Página " + pageName(f.p))); if (f.t) go1.append(make("small", "", "p. " + pageName(f.p))); r.append(go1, name, off); return r;
  });
}
// After a leap (contents, search, ribbon, number) one tap goes back to where the reading was.
function leave() { R.home = { i: R.at, y: clamp((view.scrollTop / R.k - R.tops[R.at]) / (R.w0 * ratio(R.at)), 0, 1) }; }
function homeWord() { const b = $("rdHome"), h = R?.home; b.hidden = !h || Math.abs(h.i - R.at) < 2; if (h) b.textContent = "voltar à p. " + pageName(h.i); }

// ---------------------------------------------------------------- the marks
function paintMarks(i, c) {
  c.marks.replaceChildren(...R.marks.filter((m) => m.p === i).flatMap((m) => m.r.map((q) => { const e = make("i", m.id === R.sel ? "on" : ""); e.style.cssText = `left:${q[0] * 100}%;top:${q[1] * 100}%;width:${q[2] * 100}%;height:${q[3] * 100}%;background:${(INKS[m.c] || INKS[0])[0]}`; return e; })));
}
const repaint = () => { for (const [i, c] of R.cards) paintMarks(i, c); };
let sel = null;                                              // the last stretch of text chosen: [{ p, r, t }]
function chosen() {
  const s = getSelection(); if (!R || !s.rangeCount || s.isCollapsed) return null;
  const g = s.getRangeAt(0), out = [];
  for (const [i, c] of [...R.cards].sort((a, b) => a[0] - b[0])) {
    if (!c.text || !g.intersectsNode(c.text)) continue;
    const B = c.el.getBoundingClientRect(), w = document.createTreeWalker(c.text, NodeFilter.SHOW_TEXT), rects = []; let n, t = "";
    while ((n = w.nextNode())) {
      if (!g.intersectsNode(n) || n.parentElement.classList.contains("rend")) continue;
      const a = n === g.startContainer ? g.startOffset : 0, b = n === g.endContainer ? g.endOffset : n.length; if (b <= a) continue;
      const r = document.createRange(); r.setStart(n, a); r.setEnd(n, b);
      for (const q of r.getClientRects()) if (q.width > 0.5 && q.height > 0.5) rects.push([(q.left - B.left) / B.width, (q.top - B.top) / B.height, q.width / B.width, q.height / B.height]);
      t += n.data.slice(a, b); let e = n.parentElement; while (e.parentElement && e.parentElement !== c.text) e = e.parentElement; if (b === n.length && e.nextSibling?.nodeName === "BR") t += "\n";
    }
    if (t.trim() && rects.length) out.push({ p: i, r: joined(rects), t: neat(tidy(t)) });
  }
  return out.length ? out : null;
}
function joined(rs) {                                        // pieces of the same line become one stroke
  const out = [];
  for (const q of rs) {
    const l = out[out.length - 1], over = l ? Math.min(l[1] + l[3], q[1] + q[3]) - Math.max(l[1], q[1]) : 0;
    if (l && over > 0.5 * Math.min(l[3], q[3]) && q[0] > l[0] - 0.01 && q[0] - (l[0] + l[2]) < 0.03) { const x1 = Math.max(l[0] + l[2], q[0] + q[2]), y0 = Math.min(l[1], q[1]), y1 = Math.max(l[1] + l[3], q[1] + q[3]); l[1] = y0; l[2] = x1 - l[0]; l[3] = y1 - y0; } else out.push([...q]);
  }
  return out.map((q) => q.map((v) => +v.toFixed(4)));
}
export const vocab = () => (R ? [R.rec.name, ...R.tapes.map((f) => f.t || ""), ...R.marks.map((m) => m.t || ""), ...[...R.items.values()].map((c) => weave(c.items))] : []);      // of the pages lately in view
const tidy = (t) => t.replace(/(\p{L})[-\u00ad]\n(?=\p{Ll})/gu, "$1").replace(/\s+/g, " ").trim().normalize("NFKC");
export const pageName = (i) => R.labels?.[i] || String(i + 1);
const from = (i) => `${R.rec.name}, p. ${pageName(i)}`;
function mark(c) {
  if (!sel) return;
  for (const s of sel) { const m = { id: store.newId(), b: R.id, p: s.p, r: s.r, t: s.t.slice(0, 1500), c }; R.marks.push(m); store.saveMark(m); }
  prefs.set("marca", c); getSelection().removeAllRanges(); sel = null; repaint(); tools();
}
function pickMark(m) { if (!R) return; if ((R.sel || null) === (m?.id || null)) return; R.sel = m?.id || null; repaint(); tools(); }
function dropMark(m) { R.marks = R.marks.filter((x) => x.id !== m.id); store.dropMark(m.id); if (R.sel === m.id) R.sel = null; repaint(); tools(); if (panel.dataset.m === "marks") marksList(); }
const btn = (t, fn, cls = "", l = "") => { const b = make("button", cls, t); b.type = "button"; if (l) { b.setAttribute("aria-label", l); b.title = l; } b.onclick = fn; return b; };
function copy(t) { (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => api.say("Copiado.", 2000), () => api.say("Não deu para copiar.")); }
function tools() {                                           // the strip at the foot: what can be done with what is chosen
  const m = R?.sel && R.marks.find((x) => x.id === R.sel), box = R?.box, text = m ? m.t : sel?.map((s) => s.t).join(" "), p = m ? m.p : sel?.[0].p;
  const kids = [];
  if (box) kids.push(btn("colar no caderno", sendCrop, "main"), btn("cancelar", endCrop));
  else if (crop.classList.contains("on")) kids.push(make("span", "", "Arraste em volta da figura ou do trecho"), btn("cancelar", endCrop));
  else if (m || sel) {
    kids.push(...INKS.map(([c, n], i) => { const b = btn("", () => { if (m) { m.c = i; store.saveMark(m); repaint(); tools(); } else mark(i); }, "dot" + (m?.c === i ? " on" : ""), (m ? "Marca " : "Marcar de ") + n); b.style.setProperty("--c", c); return b; }));
    kids.push(btn("levar ao caderno", () => { if (api.quote(text, from(p))) { getSelection().removeAllRanges(); sel = null; pickMark(null); tools(); } }), btn("copiar", () => copy(`“${text}” (${from(p)})`)));
    if (m) kids.push(btn("apagar", () => dropMark(m)));
  }
  foot.replaceChildren(...kids); foot.hidden = !kids.length;
}
document.addEventListener("selectionchange", () => {
  if (!R || root.hidden) return; const s = getSelection(), a = s.anchorNode, mine = a && inner.contains(a) && !s.isCollapsed;
  if (!mine && !sel) return; clearTimeout(R.st); R.st = setTimeout(() => { if (!R) return; const was = !!sel; sel = chosen(); if (sel) R.sel = null; if (sel || was) tools(); }, sel ? 120 : 220);
});

// ---------------------------------------------------------------- a clipping for the notebook
function startCrop() { if (crop.classList.contains("on")) return endCrop(); getSelection().removeAllRanges(); sel = null; pickMark(null); open2(""); crop.classList.add("on"); crop.hidden = false; $("rd-crop").classList.add("on"); tools(); }
function endCrop() { if (!R) return; R.box = null; crop.classList.remove("on"); crop.hidden = true; crop.firstChild.hidden = true; $("rd-crop").classList.remove("on"); tools(); }
function cropper() {
  const f = crop.firstChild; let d = null;
  crop.addEventListener("pointerdown", (e) => {
    if (e.button) return; const hit = [...R.cards].find(([, c]) => { const q = c.el.getBoundingClientRect(); return e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom; }); if (!hit) return;
    crop.setPointerCapture(e.pointerId); d = { id: e.pointerId, x: e.clientX, y: e.clientY, i: hit[0], q: hit[1].el.getBoundingClientRect() }; R.box = null;
  });
  crop.addEventListener("pointermove", (e) => {
    if (!d || e.pointerId !== d.id) return; const q = d.q, V = crop.getBoundingClientRect(), cl = (x, y) => [clamp(x, Math.max(q.left, V.left), Math.min(q.right, V.right)), clamp(y, Math.max(q.top, V.top), Math.min(q.bottom, V.bottom))];
    const [ax, ay] = cl(d.x, d.y), [bx, by] = cl(e.clientX, e.clientY), x = Math.min(ax, bx), y = Math.min(ay, by), w = Math.abs(ax - bx), h = Math.abs(ay - by);
    f.hidden = false; f.style.cssText = `left:${x - V.left}px;top:${y - V.top}px;width:${w}px;height:${h}px`; d.r = [(x - q.left) / q.width, (y - q.top) / q.height, w / q.width, h / q.height]; d.big = w > 16 && h > 16;
  });
  for (const n of ["pointerup", "pointercancel"]) crop.addEventListener(n, (e) => { if (!d || e.pointerId !== d.id) return; if (n === "pointerup" && d.big) R.box = { i: d.i, r: d.r }; else f.hidden = true; d = null; tools(); });
  crop.addEventListener("wheel", (e) => e.preventDefault(), { passive: false });
}
async function sendCrop() {
  const { i, r } = R.box, me = R; if (!api.ready()) return;
  foot.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  try {
    const p = await me.doc.getPage(i + 1), v = p.getViewport({ scale: 1 }), s = Math.min(8, 2400 / Math.max(v.width * r[2], v.height * r[3])), vp = p.getViewport({ scale: s }), c = make("canvas"); c.width = Math.round(vp.width * r[2]); c.height = Math.round(vp.height * r[3]);
    await p.render({ canvasContext: c.getContext("2d", { alpha: false }), viewport: vp, transform: [1, 0, 0, 1, -vp.width * r[0], -vp.height * r[1]], background: "#fff" }).promise;
    const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92)); c.width = 0; if (R === me) endCrop();
    await api.clip(new File([b], "recorte.jpg", { type: "image/jpeg" }), `${me.rec.name}, p. ${me.labels?.[i] || i + 1}`);
  } catch (e) { console.warn(e); if (R === me) endCrop(); api.say("Não consegui recortar esse trecho."); }
}

// ---------------------------------------------------------------- the side slip: contents, search, marks
export function open2(m) {
  if (!panel) return; if (m) api.say(""); if (panel.dataset.m === m) m = ""; panel.dataset.m = m; panel.hidden = !m; for (const [n, id] of [["toc", "rd-toc"], ["find", "rd-find"], ["marks", "rd-marks"]]) $(id)?.classList.toggle("on", n === m);
  if (m !== "find" && R?.hits) { R.hits = null; R.seek = 0; for (const [i, c] of R.cards) paintHits(i, c); }
  if (!m || !R?.ready) return; list.replaceChildren(); panel.querySelector("form").hidden = m !== "find"; panel.querySelector("h3").textContent = { toc: "Sumário", find: "Buscar", marks: "Grifos" }[m];
  if (m === "toc") toc(); else if (m === "marks") marksList(); else { const f = panel.querySelector("input"); f.focus(); f.select(); if (f.value.trim().length > 1) seek(f.value); }
}
const jump = (i, y) => { if (Math.abs(i - R.at) > 1) leave(); go(i, y); if (view.clientWidth < 640) { const h = R.hits; R.hits = null; open2(""); R.hits = h; } };     // the found words stay lit until the page is touched
async function toc() {
  const me = R, o = (me.toc ||= await me.doc.getOutline().catch(() => null)) || []; if (R !== me || panel.dataset.m !== "toc") return;
  const top = [make("h4", "", "Páginas marcadas"), ...tapeRows(), make("h4", "", "Capítulos")], y0 = list.scrollTop;
  if (!o.length) return void list.replaceChildren(...top, make("p", "", "Este PDF não traz sumário. Use a busca, ou toque no número da página para ir direto."));
  const rows = (items, d) => items.map((x) => {
    const box = make("div", "rtoc"), line = make("div", "rline"), kids = make("div"), t = btn(String(x.title || "").replace(/\s+/g, " ").trim() || "sem título", () => aimAt(x.dest)); line.style.paddingLeft = d * 14 + "px"; kids.hidden = true;
    const more = x.items?.length ? btn("+", () => { if (!kids.firstChild) kids.append(...rows(x.items, d + 1)); kids.hidden = !kids.hidden; more.textContent = kids.hidden ? "+" : "–"; more.setAttribute("aria-expanded", !kids.hidden); }, "rmore", "Mostrar o que há dentro") : make("span", "rmore"); line.append(more, t); box.append(line, kids);
    if (more.onclick && items.length === 1 && !d) more.onclick(); return box;
  });
  if (!me.kids) { me.kids = make("div"); me.kids.append(...rows(o, 0)); }
  list.replaceChildren(...top, me.kids); list.scrollTop = y0;
}
async function aimAt(dest) {
  const me = R; try {
    const d = typeof dest === "string" ? await me.doc.getDestination(dest) : dest; if (!d || R !== me) return; const i = typeof d[0] === "number" ? d[0] : await me.doc.getPageIndex(d[0]); let y = 0;
    if (d[1]?.name === "XYZ" && typeof d[3] === "number") { const v = (await me.doc.getPage(i + 1)).getViewport({ scale: 1 }); y = clamp(v.convertToViewportPoint(0, d[3])[1] / v.height - 0.01, 0, 0.97); }
    if (R === me) jump(i, y);
  } catch { api.say("Esse item do sumário não leva a uma página."); }
}
function marksList() {
  const ms = [...R.marks].sort((a, b) => a.p - b.p || a.r[0][1] - b.r[0][1]);
  if (!ms.length) return void list.replaceChildren(make("p", "", "Nada grifado ainda. Selecione um trecho do livro e toque numa cor."));
  list.replaceChildren(...ms.map((m) => { const b = btn("", () => jump(m.p, Math.max(0, m.r[0][1] - 0.08)), "rhit"); b.style.setProperty("--c", (INKS[m.c] || INKS[0])[0]); b.append(make("span", "", m.t.slice(0, 220)), make("small", "", "p. " + pageName(m.p))); return b; }));
}
// The words of a page, as one clean line. at, when given, tells where each letter came from.
const plain = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const flat1 = (s) => Array.from(s, (ch) => (ch.length === 1 && plain(ch).length === 1 ? plain(ch) : ch)).join("");
function weave(items, at) {
  let out = ""; const add = (ch, k, o) => { if (ch === " " && (!out || out.endsWith(" "))) return; out += ch; at?.push([k, o]); }; let k = -1;
  for (const it of items) {
    if (it.str === undefined) continue; k++;
    for (let o = 0; o < it.str.length; o++) for (const ch of it.str[o].normalize("NFKC").split("")) add(/\s/.test(ch) ? " " : ch, k, o);
    if (it.hasEOL) { if (/\p{L}-$/u.test(out)) { out = out.slice(0, -1); at?.pop(); } else add(" ", k, it.str.length); }
  }
  return out;
}
let typing = 0;
async function seek(q) {
  const me = R, want = flat1(q.normalize("NFKC").trim().replace(/\s+/g, " ")), run = (me.seek = (me.seek || 0) + 1); if (want.length < 2) { list.replaceChildren(); me.hits = null; return; }
  me.hits = want; for (const [i, c] of me.cards) paintHits(i, c);
  const head = make("p", "", "Procurando…"); list.replaceChildren(head); let n = 0, blank = 0;
  if (!me.texts.length) { const t = await get("text", me.id).catch(() => null); if (t?.length === me.n) me.texts = t; }
  const had = me.texts.length === me.n && me.texts.every((x) => typeof x === "string"); let t0 = performance.now();
  for (let i = 0; i < me.n; i++) {
    if (typeof me.texts[i] !== "string") { const p = await me.doc.getPage(i + 1); me.texts[i] = weave((await p.getTextContent()).items); if (!me.cards.has(i)) p.cleanup(); }
    if (R !== me || me.seek !== run) return;
    const T = me.texts[i], F = flat1(T); if (!T.trim()) blank++;
    for (let a = F.indexOf(want); a >= 0 && n < 400; a = F.indexOf(want, a + want.length)) {
      n++; const b = btn("", () => jump(i, 0), "rhit find"), s = make("span"), l = Math.max(0, T.lastIndexOf(" ", Math.max(0, a - 38)) + 1); b.dataset.i = i;
      s.append((l ? "…" : "") + T.slice(l, a), make("b", "", T.slice(a, a + want.length)), T.slice(a + want.length, a + want.length + 60) + "…"); b.append(s, make("small", "", "p. " + pageName(i))); b.onclick = () => toHit(i, a); list.append(b);
    }
    if (performance.now() - t0 > 60) { head.textContent = `Procurando… página ${i + 1} de ${me.n}, ${n} ${n === 1 ? "achado" : "achados"}`; await new Promise((r) => setTimeout(r)); t0 = performance.now(); if (R !== me || me.seek !== run) return; }
  }
  head.textContent = blank === me.n ? "Este PDF é só imagem, sem texto: não dá para buscar nem marcar palavras. O recorte funciona." : n ? `${n}${n >= 400 ? " primeiros" : ""} ${n === 1 ? "achado" : "achados"}` : "Nada encontrado.";
  if (!had && R === me) put("text", me.id, me.texts).catch(() => {});
}
async function toHit(i, a) {
  const me = R; me.now = [i, a]; jump(i, 0); for (let n = 0; n < 60 && R === me; n++) { const c = me.cards.get(i); if (c?.text?.isConnected) break; await new Promise((r) => setTimeout(r, 50)); }
  const c = me.cards.get(i); if (R !== me || !c?.text) return; if (!me.hits) return; paintHits(i, c); const e = c.hits.querySelector(".on"); if (e) { go(i, Math.max(0, parseFloat(e.style.top) / 100 - 0.2)); const x = e.getBoundingClientRect(), V = view.getBoundingClientRect(); if (x.left < V.left || x.right > V.right) view.scrollLeft += x.left - V.left - 40; }
}
async function paintHits(i, c) {
  c.hits.replaceChildren(); if (!R.hits || !c.tl || !c.text?.isConnected) return;
  const me = R, at = [], F = flat1(weave((await words(me, i, c.page)).items, at)), want = me.hits; if (R !== me || c.dead || me.hits !== want) return;
  const B = c.el.getBoundingClientRect(), divs = c.tl.textDivs, out = [];
  for (let a = F.indexOf(want); a >= 0; a = F.indexOf(want, a + want.length)) {
    const by = new Map(); for (const [k, o] of at.slice(a, a + want.length)) { const e = by.get(k); if (e) e[1] = Math.max(e[1], o + 1); else by.set(k, [o, o + 1]); }
    for (const [k, [o0, o1]] of by) {
      const n = divs[k]?.firstChild; if (!n || n.nodeType !== 3 || !n.isConnected) continue; const r = document.createRange(); r.setStart(n, Math.min(o0, n.length)); r.setEnd(n, Math.min(o1, n.length));
      for (const q of r.getClientRects()) { const e = make("i", me.now?.[0] === i && me.now[1] === a ? "on" : ""); e.style.cssText = `left:${((q.left - B.left) / B.width) * 100}%;top:${((q.top - B.top) / B.height) * 100}%;width:${(q.width / B.width) * 100}%;height:${(q.height / B.height) * 100}%`; out.push(e); }
    }
  }
  c.hits.replaceChildren(...out);
}

// ---------------------------------------------------------------- the tools above the book
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TOOLS = [
  ["back", "caderno", "Voltar ao caderno", '<path d="M10 5 4 12l6 7M4.5 12H20"/>', () => api.back()],
  ["toc", "sumário", "Sumário do livro", '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', () => open2("toc")],
  ["find", "buscar", "Buscar uma palavra no livro", '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>', () => open2("find")],
  ["tape", "marcar", "Marcar esta página com uma fita", '<path d="M7 3.5h10v17l-5-4-5 4z"/>', () => { if (R?.ready) tape(); }],
  ["marks", "grifos", "Tudo que você grifou neste livro", '<path d="m5 15 9.5-9.5 4 4L9 19H5z"/><path d="M4 21.5h16"/>', () => open2("marks")],
  ["crop", "recorte", "Recortar uma figura ou trecho para o caderno", '<path d="M7 2.5V17h14.5M2.5 7H17v14.5"/>', () => { if (R?.ready) startCrop(); }],
  ["split", "lado a lado", "Livro e caderno lado a lado", '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 5v14"/>', () => api.split()],
];
function label(k = R?.k || 1) {
  if (!R) return; const p = $("rdPage"); if (document.activeElement !== p) p.value = !R.ready ? "" : R.labels ? `p. ${pageName(R.at)} (${R.at + 1}/${R.n})` : `${R.at + 1} / ${R.n}`; p.size = Math.max(6, p.value.length);
  lightTape(); $("rdK").textContent = Math.round(k * 100) + "%"; $("rdK").hidden = Math.abs(k - 1) < 0.005; root.querySelector(".rname").textContent = R.rec.name;
}
export function lights() {
  const s = $("rd-split"), b = $("rd-back"); if (!s) return; s.hidden = !canSplit(); s.classList.toggle("on", split()); b.lastChild.textContent = split() ? "fechar" : api.has() ? "caderno" : "voltar"; b.title = split() ? "Fechar o livro" : "Voltar ao caderno"; b.setAttribute("aria-label", b.title);
}
export function rename(rec) { if (R?.id === rec.id) { R.rec = rec; label(); } }
export function slide(v) { if (R) R.slide = v; }           // the line between book and notebook is being dragged: the pages are only stretched
export function relay() { if (shown()) { lights(); lay(); update(); } }
export function initReader(a) {
  api = a;
  bar = make("div"); bar.id = "rdBar"; bar.append(...TOOLS.map(([id, t, l, d, fn]) => { const b = make("button"); b.type = "button"; b.id = "rd-" + id; b.title = l; b.setAttribute("aria-label", l); b.innerHTML = svg(d); b.append(make("span", "", t)); b.onclick = fn; return b; }));
  view = make("div"); view.id = "rdView"; view.tabIndex = -1; inner = make("div"); inner.id = "rdIn"; view.append(inner);
  chip = make("div"); chip.id = "rdChip"; const p = make("input"); p.id = "rdPage"; p.inputMode = "numeric"; p.autocomplete = "off"; p.setAttribute("aria-label", "Página. Digite um número para ir até ela"); const z = btn("100%", () => zoom(1), "", "Voltar ao tamanho normal"); z.id = "rdK"; z.hidden = true; const back = btn("", () => { const h = R.home; if (!h) return; R.home = null; go(h.i, h.y); homeWord(); }); back.id = "rdHome"; back.hidden = true; chip.append(back, p, z);
  p.onfocus = () => { p.value = ""; p.placeholder = "página"; }; p.onblur = () => label();
  p.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") p.blur(); if (e.key !== "Enter") return; const v = p.value.trim().toLowerCase(), i = R.labels ? R.labels.findIndex((x) => x.toLowerCase() === v) : -1, n = i >= 0 ? i : parseInt(v, 10) - 1; p.blur(); if (n >= 0 && n < R.n) { if (Math.abs(n - R.at) > 1) leave(); go(n); } else if (v) api.say(`Esse livro vai até a página ${R.n}.`); };
  panel = make("aside"); panel.id = "rdPanel"; panel.hidden = true; list = make("div"); list.id = "rdList"; const h = make("div", "rhead"), f = make("form"), q = make("input"); q.type = "search"; q.placeholder = "palavra ou expressão"; q.autocomplete = "off"; q.autocapitalize = "off"; q.spellcheck = false; q.setAttribute("aria-label", "Buscar no livro"); q.enterKeyHint = "search";
  h.append(make("h3"), btn("fechar", () => open2(""))); f.append(q); panel.append(h, f, list); f.onsubmit = (e) => { e.preventDefault(); clearTimeout(typing); q.blur(); seek(q.value); }; q.oninput = () => { clearTimeout(typing); typing = setTimeout(() => R && seek(q.value), 450); };
  foot = make("div"); foot.id = "rdFoot"; foot.hidden = true; for (const n of ["pointerdown", "mousedown"]) foot.addEventListener(n, (e) => e.preventDefault());
  crop = make("div"); crop.id = "rdCrop"; crop.hidden = true; crop.append(make("i")); crop.firstChild.hidden = true; note = make("div"); note.id = "rdNote"; note.hidden = true;
  const name = make("div", "rname"); root.append(bar, name, view, note, crop, chip, panel, foot); cropper();

  view.addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); }); }, { passive: true });
  const mid = (t) => { const V = view.getBoundingClientRect(); return [(t[0].clientX + t[1].clientX) / 2 - V.left, (t[0].clientY + t[1].clientY) / 2 - V.top, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)]; };
  let d0 = 0;
  view.addEventListener("touchstart", (e) => { if (e.touches.length === 2 && R?.ready && !R.pinch) { const [x, y, d] = mid(e.touches); d0 = d || 1; begin(x, y); } if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  view.addEventListener("touchmove", (e) => { if (!R?.pinch || e.touches.length < 2) { if (R?.pinch && e.cancelable) e.preventDefault(); return; } if (e.cancelable) e.preventDefault(); const [x, y, d] = mid(e.touches); live((R.pinch.k0 * d) / d0, x, y); }, { passive: false });
  for (const n of ["touchend", "touchcancel"]) view.addEventListener(n, (e) => { if (R?.pinch && e.touches.length < 2) commit(); });
  let wheel = 0; view.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey) || !R?.ready) return; e.preventDefault(); const V = view.getBoundingClientRect(), x = e.clientX - V.left, y = e.clientY - V.top; if (!R.pinch) { begin(x, y); R.pinch.w = R.k; }
    R.pinch.w = clamp(R.pinch.w * Math.exp(-clamp(e.deltaY, -60, 60) * 0.01), MIN, MAX); live(R.pinch.w, x, y); clearTimeout(wheel); wheel = setTimeout(commit, 160);
  }, { passive: false });
  view.addEventListener("click", (e) => {                    // a tap on a mark takes hold of it
    if (!R?.ready || !getSelection().isCollapsed) return; if (R.hits && panel.hidden) { R.hits = null; for (const [i, c] of R.cards) paintHits(i, c); }
    const el = e.target.closest?.(".rpg"); if (!el) return pickMark(null);
    const q = el.getBoundingClientRect(), x = (e.clientX - q.left) / q.width, y = (e.clientY - q.top) / q.height; pickMark(R.marks.filter((m) => m.p === +el.dataset.i).reverse().find((m) => m.r.some((r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] - 0.003 && y <= r[1] + r[3] + 0.003)) || null);
  });
  view.addEventListener("pointerdown", (e) => { e.target.closest?.(".textLayer")?.classList.add("selecting"); view.focus({ preventScroll: true }); }); addEventListener("pointerup", () => { for (const t of inner.querySelectorAll(".selecting")) t.classList.remove("selecting"); });
  // While the book has the screen, or the focus, the keys are its own and never reach the notebook.
  root.addEventListener("keydown", (e) => e.stopPropagation());
  addEventListener("keydown", (e) => {
    if (!shown() || ui.modal) return; const t = e.target, mine = root.contains(t); if (!mine && split()) return;
    const mod = e.metaKey || e.ctrlKey, H = view.clientHeight * 0.88, eat = () => e.preventDefault(); if (t.closest?.("input, textarea")) { if (e.key === "Escape") { e.stopImmediatePropagation(); t.blur(); open2(""); } return; }
    e.stopImmediatePropagation();
    if (mod) { const k = e.key.toLowerCase(); if (k === "f") { eat(); if (panel.dataset.m !== "find") open2("find"); } else if (k === "=" || k === "+") { eat(); zoom(R.k * 1.25); } else if (k === "-") { eat(); zoom(R.k / 1.25); } else if (k === "0") { eat(); zoom(1); } return; }
    if (t.closest?.("button") && (e.key === "Enter" || e.key === " ")) return;
    if (e.key === "Escape") { eat(); if (crop.classList.contains("on")) endCrop(); else if (panel.dataset.m) open2(""); else if (sel || R.sel) { getSelection().removeAllRanges(); pickMark(null); } }
    else if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) { eat(); if (e.key === "ArrowRight") go(R.at + 1); else view.scrollTop += H; }
    else if (e.key === "ArrowLeft" || e.key === "PageUp" || e.key === " ") { eat(); if (e.key === "ArrowLeft") go(R.at - 1); else view.scrollTop -= H; }
    else if (e.key === "ArrowDown") { eat(); view.scrollTop += 70; } else if (e.key === "ArrowUp") { eat(); view.scrollTop -= 70; } else if (e.key === "Home") { eat(); go(0); } else if (e.key === "End") { eat(); go(R.n - 1); }
  }, true);
}
