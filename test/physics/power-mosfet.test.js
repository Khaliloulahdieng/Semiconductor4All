import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("power-mosfet");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b}`);
const sim = (set) => bench.sim(stateOf(bench, set));
const readout = (S, st, name) => atomic.readouts(S, st).find((r) => r[0] === name);

test("the 80 V class layer reaches avalanche between 80 and 95 V", () => {
  // Reference: Fulop's ionisation integral ∫1.8e-35·E⁷dy = 1 along the solved Poisson field
  const ion = (V) => {
    const { s } = atomic.solve(stateOf(atomic, { VDS: V })).V;
    let I = 0;
    for (let i = 1; i < s.x.length; i++) I += 1.8e-35 * Math.pow(Math.abs(s.E[i]), 7) * (s.x[i] - s.x[i - 1]) * 1e-7;
    return I;
  };
  assert.ok(ion(80) < 1 && ion(95) > 1);
  for (const [V, cls] of [[66, "good"], [80, ""], [95, "warn"]]) {
    const st = stateOf(atomic, { VDS: V });
    assert.equal(readout(atomic.solve(st), st, "Peak field")[2], cls, `${V} V`);
  }
});

test("the peak-field readout is the blocking junction, so it falls at low V_DS", () => {
  // abrupt junction: E = √(2qN_D(V + V_bi)/ε) ≈ 1.8e5 V/cm at 20 V; the n⁺/p-body junction holds 2.3e5 at any bias
  near(atomic.solve(stateOf(atomic, { VDS: 20 })).Emax, 1.8e5, 0.05, "E at 20 V");
});

test("R_on is the advertised 6 mΩ and stays above the silicon limit", () => {
  const R = sim({ Tj: 25 });
  near(R.sw.Ron, 6e-3, 0.1, "R_on at 25 °C, 10 V");
  assert.ok(R.rsp > 5.93e-9 * Math.pow(88, 2.5)); // silicon limit, Park (TU Wien) eq. 3.39
  const ratio = sim({ Tj: 175 }).sw.Ron / R.sw.Ron; // datasheets: about 1.8 to 2.3
  assert.ok(ratio > 1.7 && ratio < 2.4, `R_on ratio ${ratio}`);
});

test("gate charge is a state function: independent of R_g and returned at turn-off", () => {
  const q = [0.5, 4, 20].map((Rg) => sim({ Rg }));
  for (const R of q) {
    // C_gs·V_drv + C_gd0·V_drv + ∫C_gd dV over the 48 V swing
    const ref = 4.2 * 10 + 0.9 * (10 - R.sw.Vpl) + 0.9 * R.sw.Vpl / Math.sqrt(61) + 2 * 0.9 * 0.8 * (Math.sqrt(61) - 1);
    near(R.qgTot, ref, 0.05, "Q_G (nC)");
    assert.ok(Math.abs(R.sw.qg.at(-1)) < 0.03 * R.qgTot, "charge left after turn-off");
  }
});

test("switching energies match the interval formula and scale with R_g", () => {
  // E ≈ I_L·∫V dt on the plateau (t = R_g·C_gd·dV/ΔV_g) + ½·V·I·t for the current edge
  const R = sim({ Rg: 20 }), { Vpl, Eoff } = R.sw, Ut = (0.0259 * 373.15) / 300;
  const Cbus = 0.9e-9 / Math.sqrt(61);
  let I = 0;
  for (let k = 0; k < 4800; k++) { const v = (k + 0.5) / 100; I += (v * 0.9e-9 / Math.sqrt(1 + v / 0.8)) / 100; }
  const plateau = (40 * 20 * I) / Vpl, edge = 48 * 40 * 20 * (4.2e-9 + Cbus) * Math.log(Vpl / (R.p.Vt - 2 * Ut));
  assert.ok(Eoff > plateau && Eoff < plateau + edge, `${Eoff} outside ${plateau} … ${plateau + edge}`);
  near(sim({ Rg: 20 }).sw.Eon / sim({ Rg: 4 }).sw.Eon, 5, 0.05, "E_on ratio");
});

test("inversion charge on the gate cut follows C_ox(V_GS − V_t)", () => {
  // V_t from the textbook formula: V_FB + 2φ_F + Q_B/C_ox = 3.4 V (50 nm oxide, 2e17 cm⁻³, n⁺ gate); C_ox = 6.9e-8 F/cm²
  const ns = atomic.solve(stateOf(atomic, { VGS: 10, VDS: 1 })).M.ns;
  near(ns, (6.9e-8 * (10 - 3.4)) / 1.602e-19, 0.08, "n_s at 10 V");
});
