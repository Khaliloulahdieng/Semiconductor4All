import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadDevice, stateOf } from "../helpers.js";
import { bodyFactor } from "../../src/assets/js/devices/fdsoi-mosfet.js";

const { atomic, bench } = await loadDevice("fdsoi-mosfet");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ± ${tol}`);
const film = (VG, VBB) => atomic.solve(stateOf(atomic, { VG, VBB })).fs;
/** Gate voltage at which the 1D Poisson solution holds `ns` electrons per cm² in the film. */
function vtSolver(VBB, ns) {
  let lo = -0.5, hi = 1.5;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (film(m, VBB).ns > ns) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
const text = (rows, k) => rows.find((r) => r[0] === k)[1];

test("body factor: capacitive divider around the electron sheet", () => {
  // limits: sheet at the front oxide = (t_ox/ε_ox)/(t_BOX/ε_ox + t_Si/ε_Si) = 1.2/27.33; symmetric device = 1
  near(bodyFactor(0), 0.0439, 1e-4, "sheet at the gate oxide");
  near(bodyFactor(3.5, 10, 7, 10), 1, 1e-12, "symmetric double gate");
  near(bodyFactor(2), 0.07, 5e-4, "bench value");
});

test("bench body factor agrees with the Poisson solver and published values", () => {
  const g = (vtSolver(-3, 1e11) - vtSolver(3, 1e11)) / 6;
  near(g, 0.07, 0.005, "solver average over ±3 V");
  const R = bench.sim(stateOf(bench, { VBB: 0 }));
  const slope = -(R.vtb[60] - R.vtb[0]) / 6;
  near(slope, g, 0.005, "bench slope");
  assert.ok(slope >= 0.06 && slope <= 0.085, "60–80 mV/V (Nikolić, MIEL 2014), 85 mV/V (arXiv 1903.06021)");
  // local slope at zero bias against the formula at the solver's own centroid (ground-plane depletion costs up to 12 %)
  const s0 = (vtSolver(-0.1, 1e11) - vtSolver(0.1, 1e11)) / 0.2;
  const xc = film(vtSolver(0, 1e11), 0).yc;
  near(s0, bodyFactor(xc), 0.12 * s0, "local slope");
});

test("the two views share one threshold", () => {
  // the EKV law holds ≈ 3.9×10¹¹ e⁻/cm² at V_G = V_t (2nC_oxU_T·q with q² + q = ln²2)
  near(vtSolver(0, 3.9e11), 0.45, 0.02, "solver threshold vs V_t0");
  for (const [VG, VD, VBB] of [[0.8, 0.35, 0], [0.8, 0.9, 0], [0.38, 1, 0], [0.45, 0.05, -3], [0.9, 0.3, 2]]) {
    const S = atomic.solve(stateOf(atomic, { VG, VD, VBB })), R = bench.sim(stateOf(bench, { VG, VD, VBB }));
    near(S.vt, R.vt, 1e-3, "V_t");
    assert.equal(text(atomic.readouts(S, stateOf(atomic, { VG, VD, VBB })), "Region"), R.region.toLowerCase());
  }
});

test("forward back bias pulls electrons toward the BOX and lowers V_t", () => {
  const f = film(0.35, 2.5), r = film(0.35, -2.5);
  assert.ok(f.yc > 3.5 && r.yc < 1.5);
  assert.ok(f.ns > 100 * r.ns);
});

test("small-signal values stay finite and correct at V_D = 0", () => {
  const R = bench.sim(stateOf(bench, { VD: 0, VG: 0.9 }));
  assert.ok(Number.isFinite(R.gmidNow) && R.gmid.every(Number.isFinite));
  near(R.cur[1] / R.vds[1] / R.gds, 1, 0.03, "g_ds is the slope of the output curve at the origin");
});

test("sub-threshold: SS = n·kT/q·ln10 and g_m/I_D ≤ 1/(nU_T)", () => {
  const R = bench.sim(stateOf(bench));
  near(R.ss, 72.6, 1, "SS at 25 °C, n = 1.22");
  assert.ok(Math.max(...R.gmid) <= 1 / (R.p.n * R.p.Ut) * 1.001);
});

test("page and article quote the same body factor and shift", () => {
  const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
  const page = read("devices/cmos/fdsoi-mosfet.md"), post = read("blog/posts/body-bias-fdsoi/index.md");
  assert.match(page, /≈ 70 mV\/V/); assert.match(post, /70\$ mV\/V/); assert.match(post, /±0\.21 V/);
  for (const t of [page, post]) assert.doesNotMatch(t, /70–85/);
});
