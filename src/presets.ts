import type { LocalizedText } from './i18n';
import type { EffectCategory, PhysicsEffectId, SimParams } from './types';

export interface EffectMeta {
  id: PhysicsEffectId;
  category: EffectCategory;
  name: LocalizedText;
  shortName: LocalizedText;
  tag: LocalizedText;
  poemRef?: LocalizedText;
  sampleText?: LocalizedText;
  description: LocalizedText;
  hint: LocalizedText;
  recommended: Partial<SimParams>;
}

export const DEFAULT_TEXT_EN = `All that is solid
melts into air,
yet before the fall
words stood still
on blank paper.`;

export const DEFAULT_TEXT_ZH = `一切坚固的东西
终将烟消云散
但在坠落之前
它们曾如砖石般
安静地立在白纸上`;

export const DEFAULT_TEXT = DEFAULT_TEXT_EN;

export const DEFAULT_PARAMS: SimParams = {
  text: DEFAULT_TEXT_EN,
  granularity: 'char',
  fontStyle: 'serif',
  fontSize: 52,
  fontWeight: 700,
  lineHeight: 1.24,
  letterSpacing: 0.04,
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
  // ================= 7 Core Rigid-Body Physics Modes =================
  {
    id: 'wall-collapse',
    category: 'physics',
    name: { en: 'Wall Collapse', zh: '墙体塌陷' },
    shortName: { en: 'Wall', zh: '墙塌' },
    tag: { en: 'Mortar · Stack', zh: '砖缝 · 堆叠' },
    description: {
      en: 'After 1 s of stillness, layers destabilize progressively as mortar constraints stretch, snap, and tumble into a rubble heap.',
      zh: '静止 1 秒后从薄弱层逐块失稳，砖缝拉扯断裂，相互倾压砸落并堆叠成废墟。',
    },
    hint: {
      en: 'Drag and throw letters, or tune Cohesion to watch mortar joints stretch and snap',
      zh: '可拖拽文字抛掷，或调整「粘连度」观察砖缝拉扯断裂',
    },
    recommended: {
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
    },
  },
  {
    id: 'domino-chain',
    category: 'physics',
    name: { en: 'Domino Chain', zh: '连锁多米诺' },
    shortName: { en: 'Domino', zh: '多米诺' },
    tag: { en: 'Impulse · Cascade', zh: '撞击 · 连锁' },
    description: {
      en: 'Rows stand on fragile ledges; the first letter topples and transfers real collision momentum along each line before cascading down.',
      zh: '首字受横向推力倾倒，通过真实刚体撞击传递动量，引发逐行连锁雪崩。',
    },
    hint: {
      en: 'Tune Impulse and Friction to control how fast the domino wave propagates',
      zh: '调节「触发强度」与「摩擦系数」可改变推倒传导速度',
    },
    recommended: {
      delay: 1.0,
      spread: 1.4,
      collapseOrigin: 'left-to-right',
      impulse: 1.15,
      cohesion: 0.25,
      gravityY: 1.2,
      gravityX: 0,
      restitution: 0.32,
      friction: 0.42,
      frictionAir: 0.005,
      angularJitter: 0.48,
    },
  },
  {
    id: 'shockwave-blast',
    category: 'physics',
    name: { en: 'Shockwave Blast', zh: '中心爆裂' },
    shortName: { en: 'Blast', zh: '爆裂' },
    tag: { en: 'Radial · Ricochet', zh: '冲击波 · 反弹' },
    description: {
      en: 'A radial shockwave blasts letters outward by inverse distance, ricocheting off viewport walls into a scattered heap.',
      zh: '静止 1 秒后爆出径向冲击波，文字按距离反比受力飞溅，撞墙反弹后散落。',
    },
    hint: {
      en: 'Click anywhere on the blank page to trigger extra local shockwaves',
      zh: '点击页面任意空白处，可随时再次引爆局部冲击波',
    },
    recommended: {
      delay: 1.0,
      spread: 0.45,
      collapseOrigin: 'center-out',
      impulse: 1.65,
      cohesion: 0.1,
      gravityY: 1.05,
      gravityX: 0,
      restitution: 0.56,
      friction: 0.38,
      frictionAir: 0.006,
      angularJitter: 0.72,
    },
  },
  {
    id: 'earthquake',
    category: 'physics',
    name: { en: 'Seismic Quake', zh: '地震震塌' },
    shortName: { en: 'Quake', zh: '地震' },
    tag: { en: 'Shear · Floor Shake', zh: '横波 · 余震' },
    description: {
      en: 'Shear waves shake the wall loose while the floor physically oscillates so fallen letters rattle across the ground.',
      zh: '强横波先震颤松动字墙，随后大面积剪切滑落，落地后仍随余震剧烈翻滚。',
    },
    hint: {
      en: 'Raise Impulse for stronger magnitude or Spread for longer aftershocks',
      zh: '调大「触发强度」可增强震级，调大「蔓延时长」延长余震',
    },
    recommended: {
      delay: 1.0,
      spread: 2.1,
      collapseOrigin: 'bottom-up',
      impulse: 1.25,
      cohesion: 0.38,
      gravityY: 1.25,
      gravityX: 0,
      restitution: 0.34,
      friction: 0.52,
      frictionAir: 0.007,
      angularJitter: 0.52,
    },
  },
  {
    id: 'hanging-snap',
    category: 'physics',
    name: { en: 'Hanging Snap', zh: '悬绳断链' },
    shortName: { en: 'Snap', zh: '断链' },
    tag: { en: 'Dual Cord · Swing', zh: '双绳 · 摆荡' },
    description: {
      en: 'Dual elastic cords suspend each letter; one snaps first to swing it crookedly before the second snaps it loose.',
      zh: '每个字由双根弹性细绳悬挂，先断一侧歪斜荡开，再彻底绷断甩落撞击。',
    },
    hint: {
      en: 'Drag hanging letters directly or enable Wireframe to inspect cord tension',
      zh: '开启「物理线框」或直接拖拽悬挂中的文字感受绳索拉力',
    },
    recommended: {
      delay: 1.0,
      spread: 2.2,
      collapseOrigin: 'left-to-right',
      impulse: 0.55,
      cohesion: 0.65,
      gravityY: 1.15,
      gravityX: 0,
      restitution: 0.28,
      friction: 0.55,
      frictionAir: 0.01,
      angularJitter: 0.42,
    },
  },
  {
    id: 'gravity-vortex',
    category: 'physics',
    name: { en: 'Gravity Vortex', zh: '引力漩涡' },
    shortName: { en: 'Vortex', zh: '漩涡' },
    tag: { en: 'Orbit · Slingshot', zh: '奇点 · 气旋' },
    description: {
      en: 'A gravitational singularity pulls letters into a swirling mid-air cyclone before slinging them back to gravity.',
      zh: '页面中心产生引力奇点，文字被剥离卷入高速旋转的碰撞气旋，最终倾泻坠落。',
    },
    hint: {
      en: 'Press and drag on the canvas to steer the vortex center in real time',
      zh: '在画布上按住并移动指针，可实时牵引漩涡奇点位置',
    },
    recommended: {
      delay: 1.0,
      spread: 1.35,
      collapseOrigin: 'center-out',
      impulse: 1.15,
      cohesion: 0.62,
      gravityY: 1.05,
      gravityX: 0,
      restitution: 0.35,
      friction: 0.45,
      frictionAir: 0.014,
      angularJitter: 0.6,
    },
  },
  {
    id: 'zero-gravity',
    category: 'physics',
    name: { en: 'Zero-G Drift', zh: '失重浮游' },
    shortName: { en: 'Zero-G', zh: '失重' },
    tag: { en: '0G · Elastic', zh: '失重 · 轻碰' },
    description: {
      en: 'After 1 s gravity vanishes; subtle thermal impulses send letters drifting, spinning, and bouncing softly across the page.',
      zh: '1 秒后重力归零，文字在微扰下缓缓解体漂浮、旋转并在四壁间轻盈碰撞。',
    },
    hint: {
      en: 'Flick any floating letter to watch real momentum transfer in zero gravity',
      zh: '用鼠标轻拨任意文字，观察真实动量传递与低阻尼旋转',
    },
    recommended: {
      delay: 1.0,
      spread: 1.6,
      collapseOrigin: 'random',
      impulse: 0.65,
      cohesion: 0.15,
      gravityY: 0,
      gravityX: 0,
      restitution: 0.82,
      friction: 0.12,
      frictionAir: 0.004,
      angularJitter: 0.55,
    },
  },

  // ================= 10 Zhu Yingchun 《设计诗》 Glyph-Morphing Modes =================
  {
    id: 'poetry-dissolve',
    category: 'design-poetry',
    name: { en: 'Ink Dissolve', zh: '墨散溶解' },
    shortName: { en: 'Dissolve', zh: '溶解' },
    tag: { en: 'Dissolve · Fade', zh: '化墨 · 变浅' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Too Salty)',
      zh: '朱赢椿《设计诗》·《汤太咸了》',
    },
    sampleText: {
      en: `A spoon of salt
melts into paper,
strokes turn lighter
and drift as dust.`,
      zh: `一勺盐落进白纸
笔画慢慢化开了
墨色越来越浅
终成飘散的细尘`,
    },
    description: {
      en: '[Dissolve · Fade · Soften] Real stroke pixels dissolve into drifting ink grains while each glyph fades lighter and blurs away.',
      zh: '【溶解·变浅·模糊】静止 1 秒后，文字从真实笔画采样出细墨颗粒缓缓化散，本体同步虚化变淡直至消融。',
    },
    hint: {
      en: 'Raise Ink Dissolve Rate to speed up erosion and watch ink settle on the floor',
      zh: '调大「溶解速率」可加快化墨消散，观察墨粒在底部沉积',
    },
    recommended: {
      delay: 1.0,
      spread: 1.9,
      collapseOrigin: 'bottom-up',
      impulse: 0.72,
      cohesion: 0.52,
      gravityY: 0.42,
      gravityX: 0.14,
      restitution: 0.18,
      friction: 0.45,
      frictionAir: 0.036,
      angularJitter: 0.25,
    },
  },
  {
    id: 'poetry-ink-bleed',
    category: 'design-poetry',
    name: { en: 'Ink Bleed & Bold', zh: '洇墨加粗' },
    shortName: { en: 'Ink Bold', zh: '洇粗' },
    tag: { en: 'Bold · Heavy Mass', zh: '变深 · 加粗' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Ink Density)',
      zh: '朱赢椿《设计诗》·《墨色浓淡》',
    },
    sampleText: {
      en: `Ink soaks deeper
into damp paper,
growing bolder,
too heavy to stay.`,
      zh: `墨汁落在宣纸上
一笔比一笔更深
越洇越粗越沉重
终于坠落纸底`,
    },
    description: {
      en: '[Darken · Bold · Heavier Mass] Letters soak ink like wet Xuan paper—visibly thickening and growing real mass until they crash and splatter.',
      zh: '【变深·加粗·增重】文字像落入湿宣纸般持续吸墨变深、笔画明显加粗晕开，真实物理质量同步加重并沉重砸落。',
    },
    hint: {
      en: 'Increase Ink Bleed to swell glyphs darker and trigger wet ink splatters on impact',
      zh: '调大「洇墨浓度」让字迹更快变黑加粗，落地时还会溅出墨点',
    },
    recommended: {
      delay: 1.0,
      spread: 1.65,
      collapseOrigin: 'top-down',
      impulse: 0.65,
      cohesion: 0.68,
      gravityY: 1.38,
      gravityX: 0,
      restitution: 0.14,
      friction: 0.72,
      frictionAir: 0.006,
      angularJitter: 0.24,
    },
  },
  {
    id: 'poetry-fracture',
    category: 'design-poetry',
    name: { en: 'Glyph Fracture', zh: '拆字碎裂' },
    shortName: { en: 'Fracture', zh: '拆字' },
    tag: { en: 'Split Strokes', zh: '拆笔画 · 碎片' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Broken Strokes)',
      zh: '朱赢椿《设计诗》·《“非”非虫》/《牙掉了》',
    },
    sampleText: {
      en: `Break every letter
into raw strokes;
shards scatter wide
and pile anew.`,
      zh: `拆开偏旁与笔画
方块字不再完整
碎成四散的部件
在纸底重新堆叠`,
    },
    description: {
      en: '[Split Strokes · Shards] Breaks the atomic-letter rule: every glyph slices its true strokes into 3–4 independent rigid-body shards.',
      zh: '【拆字·碎裂】打破单字不可拆分！每个汉字的真实笔画被切分为多块独立物理碎片，崩裂弹跳成偏旁废墟。',
    },
    hint: {
      en: 'Larger font sizes reveal crisp stroke shards—grab and toss individual fragments',
      zh: '字号越大，拆出的真实笔画碎片细节越清晰，可拖拽单块偏旁',
    },
    recommended: {
      delay: 1.0,
      spread: 1.25,
      collapseOrigin: 'center-out',
      impulse: 0.92,
      cohesion: 0.4,
      gravityY: 1.18,
      gravityX: 0,
      restitution: 0.34,
      friction: 0.56,
      frictionAir: 0.007,
      angularJitter: 0.62,
    },
  },
  {
    id: 'poetry-mist-blur',
    category: 'design-poetry',
    name: { en: 'Mist & Focus Blur', zh: '雾化失焦' },
    shortName: { en: 'Mist Blur', zh: '模糊' },
    tag: { en: 'Lens Blur · Mist', zh: '模糊 · 对焦' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Sleepless Poet)',
      zh: '朱赢椿《设计诗》·《一夜无眠的诗人》',
    },
    sampleText: {
      en: `Night turns to mist,
words drift out of focus;
only where you look
does ink grow sharp.`,
      zh: `夜深得像一层雾
眼前的字渐渐虚了
只有目光落下的地方
才短暂恢复清晰`,
    },
    description: {
      en: '[Blur · Fade · Optical Focus] Floating letters progressively blur and fade by depth; move your cursor like a lens focus ring to sharpen them.',
      zh: '【模糊·变浅·对焦】文字松脱漂浮并按景深渐进模糊变浅；移动鼠标如镜头对焦环，靠近光标的字瞬间锐利清晰。',
    },
    hint: {
      en: 'Sweep your cursor across the floating text to pull letters into sharp focus',
      zh: '在页面上缓慢移动鼠标，感受离焦点越远文字越模糊变浅的景深',
    },
    recommended: {
      delay: 1.0,
      spread: 1.7,
      collapseOrigin: 'random',
      impulse: 0.55,
      cohesion: 0.65,
      gravityY: 0.08,
      gravityX: 0,
      restitution: 0.55,
      friction: 0.15,
      frictionAir: 0.028,
      angularJitter: 0.28,
    },
  },
  {
    id: 'poetry-tremor-ghost',
    category: 'design-poetry',
    name: { en: 'Tremor & Ghosts', zh: '颤抖重影' },
    shortName: { en: 'Tremor', zh: '重影' },
    tag: { en: 'Double Vision', zh: '重影 · 震颤' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (I Made the World Tremble)',
      zh: '朱赢椿《设计诗》·《我让整个世界颤抖》',
    },
    sampleText: {
      en: `One small footstep
shakes the whole page;
double shadows tremble
until the floor gives.`,
      zh: `我轻轻跺了跺脚
整页纸开始发抖
字迹裂出重重虚影
连地面也在摇晃`,
    },
    description: {
      en: '[Double-Vision · Light/Dark Pulse] Glyphs split into trembling ghost echoes with pulsing ink contrast before tumbling onto a shaking floor.',
      zh: '【重影·忽深忽浅·震颤】每个字先裂出多层半透明错位重影并随震幅忽深忽浅、加粗发虚，随后大批滑落震颤。',
    },
    hint: {
      en: 'Increase Impulse to widen double-vision ghost separation and ground tremors',
      zh: '调大「触发强度」可增强重影分离度与地面余震幅度',
    },
    recommended: {
      delay: 1.0,
      spread: 1.9,
      collapseOrigin: 'bottom-up',
      impulse: 1.2,
      cohesion: 0.55,
      gravityY: 1.22,
      gravityX: 0,
      restitution: 0.32,
      friction: 0.5,
      frictionAir: 0.007,
      angularJitter: 0.45,
    },
  },
  {
    id: 'poetry-rain-fade',
    category: 'design-poetry',
    name: { en: 'Rain Wash Fade', zh: '淋雨褪色' },
    shortName: { en: 'Rain Fade', zh: '褪色' },
    tag: { en: 'Wash Pale · Drip', zh: '淋雨 · 变浅' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Reading in Spring Rain)',
      zh: '朱赢椿《设计诗》·《春夜读〈春〉》',
    },
    sampleText: {
      en: `Night rain soaks the page,
washing every word pale;
ink drips downward
back into blank white.`,
      zh: `一场夜雨打湿书页
字迹被水慢慢冲淡
垂下细细的墨滴
快要洗回一张白纸`,
    },
    description: {
      en: '[Fade Lighter · Stretch · Drip] Falling rain continuously washes ink paler, gently elongating glyphs vertically while dripping ink beads.',
      zh: '【变浅·拉丝融化·滴墨】细雨持续冲刷文字：墨色越淋越浅、字形纵向微拉并从下缘滴落真实墨水珠。',
    },
    hint: {
      en: 'The longer rain falls, the paler each letter washes toward pure blank paper',
      zh: '落得越久、被雨淋得越久字色越浅，几乎融回空白纸面',
    },
    recommended: {
      delay: 1.0,
      spread: 2.0,
      collapseOrigin: 'top-down',
      impulse: 0.65,
      cohesion: 0.6,
      gravityY: 0.92,
      gravityX: -0.08,
      restitution: 0.18,
      friction: 0.52,
      frictionAir: 0.015,
      angularJitter: 0.22,
    },
  },
  {
    id: 'poetry-press-squash',
    category: 'design-poetry',
    name: { en: 'Crush & Squash', zh: '重压变形' },
    shortName: { en: 'Squash', zh: '压扁' },
    tag: { en: 'Flatten · Bold', zh: '压扁 · 变黑' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Before & After / Bus Ride)',
      zh: '朱赢椿《设计诗》·《婚前婚后的人》/《一小时车程》',
    },
    sampleText: {
      en: `Once free and tall,
now pressed flat,
crowded into a corner,
darker under weight.`,
      zh: `原本舒展的笔画
被生活压得扁扁的
撞进角落挤成一团
越压越黑越沉重`,
    },
    description: {
      en: '[Squash · Widen · Bolden] Heavy pressure and a sudden lateral slam visibly flatten, widen, and darken colliding glyphs before elastic recovery.',
      zh: '【压扁·加粗·变深】重压与急刹挤压袭来，文字随真实撞击与挤压力压扁拉宽、笔画同步加粗变黑，松压后缓弹。',
    },
    hint: {
      en: 'Every hard impact dynamically squashes glyphs wide and imprints bold weight',
      zh: '每次猛烈撞击地面或侧壁，文字都会实时压扁变宽并加粗变深',
    },
    recommended: {
      delay: 1.0,
      spread: 0.85,
      collapseOrigin: 'left-to-right',
      impulse: 1.35,
      cohesion: 0.65,
      gravityY: 1.45,
      gravityX: 0,
      restitution: 0.26,
      friction: 0.48,
      frictionAir: 0.006,
      angularJitter: 0.34,
    },
  },
  {
    id: 'poetry-power-out',
    category: 'design-poetry',
    name: { en: 'Blackout Light', zh: '停电明暗' },
    shortName: { en: 'Blackout', zh: '停电' },
    tag: { en: 'Dark · Flashlight', zh: '明暗 · 手电' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (The Power Is Out)',
      zh: '朱赢椿《设计诗》·《停电了》',
    },
    sampleText: {
      en: `With one sudden click
the whole page goes dark;
words fade into shadow
until your beam finds them.`,
      zh: `啪的一声
整张纸忽然停电了
暗处的字模糊隐没
唯有光束照见轮廓`,
    },
    description: {
      en: '[Invert · Dark Blur · Flashlight] After 1 s the page plunges into darkness; letters outside your cursor beam dim and blur until illuminated.',
      zh: '【明暗反转·暗处虚化】1 秒后陷入漆黑，远离鼠标手电筒的字迹渐暗模糊隐入夜色，光束掠过时清晰显影。',
    },
    hint: {
      en: 'Move your cursor like a flashlight beam to bring fallen dark letters into crisp focus',
      zh: '移动鼠标化作手电筒，在黑暗中把模糊的落字照亮变清晰',
    },
    recommended: {
      delay: 1.0,
      spread: 1.25,
      collapseOrigin: 'random',
      impulse: 0.78,
      cohesion: 0.45,
      gravityY: 1.15,
      gravityX: 0,
      restitution: 0.35,
      friction: 0.58,
      frictionAir: 0.008,
      angularJitter: 0.45,
    },
  },
  {
    id: 'poetry-mirror-melt',
    category: 'design-poetry',
    name: { en: 'Mirror Melt', zh: '镜水融影' },
    shortName: { en: 'Mirror', zh: '融影' },
    tag: { en: 'Reflection · Blur', zh: '倒影 · 晕开' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Me in the Mirror)',
      zh: '朱赢椿《设计诗》·《镜子里的我》',
    },
    sampleText: {
      en: `Above the line stands ink,
below it melts a shadow;
each bounce ripples out
and softens the edge.`,
      zh: `水上的字清清楚楚
水下的影子却在晕开
越落越近越模糊
一触水面便化涟漪`,
    },
    description: {
      en: '[Blurred Reflection · Wet Fade] Crisp letters bounce off a mirror waterline while their reflection blurs by depth and soaked letters fade lighter.',
      zh: '【倒影虚化·沾水变浅】清晰实字砸向镜面水轴，下方对称倒影随距离动态模糊拉长，实字沾水后也逐渐变浅。',
    },
    hint: {
      en: 'Drag and bounce letters on the waterline to trigger ripples and wet fading',
      zh: '拖拽文字反复拍打水面，观察倒影模糊波动与实字沾水褪色',
    },
    recommended: {
      delay: 1.0,
      spread: 1.35,
      collapseOrigin: 'bottom-up',
      impulse: 0.65,
      cohesion: 0.5,
      gravityY: 1.05,
      gravityX: 0,
      restitution: 0.62,
      friction: 0.32,
      frictionAir: 0.008,
      angularJitter: 0.38,
    },
  },
  {
    id: 'poetry-autumn-fade',
    category: 'design-poetry',
    name: { en: 'Autumn Wither', zh: '秋风枯散' },
    shortName: { en: 'Autumn', zh: '秋枯' },
    tag: { en: 'Sepia · Crumbs', zh: '枯褐 · 剥蚀' },
    poemRef: {
      en: 'Zhu Yingchun · Design Poetry (Autumn Wind)',
      zh: '朱赢椿《设计诗》·《秋风》',
    },
    sampleText: {
      en: `Autumn wind sweeps in,
black ink ages to sepia;
dry crumbs peel away,
drifting to the corner.`,
      zh: `一阵秋风吹过纸面
墨色悄悄枯成旧褐
边角剥落成细屑
斜斜飘散在风里`,
    },
    description: {
      en: '[Sepia Fade · Edge Crumbs · Leaf Lift] Gusts lift letters into gliding leaf motion as black ink ages into pale sepia and sheds dry stroke crumbs.',
      zh: '【枯褐褪色·剥蚀碎屑·微虚】秋风吹落文字并在空气升力中滑翔，同时墨色渐褪为浅枯褐色、边角剥落出飘散碎屑。',
    },
    hint: {
      en: 'Adjust Horizontal Wind and Air Drag to steer withered sepia letters',
      zh: '调节「水平风力」与「空气阻力」，观察文字边飘飞边枯黄剥蚀',
    },
    recommended: {
      delay: 1.0,
      spread: 2.1,
      collapseOrigin: 'left-to-right',
      impulse: 0.85,
      cohesion: 0.5,
      gravityY: 0.36,
      gravityX: 0.42,
      restitution: 0.22,
      friction: 0.52,
      frictionAir: 0.048,
      angularJitter: 0.58,
    },
  },
];

