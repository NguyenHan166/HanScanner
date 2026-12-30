import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, Check, X } from 'lucide-react';
import { releaseCanvas } from '../engine/processor';

interface SignaturePadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: { name: string; dataUrl: string; aspectRatio: number }) => Promise<void> | void;
}

const INK_COLORS = [
  { id: 'black', label: 'Đen', value: '#0F172A' },
  { id: 'blue', label: 'Xanh', value: '#1D4ED8' },
  { id: 'red', label: 'Đỏ', value: '#DC2626' },
];

export function SignaturePadModal({ isOpen, onClose, onSave }: SignaturePadModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<{ color: string; points: { x: number; y: number }[] }[]>([]);
  const activeStrokeRef = useRef<{ color: string; points: { x: number; y: number }[] } | null>(null);
  const [inkColor, setInkColor] = useState(INK_COLORS[1].value);
  const [name, setName] = useState('Chữ ký chính');
  const [hasInk, setHasInk] = useState(false);
  const [saving, setSaving] = useState(false);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    for (const stroke of strokesRef.current) {
      if (stroke.points.length < 1) continue;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke.points[0].x, stroke.points[0].y, 1.8, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length - 1; i++) {
        const xc = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
        const yc = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, xc, yc);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setHasInk(false);
    setName('Chữ ký chính');

    const setup = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      redraw();
    };

    const raf = requestAnimationFrame(setup);
    window.addEventListener('resize', setup);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', setup);
    };
  }, [isOpen, redraw]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getLocalPoint(e);
    const stroke = { color: inkColor, points: [pt] };
    activeStrokeRef.current = stroke;
    strokesRef.current.push(stroke);
    setHasInk(true);
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    e.preventDefault();
    const pt = getLocalPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.5) {
      pts.push(pt);
      redraw();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeStrokeRef.current) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      activeStrokeRef.current = null;
      redraw();
    }
  };

  const handleClear = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setHasInk(false);
    redraw();
  };

  const handleSave = async () => {
    if (!hasInk || !canvasRef.current || saving) return;
    setSaving(true);
    try {
      const src = canvasRef.current;
      const w = src.width;
      const h = src.height;
      const ctx = src.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const data = ctx.getImageData(0, 0, w, h).data;
      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX <= minX || maxY <= minY) return;

      const pad = 16;
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(w - cropX, maxX - minX + pad * 2);
      const cropH = Math.min(h - cropY, maxY - minY + pad * 2);

      const trimmed = document.createElement('canvas');
      trimmed.width = cropW;
      trimmed.height = cropH;
      try {
        const tCtx = trimmed.getContext('2d');
        if (!tCtx) return;
        tCtx.drawImage(src, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        const dataUrl = trimmed.toDataURL('image/png');
        const aspectRatio = cropH / Math.max(cropW, 1);
        await onSave({ name: name.trim() || 'Chữ ký', dataUrl, aspectRatio });
      } finally {
        releaseCanvas(trimmed);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center animate-backdrop-in"
      style={{ backgroundColor: 'var(--bg-scrim)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sig-modal-title"
        className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border p-5 pb-safe-5 animate-sheet-in sm:animate-modal-in"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="sig-modal-title" className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Tạo chữ ký mới
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-full"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        <label className="block mb-3">
          <span className="block text-sm font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Tên gợi nhớ
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Chữ ký chính, Ký nháy"
            className="w-full rounded-xl border px-3.5 py-2.5 outline-none transition-colors"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          />
        </label>

        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="hidden sm:inline text-sm font-medium shrink-0 mr-0.5" style={{ color: 'var(--text-secondary)' }}>
              Màu mực:
            </span>
            {INK_COLORS.map((c) => {
              const active = inkColor === c.value;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setInkColor(c.value)}
                  aria-label={`Chọn mực ${c.label}`}
                  className="pressable shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    borderColor: active ? 'var(--accent-hover)' : 'var(--border)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                    style={{ backgroundColor: c.value }}
                  />
                  {c.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasInk}
            className="pressable hover-surface shrink-0 whitespace-nowrap flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Eraser size={15} />
            Xóa
          </button>
        </div>

        <div
          className="relative h-52 w-full overflow-hidden rounded-xl border bg-white"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          <div
            className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-dashed"
            style={{ borderColor: '#CBD5E1' }}
          />
          {!hasInk && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
              Ký bằng ngón tay hoặc chuột vào đây
            </span>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="h-full w-full cursor-crosshair"
            style={{ touchAction: 'none' }}
          />
        </div>

        <div className="mt-4 flex items-center gap-2.5 pb-1">
          <button
            type="button"
            onClick={onClose}
            className="pressable hover-surface flex-1 rounded-xl border py-3 text-sm font-semibold"
            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!hasInk || saving}
            className="pressable hover-accent flex flex-[1.4] items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-45"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Check size={18} />
            {saving ? 'Đang lưu...' : 'Lưu chữ ký'}
          </button>
        </div>
      </div>
    </div>
  );
}
