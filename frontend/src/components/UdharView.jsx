import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Copy,
  Download,
  MessageCircle,
  Search,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { downloadCsv } from '../utils/exportCsv';
import { readStorage, writeStorage } from '../utils/storage';
import { formatINR } from '../utils/units';

const UDHAR_STATE_KEY = 'dukanos_udhar_state_v1';

function customerTypeBadge(type, isGu) {
  if (type === 'old') {
    return {
      label: isGu ? 'જૂના' : 'Old',
      className: 'bg-[#F1F3F2] text-[#1B3A3D] border-[#D8DDDA]',
    };
  }
  if (type === 'regular') {
    return {
      label: isGu ? 'રેગ્યુલર' : 'Regular',
      className: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    };
  }
  return {
    label: isGu ? 'નવા' : 'New',
    className: 'bg-[#FFF3ED] text-[#9A3412] border-[#F6CEBA]',
  };
}

export default function UdharView({ customers, shop, onCustomerUpsert, onRefresh }) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const savedState = useRef(readStorage(UDHAR_STATE_KEY, null)).current;
  const [search, setSearch] = useState(savedState?.search || '');
  const [filterMode, setFilterMode] = useState(savedState?.filterMode || 'udhar'); // udhar, all

  useEffect(() => {
    writeStorage(UDHAR_STATE_KEY, { search, filterMode });
  }, [search, filterMode]);

  const [selectedLedger, setSelectedLedger] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [payAmt, setPayAmt] = useState('');
  const [payNote, setPayNote] = useState('Cash received');
  const [copied, setCopied] = useState(false);
  const [showAddCust, setShowAddCust] = useState(false);
  const [showBulkReminder, setShowBulkReminder] = useState(false);
  const [sentIds, setSentIds] = useState({});
  const [custForm, setCustForm] = useState({ name: '', phone: '', customer_type: 'new' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (filterMode === 'udhar' && Number(c.udhar_balance) <= 0) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return c.name.toLowerCase().includes(q) || c.phone.includes(q);
    });
  }, [customers, filterMode, search]);

  const pendingCustomers = useMemo(
    () => customers.filter((c) => Number(c.udhar_balance) > 0),
    [customers]
  );

  const totalPending = useMemo(
    () => customers.reduce((sum, c) => sum + Number(c.udhar_balance || 0), 0),
    [customers]
  );

  const totalSpentAll = useMemo(
    () => customers.reduce((sum, c) => sum + Number(c.total_spent || 0), 0),
    [customers]
  );

  const buildReminderMsg = (cust) =>
    `નમસ્તે ${cust.name} જી,\n` +
    `${shop?.shop_name_gu || 'અમારી દુકાન'} (${shop?.shop_name_en || ''}) તરફથી નમ્ર યાદી: ` +
    `તમારા ખાતામાં હાલમાં ${formatINR(cust.udhar_balance)} બાકી છે. તમને અનુકૂળ સમયે ચુકવણી કરવા વિનંતી. આભાર.`;

  const openLedger = async (cust) => {
    setError('');
    setPayAmt('');
    setLedgerLoading(true);
    setSelectedLedger({
      customer: cust,
      reminder_text: buildReminderMsg(cust),
      transactions: [],
    });
    try {
      const data = await api.getUdharLedger(cust.id);
      setSelectedLedger(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!selectedLedger) return;
    setBusy(true);
    setError('');
    try {
      const payRes = await api.payUdhar(selectedLedger.customer.id, {
        amount: Number(payAmt),
        note: payNote,
      });
      onCustomerUpsert?.({
        id: selectedLedger.customer.id,
        udhar_balance: payRes.new_udhar_balance,
      });
      setSelectedLedger((prev) =>
        prev
          ? {
              ...prev,
              customer: {
                ...prev.customer,
                udhar_balance: payRes.new_udhar_balance,
              },
              transactions: [
                {
                  id: `local-${Date.now()}`,
                  tx_type: 'credit',
                  amount: Number(payAmt),
                  note: payNote || 'Udhar payment collected',
                  created_at: new Date().toISOString(),
                },
                ...(prev.transactions || []),
              ],
            }
          : prev
      );
      setPayAmt('');
      api
        .getUdharLedger(selectedLedger.customer.id)
        .then((refreshed) => setSelectedLedger(refreshed))
        .catch(() => {});
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddCustomer = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await api.createCustomer(custForm);
      onCustomerUpsert?.(created);
      setShowAddCust(false);
      setCustForm({ name: '', phone: '', customer_type: 'new' });
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyReminder = () => {
    if (!selectedLedger?.reminder_text) return;
    navigator.clipboard?.writeText(selectedLedger.reminder_text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportUdharCsv = () => {
    downloadCsv(
      'DukaanOS-Udhar-Khata.csv',
      ['Customer Name', 'Phone', 'Type', 'Pending Udhar (INR)', 'Total Spent (INR)'],
      customers.map((c) => [c.name, c.phone, c.customer_type, c.udhar_balance, c.total_spent])
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] sm:text-[22px] font-semibold text-[#161B1A] tracking-tight leading-tight">
            {isGu ? 'ઉધાર ખાતાવહી' : 'Udhar Khata & Customers'}
          </h1>
          <p className="text-xs text-[#4F5856] mt-0.5">
            {isGu
              ? 'મોબાઇલ નંબર મુજબ બાકી ઉધાર, જમા એન્ટ્રી અને નમ્ર WhatsApp યાદી મોકલો.'
              : 'Track pending credit accounts, record collections, and send polite Gujarati reminders.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportUdharCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#D8DDDA] hover:border-[#1B3A3D] text-xs font-semibold text-[#161B1A] transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#1B3A3D]" />
            <span>{t('exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBulkReminder(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#142326] hover:bg-[#1B3A3D] text-white text-xs font-semibold transition-colors"
          >
            <BellRing className="w-3.5 h-3.5 text-[#F6CEBA]" />
            <span>
              {t('bulkReminders')} ({pendingCustomers.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setShowAddCust(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('addCustomer')}</span>
          </button>
        </div>
      </header>

      {/* Unified Hairline Ledger Strip */}
      <section className="surface-card overflow-hidden grid grid-cols-3 divide-x divide-[#ECEFED]">
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] font-medium text-[#4F5856] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#A16207] shrink-0" />
            <span className="truncate">{t('totalMarketUdhar')}</span>
          </div>
          <div className="text-lg sm:text-[26px] font-semibold text-[#A16207] tabular-nums mt-1 leading-none">
            {formatINR(totalPending)}
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] font-medium text-[#4F5856] truncate">
            {isGu ? 'બાકી ખાતા' : 'Accounts Due'}
          </div>
          <div className="text-lg sm:text-[26px] font-semibold text-[#161B1A] tabular-nums mt-1 leading-none">
            {pendingCustomers.length}
            <span className="text-xs font-normal text-[#6C7573] ml-1">/ {customers.length}</span>
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] font-medium text-[#4F5856] truncate">
            {isGu ? 'કુલ ખરીદી' : 'Lifetime Sales'}
          </div>
          <div className="text-lg sm:text-[26px] font-semibold text-[#161B1A] tabular-nums mt-1 leading-none">
            {formatINR(totalSpentAll)}
          </div>
        </div>
      </section>

      {/* Register Container: Toolbar + Clean Ledger Rows / Table */}
      <section className="surface-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#ECEFED] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-[#6C7573] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchCustomer')}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#F6F7F6] border border-[#E3E6E4] focus:outline-none focus:border-[#C2410C]"
            />
          </div>
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F3F2] border border-[#E3E6E4] text-xs font-medium self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setFilterMode('udhar')}
              className={`px-3 py-1 rounded-md transition-colors tabular-nums ${
                filterMode === 'udhar'
                  ? 'bg-white text-[#161B1A] font-semibold shadow-2xs'
                  : 'text-[#4F5856] hover:text-[#161B1A]'
              }`}
            >
              {isGu ? 'બાકી' : 'Pending'} ({pendingCustomers.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1 rounded-md transition-colors tabular-nums ${
                filterMode === 'all'
                  ? 'bg-white text-[#161B1A] font-semibold shadow-2xs'
                  : 'text-[#4F5856] hover:text-[#161B1A]'
              }`}
            >
              {isGu ? 'બધા' : 'All'} ({customers.length})
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-1.5">
            <Users className="w-5 h-5 text-[#9AA3A0] mx-auto" />
            <div className="text-xs font-semibold text-[#161B1A]">
              {filterMode === 'udhar'
                ? isGu
                  ? 'કોઈ બાકી ઉધાર ખાતું નથી'
                  : 'No pending udhar accounts'
                : isGu
                ? 'કોઈ ગ્રાહક મળ્યો નથી'
                : 'No matching customers'}
            </div>
            <p className="text-[11px] text-[#4F5856]">
              {isGu
                ? 'નવું ઉધાર બિલ બનાવો અથવા ઉપરથી નવો ગ્રાહક ઉમેરો.'
                : 'Create a bill on Udhar or register a customer using the button above.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Compact Ledger Rows */}
            <div className="md:hidden divide-y divide-[#ECEFED]">
              {filtered.map((c) => {
                const hasUdhar = Number(c.udhar_balance) > 0;
                const badge = customerTypeBadge(c.customer_type, isGu);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openLedger(c)}
                    className="w-full text-left px-4 py-3 hover:bg-[#F9FAFA] transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={c.avatar_url}
                        alt={c.name}
                        className="w-10 h-10 rounded-full object-cover border border-[#E3E6E4] shrink-0 bg-[#F1F3F2]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#161B1A] truncate">{c.name}</span>
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${badge.className}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#6C7573] font-mono mt-0.5">{c.phone}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          hasUdhar ? 'text-[#A16207]' : 'text-[#15803D]'
                        }`}
                      >
                        {formatINR(c.udhar_balance)}
                      </div>
                      <div className="text-[10px] font-medium text-[#C2410C] mt-0.5">
                        {hasUdhar ? (isGu ? 'જમા / યાદી →' : 'Collect →') : isGu ? 'ખાતું →' : 'Ledger →'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F9FAFA] border-b border-[#E3E6E4] text-[11px] font-medium text-[#4F5856]">
                    <th className="py-2.5 px-5">{isGu ? 'ગ્રાહક' : 'Customer'}</th>
                    <th className="py-2.5 px-3">{isGu ? 'મોબાઇલ' : 'Phone'}</th>
                    <th className="py-2.5 px-3">{isGu ? 'પ્રકાર' : 'Type'}</th>
                    <th className="py-2.5 px-3 text-right">{isGu ? 'કુલ ખરીદી' : 'Total Spent'}</th>
                    <th className="py-2.5 px-3 text-right">{isGu ? 'બાકી ઉધાર' : 'Pending Udhar'}</th>
                    <th className="py-2.5 px-5 text-right">{isGu ? 'ક્રિયા' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFED]">
                  {filtered.map((c) => {
                    const hasUdhar = Number(c.udhar_balance) > 0;
                    const badge = customerTypeBadge(c.customer_type, isGu);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => openLedger(c)}
                        className="cursor-pointer hover:bg-[#F9FAFA] transition-colors"
                      >
                        <td className="py-2.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={c.avatar_url}
                              alt={c.name}
                              className="w-8 h-8 rounded-full object-cover border border-[#E3E6E4] shrink-0 bg-[#F1F3F2]"
                            />
                            <span className="font-semibold text-[#161B1A]">{c.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#4F5856]">{c.phone}</td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block text-[10px] font-medium px-2 py-0.5 rounded border ${badge.className}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#4F5856]">
                          {formatINR(c.total_spent)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span
                            className={`text-sm font-semibold tabular-nums ${
                              hasUdhar ? 'text-[#A16207]' : 'text-[#15803D]'
                            }`}
                          >
                            {formatINR(c.udhar_balance)}
                          </span>
                        </td>
                        <td className="py-2.5 px-5 text-right">
                          <span className="text-xs font-semibold text-[#C2410C]">
                            {hasUdhar
                              ? isGu
                                ? 'જમા / યાદી →'
                                : 'Collect / Remind →'
                              : isGu
                              ? 'ખાતું જુઓ →'
                              : 'View Khata →'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Bulk Reminder Center Modal */}
      {showBulkReminder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#142326] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#F6CEBA]" />
                <div>
                  <div className="text-sm font-semibold">
                    {isGu ? 'બલ્ક ઉધાર યાદી સેન્ટર' : 'Bulk Udhar Reminder Center'}
                  </div>
                  <div className="text-[11px] text-white/70 tabular-nums">
                    {pendingCustomers.length} {isGu ? 'બાકી ગ્રાહકો' : 'pending customers'}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setShowBulkReminder(false)} className="text-white/75 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-[#ECEFED] text-xs">
              {pendingCustomers.length === 0 ? (
                <div className="p-8 text-center text-[#4F5856]">
                  {isGu ? 'બધા ગ્રાહકોના ખાતા ક્લિયર છે.' : 'All customer accounts are clear.'}
                </div>
              ) : (
                pendingCustomers.map((cust) => {
                  const msg = buildReminderMsg(cust);
                  const waLink = `https://wa.me/91${cust.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(msg)}`;
                  const isSent = Boolean(sentIds[cust.id]);
                  return (
                    <div key={cust.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#161B1A] truncate">{cust.name}</div>
                        <div className="text-[11px] text-[#6C7573] font-mono">{cust.phone}</div>
                        <div className="text-xs font-semibold text-[#A16207] tabular-nums mt-0.5">
                          {formatINR(cust.udhar_balance)}
                        </div>
                      </div>
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setSentIds((prev) => ({ ...prev, [cust.id]: true }))}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                          isSent
                            ? 'bg-[#142326] text-white'
                            : 'bg-[#15803D] hover:bg-[#166534] text-white'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{isSent ? (isGu ? 'મોકલાઈ' : 'Sent') : 'WhatsApp'}</span>
                      </a>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ledger & Soft Reminder Modal */}
      {selectedLedger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#142326] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={selectedLedger.customer.avatar_url}
                  alt={selectedLedger.customer.name}
                  className="w-9 h-9 rounded-full bg-white shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{selectedLedger.customer.name}</div>
                  <div className="text-[11px] text-white/70 font-mono">{selectedLedger.customer.phone}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLedger(null)}
                className="text-white/75 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {error && (
                <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium">
                  {error}
                </div>
              )}

              <div className="border border-[#E3E6E4] bg-[#F9FAFA] rounded-lg p-4 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-medium text-[#4F5856]">
                    {isGu ? 'બાકી ઉધાર રકમ' : 'Remaining Udhar Balance'}
                  </div>
                  <div className="text-2xl font-semibold text-[#A16207] tabular-nums mt-0.5">
                    {formatINR(selectedLedger.customer.udhar_balance)}
                  </div>
                </div>
                {Number(selectedLedger.customer.udhar_balance) <= 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-2.5 py-1 rounded">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {isGu ? 'ક્લિયર' : 'All Clear'}
                  </span>
                )}
              </div>

              {Number(selectedLedger.customer.udhar_balance) > 0 && (
                <>
                  <form onSubmit={handleRecordPayment} className="space-y-2.5 text-xs pt-1">
                    <div className="font-semibold text-[#161B1A]">
                      {isGu ? 'જમા રકમ નોંધો' : 'Record Payment Received'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.01"
                        max={selectedLedger.customer.udhar_balance}
                        required
                        placeholder="Amount ₹"
                        value={payAmt}
                        onChange={(e) => setPayAmt(e.target.value)}
                        className="rounded-lg border border-[#E3E6E4] bg-white px-3 py-2 font-semibold tabular-nums"
                      />
                      <input
                        type="text"
                        placeholder="Note (Cash / UPI)"
                        value={payNote}
                        onChange={(e) => setPayNote(e.target.value)}
                        className="rounded-lg border border-[#E3E6E4] bg-white px-3 py-2"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold transition-colors"
                    >
                      {busy ? 'Saving...' : isGu ? 'પેમેન્ટ જમા કરો' : 'Collect Payment'}
                    </button>
                  </form>

                  <div className="border-t border-[#ECEFED] pt-4 space-y-2.5 text-xs">
                    <div className="font-semibold text-[#161B1A]">
                      {isGu ? 'નમ્ર યાદી મેસેજ (WhatsApp)' : 'Soft Reminder Message'}
                    </div>
                    <p className="text-[#161B1A] whitespace-pre-line leading-relaxed bg-[#F9FAFA] p-3 rounded-lg border border-[#E3E6E4]">
                      {selectedLedger.reminder_text}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={`https://wa.me/91${selectedLedger.customer.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                          selectedLedger.reminder_text
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={async (e) => {
                          const waDirect = window.Capacitor?.Plugins?.WhatsAppDirect;
                          if (waDirect?.sendTextDirect) {
                            e.preventDefault();
                            try {
                              await waDirect.sendTextDirect({
                                phone: selectedLedger.customer.phone,
                                text: selectedLedger.reminder_text,
                              });
                            } catch {
                              // Fallback handled by href
                            }
                          }
                        }}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyReminder}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-white border border-[#D8DDDA] hover:border-[#1B3A3D] font-semibold text-[#161B1A] transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" /> {copied ? (isGu ? 'કોપી થઈ' : 'Copied') : isGu ? 'કોપી કરો' : 'Copy Message'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div className="border-t border-[#ECEFED] pt-4 space-y-2">
                <div className="text-xs font-semibold text-[#161B1A]">
                  {isGu ? 'ખાતાવહી ઇતિહાસ' : 'Khata History'}
                </div>
                {ledgerLoading ? (
                  <div className="text-xs text-[#4F5856] py-3">Loading history...</div>
                ) : selectedLedger.transactions.length === 0 ? (
                  <div className="text-xs text-[#4F5856] py-3">
                    {isGu ? 'હજુ કોઈ વ્યવહાર નોંધાયેલ નથી.' : 'No transactions yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-[#ECEFED] border border-[#E3E6E4] rounded-lg overflow-hidden">
                    {selectedLedger.transactions.map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between px-3 py-2.5 text-xs bg-white">
                        <div>
                          <div className="font-medium text-[#161B1A]">{tx.note}</div>
                          <div className="text-[10px] text-[#6C7573] tabular-nums">
                            {new Date(tx.created_at).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                        <span
                          className={`font-semibold tabular-nums ${
                            tx.tx_type === 'debit' ? 'text-[#A16207]' : 'text-[#15803D]'
                          }`}
                        >
                          {tx.tx_type === 'debit' ? '+' : '−'}
                          {formatINR(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddCust && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={handleAddCustomer}
            className="bg-white rounded-xl max-w-sm w-full border border-[#E3E6E4] shadow-lg overflow-hidden"
          >
            <div className="bg-[#142326] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {isGu ? 'નવો ગ્રાહક ઉમેરો' : 'Register New Customer'}
              </h3>
              <button type="button" onClick={() => setShowAddCust(false)} className="text-white/75 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {error && (
                <div className="p-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
                  {error}
                </div>
              )}
              <div>
                <label className="font-medium text-[#4F5856]">
                  {isGu ? 'ગ્રાહકનું નામ *' : 'Customer Name *'}
                </label>
                <input
                  required
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  placeholder="e.g. Bharatbhai Modi"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">
                  {isGu ? 'મોબાઇલ નંબર *' : 'Mobile Number *'}
                </label>
                <input
                  required
                  type="tel"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  placeholder="e.g. 9825099887"
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-[#4F5856]">
                  {isGu ? 'ગ્રાહકનો પ્રકાર' : 'Customer Type'}
                </label>
                <select
                  value={custForm.customer_type}
                  onChange={(e) => setCustForm({ ...custForm, customer_type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3E6E4] px-3 py-2 bg-white"
                >
                  <option value="new">{isGu ? 'નવા ગ્રાહક' : 'New Customer'}</option>
                  <option value="regular">{isGu ? 'રેગ્યુલર ગ્રાહક' : 'Regular Customer'}</option>
                  <option value="old">{isGu ? 'જૂના ગ્રાહક' : 'Old Customer'}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold transition-colors"
              >
                {busy ? 'Saving...' : isGu ? 'ગ્રાહક સેવ કરો' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
