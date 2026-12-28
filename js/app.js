// Cadernos. A desk with notebooks on it; one can be picked up, opened and written in, then put back in its place.
import * as guard from "./guard.js";      // first: it has to hear of every finger before the others
import { $, make, clamp, lerp, easeInOutCubic, tween, prefs, wait, ui, phone, topGap, broad } from "./util.js";
import { book, SW, quad, press, stamp, loadArt, fetchArt, metaReady, draw, geometry, columns, open, close } from "./book.js";
import * as store from "./store.js";
import { pages, setNotebook, setReady, placePages, show, latest, lastFilled, markSpread, spreadCount, sync, filled, pageAt, inkAt, elAt, clean, textOf } from "./pages.js";
import { whenIdle, settled, flip, flipTo, turning, airborne, land, onStep, onClose, debug as turnDebug } from "./turn.js";
import { initEdit, clearHistory, toggleFormat, activeDoc, pick, picked, rest, refit, pageInView, tearPage, slipPage, goCaret, clip, quote, canGrow, growPage, setMark, setTabs, putInk, lookAt, makeRoom, buttons, letters, nick, family } from "./edit.js";
import { TINT, initTabs, drawTabs, coverTabs, layCover, flags, openNotes, notesOpen, resetNotes } from "./tabs.js";
import { initSpin, pickUp, warmSpin, spinning } from "./spin.js";
import { initZoom, zoomed, fit, plain, turnTo } from "./zoom.js";
import { want, lay, lanes, setPile, setCol, setSide, paintPages, initSide } from "./side.js";
import * as reader from "./reader.js";
import * as pwa from "./pwa.js";
import { INKDEV, initInk, openInk, closeInk, inking, freshInk, same, drawInk, inkFonts } from "./ink.js";
import { initRibbon, layRibbon, tuckRibbon, ribbonLive, dropIt } from "./ribbon.js";

const COVERS = { black: ["#17181b", "preta"], navy: ["#16264f", "azul"], red: ["#8c1f1a", "vermelha"], green: ["#1b4a34", "verde"], tan: ["#a9713c", "couro"] };
const RULES = { dots: "pontos", lines: "linhas", grid: "quadriculado", plain: "lisa" };
const flat = $("flat"), tiles = $("tiles"), sheet = $("sheet"), sheetIn = $("sheetIn");
const cover = (c) => (COVERS[c] ? c : "black");
let list = [], ready = false, now = null;                   // now: the notebook in hand { id, off }

// ---------------------------------------------------------------- a word at the bottom of the screen
let sayTimer = 0;
export function say(text, ms = 4000, action, fn) {
  const e = $("say"); clearTimeout(sayTimer);
  e.replaceChildren(); if (!text) return;
  e.append(text);
  if (action) { const b = make("button", "", action); b.type = "button"; b.onclick = () => { say(""); fn(); }; e.append(b); }
  if (ms) sayTimer = setTimeout(() => e.replaceChildren(), ms);
}
let trouble = 0;
store.watchStatus((s, why) => {
  if (s === "idle" && trouble) { trouble = 0; say("Tudo salvo de novo."); }
  if (s !== "trouble") return;
  trouble++;
  if (why === "quota_exceeded") say("O espaço acabou: apague algum caderno da lixeira para voltar a salvar.", 0);
  else if (trouble === 2) say("Sem conexão com seus cadernos. O que você escreve fica guardado neste aparelho e sobe quando voltar.", 9000);
});

