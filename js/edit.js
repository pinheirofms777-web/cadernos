// Writing on the open notebook: text, its look, pictures, undo, and what happens when a page is full.
import { $, make, tween, wait, clamp, lerp, easeInOutCubic, easeOutBack, ui, phone, coarse, topGap } from "./util.js";
import { book, draw, geometry, BAR } from "./book.js";
import { pages, slots, pageAt, idAt, large, inkAt, elAt, sync, show, filled, textOf, picEl, clean, markSpread, ribbon } from "./pages.js";
import { flipTo, whenIdle, turning, settled, onLand } from "./turn.js";
import { toggle, follow } from "./zoom.js";
import { saveNotebook, savePage, saveInk, dropPage, newId, keepPicture, srcOf } from "./store.js";

const flat = $("flat"), fmt = $("fmt"), bar = $("bar");
let api = null, range = null, lastAt = 0, sel = null;       // range: where the caret last was; lastAt: its page; sel: the picked picture
const docOf = (i) => elAt(i).querySelector(".doc");
const iOf = (e) => +e.closest(".page").dataset.i;
export const activeDoc = () => document.activeElement?.closest?.(".doc") || null;
export const LETTERS = [                                  // in the families they are offered in; the first of all is the usual one
  ["mão solta", ["Mansalva", "Caveat", "Kalam", "Shadows Into Light", "Nothing You Could Do", "Reenie Beanie", "Gochi Hand", "Indie Flower"]],
  ["cursiva", ["Dancing Script", "Homemade Apple", "La Belle Aurore", "Cedarville Cursive"]],
  ["mão limpa", ["Patrick Hand", "Architects Daughter", "Handlee", "Coming Soon"]],
  ["leitura", ["Inter", "Nunito", "Lora", "EB Garamond", "Courier Prime", "Special Elite"]],
  ["títulos", ["Permanent Marker", "Playfair Display"]],
];
export const FONTS = LETTERS.flatMap(([, f]) => f);
export const nick = (f) => ({ "Special Elite": "Máquina", "Inter": "Reta", "EB Garamond": "Garamond", "La Belle Aurore": "Aurore", "Permanent Marker": "Marker", "Patrick Hand": "Patrick" }[f] || f.split(" ")[0]);   // short, so it fits anywhere
// The list of letters, each written in itself. pick is told the one touched; on() says which is in use.
export function letters(pick, on) {
  const all = make("div", "letters");
  for (const [name, fs] of LETTERS) {
    const g = make("div", "lets"); g.setAttribute("role", "group"); g.setAttribute("aria-label", name); g.append(make("span", "", name));
    for (const f of fs) { const b = make("button", "let", nick(f)); b.type = "button"; b.dataset.font = f; b.title = f; b.setAttribute("aria-label", "Letra " + f); b.style.fontFamily = family(f); b.onclick = () => { pick(f); mark(); }; g.append(b); }
    all.append(g);
  }
  const mark = () => { for (const b of all.querySelectorAll(".let")) { const y = b.dataset.font === on(); b.classList.toggle("on", y); b.setAttribute("aria-pressed", y); } };
  all.mark = mark; mark();
  return all;
}
export const family = (f) => `"${FONTS.includes(f) ? f : "Mansalva"}", "Mansalva", "Noteworthy", "Bradley Hand", cursive`;

// ---------------------------------------------------------------- changing a page, with undo
let undo = [], redo = [], lastPush = { t: 0, kind: "" };
const state = () => ({ list: [...pages.nb.pages], map: new Map(pages.map), stuck: stuck(), era, at: caretAt() });
export function clearHistory() { undo = []; redo = []; lastPush = { t: 0, kind: "" }; range = null; pick(null); buttons(); }
function remember(kind) {
  const now = performance.now();
  if (kind.startsWith("type") && lastPush.kind === kind && now - lastPush.t < 1500) { lastPush.t = now; return; }
  undo.push(state()); if (undo.length > 200) undo.shift();
  redo = []; lastPush = { t: now, kind };
  buttons();
}
// What goes with the list of pages: the ribbon (mark) and the sticky tabs, each by the place of its page.
function setList(list, more = {}) { pages.nb = { ...pages.nb, pages: list, ...more }; saveNotebook(pages.nb); api.changed(pages.nb); }
const stuck = () => ({ mark: pages.nb.mark ?? null, tabs: pages.nb.tabs || [] });
let era = 0, eras = 0;                                     // which arrangement of pages this is, for undo
function shifted(from, by) {                                // pages came or went before them: ribbon and tabs stay with their own
  era = ++eras;
  const { mark, tabs } = stuck(), to = (p) => (p >= from ? p + by : p);
  return { mark: Number.isInteger(mark) ? to(mark) : null, tabs: tabs.map((t) => ({ ...t, p: to(t.p) })) };
}
export function putInk(i, k) {                              // the strokes of a page, as they now are; the page itself is made on the first
  const p = pageFor(i), had = filled(p);
  pages.ink.set(p.id, { k, u: Date.now() }); saveInk(p.id, p.nb, k); dispatchEvent(new Event("cad-put"));
  if (!had && k.length) put(i, { at: new Date().toISOString() });
}
export function setTabs(tabs) { setList(pages.nb.pages, { tabs }); buttons(); }
export function setMark(i) {
  const m = i ?? null;
  if ((pages.nb.mark ?? null) !== m) setList(pages.nb.pages, { mark: m });
  ribbon(); buttons();
}
const newPage = () => newId() + (large("") ? "-g" : "");
function pageFor(i) {                                       // a real page at this place, made on its first mark
  if (pageAt(i)) return pageAt(i);
  const list = [...pages.nb.pages];
  while (list.length <= i) list.push("");
  const p = { id: list[i] || newPage(), nb: pages.nb.id, html: "", pics: [], at: new Date().toISOString(), cont: false };
  list[i] = p.id;
  pages.map.set(p.id, p);
  setList(list);
  return p;
}
function put(i, patch, own = null) {                        // own: the element that already shows this change
  const was = pageFor(i), p = { ...was, ...patch };
  if (!filled(was) && filled(p)) p.at = new Date().toISOString();
  pages.map.set(p.id, p);
  if (own) own._p = p;
  savePage(p); dispatchEvent(new Event("cad-put"));
  return p;
}
function travel(from, to) {
  if (!from.length || turning()) return;
  const here = state(), then = from.pop();
  to.push(here);
  lastPush = { t: 0, kind: "" };
  pages.map = new Map(then.map);
  if (then.era !== era) { era = then.era; setList(then.list, then.stuck); api.stuck(); }        // pages had come or gone between others: ribbon and tabs go back too
  else if (then.list.join() !== here.list.join()) setList(then.list);
  for (const [id, p] of then.map) if (here.map.get(id) !== p) { const again = { ...p }; pages.map.set(id, again); savePage(again); }
  for (const id of here.map.keys()) if (!then.map.has(id)) dropPage(id);
  pick(null);
  sync();
  const at = then.at;
  if (at) goCaret(at.i, at.off); 
  buttons();
}

