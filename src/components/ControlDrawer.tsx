import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  PanelRightClose,
  RotateCcw,
  SkipForward,
  Sparkles,
  Zap,
} from 'lucide-react';
import { ORIGIN_LABELS, UI_COPY, getCohesionLabel, type Locale } from '../i18n';
import {
  DEFAULT_PARAMS,
  EFFECT_LIST,
  PHYSICS_PROFILES,
  TEXT_PRESETS,
} from '../presets';
import type {
  CollapseOrigin,
  FontStyle,
  Granularity,
  PhysicsEffectId,
  PointerMode,
  SimParams,
  SimStats,
} from '../types';
import { RangeSlider } from './RangeSlider';

interface ControlDrawerProps {
  open: boolean;
  hidden?: boolean;
  locale: Locale;
  params: SimParams;
  stats: SimStats;
  onSelectEffect: (id: PhysicsEffectId) => void;
  onChange: (patch: Partial<SimParams>, forceRebuild?: boolean) => void;
  onReplay: () => void;
  onNudge: () => void;
  onStepFrame: () => void;
  onResetAll: () => void;
  onToggleOpen: () => void;
}

type TabId = 'effects' | 'physics' | 'text' | 'stage';

const ORIGIN_KEYS: CollapseOrigin[] = [
  'bottom-up',
  'center-out',
  'left-to-right',
  'top-down',
  'random',
];

