import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Package,
  Receipt,
  ScanBarcode,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import { api } from './api';
import AnalyticsView from './components/AnalyticsView';
import AppDownloadView from './components/AppDownloadView';
import BarcodeBillingView from './components/BarcodeBillingView';
import CustomerAppDemo from './components/CustomerAppDemo';
import DashboardView from './components/DashboardView';
import ExpensesModal from './components/ExpensesModal';
import ForceUpdateModal from './components/ForceUpdateModal';
import OrdersView from './components/OrdersView';
import PosView from './components/PosView';
import ProductsView from './components/ProductsView';
import ProfileView from './components/ProfileView';
import ReceiptModal from './components/ReceiptModal';
import UdharView from './components/UdharView';
import { orderToSaleReceipt } from './utils/billImage';
import { readStorage, writeStorage } from './utils/storage';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', labelGu: 'ડેશબોર્ડ', icon: LayoutDashboard },
  { id: 'pos', label: 'New Bill (POS)', labelGu: 'બિલિંગ', icon: ShoppingBag },
  { id: 'products', label: 'Products & Stock', labelGu: 'વસ્તુઓ / સ્ટોક', icon: Package },
  { id: 'udhar', label: 'Udhar List', labelGu: 'ઉધાર લિસ્ટ', icon: Wallet },
  { id: 'orders', label: 'Order List', labelGu: 'ઓર્ડર લિસ્ટ', icon: ClipboardList },
  { id: 'analytics', label: 'Demand & Sales', labelGu: 'વેચાણ / માંગ', icon: BarChart3 },
  { id: 'app-download', label: 'Download App', labelGu: 'એપ ડાઉનલોડ', icon: Smartphone },
  { id: 'profile', label: 'Shop Profile', labelGu: 'પ્રોફાઇલ', icon: Store },
];

const APP_VERSION_CODE = Number(import.meta.env.VITE_APP_VERSION_CODE || 7);
const VALID_TABS = new Set([...NAV_ITEMS.map((n) => n.id), 'barcode', 'customer-demo']);
const ACTIVE_TAB_KEY = 'dukanos_active_tab_v1';
const CACHE_KEY = 'dukanos_bootstrap_cache_v2';

