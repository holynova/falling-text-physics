# Falling Text Physics · 落字

[中文说明](README.zh-CN.md) · [Live Demo](https://tools.xiaosang.cc/falling-text-physics/) · [Repository](https://github.com/holynova/falling-text-physics)

A blank warm-paper web canvas powered by **Matter.js** where typeset text stands still for 1 second, then fractures and collapses under real 2D rigid-body physics. Built with 7 distinct physical modes, custom typography, and live in-page parameter tuning.

![Falling Text Physics mid-collapse screenshot](assets/screenshot.png)

## Real-Physics Modes

1. **Wall Collapse (Default)** — After a 1.0 s pause, glyphs destabilize layer by layer; breakable mortar constraints tug on neighbors before snapping into a tumbling rubble heap.
2. **Domino Chain** — Rows stand on fragile temporary ledges; the first glyph topples and transfers real collision momentum along each line before cascading down.
3. **Shockwave Blast** — A radial shockwave blasts characters outward by inverse distance, ricocheting off viewport walls; click anywhere to detonate extra shockwaves.
4. **Seismic Quake** — Shear waves tremble the wall before detaching glyphs, while the floor physically oscillates so fallen letters rattle across the ground.
5. **Hanging Snap** — Dual elastic cords suspend each glyph from corner pins; one cord snaps first to swing it crookedly before the second snaps free.
6. **Gravity Vortex** — A singularity pulls characters into an orbiting mid-air cyclone (drag to steer) before slinging them back to gravity.
7. **Zero-G Drift** — Gravity drops to zero after 1 s, letting letters float, spin, and bounce elastically in weightless space.

## Custom Text & Live Tuning

Press **`P`** (or click **调参 / 改字**) to customize without leaving the page:

- **Typography**: Edit any multi-line Chinese/English text, switch granularity (`char` / `word` / `line`), font family (`serif` / `sans` / `mono`), size, weight, line height, and tracking.
- **Physics Controls**: Live-tune delay, cascade spread, collapse origin, impulse, mortar/cord cohesion, vertical & horizontal gravity, restitution, friction, air drag, spin jitter, and `0.1x–2.0x` time scale.
- **Interactive Debugger**: Drag and throw glyphs, fire click blasts, enable a repel field, toggle floor/walls, inspect rigid-body wireframes & velocity vectors, step frame-by-frame, or export an offline PNG + QR share card.

Shortcuts: `Space` replay · `K` pause/resume · `P` inspector · `H` pure blank-page mode.

## Try Online or Run Locally

| Live Demo | Scan to Open |
| --- | --- |
| [https://tools.xiaosang.cc/falling-text-physics/](https://tools.xiaosang.cc/falling-text-physics/)<br>Version: `v1.0.0`<br>Source: [holynova/falling-text-physics](https://github.com/holynova/falling-text-physics) | <img src="assets/qr.png" alt="Live Demo QR Code" width="140"> |

```bash
pnpm install
pnpm dev
```

Build for production:

```bash
pnpm build
```
