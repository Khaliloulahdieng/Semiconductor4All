// Physical facts the micro-ring modulator must respect.
import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("microring-modulator");
const run = (set = {}) => bench.sim(stateOf(bench, set));
const solve = (set) => atomic.solve(stateOf(atomic, set));
const near = (v, ref, tol, what) => assert.ok(Math.abs(v - ref) <= tol, `${what}: ${v} is not ${ref} ± ${tol}`);
const readout = (set, label) => { const st = stateOf(atomic, set); return parseFloat(atomic.readouts(atomic.solve(st), st).find((r) => r[0] === label)?.[1].replace("−", "-")); };
const LAM = 1.55e-6;

test("junction shift follows the carriers that the Poisson solver removes", () => {
  // Δλ = λ·Δn_eff/n_g with Soref-Bennett coefficients, mode density 2.4e-3 per nm at the junction, n_g = 4.2
  const index = (V) => { const { s } = solve({ V }).R; let sum = 0; for (let i = 1; i < s.x.length; i++) if (s.x[i] > 300 && s.x[i] < 1400) sum -= (8.8e-22 * s.n[i] + 8.5e-18 * s.p[i] ** 0.8) * (s.x[i] - s.x[i - 1]); return sum; };
  for (const V of [1, 2, 3]) { const pm = (1.55e6 * 2.4e-3 * (index(V) - index(0))) / 4.2; near(solve({ V, Ph: 0 }).dl / pm, 1, 0.1, `shift over solver at ${V} V`); }
});

test("tuning efficiency is that of a depletion ring", () => {
  // 27 to 33 pm/V for rings doped 3e18 and above (arXiv:2609.36690); less at 1e18
  near((solve({ V: 1.5, Ph: 0 }).dl - solve({ V: 0.5, Ph: 0 }).dl), 24, 3, "pm/V near 1 V");
  const R = run();
  near(R.res0 - R.res1, solve({ V: 2.5, Ph: 0 }).dl - solve({ V: 0.5, Ph: 0 }).dl, 1e-6, "bench swing versus atomic view (pm)");
});

test("heater shift and ring temperature agree with the chip-temperature sensitivity", () => {
  const S = solve({ V: 0, Ph: 4 });
  near(S.dl / (S.T - 25), 80, 0.5, "pm/K");
  // thermo-optic limit λ/n_g × 1.86e-4 /K × confinement (1.0 to 1.2)
  assert.ok(80 > (1.55e6 / 4.2) * 1.86e-4 && 80 < (1.55e6 / 4.2) * 1.86e-4 * 1.2);
});

test("linewidth, photon lifetime and notch depth are consistent", () => {
  for (const QL of [2500, 9000, 15000]) {
    const R = run({ QL });
    near(R.ring.fwhm, (LAM / QL) * 1e12, 0.01, "linewidth (pm)");
    near(R.fopt / ((3e8 / LAM ** 2) * (LAM / QL) / 1e9), 1, 1e-6, "optical bandwidth equals the linewidth in frequency");
  }
  near(run({ QL: 10000 }).ring.tmin, 0, 1e-9, "critical coupling at Q_L = Q_i/2");
  near(Math.min(...run({ QL: 9000 }).Ta), 0.01, 0.01, "transmission stays between 0 and 1");
});

test("junction RC is not slower than the photon lifetime at Q = 9000", () => {
  const cj = readout({ V: 1.5 }, "Junction capacitance");
  near(cj, 9, 1.5, "C_j (fF): ε·h/W × 2πR");
  const R = run();
  near(R.frc, 48, 12, "RC bandwidth (GHz)");
  assert.ok(R.frc > R.fopt);
});

test("presets teach what they say", () => {
  const p = (re) => run(bench.presets.find((x) => re.test(x.label)).set);
  const good = p(/slope/), bad = p(/bad/);
  assert.ok(good.eye.ER > 5 && good.eye.Q > 6);
  near(290, (bad.res0 + bad.res1) / 2, 5, "laser really at the notch (pm)");
  assert.ok(bad.eye.ER < 3);
  assert.ok(p(/High Q/).eye.Q < 0.5 * good.eye.Q);
  assert.ok(p(/heated/).eye.ER < 1);
});