// ---------------------------------------------------------------- the desk
const alive = () => list.filter((n) => !n.trash);
function tileSize() {
  const n = alive().length + 1, w = innerWidth, h = innerHeight;
  if (w < 700) return Math.floor(Math.min((w - 24) / 1.64, n <= 4 ? ((h - 50) / 2 - 92) / 0.92 : 270));
  const cols = Math.min(n, w > 1000 ? 4 : 3), rowsSeen = n > cols ? 2 : 1;
  return Math.round(clamp(Math.min(((Math.min(w, 1360) - 40) / cols - 34) / 0.82, ((h - 90) / rowsSeen - 90) / 0.92), 190, 390));
}
function lying(n, size) {                                   // the shut book: its first frame, with the name pressed into the cover
  const l = make("span", "lying"), im = make("img"), st = make("span", "stamp " + cover(n.cover));
  im.src = `art/out/${cover(n.cover)}-lift-00.webp`; im.alt = ""; im.draggable = false;
  if (n.tabs?.length) { const c = coverTabs(n.tabs); layCover(c, 0, size); l.append(c); }     // its sticky tabs poke out from under the cover
  l.append(im, st);
  st.style.setProperty("--stampfont", family(n.font));
  st.style.transform = quad(book.meta.lift[0].stamp.map(([x, y]) => [x * size, y * size]));
  requestAnimationFrame(() => press(st, n.name));
  return l;
}
// On a phone the notebooks lie in a pile, each showing its head and the sticky tabs at its edge. A tap takes one out into the hand.
const pile = () => phone() || broad() || ui.rd > 0, piled = () => document.body.classList.contains("pile");
function desk(dropped = "") {
  if (!book.meta) return;                                   // a resize can come before the desk is there
  document.body.classList.toggle("pile", pile()); drawHands();
  if (pile()) return heap(dropped);
  const S = tileSize(), all = alive();
  document.documentElement.style.setProperty("--s", S + "px");
  const out = all.map((n) => {
    const t = make("div", "tile"), b = make("button", "cover"), lab = make("div", "label"), more = make("button", "more"), count = n.pages.filter(Boolean).length;
    t.dataset.id = n.id; if (now?.id === n.id || inAir === n.id) t.classList.add("out"); if (n.id === dropped) t.classList.add("drop");
    b.type = more.type = "button"; b.setAttribute("aria-label", `Abrir o caderno ${n.name}`); b.append(lying(n, S)); b.onclick = () => { if (!grabbed) openNotebook(n.id); };
    b.addEventListener("pointerdown", (e) => reach(e, n.id));
    more.setAttribute("aria-label", `Opções do caderno ${n.name}`); more.append(make("u", "", "opções")); more.onclick = () => settings(n.id);
    const spin = make("button", "more"), acts = make("div", "acts"); spin.type = "button"; spin.append(make("u", "", "girar")); spin.setAttribute("aria-label", `Pegar e girar o caderno ${n.name}`); spin.onclick = () => pickUp(find(n.id)); acts.append(spin, more);
    lab.append(make("b", "", n.name), make("small", "", count ? `${count} ${count === 1 ? "página" : "páginas"}` : "em branco"), acts); t.append(b, lab);
    return t;
  });
  if (ready) {
    const t = make("div", "tile add"), b = make("button", "cover"), lab = make("div", "label");
    b.type = "button"; b.id = "newBook"; b.setAttribute("aria-label", "Criar um caderno");
    b.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M42 9 82 20Q85 21 84 25L64 83Q63 86 59 85L13 71Q11 70 12 67Z"/></svg>';
    b.append(make("span", "cross", "+")); b.onclick = () => settings(null);
    lab.append(make("b", "", "novo caderno")); t.append(b, lab); out.push(t);
  }
  const y = $("shelf").scrollTop;
  tiles.replaceChildren(...out); $("shelf").scrollTop = y;
  const gone = list.length - all.length;
  $("binOpen").hidden = !gone; $("binOpen").textContent = `lixeira (${gone})`;
}
const face = (w) => { const C = book.meta.cover.closed, iw = w / C.w; return { w, h: Math.round((C.h * iw) / 1.5), iw, ih: iw / 1.5, x: C.x * iw, y: C.y * (iw / 1.5) }; };
function heap(dropped) {
  const all = alive(), wide = broad(), W = wide ? columns().p : Math.min(innerWidth - ui.rd, 430), f = face(W - (wide ? 34 : 46)), y = $("shelf").scrollTop;
  const room = innerHeight - topGap() - 78 - 64, step = Math.round(clamp((room - f.h * 0.52) / Math.max(1, all.length - 1), 86, 132));
  tiles.style.cssText = `width:${W}px;height:${all.length ? step * (all.length - 1) + f.h : 200}px`;
  tiles.replaceChildren(...all.map((n, i) => {
    const c = cover(n.cover), t = make("div", "tile card"), b = make("button", "cover"), skin = make("i", "skin"), count = n.pages.filter(Boolean).length, tabs = [...(n.tabs || [])].sort((a, z) => a.y - z.y);
    t.dataset.id = n.id; t.dataset.low = i < all.length - 1 ? step : ""; t.style.top = step * i + "px";
    if ((now?.id === n.id && !wide) || inAir === n.id) t.classList.add("out"); if (now?.id === n.id && wide) { t.classList.add("here"); b.setAttribute("aria-current", "true"); } if (n.id === dropped) t.classList.add("drop");
    b.type = "button"; b.style.width = f.w + "px"; b.style.height = f.h + "px"; b.classList.add(c);
    skin.style.cssText = `background:url("art/out/${c}-cover.webp") ${-f.x}px ${-f.y}px / ${f.iw}px ${f.ih}px no-repeat`;
    const band = step - 30, each = Math.min(24, band / Math.max(1, tabs.length));
    tabs.forEach((q, j) => { const e = make("u"); e.style.cssText = `top:${22 + j * each}px;height:${Math.max(5, each - 5)}px;background:${TINT[q.c]?.[0] || TINT[0][0]}`; b.append(e); });
    const name = make("b", "", n.name); name.style.fontFamily = family(n.font);
    b.append(skin, name, make("small", "", (count ? `${count} ${count === 1 ? "página" : "páginas"}` : "em branco") + (tabs.length && !wide ? `, ${tabs.length} post-it${tabs.length > 1 ? "s" : ""}` : "")));
    b.setAttribute("aria-label", wide && now?.id === n.id ? `${n.name}, aberto. Tocar mostra em 3D` : `Pegar o caderno ${n.name}`); b.onclick = async () => { if (wide) return takeDown(n.id); if (!grabbed && (await pickUp(find(n.id))) === false) openNotebook(n.id); }; b.addEventListener("pointerdown", (e) => reach(e, n.id));
    t.append(b); return t;
  }));
  if (wide) for (const e of tiles.querySelectorAll("b")) { let z = 20; while (z > 14 && e.scrollWidth > e.clientWidth) e.style.fontSize = --z + "px"; }      // a long name is written smaller rather than cut
  $("shelf").scrollTop = y; $("topNew").hidden = !ready; $("none").textContent = !ready ? "" : all.length ? "Toque num caderno para abrir" : "Crie o primeiro caderno no +";
  const gone = list.length - all.length; $("binOpen").hidden = !gone; $("binOpen").textContent = `lixeira (${gone})`;
}
$("topNew").onclick = () => settings(null);
function slot(id) {                                         // where a notebook lies in the pile, and how far down it is seen
  const t = tileOf(id), r = t.querySelector(".cover").getBoundingClientRect(); return { front: true, x: r.left, y: r.top, w: r.width, h: r.height, size: r.width, low: t.dataset.low ? r.top + +t.dataset.low : null };
}
function toPile(id) {                                       // a book just shut goes from before your eyes to its place
  tileOf(id).scrollIntoView({ block: "nearest" });
  const g = geometry(), C = book.meta.cover.closed, h = C.h * g.H, w = (C.w * g.W), s = slot(id), im = tileOf(id).querySelector(".skin").cloneNode(), k = w / s.w;
  im.id = "fly"; im.style.left = s.x + "px"; im.style.top = s.y + "px"; im.style.width = s.w + "px"; im.style.height = s.h + "px"; $("desk").append(im); document.body.classList.add("landing");
  const cut = s.low == null ? 0 : s.h - (s.low - s.y), x = g.mid - (s.x + s.w / 2), y = g.oT + C.y * g.H + h / 2 - (s.y + s.h / 2);
  const a = im.animate([{ transform: `translate(${x}px,${y}px) scale(${k})`, clipPath: "inset(0 0 0 0)" }, { transform: `translate(${x * 0.1}px,${y * 0.1 - 40}px) scale(${1 + (k - 1) * 0.1})`, clipPath: `inset(0 0 ${cut}px 0)`, offset: 0.75 }, { transform: "none", clipPath: `inset(0 0 ${cut}px 0)` }], { duration: broad() ? 280 : 460, easing: "ease-in-out", fill: "forwards" });
  return a.finished.then(() => { tileOf(id)?.classList.remove("out"); im.remove(); requestAnimationFrame(() => document.body.classList.remove("landing")); });
}
async function fromPile(id) {                               // the way out of the pile on a wide screen: up before your eyes, facing front
  const t = tileOf(id); t.scrollIntoView({ block: "nearest" });
  const g = geometry(), C = book.meta.cover.closed, h = C.h * g.H, k = (C.w * g.W) / slot(id).w, s = slot(id), im = t.querySelector(".skin").cloneNode();
  im.id = "fly"; im.style.left = s.x + "px"; im.style.top = s.y + "px"; im.style.width = s.w + "px"; im.style.height = s.h + "px"; $("desk").append(im); document.body.classList.add("flying");
  const cut = s.low == null ? 0 : s.h - (s.low - s.y), x = g.mid - (s.x + s.w / 2), y = g.oT + C.y * g.H + h / 2 - (s.y + s.h / 2);
  await Promise.race([im.animate([{ transform: "none", clipPath: `inset(0 0 ${cut}px 0)` }, { transform: `translate(${x * 0.25}px,${y * 0.25 - 20}px) scale(${1 + (k - 1) * 0.25})`, clipPath: "inset(0 0 0 0)", offset: 0.3 }, { transform: `translate(${x}px,${y}px) scale(${k})`, clipPath: "inset(0 0 0 0)" }], { duration: 300, easing: "ease-in-out", fill: "forwards" }).finished, wait(900)]);
  return () => { im.remove(); document.body.classList.remove("flying"); };
}
let swapping = false;
async function takeDown(id) {                                 // a tap on the pile: that one opens; on the one already open, it is seen in 3D
  if (grabbed || swapping || opening || ui.modal || !find(id)) return;
  swapping = true;
  try {
    const same = now?.id === id;
    if (book.state === "open") { await closeNotebook(); if (book.state !== "shut") return; }
    if (book.state !== "shut") return;
    if (same) { lanes(false); if ((await pickUp(find(id))) !== false) return; }
    await openNotebook(id, { fly: true });
  } finally { swapping = false; }
}
$("binOpen").onclick = bin;
$("cloud").onclick = () => cloud();
// A drag on a notebook picks it up and turns it; a tap still opens it. A finger going up or down still scrolls the desk.
let grabbed = false, reaching = null, inAir = "";
function reach(e, id) {
  grabbed = false; if (e.button !== 0 || carry) return;
  const r = (reaching = { id, pid: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === "mouse" });
  setTimeout(() => { if (reaching === r && !ui.modal && (book.state === "shut" || (broad() && book.state === "open"))) { reaching = null; grabbed = true; carryOff(r); } }, 380);
}
// Held still for a moment, a notebook comes loose and can be carried to another place among the others.
let carry = null, order = [];
const byPlace = (a, b) => { const i = order.indexOf(a.id), j = order.indexOf(b.id); return i >= 0 && j >= 0 ? i - j : i >= 0 ? -1 : j >= 0 ? 1 : byAge(a, b); };      // one not placed yet comes last
function moveTo(id, to) {                                   // to: its new place among those on the desk
  const all = list.map((n) => n.id).filter((x) => x !== id), rest = alive().map((n) => n.id).filter((x) => x !== id), next = rest[to];
  all.splice(next ? all.indexOf(next) : rest.length ? all.indexOf(rest[rest.length - 1]) + 1 : 0, 0, id);
  order = all; list.sort(byPlace); store.saveOrder(order);
}
function carryOff(r) {
  const els = [...tiles.children].filter((t) => t.dataset.id), at = els.findIndex((t) => t.dataset.id === r.id);
  if (els.length < 2 || at < 0) return;
  carry = { ...r, els, at, to: at, slots: els.map((t) => [t.offsetLeft, t.offsetTop]), px: r.x, py: r.y, y0: $("shelf").scrollTop, end: $("shelf").scrollHeight - $("shelf").clientHeight, heap: piled(), roll: 0, rollAt: 0 };
  document.body.classList.add("carrying"); els[at].classList.add("carried"); requestAnimationFrame(carryOn);
}
const SETTLE = 200, soft = (t) => 1 - (1 - clamp(t)) ** 3;
// In the pile it keeps its whole body: that reaches down to the head of the notebook after it, as when it lies there. When
// its place changes, the body rolls down or up while the other slides past, so nothing jumps, not even on letting go.
function body(c, y, t) {
  const el = c.els[c.at].querySelector(".cover"), w = el.offsetWidth, h = el.offsetHeight, r = w * 0.09, next = c.slots[c.to + 1];
  const foot = (next ? next[1] - y : h) + c.roll * (1 - soft((t - c.rollAt) / SETTLE));
  el.style.clipPath = foot >= h - 1 ? "none" : `path("M-40 -40H${w + 40}V${foot + r}H${w}A${r} ${r} 0 0 0 ${w - r} ${foot}H-40Z")`;
}
function carryOn(t) {
  const c = carry; if (!c) return;
  const shelf = $("shelf"), [x, y] = c.slots[c.at], me = c.els[c.at];
  if (c.done) {                                             // let go: it slides into its place
    c.t0 ??= t; const k = soft((t - c.t0) / SETTLE), [ex, ey] = c.slots[c.to], dx = c.dx + (ex - x - c.dx) * k, dy = c.dy + (ey - y - c.dy) * k;
    me.style.transform = `translate(${dx}px, ${dy}px) scale(${c.heap ? 1 : 1.03 - 0.03 * k})`; if (c.heap) body(c, y + dy, t);
    if (t - c.t0 < SETTLE + 20) return requestAnimationFrame(carryOn);
    carry = null; document.body.classList.remove("carrying"); if (c.to !== c.at && find(c.id)) moveTo(c.id, c.to); return desk();
  }
  const edge = 90, push = c.py < edge ? c.py - edge : c.py > innerHeight - edge ? c.py - innerHeight + edge : 0;
  if (push) shelf.scrollTop = clamp(shelf.scrollTop + clamp(push / 7, -11, 11), 0, c.end);
  const far = c.py - c.y + shelf.scrollTop - c.y0, dx = (c.dx = c.heap ? 0 : c.px - c.x), dy = (c.dy = c.heap ? clamp(far, c.slots[0][1] - y - 10, c.slots[c.slots.length - 1][1] - y + 10) : far);
  let best = c.to, d = Infinity; c.slots.forEach(([a, b], i) => { const q = Math.hypot(a - x - dx, b - y - dy) - (i === c.to ? 8 : 0); if (q < d) { d = q; best = i; } });
  if (best !== c.to) {
    const h = me.querySelector(".cover").offsetHeight, foot = (i) => (c.slots[i + 1] ? c.slots[i + 1][1] : y + dy + h), left = c.roll * (1 - soft((t - c.rollAt) / SETTLE));
    c.roll = foot(c.to) + left - foot(best); c.rollAt = t; c.to = best;
    c.els.forEach((e, i) => { if (i === c.at) return; const k = i > c.at && i <= best ? i - 1 : i < c.at && i >= best ? i + 1 : i; e.style.transform = k === i ? "" : `translate(${c.slots[k][0] - c.slots[i][0]}px, ${c.slots[k][1] - c.slots[i][1]}px)`; });
  }
  me.style.transform = `translate(${dx}px, ${dy}px) scale(${c.heap ? 1 : 1.03})`; if (c.heap) body(c, y + dy, t);
  requestAnimationFrame(carryOn);
}
function carryEnd(ok) {
  const c = carry; if (!c || c.done) return;
  c.done = true; c.els[c.at].classList.add("settling"); c.dx ??= 0; c.dy ??= 0;
  if (!ok) { c.to = c.at; c.roll = 0; for (const t of c.els) if (t !== c.els[c.at]) t.style.transform = ""; }
}
tiles.addEventListener("touchmove", (e) => { if (carry) e.preventDefault(); }, { passive: false });      // or the desk would scroll under it
tiles.addEventListener("contextmenu", (e) => { if (carry || reaching) e.preventDefault(); });
addEventListener("keydown", (e) => { if (carry && e.key === "Escape") { e.stopImmediatePropagation(); carryEnd(false); } }, true);
addEventListener("pointermove", (e) => {
  if (carry && e.pointerId === carry.pid) { carry.px = e.clientX; carry.py = e.clientY; return; }
  const r = reaching;
  if (r && broad() && r.mouse && book.state !== "shut") return;
  if (!r || e.pointerId !== r.pid) return;
  const dx = Math.abs(e.clientX - r.x), dy = Math.abs(e.clientY - r.y);
  if (Math.hypot(dx, dy) < (r.mouse ? 6 : 10)) return;
  reaching = null;
  if (!r.mouse && dy > dx) return;
  grabbed = true; pickUp(find(r.id), e);
});
for (const ev of ["pointerup", "pointercancel"]) addEventListener(ev, (e) => { reaching = null; if (carry?.pid === e.pointerId) carryEnd(ev === "pointerup"); });
initSpin({
  say, font: (n) => family(n.font),
  more: (id) => settings(id),
  place(id) { if (piled()) return slot(id); const r = tileOf(id).querySelector(".cover").getBoundingClientRect(); return { x: r.left, y: r.top, size: r.width }; },
  lifted(id) { inAir = id; tileOf(id)?.classList.add("out"); },
  landed() { const id = inAir; inAir = ""; if (now?.id !== id) tileOf(id)?.classList.remove("out"); if (!now && piled() !== pile()) desk(); },
  open: (id, page, lead) => openNotebook(id, { page, lead }),
});
const tileOf = (id) => [...tiles.children].find((t) => t.dataset.id === id);
function place() {                                          // the book in hand lies exactly over its own place on the desk
  const r = tileOf(now?.id)?.querySelector(".cover").getBoundingClientRect();
  if (r) { book.rest = { x: r.left, y: r.top }; book.size = r.width; }
}
let wasBroad = broad();
addEventListener("resize", () => {
  if (wasBroad !== broad()) {                                 // turned on its side, or the window made narrow
    wasBroad = broad(); if (notesOpen()) { closing = true; openNotes(false, pageInView() % 2); closing = false; } plain();
  }
  lanes(!!now, 0);
  if ((activeDoc() && book.frozen) || document.body.classList.contains("naming")) return refit();
  if (carry) return carryEnd(false);
  if (book.state === "shut") { if (!inAir) desk(); } else if (book.state === "open") { desk(); place(); draw(); }
});
// The caret must never scroll the desk or a page out of place: only these lists, and the slip of the handwriting, scroll.
document.addEventListener("scroll", (e) => { const t = e.target === document ? document.scrollingElement : e.target; if (!["shelf", "sheet", "fmt", "faces", "notes", "pagelist", "rdView", "rdList"].includes(t.id) && t.tagName !== "TEXTAREA" && t.tagName !== "INPUT" && !t.closest?.(".itx")) t.scrollTop = t.scrollLeft = 0; }, true);
document.addEventListener("gesturestart", (e) => e.preventDefault());

