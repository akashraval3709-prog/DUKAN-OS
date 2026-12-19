import React from 'react';
import { Download, ShieldAlert, Sparkles } from 'lucide-react';

export default function ForceUpdateModal({ currentVersionCode, appVersion }) {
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

  return (
    <div className="fixed inset-0 z-[100] bg-[#315762] flex items-center justify-center p-5 select-none">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E2E6E8] text-center space-y-4">
        {/* Premium DukaanOS Emblem */}
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#315762] flex items-center justify-center shadow-md ring-4 ring-[#FDF0E8]">
          <div className="w-11 h-11 rounded-xl bg-[#E9631A] flex items-center justify-center text-white font-extrabold text-2xl">
            D
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF2F2] text-[#DC2626] text-[11px] font-extrabold">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Update Required · v{appVersion.latest_version_name}</span>
        </div>

        <div>
          <h2 className="text-lg font-extrabold text-[#1B3138]">
            DukaanOS નું નવું Update આવી ગયું છે!
          </h2>
          <p className="text-xs text-[#647880] mt-1">
            Installed v{currentVersionCode} → Latest v{appVersion.latest_version_name}. આગળ વાપરવા માટે update જરૂરી છે.
          </p>
        </div>

        <div className="bg-[#EFEFEF]/70 rounded-2xl p-3.5 text-left text-xs space-y-1.5 border border-[#E2E6E8]">
          <div className="font-bold text-[#315762] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#E9631A]" /> What's New:
          </div>
          <p className="text-[#1B3138] leading-relaxed">{appVersion.release_notes}</p>
        </div>

        <div className="bg-[#ECFDF5] border border-[#15803D]/25 rounded-xl p-3 text-[11px] text-[#15803D] font-semibold">
          ✅ જૂની App delete કરવાની જરૂર નથી — સીધું <strong>Update / Install</strong> કરવાથી જૂની App પર જ નવું version આવી જશે!
        </div>

        <a
          href={safeDownloadUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-3.5 rounded-2xl bg-[#E9631A] hover:bg-[#D35412] text-white text-sm font-extrabold shadow-md inline-flex items-center justify-center gap-2 transition"
        >
          <Download className="w-4 h-4" />
          <span>Update Now (Download v{appVersion.latest_version_name})</span>
        </a>
      </div>
    </div>
  );
}
