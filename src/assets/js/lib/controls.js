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

export function buildPanel(host, groups, st, onChange, presets) {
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
        html += `<div class="ctl"><label for="${pfx + it.id}">${esc(it.label)}</label><output data-out="${it.id}"></output><input id="${pfx + it.id}" data-id="${it.id}" type="range" min="${it.min}" max="${it.max}" step="${it.step}" value="${it.value}"></div>`;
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
  if (presets && presets.length) {
    html += '<div class="presets"><span class="lbl">Scenarios</span>' + presets.map((p, i) => `<button type="button" data-preset="${i}">${esc(p.label)}</button>`).join("") + "</div>";
  }
  sec.innerHTML = html;
  host.appendChild(sec);

  const items = {};
  for (const g of groups) for (const it of g.items) if (it.id) items[it.id] = it;

  function sync() {
    for (const inp of sec.querySelectorAll("input[type=range]")) {
      const it = items[inp.dataset.id];
      inp.value = st[it.id];
      sec.querySelector(`[data-out="${it.id}"]`).textContent = it.fmt ? it.fmt(+st[it.id], st) : st[it.id] + (it.unit ? " " + it.unit : "");
    }
    for (const b of sec.querySelectorAll(".seg button")) b.classList.toggle("on", String(st[b.dataset.id]) === b.dataset.val);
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
    if (b.dataset.preset !== undefined) {
      Object.assign(st, presets[+b.dataset.preset].set);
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

export function renderStatus(el, items) {
  el.innerHTML = items.map((s) => `<div><span class="lbl">${s[0]}</span><b class="${s[2] || ""}">${s[1]}</b></div>`).join("");
}
export function renderRO(el, pairs) {
  el.innerHTML = pairs.map((p) => `<div><dt>${p[0]}</dt><dd class="${p[2] || ""}">${p[1]}</dd></div>`).join("");
}
