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
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Hero Release Banner */}
      <section className="bg-[#142326] text-white rounded-xl p-5 sm:p-7 border border-black/15">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-[#C2410C] flex items-center justify-center shrink-0">
              <span className="text-xl font-semibold text-white">D</span>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] text-white/70 font-medium tabular-nums">
                Android App · v{versionName} (Build #{versionCode})
              </div>
              <h1 className="text-[20px] sm:text-2xl font-semibold tracking-tight leading-tight">
                DukaanOS Mobile App
              </h1>
              <p className="text-xs text-white/80 max-w-xl leading-relaxed">
                દુકાનના Android Phone માં install કરો — Web અને App બંને એક જ Live Database સાથે auto-sync ચાલશે.
              </p>
            </div>
          </div>

          <div className="w-full md:w-auto flex flex-col gap-1.5 shrink-0">
            <a
              href={apkUrl}
              download={`DukaanOS-v${versionName}.apk`}
              className="px-5 py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download DukaanOS.apk</span>
            </a>
            <div className="text-[11px] text-center text-white/65 tabular-nums">
              Android 8.0+ · Direct Safe APK
            </div>
          </div>
        </div>
      </section>

      {/* Two Clean Hairline Ledger Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <section className="lg:col-span-6 surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECEFED] flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#161B1A] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#1B3A3D]" />
              <span>કેવી રીતે Install કરવું (3 Steps)</span>
            </h2>
          </div>

          <div className="divide-y divide-[#ECEFED] text-xs">
            <div className="px-5 py-3.5 flex items-start gap-3">
              <span className="w-6 h-6 rounded-md bg-[#142326] text-white font-semibold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                1
              </span>
              <div>
                <div className="font-semibold text-[#161B1A]">APK Download કરો</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  ઉપરના Download DukaanOS.apk બટન પર click કરો અને download પૂરું થાય એટલે Open દબાવો.
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 flex items-start gap-3">
              <span className="w-6 h-6 rounded-md bg-[#142326] text-white font-semibold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                2
              </span>
              <div>
                <div className="font-semibold text-[#161B1A]">Unknown Source Permission (ફક્ત પહેલી વાર)</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  જો phone પૂછે તો Settings → Allow from this source ON કરો, અને પાછા આવી Install દબાવો.
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 flex items-start gap-3 bg-[#F0FDF4]/60">
              <span className="w-6 h-6 rounded-md bg-[#15803D] text-white font-semibold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                3
              </span>
              <div>
                <div className="font-semibold text-[#15803D]">નવા Update વખતે જૂની App Delete નહીં કરવી પડે</div>
                <p className="text-[#161B1A] mt-0.5 leading-relaxed">
                  જ્યારે નવું update આવે ત્યારે App માં popup આવશે — Update પર click કરતાં જ નવું version install થઈ જશે.
                </p>
              </div>
            </div>
          </div>

          <div className="px-5 py-3 bg-[#F9FAFA] border-t border-[#ECEFED] text-xs flex items-center justify-between">
            <span className="font-medium text-[#161B1A] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1B3A3D]" /> Forced Update Gate
            </span>
            <span className="font-semibold text-[#C2410C] tabular-nums">
              Active (Min Build #{appVersion?.min_supported_version_code || 2})
            </span>
          </div>
        </section>

        <section className="lg:col-span-6 surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECEFED]">
            <h2 className="text-[14px] font-semibold text-[#161B1A] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
              <span>App કેવી રીતે વાપરવી (Usage Guide)</span>
            </h2>
          </div>

          <div className="divide-y divide-[#ECEFED] text-xs">
            <div className="px-5 py-3 flex items-start gap-3">
              <ShoppingBag className="w-4 h-4 text-[#4F5856] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[#161B1A]">Fast POS & Cash Note Counter</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  Item પર tap કરો એટલે count દેખાશે. Cash માં ₹500/₹200/₹100 નોટ tap કરતાં જ return change ગણાઈ જશે.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 flex items-start gap-3">
              <Mic className="w-4 h-4 text-[#4F5856] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[#161B1A]">Voice Bill</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  POS માં Voice Bill દબાવી એક સાથે 4–5 વસ્તુઓ બોલો — બધી વસ્તુ એકસાથે bill માં add થઈ જશે.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 flex items-start gap-3">
              <Wallet className="w-4 h-4 text-[#4F5856] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[#161B1A]">Udhar Khata & WhatsApp Bill</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  બિલ બને એટલે PNG Bill Image અને text share કરો, અને Udhar List માંથી Gujarati reminder મોકલો.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 flex items-start gap-3">
              <Package className="w-4 h-4 text-[#4F5856] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[#161B1A]">Auto Stock & Live Sync</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  નવો stock આવે ત્યારે Stock In કરો. Phone App માં બનાવેલું બિલ તે જ સમયે Web પર પણ update થશે.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 flex items-start gap-3">
              <RefreshCw className="w-4 h-4 text-[#4F5856] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[#161B1A]">Refresh Safe</div>
                <p className="text-[#4F5856] mt-0.5 leading-relaxed">
                  બિલ બનાવતી વખતે page refresh થઈ જાય તો પણ પસંદ કરેલી items અને draft bill સચવાઈ રહેશે.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
