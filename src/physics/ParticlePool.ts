const MAX_DUST = 240;
const MAX_INK = 2600;
const MAX_TRAILS = 360;

/**
 * Zero-GC Struct-of-Arrays (SoA) TypedArray pool for:
 * - Masonry dust grains (up to 240)
 * - Dissolved stroke ink grains & rain droplets (up to 2,600)
 * - Tapered streak trails (up to 360)
 *
 * Uses O(1) swap-with-last deletion and SINGLE-PASS pre-allocated bucket
 * index lists (9x fewer loop iterations than multi-pass filtering).
 */
export class ParticlePool {
  // Dust particles
  public dustCount = 0;
  private dx = new Float32Array(MAX_DUST);
  private dy = new Float32Array(MAX_DUST);
  private dvx = new Float32Array(MAX_DUST);
  private dvy = new Float32Array(MAX_DUST);
  private dSize = new Float32Array(MAX_DUST);
  private dAlpha = new Float32Array(MAX_DUST);
  private dLife = new Float32Array(MAX_DUST);
  private dMaxLife = new Float32Array(MAX_DUST);

  // Dissolved stroke ink grains
  public inkCount = 0;
  private ix = new Float32Array(MAX_INK);
  private iy = new Float32Array(MAX_INK);
  private ivx = new Float32Array(MAX_INK);
  private ivy = new Float32Array(MAX_INK);
  private iSize = new Float32Array(MAX_INK);
  private iAlpha = new Float32Array(MAX_INK);
  private iLife = new Float32Array(MAX_INK);
  private iMaxLife = new Float32Array(MAX_INK);
  private iGravScale = new Float32Array(MAX_INK);
  /** 0 = charcoal/moonlight ink, 1 = sepia, 2 = vermilion ember, 3 = amber-gold spark, 4 = ash/smoke */
  private iTone = new Uint8Array(MAX_INK);

  // Tapered streak trails
  public trailCount = 0;
  private tx1 = new Float32Array(MAX_TRAILS);
  private ty1 = new Float32Array(MAX_TRAILS);
  private tx2 = new Float32Array(MAX_TRAILS);
  private ty2 = new Float32Array(MAX_TRAILS);
  private tLife = new Float32Array(MAX_TRAILS);
  private tMaxLife = new Float32Array(MAX_TRAILS);

  // Pre-allocated zero-GC single-pass bucket index lists
  private dustBuckets = [
    new Uint16Array(MAX_DUST),
    new Uint16Array(MAX_DUST),
    new Uint16Array(MAX_DUST),
  ];
  private dustBucketLen = new Int32Array(3);

  private inkBuckets: Uint16Array[] = Array.from({ length: 15 }, () => new Uint16Array(MAX_INK));
  private inkBucketLen = new Int32Array(15);

  private trailBuckets = [
    new Uint16Array(MAX_TRAILS),
    new Uint16Array(MAX_TRAILS),
    new Uint16Array(MAX_TRAILS),
  ];
  private trailBucketLen = new Int32Array(3);

  public clear(): void {
    this.dustCount = 0;
    this.inkCount = 0;
    this.trailCount = 0;
  }

  public get hasAny(): boolean {
    return this.dustCount > 0 || this.inkCount > 0 || this.trailCount > 0;
  }

