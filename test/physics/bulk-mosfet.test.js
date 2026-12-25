import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("bulk-mosfet");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ± ${tol}`);
const sim = (set) => bench.sim(stateOf(bench, set));
const solve = (set) => atomic.solve(stateOf(atomic, set));
const text = (S, set, k) => atomic.readouts(S, stateOf(atomic, set)).find((r) => r[0] === k)[1];
const COX = (3.9 * 8.8541878128e-14) / 2e-7, Q = 1.602176634e-19; // 2 nm oxide

test("inversion charge follows C_ox(V_G − V_t) in strong inversion", () => {
  // charge-sheet relation: ΔQ/ΔV_G ≈ C_ox, reduced a little by the finite inversion-layer thickness
  const ns = (VG) => solve({ VG, Na: 1e18, VSB: 0 }).V.ns;
  near(((ns(1.5) - ns(1.2)) * Q) / 0.3 / COX, 0.95, 0.07, "slope of Q_i(V_G) over C_ox");
});

test("long-channel V_t is where the solver's surface potential reaches 2φ_F", () => {
  for (const Na of [2e17, 1e18, 3e18]) for (const VSB of [0, 1.5]) {
    const at = solve({ VG: 0, Na, VSB }), VG = at.vtL, s = solve({ VG, Na, VSB }).V.s;
    const surface = s.semi.findIndex((x) => x), psiS = s.psi[surface] - s.psi[s.psi.length - 1];
    near(psiS, 2 * at.p.phiF + VSB, 0.025, `ψ_s at V_t, N_A = ${Na}, V_SB = ${VSB}`);
  }
});

test("body effect: slope of V_t(V_SB) is n − 1 for a long channel", () => {
  const R = sim({ Na: 1e18, VSB: 0, L: 250 });
  near((R.body[1][1] - R.body[1][0]) / R.vsb[1], R.p.nB - 1, 0.004, "∂V_t/∂V_SB");
  // hand value for N_A = 10¹⁸, 2 nm oxide: γ = √(2qε_Si N_A)/C_ox = 0.333 V^½
  near(R.p.gamma, 0.333, 0.004, "γ");
});

test("threshold rolls off with gate length and drain bias", () => {
  const long = sim({ L: 250 }).p, short = sim({ L: 45 }).p;
  assert.ok(long.Vt - short.Vt > 0.03, "low-drain roll-off must be applied");
  // Hu ch. 7: ΔV_t = −(V_D + 0.4 V)·C_d/C_ox, so the V_D → 0 roll-off is 0.4 V × DIBL
  near((solve({}).vtL - short.Vt) / short.dibl, 0.4, 0.01, "roll-off / DIBL");
  assert.ok(sim({ L: 45, Na: 5e17 }).p.dibl > short.dibl, "lighter doping, worse DIBL");
});

test("nominal 65 nm device: plausible V_t, slope and leakage", () => {
  const R = sim({}), Vt = R.p.Vt - R.p.dibl * 1;
  assert.ok(Vt > 0.2 && Vt < 0.45, `V_t,sat ${Vt}`);
  assert.ok(R.ss > 70 && R.ss < 100, `SS ${R.ss}`);
  assert.ok(R.p.dibl < 0.15, `DIBL ${R.p.dibl}`);
});

test("the source barrier exists at threshold and the drain lowers it", () => {
  const peak = (b, L) => Math.max(...[...b.Ec].filter((_, i) => b.x[i] > 30 && b.x[i] < 30 + L));
  const n = sim({}), s = sim({ L: 45 }), l = sim({ L: 250 });
  assert.ok(peak(l.bar0, 250) > 0, "barrier above the source band edge (−0.06 eV) and Fermi level");
  const drop = (R, L) => peak(R.bar0, L) - peak(R.bar, L);
  assert.ok(drop(n, 65) > 0.01, "visible DIBL at 65 nm");
  assert.ok(drop(s, 45) > drop(n, 65) && drop(l, 250) < 0.002);
});

test("regimes: accumulation, depletion, inversion", () => {
  const regime = (set) => text(solve(set), set, "Regime");
  assert.equal(regime({ VG: -1.5 }), "accumulation");
  assert.equal(regime({ VG: -0.9 }), "depletion");
  assert.equal(regime({ VG: 0.1 }), "depletion");
  assert.equal(regime({ VG: 1.2 }), "inversion");
  assert.equal(regime({ VG: 0.6, VSB: 1.5 }), "depletion"); // body effect raises V_t above 0.6 V
  const S = solve({ VG: -1.5 }), i = S.V.s.semi.findIndex((x) => x);
  assert.ok(S.V.s.p[i] > 5 * 2e18, "holes pile up at the surface");
});

test("the depletion region stays visible under the inversion layer at every doping", () => {
  // in inversion the depth saturates at √(2ε_Si·2φ_F/(qN_A)): 76 nm at 2×10¹⁷ cm⁻³, 35 nm at 10¹⁸ cm⁻³ (hand values)
  for (const [Na, W] of [[2e17, 76], [1e18, 35.5]]) for (const VG of [0.5, 1, 1.5]) {
    near(parseFloat(text(solve({ Na, VG }), { Na, VG }, "Depletion depth")), W, 2.5, `N_A = ${Na}, V_G = ${VG}`);
  }
});

test("light doping removes the off-state barrier of a short gate", () => {
  const peak = (Na) => { const { lat } = solve({ VG: 0, Na }); return Math.max(...[...lat.Ec].filter((_, i) => lat.x[i] > 40 && lat.x[i] < 85)); };
  assert.ok(peak(2e18) > 0.15 && peak(2e17) < 0);
});
