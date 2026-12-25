// Scenarios, shareable links and CSV export: the pure functions behind the panel buttons.
import test from "node:test";
import assert from "node:assert/strict";
import { DEVICES, loadDevice, stateOf } from "./helpers.js";
import { decodeState, encodeState, formatHash, initialState, parseHash, presetState } from "../src/assets/js/lib/controls.js";
import { csvOf, fmt } from "../src/assets/js/lib/plot.js";

const GROUPS = [
  { items: [
    { id: "VDD", min: 0.4, max: 1.2, step: 0.05, value: 0.8 },
    { id: "CL", min: 1, max: 50, step: 1, value: 5 },
    { type: "note", text: "no value" },
  ] },
  { items: [
    { id: "mode", type: "seg", options: [["dc", "DC"], ["a&b", "A & B"], [2, "Two"]], value: "dc" },
    { id: "noise", type: "check", value: true },
  ] },
];
const DEF = { VDD: 0.8, CL: 5, mode: "dc", noise: true };

test("a preset starts from the defaults, whatever was set before", () => {
  const st = initialState(GROUPS);
  Object.assign(st, presetState(GROUPS, { set: { VDD: 0.45 } }));
  Object.assign(st, presetState(GROUPS, { set: { CL: 30 } }));
  assert.deepEqual(st, { ...DEF, CL: 30 });
  assert.deepEqual(presetState(GROUPS), DEF, "no preset means reset");
});

test("a link holds only what differs from the defaults", () => {
  assert.equal(encodeState(GROUPS, DEF), "");
  assert.equal(formatHash("bench", ""), "#bench");
  const st = { VDD: 0.45, CL: 5, mode: "a&b", noise: false, run: true };
  const hash = formatHash("bench", encodeState(GROUPS, st));
  assert.equal(hash, "#bench?VDD=0.45&mode=a%26b&noise=0");
  const { view, query } = parseHash(hash);
  assert.equal(view, "bench");
  assert.deepEqual(decodeState(GROUPS, query), { VDD: 0.45, CL: 5, mode: "a&b", noise: false });
});

test("old #atomic and #bench links still parse", () => {
  assert.deepEqual(parseHash("#atomic"), { view: "atomic", query: "" });
  assert.deepEqual(parseHash(""), { view: "", query: "" });
});

test("nothing in a link is trusted", () => {
  const d = (q) => decodeState(GROUPS, q);
  assert.equal(d("VDD=99").VDD, 1.2);
  assert.equal(d("VDD=-1e300").VDD, 0.4);
  assert.equal(d("VDD=0.473").VDD, 0.45, "snapped to the step");
  for (const bad of ["", "abc", "NaN", "Infinity", "-Infinity", "1,2", "<b>"]) assert.equal(d("VDD=" + encodeURIComponent(bad)).VDD, 0.8, bad);
  assert.equal(d("mode=<img src=x>").mode, "dc");
  assert.equal(d("mode=2").mode, 2, "option values keep their type");
  assert.equal(d("noise=maybe").noise, true);
  assert.deepEqual(d("__proto__=1&constructor=2&run=1&zzz=3&%E0%A4%A"), DEF);
});

for (const id of DEVICES) {
  test(`${id}: every scenario survives a round trip through a link`, async () => {
    const dev = await loadDevice(id);
    for (const view of ["atomic", "bench"]) {
      const { controls, presets = [] } = dev[view];
      for (const p of presets) {
        const st = presetState(controls, p);
        assert.deepEqual(st, stateOf(dev[view], p.set));
        assert.deepEqual(decodeState(controls, encodeState(controls, st), presets), st, `${view}: ${p.label}`);
      }
    }
  });
}

test("CSV: axis labels as headers, one shared x column", () => {
  const x = [0, 1, 2];
  const csv = csvOf([{ xlabel: "V_G (V)", ylabel: "I_D (µA)", series: [{ x, y: [1, 2, NaN], label: "n, fast" }, { x: [0, 1, 2], y: [4, 5, 6] }] }]);
  assert.equal(csv, 'V_G (V),"I_D (µA) [n, fast]",I_D (µA) [curve 2]\r\n0,1,4\r\n1,2,5\r\n2,,6\r\n');
});

test("CSV: curves with their own x, a second plot, eye diagrams, no curve", () => {
  assert.equal(csvOf([{ xlabel: "t", ylabel: "v", series: [{ x: [0, 1], y: [2, 3], label: "a" }, { x: [5], y: [6], label: "b" }] }]),
    "t [a],v [a],t [b],v [b]\r\n0,2,5,6\r\n1,3,,\r\n");
  assert.equal(csvOf([{ xlabel: "t", ylabel: "v", series: [{ x: [0], y: [1] }] }, undefined, { xlabel: "f", ylabel: "S", series: [{ x: [9], y: [8] }] }]), "t,v,f,S\r\n0,1,9,8\r\n");
  assert.equal(csvOf([{ xlabel: "t", ylabel: "v", series: [{ segs: [[[0, 1], [2, 3]], [[0], [4]]] }] }]), "t,v,trace\r\n0,2,1\r\n1,3,1\r\n0,4,2\r\n");
  assert.equal(csvOf([{ xlabel: "t", series: [] }]), "\r\n");
});

test("axis numbers: neighbouring ticks never read the same", () => {
  assert.deepEqual([10000, 12000, 14000].map(fmt), ["10000", "12000", "14000"]);
  assert.deepEqual([0.002, 0.0025, 0.003].map(fmt), ["2e-3", "2.5e-3", "3e-3"]);
  assert.deepEqual([0, 0.05, -1.5, 1e5].map(fmt), ["0", "0.05", "-1.5", "1e+5"]);
});
