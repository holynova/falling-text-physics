import Matter from 'matter-js';
import type { GlyphToken, PhysicsEffectId, SimParams, SimStats } from '../types';
import { GlyphAtlas, type GlyphSprite, type SlicedShardSpec } from './GlyphAtlas';
import { layoutTextTokens } from './layoutText';
import { ParticlePool } from './ParticlePool';

// Reusable zero-GC scratch vector for Matter.Body.applyForce / setVelocity / setPosition
const _vec = { x: 0, y: 0 };
const FIXED_STEP_MS = 1000 / 60;

interface GlyphEntity {
  token: GlyphToken;
  body: Matter.Body;
  color: string;
  // Pre-baked HiDPI GPU sprite tiers (zero per-frame ctx.filter!)
  sprite: GlyphSprite | null;
  blurSoftSprite: GlyphSprite | null;
  blurHeavySprite: GlyphSprite | null;
  blurDeepSprite: GlyphSprite | null;
  emberSprite: GlyphSprite | null;
  ashSprite: GlyphSprite | null;
  sepiaSprite: GlyphSprite | null;
  darkSprite: GlyphSprite | null;
  darkBlurSprite: GlyphSprite | null;
  // Pre-sliced stroke shards (zero mid-animation GPU->CPU getImageData stalls!)
  preSlicedShards: SlicedShardSpec[] | null;
  // Real sampled ink pixel coordinates relative to glyph center
  inkSamples: Float32Array | null;
  inkEmitCursor: number;

  releaseTime: number;
  released: boolean;
  releasedAt: number;
  baseMass: number;
  isShard: boolean;
  shattered: boolean;

  // Previous physics step pose for silky 120Hz render interpolation
  prevX: number;
  prevY: number;
  prevAngle: number;

  // Hanging-snap dual cords
  leftCord?: Matter.Constraint;
  rightCord?: Matter.Constraint;
  firstCordSnapped?: boolean;
  secondCordSnapTime?: number;

  // Earthquake / tremor visual offset
  shakeOffsetX: number;
  shakeOffsetY: number;
  shakeAngle: number;

  // Live per-glyph typographic morphing & 2.5D depth state (driven by real physics!)
  opacity: number;       // 0..1 (变浅 / 变深)
  blur: number;          // 0..1 (清晰 -> 柔焦 -> 重焦 -> 深度散景)
  sepia: number;         // 0..1 (墨黑 -> 枯褐)
  scaleX: number;        // perspective / stretch X
  scaleY: number;        // perspective / stretch Y
  z: number;             // -1 (far background) .. 0 (focal plane) .. +1 (near foreground)
  vz: number;            // Z-axis velocity
  zPhase: number;        // individual harmonic breathing phase
  dissolve: number;      // 0..1 dissolution progress
  wetness: number;       // 0..1 water/rain soak level
  burn: number;          // 0..1 combustion progress (ink -> ember -> ash)
  ignited: boolean;
}

interface MortarLink {
  constraint: Matter.Constraint;
  a: GlyphEntity;
  b: GlyphEntity;
  restLength: number;
  stressTime: number;
  attached: boolean;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  speed: number;
  elliptical?: boolean;
  colorRgb?: string;
}

interface RowShelf {
  body: Matter.Body;
  row: number;
  dropTime: number;
  dropped: boolean;
}

const WALL_THICKNESS = 140;
const FLOOR_MARGIN = 6;
const PAPER_BG = '#F4F1EA';
const DARK_BG = '#171614';
const INK_COLOR = '#2E2A26';
const DARK_INK_COLOR = '#EAE4D9';
const ACCENT_COLOR = '#B85038';

const CONTINUOUS_MODES = new Set<PhysicsEffectId>([
  'zero-gravity',
  'poetry-mist-blur',
  'poetry-depth-breathe',
  'poetry-focus-wave',
  'poetry-power-out',
  'poetry-rain-fade',
]);

export class TextPhysicsWorld {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: Matter.Engine;
  private world: Matter.World;
  private atlas: GlyphAtlas;
  private particles: ParticlePool;

  private width = 1200;
  private height = 800;
  private dpr = 1;

  private params: SimParams;
  public glyphs: GlyphEntity[] = [];
  private bodies: Matter.Body[] = [];
  private bodyMap = new Map<number, GlyphEntity>();
  private mortarLinks: MortarLink[] = [];
  private rowShelves: RowShelf[] = [];
  private rings: ShockwaveRing[] = [];

  private floorBody: Matter.Body | null = null;
  private leftWall: Matter.Body | null = null;
  private rightWall: Matter.Body | null = null;
  private ceilingWall: Matter.Body | null = null;
  private baseFloorY = 800;
  private mirrorY = 520;

  // Timing, fixed-step accumulator, sleeping & performance telemetry
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private accumulatorMs = 0;
  private interpAlpha = 1;
  public elapsed = 0;
  private paused = false;
  private settledTime = 0;
  private allAsleep = false;
  private dirty = true;
  private fpsSamples: number[] = [];
  private physMsAvg = 0;
  private renderMsAvg = 0;
  private lastStatsPush = 0;
  private flashlightMask: HTMLCanvasElement | null = null;
  private renderOrder = new Int32Array(0);
  private focusWaveX = 600;

  // Effect runtime state
  private epicenter = { x: 600, y: 340 };
  private vortexCenter = { x: 600, y: 360 };
  private vortexPointerOverride = false;
  private shockwaveFired = false;
  private vortexReleased = false;
  private hangingWindApplied = false;
  private dominoKicked = false;
  private powerOutStarted = false;

  // Pointer interaction state
  private pointer = { x: 600, y: 400, down: false, inside: false, moved: false };
  private dragConstraint: Matter.Constraint | null = null;

  private onStats?: (stats: SimStats) => void;

  constructor(
    canvas: HTMLCanvasElement,
    initialParams: SimParams,
    onStats?: (stats: SimStats) => void,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.params = { ...initialParams };
    this.onStats = onStats;
    this.atlas = new GlyphAtlas();
    this.particles = new ParticlePool();

    this.engine = Matter.Engine.create({
      enableSleeping: true,
      positionIterations: 8,
      velocityIterations: 6,
      constraintIterations: 3,
    });
    this.world = this.engine.world;

    this.setupCollisionHandler();
    this.attachPointerListeners();
    this.resize();
    this.rebuild();
    this.startLoop();
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachPointerListeners();
    this.atlas.clear();
    this.particles.clear();
    this.bodyMap.clear();
    Matter.World.clear(this.world, false);
    Matter.Engine.clear(this.engine);
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const nextW = Math.max(320, Math.round(rect.width || window.innerWidth));
    const nextH = Math.max(320, Math.round(rect.height || window.innerHeight));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    const changed = nextW !== this.width || nextH !== this.height || nextDpr !== this.dpr;
    this.width = nextW;
    this.height = nextH;
    this.dpr = nextDpr;
    this.atlas.setDpr(nextDpr);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.dirty = true;

    if (changed && this.glyphs.length > 0) {
      if (this.elapsed < this.params.delay) {
        this.rebuild();
      } else {
        this.rebuildBoundaries();
        this.wakeAll();
        for (let i = 0; i < this.glyphs.length; i++) {
          const g = this.glyphs[i];
          if (g.body.isStatic) continue;
          const clampedX = Math.max(24, Math.min(this.width - 24, g.body.position.x));
          const maxFloor =
            this.params.effect === 'poetry-mirror-melt'
              ? this.mirrorY - g.token.height * 0.5
              : this.height - FLOOR_MARGIN - g.token.height * 0.5;
          const clampedY = this.params.hasFloor
            ? Math.min(maxFloor, g.body.position.y)
            : g.body.position.y;
          if (clampedX !== g.body.position.x || clampedY !== g.body.position.y) {
            Matter.Body.setPosition(g.body, { x: clampedX, y: clampedY });
          }
        }
      }
    }
  }

  public updateParams(next: SimParams, forceRebuild = false): void {
    const prev = this.params;
    this.params = { ...next };
    this.dirty = true;

    const needsRebuild =
      forceRebuild ||
      prev.text !== next.text ||
      prev.granularity !== next.granularity ||
      prev.fontStyle !== next.fontStyle ||
      prev.fontSize !== next.fontSize ||
      prev.fontWeight !== next.fontWeight ||
      prev.lineHeight !== next.lineHeight ||
      prev.letterSpacing !== next.letterSpacing ||
      prev.textAlign !== next.textAlign ||
      prev.effect !== next.effect ||
      prev.collapseOrigin !== next.collapseOrigin ||
      prev.delay !== next.delay ||
      prev.spread !== next.spread ||
      prev.colliderScale !== next.colliderScale;

    if (needsRebuild) {
      this.rebuild();
      return;
    }

    if (prev.hasFloor !== next.hasFloor || prev.hasSideWalls !== next.hasSideWalls) {
      this.rebuildBoundaries();
      this.wakeAll();
    }

    if (prev.cohesion !== next.cohesion) {
      if (next.effect === 'wall-collapse' && this.elapsed < next.delay) {
        this.rebuild();
        return;
      }
      const nextStiffness = 0.08 + next.cohesion * 0.34;
      for (let i = 0; i < this.mortarLinks.length; i++) {
        this.mortarLinks[i].constraint.stiffness = nextStiffness;
      }
      this.wakeAll();
    }

    if (
      prev.gravityX !== next.gravityX ||
      prev.gravityY !== next.gravityY ||
      prev.restitution !== next.restitution ||
      prev.friction !== next.friction ||
      prev.frictionAir !== next.frictionAir
    ) {
      this.wakeAll();
    }

    if (next.effect !== 'gravity-vortex') {
      this.engine.gravity.x = next.gravityX;
      this.engine.gravity.y = next.gravityY;
    }

    for (let i = 0; i < this.glyphs.length; i++) {
      const b = this.glyphs[i].body;
      b.restitution = next.restitution;
      b.friction = next.friction;
      b.frictionAir = next.frictionAir;
    }
  }

  public replay(): void {
    this.paused = false;
    this.rebuild();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.dirty = true;
    this.pushStats(true);
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public stepOnce(): void {
    this.paused = true;
    this.dirty = true;
    this.interpAlpha = 1;
    this.stepSimulation(FIXED_STEP_MS);
    this.render();
    this.pushStats(true);
  }

  public wakeAll(): void {
    this.allAsleep = false;
    this.settledTime = 0;
    this.dirty = true;
    for (let i = 0; i < this.glyphs.length; i++) {
      const b = this.glyphs[i].body;
      if (!b.isStatic && b.isSleeping) {
        Matter.Sleeping.set(b, false);
      }
    }
  }

  public nudge(): void {
    this.wakeAll();
    const strength = 0.024 + this.params.impulse * 0.022;
    const isDepthMode =
      this.params.effect === 'poetry-depth-breathe' || this.params.effect === 'poetry-z-tumble';
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      if (g.body.isStatic) {
        this.releaseGlyph(g, 0.35);
      }
      if (isDepthMode) {
        g.vz += (Math.random() - 0.5) * (2.6 + this.params.impulse * 2.2);
      }
      if (this.params.effect === 'poetry-burn' && !g.ignited && Math.random() < 0.55) {
        g.ignited = true;
      }
      Matter.Body.applyForce(g.body, g.body.position, {
        x: (Math.random() - 0.5) * strength * g.body.mass,
        y: -(0.65 + Math.random() * 0.7) * strength * g.body.mass,
      });
      Matter.Body.setAngularVelocity(
        g.body,
        g.body.angularVelocity + (Math.random() - 0.5) * 0.16,
      );
    }
  }

