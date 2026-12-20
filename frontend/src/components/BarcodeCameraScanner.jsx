import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CameraOff, RefreshCw, SwitchCamera, Zap } from 'lucide-react';

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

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
  const containerId = `dukan-qr-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef(null);
  const lastReadRef = useRef({ code: '', ts: 0 });
  const onScanRef = useRef(onScan);
  const onStatusRef = useRef(onStatusChange);
  const onActiveRef = useRef(onActiveChange);
  const cooldownRef = useRef(cooldownMs);
  const singleShotRef = useRef(singleShot);
  const startingRef = useRef(false);
  const runningRef = useRef(false);

  const [cameras, setCameras] = useState([]);
  const [cameraIdx, setCameraIdx] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [camError, setCamError] = useState('');
  const [flashFlash, setFlashFlash] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
    onStatusRef.current = onStatusChange;
    onActiveRef.current = onActiveChange;
    cooldownRef.current = cooldownMs;
    singleShotRef.current = singleShot;
  }, [onScan, onStatusChange, onActiveChange, cooldownMs, singleShot]);

  const stopScanner = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    runningRef.current = false;
    setTorchOn(false);
    setTorchSupported(false);
    if (!inst) {
      setIsRunning(false);
      onActiveRef.current?.(false);
      return;
    }
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
      inst.clear();
    } catch {
      // ignore teardown errors
    } finally {
      setIsRunning(false);
      onActiveRef.current?.(false);
    }
  }, []);

  const handleDecodedText = useCallback(
    (decodedText) => {
      const clean = String(decodedText || '').trim();
      if (!clean) return;
      const now = Date.now();
      if (
        lastReadRef.current.code === clean &&
        now - lastReadRef.current.ts < cooldownRef.current
      ) {
        return;
      }
      lastReadRef.current = { code: clean, ts: now };
      setFlashFlash(true);
      setTimeout(() => setFlashFlash(false), 260);
      onScanRef.current?.(clean);
      if (singleShotRef.current) {
        stopScanner();
      }
    },
    [stopScanner]
  );

  const startScanner = useCallback(
    async (preferredCameraId = null) => {
      if (startingRef.current) return;
      startingRef.current = true;
      setStarting(true);
      setCamError('');

      try {
        await stopScanner();
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera unavailable in this browser. Use HTTPS, Android App, or USB Barcode Scanner.');
        }

        const inst = new Html5Qrcode(containerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
        scannerRef.current = inst;

        let cameraConfig = { facingMode: 'environment' };
        if (preferredCameraId) {
          cameraConfig = { deviceId: { exact: preferredCameraId } };
        }

        const qrboxWidth = compact ? 220 : 260;
        const qrboxHeight = compact ? 110 : 140;

        await inst.start(
          cameraConfig,
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => ({
              width: Math.min(qrboxWidth, Math.max(160, Math.floor(viewfinderWidth * 0.8))),
              height: Math.min(qrboxHeight, Math.max(90, Math.floor(viewfinderHeight * 0.55))),
            }),
            aspectRatio: compact ? 1.5 : 1.33,
            disableFlip: false,
          },
          handleDecodedText,
          () => {}
        );

        runningRef.current = true;
        setIsRunning(true);
        onActiveRef.current?.(true);
        onStatusRef.current?.('Camera live — hold barcode steady inside frame');

        try {
          const caps = inst.getRunningTrackCapabilities?.();
          setTorchSupported(Boolean(caps?.torch));
        } catch {
          setTorchSupported(false);
        }

        // Load available cameras in background for switching
        Html5Qrcode.getCameras()
          .then((list) => {
            if (Array.isArray(list) && list.length > 0) {
              setCameras(list);
              if (preferredCameraId) {
                const idx = list.findIndex((c) => c.id === preferredCameraId);
                if (idx >= 0) setCameraIdx(idx);
              } else {
                const backIdx = list.findIndex((c) => /back|rear|environment/i.test(c.label || ''));
                if (backIdx >= 0) setCameraIdx(backIdx);
              }
            }
          })
          .catch(() => {});
      } catch (err) {
        const msg = err?.message || 'Camera permission denied or device camera unavailable.';
        setCamError(
          /permission|notallowed/i.test(msg)
            ? 'Camera permission denied. Allow camera access or use USB/manual barcode input.'
            : msg
        );
        onStatusRef.current?.('Camera stopped');
        runningRef.current = false;
        setIsRunning(false);
        onActiveRef.current?.(false);
        scannerRef.current = null;
      } finally {
        startingRef.current = false;
        setStarting(false);
      }
    },
    [compact, containerId, handleDecodedText, stopScanner]
  );

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) return;
    const nextIdx = (cameraIdx + 1) % cameras.length;
    setCameraIdx(nextIdx);
    await startScanner(cameras[nextIdx].id);
  };

  const handleToggleTorch = async () => {
    const inst = scannerRef.current;
    if (!inst || !torchSupported) return;
    try {
      const next = !torchOn;
      await inst.applyVideoConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  useEffect(() => {
    if (active) {
      if (!runningRef.current && !startingRef.current) {
        startScanner();
      }
    } else if (runningRef.current || scannerRef.current) {
      stopScanner();
    }
  }, [active, startScanner, stopScanner]);

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, [stopScanner]);

  return (
    <div className="space-y-2">
      <div
        className={`relative rounded-2xl overflow-hidden bg-[#102026] border-2 transition-colors ${
          flashFlash
            ? 'border-[#15803D] shadow-[0_0_0_4px_rgba(21,128,61,0.25)]'
            : isRunning
            ? 'border-[#E9631A]/70'
            : 'border-[#315762]/40'
        } ${compact ? 'min-h-[190px]' : 'min-h-[250px]'}`}
      >
        {/* Camera mount container (always rendered so Html5Qrcode can mount cleanly) */}
        <div
          id={containerId}
          className="w-full [&_video]:w-full [&_video]:object-cover [&_video]:rounded-xl [&_#qr-shaded-region]:rounded-xl"
        />

        {/* Idle Overlay */}
        {!isRunning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 py-6 bg-gradient-to-b from-[#1B3138] to-[#102026] text-white">
            {starting ? (
              <>
                <RefreshCw className="w-8 h-8 text-[#FDBA74] animate-spin mb-2" />
                <p className="text-xs font-bold">Starting camera scanner...</p>
                <p className="text-[11px] text-white/60 mt-0.5">EAN-13, UPC, Code-128 &amp; QR ready</p>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center mb-2.5 border border-white/15">
                  <Camera className="w-6 h-6 text-[#FDBA74]" />
                </div>
                <p className="text-xs font-bold">Camera Scanner Ready</p>
                <p className="text-[11px] text-white/65 mt-0.5 max-w-[230px]">
                  {camError || 'Tap Start Camera below to scan product barcodes straight into your bill.'}
                </p>
                <button
                  type="button"
                  onClick={() => startScanner()}
                  className="mt-3 px-4 py-2 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start Camera</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Active Laser Overlay */}
        {isRunning && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative w-[78%] max-w-[280px] h-[54%] max-h-[145px]">
              {/* Corner ticks */}
              <div className="absolute top-0 left-0 w-5 h-5 border-t-[3px] border-l-[3px] border-[#FDBA74] rounded-tl-md" />
              <div className="absolute top-0 right-0 w-5 h-5 border-t-[3px] border-r-[3px] border-[#FDBA74] rounded-tr-md" />
              <div className="absolute bottom-0 left-0 w-5 h-5 border-b-[3px] border-l-[3px] border-[#FDBA74] rounded-bl-md" />
              <div className="absolute bottom-0 right-0 w-5 h-5 border-b-[3px] border-r-[3px] border-[#FDBA74] rounded-br-md" />
              {/* Sweeping laser */}
              <div className="absolute inset-x-2 h-[2px] bg-[#E9631A] shadow-[0_0_8px_#E9631A] barcode-laser-line" />
            </div>
            <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/60 text-[10px] font-bold text-[#86EFAC] flex items-center gap-1 backdrop-blur-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
              LIVE SCAN
            </div>
          </div>
        )}
      </div>

      {/* Camera Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isRunning ? (
            <button
              type="button"
              onClick={stopScanner}
              className="px-3 py-1.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[#FEE2E2] transition"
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

        <span className="text-[10px] text-[#647880] font-medium">
          EAN-13 · EAN-8 · UPC · Code-128 · QR
        </span>
      </div>
    </div>
  );
}
