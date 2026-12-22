import type { PhysicsEffectId, SimParams } from './types';

export interface EffectMeta {
  id: PhysicsEffectId;
  name: string;
  shortName: string;
  description: string;
  hint: string;
  recommended: Partial<SimParams>;
}

export const DEFAULT_TEXT = `一切坚固的东西
终将烟消云散
但在坠落之前
它们曾如砖石般
安静地立在白纸上`;

export const DEFAULT_PARAMS: SimParams = {
  text: DEFAULT_TEXT,
  granularity: 'char',
  fontStyle: 'serif',
  fontSize: 54,
  fontWeight: 700,
  lineHeight: 1.24,
  letterSpacing: 0.05,
  textAlign: 'center',

  effect: 'wall-collapse',
  delay: 1.0,
  spread: 1.55,
  collapseOrigin: 'bottom-up',
  impulse: 0.72,
  cohesion: 0.45,

  gravityY: 1.18,
  gravityX: 0,
  restitution: 0.24,
  friction: 0.62,
  frictionAir: 0.008,
  angularJitter: 0.36,
  timeScale: 1.0,
  colliderScale: 0.9,

  hasFloor: true,
  hasSideWalls: true,
  pointerMode: 'drag',
  showDebug: false,
  showDust: true,
  autoReplay: false,
};

export const EFFECT_LIST: EffectMeta[] = [
  {
    id: 'wall-collapse',
    name: '墙体塌陷',
    shortName: '墙塌',
    description: '静止 1 秒后从薄弱层逐块失稳，砖缝拉扯断裂，相互倾压砸落并堆叠成废墟。',
    hint: '可拖拽文字抛掷，或调整「粘连度」观察砖缝拉扯断裂',
    recommended: {
      delay: 1.0,
      spread: 1.55,
      collapseOrigin: 'bottom-up',
      impulse: 0.72,
      cohesion: 0.45,
      gravityY: 1.18,
      restitution: 0.24,
      friction: 0.62,
      frictionAir: 0.008,
      angularJitter: 0.36,
    },
  },
  {
    id: 'domino-chain',
    name: '连锁多米诺',
    shortName: '多米诺',
    description: '首字受横向推力倾倒，通过真实刚体撞击传递动量，引发逐行连锁雪崩。',
    hint: '调节「触发强度」与「摩擦系数」可改变推倒传导速度',
    recommended: {
      delay: 1.0,
      spread: 1.4,
      collapseOrigin: 'left-to-right',
      impulse: 1.15,
      cohesion: 0.25,
      gravityY: 1.2,
      restitution: 0.32,
      friction: 0.42,
      frictionAir: 0.005,
      angularJitter: 0.48,
    },
  },
  {
    id: 'shockwave-blast',
    name: '中心爆裂',
    shortName: '爆裂',
    description: '静止 1 秒后爆出径向冲击波，文字按距离反比受力飞溅，撞墙反弹后散落。',
    hint: '点击页面任意空白处，可随时再次引爆局部冲击波',
    recommended: {
      delay: 1.0,
      spread: 0.45,
      collapseOrigin: 'center-out',
      impulse: 1.65,
      cohesion: 0.1,
      gravityY: 1.05,
      restitution: 0.56,
      friction: 0.38,
      frictionAir: 0.006,
      angularJitter: 0.72,
    },
  },
  {
    id: 'earthquake',
    name: '地震震塌',
    shortName: '地震',
    description: '强横波先震颤松动字墙，随后大面积剪切滑落，落地后仍随余震剧烈翻滚。',
    hint: '调大「触发强度」可增强震级，调大「蔓延时长」延长余震',
    recommended: {
      delay: 1.0,
      spread: 2.1,
      collapseOrigin: 'bottom-up',
      impulse: 1.25,
      cohesion: 0.38,
      gravityY: 1.25,
      restitution: 0.34,
      friction: 0.52,
      frictionAir: 0.007,
      angularJitter: 0.52,
    },
  },
  {
    id: 'hanging-snap',
    name: '悬绳断链',
    shortName: '断链',
    description: '每个字由双根弹性细绳悬挂，先断一侧歪斜荡开，再彻底绷断甩落撞击。',
    hint: '开启「物理线框」或直接拖拽悬挂中的文字感受绳索拉力',
    recommended: {
      delay: 1.0,
      spread: 2.2,
      collapseOrigin: 'left-to-right',
      impulse: 0.55,
      cohesion: 0.65,
      gravityY: 1.15,
      restitution: 0.28,
      friction: 0.55,
      frictionAir: 0.01,
      angularJitter: 0.42,
    },
  },
  {
    id: 'gravity-vortex',
    name: '引力漩涡',
    shortName: '漩涡',
    description: '页面中心产生引力奇点，文字被剥离卷入高速旋转的碰撞气旋，最终倾泻坠落。',
    hint: '在画布上按住并移动指针，可实时牵引漩涡奇点位置',
    recommended: {
      delay: 1.0,
      spread: 1.35,
      collapseOrigin: 'center-out',
      impulse: 1.15,
      cohesion: 0.62,
      gravityY: 1.05,
      restitution: 0.35,
      friction: 0.45,
      frictionAir: 0.014,
      angularJitter: 0.6,
    },
  },
  {
    id: 'zero-gravity',
    name: '失重浮游',
    shortName: '失重',
    description: '1 秒后重力归零，文字在微扰下缓缓解体漂浮、旋转并在四壁间轻盈碰撞。',
    hint: '用鼠标轻拨任意文字，观察真实动量传递与低阻尼旋转',
    recommended: {
      delay: 1.0,
      spread: 1.6,
      collapseOrigin: 'random',
      impulse: 0.65,
      cohesion: 0.15,
      gravityY: 0,
      restitution: 0.82,
      friction: 0.12,
      frictionAir: 0.004,
      angularJitter: 0.55,
    },
  },
];

