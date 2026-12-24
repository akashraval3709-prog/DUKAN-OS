import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, ListChecks, Loader2, ShieldAlert } from 'lucide-react';

function formatMb(bytes) {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ForceUpdateModal({ currentVersionCode, currentVersionName, appVersion }) {
  const [stage, setStage] = useState('idle'); // idle | connecting | downloading | ready | permission_needed | installing | error
  const [percent, setPercent] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [errMsg, setErrMsg] = useState('');

  const inAppUpdater = window.Capacitor?.Plugins?.InAppUpdater;

  useEffect(() => {
    if (!inAppUpdater?.addListener) return undefined;
    let handlePromise = inAppUpdater.addListener('updateProgress', (info) => {
      if (!info) return;
      if (info.stage) setStage(info.stage);
      if (typeof info.percent === 'number') setPercent(info.percent);
      if (typeof info.downloadedBytes === 'number') setDownloadedBytes(info.downloadedBytes);
      if (typeof info.totalBytes === 'number') setTotalBytes(info.totalBytes);
    });

    return () => {
      Promise.resolve(handlePromise)
        .then((h) => h?.remove?.())
        .catch(() => {});
    };
  }, [inAppUpdater]);

  if (!appVersion) return null;

  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  if (!isNative) return null;

  const minSupported = Number(appVersion.min_supported_version_code || 1);
  const latestCode = Number(appVersion.latest_version_code || 1);
  const needsUpdate =
    currentVersionCode < minSupported || (appVersion.force_update && currentVersionCode < latestCode);

  if (!needsUpdate) return null;

  const safeDownloadUrl =
    typeof appVersion.download_url === 'string' && appVersion.download_url.startsWith('https://')
      ? appVersion.download_url
      : 'https://dukan-os.pages.dev/DukaanOS.apk';

  const handleInAppUpdate = async () => {
    setErrMsg('');
    if (!inAppUpdater?.downloadAndInstall) {
      // Fallback only for legacy APK builds (<2.2.0) that lack the native InAppUpdater plugin
      window.open(safeDownloadUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    try {
      setStage('connecting');
      setPercent(0);
      await inAppUpdater.downloadAndInstall({ url: safeDownloadUrl });
    } catch (err) {
      setStage('error');
      setErrMsg(err?.message || 'Update failed. Please retry.');
    }
  };

  const handleRetryInstall = async () => {
    if (!inAppUpdater?.retryPendingInstall) {
      await handleInAppUpdate();
      return;
    }
    try {
      setErrMsg('');
      await inAppUpdater.retryPendingInstall();
    } catch {
      await handleInAppUpdate();
    }
  };

  const isBusy = stage === 'connecting' || stage === 'downloading' || stage === 'ready';

  return (
    <div className="fixed inset-0 z-[100] bg-[#1B3A3D] flex items-center justify-center p-5 select-none">
      <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-lg border border-[#E3E6E4] text-center space-y-4">
        {/* Premium DukaanOS Emblem */}
        <div className="w-16 h-16 mx-auto rounded-xl bg-[#1B3A3D] flex items-center justify-center shadow-sm ring-4 ring-[#FFF3ED]">
          <div className="w-11 h-11 rounded-xl bg-[#C2410C] flex items-center justify-center text-white font-semibold text-2xl relative overflow-hidden">
            <div className="absolute top-1 inset-x-1.5 h-1 rounded-full bg-[#F6CEBA]" />
            <span className="mt-1">D</span>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-semibold">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Update Required · v{appVersion.latest_version_name}</span>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-[#161B1A]">
            DukaanOS નું નવું Update ઉપલબ્ધ છે
          </h2>
          <p className="text-xs text-[#4F5856] mt-1">
            Installed v{currentVersionName || currentVersionCode} → Latest v{appVersion.latest_version_name}. એપ બંધ કર્યા વગર અહીંથી જ સીધું update થશે.
          </p>
        </div>

        <div className="bg-[#F1F3F2]/70 rounded-xl p-3.5 text-left text-xs space-y-1.5 border border-[#E3E6E4]">
          <div className="font-semibold text-[#1B3A3D] flex items-center gap-1.5">
            <ListChecks className="w-3.5 h-3.5 text-[#C2410C]" /> What's New
          </div>
          <p className="text-[#161B1A] leading-relaxed">{appVersion.release_notes}</p>
        </div>

        {/* In-App Download Progress Bar */}
        {(isBusy || stage === 'installing' || stage === 'permission_needed') && (
          <div className="bg-[#FFF3ED] border border-[#C2410C]/30 rounded-xl p-3.5 space-y-2 text-left">
            <div className="flex items-center justify-between text-xs font-semibold text-[#1B3A3D]">
              <span className="flex items-center gap-1.5">
                {stage === 'installing' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                ) : (
                  <Loader2 className="w-4 h-4 text-[#C2410C] animate-spin" />
                )}
                {stage === 'connecting' && 'Connecting to DukaanOS server...'}
                {stage === 'downloading' && `Downloading update in-app... ${percent}%`}
                {stage === 'ready' && 'Verifying APK package...'}
                {stage === 'permission_needed' && 'Allow "Install unknown apps" once to continue...'}
                {stage === 'installing' && 'Opening Android Update popup...'}
              </span>
              {totalBytes > 0 && stage === 'downloading' && (
                <span className="text-[11px] font-mono text-[#4F5856]">
                  {formatMb(downloadedBytes)} / {formatMb(totalBytes)}
                </span>
              )}
            </div>
            <div className="h-2.5 w-full rounded-full bg-white overflow-hidden border border-[#C2410C]/20">
              <div
                className="h-full rounded-full bg-[#C2410C] transition-all duration-150"
                style={{ width: `${stage === 'connecting' ? 12 : Math.max(8, percent)}%` }}
              />
            </div>
          </div>
        )}

        {errMsg && (
          <div className="bg-[#FEF2F2] border border-[#B91C1C]/30 rounded-xl p-3 text-xs text-[#B91C1C] font-semibold">
            {errMsg}
          </div>
        )}

        <div className="bg-[#ECFDF5] border border-[#15803D]/25 rounded-xl p-3 text-[11px] text-[#15803D] font-medium flex items-start gap-2 text-left">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Chrome કે Downloads માં જવાની જરૂર નથી — અહીં download થઈને સીધું App માં જ <strong>Update / Install</strong> popup ખુલશે.</span>
        </div>

        {stage === 'installing' ? (
          <button
            type="button"
            onClick={handleRetryInstall}
            className="w-full py-3 rounded-xl bg-[#1B3A3D] hover:bg-[#142326] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Tap Update / Install (Re-open Popup)</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleInAppUpdate}
            disabled={isBusy}
            className="w-full py-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-70 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Updating In-App ({percent}%)...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Update Now Inside App (v{appVersion.latest_version_name})</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
