import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Loader2, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { DocumentRecord, PageRecord } from '../db/schema';
import { DEFAULT_WATERMARK } from '../engine/renderAnnotations';
import type { WatermarkConfig } from '../engine/types';
import {
  QUALITY_PRESETS,
  canShareFiles,
  exportDocumentPdf,
  exportPagesJpg,
  shareOrDownload,
  type ExportQuality,
  type PdfPageSize,
} from '../export/exporter';
import { parsePageRange } from '../export/pdfTools';
import { formatBytes } from '../utils/format';
import { WatermarkControls } from './WatermarkControls';

interface ExportSheetProps {
  isOpen: boolean;
  doc: DocumentRecord | null;
  pages: PageRecord[];
  currentPageIndex: number;
  defaultPdfSize: PdfPageSize;
  defaultQuality: ExportQuality;
  onClose: () => void;
}

interface GeneratedAsset {
  key: string;
  blob: Blob;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export function ExportSheet({
  isOpen,
  doc,
  pages,
  currentPageIndex,
  defaultPdfSize,
  defaultQuality,
  onClose,
}: ExportSheetProps) {
  const [format, setFormat] = useState<'pdf' | 'jpg'>('pdf');
  const [pageSize, setPageSize] = useState<PdfPageSize>(defaultPdfSize);
  const [quality, setQuality] = useState<ExportQuality>(defaultQuality);
  const [jpgScope, setJpgScope] = useState<'current' | 'all'>('all');
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [watermark, setWatermark] = useState<WatermarkConfig>({ ...DEFAULT_WATERMARK });
  const [customName, setCustomName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [asset, setAsset] = useState<GeneratedAsset | null>(null);
  const activeKeyRef = useRef('');

  useEffect(() => {
    if (isOpen && doc) {
      setCustomName(doc.title);
      setPageSize(defaultPdfSize);
      setQuality(defaultQuality);
      setJpgScope(pages.length > 1 ? 'all' : 'current');
      setRangeMode('all');
      setRangeInput(`1-${pages.length}`);
      setWatermark({ ...DEFAULT_WATERMARK });
      setAsset(null);
    }
  }, [isOpen, doc, defaultPdfSize, defaultQuality, pages.length]);

  const selectedIndices = useMemo(() => {
    if (rangeMode === 'all' || pages.length <= 1) return undefined;
    const parsed = parsePageRange(rangeInput, pages.length);
    return parsed.length > 0 ? parsed : undefined;
  }, [rangeMode, rangeInput, pages.length]);

  const wmKey = `${watermark.enabled}|${watermark.text}|${watermark.opacity}|${watermark.fontSize}|${watermark.color}|${watermark.layout}`;
  const requestKey = useMemo(() => {
    if (!doc) return '';
    return `${doc.id}|${format}|${pageSize}|${quality}|${jpgScope}|${currentPageIndex}|${customName}|${wmKey}|${selectedIndices?.join(',') ?? 'all'}`;
  }, [doc, format, pageSize, quality, jpgScope, currentPageIndex, customName, wmKey, selectedIndices]);

  useEffect(() => {
    if (!isOpen || !doc || pages.length === 0) return;
    activeKeyRef.current = requestKey;
    let cancelled = false;

    const timer = setTimeout(async () => {
      setGenerating(true);
      try {
        if (format === 'pdf') {
          const out = await exportDocumentPdf(doc, pages, {
            pageSize,
            quality,
            customName,
            watermark,
            selectedIndices,
          });
          if (!cancelled && activeKeyRef.current === requestKey) {
            setAsset({
              key: requestKey,
              blob: out.blob,
              filename: out.filename,
              mimeType: 'application/pdf',
              sizeBytes: out.sizeBytes,
            });
          }
        } else {
          const out = await exportPagesJpg(doc, pages, {
            scope: jpgScope,
            currentIndex: currentPageIndex,
            quality,
            customName,
            watermark,
            selectedIndices,
          });
          if (!cancelled && activeKeyRef.current === requestKey) {
            setAsset({
              key: requestKey,
              blob: out.blob,
              filename: out.filename,
              mimeType: out.mimeType,
              sizeBytes: out.sizeBytes,
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : 'Không thể tạo file xuất');
        }
      } finally {
        if (!cancelled) setGenerating(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    doc,
    pages,
    format,
    pageSize,
    quality,
    jpgScope,
    currentPageIndex,
    customName,
    watermark,
    selectedIndices,
    requestKey,
  ]);

  if (!isOpen || !doc) return null;

  const readyAsset = asset && asset.key === requestKey ? asset : null;
  const nativeShareAvailable = readyAsset
    ? canShareFiles(readyAsset.filename, readyAsset.mimeType)
    : false;

  const handleAction = async (preferShare: boolean) => {
    if (!readyAsset) return;
    try {
      const result = await shareOrDownload(
        readyAsset.blob,
        readyAsset.filename,
        readyAsset.mimeType,
        preferShare
      );
      if (result === 'downloaded') {
        toast.success(`Đã tải xuống ${readyAsset.filename}`);
      } else if (result === 'shared') {
        toast.success('Đã mở bảng chia sẻ');
      }
    } catch {
      toast.error('Không thể chia sẻ hoặc tải file');
    }
  };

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
        aria-labelledby="export-sheet-title"
        className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border animate-sheet-in sm:animate-modal-in"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 id="export-sheet-title" className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              Xuất &amp; Chia sẻ
            </h2>
            <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {selectedIndices ? `${selectedIndices.length}/${pages.length}` : pages.length} trang • Xử lý trực tiếp trên máy
            </p>
          </div>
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

        <div className="scroll-contain flex-1 p-5 space-y-4">
          {/* File name */}
          <label className="block">
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Tên tệp
            </span>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5 outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          {/* Format toggle */}
          <div>
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Định dạng
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'pdf', label: 'PDF', desc: 'Gộp thành 1 tệp', Icon: FileText },
                  { id: 'jpg', label: 'Ảnh JPG', desc: pages.length > 1 ? '1 trang hoặc ZIP' : 'Lưu ảnh rời', Icon: ImageIcon },
                ] as const
              ).map(({ id, label, desc, Icon }) => {
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFormat(id)}
                    className="pressable flex items-center gap-2.5 rounded-xl border p-3 text-left"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Icon size={18} style={{ color: active ? 'var(--accent-text)' : 'var(--text-secondary)' }} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{label}</div>
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PDF page size or JPG scope */}
          {format === 'pdf' ? (
            <div>
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Khổ giấy PDF
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'a4', label: 'A4 chuẩn in ấn' },
                    { id: 'auto', label: 'Vừa khít ảnh' },
                  ] as const
                ).map((opt) => {
                  const active = pageSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPageSize(opt.id)}
                      className="pressable rounded-xl border py-2.5 px-3 text-sm font-medium"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                        color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : pages.length > 1 ? (
            <div>
              <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Phạm vi ảnh
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'current', label: `Chỉ trang ${currentPageIndex + 1}` },
                    { id: 'all', label: `Tất cả / chọn trang` },
                  ] as const
                ).map((opt) => {
                  const active = jpgScope === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setJpgScope(opt.id)}
                      className="pressable rounded-xl border py-2.5 px-3 text-sm font-medium"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                        color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Page Range Picker for multi-page documents */}
          {pages.length > 1 && (format === 'pdf' || jpgScope === 'all') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Chọn trang xuất
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setRangeMode('all')}
                    className="pressable rounded-lg px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: rangeMode === 'all' ? 'var(--accent-soft)' : 'transparent',
                      color: rangeMode === 'all' ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    Tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => setRangeMode('custom')}
                    className="pressable rounded-lg px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: rangeMode === 'custom' ? 'var(--accent-soft)' : 'transparent',
                      color: rangeMode === 'custom' ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    Tùy chọn
                  </button>
                </div>
              </div>
              {rangeMode === 'custom' && (
                <input
                  type="text"
                  value={rangeInput}
                  onChange={(e) => setRangeInput(e.target.value)}
                  placeholder={`Ví dụ: 1-${Math.min(2, pages.length)}, ${pages.length}`}
                  className="w-full rounded-xl border px-3.5 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
              )}
            </div>
          )}