// ---------------------------------------------------------------- a phone shows one page at a time
let panRun = 0, panAim = null;
function panTo(v, ms = 420) {
  const from = book.pan, id = ++panRun;
  panAim = v;
  if (!phone() || from === v) { book.pan = v; return Promise.resolve(); }
  return tween(ms, (k) => { if (id === panRun) { book.pan = lerp(from, v, easeInOutCubic(k)); draw(); } });
}
onStep((dir) => {                                           // a swipe: the other page of this spread, or a real turn
  if (book.state !== "open" || ui.modal) return;
  activeDoc()?.blur();
  if (book.wide) return flip(dir);                          // seen whole: every swipe turns a leaf
  const at = (panAim ?? book.pan) >= 0.5 ? 1 : 0;
  if (dir > 0) {
    if (!at) panTo(1);
    else if (pages.spread + 1 < spreadCount()) { flip(1); panTo(0, 620); }
  } else if (at) panTo(0);
  else if (pages.spread > 0) { flip(-1); panTo(1, 620); }
  else closeNotebook();
});

// ---------------------------------------------------------------- open, close
const find = (id) => list.find((n) => n.id === id);
function dress(n) {                                         // the look a notebook gives its pages
  flat.dataset.rule = ruled(n);
  document.documentElement.style.setProperty("--hand", family("Mansalva"));
  flat.style.setProperty("--hand", family(n.font));
  book.name = n.name;
  $("desk").style.setProperty("--stampfont", family(n.font));
}
const ruled = (n) => { const r = String(n.rule || "").replace(/-g$/, ""); return RULES[r] ? r : "dots"; }, isLarge = (n) => /-g$/.test(n.rule || "");
let opening = false;
async function openNotebook(id, { page = null, lead = null, fly = false } = {}) {      // lead: it is in the hand, and is brought round to face front first
  if (book.state !== "shut" || (ui.modal && !lead) || opening) return;
  opening = true;
  const n = find(id), saved = page !== null ? page : Number.isInteger(n.mark) ? n.mark : prefs.get("at." + id, null);   // at the ribbon; with none laid, where it was left
  try { await loadArt(cover(n.cover)); } catch { opening = false; (await lead?.())?.(); return say("Não consegui carregar esse caderno. Confira a conexão."); }
  if (broad()) { book.pile = lead ? want.pile : 1; book.col = want.col ? 1 : 0; lay(); }      // it is still coming out of the pile
  attach(n, saved);
  if (!broad()) tileOf(id).classList.add("out"); else { desk(); paintPages(); }
  const done = lead ? await lead() : fly ? await fromPile(id) : null;
  if (done) requestAnimationFrame(() => requestAnimationFrame(done));      // the drawn book is there before the solid one goes
  const opened = open({ from: lead || fly ? 0.52 : 0, ms: fly ? 700 : 1000, hovered: !lead && !fly && matchMedia("(hover: hover)").matches && tileOf(id).matches(":hover") });
  opening = false;
  await opened;
  if (broad() && now?.id === id) lanes(true);
  if (covered() && prefs.get("lado", false) && reader.canSplit()) return seat();      // the book was beside the notebook when the app was left
  await tabsBack(id);
}
async function tabsBack(id) { if (!broad() || want.col !== "tabs") return; for (let k = 0; k < 40 && !pages.ready && now?.id === id; k++) await wait(100); if (now?.id === id && want.col === "tabs") openNotes(true); }
function attach(n, saved) {                                  // the book in hand becomes this notebook
  const id = n.id; now = { id, off: null, first: true }; prefs.set("last", id); keep(id);
  dress(n); stamp(); placePages(); place();
  setNotebook(n, saved ? saved >> 1 : 0);
  resetNotes(); plain(); drawTabs(); clearHistory(); rest();
  book.pan = panAim = saved ? saved % 2 : 0;
  const slow = setTimeout(() => say("Buscando suas páginas…", 0), 6000);
  const offInk = store.watchInk(id, (rows) => {
    if (now?.id !== id) return;
    let moved = false; for (const r of rows) { const h = pages.ink.get(r.id); if (!h || !same(h.k, r.k)) { pages.ink.set(r.id, { k: r.k, u: r.u }); moved = true; freshInk(pages.nb.pages.indexOf(r.id), r.k); } }
    if (moved) whenIdle(() => { if (now?.id === id) { sync(); buttons(); } });
  });
  const offPages = store.watchPages(id, (rows, sure) => { if (now?.id === id) arrive(rows, sure, saved, slow); },
    () => { clearTimeout(slow); say("Perdi a conexão com este caderno. Feche e abra de novo.", 0); });
  now.off = () => { offPages(); offInk(); };
}

