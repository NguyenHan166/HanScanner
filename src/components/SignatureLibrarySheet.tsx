import { Plus, Trash2, X, PenTool } from 'lucide-react';
import type { SignatureRecord } from '../db/schema';

interface SignatureLibrarySheetProps {
  isOpen: boolean;
  signatures: SignatureRecord[];
  onClose: () => void;
  onAddNew: () => void;
  onDelete: (id: string) => void;
}

export function SignatureLibrarySheet({
  isOpen,
  signatures,
  onClose,
  onAddNew,
  onDelete,
}: SignatureLibrarySheetProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center animate-backdrop-in"
      style={{ backgroundColor: 'var(--bg-scrim)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sig-lib-title"
        className="w-full max-w-md max-h-[82dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border animate-sheet-in sm:animate-modal-in"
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
          <h2 id="sig-lib-title" className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Chữ ký đã lưu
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

        <div className="scroll-contain flex-1 p-5 space-y-3">
          {signatures.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div
                className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                <PenTool size={22} />
              </div>
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Chưa có chữ ký nào
              </p>
              <p className="mt-1 max-w-xs text-xs" style={{ color: 'var(--text-secondary)' }}>
                Lưu sẵn chữ ký tay trên máy để dán nhanh lên hóa đơn, biểu mẫu và PDF.
              </p>
            </div>
          ) : (
            signatures.map((sig) => (
              <div
                key={sig.id}
                className="flex items-center gap-3 rounded-xl border p-3"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
              >
                <div className="flex h-14 w-28 shrink-0 items-center justify-center rounded-lg bg-white p-1.5 border border-slate-200">
                  <img
                    src={sig.dataUrl}
                    alt={sig.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    {sig.name}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Lưu cục bộ trên thiết bị
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(sig.id)}
                  aria-label={`Xóa chữ ký ${sig.name}`}
                  className="pressable hover-danger-bg flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ color: 'var(--danger-text)' }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))
          )}
        </div>

        <div
          className="border-t p-4 pb-safe-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={onAddNew}
            className="pressable hover-accent flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus size={18} />
            Tạo chữ ký mới
          </button>
        </div>
      </div>
    </div>
  );
}
