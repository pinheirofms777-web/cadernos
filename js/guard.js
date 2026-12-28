// What keeps the app from standing still. A drag here ends when the system says that the finger or the pencil has left; now and then
// an iPad never says it (the pencil taken over by the system's own handwriting, a window being moved), and whatever was held stayed held for good.
// Here every pointer that is down is followed, and one that has gone without a word is given the end it lacked: the same "pointercancel"
// the system would have sent, so that each part cleans up after itself. This file has to be loaded before the others.
// The rest is a short log of what went wrong, without any of what is written in the notebooks.
import { prefs, ui } from "./util.js";

const down = new Map();                                      // id -> { type, target, t: last sign of it }
const trail = []; let keepLog = null, VER = "";
const label = (t) => { const b = t?.closest?.("button, [id]"); return b ? b.id || [...b.classList].join(".") || b.tagName : t?.nodeName || "?"; };
export function note(k, d = "") {
  const l = prefs.get("diario", []), last = l.at(-1), e = { t: Date.now(), v: VER, k, d: String(d).slice(0, 400), a: trail.slice(-6).join(" > ") };
  if (last && last.k === k && last.d === e.d && e.t - last.t < 60000) { last.n = (last.n || 1) + 1; last.t = e.t; } else l.push(e);
  prefs.set("diario", l.slice(-40)); keepLog?.(l.slice(-40));
}
function lost(id, why) {
  const p = down.get(id); if (!p) return; down.delete(id);
  const e = new PointerEvent("pointercancel", { pointerId: id, pointerType: p.type, bubbles: true, cancelable: true }), held = ui.modal || document.querySelector("#turn.on") || document.body.classList.contains("sliding");
  (p.target?.isConnected ? p.target : document.body).dispatchEvent(e); if (held) note("dedo sem fim", `${why} ${p.type} ${label(p.target)}`);
}
const all = (why, type) => { for (const [id, p] of [...down]) if (!type || p.type === type) lost(id, why); };
addEventListener("pointerdown", (e) => {
  if (!e.isTrusted && !e.pointerType) return;
  if (down.has(e.pointerId)) lost(e.pointerId, "de novo"); if (e.isPrimary) all("outro", e.pointerType);      // the first of its kind: no other of that kind can still be down
  down.set(e.pointerId, { type: e.pointerType, target: e.target, t: performance.now() }); trail.push(label(e.target)); if (trail.length > 12) trail.shift();
}, true);
addEventListener("gotpointercapture", (e) => { const p = down.get(e.pointerId); if (p) p.target = e.target; }, true);
addEventListener("pointermove", (e) => { const p = down.get(e.pointerId); if (!p) return; if (e.isTrusted && e.pointerType !== "touch" && e.buttons === 0 && !e.pressure) { if ((p.off = (p.off || 0) + 1) > 2) lost(e.pointerId, "no ar"); return; } p.off = 0; p.t = performance.now(); }, true);
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (e) => down.delete(e.pointerId), true);
for (const n of ["touchend", "touchcancel"]) addEventListener(n, (e) => { if (e.touches.length) return; const t = performance.now(); setTimeout(() => { for (const [id, p] of [...down]) if (p.type !== "mouse" && p.t <= t) lost(id, "toque"); }, 80); }, { capture: true, passive: true });
addEventListener("blur", () => all("janela")); document.addEventListener("visibilitychange", () => { if (document.hidden) all("fundo"); });

export const held = () => down.size > 0;

// ---------------------------------------------------------------- once a second and a half: is anything held that nobody holds?
const shown = (id) => { const e = document.getElementById(id); return !!e && !e.hidden; };
let odd = 0, beat = performance.now();
export function watch(api) {
  VER = api.ver; keepLog = api.keep; const old = prefs.get("vivo", null);
  if (old && !old.ok) note("fechou preso", `${old.d || ""} depois de ${old.a || "?"}`);
  setInterval(() => {
    const t = performance.now(), gap = t - beat; beat = t; if (document.hidden) return;
    if (gap > 5000 && gap < 600000) note("parou", Math.round(gap / 100) / 10 + " s");
    for (const [id, p] of [...down]) if (p.type !== "mouse" && t - p.t > 8000) lost(id, "parado");
    const n = ["ribbon", "sheet", "ink", "zoom"].filter(shown).length + (api.spin() ? 1 : 0); odd = ui.modal > n || api.stuck() ? odd + 1 : 0;
    if (odd >= 4) { note("solto", `modal ${ui.modal} de ${n} ${api.stuck() || ""}`); ui.modal = Math.min(ui.modal, n); api.free(); odd = 0; }
    prefs.set("vivo", { ok: !ui.modal && !odd, d: `modal ${ui.modal} ${n}`, a: trail.slice(-4).join(" > ") });
  }, 1500);
  document.addEventListener("visibilitychange", () => { beat = performance.now(); prefs.set("vivo", { ok: true }); }); addEventListener("pagehide", () => prefs.set("vivo", { ok: true }));
}
addEventListener("error", (e) => { if (e.message) note("erro", `${e.message} ${(e.filename || "").split("/").pop()}:${e.lineno}`); });
addEventListener("unhandledrejection", (e) => note("erro", `${e.reason?.message || e.reason || "?"} ${(String(e.reason?.stack || "").match(/[\w-]+\.js[^\s)]*/) || [""])[0]}`));
