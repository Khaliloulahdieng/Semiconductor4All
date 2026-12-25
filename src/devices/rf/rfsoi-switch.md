---
deviceId: rfsoi-switch
tech: rf
order: 3
title: RF-SOI antenna switch
summary: Stacks of SOI transistors route the antenna between transmit and receive paths. Low on-resistance, low off-capacitance, and a trap-rich substrate keep loss and distortion down.
specs: ["stacked nFETs", "R_on·C_off ≈ 120 fs", "trap-rich HR-SOI", "0.5–8 GHz"]
thumb: '<svg viewBox="0 0 160 80"><path d="M6 30h22M132 30h22" stroke="var(--rf)" stroke-width="2.5"/><g fill="color-mix(in srgb,var(--ph) 18%,transparent)" stroke="var(--ph)"><rect x="28" y="22" width="20" height="16" rx="2"/><rect x="54" y="22" width="20" height="16" rx="2"/><rect x="80" y="22" width="20" height="16" rx="2"/><rect x="106" y="22" width="20" height="16" rx="2"/></g><path d="M48 30h6M74 30h6M100 30h6M126 30h6" stroke="var(--rf)" stroke-width="2"/><rect x="0" y="48" width="160" height="8" fill="var(--m-box)"/><rect x="0" y="56" width="160" height="8" fill="var(--m-trap)"/><rect x="0" y="64" width="160" height="16" fill="var(--m-hr)"/><g font-family="monospace" font-size="7" fill="currentColor" text-anchor="middle"><text x="77" y="16">N × FET stack</text><text x="80" y="62">trap-rich</text></g></svg>'
---

## What it is

Every phone has an antenna switch that connects the antenna to one of many transmit and receive paths. It must pass up to a few watts with a fraction of a dB of loss when **ON**, block it with 30–40 dB of isolation when **OFF**, and add almost no harmonics. RF-SOI does this with plain nMOS transistors:

- The **buried oxide** removes junction capacitance to the substrate, so the OFF transistor is a small, linear capacitor.
- **Stacking** N transistors in series splits a peak swing of 20 V or more into a few volts per device.
- A **high-resistivity handle** with a **trap-rich layer** under the BOX keeps the substrate from conducting. Without it, fixed charge in the oxide pulls in a thin electron layer (parasitic surface conduction). The RF signal modulates that layer, which causes loss and second-harmonic distortion.

## Key equations

<div class="eq">R<sub>on</sub>·C<sub>off</sub> (fs) is the technology figure of merit,&nbsp; f<sub>c</sub> = 1/(2πR<sub>on</sub>C<sub>off</sub>)<br>V<sub>pk</sub> = √(2PZ<sub>0</sub>): 35 dBm on 50 Ω → 17.8 V peak<br>N ≥ V<sub>pk</sub>/V<sub>max,FET</sub> (plus margin for uneven division)</div>

## Things to look for

- **Atomic physics:** without trap-rich, an electron layer sits under the BOX and changes with the RF swing. Tick trap-rich and it is gone.
- **Bench:** isolate 35 dBm with 4 FETs and the first transistor exceeds its breakdown; raise N until the stack survives. Then compare H2 with and without trap-rich.

## Sources

- B. Kazemi Esfeh et al., [RF SOI CMOS technology on 1st and 2nd generation trap-rich high resistivity SOI wafers](https://dial.uclouvain.be/pr/boreal/object/boreal%3A187199/datastream/PDF_01/view), Solid-State Electronics 128, 121 (2017): harmonics 24 to 35 dB lower with a trap-rich layer; effective resistivity of 200 Ω·cm for plain HR-SOI against more than 2 kΩ·cm.
- A. Tombak (RFMD), [Silicon-on-insulator switches for cellular and WLAN front-end applications](https://dtsheet.com/doc/1327523/silicon-on-insulator--soi--switches-for-cellular-and): 0.45 dB loss, about 30 dB isolation, and harmonics of −58 and −47 dBm at 37 dBm in a real switch. Its older 0.18 µm process has R_on·C_off = 250 fs.
- W. Cai et al., [SOI RF switch for wireless sensor network](https://arxiv.org/pdf/1701.01763): commercial switches stack at least twelve FETs.
- F. Gianesello et al., "Highly linear and sub 120 fs Ron × Coff 130 nm RF SOI technology" (2016), listed as reference 26 of [this RF-SOI paper](https://arxiv.org/pdf/2109.09452.pdf): the technology class of the 120 fs used here (title only).
- ITU-R, [Recommendation M.2071-1](https://www.itu.int/dms_pubrec/itu-r/rec/m/R-REC-M.2071-1-201702-S!!PDF-E.pdf): mobile spurious limits of −36 dBm below 1 GHz and −30 dBm above.
