import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const LANG_KEY = 'dukanos_lang_v1';

const DICT = {
  en: {
    // Common
    appName: 'DukaanOS',
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',
    clear: 'Clear',
    search: 'Search',
    retry: 'Retry',
    back: 'Back',
    open: 'Open',
    edit: 'Edit',
    loading: 'Loading...',
    syncing: 'Syncing...',
    all: 'All',
    items: 'items',
    total: 'Total',
    status: 'Status',
    actions: 'Actions',
    phone: 'Phone',
    name: 'Name',
    signOut: 'Sign Out',
    downloadApk: 'Android APK',
    customerStore: 'Customer Store',
    expenses: 'Expenses',

    // Navigation
    navDashboard: 'Dashboard',
    navPos: 'Billing & POS',
    navProducts: 'Inventory',
    navUdhar: 'Udhar Khata',
    navOrders: 'Orders',
    navAnalytics: 'Reports',
    navApp: 'Mobile App',
    navSettings: 'Settings',
    mobHome: 'Home',
    mobBill: 'Bill',
    mobUdhar: 'Udhar',
    mobOrders: 'Orders',
    mobStock: 'Stock',

    // Dashboard
    dashTitle: 'Dashboard',
    dashSub: 'Sales, profit & loss, expenses, pending udhar, and inventory health.',
    orderQrBtn: 'Order QR',
    scanBillBtn: 'Scan Bill',
    newBillBtn: 'New Bill',
    todaySales: "Today's Sales",
    customers: 'Customers',
    totalUdhar: 'Total Udhar',
    stockAlerts: 'Stock Alerts',
    bills: 'bills',
    due: 'due',
    outLabel: 'Out',
    lowLabel: 'Low',
    reports: 'Reports',
    manage: 'Manage',
    monthlyPnl: 'Monthly Profit & Loss',
    monthSales: 'Total Month Sales',
    goodsCost: 'Goods Cost (COGS)',
    rentDailyExp: 'Rent + Daily Exp.',
    dailyExpBtn: 'Daily Expenses & CA Report',
    homeOrders: 'Home Orders',
    allOrders: 'All Orders',
    pending: 'pending',
    noOrdersYet: 'No orders yet. Scan a customer Order QR from the counter!',
    finishingItems: 'Finishing / Out of Stock Items',
    addStock: 'Add Stock',
    netProfit: 'Net Profit',
    netLoss: 'Net Loss',
    reviewInv: 'Review Inventory',

    // POS / Billing
    posTitle: 'Billing & POS',
    posSub: 'Single bill for catalog picks, barcode scans, and voice input.',
    catalog: 'Catalog',
    scan: 'Scan',
    voice: 'Voice',
    searchPos: 'Search name, barcode, or ID...',
    currentBill: 'Current Bill',
    customer: 'Customer',
    walkIn: 'Walk-in Customer',
    existing: 'Existing',
    newBtn: '+ New',
    emptyBill: 'Tap items, scan a barcode, or use Voice to start this bill.',
    totalPayable: 'Total Payable',
    collectPayment: 'Collect Payment',

    // Inventory
    invTitle: 'Inventory & Products',
    invSub: 'Manage products, barcodes, MRP batches, expiry dates, and stock levels.',
    addProduct: 'Add Product',
    searchInv: 'Search name, category, or barcode...',
    noBarcode: 'No Barcode',
    expiring: 'Expiring',
    stockIn: 'Stock In',
    buySellRate: 'Buy / Sell Rate',
    stock: 'Stock',
    productCol: 'Product',
    barcodeCol: 'Barcode',
    linkBarcode: '+ Link barcode',
    noMatchProducts: 'No products match this filter.',

    // Orders
    ordersTitle: 'Home Orders List',
    ordersSub: 'Scan customer Order QR, tally & pack items one by one, pick MRP batch, and collect payment.',
    scanQr: 'Scan QR',
    storeQr: 'Store QR',
    preview: 'Preview',
    tallyAndBill: 'Tally & Bill',

    // Udhar
    udharTitle: 'Udhar List',
    totalMarketUdhar: 'Total Market Udhar Pending',
    addCustomer: 'Add Customer',
    bulkReminders: 'Bulk Reminders',
    exportCsv: 'Export CSV',
    searchCustomer: 'Search by customer name or mobile number...',

    // Reports
    reportsTitle: 'Sales & Demand Analytics',
    reorderPlanner: 'Reorder & Margin Planner',

    // Settings
    settingsTitle: 'Settings & Bill Branding',
    settingsSub: 'Customize store details, logo/trademark, GSTIN, watermark, and invoice layout.',
    resetData: 'Reset Data',
    settingsTabForm: 'Shop & Brand Settings',
    settingsTabPreview: 'Live Bill Preview',
    saveSettings: 'Save Settings & Branding',
    adminSecurity: 'Admin Login Security',
    updatePassword: 'Update Login Password / PIN',
    languageLabel: 'Language / ભાષા',

    // Auth
    authSetupTitle: 'First-time Shopkeeper Setup',
    authLoginTitle: 'Shopkeeper Sign In',
    authSetupInfo: 'Create your shopkeeper username & password/PIN once. Nobody can open your dashboard without signing in.',
    username: 'Username',
    passwordPin: 'Password / PIN',
    createPasswordPin: 'Create Password / PIN (min 4 chars)',
    confirmPasswordPin: 'Confirm Password / PIN',
    signInBtn: 'Sign In to Dashboard',
    lockEnterBtn: 'Lock Dashboard & Enter',

    // Customer Storefront (/shop)
    sfOpen: 'Open',
    sfQuickPickup: 'Quick Counter Pickup',
    sfDefaultTagline: 'Select items, generate your instant Order QR, and show it at the billing counter.',
    sfPayCounter: 'Pay at Counter (Cash / UPI)',
    sfAvailable: 'items available',
    sfSearch: 'Search rice, oil, chocolate, soap...',
    sfAdd: 'ADD',
    sfFewLeft: 'Few left',
    sfMrpCounter: 'MRP at counter',
    sfAvailableShort: 'available',
    sfOrderBag: 'Order Bag',
    sfPayAfterPack: 'Pay at counter after packing',
    sfEmptyBag: 'Your bag is empty',
    sfEmptyBagSub: 'Select items to generate your instant Pickup QR.',
    sfPickupDetails: 'Pickup Details',
    sfYourName: 'Your name *',
    sfMobileNumber: 'Mobile number *',
    sfNotePlaceholder: 'Note (e.g. Pickup in 15 min)',
    sfEstTotal: 'Estimated Total',
    sfGenerateQr: 'Buy Now · Generate Order QR',
    sfViewBag: 'View Bag',
    sfPassTitle: 'Pickup QR Pass',
    sfReadyScan: 'Ready for Counter Scan',
    sfReadyScanSub: 'Not submitted yet — confirmed only when the shopkeeper scans this QR.',
    sfSaveQr: 'Save QR',
    sfBrowseMore: 'Browse More',
    sfNewOrder: 'Start a New Order',
    sfNoItems: 'No matching items found',
    sfNoItemsSub: 'Try another keyword or clear your search filter.',
    sfHideQr: 'Hide QR',
  },

  gu: {
    // Common
    appName: 'DukaanOS',
    save: 'સાચવો',
    cancel: 'રદ કરો',
    close: 'બંધ કરો',
    clear: 'સાફ કરો',
    search: 'શોધો',
    retry: 'ફરી પ્રયાસ',
    back: 'પાછળ',
    open: 'ખોલો',
    edit: 'સુધારો',
    loading: 'લોડ થઈ રહ્યું છે...',
    syncing: 'સિંક થાય છે...',
    all: 'બધું',
    items: 'વસ્તુઓ',
    total: 'કુલ',
    status: 'સ્થિતિ',
    actions: 'ક્રિયાઓ',
    phone: 'ફોન',
    name: 'નામ',
    signOut: 'લોગઆઉટ',
    downloadApk: 'Android એપ',
    customerStore: 'ગ્રાહક સ્ટોર',
    expenses: 'ખર્ચ',

    // Navigation
    navDashboard: 'ડેશબોર્ડ',
    navPos: 'બિલિંગ',
    navProducts: 'સામાન અને સ્ટોક',
    navUdhar: 'ઉધાર ખાતા',
    navOrders: 'ઓર્ડર',
    navAnalytics: 'રિપોર્ટ',
    navApp: 'મોબાઇલ એપ',
    navSettings: 'સેટિંગ્સ',
    mobHome: 'હોમ',
    mobBill: 'બિલ',
    mobUdhar: 'ઉધાર',
    mobOrders: 'ઓર્ડર',
    mobStock: 'સ્ટોક',

    // Dashboard
    dashTitle: 'ડેશબોર્ડ',
    dashSub: 'વેચાણ, નફો-નુકસાન, ખર્ચ, બાકી ઉધાર અને સ્ટોકની લાઇવ માહિતી.',
    orderQrBtn: 'ઓર્ડર QR',
    scanBillBtn: 'બારકોડ બિલ',
    newBillBtn: 'નવું બિલ',
    todaySales: 'આજનું વેચાણ',
    customers: 'ગ્રાહકો',
    totalUdhar: 'બાકી ઉધાર',
    stockAlerts: 'ઓછો સ્ટોક',
    bills: 'બિલ',
    due: 'બાકી',
    outLabel: 'ખલાસ',
    lowLabel: 'ઓછો',
    reports: 'રિપોર્ટ',
    manage: 'મેનેજ કરો',
    monthlyPnl: 'માસિક નફો અને ખર્ચ',
    monthSales: 'આખા મહિનાનું વેચાણ',
    goodsCost: 'માલની પડતર (ખરીદ)',
    rentDailyExp: 'ભાડું + દૈનિક ખર્ચ',
    dailyExpBtn: 'દૈનિક ખર્ચ અને CA રિપોર્ટ',
    homeOrders: 'આવેલા ઓર્ડર',
    allOrders: 'બધા ઓર્ડર',
    pending: 'બાકી',
    noOrdersYet: 'હજુ કોઈ ઓર્ડર નથી. કાઉન્ટર પર ગ્રાહકનો ઓર્ડર QR સ્કેન કરો!',
    finishingItems: 'ખૂટી રહેલો / ખલાસ સ્ટોક',
    addStock: 'માલ ઉમેરો',
    netProfit: 'ચોખ્ખો નફો',
    netLoss: 'નુકસાન',
    reviewInv: 'સ્ટોક જુઓ',

    // POS / Billing
    posTitle: 'બિલિંગ / POS',
    posSub: 'સામાન ક્લિક કરો, બારકોડ સ્કેન કરો અથવા બોલીને એક જ બિલમાં ઉમેરો.',
    catalog: 'સામાન',
    scan: 'સ્કેન',
    voice: 'બોલો',
    searchPos: 'નામ, બારકોડ અથવા ID શોધો...',
    currentBill: 'હાલનું બિલ',
    customer: 'ગ્રાહક',
    walkIn: 'રોકડ ગ્રાહક',
    existing: 'જૂના ગ્રાહક',
    newBtn: '+ નવા',
    emptyBill: 'બિલ શરૂ કરવા વસ્તુ પસંદ કરો, બારકોડ સ્કેન કરો અથવા બોલો.',
    totalPayable: 'કુલ ચૂકવવાપાત્ર',
    collectPayment: 'ચુકવણી લો',

    // Inventory
    invTitle: 'સામાન અને સ્ટોક',
    invSub: 'વસ્તુઓ, બારકોડ, MRP બેચ, એક્સપાયરી તારીખ અને સ્ટોક સંભાળો.',
    addProduct: 'નવી વસ્તુ ઉમેરો',
    searchInv: 'નામ, કેટેગરી અથવા બારકોડ શોધો...',
    noBarcode: 'બારકોડ વગર',
    expiring: 'એક્સપાયરી',
    stockIn: 'માલ ઉમેરો',
    buySellRate: 'ખરીદ / વેચાણ ભાવ',
    stock: 'સ્ટોક',
    productCol: 'વસ્તુ',
    barcodeCol: 'બારકોડ',
    linkBarcode: '+ બારકોડ જોડો',
    noMatchProducts: 'આ ફિલ્ટરમાં કોઈ વસ્તુ મળી નથી.',

    // Orders
    ordersTitle: 'ઓર્ડર લિસ્ટ',
    ordersSub: 'ગ્રાહકનો ઓર્ડર QR સ્કેન કરો, એક-એક વસ્તુ ગણીને પેક કરો અને બિલ બનાવો.',
    scanQr: 'QR સ્કેન',
    storeQr: 'સ્ટોર QR',
    preview: 'જુઓ',
    tallyAndBill: 'ગણતરી અને બિલ',

    // Udhar
    udharTitle: 'ઉધાર ખાતા',
    totalMarketUdhar: 'કુલ બાકી ઉધાર',
    addCustomer: 'ગ્રાહક ઉમેરો',
    bulkReminders: 'બધાને યાદી',
    exportCsv: 'CSV ડાઉનલોડ',
    searchCustomer: 'ગ્રાહકનું નામ અથવા મોબાઇલ નંબર શોધો...',

    // Reports
    reportsTitle: 'વેચાણ અને માંગ રિપોર્ટ',
    reorderPlanner: 'નફો અને રી-ઓર્ડર પ્લાનર',

    // Settings
    settingsTitle: 'દુકાન સેટિંગ્સ અને બિલ',
    settingsSub: 'દુકાનની વિગત, લોગો/ટ્રેડમાર્ક, GSTIN, વોટરમાર્ક અને બિલ ડિઝાઇન બદલો.',
    resetData: 'ડેટા રીસેટ',
    settingsTabForm: 'દુકાન અને બ્રાન્ડ સેટિંગ્સ',
    settingsTabPreview: 'બિલ પ્રિવ્યૂ',
    saveSettings: 'સેટિંગ્સ સાચવો',
    adminSecurity: 'લોગઇન સુરક્ષા',
    updatePassword: 'પાસવર્ડ / PIN બદલો',
    languageLabel: 'ભાષા / Language',

    // Auth
    authSetupTitle: 'પ્રથમ વખત લોગઇન સેટઅપ',
    authLoginTitle: 'દુકાનદાર લોગઇન',
    authSetupInfo: 'તમારું યુઝરનેમ અને પાસવર્ડ/PIN એક વાર સેટ કરો. ત્યારબાદ કોઈ લોગઇન વગર ડેશબોર્ડ ખોલી શકશે નહીં.',
    username: 'યુઝરનેમ',
    passwordPin: 'પાસવર્ડ / PIN',
    createPasswordPin: 'નવો પાસવર્ડ / PIN (ઓછામાં ઓછા 4 અક્ષર)',
    confirmPasswordPin: 'પાસવર્ડ / PIN ફરી લખો',
    signInBtn: 'ડેશબોર્ડમાં લોગઇન કરો',
    lockEnterBtn: 'ડેશબોર્ડ લોક કરો અને આગળ વધો',

    // Customer Storefront (/shop)
    sfOpen: 'ચાલુ',
    sfQuickPickup: 'ઝડપી કાઉન્ટર પિકઅપ',
    sfDefaultTagline: 'તમારી વસ્તુઓ પસંદ કરો, ઓર્ડર QR બનાવો અને કાઉન્ટર પર બતાવો.',
    sfPayCounter: 'કાઉન્ટર પર ચુકવણી (રોકડ / UPI)',
    sfAvailable: 'વસ્તુઓ ઉપલબ્ધ',
    sfSearch: 'ચોખા, તેલ, ચોકલેટ, સાબુ શોધો...',
    sfAdd: 'ઉમેરો',
    sfFewLeft: 'થોડો બાકી',
    sfMrpCounter: 'MRP કાઉન્ટર પર',
    sfAvailableShort: 'ઉપલબ્ધ',
    sfOrderBag: 'તમારી બેગ',
    sfPayAfterPack: 'પેકિંગ પછી કાઉન્ટર પર ચુકવણી',
    sfEmptyBag: 'તમારી બેગ ખાલી છે',
    sfEmptyBagSub: 'ઓર્ડર QR બનાવવા માટે વસ્તુઓ ઉમેરો.',
    sfPickupDetails: 'પિકઅપ વિગત',
    sfYourName: 'તમારું નામ *',
    sfMobileNumber: 'મોબાઇલ નંબર *',
    sfNotePlaceholder: 'નોંધ (દા.ત. 15 મિનિટમાં આવીશ)',
    sfEstTotal: 'અંદાજિત કુલ',
    sfGenerateQr: 'હવે ઓર્ડર QR બનાવો',
    sfViewBag: 'બેગ જુઓ',
    sfPassTitle: 'ઓર્ડર QR પાસ',
    sfReadyScan: 'કાઉન્ટર સ્કેન માટે તૈયાર',
    sfReadyScanSub: 'ઓર્ડર હજુ કન્ફર્મ નથી — દુકાનદાર QR સ્કેન કરશે ત્યારે જ પાકો થશે.',
    sfSaveQr: 'QR સાચવો',
    sfBrowseMore: 'વધુ સામાન જુઓ',
    sfNewOrder: 'નવો ઓર્ડર શરૂ કરો',
    sfNoItems: 'કોઈ વસ્તુ મળી નથી',
    sfNoItemsSub: 'બીજું નામ શોધો અથવા સર્ચ સાફ કરો.',
    sfHideQr: 'QR છુપાવો',
  },
};