export interface TextPreset {
  id: string;
  label: string;
  text: string;
  fontSize?: number;
  granularity?: SimParams['granularity'];
  fontStyle?: SimParams['fontStyle'];
}

export const TEXT_PRESETS: TextPreset[] = [
  {
    id: 'wall-poem',
    label: '砌墙短诗',
    text: DEFAULT_TEXT,
    fontSize: 54,
    granularity: 'char',
    fontStyle: 'serif',
  },
  {
    id: 'dense-brick',
    label: '密集字墙',
    text: `每一行文字都是一面承重墙
字距是灰缝，行距是横梁
起初它们排列得如此严整
仿佛秩序可以永远抵抗重力
直到第一秒钟悄悄走完
松动从最底层的角落开始蔓延`,
    fontSize: 40,
    granularity: 'char',
    fontStyle: 'serif',
  },
  {
    id: 'bilingual',
    label: '中英海报',
    text: `GRAVITY ALWAYS WINS
重力从不缺席
EVEN FOR QUIET WORDS
哪怕只是一行安静的字`,
    fontSize: 48,
    granularity: 'word',
    fontStyle: 'sans',
  },
  {
    id: 'giant-word',
    label: '巨字崩塌',
    text: `高墙倾覆
COLLAPSE`,
    fontSize: 88,
    granularity: 'char',
    fontStyle: 'sans',
  },
];

export interface PhysicsProfile {
  id: string;
  label: string;
  patch: Partial<SimParams>;
}

export const PHYSICS_PROFILES: PhysicsProfile[] = [
  {
    id: 'masonry',
    label: '真实砖石',
    patch: {
      gravityY: 1.18,
      gravityX: 0,
      restitution: 0.2,
      friction: 0.68,
      frictionAir: 0.008,
      timeScale: 1.0,
      cohesion: 0.5,
      hasFloor: true,
    },
  },
  {
    id: 'slowmo',
    label: '慢镜观察',
    patch: {
      timeScale: 0.3,
      spread: 1.2,
      restitution: 0.35,
      angularJitter: 0.5,
    },
  },
  {
    id: 'rubber',
    label: '高弹橡胶',
    patch: {
      gravityY: 1.35,
      restitution: 0.88,
      friction: 0.18,
      frictionAir: 0.004,
      timeScale: 1.0,
      cohesion: 0.1,
      hasFloor: true,
    },
  },
  {
    id: 'void',
    label: '坠入无底洞',
    patch: {
      hasFloor: false,
      gravityY: 1.15,
      timeScale: 1.0,
    },
  },
];

export function getFontFamily(style: SimParams['fontStyle']): string {
  switch (style) {
    case 'serif':
      return '"Newsreader", "Noto Serif SC", "Songti SC", "STSong", Georgia, serif';
    case 'sans':
      return '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", -apple-system, BlinkMacSystemFont, sans-serif';
    case 'mono':
      return '"JetBrains Mono", "Noto Sans SC", ui-monospace, SFMono-Regular, Menlo, monospace';
  }
}
