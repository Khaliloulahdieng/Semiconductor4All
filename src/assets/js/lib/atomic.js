// "Atomic physics" view: animated cross-section (materials, lattice, dopant ions, free electrons/holes,
// depletion regions), an atom lens that magnifies the crystal under the cursor, and an energy-band
// diagram along a chosen cut line. A device supplies:
// {
//   intro, controls, presets, look:[…things to try],
//   world:{w, h}, aspect:"16/10",
//   solve(st) → S,                                  // physics, rerun when a control changes
//   scene(S, st) → {regions, depl, ions, zones, glows, arrows, labels, terminals},
//   cuts:[{id, label, a:[x,y], b:[x,y]}],
//   bands(S, st, cutId) → {x, Ec, Ev, EFn, EFp, n, p, E, regions:[{x0,x1,label}], xlabel},
//   readouts(S, st) → [[label, value, cls]],
//   foot
// }
// regions: [{x,y,w,h, mat:"si"|"ge"|"ox"|"box"|"poly"|"metal"|"sin"|"clad"|"trap"|"hr", dop:"n"|"p"|"n+"|"p+"|"i", label, fill?}]
// zones:   [{id, x,y,w,h, type:"e"|"h", dens:0..1, vx, vy, jit}]  (world units per second)
import { C, readColors, plot, fitCanvas } from "./plot.js";
import { buildPanel, decodeState, encodeState, renderRO, setPressed } from "./controls.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const FILL = { si: "m-si", ge: "m-ge", ox: "m-ox", box: "m-box", poly: "m-poly", metal: "m-metal", sin: "m-ox", clad: "m-clad", trap: "m-trap", hr: "m-hr", sic: "m-si", gan: "m-ge" };
const DOPFILL = { n: "m-n", p: "m-p", "n+": "m-np", "p+": "m-pp" };
const MATNAME = { si: "Silicon", ge: "Germanium", ox: "SiO₂ (amorphous)", box: "Buried oxide (SiO₂)", poly: "Polysilicon / metal gate", metal: "Metal", sin: "Dielectric", clad: "Oxide cladding", trap: "Trap-rich polysilicon", hr: "High-resistivity Si handle", sic: "4H-SiC", gan: "GaN" };
const crystalline = (m) => m === "si" || m === "ge" || m === "hr" || m === "sic" || m === "gan";

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const gauss = (r) => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const inside = (z, x, y) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;

