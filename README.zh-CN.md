# 落字 · 真实物理文字实验室

[English](README.md) · [在线体验](https://tools.xiaosang.cc/falling-text-physics/) · [源码仓库](https://github.com/holynova/falling-text-physics)

由 **Matter.js 真实二维刚体引擎**驱动的暖纸墨色实验室：文字静止 1 秒后坍塌、在 2.5D 景深间忽前忽后呼吸虚化、燃起火星与热气流化作灰烬、拆笔画碎裂或化墨溶解。内置 **18 种模式**（7 种经典物理 + 11 种朱赢椿《设计诗》光学与字形变化）、中英双语切换与不遮挡画布的右侧可收起调参面板。

![落字 v2.1.0 实机效果与右侧调参面板截图](assets/screenshot.png)

## 18 种物理与《设计诗》光学字形变化

- **7 种经典物理**：**墙体塌陷**（砖缝拉扯绷断）、**连锁多米诺**、**中心爆裂**、**地震震塌**、**悬绳断链**、**引力漩涡**、**失重浮游**。
- **11 种《设计诗》光学与字形变化**：**雾化失焦**（鼠标对焦环）、**景深呼吸**（文字离屏幕忽前忽后与前景散景）、**焦面扫掠**（移动明晰光带反复虚实切换）、**纵深散落**（2.5D 扑面放大与远景消隐）、**焚字成灰**（余烬点燃、热升力浮起与灰烬飘散）、**墨散溶解**、**拆字碎裂**（单字切为多块独立笔画刚体）、**淋雨褪色**、**停电明暗**（鼠标手电筒）、**镜水融影**、**秋风枯散**。

## 10 倍动画性能与实时调参

- **高性能引擎**：离屏 GPU `ImageBitmap` 三档散景与余烬图集（零实时 `ctx.filter`）、预切碎裂片、60Hz 固定步长与 120Hz 插值、刚体自动休眠与单遍 `Float32Array` 粒子池。
- **右侧可收缩面板（`P`）**：左画布右面板零遮挡分栏；支持定制多行中英文、按字/词/行拆分、实时调重力/弹性/摩擦/粘连度与 `0.1x–2.0x` 时间流速、物理线框及离线 PNG 二维码分享卡。

快捷键：`Space` 重播 · `K` 暂停 · `P` 展开/收起面板 · `H` 纯净白纸。

## 在线体验与本地运行

| 在线体验 | 扫码打开 |
| --- | --- |
| [https://tools.xiaosang.cc/falling-text-physics/](https://tools.xiaosang.cc/falling-text-physics/)<br>版本：`v2.1.0`<br>仓库：[holynova/falling-text-physics](https://github.com/holynova/falling-text-physics) | <img src="assets/qr.png" alt="在线体验二维码" width="140"> |

```bash
pnpm install
pnpm dev
```

生产打包：

```bash
pnpm build
```
