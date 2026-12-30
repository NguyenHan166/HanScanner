import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Crop,
  Loader2,
  PenTool,
  Plus,
  RotateCcw,
  RotateCw,
  Share2,
  SlidersHorizontal,
  Tag,
  Trash2,
} from 'lucide-react';
import { BlobImage } from '../components/BlobImage';
import { PRESET_TAGS, type DocumentRecord, type PageRecord } from '../db/schema';
import type { FilterType, PageAdjustments } from '../engine/types';
import { FILTER_LABELS } from '../utils/format';

interface DocumentViewProps {
  doc: DocumentRecord;
  pages: PageRecord[];
  activeIndex: number;
  processing: boolean;
  onChangeIndex: (index: number) => void;
  onBack: () => void;
  onRename: (newTitle: string) => Promise<void>;
  onUpdateTags: (tags: string[]) => Promise<void>;
  onOpenExport: () => void;
  onSelectFilter: (filter: FilterType, applyAll: boolean) => Promise<void>;
  onUpdateAdjustments: (adjustments: PageAdjustments) => Promise<void>;
  onRotatePage: () => Promise<void>;
  onRecropPage: () => void;
  onOpenAnnotate: () => void;
  onAddPage: () => void;
  onMovePage: (fromIdx: number, toIdx: number) => Promise<void>;
  onDeletePage: (pageId: string) => Promise<void>;
}

