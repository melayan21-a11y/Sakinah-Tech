import React, {useEffect, useRef, useState} from 'react';
import {Camera, Download, ImageUp, QrCode, RefreshCw, Search, X} from 'lucide-react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import type {Asset} from '../types/ops';

interface QRDisplayModalProps {
  asset: Asset;
  onClose: () => void;
}

export const QRDisplayModal: React.FC<QRDisplayModalProps> = ({asset, onClose}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    const payload = `sakinah-tech://asset/${asset.readableId}`;
    QRCode.toDataURL(payload, {
      width: 320,
      margin: 2,
      color: {dark: '#0F172A', light: '#FFFFFF'},
    }).then(setQrDataUrl);
  }, [asset.readableId]);

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${asset.readableId}-qr.png`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl bg-app-surface border border-app-border p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-app-text">
              Asset QR Tag
            </h3>
            <p className="text-xs text-app-soft font-mono-tabular">
              {asset.readableId} · {asset.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-app-soft hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl bg-white p-5 border border-app-border">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code for ${asset.readableId}`}
              className="w-52 h-52 rounded-lg"
            />
          ) : (
            <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-500">
              Generating QR…
            </div>
          )}
          <div className="mt-3 text-center">
            <p className="text-xs font-mono font-semibold text-slate-900">
              sakinah-tech://asset/{asset.readableId}
            </p>
            {asset.stationName && (
              <p className="text-xs text-slate-600 mt-0.5">{asset.stationName}</p>
            )}
          </div>
        </div>

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-app-accent text-app-accent-fg font-semibold text-sm hover:bg-app-accent-hover transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Save PNG</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-app-border text-sm font-medium text-app-text hover:bg-app-surface-2 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

interface QRScannerModalProps {
  assets: Asset[];
  onSelectAsset: (assetId: string) => void;
  onClose: () => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  assets,
  onSelectAsset,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef(assets);
  const onSelectRef = useRef(onSelectAsset);
  const onCloseRef = useRef(onClose);
  assetsRef.current = assets;
  onSelectRef.current = onSelectAsset;
  onCloseRef.current = onClose;