// ---------------------------------------------------------------- the caret
function caretAt() {
  const d = activeDoc(), s = getSelection();
  if (!d || !s.rangeCount || !d.contains(s.anchorNode)) return null;
  const r = document.createRange(); r.selectNodeContents(d); r.setEnd(s.focusNode, s.focusOffset);
  return { i: iOf(d), off: r.toString().length };
}
function placeCaret(doc, off) {
  const w = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT), r = document.createRange();
  let n, left = off;
  r.selectNodeContents(doc); r.collapse(off === 0);
  while (off !== "end" && (n = w.nextNode())) { if (left <= n.length) { r.setStart(n, left); r.collapse(true); break; } left -= n.length; }
  if (off === "end") { let last = doc; while (last.lastChild && last.lastChild.nodeName !== "BR") last = last.lastChild; r.selectNodeContents(last); r.collapse(false); }
  doc.focus({ preventScroll: true });
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
export async function goCaret(i, off = "end") {             // to a page, turning to it if it is not in view
  if (ui.read) return;
  const spread = i >> 1;
  if (spread !== pages.spread) {
    if (coarse()) { show(spread); api.pan(i % 2); }         // the keyboard closes if the focus is let go of, so no turn here
    else {
      const landed = flipTo(spread);
      if (turning()) { placeCaret(docOf(i), off); return; }   // writing goes on while the page comes over: no key is lost
      await landed;
    }
  } else if (phone()) api.pan(i % 2);
  if (book.state === "open") placeCaret(docOf(i), off);
}
onLand(() => { const at = caretAt(); return at && (() => placeCaret(docOf(at.i), at.off)); });
document.addEventListener("selectionchange", () => {
  const d = activeDoc(), s = getSelection();
  if (!d || !s.rangeCount || !d.contains(s.anchorNode)) return;
  range = s.getRangeAt(0).cloneRange(); lastAt = iOf(d);
  lit(); keepClear();
});
function needCaret() {                                      // the tools act where the caret was, or at the end of the page in view
  if (activeDoc()) return activeDoc();
  if (range && range.startContainer.isConnected) {
    const d = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest(".doc");
    if (d && !d.closest("#pre")) { d.focus({ preventScroll: true }); const s = getSelection(); s.removeAllRanges(); s.addRange(range); return d; }
  }
  const i = pageInView(); placeCaret(docOf(i), "end");
  return docOf(i);
}
export const lookAt = (i) => { lastAt = i; };                // the page last worked on, when it was not typed on
export function pageInView() {
  if (phone()) return pages.spread * 2 + (book.pan >= 0.5 ? 1 : 0);
  if (book.zoom.k > 1.2 && !activeDoc()) return pages.spread * 2 + (book.zoom.cx > 0.5 ? 1 : 0);      // brought close: the one in the middle of the screen
  if (lastAt >> 1 === pages.spread) return lastAt;
  return pages.spread * 2 + (filled(pageAt(pages.spread * 2)) && !filled(pageAt(pages.spread * 2 + 1)) ? 1 : 0);
}

// ---------------------------------------------------------------- typing
let composing = false;
flat.addEventListener("compositionstart", () => { composing = true; });
flat.addEventListener("compositionend", (e) => { composing = false; const d = e.target.closest?.(".doc"); if (d) typed(d, "type"); });
flat.addEventListener("focusin", (e) => { const d = e.target.closest?.(".doc"); if (d) { pick(null); if (!pages.ready) d.blur(); } });
flat.addEventListener("beforeinput", (e) => {
  const d = e.target.closest?.(".doc");
  if (!d) return;
  if (e.inputType === "historyUndo") { e.preventDefault(); return travel(undo, redo); }
  if (e.inputType === "historyRedo") { e.preventDefault(); return travel(redo, undo); }
  if (e.inputType === "deleteContentBackward") {            // from the top of a page, back to the end of the one before
    const at = caretAt();
    if (at && at.off === 0 && getSelection().isCollapsed && at.i > 0 && startsHere(d)) { e.preventDefault(); goCaret(at.i - 1); return; }
  }
  remember("type" + iOf(d));
});
const startsHere = (d) => { const r = getSelection().getRangeAt(0), a = document.createRange(); a.selectNodeContents(d); a.setEnd(r.startContainer, r.startOffset); return !a.cloneContents().querySelector?.("div, br, li"); };
flat.addEventListener("input", (e) => {
  const d = e.target.closest?.(".doc");
  if (!d) return;
  if (e.inputType === "insertParagraph") checkNext(d);
  typed(d);
});
function typed(d) {
  const i = iOf(d), el = d.closest(".page"), html = d.innerHTML;
  put(i, { html }, el);
  d.classList.remove("fresh");
  if (!composing) fit(i);
  else d.scrollTop = 0;
  sync({ keep: el });
  keepClear();
}
function checkNext(d) {                                     // a line after a tick-box line gets its own box
  const s = getSelection();
  let b = s.anchorNode; while (b && b.parentNode !== d) b = b.parentNode;
  const prev = b?.previousSibling, t = prev?.textContent || "";
  if (!/^[☐☑]/.test(t)) return;
  if (t.replace(/[☐☑\s]/g, "")) document.execCommand("insertText", false, "☐ ");
  else prev.textContent = "";
}

