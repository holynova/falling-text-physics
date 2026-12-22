import Matter from 'matter-js';
import type { GlyphToken, SimParams, SimStats } from '../types';
import { layoutTextTokens } from './layoutText';

interface GlyphEntity {
  token: GlyphToken;
  body: Matter.Body;
  releaseTime: number;
  released: boolean;
  releasedAt: number;
  // For hanging-snap dual cords
  leftCord?: Matter.Constraint;
  rightCord?: Matter.Constraint;
  firstCordSnapped?: boolean;
  secondCordSnapTime?: number;
  // For earthquake pre-release visual tremor
  shakeOffsetX: number;
  shakeOffsetY: number;
  shakeAngle: number;
  // For domino row shelf tracking
  rowShelfIndex?: number;
}

interface MortarLink {
  constraint: Matter.Constraint;
  a: GlyphEntity;
  b: GlyphEntity;
  restLength: number;
  stressTime: number;
  attached: boolean;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  speed: number;
}

interface RowShelf {
  body: Matter.Body;
  row: number;
  dropTime: number;
  dropped: boolean;
}

const WALL_THICKNESS = 140;
const FLOOR_MARGIN = 6;
const INK_COLOR = '#161514';
const ACCENT_COLOR = '#C84B31';

export class TextPhysicsWorld {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: Matter.Engine;
  private world: Matter.World;

  private width = 1200;
  private height = 800;
  private dpr = 1;

  private params: SimParams;
  private glyphs: GlyphEntity[] = [];
  private mortarLinks: MortarLink[] = [];
  private rowShelves: RowShelf[] = [];
  private dust: DustParticle[] = [];
  private rings: ShockwaveRing[] = [];

  private floorBody: Matter.Body | null = null;
  private leftWall: Matter.Body | null = null;
  private rightWall: Matter.Body | null = null;
  private ceilingWall: Matter.Body | null = null;
  private baseFloorY = 800;

  // Timing & simulation state
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private elapsed = 0;
  private paused = false;
  private settledTime = 0;
  private fpsSamples: number[] = [];
  private lastStatsPush = 0;

  // Effect runtime state
  private epicenter = { x: 600, y: 340 };
  private vortexCenter = { x: 600, y: 360 };
  private vortexPointerOverride = false;
  private shockwaveFired = false;
  private vortexReleased = false;
  private hangingWindApplied = false;
  private dominoKicked = false;

  // Pointer interaction state
  private pointer = { x: 0, y: 0, down: false, inside: false };
  private dragConstraint: Matter.Constraint | null = null;

  private onStats?: (stats: SimStats) => void;

