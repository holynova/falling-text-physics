import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Github,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { ControlDrawer } from './components/ControlDrawer';
import { UI_COPY, getInitialLocale, type Locale } from './i18n';
import { TextPhysicsWorld } from './physics/TextPhysicsWorld';
import {
  DEFAULT_PARAMS,
  DEFAULT_TEXT_EN,
  DEFAULT_TEXT_ZH,
  EFFECT_LIST,
  TEXT_PRESETS,
} from './presets';
import type { PhysicsEffectId, SimParams, SimStats } from './types';

const REPO_URL = 'https://github.com/holynova/falling-text-physics';

const ShareCardModal = lazy(() =>
  import('./components/ShareCardModal').then((m) => ({ default: m.ShareCardModal })),
);

const INITIAL_STATS: SimStats = {
  phase: 'waiting',
  elapsed: 0,
  releasedCount: 0,
  totalCount: 0,
  sleepingCount: 0,
  activeConstraints: 0,
  fps: 60,
  physicsMs: 0,
  renderMs: 0,
  atlasSprites: 0,
};

function makeInitialParams(locale: Locale): SimParams {
  return {
    ...DEFAULT_PARAMS,
    text: locale === 'en' ? DEFAULT_TEXT_EN : DEFAULT_TEXT_ZH,
    fontSize: locale === 'en' ? 52 : 54,
  };
}

function translateBuiltInText(currentText: string, fromLocale: Locale, toLocale: Locale): string | null {
  if (currentText === (fromLocale === 'en' ? DEFAULT_TEXT_EN : DEFAULT_TEXT_ZH)) {
    return toLocale === 'en' ? DEFAULT_TEXT_EN : DEFAULT_TEXT_ZH;
  }
  for (const preset of TEXT_PRESETS) {
    if (currentText === preset.text[fromLocale]) {
      return preset.text[toLocale];
    }
  }
  for (const effect of EFFECT_LIST) {
    if (effect.sampleText && currentText === effect.sampleText[fromLocale]) {
      return effect.sampleText[toLocale];
    }
  }
  return null;
}

