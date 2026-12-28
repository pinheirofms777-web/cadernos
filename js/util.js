export const $ = (id) => document.getElementById(id);
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
export const ui = { modal: 0, rd: 0, side: "", read: false };       // read: the notebooks are only being read, nothing in them changes
// modal: something is over the diary (zoom, add animation, a dialog): pages stay put
export const sineInOut = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
// The next picture, or a quarter of a second if the system draws none: an animation always comes to its end.
export function soonest(fn) { let done = false; const go = () => { if (done) return; done = true; clearTimeout(k); cancelAnimationFrame(r); fn(performance.now()); }, r = requestAnimationFrame(go), k = setTimeout(go, 250); return () => { done = true; clearTimeout(k); cancelAnimationFrame(r); }; }
export const frame = () => new Promise((r) => requestAnimationFrame(r));
// Under 700px wide the diary is laid out for a phone: one page at a time.
// With a book of the shelf beside it (ui.rd, the width that one takes) the notebook has the width of a phone, and is laid out as on one.
// Given room enough there it shows both its pages.
export const SIDE = 210;                                       // the list of pages beside it, when that is out (ui.side)
export const half = () => innerWidth - ui.rd - (ui.rd && ui.side ? SIDE : 0);
export const phone = () => innerWidth < 700 || (ui.rd > 0 && half() < 640);
// A computer or an iPad on its side: the pile and the pages stay beside the book.
export const broad = () => innerWidth >= 820 && innerWidth > innerHeight && !ui.rd && prefs.get("broad", true);
export const deviceWord = () => (phone() || matchMedia("(pointer: coarse)").matches ? "device" : "computer");
export const coarse = () => matchMedia("(pointer: coarse)").matches;
// What the system keeps of the top of the page (css --top): nothing is laid out there.
let above = -1; addEventListener("resize", () => { above = -1; }, true);
export const topGap = () => (above < 0 ? (above = $("edge").offsetHeight) : above);
export const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Small per-viewer conveniences only (position, look). Never the wins themselves.
export const prefs = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("cad." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cad." + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// Run fn(k) with k going 0 to 1 over ms, by elapsed time, so a throttled or hidden window catches up cleanly.
export function tween(ms, fn) {
  return new Promise((done) => {
    const t0 = performance.now();
    const step = () => {
      const k = clamp((performance.now() - t0) / ms);
      try { fn(k); } catch (e) { reportError(e); }              // one bad picture must not stop the rest
      if (k < 1) soonest(step); else done();
    };
    step();
  });
}
