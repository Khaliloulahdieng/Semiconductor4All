// Shared semiconductor physics: constants, materials, a 1D Poisson solver for band diagrams,
// and compact models used by several devices.
export const q = 1.602176634e-19;     // C
export const eps0 = 8.8541878128e-14; // F/cm
export const kB = 8.617333e-5;        // eV/K
export const Ut300 = 0.025852;        // kT/q at 300 K (V)
const K_POISSON = (q / eps0) * 1e-14; // V·nm² per cm⁻³: q/ε0 with lengths in nm

// Electron affinity χ (eV), band gap Eg (eV), effective densities of states (cm⁻³), relative permittivity.
export const MAT = {
  Si:    { chi: 4.05, Eg: 1.12, Nc: 2.8e19, Nv: 1.04e19, eps: 11.7 },
  Ge:    { chi: 4.00, Eg: 0.66, Nc: 1.04e19, Nv: 6.0e18, eps: 16.0 },
  SiC:   { chi: 3.70, Eg: 3.26, Nc: 1.7e19, Nv: 2.5e19, eps: 9.7 },
  GaN:   { chi: 4.10, Eg: 3.40, Nc: 2.3e18, Nv: 4.6e19, eps: 9.5 },
  SiO2:  { chi: 0.95, Eg: 9.0, eps: 3.9, ins: true },
  HfO2:  { chi: 2.0, Eg: 5.8, eps: 22, ins: true },
  AlGaN: { chi: 3.61, Eg: 4.1, eps: 9.3, ins: true }, // undoped Al0.25Ga0.75N barrier: treated as a wide-gap insulator (no free carriers)
};
export const ni = (m = MAT.Si, Ut = Ut300) => Math.sqrt(m.Nc * m.Nv) * Math.exp(-m.Eg / (2 * Ut));

/** Depletion width (nm) of an abrupt PN junction. Na, Nd in cm⁻³, V = Vbi + VR in volts. */
export function depletionWidth(V, Na, Nd, eps = MAT.Si.eps) {
  return Math.sqrt((2 * eps * eps0 * Math.max(V, 0) * (Na + Nd)) / (q * Na * Nd)) * 1e7;
}
export function builtIn(Na, Nd, m = MAT.Si, Ut = Ut300) { const n = ni(m, Ut); return Ut * Math.log((Na * Nd) / (n * n)); }

/**
 * EKV-style drain current: smooth from subthreshold to strong inversion, with DIBL, CLM and mobility degradation.
 * p = {Vt, n, beta (A/V²), Ut, dibl, lambda, theta}
 */
export function ekvId(VG, VD, p) {
  const Ut = p.Ut || Ut300;
  const VDp = Math.max(VD, 0);
  const Vt = p.Vt - (p.dibl || 0) * VDp;
  const F = (v) => { const l = v > 30 ? v / 2 : Math.log1p(Math.exp(v / 2)); return l * l; };
  const Vp = (VG - Vt) / p.n;
  const If = F(Vp / Ut), Ir = F((Vp - VDp) / Ut);
  const ov = Math.max(VG - Vt, 0);
  return (2 * p.n * p.beta * Ut * Ut * (If - Ir) * (1 + (p.lambda || 0) * VDp)) / (1 + (p.theta || 0) * ov);
}

/**
 * Build a 1D grid from layers.
 * layers: [{mat:"Si"|…, t: thickness nm, N: net doping cm⁻³ (+donor/−acceptor) or (xLocal)=>N, dx: max step nm,
 *          phin?, phip? (quasi-Fermi potentials, V), Nt? (amphoteric trap density cm⁻³), Qf? (fixed charge cm⁻³ in insulators),
 *          mods?: (xLocal)=>({Eg, chi, …}) to grade the material (e.g. SiGe), label}]
 */
