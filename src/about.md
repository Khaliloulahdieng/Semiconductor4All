---
layout: layouts/page.njk
permalink: /about/
title: About Semiconductor4all
description: Why this site exists and how the simulations are built.
---

Semiconductor4all explains semiconductor devices by letting you play with them. Every device has two simulations:

1. **Atomic physics.** A cross-section of the device with its crystal lattice, dopant ions, free electrons (blue) and holes (red). Next to it, a plot along a cut line: for most devices an energy-band diagram from a one-dimensional Poisson solver, which runs in your browser every time you move a slider.
2. **How it works.** The device on a test bench: a front panel of instruments, a schematic with numbered test points (TP), and a probe card for each test point with its equation, a live plot and readouts.

## Share and reuse

A scenario always starts from the default settings, and **Reset** brings them back. **Copy link** gives an address that reopens a simulation exactly as you set it. On the test bench, **CSV** downloads the data behind a plot.

## About the models

The models are compact and analytical (EKV-style transistor currents, depletion and plasma-dispersion laws, transmission-line formulas) with parameters chosen to look like real technologies. They are built for intuition, to show trends and orders of magnitude; the numbers are not from a foundry PDK. The note at the bottom of each simulation says what it assumes and leaves out.

## Articles

The [articles](/blog/) go deeper into a topic and embed the same live simulations.
