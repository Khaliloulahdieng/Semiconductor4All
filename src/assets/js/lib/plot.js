// Canvas plotting, ported from the SiPh MZM test bench (same option names), plus
// log x axes, filled areas, text labels and a small legend.
export const C = {};
const KEYS = ["ink", "muted", "line", "edge", "grid", "opt", "opt2", "rf", "dc", "heat", "ph", "ok", "bad", "panel", "sunk", "e", "h",
  "t-cmos", "t-phot", "t-rf", "t-pwr",
  "m-si", "m-n", "m-p", "m-np", "m-pp", "m-ox", "m-box", "m-poly", "m-metal", "m-ge", "m-trap", "m-hr", "m-clad"];
export function readColors() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of KEYS) C[k] = cs.getPropertyValue("--" + k).trim();
  return C;
}

export function niceStep(r) {
  if (!(r > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(r)));
  const f = r / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}
export function fmt(v) {
  const a = Math.abs(v);
  if (a < 1e-12) return "0";
  const r = +v.toPrecision(3);
  return a >= 1e5 || a < 0.01 ? r.toExponential() : String(r);
}
const sup = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
const pow10 = (e) => (e === 0 ? "1" : e === 1 ? "10" : "10" + String(e).split("").map((ch) => sup[ch]).join(""));

// Size a canvas to its CSS box at device pixel ratio; returns {c, w, h} or null if not laid out.
export function fitCanvas(cv) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return null;
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

/**
 * plot(canvas, {series:[{x,y,color,w,dash,alpha,fill,segs,label}], xmin,xmax,ymin,ymax,xlog,ylog,
 *   xlabel,ylabel,hlines,vlines,hbands,vbands,points:[{x,y,color,label}],labels:[{x,y,text,color,align}],cursor,legend})
 * Returns {X,Y,c,m} so callers can draw extra marks in data coordinates.
 */