  const [lookupInput, setLookupInput] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const matchAsset = (rawValue: string): Asset | undefined => {
    const cleaned = rawValue.replace(/^sakinah-(?:tech|ops):\/\/asset\//i, '').trim().toLowerCase();
    return assetsRef.current.find(
      (a) =>
        a.readableId.toLowerCase() === cleaned ||
        a.assetTag.toLowerCase() === cleaned ||
        a.serialNumber.toLowerCase() === cleaned
    );
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timerId = 0;
    let mounted = true;

    async function acquireStream(): Promise<MediaStream> {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {facingMode: {ideal: 'environment'}},
          audio: false,
        });
      } catch (err) {
        if (err instanceof DOMException && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
          return await navigator.mediaDevices.getUserMedia({video: true, audio: false});
        }
        throw err;
      }
    }

    async function startScanner() {
      setCameraError('');
      setCameraActive(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live camera stream is unavailable in this browser context. Tap "Scan QR Photo" or search below.'
        );
        return;
      }

      try {
        stream = await acquireStream();
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          setCameraError('Video element failed to initialize. Tap Retry Camera.');
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();
        if (!mounted) return;
        setCameraActive(true);

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: {formats: string[]}) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{rawValue: string}>>;
            };
          }
        ).BarcodeDetector;
        const nativeDetector = BarcodeDetectorCtor
          ? new BarcodeDetectorCtor({formats: ['qr_code']})
          : null;

        const scanTick = async () => {
          if (!mounted || !videoRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            let detectedRaw = '';

            if (nativeDetector) {
              try {
                const codes = await nativeDetector.detect(v);
                if (codes.length > 0 && codes[0].rawValue) {
                  detectedRaw = codes[0].rawValue;
                }
              } catch {
                // Fall through to jsQR
              }
            }

            if (!detectedRaw && canvasRef.current) {
              const canvas = canvasRef.current;
              const ctx = canvas.getContext('2d', {willReadFrequently: true});
              if (ctx) {
                canvas.width = v.videoWidth;
                canvas.height = v.videoHeight;
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (code?.data) {
                  detectedRaw = code.data;
                }
              }
            }

            if (detectedRaw) {
              const found = matchAsset(detectedRaw);
              if (found) {
                onSelectRef.current(found.id);
                onCloseRef.current();
                return;
              }
              setLastScannedCode(detectedRaw);
              setLookupInput(detectedRaw.replace(/^sakinah-(?:tech|ops):\/\/asset\//i, '').trim());
            }
          }
          timerId = window.setTimeout(scanTick, 180);
        };

        timerId = window.setTimeout(scanTick, 250);
      } catch (err) {
        if (!mounted) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          setCameraError(
            'Camera access was blocked by the browser or preview frame. Open the Shared App URL directly in a browser tab or use "Scan QR Photo" below.'
          );
        } else if (name === 'NotReadableError') {
          setCameraError(
            'Camera is in use by another app. Close other camera apps and tap Retry Camera.'
          );
        } else {
          setCameraError(
            'Could not start live camera preview. Use "Scan QR Photo" or lookup by Asset ID below.'
          );
        }
      }
    }

    startScanner();

    return () => {
      mounted = false;
      window.clearTimeout(timerId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [retryCount]);

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = url;
      });
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (code?.data) {
        const found = matchAsset(code.data);
        if (found) {
          onSelectRef.current(found.id);
          onCloseRef.current();
          return;
        }
        setLastScannedCode(code.data);
        setLookupInput(code.data.replace(/^sakinah-(?:tech|ops):\/\/asset\//i, '').trim());
      } else {
        setCameraError('No QR code detected in that photo. Try moving closer or lookup below.');
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const matchingAssets = assets.filter((a) => {
    if (!lookupInput.trim()) return true;
    const q = lookupInput.toLowerCase();
    return (
      a.readableId.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.assetTag.toLowerCase().includes(q) ||
      a.serialNumber.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-app-surface border border-app-border p-5 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-app-accent-text" />
            <h3 className="text-base font-bold text-app-text">
              Scan or Lookup Asset QR
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-app-soft hover:bg-app-surface-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative rounded-xl overflow-hidden bg-app-bg border border-app-border mb-3">
          {/* Keep video always mounted so videoRef is valid when getUserMedia resolves */}
          <video
            ref={videoRef}
            className={`w-full h-48 object-cover ${cameraActive ? 'block' : 'hidden'}`}
            muted
            playsInline
            autoPlay
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraActive && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-32 h-32 border-2 border-app-accent/80 rounded-xl" />
            </div>
          )}

          {!cameraActive && (
            <div className="min-h-[136px] flex flex-col items-center justify-center p-4 text-center gap-2">
              <Camera className="w-6 h-6 text-app-soft" />
              <p className="text-xs text-app-soft leading-relaxed">
                {cameraError || 'Starting rear camera…'}
              </p>
              {cameraError && (
                <button
                  type="button"
                  onClick={() => setRetryCount((n) => n + 1)}
                  className="min-h-[36px] px-3 rounded-lg border border-app-accent/60 text-xs font-semibold text-app-accent-text inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Camera</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 mb-3">
          <label className="min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-xs font-semibold text-app-text inline-flex items-center gap-1.5 cursor-pointer hover:border-app-accent">
            <ImageUp className="w-4 h-4 text-app-accent-text" />
            <span>Scan QR Photo</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoScan}
              className="hidden"
            />
          </label>
          {lastScannedCode && (
            <span className="text-[11px] font-mono-tabular text-app-accent-text truncate">
              Scanned: {lastScannedCode}
            </span>
          )}
        </div>

        <label className="block text-xs font-semibold text-app-muted mb-1.5">
          Direct Asset ID / Tag / Serial Lookup
        </label>
        <div className="relative mb-3">
          <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder="e.g. ASSET-0001 or serial..."
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text focus:outline-none focus:ring-2 focus:ring-app-accent"
          />
        </div>

        <div className="overflow-y-auto divide-y divide-app-border flex-1">
          {matchingAssets.length === 0 ? (
            <p className="py-6 text-center text-xs text-app-soft">
              No registered assets match "{lookupInput}".
            </p>
          ) : (
            matchingAssets.slice(0, 8).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onSelectAsset(a.id);
                  onClose();
                }}
                className="w-full min-h-[48px] py-2.5 px-2 flex items-center justify-between text-left hover:bg-app-surface-2 rounded-lg"
              >
                <div>
                  <p className="text-sm font-semibold text-app-text">
                    {a.name}
                  </p>
                  <p className="text-xs text-app-soft font-mono-tabular">
                    {a.readableId} · {a.category}
                  </p>
                </div>
                <span className="text-xs font-semibold text-app-accent-text">Open</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