export function buildGrid(layers) {
  const x = [0], mat = [], N = [], phin = [], phip = [], Nt = [], layerOf = [];
  const nodeMat = [], nodeMod = [];
  let x0 = 0;
  const bounds = [];
  layers.forEach((L, li) => {
    const n = Math.max(1, Math.ceil(L.t / (L.dx || 2)));
    for (let k = 0; k <= n; k++) {
      const xi = x0 + (L.t * k) / n;
      const idx = k === 0 ? x.length - 1 : x.length;
      if (k > 0) x.push(xi);
      const m = MAT[L.mat];
      // interface nodes belong to the semiconductor side so surface charge is kept
      if (k === 0 && li > 0 && !MAT[layers[li - 1].mat].ins && m.ins) continue;
      nodeMat[idx] = L.mat; nodeMod[idx] = L.mods ? L.mods(xi - x0) : null;
      const loc = xi - x0;
      N[idx] = typeof L.N === "function" ? L.N(loc) : (L.N || 0);
      if (m.ins) N[idx] = L.Qf || 0;
      phin[idx] = L.phin || 0; phip[idx] = L.phip || 0; Nt[idx] = L.Nt || 0; layerOf[idx] = li;
    }
    bounds.push({ x0, x1: x0 + L.t, label: L.label || L.mat, mat: L.mat });
    x0 += L.t;
  });
  for (let i = 0; i < x.length; i++) mat[i] = nodeMod[i] ? { ...MAT[nodeMat[i]], ...nodeMod[i] } : MAT[nodeMat[i]];
  return { x: Float64Array.from(x), mat, N: Float64Array.from(N), phin: Float64Array.from(phin), phip: Float64Array.from(phip), Nt: Float64Array.from(Nt), layerOf, bounds, names: nodeMat };
}

function neutralPsi(m, Nnet, phi, Ut) {
  // ψ such that p − n + N = 0 with EFn = EFp = −φ. u = exp((ψ + χ − φ)/Ut), n = Nc·u, p = Nv·e^(−Eg/Ut)/u
  // → Nc·u² − N·u − c = 0 (root picked to avoid cancellation)
  const a = m.Nc, c = m.Nv * Math.exp(-m.Eg / Ut);
  const disc = Math.sqrt(Nnet * Nnet + 4 * a * c);
  const u = Nnet >= 0 ? (Nnet + disc) / (2 * a) : (2 * c) / (-Nnet + disc);
  return Ut * Math.log(u) - m.chi + phi;
}

/**
 * Solve Poisson's equation with Boltzmann carriers (quasi-equilibrium: quasi-Fermi levels given per node).
 * g: grid from buildGrid. bc: {left:{type:"ohmic"|"gate"|"neumann", V, wf}, right:{…}}
 * Returns {x, psi, n, p, Ec, Ev, EFn, EFp, E (V/cm), rho, iters}. Energies in eV, referenced to EF at 0 V.
 */
