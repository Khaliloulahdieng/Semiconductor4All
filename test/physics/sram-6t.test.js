import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { loadDevice, stateOf } from "../helpers.js";
import { interp } from "../../src/assets/js/lib/physics.js";

const { atomic, bench } = await loadDevice("sram-6t");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ± ${tol}`);
const sim = (set) => bench.sim(stateOf(bench, set));

// Values of the original solver (32 bisection steps per node, about 160 ms per run): [state, hold, read, write margin (mV), t_sense (ps), peak Q (mV)]
const REF = [
  [{}, 302, 156, 299, 285, 85],
  [{ CR: 1 }, 313, 120, 336, 370, 142],
  [{ PR: 2 }, 315, 175, 186, 285, 85],
  [{ VDD: 0.45, dvt: 0.08 }, 158, 42, 177, NaN, 31],
  [{ WL: 0.85 }, 302, 197, 159, 423, 54],
];
test("faster solver keeps the original results", () => {
  for (const [set, hold, read, wm, ts, peak] of REF) {
    const R = sim(set), id = JSON.stringify(set);
    near(R.hold.snm * 1e3, hold, 0.6, `hold SNM ${id}`); near(R.read.snm * 1e3, read, 0.6, `read SNM ${id}`);
    near(R.wm * 1e3, wm, 0.6, `write margin ${id}`); near(Math.max(...R.tr.q) * 1e3, peak, 0.6, `read bump ${id}`);
    if (isNaN(ts)) assert.ok(isNaN(R.tr.tsense)); else near(R.tr.tsense * 1e12, ts, 1.01, `t_sense ${id}`);
  }
});

test("one slider move is fast", () => {
  for (let k = 0; k < 5; k++) sim({ VDD: 0.7 }); // warm up the compiler
  const ms = [0.6, 0.7, 0.8, 0.9, 1.0].map((VDD) => { const t = performance.now(); sim({ VDD }); return performance.now() - t; }).sort((a, b) => a - b);
  assert.ok(ms[0] < 60, `best run ${ms[0].toFixed(0)} ms (about 15 ms on the development machine; the original took 160 ms)`);
});

test("SNM is the DC noise that just destroys the stored bit (Seevinck)", () => {
  // insert a noise voltage in series with both inputs, in the worst polarity, and look for the largest one that still holds the bit
  for (const set of [{}, { CR: 1 }, { dvt: 0.06 }]) for (const kind of ["hold", "read"]) {
    const b = sim(set)[kind], hi = b.xs[b.xs.length - 1];
    const f1 = (q) => interp(b.xs, b.A, q), f2 = (qb) => interp(b.xs, b.B, qb);
    const holds = (vn, s) => { let q = s ? 0 : hi, qb = s ? hi : 0; for (let k = 0; k < 400; k++) { qb = f1(q + (s ? vn : -vn)); q = f2(qb - (s ? vn : -vn)); } return s ? qb > q : q > qb; };
    const limit = (s) => { let lo = 0, up = hi; for (let k = 0; k < 14; k++) { const m = (lo + up) / 2; if (holds(m, s)) lo = m; else up = m; } return lo; };
    near(Math.min(limit(true), limit(false)), b.snm, 0.006, `${kind} ${JSON.stringify(set)}`);
  }
});

test("sizing trends: cell ratio, pull-up ratio, mismatch", () => {
  const n = sim({}), cr1 = sim({ CR: 1 });
  // arXiv 2411.18114: a cell ratio of 1 costs about 25 % of the read margin and still reads safely
  near(cr1.read.snm / n.read.snm, 0.75, 0.05, "read SNM at CR = 1 over CR = 2");
  assert.ok(Math.max(...cr1.tr.q) < cr1.trip, "no read upset");
  assert.ok(n.read.snm < n.hold.snm);
  assert.ok(sim({ PR: 2 }).wm < n.wm, "a strong pull-up makes writing harder");
  assert.ok(sim({ dvt: 0.08 }).read.snm < n.read.snm && sim({ dvt: -0.08 }).read.snm < n.read.snm);
});

test("trip point includes the pass-gate and the mismatch of the QB side", () => {
  const n = sim({});
  near(interp(n.read.xs, n.read.A, n.trip), n.trip, 2e-3, "V_out = V_in on the read curve");
  assert.ok(sim({ dvt: 0.1 }).trip > n.trip + 0.02, "a weak pull-down trips later");
});

test("sense time is C_BL·ΔV/I_read", () => {
  const T = sim({}).tr, i = T.t.findIndex((t) => t >= 200), I = ((T.bl[i] - T.bl[i + 50]) * 25e-15) / 50e-12;
  near(T.tsense / ((25e-15 * 0.1) / I), 1.03, 0.08, "sense time over the estimate (the word line needs time to rise)");
});

test("atomic view: V_t as in the bench, and channels referred to their own source", () => {
  const S = (set) => atomic.solve(stateOf(atomic, set));
  const off = S({ bit: 0, WL: 0.35, BL: 0.9 }).pg.ns; // EKV charge at threshold ≈ 3.3×10¹¹ cm⁻²
  assert.ok(off > 1e11 && off < 6e11, `n_s at V_WL = 0.35 V: ${off}`);
  assert.ok(S({ bit: 1, WL: 0.9, BL: 0.9 }).pg.ns < 1e9, "both nodes at V_DD: the pass-gate is off");
  assert.ok(S({ bit: 0, WL: 0.9, BL: 0.9 }).pg.ns > 1e12);
  assert.equal(S({ bit: 1, WL: 0.9, BL: 0 }).QB > 0.8, true, "write flips the cell");
});
