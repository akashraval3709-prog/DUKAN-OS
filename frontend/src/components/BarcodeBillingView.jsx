import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  Copy,
  Link2,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  Unlink,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../api';
import { playScanFeedback } from '../utils/barcodeSound';
import { lookupOpenFoodFacts } from '../utils/openFoodFacts';
import { readStorage, writeStorage } from '../utils/storage';
import { UNIT_OPTIONS, calcLineTotal, formatINR, formatStock } from '../utils/units';
import BarcodeCameraScanner from './BarcodeCameraScanner';
import BatchPickerModal, { getDefaultBatch, needsBatchPicker } from './BatchPickerModal';
import PaymentModal from './PaymentModal';

const BARCODE_DRAFT_KEY = 'dukanos_barcode_draft_v1';
const CATEGORIES = [
  'Grains & Dal',
  'Oil & Ghee',
  'Spices & Staples',
  'Dry Fruits',
  'Sweets & Snacks',
  'Dairy & Daily',
];
const EMOJIS = ['🛒', '🍚', '🌾', '🧂', '🫗', '🥣', '🧡', '🌶️', '🍵', '🧈', '🥛', '🍪', '🧼', '🪥', '🍫', '🥜'];

function formatTimeNow() {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export default function BarcodeBillingView({
  products = [],
  customers = [],
  shop,
  onSaleCompleted,
  onRefresh,
}) {
  const initialDraft = useRef(readStorage(BARCODE_DRAFT_KEY, null)).current;
  const [subTab, setSubTab] = useState('scanner'); // 'scanner' | 'catalog'
  const [cameraActive, setCameraActive] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cooldownMs, setCooldownMs] = useState(1500);
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [scannerStatus, setScannerStatus] = useState('Ready — camera or USB/Bluetooth scanner gun');

  // Cart & Checkout State (persisted)
  const [cart, setCart] = useState(Array.isArray(initialDraft?.cart) ? initialDraft.cart : []);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialDraft?.selectedCustomerId || '');
  const [newCustName, setNewCustName] = useState(initialDraft?.newCustName || '');
  const [newCustPhone, setNewCustPhone] = useState(initialDraft?.newCustPhone || '');
  const [showQuickCust, setShowQuickCust] = useState(Boolean(initialDraft?.showQuickCust));
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [billError, setBillError] = useState('');

  // Scan Feedback & Activity Log
  const [sessionScanCount, setSessionScanCount] = useState(0);
  const [lastScan, setLastScan] = useState(null);
  const [scanHistory, setScanHistory] = useState([]);

  // Unknown Barcode Modal (Create New or Link Existing)
  const [unknownCode, setUnknownCode] = useState(null);
  const [unknownTab, setUnknownTab] = useState('create'); // 'create' | 'link'
  const [linkSearch, setLinkSearch] = useState('');
  const [modalError, setModalError] = useState('');
  const [savingModal, setSavingModal] = useState(false);
  const [offLoading, setOffLoading] = useState(false);
  const [offNote, setOffNote] = useState(''); // '' | 'found' | 'not_found'
  const [offSuggestedName, setOffSuggestedName] = useState('');
  const nameEditedRef = useRef(false);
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
  });

  // Catalog Tab State
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState('all'); // all | linked | unlinked
  const [editTarget, setEditTarget] = useState(null);
  const [editBarcodeVal, setEditBarcodeVal] = useState('');
  const [editScanActive, setEditScanActive] = useState(false);
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [batchPickerState, setBatchPickerState] = useState(null); // { product, code, source }

  const manualInputRef = useRef(null);
  const unknownOpenRef = useRef(false);
  const editOpenRef = useRef(false);
  const payOpenRef = useRef(false);
  const batchOpenRef = useRef(false);

  useEffect(() => {
    unknownOpenRef.current = Boolean(unknownCode);
  }, [unknownCode]);
  useEffect(() => {
    editOpenRef.current = Boolean(editTarget);
  }, [editTarget]);
  useEffect(() => {
    payOpenRef.current = payModalOpen;
  }, [payModalOpen]);
  useEffect(() => {
    batchOpenRef.current = Boolean(batchPickerState);
  }, [batchPickerState]);

  // Persist barcode bill draft across page reloads
  useEffect(() => {
    writeStorage(BARCODE_DRAFT_KEY, {
      cart,
      selectedCustomerId,
      newCustName,
      newCustPhone,
      showQuickCust,
    });
  }, [cart, selectedCustomerId, newCustName, newCustPhone, showQuickCust]);

  // Keep product metadata in cart synced with latest backend products
  useEffect(() => {
    if (!products.length) return;
    setCart((prev) =>
      prev.map((item) => {
        const fresh = products.find((p) => p.id === item.product?.id);
        return fresh ? { ...item, product: fresh } : item;
      })
    );
  }, [products]);

  const mappedProducts = useMemo(
    () => products.filter((p) => Boolean(p.barcode && String(p.barcode).trim())),
    [products]
  );

  const pushHistory = useCallback((entry) => {
    setScanHistory((prev) => [{ id: `${Date.now()}-${Math.random()}`, time: formatTimeNow(), ...entry }, ...prev].slice(0, 8));
  }, []);

  const addProductToCart = useCallback((prod, qty = 1, unit = null, batch = null) => {
    const resolvedBatch = batch || getDefaultBatch(prod);
    const batchId = resolvedBatch?.id ?? null;
    const unitPrice = resolvedBatch ? Number(resolvedBatch.selling_price) : Number(prod.selling_price);
    const batchLabel = resolvedBatch?.batch_label || null;

    let wasIncrement = false;
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.product.id === prod.id && (c.batch_id ?? null) === batchId
      );
      if (idx >= 0 && !unit) {
        wasIncrement = true;
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          product: prod,
          unit_price: unitPrice,
          batch_label: batchLabel,
          qty_input: Math.round((Number(copy[idx].qty_input) + Number(qty)) * 1000) / 1000,
        };
        return copy;
      }
      return [
        {
          product: prod,
          batch_id: batchId,
          batch_label: batchLabel,
          unit_price: unitPrice,
          qty_input: Number(qty),
          unit_input: unit || prod.base_unit,
        },
        ...prev,
      ];
    });
    return wasIncrement;
  }, []);

  const openUnknownBarcode = useCallback((code) => {
    setModalError('');
    setLinkSearch('');
    setUnknownTab('create');
    setOffNote('');
    setOffSuggestedName('');
    nameEditedRef.current = false;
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
    });
    setUnknownCode(code);

    // Non-blocking Open Food Facts auto-suggestion (user always enters MRP/selling price)
    setOffLoading(true);
    lookupOpenFoodFacts(code)
      .then((suggestion) => {
        if (!suggestion) {
          setOffNote('not_found');
          return;
        }
        setOffSuggestedName(suggestion.name_en);
        setOffNote('found');
        setNewProdForm((prev) => ({
          ...prev,
          name_en: nameEditedRef.current || prev.name_en ? prev.name_en : suggestion.name_en,
          category: suggestion.category || prev.category,
          emoji: suggestion.emoji || prev.emoji,
          base_unit: suggestion.base_unit || prev.base_unit,
        }));
      })
      .catch(() => setOffNote('not_found'))
      .finally(() => setOffLoading(false));
  }, []);

  const processBarcode = useCallback(
    async (rawCode, source = 'camera') => {
      const code = String(rawCode || '').trim();
      if (!code) return;
      if (unknownOpenRef.current || editOpenRef.current || payOpenRef.current || batchOpenRef.current) return;

      setSessionScanCount((n) => n + 1);
      setBillError('');

      // Fast local lookup first (zero latency for already loaded products)
      let match = products.find((p) => p.barcode && String(p.barcode).trim() === code);

      // Fallback exact check by backend API in case another device just linked it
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
          source,
          message: 'Barcode not linked to any product yet.',
        });
        pushHistory({ code, status: 'unknown', label: 'Not Found', source });
        openUnknownBarcode(code);
        return;
      }

      if (Number(match.stock_qty) <= 0) {
        playScanFeedback('warn', soundEnabled);
        setLastScan({
          status: 'out_of_stock',
          code,
          product: match,
          source,
          message: `${match.name_en} is out of stock (0 available).`,
        });
        pushHistory({
          code,
          status: 'out_of_stock',
          label: 'Out of Stock',
          name: match.name_gu,
          price: match.selling_price,
          source,
        });
        return;
      }

      if (needsBatchPicker(match)) {
        playScanFeedback('warn', soundEnabled);
        setBatchPickerState({ product: match, code, source });
        setLastScan({
          status: 'batch_pick',
          code,
          product: match,
          source,
          message: 'Multiple MRP batches found — select matching batch!',
        });
        return;
      }

      const defaultBatch = getDefaultBatch(match);
      const existed = cart.some(
        (c) => c.product.id === match.id && (c.batch_id ?? null) === (defaultBatch?.id ?? null)
      );
      addProductToCart(match, 1, null, defaultBatch);
      playScanFeedback('success', soundEnabled);
      setLastScan({
        status: existed ? 'incremented' : 'added',
        code,
        product: match,
        source,
        message: existed ? 'Quantity +1 updated in bill!' : 'Added directly to bill!',
      });
      pushHistory({
        code,
        status: existed ? 'incremented' : 'added',
        label: existed ? '+1 Qty' : 'Added',
        name: match.name_gu,
        price: defaultBatch ? defaultBatch.selling_price : match.selling_price,
        source,
      });
    },
    [addProductToCart, cart, onRefresh, openUnknownBarcode, products, pushHistory, soundEnabled]
  );

  // Global USB / Bluetooth barcode gun listener (rapid keystrokes ending with Enter)
  const wedgeBufferRef = useRef({ chars: '', lastTs: 0 });
  useEffect(() => {
    const onKeyDown = (e) => {
      if (subTab !== 'scanner' || unknownOpenRef.current || editOpenRef.current || payOpenRef.current || batchOpenRef.current) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      if (now - wedgeBufferRef.current.lastTs > 120) {
        wedgeBufferRef.current.chars = '';
      }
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
  }, [processBarcode, subTab]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setManualCode('');
    processBarcode(cleaned, 'manual');
    manualInputRef.current?.focus();
  };

  // Cart manipulation
  const updateQty = (idx, nextQty) => {
    setCart((prev) => {
      const copy = [...prev];
      const parsed = Math.max(0.01, Number(nextQty) || 0);
      copy[idx] = { ...copy[idx], qty_input: Math.round(parsed * 1000) / 1000 };
      return copy;
    });
  };

  const stepQty = (idx, delta) => {
    setCart((prev) => {
      const copy = [...prev];
      const current = Number(copy[idx].qty_input) || 1;
      const next = Math.round((current + delta) * 1000) / 1000;
      if (next <= 0) {
        copy.splice(idx, 1);
      } else {
        copy[idx] = { ...copy[idx], qty_input: next };
      }
      return copy;
    });
  };

  const updateUnit = (idx, nextUnit) => {
    setCart((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], unit_input: nextUnit };
      return copy;
    });
  };

  const removeCartItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalItemsQty = useMemo(
    () => Math.round(cart.reduce((sum, c) => sum + (Number(c.qty_input) || 0), 0) * 100) / 100,
    [cart]
  );

  const grandTotal = useMemo(() => {
    return (
      Math.round(
        cart.reduce(
          (sum, c) =>
            sum +
            calcLineTotal(c.qty_input, c.unit_input, {
              ...c.product,
              selling_price: c.unit_price ?? c.product.selling_price,
            }),
          0
        ) * 100
      ) / 100
    );
  }, [cart]);

  // Checkout payment confirm
  const handleConfirmPayment = async ({ payment_method, payment_details }) => {
    if (!cart.length) return;
    setBillError('');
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
      setSelectedCustomerId('');
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCust(false);
      setPayModalOpen(false);
      onSaleCompleted?.(sale);
    } catch (err) {
      setBillError(err.message || 'Could not complete sale.');
    } finally {
      setSubmitting(false);
    }
  };

  // Unknown Barcode: Create new product & auto-add to bill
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
      });
      await onRefresh?.();
      if (Number(created.stock_qty) > 0) {
        addProductToCart(created, 1);
      }
      playScanFeedback('success', soundEnabled);
      setLastScan({
        status: 'linked',
        code: unknownCode,
        product: created,
        source: 'new',
        message: 'New product created & added to bill!',
      });
      pushHistory({
        code: unknownCode,
        status: 'linked',
        label: 'Created & Added',
        name: created.name_gu,
        price: created.selling_price,
      });
      setUnknownCode(null);
    } catch (err) {
      setModalError(err.message || 'Failed to save product.');
    } finally {
      setSavingModal(false);
    }
  };

  // Unknown Barcode: Link to existing product & auto-add to bill
  const handleLinkExisting = async (prod) => {
    if (!unknownCode) return;
    setModalError('');
    setSavingModal(true);
    try {
      const updated = await api.updateProduct(prod.id, { barcode: unknownCode });
      await onRefresh?.();
      if (Number(updated.stock_qty) > 0) {
        addProductToCart(updated, 1);
      }
      playScanFeedback('success', soundEnabled);
      setLastScan({
        status: 'linked',
        code: unknownCode,
        product: updated,
        source: 'link',
        message:
          Number(updated.stock_qty) > 0
            ? 'Barcode linked & item added to bill!'
            : 'Barcode linked (note: item is out of stock).',
      });
      pushHistory({
        code: unknownCode,
        status: 'linked',
        label: 'Linked',
        name: updated.name_gu,
        price: updated.selling_price,
      });
      setUnknownCode(null);
    } catch (err) {
      setModalError(err.message || 'Failed to link barcode.');
    } finally {
      setSavingModal(false);
    }
  };

  const linkCandidates = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!q) return true;
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
    // Sort unlinked items first for convenience
    return [...list].sort((a, b) => Number(Boolean(a.barcode)) - Number(Boolean(b.barcode)));
  }, [linkSearch, products]);

  // Catalog tab filtering
  const filteredCatalog = useMemo(() => {
    return products.filter((p) => {
      const hasBc = Boolean(p.barcode && String(p.barcode).trim());
      if (catalogFilter === 'linked' && !hasBc) return false;
      if (catalogFilter === 'unlinked' && hasBc) return false;
      const q = catalogSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_gu.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [catalogFilter, catalogSearch, products]);

  const handleSaveCatalogBarcode = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError('');
    setEditSaving(true);
    try {
      await api.updateProduct(editTarget.id, {
        barcode: editBarcodeVal.trim() || null,
      });
      await onRefresh?.();
      setEditScanActive(false);
      setEditTarget(null);
    } catch (err) {
      setEditError(err.message || 'Could not update barcode.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleUnlinkBarcode = async (prod) => {
    try {
      await api.updateProduct(prod.id, { barcode: null });
      await onRefresh?.();
    } catch (err) {
      setBillError(err.message || 'Could not remove barcode.');
    }
  };

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#315762] text-[#FDBA74] flex items-center justify-center shadow-sm">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#1B3138] leading-tight">
                Barcode Billing <span className="text-sm font-medium text-[#647880]">· બારકોડ બિલિંગ</span>
              </h1>
              <p className="text-xs text-[#647880]">
                Scan any product barcode using Mobile Camera or USB Scanner Gun — auto price &amp; instant bill add!
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition ${
              soundEnabled
                ? 'bg-[#ECFDF5] text-[#15803D] border-[#15803D]/25'
                : 'bg-white text-[#647880] border-[#E2E6E8]'
            }`}
            title="Toggle scanner beep sound"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? 'Beep On' : 'Beep Off'}</span>
          </button>

          <div className="bg-white p-1 rounded-xl border border-[#E2E6E8] flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSubTab('scanner')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'scanner' ? 'bg-[#E9631A] text-white shadow-sm' : 'text-[#647880] hover:text-[#1B3138]'
              }`}
            >
              <ScanBarcode className="w-3.5 h-3.5" />
              <span>Scanner Billing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCameraActive(false);
                setSubTab('catalog');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'catalog' ? 'bg-[#315762] text-white shadow-sm' : 'text-[#647880] hover:text-[#1B3138]'
              }`}
            >
              <Barcode className="w-3.5 h-3.5" />
              <span>Barcode Catalog ({mappedProducts.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] shadow-2xs">
          <div className="text-[11px] font-semibold text-[#647880]">Session Scans</div>
          <div className="text-xl font-extrabold text-[#1B3138] tabular-nums mt-0.5">{sessionScanCount}</div>
          <div className="text-[10px] text-[#647880]">Camera + USB gun</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] shadow-2xs">
          <div className="text-[11px] font-semibold text-[#647880]">Bill Items</div>
          <div className="text-xl font-extrabold text-[#315762] tabular-nums mt-0.5">
            {cart.length} <span className="text-xs font-semibold text-[#647880]">({totalItemsQty} qty)</span>
          </div>
          <div className="text-[10px] text-[#647880]">Auto-added on scan</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] shadow-2xs">
          <div className="text-[11px] font-semibold text-[#647880]">Live Bill Total</div>
          <div className="text-xl font-extrabold text-[#E9631A] tabular-nums mt-0.5">{formatINR(grandTotal)}</div>
          <div className="text-[10px] text-[#647880]">Ready for Cash / UPI / Udhar</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] shadow-2xs">
          <div className="text-[11px] font-semibold text-[#647880]">Linked Barcodes</div>
          <div className="text-xl font-extrabold text-[#15803D] tabular-nums mt-0.5">
            {mappedProducts.length} <span className="text-xs font-semibold text-[#647880]">/ {products.length}</span>
          </div>
          <div className="text-[10px] text-[#647880]">
            {products.length - mappedProducts.length} pending mapping
          </div>
        </div>
      </div>

      {subTab === 'scanner' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT: Scanner Console */}
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white rounded-2xl border border-[#E2E6E8] p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#1B3138]">Scanner Station</h2>
                  <p className="text-[11px] text-[#647880]">{scannerStatus}</p>
                </div>
                <div className="flex items-center gap-1 bg-[#EFEFEF] p-0.5 rounded-lg text-[10px] font-bold">
                  {[1000, 1500, 2500].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => setCooldownMs(ms)}
                      className={`px-2 py-1 rounded-md transition ${
                        cooldownMs === ms ? 'bg-white text-[#315762] shadow-2xs' : 'text-[#647880]'
                      }`}
                      title="Delay before same barcode can scan again"
                    >
                      {ms / 1000}s
                    </button>
                  ))}
                </div>
              </div>

              <BarcodeCameraScanner
                active={cameraActive}
                cooldownMs={cooldownMs}
                onScan={(code) => processBarcode(code, 'camera')}
                onStatusChange={setScannerStatus}
                onActiveChange={setCameraActive}
              />

              {/* USB / Bluetooth Gun & Manual Barcode Input */}
              <form onSubmit={handleManualSubmit} className="pt-2 border-t border-[#EFEFEF] space-y-1.5">
                <label className="text-[11px] font-bold text-[#315762] flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Barcode className="w-3.5 h-3.5 text-[#E9631A]" />
                    USB / Bluetooth Scanner or Manual Barcode
                  </span>
                  <span className="text-[10px] font-medium text-[#647880]">Press Enter</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={manualInputRef}
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="Scan gun or enter e.g. 8901030895210..."
                    className="flex-1 rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/50 px-3 py-2.5 text-xs font-mono font-semibold focus:outline-none focus:border-[#E9631A] focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={lookingUp || !manualCode.trim()}
                    className="px-4 py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap transition"
                  >
                    {lookingUp ? 'Checking...' : 'Scan / Add'}
                  </button>
                </div>
              </form>

              {/* Last Scan Feedback Banner */}
              {lastScan && (
                <div
                  className={`rounded-xl p-3 border text-xs flex items-start justify-between gap-2 ${
                    lastScan.status === 'unknown'
                      ? 'bg-[#FEF2F2] border-[#DC2626]/25 text-[#991B1B]'
                      : lastScan.status === 'out_of_stock'
                      ? 'bg-[#FFFBEB] border-[#F59E0B]/35 text-[#92400E]'
                      : 'bg-[#ECFDF5] border-[#15803D]/25 text-[#14532D]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {lastScan.status === 'unknown' || lastScan.status === 'out_of_stock' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#15803D]" />
                    )}
                    <div className="min-w-0">
                      <div className="font-extrabold truncate">
                        {lastScan.product
                          ? `${lastScan.product.emoji} ${lastScan.product.name_gu} (${lastScan.product.name_en})`
                          : `Barcode: ${lastScan.code}`}
                      </div>
                      <div className="text-[11px] opacity-90">{lastScan.message}</div>
                      {lastScan.product && (
                        <div className="text-[11px] font-bold mt-0.5 tabular-nums">
                          {formatINR(lastScan.product.selling_price)} / {lastScan.product.base_unit.toUpperCase()} · Stock:{' '}
                          {formatStock(lastScan.product.stock_qty, lastScan.product.base_unit)}
                        </div>
                      )}
                    </div>
                  </div>
                  {lastScan.status === 'unknown' && (
                    <button
                      type="button"
                      onClick={() => openUnknownBarcode(lastScan.code)}
                      className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-[10px] font-bold whitespace-nowrap"
                    >
                      Add / Link
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Recent Scan Activity */}
            <div className="bg-white rounded-2xl border border-[#E2E6E8] p-4 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-[#1B3138] uppercase tracking-wide">Recent Scan Feed</h3>
                {scanHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setScanHistory([])}
                    className="text-[10px] font-semibold text-[#647880] hover:text-[#1B3138]"
                  >
                    Clear
                  </button>
                )}
              </div>

              {scanHistory.length === 0 ? (
                <div className="text-[11px] text-[#647880] bg-[#EFEFEF]/60 rounded-xl p-3 text-center">
                  No scans yet in this session. Scan a product barcode to see live price &amp; bill status here.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {scanHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#EFEFEF]/50 border border-[#E2E6E8]/70 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#1B3138] truncate">
                          {h.name || <span className="font-mono">{h.code}</span>}
                        </div>
                        <div className="text-[10px] text-[#647880] font-mono">
                          {h.code} · {h.time}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {h.price !== undefined && (
                          <span className="font-bold text-[#315762] tabular-nums">{formatINR(h.price)}</span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            h.status === 'unknown'
                              ? 'bg-[#FEF2F2] text-[#DC2626]'
                              : h.status === 'out_of_stock'
                              ? 'bg-[#FFFBEB] text-[#D97706]'
                              : 'bg-[#ECFDF5] text-[#15803D]'
                          }`}
                        >
                          {h.label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Tap Mapped Barcodes (optional fast test / counter helper) */}
            {mappedProducts.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#E2E6E8] p-4 space-y-2 shadow-2xs">
                <div className="text-[11px] font-extrabold text-[#1B3138] uppercase tracking-wide">
                  Linked Barcode Quick-Tap ({mappedProducts.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {mappedProducts.slice(0, 8).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => processBarcode(p.barcode, 'quick')}
                      className="px-2.5 py-1.5 rounded-xl bg-[#EFEFEF]/75 hover:bg-[#FDF0E8] border border-[#E2E6E8] text-[11px] font-semibold text-[#1B3138] inline-flex items-center gap-1.5 transition"
                    >
                      <span>{p.emoji}</span>
                      <span className="max-w-[110px] truncate">{p.name_en}</span>
                      <span className="text-[#E9631A] font-bold tabular-nums">{formatINR(p.selling_price)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Express Live Bill Cart */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-[#E2E6E8] shadow-2xs overflow-hidden flex flex-col">
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="w-5 h-5 text-[#FDBA74]" />
                <div>
                  <h2 className="text-sm font-extrabold leading-tight">Express Scanned Bill</h2>
                  <p className="text-[11px] text-white/75">
                    {cart.length} products · {totalItemsQty} total qty
                  </p>
                </div>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setBillError('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold inline-flex items-center gap-1 transition"
                >
                  <RotateCcw className="w-3 h-3" /> Clear
                </button>
              )}
            </div>

            <div className="p-4 space-y-3 flex-1">
              {billError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#DC2626]/25 text-[#DC2626] text-xs font-semibold">
                  {billError}
                </div>
              )}

              {cart.length === 0 ? (
                <div className="py-14 px-4 text-center space-y-2 border-2 border-dashed border-[#E2E6E8] rounded-2xl bg-[#EFEFEF]/30">
                  <ScanBarcode className="w-10 h-10 text-[#647880]/60 mx-auto" />
                  <div className="text-sm font-extrabold text-[#315762]">Bill is Empty</div>
                  <p className="text-xs text-[#647880] max-w-sm mx-auto">
                    Scan any barcode with your mobile camera or USB gun. Price, stock &amp; unit load automatically and add straight into this bill!
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('catalog')}
                    className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#315762] text-white text-xs font-bold hover:bg-[#24424B] transition"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Link Barcodes to Products ({mappedProducts.length}/{products.length})</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {cart.map((item, idx) => {
                    const effectivePrice = item.unit_price ?? item.product.selling_price;
                    const lineTotal = calcLineTotal(item.qty_input, item.unit_input, {
                      ...item.product,
                      selling_price: effectivePrice,
                    });
                    const units = UNIT_OPTIONS[item.product.base_unit] || [
                      { value: item.product.base_unit, label: item.product.base_unit },
                    ];
                    return (
                      <div
                        key={`${item.product.id}-${item.batch_id ?? 'def'}-${idx}`}
                        className="rounded-xl border border-[#E2E6E8] bg-[#EFEFEF]/35 p-3 space-y-2 hover:border-[#315762]/30 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="text-xl leading-none mt-0.5">{item.product.emoji}</span>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-[#1B3138] truncate">
                                {item.product.name_gu}
                                <span className="ml-1.5 font-semibold text-[#647880]">({item.product.name_en})</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] text-[#647880]">
                                <span className="tabular-nums font-semibold">
                                  Rate: {formatINR(effectivePrice)}/{item.product.base_unit}
                                </span>
                                {item.batch_label && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#FDF0E8] border border-[#E9631A]/25 text-[#9A3412] font-bold">
                                    {item.batch_label}
                                  </span>
                                )}
                                {item.product.barcode && (
                                  <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-[#E2E6E8]">
                                    {item.product.barcode}
                                  </span>
                                )}
                                <span className="text-[#15803D] font-semibold">
                                  Stock: {formatStock(item.product.stock_qty, item.product.base_unit)}
                                </span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeCartItem(idx)}
                            className="p-1.5 rounded-lg text-[#647880] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition"
                            title="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => stepQty(idx, -1)}
                              className="w-7 h-7 rounded-lg bg-white border border-[#E2E6E8] flex items-center justify-center hover:bg-[#EFEFEF]"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={item.qty_input}
                              onChange={(e) => updateQty(idx, e.target.value)}
                              className="w-16 text-center rounded-lg border border-[#E2E6E8] bg-white py-1 text-xs font-extrabold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => stepQty(idx, 1)}
                              className="w-7 h-7 rounded-lg bg-white border border-[#E2E6E8] flex items-center justify-center hover:bg-[#EFEFEF]"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <select
                              value={item.unit_input}
                              onChange={(e) => updateUnit(idx, e.target.value)}
                              className="rounded-lg border border-[#E2E6E8] bg-white px-2 py-1 text-[11px] font-semibold"
                            >
                              {units.map((u) => (
                                <option key={u.value} value={u.value}>
                                  {u.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="text-sm font-extrabold text-[#1B3138] tabular-nums">
                            {formatINR(lineTotal)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Optional Customer Selection */}
              <div className="pt-3 border-t border-[#E2E6E8] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-[#315762]">Customer (Optional · for WhatsApp / Udhar)</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickCust((v) => !v);
                      if (!showQuickCust) setSelectedCustomerId('');
                    }}
                    className="text-[11px] font-bold text-[#E9631A] inline-flex items-center gap-1 hover:underline"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showQuickCust ? 'Pick Existing' : '+ New Customer'}
                  </button>
                </div>

                {showQuickCust ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      placeholder="Customer name"
                      className="rounded-xl border border-[#E2E6E8] px-3 py-2 text-xs"
                    />
                    <input
                      type="tel"
                      value={newCustPhone}
                      onChange={(e) => setNewCustPhone(e.target.value)}
                      placeholder="Mobile number (10 digits)"
                      className="rounded-xl border border-[#E2E6E8] px-3 py-2 text-xs"
                    />
                  </div>
                ) : (
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E6E8] bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value="">Walk-in Customer (Cash / UPI)</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.phone} {Number(c.udhar_balance) > 0 ? `(Udhar: ₹${c.udhar_balance})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Total & Checkout */}
              <div className="pt-3 border-t border-[#E2E6E8] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold text-[#647880]">Grand Total</div>
                  <div className="text-2xl font-extrabold text-[#1B3138] tabular-nums">{formatINR(grandTotal)}</div>
                </div>
                <button
                  type="button"
                  disabled={!cart.length}
                  onClick={() => {
                    setBillError('');
                    setPayModalOpen(true);
                  }}
                  className="px-6 py-3 rounded-xl bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-45 text-white text-xs sm:text-sm font-extrabold shadow-md inline-flex items-center gap-2 transition"
                >
                  <Check className="w-4 h-4" />
                  <span>Collect Payment &amp; Bill</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* CATALOG TAB: Manage Product Barcodes */
        <div className="space-y-3">
          <div className="bg-white rounded-2xl p-3.5 border border-[#E2E6E8] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#647880] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search by product name, category, or barcode..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#EFEFEF]/70 border border-[#E2E6E8] focus:outline-none focus:border-[#E9631A]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {[
                { id: 'all', label: `All (${products.length})` },
                { id: 'linked', label: `Linked (${mappedProducts.length})` },
                { id: 'unlinked', label: `Unlinked (${products.length - mappedProducts.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCatalogFilter(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    catalogFilter === t.id ? 'bg-[#315762] text-white' : 'bg-[#EFEFEF] text-[#647880]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E6E8] overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#EFEFEF]/70 border-b border-[#E2E6E8] text-[#647880] uppercase text-[11px]">
                    <th className="py-3 px-4 font-bold">Product</th>
                    <th className="py-3 px-4 font-bold">Rate / Stock</th>
                    <th className="py-3 px-4 font-bold">Assigned Barcode</th>
                    <th className="py-3 px-4 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEF]">
                  {filteredCatalog.map((p) => (
                    <tr key={p.id} className="hover:bg-[#EFEFEF]/35 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xl">{p.emoji}</span>
                          <div>
                            <div className="font-bold text-[#1B3138]">{p.name_gu}</div>
                            <div className="text-[11px] text-[#647880]">
                              {p.name_en} · {p.category}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <div className="font-bold text-[#1B3138]">
                          {formatINR(p.selling_price)} / {p.base_unit}
                        </div>
                        <div className="text-[11px] text-[#647880]">
                          Stock: {formatStock(p.stock_qty, p.base_unit)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {p.barcode ? (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ECFDF5] border border-[#15803D]/20 text-[#14532D] font-mono text-[11px] font-bold">
                            <Barcode className="w-3.5 h-3.5" />
                            <span>{p.barcode}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(p.barcode)}
                              className="ml-1 text-[#15803D] hover:text-[#14532D]"
                              title="Copy barcode"
                            >
                              {copiedCode === p.barcode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#EFEFEF] text-[#647880] text-[11px] font-semibold">
                            Not Linked
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {Number(p.stock_qty) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                addProductToCart(p, 1);
                                playScanFeedback('success', soundEnabled);
                                setSubTab('scanner');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FDF0E8] text-[#E9631A] hover:bg-[#FDE2D1] text-[11px] font-bold transition"
                            >
                              + Bill
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditError('');
                              setEditBarcodeVal(p.barcode || '');
                              setEditScanActive(false);
                              setEditTarget(p);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#315762] hover:bg-[#24424B] text-white text-[11px] font-bold inline-flex items-center gap-1 transition"
                          >
                            <ScanBarcode className="w-3 h-3" />
                            <span>{p.barcode ? 'Edit' : 'Assign'}</span>
                          </button>
                          {p.barcode && (
                            <button
                              type="button"
                              onClick={() => handleUnlinkBarcode(p)}
                              className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2] transition"
                              title="Unlink barcode"
                            >
                              <Unlink className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Unknown Barcode — Create New OR Link Existing */}
      {unknownCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E2E6E8] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-[#FDBA74] font-bold uppercase tracking-wide">New / Unlinked Barcode</div>
                <div className="text-sm font-extrabold font-mono">{unknownCode}</div>
              </div>
              <button
                type="button"
                onClick={() => setUnknownCode(null)}
                className="text-white/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3 flex gap-2 border-b border-[#EFEFEF] pb-3 bg-[#EFEFEF]/40">
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setUnknownTab('create');
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                  unknownTab === 'create'
                    ? 'bg-[#E9631A] text-white shadow-sm'
                    : 'bg-white border border-[#E2E6E8] text-[#315762]'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>Add New Product</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setUnknownTab('link');
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                  unknownTab === 'link'
                    ? 'bg-[#315762] text-white shadow-sm'
                    : 'bg-white border border-[#E2E6E8] text-[#315762]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Link Existing Item</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto text-xs space-y-3">
              {modalError && (
                <div className="p-2.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] font-semibold">{modalError}</div>
              )}

              {unknownTab === 'create' ? (
                <form onSubmit={handleCreateFromBarcode} className="space-y-3">
                  {offLoading && (
                    <div className="p-2.5 rounded-xl bg-[#EFF6FF] border border-[#3B82F6]/25 text-[#1D4ED8] text-[11px] font-semibold">
                      Checking Open Food Facts for product name suggestion...
                    </div>
                  )}
                  {!offLoading && offNote === 'found' && (
                    <div className="p-2.5 rounded-xl bg-[#ECFDF5] border border-[#15803D]/25 text-[#14532D] text-[11px] font-semibold">
                      Suggested from Open Food Facts: <strong>{offSuggestedName}</strong> — verify name &amp; enter Indian MRP/selling price below.
                    </div>
                  )}
                  {!offLoading && offNote === 'not_found' && (
                    <div className="p-2 rounded-xl bg-[#EFEFEF]/80 text-[#647880] text-[11px] font-medium">
                      No online suggestion found for this barcode — enter product details manually.
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-[#647880]">Gujarati Name</label>
                      <input
                        value={newProdForm.name_gu}
                        onChange={(e) => setNewProdForm({ ...newProdForm, name_gu: e.target.value })}
                        placeholder="દા.ત. મેગી નૂડલ્સ"
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#647880]">English Name *</label>
                      <input
                        required
                        autoFocus
                        value={newProdForm.name_en}
                        onChange={(e) => {
                          nameEditedRef.current = true;
                          setNewProdForm({ ...newProdForm, name_en: e.target.value });
                        }}
                        placeholder="e.g. Maggi Noodles"
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-[#647880]">Category</label>
                      <select
                        value={newProdForm.category}
                        onChange={(e) => setNewProdForm({ ...newProdForm, category: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 bg-white"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-[#647880]">Unit</label>
                      <select
                        value={newProdForm.base_unit}
                        onChange={(e) => setNewProdForm({ ...newProdForm, base_unit: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2 bg-white"
                      >
                        <option value="packet">Packet</option>
                        <option value="piece">Piece</option>
                        <option value="kg">KG</option>
                        <option value="litre">Litre</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="font-semibold text-[#647880]">Buy (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={newProdForm.purchase_price}
                        onChange={(e) => setNewProdForm({ ...newProdForm, purchase_price: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#647880]">Sell (₹) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={newProdForm.selling_price}
                        onChange={(e) => setNewProdForm({ ...newProdForm, selling_price: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#647880]">Stock *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={newProdForm.stock_qty}
                        onChange={(e) => setNewProdForm({ ...newProdForm, stock_qty: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-[#647880]">Icon</label>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setNewProdForm({ ...newProdForm, emoji: em })}
                          className={`w-7 h-7 rounded-lg border text-sm ${
                            newProdForm.emoji === em ? 'border-[#E9631A] bg-[#FDF0E8]' : 'border-[#E2E6E8]'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingModal}
                    className="w-full py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white font-extrabold shadow-sm transition"
                  >
                    {savingModal ? 'Saving...' : 'Save Barcode Product & Add to Bill'}
                  </button>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#647880] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      autoFocus
                      type="text"
                      value={linkSearch}
                      onChange={(e) => setLinkSearch(e.target.value)}
                      placeholder="Search existing product (e.g. Parle-G, Colgate)..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E2E6E8]"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1.5">
                    {linkCandidates.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={savingModal}
                        onClick={() => handleLinkExisting(p)}
                        className="w-full text-left p-2.5 rounded-xl border border-[#E2E6E8] hover:border-[#E9631A] hover:bg-[#FDF0E8]/60 flex items-center justify-between gap-2 transition"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#1B3138] truncate">
                            {p.emoji} {p.name_gu} <span className="text-[#647880] font-normal">({p.name_en})</span>
                          </div>
                          <div className="text-[10px] text-[#647880]">
                            {formatINR(p.selling_price)} / {p.base_unit} · Stock:{' '}
                            {formatStock(p.stock_qty, p.base_unit)}
                            {p.barcode ? ` · Current: ${p.barcode}` : ' · Unlinked'}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#315762] text-white text-[10px] font-bold shrink-0">
                          Link &amp; Add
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

      {/* MODAL: Assign / Edit Barcode from Catalog */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveCatalogBarcode}
            className="bg-white rounded-2xl max-w-md w-full border border-[#E2E6E8] shadow-2xl overflow-hidden"
          >
            <div className="bg-[#315762] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-white/75">Assign / Edit Barcode</div>
                <div className="text-sm font-bold">
                  {editTarget.emoji} {editTarget.name_gu} ({editTarget.name_en})
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditScanActive(false);
                  setEditTarget(null);
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {editError && <div className="p-2.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] font-semibold">{editError}</div>}

              <div>
                <label className="font-semibold text-[#647880]">Barcode Number (leave empty to unlink)</label>
                <input
                  type="text"
                  autoFocus
                  value={editBarcodeVal}
                  onChange={(e) => setEditBarcodeVal(e.target.value)}
                  placeholder="e.g. 8901030895210"
                  className="mt-1 w-full rounded-xl border border-[#E2E6E8] px-3 py-2.5 font-mono font-bold"
                />
              </div>

              <BarcodeCameraScanner
                active={editScanActive}
                singleShot={true}
                compact={true}
                onActiveChange={setEditScanActive}
                onScan={(code) => {
                  setEditBarcodeVal(code);
                  playScanFeedback('success', soundEnabled);
                }}
              />

              <button
                type="submit"
                disabled={editSaving}
                className="w-full py-2.5 rounded-xl bg-[#E9631A] hover:bg-[#D35412] text-white font-bold transition"
              >
                {editSaving ? 'Saving...' : 'Save Barcode'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Batch MRP Picker Modal (shown only when 2+ different-price batches are active) */}
      <BatchPickerModal
        product={batchPickerState?.product || null}
        onClose={() => setBatchPickerState(null)}
        onSelectBatch={(batch) => {
          const { product, code, source } = batchPickerState;
          setBatchPickerState(null);
          const existed = cart.some(
            (c) => c.product.id === product.id && (c.batch_id ?? null) === batch.id
          );
          addProductToCart(product, 1, null, batch);
          playScanFeedback('success', soundEnabled);
          setLastScan({
            status: existed ? 'incremented' : 'added',
            code,
            product: { ...product, selling_price: batch.selling_price, stock_qty: batch.stock_qty },
            source,
            message: `${batch.batch_label || 'Batch'} (${formatINR(batch.selling_price)}) added to bill!`,
          });
          pushHistory({
            code,
            status: existed ? 'incremented' : 'added',
            label: `${batch.batch_label || 'Batch'} ${existed ? '+1' : 'Added'}`,
            name: product.name_gu,
            price: batch.selling_price,
            source,
          });
        }}
      />

      {/* Checkout Payment Modal */}
      <PaymentModal
        isOpen={payModalOpen}
        title="Barcode Express Bill · Select Payment Mode"
        totalAmount={grandTotal}
        shop={shop}
        allowQuickCustomer={true}
        hasSelectedCustomer={Boolean(selectedCustomerId)}
        newCustName={newCustName}
        newCustPhone={newCustPhone}
        onNewCustNameChange={setNewCustName}
        onNewCustPhoneChange={setNewCustPhone}
        submitting={submitting}
        error={billError}
        onClearError={() => setBillError('')}
        onClose={() => setPayModalOpen(false)}
        onConfirm={handleConfirmPayment}
      />
    </div>
  );
}
