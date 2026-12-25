// Physical facts the Mach-Zehnder modulator must respect, mostly against the 3 mm device of
// R. Ding, PhD thesis, University of Washington (2014), "[Ding]" below.
import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("mzm-modulator");
const run = (set = {}) => bench.sim(stateOf(bench, set));
const solve = (VR) => atomic.solve(stateOf(atomic, { VR }));
const near = (v, ref, tol, what) => assert.ok(Math.abs(v - ref) <= tol, `${what}: ${v} is not ${ref} ± ${tol}`);
const phaseAt = (R, V) => { const i = R.vr.findIndex((v) => Math.abs(v - V) < 1e-6); return R.ph[i]; };

test("atomic view and bench describe the same junction", () => {
  const R = run();
  for (const V of [1, 2, 5]) near(phaseAt(R, V), solve(V).J.dphi, 1e-6, `phase at ${V} V (rad)`);
  for (const VR of [0, 2, 5]) near(run({ VR }).cj, solve(VR).J.C * 1e15, 1e-6, `C_j at ${VR} V (fF)`);
});

test("phase follows the carriers that the Poisson solver removes", () => {
  // Soref-Bennett at 1550 nm: Δn = −8.8e-22·ΔN − 8.5e-18·ΔP^0.8, mode density 2.4e-3 per nm at the junction
  const index = (V) => { const { s } = solve(V).L; let sum = 0; for (let i = 1; i < s.x.length; i++) if (s.x[i] > 300 && s.x[i] < 1500) sum -= (8.8e-22 * s.n[i] + 8.5e-18 * s.p[i] ** 0.8) * (s.x[i] - s.x[i - 1]); return sum; };
  for (const V of [1, 2, 4]) { const phi = ((2 * Math.PI) / 1.55e-6) * 3e-3 * 2.4e-3 * (index(V) - index(0)); near(solve(V).J.dphi / phi, 1, 0.1, `depletion law over solver at ${V} V`); }
});

test("the mode density at the junction is that of a real rib", () => {
  // 2D quasi-TE finite-difference mode solver, 500 × 220 nm rib, 90 nm slab, 1550 nm: dn_eff/dn = 2.72e-3, 2.63e-3 and 2.37e-3
  // per nm of strip at 0, 40 and 80 nm from the centre. Edges move from 35 to 61 nm between 0 and 2 V.
  const { J } = solve(2), W0 = solve(0).J.W;
  const dn = (8.8e-22 * 5e17 + 8.5e-18 * 5e17 ** 0.8) / 2; // mean index step per nm, equal n and p sides
  near(J.dneff / ((J.W - W0) * dn), 2.55e-3, 0.25e-3, "mode density (1/nm)");
});

test("capacitance is the depletion capacitance of a 220 nm high junction", () => {
  // ε·h/W: about 185 pF/m at 2 V. Measured: 190 pF/m at 1 V [Ding], about 200 pF/m (Thomson 2011)
  const eps = 11.7 * 8.854e-14;
  near(run({ VR: 2 }).cj, ((eps * 220e-7 * 0.3) / (solve(2).J.W * 1e-7)) * 1e15, 3, "C_j (fF)");
  near(run({ VR: 1 }).cj / 3, 215, 45, "pF/m at 1 V");
});

test("efficiency and loss are realistic", () => {
  const R = run({ VR: 1 });
  near(R.Vpi * 0.3, 1.7, 0.35, "V_πL at 1 V (V·cm), 1.7 simulated in [Ding]");
  near(solve(1).J.dB, 3.9, 0.6, "3 mm arm loss (dB): 11.1 dB/cm of carriers + 2 dB/cm of scattering in [Ding]");
  assert.ok(solve(5).J.dB < solve(0).J.dB, "reverse bias removes absorbing carriers");
});

test("bandwidth is that of a lossy travelling-wave electrode", () => {
  near(run({ VR: 1 }).bw, 26, 5, "f_EO at 1 V (GHz), 30 measured and 23 for the 6.4 dB RF point in [Ding]");
  const bw = [0, 1, 2, 5].map((VR) => run({ VR }).bw);
  for (let i = 1; i < bw.length; i++) assert.ok(bw[i] > bw[i - 1], "less capacitance is faster");
});

test("presets teach what they say", () => {
  const p = (re) => run(bench.presets.find((x) => re.test(x.label)).set);
  const a = p(/25 Gb/), b = p(/56 Gb/);
  assert.ok(!a.fwd && a.bw > 0.6 * 25, "25 Gb/s is clean");
  assert.ok(!b.fwd && b.bw < 0.6 * 56, "56 Gb/s is bandwidth limited, not forward biased");
  // drive reached half a bit after a transition, as a share of the settled swing
  const mid = (R) => { for (let k = 5; ; k++) if (R.raw[k * R.spb] !== R.raw[k * R.spb - 1]) return Math.abs(R.xf[k * R.spb + R.spb / 2]); };
  assert.ok(mid(a) > 0.9 && mid(b) < 0.7, `rounded edges: ${mid(a)} at 25, ${mid(b)} at 56 Gb/s`);
  assert.ok(p(/Forward/).fwd);
  assert.ok(p(/doubling/).h2 > 20 * p(/doubling/).h1);
});

test("the output never exceeds the input", () => {
  for (const VR of [0, 2, 5]) { const R = run({ VR }); assert.ok(Math.max(...R.P) < R.Pin); }
  assert.match(bench.cards.find((c) => c.id === "atr").eq, /\|r·t.*\(1−r\)·t/, "both MMIs count, so the amplitudes are r and 1−r");
});