// ---------------------------------------------------------------- the notebooks at hand: a tab each, above the tools
const MOST = 5, strip = $("abas");
let hands = prefs.get("abas", []);                            // [{ id, t: when it was last looked at }], this device only
const atHand = () => hands.filter((h) => { if (books.has(h.id)) return true; const n = find(h.id); return n && !n.trash; });
function keep(id) {
  const h = hands.find((x) => x.id === id), t = Date.now(); if (h) h.t = t; else hands.push({ id, t });
  if (atHand().length > MOST) { const old = atHand().reduce((a, b) => (a.t < b.t ? a : b)); hands = hands.filter((x) => x !== old); }
  prefs.set("abas", hands); drawHands();
}
function drawHands() {
  const l = atHand(), on = l.length > 1, was = ui.tabs || 0; ui.tabs = on ? 44 : 0; strip.hidden = !on;
  document.documentElement.style.setProperty("--ab", ui.tabs + "px");
  strip.replaceChildren(...(on ? l : []).map(({ id }) => {
    const bk = books.get(id); if (bk) {
      const e = make("div", "aba livro" + (reader.shown() && reader.reading() === id ? " on" : "")), b = make("button", "go", bk.name), x = make("button", "x", "×"); b.type = x.type = "button"; b.title = bk.name; if (e.classList.contains("on")) b.setAttribute("aria-current", "true");
      b.onclick = () => openBook(id); x.setAttribute("aria-label", `Tirar ${bk.name} das abas`); x.onclick = () => letGoOf(id); e.append(b, x); return e;
    }
    const n = find(id), e = make("div", "aba" + (now?.id === id && !covered() ? " on" : "")), b = make("button", "go", n.name), x = make("button", "x", "×");
    e.style.setProperty("--c", { black: "#5b5f6b", navy: "#4a66ab", red: "#b3463d", green: "#4d8a66", tan: "#b98350" }[cover(n.cover)]);
    b.type = x.type = "button"; b.title = n.name; if (e.classList.contains("on")) b.setAttribute("aria-current", "true"); b.onclick = () => toNotebook(id);
    x.setAttribute("aria-label", `Tirar ${n.name} das abas`); x.onclick = () => letGoOf(id); e.append(b, x); return e;
  }));
  if (was !== ui.tabs && book.state === "open") draw();
}
async function letGoOf(id) {
  const l = atHand(), i = l.findIndex((h) => h.id === id);
  if (books.has(id)) { if (reader.reading() === id) shutBookView(); }
  else if (now?.id === id) { const near = l.filter((h) => !books.has(h.id)), j = near.findIndex((h) => h.id === id), next = near[j + 1] || near[j - 1]; if (!next || !(await jump(next.id))) return; }
  hands = hands.filter((h) => h.id !== id); prefs.set("abas", hands); drawHands();
}
// ---------------------------------------------------------------- only reading: pages turn, open, come close; nothing is written or moved
let hinted = false;
function readOnly(v, quiet = false) {
  if (inking()) return; ui.read = v; prefs.set("ler", v); hinted = false; activeDoc()?.blur(); pick(null); if (v) toggleFormat(false);
  setReady(pages.ready); document.body.classList.toggle("only-read", v);
  const b = $("tool-read"); b.classList.toggle("on", v); b.lastChild.textContent = v ? "escrever" : "ler"; b.title = v ? "Voltar a escrever" : "Só ler, sem mudar nada"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-pressed", v);
  if (!quiet) say(v ? "Modo leitura: nada muda nos cadernos, neste aparelho." : "Pronto para escrever.", 3000);
}
flat.addEventListener("click", (e) => { if (ui.read && !hinted && e.target.closest(".doc") && getSelection().isCollapsed) { hinted = true; say("Modo leitura.", 4000, "voltar a escrever", () => readOnly(false)); } });
// ---------------------------------------------------------------- the books in PDF: a tab each too, over the notebook or beside it
let books = new Map();
const covered = () => reader.shown() && !reader.split();
const share = (part = prefs.get("parte", 0.5)) => Math.round(clamp(innerWidth * part, 340, innerWidth - 380));      // neither side gets too narrow to use
{                                                            // the line between the two: dragged, it gives to one side what it takes from the other
  const bar = $("split"); let d = null, due = 0;
  const to = (x) => { const rd = share(1 - x / innerWidth); if (rd === ui.rd) return; ui.rd = rd; document.documentElement.style.setProperty("--rd", rd + "px"); document.body.classList.toggle("slim", innerWidth - rd < 470); document.body.classList.toggle("rslim", rd < 400); if (book.state === "open") draw(); reader.relay(); };
  const set = (part) => { prefs.set("parte", +part.toFixed(4)); ui.rd = -1; seat(); };
  bar.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });      // or the iPad takes the drag for a choice of words in the book
  bar.addEventListener("pointerdown", (e) => { if (e.button) return; e.preventDefault(); bar.setPointerCapture(e.pointerId); d = { id: e.pointerId, off: e.clientX - (innerWidth - ui.rd), x: e.clientX, moved: false }; });
  bar.addEventListener("pointermove", (e) => {
    if (!d || e.pointerId !== d.id) return; if (!d.moved && Math.abs(e.clientX - d.x) < 4) return;
    if (!d.moved) { d.moved = true; activeDoc()?.blur(); getSelection().removeAllRanges(); plain(); reader.slide(true); document.body.classList.add("sliding"); }
    d.at = e.clientX - d.off; due ||= requestAnimationFrame(() => { due = 0; if (d) to(d.at); });
  });
  for (const n of ["pointerup", "pointercancel"]) bar.addEventListener(n, (e) => { if (!d || e.pointerId !== d.id) return; const m = d; d = null; if (!m.moved) return; if (n === "pointerup") to(m.at); reader.slide(false); document.body.classList.remove("sliding"); set(ui.rd / innerWidth); });
  bar.addEventListener("dblclick", () => set(0.5));
  bar.addEventListener("keydown", (e) => { const k = { ArrowLeft: 0.05, ArrowRight: -0.05 }[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); set(share(ui.rd / innerWidth + k) / innerWidth); });
}
function seat() {                                            // how much of the screen the book has: all of it, or a half beside the notebook
  const half = reader.shown() && prefs.get("lado", false) && reader.canSplit() && (!!now || ui.rd > 0), rd = half ? share() : 0, was = ui.rd, st = document.body.classList;
  ui.rd = rd; document.documentElement.style.setProperty("--rd", rd + "px"); st.toggle("reading", reader.shown()); st.toggle("beside", half); st.toggle("aside", half && !!ui.side); st.toggle("slim", half && innerWidth - rd < 470); st.toggle("rslim", half && rd < 400);
  if (was !== rd) { ui.seating = true; dispatchEvent(new Event("resize")); ui.seating = false; if (now) paintPages(); }
  drawHands(); reader.relay();
}
async function openBook(id) {
  const bk = books.get(id); if (!bk || (ui.modal && sheet.hidden) || opening || swapping) return;
  if (!sheet.hidden) shutSheet(); activeDoc()?.blur(); pick(null); toggleFormat(false); if (notesOpen() && !broad()) openNotes(false, pageInView() % 2);
  keep(id); prefs.set("lendo", id); const p = reader.open(bk); seat(); await p;
}
function shutBookView() { reader.close(); prefs.set("lendo", ""); seat(); }
function hideBook() { say(""); if (reader.split()) { shutBookView(); return; } reader.hide(); prefs.set("lendo", ""); seat(); }
async function toNotebook(id) {
  if (!covered()) return jump(id);
  hideBook(); if (now?.id === id) return; if (book.state === "shut") return openNotebook(id); return jump(id);
}
const target = () => ({ i: pageInView(), name: pages.nb?.name });
const noteReady = () => { if (ui.read) { say("Os cadernos estão no modo leitura.", 6000, "voltar a escrever", () => readOnly(false)); return false; } if (inking()) { say("Toque em “pronto” na escrita à mão antes de colar algo do livro.", 5000); return false; } if (now && book.state === "open" && pages.ready) return true; say("Abra um caderno primeiro: o trecho vai para a página em que ele estiver.", 6000); return false; };
const landed = (i, what) => say(`${what} na página ${i + 1} de “${pages.nb.name}”.`, 6000, covered() ? "ver" : "", () => { hideBook(); });
reader.initReader({ say, back: () => (reader.split() ? shutBookView() : hideBook()), has: () => !!now, ready: noteReady,
  split() { if (!now) return say("Abra um caderno primeiro, para ficar ao lado do livro."); prefs.set("lado", !reader.split()); seat(); },
  quote(t, src) { if (!noteReady()) return false; const i = quote(t, src, target().i); if (i < 0) return false; landed(i, "Trecho colado"); return true; },
  async clip(f, cap) { const i = await clip(f, cap, target().i); if (i < 0) say("Não consegui colar o recorte. Tente de novo."); else landed(i, "Recorte colado"); },
  fetch: (bk) => fetchBook(bk) });