export function solvePoisson(g, bc, opts = {}) {
  const Ut = opts.Ut || Ut300;
  const { x, mat, N, phin, phip, Nt } = g;
  const n = x.length;
  const psi = new Float64Array(n);
  const semi = mat.map((m) => !m.ins);
  // control-volume weight of semiconductor around each node (for charge)
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const hl = i > 0 ? x[i] - x[i - 1] : 0, hr = i < n - 1 ? x[i + 1] - x[i] : 0;
    const sl = i > 0 ? (semi[i] && semi[i - 1] ? 1 : 0) : 1, sr = i < n - 1 ? (semi[i] && semi[i + 1] ? 1 : 0) : 1;
    w[i] = hl + hr > 0 ? (hl * sl + hr * sr) / (hl + hr) : 1;
    if (!semi[i]) w[i] = 1; // insulators carry only fixed charge
  }
  const epsSeg = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    // a segment is insulator if either end is an insulator node
    epsSeg[i] = mat[i].ins ? mat[i].eps : mat[i + 1].ins ? mat[i + 1].eps : mat[i].eps;
  }
  const bval = (side, i) => {
    const b = bc[side];
    if (b.type === "gate") return b.V - (b.wf ?? 4.61);
    if (b.type === "ohmic") return neutralPsi(mat[i], N[i], b.V, Ut);
    return null;
  };
  // initial guess: warm start or local neutrality
  if (opts.guess && opts.guess.length === n) psi.set(opts.guess);
  else {
    // majority-carrier quasi-Fermi level sets the neutral potential, so applied bias is already in the guess
    for (let i = 0; i < n; i++) psi[i] = semi[i] ? neutralPsi(mat[i], N[i], N[i] >= 0 ? phin[i] : phip[i], Ut) : NaN;
    // fill insulators linearly between neighbours
    for (let i = 0; i < n; i++) if (!isFinite(psi[i])) {
      let a = i - 1; while (a >= 0 && !isFinite(psi[a])) a--;
      let b = i + 1; while (b < n && !isFinite(psi[b])) b++;
      const va = a >= 0 ? psi[a] : (bval("left", 0) ?? psi[b]), vb = b < n ? psi[b] : (bval("right", n - 1) ?? va);
      const xa = a >= 0 ? x[a] : x[0], xb = b < n ? x[b] : x[n - 1];
      psi[i] = va + (vb - va) * (x[i] - xa) / Math.max(xb - xa, 1e-9);
    }
  }
  const L = bval("left", 0), R = bval("right", n - 1);
  if (L !== null) psi[0] = L;
  if (R !== null) psi[n - 1] = R;

  const nn = new Float64Array(n), pp = new Float64Array(n), rho = new Float64Array(n);
  const A = new Float64Array(n), B = new Float64Array(n), Cc = new Float64Array(n), F = new Float64Array(n), d = new Float64Array(n);
  const clampE = (v) => Math.exp(Math.max(-200, Math.min(80, v)));
  function charge(i, wantDeriv) {
    const m = mat[i];
    if (m.ins) { rho[i] = N[i]; return 0; }
    const ne = m.Nc * clampE((psi[i] + m.chi - phin[i]) / Ut);
    const ph = m.Nv * clampE((-psi[i] - m.chi - m.Eg + phip[i]) / Ut);
    nn[i] = ne; pp[i] = ph;
    let r = ph - ne + N[i], dr = -(ph + ne) / Ut;
    if (Nt[i]) {
      const s = (psi[i] + m.chi + m.Eg / 2 - phin[i]) / Ut; // (EF − Ei)/kT
      const th = Math.tanh(s / 2);
      r += -Nt[i] * th; dr += (-Nt[i] * (1 - th * th)) / (2 * Ut);
    }
    rho[i] = r;
    return wantDeriv ? dr : 0;
  }
  let it = 0;
  const maxIt = opts.maxIt || 400;
  for (; it < maxIt; it++) {
    let maxd = 0;
    for (let i = 0; i < n; i++) {
      const dr = charge(i, true);
      const hl = i > 0 ? x[i] - x[i - 1] : x[1] - x[0], hr = i < n - 1 ? x[i + 1] - x[i] : x[n - 1] - x[n - 2];
      const el = i > 0 ? epsSeg[i - 1] : epsSeg[0], er = i < n - 1 ? epsSeg[i] : epsSeg[n - 2];
      const ha = (hl + hr) / 2;
      const isL = i === 0, isR = i === n - 1;
      if ((isL && L !== null) || (isR && R !== null)) { A[i] = 0; Cc[i] = 0; B[i] = 1; F[i] = 0; continue; }
      // Neumann ends: mirror node
      const pl = isL ? psi[1] : psi[i - 1], pr = isR ? psi[n - 2] : psi[i + 1];
      const div = (er * (pr - psi[i]) / hr - el * (psi[i] - pl) / hl) / ha;
      F[i] = div + K_POISSON * rho[i] * w[i];
      B[i] = -(er / hr + el / hl) / ha + K_POISSON * dr * w[i];
      A[i] = isL ? 0 : el / hl / ha;
      Cc[i] = isR ? 0 : er / hr / ha;
      if (isL) Cc[i] += el / hl / ha;
      if (isR) A[i] += er / hr / ha;
    }
    // Thomas algorithm for J·δ = −F
    const cp = new Float64Array(n), dp = new Float64Array(n);
    cp[0] = Cc[0] / B[0]; dp[0] = -F[0] / B[0];
    for (let i = 1; i < n; i++) {
      const den = B[i] - A[i] * cp[i - 1];
      cp[i] = Cc[i] / den; dp[i] = (-F[i] - A[i] * dp[i - 1]) / den;
    }
    d[n - 1] = dp[n - 1];
    for (let i = n - 2; i >= 0; i--) d[i] = dp[i] - cp[i] * d[i + 1];
    for (let i = 0; i < n; i++) {
      let s = d[i];
      const a = Math.abs(s);
      if (a > 1) s = Math.sign(s) * (1 + Math.log(a)); // log damping for large steps
      psi[i] += s;
      if (a > maxd) maxd = a;
    }
    if (maxd < 1e-7) break;
  }
  for (let i = 0; i < n; i++) charge(i, false);
  const Ec = new Float64Array(n), Ev = new Float64Array(n), EFn = new Float64Array(n), EFp = new Float64Array(n), E = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    Ec[i] = -psi[i] - mat[i].chi; Ev[i] = Ec[i] - mat[i].Eg; EFn[i] = -phin[i]; EFp[i] = -phip[i];
    if (mat[i].ins) { nn[i] = 0; pp[i] = 0; }
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    E[i] = (-(psi[b] - psi[a]) / (x[b] - x[a])) * 1e7; // V/cm
  }
  return { x, psi, n: nn, p: pp, Ec, Ev, EFn, EFp, E, rho, iters: it, semi };
}