  constructor(
    canvas: HTMLCanvasElement,
    initialParams: SimParams,
    onStats?: (stats: SimStats) => void,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.params = { ...initialParams };
    this.onStats = onStats;

    this.engine = Matter.Engine.create({
      positionIterations: 10,
      velocityIterations: 8,
      constraintIterations: 4,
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

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    if (changed && this.glyphs.length > 0) {
      if (this.elapsed < this.params.delay) {
        this.rebuild();
      } else {
        this.rebuildBoundaries();
        // Gently keep any fallen bodies inside the new viewport bounds
        for (const g of this.glyphs) {
          if (g.body.isStatic) continue;
          const clampedX = Math.max(24, Math.min(this.width - 24, g.body.position.x));
          const clampedY = this.params.hasFloor
            ? Math.min(this.height - FLOOR_MARGIN - g.token.height * 0.5, g.body.position.y)
            : g.body.position.y;
          if (clampedX !== g.body.position.x || clampedY !== g.body.position.y) {
            Matter.Body.setPosition(g.body, { x: clampedX, y: clampedY });
          }
        }
      }
    }
  }

  /**
   * Update parameters. Live physics parameters update without interrupting
   * the current run; structural/layout/effect changes trigger a clean rebuild.
   */
  public updateParams(next: SimParams, forceRebuild = false): void {
    const prev = this.params;
    this.params = { ...next };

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

    // Live boundary updates
    if (prev.hasFloor !== next.hasFloor || prev.hasSideWalls !== next.hasSideWalls) {
      this.rebuildBoundaries();
    }

    // Live cohesion updates for active constraints
    if (prev.cohesion !== next.cohesion) {
      if (next.effect === 'wall-collapse' && this.elapsed < next.delay) {
        this.rebuild();
        return;
      }
      const nextStiffness = 0.08 + next.cohesion * 0.34;
      for (const link of this.mortarLinks) {
        link.constraint.stiffness = nextStiffness;
      }
    }

    // Live gravity & material property updates
    if (next.effect !== 'gravity-vortex') {
      this.engine.gravity.x = next.gravityX;
      this.engine.gravity.y = next.gravityY;
    }

    for (const g of this.glyphs) {
      g.body.restitution = next.restitution;
      g.body.friction = next.friction;
      g.body.frictionAir = next.frictionAir;
    }
  }

  public replay(): void {
    this.paused = false;
    this.rebuild();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.pushStats(true);
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public stepOnce(): void {
    this.paused = true;
    this.stepSimulation(16.6667);
    this.render();
    this.pushStats(true);
  }

  /**
   * Applies an immediate physical shake / upward jolt to all bodies so users
   * can test bounce, friction, and settling even after the wall has collapsed.
   */
  public nudge(): void {
    const strength = 0.025 + this.params.impulse * 0.022;
    for (const g of this.glyphs) {
      if (g.body.isStatic) {
        this.releaseGlyph(g, 0.4);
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
    this.settledTime = 0;
  }

  public triggerBlastAt(x: number, y: number, strengthMultiplier = 1): void {
    const maxR = Math.hypot(this.width, this.height) * 0.65;
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius: maxR,
      alpha: 0.72,
      speed: 780,
    });

    const power = (10 + this.params.impulse * 15) * strengthMultiplier;
    for (const g of this.glyphs) {
      const dx = g.body.position.x - x;
      const dy = g.body.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) continue;

      if (g.body.isStatic) {
        this.releaseGlyph(g, 0);
      }
      const nx = dist > 1 ? dx / dist : (Math.random() - 0.5);
      const ny = dist > 1 ? dy / dist : -1;
      const falloff = 1 / (1 + dist / 240);
      const vMag = power * falloff;

      Matter.Body.setVelocity(g.body, {
        x: g.body.velocity.x + nx * vMag + (Math.random() - 0.5) * 2.2,
        y: g.body.velocity.y + ny * vMag - 2.6 * falloff,
      });
      Matter.Body.setAngularVelocity(
        g.body,
        g.body.angularVelocity + (Math.random() - 0.5) * (0.28 * this.params.angularJitter + 0.08) * falloff,
      );
    }

    if (this.params.showDust) {
      this.spawnDustBurst(x, y, 16, 4.5);
    }
    this.settledTime = 0;
  }

  // ---------------------------------------------------------------------------
  // World Construction
  // ---------------------------------------------------------------------------

  private rebuild(): void {
    this.releasePointerDrag();
    Matter.World.clear(this.world, false);
    this.glyphs = [];
    this.mortarLinks = [];
    this.rowShelves = [];
    this.dust = [];
    this.rings = [];

    this.elapsed = 0;
    this.settledTime = 0;
    this.shockwaveFired = false;
    this.vortexReleased = false;
    this.hangingWindApplied = false;
    this.dominoKicked = false;
    this.vortexPointerOverride = false;

    this.engine.gravity.x = this.params.gravityX;
    this.engine.gravity.y = this.params.gravityY;

    this.rebuildBoundaries();

    const tokens = layoutTextTokens(this.params, this.width, this.height, this.ctx);
    if (tokens.length === 0) {
      this.pushStats(true);
      return;
    }

    // Compute wall bounding box for normalized spatial scheduling
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const t of tokens) {
      minX = Math.min(minX, t.x - t.width / 2);
      maxX = Math.max(maxX, t.x + t.width / 2);
      minY = Math.min(minY, t.y - t.height / 2);
      maxY = Math.max(maxY, t.y + t.height / 2);
    }
    const wallW = Math.max(1, maxX - minX);
    const wallH = Math.max(1, maxY - minY);
    const wallCenterX = (minX + maxX) / 2;
    const wallCenterY = (minY + maxY) / 2;

    this.epicenter = this.computeOriginPoint(minX, maxX, minY, maxY, wallCenterX, wallCenterY);
    this.vortexCenter = { x: wallCenterX, y: Math.min(this.height * 0.48, wallCenterY + 30) };

    const isHanging = this.params.effect === 'hanging-snap';
    const scale = this.params.colliderScale;

    for (const token of tokens) {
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
        chamfer: { radius: chamferR },
        label: `glyph:${token.id}`,
      });

      // Set static AFTER creation so Matter.js records `_original` mass & inertia
      // and restores authentic finite rigid-body properties when setStatic(false) is called.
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
        releaseTime,
        released: false,
        releasedAt: -1,
        shakeOffsetX: 0,
        shakeOffsetY: 0,
        shakeAngle: 0,
      };

      if (isHanging) {
        const attachX = Math.max(4, bw * 0.34);
        const attachY = -bh * 0.42;
        const cordLen = Math.max(16, Math.min(34, this.params.fontSize * 0.45));
        const stiffness = 0.55 + this.params.cohesion * 0.4;

        const leftCord = Matter.Constraint.create({
          pointA: { x: token.x - attachX, y: token.y + attachY - cordLen },
          bodyB: body,
          pointB: { x: -attachX, y: attachY },
          length: cordLen,
          stiffness,
          damping: 0.08,
        });
        const rightCord = Matter.Constraint.create({
          pointA: { x: token.x + attachX, y: token.y + attachY - cordLen },
          bodyB: body,
          pointB: { x: attachX, y: attachY },
          length: cordLen,
          stiffness,
          damping: 0.08,
        });

        entity.leftCord = leftCord;
        entity.rightCord = rightCord;
        entity.firstCordSnapped = false;
        entity.secondCordSnapTime = releaseTime + 0.22 + this.params.cohesion * 0.35 + Math.random() * 0.12;

        Matter.World.add(this.world, [body, leftCord, rightCord]);
      } else {
        Matter.World.add(this.world, body);
      }