  public triggerBlastAt(x: number, y: number, strengthMultiplier = 1): void {
    this.wakeAll();
    const maxR = Math.hypot(this.width, this.height) * 0.65;
    const maxRSq = maxR * maxR;
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius: maxR,
      alpha: 0.72,
      speed: 780,
    });

    const power = (10 + this.params.impulse * 15) * strengthMultiplier;
    const isDepthMode =
      this.params.effect === 'poetry-depth-breathe' || this.params.effect === 'poetry-z-tumble';
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      const dx = g.body.position.x - x;
      const dy = g.body.position.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq > maxRSq) continue;
      const dist = Math.sqrt(distSq);

      if (g.body.isStatic) {
        this.releaseGlyph(g, 0);
      }
      const invD = dist > 1 ? 1 / dist : 0;
      const nx = dist > 1 ? dx * invD : Math.random() - 0.5;
      const ny = dist > 1 ? dy * invD : -1;
      const falloff = 1 / (1 + dist / 240);
      const vMag = power * falloff;

      if (isDepthMode) {
        g.vz += (Math.random() < 0.52 ? 1 : -1) * (1.8 + this.params.impulse * 2.2) * falloff;
      }
      if (this.params.effect === 'poetry-burn' && dist < 240) {
        g.ignited = true;
      }

      Matter.Body.setVelocity(g.body, {
        x: g.body.velocity.x + nx * vMag + (Math.random() - 0.5) * 2.2,
        y: g.body.velocity.y + ny * vMag - 2.6 * falloff,
      });
      Matter.Body.setAngularVelocity(
        g.body,
        g.body.angularVelocity +
          (Math.random() - 0.5) * (0.28 * this.params.angularJitter + 0.08) * falloff,
      );
    }

    if (this.params.showDust) {
      this.particles.spawnDustBurst(x, y, 16, 4.5);
    }
  }

  // ---------------------------------------------------------------------------
  // World Construction
  // ---------------------------------------------------------------------------

  private rebuild(): void {
    this.releasePointerDrag();
    Matter.World.clear(this.world, false);
    this.glyphs.length = 0;
    this.bodies.length = 0;
    this.bodyMap.clear();
    this.mortarLinks.length = 0;
    this.rowShelves.length = 0;
    this.particles.clear();
    this.rings.length = 0;

    this.elapsed = 0;
    this.accumulatorMs = 0;
    this.interpAlpha = 1;
    this.settledTime = 0;
    this.allAsleep = false;
    this.dirty = true;
    this.shockwaveFired = false;
    this.vortexReleased = false;
    this.hangingWindApplied = false;
    this.dominoKicked = false;
    this.powerOutStarted = false;
    this.vortexPointerOverride = false;
    this.focusWaveX = this.width * 0.14;

    this.engine.gravity.x = this.params.gravityX;
    this.engine.gravity.y = this.params.gravityY;

    const tokens = layoutTextTokens(this.params, this.width, this.height, this.ctx);
    if (tokens.length === 0) {
      this.rebuildBoundaries();
      this.pushStats(true);
      return;
    }

    const dense = tokens.length > 140;
    this.engine.positionIterations = dense ? 6 : 8;
    this.engine.velocityIterations = dense ? 5 : 6;
    this.engine.constraintIterations = dense ? 2 : 3;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.x - t.width * 0.5 < minX) minX = t.x - t.width * 0.5;
      if (t.x + t.width * 0.5 > maxX) maxX = t.x + t.width * 0.5;
      if (t.y - t.height * 0.5 < minY) minY = t.y - t.height * 0.5;
      if (t.y + t.height * 0.5 > maxY) maxY = t.y + t.height * 0.5;
    }
    const wallW = Math.max(1, maxX - minX);
    const wallH = Math.max(1, maxY - minY);
    const wallCenterX = (minX + maxX) * 0.5;
    const wallCenterY = (minY + maxY) * 0.5;

    this.epicenter = this.computeOriginPoint(minX, maxX, minY, maxY, wallCenterX, wallCenterY);
    this.vortexCenter = { x: wallCenterX, y: Math.min(this.height * 0.48, wallCenterY + 30) };
    this.mirrorY = Math.min(this.height * 0.7, Math.max(maxY + 56, this.height * 0.58));

    this.rebuildBoundaries();

    const effect = this.params.effect;
    const isHanging = effect === 'hanging-snap';
    const scale = this.params.colliderScale;

    // Pre-bake only the optical sprite tiers needed by the active effect!
    const isBlurScene =
      effect === 'poetry-mist-blur' ||
      effect === 'poetry-depth-breathe' ||
      effect === 'poetry-focus-wave' ||
      effect === 'poetry-z-tumble';
    const needSoftBlur =
      isBlurScene ||
      effect === 'poetry-dissolve' ||
      effect === 'poetry-rain-fade' ||
      effect === 'poetry-mirror-melt' ||
      effect === 'poetry-autumn-fade';
    const needHeavyBlur =
      isBlurScene ||
      effect === 'poetry-dissolve' ||
      effect === 'poetry-mirror-melt';
    const needDeepBlur = isBlurScene;
    const needBurn = effect === 'poetry-burn';
    const needSepia = effect === 'poetry-autumn-fade';
    const needDark = effect === 'poetry-power-out';
    const needPreSlice = effect === 'poetry-fracture';
    const needInkSamples =
      effect === 'poetry-dissolve' ||
      effect === 'poetry-rain-fade' ||
      effect === 'poetry-autumn-fade' ||
      effect === 'poetry-burn';

    for (let idx = 0; idx < tokens.length; idx++) {
      const token = tokens[idx];
      const bw = Math.max(8, token.width * scale);
      const bh = Math.max(8, token.height * scale);
      const chamferR = Math.min(3.5, Math.min(bw, bh) * 0.12);

      const body = Matter.Bodies.rectangle(token.x, token.y, bw, bh, {
        isStatic: false,
        restitution: this.params.restitution,
        friction: this.params.friction,
        frictionStatic: Math.min(1, this.params.friction + 0.18),
        frictionAir: this.params.frictionAir,
        density: 0.0022,
        sleepThreshold: 45,
        chamfer: { radius: chamferR },
        label: `glyph:${token.id}`,
      });
      const baseMass = body.mass;

      if (!isHanging) {
        Matter.Body.setStatic(body, true);
      }

      const releaseTime = this.computeReleaseTime(
        token,
        minX,
        minY,
        wallW,
        wallH,
        wallCenterX,
        wallCenterY,
      );

      const entity: GlyphEntity = {
        token,
        body,
        color: INK_COLOR,
        sprite: this.atlas.getSprite(token, INK_COLOR, 'normal'),
        blurSoftSprite: needSoftBlur ? this.atlas.getSprite(token, INK_COLOR, 'blurSoft') : null,
        blurHeavySprite: needHeavyBlur ? this.atlas.getSprite(token, INK_COLOR, 'blurHeavy') : null,
        blurDeepSprite: needDeepBlur ? this.atlas.getSprite(token, INK_COLOR, 'blurDeep') : null,
        emberSprite: needBurn ? this.atlas.getSprite(token, INK_COLOR, 'ember') : null,
        ashSprite: needBurn ? this.atlas.getSprite(token, INK_COLOR, 'ash') : null,
        sepiaSprite: needSepia ? this.atlas.getSprite(token, INK_COLOR, 'sepia') : null,
        darkSprite: needDark ? this.atlas.getSprite(token, DARK_INK_COLOR, 'normal') : null,
        darkBlurSprite: needDark ? this.atlas.getSprite(token, DARK_INK_COLOR, 'blurHeavy') : null,
        preSlicedShards: needPreSlice ? this.atlas.sliceGlyphToShards(token, INK_COLOR, 2, 2) : null,
        inkSamples: needInkSamples
          ? this.atlas.sampleGlyphInkPixels(
              token,
              effect === 'poetry-dissolve' ? 54 : effect === 'poetry-burn' ? 46 : 24,
            )
          : null,
        inkEmitCursor: 0,
        releaseTime,
        released: false,
        releasedAt: -1,
        baseMass,
        isShard: false,
        shattered: false,
        prevX: token.x,
        prevY: token.y,
        prevAngle: 0,
        shakeOffsetX: 0,
        shakeOffsetY: 0,
        shakeAngle: 0,
        opacity: 1,
        blur: 0,
        sepia: 0,
        scaleX: 1,
        scaleY: 1,
        z: 0,
        vz: 0,
        zPhase: token.col * 0.62 + token.row * 1.15 + Math.random() * 0.9,
        dissolve: 0,
        wetness: 0,
        burn: 0,
        ignited: false,
      };

      if (isHanging) {
        const attachX = Math.max(4, bw * 0.34);
        const attachY = -bh * 0.42;
        const cordLen = Math.max(16, Math.min(34, this.params.fontSize * 0.45));
        const stiffness = 0.65 + this.params.cohesion * 0.3;

        const leftCord = Matter.Constraint.create({
          pointA: { x: token.x - attachX, y: token.y + attachY - cordLen },
          bodyB: body,
          pointB: { x: -attachX, y: attachY },
          length: cordLen,
          stiffness,
          damping: 0.14,
        });
        const rightCord = Matter.Constraint.create({
          pointA: { x: token.x + attachX, y: token.y + attachY - cordLen },
          bodyB: body,
          pointB: { x: attachX, y: attachY },
          length: cordLen,
          stiffness,
          damping: 0.14,
        });

        entity.leftCord = leftCord;
        entity.rightCord = rightCord;
        entity.firstCordSnapped = false;
        entity.secondCordSnapTime =
          releaseTime + 0.22 + this.params.cohesion * 0.35 + Math.random() * 0.12;

        Matter.World.add(this.world, [body, leftCord, rightCord]);
      } else {
        Matter.World.add(this.world, body);
      }

      this.glyphs.push(entity);
      this.bodies.push(body);
      this.bodyMap.set(body.id, entity);
    }

    if (effect === 'wall-collapse' && this.params.cohesion > 0.04) {
      this.buildMortarLinksLinear();
    }

    if (effect === 'domino-chain') {
      this.buildDominoShelves();
    }

    this.atlas.commitToGpu();
    this.pushStats(true);
  }

  private rebuildBoundaries(): void {
    const existing = [this.floorBody, this.leftWall, this.rightWall, this.ceilingWall].filter(
      Boolean,
    ) as Matter.Body[];
    if (existing.length > 0) {
      Matter.World.remove(this.world, existing);
    }
    this.floorBody = null;
    this.leftWall = null;
    this.rightWall = null;
    this.ceilingWall = null;

    const isMirror = this.params.effect === 'poetry-mirror-melt';
    const wallOpts: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      restitution: isMirror ? 0.55 : 0.2,
      friction: isMirror ? 0.35 : 0.78,
      label: 'boundary',
    };

    const toAdd: Matter.Body[] = [];

    if (this.params.hasFloor || isMirror) {
      const surfaceY = isMirror ? this.mirrorY : this.height - FLOOR_MARGIN;
      this.baseFloorY = surfaceY + WALL_THICKNESS * 0.5;
      this.floorBody = Matter.Bodies.rectangle(
        this.width * 0.5,
        this.baseFloorY,
        this.width + WALL_THICKNESS * 4,
        WALL_THICKNESS,
        { ...wallOpts, label: isMirror ? 'mirror-floor' : 'floor' },
      );
      toAdd.push(this.floorBody);
    }

    if (this.params.hasSideWalls) {
      this.leftWall = Matter.Bodies.rectangle(
        -WALL_THICKNESS * 0.5,
        this.height * 0.5,
        WALL_THICKNESS,
        this.height * 3,
        wallOpts,
      );
      this.rightWall = Matter.Bodies.rectangle(
        this.width + WALL_THICKNESS * 0.5,
        this.height * 0.5,
        WALL_THICKNESS,
        this.height * 3,
        wallOpts,
      );
      this.ceilingWall = Matter.Bodies.rectangle(
        this.width * 0.5,
        -WALL_THICKNESS * 0.5 - 40,
        this.width + WALL_THICKNESS * 4,
        WALL_THICKNESS,
        wallOpts,
      );
      toAdd.push(this.leftWall, this.rightWall, this.ceilingWall);
    }

    if (toAdd.length > 0) {
      Matter.World.add(this.world, toAdd);
    }
  }

  private computeOriginPoint(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    cx: number,
    cy: number,
  ): { x: number; y: number } {
    switch (this.params.collapseOrigin) {
      case 'bottom-up':
        return { x: cx, y: maxY + 18 };
      case 'top-down':
        return { x: cx, y: minY - 18 };
      case 'left-to-right':
        return { x: minX - 24, y: cy };
      case 'center-out':
        return { x: cx, y: cy };
      case 'random':
        return {
          x: minX + Math.random() * (maxX - minX),
          y: minY + Math.random() * (maxY - minY),
        };
    }
  }

  private computeReleaseTime(
    token: GlyphToken,
    minX: number,
    minY: number,
    wallW: number,
    wallH: number,
    cx: number,
    cy: number,
  ): number {
    const xNorm = (token.x - minX) / wallW;
    const yNorm = (token.y - minY) / wallH;
    const distFromCenter = Math.hypot(token.x - cx, token.y - cy);
    const maxDist = Math.max(1, Math.hypot(wallW * 0.5, wallH * 0.5));
    const centerNorm = distFromCenter / maxDist;

    let order = 0;

    if (this.params.effect === 'shockwave-blast') {
      const d = Math.hypot(token.x - this.epicenter.x, token.y - this.epicenter.y);
      const dMax = Math.max(1, Math.hypot(wallW, wallH));
      order = Math.min(1, d / dMax) * 0.42;
    } else if (this.params.effect === 'domino-chain') {
      const rowNorm = token.rowCount > 1 ? token.row / (token.rowCount - 1) : 0;
      const colNorm = token.colCountInRow > 1 ? token.col / (token.colCountInRow - 1) : 0;
      if (this.params.collapseOrigin === 'top-down') {
        order = rowNorm * 0.55 + (1 - colNorm) * 0.45;
      } else if (this.params.collapseOrigin === 'center-out') {
        order = centerNorm * 0.85;
      } else if (this.params.collapseOrigin === 'bottom-up') {
        order = (1 - rowNorm) * 0.55 + colNorm * 0.45;
      } else {
        order = rowNorm * 0.45 + colNorm * 0.55;
      }
    } else {
      switch (this.params.collapseOrigin) {
        case 'bottom-up': {
          const archSag = Math.abs(xNorm - 0.5) * 0.24;
          order = (1 - yNorm) * 0.72 + archSag + Math.random() * 0.14;
          break;
        }
        case 'center-out':
          order = centerNorm * 0.84 + Math.random() * 0.16;
          break;
        case 'left-to-right':
          order = xNorm * 0.78 + (1 - yNorm) * 0.1 + Math.random() * 0.12;
          break;
        case 'top-down':
          order = yNorm * 0.78 + Math.abs(xNorm - 0.5) * 0.1 + Math.random() * 0.12;
          break;
        case 'random':
          order = Math.random();
          break;
      }
    }

    const clampedOrder = Math.max(0, Math.min(1, order));
    return this.params.delay + clampedOrder * this.params.spread;
  }

  private buildMortarLinksLinear(): void {
    const maxHoriz = this.params.fontSize * 1.45;
    const maxVert = this.params.fontSize * this.params.lineHeight * 1.35;
    const maxVertDx = this.params.fontSize * 0.75;
    const stiffness = 0.08 + this.params.cohesion * 0.34;

    const rows = new Map<number, GlyphEntity[]>();
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      let list = rows.get(g.token.row);
      if (!list) {
        list = [];
        rows.set(g.token.row, list);
      }
      list.push(g);
    }

    const addLink = (a: GlyphEntity, b: GlyphEntity, dist: number) => {
      const constraint = Matter.Constraint.create({
        bodyA: a.body,
        bodyB: b.body,
        length: dist,
        stiffness,
        damping: 0.12,
      });
      this.mortarLinks.push({
        constraint,
        a,
        b,
        restLength: dist,
        stressTime: 0,
        attached: false,
      });
    };

    for (const [rowIdx, rowList] of rows.entries()) {
      for (let c = 0; c < rowList.length - 1; c++) {
        const a = rowList[c];
        const b = rowList[c + 1];
        const dist = Math.hypot(b.token.x - a.token.x, b.token.y - a.token.y);
        if (dist <= maxHoriz) addLink(a, b, dist);
      }
      const nextRow = rows.get(rowIdx + 1);
      if (!nextRow) continue;
      let p = 0;
      for (let i = 0; i < rowList.length; i++) {
        const a = rowList[i];
        while (p < nextRow.length && nextRow[p].token.x < a.token.x - maxVertDx) p++;
        for (let k = p; k < nextRow.length; k++) {
          const b = nextRow[k];
          const dx = b.token.x - a.token.x;
          if (dx > maxVertDx) break;
          const dist = Math.hypot(dx, b.token.y - a.token.y);
          if (dist <= maxVert) {
            addLink(a, b, dist);
            break;
          }
        }
      }
    }
  }

  private buildDominoShelves(): void {
    const rows = new Map<number, GlyphEntity[]>();
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      let list = rows.get(g.token.row);
      if (!list) {
        list = [];
        rows.set(g.token.row, list);
      }
      list.push(g);
    }

    for (const [row, list] of rows.entries()) {
      let minX = Infinity;
      let maxX = -Infinity;
      let maxBottom = -Infinity;
      let maxRelease = 0;

      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        minX = Math.min(minX, g.token.x - g.token.width * 0.5);
        maxX = Math.max(maxX, g.token.x + g.token.width * 0.5);
        maxBottom = Math.max(
          maxBottom,
          g.token.y + (g.token.height * this.params.colliderScale) * 0.5,
        );
        maxRelease = Math.max(maxRelease, g.releaseTime);
      }

      const shelfW = Math.max(40, (maxX - minX) * 0.92);
      const shelfBody = Matter.Bodies.rectangle((minX + maxX) * 0.5, maxBottom + 4, shelfW, 6, {
        isStatic: true,
        friction: Math.min(0.45, this.params.friction),
        restitution: 0.1,
        label: `shelf:${row}`,
      });
      Matter.World.add(this.world, shelfBody);
      this.rowShelves.push({
        body: shelfBody,
        row,
        dropTime: maxRelease + 0.32,
        dropped: false,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // O(1) Collision Handler (Impacts drive Squash, Ink Splash, Wet Fade, Ripples!)
  // ---------------------------------------------------------------------------

  private setupCollisionHandler(): void {
    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      const pairs = event.pairs;
      const effect = this.params.effect;

      for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        const { bodyA, bodyB } = pair;
        const relVx = bodyA.velocity.x - bodyB.velocity.x;
        const relVy = bodyA.velocity.y - bodyB.velocity.y;
        const impactSq = relVx * relVx + relVy * relVy;
        const contact = pair.collision.supports[0];

        const entA = this.bodyMap.get(bodyA.id);
        const entB = this.bodyMap.get(bodyB.id);

        // 《镜水融影》: bounce on mirror surface spawns elliptical water ripple + fades bottom ink
        if (
          effect === 'poetry-mirror-melt' &&
          contact &&
          impactSq > 2.5 &&
          (bodyA.label === 'mirror-floor' || bodyB.label === 'mirror-floor')
        ) {
          if (this.rings.length < 24) {
            this.rings.push({
              x: contact.x,
              y: this.mirrorY,
              radius: 6,
              maxRadius: Math.min(120, 34 + Math.sqrt(impactSq) * 9),
              alpha: 0.44,
              speed: 145,
              elliptical: true,
              colorRgb: '22, 21, 20',
            });
          }
          const hitGlyph = entA ?? entB;
          if (hitGlyph) {
            hitGlyph.wetness = Math.min(1, hitGlyph.wetness + 0.24);
          }
        }

        // 2.5D Depth scenes: real collision energy gently kicks colliding glyphs forward/backward in Z!
        if (
          (effect === 'poetry-depth-breathe' || effect === 'poetry-z-tumble') &&
          impactSq > 5
        ) {
          const zKick = Math.min(1.4, Math.sqrt(impactSq) * 0.09);
          if (entA) entA.vz += (Math.random() < 0.5 ? 1 : -1) * zKick;
          if (entB) entB.vz += (Math.random() < 0.5 ? 1 : -1) * zKick;
        }

        // 《焚字成灰》: burning letters spread fire to unburnt neighbors on physical contact!
        if (effect === 'poetry-burn' && entA && entB) {
          if (entA.ignited && entA.burn < 0.8 && !entB.ignited) {
            entB.ignited = true;
          } else if (entB.ignited && entB.burn < 0.8 && !entA.ignited) {
            entA.ignited = true;
          }
        }

        // 《停电明暗》: bright collision flash ring in darkness
        if (
          effect === 'poetry-power-out' &&
          this.powerOutStarted &&
          contact &&
          impactSq > 14 &&
          this.rings.length < 18
        ) {
          this.rings.push({
            x: contact.x,
            y: contact.y,
            radius: 4,
            maxRadius: 38,
            alpha: 0.48,
            speed: 155,
            colorRgb: '243, 241, 235',
          });
        }

        if (this.params.showDust && impactSq > 13 && contact) {
          const impactSpeed = Math.sqrt(impactSq);
          const count = Math.min(5, Math.floor(impactSpeed / 2.8));
          this.particles.spawnDustBurst(
            contact.x,
            contact.y,
            count,
            Math.min(3.2, impactSpeed * 0.25),
          );
        }

        if (!entA || !entB) continue;

        if (bodyA.isStatic !== bodyB.isStatic) {
          const target = bodyA.isStatic ? entA : entB;
          const movingBody = bodyA.isStatic ? bodyB : bodyA;
          const thresholdSq = effect === 'domino-chain' ? 0.2 : 6.76;

          if (impactSq >= thresholdSq && this.elapsed >= this.params.delay * 0.85) {
            this.releaseGlyph(target, 0.25);
            const pushScale = effect === 'domino-chain' ? 0.88 : 0.42;
            const pushX = movingBody.velocity.x * pushScale;
            const pushY = movingBody.velocity.y * 0.38;
            Matter.Body.setVelocity(target.body, { x: pushX, y: pushY });
            Matter.Body.setAngularVelocity(
              target.body,
              Math.sign(pushX || 1) * (0.06 + this.params.angularJitter * 0.14),
            );
          }
        }
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Simulation Loop with Smart Idle Skip & Telemetry
  // ---------------------------------------------------------------------------

  private startLoop(): void {
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(33.333, Math.max(1, now - this.lastFrameTs));
      this.lastFrameTs = now;

      const instFps = 1000 / rawDt;
      this.fpsSamples.push(instFps);
      if (this.fpsSamples.length > 20) this.fpsSamples.shift();

      const pointerActive =
        this.pointer.down ||
        (this.params.pointerMode === 'repel' && this.pointer.inside) ||
        ((this.params.effect === 'poetry-power-out' ||
          this.params.effect === 'poetry-mist-blur' ||
          this.params.effect === 'poetry-depth-breathe' ||
          this.params.effect === 'poetry-z-tumble') &&
          this.pointer.moved);

      const hasFx = this.particles.hasAny || this.rings.length > 0;

      const isIdle =
        !this.paused &&
        this.allAsleep &&
        !hasFx &&
        !pointerActive &&
        !CONTINUOUS_MODES.has(this.params.effect) &&
        !this.params.autoReplay;

      if (!this.paused && !isIdle) {
        const tPhys0 = performance.now();
        // Fixed 60Hz physics accumulator + smooth pose interpolation:
        // Cuts physics CPU by 50% on 120Hz ProMotion screens while delivering
        // 120fps tear-free interpolated motion & deterministic delta=1.0 Verlet stability!
        this.accumulatorMs = Math.min(this.accumulatorMs + rawDt, FIXED_STEP_MS * 2.5);
        let stepsRun = 0;
        while (this.accumulatorMs >= FIXED_STEP_MS && stepsRun < 2) {
          this.stepSimulation(FIXED_STEP_MS);
          this.accumulatorMs -= FIXED_STEP_MS;
          stepsRun++;
        }
        this.interpAlpha = stepsRun > 0 ? this.accumulatorMs / FIXED_STEP_MS : Math.min(1, this.accumulatorMs / FIXED_STEP_MS);
        const tPhys = performance.now() - tPhys0;
        this.physMsAvg = this.physMsAvg * 0.85 + tPhys * 0.15;
        this.dirty = true;
      } else if (isIdle) {
        this.physMsAvg *= 0.8;
        this.interpAlpha = 1;
      }

      if (this.dirty || !isIdle) {
        const tRen0 = performance.now();
        this.render();
        const tRen = performance.now() - tRen0;
        this.renderMsAvg = this.renderMsAvg * 0.85 + tRen * 0.15;
        this.dirty = false;
      } else {
        this.renderMsAvg *= 0.8;
      }

      if (now - this.lastStatsPush > 180) {
        this.pushStats(false);
        this.lastStatsPush = now;
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepSimulation(rawDtMs: number): void {
    const dtMs = rawDtMs * this.params.timeScale;
    const dtSec = dtMs * 0.001;
    this.elapsed += dtSec;

    // Snapshot previous poses for 120Hz render interpolation (zero allocations)
    const glyphs = this.glyphs;
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      if (g.shattered) continue;
      g.prevX = g.body.position.x;
      g.prevY = g.body.position.y;
      g.prevAngle = g.body.angle;
    }

    switch (this.params.effect) {
      case 'wall-collapse':
        this.stepWallCollapse(dtSec);
        break;
      case 'domino-chain':
        this.stepDominoChain();
        break;
      case 'shockwave-blast':
        this.stepShockwaveBlast();
        break;
      case 'earthquake':
        this.stepEarthquake();
        break;
      case 'hanging-snap':
        this.stepHangingSnap();
        break;
      case 'gravity-vortex':
        this.stepGravityVortex();
        break;
      case 'zero-gravity':
        this.stepZeroGravity();
        break;
      // Design Poetry: Optical Blur, Depth-of-Field, Combustion & Typographic Physics
      case 'poetry-mist-blur':
        this.stepPoetryMistBlur();
        break;
      case 'poetry-depth-breathe':
        this.stepPoetryDepthBreathe(dtSec);
        break;
      case 'poetry-focus-wave':
        this.stepPoetryFocusWave();
        break;
      case 'poetry-z-tumble':
        this.stepPoetryZTumble(dtSec);
        break;
      case 'poetry-burn':
        this.stepPoetryBurn(dtSec);
        break;
      case 'poetry-dissolve':
        this.stepPoetryDissolve(dtSec);
        break;
      case 'poetry-fracture':
        this.stepPoetryFracture();
        break;
      case 'poetry-rain-fade':
        this.stepPoetryRainFade(dtSec);
        break;
      case 'poetry-power-out':
        this.stepPoetryPowerOut();
        break;
      case 'poetry-mirror-melt':
        this.stepPoetryMirrorMelt(dtSec);
        break;
      case 'poetry-autumn-fade':
        this.stepPoetryAutumnFade(dtSec);
        break;
    }

    if (this.params.pointerMode === 'repel' && this.pointer.inside) {
      this.applyPointerRepelField();
    }

    const subSteps = Math.max(1, Math.ceil(dtMs / 16.66));
    const subDt = dtMs / subSteps;
    for (let s = 0; s < subSteps; s++) {
      Matter.Engine.update(this.engine, subDt);
    }

    this.stepVisualEffects(dtSec);
    this.checkSettled(dtSec);
  }

  private releaseGlyph(g: GlyphEntity, impulseScale = 1): void {
    if (g.released && !g.body.isStatic) return;
    g.released = true;
    g.releasedAt = this.elapsed;
    g.shakeOffsetX = 0;
    g.shakeOffsetY = 0;
    g.shakeAngle = 0;

    if (g.body.isStatic) {
      Matter.Body.setStatic(g.body, false);
    }
    if (g.body.isSleeping) {
      Matter.Sleeping.set(g.body, false);
    }

    if (impulseScale > 0) {
      const imp = this.params.impulse * impulseScale;
      Matter.Body.setVelocity(g.body, {
        x: g.body.velocity.x + (Math.random() - 0.5) * imp * 2.4,
        y: g.body.velocity.y + Math.random() * 0.55 * imp,
      });
      Matter.Body.setAngularVelocity(
        g.body,
        (Math.random() - 0.5) * (0.04 + this.params.angularJitter * 0.16),
      );
    }

    if (this.params.showDust) {
      this.particles.spawnDustBurst(
        g.body.position.x,
        g.body.position.y + g.token.height * 0.3,
        2,
        1.3,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 7 Core Physics Effects
  // ---------------------------------------------------------------------------

  private stepWallCollapse(dtSec: number): void {
    const glyphs = this.glyphs;
    const epiX = this.epicenter.x;
    const imp = this.params.impulse;

    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.72);
        const dirFromCenter = Math.sign(g.token.x - epiX) || (Math.random() < 0.5 ? -1 : 1);
        Matter.Body.setVelocity(g.body, {
          x: g.body.velocity.x + dirFromCenter * imp * (0.55 + Math.random() * 0.9),
          y: g.body.velocity.y + 0.35 + Math.random() * 0.6,
        });
      }
    }

    const breakStretchRatio = 1.06 + this.params.cohesion * 0.24;
    const maxHoldTime = 0.08 + this.params.cohesion * 0.5;

    for (let i = this.mortarLinks.length - 1; i >= 0; i--) {
      const link = this.mortarLinks[i];
      const oneDynamic = !link.a.body.isStatic || !link.b.body.isStatic;
      if (!oneDynamic) continue;

      if (!link.attached) {
        Matter.World.add(this.world, link.constraint);
        link.attached = true;
      }

      link.stressTime += dtSec;
      const dx = link.a.body.position.x - link.b.body.position.x;
      const dy = link.a.body.position.y - link.b.body.position.y;
      const maxDist = link.restLength * breakStretchRatio;

      if (dx * dx + dy * dy > maxDist * maxDist || link.stressTime > maxHoldTime) {
        if (link.attached) {
          Matter.World.remove(this.world, link.constraint);
        }
        const last = this.mortarLinks.length - 1;
        if (i !== last) this.mortarLinks[i] = this.mortarLinks[last];
        this.mortarLinks.pop();

        if (this.params.showDust) {
          this.particles.spawnDustBurst(
            (link.a.body.position.x + link.b.body.position.x) * 0.5,
            (link.a.body.position.y + link.b.body.position.y) * 0.5,
            2,
            1.2,
          );
        }
      }
    }
  }

  private stepDominoChain(): void {
    if (this.elapsed < this.params.delay) return;

    if (!this.dominoKicked) {
      this.dominoKicked = true;
      const dir = this.params.collapseOrigin === 'top-down' ? -1 : 1;
      let first: GlyphEntity | null = null;
      for (let i = 0; i < this.glyphs.length; i++) {
        if (!first || this.glyphs[i].releaseTime < first.releaseTime) {
          first = this.glyphs[i];
        }
      }
      if (first) {
        this.releaseGlyph(first, 0);
        Matter.Body.setVelocity(first.body, {
          x: dir * (3.2 + this.params.impulse * 4.8),
          y: -0.4,
        });
        Matter.Body.setAngularVelocity(
          first.body,
          dir * (0.12 + this.params.angularJitter * 0.22),
        );
      }
    }

    const pushDir = this.params.collapseOrigin === 'top-down' ? -1 : 1;
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        const dir =
          this.params.collapseOrigin === 'center-out'
            ? Math.sign(g.token.x - this.epicenter.x) || 1
            : pushDir;
        this.releaseGlyph(g, 0);
        Matter.Body.setVelocity(g.body, {
          x: dir * (2.4 + this.params.impulse * 3.4),
          y: -0.25,
        });
        Matter.Body.setAngularVelocity(g.body, dir * (0.1 + this.params.angularJitter * 0.18));
      }
    }

    for (let i = 0; i < this.rowShelves.length; i++) {
      const shelf = this.rowShelves[i];
      if (!shelf.dropped && this.elapsed >= shelf.dropTime) {
        shelf.dropped = true;
        Matter.World.remove(this.world, shelf.body);
        this.wakeAll();
      }
    }
  }

  private stepShockwaveBlast(): void {
    if (this.elapsed < this.params.delay) return;

    if (!this.shockwaveFired) {
      this.shockwaveFired = true;
      this.rings.push({
        x: this.epicenter.x,
        y: this.epicenter.y,
        radius: 12,
        maxRadius: Math.hypot(this.width, this.height) * 0.72,
        alpha: 0.85,
        speed: 860,
      });
      if (this.params.showDust) {
        this.particles.spawnDustBurst(this.epicenter.x, this.epicenter.y, 18, 5.2);
      }
    }

    const power = 8 + this.params.impulse * 15;
    const epiX = this.epicenter.x;
    const epiY = this.epicenter.y;
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0);
        const dx = g.body.position.x - epiX;
        const dy = g.body.position.y - epiY;
        const dist = Math.hypot(dx, dy);
        const nx = dist > 1 ? dx / dist : Math.random() - 0.5;
        const ny = dist > 1 ? dy / dist : -1;
        const falloff = 1 / (1 + dist / 280);
        const vMag = power * falloff;

        Matter.Body.setVelocity(g.body, {
          x: nx * vMag + (Math.random() - 0.5) * 2.5,
          y: ny * vMag - 2.4 * falloff,
        });
        Matter.Body.setAngularVelocity(
          g.body,
          (Math.random() - 0.5) * (0.14 + this.params.angularJitter * 0.42),
        );
      }
    }
  }

  private stepEarthquake(): void {
    if (this.elapsed < this.params.delay) return;

    const quakeTime = this.elapsed - this.params.delay;
    const quakeDuration = Math.max(2.2, this.params.spread + 2.2);

    if (quakeTime > quakeDuration) {
      if (this.floorBody) {
        Matter.Body.setPosition(this.floorBody, { x: this.width * 0.5, y: this.baseFloorY });
        Matter.Body.setVelocity(this.floorBody, { x: 0, y: 0 });
      }
      return;
    }

    const ramp = Math.min(1, quakeTime / 0.28);
    const decay = Math.max(0, 1 - Math.max(0, quakeTime - this.params.spread) / 2.2);
    const envelope = ramp * decay;

    const waveX = Math.sin(quakeTime * 38) + 0.55 * Math.sin(quakeTime * 61 + 1.2);
    const waveY = Math.cos(quakeTime * 46 + 0.4);
    const mag = (0.6 + this.params.impulse * 1.1) * envelope;

    if (this.floorBody) {
      const targetY = this.baseFloorY + waveY * mag * 5.2;
      const targetX = this.width * 0.5 + waveX * mag * 7.5;
      Matter.Body.setVelocity(this.floorBody, {
        x: (targetX - this.floorBody.position.x) * 0.45,
        y: (targetY - this.floorBody.position.y) * 0.45,
      });
      Matter.Body.setPosition(this.floorBody, { x: targetX, y: targetY });
    }

    const spreadDenom = Math.max(0.4, this.params.spread);
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released) {
        if (this.elapsed >= g.releaseTime) {
          this.releaseGlyph(g, 0.35);
          Matter.Body.setVelocity(g.body, {
            x: waveX * mag * 3.8 + (Math.random() - 0.5) * 2.0,
            y: -Math.abs(waveY) * mag * 1.4,
          });
        } else {
          const prox = Math.max(0.15, 1 - (g.releaseTime - this.elapsed) / spreadDenom);
          const tremor = mag * 4.5 * prox;
          g.shakeOffsetX = Math.sin(quakeTime * 52 + g.token.id * 1.7) * tremor;
          g.shakeOffsetY = Math.cos(quakeTime * 44 + g.token.id * 2.3) * tremor * 0.55;
          g.shakeAngle = Math.sin(quakeTime * 37 + g.token.id) * 0.04 * prox * mag;
          if (this.params.showDust && Math.random() < 0.025 * mag) {
            this.particles.spawnDustBurst(g.token.x, g.token.y + g.token.height * 0.4, 1, 0.8);
          }
        }
      } else {
        if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);
        const forceMag = 0.0028 * mag * g.body.mass;
        Matter.Body.applyForce(g.body, g.body.position, {
          x: waveX * forceMag,
          y: -Math.max(0, waveY) * forceMag * 0.42,
        });
      }
    }
  }

  private stepHangingSnap(): void {
    if (this.elapsed < this.params.delay) return;

    if (!this.hangingWindApplied) {
      this.hangingWindApplied = true;
      this.wakeAll();
      for (let i = 0; i < this.glyphs.length; i++) {
        const g = this.glyphs[i];
        Matter.Body.applyForce(g.body, g.body.position, {
          x: (0.0014 + this.params.impulse * 0.0018) * g.body.mass,
          y: 0,
        });
      }
    }

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.firstCordSnapped && this.elapsed >= g.releaseTime) {
        g.firstCordSnapped = true;
        if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);
        const snapLeftFirst = (g.token.id + g.token.row) % 2 === 0;
        if (snapLeftFirst && g.leftCord) {
          Matter.World.remove(this.world, g.leftCord);
          g.leftCord = undefined;
        } else if (g.rightCord) {
          Matter.World.remove(this.world, g.rightCord);
          g.rightCord = undefined;
        }
        Matter.Body.setVelocity(g.body, {
          x: g.body.velocity.x + (snapLeftFirst ? 1 : -1) * (0.6 + this.params.impulse * 1.1),
          y: g.body.velocity.y,
        });
      }

      if (
        g.firstCordSnapped &&
        !g.released &&
        g.secondCordSnapTime !== undefined &&
        this.elapsed >= g.secondCordSnapTime
      ) {
        g.released = true;
        g.releasedAt = this.elapsed;
        if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);
        if (g.leftCord) {
          Matter.World.remove(this.world, g.leftCord);
          g.leftCord = undefined;
        }
        if (g.rightCord) {
          Matter.World.remove(this.world, g.rightCord);
          g.rightCord = undefined;
        }
        Matter.Body.setAngularVelocity(
          g.body,
          g.body.angularVelocity +
            (Math.random() - 0.5) * (0.08 + this.params.angularJitter * 0.16),
        );
        if (this.params.showDust) {
          this.particles.spawnDustBurst(
            g.body.position.x,
            g.body.position.y - g.token.height * 0.4,
            3,
            1.4,
          );
        }
      }
    }
  }

  private stepGravityVortex(): void {
    if (this.elapsed < this.params.delay) {
      this.engine.gravity.x = this.params.gravityX;
      this.engine.gravity.y = this.params.gravityY;
      return;
    }

    const vortexDuration = this.params.spread + 1.5 + this.params.cohesion * 1.8;
    const inVortex = this.elapsed < this.params.delay + vortexDuration;

    if (this.vortexPointerOverride && this.pointer.down) {
      this.vortexCenter.x += (this.pointer.x - this.vortexCenter.x) * 0.16;
      this.vortexCenter.y += (this.pointer.y - this.vortexCenter.y) * 0.16;
    }

    if (inVortex) {
      this.engine.gravity.x = 0;
      this.engine.gravity.y = 0;

      const pullStrength = 0.0022 + this.params.cohesion * 0.0038;
      const swirlStrength = 0.0024 + this.params.impulse * 0.0034;
      const vx = this.vortexCenter.x;
      const vy = this.vortexCenter.y;

      for (let i = 0; i < this.glyphs.length; i++) {
        const g = this.glyphs[i];
        if (!g.released && this.elapsed >= g.releaseTime) {
          this.releaseGlyph(g, 0.25);
        }
        if (!g.released) continue;
        if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);

        const dx = vx - g.body.position.x;
        const dy = vy - g.body.position.y;
        const dist = Math.max(24, Math.hypot(dx, dy));
        const invD = 1 / dist;
        const rx = dx * invD;
        const ry = dy * invD;
        const radialScale = dist < 68 ? -0.35 : Math.min(1.6, dist / 140);
        const m = g.body.mass;

        Matter.Body.applyForce(g.body, g.body.position, {
          x: (rx * pullStrength * radialScale - ry * swirlStrength) * m,
          y: (ry * pullStrength * radialScale + rx * swirlStrength) * m,
        });

        const spdSq = g.body.velocity.x * g.body.velocity.x + g.body.velocity.y * g.body.velocity.y;
        if (spdSq > 324) {
          const factor = 18 / Math.sqrt(spdSq);
          Matter.Body.setVelocity(g.body, {
            x: g.body.velocity.x * factor,
            y: g.body.velocity.y * factor,
          });
        }
      }
    } else {
      this.engine.gravity.x = this.params.gravityX;
      this.engine.gravity.y = this.params.gravityY;

      if (!this.vortexReleased) {
        this.vortexReleased = true;
        this.wakeAll();
        this.rings.push({
          x: this.vortexCenter.x,
          y: this.vortexCenter.y,
          radius: 18,
          maxRadius: Math.min(this.width, this.height) * 0.45,
          alpha: 0.55,
          speed: 620,
        });
        for (let i = 0; i < this.glyphs.length; i++) {
          const g = this.glyphs[i];
          if (!g.released) this.releaseGlyph(g, 0.4);
          const dx = g.body.position.x - this.vortexCenter.x;
          const dy = g.body.position.y - this.vortexCenter.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          Matter.Body.setVelocity(g.body, {
            x: g.body.velocity.x + (dx / dist) * (2.5 + this.params.impulse * 3.5),
            y: g.body.velocity.y + (dy / dist) * (2.0 + this.params.impulse * 2.5) - 1.5,
          });
        }
      }
    }
  }

  private stepZeroGravity(): void {
    this.engine.gravity.x = this.params.gravityX;
    this.engine.gravity.y = this.params.gravityY;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0);
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.6 + Math.random() * (1.2 + this.params.impulse * 2.4);
        Matter.Body.setVelocity(g.body, {
          x: Math.cos(angle) * speed,
          y: Math.sin(angle) * speed - 0.35,
        });
        Matter.Body.setAngularVelocity(
          g.body,
          (Math.random() - 0.5) * (0.03 + this.params.angularJitter * 0.09),
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 10 Redesigned Zhu Yingchun 《设计诗》 Glyph-Morphing + Physics Effects
  // ---------------------------------------------------------------------------

  /** 1. 《墨散溶解》: Dissolve real stroke ink pixels into drifting sand/ink while fading & blurring */
  private stepPoetryDissolve(dtSec: number): void {
    if (this.elapsed < this.params.delay) return;
    const rate = 0.28 + this.params.cohesion * 0.52;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.32);
      }
      if (!g.released) continue;

      if (g.dissolve < 1) {
        g.dissolve = Math.min(1, g.dissolve + dtSec * rate);
        g.opacity = Math.max(0.05, 1 - g.dissolve * 0.95);
        g.blur = Math.min(1, g.dissolve * 1.15);
        g.scaleX = 1 + g.dissolve * 0.14;
        g.scaleY = 1 + g.dissolve * 0.14;

        // Once completely dissolved into dust, disable collision solver on invisible ghost body!
        if (g.dissolve >= 0.96 && g.body.collisionFilter.mask !== 0) {
          g.body.collisionFilter.mask = 0;
          Matter.Sleeping.set(g.body, true);
        }

        // Emit real ink grains directly from the glyph's sampled stroke pixels!
        if (g.inkSamples && g.inkSamples.length > 0) {
          const totalPts = g.inkSamples.length >> 1;
          const targetEmitted = Math.floor(g.dissolve * totalPts);
          const cos = Math.cos(g.body.angle);
          const sin = Math.sin(g.body.angle);
          const bx = g.body.position.x;
          const by = g.body.position.y;
          const bvx = g.body.velocity.x * 0.45;
          const bvy = g.body.velocity.y * 0.45;

          while (g.inkEmitCursor < targetEmitted) {
            const idx = g.inkEmitCursor++ * 2;
            const lx = g.inkSamples[idx];
            const ly = g.inkSamples[idx + 1];
            const wx = bx + lx * cos - ly * sin;
            const wy = by + lx * sin + ly * cos;
            this.particles.spawnInkGrain(
              wx,
              wy,
              bvx + (Math.random() - 0.35) * (1.2 + this.params.impulse * 1.4),
              bvy + (Math.random() - 0.5) * 1.1,
              2.2 + Math.random() * 2.2,
              0.78,
              2.2 + Math.random() * 2.0,
              0.65,
              0,
            );
          }
        }
      }
    }
  }

  /** 2. 《景深呼吸》: 2.5D Z-depth breathing — glyphs drift closer (large soft bokeh) & farther (small haze), snapping sharp through the focal plane */
  private stepPoetryDepthBreathe(dtSec: number): void {
    if (this.elapsed < this.params.delay) return;
    const t = this.elapsed - this.params.delay;
    const speed = 1.05 + this.params.impulse * 0.65;
    const blurGain = 0.78 + this.params.cohesion * 0.72;
    const focalZ =
      this.pointer.moved && this.pointer.inside
        ? ((this.pointer.y / Math.max(1, this.height)) * 2 - 1) * 0.85
        : Math.sin(t * 0.55) * 0.22;

    const marginX = 90;
    const marginY = 85;
    const cx = this.width * 0.5;
    const cy = this.height * 0.48;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0);
        const angle = Math.random() * Math.PI * 2;
        const spd = 0.25 + Math.random() * (0.65 + this.params.impulse * 0.9);
        _vec.x = Math.cos(angle) * spd;
        _vec.y = Math.sin(angle) * spd;
        Matter.Body.setVelocity(g.body, _vec);
        Matter.Body.setAngularVelocity(
          g.body,
          (Math.random() - 0.5) * (0.015 + this.params.angularJitter * 0.045),
        );
      }
      if (!g.released) continue;
      if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);

      const ramp = Math.min(1, (this.elapsed - g.releasedAt) / 0.85);
      const targetZ =
        (Math.sin(t * speed + g.zPhase) * 0.72 +
          Math.sin(t * speed * 0.47 + g.zPhase * 1.85) * 0.28) *
        ramp;

      // Real spring-damped Z-depth physics so collisions/blasts kick Z naturally
      g.vz += (targetZ - g.z) * 5.2 * dtSec;
      g.vz *= Math.pow(0.91, dtSec * 60);
      g.z = Math.max(-1.05, Math.min(1.05, g.z + g.vz * dtSec));

      // Perspective size: near screen (+z) looms larger; deep background (-z) shrinks
      const persp = Math.max(0.56, Math.min(1.68, 1 + g.z * 0.48));
      g.scaleX = persp;
      g.scaleY = persp;

      // Optical depth-of-field: crisp at focalZ, progressive 3-tier bokeh blur away from it
      const zDist = Math.abs(g.z - focalZ);
      const targetBlur = Math.min(1, Math.max(0, (zDist - 0.14) * 1.18 * blurGain));
      g.blur += (targetBlur - g.blur) * 0.18;

      const backFade = g.z < 0 ? -g.z * 0.22 : 0;
      const targetOp = Math.max(0.18, Math.min(1, 1 - g.blur * 0.56 - backFade));
      g.opacity += (targetOp - g.opacity) * 0.18;

      // Gentle buoyant drift + soft stage-centering force so glyphs stay gracefully in frame
      const bx = g.body.position.x;
      const by = g.body.position.y;
      let fx = Math.sin(t * 1.1 + g.zPhase) * 0.00028 * g.body.mass;
      let fy = Math.cos(t * 0.9 + g.zPhase * 1.3) * 0.00024 * g.body.mass;
      if (bx < marginX || bx > this.width - marginX) {
        fx += (cx - bx) * 0.000008 * g.body.mass;
      }
      if (by < marginY || by > this.height - marginY) {
        fy += (cy - by) * 0.000008 * g.body.mass;
      }
      _vec.x = fx;
      _vec.y = fy;
      Matter.Body.applyForce(g.body, g.body.position, _vec);
    }
  }

  /** 3. 《焦面扫掠》: Cinema rack-focus wave sweeping back and forth across drifting glyphs */
  private stepPoetryFocusWave(): void {
    if (this.elapsed < this.params.delay) return;
    const t = this.elapsed - this.params.delay;
    const sweepSpeed = 0.92 + this.params.impulse * 0.45;
    this.focusWaveX = this.pointer.down
      ? this.pointer.x
      : this.width * (0.5 + 0.42 * Math.sin(t * sweepSpeed - Math.PI * 0.5));

    const sharpHalf = 64 + (1 - this.params.cohesion) * 58;
    const falloff = Math.max(70, 235 - this.params.cohesion * 95);
    const halfH = this.height * 0.5;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0);
        const angle = Math.random() * Math.PI * 2;
        const spd = 0.35 + Math.random() * (0.75 + this.params.impulse * 1.15);
        _vec.x = Math.cos(angle) * spd;
        _vec.y = Math.sin(angle) * spd - 0.15;
        Matter.Body.setVelocity(g.body, _vec);
        Matter.Body.setAngularVelocity(
          g.body,
          (Math.random() - 0.5) * (0.02 + this.params.angularJitter * 0.07),
        );
      }
      if (!g.released) continue;
      if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);

      // Soft ambient float so glyphs keep shifting gently through the sweeping focal band
      const drift = Math.sin(t * 1.2 + g.token.id * 0.85) * 0.00024 * g.body.mass;
      _vec.x = drift;
      _vec.y = Math.cos(t * 1.05 + g.token.id * 0.65) * 0.00018 * g.body.mass;
      Matter.Body.applyForce(g.body, g.body.position, _vec);

      // Diagonal cinema rack-focus band
      const planeDist = Math.abs(
        g.body.position.x - this.focusWaveX + (g.body.position.y - halfH) * 0.22,
      );
      const targetBlur = Math.max(0, Math.min(1, (planeDist - sharpHalf) / falloff));
      g.blur += (targetBlur - g.blur) * 0.2;
      const targetOp = Math.max(0.18, 1 - g.blur * 0.68);
      g.opacity += (targetOp - g.opacity) * 0.2;
      const bokehScale = 1 + g.blur * 0.14;
      g.scaleX = bokehScale;
      g.scaleY = bokehScale;
    }
  }

  /** 4. 《纵深散落》: 2.5D forward/backward Z-depth plunge — half zoom into soft foreground bokeh, half recede deep into distant haze */
  private stepPoetryZTumble(dtSec: number): void {
    if (this.elapsed < this.params.delay) return;
    const zDamp = Math.pow(0.955, dtSec * 60);
    const blurGain = 0.88 + this.params.cohesion * 0.7;
    const focalZ =
      this.pointer.moved && this.pointer.inside
        ? ((this.pointer.y / Math.max(1, this.height)) * 2 - 1) * 0.78
        : 0;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.45);
        // Distribute across foreground (+), midground focal (~0), and deep background (-)
        const bucket = (g.token.id + g.token.row) % 5;
        const zImpulse =
          bucket === 0
            ? (Math.random() - 0.5) * 0.45 // ~20% stay near crisp focal plane
            : bucket % 2 === 1
              ? 1.55 + Math.random() * (1.25 + this.params.impulse * 1.2) // plunge toward camera!
              : -(1.45 + Math.random() * (1.15 + this.params.impulse * 1.1)); // fall deep away!
        g.vz = zImpulse;
        _vec.x = g.body.velocity.x + (Math.random() - 0.5) * (1.4 + this.params.impulse * 1.8);
        _vec.y = g.body.velocity.y - (zImpulse > 0 ? 1.1 : 0.45);
        Matter.Body.setVelocity(g.body, _vec);
      }
      if (!g.released) continue;

      g.vz *= zDamp;
      g.z = Math.max(-0.95, Math.min(1.0, g.z + g.vz * dtSec));

      const persp = g.z >= 0 ? 1 + g.z * 0.64 : 1 + g.z * 0.46;
      g.scaleX = persp;
      g.scaleY = persp;

      const zDist = Math.abs(g.z - focalZ);
      const targetBlur = Math.min(1, Math.max(0, (zDist - 0.12) * 1.08 * blurGain));
      g.blur += (targetBlur - g.blur) * 0.16;

      const backFade = g.z < 0 ? -g.z * 0.26 : 0;
      const targetOp = Math.max(0.2, Math.min(1, 1 - g.blur * 0.52 - backFade));
      g.opacity += (targetOp - g.opacity) * 0.16;
    }
  }

  /** 5. 《焚字成灰》: Fire spreads across letters, igniting incandescent embers, convective updraft & drifting ash */
  private stepPoetryBurn(dtSec: number): void {
    const rate = 0.24 + this.params.cohesion * 0.48;
    const t = this.elapsed;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.ignited && this.elapsed >= g.releaseTime) {
        g.ignited = true;
      }
      if (!g.ignited) continue;

      if (g.burn < 1) {
        g.burn = Math.min(1, g.burn + dtSec * rate);

        // Detach once heat chars the paper bond
        if (!g.released && g.burn >= 0.26) {
          this.releaseGlyph(g, 0.18);
          _vec.x = (Math.random() - 0.5) * (0.9 + this.params.impulse * 1.2);
          _vec.y = -(0.7 + this.params.impulse * 0.85);
          Matter.Body.setVelocity(g.body, _vec);
        }

        // Real thermal buoyancy updraft & heat-curl while actively burning!
        if (g.released && !g.body.isSleeping && g.burn < 0.8) {
          const heat = Math.sin(Math.min(1, g.burn / 0.8) * Math.PI);
          const updraft = (0.00145 + this.params.cohesion * 0.00175) * heat * g.body.mass;
          const swirl = Math.sin(t * 6.4 + g.token.id * 1.37) * 0.00065 * heat * g.body.mass;
          _vec.x = swirl;
          _vec.y = -updraft;
          Matter.Body.applyForce(g.body, g.body.position, _vec);
        }

        // Subtle curling contraction & fade as embers cool into weightless ash
        const shrink = Math.max(0.84, 1 - g.burn * 0.15);
        g.scaleX = shrink;
        g.scaleY = shrink;
        if (g.burn > 0.58) {
          g.opacity = Math.max(0.06, 1 - ((g.burn - 0.58) / 0.42) * 0.94);
        } else {
          g.opacity = 1;
        }

        // Disable collision solver once completely burnt away into floating ash
        if (g.burn >= 0.96 && g.body.collisionFilter.mask !== 0) {
          g.body.collisionFilter.mask = 0;
          Matter.Sleeping.set(g.body, true);
        }

        // Emit incandescent embers (vermilion & amber-gold) and rising ash/smoke directly from stroke pixels!
        if (g.inkSamples && g.inkSamples.length > 0) {
          const totalPts = g.inkSamples.length >> 1;
          const targetEmitted = Math.floor(g.burn * totalPts);
          const cos = Math.cos(g.body.angle);
          const sin = Math.sin(g.body.angle);
          const bx = g.body.position.x;
          const by = g.body.position.y;
          const bvx = g.body.velocity.x * 0.3;
          const bvy = g.body.velocity.y * 0.25;

          while (g.inkEmitCursor < targetEmitted) {
            const idx = g.inkEmitCursor++ * 2;
            const lx = g.inkSamples[idx];
            const ly = g.inkSamples[idx + 1];
            const wx = bx + lx * cos - ly * sin;
            const wy = by + lx * sin + ly * cos;
            const isAshPhase = g.burn > 0.64;

            if (isAshPhase) {
              // Delicate floating burnt-ash flakes + trailing ember spark
              const tone: 2 | 4 = Math.random() < 0.22 ? 2 : 4;
              this.particles.spawnInkGrain(
                wx,
                wy,
                bvx + (Math.random() - 0.5) * 1.4,
                bvy - 0.45 - Math.random() * 0.9,
                2.0 + Math.random() * 2.2,
                tone === 2 ? 0.85 : 0.62,
                1.8 + Math.random() * 1.8,
                tone === 2 ? -0.65 : -0.18 + Math.random() * 0.35,
                tone,
              );
            } else {
              // Hot rising vermilion & amber-gold flame sparks!
              const sparkTone: 2 | 3 = Math.random() < 0.48 ? 3 : 2;
              this.particles.spawnInkGrain(
                wx,
                wy,
                bvx + (Math.random() - 0.5) * (1.2 + this.params.impulse * 1.1),
                bvy - (1.0 + Math.random() * 1.8),
                sparkTone === 3 ? 1.8 + Math.random() * 1.6 : 2.3 + Math.random() * 2.0,
                0.92,
                0.85 + Math.random() * 1.15,
                -(0.72 + Math.random() * 0.65),
                sparkTone,
              );
              // Accompanying wisp of warm smoke
              if (Math.random() < 0.38) {
                this.particles.spawnInkGrain(
                  wx,
                  wy - 4,
                  bvx + (Math.random() - 0.5) * 0.8,
                  bvy - (0.6 + Math.random() * 0.9),
                  3.2 + Math.random() * 2.6,
                  0.32,
                  1.4 + Math.random() * 1.2,
                  -0.38,
                  4,
                );
              }
            }
          }
        }
      }
    }
  }

  private igniteNear(x: number, y: number): void {
    const rSq = 98 * 98;
    let sparked = false;
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered || g.burn > 0.9) continue;
      const dx = g.body.position.x - x;
      const dy = g.body.position.y - y;
      if (dx * dx + dy * dy <= rSq) {
        if (!g.ignited) {
          g.ignited = true;
          sparked = true;
        }
      }
    }
    if (sparked) {
      this.wakeAll();
      for (let s = 0; s < 6; s++) {
        this.particles.spawnInkGrain(
          x + (Math.random() - 0.5) * 18,
          y + (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 2.2,
          -(1.1 + Math.random() * 1.8),
          2.0 + Math.random() * 1.6,
          0.95,
          0.7 + Math.random() * 0.7,
          -0.95,
          s % 2 === 0 ? 3 : 2,
        );
      }
    }
  }

  /** 3. 《拆字碎裂》: Instant zero-stall split using shards pre-sliced at rebuild()! */
  private stepPoetryFracture(): void {
    if (this.elapsed < this.params.delay) return;

    const currentLen = this.glyphs.length;

    for (let i = 0; i < currentLen; i++) {
      const g = this.glyphs[i];
      if (g.isShard || g.shattered) continue;
      if (this.elapsed < g.releaseTime) continue;

      g.shattered = true;
      g.released = true;
      g.releasedAt = this.elapsed;

      const shards = g.preSlicedShards;
      if (shards && shards.length >= 2) {
        Matter.World.remove(this.world, g.body);
        this.bodyMap.delete(g.body.id);

        const px = g.body.position.x;
        const py = g.body.position.y;
        const burst = 1.6 + this.params.impulse * 3.2;

        for (let s = 0; s < shards.length; s++) {
          const spec = shards[s];
          const sx = px + spec.offsetX;
          const sy = py + spec.offsetY;
          const shardBody = Matter.Bodies.rectangle(sx, sy, spec.width, spec.height, {
            isStatic: false,
            restitution: this.params.restitution,
            friction: this.params.friction,
            frictionAir: this.params.frictionAir,
            density: 0.0022,
            sleepThreshold: 45,
            chamfer: { radius: 2 },
            label: `shard:${g.token.id}:${s}`,
          });

          const dist = Math.max(4, Math.sqrt(spec.offsetX * spec.offsetX + spec.offsetY * spec.offsetY));
          _vec.x = (spec.offsetX / dist) * burst + (Math.random() - 0.5) * 1.8;
          _vec.y = (spec.offsetY / dist) * burst - 0.8 + (Math.random() - 0.5) * 1.2;
          Matter.Body.setVelocity(shardBody, _vec);
          Matter.Body.setAngularVelocity(
            shardBody,
            (Math.random() - 0.5) * (0.14 + this.params.angularJitter * 0.34),
          );

          const shardEntity: GlyphEntity = {
            token: { ...g.token, width: spec.width, height: spec.height },
            body: shardBody,
            color: INK_COLOR,
            sprite: spec.sprite,
            blurSoftSprite: null,
            blurHeavySprite: null,
            blurDeepSprite: null,
            emberSprite: null,
            ashSprite: null,
            sepiaSprite: null,
            darkSprite: null,
            darkBlurSprite: null,
            preSlicedShards: null,
            inkSamples: null,
            inkEmitCursor: 0,
            releaseTime: g.releaseTime,
            released: true,
            releasedAt: this.elapsed,
            baseMass: shardBody.mass,
            isShard: true,
            shattered: false,
            prevX: sx,
            prevY: sy,
            prevAngle: 0,
            shakeOffsetX: 0,
            shakeOffsetY: 0,
            shakeAngle: 0,
            opacity: 1,
            blur: 0,
            sepia: 0,
            scaleX: 1,
            scaleY: 1,
            z: 0,
            vz: 0,
            zPhase: 0,
            dissolve: 0,
            wetness: 0,
            burn: 0,
            ignited: false,
          };

          Matter.World.add(this.world, shardBody);
          this.glyphs.push(shardEntity);
          this.bodies.push(shardBody);
          this.bodyMap.set(shardBody.id, shardEntity);
        }

        if (this.params.showDust) {
          this.particles.spawnDustBurst(px, py, 5, 2.4);
        }
      } else {
        g.shattered = false;
        this.releaseGlyph(g, 0.85);
      }
    }
  }

  /** 4. 《雾化失焦》: Depth-of-field progressive blur & fading; cursor acts as a live focus lens */
  private stepPoetryMistBlur(): void {
    if (this.elapsed < this.params.delay) return;
    const focusX = this.pointer.moved ? this.pointer.x : this.width * 0.5;
    const focusY = this.pointer.moved ? this.pointer.y : this.height * 0.45;
    const blurGain = 0.65 + this.params.cohesion * 0.85;
    const t = this.elapsed - this.params.delay;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0);
        const angle = Math.random() * Math.PI * 2;
        const spd = 0.4 + Math.random() * (0.9 + this.params.impulse * 1.4);
        Matter.Body.setVelocity(g.body, { x: Math.cos(angle) * spd, y: Math.sin(angle) * spd });
        Matter.Body.setAngularVelocity(
          g.body,
          (Math.random() - 0.5) * (0.02 + this.params.angularJitter * 0.06),
        );
      }
      if (!g.released) continue;
      if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);

      // Gentle buoyant mist drift (zero-GC scratch vector + fast sqrt)
      const drift = Math.sin(t * 1.4 + g.token.id * 0.7) * 0.00035 * g.body.mass;
      _vec.x = drift;
      _vec.y = -drift * 0.6;
      Matter.Body.applyForce(g.body, g.body.position, _vec);

      const dx = g.body.position.x - focusX;
      const dy = g.body.position.y - focusY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const focusNorm = Math.max(0, Math.min(1, (dist - 85) / 280));
      const targetBlur = Math.min(1, focusNorm * blurGain);
      g.blur += (targetBlur - g.blur) * 0.14;
      g.opacity += (Math.max(0.18, 1 - g.blur * 0.72) - g.opacity) * 0.14;
      const bokehScale = 1 + g.blur * 0.16;
      g.scaleX = bokehScale;
      g.scaleY = bokehScale;
    }
  }

  /** 6. 《淋雨褪色》: Continuous rain washes ink lighter, stretches glyphs vertically, and drips ink */
  private stepPoetryRainFade(dtSec: number): void {
    if (this.elapsed < this.params.delay) return;
    const washRate = 0.14 + this.params.cohesion * 0.28;

    // Ambient falling rain streaks across the stage
    if (Math.random() < 0.65) {
      const rx = Math.random() * this.width;
      const ry = Math.random() * this.height * 0.7;
      this.particles.spawnTrail(rx, ry, rx - 3, ry + 18, 0.18);
    }

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.3);
      }

      const rainHit = g.released || this.elapsed >= g.releaseTime - 0.65;
      if (!rainHit) continue;

      g.wetness = Math.min(1, g.wetness + dtSec * washRate);
      // Ink washes progressively lighter & slightly blurry/vertically stretched as water runs down
      g.opacity = Math.max(0.08, 1 - g.wetness * 0.88);
      g.blur = Math.min(0.65, g.wetness * 0.6);
      g.scaleY = 1 + g.wetness * 0.2;
      g.scaleX = 1 - g.wetness * 0.08;

      // Drip watery ink droplets from the bottom edge of wet glyphs
      if (g.wetness < 0.92 && Math.random() < 0.06 + this.params.cohesion * 0.08) {
        const px = g.body.position.x + (Math.random() - 0.5) * g.token.width * 0.7;
        const py = g.body.position.y + g.token.height * 0.42;
        this.particles.spawnInkGrain(
          px,
          py,
          (Math.random() - 0.5) * 0.4,
          1.4 + Math.random() * 1.8,
          2.0 + Math.random() * 1.8,
          Math.max(0.15, g.opacity * 0.8),
          1.5 + Math.random() * 1.2,
          1.0,
          0,
        );
      }
    }
  }

  /** 8. 《停电明暗》: Blackout + optical darkness/blur outside flashlight beam */
  private stepPoetryPowerOut(): void {
    if (this.elapsed < this.params.delay) return;
    if (!this.powerOutStarted) {
      this.powerOutStarted = true;
      this.dirty = true;
    }

    const fx = this.pointer.moved
      ? this.pointer.x
      : this.width * 0.5 + Math.sin(this.elapsed * 0.9) * 140;
    const fy = this.pointer.moved ? this.pointer.y : Math.min(this.height - 130, this.height * 0.78);

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.78);
      }
      // Characters far from the flashlight become dimmer & blurrier in the dark!
      const dx = g.body.position.x - fx;
      const dy = g.body.position.y - fy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const darkFactor = Math.max(0, Math.min(1, (dist - 70) / 210));
      g.blur = darkFactor * 0.85;
      g.opacity = 1 - darkFactor * 0.78;
    }
  }

  /** 9. 《镜水融影》: Crisp top glyphs fade when soaked on bounce; bottom reflection blurs with water depth */
  private stepPoetryMirrorMelt(dtSec: number): void {
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.55);
      }
      if (g.wetness > 0) {
        // Soaked letters fade lighter & slightly soften
        g.opacity = Math.max(0.28, 1 - g.wetness * 0.62);
        g.blur = Math.min(0.42, g.wetness * 0.38);
        // Subtle seepage while resting right on the water line
        if (g.body.position.y > this.mirrorY - g.token.height * 0.85) {
          g.wetness = Math.min(1, g.wetness + dtSec * 0.08);
        }
      }
    }
  }

  /** 10. 《秋风枯散》: Leaf-flutter wind + sepia aging + edge erosion crumbs + gentle fade */
  private stepPoetryAutumnFade(dtSec: number): void {
    if (this.elapsed < this.params.delay) return;
    const t = this.elapsed - this.params.delay;
    const gust = 0.65 + 0.55 * Math.sin(t * 2.3) + 0.35 * Math.sin(t * 5.7 + 0.9);
    const windPower = (0.0014 + this.params.impulse * 0.0018) * gust;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.3);
        Matter.Body.setVelocity(g.body, {
          x: 1.8 + this.params.impulse * 2.6 + Math.random() * 1.4,
          y: -0.6 - Math.random() * 1.1,
        });
        Matter.Body.setAngularVelocity(
          g.body,
          (Math.random() - 0.5) * (0.06 + this.params.angularJitter * 0.14),
        );
      }
      if (!g.released) continue;

      // Progressive autumn aging: black ink -> warm dried sepia -> faded & slightly blurred
      g.sepia = Math.min(1, g.sepia + dtSec * (0.35 + this.params.cohesion * 0.45));
      g.opacity = Math.max(0.32, 1 - g.sepia * 0.52);
      g.blur = Math.min(0.45, g.sepia * 0.36);

      if (!g.body.isSleeping && g.body.position.y < this.height - 90) {
        const a = g.body.angle;
        const flutter = Math.sin(t * 4.2 + g.token.id * 0.9);
        const liftX = Math.sin(2 * a) * 0.0009 * g.body.mass;
        const liftY =
          -Math.abs(Math.cos(a)) * Math.max(0, g.body.velocity.y) * 0.00045 * g.body.mass;
        Matter.Body.applyForce(g.body, g.body.position, {
          x: windPower * g.body.mass + liftX,
          y: liftY + flutter * 0.0004 * g.body.mass,
        });

        // Shed dry sepia leaf crumbs from real stroke positions while drifting!
        if (g.inkSamples && g.inkSamples.length > 0 && Math.random() < 0.14) {
          const totalPts = g.inkSamples.length >> 1;
          const pick = Math.floor(Math.random() * totalPts) * 2;
          const cos = Math.cos(a);
          const sin = Math.sin(a);
          const lx = g.inkSamples[pick];
          const ly = g.inkSamples[pick + 1];
          this.particles.spawnInkGrain(
            g.body.position.x + lx * cos - ly * sin,
            g.body.position.y + lx * sin + ly * cos,
            g.body.velocity.x * 0.6 + 0.8 + Math.random() * 1.4,
            g.body.velocity.y * 0.4 + (Math.random() - 0.5) * 0.8,
            2.2 + Math.random() * 2.0,
            0.7,
            1.6 + Math.random() * 1.4,
            0.38,
            1, // warm sepia tone!
          );
        }
      }
    }
  }

  private applyPointerRepelField(): void {
    const radius = 155;
    const radiusSq = radius * radius;
    const strength = 0.0085 + this.params.impulse * 0.0055;
    const px = this.pointer.x;
    const py = this.pointer.y;

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      const dx = g.body.position.x - px;
      const dy = g.body.position.y - py;
      const distSq = dx * dx + dy * dy;
      if (distSq > radiusSq || distSq < 1) continue;

      if (g.body.isStatic && this.elapsed >= this.params.delay * 0.5) {
        this.releaseGlyph(g, 0.1);
      }
      if (g.body.isStatic) continue;
      if (g.body.isSleeping) Matter.Sleeping.set(g.body, false);

      const dist = Math.sqrt(distSq);
      const falloff = 1 - dist / radius;
      const f = (strength * falloff * g.body.mass) / dist;
      Matter.Body.applyForce(g.body, g.body.position, { x: dx * f, y: dy * f });
    }
  }

  private stepVisualEffects(dtSec: number): void {
    const floorSurface =
      this.params.effect === 'poetry-mirror-melt' ? this.mirrorY : this.height - FLOOR_MARGIN;
    this.particles.step(
      dtSec,
      this.engine.gravity.x,
      this.engine.gravity.y,
      floorSurface,
      this.params.hasFloor || this.params.effect === 'poetry-mirror-melt',
    );

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += r.speed * dtSec;
      r.alpha = Math.max(0, 1 - r.radius / r.maxRadius) * (r.elliptical ? 0.42 : 0.65);
      if (r.radius >= r.maxRadius) {
        const last = this.rings.length - 1;
        if (i !== last) this.rings[i] = this.rings[last];
        this.rings.pop();
      }
    }
  }

  private checkSettled(dtSec: number): void {
    const n = this.glyphs.length;
    if (n === 0) return;

    if (CONTINUOUS_MODES.has(this.params.effect)) {
      this.allAsleep = false;
      this.settledTime = 0;
      return;
    }

    let allDone = true;
    let activeCount = 0;
    let sleeping = 0;
    let maxSpeedSq = 0;
    let allOutOfBounds = true;

    for (let i = 0; i < n; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      activeCount++;
      if (!g.released) {
        allDone = false;
        break;
      }
      if (g.body.isSleeping || g.body.isStatic) {
        sleeping++;
      } else {
        const vx = g.body.velocity.x;
        const vy = g.body.velocity.y;
        const spdSq = vx * vx + vy * vy + g.body.angularVelocity * g.body.angularVelocity * 144;
        if (spdSq > maxSpeedSq) maxSpeedSq = spdSq;
      }
      if (g.body.position.y < this.height + 180) {
        allOutOfBounds = false;
      }
    }

    if (!allDone || activeCount === 0) {
      this.allAsleep = false;
      this.settledTime = 0;
      return;
    }

    this.allAsleep = sleeping === activeCount || allOutOfBounds;

    if (this.allAsleep || maxSpeedSq < 0.032) {
      this.settledTime += dtSec;
      if (this.params.autoReplay && this.settledTime > 2.2) {
        this.rebuild();
      }
    } else {
      this.settledTime = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 10x Multi-Variant GPU Sprite-Atlas Renderer
  // ---------------------------------------------------------------------------

  private render(): void {
    const ctx = this.ctx;
    const dpr = this.dpr;
    const w = this.width;
    const h = this.height;
    const effect = this.params.effect;
    const isDark = effect === 'poetry-power-out' && this.powerOutStarted;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Opaque warm archival paper fill
    ctx.fillStyle = isDark ? DARK_BG : PAPER_BG;
    ctx.fillRect(0, 0, w, h);

    // 2. Ambient stage guides
    if (effect === 'gravity-vortex' && this.elapsed >= this.params.delay && !this.vortexReleased) {
      this.renderVortexField(ctx);
    }

    if (effect === 'poetry-mirror-melt') {
      this.renderMirrorSurface(ctx);
    }

    if (effect === 'poetry-mist-blur' && this.elapsed >= this.params.delay) {
      this.renderFocusLensRing(ctx);
    }

    if (effect === 'poetry-focus-wave' && this.elapsed >= this.params.delay) {
      this.renderFocusWaveGuide(ctx);
    }

    // 3. Shockwave & mirror ripple rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const rgb = r.colorRgb ?? '200, 75, 49';
      ctx.beginPath();
      if (r.elliptical) {
        ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.22, 0, 0, Math.PI * 2);
      } else {
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      }
      ctx.strokeStyle = `rgba(${rgb}, ${r.alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 2.2 * (1 - r.radius / r.maxRadius));
      ctx.stroke();
    }

    // 4. Hanging cords / strained mortar / domino shelves
    if (effect === 'hanging-snap') {
      this.renderCords(ctx);
    }
    if (effect === 'wall-collapse' && this.mortarLinks.length > 0 && !this.params.showDebug) {
      this.renderStrainedMortar(ctx);
    }
    if (effect === 'domino-chain' && this.rowShelves.length > 0 && !this.params.showDebug) {
      this.renderDominoShelves(ctx);
    }

    // 5. Repel cursor field indicator
    if (this.params.pointerMode === 'repel' && this.pointer.inside) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.pointer.x, this.pointer.y, 155, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(243, 241, 235, 0.25)' : 'rgba(200, 75, 49, 0.16)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // 6. Zero-GC batched rain streaks, dust, and dissolved ink grains
    if (this.particles.trailCount > 0) {
      this.particles.renderTrails(ctx, isDark ? '243, 241, 235' : '92, 88, 82');
    }
    if (this.params.showDust && this.particles.dustCount > 0) {
      this.particles.renderDust(ctx, isDark);
    }
    if (this.particles.inkCount > 0) {
      this.particles.renderInk(ctx, isDark);
    }

    // 7. Water-depth blurred reflection pass for 《镜水融影》
    if (effect === 'poetry-mirror-melt') {
      this.renderMirrorReflectionPass(ctx);
    }

    // 8. Main morphing glyph pass (pre-baked GPU blur/bold/sepia sprites, zero ctx.filter!)
    this.renderGlyphPass(ctx, isDark);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;

    // 9. Blackout flashlight beam for 《停电明暗》
    if (isDark) {
      this.renderBlackoutFlashlight(ctx);
    }

    // 10. Active drag tether
    if (this.dragConstraint && this.dragConstraint.bodyB) {
      const b = this.dragConstraint.bodyB;
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);
      const bx = b.position.x + this.dragConstraint.pointB.x * cos - this.dragConstraint.pointB.y * sin;
      const by = b.position.y + this.dragConstraint.pointB.x * sin + this.dragConstraint.pointB.y * cos;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.dragConstraint.pointA.x, this.dragConstraint.pointA.y);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = ACCENT_COLOR;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = ACCENT_COLOR;
      ctx.fill();
      ctx.restore();
    }

    // 11. Physics debug overlay
    if (this.params.showDebug) {
      this.renderPhysicsDebug(ctx);
    }
  }

  private blitSprite(ctx: CanvasRenderingContext2D, sprite: GlyphSprite, alpha: number): void {
    if (alpha <= 0.015) return;
    const src = this.atlas.getSource(sprite.pageIndex);
    if (!src) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      src,
      sprite.sx,
      sprite.sy,
      sprite.sw,
      sprite.sh,
      sprite.dx,
      sprite.dy,
      sprite.dw,
      sprite.dh,
    );
  }

  private renderGlyphPass(ctx: CanvasRenderingContext2D, isDark: boolean): void {
    const glyphs = this.glyphs;
    const dpr = this.dpr;
    const n = glyphs.length;
    const atlasSupported = this.atlas.isSupported;
    const alphaT = this.interpAlpha;
    const invAlphaT = 1 - alphaT;

    let fallbackFont = '';
    let fallbackColor = '';
    let lastAlpha = -1;

    const blitFast = (sp: GlyphSprite, a: number) => {
      if (a <= 0.015) return;
      const src = this.atlas.getSource(sp.pageIndex);
      if (!src) return;
      if (Math.abs(a - lastAlpha) > 0.008) {
        ctx.globalAlpha = a;
        lastAlpha = a;
      }
      ctx.drawImage(src, sp.sx, sp.sy, sp.sw, sp.sh, sp.dx, sp.dy, sp.dw, sp.dh);
    };

    const sortByZ =
      this.params.effect === 'poetry-depth-breathe' || this.params.effect === 'poetry-z-tumble';

    if (sortByZ) {
      if (this.renderOrder.length < n) {
        this.renderOrder = new Int32Array(Math.max(64, n * 2));
      }
      const order = this.renderOrder;
      for (let i = 0; i < n; i++) order[i] = i;
      // Fast O(n) zero-GC insertion sort on ascending Z (far back first, foreground bokeh on top)
      for (let i = 1; i < n; i++) {
        const keyIdx = order[i];
        const keyZ = glyphs[keyIdx].z;
        let j = i - 1;
        while (j >= 0 && glyphs[order[j]].z > keyZ) {
          order[j + 1] = order[j];
          j--;
        }
        order[j + 1] = keyIdx;
      }
    }

    for (let idx = 0; idx < n; idx++) {
      const g = glyphs[sortByZ ? this.renderOrder[idx] : idx];
      if (g.shattered || g.opacity <= 0.015) continue;

      const isMoving = !g.body.isStatic && !g.body.isSleeping && alphaT < 0.999;
      const gx =
        (isMoving ? g.prevX * invAlphaT + g.body.position.x * alphaT : g.body.position.x) +
        g.shakeOffsetX;
      const gy =
        (isMoving ? g.prevY * invAlphaT + g.body.position.y * alphaT : g.body.position.y) +
        g.shakeOffsetY;
      if (gy > this.height + 220 || gy < -240 || gx < -240 || gx > this.width + 240) continue;

      const angle =
        (isMoving ? g.prevAngle * invAlphaT + g.body.angle * alphaT : g.body.angle) +
        g.shakeAngle;

      // Fast-path angle === 0 skips both Math.cos & Math.sin!
      const sx = g.scaleX * dpr;
      const sy = g.scaleY * dpr;
      let m11: number;
      let m12: number;
      let m21: number;
      let m22: number;
      if (angle === 0) {
        m11 = sx;
        m12 = 0;
        m21 = 0;
        m22 = sy;
      } else {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        m11 = cos * sx;
        m12 = sin * sx;
        m21 = -sin * sy;
        m22 = cos * sy;
      }

      ctx.setTransform(m11, m12, m21, m22, gx * dpr, gy * dpr);

      const baseSp = isDark ? g.darkSprite ?? g.sprite : g.sprite;
      if (atlasSupported && baseSp) {
        const op = g.opacity;

        if (isDark) {
          const b = g.blur;
          if (b > 0.92 && g.darkBlurSprite) {
            blitFast(g.darkBlurSprite, op);
          } else if (b > 0.06 && g.darkBlurSprite) {
            blitFast(baseSp, op * (1 - b * 0.85));
            blitFast(g.darkBlurSprite, op * b);
          } else {
            blitFast(baseSp, op);
          }
          continue;
        }

        // Combustion crossfade: ink -> incandescent ember -> fragile burnt ash
        if (g.burn > 0.02 && g.emberSprite && g.ashSprite) {
          const burn = g.burn;
          if (burn < 0.42) {
            const t = burn / 0.42;
            blitFast(baseSp, op * (1 - t * 0.72));
            blitFast(g.emberSprite, op * t);
          } else if (burn < 0.78) {
            const t = (burn - 0.42) / 0.36;
            blitFast(g.emberSprite, op * (1 - t));
            blitFast(g.ashSprite, op * t);
          } else {
            blitFast(g.ashSprite, op);
          }
          continue;
        }

        if (g.sepia > 0.06 && g.sepiaSprite) {
          if (g.sepia > 0.92 && g.blur < 0.08) {
            blitFast(g.sepiaSprite, op);
          } else {
            blitFast(baseSp, op * (1 - g.sepia) * (1 - g.blur * 0.5));
            blitFast(g.sepiaSprite, op * g.sepia * (1 - g.blur * 0.45));
            if (g.blur > 0.1 && g.blurSoftSprite) {
              blitFast(g.blurSoftSprite, op * g.blur * 0.55);
            }
          }
          continue;
        }

        // 3-tier optical bokeh crossfade (normal -> blurSoft -> blurHeavy -> blurDeep)
        // with single-blit snapping at extremes to minimize GPU alpha overdraw!
        const b = g.blur;
        if (b <= 0.05) {
          blitFast(baseSp, op);
        } else if (g.blurDeepSprite) {
          if (b >= 0.94) {
            blitFast(g.blurDeepSprite, op);
          } else if (b < 0.34) {
            const t = b / 0.34;
            blitFast(baseSp, op * (1 - t));
            if (g.blurSoftSprite) blitFast(g.blurSoftSprite, op * t);
          } else if (b < 0.68) {
            const t = (b - 0.34) / 0.34;
            if (g.blurSoftSprite) blitFast(g.blurSoftSprite, op * (1 - t));
            if (g.blurHeavySprite) blitFast(g.blurHeavySprite, op * t);
          } else {
            const t = (b - 0.68) / 0.32;
            if (g.blurHeavySprite) blitFast(g.blurHeavySprite, op * (1 - t));
            blitFast(g.blurDeepSprite, op * t);
          }
        } else if (b > 0.92 && g.blurHeavySprite) {
          blitFast(g.blurHeavySprite, op);
        } else if (g.blurSoftSprite || g.blurHeavySprite) {
          if (b < 0.5) {
            const t = b * 2;
            blitFast(baseSp, op * (1 - t));
            if (g.blurSoftSprite) blitFast(g.blurSoftSprite, op * t);
          } else {
            const t = (b - 0.5) * 2;
            if (g.blurSoftSprite) blitFast(g.blurSoftSprite, op * (1 - t));
            const target = g.blurHeavySprite ?? g.blurSoftSprite;
            if (target) blitFast(target, op * t);
          }
        } else {
          blitFast(baseSp, op);
        }
      } else {
        const color = isDark ? DARK_INK_COLOR : g.color;
        if (g.token.font !== fallbackFont) {
          fallbackFont = g.token.font;
          ctx.font = fallbackFont;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }
        if (color !== fallbackColor) {
          fallbackColor = color;
          ctx.fillStyle = color;
        }
        ctx.globalAlpha = g.opacity;
        lastAlpha = g.opacity;
        ctx.fillText(g.token.text, g.token.drawOffsetX, g.token.drawOffsetY);
      }
    }
  }

  /**
   * Renders depth-blurred, elongated water reflection below mirrorY for 《镜水融影》.
   */
  private renderMirrorReflectionPass(ctx: CanvasRenderingContext2D): void {
    const glyphs = this.glyphs;
    const dpr = this.dpr;
    const mirrorY2 = this.mirrorY * 2;
    const atlasSupported = this.atlas.isSupported;

    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      if (g.shattered) continue;

      const gx = g.body.position.x;
      const gy = g.body.position.y;
      const distAbove = Math.max(0, this.mirrorY - gy);
      const depthNorm = Math.min(1, distAbove / 260);
      const reflAlpha = Math.max(0.05, (0.34 - depthNorm * 0.22) * g.opacity);
      const ry = mirrorY2 - gy;

      const angle = g.body.angle;
      const cos = Math.cos(angle) * dpr;
      const sin = Math.sin(angle) * dpr;
      const stretchY = 1 + depthNorm * 0.16;

      ctx.setTransform(cos, -sin * stretchY, -sin, -cos * stretchY, gx * dpr, ry * dpr);

      if (atlasSupported) {
        const sp = depthNorm > 0.45 ? g.blurHeavySprite ?? g.blurSoftSprite ?? g.sprite : g.blurSoftSprite ?? g.sprite;
        if (sp) this.blitSprite(ctx, sp, reflAlpha);
      }
    }
  }

  private renderMirrorSurface(ctx: CanvasRenderingContext2D): void {
    const y = this.mirrorY;
    ctx.fillStyle = 'rgba(46, 42, 38, 0.028)';
    ctx.fillRect(0, y, this.width, this.height - y);
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(this.width - 40, y);
    ctx.strokeStyle = 'rgba(46, 42, 38, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private renderFocusLensRing(ctx: CanvasRenderingContext2D): void {
    const fx = this.pointer.moved ? this.pointer.x : this.width * 0.5;
    const fy = this.pointer.moved ? this.pointer.y : this.height * 0.45;
    ctx.save();
    ctx.beginPath();
    ctx.arc(fx, fy, 92, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(46, 42, 38, 0.11)';
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private renderFocusWaveGuide(ctx: CanvasRenderingContext2D): void {
    const halfH = this.height * 0.5;
    const dx = halfH * 0.22;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(this.focusWaveX + dx, 0);
    ctx.lineTo(this.focusWaveX - dx, this.height);
    ctx.strokeStyle = 'rgba(184, 80, 56, 0.13)';
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private renderBlackoutFlashlight(ctx: CanvasRenderingContext2D): void {
    const fx = this.pointer.moved
      ? this.pointer.x
      : this.width * 0.5 + Math.sin(this.elapsed * 0.9) * 140;
    const fy = this.pointer.moved ? this.pointer.y : Math.min(this.height - 130, this.height * 0.78);
    const radius = 235;

    // Pre-bake 512x512 radial mask ONCE (avoids per-frame full-viewport radial shader allocation!)
    if (!this.flashlightMask && typeof document !== 'undefined') {
      const size = 512;
      const mask = document.createElement('canvas');
      mask.width = size;
      mask.height = size;
      const mctx = mask.getContext('2d');
      if (mctx) {
        const half = size * 0.5;
        const grad = mctx.createRadialGradient(half, half, half * 0.15, half, half, half);
        grad.addColorStop(0, 'rgba(23, 22, 20, 0)');
        grad.addColorStop(0.62, 'rgba(23, 22, 20, 0.42)');
        grad.addColorStop(1, 'rgba(23, 22, 20, 0.88)');
        mctx.fillStyle = grad;
        mctx.fillRect(0, 0, size, size);
      }
      this.flashlightMask = mask;
    }

    const left = Math.round(fx - radius);
    const top = Math.round(fy - radius);
    const diam = radius * 2;

    if (this.flashlightMask) {
      ctx.drawImage(this.flashlightMask, left, top, diam, diam);
      ctx.fillStyle = 'rgba(23, 22, 20, 0.88)';
      if (top > 0) ctx.fillRect(0, 0, this.width, top);
      if (top + diam < this.height) {
        ctx.fillRect(0, top + diam, this.width, this.height - (top + diam));
      }
      if (left > 0) ctx.fillRect(0, Math.max(0, top), left, diam);
      if (left + diam < this.width) {
        ctx.fillRect(left + diam, Math.max(0, top), this.width - (left + diam), diam);
      }
    } else {
      const grad = ctx.createRadialGradient(fx, fy, 36, fx, fy, radius);
      grad.addColorStop(0, 'rgba(23, 22, 20, 0)');
      grad.addColorStop(0.62, 'rgba(23, 22, 20, 0.42)');
      grad.addColorStop(1, 'rgba(23, 22, 20, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private renderCords(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(22, 21, 20, 0.22)';
    ctx.fillStyle = 'rgba(22, 21, 20, 0.35)';
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      const cos = Math.cos(g.body.angle);
      const sin = Math.sin(g.body.angle);
      const pos = g.body.position;

      for (const cord of [g.leftCord, g.rightCord]) {
        if (!cord || !cord.bodyB) continue;
        const pA = cord.pointA;
        const pBx = pos.x + cord.pointB.x * cos - cord.pointB.y * sin;
        const pBy = pos.y + cord.pointB.x * sin + cord.pointB.y * cos;
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pBx, pBy);
      }
    }
    ctx.stroke();

    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.leftCord) ctx.fillRect(g.leftCord.pointA.x - 1.5, g.leftCord.pointA.y - 1.5, 3, 3);
      if (g.rightCord) ctx.fillRect(g.rightCord.pointA.x - 1.5, g.rightCord.pointA.y - 1.5, 3, 3);
    }
  }

  private renderStrainedMortar(ctx: CanvasRenderingContext2D): void {
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(200, 75, 49, 0.28)';
    ctx.beginPath();
    for (let i = 0; i < this.mortarLinks.length; i++) {
      const link = this.mortarLinks[i];
      if (!link.attached) continue;
      const ax = link.a.body.position.x;
      const ay = link.a.body.position.y;
      const bx = link.b.body.position.x;
      const by = link.b.body.position.y;
      const dx = bx - ax;
      const dy = by - ay;
      const thresh = link.restLength * 1.03;
      if (dx * dx + dy * dy < thresh * thresh) continue;
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
  }

  private renderDominoShelves(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(22, 21, 20, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < this.rowShelves.length; i++) {
      const shelf = this.rowShelves[i];
      if (shelf.dropped) continue;
      const { min, max } = shelf.body.bounds;
      const y = (min.y + max.y) * 0.5;
      ctx.moveTo(min.x, y);
      ctx.lineTo(max.x, y);
    }
    ctx.stroke();
  }

  private renderVortexField(ctx: CanvasRenderingContext2D): void {
    const { x, y } = this.vortexCenter;
    const t = this.elapsed;

    for (let ring = 1; ring <= 3; ring++) {
      const r = ring * 44 + Math.sin(t * 4 + ring) * 6;
      ctx.beginPath();
      ctx.arc(x, y, r, t * (2.6 - ring * 0.4), t * (2.6 - ring * 0.4) + Math.PI * 1.25);
      ctx.strokeStyle = `rgba(200, 75, 49, ${(0.22 - ring * 0.05).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200, 75, 49, 0.55)';
    ctx.fill();
  }

  private renderPhysicsDebug(ctx: CanvasRenderingContext2D): void {
    if (this.mortarLinks.length > 0) {
      ctx.beginPath();
      for (let i = 0; i < this.mortarLinks.length; i++) {
        const link = this.mortarLinks[i];
        ctx.moveTo(link.a.body.position.x, link.a.body.position.y);
        ctx.lineTo(link.b.body.position.x, link.b.body.position.y);
      }
      ctx.strokeStyle = 'rgba(34, 139, 94, 0.38)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    if (this.floorBody) {
      const floorTop = this.floorBody.position.y - WALL_THICKNESS * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, floorTop);
      ctx.lineTo(this.width, floorTop);
      ctx.strokeStyle = 'rgba(200, 75, 49, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      if (!g.body.isStatic && !g.body.isSleeping) continue;
      this.appendBodyPath(ctx, g.body);
    }
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      if (g.body.isStatic || g.body.isSleeping) continue;
      this.appendBodyPath(ctx, g.body);
    }
    ctx.strokeStyle = 'rgba(200, 75, 49, 0.68)';
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (g.shattered || g.body.isStatic || g.body.isSleeping) continue;
      const vx = g.body.velocity.x * 5;
      const vy = g.body.velocity.y * 5;
      if (vx * vx + vy * vy > 4) {
        ctx.moveTo(g.body.position.x, g.body.position.y);
        ctx.lineTo(g.body.position.x + vx, g.body.position.y + vy);
      }
    }
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  private appendBodyPath(ctx: CanvasRenderingContext2D, body: Matter.Body): void {
    const verts = body.vertices;
    if (verts.length === 0) return;
    ctx.moveTo(verts[0].x, verts[0].y);
    for (let i = 1; i < verts.length; i++) {
      ctx.lineTo(verts[i].x, verts[i].y);
    }
    ctx.closePath();
  }

  // ---------------------------------------------------------------------------
  // Pointer Interaction
  // ---------------------------------------------------------------------------

  private getCanvasPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const pt = this.getCanvasPoint(e);
    this.pointer = { x: pt.x, y: pt.y, down: true, inside: true, moved: true };
    this.dirty = true;

    if (this.params.effect === 'poetry-burn') {
      this.igniteNear(pt.x, pt.y);
    }

    if (this.params.effect === 'gravity-vortex' && !this.vortexReleased) {
      this.vortexPointerOverride = true;
      this.vortexCenter = { x: pt.x, y: pt.y };
      this.wakeAll();
      return;
    }

    if (this.params.pointerMode === 'blast') {
      this.triggerBlastAt(pt.x, pt.y, 0.9);
      return;
    }

    if (this.params.pointerMode === 'drag') {
      const hits = Matter.Query.point(this.bodies, pt);
      if (hits.length > 0) {
        const hitBody = hits[0];
        const entity = this.bodyMap.get(hitBody.id);
        if (!entity || entity.shattered) return;
        this.wakeAll();

        if (hitBody.isStatic) {
          this.releaseGlyph(entity, 0);
        }

        const dx = pt.x - hitBody.position.x;
        const dy = pt.y - hitBody.position.y;
        const cos = Math.cos(-hitBody.angle);
        const sin = Math.sin(-hitBody.angle);
        this.dragConstraint = Matter.Constraint.create({
          pointA: { x: pt.x, y: pt.y },
          bodyB: hitBody,
          pointB: { x: dx * cos - dy * sin, y: dx * sin + dy * cos },
          stiffness: 0.22,
          damping: 0.1,
          length: 0,
        });
        Matter.World.add(this.world, this.dragConstraint);
        this.canvas.setPointerCapture(e.pointerId);
      } else if (this.params.effect === 'shockwave-blast') {
        this.triggerBlastAt(pt.x, pt.y, 0.85);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e);
    this.pointer.x = pt.x;
    this.pointer.y = pt.y;
    this.pointer.inside = true;
    this.pointer.moved = true;

    if (
      (this.params.effect === 'poetry-power-out' && this.powerOutStarted) ||
      this.params.effect === 'poetry-mist-blur' ||
      this.params.effect === 'poetry-depth-breathe' ||
      this.params.effect === 'poetry-z-tumble'
    ) {
      this.dirty = true;
    }

    if (this.params.effect === 'poetry-burn' && this.pointer.down) {
      this.igniteNear(pt.x, pt.y);
    }

    if (this.dragConstraint) {
      this.dragConstraint.pointA.x = pt.x;
      this.dragConstraint.pointA.y = pt.y;
      this.dirty = true;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.pointer.down = false;
    this.vortexPointerOverride = false;
    this.releasePointerDrag();
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }
  };

  private handlePointerLeave = (): void => {
    this.pointer.inside = false;
    if (!this.pointer.down) {
      this.releasePointerDrag();
    }
  };

  private releasePointerDrag(): void {
    if (this.dragConstraint) {
      Matter.World.remove(this.world, this.dragConstraint);
      this.dragConstraint = null;
    }
  }

  private attachPointerListeners(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private detachPointerListeners(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
  }

  // ---------------------------------------------------------------------------
  // Telemetry
  // ---------------------------------------------------------------------------

  private pushStats(force: boolean): void {
    if (!this.onStats) return;
    const n = this.glyphs.length;
    if (!force && n === 0) return;

    let activeTotal = 0;
    let releasedCount = 0;
    let sleepingCount = 0;
    let activeCords = 0;
    for (let i = 0; i < n; i++) {
      const g = this.glyphs[i];
      if (g.shattered) continue;
      activeTotal++;
      if (g.released) releasedCount++;
      if (g.body.isSleeping) sleepingCount++;
      if (g.leftCord) activeCords++;
      if (g.rightCord) activeCords++;
    }

    const avgFps =
      this.fpsSamples.length > 0
        ? Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length)
        : 60;

    let phase: SimStats['phase'] = 'active';
    if (this.elapsed < this.params.delay) {
      phase = 'waiting';
    } else if (this.allAsleep || this.settledTime > 0.6) {
      phase = 'settled';
    }

    this.onStats({
      phase,
      elapsed: this.elapsed,
      releasedCount,
      totalCount: activeTotal,
      sleepingCount,
      activeConstraints: this.mortarLinks.length + activeCords,
      fps: avgFps,
      physicsMs: Number(this.physMsAvg.toFixed(2)),
      renderMs: Number(this.renderMsAvg.toFixed(2)),
      atlasSprites: this.atlas.spriteCount,
    });
  }
}