export const ControlDrawer: React.FC<ControlDrawerProps> = React.memo(({
  open,
  hidden = false,
  locale,
  params,
  stats,
  onSelectEffect,
  onChange,
  onReplay,
  onNudge,
  onStepFrame,
  onResetAll,
  onToggleOpen,
}) => {
  const [tab, setTab] = useState<TabId>('effects');
  const [copied, setCopied] = useState(false);

  const copy = UI_COPY[locale];

  const currentIdx = useMemo(
    () => Math.max(0, EFFECT_LIST.findIndex((e) => e.id === params.effect)),
    [params.effect],
  );
  const currentEffect = EFFECT_LIST[currentIdx] ?? EFFECT_LIST[0];

  const physicsEffects = useMemo(
    () => EFFECT_LIST.filter((e) => e.category === 'physics'),
    [],
  );
  const poetryEffects = useMemo(
    () => EFFECT_LIST.filter((e) => e.category === 'design-poetry'),
    [],
  );

  const handleCycleEffect = (delta: -1 | 1) => {
    const nextIdx = (currentIdx + delta + EFFECT_LIST.length) % EFFECT_LIST.length;
    onSelectEffect(EFFECT_LIST[nextIdx].id);
  };

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(params, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const sampleTextForLocale = currentEffect.sampleText?.[locale];

  return (
    <aside
      className={`drawer ${open ? 'open' : ''} ${hidden ? 'is-pure-hidden' : ''}`}
      aria-label={copy.drawerAria}
    >
      {/* Tactile right-edge expand/collapse handle */}
      <button
        type="button"
        className="drawer-edge-handle"
        onClick={onToggleOpen}
        title={open ? copy.btnCollapsePanel : copy.btnTuneTitle}
        aria-label={open ? copy.btnCollapsePanel : copy.btnTuneTitle}
        aria-expanded={open}
      >
        {open ? (
          <ChevronRight size={15} />
        ) : (
          <>
            <ChevronLeft size={15} />
            <span className="edge-label">{copy.btnExpandPanel}</span>
          </>
        )}
      </button>

      <div className="drawer-inner">
        <div className="drawer-header">
        <div className="drawer-title-group">
          <h2 className="drawer-title">{copy.drawerTitle}</h2>
          <div className="effect-stepper">
            <button
              type="button"
              className="stepper-btn"
              onClick={() => handleCycleEffect(-1)}
              title={copy.btnPrevEffect}
              aria-label={copy.btnPrevEffect}
            >
              <ChevronLeft size={14} />
            </button>
            <span className="mono-num stepper-count">
              {currentIdx + 1}/{EFFECT_LIST.length}
            </span>
            <button
              type="button"
              className="stepper-btn"
              onClick={() => handleCycleEffect(1)}
              title={copy.btnNextEffect}
              aria-label={copy.btnNextEffect}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
        <button
          type="button"
          className="drawer-close"
          onClick={onToggleOpen}
          title={copy.btnCollapsePanel}
          aria-label={copy.drawerClose}
        >
          <PanelRightClose size={16} />
        </button>
      </div>

      <div className="drawer-tabs four-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'effects'}
          className={`drawer-tab ${tab === 'effects' ? 'active' : ''}`}
          onClick={() => setTab('effects')}
        >
          {copy.tabEffects}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'physics'}
          className={`drawer-tab ${tab === 'physics' ? 'active' : ''}`}
          onClick={() => setTab('physics')}
        >
          {copy.tabPhysics}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          className={`drawer-tab ${tab === 'text' ? 'active' : ''}`}
          onClick={() => setTab('text')}
        >
          {copy.tabText}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stage'}
          className={`drawer-tab ${tab === 'stage' ? 'active' : ''}`}
          onClick={() => setTab('stage')}
        >
          {copy.tabStage}
        </button>
      </div>

      <div className="drawer-body">
        {tab === 'effects' && (
          <>
            <div className="effect-summary">
              {currentEffect.poemRef && (
                <div className="poem-ref-tag">{currentEffect.poemRef[locale]}</div>
              )}
              <p>
                <strong>{currentEffect.name[locale]}: </strong>
                {currentEffect.description[locale]}
              </p>
              <div className="summary-actions">
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={() => onChange(currentEffect.recommended, true)}
                >
                  {copy.applyRecommended}
                </button>
                {sampleTextForLocale && params.text !== sampleTextForLocale && (
                  <button
                    type="button"
                    className="inline-link-btn"
                    onClick={() =>
                      onChange(
                        {
                          text: sampleTextForLocale,
                          fontSize: locale === 'en' ? 46 : 52,
                          granularity: 'char',
                        },
                        true,
                      )
                    }
                  >
                    {copy.useSamplePoem}
                  </button>
                )}
              </div>
            </div>

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.groupPhysicsTitle}</h3>
                <span className="mono-num section-count">{physicsEffects.length}</span>
              </div>
              <div className="effect-grid">
                {physicsEffects.map((item) => {
                  const active = params.effect === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`effect-card ${active ? 'active' : ''}`}
                      onClick={() => onSelectEffect(item.id)}
                      title={item.description[locale]}
                    >
                      <span className="effect-card-name">{item.name[locale]}</span>
                      <span className="effect-card-tag">{item.tag[locale]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.groupPoetryTitle}</h3>
                <span className="mono-num section-count">{poetryEffects.length}</span>
              </div>
              <div className="effect-grid">
                {poetryEffects.map((item) => {
                  const active = params.effect === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`effect-card ${active ? 'active' : ''}`}
                      onClick={() => onSelectEffect(item.id)}
                      title={
                        item.poemRef
                          ? `${item.poemRef[locale]}: ${item.description[locale]}`
                          : item.description[locale]
                      }
                    >
                      <span className="effect-card-name">{item.name[locale]}</span>
                      <span className="effect-card-tag">{item.tag[locale]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.sectionProfiles}</h3>
              </div>
              <div className="chip-row">
                {PHYSICS_PROFILES.map((profile) => (
                  <button
                    key={profile.id}
                    type="button"
                    className="mini-chip"
                    onClick={() => onChange(profile.patch, false)}
                  >
                    {profile.label[locale]}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'physics' && (
          <>
            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.sectionChoreography}</h3>
              </div>

              <RangeSlider
                label={copy.sliderDelay}
                value={params.delay}
                min={0}
                max={4}
                step={0.1}
                unit="s"
                onChange={(delay) => onChange({ delay })}
              />
              <RangeSlider
                label={copy.sliderSpread}
                value={params.spread}
                min={0}
                max={4}
                step={0.05}
                unit="s"
                onChange={(spread) => onChange({ spread })}
              />

              <div className="slider-field">
                <div className="slider-top">
                  <span className="slider-label">{copy.labelOrigin}</span>
                </div>
                <div className="chip-row">
                  {ORIGIN_KEYS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`mini-chip ${params.collapseOrigin === id ? 'active' : ''}`}
                      onClick={() => onChange({ collapseOrigin: id })}
                    >
                      {ORIGIN_LABELS[id][locale]}
                    </button>
                  ))}
                </div>
              </div>

              <RangeSlider
                label={copy.sliderImpulse}
                value={params.impulse}
                min={0}
                max={2.5}
                step={0.05}
                onChange={(impulse) => onChange({ impulse })}
              />
              <RangeSlider
                label={getCohesionLabel(params.effect, locale)}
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
                <h3 className="section-title">{copy.sectionWorld}</h3>
              </div>

              <RangeSlider
                label={copy.sliderGravityY}
                value={params.gravityY}
                min={-1.5}
                max={3.5}
                step={0.05}
                unit="G"
                onChange={(gravityY) => onChange({ gravityY })}
              />
              <RangeSlider
                label={copy.sliderGravityX}
                value={params.gravityX}
                min={-1.5}
                max={1.5}
                step={0.05}
                unit="G"
                onChange={(gravityX) => onChange({ gravityX })}
              />
              <RangeSlider
                label={copy.sliderRestitution}
                value={params.restitution}
                min={0}
                max={0.98}
                step={0.02}
                onChange={(restitution) => onChange({ restitution })}
              />
              <RangeSlider
                label={copy.sliderFriction}
                value={params.friction}
                min={0}
                max={1}
                step={0.02}
                onChange={(friction) => onChange({ friction })}
              />
              <RangeSlider
                label={copy.sliderAir}
                value={params.frictionAir}
                min={0}
                max={0.1}
                step={0.002}
                precision={3}
                onChange={(frictionAir) => onChange({ frictionAir })}
              />
              <RangeSlider
                label={copy.sliderAngular}
                value={params.angularJitter}
                min={0}
                max={1}
                step={0.02}
                onChange={(angularJitter) => onChange({ angularJitter })}
              />
              <RangeSlider
                label={copy.sliderTimeScale}
                value={params.timeScale}
                min={0.1}
                max={2.0}
                step={0.05}
                unit="x"
                onChange={(timeScale) => onChange({ timeScale })}
              />
              <RangeSlider
                label={copy.sliderCollider}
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
                <h3 className="section-title">{copy.sectionTextContent}</h3>
                <span className="mono-num" style={{ color: 'var(--ink-muted)' }}>
                  {copy.charUnit(Array.from(params.text.replace(/\s+/g, '')).length)}
                </span>
              </div>
              <textarea
                className="text-editor"
                value={params.text}
                onChange={(e) => onChange({ text: e.target.value })}
                placeholder={copy.textPlaceholder}
              />
              <div className="chip-row">
                {TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`mini-chip ${params.text === preset.text[locale] ? 'active' : ''}`}
                    onClick={() =>
                      onChange({
                        text: preset.text[locale],
                        fontSize: preset.fontSize ?? params.fontSize,
                        granularity: preset.granularity ?? params.granularity,
                        fontStyle: preset.fontStyle ?? params.fontStyle,
                      })
                    }
                  >
                    {preset.label[locale]}
                  </button>
                ))}
              </div>
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.sectionGranularity}</h3>
              </div>
              <div className="segmented">
                {(
                  [
                    { id: 'char', label: copy.granChar },
                    { id: 'word', label: copy.granWord },
                    { id: 'line', label: copy.granLine },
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
                <h3 className="section-title">{copy.sectionFontAlign}</h3>
              </div>
              <div className="segmented">
                {(
                  [
                    { id: 'serif', label: copy.fontSerif },
                    { id: 'sans', label: copy.fontSans },
                    { id: 'mono', label: copy.fontMono },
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
                  {copy.alignCenter}
                </button>
                <button
                  type="button"
                  className={`seg-btn ${params.textAlign === 'left' ? 'active' : ''}`}
                  onClick={() => onChange({ textAlign: 'left' })}
                >
                  {copy.alignLeft}
                </button>
              </div>
            </div>

            <div className="drawer-section">
              <RangeSlider
                label={copy.sliderFontSize}
                value={params.fontSize}
                min={20}
                max={112}
                step={2}
                unit="px"
                onChange={(fontSize) => onChange({ fontSize })}
              />
              <RangeSlider
                label={copy.sliderFontWeight}
                value={params.fontWeight}
                min={400}
                max={900}
                step={100}
                onChange={(fontWeight) => onChange({ fontWeight })}
              />
              <RangeSlider
                label={copy.sliderLineHeight}
                value={params.lineHeight}
                min={1.05}
                max={1.8}
                step={0.02}
                onChange={(lineHeight) => onChange({ lineHeight })}
              />
              <RangeSlider
                label={copy.sliderLetterSpacing}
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
            <div className="perf-board">
              <div className="perf-row">
                <span>{copy.perfRow1}</span>
                <span className="mono-num">
                  {stats.fps}fps · {stats.physicsMs.toFixed(2)}ms · {stats.renderMs.toFixed(2)}ms
                </span>
              </div>
              <div className="perf-row">
                <span>{copy.perfRow2}</span>
                <span className="mono-num">
                  {copy.perfSleepLabel(stats.sleepingCount, stats.totalCount, stats.atlasSprites)}
                </span>
              </div>
            </div>

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.sectionPointer}</h3>
              </div>
              <div className="segmented">
                {(
                  [
                    { id: 'drag', label: copy.ptrDrag },
                    { id: 'blast', label: copy.ptrBlast },
                    { id: 'repel', label: copy.ptrRepel },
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
                <h3 className="section-title">{copy.sectionBoundsDebug}</h3>
              </div>

              <ToggleRow
                label={copy.toggleFloor}
                desc={copy.toggleFloorDesc}
                checked={params.hasFloor}
                onToggle={(hasFloor) => onChange({ hasFloor })}
              />
              <ToggleRow
                label={copy.toggleWalls}
                desc={copy.toggleWallsDesc}
                checked={params.hasSideWalls}
                onToggle={(hasSideWalls) => onChange({ hasSideWalls })}
              />
              <ToggleRow
                label={copy.toggleWireframe}
                desc={copy.toggleWireframeDesc}
                checked={params.showDebug}
                onToggle={(showDebug) => onChange({ showDebug })}
              />
              <ToggleRow
                label={copy.toggleDust}
                desc={copy.toggleDustDesc}
                checked={params.showDust}
                onToggle={(showDust) => onChange({ showDust })}
              />
              <ToggleRow
                label={copy.toggleAutoReplay}
                desc={copy.toggleAutoReplayDesc}
                checked={params.autoReplay}
                onToggle={(autoReplay) => onChange({ autoReplay })}
              />
            </div>

            <div className="section-divider" />

            <div className="drawer-section">
              <div className="section-header">
                <h3 className="section-title">{copy.sectionTools}</h3>
              </div>
              <div className="util-grid">
                <button type="button" className="util-btn" onClick={onStepFrame}>
                  <SkipForward size={14} />
                  {copy.btnStepFrame}
                </button>
                <button type="button" className="util-btn" onClick={onNudge}>
                  <Zap size={14} />
                  {copy.btnShakeRubble}
                </button>
                <button type="button" className="util-btn" onClick={handleCopyConfig}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? copy.btnCopiedJson : copy.btnCopyJson}
                </button>
                <button
                  type="button"
                  className="util-btn"
                  onClick={() => onChange({ ...DEFAULT_PARAMS, text: params.text }, true)}
                >
                  <Sparkles size={14} />
                  {copy.btnResetPhysics}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="drawer-footer">
        <button type="button" className="primary-btn" onClick={onReplay}>
          <RotateCcw size={14} />
          {copy.btnReplayNow}
        </button>
        <button type="button" className="secondary-btn" onClick={onNudge} title={copy.btnShakeRubble}>
          <Zap size={14} />
          {copy.btnShakeShort}
        </button>
        <button type="button" className="secondary-btn" onClick={onResetAll} title={copy.btnResetShort}>
          {copy.btnResetShort}
        </button>
      </div>
      </div>
    </aside>
  );
});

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
