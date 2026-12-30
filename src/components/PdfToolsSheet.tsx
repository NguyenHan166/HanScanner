import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { getDocumentWithPages } from '../db/repository';
import type { DocumentRecord } from '../db/schema';
import { exportDocumentPdf, shareOrDownload } from '../export/exporter';
import {
  getPdfPageCount,
  mergePdfBytes,
  parsePageRange,
  renderPdfPagesToJpgZip,
  splitPdfBytes,
} from '../export/pdfTools';
import { createId, formatBytes, sanitizeFilename } from '../utils/format';

type PdfTab = 'merge' | 'split';

interface MergeItem {
  id: string;
  name: string;
  pageCount: number;
  source: 'file' | 'doc';
  blob?: Blob;
  docId?: string;
}

interface SplitSource {
  name: string;
  pageCount: number;
  source: 'file' | 'doc';
  blob?: Blob;
  docId?: string;
}

interface PdfToolsSheetProps {
  isOpen: boolean;
  documents: DocumentRecord[];
  onClose: () => void;
  onImportPdfAsDoc: (file: Blob, title: string, pageIndices?: number[]) => Promise<void>;
}

export function PdfToolsSheet({
  isOpen,
  documents,
  onClose,
  onImportPdfAsDoc,
}: PdfToolsSheetProps) {
  const [tab, setTab] = useState<PdfTab>('merge');
  const [mergeItems, setMergeItems] = useState<MergeItem[]>([]);
  const [mergeName, setMergeName] = useState('PDF-da-gop');
  const [splitSource, setSplitSource] = useState<SplitSource | null>(null);
  const [rangeText, setRangeText] = useState('');
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [showDocPicker, setShowDocPicker] = useState(false);

  const mergeFileRef = useRef<HTMLInputElement | null>(null);
  const splitFileRef = useRef<HTMLInputElement | null>(null);

  const parsedRange = useMemo(() => {
    if (!splitSource) return [];
    if (rangeText.trim()) return parsePageRange(rangeText, splitSource.pageCount);
    return Array.from(selectedPages).sort((a, b) => a - b);
  }, [splitSource, rangeText, selectedPages]);

  if (!isOpen) return null;

  const handleAddMergeFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const added: MergeItem[] = [];
    for (const f of files) {
      try {
        const pageCount = await getPdfPageCount(f);
        added.push({
          id: createId('m'),
          name: f.name.replace(/\.pdf$/i, ''),
          pageCount,
          source: 'file',
          blob: f,
        });
      } catch {
        toast.error(`Không đọc được tệp ${f.name}`);
      }
    }
    if (added.length > 0) setMergeItems((prev) => [...prev, ...added]);
  };

  const handlePickSavedForMerge = (doc: DocumentRecord) => {
    setMergeItems((prev) => [
      ...prev,
      {
        id: createId('m'),
        name: doc.title,
        pageCount: doc.pageCount,
        source: 'doc',
        docId: doc.id,
      },
    ]);
    setShowDocPicker(false);
  };

  const moveMergeItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= mergeItems.length) return;
    setMergeItems((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleExecuteMerge = async () => {
    if (mergeItems.length < 2 || busy) return;
    setBusy(true);
    setBusyLabel('Đang gộp PDF...');
    try {
      const byteList: Uint8Array[] = [];
      for (const item of mergeItems) {
        if (item.source === 'file' && item.blob) {
          byteList.push(new Uint8Array(await item.blob.arrayBuffer()));
        } else if (item.source === 'doc' && item.docId) {
          const loaded = await getDocumentWithPages(item.docId);
          if (!loaded || loaded.pages.length === 0) continue;
          const exported = await exportDocumentPdf(loaded.doc, loaded.pages, {
            pageSize: 'a4',
            quality: 'high',
          });
          byteList.push(new Uint8Array(await exported.blob.arrayBuffer()));
        }
      }

      if (byteList.length < 2) {
        toast.error('Cần ít nhất 2 tài liệu hợp lệ để gộp');
        return;
      }

      const mergedBytes = await mergePdfBytes(byteList, mergeName.trim() || 'PDF đã gộp');
      const blob = new Blob([new Uint8Array(mergedBytes)], { type: 'application/pdf' });
      const filename = `${sanitizeFilename(mergeName, 'PDF-da-gop')}.pdf`;
      await shareOrDownload(blob, filename, 'application/pdf');
      toast.success(`Đã gộp thành ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gộp PDF thất bại');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const loadSplitFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const pageCount = await getPdfPageCount(file);
      setSplitSource({
        name: file.name.replace(/\.pdf$/i, ''),
        pageCount,
        source: 'file',
        blob: file,
      });
      setSelectedPages(new Set([0]));
      setRangeText('');
    } catch {
      toast.error('Không thể đọc tệp PDF này (có thể đang khóa mật khẩu)');
    }
  };

  const loadSplitDoc = (doc: DocumentRecord) => {
    setSplitSource({
      name: doc.title,
      pageCount: doc.pageCount,
      source: 'doc',
      docId: doc.id,
    });
    setSelectedPages(new Set([0]));
    setRangeText('');
    setShowDocPicker(false);
  };

  const toggleSplitPage = (idx: number) => {
    setRangeText('');
    setSelectedPages((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const getSplitPdfBlob = async (): Promise<Blob> => {
    if (!splitSource) throw new Error('Chưa chọn tệp PDF');
    if (splitSource.source === 'file' && splitSource.blob) {
      return splitSource.blob;
    }
    const loaded = await getDocumentWithPages(splitSource.docId!);
    if (!loaded || loaded.pages.length === 0) throw new Error('Tài liệu không có trang nào');
    const out = await exportDocumentPdf(loaded.doc, loaded.pages, {
      pageSize: 'a4',
      quality: 'high',
    });
    return out.blob;
  };

  const handleSplitToPdf = async () => {
    if (!splitSource || parsedRange.length === 0 || busy) return;
    setBusy(true);
    setBusyLabel('Đang tách PDF...');
    try {
      const srcBlob = await getSplitPdfBlob();
      const bytes = new Uint8Array(await srcBlob.arrayBuffer());
      const outBytes = await splitPdfBytes(bytes, parsedRange, `${splitSource.name} (tách)`);
      const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
      const filename = `${sanitizeFilename(splitSource.name)}-tach-${parsedRange.length}trang.pdf`;
      await shareOrDownload(blob, filename, 'application/pdf');
      toast.success(`Đã tách ${parsedRange.length} trang (${formatBytes(blob.size)})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Tách PDF thất bại');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleSplitToJpg = async () => {
    if (!splitSource || parsedRange.length === 0 || busy) return;
    setBusy(true);
    setBusyLabel('Đang chuyển sang JPG...');
    try {
      const srcBlob = await getSplitPdfBlob();
      const res = await renderPdfPagesToJpgZip(
        srcBlob,
        parsedRange,
        splitSource.name,
        (done, total) => setBusyLabel(`Đang xuất ảnh ${done}/${total}...`)
      );
      await shareOrDownload(res.blob, res.filename, res.mimeType);
      toast.success(`Đã xuất ${res.filename} (${formatBytes(res.sizeBytes)})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chuyển PDF sang ảnh thất bại');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleSplitImportToApp = async () => {
    if (!splitSource || parsedRange.length === 0 || busy) return;
    setBusy(true);
    setBusyLabel('Đang nhập vào thư viện...');
    try {
      const srcBlob = await getSplitPdfBlob();
      await onImportPdfAsDoc(srcBlob, `${splitSource.name} (tách)`, parsedRange);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không nhập được vào HanScanner');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const totalMergePages = mergeItems.reduce((s, x) => s + x.pageCount, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center animate-backdrop-in"
      style={{ backgroundColor: 'var(--bg-scrim)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-tools-title"
        className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border animate-sheet-in sm:animate-modal-in"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2
              id="pdf-tools-title"
              className="text-lg font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              Gộp &amp; Tách PDF
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Xử lý trực tiếp trên máy, giữ nguyên độ nét gốc
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Đóng"
            className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-full"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3.5 pb-1">
          <div
            className="grid grid-cols-2 gap-1 rounded-xl border p-1"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={() => {
                setTab('merge');
                setShowDocPicker(false);
              }}
              className="pressable flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold"
              style={{
                backgroundColor: tab === 'merge' ? 'var(--bg-surface)' : 'transparent',
                color: tab === 'merge' ? 'var(--accent-text)' : 'var(--text-secondary)',
                boxShadow: tab === 'merge' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              <Layers size={16} />
              Gộp nhiều PDF
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('split');
                setShowDocPicker(false);
              }}
              className="pressable flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold"
              style={{
                backgroundColor: tab === 'split' ? 'var(--bg-surface)' : 'transparent',
                color: tab === 'split' ? 'var(--accent-text)' : 'var(--text-secondary)',
                boxShadow: tab === 'split' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              <Scissors size={16} />
              Tách / PDF → Ảnh
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="scroll-contain flex-1 p-5 pb-safe-5 space-y-4">
          {showDocPicker ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Chọn tài liệu trong HanScanner
                </h3>
                <button
                  type="button"
                  onClick={() => setShowDocPicker(false)}
                  className="text-xs font-medium px-2 py-1"
                  style={{ color: 'var(--accent-text)' }}
                >
                  Quay lại
                </button>
              </div>
              {documents.length === 0 ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
                  Chưa có tài liệu nào đã lưu.
                </p>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() =>
                        tab === 'merge' ? handlePickSavedForMerge(doc) : loadSplitDoc(doc)
                      }
                      className="pressable hover-border flex w-full items-center justify-between rounded-xl border p-3 text-left"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText size={18} style={{ color: 'var(--tool-sky-fg)' }} />
                        <span className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {doc.title}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {doc.pageCount} trang
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'merge' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => mergeFileRef.current?.click()}
                  className="pressable hover-border flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <FilePlus2 size={17} style={{ color: 'var(--tool-sky-fg)' }} />
                  Thêm tệp PDF
                </button>
                <button
                  type="button"
                  disabled={documents.length === 0}
                  onClick={() => setShowDocPicker(true)}
                  className="pressable hover-border flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <FolderOpen size={17} style={{ color: 'var(--tool-amber-fg)' }} />
                  Từ thư viện
                </button>
              </div>

              {mergeItems.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed py-8 px-4 text-center"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    Thêm từ 2 tệp PDF trở lên để gộp
                  </p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Có thể phối hợp file PDF có sẵn trên máy và tài liệu vừa quét.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {mergeItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-xl border p-2.5"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums"
                        style={{
                          backgroundColor: 'var(--tool-sky-bg)',
                          color: 'var(--tool-sky-fg)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {item.name}
                        </p>
                        <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {item.pageCount} trang • {item.source === 'file' ? 'Từ máy' : 'Thư viện'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveMergeItem(idx, -1)}
                        aria-label="Đưa lên trên"
                        className="pressable hover-surface flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === mergeItems.length - 1}
                        onClick={() => moveMergeItem(idx, 1)}
                        aria-label="Đưa xuống dưới"
                        className="pressable hover-surface flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setMergeItems((prev) => prev.filter((x) => x.id !== item.id))}
                        aria-label="Xóa tệp khỏi danh sách"
                        className="pressable hover-danger-bg flex h-8 w-8 items-center justify-center rounded-lg"
                        style={{ color: 'var(--danger-text)' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <label className="block">
                <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Tên tệp sau khi gộp
                </span>
                <input
                  type="text"
                  value={mergeName}
                  onChange={(e) => setMergeName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5 outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <button
                type="button"
                disabled={mergeItems.length < 2 || busy}
                onClick={handleExecuteMerge}
                className="pressable hover-accent flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {busy ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                {busy
                  ? busyLabel
                  : `Gộp & xuất PDF (${mergeItems.length} tệp • ${totalMergePages} trang)`}
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => splitFileRef.current?.click()}
                  className="pressable hover-border flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <FileText size={17} style={{ color: 'var(--tool-sky-fg)' }} />
                  Chọn tệp PDF
                </button>
                <button
                  type="button"
                  disabled={documents.length === 0}
                  onClick={() => setShowDocPicker(true)}
                  className="pressable hover-border flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <FolderOpen size={17} style={{ color: 'var(--tool-amber-fg)' }} />
                  Từ thư viện
                </button>
              </div>

              {!splitSource ? (
                <div
                  className="rounded-xl border border-dashed py-8 px-4 text-center"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    Chọn 1 tệp PDF để tách trang hoặc chuyển sang JPG
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div
                    className="flex items-center justify-between rounded-xl border p-3"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {splitSource.name}
                      </p>
                      <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                        Tổng {splitSource.pageCount} trang • Đang chọn {parsedRange.length} trang
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSplitSource(null)}
                      aria-label="Bỏ chọn"
                      className="pressable p-1.5 rounded-lg hover-surface"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Quick page toggle chips (first 24 pages) */}
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: Math.min(splitSource.pageCount, 24) }, (_, idx) => {
                      const active = parsedRange.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleSplitPage(idx)}
                          className="pressable h-9 min-w-9 rounded-lg border px-2 text-xs font-semibold tabular-nums"
                          style={{
                            borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                          }}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                    {splitSource.pageCount > 24 && (
                      <span className="self-center text-xs pl-1" style={{ color: 'var(--text-muted)' }}>
                        +{splitSource.pageCount - 24} trang nữa
                      </span>
                    )}
                  </div>

                  <label className="block">
                    <span className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                      Hoặc nhập dải trang (ví dụ: 1-2, 4)
                    </span>
                    <input
                      type="text"
                      value={rangeText}
                      onChange={(e) => setRangeText(e.target.value)}
                      placeholder={`1-${Math.min(2, splitSource.pageCount)}`}
                      className="w-full rounded-xl border px-3.5 py-2 outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={parsedRange.length === 0 || busy}
                      onClick={handleSplitToPdf}
                      className="pressable hover-accent flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold disabled:opacity-45"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <Scissors size={16} />}
                      Xuất PDF
                    </button>
                    <button
                      type="button"
                      disabled={parsedRange.length === 0 || busy}
                      onClick={handleSplitToJpg}
                      className="pressable hover-surface flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-semibold disabled:opacity-45"
                      style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                    >
                      <ImageIcon size={16} />
                      Xuất JPG
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={parsedRange.length === 0 || busy}
                    onClick={handleSplitImportToApp}
                    className="pressable hover-surface w-full rounded-xl border py-2.5 text-xs font-semibold disabled:opacity-45"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--accent-text)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    {busy && busyLabel ? busyLabel : 'Nhập các trang này vào HanScanner để ký / chỉnh'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <input
          ref={mergeFileRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={handleAddMergeFiles}
        />
        <input
          ref={splitFileRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={loadSplitFile}
        />
      </div>
    </div>
  );
}
