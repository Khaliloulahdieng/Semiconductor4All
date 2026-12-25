import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("gan-hemt");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b}`);
const at = (set) => atomic.solve(stateOf(atomic, set));
const sim = (set) => bench.sim(stateOf(bench, set));

test("2DEG density matches the closed-form charge balance and published values", () => {
  // n_s = σ/q − (ε/qd)(φ_B − ΔE_c + E_F); σ/q = 1.4e13, ε/qd = 2.59e12 /V, φ_B − ΔE_c = 1.0 V, E_F and centroid ≈ 0.2 to 0.6 V
  const ns = at({ VG: 0 }).V.ns;
  assert.ok(ns < 1.4e13 - 2.59e12 * 1.2 && ns > 1.4e13 - 2.59e12 * 1.7, `${ns}`);
  // Ambacher 1999: 6e12 to 2e13 cm⁻² between 15 and 31 % Al (20 to 65 nm barriers; ours is the thinnest)
  assert.ok(at({ x: 0.15 }).V.ns > 4e12 && at({ x: 0.31 }).V.ns < 2e13 && at({ x: 0.31 }).V.ns > at({ x: 0.15 }).V.ns);
});

test("Poisson view and bench agree on density and pinch-off", () => {
  for (const x of [0.15, 0.25, 0.35]) for (const VG of [-1, 0, 1]) {
    const S = at({ x, VG });
    assert.ok(Math.abs(S.C.ns(VG) - S.V.ns) < 4e11, `n_s at x = ${x}, V_G = ${VG}: ${S.C.ns(VG)} vs ${S.V.ns}`);
  }
  const S = at({ x: 0.25 });
  near(S.C.Vth, -4, 0.1, "pinch-off"); // Qorvo I-V article: a GaN HEMT pinches off near −4 V
  assert.ok(at({ VG: S.C.Vth - 0.5 }).V.ns < 1e-3 * S.V.ns);
});

test("saturated power is the area of the load-line triangle", () => {
  // class A: ½·(V_DD − V_k)·(I_max/2), equal to ½·(I_max/2)²·R_opt (Qorvo: 0.25·(V_dsQ − V_k)·I_max)
  const { rf } = sim({ VDD: 28, Wmm: 2 }), I = rf.Imax * 2;
  near(rf.Psat, 0.5 * 24 * (I / 2), 1e-6, "P_sat");
  near(rf.Psat, 0.5 * (I / 2) ** 2 * rf.Ropt, 1e-6, "P_sat from R_opt");
  assert.ok(rf.Psat / 2 > 4.1 && rf.Psat / 2 < 8, "ideal W/mm at 28 V, above the 4.1 W/mm measured by Cree");
  assert.ok(Math.max(...rf.pae) < (100 * Math.PI / 4) * (24 / 28), "PAE under the class-B limit with knee");
});

test("heat costs current and RF power, and the output curves droop", () => {
  const cold = sim({ T: 25 }), hot = sim({ T: 150 });
  assert.ok(hot.op.Id < cold.op.Id && hot.rf.Psat < 0.95 * cold.rf.Psat);
  const y = cold.fam[3]; // V_G = 0
  assert.ok(y[100] < Math.max(...y));
  near(cold.op.T, 25 + 12 * cold.op.Id * 10, 0.001, "T = T_base + R_th·P");
});

test("2DEG density agrees with a triangular-well estimate that includes quantisation", () => {
  // n = σ − (C/q)(φ_B − ΔE_c + E_F − V_G) − buffer charge, with E_F = E_0 + πħ²n/m*, m* = 0.2 m₀, mean field qn/2ε;
  // buffer: 1.7 V dropped over 40 nm undoped + depleted 5e16 cm⁻³ traps, 7.7e11 cm⁻²
  const well = (x) => {
    const C = ((9.5 - 0.5 * x) * 8.854e-14) / 20e-7, s = 5.6e13 * x, b = 5.1 - 4.1, qe = 1.602e-19, h = 1.0546e-34, m = 0.2 * 9.109e-31;
    let lo = 0, hi = 3e13;
    for (let k = 0; k < 60; k++) {
      const n = (lo + hi) / 2, F = (qe * n * 1e4) / (2 * 9.5 * 8.854e-12);
      const EF = ((h * h) / (2 * m)) ** (1 / 3) * ((9 * Math.PI * qe * F) / 8) ** (2 / 3) / qe + (Math.PI * h * h * n * 1e4) / (m * qe);
      if (s - (C / qe) * (b + EF) - 7.7e11 > n) lo = n; else hi = n;
    }
    return lo;
  };
  for (const x of [0.15, 0.25, 0.35]) near(at({ x }).V.ns, well(x), 0.12, `n_s at x = ${x}`);
});