export function DocumentView({
  doc,
  pages,
  activeIndex,
  processing,
  onChangeIndex,
  onBack,
  onRename,
  onUpdateTags,
  onOpenExport,
  onSelectFilter,
  onUpdateAdjustments,
  onRotatePage,
  onRecropPage,
  onOpenAnnotate,
  onAddPage,
  onMovePage,
  onDeletePage,
}: DocumentViewProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(doc.title);
  const [applyAllMode, setApplyAllMode] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showAdjustTray, setShowAdjustTray] = useState(false);
  const [showTagModal, setShowTagModal] = useState(false);
  const [tagDraft, setTagDraft] = useState<string[]>(doc.tags ?? []);
  const [customTag, setCustomTag] = useState('');

  const safeIdx = Math.min(Math.max(0, activeIndex), Math.max(0, pages.length - 1));
  const currentPage = pages[safeIdx];

  const [brightness, setBrightness] = useState(currentPage?.adjustments?.brightness ?? 0);
  const [contrast, setContrast] = useState(currentPage?.adjustments?.contrast ?? 0);

  useEffect(() => {
    setBrightness(currentPage?.adjustments?.brightness ?? 0);
    setContrast(currentPage?.adjustments?.contrast ?? 0);
  }, [currentPage?.id, currentPage?.adjustments?.brightness, currentPage?.adjustments?.contrast]);

  const commitTitle = async () => {
    setEditingTitle(false);
    const clean = titleDraft.trim();
    if (clean && clean !== doc.title) {
      await onRename(clean);
    } else {
      setTitleDraft(doc.title);
    }
  };

  // Live preview filter while user drags sliders (diff from saved values)
  const savedB = currentPage?.adjustments?.brightness ?? 0;
  const savedC = currentPage?.adjustments?.contrast ?? 0;
  const previewCssFilter =
    showAdjustTray && (brightness !== savedB || contrast !== savedC)
      ? `brightness(${Math.max(0.5, 1 + (brightness - savedB) / 100)}) contrast(${Math.max(
          0.5,
          1 + (contrast - savedC) / 85
        )})`
      : undefined;

  const hasUnsavedAdj = brightness !== savedB || contrast !== savedC;
  const hasAnyAdj = savedB !== 0 || savedC !== 0;

  return (
    <div className="flex h-dvh flex-col overflow-hidden animate-view-enter">
      {/* Header */}
      <header
        className="z-20 shrink-0 border-b pt-safe px-safe"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:px-5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Về trang chủ"
            className="pressable hover-surface flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft size={20} />
          </button>

          <div className="min-w-0 flex-1 text-center">
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(doc.title);
                    setEditingTitle(false);
                  }
                }}
                className="w-full max-w-xs rounded-lg border px-2.5 py-1 text-center font-semibold outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--text-primary)',
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(doc.title);
                  setEditingTitle(true);
                }}
                className="max-w-full truncate rounded-lg px-2 py-0.5 text-sm font-semibold hover-surface sm:text-base"
                style={{ color: 'var(--text-primary)' }}
              >
                {doc.title}
              </button>
            )}
            {pages.length > 0 && (
              <p className="text-xs tabular-nums leading-tight" style={{ color: 'var(--text-muted)' }}>
                Trang {safeIdx + 1} / {pages.length}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTagDraft([...(doc.tags ?? [])]);
                setCustomTag('');
                setShowTagModal(true);
              }}
              aria-label="Gắn thẻ phân loại"
              className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-xl"
              style={{
                color: (doc.tags ?? []).length > 0 ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Tag size={18} />
            </button>
            <button
              type="button"
              onClick={onOpenExport}
              disabled={pages.length === 0 || processing}
              className="pressable hover-accent flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:text-sm disabled:opacity-45"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Share2 size={16} />
              Xuất PDF
            </button>
          </div>
        </div>

        {/* Compact tag strip when tags exist */}
        {(doc.tags ?? []).length > 0 && (
          <div className="mx-auto flex max-w-5xl items-center gap-1.5 px-4 pb-2 overflow-x-auto scroll-x-contain">
            {(doc.tags ?? []).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTagDraft([...(doc.tags ?? [])]);
                  setCustomTag('');
                  setShowTagModal(true);
                }}
                className="pressable shrink-0 rounded-md px-2 py-0.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Viewer Stage */}
      <main className="paper-stage-bg relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-6">
        {currentPage ? (
          <>
            {safeIdx > 0 && (
              <button
                type="button"
                onClick={() => onChangeIndex(safeIdx - 1)}
                aria-label="Trang trước"
                className="pressable absolute left-2 z-10 hidden sm:flex h-11 w-11 items-center justify-center rounded-full border shadow-md"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <ChevronLeft size={22} />
              </button>
            )}

            <div className="relative flex h-full max-h-full max-w-full items-center justify-center">
              <div
                className="relative max-h-full max-w-full overflow-hidden rounded-lg bg-white shadow-xl"
                style={{
                  aspectRatio: `${Math.max(1, currentPage.width)} / ${Math.max(1, currentPage.height)}`,
                  height: currentPage.height >= currentPage.width ? '100%' : 'auto',
                  width: currentPage.width > currentPage.height ? '100%' : 'auto',
                  filter: previewCssFilter,
                }}
              >
                <BlobImage
                  blob={currentPage.processedBlob}
                  alt={`Trang ${safeIdx + 1}`}
                  className="block h-full w-full object-contain"
                  loading="eager"
                />

                {/* Live annotation overlay (matches PDF/JPG export) */}
                {currentPage.annotations.length > 0 && (
                  <svg
                    viewBox={`0 0 ${Math.max(1, currentPage.width)} ${Math.max(1, currentPage.height)}`}
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {currentPage.annotations.map((ann) => {
                      if (ann.type === 'redact') {
                        return (
                          <rect
                            key={ann.id}
                            x={ann.x * currentPage.width}
                            y={ann.y * currentPage.height}
                            width={ann.width * currentPage.width}
                            height={ann.height * currentPage.height}
                            fill={ann.color}
                          />
                        );
                      }
                      if (ann.type === 'stroke' && ann.points.length >= 2) {
                        const d = ann.points
                          .map(
                            (pt, i) =>
                              `${i === 0 ? 'M' : 'L'} ${pt.x * currentPage.width} ${pt.y * currentPage.height}`
                          )
                          .join(' ');
                        return (
                          <path
                            key={ann.id}
                            d={d}
                            fill="none"
                            stroke={ann.color}
                            strokeOpacity={ann.opacity ?? 1}
                            strokeWidth={Math.max(2, ann.width * currentPage.width)}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        );
                      }
                      if (ann.type === 'text' && ann.text) {
                        const fontPx = Math.max(12, Math.round(ann.fontSize * currentPage.width));
                        const lines = ann.text.split('\n');
                        const lh = fontPx * 1.25;
                        const startY = ann.y * currentPage.height - ((lines.length - 1) * lh) / 2;
                        return (
                          <text
                            key={ann.id}
                            x={ann.x * currentPage.width}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={ann.color}
                            fontSize={fontPx}
                            fontWeight={ann.bold ? 700 : 500}
                            fontFamily="Be Vietnam Pro, Arial, sans-serif"
                          >
                            {lines.map((line, i) => (
                              <tspan key={i} x={ann.x * currentPage.width} y={startY + i * lh}>
                                {line}
                              </tspan>
                            ))}
                          </text>
                        );
                      }
                      if (ann.type === 'signature') {
                        const w = ann.width * currentPage.width;
                        const h = w * ann.aspectRatio;
                        return (
                          <image
                            key={ann.id}
                            href={ann.dataUrl}
                            x={ann.x * currentPage.width - w / 2}
                            y={ann.y * currentPage.height - h / 2}
                            width={w}
                            height={h}
                            preserveAspectRatio="xMidYMid meet"
                          />
                        );
                      }
                      return null;
                    })}
                  </svg>
                )}

                {processing && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[1px]">
                    <div className="flex items-center gap-2 rounded-xl bg-slate-950/85 px-4 py-2.5 text-sm font-medium text-white">
                      <Loader2 size={18} className="animate-spin text-blue-400" />
                      Đang xử lý...
                    </div>
                  </div>
                )}
              </div>
            </div>

            {safeIdx < pages.length - 1 && (
              <button
                type="button"
                onClick={() => onChangeIndex(safeIdx + 1)}
                aria-label="Trang tiếp"
                className="pressable absolute right-2 z-10 hidden sm:flex h-11 w-11 items-center justify-center rounded-full border shadow-md"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <ChevronRight size={22} />
              </button>
            )}
          </>
        ) : (
          <div className="text-center space-y-3">
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Tài liệu này chưa có trang nào.
            </p>
            <button
              type="button"
              onClick={onAddPage}
              className="pressable hover-accent inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus size={17} />
              Thêm trang mới
            </button>
          </div>
        )}
      </main>

      {/* Bottom Dock: Filmstrip + Adjustments / Filters + Tools */}
      <footer
        className="shrink-0 border-t pb-safe px-safe"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        {/* Filmstrip */}
        {pages.length > 0 && (
          <div
            className="scroll-x-contain flex items-center gap-2 border-b px-3 py-2"
            style={{ borderColor: 'var(--border)' }}
          >
            {pages.map((pg, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => onChangeIndex(idx)}
                  aria-label={`Chọn trang ${idx + 1}`}
                  className="pressable relative shrink-0 block h-14 w-11 overflow-hidden rounded-lg border-2 bg-white"
                  style={{
                    borderColor: active ? 'var(--accent-hover)' : 'var(--border)',
                  }}
                >
                  <BlobImage
                    blob={pg.thumbBlob}
                    alt={`Thu nhỏ trang ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-950/75 px-1 text-[10px] font-bold text-white tabular-nums">
                    {idx + 1}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onAddPage}
              aria-label="Thêm trang"
              className="pressable hover-surface flex h-14 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
            >
              <Plus size={18} />
            </button>

            {pages.length > 1 && currentPage && (
              <div className="ml-auto flex items-center gap-1 pl-2 shrink-0">
                <button
                  type="button"
                  disabled={safeIdx === 0 || processing}
                  onClick={() => onMovePage(safeIdx, safeIdx - 1)}
                  aria-label="Di chuyển trang sang trái"
                  className="pressable hover-surface flex h-9 w-9 items-center justify-center rounded-lg border disabled:opacity-35"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  disabled={safeIdx === pages.length - 1 || processing}
                  onClick={() => onMovePage(safeIdx, safeIdx + 1)}
                  aria-label="Di chuyển trang sang phải"
                  className="pressable hover-surface flex h-9 w-9 items-center justify-center rounded-lg border disabled:opacity-35"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Expandable Brightness / Contrast Tray OR Filter Row */}
        {currentPage && showAdjustTray ? (
          <div className="mx-auto max-w-4xl px-4 py-3 space-y-2.5 border-b" style={{ borderColor: 'var(--border)' }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                <span className="w-24 shrink-0 tabular-nums">
                  Độ sáng {brightness > 0 ? `+${brightness}` : brightness}
                </span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={2}
                  value={brightness}
                  onChange={(e) => setBrightness(parseInt(e.target.value, 10))}
                  className="flex-1 accent-[#2563EB]"
                />
              </label>
              <label className="flex items-center gap-2.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                <span className="w-24 shrink-0 tabular-nums">
                  Tương phản {contrast > 0 ? `+${contrast}` : contrast}
                </span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={2}
                  value={contrast}
                  onChange={(e) => setContrast(parseInt(e.target.value, 10))}
                  className="flex-1 accent-[#2563EB]"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setBrightness(0);
                  setContrast(0);
                }}
                disabled={brightness === 0 && contrast === 0}
                className="pressable hover-surface flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                style={{ color: 'var(--text-secondary)' }}
              >
                <RotateCcw size={13} />
                Đặt lại
              </button>
              <button
                type="button"
                onClick={() => setShowAdjustTray(false)}
                className="pressable hover-surface rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={processing || !hasUnsavedAdj}
                onClick={async () => {
                  await onUpdateAdjustments({ brightness, contrast });
                  setShowAdjustTray(false);
                }}
                className="pressable hover-accent flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Check size={14} />
                Áp dụng
              </button>
            </div>
          </div>
        ) : currentPage ? (
          <div className="mx-auto max-w-4xl px-3 pt-2.5 pb-1">
            <div className="flex items-center gap-1.5 overflow-x-auto scroll-x-contain">
              {(
                [
                  {
                    id: 'original',
                    swatch: 'linear-gradient(135deg, #FDE68A 0%, #93C5FD 55%, #FCA5A5 100%)',
                  },
                  {
                    id: 'magic',
                    swatch: 'linear-gradient(135deg, #FFFFFF 0%, #FFFFFF 48%, #2563EB 50%, #DC2626 100%)',
                  },
                  {
                    id: 'bw',
                    swatch: 'linear-gradient(135deg, #FFFFFF 0%, #FFFFFF 50%, #0F172A 51%, #0F172A 100%)',
                  },
                  {
                    id: 'gray',
                    swatch: 'linear-gradient(135deg, #F8FAFC 0%, #94A3B8 55%, #334155 100%)',
                  },
                ] as const
              ).map(({ id: f, swatch }) => {
                const active = currentPage.filter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={processing}
                    onClick={() => onSelectFilter(f, applyAllMode)}
                    className="pressable shrink-0 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                      style={{ background: swatch }}
                    />
                    {FILTER_LABELS[f]}
                  </button>
                );
              })}

              {pages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setApplyAllMode((v) => !v)}
                  className="pressable ml-auto flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: applyAllMode ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: applyAllMode ? 'var(--accent-text)' : 'var(--text-muted)',
                  }}
                >
                  <ArrowLeftRight size={12} />
                  {applyAllMode ? 'Mọi trang' : '1 trang'}
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* Action tools */}
        {currentPage && (
          <div className="mx-auto grid max-w-4xl grid-cols-5 gap-1 px-2 py-2">
            <button
              type="button"
              disabled={processing}
              onClick={onRecropPage}
              className="pressable hover-surface flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-45"
              style={{ color: 'var(--text-primary)' }}
            >
              <Crop size={18} style={{ color: 'var(--text-secondary)' }} />
              Cắt góc
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={onRotatePage}
              className="pressable hover-surface flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-45"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCw size={18} style={{ color: 'var(--text-secondary)' }} />
              Xoay
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => setShowAdjustTray((v) => !v)}
              className="pressable hover-surface flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-45"
              style={{
                backgroundColor: showAdjustTray || hasAnyAdj ? 'var(--accent-soft)' : 'transparent',
                color: showAdjustTray || hasAnyAdj ? 'var(--accent-text)' : 'var(--text-primary)',
              }}
            >
              <SlidersHorizontal size={18} />
              Sáng/Nét
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={onOpenAnnotate}
              className="pressable hover-surface flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-45"
              style={{ color: 'var(--accent-text)' }}
            >
              <PenTool size={18} />
              Ký &amp; Vẽ
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => setConfirmDeleteId(currentPage.id)}
              className="pressable hover-danger-bg flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-45"
              style={{ color: 'var(--danger-text)' }}
            >
              <Trash2 size={18} />
              Xóa
            </button>
          </div>
        )}
      </footer>

      {/* Tag Modal */}
      {showTagModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop-in"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTagModal(false);
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onUpdateTags(tagDraft);
              setShowTagModal(false);
            }}
            className="w-full max-w-sm rounded-2xl border p-5 animate-modal-in space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Gắn thẻ cho tài liệu
            </h2>
            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([...PRESET_TAGS, ...tagDraft])).map((t) => {
                const active = tagDraft.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setTagDraft((prev) =>
                        prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
                      )
                    }
                    className="pressable rounded-full border px-3 py-1.5 text-xs font-semibold"
                    style={{
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {active ? '✓ ' : ''}
                    {t}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = customTag.trim();
                    if (clean && !tagDraft.includes(clean)) {
                      setTagDraft((prev) => [...prev, clean]);
                    }
                    setCustomTag('');
                  }
                }}
                placeholder="Thêm thẻ mới..."
                className="flex-1 rounded-xl border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                aria-label="Thêm thẻ"
                onClick={() => {
                  const clean = customTag.trim();
                  if (clean && !tagDraft.includes(clean)) setTagDraft((prev) => [...prev, clean]);
                  setCustomTag('');
                }}
                className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-xl border"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Plus size={18} />
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTagModal(false)}
                className="pressable hover-surface rounded-xl border px-4 py-2 text-sm font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                Hủy
              </button>
              <button
                type="submit"
                className="pressable hover-accent flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Check size={16} />
                Lưu thẻ
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop-in"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDeleteId(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 animate-modal-in"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Xóa trang {safeIdx + 1}?
            </h2>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
              Hành động này không thể hoàn tác.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="pressable hover-surface rounded-xl border px-4 py-2 text-sm font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await onDeletePage(id);
                }}
                className="pressable rounded-xl px-4 py-2 text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--danger)' }}
              >
                Xóa trang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
