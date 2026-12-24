import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, CheckCircle2, Copy, Download, MessageCircle, Search, UserPlus, Wallet, X } from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { downloadCsv } from '../utils/exportCsv';
import { readStorage, writeStorage } from '../utils/storage';
import { formatINR } from '../utils/units';

const UDHAR_STATE_KEY = 'dukanos_udhar_state_v1';

export default function UdharView({ customers, shop, onCustomerUpsert, onRefresh }) {
  const { t } = useLang();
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

  const buildReminderMsg = (cust) =>
    `નમસ્તે ${cust.name} જી 🙏,\n` +
    `${shop?.shop_name_gu || 'અમારી દુકાન'} (${shop?.shop_name_en || ''}) તરફથી નમ્ર યાદી: ` +
    `તમારા ખાતામાં હાલમાં ${formatINR(cust.udhar_balance)} બાકી છે. તમને અનુકૂળ સમયે ચુકવણી કરવા વિનંતી. આભાર!`;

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#161B1A]">
            Udhar Khata & Customers <span className="text-sm font-medium text-[#4F5856]">· ઉધાર ખાતાવહી</span>
          </h1>
          <p className="text-xs text-[#4F5856]">
            Track pending credit by mobile number, collect payments, and send bulk polite Gujarati reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportUdharCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E3E6E4] hover:border-[#1B3A3D] text-xs font-semibold text-[#1B3A3D]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('exportCsv')}</span>
          </button>
          <button
            onClick={() => setShowBulkReminder(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF3ED] border border-[#C2410C]/35 hover:bg-[#FCE7DC] text-xs font-bold text-[#C2410C]"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>{t('bulkReminders')} ({pendingCustomers.length})</span>
          </button>
          <button
            onClick={() => {
              setError('');
              setShowAddCust(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-bold shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t('addCustomer')}</span>
          </button>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="bg-[#142326] text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#C2410C] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-[11px] text-white/70">{t('totalMarketUdhar')}</div>
            <div className="text-2xl font-semibold tabular-nums">{formatINR(totalPending)}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 text-xs">
          <button
            onClick={() => setFilterMode('udhar')}
            className={`px-3 py-2 rounded-lg font-semibold transition ${
              filterMode === 'udhar' ? 'bg-[#C2410C] text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
            }`}
          >
            Pending ({pendingCustomers.length})
          </button>
          <button
            onClick={() => setFilterMode('all')}
            className={`px-3 py-2 rounded-lg font-semibold transition ${
              filterMode === 'all' ? 'bg-[#C2410C] text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
            }`}
          >
            All ({customers.length})
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white rounded-2xl p-3 border border-[#E3E6E4]">
        <div className="relative">
          <Search className="w-4 h-4 text-[#4F5856] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchCustomer')}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#F1F3F2]/70 border border-[#E3E6E4] focus:outline-none focus:border-[#C2410C]"
          />
        </div>
      </div>

      {/* Customer Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3 bg-white rounded-2xl border border-[#E3E6E4] p-8 text-center text-xs text-[#4F5856]">
            No {filterMode === 'udhar' ? 'pending udhar accounts' : 'customers'} yet. Create a bill on Udhar or click{' '}
            <strong>"Add Customer"</strong>!
          </div>
        ) : null}
        {filtered.map((c) => {
          const hasUdhar = Number(c.udhar_balance) > 0;
          return (
            <div
              key={c.id}
              onClick={() => openLedger(c)}
              className="cursor-pointer bg-white hover:border-[#C2410C] rounded-2xl p-4 border border-[#E3E6E4] shadow-2xs transition flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={c.avatar_url}
                    alt={c.name}
                    className="w-12 h-12 rounded-full object-cover ring-2 ring-[#F1F3F2] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#161B1A] truncate">{c.name}</div>
                    <div className="text-xs text-[#4F5856] font-mono">{c.phone}</div>
                    <span
                      className={`inline-block mt-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        c.customer_type === 'old'
                          ? 'bg-[#F1F3F2] text-[#1B3A3D]'
                          : c.customer_type === 'regular'
                          ? 'bg-[#ECFDF5] text-[#15803D]'
                          : 'bg-[#FFF3ED] text-[#C2410C]'
                      }`}
                    >
                      {c.customer_type} customer
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[11px] text-[#4F5856]">Udhar</div>
                  <div
                    className={`text-lg font-semibold tabular-nums ${
                      hasUdhar ? 'text-[#A16207]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatINR(c.udhar_balance)}
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#F1F3F2] flex items-center justify-between text-xs">
                <span className="text-[#4F5856]">Total Spent: {formatINR(c.total_spent)}</span>
                <span className="font-bold text-[#C2410C]">
                  {hasUdhar ? 'Remind / Collect →' : 'View Khata →'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bulk Reminder Center Modal */}
      {showBulkReminder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55  p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#1B3A3D] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#F6CEBA]" />
                <div>
                  <div className="text-sm font-bold">Bulk Udhar Soft Reminder Center</div>
                  <div className="text-[11px] text-white/75">{pendingCustomers.length} pending customers</div>
                </div>
              </div>
              <button onClick={() => setShowBulkReminder(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {pendingCustomers.length === 0 ? (
                <div className="p-6 text-center text-[#4F5856] bg-[#F1F3F2]/60 rounded-xl">
                  All customer accounts are clear! No pending udhar right now.
                </div>
              ) : (
                pendingCustomers.map((cust) => {
                  const msg = buildReminderMsg(cust);
                  const waLink = `https://wa.me/91${cust.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(msg)}`;
                  const isSent = Boolean(sentIds[cust.id]);
                  return (
                    <div
                      key={cust.id}
                      className="p-3 rounded-xl bg-[#F1F3F2]/60 border border-[#E3E6E4] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#161B1A] truncate">{cust.name}</div>
                        <div className="text-[11px] text-[#4F5856] font-mono">{cust.phone}</div>
                        <div className="text-xs font-semibold text-[#A16207] mt-0.5">{formatINR(cust.udhar_balance)}</div>
                      </div>
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setSentIds((prev) => ({ ...prev, [cust.id]: true }))}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold shrink-0 ${
                          isSent ? 'bg-[#1B3A3D] text-white' : 'bg-[#15803D] hover:bg-[#166534] text-white'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{isSent ? 'Sent ✓' : 'Send WhatsApp'}</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55  p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E3E6E4] shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#1B3A3D] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img
                  src={selectedLedger.customer.avatar_url}
                  alt={selectedLedger.customer.name}
                  className="w-10 h-10 rounded-full bg-white"
                />
                <div>
                  <div className="text-sm font-bold">{selectedLedger.customer.name}</div>
                  <div className="text-[11px] text-white/75 font-mono">{selectedLedger.customer.phone}</div>
                </div>
              </div>
              <button onClick={() => setSelectedLedger(null)} className="text-white/75 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {error && <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold">{error}</div>}

              <div className="bg-[#FEFCE8] border border-[#A16207]/30 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#92400E]">Remaining Udhar Balance</div>
                  <div className="text-2xl font-semibold text-[#A16207] tabular-nums">
                    {formatINR(selectedLedger.customer.udhar_balance)}
                  </div>
                </div>
                {Number(selectedLedger.customer.udhar_balance) <= 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#15803D] bg-[#ECFDF5] px-3 py-1.5 rounded-full">
                    <CheckCircle2 className="w-4 h-4" /> All Clear
                  </span>
                )}
              </div>

              {Number(selectedLedger.customer.udhar_balance) > 0 && (
                <>
                  <form onSubmit={handleRecordPayment} className="bg-[#F1F3F2]/60 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="font-bold text-[#161B1A]">Record Payment Received (જમા કરો)</div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.01"
                        max={selectedLedger.customer.udhar_balance}
                        required
                        placeholder="Amount ₹"
                        value={payAmt}
                        onChange={(e) => setPayAmt(e.target.value)}
                        className="rounded-lg border border-[#E3E6E4] bg-white px-3 py-2 font-bold"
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
                      className="w-full py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-bold transition"
                    >
                      {busy ? 'Saving...' : 'Collect Payment'}
                    </button>
                  </form>

                  <div className="bg-[#FFF3ED]/70 border border-[#C2410C]/25 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="font-bold text-[#C2410C]">🙏 Soft Reminder Message (નમ્ર યાદી મેસેજ)</div>
                    <p className="text-[#161B1A] whitespace-pre-line leading-relaxed bg-white p-2.5 rounded-lg border border-[#E3E6E4]">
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
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#15803D] text-white font-bold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> Send WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyReminder}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-white border border-[#E3E6E4] font-bold text-[#1B3A3D]"
                      >
                        <Copy className="w-3.5 h-3.5" /> {copied ? 'Copied!' : 'Copy Message'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-2">
                <div className="text-xs font-bold text-[#161B1A]">Khata History</div>
                {ledgerLoading ? (
                  <div className="text-xs text-[#4F5856] py-3">Loading history...</div>
                ) : selectedLedger.transactions.length === 0 ? (
                  <div className="text-xs text-[#4F5856] py-3">No transactions yet.</div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedLedger.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-[#F1F3F2]/55 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#161B1A]">{tx.note}</div>
                          <div className="text-[10px] text-[#4F5856]">
                            {new Date(tx.created_at).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                        <span
                          className={`font-semibold tabular-nums ${
                            tx.tx_type === 'debit' ? 'text-[#A16207]' : 'text-[#15803D]'
                          }`}
                        >
                          {tx.tx_type === 'debit' ? '+' : '-'}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55  p-4">
          <form
            onSubmit={handleAddCustomer}
            className="bg-white rounded-2xl max-w-sm w-full border border-[#E3E6E4] shadow-lg overflow-hidden"
          >
            <div className="bg-[#1B3A3D] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold">Register New Customer</h3>
              <button type="button" onClick={() => setShowAddCust(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {error && <div className="p-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-semibold">{error}</div>}
              <div>
                <label className="font-semibold text-[#4F5856]">Customer Name *</label>
                <input
                  required
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  placeholder="e.g. Bharatbhai Modi"
                  className="mt-1 w-full rounded-xl border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-[#4F5856]">Mobile Number *</label>
                <input
                  required
                  type="tel"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  placeholder="e.g. 9825099887"
                  className="mt-1 w-full rounded-xl border border-[#E3E6E4] px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-[#4F5856]">Customer Type</label>
                <select
                  value={custForm.customer_type}
                  onChange={(e) => setCustForm({ ...custForm, customer_type: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E3E6E4] px-3 py-2 bg-white"
                >
                  <option value="new">New Customer</option>
                  <option value="regular">Regular Customer</option>
                  <option value="old">Old Customer</option>
                </select>
              </div>
              <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-[#C2410C] text-white font-bold">
                {busy ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
