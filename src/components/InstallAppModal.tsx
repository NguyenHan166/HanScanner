import { Download, Monitor, Share, Smartphone, X, PlusSquare } from 'lucide-react';
import { AppLogo } from './AppLogo';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallAppModalProps {
  isOpen: boolean;
  installPrompt: BeforeInstallPromptEvent | null;
  onClose: () => void;
  onInstallApp: () => Promise<void>;
}

function detectPlatform(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

export function InstallAppModal({
  isOpen,
  installPrompt,
  onClose,
  onInstallApp,
}: InstallAppModalProps) {
  if (!isOpen) return null;
  const platform = detectPlatform();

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
        aria-labelledby="install-app-title"
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border p-5 pb-safe-5 animate-sheet-in sm:animate-modal-in"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <AppLogo size={42} className="shrink-0" />
            <div>
              <h2
                id="install-app-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Cài đặt HanScanner
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Dùng như ứng dụng gốc, mở nhanh &amp; chạy offline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="pressable hover-surface flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        {installPrompt ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Trình duyệt hỗ trợ cài đặt trực tiếp. Sau khi cài, HanScanner có biểu tượng riêng trên màn hình chính và hoạt động cả khi mất mạng.
            </p>
            <button
              type="button"
              onClick={async () => {
                await onInstallApp();
                onClose();
              }}
              className="pressable hover-accent flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Download size={18} />
              Cài đặt ứng dụng ngay
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className="rounded-xl border p-3.5 space-y-2"
              style={{
                backgroundColor: platform === 'ios' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: platform === 'ios' ? 'var(--accent-border)' : 'var(--border)',
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <Smartphone size={16} style={{ color: 'var(--accent-text)' }} />
                iPhone / iPad (Safari)
              </div>
              <ol className="space-y-1.5 text-xs leading-relaxed pl-5 list-decimal" style={{ color: 'var(--text-secondary)' }}>
                <li>
                  Chạm nút <Share size={13} className="inline -mt-0.5 mx-0.5" /> <strong>Chia sẻ</strong> ở thanh dưới Safari.
                </li>
                <li>
                  Cuộn xuống chọn <PlusSquare size={13} className="inline -mt-0.5 mx-0.5" /> <strong>Thêm vào Màn hình chính</strong>.
                </li>
                <li>Bấm <strong>Thêm</strong> ở góc phải để hoàn tất.</li>
              </ol>
            </div>

            <div
              className="rounded-xl border p-3.5 space-y-1.5"
              style={{
                backgroundColor: platform === 'android' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: platform === 'android' ? 'var(--accent-border)' : 'var(--border)',
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <Smartphone size={16} style={{ color: 'var(--tool-emerald-fg)' }} />
                Android (Chrome / Edge)
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Mở menu <strong>⋮</strong> ở góc phải trên → chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong>.
              </p>
            </div>

            <div
              className="rounded-xl border p-3.5 space-y-1.5"
              style={{
                backgroundColor: platform === 'desktop' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: platform === 'desktop' ? 'var(--accent-border)' : 'var(--border)',
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <Monitor size={16} style={{ color: 'var(--tool-sky-fg)' }} />
                Máy tính (Chrome / Edge)
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Bấm biểu tượng cài đặt ứng dụng ở góc phải thanh địa chỉ URL (khi mở qua HTTPS hoặc localhost).
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="pressable hover-surface w-full rounded-xl border py-2.5 text-sm font-semibold"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            >
              Đã hiểu
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
