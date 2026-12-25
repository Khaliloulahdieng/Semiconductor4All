// Physical facts the grating-coupler model must respect.
import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("grating-coupler");
const run = (set = {}) => bench.sim(stateOf(bench, set));
const preset = (re) => run(bench.presets.find((p) => re.test(p.label)).set);
const near = (v, ref, tol, what) => assert.ok(Math.abs(v - ref) <= tol, `${what}: ${v} is not ${ref} ± ${tol}`);

// TE0 effective index of a silicon slab (t in µm) in oxide: tan(κt/2) = γ/κ, solved here independently of the device code.
function slab(t, lam) {
  const k = (2 * Math.PI) / lam, ns = 3.4757 - 0.0757 * (lam - 1.55), no = 1.444 - 0.0117 * (lam - 1.55); // material dispersion near 1550 nm
  let a = no, b = ns;
  for (let i = 0; i < 80; i++) {
    const n = (a + b) / 2, q = k * Math.sqrt(ns * ns - n * n), g = k * Math.sqrt(n * n - no * no);
    if ((q * t) / 2 > Math.atan(g / q)) a = n; else b = n;
  }
  return a;
}

test("phase matching uses real slab indices: beam angle and its slope", () => {
  const theta = (lam) => (Math.asin((slab(0.22, lam) + slab(0.15, lam)) / 2 - lam / 0.616) * 180) / Math.PI;
  near(run().c.th, theta(1.55), 0.8, "angle at 1550 nm (°)");
  near(run({ lam: 1580 }).c.th - run({ lam: 1520 }).c.th, theta(1.58) - theta(1.52), 0.3, "swing over 60 nm (°)");
  near(run().c.th, 10, 0.5, "default grating aims at the 10° fibre");
});

test("overlap of a uniform grating with a Gaussian mode is capped at 80 %", () => {
  // Zhao & Fan, arXiv:2002.05885, citing Orobtchouk
  let best = 0;
  for (let etch = 40; etch <= 120; etch += 5) for (let xf = 0; xf <= 8; xf += 0.5) best = Math.max(best, run({ etch, xf }).c.ov);
  near(best, 0.8, 0.012, "best overlap");
});

test("directionality comes from the substrate reflection", () => {
  // about 65 % for standard uniform gratings (Marchetti 2017); a thin-film calculation of a 70 nm etched 220 nm slab gives 0.27 to 0.69
  near(run().c.D, 0.66, 0.05, "D at 2 µm BOX");
  const D = run().D;
  near(Math.max(...D), 0.69, 0.04, "best D");
  near(Math.min(...D), 0.28, 0.04, "worst D");
  near(preset(/destructive/).c.D, 0.28, 0.04, "the destructive preset really sits at the minimum");
});

test("the optimised preset is the optimum and its loss is realistic", () => {
  const R = preset(/Optimised/);
  // more than 2.6 dB for a uniform grating in 220 nm SOI (arXiv:1711.02228)
  near(R.pk, -2.9, 0.3, "peak coupling (dB)");
  near(10 * Math.log10(R.c.eta), Math.max(...R.al), 0.1, "fibre position within 0.1 dB of the best one");
  near(R.bw1, 38, 6, "1 dB bandwidth (nm)");
  assert.ok(10 * Math.log10(preset(/misaligned/).c.eta) < 10 * Math.log10(R.c.eta) - 1.5);
});

test("a 1 dB band cut by the plotted window is given as a lower bound", () => {
  assert.equal(run().bwTxt, `${run().bw1.toFixed(0)} nm`);
  assert.match(preset(/Wrong fibre angle/).bwTxt, /^> /);
});

test("coupling never exceeds 100 % and both views agree", () => {
  for (const box of [0.8, 1.65, 1.95, 3.2]) for (const etch of [20, 90, 160]) { const c = run({ box, etch }).c; assert.ok(c.eta >= 0 && c.eta <= c.D * c.ov); }
  near(atomic.solve(stateOf(atomic)).c.eta, run().c.eta, 1e-9, "atomic view versus bench");
});
