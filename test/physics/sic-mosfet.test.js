import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("sic-mosfet");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b}`);
const at = (set) => { const st = stateOf(atomic, set), S = atomic.solve(st); return { S, ro: (n) => atomic.readouts(S, st).find((r) => r[0].startsWith(n))[1] }; };
const sim = (set) => bench.sim(stateOf(bench, set));
const COX = (3.9 * 8.854e-14) / 50e-7, q = 1.602e-19;

test("the drift layer blocks 1200 V below the critical field", () => {
  // punch-through trapezoid: E = V/W + qN_D·W/2ε = 1.2 + 0.75 = 1.95 MV/cm; critical field 2–4 MV/cm (Ayalew, TU Wien)
  near(at({ VDS: 1200 }).S.Emax, 1.95e6, 0.02, "peak field at 1200 V");
  near(sim({ Vbus: 1200 }).sic.Emax, 1.95e6, 0.02, "bench peak field");
  assert.ok(at({ VDS: 0 }).S.Emax < 1.5e5, "reads the blocking junction, not the n⁺/p-well one");
});

test("silicon needs about 100 µm for 1200 V", () => {
  // Baliga: W = 2.58e-6·BV^(7/6) cm = 101 µm
  near(parseFloat(at({ VDS: 1200 }).ro("Silicon")), 101, 0.05, "Si drift (µm)");
});

test("trapped and free charge share the gate charge, and bench V_t follows the gate cut", () => {
  for (const Dit of [1e11, 1e12, 5e12]) {
    const on = at({ VGS: 18, Dit }).S.M, Vt = 18 - (q * on.ns) / COX;
    near(on.nit, 0.6 * Dit, 0.03, "filled traps in strong inversion");
    near(sim({ Dit }).p.Vt, Vt, 0.05, `V_t at D_it ${Dit}`);
  }
  // free electrons never fall as the gate rises (the old fixed ramp emptied the channel at 5e12)
  const ns = [4, 6, 8, 10, 14, 18].map((VGS) => at({ VGS, Dit: 5e12 }).S.M.ns);
  for (let i = 1; i < ns.length; i++) assert.ok(ns[i] > ns[i - 1]);
});

test("on-resistance: above the SiC limit, below the silicon limit, realistic rise with temperature", () => {
  const cold = sim({ Tj: 25 }).ron, hot = sim({ Tj: 175 }).ron, rsp = cold * 0.1;
  assert.ok(rsp > 2.95e-11 * 1200 ** 2.28 && rsp < 5.93e-9 * 1200 ** 2.5); // Kimoto 2022; Park (TU Wien) eq. 3.39
  near(hot / cold, 1.6, 0.1, "R_on(175 °C)/R_on(25 °C)"); // C3M0075120K datasheet: 120/75 mΩ
});

test("transfer curves cross: hot conducts more at low gate drive and less at high", () => {
  const [c, , h] = sim({}).tr, n = c.length - 1;
  assert.ok(h[20] > c[20] && h[n] < c[n]);
});