// ---------------------------------------------------------------- a full page runs on to the next
const lines = (r) => [...r.getClientRects()].filter((q) => q.height > 0);
function overflow(d) {                                      // takes what does not fit off the end of the page
  d.scrollTop = 0;
  const limit = d.getBoundingClientRect().bottom + 1.5, out = document.createDocumentFragment();
  if (d.scrollHeight <= d.clientHeight + 2) return null;
  while (d.lastChild) {
    const last = d.lastChild, r = document.createRange();
    r.selectNode(last);
    const box = lines(r);
    if (!box.length) { if (d.scrollHeight <= d.clientHeight + 2) break; out.prepend(last); continue; }
    const top = Math.min(...box.map((q) => q.top)), bottom = Math.max(...box.map((q) => q.bottom));
    if (bottom <= limit) break;
    if (top + (box[0].height || 0) * 0.6 >= limit || (d.childNodes.length > 1 && box[0].bottom > limit && last.nodeType === 1 && box.length === 1)) { out.prepend(last); continue; }
    const w = document.createTreeWalker(last, NodeFilter.SHOW_TEXT), at = [];
    if (last.nodeType === 3) at.push([last, 0]);
    let n, len = last.nodeType === 3 ? last.length : 0;
    if (last.nodeType === 1) while ((n = w.nextNode())) { at.push([n, len]); len += n.length; }
    const over = (k) => {                                   // is the k-th character below the edge?
      let j = at.length - 1; while (at[j][1] > k) j--;
      const c = document.createRange(); c.setStart(at[j][0], k - at[j][1]); c.setEnd(at[j][0], k - at[j][1] + 1);
      const q = lines(c); return q.length ? q[q.length - 1].bottom > limit : null;
    };
    let lo = 0, hi = len;                                   // first character that is over
    while (lo < hi) { const m = (lo + hi) >> 1; let k = m, o = over(k); while (o === null && k + 1 < hi) o = over(++k); if (o) hi = m; else lo = k + 1; }
    if (lo >= len) break;
    if (lo === 0) { out.prepend(last); if (d.childNodes.length) continue; break; }
    let j = at.length - 1; while (at[j][1] > lo) j--;
    r.setStart(at[j][0], lo - at[j][1]); r.setEndAfter(last);
    out.prepend(r.extractContents());
    break;
  }
  d.scrollTop = 0;
  return out.childNodes.length ? out : null;
}
function fit(i, depth = 0) {
  if (depth > 80) return;
  const el = elAt(i), d = el.querySelector(".doc"), s = getSelection(), focused = activeDoc() === d;
  if (d.scrollHeight <= d.clientHeight + 2) { d.scrollTop = 0; return; }
  let mark = null;
  if (focused && s.rangeCount) { mark = make("i"); mark.dataset.c = "1"; const r = s.getRangeAt(0).cloneRange(); r.collapse(false); r.insertNode(mark); }
  const rest = overflow(d);
  const moved = rest?.querySelector("[data-c]");
  let off = 0;
  if (moved) { const r = document.createRange(); r.setStart(rest, 0); r.setEndBefore(moved); off = r.toString().length; moved.remove(); }
  else if (mark) { const r = document.createRange(); r.setStartBefore(mark); r.collapse(true); mark.remove(); s.removeAllRanges(); s.addRange(r); }
  if (!rest) return;
  if (!rest.textContent && !rest.querySelector?.("br, div, p, li")) { if (moved) placeCaret(d, "end"); return; }   // nothing but an empty shell
  put(i, { html: d.innerHTML }, el);
  const holder = make("div"); holder.append(rest);
  const next = pageAt(i + 1), id = idAt(i);
  if (filled(next) && next.cont !== id) {                   // the next page is about something else: a new one goes in between
    const list = [...pages.nb.pages], p = { id: newPage(), nb: pages.nb.id, html: "", pics: [], at: new Date().toISOString(), cont: id };
    list.splice(i + 1, 0, p.id);
    pages.map.set(p.id, p); setList(list, shifted(i + 1, 1)); api.stuck();
  }
  const was = pageFor(i + 1);
  put(i + 1, { html: holder.innerHTML + (textOf(was.html) || was.cont === id ? was.html : ""), cont: id });
  sync({ keep: el });
  fit(i + 1, depth + 1);
  if (moved) goCaret(i + 1, off);
}

// ---------------------------------------------------------------- pasting, dropping, tick boxes
flat.addEventListener("paste", (e) => {
  const d = e.target.closest?.(".doc");
  if (!d) return;
  e.preventDefault(); e.stopPropagation();
  const files = images(e.clipboardData);
  if (files.length) return addPictures(files, iOf(d));
  const text = e.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n");
  if (!text) return;
  remember("paste");
  // as elements, not through insertText: one paste is one change, however long
  const s = getSelection(), r = s.getRangeAt(0), parts = text.split("\n");
  if (parts.length === 1) { document.execCommand("insertText", false, text); return; }
  r.deleteContents();
  const f = document.createDocumentFragment();
  parts.forEach((t, k) => { if (k) f.append(make("br")); if (t) f.append(t); });
  if (!parts[parts.length - 1]) f.append(make("br"));
  const end = f.lastChild; r.insertNode(f); r.setStartAfter(end); r.collapse(true); s.removeAllRanges(); s.addRange(r);
  typed(d);
});
const images = (data) => [...(data?.files || [])].filter((f) => f.type.startsWith("image/"));
addEventListener("paste", (e) => {
  if (book.state !== "open" || ui.modal || ui.read || e.target.closest?.("input, textarea, .doc")) return;
  const files = images(e.clipboardData); if (files.length) { e.preventDefault(); addPictures(files, pageInView()); }
});
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  const files = images(e.dataTransfer);
  if (!files.length) { if (!e.target.closest?.(".doc")) e.preventDefault(); return; }
  e.preventDefault();
  if (book.state !== "open" || ui.modal || ui.read) return;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest(".page");
  addPictures(files, el ? iOf(el) : pageInView());
});
flat.addEventListener("click", (e) => {                     // a tap on a box ticks it
  const d = e.target.closest?.(".doc");
  if (!d || !pages.ready || ui.read) return;
  const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) for (const m of n.data.matchAll(/[☐☑]/g)) {
    const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + 1);
    const q = r.getBoundingClientRect();
    if (e.clientX < q.left - 6 || e.clientX > q.right + 6 || e.clientY < q.top - 2 || e.clientY > q.bottom + 2) continue;
    remember("tick");
    const s = getSelection(), keep = s.rangeCount ? [s.anchorNode, s.anchorOffset] : null;
    n.replaceData(m.index, 1, m[0] === "☐" ? "☑" : "☐");
    if (keep && keep[0].isConnected) s.collapse(keep[0], keep[1]);
    return typed(d);
  }
});
addEventListener("keydown", (e) => {
  if (book.state !== "open" || ui.modal || ui.read) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && k === "z") { e.preventDefault(); e.shiftKey ? travel(redo, undo) : travel(undo, redo); }
  else if (mod && k === "y") { e.preventDefault(); travel(redo, undo); }
  else if (sel && (k === "backspace" || k === "delete") && !activeDoc()) { e.preventDefault(); tear(sel); }
});

