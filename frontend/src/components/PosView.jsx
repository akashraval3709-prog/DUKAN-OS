import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  LayoutGrid,
  Link2,
  Mic,
  MicOff,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useLang } from '../i18n/LanguageContext';
import { playScanFeedback } from '../utils/barcodeSound';
import { lookupOpenFoodFacts } from '../utils/openFoodFacts';
import { detectProductMetaFromName } from '../utils/productBadge';
import { translateErrorMessage } from '../utils/friendlyError';
import { parseScannedOrderQr, confirmAndCreateOrderFromQr, resolveOrCreateOrderFromQr } from '../utils/orderQr';
import { readStorage, writeStorage } from '../utils/storage';
import { QUICK_WEIGHTS, UNIT_OPTIONS, calcLineTotal, formatINR, formatStock, toBaseQty } from '../utils/units';
import { parseVoiceOrder } from '../utils/voiceParser';
import BatchPickerModal, { getDefaultBatch, needsBatchPicker } from './BatchPickerModal';
import OrderTallyModal from './OrderTallyModal';
import PaymentModal from './PaymentModal';
import ProductPhotoField from './ProductPhotoField';
import ProductVisual from './ProductVisual';
import QrCustomerConfirmModal from './QrCustomerConfirmModal';
import QuickStockInModal from './QuickStockInModal';

// Code-split html5-qrcode so initial web load stays fast on mobile 4G
const BarcodeCameraScanner = lazy(() => import('./BarcodeCameraScanner'));

const POS_DRAFT_KEY = 'dukanos_pos_draft_v1';
const CATEGORIES = [
  'Grains & Dal',
  'Oil & Ghee',
  'Spices & Staples',
  'Dry Fruits',
  'Sweets & Snacks',
  'Dairy & Daily',
  'Personal Care & Soap',
  'Household & Cleaning',
  'Stationery & General',
  'Electrical & Home',
  'Pooja & Festive',
];
const EMOJIS = ['🛒', '🍚', '🌾', '🧂', '🫗', '🥣', '🧡', '🌶️', '🍵', '🧈', '🥛', '🍪', '🧼', '🧴', '🧹', '🪥', '🍫', '🥜', '🖊️', '📓', '🔋', '💡', '🪔'];

