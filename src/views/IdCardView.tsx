import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Camera,
  Check,
  Crop,
  ImagePlus,
  Loader2,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { BlobImage } from '../components/BlobImage';
import { WatermarkControls } from '../components/WatermarkControls';
import { composeIdCardA4 } from '../engine/idCardComposer';
import { normalizeCaptureBlob } from '../engine/processor';
import { DEFAULT_WATERMARK } from '../engine/renderAnnotations';
import type { FilterType, WatermarkConfig } from '../engine/types';
import { FILTER_LABELS } from '../utils/format';

export type IdCardSide = 'front' | 'back';

interface IdCardViewProps {
  frontBlob: Blob | null;
  backBlob: Blob | null;
  onBack: () => void;
  onOpenScannerForSide: (side: IdCardSide) => void;
  onSetSideBlob: (side: IdCardSide, blob: Blob) => void;
  onRecropSide: (side: IdCardSide) => void;
  onSwapSides: () => void;
  onSaveA4: (result: {
    blob: Blob;
    thumbBlob: Blob;
    width: number;
    height: number;
    filter: FilterType;
  }) => Promise<void>;
}

export function IdCardView({
  frontBlob,
  backBlob,
  onBack,
  onOpenScannerForSide,
  onSetSideBlob,
  onRecropSide,
  onSwapSides,
  onSaveA4,
}: IdCardViewProps) {
  const [filter, setFilter] = useState<FilterType>('magic');
  const [showBorder, setShowBorder] = useState(true);
  const [watermark, setWatermark] = useState<WatermarkConfig>({
    ...DEFAULT_WATERMARK,
    text: 'CHỈ DÙNG ĐỂ ĐỐI CHIẾU',
    opacity: 0.2,
  });
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewThumb, setPreviewThumb] = useState<Blob | null>(null);
  const [previewSize, setPreviewSize] = useState({ width: 1654, height: 2339 });
  const [composing, setComposing] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeInputRef = useRef<HTMLInputElement | null>(null);
  const activeSideRef = useRef<IdCardSide>('front');

  useEffect(() => {
    if (!frontBlob || !backBlob) {
      setPreviewBlob(null);
      setPreviewThumb(null);
      return;
    }

    let cancelled = false;
    setComposing(true);
    composeIdCardA4(frontBlob, backBlob, { showBorder, filter, watermark })
      .then((res) => {
        if (!cancelled) {
          setPreviewBlob(res.blob);
          setPreviewThumb(res.thumbBlob);
          setPreviewSize({ width: res.width, height: res.height });
        }
      })
      .catch(() => {
        if (!cancelled) toast.error('Không thể ghép trang A4');
      })
      .finally(() => {
        if (!cancelled) setComposing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [frontBlob, backBlob, filter, showBorder, watermark]);

  const pickFile = (side: IdCardSide, useNativeCamera: boolean) => {
    activeSideRef.current = side;
    if (useNativeCamera) nativeInputRef.current?.click();
    else fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const normalized = await normalizeCaptureBlob(file, 1600, 0.91);
      onSetSideBlob(activeSideRef.current, normalized);
    } catch {
      toast.error('Không thể đọc ảnh thẻ đã chọn');
    }
  };

  const handleSave = async () => {
    if (!previewBlob || !previewThumb || saving) return;
    setSaving(true);
    try {
      await onSaveA4({
        blob: previewBlob,
        thumbBlob: previewThumb,
        width: previewSize.width,
        height: previewSize.height,
        filter,
      });
    } finally {
      setSaving(false);
    }
  };

  const renderSlot = (side: IdCardSide, label: string, blob: Blob | null) => (
    <div className="surface-card rounded-2xl border p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold tabular-nums"
            style={{
              backgroundColor: 'var(--tool-emerald-bg)',
              color: 'var(--tool-emerald-fg)',
            }}
          >
            {side === 'front' ? '1' : '2'}
          </span>
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {label}
          </span>
        </div>
        {blob && (
          <button
            type="button"
            onClick={() => onRecropSide(side)}
            className="pressable hover-surface flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium"
            style={{ color: 'var(--accent-text)' }}
          >
            <Crop size={14} />
            Cắt lại
          </button>
        )}
      </div>

      <div
        className="paper-stage-bg relative aspect-[85.6/53.98] w-full overflow-hidden rounded-xl border border-dashed flex items-center justify-center"
        style={{
          borderColor: blob ? 'var(--border)' : 'var(--border-strong)',
        }}
      >
        {blob ? (
          <BlobImage blob={blob} alt={label} className="h-full w-full object-contain bg-[#0A0E17]" />
        ) : (
          <div className="flex flex-col items-center gap-2 px-5 text-center">
            {/* Minimal CCCD wireframe cue */}
            <svg width="112" height="68" viewBox="0 0 112 68" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="108" height="64" rx="8" stroke="var(--border-strong)" strokeWidth="1.6" fill="var(--bg-surface)" fillOpacity="0.55" />
              {side === 'front' ? (
                <>
                  <rect x="12" y="18" width="24" height="32" rx="4" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="1.2" />
                  <circle cx="24" cy="29" r="5" fill="var(--text-muted)" fillOpacity="0.45" />
                  <path d="M16 45c1.5-4.5 14.5-4.5 16 0" stroke="var(--text-muted)" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
                  <line x1="45" y1="22" x2="96" y2="22" stroke="var(--tool-emerald-fg)" strokeOpacity="0.6" strokeWidth="3" strokeLinecap="round" />
                  <line x1="45" y1="33" x2="88" y2="33" stroke="var(--text-muted)" strokeOpacity="0.4" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="45" y1="43" x2="78" y2="43" stroke="var(--text-muted)" strokeOpacity="0.32" strokeWidth="2.5" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <rect x="14" y="14" width="20" height="16" rx="3" fill="var(--tool-amber-bg)" stroke="var(--tool-amber-border)" strokeWidth="1.2" />
                  <line x1="44" y1="18" x2="94" y2="18" stroke="var(--text-muted)" strokeOpacity="0.4" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="44" y1="28" x2="82" y2="28" stroke="var(--text-muted)" strokeOpacity="0.3" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="14" y1="46" x2="96" y2="46" stroke="var(--text-muted)" strokeOpacity="0.35" strokeWidth="2.2" strokeDasharray="4 3" />
                  <line x1="14" y1="53" x2="96" y2="53" stroke="var(--text-muted)" strokeOpacity="0.35" strokeWidth="2.2" strokeDasharray="4 3" />
                </>
              )}
            </svg>
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Chụp hoặc chọn ảnh {label.toLowerCase()}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onOpenScannerForSide(side)}
          className="pressable hover-accent flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          <Camera size={15} />
          Chụp
        </button>
        <button
          type="button"
          onClick={() => pickFile(side, true)}
          className="pressable hover-surface flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-medium"
          style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
        >
          <Smartphone size={15} />
          Cam gốc
        </button>
        <button
          type="button"
          onClick={() => pickFile(side, false)}
          className="pressable hover-surface flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-medium"
          style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
        >
          <ImagePlus size={15} />
          Ảnh
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col animate-view-enter">
      <header
        className="sticky top-0 z-20 border-b pt-safe px-safe"
        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={onBack}
            aria-label="Quay lại"
            className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-full"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Ghép CCCD / Thẻ 2 mặt
          </h1>
          <button
            type="button"
            disabled={!previewBlob || composing || saving}
            onClick={handleSave}
            className="pressable hover-accent flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            Lưu A4
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 pt-5 pb-safe-10 px-safe-4 space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          {renderSlot('front', 'Mặt trước', frontBlob)}
          {renderSlot('back', 'Mặt sau', backBlob)}
        </div>

        {(frontBlob || backBlob) && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onSwapSides}
              className="pressable hover-surface flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
            >
              <ArrowLeftRight size={15} />
              Đảo vị trí mặt trước / mặt sau
            </button>
          </div>
        )}

        {/* A4 Live Preview */}
        {frontBlob && backBlob && (
          <section className="surface-card rounded-2xl border p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Xem trước trang A4 sẵn sàng in
              </h2>
              <button
                type="button"
                onClick={() => setShowBorder((v) => !v)}
                className="pressable rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{
                  borderColor: showBorder ? 'var(--accent-border)' : 'var(--border)',
                  backgroundColor: showBorder ? 'var(--accent-soft)' : 'transparent',
                  color: showBorder ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {showBorder ? 'Đang bật khung cắt' : 'Bật khung cắt'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(['original', 'magic', 'bw', 'gray'] as FilterType[]).map((f) => {
                const active = filter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className="pressable rounded-xl border py-2 px-2 text-xs font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {FILTER_LABELS[f]}
                  </button>
                );
              })}
            </div>

            <WatermarkControls
              value={watermark}
              onChange={setWatermark}
              title="Đóng dấu mờ bảo vệ CCCD"
            />

            <div
              className="relative mx-auto aspect-[210/297] w-full max-w-sm overflow-hidden rounded-xl border shadow-md bg-white flex items-center justify-center"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              {composing && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/25 backdrop-blur-[1px]">
                  <Loader2 size={28} className="animate-spin text-white" />
                </div>
              )}
              {previewBlob && (
                <BlobImage
                  blob={previewBlob}
                  alt="Trang A4 ghép CCCD 2 mặt"
                  className="h-full w-full object-contain"
                  loading="eager"
                />
              )}
            </div>
          </section>
        )}
      </main>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={nativeInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );
}
