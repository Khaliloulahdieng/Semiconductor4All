// Every device must compute without throwing at its defaults, in every scenario and at the ends of every control.
import test from "node:test";
import assert from "node:assert/strict";
import { DEVICES, loadDevice, controlsOf, stateOf } from "./helpers.js";

const hasBadText = (rows) => rows.some((r) => r.some((c) => typeof c === "string" && /NaN|Infinity|undefined/.test(c)));

function statesOf(def) {
  const states = [stateOf(def), ...(def.presets || []).map((p) => stateOf(def, p.set))];
  for (const it of controlsOf(def)) {
    if (it.min !== undefined) states.push(stateOf(def, { [it.id]: it.min }), stateOf(def, { [it.id]: it.max }));
    else if (it.type === "seg") for (const [v] of it.options) states.push(stateOf(def, { [it.id]: v }));
  }
  return states;
}

for (const id of DEVICES) {
  test(`${id}: atomic view`, async () => {
    const { atomic } = await loadDevice(id);
    for (const st of statesOf(atomic)) {
      const S = atomic.solve(st);
      atomic.scene(S, st);
      assert.ok(!hasBadText(atomic.readouts(S, st)), `bad readout at ${JSON.stringify(st)}`);
      if (atomic.bands) for (const c of atomic.cuts) atomic.bands(S, st, c.id);
    }
  });
  test(`${id}: test bench`, async () => {
    const { bench } = await loadDevice(id);
    for (const st of statesOf(bench)) assert.ok(bench.sim(st), `no result at ${JSON.stringify(st)}`);
  });
}
