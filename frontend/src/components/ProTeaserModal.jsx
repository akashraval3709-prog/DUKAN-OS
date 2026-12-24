import React from 'react';
import { Lock, ListChecks, X, CheckCircle2 } from 'lucide-react';

export default function ProTeaserModal({ feature, onClose }) {
  if (!feature) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="bg-white rounded-xl max-w-md w-full border border-[#E3E6E4] shadow-lg overflow-hidden animate-in">
        <div className="bg-[#1B3A3D] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#C2410C] flex items-center justify-center">
              <Lock className="w-4 h-4 text-white" />
            </span>
            <div>
              <div className="text-[11px] font-medium text-white/75">DukaanOS Full Version</div>
              <h3 className="text-sm font-semibold">{feature.title}</h3>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white p-1 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#161B1A] leading-relaxed">{feature.description}</p>

          <div className="bg-[#FFF3ED] border border-[#C2410C]/25 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C2410C]">
              <ListChecks className="w-3.5 h-3.5" />
              <span>Full Version માં શું મળશે (Included in Full Build)</span>
            </div>
            <ul className="space-y-1.5 text-xs text-[#161B1A]">
              {(feature.bullets || [
                'Zero manual work — 100% automated shop sync',
                'Official WhatsApp Business API receipt image & auto reminders',
                'Live UPI & Card POS payment verification',
              ]).map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#1B3A3D] hover:bg-[#142326] text-white transition-colors"
            >
              Back to Demo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
