import type { CollapseOrigin, EffectCategory, FontStyle, Granularity, PhysicsEffectId, PointerMode } from './types';

export type Locale = 'en' | 'zh';

export interface LocalizedText {
  en: string;
  zh: string;
}

export const UI_COPY = {
  en: {
    pageTitle: 'Falling Words · Real Physics Typography Lab',
    brandName: 'Falling Words',
    statusTitle: 'Falling Words · Live Physics Status',
    statusWaiting: (elapsed: string, delay: string) => `Still ${elapsed}s / ${delay}s`,
    statusSettled: (total: number) => `Settled · ${total} bodies`,
    statusActive: (rel: number, total: number) => `Falling ${rel}/${total}`,
    catPhysics: 'Physics',
    catPoetry: 'Poetry',
    catPoetryTitle: '10 glyph-morphing physics effects inspired by Zhu Yingchun’s Design Poetry',
    btnReplay: 'Replay (Space)',
    btnPause: 'Pause (K)',
    btnResume: 'Resume (K)',
    btnShare: 'Generate Share Card & QR',
    btnRepo: 'View GitHub Repository',
    btnPure: 'Pure Blank Page (H)',
    btnTune: 'Effects & Tune',
    btnTuneTitle: 'Expand or collapse effects & tuning panel (P)',
    btnExpandPanel: 'Effects',
    btnCollapsePanel: 'Collapse panel (P)',
    btnPrevEffect: 'Previous effect',
    btnNextEffect: 'Next effect',
    btnShowToolbar: 'Show Toolbar',
    btnExitPureTitle: 'Exit pure mode (H)',
    shortcutsHint: 'Space Replay · P Inspector · H Pure Mode',
    langSwitchTitle: 'Switch language / 切换中英文',
    canvasAria: 'Real-physics typography stage',

    // Drawer
    drawerAria: 'Physics parameters and custom text settings',
    drawerTitle: 'Physics & Typography Lab',
    drawerClose: 'Close panel',
    tabEffects: 'Effects',
    tabPhysics: 'Tune',
    tabText: 'Text',
    tabStage: 'Debug',
    groupPhysicsTitle: 'Core Physics',
    groupPoetryTitle: 'Design Poetry · Zhu Yingchun',
    applyRecommended: 'Apply recommended settings',
    useSamplePoem: 'Load sample poem',
    sectionProfiles: 'Quick Material Presets',
    sectionChoreography: 'Trigger & Collapse Timing',
    sectionWorld: 'Rigid-Body World (Live)',
    sliderDelay: 'Trigger Delay',
    sliderSpread: 'Cascade Spread',
    labelOrigin: 'Collapse Origin / Direction',
    sliderImpulse: 'Trigger Impulse / Shear',
    sliderCohesionDefault: 'Mortar Cohesion / Morph',
    sliderCohesionHanging: 'Cord Stiffness & Hang',
    sliderCohesionVortex: 'Vortex Pull & Duration',
    sliderCohesionDissolve: 'Ink Dissolve Rate',
    sliderCohesionBleed: 'Ink Bleed & Weight',
    sliderCohesionBlur: 'Mist Blur Intensity',
    sliderCohesionRain: 'Rain Wash Fade Rate',
    sliderCohesionPress: 'Compression Deformation',
    sliderGravityY: 'Vertical Gravity',
    sliderGravityX: 'Horizontal Wind / Tilt',
    sliderRestitution: 'Restitution (Bounce)',
    sliderFriction: 'Surface Friction',
    sliderAir: 'Air Drag',
    sliderAngular: 'Angular Jitter',
    sliderTimeScale: 'Time Scale',
    sliderCollider: 'Collider Tightness',

    // Text tab
    sectionTextContent: 'Page Text Content',
    charUnit: (n: number) => `${n} chars`,
    textPlaceholder: 'Type or paste any English or Chinese multi-line text...',
    sectionGranularity: 'Rigid-Body Granularity',
    granChar: 'By Character',
    granWord: 'By Word',
    granLine: 'By Line',
    sectionFontAlign: 'Typeface & Alignment',
    fontSerif: 'Serif',
    fontSans: 'Sans',
    fontMono: 'Mono',
    alignCenter: 'Centered',
    alignLeft: 'Left Aligned',
    sliderFontSize: 'Font Size',
    sliderFontWeight: 'Font Weight',
    sliderLineHeight: 'Line Height',
    sliderLetterSpacing: 'Letter Spacing',

    // Stage & Perf tab
    perfRow1: 'FPS / Physics / Render',
    perfRow2: 'Sleeping / GPU Atlas',
    perfSleepLabel: (sleep: number, total: number, sprites: number) =>
      `${sleep}/${total} asleep · ${sprites} sprites`,
    sectionPointer: 'Pointer Interaction',
    ptrDrag: 'Drag & Throw',
    ptrBlast: 'Click Blast',
    ptrRepel: 'Repel Field',
    sectionBoundsDebug: 'Boundaries & Debug',
    toggleFloor: 'Floor Boundary',
    toggleFloorDesc: 'Turn off to let words fall endlessly off the bottom',
    toggleWalls: 'Side & Ceiling Walls',
    toggleWallsDesc: 'Keep characters bouncing inside the viewport',
    toggleWireframe: 'Physics Wireframe & Vectors',
    toggleWireframeDesc: 'Inspect rigid-body hitboxes, sleep state, and velocity',
    toggleDust: 'Paper Dust & Crumbs',
    toggleDustDesc: 'Emit fine dust on fracture and hard collisions',
    toggleAutoReplay: 'Auto Replay After Settling',
    toggleAutoReplayDesc: 'Rebuild the text wall ~2 s after motion settles',
    sectionTools: 'Debug Utilities',
    btnStepFrame: 'Step +1 Frame',
    btnShakeRubble: 'Shake Rubble',
    btnCopyJson: 'Copy Config JSON',
    btnCopiedJson: 'Copied JSON',
    btnResetPhysics: 'Reset Physics',
    btnReplayNow: 'Replay Now',
    btnShakeShort: 'Shake',
    btnResetShort: 'Reset',

    // Share Card Modal
    shareModalAria: 'Generate Share Card',
    shareModalTitle: 'Share Current Snapshot Card',
    shareModalClose: 'Close share modal',
    shareCardTitle: 'Falling Words · Physics Typography Lab',
    shareCardMeta: (effect: string, g: string, r: string) =>
      `Mode: ${effect}  ·  Gravity ${g}G  ·  Bounce ${r}`,
    shareCardCta: 'Scan to play with real rigid-body typography in your browser',
    shareLoading: 'Rendering high-res card and offline QR code...',
    shareFail: 'Failed to generate share card',
    shareCanvasErr: 'Could not initialize canvas',
    shareImgAlt: 'Falling Words snapshot share card preview',
    shareDownload: 'Download PNG Card',
    shareCopyLink: 'Copy Link',
    shareCopied: 'Link Copied',
    shareNative: 'Share',
  },
  zh: {
    pageTitle: '落字 · 真实物理文字实验室',
    brandName: '落字',
    statusTitle: '落字 · 实时物理模拟状态',
    statusWaiting: (elapsed: string, delay: string) => `静止 ${elapsed}s / ${delay}s`,
    statusSettled: (total: number) => `已落定 · ${total} 块`,
    statusActive: (rel: number, total: number) => `坠落中 ${rel}/${total}`,
    catPhysics: '物理',
    catPoetry: '设计诗',
    catPoetryTitle: '源自朱赢椿《设计诗》的 10 种字形变化物理效果',
    btnReplay: '重播 (Space)',
    btnPause: '暂停 (K)',
    btnResume: '继续 (K)',
    btnShare: '生成分享卡片与二维码',
    btnRepo: '查看 GitHub 源码仓库',
    btnPure: '纯净白纸视图 (H)',
    btnTune: '效果与调参',
    btnTuneTitle: '展开或收起右侧效果与调参面板 (P)',
    btnExpandPanel: '效果',
    btnCollapsePanel: '收起面板 (P)',
    btnPrevEffect: '上一个效果',
    btnNextEffect: '下一个效果',
    btnShowToolbar: '显示工具栏',
    btnExitPureTitle: '退出纯净模式 (H)',
    shortcutsHint: 'Space 重播 · P 调参 · H 纯净模式',
    langSwitchTitle: '切换中英文 / Switch Language',
    canvasAria: '真实物理文字舞台',

    // Drawer
    drawerAria: '物理参数与文字设置',
    drawerTitle: '物理参数与文字定制',
    drawerClose: '收起面板',
    tabEffects: '效果',
    tabPhysics: '调参',
    tabText: '文字',
    tabStage: '调试',
    groupPhysicsTitle: '经典物理效果',
    groupPoetryTitle: '朱赢椿《设计诗》灵感',
    applyRecommended: '应用推荐参数',
    useSamplePoem: '换上参考诗句',
    sectionProfiles: '快捷物理质感',
    sectionChoreography: '触发与塌陷节奏',
    sectionWorld: '刚体世界参数（实时生效）',
    sliderDelay: '触发延迟',
    sliderSpread: '蔓延时长',
    labelOrigin: '塌陷方向 / 起源',
    sliderImpulse: '触发冲击 / 剪切强度',
    sliderCohesionDefault: '砖缝粘连 / 变形强度',
    sliderCohesionHanging: '绳索刚度与悬滞',
    sliderCohesionVortex: '引力吸附强度',
    sliderCohesionDissolve: '溶解化墨速率',
    sliderCohesionBleed: '洇墨加粗浓度',
    sliderCohesionBlur: '雾化模糊强度',
    sliderCohesionRain: '雨水冲淡速率',
    sliderCohesionPress: '受压形变强度',
    sliderGravityY: '垂直重力',
    sliderGravityX: '水平风力 / 倾斜',
    sliderRestitution: '弹性系数（反弹）',
    sliderFriction: '表面摩擦力',
    sliderAir: '空气阻力',
    sliderAngular: '旋转扰动',
    sliderTimeScale: '物理时间流速',
    sliderCollider: '碰撞体紧贴度',

    // Text tab
    sectionTextContent: '页面文字内容',
    charUnit: (n: number) => `${n} 字`,
    textPlaceholder: '在这里输入或粘贴任意中英文段落，支持换行...',
    sectionGranularity: '刚体拆分粒度',
    granChar: '按单字',
    granWord: '按词组',
    granLine: '按整行',
    sectionFontAlign: '字体与对齐',
    fontSerif: '宋体衬线',
    fontSans: '现代黑体',
    fontMono: '等宽机械',
    alignCenter: '居中排布',
    alignLeft: '左对齐排布',
    sliderFontSize: '字号',
    sliderFontWeight: '字重',
    sliderLineHeight: '行距',
    sliderLetterSpacing: '字距',

    // Stage & Perf tab
    perfRow1: '实时帧率 / 物理 / 渲染',
    perfRow2: '休眠刚体 / 图集纹理',
    perfSleepLabel: (sleep: number, total: number, sprites: number) =>
      `${sleep}/${total} 休眠 · ${sprites} 字形缓存`,
    sectionPointer: '鼠标交互方式',
    ptrDrag: '拖拽抛掷',
    ptrBlast: '点击爆裂',
    ptrRepel: '排斥力场',
    sectionBoundsDebug: '边界与调试显示',
    toggleFloor: '底部承重地面',
    toggleFloorDesc: '关闭后文字会彻底掉出页面底部',
    toggleWalls: '左右与顶部边界墙',
    toggleWallsDesc: '限制文字在视口内碰撞反弹',
    toggleWireframe: '显示物理线框与速度矢量',
    toggleWireframeDesc: '查看真实刚体碰撞盒、休眠状态与动量方向',
    toggleDust: '微尘与碎屑',
    toggleDustDesc: '砖缝崩断与撞击地面时溅出细微纸灰',
    toggleAutoReplay: '落定后自动重播',
    toggleAutoReplayDesc: '全部静止约 2 秒后重新立墙并循环',
    sectionTools: '调试工具',
    btnStepFrame: '单步推进 1 帧',
    btnShakeRubble: '给废墟来一震',
    btnCopyJson: '复制参数 JSON',
    btnCopiedJson: '已复制 JSON',
    btnResetPhysics: '恢复物理默认',
    btnReplayNow: '立即重播',
    btnShakeShort: '震一下',
    btnResetShort: '重置',

    // Share Card Modal
    shareModalAria: '生成分享卡片',
    shareModalTitle: '分享当前画面卡片',
    shareModalClose: '关闭分享弹窗',
    shareCardTitle: '落字 · 真实物理文字实验室',
    shareCardMeta: (effect: string, g: string, r: string) =>
      `当前模式：${effect}  ·  重力 ${g}G  ·  弹性 ${r}`,
    shareCardCta: '扫码在浏览器体验真实刚体落字与实时调参',
    shareLoading: '正在渲染高分辨率卡片与离线二维码...',
    shareFail: '生成分享卡片失败',
    shareCanvasErr: '无法初始化画布',
    shareImgAlt: '落字物理画面分享卡片预览',
    shareDownload: '下载 PNG 卡片',
    shareCopyLink: '复制链接',
    shareCopied: '已复制链接',
    shareNative: '系统分享',
  },
} as const;