export const App: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<TextPhysicsWorld | null>(null);

  const [locale, setLocale] = useState<Locale>(getInitialLocale);
  const [params, setParams] = useState<SimParams>(() => makeInitialParams(getInitialLocale()));
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 760 : true,
  );
  const [shareOpen, setShareOpen] = useState(false);
  const [pureMode, setPureMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stats, setStats] = useState<SimStats>(INITIAL_STATS);

  const copy = UI_COPY[locale];

  // Sync HTML lang attribute & document title with active locale
  useEffect(() => {
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    document.title = UI_COPY[locale].pageTitle;
  }, [locale]);

  // Mount Matter.js physics engine once + observe stage container size (adapts smoothly when right panel expands/collapses!)
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas) return;

    const initial = makeInitialParams(getInitialLocale());
    const world = new TextPhysicsWorld(canvas, initial, (nextStats) => {
      setStats((prev) => {
        if (
          prev.phase === nextStats.phase &&
          prev.releasedCount === nextStats.releasedCount &&
          prev.totalCount === nextStats.totalCount &&
          prev.sleepingCount === nextStats.sleepingCount &&
          prev.fps === nextStats.fps &&
          Math.abs(prev.elapsed - nextStats.elapsed) < 0.08 &&
          prev.physicsMs === nextStats.physicsMs &&
          prev.renderMs === nextStats.renderMs
        ) {
          return prev;
        }
        return nextStats;
      });
    });
    worldRef.current = world;

    const handleResize = () => world.resize();
    window.addEventListener('resize', handleResize);

    let ro: ResizeObserver | null = null;
    if (stage && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => world.resize());
      ro.observe(stage);
    }

    const mountTs = performance.now();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (worldRef.current === world && performance.now() - mountTs < 850) {
          world.replay();
        }
      });
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
      world.destroy();
      worldRef.current = null;
    };
  }, []);

  const updateParams = useCallback(
    (patch: Partial<SimParams>, forceRebuild = false) => {
      setParams((prev) => {
        const next = { ...prev, ...patch };
        worldRef.current?.updateParams(next, forceRebuild);
        return next;
      });
      if (forceRebuild) {
        setPaused(false);
      }
    },
    [],
  );

  const handleToggleLocale = useCallback(() => {
    setLocale((prevLocale) => {
      const nextLocale: Locale = prevLocale === 'en' ? 'zh' : 'en';
      setParams((prevParams) => {
        const translated = translateBuiltInText(prevParams.text, prevLocale, nextLocale);
        if (!translated) return prevParams;
        const nextFontSize =
          prevParams.text === (prevLocale === 'en' ? DEFAULT_TEXT_EN : DEFAULT_TEXT_ZH)
            ? nextLocale === 'en'
              ? 52
              : 54
            : prevParams.fontSize;
        const nextParams = { ...prevParams, text: translated, fontSize: nextFontSize };
        worldRef.current?.updateParams(nextParams, true);
        return nextParams;
      });
      setPaused(false);
      return nextLocale;
    });
  }, []);

  const handleSelectEffect = useCallback((effectId: PhysicsEffectId) => {
    const meta = EFFECT_LIST.find((e) => e.id === effectId);
    window.umami?.track('effect_switch', { effect: effectId });
    setParams((prev) => {
      const next: SimParams = {
        ...prev,
        ...(meta?.recommended ?? {}),
        effect: effectId,
      };
      worldRef.current?.updateParams(next, true);
      return next;
    });
    setPaused(false);
  }, []);

  const handleReplay = useCallback(() => {
    setPaused(false);
    worldRef.current?.replay();
  }, []);

  const handleTogglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      worldRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const handleStepFrame = useCallback(() => {
    setPaused(true);
    worldRef.current?.stepOnce();
  }, []);

  const handleNudge = useCallback(() => {
    worldRef.current?.nudge();
  }, []);

  const handleResetAll = useCallback(() => {
    const reset = makeInitialParams(locale);
    setParams(reset);
    setPaused(false);
    worldRef.current?.updateParams(reset, true);
  }, [locale]);

  const handleToggleDrawer = useCallback(() => {
    setPureMode(false);
    setDrawerOpen((o) => !o);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleReplay();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handleToggleDrawer();
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setPureMode((prev) => {
          const next = !prev;
          if (next) setDrawerOpen(false);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReplay, handleTogglePause, handleToggleDrawer]);

  const currentEffect = useMemo(
    () => EFFECT_LIST.find((e) => e.id === params.effect) ?? EFFECT_LIST[0],
    [params.effect],
  );

  const isDarkStage = params.effect === 'poetry-power-out' && stats.phase !== 'waiting';
  const panelVisible = drawerOpen && !pureMode;

  const statusLabel =
    stats.phase === 'waiting'
      ? copy.statusWaiting(stats.elapsed.toFixed(1), params.delay.toFixed(1))
      : stats.phase === 'settled'
        ? copy.statusSettled(stats.totalCount)
        : copy.statusActive(stats.releasedCount, stats.totalCount);

  return (
    <main className="app-shell">
      {/* Dynamic blank-page physics stage: cleanly fits beside open right panel on desktop */}
      <div
        ref={stageRef}
        className={`stage-wrap ${panelVisible ? 'panel-docked' : ''}`}
      >
        <canvas
          ref={canvasRef}
          className="physics-canvas"
          data-pointer={params.pointerMode}
          aria-label={copy.canvasAria}
        />

        {/* Whisper-quiet minimal top bar (effect selector now lives inside the right panel!) */}
        <header className={`top-bar ${pureMode ? 'is-hidden' : ''}`}>
          <div className="top-group">
            <div className="status-chip" title={copy.statusTitle}>
              <svg
                className="brand-mark"
                width="16"
                height="16"
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
              >
                <rect x="10" y="10" width="19" height="16" rx="3" fill="currentColor" />
                <rect x="34" y="10" width="20" height="16" rx="3" fill="currentColor" />
                <g transform="translate(22 38) rotate(-14)">
                  <rect x="-10" y="-8" width="20" height="16" rx="3" fill="#C84B31" />
                </g>
                <g transform="translate(46 44) rotate(18)">
                  <rect x="-9" y="-8" width="18" height="16" rx="3" fill="currentColor" />
                </g>
              </svg>
              <span className="brand-name">{copy.brandName}</span>
              <span className="mono-num version-tag">v{__APP_VERSION__}</span>
              <span className="chip-sep" aria-hidden="true" />
              <span className="active-mode-label">{currentEffect.name[locale]}</span>
              <span className="chip-sep" aria-hidden="true" />
              <span className={`status-dot ${stats.phase}`} />
              <span className="mono-num">{statusLabel}</span>
              {params.showDebug && (
                <span className="mono-num" style={{ color: 'var(--ink-muted)' }}>
                  · {stats.fps}fps · {(stats.physicsMs + stats.renderMs).toFixed(1)}ms
                </span>
              )}
            </div>
          </div>

          <div className="top-group">
            <button
              type="button"
              className="bar-btn lang-btn"
              onClick={handleToggleLocale}
              title={copy.langSwitchTitle}
              aria-label={copy.langSwitchTitle}
            >
              {locale === 'en' ? '中文' : 'EN'}
            </button>
            <button
              type="button"
              className="bar-btn icon-only"
              onClick={handleReplay}
              title={copy.btnReplay}
              aria-label={copy.btnReplay}
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className="bar-btn icon-only"
              onClick={handleTogglePause}
              title={paused ? copy.btnResume : copy.btnPause}
              aria-label={paused ? copy.btnResume : copy.btnPause}
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <button
              type="button"
              className="bar-btn icon-only"
              onClick={() => setShareOpen(true)}
              title={copy.btnShare}
              aria-label={copy.btnShare}
            >
              <Share2 size={14} />
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="bar-btn icon-only"
              title={copy.btnRepo}
              aria-label={copy.btnRepo}
            >
              <Github size={14} />
            </a>
            <button
              type="button"
              className="bar-btn icon-only"
              onClick={() => {
                setPureMode(true);
                setDrawerOpen(false);
              }}
              title={copy.btnPure}
              aria-label={copy.btnPure}
            >
              <EyeOff size={14} />
            </button>
            {!panelVisible && (
              <button
                type="button"
                className="bar-btn accent"
                onClick={handleToggleDrawer}
                title={copy.btnTuneTitle}
              >
                <PanelRightOpen size={14} />
                <span>{copy.btnTune}</span>
              </button>
            )}
          </div>
        </header>

        {/* Subtle interaction hint */}
        <div className={`stage-hint ${pureMode ? 'is-hidden' : ''} ${isDarkStage ? 'is-dark' : ''}`}>
          {currentEffect.poemRef ? `${currentEffect.poemRef[locale]} · ` : ''}
          {currentEffect.hint[locale]} · {copy.shortcutsHint}
        </div>
      </div>

      {/* Pure blank-page exit button */}
      {pureMode && (
        <button
          type="button"
          className="pure-reveal-btn"
          onClick={() => setPureMode(false)}
          title={copy.btnExitPureTitle}
        >
          <Eye size={13} />
          {copy.btnShowToolbar}
        </button>
      )}

      {/* Collapsible right-side Effects & Tuning Studio Panel */}
      <ControlDrawer
        open={panelVisible}
        hidden={pureMode}
        locale={locale}
        params={params}
        stats={stats}
        onSelectEffect={handleSelectEffect}
        onChange={updateParams}
        onReplay={handleReplay}
        onNudge={handleNudge}
        onStepFrame={handleStepFrame}
        onResetAll={handleResetAll}
        onToggleOpen={handleToggleDrawer}
      />

      {/* Lazy-loaded Offline PNG & QR Share Card Modal */}
      {shareOpen && (
        <Suspense fallback={null}>
          <ShareCardModal
            open={shareOpen}
            locale={locale}
            onClose={() => setShareOpen(false)}
            sourceCanvas={canvasRef.current}
            effectName={currentEffect.name[locale]}
            params={params}
          />
        </Suspense>
      )}
    </main>
  );
};
