import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  ShoppingBag,
  Smartphone,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import { api, getAuthToken, hydrateNativeAuthToken, setAuthToken } from './api';
import { LanguageToggle, useLang } from './i18n/LanguageContext';
import AnalyticsView from './components/AnalyticsView';
import AppDownloadView from './components/AppDownloadView';
import CustomerAppDemo from './components/CustomerAppDemo';
import CustomerStorefront from './components/CustomerStorefront';
import DashboardView from './components/DashboardView';
import ExpensesModal from './components/ExpensesModal';
import ForceUpdateModal from './components/ForceUpdateModal';
import OrdersView from './components/OrdersView';
import OwnerAuthScreen from './components/OwnerAuthScreen';
import PosView from './components/PosView';
import ProductsView from './components/ProductsView';
import ProfileView from './components/ProfileView';
import ReceiptModal from './components/ReceiptModal';
import UdharView from './components/UdharView';
import { orderToSaleReceipt } from './utils/billImage';
import { translateErrorMessage } from './utils/friendlyError';
import { readStorage, writeStorage } from './utils/storage';

const NAV_ITEMS = [
  { id: 'dashboard', key: 'navDashboard', label: 'Dashboard', labelGu: 'ડેશબોર્ડ', icon: LayoutDashboard },
  { id: 'pos', key: 'navPos', label: 'Billing & POS', labelGu: 'બિલિંગ', icon: ShoppingBag },
  { id: 'products', key: 'navProducts', label: 'Inventory', labelGu: 'સામાન / સ્ટોક', icon: Package },
  { id: 'udhar', key: 'navUdhar', label: 'Udhar Khata', labelGu: 'ઉધાર ખાતા', icon: Wallet },
  { id: 'orders', key: 'navOrders', label: 'Orders', labelGu: 'ઓર્ડર', icon: ClipboardList },
  { id: 'analytics', key: 'navAnalytics', label: 'Reports', labelGu: 'રિપોર્ટ', icon: BarChart3 },
  { id: 'app-download', key: 'navApp', label: 'Mobile App', labelGu: 'મોબાઇલ એપ', icon: Smartphone },
  { id: 'profile', key: 'navSettings', label: 'Settings', labelGu: 'સેટિંગ્સ', icon: Store },
];

const APP_VERSION_CODE = Number(import.meta.env.VITE_APP_VERSION_CODE || 18);
const APP_VERSION_NAME = import.meta.env.VITE_APP_VERSION_NAME || '1.0.0';
const VALID_TABS = new Set([...NAV_ITEMS.map((n) => n.id), 'customer-demo']);
const ACTIVE_TAB_KEY = 'dukanos_active_tab_v1';
const CACHE_KEY = 'dukanos_bootstrap_cache_v2';

function DukaanSplashOverlay({ shopName, versionName }) {
  return (
    <div className="fixed inset-0 z-[90] bg-[#142326] text-white flex flex-col items-center justify-center px-6 select-none">
      <div className="flex flex-col items-center text-center space-y-4 max-w-xs w-full">
        <div className="w-16 h-16 rounded-xl bg-[#C2410C] flex items-center justify-center shadow-lg">
          <span className="text-3xl font-semibold text-white tracking-tight">D</span>
        </div>
        <div className="space-y-0.5">
          <h1 className="text-2xl font-bold tracking-tight text-white">DukaanOS</h1>
          <p className="text-xs text-white/65">{shopName || 'પટેલ કિરાણા સ્ટોર'}</p>
        </div>
        <div className="w-36 h-1 rounded-full bg-white/15 overflow-hidden">
          <div className="h-full w-2/3 rounded-full bg-[#C2410C] dukan-loading-bar" />
        </div>
      </div>
      <div className="absolute bottom-8 text-[11px] text-white/40 font-medium">
        v{versionName || APP_VERSION_NAME}
      </div>
    </div>
  );
}