function DukaanSplashOverlay({ shopName }) {
  return (
    <div className="fixed inset-0 z-[90] bg-gradient-to-b from-[#315762] via-[#284952] to-[#1E3940] text-white flex flex-col items-center justify-between px-6 py-12 select-none">
      <div className="text-[11px] font-bold tracking-widest uppercase text-[#FDBA74]/80">
        Smart Kirana &amp; Grocery OS
      </div>

      <div className="flex flex-col items-center text-center space-y-5 max-w-xs w-full">
        {/* Branded DukaanOS Emblem */}
        <div className="relative">
          <div className="w-24 h-24 rounded-3xl bg-[#24424B] shadow-2xl border border-white/15 flex items-center justify-center p-2">
            <div className="w-full h-full rounded-2xl bg-[#E9631A] flex flex-col items-center justify-center relative overflow-hidden shadow-inner">
              <div className="absolute top-1.5 inset-x-2.5 h-2 rounded-full bg-[#FDBA74]" />
              <span className="text-4xl font-extrabold text-white mt-2 tracking-tight">D</span>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Dukaan<span className="text-[#FDBA74]">OS</span>
          </h1>
          <p className="text-xs text-white/75 font-medium">
            {shopName || 'પટેલ કિરાણા સ્ટોર'} · Billing, Stock &amp; Udhar
          </p>
        </div>

        {/* Animated App Loading Line */}
        <div className="w-full max-w-[220px] space-y-2 pt-2">
          <div className="h-1.5 w-full rounded-full bg-[#1B3138] overflow-hidden border border-white/10">
            <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-[#E9631A] via-[#FDBA74] to-[#E9631A] dukan-loading-bar" />
          </div>
          <div className="text-[11px] font-semibold text-white/70 tracking-wide">
            App loading... સ્ટોર ડેટા લોડ થઈ રહ્યો છે
          </div>
        </div>
      </div>

      <div className="text-[10px] text-white/45 font-medium">
        v2.4.1 · Secure Cloud Sync
      </div>
    </div>
  );
}

function getInitialTab() {
  const hashTab = window.location.hash.replace(/^#\/?/, '').trim();
  if (VALID_TABS.has(hashTab)) return hashTab;
  const saved = readStorage(ACTIVE_TAB_KEY, 'dashboard');
  return VALID_TABS.has(saved) ? saved : 'dashboard';
}

function readCachedBootstrap() {
  return readStorage(CACHE_KEY, null);
}

export default function App() {
  const cached = readCachedBootstrap();
  const [tab, setTab] = useState(getInitialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [shop, setShop] = useState(cached?.shop || null);
  const [health, setHealth] = useState(cached?.health || null);
  const [appVersion, setAppVersion] = useState(cached?.app_version || null);
  const [dashboard, setDashboard] = useState(cached?.dashboard || null);
  const [analytics, setAnalytics] = useState(cached?.analytics || null);
  const [products, setProducts] = useState(cached?.products || []);
  const [customers, setCustomers] = useState(cached?.customers || []);
  const [orders, setOrders] = useState(cached?.orders || []);
  const [expenses, setExpenses] = useState(cached?.expenses || []);
  const [initialLoading, setInitialLoading] = useState(!cached);
  const [splashMinHold, setSplashMinHold] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSplashMinHold(false), 950);
    return () => clearTimeout(t);
  }, []);

  const [latestSale, setLatestSale] = useState(null);
  const [expensesOpen, setExpensesOpen] = useState(false);

  const refreshAll = useCallback(async () => {
    try {
      setApiError('');
      setSyncing(true);
      const data = await api.getBootstrap();
      setShop(data.shop);
      setHealth(data.health);
      if (data.app_version) setAppVersion(data.app_version);
      setDashboard(data.dashboard);
      setAnalytics(data.analytics);
      setProducts(data.products || []);
      setCustomers(data.customers || []);
      setOrders(data.orders || []);
      setExpenses(data.expenses || []);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
    } catch (err) {
      setApiError(err.message || 'Cannot connect to DukaanOS Backend API.');
    } finally {
      setInitialLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleSaleCompleted = (sale) => {
    setLatestSale(sale);
    refreshAll();
  };

  const handleOptimisticOrderUpdate = (updatedOrder) => {
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
  };

  const handleOrderSynced = (updatedOrder) => {
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    refreshAll();
  };

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace(/^#\/?/, '').trim();
      if (VALID_TABS.has(h)) {
        setTab(h);
        writeStorage(ACTIVE_TAB_KEY, h);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (nextTab) => {
    setTab(nextTab);
    writeStorage(ACTIVE_TAB_KEY, nextTab);
    if (window.location.hash !== `#${nextTab}`) {
      window.location.hash = nextTab;
    }
    setMobileMenuOpen(false);
  };

  const pendingOrdersCount = orders.filter((o) => ['new', 'accepted', 'packing'].includes(o.status)).length;
  const showSplashScreen = splashMinHold || initialLoading;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#EFEFEF] text-[#1B3138]">
      {showSplashScreen && <DukaanSplashOverlay shopName={shop?.shop_name_gu} />}
      {/* Desktop Sidebar (#315762 Dark Slate) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#315762] text-white justify-between p-4 shadow-xl z-30">
        <div className="space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-white/15">
            <div className="w-10 h-10 rounded-xl bg-[#E9631A] flex items-center justify-center font-extrabold text-lg shadow-md">
              D
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm tracking-tight truncate">
                DukaanOS <span className="text-[#86EFAC] text-[10px] font-bold">FULL</span>
              </div>
              <div className="text-[11px] text-white/75 truncate">
                {shop?.shop_name_gu || 'પટેલ કિરાણા સ્ટોર'}
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                    active
                      ? 'bg-[#E9631A] text-white shadow-sm'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'orders' && pendingOrdersCount > 0 ? (
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                        active ? 'bg-white text-[#E9631A]' : 'bg-[#E9631A] text-white'
                      }`}
                    >
                      {pendingOrdersCount}
                    </span>
                  ) : (
                    <span className="text-[10px] text-white/55">{item.labelGu}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t border-white/15 space-y-2">
            <button
              onClick={() => navigate('customer-demo')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                tab === 'customer-demo'
                  ? 'bg-white text-[#315762] border-white'
                  : 'bg-[#24424B] text-[#FDBA74] border-white/10 hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-2">
                <Smartphone className="w-4 h-4" />
                <span>Customer App</span>
              </span>
              <span>→</span>
            </button>

            <button
              onClick={() => setExpensesOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold bg-[#24424B]/80 text-white/90 hover:bg-white/10 transition"
            >
              <span className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#86EFAC]" />
                <span>Daily Expenses</span>
              </span>
              <span className="text-[10px] text-[#86EFAC]">Active</span>
            </button>

            <button
              onClick={() => navigate('barcode')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                tab === 'barcode'
                  ? 'bg-[#E9631A] text-white border-[#E9631A] shadow-md'
                  : 'bg-[#1F3A42] text-white border-[#FDBA74]/30 hover:bg-[#24424B]'
              }`}
            >
              <span className="flex items-center gap-2">
                <ScanBarcode className={`w-4 h-4 ${tab === 'barcode' ? 'text-white' : 'text-[#FDBA74]'}`} />
                <span>Barcode Billing</span>
              </span>
              <span
                className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full uppercase ${
                  tab === 'barcode' ? 'bg-white text-[#E9631A]' : 'bg-[#E9631A] text-white'
                }`}
              >
                New
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Active Suite Badge */}
        <div className="text-left bg-[#24424B] rounded-2xl p-3.5 border border-white/10 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#86EFAC] flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> All Features Active
            </span>
            <span className="text-[10px] bg-[#15803D] px-2 py-0.5 rounded-full font-bold">Live</span>
          </div>
          <p className="text-[11px] text-white/75 leading-snug">
            Voice Bill, Barcode, Live UPI QR, PNG Share, Expenses & Reorder Planner unlocked!
          </p>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden bg-[#315762] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#E9631A] flex items-center justify-center font-extrabold text-sm">
            D
          </div>
          <div>
            <div className="text-sm font-extrabold leading-tight">DukaanOS</div>
            <div className="text-[10px] text-white/75">{shop?.shop_name_gu || 'Patel Kirana'}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('customer-demo')}
            className="px-2.5 py-1.5 rounded-lg bg-[#E9631A] text-white text-[11px] font-bold flex items-center gap-1"
          >
            <Smartphone className="w-3.5 h-3.5" /> Customer App
          </button>
          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-1.5 rounded-lg bg-white/10">
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#24424B] text-white px-4 py-3 space-y-1 border-b border-white/10 z-20">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold ${
                  tab === item.id ? 'bg-[#E9631A] text-white' : 'text-white/85'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                <span className="text-[10px] opacity-75">{item.labelGu}</span>
              </button>
            );
          })}
          <button
            onClick={() => navigate('barcode')}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold ${
              tab === 'barcode' ? 'bg-[#E9631A] text-white' : 'text-[#FDBA74] bg-white/5'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ScanBarcode className="w-4 h-4" />
              <span>Barcode Billing</span>
            </span>
            <span className="text-[10px] opacity-85">બારકોડ બિલ</span>
          </button>
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              setExpensesOpen(true);
            }}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-[#86EFAC]"
          >
            <span className="flex items-center gap-2.5">
              <Receipt className="w-4 h-4" />
              <span>Daily Expenses & CA Report</span>
            </span>
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-20 lg:pb-8">
        <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
          {syncing && !initialLoading && (
            <div className="fixed bottom-16 lg:bottom-4 right-4 z-40 bg-[#315762] text-white text-[11px] font-semibold px-3 py-1.5 rounded-full shadow-md flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#E9631A] animate-pulse" />
              <span>Syncing...</span>
            </div>
          )}
          {apiError && (
            <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] rounded-2xl p-4 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Backend Connection Issue:</strong> {apiError}
              </span>
              <button onClick={refreshAll} className="px-3 py-1.5 rounded-lg bg-[#DC2626] text-white font-bold">
                Retry
              </button>
            </div>
          )}

          {tab === 'dashboard' && (
            <DashboardView data={dashboard} onNavigate={navigate} onOpenExpenses={() => setExpensesOpen(true)} />
          )}
          {tab === 'pos' && (
            <PosView products={products} customers={customers} shop={shop} onSaleCompleted={handleSaleCompleted} />
          )}
          {tab === 'barcode' && (
            <BarcodeBillingView
              products={products}
              customers={customers}
              shop={shop}
              onSaleCompleted={handleSaleCompleted}
              onRefresh={refreshAll}
            />
          )}
          {tab === 'products' && <ProductsView products={products} onRefresh={refreshAll} />}
          {tab === 'udhar' && <UdharView customers={customers} shop={shop} onRefresh={refreshAll} />}
          {tab === 'orders' && (
            <OrdersView
              orders={orders}
              shop={shop}
              onOptimisticOrderUpdate={handleOptimisticOrderUpdate}
              onOrderSynced={handleOrderSynced}
              onOrderCompletedWithSale={handleSaleCompleted}
              onOpenCustomerDemo={() => navigate('customer-demo')}
              onOpenOrderBill={(ord) => setLatestSale(orderToSaleReceipt(ord, shop))}
            />
          )}
          {tab === 'analytics' && <AnalyticsView analytics={analytics} />}
          {tab === 'app-download' && <AppDownloadView appVersion={appVersion} />}
          {tab === 'customer-demo' && (
            <CustomerAppDemo
              shop={shop}
              products={products}
              customers={customers}
              orders={orders}
              onOrderPlaced={refreshAll}
              onBackToOwner={() => navigate('orders')}
            />
          )}
          {tab === 'profile' && (
            <ProfileView
              shop={shop}
              health={health}
              products={products}
              customers={customers}
              onRefresh={refreshAll}
              onOpenExpenses={() => setExpensesOpen(true)}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Quick Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-[#E2E6E8] flex items-center justify-around py-2 px-1 z-30">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
          { id: 'pos', label: 'POS', icon: ShoppingBag },
          { id: 'barcode', label: 'Scan', icon: ScanBarcode },
          { id: 'udhar', label: 'Udhar', icon: Wallet },
          { id: 'orders', label: 'Orders', icon: ClipboardList },
          { id: 'products', label: 'Stock', icon: Package },
        ].map((m) => {
          const Icon = m.icon;
          const active = tab === m.id;
          return (
            <button
              key={m.id}
              onClick={() => navigate(m.id)}
              className={`flex flex-col items-center gap-0.5 text-[10px] font-bold px-2 py-1 rounded-lg ${
                active ? 'text-[#E9631A]' : 'text-[#647880]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <ReceiptModal sale={latestSale} onClose={() => setLatestSale(null)} />
      <ExpensesModal
        isOpen={expensesOpen}
        expenses={expenses}
        dashboard={dashboard}
        onClose={() => setExpensesOpen(false)}
        onRefresh={refreshAll}
      />
      <ForceUpdateModal currentVersionCode={APP_VERSION_CODE} appVersion={appVersion} />
    </div>
  );
}