export function plot(cv, o) {
  const fit = fitCanvas(cv);
  if (!fit) return null;
  const { c, w, h } = fit;
  const small = h < 100;
  const m = { l: small ? 6 : 50, r: small ? 6 : 12, t: small ? 6 : 20, b: small ? 6 : 22 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
  let { xmin, xmax, ymin, ymax } = o;
  if (xmin === undefined || xmax === undefined) {
    let lo = Infinity, hi = -Infinity;
    for (const s of o.series) for (const pr of s.segs || [[s.x, s.y]]) for (const v of pr[0]) if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (xmin === undefined) xmin = lo;
    if (xmax === undefined) xmax = hi;
  }
  if (ymin === undefined || ymax === undefined) {
    let lo = Infinity, hi = -Infinity;
    for (const s of o.series) for (const pr of s.segs || [[s.x, s.y]]) {
      const ys = pr[1];
      for (let i = 0; i < ys.length; i++) { const v = ys[i]; if (isFinite(v) && (!o.ylog || v > 0)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    }
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < 1e-12) { const e = Math.max(1e-3, Math.abs(hi) * 0.1); hi += e; lo -= e; }
    if (o.ylog) { if (ymin === undefined) ymin = lo / 3; if (ymax === undefined) ymax = hi * 3; }
    else { const pad = (hi - lo) * 0.1; if (ymin === undefined) ymin = lo - pad; if (ymax === undefined) ymax = hi + pad; }
  }
  const ly = !!o.ylog, lx = !!o.xlog;
  const Ly0 = ly ? Math.log10(ymin) : 0, Ly1 = ly ? Math.log10(ymax) : 0, Lx0 = lx ? Math.log10(xmin) : 0, Lx1 = lx ? Math.log10(xmax) : 0;
  const X = lx ? (x) => m.l + (Math.log10(Math.max(x, xmin * 1e-3)) - Lx0) / (Lx1 - Lx0) * pw : (x) => m.l + (x - xmin) / (xmax - xmin) * pw;
  const Y = ly ? (y) => m.t + ph - (Math.log10(Math.max(y, ymin * 1e-3)) - Ly0) / (Ly1 - Ly0) * ph : (y) => m.t + ph - (y - ymin) / (ymax - ymin) * ph;
  c.font = '10px "IBM Plex Mono", ui-monospace, monospace';
  c.lineWidth = 1;
  if (!small) {
    c.strokeStyle = C.grid; c.fillStyle = C.muted; c.textAlign = "center"; c.textBaseline = "top";
    if (lx) {
      for (let e = Math.ceil(Lx0 - 1e-9); e <= Lx1 + 1e-9; e++) { const px = Math.round(X(Math.pow(10, e))) + 0.5; c.beginPath(); c.moveTo(px, m.t); c.lineTo(px, m.t + ph); c.stroke(); c.fillText(pow10(e), px, m.t + ph + 5); }
    } else {
      const xs = o.xstep || niceStep((xmax - xmin) / 5);
      for (let k = Math.ceil(xmin / xs - 1e-9); k * xs <= xmax + xs * 1e-6; k++) { const v = k * xs, px = Math.round(X(v)) + 0.5; c.beginPath(); c.moveTo(px, m.t); c.lineTo(px, m.t + ph); c.stroke(); c.fillText(fmt(v), px, m.t + ph + 5); }
    }
    c.textAlign = "right"; c.textBaseline = "middle";
    if (ly) {
      const span = Ly1 - Ly0, st = span > 9 ? 2 : 1;
      for (let e = Math.ceil(Ly0 - 1e-9); e <= Ly1 + 1e-9; e += 1) { const py = Math.round(Y(Math.pow(10, e))) + 0.5; c.beginPath(); c.moveTo(m.l, py); c.lineTo(m.l + pw, py); c.stroke(); if (e % st === 0) c.fillText(pow10(e), m.l - 5, py); }
    } else {
      const ys = o.ystep || niceStep((ymax - ymin) / 4);
      for (let k = Math.ceil(ymin / ys - 1e-9); k * ys <= ymax + ys * 1e-6; k++) { const v = k * ys, py = Math.round(Y(v)) + 0.5; c.beginPath(); c.moveTo(m.l, py); c.lineTo(m.l + pw, py); c.stroke(); c.fillText(fmt(v), m.l - 5, py); }
    }
    c.textBaseline = "alphabetic"; c.textAlign = "left"; c.fillText(o.ylabel || "", 4, 12);
    // a long x label is squeezed rather than drawn over the y label
    c.textAlign = "right"; if (o.xlabel) c.fillText(o.xlabel + " →", w - m.r, 12, Math.max(40, w - m.r - 12 - c.measureText(o.ylabel || "").width));
  }
  c.save(); c.beginPath(); c.rect(m.l, m.t, pw, ph); c.clip();
  // text that starts (or, with align "right", ends) at x, moved sideways when the plot edge would cut it
  const inPlot = (text, x, y, align = "left") => {
    const tw = c.measureText(text).width, x0 = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
    c.textAlign = "left"; c.fillText(text, Math.max(m.l + 2, Math.min(x0, m.l + pw - tw - 2)), y);
  };
  for (const b of o.hbands || []) { c.globalAlpha = b.a || 0.1; c.fillStyle = b.color; const y0 = Y(b.y0), y1 = Y(b.y1); c.fillRect(m.l, Math.min(y0, y1), pw, Math.abs(y1 - y0)); c.globalAlpha = 1; }
  const yTag = o.legend ? m.t + ph - 13 : m.t + 3; // names of bands and vertical lines leave the top row to the legend
  for (const b of o.vbands || []) {
    c.globalAlpha = b.a || 0.12; c.fillStyle = b.color; const x0 = X(b.x0), x1 = X(b.x1);
    c.fillRect(Math.min(x0, x1), m.t, Math.max(2, Math.abs(x1 - x0)), ph); c.globalAlpha = 1;
    if (b.label && !small) { c.fillStyle = C.muted; c.font = '10px "IBM Plex Mono", monospace'; c.textBaseline = "top"; inPlot(b.label, (x0 + x1) / 2, yTag, "center"); }
  }
  for (const l of o.hlines || []) {
    c.strokeStyle = l.color; c.lineWidth = l.w || 1; c.setLineDash(l.dash || [4, 3]); const py = Y(l.y);
    c.beginPath(); c.moveTo(m.l, py); c.lineTo(m.l + pw, py); c.stroke(); c.setLineDash([]);
    if (l.label) { c.fillStyle = l.color; c.font = '10px "IBM Plex Mono", monospace'; c.textAlign = "right"; c.textBaseline = "bottom"; c.fillText(l.label, m.l + pw - 4, py - 2); }
  }
  for (const l of o.vlines || []) {
    c.strokeStyle = l.color; c.lineWidth = l.w || 1; c.setLineDash(l.dash || [4, 3]); const px = X(l.x);
    c.beginPath(); c.moveTo(px, m.t); c.lineTo(px, m.t + ph); c.stroke(); c.setLineDash([]);
    if (l.label) { c.fillStyle = l.color; c.font = '10px "IBM Plex Mono", monospace'; c.textBaseline = "top"; const over = px + 5 + c.measureText(l.label).width > m.l + pw; inPlot(l.label, over ? px - 3 : px + 3, yTag, over ? "right" : "left"); }
  }
  for (const s of o.series) {
    const arr = s.segs || [[s.x, s.y]];
    if (s.fill) {
      c.fillStyle = s.fill; c.globalAlpha = s.fillAlpha || 0.15;
      for (const [xs, ys] of arr) {
        if (!xs.length) continue;
        const base = s.fillTo === undefined ? (ly ? ymin : Math.max(ymin, Math.min(0, ymax))) : s.fillTo;
        c.beginPath(); c.moveTo(X(xs[0]), Y(base));
        for (let i = 0; i < xs.length; i++) c.lineTo(X(xs[i]), Y(ys[i]));
        c.lineTo(X(xs[xs.length - 1]), Y(base)); c.closePath(); c.fill();
      }
      c.globalAlpha = 1;
    }
    if (s.w === 0) continue;
    c.strokeStyle = s.color; c.lineWidth = s.w || 1.6; c.setLineDash(s.dash || []); c.globalAlpha = s.alpha || 1; c.lineJoin = "round";
    for (const [xs, ys] of arr) {
      c.beginPath(); let pen = false;
      for (let i = 0; i < xs.length; i++) {
        if (!isFinite(ys[i])) { pen = false; continue; }
        const px = X(xs[i]), py = Y(ys[i]);
        if (pen) c.lineTo(px, py); else { c.moveTo(px, py); pen = true; }
      }
      c.stroke();
    }
    c.globalAlpha = 1; c.setLineDash([]);
  }
  for (const p of o.points || []) {
    const px = X(p.x), py = Y(p.y);
    c.fillStyle = p.color; c.strokeStyle = C.panel; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(px, py - 6); c.lineTo(px + 6, py); c.lineTo(px, py + 6); c.lineTo(px - 6, py); c.closePath(); c.fill(); c.stroke();
    if (p.label) {
      c.fillStyle = p.color; c.font = '10px "IBM Plex Mono", monospace'; c.textBaseline = "bottom";
      const right = px > m.l + pw * 0.65 || px + 10 + c.measureText(p.label).width > m.l + pw;
      inPlot(p.label, right ? px - 8 : px + 8, py - 3, right ? "right" : "left");
    }
  }
  for (const t of o.labels || []) {
    c.fillStyle = t.color || C.muted; c.font = (t.bold ? "600 " : "") + '10.5px "IBM Plex Mono", monospace';
    c.textBaseline = t.base || "middle"; inPlot(t.text, X(t.x) + (t.dx || 0), Y(t.y) + (t.dy || 0), t.align);
  }
  if (o.cursor !== undefined) {
    c.strokeStyle = C.muted; c.globalAlpha = 0.6; c.lineWidth = 1; c.setLineDash([2, 3]); const px = X(o.cursor);
    c.beginPath(); c.moveTo(px, m.t); c.lineTo(px, m.t + ph); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
  }
  if (o.legend && !small) {
    c.font = '10px "IBM Plex Mono", monospace'; c.textAlign = "left"; c.textBaseline = "middle";
    let lx2 = m.l + 8, ly2 = m.t + 10;
    for (const s of o.series) {
      if (!s.label) continue;
      const tw = c.measureText(s.label).width;
      if (lx2 > m.l + 8 && lx2 + 18 + tw > m.l + pw) { lx2 = m.l + 8; ly2 += 13; } // next line when the row is full
      c.fillStyle = C.sunk; c.globalAlpha = 0.8; c.fillRect(lx2 - 3, ly2 - 6, tw + 24, 12); c.globalAlpha = 1; // readable over the curves
      c.strokeStyle = s.color; c.lineWidth = 2; c.setLineDash(s.dash || []);
      c.beginPath(); c.moveTo(lx2, ly2); c.lineTo(lx2 + 14, ly2); c.stroke(); c.setLineDash([]);
      c.fillStyle = C.ink; c.fillText(s.label, lx2 + 18, ly2);
      lx2 += 26 + tw;
    }
  }
  c.restore();
  if (!small) { c.strokeStyle = C.line; c.lineWidth = 1; c.strokeRect(m.l + 0.5, m.t + 0.5, pw - 1, ph - 1); }
  return { X, Y, c, m, pw, ph };
}

// Evenly spaced samples (inclusive) and a mapped Float64Array — tiny helpers used by every device.
export function linspace(a, b, n) { const r = new Float64Array(n); for (let i = 0; i < n; i++) r[i] = a + (b - a) * i / (n - 1); return r; }
export function logspace(a, b, n) { const r = new Float64Array(n); for (let i = 0; i < n; i++) r[i] = Math.pow(10, a + (b - a) * i / (n - 1)); return r; }
export function map(xs, f) { const r = new Float64Array(xs.length); for (let i = 0; i < xs.length; i++) r[i] = f(xs[i], i); return r; }

// ---------- CSV export ----------
// csvOf([plot options, …]) → text of a CSV file with one column per curve, headed by the axis labels.
// Curves that share the same x values share one x column; the others get their own x next to them.
const cell = (v) => {
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(+v.toPrecision(7)) : "") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const same = (a, b) => a === b || (a.length === b.length && a.every((v, i) => v === b[i]));
export function csvOf(plots) {
  const groups = []; // {x, xlabel, tag, cols: [[header, values], …]}
  for (const o of plots.filter(Boolean)) {
    const series = o.series || [];
    series.forEach((s, i) => {
      const tag = s.label || (series.length > 1 ? `curve ${i + 1}` : "");
      const name = (axis) => (tag ? `${axis} [${tag}]` : axis), ylabel = name(o.ylabel || "y");
      if (s.segs) { // eye diagrams: many short traces, told apart by a trace number
        const col = (f) => s.segs.flatMap(([xs, ys], k) => Array.from(xs, (x, j) => f(k, x, ys[j])));
        groups.push({ xlabel: o.xlabel || "x", tag, x: col((k, x) => x), cols: [[ylabel, col((k, x, y) => y)], [name("trace"), col((k) => k + 1)]] });
        return;
      }
      const g = groups.find((e) => same(e.x, s.x) && (!o.xlabel || e.xlabel === o.xlabel));
      if (g) g.cols.push([ylabel, s.y]);
      else groups.push({ xlabel: o.xlabel || "x", tag, x: s.x, cols: [[ylabel, s.y]] });
    });
  }
  const cols = groups.flatMap((g) => [[groups.length > 1 && g.tag ? `${g.xlabel} [${g.tag}]` : g.xlabel, g.x], ...g.cols]);
  const rows = [cols.map(([h]) => cell(h))];
  for (let i = 0, n = Math.max(0, ...cols.map(([, v]) => v.length)); i < n; i++) rows.push(cols.map(([, v]) => (i < v.length ? cell(v[i]) : "")));
  return rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
}
