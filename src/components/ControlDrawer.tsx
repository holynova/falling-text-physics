import React, { useState } from 'react';
import {
  Check,
  Copy,
  RotateCcw,
  SkipForward,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_PARAMS,
  EFFECT_LIST,
  PHYSICS_PROFILES,
  TEXT_PRESETS,
} from '../presets';
import type { CollapseOrigin, FontStyle, Granularity, PointerMode, SimParams } from '../types';
import { RangeSlider } from './RangeSlider';

interface ControlDrawerProps {
  open: boolean;
  params: SimParams;
  onChange: (patch: Partial<SimParams>, forceRebuild?: boolean) => void;
  onReplay: () => void;
  onNudge: () => void;
  onStepFrame: () => void;
  onResetAll: () => void;
  onClose: () => void;
}

type TabId = 'physics' | 'text' | 'stage';

const ORIGIN_OPTIONS: { id: CollapseOrigin; label: string }[] = [
  { id: 'bottom-up', label: '底部先塌' },
  { id: 'center-out', label: '中心裂开' },
  { id: 'left-to-right', label: '自左向右' },
  { id: 'top-down', label: '自上而下' },
  { id: 'random', label: '随机酥化' },
];

export const ControlDrawer: React.FC<ControlDrawerProps> = ({
  open,
  params,
  onChange,
  onReplay,
  onNudge,
  onStepFrame,
  onResetAll,
  onClose,
}) => {
  const [tab, setTab] = useState<TabId>('physics');
  const [copied, setCopied] = useState(false);

  const currentEffect =
    EFFECT_LIST.find((e) => e.id === params.effect) ?? EFFECT_LIST[0];

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(params, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <aside className={`drawer ${open ? 'open' : ''}`} aria-label="物理参数与文字设置">
      <div className="drawer-header">
        <h2 className="drawer-title">物理参数与文字定制</h2>
        <button
          type="button"
          className="drawer-close"
          onClick={onClose}
          title="收起面板 (P)"
          aria-label="收起面板"
        >
          <X size={16} />
        </button>
      </div>

      <div className="drawer-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'physics'}
          className={`drawer-tab ${tab === 'physics' ? 'active' : ''}`}
          onClick={() => setTab('physics')}
        >
          效果与物理
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          className={`drawer-tab ${tab === 'text' ? 'active' : ''}`}
          onClick={() => setTab('text')}
        >
          定制文字
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stage'}
          className={`drawer-tab ${tab === 'stage' ? 'active' : ''}`}
          onClick={() => setTab('stage')}
        >
          交互与调试
        </button>
      </div>

      <div className="drawer-body">
        {tab === 'physics' && (
          <>
            <div className="effect-summary">
              <p>
                <strong>{currentEffect.name}：</strong>
                {currentEffect.description}
              </p>
              <button
                type="button"
                className="inline-link-btn"
                onClick={() => onChange(currentEffect.recommended, true)}
              >
                应用「{currentEffect.name}」推荐参数
              </button>
            </div>

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">快捷物理质感</h3>
              </div>
              <div className="chip-row">
                {PHYSICS_PROFILES.map((profile) => (
                  <button
                    key={profile.id}
                    type="button"
                    className="mini-chip"
                    onClick={() => onChange(profile.patch, false)}
                  >
                    {profile.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">触发与塌陷节奏</h3>
              </div>

              <RangeSlider
                label="触发延迟"
                value={params.delay}
                min={0}
                max={4}
                step={0.1}
                unit="s"
                onChange={(delay) => onChange({ delay })}
              />
              <RangeSlider
                label="蔓延时长"
                value={params.spread}
                min={0}
                max={4}
                step={0.05}
                unit="s"
                onChange={(spread) => onChange({ spread })}
              />

              <div className="slider-field">
                <div className="slider-top">
                  <span className="slider-label">塌陷方向 / 起源</span>
                </div>
                <div className="chip-row">
                  {ORIGIN_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`mini-chip ${params.collapseOrigin === opt.id ? 'active' : ''}`}
                      onClick={() => onChange({ collapseOrigin: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <RangeSlider
                label="触发冲击 / 剪切强度"
                value={params.impulse}
                min={0}
                max={2.5}
                step={0.05}
                onChange={(impulse) => onChange({ impulse })}
              />
              <RangeSlider
                label={
                  params.effect === 'hanging-snap'
                    ? '绳索刚度与悬滞'
                    : params.effect === 'gravity-vortex'
                      ? '漩涡引力与持续'
                      : '砖缝粘连度'
                }
                value={params.cohesion}
                min={0}
                max={1}
                step={0.05}
                onChange={(cohesion) => onChange({ cohesion })}
              />
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">刚体世界参数（实时生效）</h3>
              </div>

              <RangeSlider
                label="垂直重力"
                value={params.gravityY}
                min={-1.5}
                max={3.5}
                step={0.05}
                unit="G"
                onChange={(gravityY) => onChange({ gravityY })}
              />
              <RangeSlider
                label="水平风力 / 倾斜"
                value={params.gravityX}
                min={-1.5}
                max={1.5}
                step={0.05}
                unit="G"
                onChange={(gravityX) => onChange({ gravityX })}
              />
              <RangeSlider
                label="弹性系数（反弹）"
                value={params.restitution}
                min={0}
                max={0.98}
                step={0.02}
                onChange={(restitution) => onChange({ restitution })}
              />
              <RangeSlider
                label="表面摩擦力"
                value={params.friction}
                min={0}
                max={1}
                step={0.02}
                onChange={(friction) => onChange({ friction })}
              />
              <RangeSlider
                label="空气阻力"
                value={params.frictionAir}
                min={0}
                max={0.1}
                step={0.002}
                precision={3}
                onChange={(frictionAir) => onChange({ frictionAir })}
              />
              <RangeSlider
                label="旋转扰动"
                value={params.angularJitter}
                min={0}
                max={1}
                step={0.02}
                onChange={(angularJitter) => onChange({ angularJitter })}
              />
              <RangeSlider
                label="物理时间流速"
                value={params.timeScale}
                min={0.1}
                max={2.0}
                step={0.05}
                unit="x"
                onChange={(timeScale) => onChange({ timeScale })}
              />
              <RangeSlider
                label="碰撞体紧贴度"
                value={params.colliderScale}
                min={0.7}
                max={1.05}
                step={0.02}
                onChange={(colliderScale) => onChange({ colliderScale })}
              />
            </div>
          </>
        )}

        {tab === 'text' && (
          <>
            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">页面文字内容</h3>
                <span className="mono-num" style={{ color: 'var(--ink-muted)' }}>
                  {Array.from(params.text.replace(/\s+/g, '')).length} 字
                </span>
              </div>
              <textarea
                className="text-editor"
                value={params.text}
                onChange={(e) => onChange({ text: e.target.value })}
                placeholder="在这里输入或粘贴任意中英文段落，支持换行..."
              />
              <div className="chip-row">
                {TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`mini-chip ${params.text === preset.text ? 'active' : ''}`}
                    onClick={() =>
                      onChange({
                        text: preset.text,
                        fontSize: preset.fontSize ?? params.fontSize,
                        granularity: preset.granularity ?? params.granularity,
                        fontStyle: preset.fontStyle ?? params.fontStyle,
                      })
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">刚体拆分粒度</h3>
              </div>
              <div className="segmented">
                {(
                  [
                    { id: 'char', label: '按单字' },
                    { id: 'word', label: '按词组' },
                    { id: 'line', label: '按整行' },
                  ] as { id: Granularity; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${params.granularity === item.id ? 'active' : ''}`}
                    onClick={() => onChange({ granularity: item.id })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">字体与对齐</h3>
              </div>
              <div className="segmented">
                {(
                  [
                    { id: 'serif', label: '宋体衬线' },
                    { id: 'sans', label: '现代黑体' },
                    { id: 'mono', label: '等宽机械' },
                  ] as { id: FontStyle; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${params.fontStyle === item.id ? 'active' : ''}`}
                    onClick={() => onChange({ fontStyle: item.id })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="segmented">
                <button
                  type="button"
                  className={`seg-btn ${params.textAlign === 'center' ? 'active' : ''}`}
                  onClick={() => onChange({ textAlign: 'center' })}
                >
                  居中排布
                </button>
                <button
                  type="button"
                  className={`seg-btn ${params.textAlign === 'left' ? 'active' : ''}`}
                  onClick={() => onChange({ textAlign: 'left' })}
                >
                  左对齐排布
                </button>
              </div>
            </div>

            <div className="drawer-section">
              <RangeSlider
                label="字号"
                value={params.fontSize}
                min={24}
                max={112}
                step={2}
                unit="px"
                onChange={(fontSize) => onChange({ fontSize })}
              />
              <RangeSlider
                label="字重"
                value={params.fontWeight}
                min={400}
                max={900}
                step={100}
                onChange={(fontWeight) => onChange({ fontWeight })}
              />
              <RangeSlider
                label="行距"
                value={params.lineHeight}
                min={1.05}
                max={1.8}
                step={0.02}
                onChange={(lineHeight) => onChange({ lineHeight })}
              />
              <RangeSlider
                label="字距"
                value={params.letterSpacing}
                min={-0.04}
                max={0.22}
                step={0.01}
                unit="em"
                onChange={(letterSpacing) => onChange({ letterSpacing })}
              />
            </div>
          </>
        )}

        {tab === 'stage' && (
          <>
            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">鼠标交互方式</h3>
              </div>
              <div className="segmented">
                {(
                  [
                    { id: 'drag', label: '拖拽抛掷' },
                    { id: 'blast', label: '点击爆裂' },
                    { id: 'repel', label: '排斥力场' },
                  ] as { id: PointerMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${params.pointerMode === item.id ? 'active' : ''}`}
                    onClick={() => onChange({ pointerMode: item.id })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">边界与调试显示</h3>
              </div>

              <ToggleRow
                label="底部承重地面"
                desc="关闭后文字会彻底掉出页面底部"
                checked={params.hasFloor}
                onToggle={(hasFloor) => onChange({ hasFloor })}
              />
              <ToggleRow
                label="左右与顶部边界墙"
                desc="限制文字在视口内碰撞反弹"
                checked={params.hasSideWalls}
                onToggle={(hasSideWalls) => onChange({ hasSideWalls })}
              />
              <ToggleRow
                label="显示物理线框与速度矢量"
                desc="查看真实刚体碰撞盒、约束连线与动量方向"
                checked={params.showDebug}
                onToggle={(showDebug) => onChange({ showDebug })}
              />
              <ToggleRow
                label="微尘与碎屑"
                desc="砖缝崩断与撞击地面时溅出细微纸灰"
                checked={params.showDust}
                onToggle={(showDust) => onChange({ showDust })}
              />
              <ToggleRow
                label="落定后自动重播"
                desc="全部静止约 2 秒后重新立墙并循环"
                checked={params.autoReplay}
                onToggle={(autoReplay) => onChange({ autoReplay })}
              />
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">调试工具</h3>
              </div>
              <div className="util-grid">
                <button type="button" className="util-btn" onClick={onStepFrame}>
                  <SkipForward size={14} />
                  单步推进 1 帧
                </button>
                <button type="button" className="util-btn" onClick={onNudge}>
                  <Zap size={14} />
                  给废墟来一震
                </button>
                <button type="button" className="util-btn" onClick={handleCopyConfig}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? '已复制 JSON' : '复制参数 JSON'}
                </button>
                <button
                  type="button"
                  className="util-btn"
                  onClick={() => onChange({ ...DEFAULT_PARAMS, text: params.text }, true)}
                >
                  <Sparkles size={14} />
                  恢复物理默认
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="drawer-footer">
        <button type="button" className="primary-btn" onClick={onReplay}>
          <RotateCcw size={14} />
          立即重播
        </button>
        <button type="button" className="secondary-btn" onClick={onNudge} title="震动文字堆">
          <Zap size={14} />
          震一下
        </button>
        <button type="button" className="secondary-btn" onClick={onResetAll} title="恢复全部默认">
          重置
        </button>
      </div>
    </aside>
  );
};

interface ToggleRowProps {
  label: string;
  desc: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, desc, checked, onToggle }) => (
  <div className="toggle-row">
    <div className="toggle-meta">
      <span className="toggle-label">{label}</span>
      <span className="toggle-desc">{desc}</span>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={() => onToggle(!checked)}
    >
      <span className="switch-knob" />
    </button>
  </div>
);
