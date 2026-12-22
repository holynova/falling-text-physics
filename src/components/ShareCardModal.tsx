import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import type { SimParams } from '../types';

export const DEMO_URL = 'https://tools.xiaosang.cc/falling-text-physics/';
export const REPO_URL = 'https://github.com/holynova/falling-text-physics';

interface ShareCardModalProps {
  open: boolean;
  onClose: () => void;
  sourceCanvas: HTMLCanvasElement | null;
  effectName: string;
  params: SimParams;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  open,
  onClose,
  sourceCanvas,
  effectName,
  params,
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        if (!ctx) throw new Error('无法初始化画布');

        // Outer warm-paper sheet
        ctx.fillStyle = '#F3F1EC';
        ctx.fillRect(0, 0, cardW, cardH);

        // Inner card frame
        const pad = 44;
        const innerW = cardW - pad * 2;
        const innerH = cardH - pad * 2;
        ctx.fillStyle = '#FFFFFF';
        roundRect(ctx, pad, pad, innerW, innerH, 24);
        ctx.fill();
        ctx.strokeStyle = 'rgba(22, 21, 20, 0.09)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Snapshot viewport area
        const snapX = pad + 32;
        const snapY = pad + 32;
        const snapW = innerW - 64;
        const snapH = 840;

        ctx.save();
        roundRect(ctx, snapX, snapY, snapW, snapH, 16);
        ctx.clip();
        ctx.fillStyle = '#FAF9F6';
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

        // Subtle frame border around snapshot
        ctx.strokeStyle = 'rgba(22, 21, 20, 0.08)';
        ctx.lineWidth = 2;
        roundRect(ctx, snapX, snapY, snapW, snapH, 16);
        ctx.stroke();

        // Footer metadata section
        const metaTop = snapY + snapH + 46;

        // Brand mark blocks
        ctx.fillStyle = '#161514';
        roundRect(ctx, snapX, metaTop, 18, 15, 3);
        ctx.fill();
        roundRect(ctx, snapX + 22, metaTop, 20, 15, 3);
        ctx.fill();
        ctx.save();
        ctx.translate(snapX + 12, metaTop + 28);
        ctx.rotate(-0.24);
        ctx.fillStyle = '#C84B31';
        roundRect(ctx, -10, -7, 20, 15, 3);
        ctx.fill();
        ctx.restore();

        // Title & subtitle
        ctx.fillStyle = '#161514';
        ctx.font = '700 40px "Noto Serif SC", "Songti SC", Georgia, serif';
        ctx.fillText('落字 · 真实物理文字实验室', snapX + 60, metaTop + 28);

        ctx.fillStyle = '#5C5852';
        ctx.font = '500 22px "Noto Sans SC", -apple-system, sans-serif';
        ctx.fillText(
          `当前模式：${effectName}  ·  重力 ${params.gravityY.toFixed(2)}G  ·  弹性 ${params.restitution.toFixed(2)}`,
          snapX,
          metaTop + 86,
        );

        ctx.fillStyle = '#8D877F';
        ctx.font = '400 20px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(`v${__APP_VERSION__}  ·  tools.xiaosang.cc/falling-text-physics`, snapX, metaTop + 132);

        // Divider rule
        ctx.strokeStyle = 'rgba(22, 21, 20, 0.08)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(snapX, metaTop + 168);
        ctx.lineTo(snapX + snapW - 210, metaTop + 168);
        ctx.stroke();

        ctx.fillStyle = '#5C5852';
        ctx.font = '400 21px "Noto Sans SC", -apple-system, sans-serif';
        ctx.fillText('扫码在浏览器体验真实刚体落字与实时调参', snapX, metaTop + 212);

        // Offline scannable QR code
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
          setError(err instanceof Error ? err.message : '生成分享卡片失败');
        }
      }
    };

    buildCard();
    return () => {
      cancelled = true;
    };
  }, [open, sourceCanvas, effectName, params]);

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
        title: '落字 · 真实物理文字实验室',
        text: `正在体验「${effectName}」真实刚体物理落字效果`,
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
      aria-label="生成分享卡片"
      onClick={onClose}
    >
      <div className="share-modal" onClick={(e) => e.stopPropagation()}>
        <div className="share-modal-head">
          <h3>分享当前画面卡片</h3>
          <button
            type="button"
            className="drawer-close"
            onClick={onClose}
            aria-label="关闭分享弹窗"
          >
            <X size={16} />
          </button>
        </div>

        <div className="share-preview-box">
          {error ? (
            <p className="share-error">{error}</p>
          ) : dataUrl ? (
            <img src={dataUrl} alt="落字物理画面分享卡片预览" className="share-preview-img" />
          ) : (
            <p className="share-loading">正在渲染高分辨率卡片与离线二维码...</p>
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
            下载 PNG 卡片
          </button>
          <button type="button" className="secondary-btn" onClick={handleCopyLink}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? '已复制链接' : '复制链接'}
          </button>
          {'share' in navigator && (
            <button type="button" className="secondary-btn" onClick={handleNativeShare}>
              <Share2 size={14} />
              系统分享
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
