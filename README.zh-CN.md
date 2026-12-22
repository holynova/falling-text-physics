# 落字 · 真实物理文字实验室

[English](README.md) · [在线体验](https://tools.xiaosang.cc/falling-text-physics/) · [源码仓库](https://github.com/holynova/falling-text-physics)

由 **Matter.js 真实二维刚体引擎**驱动的空白网页：文字先立在暖白纸面上，静止 1 秒后逐块失稳、砖缝断裂并坍塌堆叠。内置 7 种物理模式、自定义文字排版与页面内实时调参。

![落字墙体塌陷实时画面截图](assets/screenshot.png)

## 7 种物理效果

1. **墙体塌陷（默认）** — 静止 1 秒后逐层失稳，砖缝约束拉扯绷断并碰撞堆叠。
2. **连锁多米诺** — 首字倾倒沿行传递真实碰撞动量，再逐层雪崩滑落。
3. **中心爆裂** — 径向冲击波按距离炸散文字撞墙反弹，点击空白处可二次引爆。
4. **地震震塌** — 震波先令字墙颤动，再滑落至震动地面持续翻滚。
5. **悬绳断链** — 双根弹性细绳悬挂，先断一侧歪斜摆荡，再绷断甩落。
6. **引力漩涡** — 引力奇点将文字卷入旋转气旋（拖拽可移动中心），随后坠落。
7. **失重浮游** — 重力归零，文字在微扰下漂浮、旋转并弹性碰撞。

## 定制文字与实时调参

按 **`P`** 或点「调参 / 改字」即可随时调试：

- **文字排版**：自定义多行中英文，切换拆分粒度（单字 / 词组 / 整行）、字体、字号、字重、行距与字距。
- **物理参数**：实时调节延迟、蔓延时长、塌陷方向、冲击力、粘连度、重力、风力、弹性、摩擦、阻尼与 `0.1x–2.0x` 时间流速。
- **交互调试**：支持拖拽抛掷、点击爆裂、排斥力场、开关地面/围墙、物理线框、单步帧进与离线 PNG 二维码分享卡。

快捷键：`Space` 重播 · `K` 暂停 · `P` 调参 · `H` 纯净模式。

## 在线体验与本地运行

| 在线体验 | 扫码打开 |
| --- | --- |
| [https://tools.xiaosang.cc/falling-text-physics/](https://tools.xiaosang.cc/falling-text-physics/)<br>版本：`v1.0.0`<br>仓库：[holynova/falling-text-physics](https://github.com/holynova/falling-text-physics) | <img src="assets/qr.png" alt="在线体验二维码" width="140"> |

```bash
pnpm install
pnpm dev
```

生产打包：

```bash
pnpm build
```
