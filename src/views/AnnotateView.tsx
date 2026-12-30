import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Brush,
  Calendar,
  Check,
  Edit3,
  Maximize2,
  PenTool,
  Plus,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { BlobImage } from '../components/BlobImage';
import type { PageRecord, SignatureRecord } from '../db/schema';
import type {
  AnnotationItem,
  Point,
  RedactAnnotation,
  SignatureAnnotation,
  StrokeAnnotation,
  TextAnnotation,
} from '../engine/types';
import { createId } from '../utils/format';

type ToolMode = 'signature' | 'text' | 'pen' | 'redact';

interface AnnotateViewProps {
  page: PageRecord;
  signatures: SignatureRecord[];
  onCancel: () => void;
  onSave: (annotations: AnnotationItem[]) => Promise<void>;
  onOpenNewSignature: () => void;
}

const PEN_COLORS = [
  { id: 'blue', label: 'Xanh', value: '#1D4ED8' },
  { id: 'black', label: 'Đen', value: '#0F172A' },
  { id: 'red', label: 'Đỏ', value: '#DC2626' },
  { id: 'yellow', label: 'Bút nhớ', value: '#FACC15', opacity: 0.42 },
];

const TEXT_COLORS = [
  { id: 'black', label: 'Đen', value: '#0F172A' },
  { id: 'blue', label: 'Xanh', value: '#1D4ED8' },
  { id: 'red', label: 'Đỏ', value: '#DC2626' },
  { id: 'green', label: 'Lá', value: '#15803D' },
];

