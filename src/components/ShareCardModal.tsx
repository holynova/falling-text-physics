import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { UI_COPY, type Locale } from '../i18n';
import type { SimParams } from '../types';

export const DEMO_URL = 'https://tools.xiaosang.cc/falling-text-physics/';
export const REPO_URL = 'https://github.com/holynova/falling-text-physics';

interface ShareCardModalProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  sourceCanvas: HTMLCanvasElement | null;
  effectName: string;
  params: SimParams;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  open,
  locale,
  onClose,
  sourceCanvas,
  effectName,
  params,
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = UI_COPY[locale];

  useEffect(() => {
    if (!open) return;
    window.umami?.track('share_card_open', { effect: params.effect });

    let cancelled = false;
    setError(null);

    const buildCard = async () => {
      try {
        const cardW = 1080;
        const cardH = 1320;
        const out = document.createElement('canvas');
        out.width = cardW;
        out.height = cardH;
        const ctx = out.getContext('2d');
        if (!ctx) throw new Error(copy.shareCanvasErr);

        ctx.fillStyle = '#EAE4D9';
        ctx.fillRect(0, 0, cardW, cardH);

        const pad = 44;
        const innerW = cardW - pad * 2;
        const innerH = cardH - pad * 2;
        ctx.fillStyle = '#FAF8F4';
        roundRect(ctx, pad, pad, innerW, innerH, 24);
        ctx.fill();
        ctx.strokeStyle = 'rgba(22, 21, 20, 0.09)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const snapX = pad + 32;
        const snapY = pad + 32;
        const snapW = innerW - 64;
        const snapH = 840;

        ctx.save();
        roundRect(ctx, snapX, snapY, snapW, snapH, 16);
        ctx.clip();
        ctx.fillStyle = '#F4F1EA';
        ctx.fillRect(snapX, snapY, snapW, snapH);

        if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
          const srcAspect = sourceCanvas.width / sourceCanvas.height;
          const dstAspect = snapW / snapH;
          let drawW = snapW;
          let drawH = snapH;
          let drawX = snapX;
          let drawY = snapY;

          if (srcAspect > dstAspect) {
            drawH = snapH;
            drawW = snapH * srcAspect;
            drawX = snapX - (drawW - snapW) / 2;
          } else {
            drawW = snapW;
            drawH = snapW / srcAspect;
            drawY = snapY - (drawH - snapH) / 2;
          }
          ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);
        }
        ctx.restore();

        ctx.strokeStyle = 'rgba(22, 21, 20, 0.08)';
        ctx.lineWidth = 2;
        roundRect(ctx, snapX, snapY, snapW, snapH, 16);
        ctx.stroke();

        const metaTop = snapY + snapH + 46;

        ctx.fillStyle = '#2E2A26';
        roundRect(ctx, snapX, metaTop, 18, 15, 3);
        ctx.fill();
        roundRect(ctx, snapX + 22, metaTop, 20, 15, 3);
        ctx.fill();
        ctx.save();
        ctx.translate(snapX + 12, metaTop + 28);
        ctx.rotate(-0.24);
        ctx.fillStyle = '#B85038';
        roundRect(ctx, -10, -7, 20, 15, 3);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#2E2A26';
        ctx.font =
          locale === 'en'
            ? '700 34px "Newsreader", Georgia, serif'
            : '700 40px "Noto Serif SC", "Songti SC", Georgia, serif';
        ctx.fillText(copy.shareCardTitle, snapX + 60, metaTop + 28);

        ctx.fillStyle = '#5C5852';
        ctx.font = '500 22px "Noto Sans SC", -apple-system, sans-serif';
        ctx.fillText(
          copy.shareCardMeta(effectName, params.gravityY.toFixed(2), params.restitution.toFixed(2)),
          snapX,
          metaTop + 86,
        );

        ctx.fillStyle = '#8D877F';
        ctx.font = '400 20px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(`v${__APP_VERSION__}  ·  tools.xiaosang.cc/falling-text-physics`, snapX, metaTop + 132);

        ctx.strokeStyle = 'rgba(22, 21, 20, 0.08)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(snapX, metaTop + 168);
        ctx.lineTo(snapX + snapW - 210, metaTop + 168);
        ctx.stroke();

        ctx.fillStyle = '#5C5852';
        ctx.font = '400 20px "Noto Sans SC", -apple-system, sans-serif';
        ctx.fillText(copy.shareCardCta, snapX, metaTop + 212);

        const qrSize = 180;
        const qrCanvas = document.createElement('canvas');
        await QRCode.toCanvas(qrCanvas, DEMO_URL, {
          width: qrSize,
          margin: 1,
          color: { dark: '#161514', light: '#FFFFFF' },
          errorCorrectionLevel: 'M',
        });

        const qrX = snapX + snapW - qrSize;
        const qrY = metaTop + 34;
        ctx.fillStyle = '#FFFFFF';
        roundRect(ctx, qrX - 10, qrY - 10, qrSize + 20, qrSize + 20, 12);
        ctx.fill();
        ctx.strokeStyle = 'rgba(22, 21, 20, 0.1)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

        if (!cancelled) {
          setDataUrl(out.toDataURL('image/png'));
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : copy.shareFail);
        }
      }
    };

    buildCard();
    return () => {
      cancelled = true;
    };
  }, [open, locale, sourceCanvas, effectName, params, copy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `falling-text-${params.effect}.png`;
    a.click();
    window.umami?.track('share_card_download', { effect: params.effect, format: 'png' });
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(DEMO_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) {
      handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: copy.shareCardTitle,
        text: effectName,
        url: DEMO_URL,
      });
    } catch {
      // User cancelled native share
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={copy.shareModalAria}
      onClick={onClose}
    >
      <div className="share-modal" onClick={(e) => e.stopPropagation()}>
        <div className="share-modal-head">
          <h3>{copy.shareModalTitle}</h3>
          <button
            type="button"
            className="drawer-close"
            onClick={onClose}
            aria-label={copy.shareModalClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="share-preview-box">
          {error ? (
            <p className="share-error">{error}</p>
          ) : dataUrl ? (
            <img src={dataUrl} alt={copy.shareImgAlt} className="share-preview-img" />
          ) : (
            <p className="share-loading">{copy.shareLoading}</p>
          )}
        </div>

        <div className="share-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={handleDownload}
            disabled={!dataUrl}
          >
            <Download size={14} />
            {copy.shareDownload}
          </button>
          <button type="button" className="secondary-btn" onClick={handleCopyLink}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? copy.shareCopied : copy.shareCopyLink}
          </button>
          {'share' in navigator && (
            <button type="button" className="secondary-btn" onClick={handleNativeShare}>
              <Share2 size={14} />
              {copy.shareNative}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
