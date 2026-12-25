// Front-panel builder shared by the bench and the atomic view.
// groups: [{label, color:"rf"|"dc"|…, items:[
//   {id, label, min, max, step, value, fmt?:v=>string}          range slider
//   {id, type:"seg", options:[[value,label],…], value, label?}  segmented buttons
//   {id, type:"check", label, value}                            checkbox
//   {type:"note", text}                                         static text
// ]}]
// presets: [{label, set:{id:value,…}}]
let uid = 0;
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

export function initialState(groups) {
  const st = {};
  for (const g of groups) for (const it of g.items) if (it.id) st[it.id] = it.value;
  return st;
}

// A scenario always starts from the defaults, so the order in which presets are clicked never matters.
export const presetState = (groups, preset) => ({ ...initialState(groups), ...preset?.set });

// ---------- shareable links ----------
// "#bench?VDD=0.45&CL=30": the view, then only the controls that differ from their defaults.
export function encodeState(groups, st) {
  const q = new URLSearchParams();
  for (const [id, def] of Object.entries(initialState(groups))) {
    const v = st[id];
    if (v === def) continue;
    q.set(id, typeof v === "boolean" ? +v : typeof v === "number" ? +v.toPrecision(12) : v);
  }
  return q.toString();
}

// The query comes from the address bar, so nothing in it is trusted: unknown names are ignored, numbers are
// clamped and snapped to the control's step, options must exist, and anything unreadable keeps the default.
// `presets` lists scenario values that are allowed although they sit between two steps of the slider.
export function decodeState(groups, query, presets = []) {
  const q = new URLSearchParams(query || ""), st = initialState(groups);
  for (const g of groups) for (const it of g.items) {
    if (!it.id || !q.has(it.id)) continue;
    const raw = q.get(it.id).trim();
    if (it.type === "seg") {
      const opt = it.options.find(([v]) => String(v) === raw);
      if (opt) st[it.id] = opt[0];
    } else if (it.type === "check") {
      if (raw === "1" || raw === "0") st[it.id] = raw === "1";
    } else if (raw !== "" && Number.isFinite(+raw)) {
      const known = [it.value, ...presets.map((p) => p.set?.[it.id])].includes(+raw);
      st[it.id] = known ? +raw : snap(+raw, it);
    }
  }
  return st;
}
function snap(v, { min, max, step }) {
  const last = Math.floor((max - min) / step + 1e-6);
  const k = Math.min(last, Math.max(0, Math.round((v - min) / step)));
  return +(min + k * step).toPrecision(12);
}