addEventListener("resize", () => { if (!ui.seating && reader.shown()) seat(); });
function fetchBook(as = null) {                              // the picker of files; as: a book known here whose file is not
  const f = make("input"); f.type = "file"; f.accept = "application/pdf,.pdf"; f.multiple = !as; f.hidden = true; document.body.append(f);
  f.onchange = async () => {
    const all = [...f.files]; f.remove(); let last = null; if (!all.length) return;
    for (const [k, x] of all.entries()) { say(`Guardando ${all.length > 1 ? `${k + 1} de ${all.length}: ` : ""}“${x.name}”…`, 0); const r = await reader.bring(x, (id) => books.get(id), as, (k) => say(`Guardando “${x.name}”… ${Math.round(k * 100)}%`, 0)); if (r.bad) { say(r.bad, 9000); last = null; break; } last = r.rec; books.set(last.id, last); }
    if (!last) return; say(""); if (!sheet.hidden) shutSheet(); if (all.length > 1) return library(); if (reader.reading() === last.id) reader.close(); openBook(last.id);
  };
  f.oncancel = () => f.remove(); f.click();
}
async function library() {
  if (ui.modal) return; ui.modal++; const slip = make("div", "slip books"), btn = (t, cls, fn) => { const b = make("button", cls, t); b.type = "button"; b.onclick = fn; return b; };
  sheetIn.replaceChildren(slip); sheet.hidden = false; sheet.scrollTop = 0;
  const paint = async () => {
    const has = await reader.here().catch(() => new Set()), all = [...books.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")); if (!slip.isConnected) return;
    slip.replaceChildren(make("h2", "", "Livros"), ...(all.length ? all.map((bk) => {
      const r = make("div", "bk"), go = btn("", "bgo", () => openBook(bk.id)), im = make("img"), w = make("span"), more = btn("opções", "quiet", () => options(bk, r, has.has(bk.id))), at = prefs.get("lido." + bk.id, null); im.alt = ""; if (/^data:image\//.test(bk.th || "")) im.src = bk.th;
      w.append(make("b", "", bk.name), make("small", "", !has.has(bk.id) ? "falta o arquivo neste aparelho" : at ? `página ${at.p + 1} de ${bk.n}` : `${bk.n} páginas`)); go.append(im, w); r.append(go, more); return r;
    }) : [make("p", "", "Traga seus livros em PDF para ler aqui, ao lado dos cadernos.")]), make("p", "fine", "O arquivo fica só neste aparelho: traga o mesmo PDF em cada um. A página em que você parou e as marcas passam sozinhas de um para o outro."));
    const g = make("div", "go"); g.append(btn("trazer um PDF", "main", () => fetchBook()), btn("fechar", "quiet", shutSheet)); slip.append(g);
  };
  const options = (bk, r, has) => {
    const f = make("input"), g = make("div", "go"); f.value = bk.name; f.maxLength = 90; f.setAttribute("aria-label", "Nome do livro");
    const done = () => { const v = f.value.trim(); if (v && v !== bk.name) { const n = { ...bk, name: v }; books.set(bk.id, n); store.saveBook(n); reader.rename(n); drawHands(); } paint(); };
    f.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") done(); if (e.key === "Escape") paint(); };
    const sure = (text, yes, fn) => { g.replaceChildren(make("b", "", text), btn(yes, "danger", async () => { try { await fn(); } catch { say("Não consegui agora. Tente de novo."); } drawHands(); paint(); }), btn("não", "quiet", paint)); };
    g.append(btn("pronto", "quiet", done), has ? btn("tirar o arquivo daqui", "quiet", () => sure("Tirar só o arquivo deste aparelho? As marcas ficam.", "sim, tirar", async () => { if (reader.reading() === bk.id) shutBookView(); await reader.dropFile(bk.id); })) : btn("trazer o arquivo", "quiet", () => fetchBook(bk)),
      btn("apagar o livro", "danger", () => sure("Apagar o livro e todas as marcas dele, em todos os aparelhos? O PDF original não é tocado.", "sim, apagar", async () => { if (reader.reading() === bk.id) shutBookView(); await reader.dropFile(bk.id); books.delete(bk.id); await store.destroyBook(bk.id); })));
    r.classList.add("edit"); r.replaceChildren(f, g); f.focus();
  };
  await paint();
}
$("booksOpen").onclick = library;
function watchLibrary() {
  let first = true;
  store.watchBooks((rows) => {
    const was = JSON.stringify([...books.values()]), next = new Map(rows.filter((b) => b.name).map((b) => [b.id, store.isPending("livros/" + b.id) && books.has(b.id) ? books.get(b.id) : b]));
    for (const [id, b] of books) if (!next.has(id)) { if (store.isPending("livros/" + id)) next.set(id, b); else if (!first) { if (reader.reading() === id) shutBookView(); reader.dropFile(id).catch(() => {}); } }      // thrown away on another device
    books = next; for (const b of books.values()) reader.rename(b); $("booksOpen").hidden = false;
    if (first) { first = false; const id = prefs.get("lendo", ""); if (books.has(id)) setTimeout(() => openBook(id), 50); }
    if (JSON.stringify([...books.values()]) !== was) drawHands();
  });
}
async function jump(id) {                                     // the open book is another one at once, at the page it was left
  if (book.state !== "open" || ui.modal || opening || swapping || grabbed || now?.id === id || !find(id)) return false;
  swapping = true;
  try {
    const n = find(id); try { await loadArt(cover(n.cover)); } catch { say("Não consegui carregar esse caderno. Confira a conexão."); return false; }
    activeDoc()?.blur(); pick(null); toggleFormat(false);
    if (notesOpen()) { closing = true; openNotes(false, pageInView() % 2); closing = false; }
    prefs.set("at." + now.id, pageInView());
    await settled(); if (book.state !== "open") return false;
    plain(); rest(); setReady(false); store.flush(); now.off?.();
    attach(n, prefs.get("at." + id, null) ?? (Number.isInteger(n.mark) ? n.mark : null));
    desk(); place(); draw(); if (broad()) { lanes(true); paintPages(); }
    tabsBack(id); return true;
  } finally { swapping = false; }
}
function arrive(rows, sure, saved, slow) {
  whenIdle(() => {
    if (!now) return;
    for (const r of rows) if (!store.isPending("folhas/" + r.id) || !pages.map.has(r.id)) {
      const had = pages.map.get(r.id);
      if (!had || (r.u || 0) > (had.u || 0) && (r.html !== had.html || JSON.stringify(r.pics) !== JSON.stringify(had.pics))) pages.map.set(r.id, { ...r, pics: r.pics || [], html: r.html || "" });
    }
    const here = new Set(rows.map((r) => r.id));
    if (sure) for (const id of pages.map.keys()) if (!here.has(id) && !store.isPending("folhas/" + id)) pages.map.delete(id);
    if (sure && now.first) {
      now.first = false; clearTimeout(slow); if ($("say").textContent.startsWith("Buscando")) say("");
      if (saved == null && lastFilled() >= 0) { book.pan = panAim = lastFilled() % 2; show(latest()); }
      setReady(true);
    }
    sync();
  });
}
let closing = false;                                         // the column comes back as it was with the next notebook
async function closeNotebook() {
  if (book.state !== "open" || ui.modal || closing) return;
  closing = true; try { await shutBook(); } finally { closing = false; }
}
async function shutBook() {
  activeDoc()?.blur(); pick(null); const slip = book.slip || book.wide; toggleFormat(false); if (notesOpen()) openNotes(false, pageInView() % 2); if (slip) await wait(380);
  prefs.set("at." + now.id, pageInView());
  await settled(); await fit(); await settled(); plain();
  rest(); setReady(false); desk(); place();
  store.flush();
  const id = now.id;
  if (!(await close(piled() ? { to: 0.52, ms: broad() ? 340 : 560, landing: () => toPile(id) } : {}))) return;
  now.off?.(); now = null;
  if (broad() && !swapping) lanes(false);
  desk();
}
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!sheet.hidden) return shutSheet();
  if (ui.modal) return;
  if (notesOpen()) openNotes(false, pageInView() % 2); else if (picked()) pick(null); else if (activeDoc()) activeDoc().blur(); else if (zoomed()) fit(); else if (!broad()) closeNotebook();
});
// A click on the desk closes the book, but only a plain click that both starts and ends clear of it; while writing, it only puts the pen down.
const clearOfBook = (x, y) => { const b = geometry().book, pad = phone() ? 2 : b.w * 0.03; return x < b.x - pad || x > b.x + b.w + pad || y < b.y - pad || y > b.y + b.h + pad; };
let deskDown = null;
addEventListener("pointerdown", (e) => { deskDown = book.state === "open" && e.button === 0 && !activeDoc() && !picked() && clearOfBook(e.clientX, e.clientY) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; }, true);
$("desk").addEventListener("click", (e) => {
  const d = deskDown; deskDown = null;
  if (book.state !== "open" || ui.modal || !d || turning() || broad() || ui.rd) return;      // on a wide screen the pile is right there: a stray click closes nothing
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6 && performance.now() - d.t < 700) closeNotebook();
});
initRibbon({
  page: () => pageInView(), pan: panTo,
  go() { if (markSpread() >= 0) whenIdle(() => { flipTo(markSpread()); panTo(pages.nb.mark % 2, 620); }); },
  mark(i) {
    if (i === undefined) return setMark(pages.nb.mark);
    setMark(i);
    say(i === null ? "Fita solta. O caderno abre onde você parou." : `Fita na página ${i + 1}. O caderno vai abrir aqui.`, 3500);
  },
});
addEventListener("cad-spread", () => { buttons(); if (!turning()) drawTabs(); });
pages.flags = flags;
document.body.classList.toggle("can-ink", INKDEV);
initInk({
  has: (i) => i >= 0 && i < spreadCount() * 2, rule: () => flat.dataset.rule, hand: () => flat.style.getPropertyValue("--hand"),
  leaf(i) { if (i >> 1 !== pages.spread) show(i >> 1); return elAt(i); },
  read: (i) => inkAt(i)?.k || [], say, letters,
  words() {                                                  // what this notebook and the book beside it talk about: it helps to read a doubtful word
    const t = [...pages.map.values()].map((p) => textOf(p.html)).concat(pages.nb?.name || "", (pages.nb?.tabs || []).map((x) => x.t || ""), reader.vocab()).join(" ").normalize("NFC");
    return [...new Set(t.match(/\p{L}[\p{L}\p{N}]{3,}/gu) || [])].map((w) => (w.slice(1) === w.slice(1).toLowerCase() ? w.toLowerCase() : w)).slice(0, 20000);
  },
  save(i, k) { const fresh = !pageAt(i) || (!inkAt(i) && k.length > 0); putInk(i, k); if (fresh) clearHistory(); },        // undoing the typing must not take away a page the pen made
  opened(on, i) { pwa.hold(on); if (on) return say(""); store.flush(); sync(); drawTabs(); buttons(); lookAt(i); book.pan = panAim = i % 2; draw(); },
});
initTabs({ page: () => pageInView(), pan: panTo, say, save: setTabs, synced: () => !!pwa.connected(),
  goto,
  opened(on) {
    if (broad()) { $("tool-tabs").classList.toggle("on", on); if (on) setCol("tabs"); else if (!closing && want.col === "tabs") setCol(""); return; }
    if (on && !document.body.classList.contains("bar-side")) plain(); $("tool-tabs").classList.toggle("on", on); if (on) toggleFormat(false); makeRoom(on && document.body.classList.contains("bar-side")); } });

