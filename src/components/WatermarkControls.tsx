import { Shield } from 'lucide-react';
import { getWatermarkPresets } from '../engine/renderAnnotations';
import type { WatermarkConfig } from '../engine/types';

interface WatermarkControlsProps {
  value: WatermarkConfig;
  onChange: (next: WatermarkConfig) => void;
  title?: string;
}

const WM_COLORS: { label: string; value: WatermarkConfig['color'] }[] = [
  { label: 'Xám', value: '#64748B' },
  { label: 'Đỏ', value: '#DC2626' },
  { label: 'Xanh', value: '#1D4ED8' },
];

export function WatermarkControls({
  value,
  onChange,
  title = 'Hình mờ bảo vệ (Watermark)',
}: WatermarkControlsProps) {
  const presets = getWatermarkPresets();

  const patch = (partial: Partial<WatermarkConfig>) => {
    onChange({ ...value, ...partial });
  };

  return (
    <div
      className="rounded-xl border p-3.5 space-y-3"
      style={{
        backgroundColor: value.enabled ? 'var(--bg-subtle)' : 'var(--bg-elevated)',
        borderColor: value.enabled ? 'var(--accent-border)' : 'var(--border)',
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Shield
            size={16}
            style={{ color: value.enabled ? 'var(--accent-text)' : 'var(--text-secondary)' }}
          />
          <span className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={value.enabled}
          aria-label="Bật tắt hình mờ bảo vệ"
          onClick={() => patch({ enabled: !value.enabled })}
          className="pressable relative h-6 w-11 shrink-0 rounded-full transition-colors"
          style={{
            backgroundColor: value.enabled ? 'var(--accent)' : 'var(--border-strong)',
          }}
        >
          <span
            className="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform"
            style={{ transform: value.enabled ? 'translateX(20px)' : 'translateX(0)' }}
          />
        </button>
      </div>

      {value.enabled && (
        <div className="space-y-3 pt-1">
          <input
            type="text"
            value={value.text}
            onChange={(e) => patch({ text: e.target.value })}
            placeholder="Nhập dòng chữ đóng dấu mờ..."
            aria-label="Nội dung hình mờ"
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />

          {/* Quick presets */}
          <div className="scroll-x-contain flex items-center gap-1.5">
            {presets.map((preset) => {
              const active = value.text.trim() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => patch({ text: preset })}
                  className="pressable shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium"
                  style={{
                    borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          {/* Layout & Colors */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border p-0.5" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)' }}>
              {(
                [
                  { id: 'tiled', label: 'Lặp chéo' },
                  { id: 'diagonal', label: 'Giữa trang' },
                ] as const
              ).map((opt) => {
                const active = value.layout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patch({ layout: opt.id })}
                    className="pressable rounded-md px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {WM_COLORS.map((c) => {
                const active = value.color === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => patch({ color: c.value })}
                    aria-label={`Màu chữ mờ ${c.label}`}
                    className="pressable flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"
                    style={{
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      color: 'var(--text-primary)',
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
          </div>

          {/* Size & Opacity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium shrink-0" style={{ color: 'var(--text-secondary)' }}>
                Cỡ:
              </span>
              {(
                [
                  { id: 'sm', label: 'Nhỏ' },
                  { id: 'md', label: 'Vừa' },
                  { id: 'lg', label: 'Lớn' },
                ] as const
              ).map((sz) => {
                const active = value.fontSize === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => patch({ fontSize: sz.id })}
                    className="pressable flex-1 rounded-lg border py-1 text-xs font-medium"
                    style={{
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {sz.label}
                  </button>
                );
              })}
            </div>

            <label className="flex items-center gap-2">
              <span className="text-xs font-medium shrink-0 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                Độ mờ {Math.round(value.opacity * 100)}%
              </span>
              <input
                type="range"
                min={0.1}
                max={0.45}
                step={0.02}
                value={value.opacity}
                onChange={(e) => patch({ opacity: parseFloat(e.target.value) })}
                className="flex-1 accent-[#2563EB]"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
