import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("sige-hbt");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b}`);
const sim = (set) => bench.sim(stateOf(bench, set));
const Ut = 0.025852;
const peak = (a) => Math.max(...a);

test("base grading in the compact model is the one drawn in the band diagram", () => {
  const S = atomic.solve(stateOf(atomic, { ge: 25 })), { x, Ec, Ev } = S.V.s;
  const base = [...x.keys()].filter((i) => x[i] > 100 && x[i] < 120), gap = (i) => Ec[i] - Ev[i];
  near(S.p.dEg, gap(base[0]) - gap(base.at(-1)), 0.05, "ΔE_g across the base");
  near(S.p.dEg, 0.7 * 0.25 * 0.74, 0.01, "70 % of 25 % Ge at 7.4 meV per %"); // literature: 7.5 meV per % Ge
});

test("gain and transit time follow the graded-base formulas", () => {
  // I_S ratio = e^(ΔE_g0/kT)·η/(1 − e^−η); check against a direct Moll–Ross integral ∫dz/n_i²
  const N = 4000, eg = (z) => 0.74 * 0.25 * (0.3 + 0.7 * z);
  let G = 0, tau = 0;
  for (let k = 0; k < N; k++) G += Math.exp(-eg((k + 0.5) / N) / Ut) / N;
  // τ_B = (W²/D)·∫₀¹ n_i²(z)·∫_z¹ dy/n_i²(y) dz
  let inner = 0;
  for (let k = N - 1; k >= 0; k--) { const z = (k + 0.5) / N; inner += Math.exp(-eg(z) / Ut) / N; tau += Math.exp(eg(z) / Ut) * inner / N; }
  const p = sim({ ge: 25 }).p, si = sim({ ge: 0 }).p;
  near(p.gamma, 1 / G, 0.01, "I_S enhancement");
  near(p.tauB, (4e-12 / 4.5) * tau, 0.02, "τ_B");
  near(si.tauB, 4e-12 / 9, 1e-6, "τ_B of a uniform base, W²/2D");
});

test("germanium raises I_C, not I_B", () => {
  const V = { VBE: 0.7 }, a = sim({ ...V, ge: 25 }).op, b = sim({ ...V, ge: 0 }).op;
  near(a.Ib, b.Ib, 0.03, "I_B at the same V_BE");
  assert.ok(a.Ic / b.Ic > 35);
});

test("speed is that of a 0.13 µm BiCMOS process, and collapses past the Kirk current", () => {
  const R = sim({});
  // Rücker 2010: peak f_T 240 GHz, f_max 330 GHz, BV_CEO 1.7 V
  near(peak(R.fT), 240, 0.15, "peak f_T (GHz)");
  near(peak(R.fmax), 330, 0.15, "peak f_max (GHz)");
  // Kirk current density q·v_sat·N_C = 9.6 mA/µm² at V_CB = 0
  assert.ok(R.sp.Ik > 9.6e-3 && R.sp.Ik < 1.6e-2);
  assert.ok(R.fT.at(-1) < 0.5 * peak(R.fT));
  near(sim(bench.presets[0].set).sp.fT / 1e9, peak(sim(bench.presets[0].set).fT), 0.01, "the peak-f_T scenario sits on the peak");
});

test("terminal I_C slope is 60 mV per decade at low current", () => {
  const a = sim({ VBE: 0.6 }).op.Ic, b = sim({ VBE: 0.66 }).op.Ic;
  near(60 / Math.log10(b / a), 59.5, 0.03, "mV/decade");
});

test("no f_T is quoted in saturation, where the base–collector junction stores charge", () => {
  const ft = (set) => { const st = stateOf(atomic, set); return atomic.readouts(atomic.solve(st), st).find((r) => r[0] === "f_T")[1]; };
  assert.match(ft({ VBE: 0.85, VCE: 0.2 }), /saturated/);
  assert.match(ft({ VBE: 0.85, VCE: 1.5 }), /GHz/);
});

test("output curves rise monotonically from the origin", () => {
  const R = sim({});
  for (const y of R.fam) { assert.equal(y[0], 0); for (let i = 1; i < y.length; i++) assert.ok(y[i] > y[i - 1], `drop at V_CE = ${R.vce[i]}`); }
});