function goto(i) {                                          // from the column straight to a page
  if (book.state !== "open" || ui.modal) return;
  activeDoc()?.blur(); pick(null); lookAt(i);
  if (zoomed()) return turnTo(i - pageInView());
  whenIdle(() => { flipTo(i >> 1); lookAt(i); if (phone()) panTo(i % 2, 620); });
  if (ui.rd && ui.side && !columns().col) beside("");       // it lay over the notebook: out of the way once a page is chosen
}
function beside(m) {
  if (notesOpen()) openNotes(false, pageInView() % 2);
  setSide(m); document.body.classList.toggle("aside", !!m); ui.seating = true; dispatchEvent(new Event("resize")); ui.seating = false; reader.relay(); paintPages();
}
function showCol(m) {                                       // the column: the pages, the sticky tabs, or put away
  if (book.state !== "open" || ui.modal) return;
  if (ui.rd) return beside(m);
  if (m === "tabs") return notesOpen() ? null : whenIdle(() => { if (!notesOpen()) openNotes(true); });   // a page may still be going over
  if (notesOpen()) { closing = true; openNotes(false, pageInView() % 2); closing = false; }
  setCol(m);
}
initSide({ go: goto, show: showCol });
onClose((d) => zoomed() && (turnTo(d), true));
initZoom({
  leaf(i) { activeDoc()?.blur(); pick(null); if (i >> 1 !== pages.spread) show(i >> 1); lookAt(i); panRun++; book.pan = panAim = i % 2; },
  // what a finger may still take hold of while the page is close: the writing it is in, a picture already chosen, tabs, the ribbon, the tools
  kept: (e) => !!e.target.closest(".tab, .flag, .picbar, .grip, #tailHit, #ribHit, button") || !!(picked() && e.target.closest(".pic")?.dataset.id === picked()) || (!!e.target.closest(".doc") && (e.pointerType === "mouse" || e.target.closest(".doc") === activeDoc())),
  changed(on) { const b = $("tool-zoom"); b.classList.toggle("on", on); b.lastChild.textContent = on ? "inteira" : "zoom"; },
});

