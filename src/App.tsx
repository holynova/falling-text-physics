import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Github,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import { ControlDrawer } from './components/ControlDrawer';
import { REPO_URL, ShareCardModal } from './components/ShareCardModal';
import { TextPhysicsWorld } from './physics/TextPhysicsWorld';
import { DEFAULT_PARAMS, EFFECT_LIST } from './presets';
import type { PhysicsEffectId, SimParams, SimStats } from './types';

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<TextPhysicsWorld | null>(null);

  const [params, setParams] = useState<SimParams>(DEFAULT_PARAMS);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pureMode, setPureMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stats, setStats] = useState<SimStats>({
    phase: 'waiting',
    elapsed: 0,
    releasedCount: 0,
    totalCount: 0,
    activeConstraints: 0,
    fps: 60,
  });

  // Mount Matter.js physics engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const world = new TextPhysicsWorld(canvas, DEFAULT_PARAMS, (nextStats) => {
      setStats(nextStats);
    });
    worldRef.current = world;

    const handleResize = () => world.resize();
    window.addEventListener('resize', handleResize);

    // Re-layout cleanly if web fonts finish loading before the initial 1s drop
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
    setParams(DEFAULT_PARAMS);
    setPaused(false);
    worldRef.current?.updateParams(DEFAULT_PARAMS, true);
  }, []);

  // Keyboard shortcuts (ignored while typing inside textarea/input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleReplay();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setPureMode(false);
        setDrawerOpen((o) => !o);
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
  }, [handleReplay, handleTogglePause]);

  const currentEffect =
    EFFECT_LIST.find((e) => e.id === params.effect) ?? EFFECT_LIST[0];

  const statusLabel =
    stats.phase === 'waiting'
      ? `静止 ${stats.elapsed.toFixed(1)}s / ${params.delay.toFixed(1)}s`
      : stats.phase === 'settled'
        ? `已落定 · ${stats.totalCount} 块刚体`
        : `坠落中 ${stats.releasedCount}/${stats.totalCount}`;

  return (
    <main className="app-shell">
      <canvas
        ref={canvasRef}
        className="physics-canvas"
        data-pointer={params.pointerMode}
        aria-label="真实物理文字舞台"
      />

      {/* Top unobtrusive toolbar — keeps bottom rubble pile 100% unobstructed */}
      <header
        className={`top-bar ${pureMode ? 'is-hidden' : ''} ${drawerOpen ? 'drawer-open' : ''}`}
      >
        <div className="top-group">
          <div className="status-chip" title="落字 · 实时物理模拟状态">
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
            <span className="brand-name">落字</span>
            <span className="mono-num version-tag">v{__APP_VERSION__}</span>
            <span className="chip-sep" aria-hidden="true" />
            <span className={`status-dot ${stats.phase}`} />
            <span className="mono-num">{statusLabel}</span>
            {params.showDebug && (
              <span className="mono-num" style={{ color: 'var(--ink-muted)' }}>
                · {stats.fps}fps
              </span>
            )}
          </div>
        </div>

        <nav className="mode-strip" aria-label="物理效果切换">
          {EFFECT_LIST.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`mode-pill ${params.effect === item.id ? 'active' : ''}`}
              onClick={() => handleSelectEffect(item.id)}
              title={item.description}
            >
              {item.shortName}
            </button>
          ))}
        </nav>

        <div className="top-group">
          <button
            type="button"
            className="bar-btn icon-only"
            onClick={handleReplay}
            title="重播 (Space)"
            aria-label="重播"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="bar-btn icon-only"
            onClick={handleTogglePause}
            title={paused ? '继续 (K)' : '暂停 (K)'}
            aria-label={paused ? '继续' : '暂停'}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <button
            type="button"
            className="bar-btn icon-only"
            onClick={() => setShareOpen(true)}
            title="生成分享卡片与二维码"
            aria-label="生成分享卡片"
          >
            <Share2 size={14} />
          </button>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="bar-btn icon-only"
            title="查看 GitHub 源码仓库"
            aria-label="GitHub 源码仓库"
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
            title="纯净白纸视图 (H)"
            aria-label="纯净白纸视图"
          >
            <EyeOff size={14} />
          </button>
          <button
            type="button"
            className={`bar-btn ${drawerOpen ? '' : 'accent'}`}
            onClick={() => setDrawerOpen((o) => !o)}
            title="打开/收起调参与改字面板 (P)"
          >
            <SlidersHorizontal size={14} />
            <span>调参 / 改字</span>
          </button>
        </div>
      </header>

      {/* Pure blank-page exit button (barely visible until hovered) */}
      {pureMode && (
        <button
          type="button"
          className="pure-reveal-btn"
          onClick={() => setPureMode(false)}
          title="退出纯净模式 (H)"
        >
          <Eye size={13} />
          显示工具栏
        </button>
      )}

      {/* Subtle interaction hint */}
      <div className={`stage-hint ${pureMode ? 'is-hidden' : ''}`}>
        {currentEffect.hint} · Space 重播 · P 调参 · H 纯净模式
      </div>

      {/* Collapsible live physics & custom text inspector */}
      <ControlDrawer
        open={drawerOpen && !pureMode}
        params={params}
        onChange={updateParams}
        onReplay={handleReplay}
        onNudge={handleNudge}
        onStepFrame={handleStepFrame}
        onResetAll={handleResetAll}
        onClose={() => setDrawerOpen(false)}
      />

      {/* Offline PNG & QR Share Card Modal */}
      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        sourceCanvas={canvasRef.current}
        effectName={currentEffect.name}
        params={params}
      />
    </main>
  );
};
