import { useEffect, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  Moon,
  PenTool,
  Smartphone,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { exportBackupZipBlob, importBackupZip } from '../db/backup';
import { getStorageStats, type StorageStats } from '../db/repository';
import type { AppSettings } from '../db/schema';
import type { FilterType } from '../engine/types';
import { triggerDownload } from '../export/exporter';
import { FILTER_LABELS, formatBytes } from '../utils/format';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SettingsSheetProps {
  isOpen: boolean;
  settings: AppSettings;
  installPrompt: BeforeInstallPromptEvent | null;
  isStandalone: boolean;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onOpenSignatures: () => void;
  onDataRestored: () => Promise<void>;
  onInstallApp: () => Promise<void>;
}

export function SettingsSheet({
  isOpen,
  settings,
  installPrompt,
  isStandalone,
  onClose,
  onUpdateSettings,
  onOpenSignatures,
  onDataRestored,
  onInstallApp,
}: SettingsSheetProps) {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    getStorageStats().then(setStats).catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const handleBackup = async () => {
    if (backingUp) return;
    setBackingUp(true);
    try {
      const { blob, filename } = await exportBackupZipBlob();
      triggerDownload(blob, filename);
      toast.success(`Đã xuất bản sao lưu ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sao lưu thất bại');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || restoring) return;
    setRestoring(true);
    try {
      const summary = await importBackupZip(file);
      await onDataRestored();
      const updated = await getStorageStats();
      setStats(updated);
      toast.success(
        `Đã khôi phục ${summary.docsImported} tài liệu, ${summary.pagesImported} trang và ${summary.signaturesImported} chữ ký`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc file sao lưu');
    } finally {
      setRestoring(false);
    }
  };

  const usagePercent =
    stats && stats.quotaBytes > 0
      ? Math.min(100, Math.max(2, (stats.usedBytes / stats.quotaBytes) * 100))
      : 0;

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
        aria-labelledby="settings-title"
        className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border animate-sheet-in sm:animate-modal-in"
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
          <h2 id="settings-title" className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Cài đặt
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

        <div className="scroll-contain flex-1 p-5 pb-safe-5 space-y-5">
          {/* Theme */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Giao diện
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'dark', label: 'Tối', Icon: Moon },
                  { id: 'light', label: 'Sáng', Icon: Sun },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = settings.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: id })}
                    className="pressable flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                    }}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Default Filter */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Bộ lọc mặc định khi quét
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(['magic', 'bw', 'original', 'gray'] as FilterType[]).map((f) => {
                const active = settings.defaultFilter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onUpdateSettings({ defaultFilter: f })}
                    className="pressable rounded-xl border py-2.5 px-3 text-sm font-medium"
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
          </section>

          {/* Auto edge detection */}
          <section className="flex items-center justify-between gap-4 py-1">
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Tự nhận diện 4 góc giấy
              </p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Hiển thị khung bắt góc trực tiếp khi mở camera
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoDetect}
              onClick={() => onUpdateSettings({ autoDetect: !settings.autoDetect })}
              className="pressable relative h-7 w-12 shrink-0 rounded-full transition-colors"
              style={{
                backgroundColor: settings.autoDetect ? 'var(--accent)' : 'var(--border-strong)',
              }}
            >
              <span
                className="absolute top-1 left-1 h-5 w-5 rounded-full bg-white transition-transform"
                style={{
                  transform: settings.autoDetect ? 'translateX(20px)' : 'translateX(0)',
                }}
              />
            </button>
          </section>

          {/* Signatures shortcut */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSignatures();
            }}
            className="pressable hover-border flex w-full items-center justify-between rounded-xl border p-3.5 text-left"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-3">
              <PenTool size={18} style={{ color: 'var(--accent-text)' }} />
              <div>
                <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Quản lý chữ ký mẫu
                </p>
                <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {stats ? `${stats.signatureCount} chữ ký đã lưu` : 'Lưu cục bộ trên máy'}
                </p>
              </div>
            </div>
          </button>

          {/* Storage & Backup */}
          <section className="space-y-3 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <HardDrive size={16} style={{ color: 'var(--text-secondary)' }} />
                Lưu trữ offline trên máy
              </div>
              <span className="text-xs tabular-nums font-medium" style={{ color: 'var(--text-secondary)' }}>
                {stats ? formatBytes(stats.usedBytes) : '—'}
              </span>
            </div>

            {stats && stats.quotaBytes > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${usagePercent}%`, backgroundColor: 'var(--accent)' }}
                />
              </div>
            )}

            <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {stats
                ? `${stats.docCount} tài liệu • ${stats.pageCount} trang. Dữ liệu chỉ nằm trên thiết bị này.`
                : 'Đang kiểm tra dung lượng...'}
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleBackup}
                disabled={backingUp}
                className="pressable hover-surface flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium disabled:opacity-50"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Download size={16} />
                {backingUp ? 'Đang nén...' : 'Sao lưu (.zip)'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={restoring}
                className="pressable hover-surface flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium disabled:opacity-50"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Upload size={16} />
                {restoring ? 'Đang nạp...' : 'Khôi phục'}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={handleRestoreChange}
            />
          </section>

          {/* Install PWA */}
          {!isStandalone && (
            <section
              className="rounded-xl border p-3.5 space-y-2"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <Smartphone size={16} style={{ color: 'var(--accent-text)' }} />
                Cài ra màn hình chính
              </div>
              {installPrompt ? (
                <button
                  type="button"
                  onClick={onInstallApp}
                  className="pressable hover-accent w-full rounded-xl py-2.5 text-sm font-semibold"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  Cài đặt HanScanner
                </button>
              ) : (
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Trên iPhone (Safari): bấm <strong>Chia sẻ</strong> rồi chọn <strong>Thêm vào Màn hình chính</strong>. Trên Android (Chrome): mở menu góc phải → <strong>Cài đặt ứng dụng</strong>.
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