      this.glyphs.push(entity);
    }

    // Build breakable mortar constraints for Wall Collapse
    if (this.params.effect === 'wall-collapse' && this.params.cohesion > 0.04) {
      this.buildMortarLinks();
    }

    // Build temporary domino ledges per row for Domino Chain
    if (this.params.effect === 'domino-chain') {
      this.buildDominoShelves();
    }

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

    const wallOpts: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      restitution: 0.2,
      friction: 0.78,
      label: 'boundary',
    };

    const toAdd: Matter.Body[] = [];

    if (this.params.hasFloor) {
      this.baseFloorY = this.height - FLOOR_MARGIN + WALL_THICKNESS / 2;
      this.floorBody = Matter.Bodies.rectangle(
        this.width / 2,
        this.baseFloorY,
        this.width + WALL_THICKNESS * 4,
        WALL_THICKNESS,
        { ...wallOpts, label: 'floor' },
      );
      toAdd.push(this.floorBody);
    }

    if (this.params.hasSideWalls) {
      this.leftWall = Matter.Bodies.rectangle(
        -WALL_THICKNESS / 2,
        this.height / 2,
        WALL_THICKNESS,
        this.height * 3,
        wallOpts,
      );
      this.rightWall = Matter.Bodies.rectangle(
        this.width + WALL_THICKNESS / 2,
        this.height / 2,
        WALL_THICKNESS,
        this.height * 3,
        wallOpts,
      );
      this.ceilingWall = Matter.Bodies.rectangle(
        this.width / 2,
        -WALL_THICKNESS / 2 - 40,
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
    const maxDist = Math.max(1, Math.hypot(wallW / 2, wallH / 2));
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
          // Bottom bricks give way first with slight center-weighted sag (like a crumbling masonry wall)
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

  private buildMortarLinks(): void {
    const maxHoriz = this.params.fontSize * 1.45;
    const maxVert = this.params.fontSize * this.params.lineHeight * 1.35;
    const stiffness = 0.08 + this.params.cohesion * 0.34;

    for (let i = 0; i < this.glyphs.length; i++) {
      const a = this.glyphs[i];
      for (let j = i + 1; j < this.glyphs.length; j++) {
        const b = this.glyphs[j];
        const sameRow = a.token.row === b.token.row && Math.abs(a.token.col - b.token.col) === 1;
        const adjRow = Math.abs(a.token.row - b.token.row) === 1;

        const dx = b.token.x - a.token.x;
        const dy = b.token.y - a.token.y;
        const dist = Math.hypot(dx, dy);

        const shouldLink =
          (sameRow && dist <= maxHoriz) ||
          (adjRow && Math.abs(dx) <= this.params.fontSize * 0.75 && dist <= maxVert);

        if (!shouldLink) continue;

        const constraint = Matter.Constraint.create({
          bodyA: a.body,
          bodyB: b.body,
          length: dist,
          stiffness,
          damping: 0.12,
        });

        // Defer adding constraint to Matter.World until at least one endpoint is dynamic
        // (Matter.js divides by inverseMassA + inverseMassB, which is 0 when both are static).
        this.mortarLinks.push({
          constraint,
          a,
          b,
          restLength: dist,
          stressTime: 0,
          attached: false,
        });
      }
    }
  }

  private buildDominoShelves(): void {
    // Group glyphs by row to create subtle temporary ledges so toppling dominoes
    // knock each other laterally along the row before tumbling off to the row below.
    const rows = new Map<number, GlyphEntity[]>();
    for (const g of this.glyphs) {
      const list = rows.get(g.token.row) ?? [];
      list.push(g);
      rows.set(g.token.row, list);
    }

    for (const [row, list] of rows.entries()) {
      let minX = Infinity;
      let maxX = -Infinity;
      let maxBottom = -Infinity;
      let maxRelease = 0;

      for (const g of list) {
        minX = Math.min(minX, g.token.x - g.token.width * 0.5);
        maxX = Math.max(maxX, g.token.x + g.token.width * 0.5);
        maxBottom = Math.max(maxBottom, g.token.y + (g.token.height * this.params.colliderScale) / 2);
        maxRelease = Math.max(maxRelease, g.releaseTime);
      }

      const shelfW = Math.max(40, (maxX - minX) * 0.92);
      const shelfBody = Matter.Bodies.rectangle(
        (minX + maxX) / 2,
        maxBottom + 4,
        shelfW,
        6,
        {
          isStatic: true,
          friction: Math.min(0.45, this.params.friction),
          restitution: 0.1,
          label: `shelf:${row}`,
        },
      );
      Matter.World.add(this.world, shelfBody);
      this.rowShelves.push({
        body: shelfBody,
        row,
        dropTime: maxRelease + 0.32,
        dropped: false,
      });

      for (const g of list) {
        g.rowShelfIndex = this.rowShelves.length - 1;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Collision Handling (Domino Momentum Transfer + Fracture + Impact Dust)
  // ---------------------------------------------------------------------------

  private setupCollisionHandler(): void {
    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        const relVx = bodyA.velocity.x - bodyB.velocity.x;
        const relVy = bodyA.velocity.y - bodyB.velocity.y;
        const impactSpeed = Math.hypot(relVx, relVy);

        // Impact dust on floor or hard inter-glyph collisions
        if (this.params.showDust && impactSpeed > 3.6 && this.dust.length < 180) {
          const contact = pair.collision.supports[0];
          if (contact) {
            const count = Math.min(6, Math.floor(impactSpeed / 2.6));
            this.spawnDustBurst(contact.x, contact.y, count, Math.min(3.2, impactSpeed * 0.25));
          }
        }

        // Dynamic body striking a still-static glyph triggers physical chain fracture!
        const aIsGlyph = bodyA.label.startsWith('glyph:');
        const bIsGlyph = bodyB.label.startsWith('glyph:');
        if (!aIsGlyph || !bIsGlyph) continue;

        if (bodyA.isStatic !== bodyB.isStatic) {
          const staticBody = bodyA.isStatic ? bodyA : bodyB;
          const movingBody = bodyA.isStatic ? bodyB : bodyA;
          const target = this.glyphs.find((g) => g.body === staticBody);
          if (!target) continue;

          const threshold = this.params.effect === 'domino-chain' ? 0.45 : 2.6;
          if (impactSpeed >= threshold && this.elapsed >= this.params.delay * 0.85) {
            this.releaseGlyph(target, 0.25);
            const pushX = movingBody.velocity.x * (this.params.effect === 'domino-chain' ? 0.88 : 0.42);
            const pushY = movingBody.velocity.y * 0.38;
            Matter.Body.setVelocity(target.body, {
              x: pushX,
              y: pushY,
            });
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
  // Simulation Loop
  // ---------------------------------------------------------------------------

  private startLoop(): void {
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(33.333, Math.max(1, now - this.lastFrameTs));
      this.lastFrameTs = now;

      // Track smoothed FPS
      const instFps = 1000 / rawDt;
      this.fpsSamples.push(instFps);
      if (this.fpsSamples.length > 20) this.fpsSamples.shift();

      if (!this.paused) {
        this.stepSimulation(rawDt);
      }

      this.render();

      if (now - this.lastStatsPush > 90) {
        this.pushStats(false);
        this.lastStatsPush = now;
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepSimulation(rawDtMs: number): void {
    const dtMs = rawDtMs * this.params.timeScale;
    const dtSec = dtMs / 1000;
    this.elapsed += dtSec;

    // Effect-specific choreography & real forces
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
    }

    // Pointer repel field if active
    if (this.params.pointerMode === 'repel' && this.pointer.inside) {
      this.applyPointerRepelField();
    }

    // Advance Matter.js rigid-body physics using EQUAL sub-steps (<= 16.66ms)
    // so Verlet delta-ratio correction stays ~1.0 and never spikes.
    const subSteps = Math.max(1, Math.ceil(dtMs / 16.66));
    const subDt = dtMs / subSteps;
    for (let s = 0; s < subSteps; s++) {
      Matter.Engine.update(this.engine, subDt);
    }

    // Update dust & shockwave visual rings
    this.stepVisualEffects(dtSec);

    // Detect settled state for optional auto-replay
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

    if (impulseScale > 0) {
      const imp = this.params.impulse * impulseScale;
      const vx = (Math.random() - 0.5) * imp * 2.4;
      const vy = (Math.random() * 0.55) * imp;
      Matter.Body.setVelocity(g.body, {
        x: g.body.velocity.x + vx,
        y: g.body.velocity.y + vy,
      });
      Matter.Body.setAngularVelocity(
        g.body,
        (Math.random() - 0.5) * (0.04 + this.params.angularJitter * 0.16),
      );
    }

    if (this.params.showDust) {
      this.spawnDustBurst(g.body.position.x, g.body.position.y + g.token.height * 0.3, 3, 1.4);
    }
  }

  private stepWallCollapse(dtSec: number): void {
    // Release bricks progressively like a failing masonry wall
    for (const g of this.glyphs) {
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0.72);
        // Subtle lateral shear away from wall center so the pile fans out naturally like falling masonry
        const dirFromCenter = Math.sign(g.token.x - this.epicenter.x) || (Math.random() < 0.5 ? -1 : 1);
        Matter.Body.setVelocity(g.body, {
          x: g.body.velocity.x + dirFromCenter * this.params.impulse * (0.55 + Math.random() * 0.9),
          y: g.body.velocity.y + 0.35 + Math.random() * 0.6,
        });
      }
    }

    // Stress & break mortar constraints organically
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
      const dist = Matter.Vector.magnitude(
        Matter.Vector.sub(link.a.body.position, link.b.body.position),
      );

      if (dist > link.restLength * breakStretchRatio || link.stressTime > maxHoldTime) {
        if (link.attached) {
          Matter.World.remove(this.world, link.constraint);
        }
        this.mortarLinks.splice(i, 1);

        if (this.params.showDust) {
          const mx = (link.a.body.position.x + link.b.body.position.x) / 2;
          const my = (link.a.body.position.y + link.b.body.position.y) / 2;
          this.spawnDustBurst(mx, my, 2, 1.2);
        }
      }
    }
  }

  private stepDominoChain(): void {
    if (this.elapsed < this.params.delay) return;

    // Initial lateral kick to trigger the domino cascade
    if (!this.dominoKicked) {
      this.dominoKicked = true;
      const dir = this.params.collapseOrigin === 'top-down' ? -1 : 1;

      // Kick the first glyph of each row (or top row first) with slight stagger
      const firstOfTopRow = this.glyphs.reduce<GlyphEntity | null>((best, g) => {
        if (!best) return g;
        return g.releaseTime < best.releaseTime ? g : best;
      }, null);

      if (firstOfTopRow) {
        this.releaseGlyph(firstOfTopRow, 0);
        const pushSpeed = 3.2 + this.params.impulse * 4.8;
        Matter.Body.setVelocity(firstOfTopRow.body, {
          x: dir * pushSpeed,
          y: -0.4,
        });
        Matter.Body.setAngularVelocity(firstOfTopRow.body, dir * (0.12 + this.params.angularJitter * 0.22));
      }
    }

    // Fallback scheduled topple across rows/gaps so spaces never stall the chain
    const pushDir = this.params.collapseOrigin === 'top-down' ? -1 : 1;
    for (const g of this.glyphs) {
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

    // Drop temporary row shelves once their dominoes have toppled so they avalanche onto lower rows
    for (const shelf of this.rowShelves) {
      if (!shelf.dropped && this.elapsed >= shelf.dropTime) {
        shelf.dropped = true;
        Matter.World.remove(this.world, shelf.body);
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
        this.spawnDustBurst(this.epicenter.x, this.epicenter.y, 18, 5.2);
      }
    }

    const power = 8 + this.params.impulse * 15;
    for (const g of this.glyphs) {
      if (!g.released && this.elapsed >= g.releaseTime) {
        this.releaseGlyph(g, 0);
        const dx = g.body.position.x - this.epicenter.x;
        const dy = g.body.position.y - this.epicenter.y;
        const dist = Math.hypot(dx, dy);
        const nx = dist > 1 ? dx / dist : (Math.random() - 0.5);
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
      // Restore floor to neutral rest position smoothly
      if (this.floorBody) {
        Matter.Body.setPosition(this.floorBody, {
          x: this.width / 2,
          y: this.baseFloorY,
        });
        Matter.Body.setVelocity(this.floorBody, { x: 0, y: 0 });
      }
      return;
    }

    // Envelope: sharp ramp-up then gradual aftershock decay
    const ramp = Math.min(1, quakeTime / 0.28);
    const decay = Math.max(0, 1 - Math.max(0, quakeTime - this.params.spread) / 2.2);
    const envelope = ramp * decay;

    const waveX = Math.sin(quakeTime * 38) + 0.55 * Math.sin(quakeTime * 61 + 1.2);
    const waveY = Math.cos(quakeTime * 46 + 0.4);
    const mag = (0.6 + this.params.impulse * 1.1) * envelope;

    // Physically vibrate the floor so landed text rattles and jumps!
    if (this.floorBody) {
      const targetY = this.baseFloorY + waveY * mag * 5.2;
      const targetX = this.width / 2 + waveX * mag * 7.5;
      Matter.Body.setVelocity(this.floorBody, {
        x: (targetX - this.floorBody.position.x) * 0.45,
        y: (targetY - this.floorBody.position.y) * 0.45,
      });
      Matter.Body.setPosition(this.floorBody, { x: targetX, y: targetY });
    }

    for (const g of this.glyphs) {
      if (!g.released) {
        if (this.elapsed >= g.releaseTime) {
          this.releaseGlyph(g, 0.35);
          Matter.Body.setVelocity(g.body, {
            x: waveX * mag * 3.8 + (Math.random() - 0.5) * 2.0,
            y: -Math.abs(waveY) * mag * 1.4,
          });
        } else {
          // Visible pre-fracture seismic trembling on the wall
          const localProximity = Math.max(0.15, 1 - (g.releaseTime - this.elapsed) / Math.max(0.4, this.params.spread));
          const tremor = mag * 4.5 * localProximity;
          g.shakeOffsetX = Math.sin(quakeTime * 52 + g.token.id * 1.7) * tremor;
          g.shakeOffsetY = Math.cos(quakeTime * 44 + g.token.id * 2.3) * tremor * 0.55;
          g.shakeAngle = Math.sin(quakeTime * 37 + g.token.id) * 0.04 * localProximity * mag;

          if (this.params.showDust && Math.random() < 0.03 * mag) {
            this.spawnDustBurst(g.token.x, g.token.y + g.token.height * 0.4, 1, 0.8);
          }
        }
      } else {
        // Apply horizontal seismic shear to already-fallen rubble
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

    // Gentle breeze ripple right at t = delay so cords begin to sway before snapping
    if (!this.hangingWindApplied) {
      this.hangingWindApplied = true;
      for (const g of this.glyphs) {
        Matter.Body.applyForce(g.body, g.body.position, {
          x: (0.0014 + this.params.impulse * 0.0018) * g.body.mass,
          y: 0,
        });
      }
    }

    for (const g of this.glyphs) {
      // Stage 1: snap ONE corner cord so the letter dangles crookedly and swings!
      if (!g.firstCordSnapped && this.elapsed >= g.releaseTime) {
        g.firstCordSnapped = true;
        const snapLeftFirst = (g.token.id + g.token.row) % 2 === 0;
        if (snapLeftFirst && g.leftCord) {
          Matter.World.remove(this.world, g.leftCord);
          g.leftCord = undefined;
        } else if (g.rightCord) {
          Matter.World.remove(this.world, g.rightCord);
          g.rightCord = undefined;
        }
        // Subtle swing impulse on snap
        Matter.Body.setVelocity(g.body, {
          x: g.body.velocity.x + (snapLeftFirst ? 1 : -1) * (0.6 + this.params.impulse * 1.1),
          y: g.body.velocity.y,
        });
        if (this.params.showDust) {
          this.spawnDustBurst(g.body.position.x, g.body.position.y - g.token.height * 0.4, 2, 1.1);
        }
      }

      // Stage 2: snap the second cord so it flies off tangentially and drops!
      if (
        g.firstCordSnapped &&
        !g.released &&
        g.secondCordSnapTime !== undefined &&
        this.elapsed >= g.secondCordSnapTime
      ) {
        g.released = true;
        g.releasedAt = this.elapsed;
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
          g.body.angularVelocity + (Math.random() - 0.5) * (0.08 + this.params.angularJitter * 0.16),
        );
        if (this.params.showDust) {
          this.spawnDustBurst(g.body.position.x, g.body.position.y - g.token.height * 0.4, 3, 1.5);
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
      // Suspend downward gravity while the gravitational singularity pulls & swirls glyphs
      this.engine.gravity.x = 0;
      this.engine.gravity.y = 0;

      const pullStrength = 0.0022 + this.params.cohesion * 0.0038;
      const swirlStrength = 0.0024 + this.params.impulse * 0.0034;

      for (const g of this.glyphs) {
        if (!g.released && this.elapsed >= g.releaseTime) {
          this.releaseGlyph(g, 0.25);
        }
        if (!g.released) continue;

        const dx = this.vortexCenter.x - g.body.position.x;
        const dy = this.vortexCenter.y - g.body.position.y;
        const dist = Math.max(24, Math.hypot(dx, dy));
        const rx = dx / dist;
        const ry = dy / dist;
        // Perpendicular tangent for swirling orbit
        const tx = -ry;
        const ty = rx;

        // Prevent crushing into a 0px singularity by softening pull inside orbit radius
        const radialScale = dist < 68 ? -0.35 : Math.min(1.6, dist / 140);

        Matter.Body.applyForce(g.body, g.body.position, {
          x: (rx * pullStrength * radialScale + tx * swirlStrength) * g.body.mass,
          y: (ry * pullStrength * radialScale + ty * swirlStrength) * g.body.mass,
        });

        // Mild speed cap so orbit remains graceful and readable
        const speed = Matter.Vector.magnitude(g.body.velocity);
        if (speed > 18) {
          const factor = 18 / speed;
          Matter.Body.setVelocity(g.body, {
            x: g.body.velocity.x * factor,
            y: g.body.velocity.y * factor,
          });
        }
      }
    } else {
      // Collapse vortex: slingshot outward and restore real gravity!
      this.engine.gravity.x = this.params.gravityX;
      this.engine.gravity.y = this.params.gravityY;

      if (!this.vortexReleased) {
        this.vortexReleased = true;
        this.rings.push({
          x: this.vortexCenter.x,
          y: this.vortexCenter.y,
          radius: 18,
          maxRadius: Math.min(this.width, this.height) * 0.45,
          alpha: 0.55,
          speed: 620,
        });
        for (const g of this.glyphs) {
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

    for (const g of this.glyphs) {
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

  private applyPointerRepelField(): void {
    const radius = 155;
    const strength = 0.0085 + this.params.impulse * 0.0055;
    for (const g of this.glyphs) {
      const dx = g.body.position.x - this.pointer.x;
      const dy = g.body.position.y - this.pointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius || dist < 1) continue;

      if (g.body.isStatic && this.elapsed >= this.params.delay * 0.5) {
        this.releaseGlyph(g, 0.1);
      }
      if (g.body.isStatic) continue;

      const falloff = 1 - dist / radius;
      Matter.Body.applyForce(g.body, g.body.position, {
        x: (dx / dist) * strength * falloff * g.body.mass,
        y: (dy / dist) * strength * falloff * g.body.mass,
      });
    }
  }

  private spawnDustBurst(x: number, y: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.dust.length > 220) break;
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.3 + Math.random() * 0.9) * speed;
      const maxLife = 0.45 + Math.random() * 0.65;
      this.dust.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - 0.4,
        size: 1.2 + Math.random() * 2.2,
        alpha: 0.25 + Math.random() * 0.25,
        life: 0,
        maxLife,
      });
    }
  }

  private stepVisualEffects(dtSec: number): void {
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        this.dust.splice(i, 1);
        continue;
      }
      p.vx *= 0.96;
      p.vy = p.vy * 0.96 + 0.08 * this.params.gravityY;
      p.x += p.vx * 60 * dtSec;
      p.y += p.vy * 60 * dtSec;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += r.speed * dtSec;
      r.alpha = Math.max(0, 1 - r.radius / r.maxRadius) * 0.65;
      if (r.radius >= r.maxRadius) {
        this.rings.splice(i, 1);
      }
    }
  }

  private checkSettled(dtSec: number): void {
    if (this.glyphs.length === 0) return;
    const allReleased = this.glyphs.every((g) => g.released);
    if (!allReleased) {
      this.settledTime = 0;
      return;
    }

    // Zero gravity intentionally never settles
    if (this.params.effect === 'zero-gravity' && Math.abs(this.params.gravityY) < 0.05) {
      this.settledTime = 0;
      return;
    }

    let maxSpeed = 0;
    let allOutOfBounds = true;
    for (const g of this.glyphs) {
      const s = Matter.Vector.magnitude(g.body.velocity) + Math.abs(g.body.angularVelocity) * 12;
      if (s > maxSpeed) maxSpeed = s;
      if (g.body.position.y < this.height + 180) {
        allOutOfBounds = false;
      }
    }

    if (maxSpeed < 0.18 || allOutOfBounds) {
      this.settledTime += dtSec;
      if (this.params.autoReplay && this.settledTime > 2.2) {
        this.rebuild();
      }
    } else {
      this.settledTime = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // High-DPI Canvas Rendering
  // ---------------------------------------------------------------------------

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Pure warm-white blank page canvas
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle vortex singularity field hint while active
    if (
      this.params.effect === 'gravity-vortex' &&
      this.elapsed >= this.params.delay &&
      !this.vortexReleased
    ) {
      this.renderVortexField(ctx);
    }

    // Shockwave rings
    for (const r of this.rings) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 75, 49, ${r.alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 2.5 * (1 - r.radius / r.maxRadius));
      ctx.stroke();
      ctx.restore();
    }

    // Hanging cords (delicate architectural threads)
    if (this.params.effect === 'hanging-snap') {
      this.renderHangingCords(ctx);
    }

    // Subtle tension stress hairlines right before mortar snaps in Wall Collapse
    if (this.params.effect === 'wall-collapse' && this.mortarLinks.length > 0 && !this.params.showDebug) {
      this.renderStrainedMortar(ctx);
    }

    // Fragile glass ledges under rows during Domino Chain
    if (this.params.effect === 'domino-chain' && this.rowShelves.length > 0 && !this.params.showDebug) {
      this.renderDominoShelves(ctx);
    }

    // Repel cursor subtle field indicator
    if (this.params.pointerMode === 'repel' && this.pointer.inside) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.pointer.x, this.pointer.y, 155, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(200, 75, 49, 0.16)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Dust particles
    if (this.params.showDust && this.dust.length > 0) {
      for (const p of this.dust) {
        const fade = 1 - p.life / p.maxLife;
        ctx.fillStyle = `rgba(22, 21, 20, ${(p.alpha * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Render crisp glyphs at their real rigid-body transforms
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK_COLOR;

    let currentFont = '';
    for (const g of this.glyphs) {
      if (g.token.font !== currentFont) {
        currentFont = g.token.font;
        ctx.font = currentFont;
      }

      const x = g.body.position.x + g.shakeOffsetX;
      const y = g.body.position.y + g.shakeOffsetY;
      const angle = g.body.angle + g.shakeAngle;

      ctx.save();
      ctx.translate(x, y);
      if (angle !== 0) {
        ctx.rotate(angle);
      }
      ctx.fillText(g.token.text, g.token.drawOffsetX, g.token.drawOffsetY);
      ctx.restore();
    }

    // Active drag tether line
    if (this.dragConstraint && this.dragConstraint.bodyB) {
      const b = this.dragConstraint.bodyB;
      const worldPtB = Matter.Vector.add(
        b.position,
        Matter.Vector.rotate(this.dragConstraint.pointB, b.angle),
      );
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.dragConstraint.pointA.x, this.dragConstraint.pointA.y);
      ctx.lineTo(worldPtB.x, worldPtB.y);
      ctx.strokeStyle = ACCENT_COLOR;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(worldPtB.x, worldPtB.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = ACCENT_COLOR;
      ctx.fill();
      ctx.restore();
    }

    // Optional physics wireframe / collider / constraint / velocity debugger
    if (this.params.showDebug) {
      this.renderPhysicsDebug(ctx);
    }

    ctx.restore();
  }

  private renderHangingCords(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(22, 21, 20, 0.22)';
    ctx.fillStyle = 'rgba(22, 21, 20, 0.35)';
    ctx.lineWidth = 1;

    for (const g of this.glyphs) {
      for (const cord of [g.leftCord, g.rightCord]) {
        if (!cord || !cord.bodyB) continue;
        const pA = cord.pointA;
        const pB = Matter.Vector.add(
          cord.bodyB.position,
          Matter.Vector.rotate(cord.pointB, cord.bodyB.angle),
        );
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pA.x, pA.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderStrainedMortar(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineWidth = 1;
    for (const link of this.mortarLinks) {
      if (!link.a.released && !link.b.released) continue;
      const dist = Matter.Vector.magnitude(
        Matter.Vector.sub(link.a.body.position, link.b.body.position),
      );
      const strain = (dist - link.restLength) / Math.max(1, link.restLength);
      if (strain < 0.03) continue;
      const alpha = Math.min(0.45, strain * 2.2);
      ctx.beginPath();
      ctx.moveTo(link.a.body.position.x, link.a.body.position.y);
      ctx.lineTo(link.b.body.position.x, link.b.body.position.y);
      ctx.strokeStyle = `rgba(200, 75, 49, ${alpha.toFixed(3)})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderDominoShelves(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(22, 21, 20, 0.12)';
    ctx.lineWidth = 1;
    for (const shelf of this.rowShelves) {
      if (shelf.dropped) continue;
      const { min, max } = shelf.body.bounds;
      const y = (min.y + max.y) / 2;
      ctx.beginPath();
      ctx.moveTo(min.x, y);
      ctx.lineTo(max.x, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderVortexField(ctx: CanvasRenderingContext2D): void {
    ctx.save();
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
    ctx.restore();
  }

  private renderPhysicsDebug(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // 1. Mortar constraints (greenish-vermilion tension lines)
    for (const link of this.mortarLinks) {
      const dist = Matter.Vector.magnitude(
        Matter.Vector.sub(link.a.body.position, link.b.body.position),
      );
      const strain = Math.min(1, Math.max(0, (dist / link.restLength - 1) * 6));
      ctx.beginPath();
      ctx.moveTo(link.a.body.position.x, link.a.body.position.y);
      ctx.lineTo(link.b.body.position.x, link.b.body.position.y);
      ctx.strokeStyle = strain > 0.25 ? `rgba(200, 75, 49, ${(0.4 + strain * 0.6).toFixed(2)})` : 'rgba(34, 139, 94, 0.35)';
      ctx.lineWidth = 1 + strain * 1.4;
      ctx.stroke();
    }

    // 2. Domino temporary shelves
    for (const shelf of this.rowShelves) {
      if (shelf.dropped) continue;
      this.strokeBodyVertices(ctx, shelf.body, 'rgba(37, 99, 235, 0.45)', 1.2);
    }

    // 3. Floor boundary line
    if (this.floorBody) {
      const floorTop = this.floorBody.position.y - WALL_THICKNESS / 2;
      ctx.beginPath();
      ctx.moveTo(0, floorTop);
      ctx.lineTo(this.width, floorTop);
      ctx.strokeStyle = 'rgba(200, 75, 49, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 4. Glyph rigid-body collision polygons + velocity vectors
    for (const g of this.glyphs) {
      const color = g.body.isStatic
        ? 'rgba(100, 116, 139, 0.45)'
        : 'rgba(200, 75, 49, 0.68)';
      this.strokeBodyVertices(ctx, g.body, color, 1);

      // Velocity vector arrow
      if (!g.body.isStatic) {
        const vx = g.body.velocity.x * 5;
        const vy = g.body.velocity.y * 5;
        if (Math.hypot(vx, vy) > 2) {
          ctx.beginPath();
          ctx.moveTo(g.body.position.x, g.body.position.y);
          ctx.lineTo(g.body.position.x + vx, g.body.position.y + vy);
          ctx.strokeStyle = 'rgba(37, 99, 235, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  private strokeBodyVertices(
    ctx: CanvasRenderingContext2D,
    body: Matter.Body,
    strokeStyle: string,
    lineWidth: number,
  ): void {
    const verts = body.vertices;
    if (verts.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    for (let i = 1; i < verts.length; i++) {
      ctx.lineTo(verts[i].x, verts[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  // ---------------------------------------------------------------------------
  // Pointer Interaction (Grab & Throw / Click Shockwave / Vortex Steering)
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
    this.pointer = { x: pt.x, y: pt.y, down: true, inside: true };

    if (this.params.effect === 'gravity-vortex' && !this.vortexReleased) {
      this.vortexPointerOverride = true;
      this.vortexCenter = { x: pt.x, y: pt.y };
      return;
    }

    if (this.params.pointerMode === 'blast') {
      this.triggerBlastAt(pt.x, pt.y, 0.9);
      return;
    }

    if (this.params.pointerMode === 'drag') {
      const bodies = this.glyphs.map((g) => g.body);
      const hits = Matter.Query.point(bodies, pt);
      if (hits.length > 0) {
        const hitBody = hits[0];
        const entity = this.glyphs.find((g) => g.body === hitBody);
        if (entity && hitBody.isStatic) {
          this.releaseGlyph(entity, 0);
        }
        const localPoint = Matter.Vector.rotate(
          Matter.Vector.sub(pt, hitBody.position),
          -hitBody.angle,
        );
        this.dragConstraint = Matter.Constraint.create({
          pointA: { x: pt.x, y: pt.y },
          bodyB: hitBody,
          pointB: localPoint,
          stiffness: 0.22,
          damping: 0.1,
          length: 0,
        });
        Matter.World.add(this.world, this.dragConstraint);
        this.canvas.setPointerCapture(e.pointerId);
      } else if (this.params.effect === 'shockwave-blast') {
        // Clicking empty canvas in shockwave mode fires an extra blast!
        this.triggerBlastAt(pt.x, pt.y, 0.85);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e);
    this.pointer.x = pt.x;
    this.pointer.y = pt.y;
    this.pointer.inside = true;

    if (this.dragConstraint) {
      this.dragConstraint.pointA = { x: pt.x, y: pt.y };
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
  // Telemetry for Live Debug Bar
  // ---------------------------------------------------------------------------

  private pushStats(force: boolean): void {
    if (!this.onStats) return;
    if (!force && this.glyphs.length === 0) return;

    let releasedCount = 0;
    let activeCords = 0;
    for (const g of this.glyphs) {
      if (g.released) releasedCount++;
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
    } else if (this.settledTime > 0.6) {
      phase = 'settled';
    }

    this.onStats({
      phase,
      elapsed: this.elapsed,
      releasedCount,
      totalCount: this.glyphs.length,
      activeConstraints: this.mortarLinks.length + activeCords,
      fps: avgFps,
    });
  }
}