  public spawnDustBurst(x: number, y: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.dustCount >= MAX_DUST) return;
      const idx = this.dustCount++;
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.3 + Math.random() * 0.9) * speed;
      this.dx[idx] = x + (Math.random() - 0.5) * 10;
      this.dy[idx] = y + (Math.random() - 0.5) * 6;
      this.dvx[idx] = Math.cos(angle) * mag;
      this.dvy[idx] = Math.sin(angle) * mag - 0.35;
      this.dSize[idx] = 2 + Math.random() * 2.4;
      this.dAlpha[idx] = 0.24 + Math.random() * 0.24;
      this.dLife[idx] = 0;
      this.dMaxLife[idx] = 0.42 + Math.random() * 0.58;
    }
  }

  public spawnInkGrain(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    alpha: number,
    maxLife: number,
    gravScale = 1,
    tone: 0 | 1 | 2 | 3 | 4 = 0,
  ): void {
    const idx =
      this.inkCount < MAX_INK ? this.inkCount++ : Math.floor(Math.random() * MAX_INK);
    this.ix[idx] = x;
    this.iy[idx] = y;
    this.ivx[idx] = vx;
    this.ivy[idx] = vy;
    this.iSize[idx] = size;
    this.iAlpha[idx] = alpha;
    this.iLife[idx] = 0;
    this.iMaxLife[idx] = maxLife;
    this.iGravScale[idx] = gravScale;
    this.iTone[idx] = tone;
  }

  public spawnTrail(x1: number, y1: number, x2: number, y2: number, maxLife = 0.42): void {
    const idx =
      this.trailCount < MAX_TRAILS ? this.trailCount++ : Math.floor(Math.random() * MAX_TRAILS);
    this.tx1[idx] = x1;
    this.ty1[idx] = y1;
    this.tx2[idx] = x2;
    this.ty2[idx] = y2;
    this.tLife[idx] = 0;
    this.tMaxLife[idx] = maxLife;
  }

  public step(
    dtSec: number,
    gravityX: number,
    gravityY: number,
    floorY: number,
    hasFloor: boolean,
  ): void {
    const damp = Math.pow(0.96, dtSec * 60);
    const inkDamp = Math.pow(0.985, dtSec * 60);
    const stepScale = 60 * dtSec;
    const gravYStep = 0.08 * gravityY * stepScale;
    const gravXStep = 0.08 * gravityX * stepScale;

    let i = this.dustCount;
    while (i-- > 0) {
      const life = this.dLife[i] + dtSec;
      if (life >= this.dMaxLife[i]) {
        const last = --this.dustCount;
        if (i !== last) {
          this.dx[i] = this.dx[last];
          this.dy[i] = this.dy[last];
          this.dvx[i] = this.dvx[last];
          this.dvy[i] = this.dvy[last];
          this.dSize[i] = this.dSize[last];
          this.dAlpha[i] = this.dAlpha[last];
          this.dLife[i] = this.dLife[last];
          this.dMaxLife[i] = this.dMaxLife[last];
        }
        continue;
      }
      this.dLife[i] = life;
      this.dvx[i] *= damp;
      this.dvy[i] = this.dvy[i] * damp + gravYStep;
      this.dx[i] += this.dvx[i] * stepScale;
      this.dy[i] += this.dvy[i] * stepScale;
    }

    let k = this.inkCount;
    while (k-- > 0) {
      const life = this.iLife[k] + dtSec;
      if (life >= this.iMaxLife[k]) {
        const last = --this.inkCount;
        if (k !== last) {
          this.ix[k] = this.ix[last];
          this.iy[k] = this.iy[last];
          this.ivx[k] = this.ivx[last];
          this.ivy[k] = this.ivy[last];
          this.iSize[k] = this.iSize[last];
          this.iAlpha[k] = this.iAlpha[last];
          this.iLife[k] = this.iLife[last];
          this.iMaxLife[k] = this.iMaxLife[last];
          this.iGravScale[k] = this.iGravScale[last];
          this.iTone[k] = this.iTone[last];
        }
        continue;
      }
      this.iLife[k] = life;
      const gs = this.iGravScale[k];
      let vx = this.ivx[k] * inkDamp + gravXStep * gs;
      let vy = this.ivy[k] * inkDamp + gravYStep * gs;
      // Organic rising convection curl for buoyant embers & smoke (gravScale < 0)
      if (gs < 0) {
        vx += Math.sin(life * 8.5 + k * 1.73) * 0.048 * stepScale;
      }
      let nx = this.ix[k] + vx * stepScale;
      let ny = this.iy[k] + vy * stepScale;

      if (hasFloor && gs >= 0 && ny > floorY) {
        ny = floorY;
        vy = -vy * 0.22;
        vx *= 0.65;
      }

      this.ix[k] = nx;
      this.iy[k] = ny;
      this.ivx[k] = vx;
      this.ivy[k] = vy;
    }

    let j = this.trailCount;
    while (j-- > 0) {
      const life = this.tLife[j] + dtSec;
      if (life >= this.tMaxLife[j]) {
        const last = --this.trailCount;
        if (j !== last) {
          this.tx1[j] = this.tx1[last];
          this.ty1[j] = this.ty1[last];
          this.tx2[j] = this.tx2[last];
          this.ty2[j] = this.ty2[last];
          this.tLife[j] = this.tLife[last];
          this.tMaxLife[j] = this.tMaxLife[last];
        }
        continue;
      }
      this.tLife[j] = life;
    }
  }

  public renderDust(ctx: CanvasRenderingContext2D, isDark: boolean): void {
    const n = this.dustCount;
    if (n === 0) return;

    this.dustBucketLen[0] = 0;
    this.dustBucketLen[1] = 0;
    this.dustBucketLen[2] = 0;

    // Single pass bucket classification
    for (let i = 0; i < n; i++) {
      const a = this.dAlpha[i] * (1 - this.dLife[i] / this.dMaxLife[i]);
      const b = a < 0.15 ? 0 : a < 0.28 ? 1 : 2;
      this.dustBuckets[b][this.dustBucketLen[b]++] = i;
    }

    const baseRgb = isDark ? '234, 228, 217' : '46, 42, 38';
    const styles = [
      `rgba(${baseRgb}, 0.12)`,
      `rgba(${baseRgb}, 0.24)`,
      `rgba(${baseRgb}, 0.38)`,
    ];

    for (let b = 0; b < 3; b++) {
      const len = this.dustBucketLen[b];
      if (len === 0) continue;
      ctx.fillStyle = styles[b];
      const bucket = this.dustBuckets[b];
      for (let j = 0; j < len; j++) {
        const idx = bucket[j];
        const s = this.dSize[idx];
        ctx.fillRect(this.dx[idx] - s * 0.5, this.dy[idx] - s * 0.5, s, s);
      }
    }
  }

  public renderInk(ctx: CanvasRenderingContext2D, isDark: boolean): void {
    const n = this.inkCount;
    if (n === 0) return;

    this.inkBucketLen.fill(0);

    // Single pass into 15 (5 tones x 3 alpha bands) pre-allocated bucket lists
    for (let i = 0; i < n; i++) {
      const fade = this.iAlpha[i] * (1 - this.iLife[i] / this.iMaxLife[i]);
      const b = fade < 0.25 ? 0 : fade < 0.56 ? 1 : 2;
      const slot = this.iTone[i] * 3 + b;
      this.inkBuckets[slot][this.inkBucketLen[slot]++] = i;
    }

    const palettes = [
      isDark ? '234, 228, 217' : '46, 42, 38',
      '126, 98, 72',
      '217, 75, 38',
      '242, 158, 36',
      '132, 124, 116',
    ];
    const alphas = [0.18, 0.46, 0.84];

    for (let slot = 0; slot < 15; slot++) {
      const len = this.inkBucketLen[slot];
      if (len === 0) continue;
      const tone = (slot / 3) | 0;
      const band = slot % 3;
      ctx.fillStyle = `rgba(${palettes[tone]}, ${alphas[band]})`;
      const bucket = this.inkBuckets[slot];
      for (let j = 0; j < len; j++) {
        const idx = bucket[j];
        const s = this.iSize[idx];
        ctx.fillRect(this.ix[idx] - s * 0.5, this.iy[idx] - s * 0.5, s, s);
      }
    }
  }

  public renderTrails(ctx: CanvasRenderingContext2D, rgb: string): void {
    const n = this.trailCount;
    if (n === 0) return;

    this.trailBucketLen[0] = 0;
    this.trailBucketLen[1] = 0;
    this.trailBucketLen[2] = 0;

    for (let i = 0; i < n; i++) {
      const fade = 1 - this.tLife[i] / this.tMaxLife[i];
      const b = fade < 0.34 ? 0 : fade < 0.68 ? 1 : 2;
      this.trailBuckets[b][this.trailBucketLen[b]++] = i;
    }

    ctx.lineCap = 'round';
    for (let b = 0; b < 3; b++) {
      const len = this.trailBucketLen[b];
      if (len === 0) continue;
      const alpha = b === 0 ? 0.12 : b === 1 ? 0.28 : 0.52;
      ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
      ctx.lineWidth = b === 0 ? 1 : b === 1 ? 1.5 : 2.1;
      ctx.beginPath();
      const bucket = this.trailBuckets[b];
      for (let j = 0; j < len; j++) {
        const idx = bucket[j];
        ctx.moveTo(this.tx1[idx], this.ty1[idx]);
        ctx.lineTo(this.tx2[idx], this.ty2[idx]);
      }
      ctx.stroke();
    }
  }
}
