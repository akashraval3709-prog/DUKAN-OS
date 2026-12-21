import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CameraOff, ImageUp, RefreshCw, SwitchCamera, Zap, ZoomIn } from 'lucide-react';

const NATIVE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'qr_code',
];

const ZXING_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.QR_CODE,
];

async function getUsableNativeFormats() {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      if (!Array.isArray(supported) || supported.length === 0) return null;
      const has1D = supported.includes('ean_13') && supported.includes('code_128');
      if (!has1D) return null;
      return NATIVE_FORMATS.filter((f) => supported.includes(f));
    }
    return null;
  } catch {
    return null;
  }
}

export default function BarcodeCameraScanner({
  active = false,
  cooldownMs = 1500,
  singleShot = false,
  compact = false,
  onScan,
  onStatusChange,
  onActiveChange,
}) {
  const reactId = useId();
  const safeId = reactId.replace(/[^a-zA-Z0-9_-]/g, '');
  const zxingContainerId = `dukan-zx-${safeId}`;
  const fileContainerId = `dukan-file-${safeId}`;

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const trackRef = useRef(null);
  const detectTimerRef = useRef(null);
  const zxingRef = useRef(null);
  const fileInputRef = useRef(null);
  const busyDetectRef = useRef(false);

  const lastReadRef = useRef({ code: '', ts: 0 });
  const onScanRef = useRef(onScan);
  const onStatusRef = useRef(onStatusChange);
  const onActiveRef = useRef(onActiveChange);
  const cooldownRef = useRef(cooldownMs);
  const singleShotRef = useRef(singleShot);
  const startingRef = useRef(false);
  const runningRef = useRef(false);
  const mountedRef = useRef(true);

  const [engineMode, setEngineMode] = useState(null); // 'native' | 'zxing' | null
  const [cameras, setCameras] = useState([]);
  const [cameraIdx, setCameraIdx] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [camError, setCamError] = useState('');
  const [photoFeedback, setPhotoFeedback] = useState('');
  const [flashFlash, setFlashFlash] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState(null); // { min, max, step }
  const [zoomLevel, setZoomLevel] = useState(1);

  useEffect(() => {
    onScanRef.current = onScan;
    onStatusRef.current = onStatusChange;
    onActiveRef.current = onActiveChange;
    cooldownRef.current = cooldownMs;
    singleShotRef.current = singleShot;
  }, [onScan, onStatusChange, onActiveChange, cooldownMs, singleShot]);

  const stopScanner = useCallback(async (notifyParent = false) => {
    if (detectTimerRef.current) {
      clearInterval(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    busyDetectRef.current = false;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    trackRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    const zx = zxingRef.current;
    zxingRef.current = null;
    if (zx) {
      try {
        if (zx.isScanning) await zx.stop();
        zx.clear();
      } catch {
        // ignore teardown errors
      }
    }

    runningRef.current = false;
    if (mountedRef.current) {
      setEngineMode(null);
      setTorchOn(false);
      setTorchSupported(false);
      setZoomRange(null);
      setZoomLevel(1);
      setIsRunning(false);
    }
    if (notifyParent) {
      onActiveRef.current?.(false);
    }
  }, []);

  const emitBarcode = useCallback(
    (decodedText, forceImmediate = false) => {
      const clean = String(decodedText || '').trim();
      if (!clean) return;
      const now = Date.now();
      if (
        !forceImmediate &&
        lastReadRef.current.code === clean &&
        now - lastReadRef.current.ts < cooldownRef.current
      ) {
        return;
      }
      lastReadRef.current = { code: clean, ts: now };
      setFlashFlash(true);
      setTimeout(() => setFlashFlash(false), 260);
      setPhotoFeedback('');
      onScanRef.current?.(clean);
      if (singleShotRef.current) {
        stopScanner(true);
      }
    },
    [stopScanner]
  );

  const inspectTrackCapabilities = useCallback((track) => {
    if (!track) return;
    trackRef.current = track;
    try {
      const caps = track.getCapabilities?.() || {};
      setTorchSupported(Boolean(caps.torch));
      if (caps.zoom && caps.zoom.max > caps.zoom.min) {
        setZoomRange({
          min: caps.zoom.min,
          max: Math.min(3, caps.zoom.max),
          step: caps.zoom.step || 0.1,
        });
        const initialZoom = Math.min(Math.max(1, caps.zoom.min), caps.zoom.max);
        setZoomLevel(initialZoom);
      } else {
        setZoomRange(null);
      }
      // Best-effort continuous autofocus for crisp 1D EAN-13 bars on mobile
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      }
    } catch {
      setTorchSupported(false);
      setZoomRange(null);
    }
  }, []);

  const refreshCameraList = useCallback(async (preferredId = null) => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const vids = devices.filter((d) => d.kind === 'videoinput');
      if (vids.length > 0) {
        setCameras(vids);
        if (preferredId) {
          const idx = vids.findIndex((c) => c.deviceId === preferredId);
          if (idx >= 0) setCameraIdx(idx);
        } else {
          const backIdx = vids.findIndex((c) => /back|rear|environment/i.test(c.label || ''));
          if (backIdx >= 0) setCameraIdx(backIdx);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const startScanner = useCallback(
    async (preferredDeviceId = null) => {
      if (startingRef.current) return;
      startingRef.current = true;
      setStarting(true);
      setCamError('');
      setPhotoFeedback('');

      try {
        await stopScanner(false);
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'Live camera unavailable (requires HTTPS or supported browser). Use "Scan Photo" button below.'
          );
        }

        const nativeFormats = await getUsableNativeFormats();
        const videoConstraints = preferredDeviceId
          ? {
              deviceId: { exact: preferredDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        if (nativeFormats && nativeFormats.length > 0 && videoRef.current) {
          // ENGINE 1: Fast Native BarcodeDetector on full HD video stream (best for Android Chrome)
          const stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
          if (!mountedRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;

          const videoEl = videoRef.current;
          videoEl.srcObject = stream;
          videoEl.setAttribute('playsinline', 'true');
          await videoEl.play();

          const track = stream.getVideoTracks()[0];
          inspectTrackCapabilities(track);

          const detector = new window.BarcodeDetector({ formats: nativeFormats });
          setEngineMode('native');
          runningRef.current = true;
          setIsRunning(true);
          onActiveRef.current?.(true);
          onStatusRef.current?.('LIVE (HD Native) — hold barcode horizontally inside view');

          detectTimerRef.current = setInterval(async () => {
            if (!videoRef.current || !streamRef.current || busyDetectRef.current) return;
            if (videoRef.current.readyState < 2) return;
            busyDetectRef.current = true;
            try {
              const results = await detector.detect(videoRef.current);
              if (Array.isArray(results) && results.length > 0) {
                const raw = results.find((r) => r?.rawValue)?.rawValue;
                if (raw) emitBarcode(raw);
              }
            } catch {
              // skip transient frame errors
            } finally {
              busyDetectRef.current = false;
            }
          }, 150);

          refreshCameraList(preferredDeviceId);
        } else {
          // ENGINE 2: Pure ZXing via Html5Qrcode (iOS Safari, Firefox, WebViews)
          // Full-frame scan with useBarCodeDetectorIfSupported=false avoids mobile EAN-13 crop bugs
          const inst = new Html5Qrcode(zxingContainerId, {
            formatsToSupport: ZXING_FORMATS,
            experimentalFeatures: { useBarCodeDetectorIfSupported: false },
            verbose: false,
          });
          zxingRef.current = inst;

          const camConfig = preferredDeviceId
            ? { deviceId: { exact: preferredDeviceId } }
            : { facingMode: 'environment' };

          try {
            await inst.start(
              camConfig,
              { fps: 10, disableFlip: false },
              (decodedText) => emitBarcode(decodedText),
              () => {}
            );
          } catch (firstErr) {
            if (!preferredDeviceId) {
              const avail = await Html5Qrcode.getCameras().catch(() => []);
              if (avail && avail.length > 0) {
                await inst.start(
                  avail[avail.length - 1].id,
                  { fps: 10, disableFlip: false },
                  (decodedText) => emitBarcode(decodedText),
                  () => {}
                );
              } else {
                throw firstErr;
              }
            } else {
              throw firstErr;
            }
          }

          if (!mountedRef.current) {
            await stopScanner(false);
            return;
          }

          // Grab active track for torch/zoom/autofocus
          try {
            const zVideo = document.querySelector(`#${zxingContainerId} video`);
            const zTrack = zVideo?.srcObject?.getVideoTracks?.()[0];
            if (zTrack) inspectTrackCapabilities(zTrack);
          } catch {
            // ignore
          }

          setEngineMode('zxing');
          runningRef.current = true;
          setIsRunning(true);
          onActiveRef.current?.(true);
          onStatusRef.current?.('LIVE (ZXing) — hold barcode horizontally inside view');
          refreshCameraList(preferredDeviceId);
        }
      } catch (err) {
        const msg = err?.message || 'Camera permission denied or device camera unavailable.';
        if (mountedRef.current) {
          setCamError(
            /permission|notallowed/i.test(msg)
              ? 'Camera permission denied. Allow camera access or tap "Scan Photo" below.'
              : msg
          );
        }
        onStatusRef.current?.('Camera stopped');
        await stopScanner(false);
      } finally {
        startingRef.current = false;
        if (mountedRef.current) {
          setStarting(false);
        }
      }
    },
    [emitBarcode, inspectTrackCapabilities, refreshCameraList, stopScanner, zxingContainerId]
  );

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) return;
    const nextIdx = (cameraIdx + 1) % cameras.length;
    setCameraIdx(nextIdx);
    await startScanner(cameras[nextIdx].deviceId);
  };

  const handleToggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleCycleZoom = async () => {
    const track = trackRef.current;
    if (!track || !zoomRange) return;
    const steps = [1, 1.5, 2].filter((z) => z >= zoomRange.min && z <= zoomRange.max);
    const pool = steps.length > 0 ? steps : [zoomRange.min, zoomRange.max];
    const currentIdx = pool.findIndex((z) => Math.abs(z - zoomLevel) < 0.2);
    const nextZoom = pool[(currentIdx + 1) % pool.length];
    try {
      await track.applyConstraints({ advanced: [{ zoom: nextZoom }] });
      setZoomLevel(nextZoom);
    } catch {
      // ignore unsupported zoom constraint
    }
  };

  // Native Phone Camera Photo Capture fallback (crisp hardware autofocus on ANY phone!)
  const handlePhotoFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoBusy(true);
    setPhotoFeedback('');
    setCamError('');
    try {
      // Try native BarcodeDetector on high-res bitmap first
      const nativeFormats = await getUsableNativeFormats();
      if (nativeFormats && nativeFormats.length > 0 && typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(file);
          const detector = new window.BarcodeDetector({ formats: nativeFormats });
          const results = await detector.detect(bitmap);
          bitmap.close?.();
          const raw = Array.isArray(results) ? results.find((r) => r?.rawValue)?.rawValue : null;
          if (raw) {
            emitBarcode(raw, true);
            setPhotoFeedback(`Decoded from photo: ${raw}`);
            return;
          }
        } catch {
          // fallback to ZXing scanFile below
        }
      }

      // Fallback: ZXing decode from image file
      const fileScanner = new Html5Qrcode(fileContainerId, {
        formatsToSupport: ZXING_FORMATS,
        experimentalFeatures: { useBarCodeDetectorIfSupported: false },
        verbose: false,
      });
      try {
        const decoded = await fileScanner.scanFile(file, false);
        if (decoded) {
          emitBarcode(decoded, true);
          setPhotoFeedback(`Decoded from photo: ${decoded}`);
        } else {
          setPhotoFeedback('No barcode found in photo. Hold closer, straight & with good light.');
        }
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // ignore
        }
      }
    } catch {
      setPhotoFeedback('Could not read barcode from photo. Retake closer, flat & well-lit.');
    } finally {
      setPhotoBusy(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    if (active) {
      if (!runningRef.current && !startingRef.current) {
        startScanner();
      }
    } else if (runningRef.current || streamRef.current || zxingRef.current) {
      stopScanner(false);
    }
  }, [active, startScanner, stopScanner]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopScanner(false);
    };
  }, [stopScanner]);

  return (
    <div className="space-y-2">
      <div
        className={`relative rounded-2xl overflow-hidden bg-[#102026] border-2 transition-colors ${
          flashFlash
            ? 'border-[#15803D] shadow-[0_0_0_4px_rgba(21,128,61,0.3)]'
            : isRunning
            ? 'border-[#E9631A]/75'
            : 'border-[#315762]/40'
        } ${compact ? 'min-h-[200px]' : 'min-h-[260px]'}`}
      >
        {/* Engine 1: Native HD Video Element */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full object-cover ${compact ? 'h-[210px]' : 'h-[270px]'} ${
            engineMode === 'native' && isRunning ? 'block' : 'hidden'
          }`}
        />

        {/* Engine 2: ZXing / Html5Qrcode Container */}
        <div
          id={zxingContainerId}
          className={`w-full [&_video]:w-full [&_video]:object-cover ${
            compact ? '[&_video]:h-[210px]' : '[&_video]:h-[270px]'
          } ${engineMode === 'zxing' && isRunning ? 'block' : 'hidden'}`}
        />

        {/* Dedicated hidden mount for scanFile photo decoding */}
        <div id={fileContainerId} className="hidden" />

        {/* Idle / Starting Overlay */}
        {!isRunning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 py-6 bg-gradient-to-b from-[#1B3138] to-[#102026] text-white">
            {starting ? (
              <>
                <RefreshCw className="w-8 h-8 text-[#FDBA74] animate-spin mb-2" />
                <p className="text-xs font-bold">Starting HD camera scanner...</p>
                <p className="text-[11px] text-white/60 mt-0.5">EAN-13, UPC, Code-128 &amp; QR ready</p>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center mb-2.5 border border-white/15">
                  <Camera className="w-6 h-6 text-[#FDBA74]" />
                </div>
                <p className="text-xs font-bold">Mobile Camera Barcode Scanner</p>
                <p className="text-[11px] text-white/70 mt-0.5 max-w-[260px]">
                  {camError ||
                    'Tap Start Camera for continuous live scanning, or use Scan Photo for tricky shiny packets.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => startScanner()}
                    className="px-4 py-2 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Start Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={photoBusy}
                    className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-white/20 transition"
                  >
                    <ImageUp className="w-4 h-4 text-[#FDBA74]" />
                    <span>{photoBusy ? 'Reading...' : 'Scan Photo'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Active Scanning Reticle Overlay */}
        {isRunning && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative w-[84%] max-w-[310px] h-[46%] max-h-[135px]">
              <div className="absolute top-0 left-0 w-5 h-5 border-t-[3px] border-l-[3px] border-[#FDBA74] rounded-tl-md" />
              <div className="absolute top-0 right-0 w-5 h-5 border-t-[3px] border-r-[3px] border-[#FDBA74] rounded-tr-md" />
              <div className="absolute bottom-0 left-0 w-5 h-5 border-b-[3px] border-l-[3px] border-[#FDBA74] rounded-bl-md" />
              <div className="absolute bottom-0 right-0 w-5 h-5 border-b-[3px] border-r-[3px] border-[#FDBA74] rounded-br-md" />
              <div className="absolute inset-x-2 h-[2px] bg-[#E9631A] shadow-[0_0_8px_#E9631A] barcode-laser-line" />
            </div>

            <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 text-[10px] font-bold text-[#86EFAC] flex items-center gap-1.5 backdrop-blur-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
              {engineMode === 'native' ? 'LIVE · HD NATIVE' : 'LIVE · ZXING'}
            </div>

            <div className="absolute bottom-2 inset-x-3 text-center">
              <span className="px-2.5 py-0.5 rounded-full bg-black/55 text-[10px] font-semibold text-white/90">
                Hold barcode straight (10–15 cm away) · stays on until Stop
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Hidden native camera file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoFile}
        className="hidden"
      />

      {/* Camera Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isRunning ? (
            <button
              type="button"
              onClick={() => stopScanner(true)}
              className="px-3 py-1.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/25 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[#FEE2E2] transition"
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>Stop Camera</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startScanner()}
              disabled={starting}
              className="px-3 py-1.5 rounded-xl bg-[#315762] text-white text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[#24424B] transition disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{starting ? 'Starting...' : 'Open Camera'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={photoBusy}
            className="px-2.5 py-1.5 rounded-xl bg-[#FDF0E8] hover:bg-[#FDE2D1] text-[#E9631A] border border-[#E9631A]/25 text-[11px] font-bold inline-flex items-center gap-1 transition disabled:opacity-60"
            title="Use phone camera app photo for razor-sharp barcode scan"
          >
            <ImageUp className="w-3.5 h-3.5" />
            <span>{photoBusy ? 'Scanning...' : 'Scan Photo'}</span>
          </button>

          {isRunning && cameras.length > 1 && (
            <button
              type="button"
              onClick={handleSwitchCamera}
              className="px-2.5 py-1.5 rounded-xl bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#1B3138] text-[11px] font-semibold inline-flex items-center gap-1 transition"
            >
              <SwitchCamera className="w-3.5 h-3.5" />
              <span>Flip</span>
            </button>
          )}

          {isRunning && zoomRange && (
            <button
              type="button"
              onClick={handleCycleZoom}
              className="px-2.5 py-1.5 rounded-xl bg-[#EFEFEF] hover:bg-[#E2E6E8] text-[#1B3138] text-[11px] font-semibold inline-flex items-center gap-1 transition tabular-nums"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>{zoomLevel.toFixed(1)}×</span>
            </button>
          )}

          {isRunning && torchSupported && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                torchOn
                  ? 'bg-[#FFFBEB] text-[#D97706] border border-[#F59E0B]/40'
                  : 'bg-[#EFEFEF] text-[#1B3138]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{torchOn ? 'Flash On' : 'Flash'}</span>
            </button>
          )}
        </div>
      </div>

      {photoFeedback && (
        <div
          className={`text-[11px] font-semibold px-3 py-1.5 rounded-xl ${
            photoFeedback.startsWith('Decoded')
              ? 'bg-[#ECFDF5] text-[#15803D]'
              : 'bg-[#FFFBEB] text-[#B45309]'
          }`}
        >
          {photoFeedback}
        </div>
      )}
    </div>
  );
}
