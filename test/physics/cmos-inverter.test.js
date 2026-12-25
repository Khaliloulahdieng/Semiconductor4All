import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";
import { interp } from "../../src/assets/js/lib/physics.js";

const { atomic, bench } = await loadDevice("cmos-inverter");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ± ${tol}`);
const run = (set) => { const st = stateOf(bench, set); return { st, R: bench.sim(st) }; };
/** Status strip and readouts as text, with a stand-in for the bench drawing API. */
function rendered(st, R) {
  const out = [], push = (rows) => rows.forEach((r) => out.push(r.join(" ")));
  bench.render(R, { st, C: {}, frame: 0, status: push, ro: (_, rows) => push(rows), eqv: (_, t) => out.push(t), plot() {}, q: () => null });
  return out.join("\n");
}
const GRID = [];
for (const VDD of [0.4, 0.5, 0.7, 0.9, 1.2]) for (const f of [0.5e9, 2e9, 10e9]) for (const ratio of [0.5, 2, 4]) for (const CL of [1, 5, 30]) GRID.push({ VDD, f, ratio, CL });

test("every reported delay belongs to a full-swing edge and is shorter than a half period plus the edge", () => {
  let none = 0, some = 0;
  for (const set of GRID) {
    const { st, R } = run(set), T = R.tr, id = JSON.stringify(set);
    if (T.why) { none++; assert.ok(Number.isNaN(T.tpHL) && Number.isNaN(T.tpLH), id); continue; }
    some++;
    assert.ok(Math.min(...T.vo) < 0.1 * st.VDD && Math.max(...T.vo) > 0.9 * st.VDD, id);
    for (const [tp, start] of [[T.tpHL, 0], [T.tpLH, 0.5e12 / st.f]]) {
      const tr = Math.min(0.05 / st.f, 20e-12) * 1e12;
      assert.ok(tp > -tr && tp < 0.5e12 / st.f + tr, `${tp} ps at ${id}`);
      near(interp(T.t, T.vo, start + tr / 2 + tp), st.VDD / 2, 0.01 * st.VDD, `output at the reported delay, ${id}`);
    }
  }
  assert.ok(none > 10 && some > 10);
});

test("an output that never crosses V_DD/2 is reported in words, not as 0.0 ps", () => {
  const { st, R } = run({ VDD: 0.4, f: 10e9, CL: 30 });
  const txt = rendered(st, R);
  assert.match(txt, /output does not switch/);
  assert.doesNotMatch(txt, /NaN|t_pHL.*0\.0 ps/);
});

test("the waveform is periodic, with a full swing in every scenario", () => {
  for (const p of bench.presets) {
    const T = run(p.set).R.tr, n = T.vo.length;
    near(T.vo[0], T.vo[n / 2], 0.001, p.label);
    assert.equal(T.why, "", p.label);
  }
});

test("energy per cycle: at least C_L·V_DD², plus a little short-circuit energy", () => {
  // charging C_L from the rail draws exactly C_L·V_DD² per cycle for a full swing
  for (const set of [{}, { VDD: 0.6, f: 0.5e9 }, { CL: 30, f: 0.5e9 }]) {
    const { st, R } = run(set), r = (R.tr.E * 1e15) / (st.CL * st.VDD ** 2);
    assert.ok(r > 0.98 && r < 1.1, `E/CV² = ${r}`);
  }
});

test("delay agrees with C_L·V_DD/(2I_on) and scales with load", () => {
  const { R } = run({ f: 0.5e9 }), tp = (R.tr.tpHL + R.tr.tpLH) / 2;
  near(tp / R.delay[30], 1.2, 0.2, "transient over estimate at 0.9 V (finite input edge adds a little)");
  const big = run({ f: 0.5e9, CL: 20 }).R.tr;
  near((big.tpHL + big.tpLH) / 2 / tp, 4, 0.8, "4× load");
});

test("transfer curve: threshold and noise margins", () => {
  const V = run({ ratio: 1 / 0.45 }).R.vtc; // equal strengths → symmetric curve
  near(V.VM, 0.45, 1e-3, "V_M = V_DD/2");
  near(V.NML, V.NMH, 2e-3, "equal noise margins");
  assert.ok(V.VIL < V.VM && V.VM < V.VIH && V.NML < 0.45);
  assert.ok(run({ ratio: 0.6 }).R.vtc.VM < run({ ratio: 4 }).R.vtc.VM, "a stronger pMOS raises V_M");
});

test("atomic view: well doping gives the bench's V_t, and electrons leave the grounded source", () => {
  // EKV charge at V_G = V_t: 2nC_oxU_T·0.354/q ≈ 3.2×10¹¹ cm⁻² (1.6 nm oxide)
  const st = stateOf(atomic, { Vin: 0.35, VDD: 1 }), S = atomic.solve(st);
  assert.ok(S.n.ns > 1e11 && S.n.ns < 6e11, `n_s(0.35 V) = ${S.n.ns}`);
  const mid = stateOf(atomic, { Vin: 0.45, VDD: 1 }), z = Object.fromEntries(atomic.scene(atomic.solve(mid), mid).zones.map((q) => [q.id, q]));
  assert.ok(z.nch.vx > 0, "nMOS: electrons from GND (left) to the output (right)");
  assert.ok(z.pch.vx < 0, "pMOS: holes from V_DD (right) to the output (left)");
});

test("delays match an independent integration", () => {
  // separate RK4 solution of the same circuit, 20 000 steps per period: t_pHL, t_pLH in ps
  for (const [set, hl, lh] of [[{}, 36.9, 40.5], [{ VDD: 0.45, f: 0.5e9 }, 249.3, 276.4], [{ ratio: 0.6, f: 1e9 }, 36.7, 123.1]]) {
    const { tr } = run(set).R;
    near(tr.tpHL, hl, 0.01 * hl, "t_pHL"); near(tr.tpLH, lh, 0.01 * lh, "t_pLH");
  }
});

test("the delay estimate is taken at the set supply, not at the nearest plotted point", () => {
  near(run({ VDD: 0.45 }).R.delayNow, 235.2, 0.5, "C_L·V_DD/(2I_on) at 0.45 V (212 ps at 0.46 V)");
});