/** Depleted spans: contiguous x ranges inside semiconductor where carriers are < frac of |doping|. */
export function depletedSpans(g, sol, frac = 0.1) {
  const spans = [];
  let s = null;
  for (let i = 0; i < sol.x.length; i++) {
    const dep = sol.semi[i] && Math.abs(g.N[i]) > 1e12 && sol.n[i] + sol.p[i] < frac * Math.abs(g.N[i]);
    if (dep && s === null) s = sol.x[i];
    if (!dep && s !== null) { spans.push([s, sol.x[i - 1]]); s = null; }
  }
  if (s !== null) spans.push([s, sol.x[sol.x.length - 1]]);
  // the metallurgical junction itself can look "undepleted" for one or two nodes: merge tiny gaps
  const merged = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] - last[1] < 25) last[1] = sp[1]; else merged.push([...sp]);
  }
  return merged;
}

/**
 * Conduction band along a MOSFET channel (source → drain): natural-length solution between the source and
 * drain barriers, Ec(x) = Ec_ch + A·sinh((L−x)/λ)/sinh(L/λ) + B·sinh(x/λ)/sinh(L/λ). A smaller λ (better
 * gate control) keeps the barrier flat and the drain influence (DIBL) small.
 * Ecch: barrier height at the channel centre (eV), lengths in nm. Returns band-plot arrays.
 */
export function lateralChannel({ Ecch, VD, Ut = Ut300, LS = 40, LG = 30, LD = 40, lam = 6, nPts = 221 }) {
  const m = MAT.Si, Ecs = -0.06; // degenerate n+ source
  const x = new Float64Array(nPts), Ec = new Float64Array(nPts);
  const sh = Math.sinh(LG / lam);
  for (let i = 0; i < nPts; i++) {
    const xi = (x[i] = ((LS + LG + LD) * i) / (nPts - 1));
    if (xi <= LS) Ec[i] = Ecs;
    else if (xi >= LS + LG) Ec[i] = Ecs - VD;
    else { const xp = xi - LS; Ec[i] = Ecch + ((Ecs - Ecch) * Math.sinh((LG - xp) / lam)) / sh + ((Ecs - VD - Ecch) * Math.sinh(xp / lam)) / sh; }
  }
  const Es = Float64Array.from(Ec); // smooth the junction corners a little
  for (let k = 0; k < 3; k++) for (let i = 1; i < nPts - 1; i++) Es[i] = (Ec[i - 1] + 2 * Ec[i] + Ec[i + 1]) / 4;
  const EFn = new Float64Array(nPts), n = new Float64Array(nPts), p = new Float64Array(nPts), E = new Float64Array(nPts), Ev = new Float64Array(nPts), Nabs = new Float64Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const xi = x[i];
    EFn[i] = xi <= LS ? 0 : xi >= LS + LG ? -VD : (-VD * (xi - LS)) / LG;
    n[i] = Math.min(1e20, m.Nc * Math.exp((EFn[i] - Es[i]) / Ut));
    p[i] = m.Nv * Math.exp((Es[i] - m.Eg - EFn[i]) / Ut);
    Ev[i] = Es[i] - m.Eg;
    Nabs[i] = xi < LS || xi > LS + LG ? 1e20 : 1e15;
  }
  for (let i = 0; i < nPts; i++) { const a = Math.max(0, i - 1), b = Math.min(nPts - 1, i + 1); E[i] = ((Es[b] - Es[a]) / (x[b] - x[a])) * 1e7; }
  return { x, Ec: Es, Ev, EFn, EFp: EFn, n, p, E, Nabs };
}

/** Interpolate y(x) at xi (x ascending). */
export function interp(x, y, xi) {
  if (xi <= x[0]) return y[0];
  const n = x.length;
  if (xi >= x[n - 1]) return y[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (x[mid] > xi) hi = mid; else lo = mid; }
  const t = (xi - x[lo]) / (x[hi] - x[lo]);
  return y[lo] + t * (y[hi] - y[lo]);
}

// carrier density → 0..1 visual density on a log scale (1e14 → 0, 1e20 → 1)
export const visDensity = (nc, lo = 14, hi = 20) => Math.max(0, Math.min(1, (Math.log10(Math.max(nc, 1)) - lo) / (hi - lo)));

// formatting helpers
export const fSI = (v, unit, d = 2) => {
  const a = Math.abs(v);
  const P = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"]];
  for (const [s, pre] of P) if (a >= s * 0.9995) return (v / s).toFixed(d) + " " + pre + unit;
  return (v / 1e-15).toFixed(d) + " f" + unit;
};
export const fExp = (v, d = 1) => {
  if (!isFinite(v) || v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  const m = v / Math.pow(10, e);
  const sup = String(e).replace(/-/g, "⁻").replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]);
  return `${m.toFixed(d)}×10${sup}`;
};
export const f = (v, d) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
