export type PhysicsEffectId =
  // 7 Core Rigid-Body Physics Modes
  | 'wall-collapse'
  | 'domino-chain'
  | 'shockwave-blast'
  | 'earthquake'
  | 'hanging-snap'
  | 'gravity-vortex'
  | 'zero-gravity'
  // 11 Zhu Yingchun 《设计诗》 Optical, Blur, Burning & Morphing Modes
  | 'poetry-mist-blur'
  | 'poetry-depth-breathe'
  | 'poetry-focus-wave'
  | 'poetry-z-tumble'
  | 'poetry-burn'
  | 'poetry-dissolve'
  | 'poetry-fracture'
  | 'poetry-rain-fade'
  | 'poetry-power-out'
  | 'poetry-mirror-melt'
  | 'poetry-autumn-fade';

export type EffectCategory = 'physics' | 'design-poetry';

export type Granularity = 'char' | 'word' | 'line';

export type CollapseOrigin =
  | 'bottom-up'
  | 'center-out'
  | 'left-to-right'
  | 'top-down'
  | 'random';

export type FontStyle = 'serif' | 'sans' | 'mono';

export type PointerMode = 'drag' | 'blast' | 'repel';

export interface SimParams {
  // Content & Typography
  text: string;
  granularity: Granularity;
  fontStyle: FontStyle;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: number;
  textAlign: 'left' | 'center';

  // Effect & Choreography
  effect: PhysicsEffectId;
  delay: number;
  spread: number;
  collapseOrigin: CollapseOrigin;
  impulse: number;
  cohesion: number;

  // Rigid-Body Physics
  gravityY: number;
  gravityX: number;
  restitution: number;
  friction: number;
  frictionAir: number;
  angularJitter: number;
  timeScale: number;
  colliderScale: number;

  // Stage & Debugging
  hasFloor: boolean;
  hasSideWalls: boolean;
  pointerMode: PointerMode;
  showDebug: boolean;
  showDust: boolean;
  autoReplay: boolean;
}

export interface GlyphToken {
  id: number;
  text: string;
  row: number;
  col: number;
  rowCount: number;
  colCountInRow: number;
  /** Center of the visual ink box (initial rigid-body center) */
  x: number;
  y: number;
  /** Tight visual ink dimensions */
  width: number;
  height: number;
  /** Offset from rigid-body center to fillText origin (alphabetic baseline, left align) */
  drawOffsetX: number;
  drawOffsetY: number;
  font: string;
}

export interface SimStats {
  phase: 'waiting' | 'active' | 'settled';
  elapsed: number;
  releasedCount: number;
  totalCount: number;
  sleepingCount: number;
  activeConstraints: number;
  fps: number;
  physicsMs: number;
  renderMs: number;
  atlasSprites: number;
}
