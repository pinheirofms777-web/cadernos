// The book as an object: rendered frames while it lifts off the desk, then a flat CSS book whose cover swings.
// One pose function, t 0 (shut on the desk) to 1 (open, filling the stage).
import { $, clamp, lerp, easeInOutCubic, sineInOut, tween, phone, topGap, broad, ui, SIDE } from "./util.js";

const FRAMES = 20;

export const book = {
  meta: null, color: null, name: "", frames: [],
  rest: { x: 0, y: 0 },                  // top-left of the shut book's box
  size: 250,                             // the box it lifts from: its place among the notebooks on the desk
  slip: 0,                               // 1 when the lettering slip lies beside the book and it makes room
  tabs: false, wide: 0, onDraw: null,    // tabs: some stick out past the pages and need room; wide: 1 when a small screen shows the whole book
  shift: 0, frozen: 0,                   // while writing: moved up clear of the keyboard; the height the page had before it
  pan: 1,                                // on a phone, which page is in view: 0 the left one, 1 the right one
  zoom: { k: 1, cx: 0.5, cy: 0.5 }, live: "",     // how close the page is, and which point of the book is in the middle; live: the stretch while fingers move
  pile: 1, col: 0,                       // on a wide screen, how far out the pile and the column of pages are
  t: 0, state: "shut",                   // shut | moving | open
  hoverStart: 0,                         // 1 when the motion began from the hovered pose
};

const el = { book: $("book"), lift: $("lift"), flat: $("flat"), leaf: $("leaf"), dim: $("dim"),
             tailShut: $("tailShut"), tailOpen: $("tailOpen"), desk: $("desk"),
             stamp: $("stamp"), stampFlat: $("stampFlat") };

// The notebook's name on the cover. The renders are blank there; the name is drawn into the quad each frame
// reports, so it tilts with the book. A CSS matrix3d that carries a w x h box onto four points (TL, TR, BR, BL).
export const SW = 500, SH = 90;
export function quad(p) {
  const s = [[0, 0], [SW, 0], [SW, SH], [0, SH]], M = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = s[i], [X, Y] = p[i];
    M.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X], [0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  for (let c = 0; c < 8; c++) {                                 // Gaussian elimination
    let r = c;
    for (let i = c + 1; i < 8; i++) if (Math.abs(M[i][c]) > Math.abs(M[r][c])) r = i;
    [M[c], M[r]] = [M[r], M[c]];
    for (let i = 0; i < 8; i++) if (i !== c) { const k = M[i][c] / M[c][c]; for (let j = c; j < 9; j++) M[i][j] -= k * M[c][j]; }
  }
  const h = M.map((row, i) => row[8] / row[i]);
  return `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,1)`;
}
export function press(e, name) {
  e.textContent = name;
  e.style.fontSize = "62px";
  const w = e.scrollWidth;
  if (w > SW) e.style.fontSize = Math.floor((62 * SW) / w) + "px";
}
export function stamp() { for (const e of [el.stamp, el.stampFlat]) press(e, book.name); }
let shown = -1;