export const ORIGIN_LABELS: Record<CollapseOrigin, LocalizedText> = {
  'bottom-up': { en: 'Bottom Up', zh: '底部先塌' },
  'center-out': { en: 'Center Out', zh: '中心裂开' },
  'left-to-right': { en: 'Left to Right', zh: '自左向右' },
  'top-down': { en: 'Top Down', zh: '自上而下' },
  random: { en: 'Random Crumble', zh: '随机酥化' },
};

export function getCohesionLabel(effect: PhysicsEffectId, locale: Locale): string {
  const c = UI_COPY[locale];
  switch (effect) {
    case 'hanging-snap':
      return c.sliderCohesionHanging;
    case 'gravity-vortex':
      return c.sliderCohesionVortex;
    case 'poetry-dissolve':
      return c.sliderCohesionDissolve;
    case 'poetry-ink-bleed':
      return c.sliderCohesionBleed;
    case 'poetry-mist-blur':
      return c.sliderCohesionBlur;
    case 'poetry-rain-fade':
      return c.sliderCohesionRain;
    case 'poetry-press-squash':
      return c.sliderCohesionPress;
    default:
      return c.sliderCohesionDefault;
  }
}

export function getInitialLocale(): Locale {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'zh' || q === 'zh-CN') return 'zh';
    if (q === 'en') return 'en';
  }
  return 'en';
}

export type { EffectCategory, FontStyle, Granularity, PointerMode };