function todayStr(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function AnnotateView({
  page,
  signatures,
  onCancel,
  onSave,
  onOpenNewSignature,
}: AnnotateViewProps) {
  const [tool, setTool] = useState<ToolMode>('signature');
  const [items, setItems] = useState<AnnotationItem[]>(() =>
    page.annotations.map((a) => ({ ...a }))
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [penColor, setPenColor] = useState(PEN_COLORS[0]);
  const [penWidth, setPenWidth] = useState(0.006);
  const [textColor, setTextColor] = useState(TEXT_COLORS[1].value);
  const [redactColor, setRedactColor] = useState<'#FFFFFF' | '#0A0E17'>('#FFFFFF');
  const [saving, setSaving] = useState(false);

  // Text editor dialog
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textInputValue, setTextInputValue] = useState('');
  const [textBold, setTextBold] = useState(true);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const [draftStroke, setDraftStroke] = useState<Point[] | null>(null);
  const [draftRedact, setDraftRedact] = useState<{ start: Point; end: Point } | null>(null);
  const dragRef = useRef<{
    id: string;
    kind: 'signature' | 'text';
    mode: 'move' | 'resize';
    startPt: Point;
    origX: number;
    origY: number;
    origSize: number;
  } | null>(null);

  const prevSigIdsRef = useRef<Set<string>>(new Set(signatures.map((s) => s.id)));

  useEffect(() => {
    const prev = prevSigIdsRef.current;
    const added = signatures.find((s) => !prev.has(s.id));
    if (added) {
      const placed: SignatureAnnotation = {
        id: createId('ann'),
        type: 'signature',
        signatureId: added.id,
        dataUrl: added.dataUrl,
        x: 0.58,
        y: 0.72,
        width: 0.32,
        aspectRatio: added.aspectRatio || 0.4,
      };
      setItems((curr) => [...curr, placed]);
      setSelectedId(placed.id);
      setTool('signature');
    }
    prevSigIdsRef.current = new Set(signatures.map((s) => s.id));
  }, [signatures]);

  const getNormalizedPoint = useCallback((clientX: number, clientY: number): Point => {
    const el = boardRef.current;
    if (!el) return { x: 0.5, y: 0.5 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1))),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(rect.height, 1))),
    };
  }, []);

  const placeSignature = (sig: SignatureRecord) => {
    const placed: SignatureAnnotation = {
      id: createId('ann'),
      type: 'signature',
      signatureId: sig.id,
      dataUrl: sig.dataUrl,
      x: 0.55,
      y: 0.7,
      width: 0.32,
      aspectRatio: sig.aspectRatio || 0.4,
    };
    setItems((curr) => [...curr, placed]);
    setSelectedId(placed.id);
  };

  const placeQuickText = (text: string, color: string, fontSize = 0.042, bold = true) => {
    const textCount = items.filter((x) => x.type === 'text').length;
    const offsetY = Math.min(0.84, 0.36 + (textCount % 6) * 0.085);
    const offsetX = textCount % 2 === 0 ? 0.5 : 0.56;
    const ann: TextAnnotation = {
      id: createId('txt'),
      type: 'text',
      text,
      x: offsetX,
      y: offsetY,
      fontSize,
      color,
      bold,
    };
    setItems((curr) => [...curr, ann]);
    setSelectedId(ann.id);
    setTool('text');
  };

  const openAddTextModal = () => {
    setEditingTextId(null);
    setTextInputValue('');
    setTextBold(true);
    setTextModalOpen(true);
  };

  const openEditTextModal = (item: TextAnnotation) => {
    setEditingTextId(item.id);
    setTextInputValue(item.text);
    setTextColor(item.color);
    setTextBold(Boolean(item.bold));
    setTextModalOpen(true);
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    const val = textInputValue.trim();
    if (!val) return;
    if (editingTextId) {
      setItems((curr) =>
        curr.map((it) =>
          it.id === editingTextId && it.type === 'text'
            ? { ...it, text: val, color: textColor, bold: textBold }
            : it
        )
      );
      setSelectedId(editingTextId);
    } else {
      placeQuickText(val, textColor, 0.036, textBold);
    }
    setTextModalOpen(false);
  };

  const handleBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'signature' || tool === 'text') {
      setSelectedId(null);
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    setSelectedId(null);
    if (tool === 'pen') {
      setDraftStroke([pt]);
    } else if (tool === 'redact') {
      setDraftRedact({ start: pt, end: pt });
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag) {
      e.preventDefault();
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      setItems((curr) =>
        curr.map((item) => {
          if (item.id !== drag.id) return item;
          if (item.type === 'signature' && drag.kind === 'signature') {
            if (drag.mode === 'move') {
              return {
                ...item,
                x: Math.max(0.05, Math.min(0.95, drag.origX + dx)),
                y: Math.max(0.05, Math.min(0.95, drag.origY + dy)),
              };
            }
            return { ...item, width: Math.max(0.12, Math.min(0.85, drag.origSize + dx * 1.4)) };
          }
          if (item.type === 'text' && drag.kind === 'text') {
            if (drag.mode === 'move') {
              return {
                ...item,
                x: Math.max(0.04, Math.min(0.96, drag.origX + dx)),
                y: Math.max(0.04, Math.min(0.96, drag.origY + dy)),
              };
            }
            return {
              ...item,
              fontSize: Math.max(0.018, Math.min(0.16, drag.origSize + dx * 0.25)),
            };
          }
          return item;
        })
      );
      return;
    }

    if (tool === 'pen' && draftStroke) {
      e.preventDefault();
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      const last = draftStroke[draftStroke.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.004) {
        setDraftStroke((curr) => (curr ? [...curr, pt] : [pt]));
      }
    } else if (tool === 'redact' && draftRedact) {
      e.preventDefault();
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      setDraftRedact((curr) => (curr ? { ...curr, end: pt } : null));
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      return;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (tool === 'pen' && draftStroke) {
      if (draftStroke.length >= 2) {
        const stroke: StrokeAnnotation = {
          id: createId('ann'),
          type: 'stroke',
          points: draftStroke,
          color: penColor.value,
          width: penColor.id === 'yellow' ? 0.026 : penWidth,
          opacity: penColor.opacity ?? 1,
        };
        setItems((curr) => [...curr, stroke]);
      }
      setDraftStroke(null);
    } else if (tool === 'redact' && draftRedact) {
      const x = Math.min(draftRedact.start.x, draftRedact.end.x);
      const y = Math.min(draftRedact.start.y, draftRedact.end.y);
      const width = Math.abs(draftRedact.end.x - draftRedact.start.x);
      const height = Math.abs(draftRedact.end.y - draftRedact.start.y);
      if (width > 0.02 && height > 0.015) {
        const box: RedactAnnotation = {
          id: createId('ann'),
          type: 'redact',
          x,
          y,
          width,
          height,
          color: redactColor,
        };
        setItems((curr) => [...curr, box]);
        setSelectedId(box.id);
      }
      setDraftRedact(null);
    }
  };

  const startItemDrag = (
    id: string,
    kind: 'signature' | 'text',
    mode: 'move' | 'resize',
    origX: number,
    origY: number,
    origSize: number,
    e: React.PointerEvent<HTMLElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    boardRef.current?.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    setSelectedId(id);
    dragRef.current = { id, kind, mode, startPt: pt, origX, origY, origSize };
  };

  const handleUndo = () => {
    setItems((curr) => {
      if (curr.length === 0) return curr;
      const next = curr.slice(0, -1);
      if (selectedId && !next.some((x) => x.id === selectedId)) setSelectedId(null);
      return next;
    });
  };

  const handleDeleteSelected = (id: string) => {
    setItems((curr) => curr.filter((x) => x.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(items);
    } finally {
      setSaving(false);
    }
  };

  const selectedText = items.find((i): i is TextAnnotation => i.id === selectedId && i.type === 'text');

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#080B12] text-white animate-view-enter">
      {/* Header */}
      <header className="scanner-safe-top z-20 flex h-14 items-center justify-between gap-2 border-b border-white/10 px-3 sm:px-5">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Hủy"
          className="pressable flex h-10 w-10 items-center justify-center rounded-full bg-white/10"
        >
          <ArrowLeft size={20} />
        </button>

        <h1 className="truncate text-sm font-semibold">Ký tên, điền chữ &amp; che mờ</h1>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={items.length === 0}
            aria-label="Hoàn tác"
            className="pressable flex h-9 w-9 items-center justify-center rounded-full bg-white/10 disabled:opacity-35"
          >
            <Undo2 size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              setItems([]);
              setSelectedId(null);
            }}
            disabled={items.length === 0}
            aria-label="Xóa tất cả ghi chú"
            className="pressable flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[#FCA5A5] disabled:opacity-35"
          >
            <Trash2 size={17} />
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="pressable flex items-center gap-1.5 rounded-xl bg-[#1E56D9] px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Check size={16} />
            Lưu
          </button>
        </div>
      </header>

      {/* Canvas Stage */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden p-3 sm:p-5">
        <div
          ref={boardRef}
          onPointerDown={handleBoardPointerDown}
          onPointerMove={handleBoardPointerMove}
          onPointerUp={handleBoardPointerUp}
          onPointerCancel={handleBoardPointerUp}
          className="relative max-h-full max-w-full bg-white shadow-2xl overflow-hidden select-none"
          style={{
            aspectRatio: `${Math.max(1, page.width)} / ${Math.max(1, page.height)}`,
            height: page.height >= page.width ? '100%' : 'auto',
            width: page.width > page.height ? '100%' : 'auto',
            touchAction: 'none',
            cursor: tool === 'pen' || tool === 'redact' ? 'crosshair' : 'default',
          }}
        >
          <BlobImage
            blob={page.processedBlob}
            alt="Trang tài liệu đang ký"
            className="pointer-events-none block h-full w-full object-contain"
            loading="eager"
          />

          {/* Vector layer for redactions & strokes */}
          <svg
            viewBox={`0 0 ${Math.max(1, page.width)} ${Math.max(1, page.height)}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {items.map((ann) => {
              if (ann.type === 'redact') {
                const isSel = selectedId === ann.id;
                return (
                  <rect
                    key={ann.id}
                    x={ann.x * page.width}
                    y={ann.y * page.height}
                    width={ann.width * page.width}
                    height={ann.height * page.height}
                    fill={ann.color}
                    stroke={isSel ? '#3B82F6' : 'rgba(100,116,139,0.35)'}
                    strokeWidth={isSel ? 4 : 1.5}
                    strokeDasharray={isSel ? '8 4' : undefined}
                  />
                );
              }
              if (ann.type === 'stroke' && ann.points.length >= 2) {
                const d = ann.points
                  .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x * page.width} ${pt.y * page.height}`)
                  .join(' ');
                return (
                  <path
                    key={ann.id}
                    d={d}
                    fill="none"
                    stroke={ann.color}
                    strokeOpacity={ann.opacity ?? 1}
                    strokeWidth={Math.max(2, ann.width * page.width)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              }
              return null;
            })}

            {draftStroke && draftStroke.length >= 2 && (
              <path
                d={draftStroke
                  .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x * page.width} ${pt.y * page.height}`)
                  .join(' ')}
                fill="none"
                stroke={penColor.value}
                strokeOpacity={penColor.opacity ?? 1}
                strokeWidth={Math.max(2, (penColor.id === 'yellow' ? 0.026 : penWidth) * page.width)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {draftRedact && (
              <rect
                x={Math.min(draftRedact.start.x, draftRedact.end.x) * page.width}
                y={Math.min(draftRedact.start.y, draftRedact.end.y) * page.height}
                width={Math.abs(draftRedact.end.x - draftRedact.start.x) * page.width}
                height={Math.abs(draftRedact.end.y - draftRedact.start.y) * page.height}
                fill={redactColor}
                fillOpacity={0.85}
                stroke="#3B82F6"
                strokeWidth={3}
                strokeDasharray="10 6"
              />
            )}
          </svg>

          {/* Interactive overlays: redaction hits, text/ticks, signatures */}
          {items.map((ann) => {
            if (ann.type === 'redact' && tool !== 'pen') {
              const isSel = selectedId === ann.id;
              return (
                <div
                  key={`hit-${ann.id}`}
                  onPointerDown={(e) => {
                    if (tool === 'redact') return;
                    e.stopPropagation();
                    setSelectedId(isSel ? null : ann.id);
                  }}
                  className="absolute"
                  style={{
                    left: `${ann.x * 100}%`,
                    top: `${ann.y * 100}%`,
                    width: `${ann.width * 100}%`,
                    height: `${ann.height * 100}%`,
                    pointerEvents: tool === 'signature' || tool === 'text' ? 'auto' : 'none',
                  }}
                >
                  {isSel && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSelected(ann.id);
                      }}
                      aria-label="Xóa ô che"
                      className="absolute -top-3 -right-3 flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-md"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              );
            }

            if (ann.type === 'text') {
              const isSel = selectedId === ann.id;
              const boardWidth = boardRef.current?.clientWidth || 320;
              const pxSize = Math.max(10, ann.fontSize * boardWidth);
              return (
                <div
                  key={ann.id}
                  onPointerDown={(e) =>
                    startItemDrag(ann.id, 'text', 'move', ann.x, ann.y, ann.fontSize, e)
                  }
                  className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-pre-wrap text-center cursor-move px-1.5 py-0.5 leading-tight"
                  style={{
                    left: `${ann.x * 100}%`,
                    top: `${ann.y * 100}%`,
                    fontSize: `${pxSize}px`,
                    fontWeight: ann.bold ? 700 : 500,
                    color: ann.color,
                    fontFamily: 'Be Vietnam Pro, Arial, sans-serif',
                    outline: isSel ? '2px dashed #2563EB' : 'none',
                    outlineOffset: '3px',
                    touchAction: 'none',
                  }}
                >
                  {ann.text}
                  {isSel && (
                    <>
                      <button
                        type="button"
                        aria-label="Xóa chữ"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSelected(ann.id);
                        }}
                        className="absolute -top-3.5 -left-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-md"
                      >
                        <X size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="Sửa nội dung chữ"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditTextModal(ann);
                        }}
                        className="absolute -top-3.5 -right-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white shadow-md border border-white/25"
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label="Thay đổi cỡ chữ"
                        onPointerDown={(e) =>
                          startItemDrag(ann.id, 'text', 'resize', ann.x, ann.y, ann.fontSize, e)
                        }
                        className="absolute -bottom-3.5 -right-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-md cursor-nwse-resize"
                        style={{ touchAction: 'none' }}
                      >
                        <Maximize2 size={11} />
                      </button>
                    </>
                  )}
                </div>
              );
            }

            if (ann.type !== 'signature') return null;
            const isSel = selectedId === ann.id;
            const aspectPage = page.height / Math.max(page.width, 1);
            const heightPct = ((ann.width * ann.aspectRatio) / Math.max(aspectPage, 0.01)) * 100;

            return (
              <div
                key={ann.id}
                onPointerDown={(e) =>
                  startItemDrag(ann.id, 'signature', 'move', ann.x, ann.y, ann.width, e)
                }
                className="absolute -translate-x-1/2 -translate-y-1/2 cursor-move"
                style={{
                  left: `${ann.x * 100}%`,
                  top: `${ann.y * 100}%`,
                  width: `${ann.width * 100}%`,
                  height: `${heightPct}%`,
                  outline: isSel ? '2px dashed #2563EB' : 'none',
                  outlineOffset: '4px',
                  touchAction: 'none',
                }}
              >
                <img
                  src={ann.dataUrl}
                  alt="Chữ ký đã đặt"
                  className="pointer-events-none h-full w-full object-contain"
                  draggable={false}
                />
                {isSel && (
                  <>
                    <button
                      type="button"
                      aria-label="Xóa chữ ký"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSelected(ann.id);
                      }}
                      className="absolute -top-3.5 -left-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-md"
                    >
                      <X size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Thay đổi kích thước chữ ký"
                      onPointerDown={(e) =>
                        startItemDrag(ann.id, 'signature', 'resize', ann.x, ann.y, ann.width, e)
                      }
                      className="absolute -bottom-3.5 -right-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-md cursor-nwse-resize"
                      style={{ touchAction: 'none' }}
                    >
                      <Maximize2 size={12} />
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </main>

      {/* Bottom Controls */}
      <footer className="scanner-safe-bottom border-t border-white/10 bg-[#0D131F] px-3 pt-2.5 space-y-2.5">
        <div className="mx-auto max-w-2xl">
          {tool === 'signature' && (
            <div className="scroll-x-contain flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenNewSignature}
                className="pressable flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-[#1E56D9] px-3.5 text-xs font-semibold text-white"
              >
                <Plus size={16} />
                Tạo chữ ký
              </button>
              {signatures.map((sig) => (
                <button
                  key={sig.id}
                  type="button"
                  onClick={() => placeSignature(sig)}
                  className="pressable flex h-12 w-24 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white p-1.5"
                  title={`Dán ${sig.name}`}
                >
                  <img
                    src={sig.dataUrl}
                    alt={sig.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </button>
              ))}
              {signatures.length === 0 && (
                <span className="text-xs text-[#9FB0CA] pl-1">
                  Bấm &ldquo;Tạo chữ ký&rdquo; để ký tay và dán lên trang.
                </span>
              )}
            </div>
          )}

          {tool === 'text' && (
            <div className="space-y-2">
              <div className="scroll-x-contain flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openAddTextModal}
                  className="pressable flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1E56D9] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Plus size={15} />
                  Thêm chữ
                </button>
                <button
                  type="button"
                  onClick={() => placeQuickText('✓', '#15803D', 0.065, true)}
                  className="pressable flex shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-sm font-bold text-emerald-300"
                >
                  ✓
                </button>
                <button
                  type="button"
                  onClick={() => placeQuickText('✗', '#DC2626', 0.06, true)}
                  className="pressable flex shrink-0 items-center justify-center rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2 text-sm font-bold text-red-300"
                >
                  ✗
                </button>
                <button
                  type="button"
                  onClick={() => placeQuickText(todayStr(), textColor, 0.036, true)}
                  className="pressable flex shrink-0 items-center gap-1.5 rounded-xl border border-white/18 bg-white/8 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Calendar size={14} />
                  {todayStr()}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {TEXT_COLORS.map((c) => {
                    const active = (selectedText?.color ?? textColor) === c.value;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setTextColor(c.value);
                          if (selectedText) {
                            setItems((curr) =>
                              curr.map((it) =>
                                it.id === selectedText.id && it.type === 'text'
                                  ? { ...it, color: c.value }
                                  : it
                              )
                            );
                          }
                        }}
                        className="pressable flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"
                        style={{
                          borderColor: active ? '#60A5FA' : 'rgba(255,255,255,0.18)',
                          backgroundColor: active ? 'rgba(37,99,235,0.22)' : 'transparent',
                        }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: c.value }}
                        />
                        {c.label}
                      </button>
                    );
                  })}
                </div>

                {selectedText && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setItems((curr) =>
                          curr.map((it) =>
                            it.id === selectedText.id && it.type === 'text'
                              ? { ...it, fontSize: Math.max(0.018, it.fontSize - 0.006) }
                              : it
                          )
                        )
                      }
                      className="pressable rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold"
                    >
                      A-
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setItems((curr) =>
                          curr.map((it) =>
                            it.id === selectedText.id && it.type === 'text'
                              ? { ...it, fontSize: Math.min(0.16, it.fontSize + 0.006) }
                              : it
                          )
                        )
                      }
                      className="pressable rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold"
                    >
                      A+
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setItems((curr) =>
                          curr.map((it) =>
                            it.id === selectedText.id && it.type === 'text'
                              ? { ...it, bold: !it.bold }
                              : it
                          )
                        )
                      }
                      aria-label="In đậm"
                      className="pressable rounded-lg px-2 py-1"
                      style={{
                        backgroundColor: selectedText.bold ? '#1E56D9' : 'rgba(255,255,255,0.1)',
                      }}
                    >
                      <Bold size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tool === 'pen' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {PEN_COLORS.map((c) => {
                  const active = penColor.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPenColor(c)}
                      className="pressable flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium"
                      style={{
                        borderColor: active ? '#60A5FA' : 'rgba(255,255,255,0.18)',
                        backgroundColor: active ? 'rgba(37,99,235,0.22)' : 'transparent',
                      }}
                    >
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.value }} />
                      {c.label}
                    </button>
                  );
                })}
              </div>
              {penColor.id !== 'yellow' && (
                <div className="flex items-center gap-1">
                  {[
                    { label: 'Mảnh', v: 0.004 },
                    { label: 'Vừa', v: 0.007 },
                    { label: 'Đậm', v: 0.012 },
                  ].map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => setPenWidth(s.v)}
                      className="pressable rounded-lg px-2.5 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: penWidth === s.v ? '#1E56D9' : 'rgba(255,255,255,0.08)',
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tool === 'redact' && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRedactColor('#FFFFFF')}
                  className="pressable flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                  style={{
                    borderColor: redactColor === '#FFFFFF' ? '#60A5FA' : 'rgba(255,255,255,0.2)',
                    backgroundColor: redactColor === '#FFFFFF' ? 'rgba(37,99,235,0.22)' : 'transparent',
                  }}
                >
                  <span className="h-3.5 w-3.5 rounded-sm border border-slate-400 bg-white" />
                  Che trắng
                </button>
                <button
                  type="button"
                  onClick={() => setRedactColor('#0A0E17')}
                  className="pressable flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                  style={{
                    borderColor: redactColor === '#0A0E17' ? '#60A5FA' : 'rgba(255,255,255,0.2)',
                    backgroundColor: redactColor === '#0A0E17' ? 'rgba(37,99,235,0.22)' : 'transparent',
                  }}
                >
                  <span className="h-3.5 w-3.5 rounded-sm border border-slate-500 bg-[#0A0E17]" />
                  Che đen
                </button>
              </div>
              <span className="text-xs text-[#9FB0CA]">Kéo ô trên trang để che</span>
            </div>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1.5">
          {(
            [
              { id: 'signature', label: 'Chữ ký', Icon: PenTool },
              { id: 'text', label: 'Chữ & ✓', Icon: Type },
              { id: 'pen', label: 'Vẽ tay', Icon: Brush },
              { id: 'redact', label: 'Che mờ', Icon: Square },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className="pressable flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold"
                style={{
                  backgroundColor: active ? 'rgba(37, 99, 235, 0.28)' : 'rgba(255, 255, 255, 0.06)',
                  color: active ? '#85B6FF' : '#CBD5E1',
                }}
              >
                <Icon size={18} />
                {label}
              </button>
            );
          })}
        </div>
      </footer>

      {/* Text Input Modal */}
      {textModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop-in bg-black/70"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTextModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitText}
            className="w-full max-w-sm rounded-2xl border border-[#2F405F] bg-[#111827] p-5 space-y-4 text-white animate-modal-in"
          >
            <h2 className="text-base font-semibold">
              {editingTextId ? 'Sửa nội dung chữ' : 'Chèn chữ lên trang'}
            </h2>
            <textarea
              autoFocus
              rows={3}
              value={textInputValue}
              onChange={(e) => setTextInputValue(e.target.value)}
              placeholder="Ví dụ: Nguyễn Văn A, Đã thanh toán..."
              className="w-full rounded-xl border border-[#2F405F] bg-[#182236] px-3.5 py-2.5 text-white outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {TEXT_COLORS.map((c) => {
                  const active = textColor === c.value;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`Chọn màu ${c.label}`}
                      onClick={() => setTextColor(c.value)}
                      className="h-7 w-7 rounded-full border-2"
                      style={{
                        backgroundColor: c.value,
                        borderColor: active ? '#FFFFFF' : 'transparent',
                      }}
                    />
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setTextBold((v) => !v)}
                className="pressable flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: textBold ? '#60A5FA' : 'rgba(255,255,255,0.2)',
                  backgroundColor: textBold ? 'rgba(37,99,235,0.24)' : 'transparent',
                }}
              >
                <Bold size={13} />
                Đậm
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTextModalOpen(false)}
                className="pressable rounded-xl border border-[#2F405F] px-4 py-2 text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={!textInputValue.trim()}
                className="pressable rounded-xl bg-[#1E56D9] px-4 py-2 text-sm font-semibold disabled:opacity-45"
              >
                {editingTextId ? 'Cập nhật' : 'Đặt lên trang'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
