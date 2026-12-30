import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Check,
  CreditCard,
  Download,
  Edit3,
  FilePlus2,
  FolderOpen,
  ImagePlus,
  Layers,
  Moon,
  MoreVertical,
  PenTool,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import { BlobImage } from '../components/BlobImage';
import { PRESET_TAGS, type DocumentRecord } from '../db/schema';
import { formatRelativeVi } from '../utils/format';

interface HomeViewProps {
  documents: DocumentRecord[];
  loading: boolean;
  theme: 'dark' | 'light';
  isStandalone: boolean;
  creatingSample: boolean;
  onToggleTheme: () => void;
  onOpenInstall: () => void;
  onOpenSettings: () => void;
  onOpenSignatures: () => void;
  onOpenPdfTools: () => void;
  onStartScan: () => void;
  onStartIdCard: () => void;
  onImportFiles: (files: File[]) => void;
  onCreateSample: () => void;
  onOpenDocument: (docId: string) => void;
  onQuickExport: (doc: DocumentRecord) => void;
  onRenameDocument: (docId: string, newTitle: string) => Promise<void>;
  onUpdateDocumentTags: (docId: string, tags: string[]) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
}

export function HomeView({
  documents,
  loading,
  theme,
  isStandalone,
  creatingSample,
  onToggleTheme,
  onOpenInstall,
  onOpenSettings,
  onOpenSignatures,
  onOpenPdfTools,
  onStartScan,
  onStartIdCard,
  onImportFiles,
  onCreateSample,
  onOpenDocument,
  onQuickExport,
  onRenameDocument,
  onUpdateDocumentTags,
  onDeleteDocument,
}: HomeViewProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string>('ALL');
  const [menuDocId, setMenuDocId] = useState<string | null>(null);
  const [renamingDoc, setRenamingDoc] = useState<DocumentRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [taggingDoc, setTaggingDoc] = useState<DocumentRecord | null>(null);
  const [tagDraft, setTagDraft] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<DocumentRecord | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allAvailableTags = useMemo(() => {
    const set = new Set<string>(PRESET_TAGS);
    for (const d of documents) {
      for (const t of d.tags ?? []) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set);
  }, [documents]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of documents) {
      for (const t of d.tags ?? []) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return counts;
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((d) => {
      if (activeTag !== 'ALL' && !(d.tags ?? []).includes(activeTag)) return false;
      if (q && !d.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [documents, query, activeTag]);

  const handleImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (list.length > 0) onImportFiles(list);
  };

  const openRename = (doc: DocumentRecord) => {
    setMenuDocId(null);
    setRenamingDoc(doc);
    setRenameValue(doc.title);
  };

  const openTagModal = (doc: DocumentRecord) => {
    setMenuDocId(null);
    setTaggingDoc(doc);
    setTagDraft([...(doc.tags ?? [])]);
    setCustomTagInput('');
  };

  const toggleDraftTag = (tag: string) => {
    setTagDraft((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const clean = customTagInput.trim();
    if (!clean) return;
    if (!tagDraft.includes(clean)) setTagDraft((prev) => [...prev, clean]);
    setCustomTagInput('');
  };

  const submitTags = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taggingDoc) return;
    await onUpdateDocumentTags(taggingDoc.id, tagDraft);
    setTaggingDoc(null);
  };

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingDoc || !renameValue.trim()) return;
    await onRenameDocument(renamingDoc.id, renameValue.trim());
    setRenamingDoc(null);
  };

  return (
    <div className="flex min-h-dvh flex-col animate-view-enter">
      {/* Top sticky header */}
      <header
        className="sticky top-0 z-20 border-b pt-safe px-safe backdrop-blur-md"
        style={{
          backgroundColor: theme === 'dark' ? 'rgba(8, 12, 21, 0.84)' : 'rgba(241, 244, 249, 0.86)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          {searchOpen ? (
            <div className="flex flex-1 items-center gap-2">
              <div
                className="flex flex-1 items-center gap-2 rounded-xl border px-3 py-2"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
              >
                <Search size={17} style={{ color: 'var(--text-muted)' }} />
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm tên tài liệu..."
                  className="w-full bg-transparent outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Xóa từ khóa"
                    className="p-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setQuery('');
                }}
                className="pressable px-2 py-2 text-sm font-medium"
                style={{ color: 'var(--accent-text)' }}
              >
                Hủy
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <AppLogo size={34} className="shrink-0 shadow-sm" />
                <div className="min-w-0">
                  <span
                    className="block truncate text-[17px] font-bold tracking-tight leading-tight"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    HanScanner
                  </span>
                  <span
                    className="hidden sm:inline-flex items-center gap-1 text-xs font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <ShieldCheck size={12} style={{ color: 'var(--success-text)' }} />
                    Xử lý offline • Dữ liệu lưu trên máy
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!isStandalone && (
                  <button
                    type="button"
                    onClick={onOpenInstall}
                    aria-label="Cài đặt ứng dụng"
                    title="Cài đặt ứng dụng ra màn hình chính"
                    className="pressable flex h-9 sm:h-auto items-center justify-center gap-1.5 rounded-xl border w-9 sm:w-auto sm:px-3 sm:py-2 text-xs font-semibold mr-0.5"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <Download size={16} />
                    <span className="hidden sm:inline whitespace-nowrap">Cài app</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Tìm kiếm tài liệu"
                  className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Search size={19} />
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                  className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Mở cài đặt"
                  className="pressable hover-surface flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Settings size={19} />
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Main workspace */}
      <main className="mx-auto w-full max-w-5xl flex-1 pt-5 pb-safe-10 px-safe-4 sm-px-safe-6 space-y-6">
        {/* Hero Scanner Card + 2x2 Bento Quick Tools */}
        <section aria-label="Công cụ quét nhanh" className="space-y-3.5">
          <button
            type="button"
            onClick={onStartScan}
            className="hero-scan-card pressable group flex w-full items-center justify-between gap-4 rounded-2xl p-5 sm:px-6 sm:py-6 text-left"
          >
            <div className="relative z-10 min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-white sm:text-xl">
                  Quét tài liệu
                </span>
                <ArrowUpRight
                  size={18}
                  className="text-white/90 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </div>
              <p className="max-w-md text-xs leading-relaxed text-white/95 sm:text-sm">
                Tự bắt 4 góc giấy, khử bóng đổ và gộp nhiều trang thành tệp PDF sắc nét.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-white/95">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 backdrop-blur-sm">
                  <Camera size={13} />
                  Mở camera ngay
                </span>
                <span className="hidden sm:inline-flex items-center rounded-full bg-black/20 px-2.5 py-1">
                  Hỗ trợ quét liên tiếp nhiều trang
                </span>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="relative z-10 flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 items-center justify-center rounded-2xl bg-slate-950/30 border border-white/20 backdrop-blur-sm"
            >
              <svg viewBox="0 0 80 80" className="h-16 w-16 sm:h-20 sm:w-20" fill="none">
                <path
                  d="M14 25V17a3 3 0 0 1 3-3h8M55 14h8a3 3 0 0 1 3 3v8M66 55v8a3 3 0 0 1-3 3h-8M25 66h-8a3 3 0 0 1-3-3v-8"
                  stroke="#93C5FD"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect
                  x="23"
                  y="21"
                  width="34"
                  height="38"
                  rx="4"
                  fill="rgba(255,255,255,0.14)"
                  stroke="rgba(255,255,255,0.88)"
                  strokeWidth="2"
                />
                <line x1="29" y1="31" x2="51" y2="31" stroke="rgba(255,255,255,0.75)" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="29" y1="38" x2="47" y2="38" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="29" y1="45" x2="43" y2="45" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <div
                className="hero-scan-beam pointer-events-none absolute inset-x-2.5 h-0.5 rounded-full bg-sky-300"
                style={{ boxShadow: '0 0 10px 1px rgba(125, 211, 252, 0.85)' }}
              />
            </div>
          </button>

          {/* 2x2 mobile / 4-col desktop semantic bento tools */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
            <button
              type="button"
              onClick={onStartIdCard}
              className="surface-card pressable hover-lift flex items-center sm:flex-col sm:items-start gap-3 rounded-2xl border p-3.5 sm:p-4 text-left"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: 'var(--tool-emerald-bg)',
                  borderColor: 'var(--tool-emerald-border)',
                  color: 'var(--tool-emerald-fg)',
                }}
              >
                <CreditCard size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-semibold sm:text-sm leading-snug" style={{ color: 'var(--text-primary)' }}>
                  Quét CCCD 2 mặt
                </span>
                <span className="mt-0.5 hidden sm:block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Ghép A4 + hình mờ
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="surface-card pressable hover-lift flex items-center sm:flex-col sm:items-start gap-3 rounded-2xl border p-3.5 sm:p-4 text-left"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: 'var(--tool-amber-bg)',
                  borderColor: 'var(--tool-amber-border)',
                  color: 'var(--tool-amber-fg)',
                }}
              >
                <ImagePlus size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-semibold sm:text-sm leading-snug" style={{ color: 'var(--text-primary)' }}>
                  Nhập ảnh / PDF
                </span>
                <span className="mt-0.5 hidden sm:block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Ảnh hoặc tệp PDF
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenPdfTools}
              className="surface-card pressable hover-lift flex items-center sm:flex-col sm:items-start gap-3 rounded-2xl border p-3.5 sm:p-4 text-left"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: 'var(--tool-sky-bg)',
                  borderColor: 'var(--tool-sky-border)',
                  color: 'var(--tool-sky-fg)',
                }}
              >
                <Layers size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-semibold sm:text-sm leading-snug" style={{ color: 'var(--text-primary)' }}>
                  Gộp &amp; Tách PDF
                </span>
                <span className="mt-0.5 hidden sm:block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Giữ nguyên vector
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenSignatures}
              className="surface-card pressable hover-lift flex items-center sm:flex-col sm:items-start gap-3 rounded-2xl border p-3.5 sm:p-4 text-left"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: 'var(--tool-indigo-bg)',
                  borderColor: 'var(--tool-indigo-border)',
                  color: 'var(--tool-indigo-fg)',
                }}
              >
                <PenTool size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-semibold sm:text-sm leading-snug" style={{ color: 'var(--text-primary)' }}>
                  Chữ ký mẫu
                </span>
                <span className="mt-0.5 hidden sm:block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Lưu sẵn để dán PDF
                </span>
              </div>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,application/pdf"
            multiple
            className="hidden"
            onChange={handleImportChange}
          />
        </section>

        {/* Saved documents */}
        <section aria-label="Tài liệu đã lưu" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-bold sm:text-lg flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              Tài liệu đã lưu
              {!loading && documents.length > 0 && (
                <span
                  className="inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                >
                  {filteredDocs.length}
                </span>
              )}
            </h1>
            {!loading && documents.length > 0 && (
              <button
                type="button"
                onClick={onCreateSample}
                disabled={creatingSample}
                className="pressable hover-surface rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--accent-text)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {creatingSample ? 'Đang tạo...' : '+ Tài liệu mẫu'}
              </button>
            )}
          </div>

          {/* Tag Filter Strip */}
          {!loading && documents.length > 0 && (
            <div className="scroll-x-contain flex items-center gap-1.5 pb-0.5">
              <button
                type="button"
                onClick={() => setActiveTag('ALL')}
                className="pressable shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold tabular-nums"
                style={{
                  borderColor: activeTag === 'ALL' ? 'var(--accent-border)' : 'var(--border)',
                  backgroundColor: activeTag === 'ALL' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: activeTag === 'ALL' ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                Tất cả ({documents.length})
              </button>
              {allAvailableTags.map((tag) => {
                const count = tagCounts.get(tag) ?? 0;
                const active = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(active ? 'ALL' : tag)}
                    className="pressable shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums"
                    style={{
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {tag}
                    {count > 0 ? ` (${count})` : ''}
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="aspect-[3/4] rounded-2xl border animate-pulse"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <div className="surface-card flex flex-col items-center justify-center rounded-2xl border px-6 py-11 text-center">
              <svg
                width="84"
                height="84"
                viewBox="0 0 84 84"
                fill="none"
                aria-hidden="true"
                className="mb-4"
              >
                <rect
                  x="22"
                  y="14"
                  width="42"
                  height="54"
                  rx="8"
                  transform="rotate(7 22 14)"
                  fill="var(--bg-elevated)"
                  stroke="var(--border-strong)"
                  strokeWidth="1.5"
                />
                <rect
                  x="17"
                  y="15"
                  width="44"
                  height="56"
                  rx="8"
                  fill="var(--bg-surface)"
                  stroke="var(--accent-border)"
                  strokeWidth="1.8"
                />
                <line x1="26" y1="30" x2="52" y2="30" stroke="var(--text-muted)" strokeWidth="3" strokeLinecap="round" />
                <line x1="26" y1="40" x2="48" y2="40" stroke="var(--border-strong)" strokeWidth="3" strokeLinecap="round" />
                <line x1="26" y1="50" x2="42" y2="50" stroke="var(--border-strong)" strokeWidth="3" strokeLinecap="round" />
                <circle cx="56" cy="58" r="12" fill="var(--accent)" />
                <path d="M51.5 58h9M56 53.5v9" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
              </svg>

              <p className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Thư viện tài liệu đang trống
              </p>
              <p className="mt-1.5 max-w-sm text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Mọi tài liệu được cắt góc, khử bóng và lưu offline ngay trên thiết bị này.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onStartScan}
                  className="pressable hover-accent flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <Camera size={17} />
                  Quét ngay
                </button>
                <button
                  type="button"
                  onClick={onCreateSample}
                  disabled={creatingSample}
                  className="pressable hover-surface flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                >
                  <FilePlus2 size={17} />
                  {creatingSample ? 'Đang tạo...' : 'Tạo tài liệu mẫu để thử'}
                </button>
              </div>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="surface-card rounded-2xl border px-6 py-10 text-center">
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                {query.trim()
                  ? `Không tìm thấy tài liệu khớp với "${query}"`
                  : `Chưa có tài liệu nào gắn thẻ "${activeTag}"`}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveTag('ALL');
                }}
                className="pressable mt-3 rounded-xl px-3.5 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                Xem tất cả tài liệu
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
              {filteredDocs.map((doc) => {
                const menuOpen = menuDocId === doc.id;
                const docTags = doc.tags ?? [];
                return (
                  <article
                    key={doc.id}
                    className="surface-card hover-doc-card relative flex flex-col rounded-2xl border overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDocument(doc.id)}
                      className="block w-full text-left flex-1 focus-visible:outline-offset-[-2px]"
                    >
                      <div className="paper-stage-bg relative aspect-[3/4] w-full overflow-hidden flex items-center justify-center p-3.5">
                        {doc.coverThumb ? (
                          <div
                            className={`relative h-full w-full flex items-center justify-center ${
                              doc.pageCount > 1 ? 'doc-stack-paper' : ''
                            }`}
                          >
                            <BlobImage
                              blob={doc.coverThumb}
                              alt={`Trang bìa ${doc.title}`}
                              className="doc-card-img relative z-10 max-h-full max-w-full rounded-md object-contain bg-white shadow-[0_6px_18px_rgba(2,6,23,0.28)]"
                            />
                          </div>
                        ) : (
                          <FolderOpen size={28} style={{ color: 'var(--text-muted)' }} />
                        )}

                        {doc.mode === 'id_card' && (
                          <span
                            className="absolute top-2.5 left-2.5 z-20 rounded-md border px-2 py-0.5 text-xs font-bold tracking-wide backdrop-blur-sm"
                            style={{
                              backgroundColor: 'var(--tool-emerald-bg)',
                              borderColor: 'var(--tool-emerald-border)',
                              color: 'var(--tool-emerald-fg)',
                            }}
                          >
                            CCCD
                          </span>
                        )}

                        {doc.pageCount > 1 && (
                          <span className="absolute bottom-2.5 right-2.5 z-20 rounded-md bg-slate-950/80 px-2 py-0.5 text-xs font-semibold text-white tabular-nums backdrop-blur-sm">
                            {doc.pageCount} trang
                          </span>
                        )}
                      </div>

                      <div className="px-3.5 pt-3 pb-3.5 pr-10 space-y-1">
                        <h2
                          className="line-clamp-2 text-sm font-semibold leading-snug"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {doc.title}
                        </h2>
                        <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatRelativeVi(doc.updatedAt)}
                        </p>
                        {docTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {docTags.slice(0, 2).map((t) => (
                              <span
                                key={t}
                                className="rounded-md px-1.5 py-0.5 text-xs font-medium"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-text)',
                                }}
                              >
                                {t}
                              </span>
                            ))}
                            {docTags.length > 2 && (
                              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                +{docTags.length - 2}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={`Tùy chọn cho ${doc.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuDocId(menuOpen ? null : doc.id);
                      }}
                      className="pressable hover-surface absolute bottom-2 right-1.5 flex h-9 w-9 items-center justify-center rounded-lg"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <MoreVertical size={17} />
                    </button>

                    {menuOpen && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setMenuDocId(null)} />
                        <div
                          className="absolute bottom-12 right-2 z-30 w-48 rounded-xl border p-1.5 animate-modal-in"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            borderColor: 'var(--border-strong)',
                            boxShadow: 'var(--shadow-md)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => openTagModal(doc)}
                            className="hover-surface flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Tag size={15} />
                            Gắn thẻ phân loại
                          </button>
                          <button
                            type="button"
                            onClick={() => openRename(doc)}
                            className="hover-surface flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Edit3 size={15} />
                            Đổi tên
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuDocId(null);
                              onQuickExport(doc);
                            }}
                            className="hover-surface flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <Share2 size={15} />
                            Xuất / Chia sẻ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuDocId(null);
                              setConfirmDeleteDoc(doc);
                            }}
                            className="hover-danger-bg flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium"
                            style={{ color: 'var(--danger-text)' }}
                          >
                            <Trash2 size={15} />
                            Xóa tài liệu
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Tag Picker Modal */}
      {taggingDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop-in"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setTaggingDoc(null);
          }}
        >
          <form
            onSubmit={submitTags}
            className="w-full max-w-sm rounded-2xl border p-5 animate-modal-in space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div>
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Gắn thẻ phân loại
              </h2>
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {taggingDoc.title}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([...allAvailableTags, ...tagDraft])).map((tag) => {
                const active = tagDraft.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleDraftTag(tag)}
                    className="pressable rounded-full border px-3 py-1.5 text-xs font-semibold"
                    style={{
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {active ? '✓ ' : ''}
                    {tag}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={customTagInput}
                onChange={(e) => setCustomTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomTag();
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
                onClick={addCustomTag}
                aria-label="Thêm thẻ"
                className="pressable hover-surface flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Plus size={18} />
              </button>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTaggingDoc(null)}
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

      {/* Rename Modal */}
      {renamingDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop-in"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setRenamingDoc(null);
          }}
        >
          <form
            onSubmit={submitRename}
            className="w-full max-w-sm rounded-2xl border p-5 animate-modal-in"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <h2 className="text-base font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
              Đổi tên tài liệu
            </h2>
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5 outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingDoc(null)}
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
                Lưu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop-in"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDeleteDoc(null);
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
              Xóa tài liệu?
            </h2>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
              &ldquo;{confirmDeleteDoc.title}&rdquo; và toàn bộ {confirmDeleteDoc.pageCount} trang sẽ bị xóa khỏi thiết bị này.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                className="pressable hover-surface rounded-xl border px-4 py-2 text-sm font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteDoc.id;
                  setConfirmDeleteDoc(null);
                  await onDeleteDocument(id);
                }}
                className="pressable rounded-xl px-4 py-2 text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--danger)' }}
              >
                Xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
