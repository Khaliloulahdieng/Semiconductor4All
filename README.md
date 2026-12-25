# Semiconductor4all

Learn how semiconductor devices work by playing with them, from the atom up to the test bench.

**Live site: <https://semiconductor4all.pages.dev/>**

![FD-SOI transistor, atomic view: controls, animated cross-section and energy-band diagram](docs/atomic-physics.png)

Every device has two live simulations, computed in your browser:

1. **Atomic physics**: an animated cross-section with the crystal lattice, dopant ions, moving electrons and holes and depletion regions, next to a plot along a cut line (for most devices, an energy-band diagram from a one-dimensional Poisson solver).
2. **How it works**: the device on a test bench, with instruments to set, a schematic with numbered test points (TP), and a probe card for each one with its equation, a live plot and readouts.

![Mach-Zehnder modulator on its test bench, with six numbered test points](docs/test-bench.png)

Load a scenario, press **Reset** to return to the defaults, **Copy link** to share the exact settings, and **CSV** to download the data behind a bench plot.

## Devices

| Technology | Devices |
| --- | --- |
| CMOS / FD-SOI | [FD-SOI MOSFET](https://semiconductor4all.pages.dev/devices/fdsoi-mosfet/), [FinFET](https://semiconductor4all.pages.dev/devices/finfet/), [bulk n-MOSFET](https://semiconductor4all.pages.dev/devices/bulk-mosfet/), [CMOS inverter](https://semiconductor4all.pages.dev/devices/cmos-inverter/) |
| Silicon photonics | [Mach-Zehnder modulator](https://semiconductor4all.pages.dev/devices/mzm-modulator/), [Ge photodiode](https://semiconductor4all.pages.dev/devices/ge-photodiode/), [micro-ring modulator](https://semiconductor4all.pages.dev/devices/microring-modulator/), [grating coupler](https://semiconductor4all.pages.dev/devices/grating-coupler/) |
| RF | [RF-SOI antenna switch](https://semiconductor4all.pages.dev/devices/rfsoi-switch/), [SiGe HBT](https://semiconductor4all.pages.dev/devices/sige-hbt/), [GaN HEMT](https://semiconductor4all.pages.dev/devices/gan-hemt/) |
| Power & memory | [Trench power MOSFET](https://semiconductor4all.pages.dev/devices/power-mosfet/), [flash memory cell](https://semiconductor4all.pages.dev/devices/flash-cell/), [SiC MOSFET](https://semiconductor4all.pages.dev/devices/sic-mosfet/), [6T SRAM bitcell](https://semiconductor4all.pages.dev/devices/sram-6t/) |

## What the models can and cannot tell you

The models are compact and mostly analytical: EKV-style transistor currents, depletion and plasma-dispersion laws, one-dimensional electrostatics. Parameters are chosen to resemble real technologies; they do not come from a foundry design kit. Use the site to build intuition about trends and trade-offs, not to sign off a design. The note at the bottom of each simulation says what it assumes and leaves out.

## Run it on your computer

You need [Node.js](https://nodejs.org/) 22, the version used by the automated checks.

```bash
npm ci
npm start        # http://localhost:8080, reloads when a file changes, shows drafts
npm test         # every device at its defaults, in every scenario and at the ends of every control; key physics results; links; CSV
npm run build    # the finished site in _site/, without drafts
```

The site is static, built with [Eleventy](https://www.11ty.dev/). The simulations are plain JavaScript modules with no runtime dependencies.

```
src/
  _data/                     site title and address, technologies
  _includes/                 page layouts, partials, structured data
  technologies/  devices/    one Markdown file per page
  blog/posts/<slug>/         one folder per article, with its images
  assets/css/                site.css (shell), sim.css (simulations), fonts.css
  assets/js/lib/             shared parts: plot, controls, bench, atomic, physics
  assets/js/devices/<id>.js  the two simulations of each device
test/                        automated tests (Node's own test runner)
photonics_page/              the original modulator bench, for reference only (not built)
```

## Add a device

1. Create `src/assets/js/devices/<id>.js` exporting `{ atomic, bench }`. The easiest start is a copy of a similar device; the expected data is described at the top of `lib/atomic.js`, `lib/bench.js` and `lib/controls.js`. A scenario lists only the controls it changes: all others return to their defaults.
2. Create `src/devices/<technology>/<id>.md` with `deviceId`, `tech`, `title`, `summary`, `specs`, `thumb` and `order` in its front matter, and the explanation below.
3. Add the id to `DEVICES` in `test/helpers.js`, then run `npm test`.

## Add an article

Create `src/blog/posts/my-topic/index.md`:

```markdown
---
title: "My title"
description: "One or two sentences, used by search engines and link previews."
date: 2026-11-05
tags: [photonics, tutorial]
devices: [mzm-modulator]   # optional: shows these device cards under the article
draft: true                # visible with npm start, left out of npm run build
---

Text in Markdown, with maths: $V_\pi L$ in a line, or on its own:

$$ \Delta n = -8.8\times10^{-22}\,\Delta N $$

A live simulation ("atomic" or "bench"):

{% devicesim "mzm-modulator", "bench" %}

![A description of the image](figure.png)
```

The address is `/blog/my-topic/`, from the folder name, so do not rename the folder after publishing. Images next to `index.md` are resized and converted when the site is built. Remove `draft: true` to publish.

## Deployment

- **Now:** the site is hosted on Cloudflare Pages by direct upload. Run `npm run build` and upload the `_site/` folder. Pushing to GitHub does not publish anything.
- **Checks:** GitHub Actions runs the tests and the build on every pull request and on `main` (`.github/workflows/ci.yml`).
- **GitHub Pages:** `.github/workflows/deploy.yml` can publish there instead, on a custom domain: the pages expect to sit at the root of their address, not under `/semiconductor4all/`. It only runs when started by hand from the Actions tab.
- **Changing the address:** set `"url"` in `src/_data/site.json`. Canonical links, the sitemap, the feed, social previews and structured data all use it.
