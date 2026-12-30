import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Maximize2,
  RotateCw,
  Scan,
  Loader2,
} from 'lucide-react';
import {
  DEFAULT_QUAD,
  FULL_QUAD,
  clamp01,
  cloneQuad,
} from '../engine/geometry';
import {
  decodeImageToCanvas,
  detectQuadFromBlob,
  releaseCanvas,
  rotateCanvas,
} from '../engine/processor';
import type { Quad, Rotation } from '../engine/types';

export interface CropQueueItem {
  id: string;
  blob: Blob;
  initialQuad?: Quad;
  initialRotation?: Rotation;
}

export interface CropResult {
  id: string;
  blob: Blob;
  quad: Quad;
  rotation: Rotation;
}

interface CropViewProps {
  items: CropQueueItem[];
  autoDetectDefault?: boolean;
  onCancel: () => void;
  onComplete: (results: CropResult[]) => Promise<void> | void;
}

interface DisplayRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function CropView({
  items,
  autoDetectDefault = true,
  onCancel,
  onComplete,
}: CropViewProps) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<CropResult[]>([]);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [quad, setQuad] = useState<Quad>(cloneQuad(DEFAULT_QUAD));
  const [detecting, setDetecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [loupePos, setLoupePos] = useState<{ x: number; y: number } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [displayRect, setDisplayRect] = useState<DisplayRect>({ left: 0, top: 0, width: 1, height: 1 });
  const [imgSize, setImgSize] = useState({ width: 1, height: 1 });

  const currentItem = items[index];

  const fitAndPaint = useCallback(() => {
    const stage = stageRef.current;
    const src = imageCanvasRef.current;
    const dest = displayCanvasRef.current;
    if (!stage || !src || !dest || !src.width || !src.height) return;

    const pad = 26;
    const sw = Math.max(100, stage.clientWidth - pad * 2);
    const sh = Math.max(100, stage.clientHeight - pad * 2);
    const scale = Math.min(sw / src.width, sh / src.height);
    const dw = Math.max(1, Math.round(src.width * scale));
    const dh = Math.max(1, Math.round(src.height * scale));
    const left = Math.round((stage.clientWidth - dw) / 2);
    const top = Math.round((stage.clientHeight - dh) / 2);

    setDisplayRect({ left, top, width: dw, height: dh });
    setImgSize({ width: src.width, height: src.height });

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    dest.width = Math.round(dw * dpr);
    dest.height = Math.round(dh * dpr);
    dest.style.width = `${dw}px`;
    dest.style.height = `${dh}px`;
    const ctx = dest.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, dw, dh);
      ctx.drawImage(src, 0, 0, dw, dh);
    }
  }, []);

  // Load current item into offscreen canvas & auto-detect quad if needed
  useEffect(() => {
    if (!currentItem) return;
    let cancelled = false;

    const initRot = currentItem.initialRotation ?? 0;
    setRotation(initRot);
    setActiveCorner(null);
    setLoupePos(null);

    async function load() {
      const decoded = await decodeImageToCanvas(currentItem.blob, 1600);
      if (cancelled) {
        releaseCanvas(decoded.canvas);
        return;
      }
      const rotated = rotateCanvas(decoded.canvas, initRot);
      if (rotated !== decoded.canvas) releaseCanvas(decoded.canvas);

      releaseCanvas(imageCanvasRef.current);
      imageCanvasRef.current = rotated;
      fitAndPaint();

      if (currentItem.initialQuad) {
        setQuad(cloneQuad(currentItem.initialQuad));
      } else if (autoDetectDefault) {
        setDetecting(true);
        const det = await detectQuadFromBlob(currentItem.blob, initRot);
        if (!cancelled) {
          setQuad(det.confidence >= 0.3 ? det.quad : cloneQuad(DEFAULT_QUAD));
          setDetecting(false);
        }
      } else {
        setQuad(cloneQuad(DEFAULT_QUAD));
      }
    }

    load();
    window.addEventListener('resize', fitAndPaint);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', fitAndPaint);
    };
  }, [currentItem, autoDetectDefault, fitAndPaint]);

  useEffect(() => {
    return () => {
      releaseCanvas(imageCanvasRef.current);
    };
  }, []);

  // Paint magnifier loupe while dragging a corner
  useEffect(() => {
    if (activeCorner === null || !loupeCanvasRef.current || !imageCanvasRef.current) return;
    const src = imageCanvasRef.current;
    const lCanvas = loupeCanvasRef.current;
    const ctx = lCanvas.getContext('2d');
    if (!ctx) return;

    const size = 128;
    const zoom = 2.6;
    const corner = quad[activeCorner];
    const cx = corner.x * src.width;
    const cy = corner.y * src.height;
    const sampleSize = Math.min(src.width, src.height) / (3.2 * zoom);

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0A0E17';
    ctx.fillRect(0, 0, size, size);

    ctx.drawImage(
      src,
      cx - sampleSize / 2,
      cy - sampleSize / 2,
      sampleSize,
      sampleSize,
      0,
      0,
      size,
      size
    );

    // Crisp crosshair
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size / 2 - 14, size / 2);
    ctx.lineTo(size / 2 + 14, size / 2);
    ctx.moveTo(size / 2, size / 2 - 14);
    ctx.lineTo(size / 2, size / 2 + 14);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }, [activeCorner, quad]);

  const handleRotate = async () => {
    const nextRot = (((rotation + 90) % 360) as Rotation);
    setRotation(nextRot);
    // Rotate existing quad 90° clockwise in normalized coordinates: (x, y) -> (1 - y, x)
    setQuad((prev) => [
      { x: 1 - prev[3].y, y: prev[3].x },
      { x: 1 - prev[0].y, y: prev[0].x },
      { x: 1 - prev[1].y, y: prev[1].x },
      { x: 1 - prev[2].y, y: prev[2].x },
    ]);
    if (imageCanvasRef.current) {
      const rotated = rotateCanvas(imageCanvasRef.current, 90);
      releaseCanvas(imageCanvasRef.current);
      imageCanvasRef.current = rotated;
      fitAndPaint();
    }
  };

  const handleAutoDetect = async () => {
    if (!currentItem || detecting) return;
    setDetecting(true);
    const det = await detectQuadFromBlob(currentItem.blob, rotation);
    setQuad(det.confidence >= 0.25 ? det.quad : cloneQuad(DEFAULT_QUAD));
    setDetecting(false);
  };

  const clientToNormalized = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return { x: 0.5, y: 0.5 };
    const rect = stage.getBoundingClientRect();
    const x = (clientX - rect.left - displayRect.left) / Math.max(displayRect.width, 1);
    const y = (clientY - rect.top - displayRect.top) / Math.max(displayRect.height, 1);
    return { x: clamp01(x), y: clamp01(y) };
  };

  const handleCornerDown = (idx: number, e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveCorner(idx);
    setLoupePos(quad[idx]);
  };

  const handleCornerMove = (idx: number, e: React.PointerEvent<HTMLElement>) => {
    if (activeCorner !== idx) return;
    e.preventDefault();
    const pt = clientToNormalized(e.clientX, e.clientY);
    setQuad((prev) => {
      const next = cloneQuad(prev);
      next[idx] = pt;
      return next;
    });
    setLoupePos(pt);
  };

  const handleCornerUp = (idx: number, e: React.PointerEvent<HTMLElement>) => {
    if (activeCorner === idx) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setActiveCorner(null);
      setLoupePos(null);
    }
  };

  const handleConfirm = async () => {
    if (!currentItem || submitting) return;
    const itemRes: CropResult = {
      id: currentItem.id,
      blob: currentItem.blob,
      quad: cloneQuad(quad),
      rotation,
    };
    const nextResults = [...results, itemRes];

    if (index + 1 < items.length) {
      setResults(nextResults);
      setIndex(index + 1);
      return;
    }

    setSubmitting(true);
    try {
      await onComplete(nextResults);
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentItem) return null;

  const isLast = index + 1 === items.length;
  const polygonPoints = quad
    .map((p) => `${p.x * displayRect.width},${p.y * displayRect.height}`)
    .join(' ');

  // Position magnifier opposite side of active corner
  const loupeSideClass = loupePos && loupePos.x < 0.5 ? 'right-4' : 'left-4';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070A11] text-white animate-view-enter">
      {/* Header */}
      <header className="scanner-safe-top z-20 flex h-14 items-center justify-between border-b border-white/10 px-4">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Quay lại"
          className="pressable flex h-10 w-10 items-center justify-center rounded-full bg-white/10"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="text-center">
          <h1 className="text-sm font-semibold">
            {items.length > 1 ? `Cắt góc (${index + 1}/${items.length})` : 'Căn chỉnh 4 góc'}
          </h1>
          {detecting && (
            <p className="text-[11px] text-blue-300 flex items-center justify-center gap-1">
              <Loader2 size={11} className="animate-spin" />
              Đang tìm viền giấy...
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleConfirm}
          disabled={submitting}
          className="pressable flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Check size={16} />
          )}
          {isLast ? 'Hoàn tất' : 'Tiếp theo'}
        </button>
      </header>

      {/* Crop Stage */}
      <main
        ref={stageRef}
        className="relative flex-1 overflow-hidden select-none"
        style={{ touchAction: 'none' }}
      >
        <div
          className="absolute"
          style={{
            left: displayRect.left,
            top: displayRect.top,
            width: displayRect.width,
            height: displayRect.height,
          }}
        >
          <canvas
            ref={displayCanvasRef}
            className="block rounded-sm"
            aria-label={`Ảnh tài liệu ${imgSize.width}x${imgSize.height}`}
          />

          {/* Dimmed outside mask + bright quad border */}
          <svg
            width={displayRect.width}
            height={displayRect.height}
            viewBox={`0 0 ${displayRect.width} ${displayRect.height}`}
            className="pointer-events-none absolute inset-0"
          >
            <defs>
              <mask id="crop-hole-mask">
                <rect width="100%" height="100%" fill="white" />
                <polygon points={polygonPoints} fill="black" />
              </mask>
            </defs>
            <rect
              width="100%"
              height="100%"
              fill="rgba(0, 0, 0, 0.56)"
              mask="url(#crop-hole-mask)"
            />
            <polygon
              points={polygonPoints}
              fill="rgba(59, 130, 246, 0.08)"
              stroke="#3B82F6"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>

          {/* 4 draggable touch-friendly corner handles */}
          {quad.map((pt, i) => {
            const isActive = activeCorner === i;
            return (
              <button
                key={i}
                type="button"
                aria-label={`Góc ${i + 1}`}
                onPointerDown={(e) => handleCornerDown(i, e)}
                onPointerMove={(e) => handleCornerMove(i, e)}
                onPointerUp={(e) => handleCornerUp(i, e)}
                onPointerCancel={(e) => handleCornerUp(i, e)}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-full cursor-grab active:cursor-grabbing"
                style={{
                  left: pt.x * displayRect.width,
                  top: pt.y * displayRect.height,
                  touchAction: 'none',
                }}
              >
                <span
                  className="block rounded-full border-[3px] border-white bg-[#2563EB] shadow-md transition-transform"
                  style={{
                    width: isActive ? 28 : 22,
                    height: isActive ? 28 : 22,
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Floating magnifier loupe */}
        {activeCorner !== null && (
          <div
            className={`pointer-events-none absolute top-4 ${loupeSideClass} z-30 h-32 w-32 overflow-hidden rounded-full border-[3px] border-white shadow-2xl`}
          >
            <canvas ref={loupeCanvasRef} width={128} height={128} className="block h-full w-full" />
          </div>
        )}
      </main>

      {/* Bottom Toolbar */}
      <footer className="scanner-safe-bottom border-t border-white/10 bg-[#0D131F] px-4 pt-3">
        <div className="mx-auto grid max-w-md grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleAutoDetect}
            disabled={detecting}
            className="pressable flex flex-col items-center justify-center gap-1 rounded-xl bg-white/8 py-2.5 text-xs font-medium text-white disabled:opacity-50"
          >
            <Scan size={19} className="text-blue-400" />
            Tự bắt góc
          </button>
          <button
            type="button"
            onClick={() => setQuad(cloneQuad(FULL_QUAD))}
            className="pressable flex flex-col items-center justify-center gap-1 rounded-xl bg-white/8 py-2.5 text-xs font-medium text-white"
          >
            <Maximize2 size={19} className="text-blue-400" />
            Toàn ảnh
          </button>
          <button
            type="button"
            onClick={handleRotate}
            className="pressable flex flex-col items-center justify-center gap-1 rounded-xl bg-white/8 py-2.5 text-xs font-medium text-white"
          >
            <RotateCw size={19} className="text-blue-400" />
            Xoay 90°
          </button>
        </div>
      </footer>
    </div>
  );
}
