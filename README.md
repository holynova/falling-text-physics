# Falling Words · Real Physics Typography Lab

[中文说明](README.zh-CN.md) · [Live Demo](https://tools.xiaosang.cc/falling-text-physics/) · [Repository](https://github.com/holynova/falling-text-physics)

A blank archival-paper canvas powered by **Matter.js** where typeset words stand still for 1 second, then collapse, fracture into stroke shards, dissolve into ink dust, blur, or swell with wet ink under real 2D rigid-body physics. Ships with **17 modes** (7 core physics + 10 Zhu Yingchun *Design Poetry* glyph-morphing effects), EN/ZH bilingual UI, and a collapsible right-side tuning studio.

![Falling Words v2.0.0 mid-collapse screenshot with right studio panel](assets/screenshot.png)

## 17 Real-Physics & Design Poetry Modes

- **7 Core Physics Modes**: **Wall Collapse** (mortar constraints snapping into rubble), **Domino Chain**, **Shockwave Blast**, **Seismic Quake**, **Hanging Snap** (dual-cord pendulum release), **Gravity Vortex**, and **Zero-G Drift**.
- **10 Design Poetry Glyph-Morphing Modes** (inspired by Zhu Yingchun's *Design Poetry*): **Ink Dissolve** (real stroke-pixel dissolution), **Ink Bleed & Bold** (wet ink thickening + heavier physical mass), **Glyph Fracture** (slices every letter into 3–4 independent rigid-body stroke shards), **Mist & Focus Blur** (cursor optical depth-of-field lens), **Tremor & Ghosts**, **Rain Wash Fade**, **Crush & Squash**, **Blackout Light** (cursor flashlight), **Mirror Melt**, and **Autumn Wither**.

## Performance & Live Tuning

- **10x Animation Pipeline**: Pre-baked HiDPI GPU `ImageBitmap` optical sprite atlas (zero per-frame `ctx.filter`), pre-sliced fracture shards, 60 Hz fixed-step physics with 120 Hz pose interpolation, `enableSleeping` idle skip, and single-pass `Float32Array` particle pools.
- **Collapsible Right Panel (`P`)**: Switch all 17 modes without overlapping the canvas, customize multi-line EN/ZH text (`char` / `word` / `line`), live-tune gravity, bounce, friction, cohesion, and `0.1x–2.0x` time scale, inspect physics wireframes, or export an offline PNG + QR share card.

Shortcuts: `Space` replay · `K` pause/resume · `P` toggle panel · `H` pure blank page.

## Try Online or Run Locally

| Live Demo | Scan to Open |
| --- | --- |
| [https://tools.xiaosang.cc/falling-text-physics/](https://tools.xiaosang.cc/falling-text-physics/)<br>Version: `v2.0.0`<br>Source: [holynova/falling-text-physics](https://github.com/holynova/falling-text-physics) | <img src="assets/qr.png" alt="Live Demo QR Code" width="140"> |

```bash
pnpm install
pnpm dev
```

Build for production:

```bash
pnpm build
```
