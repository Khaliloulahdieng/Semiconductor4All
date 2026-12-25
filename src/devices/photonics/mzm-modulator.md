---
deviceId: mzm-modulator
tech: photonics
order: 2
title: Mach-Zehnder modulator
summary: Two silicon waveguides with PN junctions. Reverse bias sweeps carriers out of the light's path, shifting its phase; recombining the arms turns that phase into on/off light.
specs: ["depletion PN", "push-pull", "1550 nm", "25–56 Gb/s"]
thumb: '<svg viewBox="0 0 160 80"><path d="M6 40h18c10 0 10-20 22-20h68c12 0 12 20 22 20h18M24 40c10 0 10 20 22 20h68c12 0 12-20 22-20" fill="none" stroke="var(--opt)" stroke-width="3"/><rect x="52" y="14" width="56" height="12" rx="2" fill="color-mix(in srgb,var(--rf) 18%,transparent)" stroke="var(--rf)"/><rect x="52" y="54" width="56" height="12" rx="2" fill="color-mix(in srgb,var(--rf) 18%,transparent)" stroke="var(--rf)"/><g font-family="monospace" font-size="7" fill="currentColor" text-anchor="middle"><text x="80" y="22.5">PN +v</text><text x="80" y="62.5">PN −v</text><text x="80" y="43">Δφ → P</text></g></svg>'
---

## What it is

A Mach-Zehnder modulator (MZM) splits light into two waveguide arms and recombines it. If the two arms accumulate the same phase, the light adds up; if they differ by π, it cancels. Silicon has no useful electro-optic (Pockels) effect, so silicon MZMs use the **plasma-dispersion effect**: free electrons and holes lower the refractive index and add absorption.

Each arm carries a lateral PN junction through the waveguide. Under **reverse bias** the depletion region widens and pushes carriers out of the optical mode. Fewer carriers mean a higher index, and the light picks up extra phase. Driving the two arms in opposite directions (push-pull) doubles the phase difference and cancels chirp.

## Key equations

<div class="eq">Δn ≈ −(8.8×10⁻²² ΔN + 8.5×10⁻¹⁸ ΔP<sup>0.8</sup>) &nbsp;(1550 nm)<br>W = √(2ε(V<sub>bi</sub>+V<sub>R</sub>)(N<sub>A</sub>+N<sub>D</sub>)/(qN<sub>A</sub>N<sub>D</sub>))<br>P<sub>out</sub> ≈ P<sub>max</sub>·cos²(Δφ/2)</div>

Because the depletion width grows as √V, the phase law is sub-linear: efficiency drops as bias increases, while the junction capacitance falls and bandwidth rises. Choosing V_R is a trade-off between V_π and speed.

A 3 mm junction holds about 0.55 pF at 2 V, far too much to charge as one lump: a 50 Ω driver alone would limit it to about 6 GHz. Real devices this long use a **travelling-wave electrode**, where the RF signal runs along the arm with the light. Speed is then set by the RF loss of the loaded line, which grows as C_j² at high frequency. The electro-optic 3 dB bandwidth is where that loss reaches 6.4 dB, about 28 GHz here at 2 V.

That is well below the usual target of 0.6 to 0.7 times the bit rate for 56 Gb/s, so the edges fill much of the bit. The eye stays open on this bench because the driver and the receiver are ideal; in a real link they take their share.

## Things to look for

- **Atomic physics:** watch the depletion region open inside the optical mode, and the quasi-Fermi levels split by qV_R.
- **Bench:** move the bias phase to 1.0π with a sine drive to see frequency doubling, or raise the swing above 2·V_R to forward-bias a junction at the peaks (the PN block turns red).

The bench reuses the layout of the original *SiPh MZM Test Bench*; its junction numbers now come from the atomic view.

## Sources

- [R. Ding, PhD thesis, University of Washington, 2014](https://digital.lib.washington.edu/researchworks/bitstreams/14c85fdb-993a-4038-b1be-52483dac2265/download): a 3 mm travelling-wave silicon modulator with a 500 nm rib, 90 nm slab and 5×10¹⁷/3×10¹⁷ cm⁻³ junction. Plasma-dispersion coefficients, capacitance (190 pF/m at 1 V), junction resistance (7.2 Ω·mm simulated, 15 fitted to measurements), electrode loss, the 6.4 dB rule, 30 GHz bandwidth at 1 V, V_πL of 1.7 V·cm simulated and 2.7 V·cm measured.
- [Thomson et al., Optics Express 2011](https://eprints.soton.ac.uk/337777/1/oe_19_12_11507.pdf): 1 and 3.5 mm phase shifters, about 200 pF/m, 2.7 V·cm, 40 Gb/s.
- [Patel et al., 41 GHz silicon photonic modulator](https://research.ucc.ie/en/publications/design-analysis-and-transmission-system-performance-of-a-41-ghz-s/): 38 GHz at 2 V and 41 GHz at 4 V from a 4 mm travelling-wave device, with open eyes up to 60 Gb/s.