// ---------------------------------------------------------------- how the writing looks
const INK = [["#1d2440", "tinta azul-escura"], ["#111111", "preto"], ["#9c2f28", "vermelho"], ["#2456a6", "azul"], ["#2f6b45", "verde"]];
const HL = [["#f6dc7a", "marca amarela"], ["#bfe0b0", "marca verde"], ["#f5bdb5", "marca rosa"], ["#b9d6ee", "marca azul"], ["transparent", "sem marca"]];
function exec(cmd, value = null, css = false) {
  if (!pages.ready || turning()) return;
  const d = needCaret();
  remember("look");
  document.execCommand("styleWithCSS", false, css);
  document.execCommand(cmd, false, value);
  document.execCommand("styleWithCSS", false, false);
  typed(d); lit();
}
function group(label, kids) { const g = make("div", "grp"); g.setAttribute("role", "group"); g.setAttribute("aria-label", label); g.append(make("span", "", label), ...kids); return g; }
function tool(text, title, fn, cls = "") {
  const b = make("button", cls, text); b.type = "button"; b.title = title; b.setAttribute("aria-label", title);
  b.addEventListener("click", fn); return b;
}
function buildFormat() {
  const size = [["1", "P", "pequena"], ["3", "M", "média"], ["5", "G", "grande"], ["7", "Título", "título"]].map(([v, t, n]) => {
    const b = tool(t, "Letra " + n, () => exec("fontSize", v)); b.dataset.size = v; return b; });
  const style = [["bold", "N", "Negrito", "font-weight:700"], ["italic", "I", "Itálico", "font-style:italic"], ["underline", "S", "Sublinhado", "text-decoration:underline"], ["strikeThrough", "T", "Tachado", "text-decoration:line-through"]].map(([c, t, n, css]) => {
    const b = tool(t, n, () => exec(c)); b.style.cssText = css; b.dataset.cmd = c; return b; });
  const now = tool("", "Trocar a letra", () => openFaces(faces.hidden), "face"); now.id = "face"; now.setAttribute("aria-expanded", "false");
  const list1 = letters((f) => { exec("fontName", f); if (!sideBar()) openFaces(false); }, () => faceNow);
  const back = tool("voltar", "Fechar a lista de letras", () => openFaces(false), "back");
  faces.replaceChildren(back, list1);
  const ink = INK.map(([c, n]) => { const b = tool("", "Tinta: " + n, () => exec("foreColor", c), "dot"); b.style.setProperty("--c", c); return b; });
  const hl = HL.map(([c, n]) => { const b = tool("", n[0].toUpperCase() + n.slice(1), () => exec("hiliteColor", c, true), "dot hl" + (c === "transparent" ? " none" : "")); b.style.setProperty("--c", c); return b; });
  const list = [tool("☐ tarefa", "Caixa de tarefa", () => { const d = needCaret(); remember("look"); document.execCommand("insertText", false, "☐ "); typed(d); }),
    tool("• lista", "Lista", () => exec("insertUnorderedList")), tool("centro", "Centralizar", () => exec("justifyCenter", null, true)), tool("esquerda", "Alinhar à esquerda", () => exec("justifyLeft", null, true))];
  fmt.replaceChildren(group("tamanho", size), group("estilo", style), group("letra", [now]), group("tinta", ink), group("marca-texto", hl), group("linha", list));
  for (const box of [fmt, bar, faces]) for (const ev of ["mousedown", "touchend"]) box.addEventListener(ev, (e) => { if (ev === "mousedown") e.preventDefault(); }, { passive: ev !== "mousedown" });   // the caret stays where it is
}
let faceNow = "Mansalva";
const faces = $("faces"), sideBar = () => document.body.classList.contains("bar-side");
function openFaces(v) {                                     // the list of letters: under the strip, or in the place of the slip beside the book
  if (faces.hidden === !v) return;
  faces.hidden = !v; $("face").setAttribute("aria-expanded", v); $("face").classList.toggle("on", v);
  if (v) { lit(); fitFaces(); faces.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }
}
function fitFaces() { const v = visualViewport; faces.style.setProperty("--floor", Math.round(v ? v.offsetTop + v.height : innerHeight) + "px"); }   // never under the keyboard
visualViewport?.addEventListener("resize", () => { if (!faces.hidden) fitFaces(); });
addEventListener("pointerdown", (e) => { if (!faces.hidden && !e.target.closest?.("#faces, #face")) openFaces(false); }, true);
addEventListener("keydown", (e) => { if (e.key === "Escape" && !faces.hidden) { e.stopImmediatePropagation(); e.preventDefault(); openFaces(false); } }, true);
function lit() {
  if (fmt.hidden) return;
  for (const b of fmt.querySelectorAll("[data-cmd]")) b.classList.toggle("on", document.queryCommandState(b.dataset.cmd));
  const n = getSelection().focusNode, e = n && (n.nodeType === 1 ? n : n.parentElement);
  const size = e?.closest?.(".doc font[size]")?.getAttribute("size") || "3", face = e?.closest?.(".doc font[face]")?.getAttribute("face") || pages.nb?.font || "Mansalva";
  for (const b of fmt.querySelectorAll("[data-size]")) b.classList.toggle("on", b.dataset.size === size);
  const said = (document.queryCommandValue("fontName") || "").split(",")[0].replace(/["']/g, "").trim();      // also the one just picked, before the first word in it
  faceNow = [said, face.replace(/"/g, "")].find((f) => FONTS.includes(f)) || "Mansalva";
  const b = $("face"); if (b.dataset.font !== faceNow) { b.dataset.font = faceNow; b.textContent = nick(faceNow); b.style.fontFamily = family(faceNow); b.setAttribute("aria-label", "Letra " + faceNow + ". Trocar"); }
  faces.querySelector(".letters").mark();
}

// ---------------------------------------------------------------- the tools beside the book
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TOOLS = [
  ["desk", "mesa", "Fechar e voltar à mesa", '<rect x="3.5" y="4" width="7" height="9" rx="1"/><rect x="13.5" y="4" width="7" height="9" rx="1"/><path d="M3 17.5h18M6 17.5V21M18 17.5V21"/>', () => api.close()],
  ["col", "páginas", "Mostrar as páginas e os post-its", '<rect x="3.5" y="4" width="6.5" height="7" rx="1"/><rect x="3.5" y="13.5" width="6.5" height="7" rx="1"/><path d="M13.5 6h7M13.5 9h4M13.5 15.5h7M13.5 18.5h4"/>', () => api.col()],
  ["text", "letra", "Fontes, tamanhos e cores", '<path d="M3 18 8 6l5 12M4.8 14h6.4"/><path d="M20.5 18v-6.2M20.5 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/>', () => toggleFormat()],
  ["ink", "à mão", "Escrever à mão nesta página", '<path d="M4 20l1-4L16.5 4.5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L8 19z"/><path d="M12 20h8"/>', () => { if (pages.ready && !turning()) { activeDoc()?.blur(); pick(null); api.ink(pageInView()); } }],
  ["pic", "imagem", "Colar uma imagem", '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 3.5 3 3-2.5 4.5 4"/>', () => choose()],
  ["zoom", "zoom", "Aproximar a página (pinça com dois dedos, ou Command e +)", '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M10.5 7.8v5.4M7.8 10.5h5.4"/>', () => { if (pages.ready) toggle(); }],
  ["undo", "desfazer", "Desfazer", '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 0 1 0 11H9"/>', () => travel(undo, redo)],
  ["redo", "refazer", "Refazer", '<path d="m16 5 4 4-4 4"/><path d="M20 9H10a5.5 5.5 0 0 0 0 11h5"/>', () => travel(redo, undo)],
  ["mark", "marcar", "Marcar esta página com a fita", '<path d="M8 3.5h8v16l-4-3.6-4 3.6z"/>', () => { activeDoc()?.blur(); pick(null); api.ribbon(); }],
  ["tabs", "post-its", "Post-its: colar e ver todos", '<path d="M4 4h11v16H4z"/><path d="M15 6.5h5.5v4H15zM15 13.5h4v4h-4z"/>', () => { pick(null); api.tabs(); }],
  ["read", "ler", "Só ler, sem mudar nada", '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>', () => api.read()],
  ["shelf", "livros", "Livros em PDF", '<path d="M4.5 4h4v16h-4zM8.5 6h4v14h-4zM13.6 6.6l3.9-1 3.6 13.9-3.9 1z"/>', () => api.books()],
  ["book", "caderno", "Nome, capa, folha e páginas", '<rect x="5" y="3.5" width="14" height="17" rx="1.8"/><path d="M15.2 3.5v17M8 8h4"/>', () => api.settings()],
];
export function buttons() {
  const k = $("tool-mark"), here = markSpread() === pages.spread;
  if (k) { k.classList.toggle("on", here); k.lastChild.textContent = here ? "marcada" : "marcar"; k.title = here ? "Tirar a fita desta página" : "Marcar esta página com a fita"; k.setAttribute("aria-label", k.title); }
  const u = $("tool-undo"), r = $("tool-redo"); if (u) { u.disabled = !undo.length; r.disabled = !redo.length; } }
export function toggleFormat(v = fmt.hidden) { if (!v) openFaces(false); fmt.hidden = !v; $("tool-text").classList.toggle("on", v); lit(); keepClear();
  if (v) api.lettering();
  makeRoom(v);
}
export function makeRoom(v) {                               // the book moves over for a slip of paper beside it
  const from = book.slip, to = v ? 1 : 0, id = ++slipRun;
  if (from !== to && book.state === "open") tween(260, (k) => { if (id === slipRun) { book.slip = lerp(from, to, easeInOutCubic(k)); draw(); } }); else book.slip = to;
}
let slipRun = 0;

// ---------------------------------------------------------------- keeping the line being written in sight
// A phone's keyboard covers the lower half. The page keeps the size it had, and slides up so the caret stays above it.
let shiftRun = 0, shiftTo = 0;
function slide(v) {
  if (Math.abs(v - shiftTo) < 1) return;
  shiftTo = v; const from = book.shift, id = ++shiftRun;
  tween(220, (k) => { if (id === shiftRun) { book.shift = lerp(from, v, easeInOutCubic(k)); draw(); } });
}
function keepClear() {
  if (book.state !== "open" || turning()) return;
  const top = !document.body.classList.contains("bar-side"), strip = top && !fmt.hidden ? 46 : 0, d = activeDoc();
  if (!d || (!coarse() && book.zoom.k <= 1)) return slide(strip);
  const s = getSelection();
  if (!s.rangeCount) return;
  let q = [...s.getRangeAt(0).getClientRects()].pop();
  if (!q) { const n = s.focusNode, e = n.nodeType === 1 ? n.childNodes[s.focusOffset] || n : n.parentElement; q = (e.getBoundingClientRect ? e : n.parentElement).getBoundingClientRect(); if (e === d) q = { top: q.top, bottom: q.top + 24 }; }
  if (book.zoom.k > 1) follow(q, !coarse());
  if (!coarse()) return slide(strip);
  const full = book.frozen || innerHeight, seen = Math.min(innerHeight, visualViewport?.height || innerHeight);
  const floor = seen < full * 0.86 ? seen : full * 0.52, roof = topGap() + (ui.tabs || 0) + (top ? BAR : 8) + strip + 6;
  const y0 = q.top - book.shift, y1 = q.bottom - book.shift, now = shiftTo;
  if (y0 + now >= roof && y1 + now <= floor - 14) return;
  slide(y1 + strip <= floor - 14 && y0 + strip >= roof ? strip : roof + (floor - roof) * 0.45 - y1);
}
let thaw = 0;
flat.addEventListener("focusin", (e) => { if (!e.target.closest?.(".doc")) return; clearTimeout(thaw); if (coarse()) book.frozen ||= innerHeight; document.body.classList.add("writing"); });
flat.addEventListener("focusout", () => { clearTimeout(thaw); thaw = setTimeout(() => { if (activeDoc()) return; document.body.classList.remove("writing"); rest(); }, 160); });
export function rest() { book.frozen = 0; if (book.state === "open") { draw(); keepClear(); } else { shiftRun++; shiftTo = 0; book.shift = 0; } }
export const refit = () => { if (activeDoc()) keepClear(); };
visualViewport?.addEventListener("resize", refit);

// ---------------------------------------------------------------- pictures
const input = $("pics");
let forPage = 0;
function choose() { if (!pages.ready) return; forPage = pageInView(); input.value = ""; input.click(); }
input.addEventListener("change", () => { const f = [...input.files].filter((x) => x.type.startsWith("image/")); if (f.length) addPictures(f, forPage); });
// From the book being read: a clipping, or some of its words, put where there is room from page i on. Nobody is looking at the
// notebook just then, so it never lies over what is already there. Gives back the page it went to.
const bookPage = (j) => { if (j >> 1 !== pages.spread) show(j >> 1); if (phone()) api.pan(j % 2, 1); lookAt(j); };
const nextFree = (i) => { let j = i + 1; while (filled(pageAt(j))) j++; return j; };
const foot = (i) => {                                       // how far down page i is taken, as a part of its height
  const d = docOf(i), pr = d.closest(".page").getBoundingClientRect(), r = document.createRange(), m = geometry().right; r.selectNodeContents(d);
  const t = textOf(d.innerHTML) ? (Math.max(...lines(r).map((q) => q.bottom)) - pr.top) / pr.height : (d.getBoundingClientRect().top - pr.top) / pr.height;
  return Math.max(t, ...(pageAt(i)?.pics || []).map((p) => p.y + p.w / p.k / (m.h / m.w) + (p.cap ? 0.05 : 0.01)));
};
export async function clip(file, cap, i) {
  if (!pages.ready || book.state !== "open") return -1;
  const nb = pages.nb.id, got = await keepPicture(file); if (pages.nb?.id !== nb || book.state !== "open") return -1;
  await settled(); activeDoc()?.blur(); bookPage(i);
  const m = geometry().right, ratio = m.h / m.w, tall = (w) => w / got.k / ratio; let w = 0.8; if (tall(w) > 0.6) w = 0.6 * got.k * ratio;
  let y = foot(i) + 0.03; if (y + tall(w) > 0.9) { i = nextFree(i); bookPage(i); y = foot(i) + 0.03; }
  const p = { id: newId(), src: got.src, k: +got.k.toFixed(4), x: +((1 - w) / 2).toFixed(4), y: +y.toFixed(4), w: +w.toFixed(4), r: 0, cap: cap.slice(0, 200), tape: 0 };
  remember("pic"); put(i, { pics: [...(pageAt(i)?.pics || []), p] }); sync(); return i;
}
export function quote(text, src, i) {
  if (!pages.ready || turning() || book.state !== "open") return -1;
  bookPage(i); if (foot(i) > 0.86 || (pageAt(i)?.pics || []).some((p) => p.y > 0.12)) { i = nextFree(i); bookPage(i); }
  const d = docOf(i), a = make("div", "", `“${text}”`), b = make("div"), f = make("font", "", src); f.size = 1; b.append(f);
  remember("look"); if (textOf(d.innerHTML)) d.append(make("div")), d.lastChild.append(make("br")); d.append(a, b); d.append(make("div")); d.lastChild.append(make("br")); typed(d); return i;
}
async function addPictures(files, i) {
  if (!pages.ready) return;
  const nb = pages.nb.id;
  for (const f of files) {
    api.say(files.length > 1 ? "colando as imagens…" : "colando a imagem…", 0);
    let got;
    try { got = await keepPicture(f); } catch (err) { api.say("Não deu para guardar essa imagem: " + (err.message || err), 7000); return; }
    if (pages.nb?.id !== nb || book.state !== "open") return;
    await settled();
    api.say("");
    const m = geometry().right, ratio = m.h / m.w, d = docOf(i), dr = d.getBoundingClientRect(), pr = d.closest(".page").getBoundingClientRect();
    const cover = document.createRange(); cover.selectNodeContents(d);
    const ends = textOf(d.innerHTML) ? Math.max(dr.top, ...lines(cover).map((q) => q.bottom)) : dr.top;
    const count = pageAt(i)?.pics?.length || 0;
    let w = Math.min(0.62, 0.42 * ratio * got.k);
    const h = w / got.k / ratio, free = (ends - pr.top) / pr.height + 0.045;
    const y = free + h < 0.95 ? free : clamp(0.9 - h, 0.06, 0.9), x = clamp((1 - w) / 2 + [0, 0.07, -0.07][count % 3], 0.02, 0.98 - w);
    const p = { id: newId(), src: got.src, k: +got.k.toFixed(4), x: +x.toFixed(4), y: +y.toFixed(4), w: +w.toFixed(4), r: [-1.2, 1, 1.4, -0.9][count % 4], cap: "", tape: count % 4 };
    remember("pic");
    put(i, { pics: [...(pageAt(i)?.pics || []), p] });
    if (i >> 1 !== pages.spread) await flipTo(i >> 1);
    sync();
    if (phone()) api.pan(i % 2);
    await land(i, p.id);
  }
}
const picNode = (i, id) => [...elAt(i).querySelectorAll(".pic")].find((e) => e.dataset.id === id);
async function land(i, id) {                                // the new print falls onto the page, the book gives, the tape slaps on
  const node = picNode(i, id);
  if (!node) return;
  const img = node.querySelector("img");
  node.classList.add("pending");
  await Promise.race([img.decode().catch(() => {}), wait(2500)]);
  const r = node.getBoundingClientRect(), w = node.offsetWidth, h = node.offsetHeight, H = geometry().H, tilt = parseFloat(node.style.rotate) || 0, fx = $("fx");
  fx.style.setProperty("--u", flat.style.getPropertyValue("--u"));
  const fly = node.cloneNode(true), tape = fly.querySelector(".tape");
  fly.classList.remove("pending");
  Object.assign(fly.style, { left: r.left + r.width / 2 - w / 2 + "px", top: r.top + r.height / 2 - h / 2 + "px", width: w + "px", rotate: "0deg", opacity: 0 });
  tape.style.opacity = 0; fx.append(fly);
  await tween(520, (k) => { const e = easeOutBack(k), away = 1 - e; fly.style.opacity = clamp(k / 0.12); fly.style.transform = `translateY(${-0.62 * H * away}px) rotate(${tilt + 16 * away}deg) scale(${1 + 0.55 * away})`; });
  flat.classList.remove("bumping"); void flat.offsetWidth; flat.classList.add("bumping"); setTimeout(() => flat.classList.remove("bumping"), 260);
  await tween(170, (k) => { tape.style.opacity = 0.9 * clamp(k / 0.3); tape.style.scale = String(1.9 - 0.9 * easeOutBack(k)); });
  node.classList.remove("pending"); fly.remove();
}

// picked up: move it, size it, turn it, look closer, tear it out
export function pick(s) {
  if (sel) { const n = picNodeSafe(sel); n?.classList.remove("on"); n?.querySelectorAll(".grip, .picbar").forEach((x) => x.remove()); }
  sel = s;
  if (!s) return;
  const n = picNodeSafe(s);
  if (!n) { sel = null; return; }
  n.classList.add("on");
  const barEl = make("div", "picbar"), look = make("button", "", "ampliar"), out = make("button", "", "arrancar");
  look.type = out.type = "button";
  look.onclick = () => zoomIn(s); out.onclick = () => tear(s);
  barEl.append(look, out);
  n.append(make("div", "grip spin"), make("div", "grip size"), barEl);
}
export const picked = () => sel?.id || "";
const picNodeSafe = (s) => (s && pages.nb && s.i >> 1 === pages.spread ? picNode(s.i, s.id) : null);
function change(s, patch, i2 = s.i) {
  const list = pageAt(s.i).pics, was = list.find((p) => p.id === s.id), p = { ...was, ...patch };
  remember("pic");
  if (i2 === s.i) put(s.i, { pics: [...list.filter((x) => x.id !== s.id), p] });
  else { put(s.i, { pics: list.filter((x) => x.id !== s.id) }); put(i2, { pics: [...(pageAt(i2)?.pics || []), p] }); }
  sel = null; sync(); pick({ i: i2, id: s.id });
}
async function tear(s) {
  const n = picNodeSafe(s);
  if (!n) return;
  pick(null);
  await tween(260, (k) => { n.style.transform = `translate(${-20 * k * k}px, ${160 * k * k}px) rotate(${-12 * k * k}deg)`; n.style.opacity = 1 - k * k; });
  remember("pic");
  put(s.i, { pics: pageAt(s.i).pics.filter((p) => p.id !== s.id) });
  sync();
  api.say("Imagem arrancada.", 6000, "desfazer", () => travel(undo, redo));
}
let hold = null;
flat.addEventListener("pointerdown", (e) => {
  const n = e.target.closest?.(".pic");
  if (!n) { if (sel) pick(null); return; }
  if (e.target.closest(".picbar") || e.button !== 0 || ui.modal || ui.read || turning() || !pages.ready) return;
  e.preventDefault();
  activeDoc()?.blur();
  const i = iOf(n), p = pageAt(i).pics.find((x) => x.id === n.dataset.id), g = geometry(), box = i % 2 ? g.right : g.left, r = n.getBoundingClientRect();
  const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  hold = { i, p, n, box, c, x: e.clientX, y: e.clientY, was: sel?.id === p.id, moved: false, now: { x: p.x, y: p.y, w: p.w, r: p.r },
    how: e.target.classList.contains("size") ? "size" : e.target.classList.contains("spin") ? "spin" : "move" };
  hold.d0 = Math.max(20, Math.hypot(e.clientX - c.x, e.clientY - c.y)); hold.a0 = Math.atan2(e.clientY - c.y, e.clientX - c.x);
  flat.setPointerCapture(e.pointerId);
});
flat.addEventListener("pointermove", (e) => {
  if (!hold) return;
  const { p, n, box, now, c } = hold, dx = e.clientX - hold.x, dy = e.clientY - hold.y;
  if (!hold.moved && Math.hypot(dx, dy) < 5) return;
  if (!hold.moved) { hold.moved = true; n.classList.add("held"); }
  if (hold.how === "move") {
    now.x = clamp(p.x + dx / box.w, phone() ? -0.2 : hold.i % 2 ? -1.1 : -0.2, phone() ? 1 - p.w * 0.6 : hold.i % 2 ? 1 - p.w * 0.6 : 1.9 - p.w * 0.4); now.y = clamp(p.y + dy / box.h, -0.03, 0.93);
    n.style.transform = `translate(${(now.x - p.x) * box.w}px, ${(now.y - p.y) * box.h}px)`;
    if (!phone()) n.closest(".page").style.overflow = "visible", n.closest(".pics").style.zIndex = 5;
  } else if (hold.how === "size") {
    now.w = clamp(p.w * Math.hypot(e.clientX - c.x, e.clientY - c.y) / hold.d0, 0.12, 1);
    n.style.width = now.w * 100 + "%"; n.style.left = (p.x + (p.w - now.w) / 2) * 100 + "%";
    now.x = p.x + (p.w - now.w) / 2; now.y = p.y + ((p.w - now.w) / p.k / 2) * (box.w / box.h); n.style.top = now.y * 100 + "%";
  } else {
    let a = p.r + ((Math.atan2(e.clientY - c.y, e.clientX - c.x) - hold.a0) * 180) / Math.PI;
    a = ((a + 540) % 360) - 180; if (Math.abs(a) < 2.5) a = 0;
    now.r = +a.toFixed(1); n.style.rotate = now.r + "deg";
  }
});
const letGo = (e) => {
  if (!hold) return;
  const h = hold; hold = null;
  h.n.classList.remove("held"); h.n.style.transform = "";
  h.n.closest(".page").style.overflow = ""; h.n.closest(".pics").style.zIndex = "";
  if (!h.moved && e.type === "pointercancel") return;
  if (!h.moved) return h.was ? zoomIn({ i: h.i, id: h.p.id }) : pick({ i: h.i, id: h.p.id });
  let i2 = h.i, x = h.now.x;
  const mid = x + h.now.w / 2;
  if (!phone() && h.how === "move") { if (h.i % 2 && mid < 0) { i2 = h.i - 1; x += 1; } else if (!(h.i % 2) && mid > 1) { i2 = h.i + 1; x -= 1; } }
  change({ i: h.i, id: h.p.id }, { x: +x.toFixed(4), y: +h.now.y.toFixed(4), w: +h.now.w.toFixed(4), r: h.now.r }, i2);
};
flat.addEventListener("pointerup", letGo); flat.addEventListener("pointercancel", letGo);

// look closer: the print flies up to the middle, with its caption under it
const root = $("zoom"), dim = $("zDim"), card = $("zCard"), zimg = $("zImg"), note = $("zNote"), field = $("zField");
let Z = null;
function zoomIn(s) {
  const n = picNodeSafe(s);
  if (!n || Z || ui.modal) return;
  const p = pageAt(s.i).pics.find((x) => x.id === s.id), src = n.querySelector(".print");
  pick(null);
  const r = src.getBoundingClientRect(), cw = src.offsetWidth;
  const W = Math.min(innerWidth * 0.9, innerHeight * 0.68 * p.k, 1100), H = (W - 20) / p.k + 20, to = { x: innerWidth / 2, y: Math.max(H / 2 + 12, innerHeight / 2 - 60) };
  Z = { s, p, src, from: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, to, k: cw / W, tilt: p.r, shut: false };
  zimg.src = srcOf(p.src); field.value = p.cap || "";
  Object.assign(card.style, { width: W + "px", height: H + "px", left: to.x - W / 2 + "px", top: to.y - H / 2 + "px", opacity: 1 });
  Object.assign(note.style, { top: to.y + H / 2 + 10 + "px", width: clamp(W, 280, 520) + "px" });
  ui.modal++; root.hidden = false; src.style.visibility = "hidden"; zpose(1);
  tween(420, (k) => { if (Z && !Z.shut) zpose(1 - easeOutBack(k)); });
}
function zpose(q) {
  card.style.transform = `translate(${(Z.from.x - Z.to.x) * q}px, ${(Z.from.y - Z.to.y) * q}px) scale(${lerp(1, Z.k, q)}) rotate(${Z.tilt * q}deg)`;
  dim.style.opacity = 0.75 * clamp(1 - q); note.style.opacity = clamp(1 - q);
}
async function zoomOut(save = true, out = false) {
  if (!Z || Z.shut) return;
  const z = Z; z.shut = true; field.blur();
  await tween(320, (k) => zpose(easeInOutCubic(k)));
  z.src.style.visibility = ""; root.hidden = true; zimg.removeAttribute("src"); Z = null; ui.modal--;
  const cap = field.value.trim();
  if (out) return tear(z.s);
  if (save && cap !== (z.p.cap || "")) { change(z.s, { cap }); pick(null); }
}
dim.addEventListener("click", () => zoomOut()); zimg.addEventListener("click", () => zoomOut());
$("zOk").addEventListener("click", () => zoomOut()); $("zDel").addEventListener("click", () => zoomOut(false, true));
field.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); zoomOut(); } if (e.key === "Escape") zoomOut(false); });
addEventListener("keydown", (e) => { if (Z && e.key === "Escape") { e.stopImmediatePropagation(); zoomOut(false); } }, true);

