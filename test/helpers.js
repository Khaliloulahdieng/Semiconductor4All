// Lets the browser modules under src/assets/js run in Node, and gives tests one way to drive a device.
const noop = () => {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop });
globalThis.window ??= globalThis;
globalThis.addEventListener ??= noop;
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => "" });
globalThis.document ??= {
  documentElement: {}, addEventListener: noop, querySelectorAll: () => [],
  createElement: () => ({ getContext: () => ({}), style: {} }),
};

export const DEVICES = [
  "bulk-mosfet", "cmos-inverter", "fdsoi-mosfet", "finfet", "flash-cell", "gan-hemt", "ge-photodiode", "grating-coupler",
  "microring-modulator", "mzm-modulator", "power-mosfet", "rfsoi-switch", "sic-mosfet", "sige-hbt", "sram-6t",
];

/** Load a device module: { atomic, bench }. */
export const loadDevice = async (id) => (await import(new URL(`../src/assets/js/devices/${id}.js`, import.meta.url))).default;

export const controlsOf = (def) => def.controls.flatMap((g) => g.items).filter((it) => it.id);

/** Default control values, with optional overrides. */
export const stateOf = (def, set = {}) => ({ ...Object.fromEntries(controlsOf(def).map((it) => [it.id, it.value])), ...set });
