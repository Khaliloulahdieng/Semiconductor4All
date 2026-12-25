// Physical facts the Ge photodiode must respect.
import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("ge-photodiode");
const run = (set = {}) => bench.sim(stateOf(bench, set));
const solve = (set) => atomic.solve(stateOf(atomic, set));
const near = (v, ref, tol, what) => assert.ok(Math.abs(v - ref) <= tol, `${what}: ${v} is not ${ref} ± ${tol}`);

test("responsivity stays below the quantum limit qλ/hc", () => {
  for (const L of [5, 15, 50]) { const R = run({ L }); R.lams.forEach((l, i) => assert.ok(R.Rl[i] <= l / 1239.84)); }
  near(run().o.R, 0.92, 0.18, "A/W at 1550 nm: 0.75 to 1.1 published (Photonics 2014, 1, 162)");
});

test("absorption follows strained germanium", () => {
  near(run({ lam: 1310 }).o.a, 7956, 800, "cm⁻¹ at 1310 nm (arXiv:1906.04676)");
  // about 50 cm⁻¹ and 0.087 A/W at 1600 nm, 300 K (PMC12113715)
  near(run({ lam: 1600 }).o.a, 50, 25, "cm⁻¹ at 1600 nm");
  assert.ok(run({ lam: 1600 }).o.R < 0.1);
  assert.ok(run({ lam: 1550 }).o.a > 10 * run({ lam: 1610 }).o.a, "collapses past the direct edge (0.768 to 0.80 eV)");
});

test("bandwidth: transit time and capacitance", () => {
  // 0.45·v/W with v = 6e6 cm/s and W = 0.4 µm is 67.5 GHz at saturation (arXiv:1904.05744)
  const R = run({ VR: 3 });
  assert.ok(R.bw.ftr < 67.5 && R.bw.ftr > 58, `f_tr ${R.bw.ftr}`);
  // C per length scaled from 2.1 fF/µm at 0.27 µm (L. He 2012, 4 µm wide) to 0.4 µm and 1 to 4 µm widths: 0.35 to 1.4
  const c = (run({ L: 50 }).bw.C - run({ L: 10 }).bw.C) * 1e15 / 40;
  assert.ok(c > 0.7 && c < 1.4, `${c} fF/µm`);
  assert.ok(run({ L: 50 }).bw.f3 < 0.65 * run({ L: 15 }).bw.f3, "a long diode is RC limited");
});

test("the 50 µm preset shows a slow eye, the 15 µm one at the same rate does not", () => {
  const slow = run(bench.presets.find((p) => /slow/.test(p.label)).set), fast = run({ rate: 100, L: 15 });
  assert.ok(slow.eye.Q < 6 && fast.eye.Q > 10, `Q ${slow.eye.Q} and ${fast.eye.Q}`);
});

test("receiver noise is at least the thermal noise of a 50 Ω load", () => {
  // noise over the settled second half of every bit, at a slow rate where ISI is absent
  const R = run({ rate: 10, P: 0.02 });
  let sum = 0, n = 0;
  for (let i = 0; i < R.N; i++) if (i % R.spb >= R.spb / 2) { sum += (R.I[i] - 1000 * R.o.R * R.P[i]) ** 2; n++; }
  near(Math.sqrt(sum / n), Math.sqrt((4 * 1.381e-23 * 300 * R.bw.f3 * 1e9) / 50) * 1e6, 0.3, "noise (µA rms)");
});

test("the field sweeps the intrinsic Ge at 0 V and collapses in forward bias", () => {
  const depl = (VR) => { const st = stateOf(atomic, { VR }); return atomic.scene(atomic.solve(st), st).depl.length; };
  assert.equal(depl(0), 1);
  assert.equal(depl(-0.5), 0);
  const { s } = solve({ VR: 1 }).V;
  near(s.E[s.x.findIndex((x) => x >= 270)], (1 + 0.45) / 0.4e-4, 4e3, "mid i-Ge field equals (V_bi + V_R)/W (V/cm)");
});

test("dark current is never negative", () => { for (const VR of [-0.4, 0, 1, 3]) assert.ok(run({ VR }).Idark >= 0); });