// opts: { query, link(), onChange() }; `query` and `onChange` connect the controls to a shareable link (see sim.js)
export function mountAtomic(host, def, opts = {}) {
  // a device may replace the band diagram with its own views (e.g. a passive optical device)
  const VIEWS = def.views || [["bands", "Bands"], ["carriers", "Carriers"], ["field", "Field &amp; charge"]];
  // the cut and the plot are part of a shared link too, but presets and "Reset" leave them alone
  const shared = [...def.controls, { items: [
    { id: "cut", type: "seg", value: def.cuts[0].id, options: def.cuts.map((c) => [c.id, c.label]) },
    { id: "view", type: "seg", value: VIEWS[0][0], options: VIEWS },
  ] }];
  const st = decodeState(shared, opts.query, def.presets);
  st.run = !reduce;

  const bar = document.createElement("div");
  bar.className = "sim-bar";
  bar.innerHTML = `<p>${def.intro || "Move the bias controls and watch carriers, depletion regions and energy bands respond. Hover the cross-section to magnify the crystal."}</p><button type="button" data-run>${st.run ? "Pause" : "Run"}</button>`;
  host.appendChild(bar);

  const panel = buildPanel(host, def.controls, st, () => { changed(); opts.onChange?.(); }, def.presets, opts.link);

  const main = document.createElement("div");
  main.className = "atom-main";
  main.innerHTML = `
    <article class="card">
      <header><span class="chip d-ph">X-SEC</span><h2>Cross-section</h2><span class="dom">atomic view</span></header>
      <canvas class="xsec" style="--ar:${def.aspect || "16/10"}" role="img" aria-label="Device cross-section with carriers"></canvas>
      <div class="legend">
        <span><i class="dot" style="background:var(--e)"></i>free electron</span>
        <span><i class="ring"></i>hole</span>
        <span>⊕ ⊖ ionized dopant (fixed)</span>
        <span><i style="background:repeating-linear-gradient(45deg,transparent 0 3px,var(--edge) 3px 4px)"></i>depletion region</span>
        <span><i class="ln" style="background:var(--ink)"></i>cut line A→B</span>${def.legendExtra || ""}
      </div>
      <canvas class="cv lens" style="height:170px" role="img" aria-label="Magnified crystal lattice under the cursor"></canvas>
      <p class="desc lens-cap"></p>
    </article>
    <article class="card">
      <header><span class="chip d-an">${def.plotChip || "BANDS"}</span><h2>${def.plotTitle || "Energy along the cut"}</h2><span class="dom">${def.plotDom || "1D Poisson"}</span></header>
      <div class="cuts" role="group" aria-label="Cut"><span class="lbl">Cut</span>${def.cuts.map((c) => `<button type="button" data-cut="${c.id}">${c.label}</button>`).join("")}</div>
      <div class="seg" role="group" aria-label="Plot">${VIEWS.map(([v, l]) => `<button type="button" data-view="${v}">${l}</button>`).join("")}</div>
      <canvas class="bandcv" role="img" aria-label="${def.plotTitle || "Energy band diagram"}"></canvas>
      <div class="legend band-legend"></div>
      <dl class="ro"></dl>
    </article>`;
  host.appendChild(main);
  const look = document.createElement("section");
  look.className = "panel";
  look.innerHTML = `<div class="grp-h"><h2 style="font-size:19px">Things to try</h2></div><ul class="look">${(def.look || []).map((l) => `<li>${l}</li>`).join("")}</ul>` + (def.foot ? `<p class="foot" style="margin-top:8px">${def.foot}</p>` : "");
  host.appendChild(look);

  const xs = main.querySelector(".xsec"), lens = main.querySelector(".lens"), lensCap = main.querySelector(".lens-cap");
  const bcv = main.querySelector(".bandcv"), ro = main.querySelector(".ro"), bleg = main.querySelector(".band-legend");
  const runBtn = bar.querySelector("[data-run]");

  let S = null, SC = null, visible = false, raf = 0, last = 0, t = 0;
  const parts = {}; // zone id → [{x,y}]
  const R = rng(7);
  let lensPt = def.lensAt ? [...def.lensAt] : [def.world.w / 2, def.world.h / 2], lensPinned = false;

  function syncButtons() {
    main.querySelectorAll("[data-cut]").forEach((b) => setPressed(b, b.dataset.cut === st.cut));
    main.querySelectorAll("[data-view]").forEach((b) => setPressed(b, b.dataset.view === st.view));
  }
  main.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.cut) { st.cut = b.dataset.cut; syncButtons(); drawBands(); drawX(); }
    if (b.dataset.view) { st.view = b.dataset.view; syncButtons(); drawBands(); }
    opts.onChange?.();
  });
  runBtn.addEventListener("click", () => { st.run = !st.run; runBtn.textContent = st.run ? "Pause" : "Run"; kick(); });

  // world ↔ canvas mapping (letterboxed to keep the world's aspect)
  let MAP = null;
  function mapping(w, h) {
    const s = Math.min(w / def.world.w, h / def.world.h);
    const ox = (w - def.world.w * s) / 2, oy = (h - def.world.h * s) / 2;
    return { s, X: (x) => ox + x * s, Y: (y) => oy + y * s, ix: (px) => (px - ox) / s, iy: (py) => (py - oy) / s };
  }
  xs.addEventListener("pointermove", (e) => {
    if (lensPinned || !MAP) return;
    const r = xs.getBoundingClientRect();
    lensPt = [MAP.ix(e.clientX - r.left), MAP.iy(e.clientY - r.top)];
    if (!st.run || !visible) { drawX(); drawLens(); }
  });
  xs.addEventListener("click", (e) => {
    const r = xs.getBoundingClientRect();
    lensPt = [MAP.ix(e.clientX - r.left), MAP.iy(e.clientY - r.top)];
    lensPinned = !lensPinned;
    drawX(); drawLens();
  });

  function changed() { S = def.solve(st); SC = def.scene(S, st); drawAll(); }

  function syncParticles(dt) {
    const live = new Set();
    for (const z of SC.zones || []) {
      live.add(z.id);
      const area = z.w * z.h * (MAP ? MAP.s * MAP.s : 1);
      const target = Math.min(z.max || 260, Math.round(z.dens * area / (z.px || 90)));
      const arr = parts[z.id] || (parts[z.id] = []);
      while (arr.length < target) arr.push({ x: z.x + R() * z.w, y: z.y + R() * z.h });
      if (arr.length > target) arr.length = target;
      if (!dt) continue;
      // thermal random walk: z.jit is a fraction of the zone's smaller side per √s
      const jit = (z.jit ?? 0.15) * Math.min(z.w, z.h);
      for (const p of arr) {
        p.x += (z.vx || 0) * dt + gauss(R) * jit * Math.sqrt(dt);
        p.y += (z.vy || 0) * dt + gauss(R) * jit * Math.sqrt(dt);
        // drift: wrap through the zone; otherwise reflect at the walls
        if (z.vx && (p.x > z.x + z.w || p.x < z.x)) p.x = z.vx > 0 ? z.x + (p.x - z.x - z.w) % z.w : z.x + z.w - ((z.x - p.x) % z.w);
        else if (p.x < z.x) p.x = 2 * z.x - p.x; else if (p.x > z.x + z.w) p.x = 2 * (z.x + z.w) - p.x;
        if (z.vy && (p.y > z.y + z.h || p.y < z.y)) p.y = z.vy > 0 ? z.y + (p.y - z.y - z.h) % z.h : z.y + z.h - ((z.y - p.y) % z.h);
        else if (p.y < z.y) p.y = 2 * z.y - p.y; else if (p.y > z.y + z.h) p.y = 2 * (z.y + z.h) - p.y;
        p.x = Math.min(z.x + z.w, Math.max(z.x, p.x)); p.y = Math.min(z.y + z.h, Math.max(z.y, p.y));
      }
    }
    for (const k of Object.keys(parts)) if (!live.has(k)) delete parts[k];
  }

  function drawX() {
    const fit = fitCanvas(xs);
    if (!fit || !SC) return;
    const { c, w, h } = fit;
    MAP = mapping(w, h);
    const { X, Y, s } = MAP;
    // regions
    for (const r of SC.regions) {
      c.fillStyle = C[r.fill || DOPFILL[r.dop] || FILL[r.mat] || "m-si"] || "#ccc";
      c.fillRect(X(r.x), Y(r.y), r.w * s, r.h * s);
      if (crystalline(r.mat)) { // lattice dots
        c.fillStyle = C.edge; c.globalAlpha = 0.35;
        const step = 9;
        for (let px = X(r.x) + 4; px < X(r.x + r.w); px += step) for (let py = Y(r.y) + 4; py < Y(r.y + r.h); py += step) c.fillRect(px, py, 1.2, 1.2);
        c.globalAlpha = 1;
      }
      if (r.mat === "trap") { c.strokeStyle = C.muted; c.globalAlpha = 0.5; for (let px = X(r.x); px < X(r.x + r.w); px += 7) { c.beginPath(); c.moveTo(px, Y(r.y) + 2); c.lineTo(px + 3, Y(r.y + r.h) - 2); c.stroke(); } c.globalAlpha = 1; }
      c.strokeStyle = C.edge; c.lineWidth = 0.8; c.strokeRect(X(r.x) + 0.5, Y(r.y) + 0.5, r.w * s - 1, r.h * s - 1);
    }
    for (const g of SC.glows || []) {
      const gr = c.createRadialGradient(X(g.cx), Y(g.cy), 0, X(g.cx), Y(g.cy), Math.max(g.rx, g.ry) * s);
      gr.addColorStop(0, C[g.color] || g.color); gr.addColorStop(1, "transparent");
      c.save(); c.globalAlpha = g.a ?? 0.45; c.translate(X(g.cx), Y(g.cy)); c.scale(g.rx >= g.ry ? 1 : g.rx / g.ry, g.rx >= g.ry ? g.ry / g.rx : 1); c.translate(-X(g.cx), -Y(g.cy));
      c.fillStyle = gr; c.beginPath(); c.arc(X(g.cx), Y(g.cy), Math.max(g.rx, g.ry) * s, 0, Math.PI * 2); c.fill(); c.restore();
    }
    // depletion hatch
    c.save();
    for (const d of SC.depl || []) {
      c.beginPath(); c.rect(X(d.x), Y(d.y), d.w * s, d.h * s); c.save(); c.clip();
      c.fillStyle = C.panel; c.globalAlpha = 0.45; c.fillRect(X(d.x), Y(d.y), d.w * s, d.h * s); c.globalAlpha = 1;
      c.strokeStyle = C.edge; c.lineWidth = 1;
      for (let k = -h; k < w + h; k += 7) { c.beginPath(); c.moveTo(X(d.x) + k, Y(d.y)); c.lineTo(X(d.x) + k - d.h * s, Y(d.y) + d.h * s); c.stroke(); }
      c.restore();
      c.setLineDash([4, 3]); c.strokeStyle = C.ink; c.globalAlpha = 0.55; c.strokeRect(X(d.x), Y(d.y), d.w * s, d.h * s); c.setLineDash([]); c.globalAlpha = 1;
    }
    c.restore();
    // fixed ions
    c.font = '600 10px "IBM Plex Mono", monospace'; c.textAlign = "center"; c.textBaseline = "middle";
    for (const io of SC.ions || []) {
      const r2 = rng(Math.round(io.x * 13 + io.y * 7 + io.w * 3 + io.h));
      const nI = Math.min(160, Math.round((io.dens ?? 1) * io.w * io.h * s * s / 210));
      c.fillStyle = io.sign > 0 ? C.e : C.h;
      for (let k = 0; k < nI; k++) c.fillText(io.sign > 0 ? "+" : "−", X(io.x + r2() * io.w), Y(io.y + r2() * io.h));
    }
    // carriers
    for (const z of SC.zones || []) {
      const arr = parts[z.id] || [];
      if (z.type === "e") { c.fillStyle = C.e; for (const p of arr) { c.beginPath(); c.arc(X(p.x), Y(p.y), 2.4, 0, 6.283); c.fill(); } }
      else if (z.type === "h") { c.strokeStyle = C.h; c.lineWidth = 1.5; for (const p of arr) { c.beginPath(); c.arc(X(p.x), Y(p.y), 2.4, 0, 6.283); c.stroke(); } }
      else if (z.type === "ph") { c.fillStyle = C.ph; for (const p of arr) { c.beginPath(); c.arc(X(p.x), Y(p.y), 2.1, 0, 6.283); c.fill(); } }
    }
    // arrows (fields, currents)
    for (const a of SC.arrows || []) {
      const x1 = X(a.x1), y1 = Y(a.y1), x2 = X(a.x2), y2 = Y(a.y2);
      c.strokeStyle = C[a.color] || a.color || C.ink; c.fillStyle = c.strokeStyle; c.lineWidth = a.lw || 2; c.globalAlpha = a.alpha ?? 0.9;
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      const an = Math.atan2(y2 - y1, x2 - x1);
      c.beginPath(); c.moveTo(x2, y2); c.lineTo(x2 - 8 * Math.cos(an - 0.4), y2 - 8 * Math.sin(an - 0.4)); c.lineTo(x2 - 8 * Math.cos(an + 0.4), y2 - 8 * Math.sin(an + 0.4)); c.closePath(); c.fill();
      if (a.label) { c.font = '10px "IBM Plex Mono", monospace'; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(a.label, x2 + 6, y2); }
      c.globalAlpha = 1;
    }
    // region labels and terminals
    c.textBaseline = "middle";
    for (const l of SC.labels || []) {
      c.font = (l.bold ? "600 " : "") + (l.size || 11) + 'px "IBM Plex Sans", sans-serif';
      c.textAlign = l.align || "center"; c.fillStyle = C[l.color] || l.color || C.ink;
      c.strokeStyle = C.panel; c.lineWidth = 3; c.lineJoin = "round"; c.globalAlpha = 0.8; c.strokeText(l.text, X(l.x), Y(l.y)); c.globalAlpha = 1; // halo: readable over the carriers
      c.fillText(l.text, X(l.x), Y(l.y));
    }
    for (const tm of SC.terminals || []) {
      c.font = '600 11px "IBM Plex Mono", monospace'; const tw = c.measureText(tm.text).width + 12;
      const px = Math.min(Math.max(X(tm.x), tw / 2 + 1), w - tw / 2 - 1), py = Math.min(Math.max(Y(tm.y), 11), h - 11);
      c.fillStyle = C.ink; c.beginPath(); c.roundRect ? c.roundRect(px - tw / 2, py - 10, tw, 20, 4) : c.rect(px - tw / 2, py - 10, tw, 20); c.fill();
      c.fillStyle = C.panel; c.textAlign = "center"; c.fillText(tm.text, px, py + 0.5);
    }
    // cut line
    const cut = def.cuts.find((k) => k.id === st.cut);
    if (cut && cut.a[0] === cut.b[0] && cut.a[1] === cut.b[1]) {
      // a cut perpendicular to the drawing: "into the page" marker
      const px = X(cut.a[0]), py = Y(cut.a[1]);
      c.strokeStyle = C.ink; c.fillStyle = C.panel; c.lineWidth = 1.8; c.beginPath(); c.arc(px, py, 9, 0, 6.283); c.fill(); c.stroke();
      c.fillStyle = C.ink; c.beginPath(); c.arc(px, py, 2.6, 0, 6.283); c.fill();
      c.font = '600 10px "IBM Plex Mono", monospace'; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText("A→B into the page", px + 13, py);
    } else if (cut) {
      const ax = X(cut.a[0]), ay = Y(cut.a[1]), bx = X(cut.b[0]), by = Y(cut.b[1]);
      c.strokeStyle = C.ink; c.lineWidth = 1.6; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.setLineDash([]);
      for (const [px, py, tx] of [[ax, ay, "A"], [bx, by, "B"]]) { c.fillStyle = C.ink; c.beginPath(); c.arc(px, py, 8, 0, 6.283); c.fill(); c.fillStyle = C.panel; c.font = '600 10px "IBM Plex Mono", monospace'; c.textAlign = "center"; c.fillText(tx, px, py + 0.5); }
    }
    // lens marker
    c.strokeStyle = C.opt; c.lineWidth = lensPinned ? 2.4 : 1.5; c.beginPath(); c.arc(X(lensPt[0]), Y(lensPt[1]), 11, 0, 6.283); c.stroke();
    c.beginPath(); c.moveTo(X(lensPt[0]) + 8, Y(lensPt[1]) + 8); c.lineTo(X(lensPt[0]) + 15, Y(lensPt[1]) + 15); c.stroke();
  }

  // ---------- atom lens ----------
  function probe(x, y) {
    let reg = null;
    for (const r of SC.regions) if (inside(r, x, y)) reg = r;
    let e = 0, hh = 0;
    for (const z of SC.zones || []) if (inside(z, x, y)) { if (z.type === "e") e = Math.max(e, z.dens); if (z.type === "h") hh = Math.max(hh, z.dens); }
    const dep = (SC.depl || []).some((d) => inside(d, x, y));
    return { reg, e, h: hh, dep };
  }
  function drawLens() {
    const fit = fitCanvas(lens);
    if (!fit || !SC) return;
    const { c, w, h } = fit;
    const pr = probe(lensPt[0], lensPt[1]);
    const m = pr.reg ? pr.reg.mat : null, dop = pr.reg ? pr.reg.dop || "i" : "i";
    c.fillStyle = C.sunk; c.fillRect(0, 0, w, h);
    const r = rng(11);
    const T = t * 0.9;
    if (!m) { lensCap.textContent = "Outside the device."; return; }
    if (crystalline(m)) {
      const sp = 34, cols = Math.ceil(w / sp) + 1, rows = Math.ceil(h / sp) + 1, ox = (w - (cols - 1) * sp) / 2, oy = (h - (rows - 1) * sp) / 2;
      const host = m === "ge" ? "Ge" : m === "sic" ? "SiC" : m === "gan" ? "Ga" : "Si";
      const dType = dop[0] === "n" ? "n" : dop[0] === "p" ? "p" : "i";
      const dopSym = m === "sic" ? (dType === "n" ? "N" : "Al") : dType === "n" ? "P" : "B";
      const heavy = dop.endsWith("+");
      // bonds (double lines, as in textbook 2D lattice)
      c.strokeStyle = C.edge; c.lineWidth = 1;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const px = ox + i * sp, py = oy + j * sp;
        if (i < cols - 1) { c.beginPath(); c.moveTo(px, py - 2); c.lineTo(px + sp, py - 2); c.moveTo(px, py + 2); c.lineTo(px + sp, py + 2); c.stroke(); }
        if (j < rows - 1) { c.beginPath(); c.moveTo(px - 2, py); c.lineTo(px - 2, py + sp); c.moveTo(px + 2, py); c.lineTo(px + 2, py + sp); c.stroke(); }
      }
      // pick dopant sites
      const sites = [];
      const nD = dType === "i" ? 0 : heavy ? 4 : 2;
      for (let k = 0; k < nD; k++) sites.push([1 + Math.floor(r() * (cols - 2)), 1 + Math.floor(r() * (rows - 2))]);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const px = ox + i * sp, py = oy + j * sp;
        const isD = sites.some(([a, b]) => a === i && b === j);
        c.fillStyle = isD ? (dType === "n" ? C.e : C.h) : C.panel; c.strokeStyle = C.edge; c.lineWidth = 1.2;
        c.beginPath(); c.arc(px, py, 10, 0, 6.283); c.fill(); c.stroke();
        c.fillStyle = isD ? C.panel : C.muted; c.font = '600 9px "IBM Plex Mono", monospace'; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(isD ? dopSym + (dType === "n" ? "⁺" : "⁻") : host, px, py + 0.5);
      }
      // free carriers in the lens follow the local density
      const ne = Math.round(pr.e * 9 + (dType === "n" && !pr.dep ? nD * 0.6 : 0));
      const nh = Math.round(pr.h * 9 + (dType === "p" && !pr.dep ? nD * 0.6 : 0));
      for (let k = 0; k < ne; k++) {
        const bx = r() * w, by = r() * h, ph = r() * 6.28;
        const px = (bx + T * 22 * (0.6 + r())) % w, py = by + 6 * Math.sin(T * 2 + ph);
        c.fillStyle = C.e; c.beginPath(); c.arc(px, py, 3.6, 0, 6.283); c.fill();
        c.fillStyle = C.panel; c.font = '700 8px sans-serif'; c.fillText("−", px, py + 0.5);
      }
      for (let k = 0; k < nh; k++) {
        // holes hop between bond sites
        const step = Math.floor(T * 1.5 + k * 3.7);
        const i = (Math.floor(r() * cols) + step) % cols, j = Math.floor(r() * rows);
        const px = ox + i * sp + sp / 2, py = oy + j * sp - 2;
        c.strokeStyle = C.h; c.lineWidth = 2; c.beginPath(); c.arc(px, py, 3.8, 0, 6.283); c.stroke();
      }
      const words = { n: `n-type: donor atoms (${dopSym}) give one electron each to the conduction band`, p: `p-type: acceptor atoms (${dopSym}) take an electron from a bond, leaving a mobile hole`, i: "intrinsic: almost no free carriers at room temperature" };
      lensCap.textContent = `${MATNAME[m]} lattice · ${words[dType]}` + (pr.dep ? (dType === "i" ? ". Here the field sweeps out any free carrier." : ". Here the region is depleted: the dopant ions stay, their free carriers have been swept out.") : pr.e > 0.55 && dType !== "n" ? ". Here the gate/field has drawn in an electron layer (inversion)." : ".");
    } else if (m === "metal" || m === "poly") {
      const sp = 26;
      for (let i = 0; i * sp < w + sp; i++) for (let j = 0; j * sp < h + sp; j++) {
        const px = i * sp + 12, py = j * sp + 12;
        c.fillStyle = C["m-metal"]; c.strokeStyle = C.edge; c.beginPath(); c.arc(px, py, 8, 0, 6.283); c.fill(); c.stroke();
        c.fillStyle = C.ink; c.font = '600 9px "IBM Plex Mono", monospace'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("+", px, py);
      }
      for (let k = 0; k < 60; k++) { const px = (r() * w + T * 30 * (r() - 0.5) * 4 + w) % w, py = (r() * h + T * 20 * (r() - 0.5) * 4 + h) % h; c.fillStyle = C.e; c.beginPath(); c.arc(px, py, 2.4, 0, 6.283); c.fill(); }
      lensCap.textContent = `${MATNAME[m]}: positive ion cores in a sea of free electrons. Its Fermi level is set by the applied voltage.`;
    } else {
      // amorphous oxide: random Si–O network, no free carriers
      const pts = [];
      for (let k = 0; k < 46; k++) pts.push([r() * w, r() * h, r() < 0.36]);
      c.strokeStyle = C.edge; c.lineWidth = 1;
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
        const d = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
        if (d < 38 && pts[a][2] !== pts[b][2]) { c.beginPath(); c.moveTo(pts[a][0], pts[a][1]); c.lineTo(pts[b][0], pts[b][1]); c.stroke(); }
      }
      for (const [px, py, si] of pts) { c.fillStyle = si ? C.panel : C["m-pp"]; c.strokeStyle = C.edge; c.beginPath(); c.arc(px, py, si ? 8 : 5, 0, 6.283); c.fill(); c.stroke(); if (si) { c.fillStyle = C.muted; c.font = '600 8px "IBM Plex Mono", monospace'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Si", px, py); } }
      if (m === "trap") for (let k = 0; k < 7; k++) { c.strokeStyle = C.bad; c.lineWidth = 1.5; const px = r() * w, py = r() * h; c.beginPath(); c.moveTo(px - 4, py - 4); c.lineTo(px + 4, py + 4); c.moveTo(px + 4, py - 4); c.lineTo(px - 4, py + 4); c.stroke(); }
      lensCap.textContent = m === "trap" ? "Trap-rich polysilicon: grain boundaries full of defect states (×) that capture any free carrier, so this layer stays insulating." : `${MATNAME[m]}: an amorphous Si–O network (O in red). Wide band gap (~9 eV): no free carriers, it only transmits the electric field.`;
    }
    c.font = '10px "IBM Plex Mono", monospace'; c.textAlign = "left"; c.textBaseline = "top";
    const hint = lensPinned ? "lens pinned · click to release" : "hover the cross-section · click to pin", hw = c.measureText(hint).width;
    c.fillStyle = C.sunk; c.fillRect(0, 0, hw + 12, 18); c.fillStyle = C.muted; c.fillText(hint, 6, 4);
  }

  // ---------- band diagram ----------
  function drawBands() {
    if (!S) return;
    if (def.plotView) { // custom views: the device returns plot options and a legend
      const r = def.plotView(S, st, st.cut, st.view, C);
      plot(bcv, r.o); bleg.innerHTML = r.leg || ""; renderRO(ro, def.readouts(S, st));
      return;
    }
    const B = def.bands(S, st, st.cut);
    const regions = (B.regions || []).map((r, i) => ({ x0: r.x0, x1: r.x1, color: i % 2 ? C.edge : C.grid, a: i % 2 ? 0.12 : 0.0001, label: r.label }));
    let o, leg;
    if (st.view === "bands") {
      const ser = [
        { x: B.x, y: B.Ec, color: C.ink, w: 2, label: "Ec" },
        { x: B.x, y: B.Ev, color: C.ink, w: 2, label: "Ev" },
        { x: B.x, y: B.EFn, color: C.e, w: 1.4, dash: [5, 3], label: "EFn" },
        { x: B.x, y: B.EFp, color: C.h, w: 1.4, dash: [2, 3], label: "EFp" },
      ];
      let lo = Infinity, hi = -Infinity;
      for (const s of ser) for (let i = 0; i < s.y.length; i++) if (isFinite(s.y[i])) { lo = Math.min(lo, s.y[i]); hi = Math.max(hi, s.y[i]); }
      if (B.clip) { lo = Math.max(lo, B.clip[0]); hi = Math.min(hi, B.clip[1]); }
      const pad = (hi - lo) * 0.08 + 0.1;
      o = { series: ser, xmin: B.x[0], xmax: B.x[B.x.length - 1], ymin: lo - pad, ymax: hi + pad, ylabel: "E (eV)", xlabel: B.xlabel, vbands: regions };
      leg = `<span><i class="ln" style="background:var(--ink)"></i>Ec, Ev band edges</span><span style="color:var(--e)"><i class="dash"></i>EFn electron quasi-Fermi</span><span style="color:var(--h)"><i class="dash"></i>EFp hole quasi-Fermi</span><span><i class="dot" style="background:var(--e)"></i>electrons in Ec</span><span><i class="ring"></i>holes in Ev</span>`;
    } else if (st.view === "carriers") {
      const cl = (a) => Float64Array.from(a, (v) => (v > 1e2 ? v : NaN));
      o = { series: [{ x: B.x, y: cl(B.n), color: C.e, w: 2, label: "n" }, { x: B.x, y: cl(B.p), color: C.h, w: 2, label: "p" }].concat(B.Nabs ? [{ x: B.x, y: cl(B.Nabs), color: C.muted, w: 1.2, dash: [4, 3], label: "|N_D − N_A|" }] : []),
        xmin: B.x[0], xmax: B.x[B.x.length - 1], ylog: true, ymin: 1e4, ymax: 1e21, ylabel: "density (cm⁻³)", xlabel: B.xlabel, vbands: regions, legend: true };
      leg = `<span style="color:var(--e)"><i class="ln" style="background:var(--e)"></i>electrons n</span><span style="color:var(--h)"><i class="ln" style="background:var(--h)"></i>holes p</span><span><i class="dash"></i>net doping</span>`;
    } else {
      o = { series: [{ x: B.x, y: Float64Array.from(B.E, (v) => v / 1e5), color: C.ph, w: 2, fill: C.ph, fillAlpha: 0.12, label: "E (10⁵ V/cm)" }],
        xmin: B.x[0], xmax: B.x[B.x.length - 1], ylabel: "electric field (10⁵ V/cm)", xlabel: B.xlabel, vbands: regions, hlines: [{ y: 0, color: C.muted, dash: [2, 3] }] };
      leg = `<span style="color:var(--ph)"><i class="ln" style="background:var(--ph)"></i>field along A→B (positive points from A to B)</span>`;
    }
    const P = plot(bcv, o);
    bleg.innerHTML = leg;
    // carriers sitting in the bands
    if (P && st.view === "bands") {
      const { c, X, Y } = P; const r = rng(3);
      c.save(); c.beginPath(); c.rect(P.m.l, P.m.t, P.pw, P.ph); c.clip();
      for (let k = 0; k < 220; k++) {
        const i = Math.floor(r() * B.x.length), u = r(), jig = reduce ? 0 : Math.sin(t * 3 + k) * 1.5;
        const lnN = Math.log10(Math.max(B.n[i], 1)), lnP = Math.log10(Math.max(B.p[i], 1));
        if (u < (lnN - 14) / 6) { c.fillStyle = C.e; c.beginPath(); c.arc(X(B.x[i]) + jig, Y(B.Ec[i]) - 4 - r() * 6, 2.2, 0, 6.283); c.fill(); }
        if (r() < (lnP - 14) / 6) { c.strokeStyle = C.h; c.lineWidth = 1.4; c.beginPath(); c.arc(X(B.x[i]) - jig, Y(B.Ev[i]) + 4 + r() * 6, 2.2, 0, 6.283); c.stroke(); }
      }
      c.fillStyle = C.ink; c.font = '600 10px "IBM Plex Mono", monospace'; c.textBaseline = "top"; c.textAlign = "left"; c.fillText("A", P.m.l + 4, P.m.t + P.ph - 14); c.textAlign = "right"; c.fillText("B", P.m.l + P.pw - 4, P.m.t + P.ph - 14);
      c.restore();
    }
    renderRO(ro, def.readouts(S, st));
  }

  function drawAll() { readColors(); syncParticles(0); drawX(); drawLens(); drawBands(); }

  function loop(ts) {
    raf = 0;
    if (!visible || !st.run) return;
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    if (ts - last > 30) {
      last = ts; t += dt;
      syncParticles(dt); drawX(); drawLens();
      if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) drawBands();
    }
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && st.run) { last = 0; raf = requestAnimationFrame(loop); } }

  syncButtons();
  S = def.solve(st); SC = def.scene(S, st);
  requestAnimationFrame(drawAll);
  return {
    setVisible(v) { visible = v; if (v) { drawAll(); kick(); } },
    refresh() { if (!host.closest("[hidden]")) drawAll(); },
    query: () => encodeState(shared, st),
    load(query) { Object.assign(st, decodeState(shared, query, def.presets)); panel.sync(); syncButtons(); changed(); },
    state: st,
  };
}