const LanguageContext = createContext({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: (key, fallback) => fallback || key,
});

function readSavedLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'gu' || v === 'en' ? v : 'gu';
  } catch {
    return 'gu';
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readSavedLang);

  const setLang = useCallback((next) => {
    const clean = next === 'en' ? 'en' : 'gu';
    setLangState(clean);
    try {
      localStorage.setItem(LANG_KEY, clean);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'gu' ? 'en' : 'gu');
  }, [lang, setLang]);

  const t = useCallback(
    (key, fallback) => {
      return DICT[lang]?.[key] ?? DICT.en?.[key] ?? fallback ?? key;
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLang() {
  return useContext(LanguageContext);
}

export function LanguageToggle({ variant = 'light', compact = false }) {
  const { lang, setLang } = useLang();
  const dark = variant === 'dark';

  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${
        dark
          ? 'bg-black/25 border-white/15'
          : 'bg-[#F4F6F8] border-[#DCE2E7]'
      }`}
      role="group"
      aria-label="Language switch"
    >
      <button
        type="button"
        onClick={() => setLang('gu')}
        className={`px-2 py-1 rounded-md transition ${
          lang === 'gu'
            ? 'bg-[#E9631A] text-white shadow-2xs'
            : dark
            ? 'text-white/70 hover:text-white'
            : 'text-[#5B6B73] hover:text-[#0F1F24]'
        }`}
      >
        {compact ? 'ગુજ' : 'ગુજરાતી'}
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`px-2 py-1 rounded-md transition ${
          lang === 'en'
            ? dark
              ? 'bg-white text-[#1E3940] shadow-2xs'
              : 'bg-[#1E3940] text-white shadow-2xs'
            : dark
            ? 'text-white/70 hover:text-white'
            : 'text-[#5B6B73] hover:text-[#0F1F24]'
        }`}
      >
        EN
      </button>
    </div>
  );
}
