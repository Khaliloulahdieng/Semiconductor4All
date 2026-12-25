---
title: "Body bias in FD-SOI: one transistor, two gates"
description: "Why the thin buried oxide turns the substrate into a second gate, how much it moves the threshold voltage, and what chip designers do with it."
date: 2026-10-22
tags: [cmos, fd-soi, tutorial]
devices: [fdsoi-mosfet]
---

In a bulk MOSFET the substrate is a nuisance: biasing it shifts the threshold voltage a little (the *body effect*), but it also leaks through junctions. In **FD-SOI** the transistor sits on a buried oxide, and the substrate under that oxide becomes a clean, well-behaved **second gate**.

## A capacitive divider

The channel is a layer of electrons inside a silicon film only $t_{Si} \approx 7$ nm thick, at a depth $x_c$ below the gate oxide. Above it sit the gate oxide and a slice of film; below it sit the rest of the film and the buried oxide. The film is fully depleted, so both gates act on the same electrons. To keep their number constant, any extra charge from the back gate has to be cancelled by the front gate, and the threshold shift is set by a capacitive divider:

$$
\Delta V_t \approx -\gamma\,V_{BB}, \qquad
\gamma = \frac{C_{back}}{C_{front}} = \frac{t_{ox} + \frac{\varepsilon_{ox}}{\varepsilon_{Si}}\,x_c}{t_{BOX} + \frac{\varepsilon_{ox}}{\varepsilon_{Si}}\,(t_{Si} - x_c)}
$$

With a 1.2 nm equivalent oxide, a 7 nm film, a 25 nm BOX and electrons about 2 nm deep, $\gamma \approx 1.87/26.7 \approx 70$ mV/V. A ±3 V back bias therefore moves $V_t$ by about ±0.21 V, enough to switch a circuit between a *turbo* mode and a *sleep* mode.

The constant $\gamma$ is an average. In the Poisson solver below, reverse bias pushes the electrons against the gate oxide ($\gamma \approx 50$ mV/V) and forward bias draws them toward the BOX ($\gamma \approx 95$ mV/V). The solver is classical: in a real film, quantum confinement keeps the electrons off both interfaces, so $\gamma$ varies less. Putting the channel exactly at the gate oxide ($x_c = 0$) would give only 44 mV/V.

## See it

Set $V_G = 0.35$ V and move the back bias in the simulation below. Use the vertical cut: the back plane pulls the bands in the film down and the electrons appear, without touching the front gate.

{% devicesim "fdsoi-mosfet", "atomic" %}

## Speed against leakage

Because sub-threshold current falls by a decade every $SS \approx 70$ mV, a 200 mV threshold shift changes the off-current by about three decades:

$$
\frac{I_{off}(V_{BB})}{I_{off}(0)} = 10^{\,\gamma V_{BB}/SS}
$$

The bench's *I_on–I_off* card shows the whole trade-off as $V_{BB}$ sweeps from −3 to +3 V. Designers use **forward body bias** to recover speed in slow corners or at low supply voltage, and **reverse body bias** to cut standby leakage, on the same silicon, after fabrication.

## Further reading

- Open the [FD-SOI MOSFET device page](/devices/fdsoi-mosfet/) for both simulations.
- The [technology overview](/technologies/cmos/) lists the other CMOS devices.

## Sources

- B. Nikolić et al., [Circuit Design in Nanoscale FDSOI Technologies](https://core.ac.uk/download/357406873.pdf), MIEL 2014: 7 nm film, 25 nm BOX, body effect of about 60–80 mV/V.
- H. Bohuslavskyi et al., [Cryogenic characterization of 28 nm FD-SOI ring oscillators](https://arxiv.org/pdf/1903.06021): 85 mV/V with a 25 nm BOX and a 1.55 nm equivalent oxide, body bias from −3 to +3 V.