// ---------------------------------------------------------------- a notebook's own slip: new, or changing one
function shutSheet() { if (sheet.hidden) return; sheet.hidden = true; sheetIn.replaceChildren(); ui.modal--; }
sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target === sheetIn) { sheet.dispatchEvent(new Event("away")); shutSheet(); } });
function choices(label, items, get, set, dress2) {
  const r = make("div", "row"), v = make("div", "vals");
  const paint = () => { for (const b of v.children) { const on = b.dataset.v === get(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); } };
  for (const [val, text] of items) { const b = make("button", dress2 ? "sw" : "opt", dress2 ? "" : text); b.type = "button"; b.dataset.v = val; dress2?.(b, val, text); b.onclick = () => { set(val); paint(); }; v.append(b); }
  r.append(make("span", "", label), v); paint();
  return r;
}
function settings(id) {
  if (ui.modal || turning()) return;
  activeDoc()?.blur(); pick(null);
  const isNew = !id, inHand = now?.id === id && !isNew, page = inHand ? pageInView() : 0;
  const used = alive().map((n) => n.cover), free = Object.keys(COVERS).find((c) => !used.includes(c)) || "black";
  const n = isNew ? { id: store.newId(), name: "", cover: free, font: "Mansalva", rule: "dots", pages: [], created: new Date().toISOString(), trash: null } : { ...find(id) };
  const view = make("div", "show"), slip = make("div", "slip");
  const redraw = () => requestAnimationFrame(() => { const S = view.clientWidth; const l = lying({ ...n, name: n.name || "sem nome" }, S); l.style.cssText = `position:absolute;inset:0`; view.replaceChildren(l); });
  let dirty = false;
  const touch = () => { dirty = true; redraw(); };
  const row = make("div", "row"), lab = make("label", "", "nome"), inp = make("input");
  inp.id = "nbName"; lab.htmlFor = "nbName"; inp.maxLength = 28; inp.value = n.name; inp.placeholder = "ideias, objetivos, 2027…"; inp.autocomplete = "off"; inp.spellcheck = false;
  inp.oninput = () => { n.name = inp.value.trim(); touch(); };
  row.append(lab, inp);
  const letterRow = () => {                                 // the letter in use; a tap opens all of them right below it
    const r = make("div", "row faced"), v = make("div", "vals"), b = make("button", "opt on", ""), all = letters((f) => { n.font = f; touch(); say1(); open(false); }, () => n.font);
    const say1 = () => { b.textContent = nick(n.font); b.style.fontFamily = family(n.font); b.setAttribute("aria-label", "Letra " + n.font + ". Trocar"); };
    const open = (y) => { all.hidden = !y; b.setAttribute("aria-expanded", y); if (y) all.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
    b.type = "button"; b.id = "nbFont"; b.onclick = () => open(all.hidden); say1(); open(false);
    v.append(b, all); r.append(make("span", "", "letra"), v); return r;
  };
  const go = make("div", "go"), main = make("button", "main", isNew ? "criar caderno" : "pronto"), back = make("button", "quiet", "cancelar");
  main.type = back.type = "button";
  const finish = async () => {
    if (!isNew && !dirty) return shutSheet();
    n.name ||= "sem nome";
    const cur = inHand ? { ...pages.nb } : find(id), rec = isNew ? n : { ...cur, name: n.name, cover: n.cover, font: n.font, rule: n.rule };
    list = isNew ? [...list, rec] : list.map((x) => (x.id === id ? rec : x));
    store.saveNotebook(rec); shutSheet();
    if (!inHand) { desk(isNew ? rec.id : ""); if (isNew && broad()) takeDown(rec.id); return; }
    const grew = isLarge(rec) && !isLarge(cur); pages.nb = rec; dress(rec); stamp(); desk(); sync();
    if (grew && broad() && (want.pile || want.col) && innerWidth < 1300) say("Na folha grande a letra fica pequena com as colunas abertas.", 9000, "esconder as colunas", () => { if (want.col) showCol(""); setPile(0); });
    if (cover(rec.cover) !== book.color) whenIdle(async () => { try { await loadArt(cover(rec.cover)); } catch { say("Essa capa não carregou."); } });
  };
  main.onclick = finish; back.onclick = shutSheet;
  sheet.addEventListener("away", () => { if (!isNew && !sheet.hidden) finish(); }, { once: true });
  inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); finish(); } };
  go.append(main, back);
  const had = n.pages.some(Boolean), hint = make("p", "fine", had ? "Vale para as páginas novas. As já escritas ficam como estão, para o texto não sair de perto das fotos e dos traços." : "Cabe o dobro de texto, com a letra menor em relação à folha."); hint.hidden = !had && !isLarge(n);
  slip.append(make("h2", "", isNew ? "Um caderno novo" : "Este caderno"), row,
    choices("capa", Object.entries(COVERS).map(([k, v]) => [k, v[1]]), () => cover(n.cover), (v) => { n.cover = v; touch(); fetchArt(v).catch(() => {}); }, (b, v, t) => { b.style.setProperty("--c", COVERS[v][0]); b.title = "capa " + t; b.setAttribute("aria-label", "Capa " + t); }),
    choices("folha", Object.entries(RULES), () => ruled(n), (v) => { n.rule = v + (isLarge(n) ? "-g" : ""); dirty = true; }),
    choices("tamanho", [["", "normal"], ["-g", "grande"]], () => (isLarge(n) ? "-g" : ""), (v) => { n.rule = ruled(n) + v; dirty = true; hint.hidden = !v && !had; }), hint,
    letterRow());
  slip.append(go);
  if (!isNew && alive().length > 1) {                       // the same as holding and carrying it, for the keyboard and for who prefers a button
    const r = make("div", "row"), s = make("span", "spot"), a = make("button", "quiet", piled() ? "subir" : "antes"), b = make("button", "quiet", piled() ? "descer" : "depois");
    const show = () => { const all = alive(), i = all.findIndex((x) => x.id === id); s.textContent = `${i + 1}º de ${all.length}`; a.disabled = !i; b.disabled = i === all.length - 1; };
    const go1 = (d) => { moveTo(id, alive().findIndex((x) => x.id === id) + d); desk(); show(); };
    a.type = b.type = "button"; s.setAttribute("aria-live", "polite"); a.onclick = () => go1(-1); b.onclick = () => go1(1); show();
    r.append(make("span", "", "lugar"), a, s, b); slip.insertBefore(r, go);
  }
  if (!isNew) {
    const extra = make("div", "extra go"), btn = (t, cls, fn) => { const b = make("button", cls, t); b.type = "button"; b.onclick = fn; return b; };
    if (inHand) {
      extra.append(btn(`arrancar a página ${page + 1}`, "quiet", () => { shutSheet(); tearPage(page); }),
        ...(canGrow(page) ? [btn(`passar a página ${page + 1} para a folha grande`, "quiet", () => { shutSheet(); growPage(page); })] : []),
        btn(`pôr folha em branco antes da ${page + 1}`, "quiet", () => { shutSheet(); slipPage(page); }));
    }
    extra.append(btn("baixar uma cópia", "quiet", () => exportBook(n.id)), btn("jogar fora", "danger", async () => {
      shutSheet();
      if (inHand) await closeNotebook();
      const rec = { ...find(n.id), trash: new Date().toISOString() }, undo = () => { const r = { ...find(n.id), trash: null }; list = list.map((x) => (x.id === r.id ? r : x)); store.saveNotebook(r); desk(r.id); };
      list = list.map((x) => (x.id === rec.id ? rec : x)); store.saveNotebook(rec); desk();
      say(`“${rec.name}” foi para a lixeira.`, 8000, "desfazer", undo);
    }));
    slip.append(extra);
  }
  ui.modal++; sheetIn.replaceChildren(view, slip); sheet.hidden = false; sheet.scrollTop = 0; redraw();
  if (isNew && !matchMedia("(pointer: coarse)").matches) inp.focus();
}
function bin() {
  if (ui.modal) return;
  const slip = make("div", "slip"), draw2 = () => {
    const gone = list.filter((n) => n.trash);
    if (!gone.length) { shutSheet(); return; }
    slip.replaceChildren(make("h2", "", "Lixeira"), make("p", "", "Ficam aqui até você apagar de vez."), ...gone.map((n) => {
      const r = make("div", "gone"), a = make("button", "quiet", "trazer de volta"), b = make("button", "danger", "apagar de vez"); a.type = b.type = "button";
      a.onclick = () => { const rec = { ...n, trash: null }; list = list.map((x) => (x.id === n.id ? rec : x)); store.saveNotebook(rec); shutSheet(); desk(n.id); };
      b.onclick = () => {
        const yes = make("button", "danger", "sim, apagar"), no = make("button", "quiet", "não"); yes.type = no.type = "button";
        r.replaceChildren(make("b", "", `Apagar “${n.name}” com tudo que está escrito? Não dá para desfazer.`), yes, no);
        no.onclick = draw2;
        yes.onclick = async () => { yes.disabled = true; try { await store.destroyNotebook(n); list = list.filter((x) => x.id !== n.id); desk(); } catch { say("Não consegui apagar agora. Tente de novo."); } draw2(); };
      };
      r.append(make("b", "", n.name), a, b); return r;
    }), (() => { const g = make("div", "go"), c = make("button", "main", "fechar"); c.type = "button"; c.onclick = shutSheet; g.append(c); return g; })());
  };
  ui.modal++; sheetIn.replaceChildren(slip); sheet.hidden = false; draw2();
}

// ---------------------------------------------------------------- the copy in the private repository, and the backup file
const NET = { off: "só neste aparelho", ok: "sincronizado", busy: "sincronizando…", bad: "sem sincronizar" };
const clock = (t) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function netWord() { $("cloud").textContent = NET[pwa.net.state] + (pwa.net.state === "ok" && pwa.net.last ? " às " + clock(pwa.net.last) : ""); $("cloud").classList.toggle("bad", pwa.net.state === "bad"); $("cloudWhy")?.replaceChildren(pwa.net.why || (pwa.net.state === "off" ? "" : $("cloud").textContent)); }
pwa.watchNet(netWord);
async function cloud() {
  if (ui.modal || store.isLocal()) return;
  const slip = make("div", "slip"), key = pwa.connected() ? null : await pwa.rastroKey();
  if (ui.modal) return;
  const btn = (t, cls, fn) => { const b = make("button", cls, t); b.type = "button"; b.onclick = fn; return b; };
  const why = make("p"), extra = make("div", "extra go"), go = make("div", "go"); why.id = "cloudWhy"; why.setAttribute("role", "status");
  slip.append(make("h2", "", "Seus cadernos"));
  if (pwa.connected()) {
    slip.append(make("p", "", `Guardados neste aparelho e no seu repositório privado ${pwa.connected()}.`), why);
    go.append(btn("sincronizar agora", "main", () => pwa.sync()), btn("fechar", "quiet", shutSheet));
    extra.append(btn("desconectar", "danger", async (e) => {
      if (!e.target.dataset.sure) { e.target.dataset.sure = 1; const w = pwa.waiting(); e.target.textContent = w ? `sim, desconectar (${w} ainda não subiram)` : "sim, desconectar"; return; }
      await pwa.disconnect(); shutSheet(); say("Desconectado. Os cadernos continuam neste aparelho.");
    }));
  } else {
    slip.append(make("p", "", "Por enquanto só existem neste aparelho. Conecte ao seu repositório privado do GitHub para vê-los no celular, no iPad e no computador."));
    const field = (label, id, type, v, ph) => { const r = make("div", "row"), l = make("label", "", label), i = make("input"); l.htmlFor = i.id = id; i.type = type; i.value = v; i.placeholder = ph; i.autocomplete = "off"; i.autocapitalize = "off"; i.spellcheck = false; r.append(l, i); return [r, i]; };
    const [r1, repo] = field("lugar", "ghRepo", "text", "pinheirofms777-web/rastro-dados", "dono/repositório"), [r2, tok] = field("chave", "ghTok", "password", "", "github_pat_…");
    const join = async (a, b) => { for (const x of slip.querySelectorAll("button")) x.disabled = true; why.replaceChildren("Conectando…"); const bad = await pwa.connect(a, b); for (const x of slip.querySelectorAll("button")) x.disabled = false; if (bad) return why.replaceChildren(bad); shutSheet(); say("Conectado. Seus cadernos sobem sozinhos daqui em diante."); };
    if (key) slip.append(btn("usar a conexão do Rastro", "main", () => join(key.repo, key.tok)));
    slip.append(r1, r2, why); go.append(btn("conectar", key ? "quiet" : "main", () => join(repo.value, tok.value)), btn("fechar", "quiet", shutSheet));
    tok.onkeydown = (e) => { if (e.key === "Enter") join(repo.value, tok.value); };
  }
  const file = make("input"); file.type = "file"; file.accept = ".json,application/json"; file.hidden = true; file.id = "restore";
  file.onchange = async () => { const f = file.files[0]; file.value = ""; if (!f) return; const n = await pwa.restore(f).catch(() => -1); shutSheet(); say(n < 0 ? "Esse arquivo não é um backup dos Cadernos." : n ? `${n} ${n === 1 ? "caderno trazido" : "cadernos trazidos"} do backup.` : "Nada novo nesse backup.", 6000); };
  extra.prepend(btn("salvar backup", "quiet", async () => { if (await give(await pwa.backup(), `cadernos-${new Date().toLocaleDateString("sv")}.json`)) say("Backup salvo."); }), btn("abrir backup", "quiet", () => file.click()));
  slip.append(go, extra, file, make("small", "ver", "app " + pwa.VER));
  ui.modal++; sheetIn.replaceChildren(slip); sheet.hidden = false; sheet.scrollTop = 0; netWord();
}

