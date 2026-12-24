import React from 'react';
import {
  CheckCircle2,
  Download,
  Mic,
  Package,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Wallet,
} from 'lucide-react';

export default function AppDownloadView({ appVersion }) {
  const versionName = appVersion?.latest_version_name || '1.0.0';
  const versionCode = appVersion?.latest_version_code || 18;
  const apkUrl = '/DukaanOS.apk';

  return (
    <div className="space-y-6">
      <div className="bg-[#1B3A3D] text-white rounded-xl p-6 sm:p-8 border border-[#142326]">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 rounded-xl bg-[#C2410C] flex items-center justify-center shrink-0">
              <span className="text-2xl font-semibold text-white">D</span>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-white/75 font-medium tabular-nums">
                Android App · v{versionName} (Build #{versionCode})
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">
                DukaanOS Mobile App
              </h1>
              <p className="text-xs text-white/80 max-w-xl leading-relaxed">
                દુકાનના Android Phone માં install કરો — Web અને App બંને એક જ Live Database સાથે auto-sync ચાલશે.
              </p>
            </div>
          </div>

          <div className="w-full md:w-auto flex flex-col gap-2 shrink-0">
            <a
              href={apkUrl}
              download={`DukaanOS-v${versionName}.apk`}
              className="px-6 py-3 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4 stroke-[1.75]" />
              <span>Download DukaanOS.apk</span>
            </a>
            <div className="text-[11px] text-center text-white/70 tabular-nums">
              Android 8.0+ · Direct Safe APK
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 surface-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#4F5856] stroke-[1.5]" />
            <h2 className="text-sm font-semibold text-[#161B1A]">
              કેવી રીતે Install કરવું (3 Steps)
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] flex items-start gap-3">
              <span className="w-6 h-6 rounded-md bg-[#1B3A3D] text-white font-medium text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                1
              </span>
              <div>
                <div className="font-medium text-[#161B1A]">APK Download કરો</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  ઉપરના Download DukaanOS.apk બટન પર click કરો અને download પૂરું થાય એટલે Open દબાવો.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] flex items-start gap-3">
              <span className="w-6 h-6 rounded-md bg-[#1B3A3D] text-white font-medium text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                2
              </span>
              <div>
                <div className="font-medium text-[#161B1A]">Unknown Source Permission (ફક્ત પહેલી વાર)</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  જો phone પૂછે તો Settings → Allow from this source ON કરો, અને પાછા આવી Install દબાવો.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] flex items-start gap-3">
              <span className="w-6 h-6 rounded-md bg-[#15803D] text-white font-medium text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                3
              </span>
              <div>
                <div className="font-medium text-[#15803D]">નવા Update વખતે જૂની App Delete નહીં કરવી પડે</div>
                <p className="text-[#161B1A] mt-0.5 leading-relaxed">
                  જ્યારે નવું update આવે ત્યારે App માં popup આવશે — Update પર click કરતાં જ નવું version install થઈ જશે.
                </p>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] text-xs flex items-center justify-between">
            <span className="font-medium text-[#161B1A] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#4F5856] stroke-[1.5]" /> Forced Update Gate
            </span>
            <span className="font-medium text-[#C2410C] tabular-nums">
              Active (Min Build #{appVersion?.min_supported_version_code || 2})
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 surface-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#4F5856] stroke-[1.5]" />
            <h2 className="text-sm font-semibold text-[#161B1A]">
              App કેવી રીતે વાપરવી (Usage Guide)
            </h2>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#ECEFED] flex items-start gap-3">
              <ShoppingBag className="w-4 h-4 text-[#4F5856] stroke-[1.5] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[#161B1A]">Fast POS & Cash Note Counter</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  Item પર tap કરો એટલે count દેખાશે. Cash માં ₹500/₹200/₹100 નોટ tap કરતાં જ return change ગણાઈ જશે.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#ECEFED] flex items-start gap-3">
              <Mic className="w-4 h-4 text-[#4F5856] stroke-[1.5] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[#161B1A]">Voice Bill</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  POS માં Voice Bill દબાવી એક સાથે 4–5 વસ્તુઓ બોલો — બધી વસ્તુ એકસાથે bill માં add થઈ જશે.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#ECEFED] flex items-start gap-3">
              <Wallet className="w-4 h-4 text-[#4F5856] stroke-[1.5] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[#161B1A]">Udhar Khata & WhatsApp Bill</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  બિલ બને એટલે PNG Bill Image અને text share કરો, અને Udhar List માંથી Gujarati reminder મોકલો.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#ECEFED] flex items-start gap-3">
              <Package className="w-4 h-4 text-[#4F5856] stroke-[1.5] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[#161B1A]">Auto Stock & Live Sync</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  નવો stock આવે ત્યારે Stock In કરો. Phone App માં બનાવેલું બિલ તે જ સમયે Web પર પણ update થશે.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F6F7F6] border border-[#ECEFED] flex items-start gap-3">
              <RefreshCw className="w-4 h-4 text-[#4F5856] stroke-[1.5] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[#161B1A]">Refresh Safe</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  બિલ બનાવતી વખતે page refresh થઈ જાય તો પણ પસંદ કરેલી items અને draft bill સચવાઈ રહેશે.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
