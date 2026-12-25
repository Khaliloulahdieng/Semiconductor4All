import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("finfet");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ± ${tol}`);
const sim = (set) => bench.sim(stateOf(bench, set));
const fin = (VG, W = 7) => atomic.solve(stateOf(atomic, { VG, W })).A;
function vtSolver(ns, W) {
  let lo = -0.5, hi = 1.2;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (fin(m, W).ns > ns) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

test("natural length and effective width", () => {
  // λ = √(ε_Si·W·t_ox/(2ε_ox)) = √(1.5·7·1) nm; Intel 14 nm fins are 42 nm tall
  const p = sim({ W: 7, nfin: 3 }).p;
  near(p.lam, 3.24, 0.01, "λ (nm)");
  assert.equal(p.Weff, 3 * (2 * 42 + 7));
});

test("the two views share one threshold", () => {
  // EKV sheet charge at V_G = V_t: 2nC_oxU_T·0.354/q ≈ 4×10¹¹ per side for C_ox = 3.45 µF/cm²
  near(vtSolver(8e11, 7), 0.32, 0.02, "solver threshold vs long-channel V_t");
});

test("double-gate cut: ideal 60 mV/dec without source and drain", () => {
  near((vtSolver(1e10, 7) - vtSolver(1e9, 7)) * 1000, 59.5, 0.6, "SS of the 1D fin at 300 K");
});

test("strong inversion: both gates add C_ox each", () => {
  const cg = ((fin(0.8).ns - fin(0.65).ns) * 1.602e-19) / 0.15 / (2 * 3.453e-6);
  assert.ok(cg > 0.75 && cg < 1, `dQ/dV over 2C_ox = ${cg}`);
});

test("volume inversion: thin fins stay uniform at threshold, wide ones do not", () => {
  const ratio = (VG, W) => { const A = fin(VG, W); return A.nMid / A.nEdge; };
  near(ratio(0.3, 5), 0.9, 0.05, "5 nm");
  near(ratio(0.3, 15), 0.55, 0.07, "15 nm");
  assert.ok(ratio(0.1, 15) > 0.95, "below threshold every fin is uniform");
});

test("constant-current V_t uses 100 nA·W/L at the actual gate length", () => {
  for (const L of [12, 20, 40]) {
    const R = sim({ L, VD: 0.05 }), k = R.idg.findIndex((i) => i > (1e-7 * R.p.Weff) / L);
    near(R.vt, -0.2 + 0.01 * (k - 0.5), 0.006, `V_t at L = ${L} nm`);
  }
});

test("short-channel trends and current per fin", () => {
  const a = sim({ L: 12, W: 5 }).p, b = sim({ L: 12, W: 15 }).p, c = sim({ L: 40, W: 5 }).p;
  assert.ok(a.dibl < b.dibl && c.dibl < a.dibl && a.n < b.n && c.n >= 1 && c.n < 1.01);
  near(sim({ nfin: 8 }).id / sim({ nfin: 1 }).id, 8, 1e-9, "current scales with fins");
});