function getInitialTab() {
  const hashTab = window.location.hash.replace(/^#\/?/, '').trim();
  if (hashTab === 'barcode') return 'pos';
  if (VALID_TABS.has(hashTab)) return hashTab;
  const saved = readStorage(ACTIVE_TAB_KEY, 'dashboard');
  if (saved === 'barcode') return 'pos';
  return VALID_TABS.has(saved) ? saved : 'dashboard';
}

function readCachedBootstrap() {
  return readStorage(CACHE_KEY, null);
}

function isStandaloneCustomerUrl() {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return (
    path === '/shop' ||
    path === '/store' ||
    path === '/customer' ||
    hash === 'shop' ||
    hash === 'store'
  );
}

export default function App() {
  const [standaloneStore, setStandaloneStore] = useState(isStandaloneCustomerUrl);

  useEffect(() => {
    const syncRoute = () => setStandaloneStore(isStandaloneCustomerUrl());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  if (standaloneStore) {
    return <CustomerStorefront />;
  }

  return <OwnerAdminApp />;
}

function OwnerAdminApp() {
  const { lang, t } = useLang();
  const [authChecking, setAuthChecking] = useState(true);
  const [authStatus, setAuthStatus] = useState(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [nativeAppInfo, setNativeAppInfo] = useState({
    versionCode: APP_VERSION_CODE,
    versionName: APP_VERSION_NAME,
  });

  useEffect(() => {
    const updater = window.Capacitor?.Plugins?.InAppUpdater;
    if (!window.Capacitor?.isNativePlatform?.() || !updater?.getAppInfo) return;
    updater
      .getAppInfo()
      .then((info) => {
        if (info && Number(info.versionCode) > 0) {
          setNativeAppInfo({
            versionCode: Number(info.versionCode),
            versionName: String(info.versionName || APP_VERSION_NAME),
          });
        }
      })
      .catch(() => {});
  }, []);

  const cached = getAuthToken() ? readCachedBootstrap() : null;
  const [tab, setTab] = useState(getInitialTab);
  const [posInitialMode, setPosInitialMode] = useState(() =>
    window.location.hash.replace(/^#\/?/, '').trim() === 'barcode' ? 'scan' : 'catalog'
  );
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

  const [latestSale, setLatestSale] = useState(null);
  const [expensesOpen, setExpensesOpen] = useState(false);

  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  const skipNextAutoRefreshRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setSplashMinHold(false), 200);
    return () => clearTimeout(t);
  }, []);

  const applyBootstrapData = useCallback((data) => {
    if (!data) return;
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
  }, []);

  const upsertProduct = useCallback((prod) => {
    if (!prod?.id) return;
    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.id === prod.id);
      if (idx === -1) return [prod, ...prev];
      const next = [...prev];
      next[idx] = prod;
      return next;
    });
  }, []);

  const upsertCustomer = useCallback((cust) => {
    if (!cust?.id) return;
    setCustomers((prev) => {
      const idx = prev.findIndex((c) => c.id === cust.id);
      if (idx === -1) return [cust, ...prev];
      const next = [...prev];
      next[idx] = { ...prev[idx], ...cust };
      return next;
    });
  }, []);

  const refreshAll = useCallback(async () => {
    if (refreshInFlightRef.current) {
      refreshQueuedRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
    try {
      do {
        refreshQueuedRef.current = false;
        setApiError('');
        setSyncing(true);
        const data = await api.getBootstrap();
        applyBootstrapData(data);
      } while (refreshQueuedRef.current);
    } catch (err) {
      setApiError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      refreshInFlightRef.current = false;
      setInitialLoading(false);
      setSyncing(false);
    }
  }, [applyBootstrapData, lang]);

  const clearSessionLocal = useCallback(() => {
    skipNextAutoRefreshRef.current = false;
    setAuthToken('');
    setAuthenticated(false);
    setShop(null);
    setDashboard(null);
    setAnalytics(null);
    setProducts([]);
    setCustomers([]);
    setOrders([]);
    setExpenses([]);
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const checkAuth = useCallback(async () => {
    setAuthChecking(true);
    try {
      const tok = await hydrateNativeAuthToken();
      const statusPromise = api.getAuthStatus();
      const bootPromise = tok ? api.getBootstrap().catch(() => null) : Promise.resolve(null);
      const st = await statusPromise;
      setAuthStatus(st);
      if (st.configured && st.authenticated) {
        const prefetched = await bootPromise;
        if (prefetched) {
          applyBootstrapData(prefetched);
          setInitialLoading(false);
          skipNextAutoRefreshRef.current = true;
        }
        setAuthenticated(true);
      } else {
        clearSessionLocal();
      }
    } catch (err) {
      setApiError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setAuthChecking(false);
    }
  }, [applyBootstrapData, clearSessionLocal, lang]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const onUnauthorized = () => {
      clearSessionLocal();
      checkAuth();
    };
    window.addEventListener('dukanos:unauthorized', onUnauthorized);
    return () => window.removeEventListener('dukanos:unauthorized', onUnauthorized);
  }, [clearSessionLocal, checkAuth]);

  const handleLogout = async () => {
    try {
      await api.logoutAuth();
    } catch {
      // ignore network error during logout
    }
    clearSessionLocal();
    checkAuth();
  };

  useEffect(() => {
    if (authenticated) {
      if (skipNextAutoRefreshRef.current) {
        skipNextAutoRefreshRef.current = false;
        return;
      }
      refreshAll();
    }
  }, [authenticated, refreshAll]);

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
      if (h === 'barcode') {
        setPosInitialMode('scan');
        setTab('pos');
        writeStorage(ACTIVE_TAB_KEY, 'pos');
        return;
      }
      if (VALID_TABS.has(h)) {
        setTab(h);
        writeStorage(ACTIVE_TAB_KEY, h);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (nextTab) => {
    if (nextTab === 'barcode' || nextTab === 'pos-scan') {
      setPosInitialMode('scan');
      setTab('pos');
      writeStorage(ACTIVE_TAB_KEY, 'pos');
      if (window.location.hash !== '#pos') window.location.hash = 'pos';
      setMobileMenuOpen(false);
      return;
    }
    setTab(nextTab);
    writeStorage(ACTIVE_TAB_KEY, nextTab);
    if (window.location.hash !== `#${nextTab}`) {
      window.location.hash = nextTab;
    }
    setMobileMenuOpen(false);
  };

  const pendingOrdersCount = orders.filter((o) => ['new', 'accepted', 'packing'].includes(o.status)).length;
  const showSplashScreen = splashMinHold || initialLoading;

  const dbEngineLabel =
    health?.database_engine === 'hostinger_mysql'
      ? 'Hostinger MySQL'
      : health?.database_engine === 'tidb_mysql'
      ? 'TiDB Cloud'
      : 'Local SQLite';

  if (authChecking) {
    return (
      <DukaanSplashOverlay
        shopName={authStatus?.shop_name_gu || shop?.shop_name_gu}
        versionName={nativeAppInfo.versionName}
      />
    );
  }

  if (!authenticated) {
    if (apiError && !authStatus) {
      return (
        <div className="min-h-screen bg-[#F6F7F6] flex items-center justify-center p-4">
          <div className="surface-card max-w-sm w-full p-6 text-center space-y-3 text-xs">
            <div className="text-sm font-bold text-[#B91C1C]">
              {lang === 'gu' ? 'કનેક્શનમાં મુશ્કેલી આવી છે' : 'Connection Problem'}
            </div>
            <p className="text-[#4F5856]">{translateErrorMessage(apiError, 0, lang)}</p>
            <button
              type="button"
              onClick={() => {
                setApiError('');
                checkAuth();
              }}
              className="px-4 py-2 rounded-lg bg-[#C2410C] text-white font-semibold"
            >
              {lang === 'gu' ? 'ફરી પ્રયાસ કરો' : 'Try Again'}
            </button>
          </div>
        </div>
      );
    }
    return (
      <OwnerAuthScreen
        authStatus={authStatus}
        onAuthenticated={(username) => {
          setAuthStatus((prev) => ({ ...(prev || {}), configured: true, authenticated: true, username }));
          setAuthenticated(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F6F7F6] text-[#161B1A]">
      {showSplashScreen && (
        <DukaanSplashOverlay shopName={shop?.shop_name_gu} versionName={nativeAppInfo.versionName} />
      )}
      {/* Enterprise Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-[#142326] text-white justify-between p-3.5 border-r border-black/10 z-30">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 px-1.5 pb-3.5 border-b border-white/10">
            <div className="w-8 h-8 rounded-lg bg-[#C2410C] flex items-center justify-center font-semibold text-sm shrink-0">
              D
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm tracking-tight leading-tight truncate">DukaanOS</div>
              <div className="text-[11px] text-white/60 truncate">
                {shop?.shop_name_gu || 'પટેલ કિરાણા સ્ટોર'}
              </div>
            </div>
          </div>

          <nav className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors relative ${
                    active
                      ? 'bg-[#C2410C] text-white font-semibold'
                      : 'text-white/75 hover:bg-white/10 hover:text-white font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t(item.key, item.label)}</span>
                  </span>
                  {item.id === 'orders' && pendingOrdersCount > 0 ? (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                        active ? 'bg-white text-[#C2410C]' : 'bg-[#C2410C] text-white'
                      }`}
                    >
                      {pendingOrdersCount}
                    </span>
                  ) : lang === 'en' ? (
                    <span className={`text-[10px] ${active ? 'text-white/85' : 'text-white/40'}`}>
                      {item.labelGu}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="pt-3 border-t border-white/10 space-y-1">
            <button
              onClick={() => navigate('customer-demo')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                tab === 'customer-demo'
                  ? 'bg-white text-[#142326] font-semibold'
                  : 'text-white/75 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>{t('customerStore')}</span>
              </span>
              <span className="text-[11px] opacity-60">→</span>
            </button>

            <button
              onClick={() => setExpensesOpen(true)}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium text-white/75 hover:bg-white/8 hover:text-white transition"
            >
              <span className="flex items-center gap-2.5">
                <Receipt className="w-4 h-4 shrink-0" />
                <span>{t('expenses')}</span>
              </span>
            </button>
          </div>
        </div>

        {/* Language Switch + Clean System Status Footer + Logout */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] text-white/55 font-medium">{t('languageLabel')}</span>
            <LanguageToggle variant="dark" compact={true} />
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-white/75 hover:bg-[#B91C1C]/20 hover:text-[#FCA5A5] transition"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{t('signOut')}</span>
          </button>
          <div className="px-2.5 py-2 rounded-lg bg-black/20 border border-white/8 text-[11px] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />
              <span className="text-white/80 truncate font-medium">{dbEngineLabel}</span>
            </div>
            <span className="text-[10px] text-white/45 font-mono shrink-0">
              v{nativeAppInfo.versionName || APP_VERSION_NAME}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden bg-[#142326] text-white px-3.5 py-2.5 flex items-center justify-between sticky top-0 z-30 border-b border-black/10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#C2410C] flex items-center justify-center font-semibold text-xs shrink-0">
            D
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight">DukaanOS</div>
            <div className="text-[10px] text-white/60 leading-tight truncate">{shop?.shop_name_gu || 'Patel Kirana'}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <LanguageToggle variant="dark" compact={true} />
          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-1.5 rounded-md bg-white/10">
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#121F22] text-white px-3 py-2.5 space-y-0.5 border-b border-white/10 z-20">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                  tab === item.id ? 'bg-[#C2410C] text-white font-semibold' : 'text-white/80'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{t(item.key, item.label)}</span>
                </span>
                {lang === 'en' && <span className="text-[10px] opacity-65">{item.labelGu}</span>}
              </button>
            );
          })}
          <button
            onClick={() => navigate('customer-demo')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-white/80"
          >
            <span className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4" />
              <span>{t('customerStore')}</span>
            </span>
          </button>
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              setExpensesOpen(true);
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-white/80"
          >
            <span className="flex items-center gap-2.5">
              <Receipt className="w-4 h-4" />
              <span>{t('expenses')}</span>
            </span>
          </button>
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              handleLogout();
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#FCA5A5]"
          >
            <span className="flex items-center gap-2.5">
              <LogOut className="w-4 h-4" />
              <span>{t('signOut')}</span>
            </span>
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-60 pb-24 lg:pb-8">
        <div className="max-w-7xl mx-auto px-3 py-3.5 sm:p-6 space-y-4">
          {syncing && !initialLoading && (
            <div className="fixed bottom-16 lg:bottom-4 right-4 z-40 bg-[#1B3A3D] text-white text-[11px] font-semibold px-3 py-1.5 rounded-full shadow-md flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#C2410C]" />
              <span>Syncing...</span>
            </div>
          )}
          {apiError && (
            <div className="bg-[#FEF2F2] border border-[#B91C1C]/30 text-[#B91C1C] rounded-xl p-4 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>{translateErrorMessage(apiError, 0, lang)}</span>
              <button onClick={refreshAll} className="px-3 py-1.5 rounded-lg bg-[#B91C1C] text-white font-bold">
                {lang === 'gu' ? 'ફરી પ્રયાસ કરો' : 'Try Again'}
              </button>
            </div>
          )}

          {tab === 'dashboard' && (
            <DashboardView
              data={dashboard}
              products={products}
              analytics={analytics}
              shop={shop}
              onNavigate={navigate}
              onOpenExpenses={() => setExpensesOpen(true)}
              onOrderSynced={handleOrderSynced}
              onSaleCompleted={handleSaleCompleted}
              onProductUpsert={upsertProduct}
              onRefresh={refreshAll}
            />
          )}
          {tab === 'pos' && (
            <PosView
              products={products}
              customers={customers}
              shop={shop}
              initialMode={posInitialMode}
              onModeConsumed={() => setPosInitialMode('catalog')}
              onSaleCompleted={handleSaleCompleted}
              onProductUpsert={upsertProduct}
              onRefresh={refreshAll}
            />
          )}
          {tab === 'products' && (
            <ProductsView products={products} onProductUpsert={upsertProduct} onRefresh={refreshAll} />
          )}
          {tab === 'udhar' && (
            <UdharView
              customers={customers}
              shop={shop}
              onCustomerUpsert={upsertCustomer}
              onRefresh={refreshAll}
            />
          )}
          {tab === 'orders' && (
            <OrdersView
              orders={orders}
              products={products}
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

      {/* Mobile Bottom Quick Bar (5 clean tabs) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-[#E3E6E4] flex items-center justify-around py-1.5 px-1 z-30">
        {[
          { id: 'dashboard', key: 'mobHome', icon: LayoutDashboard },
          { id: 'pos', key: 'mobBill', icon: ShoppingBag },
          { id: 'udhar', key: 'mobUdhar', icon: Wallet },
          { id: 'orders', key: 'mobOrders', icon: ClipboardList },
          { id: 'products', key: 'mobStock', icon: Package },
        ].map((m) => {
          const Icon = m.icon;
          const active = tab === m.id;
          return (
            <button
              key={m.id}
              onClick={() => navigate(m.id)}
              className={`flex flex-col items-center gap-0.5 text-[10px] font-bold px-2 py-1 rounded-lg ${
                active ? 'text-[#C2410C]' : 'text-[#4F5856]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t(m.key)}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <ReceiptModal sale={latestSale} shop={shop} onClose={() => setLatestSale(null)} />
      <ExpensesModal
        isOpen={expensesOpen}
        expenses={expenses}
        dashboard={dashboard}
        onClose={() => setExpensesOpen(false)}
        onRefresh={refreshAll}
      />
      <ForceUpdateModal
        currentVersionCode={nativeAppInfo.versionCode}
        currentVersionName={nativeAppInfo.versionName}
        appVersion={appVersion}
      />
    </div>
  );
}
