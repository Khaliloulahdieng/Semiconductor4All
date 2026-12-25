// "How it works" test bench: front panel → status strip → schematic with numbered test points → probe cards.
// Generalised from the SiPh MZM bench. A device supplies data only:
// {
//   intro, controls, presets, animated,
//   schematic: {viewBox, svg},             // SVG markup; test points are added from `tps`
//   tps: [{n, x, y, label}],
//   sections: [{k, t, n}],                 // card groups, in order
//   cards: [{id, tp?, chip?, s, d, dn, t, x, eq, kind?:"big"|"dual", h?:"tall"|"sm"}],
//   foot,                                  // model assumptions
//   sim(state) → R,                        // heavy maths, rerun when a control changes
//   render(R, api)                         // draw everything, rerun every frame when animated
// }
import { C, readColors, plot, csvOf } from "./plot.js";
import { buildPanel, decodeState, encodeState, renderStatus, renderRO } from "./controls.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const NS = "http://www.w3.org/2000/svg";

// opts: { id, query, link(), onChange() }; `query` and `onChange` connect the controls to a shareable link (see sim.js)
export function mountBench(host, def, opts = {}) {
  const st = decodeState(def.controls, opts.query, def.presets);
  st.run = def.animated && !reduce;

  const bar = document.createElement("div");
  bar.className = "sim-bar";
  bar.innerHTML = `<p>${def.intro || "Set the instruments, then follow the signal through each test point (TP). Click a TP to jump to its probe card."}</p>` +
    (def.animated ? `<button type="button" data-run>${st.run ? "Pause" : "Run"}</button>` : "");
  host.appendChild(bar);

  const panel = buildPanel(host, def.controls, st, () => { changed(); announce(); opts.onChange?.(); }, def.presets, opts.link);

  const status = document.createElement("div");
  status.className = "status";
  host.appendChild(status);
  // Screen readers hear the status strip once the controls have settled, not at every step of a slider or frame.
  const live = document.createElement("p");
  live.className = "sr";
  live.setAttribute("role", "status");
  host.appendChild(live);
  let liveTimer = 0;
  function announce() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => { live.textContent = [...status.children].map((d) => [...d.children].map((e) => e.textContent).join(" ")).join(", "); }, 1000);
  }

  // schematic
  const sch = document.createElement("section");
  sch.className = "panel";
  sch.setAttribute("aria-label", "Bench schematic");
  sch.innerHTML = `<div class="grp-h" style="margin-bottom:10px"><h2>Bench</h2><p>${def.schematic.caption || "Hover a test point to find its probe card; click to jump to it."}</p></div>` +
    `<div class="schem"><svg viewBox="${def.schematic.viewBox}" role="group" aria-label="Bench schematic with numbered test points">${def.schematic.svg}<g class="tps"></g></svg></div>`;
  host.appendChild(sch);
  const svg = sch.querySelector("svg");
  const tpg = svg.querySelector(".tps");
  for (const tp of def.tps || []) {
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "tp");
    g.setAttribute("tabindex", "0");
    g.setAttribute("role", "button");
    g.dataset.tp = tp.n;
    // the title is both the tooltip and the accessible name
    g.innerHTML = `<title>Test point ${tp.n}: ${tp.label}</title><circle class="hit" cx="${tp.x}" cy="${tp.y}" r="20"/><circle class="dot" cx="${tp.x}" cy="${tp.y}" r="13"/><text x="${tp.x}" y="${tp.y}">${tp.n}</text>`;
    tpg.appendChild(g);
  }

  // cards
  const cardsHost = document.createElement("div");
  cardsHost.style.cssText = "display:flex;flex-direction:column;gap:22px";
  host.appendChild(cardsHost);
  const groups = {};
  for (const s of def.sections) {
    const sec = document.createElement("section");
    sec.className = "grp";
    sec.innerHTML = `<div class="grp-h"><h2>${s.t}</h2><p>${s.n || ""}</p></div><div class="grid"></div>`;
    cardsHost.appendChild(sec);
    groups[s.k] = sec.querySelector(".grid");
  }
  const cards = {};
  for (const c of def.cards) {
    const el = document.createElement("article");
    el.className = "card";
    if (c.tp) el.dataset.tp = c.tp;
    const hc = c.h ? " " + c.h : "";
    let body = `<canvas class="cv${hc}" role="img" aria-label="${c.t} plot"></canvas>`;
    if (c.kind === "big") body = `<div class="big"></div><canvas class="cv sm" role="img" aria-label="${c.t} history"></canvas>`;
    if (c.kind === "dual") body = `<canvas class="cv${hc}" role="img" aria-label="${c.t} plot"></canvas><canvas class="cv sm" style="height:120px" role="img" aria-label="${c.t} second plot"></canvas>`;
    el.innerHTML = `<header><span class="chip d-${c.d}">${c.tp ? "TP" + c.tp : c.chip}</span><h3>${c.t}</h3><span class="dom">${c.dn}</span></header>` +
      `<p class="desc">${c.x}</p><div class="eq">${c.eq || ""}<span class="eqv"></span></div>${body}<dl class="ro"></dl><button type="button" class="quiet csv" hidden data-csv="${c.id}" aria-label="CSV: download the data of ${c.t}" title="Download this data">CSV ↓</button>`;
    groups[c.s].appendChild(el);
    cards[c.id] = { el, plots: [], csv: el.querySelector(".csv"), cvs: [...el.querySelectorAll("canvas")], ro: el.querySelector(".ro"), eqv: el.querySelector(".eqv"), big: el.querySelector(".big") };
    if (c.tp) {
      el.addEventListener("mouseenter", () => hot(c.tp, true));
      el.addEventListener("mouseleave", () => hot(c.tp, false));
    }
  }
  cardsHost.addEventListener("click", (e) => {
    const id = e.target.closest("[data-csv]")?.dataset.csv;
    if (id) download(`${opts.id || "bench"}-${id}.csv`, csvOf(cards[id].plots));
  });
  if (def.foot) {
    const f = document.createElement("p");
    f.className = "foot";
    f.innerHTML = def.foot;
    host.appendChild(f);
  }

  function hot(n, on) {
    svg.querySelector(`.tp[data-tp="${n}"]`)?.classList.toggle("hot", on);
    host.querySelector(`.card[data-tp="${n}"]`)?.classList.toggle("hot", on);
  }
  function jump(n) {
    const el = host.querySelector(`.card[data-tp="${n}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    el.tabIndex = -1; // the keyboard continues from the card, not from the schematic
    el.focus({ preventScroll: true });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1200);
  }
  svg.addEventListener("click", (e) => { const g = e.target.closest(".tp"); if (g) jump(g.dataset.tp); });
  svg.addEventListener("keydown", (e) => { const g = e.target.closest(".tp"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); jump(g.dataset.tp); } });
  svg.addEventListener("mouseover", (e) => { const g = e.target.closest(".tp"); if (g) hot(g.dataset.tp, true); });
  svg.addEventListener("mouseout", (e) => { const g = e.target.closest(".tp"); if (g) hot(g.dataset.tp, false); });
  svg.addEventListener("focusin", (e) => { const g = e.target.closest(".tp"); if (g) hot(g.dataset.tp, true); });
  svg.addEventListener("focusout", (e) => { const g = e.target.closest(".tp"); if (g) hot(g.dataset.tp, false); });

  const runBtn = bar.querySelector("[data-run]");
  runBtn?.addEventListener("click", () => {
    st.run = !st.run;
    runBtn.textContent = st.run ? "Pause" : "Run";
    if (st.run) kick();
  });

  // api handed to the device's render()
  const api = {
    st, C, frame: 0, svg,
    plot: (id, o, k = 0) => { cards[id].plots[k] = o; cards[id].csv.hidden = false; return plot(cards[id].cvs[k], o); },
    canvas: (id, k = 0) => cards[id].cvs[k],
    ro: (id, pairs) => renderRO(cards[id].ro, pairs),
    eqv: (id, text) => { cards[id].eqv.textContent = text; },
    big: (id, html) => { cards[id].big.innerHTML = html; },
    status: (items) => renderStatus(status, items),
    q: (sel) => svg.querySelector(sel),
    qa: (sel) => svg.querySelectorAll(sel),
  };

  let R = null, visible = false, raf = 0, last = 0;
  function changed() { R = def.sim(st); draw(); }
  function draw() {
    if (!R) R = def.sim(st);
    readColors();
    def.render(R, api);
  }
  function loop(ts) {
    raf = 0;
    if (!visible || !st.run) return;
    if (ts - last > 33) { last = ts; api.frame++; if (def.tick) def.tick(st, api); if (def.resimEveryFrame) R = def.sim(st); draw(); }
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && st.run) raf = requestAnimationFrame(loop); }

  draw();
  return {
    setVisible(v) { visible = v; if (v) { draw(); kick(); } },
    refresh() { if (!host.closest("[hidden]")) draw(); },
    query: () => encodeState(def.controls, st),
    load(query) { Object.assign(st, decodeState(def.controls, query, def.presets)); panel.sync(); changed(); },
    state: st, panel,
  };
}

function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" })); // the BOM makes Excel read "µ" correctly
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
