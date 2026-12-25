import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("flash-cell");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b}`);
const at = (set) => atomic.solve(stateOf(atomic, set));
const sim = (set) => bench.sim(stateOf(bench, set));
const q = 1.602e-19, COX = (3.9 * 8.854e-14) / 8e-7;

test("tunnel-oxide field equals the Poisson solution in accumulation, depletion and inversion", () => {
  for (const VCG of [-18, -5, 0, 3, 18]) {
    const S = at({ VCG });
    assert.ok(Math.abs(S.E - S.B.s.E[5]) < 5e4, `V_CG ${VCG}: ${S.E} vs ${S.B.s.E[5]}`);
  }
});

test("Fowler–Nordheim constants include the oxide effective mass", () => {
  // slope of ln(J/E²) against 1/E: B = 6.83e7·√m·φ^1.5, m ≈ 0.4 (Lenzlinger and Snow 1969) and φ = 3.2 eV give 2.5e8 V/cm
  const { Es, Js } = sim({}), g = (i) => Math.log(Js[i] / Es[i] ** 2), i = 70, j = 100;
  near(-(g(j) - g(i)) / (1 / Es[j] - 1 / Es[i]), 2.5e8, 0.05, "B");
  const J10 = Js[Es.findIndex((e) => e >= 1e7)];
  assert.ok(J10 > 1e-4 && J10 < 1e-2, `J at 10 MV/cm ${J10}`);
});

test("floating-gate capacitances and the threshold shift are consistent", () => {
  const Ct = 9e-17, a = 0.6;
  near(COX * 8e-11, (1 - a) * Ct, 0.06, "tunnel-oxide capacitance is the rest of C_T");
  const R = sim({});
  near(R.vtNow - R.vt0, (R.tr.nEnd * q) / (a * Ct), 1e-3, "ΔV_t = n·q/C_CG");
});

test("standard pulses work: program, erase, and the scenarios keep their promise", () => {
  const [p18, p15, p20, ers] = bench.presets.map((p) => sim(p.set));
  assert.ok(p18.vtNow > 4 && p18.vtNow < 7 && p20.vtNow > 4 && p15.vtNow < 4, "18 V/1 ms and 20 V/10 µs program, 15 V falls short");
  // Aritome 2013: 17–18 V for 1 ms erases a NAND cell to a negative threshold, about −3 V
  assert.ok(ers.vtNow < 0 && ers.vtNow > -4);
  const E = Math.abs(p18.tr.E.at(-1));
  assert.ok(E > 9e6 && E < 1.1e7, "programming self-limits near 10 MV/cm");
  assert.ok(p18.read.before > 1e-7 && p18.read.now < 1e-7, "the read voltage separates the two states");
});

test("threshold follows the pulse volt for volt and gains per decade of time", () => {
  // incremental step pulse programming: ΔV_t = ΔV_CG once tunnelling self-limits
  near(sim({ Vp: 19 }).vtNow - sim({ Vp: 18 }).vtNow, 1, 0.02, "V per V");
  const dec = sim({ lpw: -2 }).vtNow - sim({ lpw: -3 }).vtNow;
  assert.ok(dec > 0.7 && dec < 1.5, `${dec} V per decade`);
});

test("retention: 10 % loss after ten years at 85 °C, accelerated with 1.1 eV", () => {
  const loss = (Tret, t) => { const R = sim({ Tret }), i = R.tret.findIndex((x) => x >= t); return 1 - (R.ret[i] * 0.6 - 0.8) / (R.vtStart * 0.6 - 0.8); };
  near(loss(85, 3.15e8), 0.1, 0.1, "loss at 85 °C");
  // Arrhenius factor between 85 and 125 °C: exp(1.1/k·(1/358 − 1/398)) = 36
  near(loss(125, 3.15e8 / 36), loss(85, 3.15e8), 0.1, "same loss 36 times sooner at 125 °C");
});

test("pulse results match an independent integration", () => {
  // separate event-stepped solution (one electron at a time) with the exact surface potential: V_t after the pulse
  for (const [set, vt] of [[{}, 6.42], [{ Vp: 15 }, 3.43], [{ Vp: 20, lpw: -5 }, 5.72], [{ mode: "ers" }, -1.84]]) assert.ok(Math.abs(sim(set).vtNow - vt) < 0.03, `${JSON.stringify(set)}: ${sim(set).vtNow} vs ${vt}`);
});