// ---------------------------------------------------------------- tearing out or slipping in a page
// A page already written goes over to a large sheet. Only when it holds nothing but typing: pictures and handwriting have
// their place beside the words, and would be left behind when these move up.
export const canGrow = (i) => { const p = pageAt(i); return !!p && !large(p.id) && !!textOf(p.html) && !p.pics?.length && !inkAt(i); };
export async function growPage(i) {
  if (!canGrow(i)) return; await settled(); activeDoc()?.blur(); remember("page");
  const was = pageAt(i), list = [...pages.nb.pages], p = { ...was, id: newId() + "-g" }, next = pageAt(i + 1);
  list[i] = p.id; pages.map.set(p.id, p); savePage(p); setList(list); pages.map.delete(was.id); dropPage(was.id);
  if (next?.cont === was.id) put(i + 1, { cont: p.id });
  sync(); api.say(`Página ${i + 1} na folha grande.`, 7000, "desfazer", () => travel(undo, redo));
}
export async function tearPage(i) {
  await settled();
  remember("page");
  const list = [...pages.nb.pages], id = list[i];
  list.splice(i, 1);
  if (id) { pages.map.delete(id); dropPage(id); }
  const rest = shifted(i + 1, -1); rest.tabs = rest.tabs.filter((_, k) => stuck().tabs[k].p !== i);      // its own tabs go with it
  setList(list, rest); api.stuck(); sync();
  api.say(`Página ${i + 1} arrancada.`, 7000, "desfazer", () => travel(undo, redo));
}
export async function slipPage(i) {
  await settled();
  remember("page");
  const list = [...pages.nb.pages];
  while (list.length < i) list.push("");
  list.splice(i, 0, ""); setList(list, shifted(i, 1)); api.stuck(); sync();
}
export { clean, picEl, slots };

export function initEdit(a) {
  api = a;
  document.execCommand("defaultParagraphSeparator", false, "div");
  bar.replaceChildren(...TOOLS.map(([id, label, title, d, fn]) => { const b = make("button"); b.type = "button"; b.id = "tool-" + id; b.title = title; b.setAttribute("aria-label", title); b.innerHTML = icon(d); b.append(make("span", "", label)); b.addEventListener("click", fn); return b; }));
  buildFormat(); buttons();
}
