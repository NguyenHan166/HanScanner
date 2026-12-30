import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FilePlus2,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  Scan,
  Smartphone,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { detectQuadFromVideo, normalizeCaptureBlob } from '../engine/processor';
import type { DocumentMode, Quad } from '../engine/types';
import { BlobImage } from '../components/BlobImage';

interface ScannerViewProps {
  initialMode: DocumentMode;
  singleShot?: boolean;
  autoDetectEnabled: boolean;
  titleOverride?: string;
  onCancel: () => void;
  onComplete: (blobs: Blob[], mode: DocumentMode) => void;
  onUseSample?: () => void;
}

export function ScannerView({
  initialMode,
  singleShot = false,
  autoDetectEnabled,
  titleOverride,
  onCancel,
  onComplete,
  onUseSample,
}: ScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCamInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<DocumentMode>(initialMode);
  const [autoDetect, setAutoDetect] = useState(autoDetectEnabled && initialMode === 'document');
  const [cameraState, setCameraState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [detectedQuad, setDetectedQuad] = useState<Quad | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [captured, setCaptured] = useState<Blob[]>([]);
  const [busyCapture, setBusyCapture] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      trackRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError('Trình duyệt này chưa hỗ trợ camera trực tiếp hoặc chưa dùng kết nối HTTPS.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoTrack = stream.getVideoTracks()[0] ?? null;
        trackRef.current = videoTrack;

        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setCameraState('ready');
      } catch (err) {
        if (!active) return;
        setCameraState('error');
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Bạn chưa cấp quyền truy cập Camera. Bạn vẫn có thể chọn ảnh từ máy hoặc dùng Camera gốc.'
            : 'Không tìm thấy camera sau trên thiết bị này. Hãy chọn ảnh từ thư viện hoặc dùng Camera gốc.';
        setCameraError(msg);
      }
    }

    start();
    return () => {
      active = false;
      stopCamera();
    };
  }, [stopCamera]);

  // Live quad detection loop (throttled ~280ms to keep phones cool)
  useEffect(() => {
    if (cameraState !== 'ready' || !autoDetect || mode === 'id_card') {
      setDetectedQuad(null);
      return;
    }

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const result = detectQuadFromVideo(video);
      if (result.confidence >= 0.38) {
        setDetectedQuad(result.quad);
      } else {
        setDetectedQuad(null);
      }
    }, 280);

    return () => window.clearInterval(timer);
  }, [cameraState, autoDetect, mode]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      toast.error('Thiết bị không hỗ trợ bật đèn flash khi quét');
    }
  };

  const handleShutter = async () => {
    const video = videoRef.current;
    if (!video || cameraState !== 'ready' || busyCapture) return;
    setBusyCapture(true);
    setFlashKey((k) => k + 1);

    try {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);

      const rawBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Không chụp được khung hình'))),
          'image/jpeg',
          0.92
        );
      });
      canvas.width = 0;
      canvas.height = 0;

      const normalized = await normalizeCaptureBlob(rawBlob, 2200, 0.91);
      if (singleShot) {
        stopCamera();
        onComplete([normalized], mode);
        return;
      }
      setCaptured((prev) => [...prev, normalized]);
      toast.success(`Đã chụp trang ${captured.length + 1}`, { duration: 1100 });
    } catch {
      toast.error('Chụp ảnh thất bại, vui lòng thử lại');
    } finally {
      setBusyCapture(false);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    try {
      const normalized = await Promise.all(
        files.map((f) => normalizeCaptureBlob(f, 2200, 0.91))
      );
      stopCamera();
      onComplete(singleShot ? [normalized[0]] : [...captured, ...normalized], mode);
    } catch {
      toast.error('Không thể đọc một số ảnh đã chọn');
    }
  };

  const handleFinishBatch = () => {
    if (captured.length === 0) return;
    stopCamera();
    onComplete(captured, mode);
  };

  const quadPointsStr = detectedQuad
    ? detectedQuad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')
    : '';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#05070B] text-white">
      {/* Top control bar */}
      <header className="scanner-safe-top z-20 flex items-center justify-between gap-2 px-4 pb-3 bg-gradient-to-b from-black/75 to-transparent">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCancel();
          }}
          aria-label="Đóng camera"
          className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-sm"
        >
          <X size={22} />
        </button>

        {titleOverride ? (
          <span className="text-sm font-semibold">{titleOverride}</span>
        ) : (
          <div className="flex rounded-full bg-white/12 p-1 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => setMode('document')}
              className="pressable rounded-full px-3.5 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: mode === 'document' ? '#2563EB' : 'transparent',
                color: '#FFFFFF',
              }}
            >
              Tài liệu
            </button>
            <button
              type="button"
              onClick={() => setMode('id_card')}
              className="pressable rounded-full px-3.5 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: mode === 'id_card' ? '#2563EB' : 'transparent',
                color: '#FFFFFF',
              }}
            >
              CCCD
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {mode === 'document' && cameraState === 'ready' && (
            <button
              type="button"
              onClick={() => setAutoDetect((v) => !v)}
              aria-label="Bật tắt tự nhận diện góc"
              className="pressable flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm"
              style={{
                backgroundColor: autoDetect ? 'rgba(37, 99, 235, 0.85)' : 'rgba(255, 255, 255, 0.12)',
              }}
            >
              <Scan size={19} />
            </button>
          )}
          {torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              aria-label={torchOn ? 'Tắt đèn flash' : 'Bật đèn flash'}
              className="pressable flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm"
              style={{
                backgroundColor: torchOn ? '#F59E0B' : 'rgba(255, 255, 255, 0.12)',
                color: torchOn ? '#0F172A' : '#FFFFFF',
              }}
            >
              {torchOn ? <Flashlight size={19} /> : <FlashlightOff size={19} />}
            </button>
          )}
        </div>
      </header>

      {/* Camera Viewport / Fallback */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${cameraState === 'ready' ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Shutter white flash */}
        {flashKey > 0 && (
          <div
            key={flashKey}
            className="animate-shutter-flash pointer-events-none absolute inset-0 bg-white"
          />
        )}

        {/* Live quad overlay (document mode) */}
        {cameraState === 'ready' && mode === 'document' && detectedQuad && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <polygon
              points={quadPointsStr}
              fill="rgba(59, 130, 246, 0.18)"
              stroke="#60A5FA"
              strokeWidth="0.6"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {/* ID card alignment frame */}
        {cameraState === 'ready' && mode === 'id_card' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6">
            <div className="aspect-[85.6/53.98] w-full max-w-md rounded-2xl border-2 border-blue-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)]" />
            <p className="mt-4 rounded-full bg-black/65 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
              {titleOverride || 'Đưa thẻ CCCD vừa khít khung'}
            </p>
          </div>
        )}

        {/* Fallback when camera unavailable */}
        {cameraState === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-[#0A0E17]">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1A2235] text-blue-400">
              <Camera size={30} />
            </div>
            <h2 className="text-lg font-semibold text-white">Không mở được camera trực tiếp</h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#9FB0CA]">
              {cameraError}
            </p>
            <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
              <button
                type="button"
                onClick={() => libraryInputRef.current?.click()}
                className="pressable flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white"
              >
                <ImagePlus size={18} />
                Chọn ảnh từ thiết bị
              </button>
              <button
                type="button"
                onClick={() => nativeCamInputRef.current?.click()}
                className="pressable flex items-center justify-center gap-2 rounded-xl border border-[#2E3C57] bg-[#121826] py-3 text-sm font-semibold text-white"
              >
                <Smartphone size={18} />
                Mở camera gốc của máy
              </button>
              {onUseSample && (
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onUseSample();
                  }}
                  className="pressable flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium text-[#7EB1FF]"
                >
                  <FilePlus2 size={17} />
                  Thử bằng tài liệu mẫu
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Thumb-zone Bar */}
      <footer className="scanner-safe-bottom z-20 bg-gradient-to-t from-black/90 via-black/75 to-transparent px-4 pt-4">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3">
          {/* Library + Native Cam */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => libraryInputRef.current?.click()}
              aria-label="Chọn từ thư viện ảnh"
              className="pressable flex h-12 w-12 flex-col items-center justify-center rounded-xl bg-white/12 text-white backdrop-blur-sm"
            >
              <ImagePlus size={20} />
            </button>
            <button
              type="button"
              onClick={() => nativeCamInputRef.current?.click()}
              aria-label="Mở camera gốc độ nét cao"
              title="Camera gốc độ nét cao"
              className="pressable flex h-12 w-12 flex-col items-center justify-center rounded-xl bg-white/12 text-white backdrop-blur-sm"
            >
              <Smartphone size={20} />
            </button>
          </div>

          {/* Primary Shutter Button */}
          <button
            type="button"
            onClick={handleShutter}
            disabled={cameraState !== 'ready' || busyCapture}
            aria-label="Chụp ảnh"
            className="pressable flex h-[74px] w-[74px] items-center justify-center rounded-full border-[4px] border-white p-1 disabled:opacity-40"
          >
            <span className="h-full w-full rounded-full bg-white" />
          </button>

          {/* Batch Queue / Done */}
          <div className="flex w-[104px] justify-end">
            {captured.length > 0 ? (
              <button
                type="button"
                onClick={handleFinishBatch}
                className="pressable flex items-center gap-2 rounded-2xl bg-[#2563EB] pl-1.5 pr-3 py-1.5 text-sm font-semibold text-white"
              >
                <span className="relative h-9 w-9 overflow-hidden rounded-lg bg-slate-900">
                  <BlobImage
                    blob={captured[captured.length - 1]}
                    alt="Ảnh vừa chụp"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold text-[#0F172A] tabular-nums">
                    {captured.length}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <Check size={16} />
                  Xong
                </span>
              </button>
            ) : (
              <div className="h-12 w-12" />
            )}
          </div>
        </div>
      </footer>

      {/* Hidden inputs */}
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        multiple={!singleShot}
        className="hidden"
        onChange={handleFilesSelected}
      />
      <input
        ref={nativeCamInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFilesSelected}
      />
    </div>
  );
}