export const formatHash = (view, query) => "#" + view + (query ? "?" + query : "");
export function parseHash(hash) {
  const [view, ...rest] = String(hash).replace(/^#/, "").split("?");
  return { view, query: rest.join("?") };
}

async function copyLink(url, box) {
  const say = box.querySelector("[role=status]"), field = box.querySelector("input");
  try {
    await navigator.clipboard.writeText(url);
    field.hidden = true;
    say.textContent = "Link copied";
    clearTimeout(box._timer);
    box._timer = setTimeout(() => { say.textContent = ""; }, 4000);
  } catch (e) { // clipboard missing (http page) or refused: show the address, ready to copy by hand
    clearTimeout(box._timer);
    say.textContent = "Copy this link:";
    field.hidden = false;
    field.value = url;
    field.focus();
    field.select();
  }
}

// the address shown for copying by hand is out of date as soon as a control moves
function clearFallback(sec) {
  const field = sec.querySelector(".tools input");
  if (!field || field.hidden) return;
  field.hidden = true;
  sec.querySelector(".tools [role=status]").textContent = "";
}

// `link()` returns the address that reopens the simulation as it is now; without it there is no "Copy link" button.
export function buildPanel(host, groups, st, onChange, presets, link) {
  const pfx = "c" + ++uid + "-";
  const sec = document.createElement("section");
  sec.className = "panel";
  sec.setAttribute("aria-label", "Controls");
  let html = '<div class="fp">';
  for (const g of groups) {
    html += `<div class="mod"><div class="lbl"><i style="background:var(--${g.color || "ink"})"></i>${esc(g.label)}</div>`;
    for (const it of g.items) {
      const type = it.type || "range";
      if (type === "range") {
        html += `<div class="ctl"><label for="${pfx + it.id}">${esc(it.label)}</label><output data-out="${it.id}" aria-live="off"></output><input id="${pfx + it.id}" data-id="${it.id}" type="range" min="${it.min}" max="${it.max}" step="${it.step}" value="${it.value}"></div>`;
      } else if (type === "seg") {
        html += (it.label ? `<div class="note">${esc(it.label)}</div>` : "") + `<div class="seg" role="group" aria-label="${esc(it.label || it.id)}">` +
          it.options.map(([v, l]) => `<button type="button" data-id="${it.id}" data-val="${esc(v)}">${esc(l)}</button>`).join("") + "</div>";
      } else if (type === "check") {
        html += `<label class="chk"><input type="checkbox" data-id="${it.id}"> ${esc(it.label)}</label>`;
      } else if (type === "note") {
        html += `<div class="note">${it.text}</div>`;
      }
    }
    html += "</div>";
  }
  html += "</div>";
  html += '<div class="presets">';
  if (presets && presets.length) {
    html += '<span class="lbl">Scenarios</span>' + presets.map((p, i) => `<button type="button" data-preset="${i}">${esc(p.label)}</button>`).join("");
  }
  html += '<div class="tools"><button type="button" class="quiet" data-reset title="Set every control back to its default">Reset</button>';
  if (link) {
    html += '<button type="button" class="quiet" data-copy title="Copy a link that reopens this simulation with these settings">Copy link</button>' +
      '<span role="status"></span><input type="text" readonly hidden aria-label="Link to this simulation">';
  }
  html += "</div></div>";
  sec.innerHTML = html;
  host.appendChild(sec);

  const items = {};
  for (const g of groups) for (const it of g.items) if (it.id) items[it.id] = it;

  function sync() {
    clearFallback(sec);
    for (const inp of sec.querySelectorAll("input[type=range]")) {
      const it = items[inp.dataset.id];
      inp.value = st[it.id];
      const text = it.fmt ? it.fmt(+st[it.id], st) : st[it.id] + (it.unit ? " " + it.unit : "");
      sec.querySelector(`[data-out="${it.id}"]`).textContent = text;
      inp.setAttribute("aria-valuetext", text);
    }
    for (const b of sec.querySelectorAll(".seg button")) setPressed(b, String(st[b.dataset.id]) === b.dataset.val);
    for (const c of sec.querySelectorAll("input[type=checkbox]")) c.checked = !!st[c.dataset.id];
  }
  sec.addEventListener("input", (e) => {
    const t = e.target;
    if (!t.dataset.id) return;
    st[t.dataset.id] = t.type === "checkbox" ? t.checked : +t.value;
    sync(); onChange(t.dataset.id);
  });
  sec.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.copy !== undefined) copyLink(link(), b.parentElement);
    else if (b.dataset.preset !== undefined || b.dataset.reset !== undefined) {
      Object.assign(st, presetState(groups, presets?.[b.dataset.preset]));
      sync(); onChange("preset");
    } else if (b.dataset.id) {
      const it = items[b.dataset.id];
      const raw = b.dataset.val;
      const opt = it.options.find(([v]) => String(v) === raw);
      st[b.dataset.id] = opt ? opt[0] : raw;
      sync(); onChange(b.dataset.id);
    }
  });
  sync();
  return { el: sec, sync };
}

export function setPressed(b, on) {
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", on);
}

// Animated benches call these every frame: touch the page (and its live region) only when the text changes.
function setHTML(el, html) {
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}
export function renderStatus(el, items) {
  setHTML(el, items.map((s) => `<div><span class="lbl">${s[0]}</span><b class="${s[2] || ""}">${s[1]}</b></div>`).join(""));
}
export function renderRO(el, pairs) {
  setHTML(el, pairs.map((p) => `<div><dt>${p[0]}</dt><dd class="${p[2] || ""}">${p[1]}</dd></div>`).join(""));
}