function formatTimeNow() {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function ScannerLoadingFallback() {
  return (
    <div className="h-[240px] rounded-xl bg-[#102026] text-white/80 flex flex-col items-center justify-center gap-2 text-xs">
      <div className="w-6 h-6 border-2 border-[#E9631A] border-t-transparent rounded-full animate-spin" />
      <span>Loading scanner engine...</span>
    </div>
  );
}

export default function PosView({
  products = [],
  customers = [],
  shop,
  initialMode = 'catalog',
  onModeConsumed,
  onSaleCompleted,
  onProductUpsert,
  onRefresh,
}) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const initialDraft = useRef(readStorage(POS_DRAFT_KEY, null)).current;
  const [mode, setMode] = useState(initialMode === 'scan' ? 'scan' : 'catalog');
  const [search, setSearch] = useState(initialDraft?.search || '');
  const [category, setCategory] = useState(initialDraft?.category || 'All');
  const [cart, setCart] = useState(Array.isArray(initialDraft?.cart) ? initialDraft.cart : []);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialDraft?.selectedCustomerId || '');
  const [newCustName, setNewCustName] = useState(initialDraft?.newCustName || '');
  const [newCustPhone, setNewCustPhone] = useState(initialDraft?.newCustPhone || '');
  const [showQuickCust, setShowQuickCust] = useState(Boolean(initialDraft?.showQuickCust));

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [mobileCartExpanded, setMobileCartExpanded] = useState(true);

  // Unified Scanner State
  const [cameraActive, setCameraActive] = useState(initialMode === 'scan');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cooldownMs, setCooldownMs] = useState(1500);
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [scannerStatus, setScannerStatus] = useState(
    isGu ? 'કેમેરા અથવા USB બારકોડ ગન તૈયાર છે' : 'Camera or USB/Bluetooth gun ready'
  );
  const [lastScan, setLastScan] = useState(null);
  const [scanHistory, setScanHistory] = useState([]);
  const [quickStockProduct, setQuickStockProduct] = useState(null);
  const [voiceSkipped, setVoiceSkipped] = useState([]);

  // Batch Picker Queue (handles single clicks, scans, and multi-item voice batches cleanly)
  const [batchQueue, setBatchQueue] = useState([]); // [{ product, qty, unit, source, code }]
  const [scannedOrder, setScannedOrder] = useState(null);
  const [pendingQrConfirm, setPendingQrConfirm] = useState(null);
  const [confirmingQrBusy, setConfirmingQrBusy] = useState(false);

  // Unknown Barcode Modal (Create New + Open Food Facts OR Link Existing)
  const [unknownCode, setUnknownCode] = useState(null);
  const [unknownTab, setUnknownTab] = useState('create');
  const [linkSearch, setLinkSearch] = useState('');
  const [modalError, setModalError] = useState('');
  const [savingModal, setSavingModal] = useState(false);
  const [offLoading, setOffLoading] = useState(false);
  const [offNote, setOffNote] = useState('');
  const [offSuggestedName, setOffSuggestedName] = useState('');
  const [offSuggestedData, setOffSuggestedData] = useState(null);
  const nameEditedRef = useRef(false);
  const newProdCategoryTouchedRef = useRef(false);
  const newProdUnitTouchedRef = useRef(false);
  const [newProdForm, setNewProdForm] = useState({
    name_gu: '',
    name_en: '',
    category: 'Dairy & Daily',
    base_unit: 'packet',
    purchase_price: '',
    selling_price: '',
    stock_qty: '10',
    min_stock_alert: '3',
    emoji: '🛒',
    image_url: '',
  });

  // Voice Billing Modal State
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const recognitionRef = useRef(null);
  const listeningWantedRef = useRef(false);
  const voiceBaseRef = useRef('');
  const latestVoiceRef = useRef('');

  const manualInputRef = useRef(null);
  const modalOpenRef = useRef(false);

  useEffect(() => {
    modalOpenRef.current = Boolean(
      unknownCode || payModalOpen || voiceOpen || batchQueue.length > 0 || scannedOrder || quickStockProduct
    );
  }, [unknownCode, payModalOpen, voiceOpen, batchQueue.length, scannedOrder, quickStockProduct]);

  useEffect(() => {
    if (initialMode === 'scan') {
      setMode('scan');
      onModeConsumed?.();
    } else if (initialMode === 'catalog') {
      onModeConsumed?.();
    }
  }, [initialMode, onModeConsumed]);

  // Stop camera automatically when switching away from Scan tab
  useEffect(() => {
    if (mode !== 'scan') {
      setCameraActive(false);
    }
  }, [mode]);

  // Persist single unified cart draft
  useEffect(() => {
    writeStorage(POS_DRAFT_KEY, {
      search,
      category,
      cart,
      selectedCustomerId,
      newCustName,
      newCustPhone,
      showQuickCust,
    });
  }, [search, category, cart, selectedCustomerId, newCustName, newCustPhone, showQuickCust]);

  // Sync cart product metadata with refreshed backend data
  useEffect(() => {
    if (!products.length) return;
    setCart((prev) =>
      prev.map((item) => {
        const fresh = products.find((p) => p.id === item.product?.id);
        if (!fresh) return item;
        const freshBatch = item.batch_id
          ? (fresh.batches || []).find((b) => b.id === item.batch_id)
          : null;
        return {
          ...item,
          product: fresh,
          unit_price: freshBatch ? Number(freshBatch.selling_price) : item.unit_price ?? Number(fresh.selling_price),
        };
      })
    );
  }, [products]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...cats];
  }, [products]);

  const mappedProducts = useMemo(
    () => products.filter((p) => Boolean(p.barcode && String(p.barcode).trim())),
    [products]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.id) === q
      );
    });
  }, [products, category, search]);

  const getAvailableBaseStock = useCallback((prod, batchId = null) => {
    if (!prod) return 0;
    if (batchId != null) {
      const batch = (prod.batches || []).find((b) => b.id === batchId);
      if (batch) return Math.max(0, Math.round(Number(batch.stock_qty || 0) * 1000) / 1000);
    }
    return Math.max(0, Math.round(Number(prod.stock_qty || 0) * 1000) / 1000);
  }, []);

  const getCartUsedBaseQty = useCallback((cartArr, prodId, batchId = null, excludeIdx = -1) => {
    const total = cartArr.reduce((sum, item, idx) => {
      if (idx === excludeIdx) return sum;
      if (item.product?.id !== prodId) return sum;
      if (batchId != null && (item.batch_id ?? null) !== batchId) return sum;
      return sum + toBaseQty(item.qty_input, item.unit_input, item.product.base_unit);
    }, 0);
    return Math.round(total * 1000) / 1000;
  }, []);

  const cartByProductId = useMemo(() => {
    const map = {};
    cart.forEach((item, index) => {
      const pid = item.product.id;
      const baseQty = toBaseQty(item.qty_input, item.unit_input, item.product.base_unit);
      if (!map[pid]) {
        map[pid] = {
          item,
          index,
          count: 1,
          totalQty: Number(item.qty_input) || 0,
          totalBaseQty: Math.round(baseQty * 1000) / 1000,
        };
      } else {
        map[pid].count += 1;
        map[pid].totalQty = Math.round((map[pid].totalQty + (Number(item.qty_input) || 0)) * 1000) / 1000;
        map[pid].totalBaseQty = Math.round((map[pid].totalBaseQty + baseQty) * 1000) / 1000;
      }
    });
    return map;
  }, [cart]);

  const cartStockInfo = useMemo(() => {
    const byIdx = {};
    let hasIssue = false;
    cart.forEach((item, idx) => {
      const prod = item.product;
      const avail = getAvailableBaseStock(prod, item.batch_id ?? null);
      const otherUsedSameScope = getCartUsedBaseQty(cart, prod.id, item.batch_id ?? null, idx);
      const thisBase = Math.round(toBaseQty(item.qty_input, item.unit_input, prod.base_unit) * 1000) / 1000;
      const totalUsed = Math.round((thisBase + otherUsedSameScope) * 1000) / 1000;
      const remaining = Math.round((avail - totalUsed) * 1000) / 1000;
      const over = totalUsed > avail + 0.0001 || avail <= 0;
      if (over) hasIssue = true;
      byIdx[idx] = { avail, thisBase, totalUsed, remaining, over };
    });
    return { byIdx, hasIssue };
  }, [cart, getAvailableBaseStock, getCartUsedBaseQty]);

  const pushHistory = useCallback((entry) => {
    setScanHistory((prev) =>
      [{ id: `${Date.now()}-${Math.random()}`, time: formatTimeNow(), ...entry }, ...prev].slice(0, 6)
    );
  }, []);

  const addToCartWithBatch = useCallback(
    (prod, qty = 1, unit = null, batch = null) => {
      const resolvedBatch = batch || getDefaultBatch(prod);
      const batchId = resolvedBatch?.id ?? null;
      const unitPrice = resolvedBatch ? Number(resolvedBatch.selling_price) : Number(prod.selling_price);
      const batchLabel = resolvedBatch?.batch_label || null;
      const resolvedUnit = unit || prod.base_unit;
      const addBase = Math.round(toBaseQty(qty, resolvedUnit, prod.base_unit) * 1000) / 1000;
      const availBase = getAvailableBaseStock(prod, batchId);
      const alreadyUsed = getCartUsedBaseQty(cart, prod.id, batchId);

      if (availBase <= 0) {
        setError(
          isGu
            ? `${prod.name_gu} (${prod.name_en}) નો સ્ટોક ખલાસ છે. "+ માલ ઉમેરો" બટનથી પહેલા સ્ટોક ઉમેરો.`
            : `${prod.name_en} is out of stock. Use "+ Add Stock" to restock first.`
        );
        return false;
      }
      if (alreadyUsed + addBase > availBase + 0.0001) {
        const left = Math.max(0, Math.round((availBase - alreadyUsed) * 1000) / 1000);
        setError(
          isGu
            ? `${prod.name_gu} (${batchLabel || prod.name_en}) માં ફક્ત ${formatStock(left, prod.base_unit)} સ્ટોક બાકી છે.`
            : `Only ${formatStock(left, prod.base_unit)} stock left for ${prod.name_en}${batchLabel ? ` (${batchLabel})` : ''}.`
        );
        return false;
      }

      setError('');
      setMobileCartExpanded(true);
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.product.id === prod.id && (c.batch_id ?? null) === batchId);
        if (idx >= 0 && !unit) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            product: prod,
            unit_price: unitPrice,
            batch_label: batchLabel,
            qty_input: Math.round((Number(updated[idx].qty_input) + Number(qty)) * 1000) / 1000,
          };
          return updated;
        }
        return [
          {
            product: prod,
            batch_id: batchId,
            batch_label: batchLabel,
            unit_price: unitPrice,
            qty_input: Number(qty),
            unit_input: resolvedUnit,
          },
          ...prev,
        ];
      });
      return true;
    },
    [cart, getAvailableBaseStock, getCartUsedBaseQty, isGu]
  );

  const addToCart = useCallback(
    (prod, qty = 1, unit = null, forceDirect = false) => {
      if (Number(prod.stock_qty) <= 0) {
        setError(
          isGu
            ? `${prod.name_gu} (${prod.name_en}) નો સ્ટોક ખલાસ છે. "+ માલ ઉમેરો" બટનથી પહેલા સ્ટોક ઉમેરો.`
            : `${prod.name_en} is out of stock. Use "+ Add Stock" to restock first.`
        );
        return;
      }
      setError('');
      if (!forceDirect && needsBatchPicker(prod)) {
        setBatchQueue((q) => [...q, { product: prod, qty, unit, source: 'catalog', code: prod.barcode || '' }]);
        return;
      }
      addToCartWithBatch(prod, qty, unit, null);
    },
    [addToCartWithBatch, isGu]
  );

  const updateCartItem = (idx, patch) => {
    setError('');
    setCart((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const stepCartQty = (idx, delta) => {
    const item = cart[idx];
    if (!item) return;
    const current = Number(item.qty_input) || 1;
    const next = Math.round((current + delta) * 1000) / 1000;
    if (next <= 0) {
      setError('');
      setCart((prev) => prev.filter((_, i) => i !== idx));
      return;
    }
    if (delta > 0) {
      const availBase = getAvailableBaseStock(item.product, item.batch_id ?? null);
      const otherUsed = getCartUsedBaseQty(cart, item.product.id, item.batch_id ?? null, idx);
      const nextBase = toBaseQty(next, item.unit_input, item.product.base_unit);
      if (otherUsed + nextBase > availBase + 0.0001) {
        setError(
          isGu
            ? `${item.product.name_gu} નો ફક્ત ${formatStock(availBase, item.product.base_unit)} સ્ટોક ઉપલબ્ધ છે.`
            : `Only ${formatStock(availBase, item.product.base_unit)} available for ${item.product.name_en}.`
        );
        return;
      }
    }
    setError('');
    setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, qty_input: next } : c)));
  };

  const removeCartItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const decrementProduct = (prodId) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prodId);
      if (idx < 0) return prev;
      const item = prev[idx];
      const step = item.unit_input === 'gram' || item.unit_input === 'ml' ? 250 : 1;
      const nextQty = Math.round((Number(item.qty_input) - step) * 1000) / 1000;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      return prev.map((c, i) => (i === idx ? { ...c, qty_input: nextQty } : c));
    });
  };

  const grandTotal = useMemo(() => {
    return (
      Math.round(
        cart.reduce(
          (sum, item) =>
            sum +
            calcLineTotal(item.qty_input, item.unit_input, {
              ...item.product,
              selling_price: item.unit_price ?? item.product.selling_price,
            }),
          0
        ) * 100
      ) / 100
    );
  }, [cart]);

  const nameMatches = useMemo(() => {
    const q = newProdForm.name_en.trim().toLowerCase();
    if (q.length < 2) return [];
    return products
      .filter((p) => p.name_en.toLowerCase().includes(q) || p.name_gu.toLowerCase().includes(q))
      .slice(0, 4);
  }, [newProdForm.name_en, products]);
  const openUnknownBarcode = useCallback((code) => {
    setModalError('');
    setLinkSearch('');
    setUnknownTab('create');
    setOffNote('');
    setOffSuggestedName('');
    setOffSuggestedData(null);
    nameEditedRef.current = false;
    newProdCategoryTouchedRef.current = false;
    newProdUnitTouchedRef.current = false;
    setNewProdForm({
      name_gu: '',
      name_en: '',
      category: 'Dairy & Daily',
      base_unit: 'packet',
      purchase_price: '',
      selling_price: '',
      stock_qty: '10',
      min_stock_alert: '3',
      emoji: '🛒',
      image_url: '',
    });
    setUnknownCode(code);

    setOffLoading(true);
    lookupOpenFoodFacts(code)
      .then((suggestion) => {
        if (!suggestion) {
          setOffNote('not_found');
          return;
        }
        setOffSuggestedName(suggestion.name_en);
        setOffSuggestedData(suggestion);
        setOffNote('found');
        const inferred = detectProductMetaFromName(suggestion.name_en || '', '');
        setNewProdForm((prev) => ({
          ...prev,
          name_en: nameEditedRef.current || prev.name_en ? prev.name_en : suggestion.name_en,
          category: suggestion.category || inferred?.category || prev.category,
          emoji: suggestion.emoji || inferred?.emoji || prev.emoji,
          base_unit: suggestion.base_unit || inferred?.unit || prev.base_unit,
          image_url: suggestion.image_url || prev.image_url || '',
        }));
      })
      .catch(() => setOffNote('not_found'))
      .finally(() => setOffLoading(false));
  }, []);

  const updateUnknownFormNames = (nextGu, nextEn) => {
    const meta = detectProductMetaFromName(nextEn, nextGu);
    setNewProdForm((prev) => ({
      ...prev,
      name_gu: nextGu,
      name_en: nextEn,
      ...(meta && !newProdCategoryTouchedRef.current ? { category: meta.category, emoji: meta.emoji } : {}),
      ...(meta && !newProdUnitTouchedRef.current ? { base_unit: meta.unit } : {}),
    }));
  };

  const processBarcode = useCallback(
    async (rawCode, source = 'camera') => {
      const code = String(rawCode || '').trim();
      if (!code || modalOpenRef.current) return;

      // Detect Customer Order QR (self-contained DUKAANOS_CART:... or legacy ORD-501)
      const parsedOrderQr = parseScannedOrderQr(code);
      if (parsedOrderQr) {
        setLookingUp(true);
        try {
          const res = await resolveOrCreateOrderFromQr(api, code);
          if (res?.needsConfirm) {
            playScanFeedback('success', soundEnabled);
            setCameraActive(false);
            setPendingQrConfirm(res);
          } else if (res?.order) {
            const ord = res.order;
            playScanFeedback('success', soundEnabled);
            setCameraActive(false);
            setScannedOrder(ord);
            onRefresh?.();
            setLastScan({
              status: 'added',
              code: ord.order_number,
              message: isGu
                ? `ગ્રાહક ઓર્ડર ${ord.order_number} મળી ગયો છે!`
                : `Customer Order ${ord.order_number} verified & loaded for tally!`,
            });
          }
        } catch (err) {
          playScanFeedback('error', soundEnabled);
          setLastScan({
            status: 'unknown',
            code: parsedOrderQr.refCode || parsedOrderQr.orderNumber || 'QR',
            message: translateErrorMessage(err.message, err.status, lang),
          });
        } finally {
          setLookingUp(false);
        }
        return;
      }

      setError('');
      let match = products.find((p) => p.barcode && String(p.barcode).trim() === code);
      if (!match) {
        setLookingUp(true);
        try {
          match = await api.getProductByBarcode(code);
          onRefresh?.();
        } catch {
          match = null;
        } finally {
          setLookingUp(false);
        }
      }

      if (!match) {
        playScanFeedback('error', soundEnabled);
        setLastScan({
          status: 'unknown',
          code,
          message: isGu ? 'આ બારકોડ કોઈ વસ્તુ સાથે જોડાયેલો નથી.' : 'Not linked to any product yet.',
        });
        pushHistory({ code, status: 'unknown', label: isGu ? 'મળ્યું નથી' : 'Not Found' });
        openUnknownBarcode(code);
        return;
      }

      if (Number(match.stock_qty) <= 0) {
        playScanFeedback('warn', soundEnabled);
        setLastScan({
          status: 'out_of_stock',
          code,
          product: match,
          message: isGu ? 'સ્ટોક ખલાસ છે (0 ઉપલબ્ધ). નીચેથી તરત ઉમેરો.' : 'Out of stock (0 available). Add stock directly below.',
        });
        pushHistory({ code, status: 'out_of_stock', label: isGu ? 'ખલાસ' : 'Out of Stock', name: match.name_gu });
        return;
      }

      if (needsBatchPicker(match)) {
        playScanFeedback('warn', soundEnabled);
        setLastScan({
          status: 'batch_pick',
          code,
          product: match,
          message: isGu ? 'એકથી વધુ MRP બેચ છે — સાચી બેચ પસંદ કરો.' : 'Multiple MRP batches — choose matching batch.',
        });
        setBatchQueue((q) => [...q, { product: match, qty: 1, unit: null, source, code }]);
        return;
      }

      const defaultBatch = getDefaultBatch(match);
      const existed = cart.some(
        (c) => c.product.id === match.id && (c.batch_id ?? null) === (defaultBatch?.id ?? null)
      );
      const added = addToCartWithBatch(match, 1, null, defaultBatch);
      if (!added) {
        playScanFeedback('warn', soundEnabled);
        setLastScan({
          status: 'out_of_stock',
          code,
          product: match,
          message: isGu
            ? 'ઉપલબ્ધ સ્ટોક પૂરો થઈ ગયો છે. વધુ ઉમેરવા માલ ઉમેરો.'
            : 'All available stock is already in this bill. Add stock to continue.',
        });
        return;
      }
      playScanFeedback('success', soundEnabled);
      setLastScan({
        status: existed ? 'incremented' : 'added',
        code,
        product: match,
        message: existed
          ? isGu
            ? 'જથ્થો વધાર્યો (+1).'
            : 'Quantity increased (+1).'
          : isGu
          ? 'બિલમાં ઉમેરાયું.'
          : 'Added to current bill.',
      });
      pushHistory({
        code,
        status: existed ? 'incremented' : 'added',
        label: existed ? '+1' : isGu ? 'ઉમેર્યું' : 'Added',
        name: match.name_gu,
        price: defaultBatch ? defaultBatch.selling_price : match.selling_price,
      });
    },
    [addToCartWithBatch, cart, isGu, lang, onRefresh, openUnknownBarcode, products, pushHistory, soundEnabled]
  );

  // Global USB / Bluetooth barcode scanner gun listener (active across BOTH Catalog & Scan modes)
  const wedgeBufferRef = useRef({ chars: '', lastTs: 0 });
  useEffect(() => {
    const onKeyDown = (e) => {
      if (modalOpenRef.current) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      if (now - wedgeBufferRef.current.lastTs > 120) wedgeBufferRef.current.chars = '';
      wedgeBufferRef.current.lastTs = now;

      if (e.key === 'Enter') {
        const scanned = wedgeBufferRef.current.chars.trim();
        wedgeBufferRef.current.chars = '';
        if (scanned.length >= 4) {
          e.preventDefault();
          processBarcode(scanned, 'usb');
        }
      } else if (e.key.length === 1) {
        wedgeBufferRef.current.chars += e.key;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [processBarcode]);

  const handleManualBarcodeSubmit = (e) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setManualCode('');
    processBarcode(cleaned, 'manual');
    manualInputRef.current?.focus();
  };

  // Unknown Barcode Save / Link
  const handleCreateFromBarcode = async (e) => {
    e.preventDefault();
    if (!unknownCode) return;
    setModalError('');
    setSavingModal(true);
    try {
      const created = await api.createProduct({
        barcode: unknownCode,
        name_gu: newProdForm.name_gu.trim() || newProdForm.name_en.trim(),
        name_en: newProdForm.name_en.trim(),
        category: newProdForm.category,
        base_unit: newProdForm.base_unit,
        purchase_price: Number(newProdForm.purchase_price || 0),
        selling_price: Number(newProdForm.selling_price),
        stock_qty: Number(newProdForm.stock_qty || 0),
        min_stock_alert: Number(newProdForm.min_stock_alert || 3),
        emoji: newProdForm.emoji || '🛒',
        image_url: newProdForm.image_url ? newProdForm.image_url : null,
      });
      onProductUpsert?.(created);
      onRefresh?.();
      if (Number(created.stock_qty) > 0) addToCartWithBatch(created, 1, null, getDefaultBatch(created));
      playScanFeedback('success', soundEnabled);
      setLastScan({
        status: 'added',
        code: unknownCode,
        product: created,
        message: isGu ? 'નવી વસ્તુ સાચવીને બિલમાં ઉમેરી.' : 'Created & added to bill.',
      });
      pushHistory({ code: unknownCode, status: 'added', label: isGu ? 'નવું' : 'Created', name: created.name_gu, price: created.selling_price });
      setUnknownCode(null);
    } catch (err) {
      setModalError(translateErrorMessage(err.message, err.status, lang));
    } finally {
      setSavingModal(false);
    }
  };

  const handleLinkExisting = async (prod) => {
    if (!unknownCode) return;
    setModalError('');
    setSavingModal(true);
    try {
      const updated = await api.updateProduct(prod.id, { barcode: unknownCode });
      onProductUpsert?.(updated);
      onRefresh?.();
      if (Number(updated.stock_qty) > 0) {
        if (needsBatchPicker(updated)) {
          setBatchQueue((q) => [...q, { product: updated, qty: 1, unit: null, source: 'link', code: unknownCode }]);
        } else {
          addToCartWithBatch(updated, 1, null, getDefaultBatch(updated));
        }
      }
      playScanFeedback('success', soundEnabled);
      pushHistory({ code: unknownCode, status: 'added', label: isGu ? 'જોડ્યું' : 'Linked', name: updated.name_gu, price: updated.selling_price });
      setUnknownCode(null);
    } catch (err) {
      setModalError(translateErrorMessage(err.message, err.status, lang));
    } finally {
      setSavingModal(false);
    }
  };

  const linkCandidates = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return p.name_en.toLowerCase().includes(q) || p.name_gu.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(Boolean(a.barcode)) - Number(Boolean(b.barcode)));
  }, [linkSearch, products]);

  // Voice Billing helpers
  const stopVoiceSession = () => {
    listeningWantedRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setListening(false);
  };

  useEffect(() => () => stopVoiceSession(), []);

  const toggleVoiceListening = () => {
    if (listening) {
      stopVoiceSession();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError(
        isGu
          ? 'આ બ્રાઉઝરમાં માઇક સપોર્ટ ઉપલબ્ધ નથી. તમે વોઇસ બોક્સમાં ટાઇપ કરી શકો છો.'
          : 'Voice recognition is unavailable in this browser. You can type items inside Voice Bill instead.'
      );
      return;
    }
    const rec = new SpeechRec();
    rec.lang = voiceLang;
    rec.continuous = true;
    rec.interimResults = true;
    voiceBaseRef.current = latestVoiceRef.current ? `${latestVoiceRef.current.trim()} ` : '';
    listeningWantedRef.current = true;

    rec.onresult = (event) => {
      let chunk = '';
      for (let i = 0; i < event.results.length; i += 1) {
        chunk += `${event.results[i][0].transcript} `;
      }
      const merged = `${voiceBaseRef.current}${chunk}`.trim();
      latestVoiceRef.current = merged;
      setVoiceText(merged);
    };
    rec.onend = () => {
      if (listeningWantedRef.current) {
        voiceBaseRef.current = latestVoiceRef.current ? `${latestVoiceRef.current.trim()} ` : '';
        try {
          rec.start();
        } catch {
          setListening(false);
        }
      } else {
        setListening(false);
      }
    };
    rec.onerror = () => {
      setListening(false);
      listeningWantedRef.current = false;
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const voiceMatches = useMemo(() => parseVoiceOrder(voiceText, products), [voiceText, products]);

  const applyVoiceItems = () => {
    stopVoiceSession();
    const pendingBatches = [];
    const skipped = [];
    voiceMatches.forEach((m) => {
      if (Number(m.product.stock_qty) <= 0) {
        skipped.push(m.product);
        return;
      }
      if (needsBatchPicker(m.product)) {
        pendingBatches.push({
          product: m.product,
          qty: m.qty_input,
          unit: m.unit_input,
          source: 'voice',
          code: m.product.barcode || '',
        });
      } else {
        const ok = addToCartWithBatch(m.product, m.qty_input, m.unit_input, getDefaultBatch(m.product));
        if (!ok) skipped.push(m.product);
      }
    });
    setVoiceSkipped(skipped);
    setVoiceOpen(false);
    setVoiceText('');
    latestVoiceRef.current = '';
    voiceBaseRef.current = '';
    if (pendingBatches.length > 0) {
      setBatchQueue((q) => [...q, ...pendingBatches]);
    }
  };

  // Checkout
  const handleConfirmPayment = async ({ payment_method, payment_details }) => {
    if (!cart.length) return;
    const invalidItem = cart.find((c) => !Number.isFinite(Number(c.qty_input)) || Number(c.qty_input) <= 0);
    if (invalidItem) {
      setError(
        isGu
          ? `${invalidItem.product.name_gu} માટે સાચો જથ્થો (0 થી વધારે) લખો.`
          : `Enter a valid quantity greater than 0 for ${invalidItem.product.name_en}.`
      );
      return;
    }
    const overIdx = cart.findIndex((_, idx) => cartStockInfo.byIdx[idx]?.over);
    if (overIdx >= 0) {
      const bad = cart[overIdx];
      const info = cartStockInfo.byIdx[overIdx];
      setError(
        isGu
          ? `${bad.product.name_gu} નો ફક્ત ${formatStock(info.avail, bad.product.base_unit)} સ્ટોક ઉપલબ્ધ છે. પહેલા જથ્થો ઘટાડો અથવા માલ ઉમેરો.`
          : `Only ${formatStock(info.avail, bad.product.base_unit)} stock available for ${bad.product.name_en}. Reduce qty or add stock first.`
      );
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
        customer_name: !selectedCustomerId && newCustName.trim() ? newCustName.trim() : null,
        customer_phone: !selectedCustomerId && newCustPhone.trim() ? newCustPhone.trim() : null,
        payment_method,
        payment_details,
        items: cart.map((c) => ({
          product_id: c.product.id,
          batch_id: c.batch_id || null,
          qty_input: Number(c.qty_input),
          unit_input: c.unit_input,
        })),
      };
      const sale = await api.createSale(payload);
      setCart([]);
      setVoiceSkipped([]);
      setPayModalOpen(false);
      setSelectedCustomerId('');
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCust(false);
      onSaleCompleted(sale);
    } catch (err) {
      setError(translateErrorMessage(err.message, err.status, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const activeBatchPrompt = batchQueue[0] || null;

  return (
    <div className="space-y-4">
      {/* Crisp Unified Billing Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#0F1F24]">
            {t('posTitle')}
          </h1>
          <p className="text-xs text-[#5B6B73] mt-0.5">
            {t('posSub')}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* Unified Mode Switcher */}
          <div className="flex-1 sm:flex-none grid grid-cols-2 sm:inline-flex items-center p-0.5 rounded-lg bg-[#E8ECEF] border border-[#DCE2E7]">
            <button
              type="button"
              onClick={() => setMode('catalog')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                mode === 'catalog' ? 'bg-white text-[#0F1F24] shadow-2xs' : 'text-[#5B6B73] hover:text-[#0F1F24]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>{t('catalog')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('scan')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                mode === 'scan' ? 'bg-[#315762] text-white shadow-2xs' : 'text-[#5B6B73] hover:text-[#0F1F24]'
              }`}
            >
              <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
              <span>{t('scan')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setError('');
              setVoiceOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#315762] text-xs font-semibold text-[#0F1F24] shrink-0 transition"
          >
            <Mic className="w-3.5 h-3.5 text-[#E9631A]" />
            <span>{t('voice')}</span>
          </button>

          {mode === 'scan' && (
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className={`p-2 rounded-lg border transition ${
                soundEnabled
                  ? 'bg-white border-[#DCE2E7] text-[#15803D]'
                  : 'bg-[#F4F6F8] border-[#DCE2E7] text-[#5B6B73]'
              }`}
              title={soundEnabled ? 'Beep On' : 'Beep Off'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {error && !payModalOpen && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="w-4 h-4 shrink-0" />
          </button>
        </div>
      )}

      {voiceSkipped.length > 0 && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs px-3.5 py-2.5 rounded-lg space-y-2">
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold">
              {isGu
                ? 'આ વસ્તુઓનો સ્ટોક ખલાસ/ઓછો હોવાથી બિલમાં ઉમેરી શકાઈ નથી:'
                : 'Skipped items (out of stock or insufficient stock):'}
            </span>
            <button type="button" onClick={() => setVoiceSkipped([])}>
              <X className="w-4 h-4 shrink-0" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {voiceSkipped.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setQuickStockProduct(sp)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#F59E0B]/50 hover:bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold"
              >
                <PackagePlus className="w-3 h-3 text-[#E9631A]" />
                <span>{sp.emoji} {sp.name_gu}</span>
                <span className="text-[#E9631A]">· {isGu ? '+ માલ ઉમેરો' : '+ Add Stock'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Catalog OR Scanner Workspace (pushed below active bill on mobile) */}
        <div className={`lg:col-span-7 space-y-3 ${cart.length > 0 ? 'order-2 lg:order-1' : 'order-1'}`}>
          {mode === 'catalog' ? (
            <>
              <div className="surface-card p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#5B6B73] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t('searchPos')}
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F4F6F8] border border-[#E4E8EC] focus:bg-white focus:border-[#315762] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('scan');
                      setCameraActive(true);
                    }}
                    className="px-3 py-2 rounded-lg bg-[#315762] hover:bg-[#24424B] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                    title="Switch to camera barcode scanner"
                  >
                    <ScanBarcode className="w-3.5 h-3.5 text-[#FDBA74]" />
                    <span className="hidden sm:inline">Scan</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition ${
                        category === cat
                          ? 'bg-[#315762] text-white'
                          : 'bg-[#F4F6F8] text-[#5B6B73] hover:text-[#0F1F24]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {filteredProducts.map((p) => {
                  const totalStock = Math.max(0, Math.round(Number(p.stock_qty || 0) * 1000) / 1000);
                  const out = totalStock <= 0;
                  const low = !out && totalStock <= Number(p.min_stock_alert || 0);
                  const inCart = cartByProductId[p.id];
                  const isSelected = Boolean(inCart);
                  const multiBatch = needsBatchPicker(p);
                  const remainingAfterCart = isSelected
                    ? Math.max(0, Math.round((totalStock - inCart.totalBaseQty) * 1000) / 1000)
                    : totalStock;
                  const maxReached = !out && isSelected && remainingAfterCart <= 0;

                  return (
                    <div
                      key={p.id}
                      onClick={() => !out && addToCart(p, 1)}
                      role={out ? 'group' : 'button'}
                      aria-disabled={out}
                      tabIndex={out ? -1 : 0}
                      onKeyDown={(e) => {
                        if (!out && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          addToCart(p, 1);
                        }
                      }}
                      className={`text-left rounded-xl p-3 border transition flex flex-col justify-between gap-2 select-none ${
                        out
                          ? 'bg-[#FEF2F2]/40 border-[#FECACA] cursor-not-allowed'
                          : isSelected
                          ? 'bg-[#FFF8F4] border-[#E9631A] shadow-2xs cursor-pointer'
                          : 'bg-white border-[#E4E8EC] hover:border-[#315762]/50 hover:shadow-2xs cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5 flex-wrap">
                        <ProductVisual product={p} size="thumb" muted={out} />
                        <div className="flex items-center gap-1 flex-wrap justify-end">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
                              out
                                ? 'bg-[#FEE2E2] text-[#B91C1C] font-bold'
                                : maxReached
                                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                : low
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : 'bg-[#F0FDF4] text-[#15803D]'
                            }`}
                          >
                            {out
                              ? isGu
                                ? 'ખલાસ'
                                : 'Out of Stock'
                              : formatStock(totalStock, p.base_unit)}
                          </span>
                          {isSelected && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E9631A] text-white tabular-nums">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                              {inCart.count > 1 ? `${inCart.count} batches` : inCart.totalQty}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className={`text-xs font-semibold leading-snug truncate ${out ? 'text-[#6B7280]' : 'text-[#0F1F24]'}`}>
                          {p.name_gu}
                        </div>
                        <div className="text-[11px] text-[#5B6B73] truncate">{p.name_en}</div>
                        {isSelected && !out && (
                          <div
                            className={`text-[10px] font-semibold mt-0.5 tabular-nums ${
                              maxReached ? 'text-[#B91C1C]' : 'text-[#315762]'
                            }`}
                          >
                            {maxReached
                              ? isGu
                                ? 'પૂરો સ્ટોક બિલમાં છે'
                                : 'All stock in bill'
                              : isGu
                              ? `બિલ પછી બાકી: ${formatStock(remainingAfterCart, p.base_unit)}`
                              : `Left after bill: ${formatStock(remainingAfterCart, p.base_unit)}`}
                          </div>
                        )}
                      </div>

                      <div className={`flex items-center justify-between gap-1.5 pt-1.5 border-t ${out ? 'border-[#FECACA]/70' : 'border-[#EDF0F2]'}`}>
                        <div className="flex items-center gap-1 min-w-0">
                          <span className={`text-xs font-bold tabular-nums ${out ? 'text-[#6B7280]' : 'text-[#0F1F24]'}`}>
                            {formatINR(p.selling_price)}
                          </span>
                          <span className="text-[10px] text-[#5B6B73]">/{p.base_unit}</span>
                          {multiBatch && !out && (
                            <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-[#FDF0E8] text-[#9A3412]">
                              {(p.batches || []).length} MRP
                            </span>
                          )}
                        </div>

                        {out ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuickStockProduct(p);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#E9631A] hover:bg-[#D35412] text-white text-[10px] font-semibold shrink-0 transition"
                          >
                            <PackagePlus className="w-3 h-3" />
                            <span>{isGu ? 'માલ ઉમેરો' : 'Add Stock'}</span>
                          </button>
                        ) : isSelected && !multiBatch ? (
                          <div onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => decrementProduct(p.id)}
                              className="w-5 h-5 rounded bg-white border border-[#E9631A]/40 text-[#E9631A] flex items-center justify-center"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={maxReached}
                              onClick={() => addToCart(p, 1)}
                              className="w-5 h-5 rounded bg-[#E9631A] disabled:bg-[#CBD5E1] text-white flex items-center justify-center"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <Plus className={`w-3.5 h-3.5 ${maxReached ? 'text-[#CBD5E1]' : 'text-[#5B6B73]'}`} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* INLINE SCANNER WORKSPACE */
            <div className="surface-card p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F1F24]">Barcode Scanner</h2>
                  <p className="text-[11px] text-[#5B6B73]">{scannerStatus}</p>
                </div>
                <div className="flex items-center gap-1 bg-[#F4F6F8] p-0.5 rounded-lg border border-[#E4E8EC] text-[10px] font-semibold">
                  {[1000, 1500, 2500].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => setCooldownMs(ms)}
                      className={`px-2 py-1 rounded transition ${
                        cooldownMs === ms ? 'bg-white text-[#0F1F24] shadow-2xs' : 'text-[#5B6B73]'
                      }`}
                    >
                      {ms / 1000}s
                    </button>
                  ))}
                </div>
              </div>

              <Suspense fallback={<ScannerLoadingFallback />}>
                <BarcodeCameraScanner
                  active={cameraActive}
                  cooldownMs={cooldownMs}
                  onScan={(code) => processBarcode(code, 'camera')}
                  onStatusChange={setScannerStatus}
                  onActiveChange={setCameraActive}
                />
              </Suspense>

              <form onSubmit={handleManualBarcodeSubmit} className="pt-2.5 border-t border-[#EDF0F2] space-y-1.5">
                <label className="text-[11px] font-semibold text-[#5B6B73] flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Barcode className="w-3.5 h-3.5 text-[#315762]" />
                    USB / Bluetooth scanner or manual barcode
                  </span>
                  <span className="text-[10px]">Press Enter</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={manualInputRef}
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="e.g. 8901058852424"
                    className="flex-1 rounded-lg border border-[#E4E8EC] bg-[#F4F6F8] px-3 py-2 text-xs font-mono font-semibold focus:bg-white focus:border-[#315762] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={lookingUp || !manualCode.trim()}
                    className="px-4 py-2 rounded-lg bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-50 text-white text-xs font-semibold transition"
                  >
                    {lookingUp ? 'Checking...' : 'Add'}
                  </button>
                </div>
              </form>

              {lastScan && (
                <div
                  className={`rounded-lg p-3 border text-xs flex items-start justify-between gap-2 ${
                    lastScan.status === 'unknown'
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                      : lastScan.status === 'out_of_stock' || lastScan.status === 'batch_pick'
                      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                      : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {lastScan.status === 'unknown' || lastScan.status === 'out_of_stock' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {lastScan.product
                          ? `${lastScan.product.emoji} ${lastScan.product.name_gu} (${lastScan.product.name_en})`
                          : `Barcode ${lastScan.code}`}
                      </div>
                      <div className="text-[11px] opacity-90">{lastScan.message}</div>
                    </div>
                  </div>
                  {lastScan.status === 'unknown' && (
                    <button
                      type="button"
                      onClick={() => openUnknownBarcode(lastScan.code)}
                      className="px-2.5 py-1 rounded-md bg-[#B91C1C] text-white text-[10px] font-semibold shrink-0"
                    >
                      {isGu ? 'ઉમેરો / જોડો' : 'Add / Link'}
                    </button>
                  )}
                  {lastScan.status === 'out_of_stock' && lastScan.product && (
                    <button
                      type="button"
                      onClick={() => setQuickStockProduct(lastScan.product)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E9631A] hover:bg-[#D35412] text-white text-[10px] font-semibold shrink-0"
                    >
                      <PackagePlus className="w-3 h-3" />
                      <span>{isGu ? 'માલ ઉમેરો' : 'Add Stock'}</span>
                    </button>
                  )}
                </div>
              )}

              {scanHistory.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#5B6B73]">
                    <span>Recent Scans</span>
                    <button type="button" onClick={() => setScanHistory([])} className="hover:text-[#0F1F24]">
                      Clear
                    </button>
                  </div>
                  <div className="divide-y divide-[#EDF0F2] border border-[#E4E8EC] rounded-lg overflow-hidden">
                    {scanHistory.map((h) => (
                      <div key={h.id} className="flex items-center justify-between px-3 py-1.5 bg-white text-[11px]">
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-[#0F1F24]">{h.name || h.code}</span>
                          <span className="ml-2 text-[10px] text-[#5B6B73] font-mono">{h.time}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {h.price !== undefined && (
                            <span className="font-semibold text-[#0F1F24] tabular-nums">{formatINR(h.price)}</span>
                          )}
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              h.status === 'unknown'
                                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                : h.status === 'out_of_stock'
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : 'bg-[#F0FDF4] text-[#15803D]'
                            }`}
                          >
                            {h.label}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {mappedProducts.length > 0 && (
                <div className="pt-2 border-t border-[#EDF0F2]">
                  <div className="text-[10px] font-semibold text-[#5B6B73] uppercase tracking-wider mb-1.5">
                    Linked Items ({mappedProducts.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {mappedProducts.slice(0, 8).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => processBarcode(p.barcode, 'quick')}
                        className="px-2 py-1 rounded-md bg-[#F4F6F8] hover:bg-[#EDF0F2] border border-[#E4E8EC] text-[11px] font-medium text-[#0F1F24] inline-flex items-center gap-1"
                      >
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name_en}
                            className="w-4 h-4 rounded object-cover shrink-0"
                            loading="lazy"
                          />
                        ) : (
                          <span>{p.emoji}</span>
                        )}
                        <span className="max-w-[100px] truncate">{p.name_en}</span>
                        <span className="text-[#5B6B73] tabular-nums">{formatINR(p.selling_price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Single Unified Bill Cart (moves to TOP on mobile when items are added!) */}
        <div
          className={`lg:col-span-5 surface-card overflow-hidden lg:sticky lg:top-4 ${
            cart.length > 0 ? 'order-1 lg:order-2 border-[#E9631A]/45 ring-1 ring-[#E9631A]/15' : 'order-2'
          }`}
        >
          <div className="px-4 py-2.5 border-b border-[#E4E8EC] flex items-center justify-between bg-[#FAFBFC]">
            <button
              type="button"
              onClick={() => setMobileCartExpanded((v) => !v)}
              className="flex items-center gap-2 text-left lg:pointer-events-none"
            >
              <ShoppingBag className={`w-4 h-4 ${cart.length > 0 ? 'text-[#E9631A]' : 'text-[#315762]'}`} />
              <span className="text-sm font-bold text-[#0F1F24]">
                {t('currentBill')} <span className="text-[#5B6B73] font-medium">({cart.length})</span>
              </span>
              {cart.length > 0 && (
                <span className="lg:hidden text-xs font-bold text-[#E9631A] tabular-nums">
                  · {formatINR(grandTotal)}
                </span>
              )}
            </button>
            <div className="flex items-center gap-2.5">
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMobileCartExpanded((v) => !v)}
                  className="lg:hidden text-[11px] font-semibold text-[#315762]"
                >
                  {mobileCartExpanded ? 'Hide' : 'Show'}
                </button>
              )}
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-[11px] font-medium text-[#5B6B73] hover:text-[#B91C1C] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Clear
                </button>
              )}
            </div>
          </div>

          <div className={`p-3.5 space-y-3 ${cart.length > 0 && !mobileCartExpanded ? 'hidden lg:block' : 'block'}`}>
            {/* Customer selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#5B6B73]">Customer</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickCust((v) => !v);
                    setSelectedCustomerId('');
                  }}
                  className="text-[11px] font-semibold text-[#315762] hover:text-[#E9631A] inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3 h-3" /> {showQuickCust ? 'Existing' : '+ New'}
                </button>
              </div>

              {!showQuickCust ? (
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full text-xs rounded-lg border border-[#E4E8EC] bg-white px-2.5 py-2 focus:border-[#315762] focus:outline-none"
                >
                  <option value="">Walk-in Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.phone}
                      {Number(c.udhar_balance) > 0 ? ` (Udhar ${formatINR(c.udhar_balance)})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Customer name"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="text-xs rounded-lg border border-[#E4E8EC] bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile number"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="text-xs rounded-lg border border-[#E4E8EC] bg-white px-2.5 py-1.5"
                  />
                </div>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[#5B6B73] border border-dashed border-[#DCE2E7] rounded-lg bg-[#FAFBFC]">
                {isGu
                  ? 'બિલ શરૂ કરવા વસ્તુ પર ટચ કરો, બારકોડ સ્કેન કરો અથવા વોઇસ વાપરો.'
                  : 'Tap items, scan a barcode, or use Voice to start this bill.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-[260px] lg:max-h-[360px] overflow-y-auto pr-0.5">
                {cart.map((item, idx) => {
                  const unitOpts = UNIT_OPTIONS[item.product.base_unit] || [];
                  const quickChips = QUICK_WEIGHTS[item.product.base_unit] || [];
                  const effectivePrice = item.unit_price ?? item.product.selling_price;
                  const lineTotal = calcLineTotal(item.qty_input, item.unit_input, {
                    ...item.product,
                    selling_price: effectivePrice,
                  });
                  const sInfo = cartStockInfo.byIdx[idx] || {
                    avail: Number(item.product.stock_qty || 0),
                    remaining: Number(item.product.stock_qty || 0),
                    over: false,
                  };

                  return (
                    <div
                      key={`${item.product.id}-${item.batch_id ?? 'def'}-${idx}`}
                      className={`p-2.5 rounded-lg border space-y-2 ${
                        sInfo.over
                          ? 'bg-[#FEF2F2] border-[#FECACA]'
                          : 'bg-[#F4F6F8]/80 border-[#E4E8EC]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <ProductVisual product={item.product} size="mini" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F1F24] truncate">
                              {item.product.name_gu}
                            </div>
                            <div className="text-[11px] text-[#5B6B73] flex flex-wrap items-center gap-1.5">
                              <span className="truncate">{item.product.name_en}</span>
                              <span>·</span>
                              <span className="tabular-nums font-medium">
                                {formatINR(effectivePrice)}/{item.product.base_unit}
                              </span>
                              {item.batch_label && (
                                <span className="px-1 py-0.2 rounded bg-[#FDF0E8] text-[#9A3412] text-[10px] font-bold">
                                  {item.batch_label}
                                </span>
                              )}
                            </div>
                            <div
                              className={`text-[10px] font-semibold mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums ${
                                sInfo.over ? 'text-[#B91C1C]' : 'text-[#15803D]'
                              }`}
                            >
                              <span>
                                {isGu
                                  ? `ઉપલબ્ધ: ${formatStock(sInfo.avail, item.product.base_unit)}`
                                  : `Avail: ${formatStock(sInfo.avail, item.product.base_unit)}`}
                              </span>
                              {!sInfo.over && (
                                <span className="text-[#5B6B73] font-medium">
                                  · {isGu ? `બાકી: ${formatStock(Math.max(0, sInfo.remaining), item.product.base_unit)}` : `Left: ${formatStock(Math.max(0, sInfo.remaining), item.product.base_unit)}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-bold text-[#0F1F24] tabular-nums">
                            {formatINR(lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeCartItem(idx)}
                            className="text-[#5B6B73] hover:text-[#B91C1C] p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {sInfo.over && (
                        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#B91C1C] bg-white/80 border border-[#FECACA] rounded-md px-2 py-1">
                          <span>
                            {isGu
                              ? 'સ્ટોક કરતા વધારે જથ્થો છે! ઘટાડો અથવા માલ ઉમેરો.'
                              : 'Qty exceeds stock! Reduce qty or add stock.'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuickStockProduct(item.product)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E9631A] text-white shrink-0"
                          >
                            <PackagePlus className="w-2.5 h-2.5" />
                            <span>{isGu ? '+ માલ ઉમેરો' : '+ Add Stock'}</span>
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => stepCartQty(idx, -1)}
                            className="w-6 h-6 rounded bg-white border border-[#E4E8EC] flex items-center justify-center hover:bg-[#EDF0F2]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.qty_input}
                            onChange={(e) => updateCartItem(idx, { qty_input: e.target.value })}
                            className={`w-16 text-center text-xs font-semibold tabular-nums rounded border bg-white py-1 ${
                              sInfo.over ? 'border-[#DC2626] text-[#B91C1C]' : 'border-[#E4E8EC]'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => stepCartQty(idx, 1)}
                            className="w-6 h-6 rounded bg-white border border-[#E4E8EC] flex items-center justify-center hover:bg-[#EDF0F2]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <select
                            value={item.unit_input}
                            onChange={(e) => updateCartItem(idx, { unit_input: e.target.value })}
                            className="text-[11px] font-medium rounded border border-[#E4E8EC] bg-white px-2 py-1"
                          >
                            {unitOpts.map((u) => (
                              <option key={u.value} value={u.value}>
                                {u.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {quickChips.map((chip) => (
                            <button
                              key={chip.label}
                              type="button"
                              onClick={() => updateCartItem(idx, { qty_input: chip.qty, unit_input: chip.unit })}
                              className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white border border-[#E4E8EC] hover:border-[#315762] text-[#315762]"
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-[#E4E8EC] space-y-2.5">
              {cartStockInfo.hasIssue && (
                <div className="text-[11px] font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5">
                  {isGu
                    ? 'લાલ રંગની વસ્તુઓનો સ્ટોક ઓછો છે. પેમેન્ટ પહેલા જથ્થો ઘટાડો અથવા માલ ઉમેરો.'
                    : 'Some items exceed available stock. Adjust qty or add stock before payment.'}
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-[#5B6B73]">{t('totalPayable')}</span>
                <span className="text-2xl font-extrabold tracking-tight text-[#0F1F24] tabular-nums">
                  {formatINR(grandTotal)}
                </span>
              </div>
              <button
                type="button"
                disabled={cart.length === 0 || cartStockInfo.hasIssue}
                onClick={() => {
                  setError('');
                  setPayModalOpen(true);
                }}
                className="w-full py-2.5 rounded-lg bg-[#E9631A] hover:bg-[#D35412] disabled:bg-[#E4E8EC] disabled:text-[#5B6B73] text-white text-sm font-semibold transition"
              >
                {t('collectPayment')} · {formatINR(grandTotal)}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Voice Billing Modal */}
      {voiceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-[#E4E8EC] shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E8EC] flex items-center justify-between bg-[#FAFBFC]">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#E9631A]" />
                <h3 className="text-sm font-bold text-[#0F1F24]">Voice Billing</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopVoiceSession();
                  setVoiceOpen(false);
                }}
              >
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white font-medium"
                >
                  <option value="en-IN">English / Hinglish</option>
                  <option value="gu-IN">ગુજરાતી</option>
                </select>
                <button
                  type="button"
                  onClick={toggleVoiceListening}
                  className={`flex-1 py-2 px-3 rounded-lg font-semibold inline-flex items-center justify-center gap-2 text-white transition ${
                    listening ? 'bg-[#DC2626]' : 'bg-[#E9631A] hover:bg-[#D35412]'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{listening ? 'Stop Mic' : voiceText ? 'Add More' : 'Start Mic'}</span>
                </button>
              </div>

              <textarea
                rows={3}
                value={voiceText}
                onChange={(e) => {
                  setVoiceText(e.target.value);
                  latestVoiceRef.current = e.target.value;
                }}
                placeholder='e.g. "2 kg basmati rice 500 gram sugar 1 litre oil"'
                className="w-full rounded-lg border border-[#E4E8EC] p-2.5 text-xs"
              />

              <div className="bg-[#F4F6F8] rounded-lg p-2.5 space-y-1.5 max-h-40 overflow-y-auto">
                <div className="font-semibold text-[#315762] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#E9631A]" /> Detected ({voiceMatches.length})
                </div>
                {voiceMatches.length === 0 ? (
                  <div className="text-[#5B6B73]">Say: "2 kilo chokha 500 gram khand 1 litre tel"</div>
                ) : (
                  voiceMatches.map((m, i) => (
                    <div key={i} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded border border-[#E4E8EC]">
                      <span className="font-medium truncate">
                        {m.product.emoji} {m.product.name_gu} ({m.product.name_en})
                      </span>
                      <span className="font-semibold text-[#E9631A] shrink-0">
                        {m.qty_input} {m.unit_input.toUpperCase()}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={applyVoiceItems}
                disabled={voiceMatches.length === 0}
                className="w-full py-2.5 rounded-lg bg-[#315762] hover:bg-[#24424B] disabled:bg-[#E4E8EC] disabled:text-[#5B6B73] text-white font-semibold"
              >
                Add {voiceMatches.length} Items to Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unknown Barcode Modal */}
      {unknownCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-[#E4E8EC] shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-4 py-3 border-b border-[#E4E8EC] flex items-center justify-between bg-[#FAFBFC]">
              <div>
                <div className="text-[10px] font-semibold text-[#5B6B73] uppercase tracking-wider">Unlinked Barcode</div>
                <div className="text-sm font-bold font-mono text-[#0F1F24]">{unknownCode}</div>
              </div>
              <button type="button" onClick={() => setUnknownCode(null)}>
                <X className="w-4 h-4 text-[#5B6B73]" />
              </button>
            </div>

            <div className="px-4 pt-3 pb-2.5 flex gap-2 border-b border-[#EDF0F2] bg-[#F4F6F8]/60">
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setUnknownTab('create');
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                  unknownTab === 'create'
                    ? 'bg-[#E9631A] text-white'
                    : 'bg-white border border-[#E4E8EC] text-[#0F1F24]'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" /> Add New Product
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setUnknownTab('link');
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                  unknownTab === 'link'
                    ? 'bg-[#315762] text-white'
                    : 'bg-white border border-[#E4E8EC] text-[#0F1F24]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" /> Link Existing Item
              </button>
            </div>

            <div className="p-4 overflow-y-auto text-xs space-y-3">
              {modalError && (
                <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-medium">{modalError}</div>
              )}

              {unknownTab === 'create' ? (
                <form onSubmit={handleCreateFromBarcode} className="space-y-3">
                  {offLoading && (
                    <div className="p-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[11px] font-medium">
                      {isGu
                        ? 'ફૂડ, સાબુ/શેમ્પૂ અને ઘરગથ્થુ બારકોડ ડેટાબેઝમાં વસ્તુ શોધી રહ્યા છીએ...'
                        : 'Searching product across Food, Beauty, Household & Retail databases...'}
                    </div>
                  )}
                  {!offLoading && offNote === 'found' && (
                    <div className="p-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-[11px] flex items-center gap-2.5">
                      {offSuggestedData?.image_url ? (
                        <img
                          src={offSuggestedData.image_url}
                          alt={offSuggestedName}
                          className="w-11 h-11 rounded-md object-contain bg-white border border-[#DCE2E7] shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-md bg-white border border-[#DCE2E7] flex items-center justify-center text-lg shrink-0">
                          {offSuggestedData?.emoji || '🛒'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold truncate">{offSuggestedName}</div>
                        <div className="opacity-85 truncate">
                          {[offSuggestedData?.brand, offSuggestedData?.quantity, offSuggestedData?.category]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <div className="text-[10px] opacity-80">
                          {isGu
                            ? `${offSuggestedData?.source || 'Online DB'} માંથી મળી ગયું — ફક્ત MRP/ભાવ લખીને Save કરો.`
                            : `Found via ${offSuggestedData?.source || 'External DB'} — enter MRP/selling price & Save.`}
                        </div>
                      </div>
                    </div>
                  )}
                  {!offLoading && offNote === 'not_found' && (
                    <div className="p-2.5 rounded-lg bg-[#FFF8F4] border border-[#FED7AA] text-[#9A3412] text-[11px]">
                      {isGu
                        ? 'લોકલ ભારતીય વસ્તુ લાગે છે — નામ અને MRP લખીને ૧ વાર Save કરો, આગળથી સ્કેન કરતા જ તરત બિલમાં આવી જશે!'
                        : 'Local product — fill Name & MRP below to save in your shop DB. Future scans will load instantly!'}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-medium text-[#5B6B73]">Gujarati Name</label>
                      <input
                        value={newProdForm.name_gu}
                        onChange={(e) => updateUnknownFormNames(e.target.value, newProdForm.name_en)}
                        placeholder="e.g. મેગી નૂડલ્સ"
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-medium text-[#5B6B73]">English Name *</label>
                      <input
                        required
                        autoFocus
                        value={newProdForm.name_en}
                        onChange={(e) => {
                          nameEditedRef.current = true;
                          updateUnknownFormNames(newProdForm.name_gu, e.target.value);
                        }}
                        placeholder="e.g. Chik Shampoo / Maggi"
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                      />
                    </div>
                  </div>

                  {nameMatches.length > 0 && (
                    <div className="p-2 rounded-lg bg-[#F4F6F8] border border-[#E4E8EC] space-y-1">
                      <div className="text-[10px] font-bold text-[#5B6B73]">
                        {isGu ? 'દુકાનમાં આ નામની વસ્તુ પહેલેથી છે (લિંક કરવા ટચ કરો):' : 'Already in your shop (tap to link this barcode):'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {nameMatches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={savingModal}
                            onClick={() => handleLinkExisting(m)}
                            className="px-2 py-1 rounded-md bg-white border border-[#DCE2E7] hover:border-[#E9631A] text-[10px] font-semibold text-[#0F1F24]"
                          >
                            {m.emoji} {m.name_en} ({formatINR(m.selling_price)})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-medium text-[#5B6B73]">Category</label>
                      <select
                        value={newProdForm.category}
                        onChange={(e) => {
                          newProdCategoryTouchedRef.current = true;
                          setNewProdForm({ ...newProdForm, category: e.target.value });
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-medium text-[#5B6B73]">Unit</label>
                      <select
                        value={newProdForm.base_unit}
                        onChange={(e) => {
                          newProdUnitTouchedRef.current = true;
                          setNewProdForm({ ...newProdForm, base_unit: e.target.value });
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 bg-white"
                      >
                        <option value="packet">Packet</option>
                        <option value="piece">Piece</option>
                        <option value="kg">KG</option>
                        <option value="litre">Litre</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="font-medium text-[#5B6B73]">Buy (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={newProdForm.purchase_price}
                        onChange={(e) => setNewProdForm({ ...newProdForm, purchase_price: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-medium text-[#5B6B73]">MRP / Sell (₹) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={newProdForm.selling_price}
                        onChange={(e) => setNewProdForm({ ...newProdForm, selling_price: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="font-medium text-[#5B6B73]">Stock *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={newProdForm.stock_qty}
                        onChange={(e) => setNewProdForm({ ...newProdForm, stock_qty: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E4E8EC] px-2.5 py-2"
                      />
                    </div>
                  </div>

                  <ProductPhotoField
                    imageUrl={newProdForm.image_url}
                    nameEn={newProdForm.name_en}
                    nameGu={newProdForm.name_gu}
                    category={newProdForm.category}
                    emoji={newProdForm.emoji}
                    emojis={EMOJIS}
                    isGu={isGu}
                    onImageChange={(url) => setNewProdForm((prev) => ({ ...prev, image_url: url }))}
                    onEmojiChange={(em) => setNewProdForm((prev) => ({ ...prev, emoji: em }))}
                  />

                  <button
                    type="submit"
                    disabled={savingModal}
                    className="w-full py-2.5 rounded-lg bg-[#E9631A] hover:bg-[#D35412] text-white font-semibold"
                  >
                    {savingModal ? 'Saving...' : 'Save Product & Add to Bill'}
                  </button>
                </form>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#5B6B73] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      autoFocus
                      type="text"
                      value={linkSearch}
                      onChange={(e) => setLinkSearch(e.target.value)}
                      placeholder="Search existing product..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E4E8EC]"
                    />
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-[#EDF0F2] border border-[#E4E8EC] rounded-lg">
                    {linkCandidates.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={savingModal}
                        onClick={() => handleLinkExisting(p)}
                        className="w-full text-left px-3 py-2 hover:bg-[#F4F6F8] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0F1F24] truncate">
                            {p.emoji} {p.name_gu} <span className="font-normal text-[#5B6B73]">({p.name_en})</span>
                          </div>
                          <div className="text-[10px] text-[#5B6B73]">
                            {formatINR(p.selling_price)}/{p.base_unit} · {p.barcode ? `Linked: ${p.barcode}` : 'Unlinked'}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded bg-[#315762] text-white text-[10px] font-semibold shrink-0">
                          Link
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Batch MRP Picker Modal (for Catalog clicks, Barcode Scans, and Voice Items) */}
      <BatchPickerModal
        product={activeBatchPrompt?.product || null}
        onClose={() => setBatchQueue((q) => q.slice(1))}
        onSelectBatch={(batch) => {
          const item = activeBatchPrompt;
          setBatchQueue((q) => q.slice(1));
          addToCartWithBatch(item.product, item.qty, item.unit, batch);
          playScanFeedback('success', soundEnabled);
          if (item.source !== 'catalog' && item.code) {
            pushHistory({
              code: item.code,
              status: 'added',
              label: batch.batch_label || 'Batch',
              name: item.product.name_gu,
              price: batch.selling_price,
            });
          }
        }}
      />

      {/* Scanned Customer Pickup Order Tally & Pack Modal */}
      <OrderTallyModal
        order={scannedOrder}
        products={products}
        shop={shop}
        onClose={() => setScannedOrder(null)}
        onOrderSynced={() => onRefresh?.()}
        onSaleCompleted={(sale) => {
          setScannedOrder(null);
          onSaleCompleted?.(sale);
        }}
      />

      <PaymentModal
        isOpen={payModalOpen}
        title={isGu ? 'પેમેન્ટ પદ્ધતિ પસંદ કરો' : 'Checkout · Select Payment Mode'}
        totalAmount={grandTotal}
        shop={shop}
        allowQuickCustomer={true}
        hasSelectedCustomer={Boolean(selectedCustomerId)}
        newCustName={newCustName}
        newCustPhone={newCustPhone}
        onNewCustNameChange={setNewCustName}
        onNewCustPhoneChange={setNewCustPhone}
        submitting={submitting}
        error={error}
        onClearError={() => setError('')}
        onClose={() => setPayModalOpen(false)}
        onConfirm={handleConfirmPayment}
      />

      <QuickStockInModal
        product={quickStockProduct}
        onClose={() => setQuickStockProduct(null)}
        onSaved={(updatedProd) => {
          if (updatedProd) onProductUpsert?.(updatedProd);
          onRefresh?.();
          setError('');
          setVoiceSkipped((prev) => prev.filter((p) => p.id !== quickStockProduct?.id));
          if (lastScan?.status === 'out_of_stock' && lastScan?.product?.id === quickStockProduct?.id) {
            setLastScan(null);
          }
        }}
      />

      <QrCustomerConfirmModal
        pending={pendingQrConfirm}
        busy={confirmingQrBusy}
        onConfirm={async () => {
          if (!pendingQrConfirm || confirmingQrBusy) return;
          setConfirmingQrBusy(true);
          try {
            const ord = await confirmAndCreateOrderFromQr(
              api,
              pendingQrConfirm.parsed,
              pendingQrConfirm.existingCustomer
            );
            setPendingQrConfirm(null);
            setScannedOrder(ord);
            onRefresh?.();
          } catch (err) {
            setError(translateErrorMessage(err.message, err.status, lang));
            setPendingQrConfirm(null);
          } finally {
            setConfirmingQrBusy(false);
          }
        }}
        onCancel={() => setPendingQrConfirm(null)}
      />
    </div>
  );
}