          {/* Quality */}
          <div>
            <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Chất lượng &amp; dung lượng
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as ExportQuality[]).map((q) => {
                const active = quality === q;
                const preset = QUALITY_PRESETS[q];
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuality(q)}
                    className="pressable rounded-xl border py-2.5 px-2 text-center"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Watermark controls */}
          <WatermarkControls value={watermark} onChange={setWatermark} />
        </div>

        {/* Sticky Footer */}
        <div
          className="border-t px-5 pt-3 pb-safe-5 space-y-3"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            <span className="truncate pr-2">
              {readyAsset ? readyAsset.filename : 'Đang chuẩn bị tệp...'}
            </span>
            <span
              className="shrink-0 font-semibold tabular-nums flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              {generating || !readyAsset ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Đang tạo...
                </>
              ) : (
                formatBytes(readyAsset.sizeBytes)
              )}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!readyAsset || generating}
              onClick={() => handleAction(false)}
              className="pressable hover-surface flex flex-1 items-center justify-center gap-2 rounded-xl border py-3 text-sm font-semibold disabled:opacity-45"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            >
              <Download size={18} />
              Tải về máy
            </button>
            {nativeShareAvailable ? (
              <button
                type="button"
                disabled={!readyAsset || generating}
                onClick={() => handleAction(true)}
                className="pressable hover-accent flex flex-[1.2] items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Share2 size={18} />
                Chia sẻ
              </button>
            ) : (
              <button
                type="button"
                disabled={!readyAsset || generating}
                onClick={() => handleAction(false)}
                className="pressable hover-accent flex flex-[1.1] items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <FileText size={18} />
                Lưu {format === 'pdf' ? 'PDF' : 'ảnh'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