// decode() can hang while the window is hidden (it is during install), so never wait on it alone.
async function image(src) {
  const im = new Image();
  im.draggable = false;
  await new Promise((ok, bad) => { im.onload = ok; im.onerror = () => bad(new Error("missing " + src)); im.src = src; });
  await Promise.race([im.decode().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
  return im;
}

export const metaReady = fetch("art/out/meta.json").then((r) => r.json()).then((m) => (book.meta = m));
const art = new Map();                                          // colour -> its decoded frames, kept for the visit
export function fetchArt(color) {
  if (!art.has(color)) {
    const base = `art/out/${color}`, jobs = ["open", "cover", "open-plain"].map((n) => image(`${base}-${n}.webp`));
    const p = Promise.all([...Array(FRAMES).keys()].map((i) => image(`${base}-lift-${String(i).padStart(2, "0")}.webp`)).concat(jobs))
      .then((all) => ({ frames: all.slice(0, FRAMES), flat: all.slice(FRAMES) }));
    p.catch(() => art.delete(color));
    art.set(color, p);
  }
  return art.get(color);
}
export async function loadArt(color) {
  const base = `art/out/${color}`;
  const [meta, { frames }] = await Promise.all([metaReady, fetchArt(color)]);
  for (const f of frames) f.style.visibility = "";
  book.meta = meta; book.color = color; book.frames = frames;
  el.lift.replaceChildren(...el.lift.querySelectorAll(".ctabs"), ...frames, el.stamp);
  el.stamp.className = el.stampFlat.className = "stamp " + color;
  stamp();
  shown = -1;
  const abs = (f) => `url("${new URL(f, document.baseURI).href}")`;
  el.desk.style.setProperty("--open", abs(`${base}-open.webp`));
  el.desk.style.setProperty("--cover", abs(`${base}-cover.webp`));
  el.desk.style.setProperty("--plain", abs(`${base}-open-plain.webp`));
  const O = meta.open, C = meta.cover, pc = (v) => (v * 100).toFixed(3) + "%";
  el.desk.style.setProperty("--gx", pc(O.leftPage.x + O.leftPage.w));
  el.desk.style.setProperty("--gx-r", pc(1 - (O.leftPage.x + O.leftPage.w)));
  el.desk.style.setProperty("--bb", pc(O.book.y + O.book.h));
  el.desk.style.setProperty("--bb-r", pc(1 - (O.book.y + O.book.h)));
  el.desk.style.setProperty("--pb", pc(O.leftPage.y + O.leftPage.h));          // where the pages end, just inside the cover
  el.desk.style.setProperty("--pb-r", pc(1 - (O.leftPage.y + O.leftPage.h)));
  el.desk.style.setProperty("--cb", pc(C.closed.y + C.closed.h));
  el.desk.style.setProperty("--cb-r", pc(1 - (C.closed.y + C.closed.h)));
  draw();
}

// Everything that depends on the stage size.
export const BAR = 56;                                          // px kept for the tools when they lie along the top
export function columns() {
  if (ui.rd) return { p: 0, c: SIDE, pile: 0, col: ui.side && innerWidth - ui.rd - SIDE >= 330 ? SIDE : 0 };      // beside a book: only the list of pages, and over the notebook when there is no room next to it
  const b = broad(), p = b ? (innerWidth < 1200 ? 168 : 196) : 0, c = b ? (innerWidth < 1200 ? 216 : 256) : 0;
  return { p, c, pile: p * book.pile, col: c * book.col };
}
export function geometry(near = book.zoom) {
  const lanes = columns(), X = lanes.pile + lanes.col, T = topGap() + (ui.tabs || 0), w = innerWidth - X - ui.rd, h = (book.frozen || innerHeight) - T, O = book.meta.open, C = book.meta.cover;
  const mid = (b) => b.x + b.w / 2;
  let H = Math.min(h * 1.05, (w * 0.94) / 0.74 / 1.5), W = 1.5 * H, oL = (w - W) / 2, oT = (h - H) / 2;
  const poke = book.tabs ? 0.05 : 0, bw = O.book.w + poke;      // what the tabs add to the book's width
  if (book.tabs && !phone() && (w - O.book.w * W) / 2 >= 74) { W = Math.min(W, (w - 152) / bw); H = W / 1.5; oL = (w - W) / 2; oT = (h - H) / 2; }
  const side = !phone() && !broad() && !ui.rd && (w - O.book.w * W) / 2 >= 74;        // room for the tools beside the book
  if (side && book.slip) {
    const from = 330, W2 = Math.min(W, (w - from - 14) / bw), room = w - from - 14, W1 = lerp(W, W2, book.slip);
    oL = lerp(oL, Math.max((w - W2) / 2, from + Math.min(0, room - bw * W2) - (O.book.x - poke / 2) * W2), book.slip); W = W1; H = W / 1.5; oT = (h - H) / 2;
  }
  if (!side) {
    const room = h - BAR - 16;
    const one = book.tabs ? w - 34 : w * 0.93;                  // a phone's page, less the strip its tabs stand in
    W = Math.min(phone() ? one / O.rightPage.w : (w * 0.96) / bw, (1.5 * room) / 0.84);
    if (phone()) W = Math.max(W, Math.min(945, one / O.rightPage.w));   // never so small that iOS zooms in on the writing
    H = W / 1.5;
    // a phone shows one page, which fills the width; the book slides under the window
    const lean = phone() && book.tabs ? Math.max(0, 29 - (w - O.leftPage.w * W) / 2) : 0;
    oL = phone() ? w / 2 - lerp(mid(O.leftPage), mid(O.rightPage), book.pan) * W + lerp(lean, -lean, book.pan) : (w - W) / 2;
    oT = BAR + Math.max(0, (room - 0.84 * H) / 2) - 0.047 * H;
  }
  if (!side && book.wide) {                                     // the whole book, small, over the slip that lists its tabs
    const W0 = Math.min((w * 0.98) / (O.book.w + 0.1), (1.5 * (h - BAR) * 0.46) / 0.84), k = book.wide;
    W = lerp(W, W0, k); H = W / 1.5; oL = lerp(oL, (w - W0) / 2, k); oT = lerp(oT, BAR + 6 - 0.05 * (W0 / 1.5), k);
  }
  // brought close: the point asked for goes to the middle, as far as the edges of the book allow
  const view = { x0: side ? lerp(78, 326, book.slip) : 0, x1: w, y0: side ? 0 : BAR, y1: h }, k = near.k;
  if (k > 1) {
    const one = phone(), B = one ? (book.pan >= 0.5 ? O.rightPage : O.leftPage) : { x: O.book.x - poke / 2, y: O.book.y, w: bw, h: O.book.h };
    const along = (at, size, b, n, v0, v1, m0, m1, c) => {      // the middle is that of the view itself, the same cx and cy are read back from; the margins only hold the edges
      const lo = v0 + m0, hi = v1 - m1, far = n * size * k, l = (v0 + v1) / 2 + (b - c) * size * k;
      return (far > hi - lo ? clamp(l, hi - far, lo) : clamp(at + (b + n / 2) * size - far / 2, lo, hi - far)) - b * size * k;
    };
    const px = one && book.tabs ? 32 : 12;
    oL = along(oL, W, B.x, B.w, view.x0, view.x1, px, px, near.cx); oT = along(oT, H, B.y, B.h, view.y0, view.y1, 10, 14, near.cy); W *= k; H *= k;
  }
  const cx = ((view.x0 + view.x1) / 2 - oL) / W, cy = ((view.y0 + view.y1) / 2 - oT) / H;
  const slide0 = w / 2 - (oL + (O.leftPage.x + O.leftPage.w - 0.007 - C.closed.x) * W + mid(C.closed) * W);     // slid so the shut book is centred
  oL += X; view.x0 += X; view.x1 += X; oT += book.shift + T; view.y0 += T + book.shift; view.y1 += T + book.shift;
  const gx = O.leftPage.x + O.leftPage.w;
  const dx = (gx - 0.007 - C.closed.x) * W;                    // shut-cover image, its spine on the gutter (over the ribbon)
  const px = (b) => ({ x: oL + b.x * W, y: oT + b.y * H, w: b.w * W, h: b.h * H });
  return { W, H, oL, oT, dx, slide0, mid: X + w / 2, side, k, cx, cy, view, book: px(O.book), left: px(O.leftPage), right: px(O.rightPage) };
}

export function pose(t) {
  const g = geometry(), L = book.meta.lift, C = book.meta.cover;
  const p = t >= 1 ? 1 : easeInOutCubic(clamp(t / 0.52));
  const f = t >= 1 ? 1 : sineInOut(clamp((t - 0.42) / 0.58));
  const i = Math.round(Math.min(1, p / 0.9) * (FRAMES - 1));
  const k = book.hoverStart * (1 - clamp(p / 0.3));             // leave the hovered pose smoothly
  const s0 = L[0].unit * book.size * (1 + 0.035 * k);
  const s1 = L[FRAMES - 1].unit * g.W;                          // same camera and field of view as the flat cover
  const c0 = { x: book.rest.x + L[0].cx * book.size, y: book.rest.y + L[0].cy * book.size - 4 * k };
  const c1 = { x: g.oL + g.dx + C.cx * g.W + g.slide0, y: g.oT + C.cy * g.H };
  const arc = Math.sin(Math.PI * p) * 0.04 * g.H;
  const S = s0 * Math.pow(s1 / s0, p);
  const size = S / L[i].unit;
  const cx = lerp(c0.x, c1.x, p) - g.slide0 * f, cy = lerp(c0.y, c1.y, p) - arc;
  return { g, p, f, i, k, arc, size, left: cx - L[i].cx * size, top: cy - L[i].cy * size,
           flat: p >= 1 ? 1 : clamp((p - 0.9) / 0.1) };       // exactly 1 at the end, or a second book lingers
}

export function draw() {
  if (!book.meta) return;
  const q = pose(book.t), g = q.g;
  if (q.i !== shown) {
    if (shown >= 0) book.frames[shown].style.visibility = "hidden";
    book.frames[q.i].style.visibility = "visible";
    shown = q.i;
  }
  const s = el.book.style;
  s.left = q.left + "px"; s.top = q.top + "px"; s.width = s.height = q.size + "px";
  s.display = q.flat >= 1 ? "none" : "";                        // the flat book lies exactly over frame 19 by then
  el.lift.style.rotate = q.k ? `${-q.k}deg` : "";
  const L = book.meta.lift[q.i].stamp, C = book.meta.cover.stamp;
  if (L) el.stamp.style.transform = quad(L.map(([x, y]) => [x * q.size, y * q.size]));
  if (C) el.stampFlat.style.transform = quad(C.map(([x, y]) => [x * g.W, y * g.H]));
  const fs = el.flat.style;
  fs.left = g.oL + "px"; fs.top = g.oT + "px"; fs.width = g.W + "px"; fs.height = g.H + "px";
  fs.transform = book.live || `translate(${g.slide0 * (1 - q.f)}px, ${-q.arc}px)`;
  fs.opacity = q.flat; fs.visibility = q.flat > 0 ? "visible" : "hidden";
  fs.setProperty("--dx", g.dx + "px");
  fs.setProperty("--U", g.W / 100 + "px"); fs.setProperty("--u", g.W / 100 + "px");                      // everything on the pages is sized in these
  el.leaf.style.transform = `rotateY(${-180 * q.f}deg)`;
  el.leaf.style.setProperty("--shade", (1 - Math.sin(Math.PI * q.f) * 0.3).toFixed(3));
  el.tailShut.style.opacity = 1 - clamp(q.f / 0.22);
  el.flat.style.setProperty("--tail", clamp((q.f - 0.5) / 0.4));
  book.onDraw?.(q, g);
  el.dim.style.opacity = 0.72 * q.p; el.dim.classList.toggle("fade", book.t === 0);
  document.body.classList.toggle("is-open", book.state === "open");
  document.body.classList.toggle("is-shut", book.state === "shut");
  document.body.classList.toggle("bar-side", g.side); document.body.classList.toggle("near", g.k > 1);
}

async function run(to, ms) {
  const from = book.t;
  book.state = "moving";
  el.book.classList.add("busy");
  await tween(ms, (k) => { book.t = lerp(from, to, k); draw(); });
  book.t = to;
}

export async function open({ hovered = false, ms = 1000, from = 0 } = {}) {   // from: 0.52 when it is already held up, shut, before you
  if (book.state !== "shut") return false;
  book.t = from; ms *= 1 - from * 0.8;
  book.hoverStart = hovered ? 1 : 0;
  await run(1, ms);
  book.state = "open"; book.hoverStart = 0;
  draw();
  return true;
}

// to: 0.52 stops with the book shut and facing front, still held up; landing() then carries it to its place in the pile.
export async function close({ ms = 850, to = 0, landing = null } = {}) {
  if (book.state !== "open") return false;
  book.hoverStart = 0;                                          // always land on the resting rect
  await run(to, ms);
  if (landing) { const done = landing(); book.t = 0; draw(); await done; }
  book.state = "shut";
  el.book.classList.remove("busy");
  draw();
  return true;
}

