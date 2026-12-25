// Site shell: dark-mode toggle and the simulation tabs on device pages.
const root = document.documentElement;

function currentTheme() {
  if (root.dataset.theme) return root.dataset.theme;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
document.querySelector(".theme-btn")?.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try { localStorage.setItem("s4a-theme", next); } catch (e) { /* storage blocked: theme lasts for this page only */ }
  window.dispatchEvent(new CustomEvent("s4a:theme"));
});

// the canvases read their colours when drawn, so they must redraw when the system theme changes too
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => window.dispatchEvent(new CustomEvent("s4a:theme")));

const tabs = [...document.querySelectorAll(".sim-tabs [role=tab]")];
function selectTab(btn, { focus = false, fromUrl = false } = {}) {
  for (const t of tabs) {
    const on = t === btn;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  }
  if (focus) btn.focus();
  if (!fromUrl) history.replaceState(history.state, "", "#" + btn.dataset.tab);
  window.dispatchEvent(new CustomEvent("s4a:tab", { detail: { tab: btn.dataset.tab, fromUrl } }));
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => selectTab(t));
  t.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    selectTab(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], { focus: true });
  });
});
// "#bench" or "#bench?VDD=0.45": the part before "?" is the tab, sim.js reads the rest
function tabFromUrl() {
  const btn = tabs.find((t) => t.dataset.tab === location.hash.slice(1).split("?")[0]);
  if (btn) selectTab(btn, { fromUrl: true });
}
tabFromUrl();
window.addEventListener("hashchange", tabFromUrl);

// Wide equations, tables and code scroll sideways on small screens: let the keyboard reach those that do.
function markScrollable() {
  for (const el of document.querySelectorAll(".katex-display, .eq, .prose pre, .prose table")) {
    const on = el.scrollWidth > el.clientWidth + 1;
    if (on) el.tabIndex = 0; else el.removeAttribute("tabindex");
    if (!el.matches(".katex-display, .eq")) continue;
    if (on) { el.setAttribute("role", "group"); el.setAttribute("aria-label", "Equation, scrolls sideways"); }
    else { el.removeAttribute("role"); el.removeAttribute("aria-label"); }
  }
}
markScrollable();
document.fonts?.ready.then(markScrollable);
for (const ev of ["resize", "s4a:mounted", "s4a:tab"]) window.addEventListener(ev, markScrollable);
