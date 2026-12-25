import test from "node:test";
import assert from "node:assert/strict";
import { loadDevice, stateOf } from "../helpers.js";

const { atomic, bench } = await loadDevice("rfsoi-switch");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b}`);
const at = (set) => atomic.solve(stateOf(atomic, set));
const sim = (set) => bench.sim(stateOf(bench, set));
const q = 1.602e-19;

test("fixed BOX charge is mirrored by the parasitic layer and the handle dopants", () => {
  // 2×10¹¹ cm⁻² of fixed charge: electrons can never exceed it plus what the RF swing induces through 400 nm of BOX
  const Cbox = (3.9 * 8.854e-14) / 400e-7, ns = at({ VG: -2.5, Vsub: 0 }).psc;
  assert.ok(ns > 1e11 && ns < 2e11, `PSC ${ns}`);
  // ±2 V on the handle moves the layer by C_BOX·ΔV/q ≈ 1.1×10¹¹ cm⁻² each way
  near(at({ VG: -2.5, Vsub: -2 }).psc - ns, (Cbox * 2) / q, 0.05, "modulation by the RF swing");
  assert.ok(at({ VG: -2.5, Vsub: -2, tr: true }).psc < 1e-3 * ns, "traps remove the layer");
});

test("channel charge follows C_ox(V_G − V_t)", () => {
  // 5 nm oxide: 6.9e-7 F/cm²; V_t ≈ 0.1 to 0.4 V for a 1e17 body and an n⁺ gate
  const ns = at({ VG: 2.5 }).front, hi = (6.9e-7 * 2.4) / q, lo = (6.9e-7 * 2.0) / q;
  assert.ok(ns > lo && ns < hi, `${ns}`);
});

test("insertion loss agrees with the dissipated power, and per-FET drop with the line current", () => {
  const R = sim({ state: "on", N: 8, W: 3, f: 0.5, P: 30, tr: true });
  // available 1 W into 50 Ω: I_pk = 0.2 A before the small R_on correction
  near(R.vk[0], 0.2 / 3, 0.04, "V per ON FET");
  assert.ok(20 * Math.log10(1 + R.Ron / 100) < -R.now && -R.now < 0.35, "IL above the R_on-only value");
});

test("OFF stack: drops add up to V_pk, the first FET is worst, stacking saves it", () => {
  for (const N of [1, 4, 12]) {
    const R = sim({ state: "off", N, P: 35 });
    near(R.Vpk, 17.78, 0.001, "√(2PZ₀) at 35 dBm");
    near(R.vk.reduce((a, b) => a + b, 0), R.Vpk, 1e-9, "ΣV");
    assert.equal(Math.max(...R.vk), R.vk[0]);
  }
  assert.ok(sim({ state: "off", N: 4, P: 35 }).vmax > 3.2 && sim({ state: "off", N: 12, P: 35 }).vmax < 3.2);
});

test("harmonics: slopes, published level, and trends with stack, width and substrate", () => {
  const H = (set) => sim({ state: "on", N: 12, W: 3, P: 37, tr: true, ...set }).H;
  near(H({}).h2 - H({ P: 27 }).h2, 20, 1e-9, "H2 slope"); near(H({}).h3 - H({ P: 27 }).h3, 30, 1e-9, "H3 slope");
  // RFMD SOI switch at 37 dBm: 2f₀ −58 dBm, 3f₀ −47 dBm
  assert.ok(Math.abs(H({}).h2 + 58) < 6 && Math.abs(H({}).h3 + 47) < 6);
  const gain = H({ tr: false }).h2 - H({}).h2;
  assert.ok(gain >= 24 && gain <= 35, "trap-rich benefit, Kazemi Esfeh 2017");
  assert.ok(H({ W: 6 }).h2 > H({}).h2, "a wider stack couples more signal to the substrate");
  assert.ok(H({ N: 6 }).h3 > H({}).h3);
});
