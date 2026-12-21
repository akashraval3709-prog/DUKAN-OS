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
  Sparkles,
  Wallet,
} from 'lucide-react';

export default function AppDownloadView({ appVersion }) {
  const versionName = appVersion?.latest_version_name || '2.5.5';
  const versionCode = appVersion?.latest_version_code || 13;
  const apkUrl = '/DukaanOS.apk';

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="bg-[#315762] text-white rounded-3xl p-6 sm:p-8 shadow-lg overflow-hidden relative">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            {/* Premium SVG App Icon Preview */}
            <div className="w-20 h-20 rounded-3xl bg-[#24424B] border-2 border-white/15 flex items-center justify-center shrink-0 shadow-xl">
              <svg viewBox="0 0 108 108" className="w-16 h-16">
                <defs>
                  <linearGradient id="dukanGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#F97316" />
                    <stop offset="100%" stopColor="#E9631A" />
                  </linearGradient>
                </defs>
                <rect x="14" y="14" width="80" height="80" rx="22" fill="url(#dukanGrad)" />
                <path
                  d="M28 32h52l-4 10H32l-4-10z"
                  fill="#FDBA74"
                  opacity="0.9"
                />
                <path
                  d="M37 46h15c11 0 19 6.8 19 17s-8 17-19 17H37V46zm8.5 7.2v19.6h6.2c6.4 0 10.6-3.8 10.6-9.8s-4.2-9.8-10.6-9.8h-6.2z"
                  fill="#FFFFFF"
                />
              </svg>
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E9631A] text-white text-[11px] font-bold">
                <Sparkles className="w-3 h-3" /> Official Android App · v{versionName} (Build #{versionCode})
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                DukaanOS Mobile App <span className="text-base font-medium text-white/80">· ફોન એપ ડાઉનલોડ</span>
              </h1>
              <p className="text-xs text-white/80 max-w-xl leading-relaxed">
                દુકાનના Android Phone માં install કરો — Web અને App બંને એક જ Live Database સાથે auto-sync ચાલશે!
              </p>
            </div>
          </div>

          <div className="w-full md:w-auto flex flex-col gap-2 shrink-0">
            <a
              href={apkUrl}
              download={`DukaanOS-v${versionName}.apk`}
              className="px-6 py-3.5 rounded-2xl bg-[#E9631A] hover:bg-[#D35412] text-white text-sm font-extrabold shadow-lg inline-flex items-center justify-center gap-2.5 transition"
            >
              <Download className="w-5 h-5" />
              <span>Download DukaanOS.apk</span>
            </a>
            <div className="text-[11px] text-center text-white/75">
              Android 8.0+ · ~9.0 MB · Direct Safe APK
            </div>
          </div>
        </div>
      </div>

      {/* Installation & Auto-Update Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#E9631A]" />
            <h2 className="text-sm font-extrabold text-[#1B3138]">
              કેવી રીતે Install કરવું? (3 સરળ Steps)
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-[#EFEFEF]/65 border border-[#E2E6E8] flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#315762] text-white font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <div className="font-bold text-[#1B3138]">APK Download કરો</div>
                <p className="text-[#647880] mt-0.5">
                  ઉપરના <strong>Download DukaanOS.apk</strong> બટન પર click કરો અને download પૂરું થાય એટલે <strong>Open</strong> દબાવો.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#EFEFEF]/65 border border-[#E2E6E8] flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#315762] text-white font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <div>
                <div className="font-bold text-[#1B3138]">Unknown Source Permission (ફક્ત પહેલી વાર)</div>
                <p className="text-[#647880] mt-0.5">
                  જો phone પૂછે તો <strong>Settings → Allow from this source</strong> ON કરો (Chrome / Files માટે), અને પાછા આવી <strong>Install</strong> દબાવો.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#15803D]/25 flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#15803D] text-white font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <div>
                <div className="font-bold text-[#15803D]">નવા Update વખતે જૂની App Delete નહીં કરવી પડે!</div>
                <p className="text-[#1B3138] mt-0.5">
                  જ્યારે નવું update આવે ત્યારે જૂની App માં auto-popup આવશે — સીધું <strong>Update</strong> પર click કરતાં જ જૂની App ઉપર જ નવું version install થઈ જશે!
                </p>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#FDF0E8] border border-[#E9631A]/25 text-xs flex items-center justify-between">
            <span className="font-semibold text-[#1B3138] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#E9631A]" /> Forced Update Gate
            </span>
            <span className="font-bold text-[#E9631A]">
              Active (Min Build #{appVersion?.min_supported_version_code || 2})
            </span>
          </div>
        </div>

        {/* How to Use Complete Guide */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E6E8] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#15803D]" />
            <h2 className="text-sm font-extrabold text-[#1B3138]">
              App કેવી રીતે વાપરવી? (Full Usage Guide)
            </h2>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#EFEFEF]/55 flex items-start gap-2.5">
              <ShoppingBag className="w-4 h-4 text-[#E9631A] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#1B3138]">1. Fast POS + Cash Note Counter</div>
                <p className="text-[#647880]">
                  Item પર tap કરો એટલે card orange થઈ count (`✓ 2 KG`) બતાવશે. <strong>Cash</strong> માં ₹500/₹200/₹100 નોટ tap કરતાં જ પાછા આપવાના રૂપિયા ગણાઈ જશે.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#EFEFEF]/55 flex items-start gap-2.5">
              <Mic className="w-4 h-4 text-[#E9631A] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#1B3138]">2. Voice Bill (એકસાથે 4–5 વસ્તુઓ બોલો)</div>
                <p className="text-[#647880]">
                  POS માં <strong>Voice Bill</strong> દબાવી એક જ વારમાં બોલો: <em>"2 kilo chokha 500 gram khand 1 litre tel 250 gram kaju"</em> — બધી વસ્તુ એકસાથે bill માં add થઈ જશે!
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#EFEFEF]/55 flex items-start gap-2.5">
              <Wallet className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#1B3138]">3. Udhar Khata & WhatsApp Bill</div>
                <p className="text-[#647880]">
                  બિલ બને એટલે PNG Bill Image + WhatsApp Text share કરો, અને Udhar List માંથી નમ્ર ગુજરાતી reminder મોકલો.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#EFEFEF]/55 flex items-start gap-2.5">
              <Package className="w-4 h-4 text-[#315762] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#1B3138]">4. Auto Stock & Live Web+App Sync</div>
                <p className="text-[#647880]">
                  નવો stock આવે ત્યારે <code>+ Stock In</code> કરો. Phone App માં બનાવેલું બિલ તે જ સેકન્ડે Web Dashboard પર પણ update થઈ જશે!
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#EFEFEF]/55 flex items-start gap-2.5">
              <RefreshCw className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#1B3138]">5. Refresh Safe</div>
                <p className="text-[#647880]">
                  બિલ બનાવતી વખતે page refresh થઈ જાય તો પણ પસંદ કરેલી બધી items અને page જેમનું તેમ સચવાયેલું રહેશે.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