// ---------------------------------------------------------------- a copy to keep: one file any browser opens and prints
async function give(blob, filename) {                        // on a phone the share sheet, elsewhere a plain download
  const f = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === "AbortError") return false; }
  }
  const a = make("a"), u = URL.createObjectURL(blob); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  return true;
}
async function exportBook(id) {
  say("Montando a cópia…", 0);
  try {
    const n = find(id), map = now?.id === id ? pages.map : new Map((await store.readPages(id)).map((p) => [p.id, p])), ink = new Map((await store.readInk(id)).map((r) => [r.id, r.k]));
    const doc = document.implementation.createHTMLDocument(n.name), css = doc.createElement("style");
    css.textContent = `body{max-width:680px;margin:40px auto;padding:0 20px;font:18px/1.5 Georgia,serif;color:#1d2440;background:#fbf6e8}section{border-top:1px dashed #bbb;padding:20px 0;white-space:pre-wrap;break-inside:avoid}h1{color:#9c2f28}small{color:#9c2f28;display:block}figure{margin:14px 0}img{max-width:100%}font[size="7"]{font-size:1.9em}font[size="5"]{font-size:1.3em}font[size="1"]{font-size:.8em}`;
    const meta = doc.createElement("meta"); meta.setAttribute("charset", "utf-8"); doc.head.prepend(meta); doc.head.append(css);
    const h = doc.createElement("h1"); h.textContent = n.name; doc.body.append(h);
    for (const [i, pid] of n.pages.entries()) {
      const p = map.get(pid); if (!filled(p) && !ink.get(pid)?.length) continue;
      const s = doc.createElement("section"), w = doc.createElement("small"); w.textContent = `página ${i + 1} · ${new Date(p.at).toLocaleDateString("pt-BR")}`;
      s.append(w, doc.importNode(clean(p.html), true));
      const k = ink.get(pid);
      if (k?.length) { const c = make("canvas"), f = doc.createElement("figure"), im = doc.createElement("img"); await inkFonts(k); drawInk(c, k); im.src = c.toDataURL("image/png"); im.alt = "escrita à mão"; f.append(im); s.append(f); }
      for (const pic of p.pics || []) {
        try {
          const b = await (await fetch(store.srcOf(pic.src))).blob(), f = doc.createElement("figure"), im = doc.createElement("img"), c = doc.createElement("figcaption");
          im.src = await new Promise((r) => { const q = new FileReader(); q.onload = () => r(q.result); q.readAsDataURL(b); }); c.textContent = pic.cap || ""; f.append(im, c); s.append(f);
        } catch { /* that picture is left out */ }
      }
      doc.body.append(s);
    }
    say(await give(new Blob(["<!DOCTYPE html>" + doc.documentElement.outerHTML], { type: "text/html" }), (n.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "caderno") + ".html") ? "Cópia pronta." : "");
  } catch { say("Não deu para baixar a cópia."); }
}

// ---------------------------------------------------------------- start
initEdit({ close: () => (broad() ? setPile(!want.pile) : closeNotebook()), col: () => showCol((ui.rd ? ui.side : want.col === "pages") ? "" : "pages"), settings: () => settings(now?.id), books: library, read: () => readOnly(!ui.read), stuck: () => drawTabs(), tabs: () => { if (broad() && notesOpen()) showCol(""); else if (broad()) showCol("tabs"); else openNotes(); }, ink: openInk, lettering() { if (notesOpen() && !broad()) openNotes(false, pageInView() % 2); }, ribbon: () => (markSpread() === pages.spread ? tuckRibbon() : layRibbon()), pan: (v) => panTo(v), say,
  changed: (nb) => { list = list.map((x) => (x.id === nb.id ? nb : x)); } });
const byAge = (a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : a.id < b.id ? -1 : 1);
const device = prefs.get("aparelho", "") || (() => { const d = (/iPhone/.test(navigator.userAgent) ? "iphone" : INKDEV || /iPad/.test(navigator.userAgent) ? "ipad" : "mac") + "-" + Math.random().toString(36).slice(2, 7); prefs.set("aparelho", d); return d; })();
guard.watch({ ver: pwa.VER, spin: spinning, keep: (l) => store.saveLog(device, l),
  stuck: () => (guard.held() ? "" : ribbonLive() ? "fita" : ["hand", "free", "wheel"].includes(airborne()) ? "folha" : document.body.classList.contains("sliding") ? "divisoria" : ""),
  free() { dropIt(); land(); if (document.body.classList.contains("sliding")) { document.body.classList.remove("sliding"); reader.slide(false); seat(); } if (book.state === "open") { sync(); draw(); } buttons(); } });
// On a wide screen a book is always open, so a new version waits for a minute without a touch; it reopens at the same page.
let touched = -60000; for (const n of ["pointerdown", "keydown", "wheel"]) addEventListener(n, () => { touched = performance.now(); }, { capture: true, passive: true });
if (prefs.get("ler", false)) readOnly(true, true);
window.__cad = { book, pages, ui, turn: turnDebug, store, goCaret, pose(v) { book.t = v; book.state = v >= 1 ? "open" : v > 0 ? "moving" : "shut"; draw(); }, get list() { return list; } };
if (!window.__localDb) pwa.install(() => !ui.modal && !inAir && !carry && !opening && !swapping && ((book.state === "shut" && !reader.shown()) || (document.hidden && reader.shown() && !activeDoc()) || (!reader.shown() && broad() && book.state === "open" && !activeDoc() && !inking() && performance.now() - touched > 60000)));
await metaReady;
document.fonts?.ready.then(() => { if (book.state === "shut") desk(); });
say("Trazendo seus cadernos…", 0);
const late = setTimeout(() => say("Está demorando para achar seus cadernos. Confira a conexão.", 0), 10000);
if (!(await store.start())) { clearTimeout(late); say("Este navegador não deixa guardar os cadernos. Saia do modo privado e abra de novo.", 0); }
else watchLibrary(), store.watchOrder((ids) => {
  if (ids.join() === order.join()) return;
  order = ids; const was = list.map((n) => n.id).join(); list = [...list].sort(byPlace);
  if (list.map((n) => n.id).join() !== was && book.state !== "moving" && !inAir && !carry) desk();
}), store.watchNotebooks((rows, sure) => {
  if (sure && !ready) { ready = true; clearTimeout(late); setTimeout(() => { const a = alive(); if (broad() && !now && !ui.modal && a.length) openNotebook((find(prefs.get("last", "")) && !find(prefs.get("last", "")).trash ? prefs.get("last", "") : a[0].id), { fly: true }); }, 60); say(""); netWord(); $("cloud").hidden = false; }
  const old = new Map(list.map((n) => [n.id, n])), was = JSON.stringify(list);
  const next = rows.map((r) => (old.has(r.id) && (store.isPending("cadernos/" + r.id) || (old.get(r.id).u || 0) > (r.u || 0)) ? old.get(r.id) : { ...r, name: String(r.name || "sem nome"), pages: Array.isArray(r.pages) ? r.pages : [], tabs: (Array.isArray(r.tabs) ? r.tabs : []).filter((t) => t && Number.isInteger(t.p) && t.p >= 0), created: String(r.created || "") }));
  for (const n of list) if (store.isPending("cadernos/" + n.id) && !next.some((x) => x.id === n.id) && !rows.some((r) => r.id === n.id)) next.push(n);
  list = next.sort(byPlace);
  if (JSON.stringify(list) === was && tiles.children.length) return;
  if (now) { const n = find(now.id); if (n && !store.isPending("cadernos/" + n.id) && (["name", "font", "rule"].some((k) => n[k] !== pages.nb[k]) || n.pages.join() !== pages.nb.pages.join() || (n.mark ?? null) !== (pages.nb.mark ?? null) || JSON.stringify(n.tabs || []) !== JSON.stringify(pages.nb.tabs || []))) whenIdle(() => { if (now?.id === n.id) { pages.nb = n; dress(n); stamp(); sync(); buttons(); drawTabs(); draw(); } }); }
  if (book.state !== "moving" && !inAir && !carry) desk();
  const warm = [...new Set(alive().map((n) => cover(n.cover)))];
  (window.requestIdleCallback || setTimeout)(async () => { for (const c of warm) await fetchArt(c).catch(() => {}); warmSpin().catch(() => {}); });
}, () => { clearTimeout(late); say("Perdi a conexão com seus cadernos. Reabra esta página.", 0); });
