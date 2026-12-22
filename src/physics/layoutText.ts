import { getFontFamily } from '../presets';
import type { GlyphToken, SimParams } from '../types';

interface RawSegment {
  text: string;
  isSpace: boolean;
}

/**
 * Splits a single line of text according to the chosen granularity
 * while keeping CJK characters and Latin words natural.
 */
function segmentLine(line: string, granularity: SimParams['granularity']): RawSegment[] {
  if (granularity === 'line') {
    const trimmed = line.trim();
    return trimmed ? [{ text: trimmed, isSpace: false }] : [];
  }

  if (granularity === 'char') {
    // Use Array.from to safely handle astral Unicode characters / emoji
    return Array.from(line).map((ch) => ({
      text: ch,
      isSpace: /\s/.test(ch),
    }));
  }

  // 'word' granularity: keep contiguous Latin/numeric words together,
  // split CJK characters individually (or short punctuation attached) so mixed text works cleanly.
  const regex = /(\s+|[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*|[\u4e00-\u9fff\u3400-\u4dbf]|[^\sA-Za-z0-9\u4e00-\u9fff\u3400-\u4dbf]+)/g;
  const matches = line.match(regex) ?? [];
  return matches.map((chunk) => ({
    text: chunk,
    isSpace: /^\s+$/.test(chunk),
  }));
}

/**
 * Wraps user paragraphs cleanly to fit within maxWidth, then computes exact
 * ink-tight bounding boxes for every token using Canvas TextMetrics.
 */
export function layoutTextTokens(
  params: SimParams,
  stageWidth: number,
  stageHeight: number,
  ctx: CanvasRenderingContext2D,
): GlyphToken[] {
  const fontFamily = getFontFamily(params.fontStyle);
  const fontSize = Math.max(16, Math.min(140, params.fontSize));
  const font = `${params.fontWeight} ${fontSize}px ${fontFamily}`;

  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const extraTracking = params.letterSpacing * fontSize;
  const maxLineWidth = Math.max(220, Math.min(stageWidth - 96, 880));

  const measureSegWidth = (seg: RawSegment): number => {
    const base = ctx.measureText(seg.text).width;
    if (seg.isSpace) return base;
    // Add tracking for multi-char tokens (word/line) between glyphs and trailing spacing
    const charCount = Array.from(seg.text).length;
    return base + Math.max(0, charCount - 1) * (params.granularity === 'char' ? 0 : extraTracking * 0.35);
  };

  // 1. Break input text into visual wrapped lines
  const inputLines = params.text.replace(/\r\n/g, '\n').split('\n');
  const visualLines: { segments: RawSegment[]; widths: number[]; totalWidth: number }[] = [];

  for (const rawLine of inputLines) {
    if (rawLine.trim().length === 0) {
      visualLines.push({ segments: [], widths: [], totalWidth: 0 });
      continue;
    }

    const segs = segmentLine(rawLine, params.granularity);
    let currentSegs: RawSegment[] = [];
    let currentWidths: number[] = [];
    let currentWidth = 0;

    for (const seg of segs) {
      const w = measureSegWidth(seg);
      const gap = currentSegs.length > 0 && !seg.isSpace ? extraTracking : 0;

      if (
        params.granularity !== 'line' &&
        currentSegs.length > 0 &&
        currentWidth + gap + w > maxLineWidth
      ) {
        // Trim trailing whitespace on wrapped line
        while (currentSegs.length > 0 && currentSegs[currentSegs.length - 1].isSpace) {
          currentSegs.pop();
          currentWidths.pop();
        }
        const finalWidth = currentWidths.reduce((acc, cw, idx) => {
          const prevSpace = idx > 0 && currentSegs[idx].isSpace;
          return acc + cw + (idx > 0 && !prevSpace ? extraTracking : 0);
        }, 0);
        if (currentSegs.length > 0) {
          visualLines.push({
            segments: currentSegs,
            widths: currentWidths,
            totalWidth: finalWidth,
          });
        }
        currentSegs = [];
        currentWidths = [];
        currentWidth = 0;
        if (seg.isSpace) continue;
      }

      currentSegs.push(seg);
      currentWidths.push(w);
      currentWidth += gap + w;
    }

    while (currentSegs.length > 0 && currentSegs[currentSegs.length - 1].isSpace) {
      currentSegs.pop();
      currentWidths.pop();
    }
    if (currentSegs.length > 0) {
      const finalWidth = currentWidths.reduce((acc, cw, idx) => {
        const isSp = currentSegs[idx].isSpace;
        return acc + cw + (idx > 0 && !isSp ? extraTracking : 0);
      }, 0);
      visualLines.push({
        segments: currentSegs,
        widths: currentWidths,
        totalWidth: finalWidth,
      });
    }
  }

  // Remove leading/trailing empty lines
  while (visualLines.length > 0 && visualLines[0].segments.length === 0) {
    visualLines.shift();
  }
  while (visualLines.length > 0 && visualLines[visualLines.length - 1].segments.length === 0) {
    visualLines.pop();
  }

  if (visualLines.length === 0) {
    ctx.restore();
    return [];
  }

  // 2. Compute vertical placement: sit gracefully slightly above vertical center (like a gallery wall)
  const lineAdvance = fontSize * params.lineHeight;
  const blockHeight = (visualLines.length - 1) * lineAdvance + fontSize;
  const blockMaxWidth = Math.max(...visualLines.map((l) => l.totalWidth));

  // Leave generous fall space below the wall (sit around 36%–44% vertical center)
  const idealCenterY = Math.max(blockHeight / 2 + 64, Math.min(stageHeight * 0.41, stageHeight - blockHeight / 2 - 140));
  const firstBaselineY = idealCenterY - blockHeight / 2 + fontSize * 0.82;
  const blockLeftX = (stageWidth - blockMaxWidth) / 2;

  const tokens: GlyphToken[] = [];
  let idCounter = 0;

  // Reference metrics for fallback when browser lacks actualBoundingBox
  const refMetrics = ctx.measureText('永Hg');
  const fallbackAscent = refMetrics.actualBoundingBoxAscent || fontSize * 0.78;
  const fallbackDescent = refMetrics.actualBoundingBoxDescent || fontSize * 0.2;

  visualLines.forEach((line, rowIdx) => {
    if (line.segments.length === 0) return;

    const baselineY = firstBaselineY + rowIdx * lineAdvance;
    let cursorX =
      params.textAlign === 'center'
        ? (stageWidth - line.totalWidth) / 2
        : blockLeftX;

    const nonSpaceCount = line.segments.filter((s) => !s.isSpace).length;
    let colIdx = 0;

    line.segments.forEach((seg, segIdx) => {
      const segW = line.widths[segIdx];
      if (segIdx > 0 && !seg.isSpace) {
        cursorX += extraTracking;
      }

      if (!seg.isSpace) {
        const m = ctx.measureText(seg.text);
        const left = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0;
        const right =
          Number.isFinite(m.actualBoundingBoxRight) && m.actualBoundingBoxRight > 0
            ? m.actualBoundingBoxRight
            : segW;
        const ascent =
          Number.isFinite(m.actualBoundingBoxAscent) && m.actualBoundingBoxAscent > 0
            ? m.actualBoundingBoxAscent
            : fallbackAscent;
        const descent = Number.isFinite(m.actualBoundingBoxDescent)
          ? m.actualBoundingBoxDescent
          : fallbackDescent;

        const inkLeft = cursorX - left;
        const inkRight = cursorX + right;
        const inkTop = baselineY - ascent;
        const inkBottom = baselineY + descent;

        const cx = (inkLeft + inkRight) / 2;
        const cy = (inkTop + inkBottom) / 2;
        const inkW = Math.max(fontSize * 0.2, inkRight - inkLeft);
        const inkH = Math.max(fontSize * 0.2, inkBottom - inkTop);

        tokens.push({
          id: idCounter++,
          text: seg.text,
          row: rowIdx,
          col: colIdx++,
          rowCount: visualLines.length,
          colCountInRow: nonSpaceCount,
          x: cx,
          y: cy,
          width: inkW,
          height: inkH,
          drawOffsetX: cursorX - cx,
          drawOffsetY: baselineY - cy,
          font,
        });
      }

      cursorX += segW;
    });
  });

  ctx.restore();
  return tokens;
}