export interface TextPreset {
  id: string;
  label: LocalizedText;
  text: LocalizedText;
  fontSize?: number;
  granularity?: SimParams['granularity'];
  fontStyle?: SimParams['fontStyle'];
}

export const TEXT_PRESETS: TextPreset[] = [
  {
    id: 'wall-poem',
    label: { en: 'Masonry Poem', zh: '砌墙短诗' },
    text: { en: DEFAULT_TEXT_EN, zh: DEFAULT_TEXT_ZH },
    fontSize: 52,
    granularity: 'char',
    fontStyle: 'serif',
  },
  {
    id: 'dense-brick',
    label: { en: 'Dense Wall', zh: '密集字墙' },
    text: {
      en: `Every line of type is a load-bearing wall.
Tracking is mortar and leading is a beam.
At first they stand in quiet symmetry,
as if order could outlast gravity forever,
until the first second quietly expires
and the base begins to give way.`,
      zh: `每一行文字都是一面承重墙
字距是灰缝，行距是横梁
起初它们排列得如此严整
仿佛秩序可以永远抵抗重力
直到第一秒钟悄悄走完
松动从最底层的角落开始蔓延`,
    },
    fontSize: 36,
    granularity: 'char',
    fontStyle: 'serif',
  },
  {
    id: 'stress-200',
    label: { en: '200-Glyph Stress', zh: '200字性能压测' },
    text: {
      en: `All that is solid melts into air, yet before the fall words stood still.
Tracking is mortar, leading is beam; order and gravity quietly collide.
Ink dissolves into dust and soaks heavy into damp paper sheets.
Glyphs fracture into raw strokes and drift softly into hazy mist.
Rain washes type pale while pressure flattens every tumbling edge.
Two hundred rigid bodies colliding smoothly at sixty frames a second.`,
      zh: `一切坚固的东西终将烟消云散但在坠落之前立于纸上
字距是灰缝行距是横梁秩序与重力在白纸上悄然博弈
墨色慢慢溶解化作细尘宣纸吸墨越来越黑越来越沉重
拆开偏旁与笔画方块字碎成部件在纸底重新碰撞堆叠
雾化失焦里唯有目光落处清晰重影颤抖着连地面摇晃
细雨冲淡了字迹重压把笔画压扁秋风吹枯了旧褐边角
两百余块真实刚体同时碰撞形变依然丝滑稳帧如初见`,
    },
    fontSize: 26,
    granularity: 'char',
    fontStyle: 'serif',
  },
  {
    id: 'bilingual',
    label: { en: 'Bilingual Poster', zh: '中英海报' },
    text: {
      en: `Gravity always wins
重力从不缺席
Even for quiet words
哪怕只是一行安静的字`,
      zh: `Gravity always wins
重力从不缺席
Even for quiet words
哪怕只是一行安静的字`,
    },
    fontSize: 48,
    granularity: 'word',
    fontStyle: 'sans',
  },
  {
    id: 'giant-word',
    label: { en: 'Giant Type', zh: '巨字崩塌' },
    text: {
      en: `Collapse
Gravity`,
      zh: `高墙倾覆
Collapse`,
    },
    fontSize: 84,
    granularity: 'char',
    fontStyle: 'sans',
  },
];

export interface PhysicsProfile {
  id: string;
  label: LocalizedText;
  patch: Partial<SimParams>;
}

export const PHYSICS_PROFILES: PhysicsProfile[] = [
  {
    id: 'masonry',
    label: { en: 'Real Masonry', zh: '真实砖石' },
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
    label: { en: 'Slow Motion', zh: '慢镜观察' },
    patch: {
      timeScale: 0.3,
      spread: 1.2,
      restitution: 0.35,
      angularJitter: 0.5,
    },
  },
  {
    id: 'rubber',
    label: { en: 'Bouncy Rubber', zh: '高弹橡胶' },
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
    label: { en: 'Bottomless Void', zh: '坠入无底洞' },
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
