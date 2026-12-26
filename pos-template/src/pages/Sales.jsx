import { shelfRows, soldRows } from '../lib/productVariants';
import { fromDb } from '../lib/dbTime';
import { useLocation } from 'react-router-dom';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { printLines } from '../lib/receiptPrint';
import { 
  ShoppingCart, 
  Search, 
  Plus, 
  Minus, 
  Trash2, 
  Package,
  TableProperties,
  Receipt,
  CreditCard,
  Calculator,
  User,
  X,
  Check,
  Utensils,
  Grid3x3,
  PauseCircle,
  Clock,
  Play,
  ListOrdered,
  RotateCcw,
  Lock,
  Unlock,
  History,
  FileText,
  Printer,
  Wallet,
  CircleDollarSign,
  Eye,
  RefreshCw,
  MenuSquare,
  ChevronRight
} from 'lucide-react';
import { POSConfiguration } from '../lib/POSConfiguration';
import { useAppConfig } from '../hooks/useAppConfig';
import { getCurrencySymbol } from '../utils/currency';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../contexts/PermissionsContext';
import { getIconComponent } from '../components/CategoryIconPicker';
import NumericKeypad from '../components/NumericKeypad';
import { activityLog } from '../utils/activityLog';
import { getImageStyle } from '../utils/imageSettings';
import { Label } from '../components/ui/label';
import { Separator } from '../components/ui/separator';
import { Switch } from '../components/ui/switch';
import { figures, tr, getLocale } from '@/lib/i18n';

const FamilyIcon = ({ iconName, className = 'w-5 h-5' }) => {
  const IconComponent = getIconComponent(iconName);
  if (!IconComponent) return null;
  return <IconComponent className={className} />;
};

const Sales = () => {
  const [cart, setCart] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountPercentage, setDiscountPercentage] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('Tout');
  const [selectedTableForOrder, setSelectedTableForOrder] = useState(null);
  const [showTableSelector, setShowTableSelector] = useState(false);
  const [animatingCard, setAnimatingCard] = useState(null);
  const [selectedCard, setSelectedCard] = useState(null);
  const [keypadValue, setKeypadValue] = useState("");
  const [drawerStatus, setDrawerStatus] = useState('closed');
  const [showPaymentMethods, setShowPaymentMethods] = useState(false);
  const [localNotification, setLocalNotification] = useState(null);
  const [showCalculator, setShowCalculator] = useState(false);
  const [calculatorPosition, setCalculatorPosition] = useState({ x: 50, y: 50 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showCustomerSelector, setShowCustomerSelector] = useState(false);
  const [customersList, setCustomersList] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showQuickCreateCustomer, setShowQuickCreateCustomer] = useState(false);
  const [quickCustomerForm, setQuickCustomerForm] = useState({ name: '', phone: '', email: '' });
  const [families, setFamilies] = useState([]);
  const [heldOrders, setHeldOrders] = useState([]);
  const [showHeldOrders, setShowHeldOrders] = useState(false);
  const [editingQuantityId, setEditingQuantityId] = useState(null);
  const [quantityInput, setQuantityInput] = useState('');
  const [sessionOrders, setSessionOrders] = useState(() => {
    try {
      const saved = localStorage.getItem('pos_session_orders');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [showSessionOrders, setShowSessionOrders] = useState(false);
  useEffect(() => {
    const capped = sessionOrders.slice(0, 20);
    localStorage.setItem('pos_session_orders', JSON.stringify(capped));
  }, [sessionOrders]);
  const [paymentAmountReceived, setPaymentAmountReceived] = useState('');
  const [activeShift, setActiveShift] = useState(null);
  const [showOpenShiftDialog, setShowOpenShiftDialog] = useState(false);
  const [showCloseShiftDialog, setShowCloseShiftDialog] = useState(false);
  const [openingFloat, setOpeningFloat] = useState('');
  const [closingActual, setClosingActual] = useState('');
  const [shiftSummary, setShiftSummary] = useState(null);
  const [showShiftSummary, setShowShiftSummary] = useState(false);
  const [vatRates, setVatRates] = useState([]);
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [autoPrint, setAutoPrint] = useState(true);
  const shiftCheckedRef = useRef(false);

  const [showTicketHistory, setShowTicketHistory] = useState(false);
  const [salesHistory, setSalesHistory] = useState([]);
  const [salesHistoryTotal, setSalesHistoryTotal] = useState(0);
  const [salesHistoryPage, setSalesHistoryPage] = useState(0);
  const [salesHistorySearch, setSalesHistorySearch] = useState('');
  const [selectedSaleDetail, setSelectedSaleDetail] = useState(null);
  const [showSaleDetail, setShowSaleDetail] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [pendingPrintSale, setPendingPrintSale] = useState(null);

  const [showPendingComplete, setShowPendingComplete] = useState(false);
  const [pendingSaleToComplete, setPendingSaleToComplete] = useState(null);
  const [pendingPaymentMethod, setPendingPaymentMethod] = useState('Espèces');

  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isOpeningDrawer, setIsOpeningDrawer] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  const [keypadOperator, setKeypadOperator] = useState(null);

  const { config: electronConfig, loading: configLoading } = useAppConfig();
  const { user } = useAuth();
  const salesPerms = usePermissions('sales');

  const getConfig = () => {
    if (electronConfig && electronConfig.theme) {
      return POSConfiguration.createConfig(electronConfig.theme);
    }
    if (typeof window !== 'undefined' && window.themeConfig) {
      return POSConfiguration.createConfig(window.themeConfig);
    }
    return POSConfiguration.createConfig({
      primaryColor: '#3b82f6',
      secondaryColor: '#1e40af',
      backgroundColor: '#ffffff',
      textColor: '#1f2937',
      textMutedColor: '#6b7280',
      cardBorderColor: '#e5e7eb',
      currency: 'DT',
      currencyPosition: 'after',
      taxRate: 19
    });
  };

  const config = getConfig();
  const cardClasses = POSConfiguration.getCardClasses(config);
  const gridClasses = POSConfiguration.getGridClasses(config);

  const isBarcodeEnabled = electronConfig?.modules
    ? electronConfig.modules.some(m => (m.name || m) === 'barcode' && m.isEnabled !== false)
    : true;

  const isTablesEnabled = electronConfig?.modules
    ? electronConfig.modules.some(m => (m.name || m) === 'tables' && m.isEnabled !== false)
    : false;

  const isCustomersEnabled = electronConfig?.modules
    ? electronConfig.modules.some(m => (m.name || m) === 'customer-management' && m.isEnabled !== false)
    : false;

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      .cart-scroll::-webkit-scrollbar { width: 5px; }
      .cart-scroll::-webkit-scrollbar-track { background: transparent; }
      .cart-scroll::-webkit-scrollbar-thumb { background: #d1d5db; border-radius: 999px; }
      .cart-scroll::-webkit-scrollbar-thumb:hover { background: #9ca3af; }
      .cat-scroll::-webkit-scrollbar { height: 4px; }
      .cat-scroll::-webkit-scrollbar-track { background: transparent; }
      .cat-scroll::-webkit-scrollbar-thumb { background: #d1d5db; border-radius: 999px; }
    `;
    document.head.appendChild(style);
    return () => document.head.removeChild(style);
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('pos-navbar-toggle', { detail: { hidden: navHidden } }));
    return () => window.dispatchEvent(new CustomEvent('pos-navbar-toggle', { detail: { hidden: false } }));
  }, [navHidden]);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (isDragging) {
        setCalculatorPosition({
          x: Math.max(0, Math.min(window.innerWidth - 280, e.clientX - dragOffset.x)),
          y: Math.max(0, Math.min(window.innerHeight - 400, e.clientY - dragOffset.y))
        });
      }
    };
    const handleMouseUp = () => setIsDragging(false);
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, dragOffset]);

  const [products, setProducts] = useState([]);
  const [availableTables, setAvailableTables] = useState([]);

  useEffect(() => {
    loadProductsFromDB();
    loadFamiliesFromDB();
    loadHeldOrdersFromDB();
    loadActiveShift();
    loadVatRatesFromDB();
    loadTaxSettings();
    loadAutoPrintSetting();
  }, []);

  // Tables and customers only when the licence includes them: their channels refuse
  // otherwise (security/channelRules.cjs CHANNEL_MODULES).
  useEffect(() => {
    if (isTablesEnabled) loadTablesFromDB();
  }, [isTablesEnabled]);
  useEffect(() => {
    if (isCustomersEnabled) loadCustomersList();
  }, [isCustomersEnabled]);

  useEffect(() => {
    if (activeShift || showOpenShiftDialog || showCloseShiftDialog) return;
    const blockKeys = (e) => {
      if (e.key === 'Escape') return;
      if (e.key === 'Tab') { e.preventDefault(); return; }
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    window.addEventListener('keydown', blockKeys, true);
    return () => window.removeEventListener('keydown', blockKeys, true);
  }, [activeShift, showOpenShiftDialog, showCloseShiftDialog]);

  const loadTaxSettings = async () => {
    try {
      if (window.electronAPI?.getAllSettings) {
        const dbSettings = await window.electronAPI.getAllSettings();
        if (dbSettings) {
          // Absent = on, as the designed checkout (electron/sales/pricing.cjs taxEnabled).
          const value = dbSettings.taxEnabled;
          setTaxEnabled(value === undefined || value === null || value === 'true' || value === true || value === '1' || value === 1);
        }
      }
    } catch (error) {
      console.warn('Could not load tax settings:', error);
    }
  };

  const loadAutoPrintSetting = async () => {
    try {
      if (window.electronAPI?.getAllSettings) {
        const dbSettings = await window.electronAPI.getAllSettings();
        if (dbSettings) {
          setAutoPrint(dbSettings.printReceipts === 'true' || dbSettings.printReceipts === true);
        }
      }
    } catch (error) {
      console.warn('Could not load auto-print setting:', error);
    }
  };

  const loadCustomersList = async () => {
    try {
      if (window.electronAPI?.getCustomers) {
        const data = await window.electronAPI.getCustomers();
        setCustomersList(data || []);
      }
    } catch (error) {
      console.warn('Could not load customers:', error);
    }
  };

  const filteredCustomersList = useMemo(() => {
    if (!customerSearch.trim()) return customersList.filter(c => c.is_active !== 0);
    const q = customerSearch.toLowerCase();
    return customersList.filter(c =>
      (c.is_active !== 0) && (
        c.name.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q)
      )
    );
  }, [customersList, customerSearch]);

  const handleQuickCreateCustomer = async () => {
    if (!quickCustomerForm.name.trim()) return;
    try {
      const result = await window.electronAPI.addCustomer({
        name: quickCustomerForm.name.trim(),
        phone: quickCustomerForm.phone.trim(),
        email: quickCustomerForm.email.trim()
      });
      if (result && result.id) {
        const newCustomer = { id: result.id, name: quickCustomerForm.name.trim(), phone: quickCustomerForm.phone.trim(), email: quickCustomerForm.email.trim(), loyalty_points: 0, is_active: 1 };
        setCustomersList(prev => [...prev, newCustomer]);
        setSelectedCustomer(newCustomer);
        setShowQuickCreateCustomer(false);
        setQuickCustomerForm({ name: '', phone: '', email: '' });
        setShowCustomerSelector(false);
      }
    } catch (error) {
      console.error('Quick create customer failed:', error);
    }
  };

  const loadActiveShift = async () => {
    try {
      if (window.electronAPI?.getActiveShift) {
        const shift = await window.electronAPI.getActiveShift();
        // Another user's till does not take this user's sales.
        if (shift && shift.mine !== false) {
          setActiveShift(shift);
          shiftCheckedRef.current = true;
        } else if (!shiftCheckedRef.current) {
          shiftCheckedRef.current = true;
          setShowOpenShiftDialog(true);
        }
      }
    } catch (error) {
      console.error('Failed to load active shift:', error);
    }
  };

  const handleOpenShift = async () => {
    try {
      if (window.electronAPI?.openShift) {
        const shift = await window.electronAPI.openShift({
          user_id: user?.id || null,
          user_name: user?.full_name || user?.name || tr('Caissier'),
          opening_float: parseFloat(openingFloat) || 0
        });
        if (shift) {
          const newShift = { id: shift.id, opening_float: parseFloat(openingFloat) || 0, opened_at: new Date().toISOString(), status: 'open', cash_sales: 0, card_sales: 0, other_sales: 0 };
          setActiveShift(newShift);
          setShowOpenShiftDialog(false);
          setOpeningFloat('100');
        }
      }
    } catch (error) {
      console.error('Failed to open shift:', error);
    }
  };

  const handleCloseShift = async () => {
    if (!activeShift) return;
    try {
      if (window.electronAPI?.closeShift) {
        const closing = parseFloat(closingActual) || 0;
        const totalSales = (activeShift.cash_sales || 0) + (activeShift.card_sales || 0) + (activeShift.other_sales || 0);
        const expected = (activeShift.opening_float || 0) + totalSales - (activeShift.paid_out || 0);
        await window.electronAPI.closeShift({
          shift_id: activeShift.id,
          closing_actual: closing,
          closing_expected: expected,
          cash_sales: activeShift.cash_sales || 0,
          card_sales: activeShift.card_sales || 0,
          other_sales: activeShift.other_sales || 0
        });
        const summary = {
          opening_float: activeShift.opening_float || 0,
          total_sales: totalSales,
          sales_count: activeShift.sales_count || 0,
          closing_amount: closing,
          difference: closing - expected
        };
        setShiftSummary(summary);
        setActiveShift(null);
        shiftCheckedRef.current = false;
        setShowCloseShiftDialog(false);
        setShowShiftSummary(true);
        setClosingActual('');
      }
    } catch (error) {
      console.error('Failed to close shift:', error);
    }
  };

  const loadProductsFromDB = async () => {
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.getProducts();
        setProducts(shelfRows(soldRows(data)).filter((row) => Number(row.on_sale ?? 1) !== 0));
      }
    } catch (error) {
      console.error('Failed to load products:', error);
      setProducts([]);
    }
  };

  // Opened from Rendez-vous to have one paid: its service and its customer are on the ticket.
  const { state: opened } = useLocation();
  const appointmentRef = useRef(null);
  const openedRef = useRef(null);
  useEffect(() => {
    const id = opened?.table?.appointmentId;
    if (!id || products.length === 0 || openedRef.current === id) return;
    openedRef.current = id;
    window.electronAPI?.posAppointmentTicket?.(id).then((ticket) => {
      const product = ticket?.ok ? products.find((row) => String(row.id) === ticket.productId) : null;
      if (!product) { setLocalNotification(ticket?.message || tr('Service introuvable')); return; }
      appointmentRef.current = ticket.appointmentId;
      setCart([{ ...product, quantity: 1 }]);
      if (ticket.customer) setSelectedCustomer(ticket.customer);
    }, (error) => setLocalNotification(String(error?.message || error)));
  }, [opened, products]);

  const loadTablesFromDB = async () => {
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.getTables();
        setAvailableTables(data);
      }
    } catch (error) {
      console.error('Failed to load tables:', error);
      setAvailableTables([]);
    }
  };

  const loadFamiliesFromDB = async () => {
    try {
      if (window.electronAPI && window.electronAPI.getFamilies) {
        const rows = await window.electronAPI.getFamilies();
        const familiesList = (rows || []).map(row => ({
          name: row.name,
          icon: row.icon || ''
        })).filter(f => f.name);
        setFamilies(familiesList);
      }
    } catch (error) {
      console.error('Failed to load families:', error);
    }
  };

  const loadHeldOrdersFromDB = async () => {
    try {
      if (window.electronAPI && window.electronAPI.getHeldOrders) {
        const orders = await window.electronAPI.getHeldOrders();
        setHeldOrders(orders || []);
      }
    } catch (error) {
      console.error('Failed to load held orders:', error);
    }
  };

  const loadVatRatesFromDB = async () => {
    try {
      if (window.electronAPI?.getVatRates) {
        const rates = await window.electronAPI.getVatRates();
        setVatRates(rates || []);
      }
    } catch (error) {
      console.error('Failed to load VAT rates:', error);
    }
  };

  const getCategoryIcon = (categoryName) => {
    const family = families.find(f => f.name === categoryName);
    return family ? family.icon : '';
  };

  const categories = ['Tout', ...new Set(products.map(p => p.category))];

  const addToCart = (product) => {
    setAnimatingCard(product.id);
    setSelectedCard(product.id);
    setCart(prevCart => {
      const existingItem = prevCart.find(item => item.id === product.id);
      if (existingItem) {
        return prevCart.map(item =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prevCart, { ...product, quantity: 1 }];
    });
    setTimeout(() => {
      setAnimatingCard(null);
      setSelectedCard(null);
    }, 300);
    setLocalNotification(tr('{name} ajouté', { name: product.name }));
    setTimeout(() => setLocalNotification(null), 2000);
  };

  const updateQuantity = (productId, newQuantity) => {
    if (newQuantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart(prevCart =>
      prevCart.map(item =>
        item.id === productId ? { ...item, quantity: newQuantity } : item
      )
    );
  };

  const removeFromCart = (productId) => {
    setCart(prevCart => prevCart.filter(item => item.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    appointmentRef.current = null;
    setLocalNotification(tr('Panier vidé'));
    setTimeout(() => setLocalNotification(null), 2000);
  };

  const getTotalAmount = () => {
    return cart.reduce((total, item) => total + (item.price * item.quantity), 0);
  };

  const getTotalItems = () => {
    return cart.reduce((total, item) => total + item.quantity, 0);
  };

  const filteredProducts = useMemo(() => {
    return products.filter(product => {
      const matchesSearch = product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (isBarcodeEnabled && product.barcode?.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesCategory = selectedCategory === 'Tout' || (product.family || product.category) === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [products, searchTerm, selectedCategory]);

  const subtotal = getTotalAmount();

  const getVatForItem = (item) => {
    if (!taxEnabled || !vatRates.length) return { vatRate: 0, vatAmount: 0, priceType: 'ttc' };
    const product = products.find(p => p.id === item.id);
    if (!product?.vat_rate_id) return { vatRate: 0, vatAmount: 0, priceType: product?.price_type || 'ttc' };
    const vr = vatRates.find(v => v.id === product.vat_rate_id && v.is_active);
    if (!vr) return { vatRate: 0, vatAmount: 0, priceType: product?.price_type || 'ttc' };
    const amount = item.price * item.quantity;
    const pt = product.price_type || 'ttc';
    let vatAmount;
    if (pt === 'ht') {
      // HT price: VAT is added on top
      vatAmount = Math.round(amount * (vr.rate / 100) * 100) / 100;
    } else {
      // TTC price: VAT is already included, extract it
      vatAmount = Math.round(amount * (vr.rate / (100 + vr.rate)) * 100) / 100;
    }
    return { vatRate: vr.rate, vatAmount, priceType: pt };
  };

  const cartVatBreakdown = useMemo(() => {
    if (!taxEnabled || !vatRates.length) return { totalVat: 0, breakdown: [] };
    let totalVat = 0;
    const breakdown = cart.map(item => {
      const { vatRate, vatAmount, priceType } = getVatForItem(item);
      totalVat += vatAmount;
      return { ...item, vatRate, vatAmount, priceType };
    });
    return { totalVat: Math.round(totalVat * 100) / 100, breakdown };
  }, [cart, vatRates, taxEnabled, products]);

  // The same arithmetic as the designed sale screen (electron/sales/pricing.cjs
  // ticketTotals): a TTC price already includes its VAT, an HT price gets it added; the
  // discount comes off the VAT-inclusive gross and the VAT shrinks with it. VAT comes
  // only from the products' rates (no flat config rate: that one was a percentage
  // applied as a multiplier).
  const round2 = (value) => Math.round(value * 100) / 100;
  const vatAddedOnTop = cartVatBreakdown.breakdown.reduce((sum, line) => sum + (line.priceType === 'ht' ? line.vatAmount : 0), 0);
  const grossTotal = round2(subtotal + vatAddedOnTop);
  const calculatedDiscount = discountPercentage > 0
    ? round2(grossTotal * (discountPercentage / 100))
    : Math.min(discountAmount, grossTotal);
  const finalTotal = round2(grossTotal - calculatedDiscount);
  const tax = grossTotal > 0 ? round2((cartVatBreakdown.totalVat * finalTotal) / grossTotal) : 0;

  const formatPrice = (price) => {
    const p = typeof price === 'number' && !isNaN(price) ? price : 0;
    if (config.currencyPosition === 'before') {
      return figures(`${getCurrencySymbol(config.currency)}${p.toFixed(2)}`);
    }
    return figures(`${p.toFixed(2)} ${getCurrencySymbol(config.currency)}`);
  };

  const printReceipt = async (saleId, method) => {
    try {
      let configStr = null;
      if (window.electronAPI?.getReceiptConfig) {
        configStr = await window.electronAPI.getReceiptConfig();
      }
      if (!configStr) {
        configStr = localStorage.getItem('receiptConfig');
      }
      const receiptConfig = JSON.parse(configStr || '{}');
      const cfg = receiptConfig.header || {};
      const contentCfg = receiptConfig.content || {};

      const lines = [];
      const p = (text, align = 'center') => lines.push({ text, align });
      const sep = () => lines.push({ text: '─'.repeat(32), align: 'center', sep: true });
      const priceCol = (label, val) => {
        const v = typeof val === 'number' ? formatPrice(val) : val;
        const pad = Math.max(1, 32 - label.length - v.length);
        lines.push({ text: label + ' '.repeat(pad) + v, align: 'right', label, value: v });
      };

      if (cfg.showBusinessName && cfg.businessName) p(cfg.businessName.toUpperCase());
      if (cfg.showAddress && cfg.address) p(cfg.address);
      if (cfg.showPhone && cfg.phone) p(tr('Tél: {phone}', { phone: cfg.phone }));
      if (cfg.showTaxId && cfg.taxId) p(`N°: ${cfg.taxId}`);
      sep();

      if (contentCfg.showDate !== false) {
        p(new Date().toLocaleString(getLocale()));
      }
      if (contentCfg.showReceiptNumber !== false) p(tr('Reçu #{saleId}', { saleId }));
      if (contentCfg.showCashier !== false && user) p(tr('Caissier: {v}', { v: user.fullName || user.username }));
      if (contentCfg.showTable !== false && selectedTableForOrder) {
        p(tr('Table: {table_number}', { table_number: selectedTableForOrder.table_number }));
      }
      sep();

      p(tr('Qté  Article'), 'left');
      p('', 'left');
      cart.forEach(item => {
        const { vatRate, vatAmount, priceType } = getVatForItem(item);
        const itemTotal = item.price * item.quantity;
        p(`${item.quantity}x  ${item.name}`, 'left');
        if (taxEnabled && vatRate > 0) {
          const pt = priceType || 'ttc';
          if (pt === 'ht') {
            priceCol(`  HT (${vatRate}%)`, itemTotal);
            priceCol(`  ${tr('TVA')}`, vatAmount);
          } else {
            priceCol(`  TTC (${vatRate}%)`, itemTotal);
            priceCol(`  ${tr('dont TVA')}`, vatAmount);
          }
        } else {
          priceCol('', itemTotal);
        }
      });
      sep();

      const footerCfg = receiptConfig.footer || {};
      if (footerCfg.showSubtotal !== false) priceCol(tr('Sous-total'), subtotal);
      if (calculatedDiscount > 0 && footerCfg.showDiscount !== false) priceCol(tr('Réduction'), -calculatedDiscount);
      if (footerCfg.showTax !== false && tax > 0) priceCol(tr('TVA'), tax);
      sep();
      if (footerCfg.showTotal !== false) {
        p(tr('TOTAL'), 'left');
        p(formatPrice(finalTotal), 'right');
        p('');
      }
      if (footerCfg.showPaymentMethod !== false) p(tr('Paiement: {method}', { method }));

      (receiptConfig.footer?.customMessages || []).filter(m => m.enabled).forEach(m => {
        if (m.text) p(m.text, m.align || 'center');
      });

      await printLines(window.electronAPI, lines, receiptConfig.paperWidth || 80);
    } catch (e) {
      setLocalNotification(tr('Le ticket n\'est pas sorti : {message}', { message: e.message }));
      setTimeout(() => setLocalNotification(null), 6000);
    }
  };

  const handlePayment = () => {
    if (cart.length === 0) return;
    setShowPaymentMethods(true);
  };

  const confirmPayment = async (method) => {
    if (isProcessingPayment) return;
    if (!salesPerms.canCreate) {
      setLocalNotification(tr('Action non autorisée : accès en lecture seule sur le point de vente.'));
      setShowPaymentMethods(false);
      setTimeout(() => setLocalNotification(null), 4000);
      return;
    }
    const isPending = method === 'À payer';
    try {
      if (!activeShift && !isPending) {
        setLocalNotification(tr('⚠️ Ouvrez la caisse d\'abord'));
        setShowPaymentMethods(false);
        setShowOpenShiftDialog(true);
        return;
      }
      setIsProcessingPayment(true);
      let saleResult = null;
      if (window.electronAPI && window.electronAPI.addSale) {
        const itemsWithVat = cart.map(item => {
          const { vatRate, vatAmount } = getVatForItem(item);
          return { ...item, vat_rate: vatRate, vat_amount: vatAmount };
        });
        const saleData = {
          items: itemsWithVat,
          subtotal: subtotal,
          total: finalTotal,
          tax: tax,
          discount: calculatedDiscount,
          discount_percentage: discountPercentage,
          payment_method: isPending ? 'pending' : method,
          customer_id: selectedCustomer?.id || null,
          user_id: user?.id || null,
          table_id: selectedTableForOrder?.id || null,
          shift_id: activeShift?.id || null,
          notes: '',
          appointment_id: appointmentRef.current,
          status: isPending ? 'pending' : 'paid'
        };
        try {
          saleResult = await window.electronAPI.addSale(saleData);
          appointmentRef.current = null;
        } catch (saleError) {
          console.error('Sale creation failed:', saleError);
          setLocalNotification(tr('Erreur: {message}', { message: saleError.message }));
          setShowPaymentMethods(false);
          setIsProcessingPayment(false);
          setTimeout(() => setLocalNotification(null), 4000);
          return;
        }
      }
      window.dispatchEvent(new CustomEvent('sale-completed'));
      const completedOrder = {
        id: saleResult?.id || Date.now(),
        receipt_number: saleResult?.receipt_number || null,
        items: [...cart],
        total: finalTotal,
        subtotal: subtotal,
        tax: tax,
        discount: calculatedDiscount,
        discount_percentage: discountPercentage,
        payment_method: isPending ? 'pending' : method,
        status: isPending ? 'pending' : 'paid',
        table_id: selectedTableForOrder?.id || null,
        table_number: selectedTableForOrder?.table_number || null,
        customer_id: selectedCustomer?.id || null,
        created_at: new Date().toISOString(),
      };
      setSessionOrders(prev => [completedOrder, ...prev].slice(0, 20));
      activityLog.log({
        userId: user?.id || 0,
        userName: user?.fullName || user?.username || 'Inconnu',
        actionType: isPending ? 'vente_en_attente' : 'vente_effectuee',
        entityType: 'vente',
        entityId: saleResult?.id || null,
        newValue: completedOrder,
        notes: isPending ? `Paiement différé - ${formatPrice(finalTotal)}` : `Paiement ${method} - ${formatPrice(finalTotal)}`
      });

      if (isPending) {
        setLocalNotification(tr('Commande en attente: {finalTotal}', { finalTotal: formatPrice(finalTotal) }));
        setShowPaymentMethods(false);
        setPaymentAmountReceived('');
        setCart([]);
        setSelectedTableForOrder(null);
        setDiscountAmount(0);
        setDiscountPercentage(0);
        setTimeout(() => setLocalNotification(null), 3000);
        setIsProcessingPayment(false);
      } else if (autoPrint) {
        if (saleResult && saleResult.id) {
          await printReceipt(saleResult.id, method);
        }
        setLocalNotification(tr('Paiement {method}: {finalTotal}', { method, finalTotal: formatPrice(finalTotal) }));
        setShowPaymentMethods(false);
        setPaymentAmountReceived('');
        setCart([]);
        setSelectedTableForOrder(null);
        setDiscountAmount(0);
        setDiscountPercentage(0);
        setTimeout(() => setLocalNotification(null), 3000);
        setIsProcessingPayment(false);
      } else {
        setPendingPrintSale(saleResult ? { ...completedOrder, id: saleResult.id } : completedOrder);
        setShowPrintDialog(true);
        setShowPaymentMethods(false);
        setPaymentAmountReceived('');
        setCart([]);
        setSelectedTableForOrder(null);
        setDiscountAmount(0);
        setDiscountPercentage(0);
        setIsProcessingPayment(false);
      }
      loadHeldOrdersFromDB();
    } catch (error) {
      console.error('Payment error:', error);
      setShowPaymentMethods(false);
      setIsProcessingPayment(false);
      setLocalNotification(tr('Erreur lors du paiement'));
      setTimeout(() => setLocalNotification(null), 3000);
    }
  };

  const handlePrintChoice = async (print) => {
    if (print && pendingPrintSale) {
      await printReceipt(pendingPrintSale.id, pendingPrintSale.payment_method);
    }
    setLocalNotification(pendingPrintSale?.status === 'pending' ? tr('Commande en attente') : tr('Paiement: {v}', { v: formatPrice(pendingPrintSale?.total || 0) }));
    setPendingPrintSale(null);
    setShowPrintDialog(false);
    setCart([]);
    setSelectedTableForOrder(null);
    setDiscountAmount(0);
    setDiscountPercentage(0);
    setPaymentAmountReceived('');
    setTimeout(() => setLocalNotification(null), 3000);
  };

  const handleKeypadClick = (value) => {
    if (value === 'C') {
      setKeypadValue("");
    } else if (value === '=') {
      try {
        const result = new Function('return ' + (keypadValue || "0"))();
        setKeypadValue(result.toString());
      } catch {
        setLocalNotification(tr('Erreur de calcul'));
        setTimeout(() => setLocalNotification(null), 2000);
      }
    } else {
      setKeypadValue(prev => prev + value);
    }
  };

  const selectTable = async (table) => {
    setSelectedTableForOrder(table);
    setShowTableSelector(false);
    if (window.electronAPI) {
      try {
        await window.electronAPI.updateTableStatus(table.id, 'occupied');
      } catch (e) {
        console.error('Error updating table status:', e);
      }
    }
    setLocalNotification(tr('Table {table_number} sélectionnée', { table_number: table.table_number }));
    setTimeout(() => setLocalNotification(null), 2000);
  };

  const holdOrder = async () => {
    if (cart.length === 0) return;
    try {
      if (window.electronAPI && window.electronAPI.holdOrder) {
        const held = await window.electronAPI.holdOrder({
          items: [...cart],
          table_id: selectedTableForOrder?.id || null,
          table_number: selectedTableForOrder?.table_number || null,
          total: finalTotal,
          subtotal: subtotal,
          tax: tax,
          discount: calculatedDiscount,
          discount_percentage: discountPercentage,
          customer_id: selectedCustomer?.id || null,
          notes: ''
        });
        if (held?.ok === false) { // the shop's limit of waiting orders: the ticket stays on screen
          setLocalNotification(held.message);
          setTimeout(() => setLocalNotification(null), 8000);
          return;
        }
      }
      setCart([]);
      setSelectedTableForOrder(null);
      setDiscountAmount(0);
      setDiscountPercentage(0);
      setLocalNotification(tr('Commande mise en attente'));
      setTimeout(() => setLocalNotification(null), 2000);
      loadHeldOrdersFromDB();
      activityLog.log({
        userId: user?.id || 0,
        userName: user?.fullName || user?.username || 'Inconnu',
        actionType: 'commande_mise_en_attente',
        entityType: 'commande',
        newValue: { items: cart, total: finalTotal, table: selectedTableForOrder?.table_number || null },
        notes: `${cart.length} article(s) - ${formatPrice(finalTotal)}`
      });
    } catch (error) {
      console.error('Error holding order:', error);
      setLocalNotification(tr('Erreur lors de la mise en attente'));
      setTimeout(() => setLocalNotification(null), 3000);
    }
  };

  const restoreOrder = async (order) => {
    try {
      if (window.electronAPI && window.electronAPI.restoreHeldOrder) {
        const full = await window.electronAPI.restoreHeldOrder(order.id);
        if (!full) return;
        setCart(full.items || []);
        setSelectedTableForOrder(full.table_id ? { id: full.table_id, table_number: full.table_number || '' } : null);
        const discPct = full.discount_percentage || 0;
        setDiscountPercentage(discPct);
        setDiscountAmount(discPct > 0 ? 0 : (full.discount || 0));
      }
      if (window.electronAPI && window.electronAPI.deleteHeldOrder) {
        await window.electronAPI.deleteHeldOrder(order.id);
      }
      setShowHeldOrders(false);
      setLocalNotification(tr('Commande restaurée'));
      setTimeout(() => setLocalNotification(null), 2000);
      loadHeldOrdersFromDB();
      activityLog.log({
        userId: user?.id || 0,
        userName: user?.fullName || user?.username || 'Inconnu',
        actionType: 'commande_restored',
        entityType: 'commande',
        entityId: order.id,
        notes: `Commande #${order.id} restaurée`
      });
    } catch (error) {
      console.error('Error restoring order:', error);
      setLocalNotification(tr('Erreur lors de la restauration'));
      setTimeout(() => setLocalNotification(null), 3000);
    }
  };

  const removeHeldOrder = async (orderId) => {
    try {
      if (window.electronAPI && window.electronAPI.deleteHeldOrder) {
        await window.electronAPI.deleteHeldOrder(orderId);
      }
      loadHeldOrdersFromDB();
      activityLog.log({
        userId: user?.id || 0,
        userName: user?.fullName || user?.username || 'Inconnu',
        actionType: 'commande_supprimee',
        entityType: 'commande',
        entityId: orderId,
        notes: `Commande en attente #${orderId} supprimée`
      });
    } catch (error) {
      console.error('Error removing held order:', error);
    }
  };

  // Numeric keypad handlers for quantity editing
  const startEditQuantity = (itemId) => {
    const item = cart.find(i => i.id === itemId);
    if (item) {
      setEditingQuantityId(itemId);
      setQuantityInput(String(item.quantity));
    }
  };

  const handleKeypadKey = (key) => {
    if (key === 'DEL') {
      if (editingQuantityId === null) return;
      setQuantityInput(prev => prev.length > 1 ? prev.slice(0, -1) : '');
    } else if (key === '⌫') {
      if (editingQuantityId === null) return;
      setQuantityInput(prev => prev.length > 1 ? prev.slice(0, -1) : '');
    } else {
      if (editingQuantityId === null && cart.length > 0) {
        const lastItem = cart[cart.length - 1];
        setEditingQuantityId(lastItem.id);
        setQuantityInput('');
        setKeypadOperator(null);
      }
      setQuantityInput(prev => {
        const next = prev + key;
        if (next.length > 6) return prev;
        if (/^\d*\.?\d*$/.test(next)) return next;
        return prev;
      });
    }
  };

  const handleKeypadOperator = (operator) => {
    if (editingQuantityId === null && cart.length > 0) {
      const lastItem = cart[cart.length - 1];
      setEditingQuantityId(lastItem.id);
      setQuantityInput(String(lastItem.quantity));
    }
    setKeypadOperator(operator);
    setQuantityInput('');
  };

  const confirmQuantity = () => {
    if (editingQuantityId === null) return;
    const inputVal = parseInt(quantityInput, 10);
    if (keypadOperator && inputVal > 0) {
      const currentItem = cart.find(i => i.id === editingQuantityId);
      if (currentItem) {
        let newQty;
        switch (keypadOperator) {
          case '×': newQty = inputVal; break;
          case '+': newQty = currentItem.quantity + inputVal; break;
          case '-': newQty = Math.max(1, currentItem.quantity - inputVal); break;
          default: newQty = inputVal;
        }
        updateQuantity(editingQuantityId, newQty);
      }
    } else if (inputVal > 0) {
      updateQuantity(editingQuantityId, inputVal);
    }
    setEditingQuantityId(null);
    setQuantityInput('');
    setKeypadOperator(null);
  };

  const clearQuantityInput = () => {
    setQuantityInput('');
    setKeypadOperator(null);
  };

  // ── Ticket History ──
  const loadSalesHistory = async (page = 0, search = salesHistorySearch) => {
    setLoadingHistory(true);
    try {
      if (window.electronAPI?.getSalesHistory) {
        const result = await window.electronAPI.getSalesHistory({ search, page, limit: 30 });
        setSalesHistory(result?.sales || []);
        setSalesHistoryTotal(result?.total || 0);
        setSalesHistoryPage(page);
      }
    } catch (error) {
      console.error('Failed to load sales history:', error);
    } finally {
      setLoadingHistory(false);
    }
  };

  const viewSaleDetail = async (sale) => {
    setSelectedSaleDetail(sale);
    try {
      if (window.electronAPI?.getSaleItems) {
        const items = await window.electronAPI.getSaleItems(sale.id);
        setSelectedSaleDetail({ ...sale, items: items || [] });
      }
    } catch (error) {
      console.error('Failed to load sale items:', error);
    }
    setShowSaleDetail(true);
  };

  const handleReprintReceipt = async (sale) => {
    try {
      if (window.electronAPI?.getSaleDetails) {
        const detail = await window.electronAPI.getSaleDetails(sale.id);
        if (detail) {
          printReceipt(detail.id, detail.payment_method);
        }
      }
    } catch (error) {
      console.error('Reprint error:', error);
      setLocalNotification(tr('Erreur lors de la réimpression'));
      setTimeout(() => setLocalNotification(null), 3000);
    }
  };

  // ── Pending Payment Completion ──
  const handleCompletePending = (sale) => {
    setPendingSaleToComplete(sale);
    setPendingPaymentMethod('Espèces');
    setShowPendingComplete(true);
  };

  const confirmCompletePending = async () => {
    if (!pendingSaleToComplete) return;
    try {
      if (window.electronAPI?.completePendingSale) {
        await window.electronAPI.completePendingSale({
          sale_id: pendingSaleToComplete.id,
          payment_method: pendingPaymentMethod
        });
        setLocalNotification(tr('Vente #{v} payée', { v: pendingSaleToComplete.receipt_number || pendingSaleToComplete.id }));
        setTimeout(() => setLocalNotification(null), 3000);
        setShowPendingComplete(false);
        setPendingSaleToComplete(null);
        loadSalesHistory(salesHistoryPage);
      }
    } catch (error) {
      console.error('Complete pending sale error:', error);
      setLocalNotification(tr('Erreur: ') + (error.message || tr('Inconnue')));
      setTimeout(() => setLocalNotification(null), 4000);
    }
  };

  // ── Open Cash Drawer ──
  const handleOpenDrawer = async () => {
    if (isOpeningDrawer) return;
    setIsOpeningDrawer(true);
    try {
      if (window.electronAPI?.openCashDrawer) {
        const result = await window.electronAPI.openCashDrawer();
        if (result?.success) {
          setDrawerStatus('open');
          setLocalNotification(result.message || tr('Tiroir ouvert'));
          setTimeout(() => { setDrawerStatus('closed'); setLocalNotification(null); }, 3000);
        } else {
          setLocalNotification(tr('Erreur: ') + (result?.error || tr('Impossible d\'ouvrir le tiroir')));
          setTimeout(() => setLocalNotification(null), 4000);
        }
      } else {
        setLocalNotification(tr('Tiroir-caisse non configuré'));
        setTimeout(() => setLocalNotification(null), 3000);
      }
    } catch (error) {
      setLocalNotification(tr('Erreur: ') + (error.message || tr('Tiroir indisponible')));
      setTimeout(() => setLocalNotification(null), 4000);
    } finally {
      setIsOpeningDrawer(false);
    }
  };

  const modifySessionOrder = (order) => {
    setCart(order.items || []);
    setSelectedTableForOrder(
      order.table_id ? { id: order.table_id, table_number: order.table_number || '' } : null
    );
    const discPct = order.discount_percentage || 0;
    setDiscountPercentage(discPct);
    setDiscountAmount(discPct > 0 ? 0 : (order.discount || 0));
    setSessionOrders(prev => prev.filter(o => o.id !== order.id));
    setShowSessionOrders(false);
    setLocalNotification(tr('Commande restaurée dans le panier'));
    setTimeout(() => setLocalNotification(null), 2000);
    activityLog.log({
      userId: user?.id || 0,
      userName: user?.fullName || user?.username || 'Inconnu',
      actionType: 'commande_modifiee',
      entityType: 'commande',
      newValue: order,
      notes: `Commande session modifiée - ${(order.items || []).length} article(s)`
    });
  };

  const deleteSessionOrder = (orderId) => {
    const order = sessionOrders.find(o => o.id === orderId);
    setSessionOrders(prev => prev.filter(o => o.id !== orderId));
    activityLog.log({
      userId: user?.id || 0,
      userName: user?.fullName || user?.username || 'Inconnu',
      actionType: 'commande_session_supprimee',
      entityType: 'commande',
      entityId: orderId,
      oldValue: order || null,
      notes: `Commande session supprimée`
    });
  };

  const getTableStatusColor = (status) => {
    switch(status) {
      case 'available': return 'bg-success';
      case 'occupied': return 'bg-destructive';
      case 'reserved': return 'bg-primary';
      case 'cleaning': return 'bg-border';
      default: return 'bg-border';
    }
  };

  const getTableStatusBg = (status) => {
    switch(status) {
      case 'available': return 'bg-success-soft border-success/30';
      case 'occupied': return 'bg-destructive-soft border-destructive/30';
      case 'reserved': return 'bg-primary-soft border-primary/30';
      case 'cleaning': return 'bg-muted border-border';
      default: return 'bg-muted border-border';
    }
  };

  const getTableStatusLabel = (status) => {
    switch(status) {
      case 'available': return tr('Libre');
      case 'occupied': return tr('Fermée');
      case 'reserved': return tr('Réservée');
      case 'cleaning': return tr('Nettoyage');
      default: return tr('Inconnue');
    }
  };

  return (
    <div className="h-screen bg-muted overflow-hidden flex pb-20">
      {/* Cash Register Lock Overlay */}
      {!activeShift && (
        <div
          className="fixed inset-0 z-[200] bg-foreground/60 backdrop-blur-sm flex items-center justify-center"
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => e.preventDefault()}
          onKeyDown={(e) => e.preventDefault()}
          tabIndex={-1}
        >
          <div className="bg-card rounded-3xl shadow-2xl p-10 max-w-sm w-full mx-4 text-center animate-in zoom-in-95 fade-in duration-300">
            <div className="w-20 h-20 bg-warning-soft rounded-2xl flex items-center justify-center mx-auto mb-6">
              <Lock className="w-10 h-10 text-warning" />
            </div>
            <h2 className="text-2xl font-bold text-foreground mb-2">{tr('Caisse fermée')}</h2>
            <p className="text-sm text-muted-foreground mb-8 leading-relaxed">
              {tr('Veuillez ouvrir votre caisse avant de commencer les ventes.')}
            </p>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowOpenShiftDialog(true);
              }}
              className="w-full py-3.5 bg-success hover:bg-success/90 text-success-foreground rounded-xl font-semibold text-sm transition-all shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 active:scale-[0.98]"
            >
              {tr('Ouvrir la caisse')}
            </button>
          </div>
        </div>
      )}

      {/* Shift Status Badge */}
      {activeShift && (
        <div className="fixed top-4 end-4 z-50">
          <div className="bg-white/90 backdrop-blur-sm border border-success/30 px-3 py-1.5 rounded-xl shadow-sm flex items-center gap-2">
            <span className="w-2 h-2 bg-success rounded-full animate-pulse" />
            <span className="text-xs font-medium text-success">
              {tr('Caisse ouverte — {v}', { v: formatPrice(activeShift.opening_float) })}
            </span>
          </div>
        </div>
      )}

      {/* Notification */}
      {localNotification && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-top-2 duration-300">
          <div className="bg-success text-success-foreground px-5 py-2.5 rounded-xl shadow-lg flex items-center gap-2.5 backdrop-blur-sm bg-success/95">
            <span className="font-medium text-sm">{localNotification}</span>
          </div>
        </div>
      )}

      {/* Table Selector Modal */}
      {showTableSelector && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-4xl max-h-[90vh] overflow-auto relative rounded-2xl shadow-2xl animate-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="sticky top-0 bg-card z-10 px-6 py-5 border-b border-border rounded-t-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                    <Utensils className="w-5 h-5 text-success" />
                    {tr('Sélection de Table')}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {tr('Choisissez une table pour commencer la commande')}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-success" />{' '}{tr('Libre')}</span>
                    <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-primary" />{' '}{tr('Réservée')}</span>
                    <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-destructive" />{' '}{tr('Fermée')}</span>
                  </div>
                  <button
                    onClick={() => setShowTableSelector(false)}
                    className="p-2 rounded-xl hover:bg-muted transition-colors"
                  >
                    <X className="w-5 h-5 text-muted-foreground" />
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="p-6">
              {availableTables.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <Utensils className="w-16 h-16 mb-4 opacity-30" />
                  <p className="text-lg font-medium text-muted-foreground">{tr('Aucune table configurée')}</p>
                  <p className="text-sm mt-1">{tr('Ajoutez des tables dans la section Gestion')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {availableTables.map((table) => {
                    const isOccupied = table.status === 'occupied';
                    const isReserved = table.status === 'reserved';
                    const isCleaning = table.status === 'cleaning';
                    const isAvailable = table.status === 'available';

                    return (
                      <button
                        key={table.id}
                        onClick={() => !isOccupied && selectTable(table)}
                        disabled={isOccupied}
                        className={`group relative flex flex-col items-center p-5 rounded-2xl border-2 transition-all duration-200 ${
                          isOccupied
                            ? 'border-destructive/30 bg-destructive-soft cursor-not-allowed opacity-60'
                            : isReserved
                            ? 'border-primary/30 bg-primary-soft hover:border-primary/30 hover:shadow-md hover:scale-[1.02] cursor-pointer active:scale-[0.98]'
                            : isCleaning
                            ? 'border-border bg-muted hover:border-border hover:shadow-md hover:scale-[1.02] cursor-pointer active:scale-[0.98]'
                            : 'border-success/30 bg-success-soft hover:border-success/30 hover:shadow-md hover:scale-[1.02] cursor-pointer active:scale-[0.98]'
                        }`}
                      >
                        {/* Status Badge */}
                        <div className={`absolute top-2 end-2 px-2 py-0.5 rounded-full text-[10px] font-semibold shadow-sm ${
                          isAvailable ? 'bg-success text-success-foreground' :
                          isReserved ? 'bg-primary text-primary-foreground' :
                          isOccupied ? 'bg-destructive text-destructive-foreground' :
                          'bg-border text-white'
                        }`}>
                          {getTableStatusLabel(table.status)}
                        </div>

                        {/* Table Icon Area */}
                        <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-white font-bold text-xl shadow-sm mb-3 transition-transform group-hover:scale-110 ${
                          isAvailable ? 'bg-success' :
                          isReserved ? 'bg-primary' :
                          isOccupied ? 'bg-destructive' :
                          'bg-border'
                        }`}>
                          {table.table_number}
                        </div>

                        {/* Info */}
                        <div className="text-center">
                          <div className="font-semibold text-sm text-foreground">
                            {tr('Table {table_number}', { table_number: table.table_number })}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5 flex items-center justify-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-border inline-block" />
                            {tr('{capacity} places', { capacity: table.capacity })}
                          </div>
                        </div>

                        {/* Hover overlay for non-occupied */}
                        {!isOccupied && (
                          <div className="absolute inset-0 rounded-2xl ring-2 ring-transparent group-hover:ring-ring/40 pointer-events-none transition-all" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Customer Selector Modal */}
      {showCustomerSelector && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => { setShowCustomerSelector(false); setShowQuickCreateCustomer(false); }}>
          <div className="bg-card w-full max-w-2xl max-h-[85vh] overflow-hidden relative rounded-2xl shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="px-6 py-4 border-b border-border flex-shrink-0">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                    <User className="w-5 h-5 text-purple-600 dark:text-purple-300" />
                    {tr('Sélection de Client')}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {selectedCustomer ? tr('Client actuel : {name}', { name: selectedCustomer.name }) : tr('Associer un client à cette vente')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {selectedCustomer && (
                    <button
                      onClick={() => { setSelectedCustomer(null); setShowCustomerSelector(false); }}
                      className="text-xs text-destructive hover:text-destructive px-2 py-1 rounded-lg hover:bg-destructive-soft transition-colors"
                    >
                      {tr('Déselectionner')}
                    </button>
                  )}
                  <button onClick={() => { setShowCustomerSelector(false); setShowQuickCreateCustomer(false); }} className="p-2 rounded-xl hover:bg-muted transition-colors">
                    <X className="w-5 h-5 text-muted-foreground" />
                  </button>
                </div>
              </div>
              <div className="mt-3 relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={tr('Rechercher par nom, email ou téléphone...')}
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className="w-full ps-10 pe-4 py-2.5 bg-muted border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 focus:border-purple-300"
                  autoFocus
                />
              </div>
            </div>

            {/* Quick Create Form */}
            {showQuickCreateCustomer && (
              <div className="px-6 py-4 bg-purple-500/15 border-b border-purple-500/30 flex-shrink-0">
                <p className="text-xs font-semibold text-purple-600 dark:text-purple-300 mb-2">{tr('Création rapide')}</p>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder={tr('Nom *')}
                    value={quickCustomerForm.name}
                    onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, name: e.target.value })}
                    className="px-3 py-2 bg-card border border-purple-500/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
                  />
                  <input
                    type="text"
                    placeholder={tr('Téléphone')}
                    value={quickCustomerForm.phone}
                    onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, phone: e.target.value })}
                    className="px-3 py-2 bg-card border border-purple-500/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
                  />
                  <input
                    type="email"
                    placeholder={tr('Email')}
                    value={quickCustomerForm.email}
                    onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, email: e.target.value })}
                    className="px-3 py-2 bg-card border border-purple-500/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
                  />
                </div>
                <div className="flex justify-end gap-2 mt-2">
                  <button onClick={() => setShowQuickCreateCustomer(false)} className="text-xs px-3 py-1.5 text-muted-foreground hover:text-foreground">{tr('Annuler')}</button>
                  <button
                    onClick={handleQuickCreateCustomer}
                    disabled={!quickCustomerForm.name.trim()}
                    className="text-xs px-3 py-1.5 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {tr('Créer et sélectionner')}
                  </button>
                </div>
              </div>
            )}

            {/* Customer List */}
            <div className="flex-1 overflow-y-auto px-6 py-3 min-h-0">
              {filteredCustomersList.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <User className="w-12 h-12 mb-3 opacity-30" />
                  <p className="font-medium text-muted-foreground">{tr('Aucun client trouvé')}</p>
                  <p className="text-sm mt-1">{tr('Créez un nouveau client ou modifiez votre recherche')}</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredCustomersList.map((customer) => {
                    const isSelected = selectedCustomer?.id === customer.id;
                    const loyalty = customer.loyalty_points >= 500 ? 'VIP' : customer.loyalty_points >= 200 ? tr('Gold') : customer.loyalty_points >= 50 ? tr('Silver') : tr('Bronze');
                    const loyaltyColor = loyalty === 'VIP' ? 'text-purple-600 dark:text-purple-300 bg-purple-500/15' : loyalty === 'Gold' ? 'text-warning bg-warning-soft' : loyalty === 'Silver' ? 'text-muted-foreground bg-muted' : 'text-warning bg-warning-soft';
                    return (
                      <button
                        key={customer.id}
                        onClick={() => { setSelectedCustomer(customer); setShowCustomerSelector(false); }}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl text-start transition-all ${
                          isSelected ? 'bg-purple-500/15 ring-2 ring-purple-500/40' : 'hover:bg-muted'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-400 to-pink-400 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                          {customer.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm text-foreground truncate">{customer.name}</span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${loyaltyColor}`}>{loyalty}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                            {customer.phone && <span dir="ltr">{customer.phone}</span>}
                            {customer.email && <span className="truncate">{customer.email}</span>}
                          </div>
                        </div>
                        <div className="text-end flex-shrink-0">
                          <p className="text-xs font-medium text-muted-foreground">{tr('{v} pts', { v: customer.loyalty_points || 0 })}</p>
                          <p className="text-[10px] text-muted-foreground">{(customer.total_spent || 0).toFixed(0)}{getCurrencySymbol(config.currency || 'TND')}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-border flex-shrink-0">
              <button
                onClick={() => setShowQuickCreateCustomer(!showQuickCreateCustomer)}
                className="w-full flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-purple-500/30 rounded-xl text-sm font-medium text-purple-600 dark:text-purple-300 hover:bg-purple-50 hover:border-purple-300 transition-all"
              >
                <Plus className="w-4 h-4" />
                {tr('Nouveau client rapide')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="h-full w-full flex gap-2 p-2">
        {/* Cart Panel - Left */}
        <div className="w-[300px] min-w-[260px] flex flex-col h-full">
          <div className="flex flex-col h-full bg-card rounded-2xl shadow-sm border border-border">
            {/* Cart Header */}
            <div className="px-4 py-3 flex-shrink-0 border-b border-border">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold text-foreground">
                  <ShoppingCart className="w-4 h-4 text-muted-foreground" />
                  {tr('Commande')}
                  {selectedTableForOrder ? (
                    <span className="text-xs font-medium bg-primary-soft text-primary-text px-2 py-0.5 rounded-lg ms-1">
                      {tr('Table {table_number}', { table_number: selectedTableForOrder.table_number })}
                    </span>
                  ) : isTablesEnabled && (
                    <span className="text-xs font-medium bg-muted text-muted-foreground px-2 py-0.5 rounded-lg ms-1">
                      {tr('Sans table')}
                    </span>
                  )}
                  {heldOrders.length > 0 && (
                      <button
                        onClick={() => setShowHeldOrders(true)}
                        className="text-xs font-medium bg-warning-soft text-warning px-2 py-0.5 rounded-lg ms-1 hover:bg-warning-soft transition-colors flex items-center gap-1"
                      >
                        <PauseCircle className="w-3 h-3" />
                        {heldOrders.length}
                      </button>
                    )}
                    {selectedCustomer && (
                      <span className="text-xs font-medium bg-purple-500/15 text-purple-600 dark:text-purple-300 px-2 py-0.5 rounded-lg ms-1 flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {selectedCustomer.name}
                        <button onClick={() => setSelectedCustomer(null)} className="hover:text-purple-800 ms-0.5"><X className="w-3 h-3" /></button>
                      </span>
                    )}
                </span>
                <button
                  onClick={holdOrder}
                  disabled={cart.length === 0}
                  className="flex-1 py-2 px-3 rounded-xl bg-warning-soft hover:bg-warning-soft text-warning text-xs font-medium transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  {tr('Attente')}
                </button>
              </div>
            </div>

            {/* Cart Items */}
            <div className="flex-1 min-h-0 overflow-y-auto cart-scroll px-3 py-2 space-y-1.5">
              {cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                  <ShoppingCart className="w-10 h-10 mb-2 opacity-30" />
                  <p className="text-sm font-medium">{tr('Panier vide')}</p>
                  <p className="text-xs mt-0.5">{tr('Cliquez sur un produit')}</p>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-muted rounded-xl border border-border hover:border-border transition-colors"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="font-medium text-sm text-foreground truncate flex-1 me-2">
                        {item.name}
                      </div>
                      <div className="text-sm font-semibold text-primary-text whitespace-nowrap">
                        {formatPrice(item.price * item.quantity)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs text-muted-foreground">
                        {formatPrice(item.price)} x {item.quantity}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          className="w-7 h-7 bg-card border border-border rounded-lg hover:bg-destructive-soft hover:border-destructive/30 hover:text-destructive flex items-center justify-center text-muted-foreground transition-all"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => startEditQuantity(item.id)}
                          className={`w-9 h-7 rounded-lg font-semibold text-sm text-center transition-all border ${
                            editingQuantityId === item.id
                              ? 'bg-primary-soft border-primary text-primary-text ring-2 ring-ring'
                              : 'bg-card border-border text-foreground hover:border-primary/30 hover:bg-primary-soft'
                          }`}
                        >
                          {editingQuantityId === item.id ? quantityInput || '0' : item.quantity}
                        </button>
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="w-7 h-7 bg-card border border-border rounded-lg hover:bg-success-soft hover:border-success/30 hover:text-success flex items-center justify-center text-muted-foreground transition-all"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => removeFromCart(item.id)}
                          className="w-7 h-7 bg-card border border-border rounded-lg hover:bg-destructive-soft hover:border-destructive/30 hover:text-destructive flex items-center justify-center text-muted-foreground transition-all ms-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Totals & Actions */}
            <div className="border-t border-border px-3 py-3 space-y-2.5">
              {/* Discount */}
              {(calculatedDiscount > 0 || discountPercentage > 0) && (
                <div className="bg-warning-soft rounded-xl p-2.5 border border-warning/30">
                  <div className="flex items-center gap-2 justify-between text-xs">
                    <span className="font-medium text-warning">{tr('Réduction')}</span>
                    <div className="flex gap-1.5 items-center">
                      <input
                        type="number"
                        value={discountPercentage > 0 ? discountPercentage : discountAmount}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          if (e.target.value.includes('%') || val > 100) {
                            setDiscountPercentage(Math.min(val, 100));
                            setDiscountAmount(0);
                          } else {
                            setDiscountAmount(val);
                            setDiscountPercentage(0);
                          }
                        }}
                        placeholder="0"
                        className="w-14 px-2 py-1 border border-warning/30 rounded-lg text-xs text-center bg-card"
                      />
                      <span className="text-warning font-semibold">
                        {discountPercentage > 0 ? `${discountPercentage}%` : formatPrice(calculatedDiscount)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Subtotal / Tax */}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>{tr('Sous-total')}</span>
                  <span className="font-medium text-foreground">{formatPrice(subtotal)}</span>
                </div>
                {calculatedDiscount > 0 && (
                  <div className="flex justify-between text-warning">
                    <span>{tr('Réduction')}</span>
                    <span className="font-medium">{figures(`-${formatPrice(calculatedDiscount)}`)}</span>
                  </div>
                )}
                {taxEnabled && tax > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{tr('TVA')}</span>
                    <span className="font-medium text-success">{formatPrice(tax)}</span>
            </div>
              )}
            </div>

      {/* ─── Ticket History Modal ─── */}
      {showTicketHistory && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-3xl max-h-[90vh] overflow-hidden relative rounded-2xl shadow-2xl flex flex-col">
            <div className="sticky top-0 bg-card z-10 px-6 py-4 border-b border-border rounded-t-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                    <History className="w-5 h-5 text-primary-text" />
                    {tr('Historique des ventes')}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">{tr('{salesHistoryTotal} vente(s) trouvée(s)', { salesHistoryTotal })}</p>
                </div>
                <button onClick={() => { setShowTicketHistory(false); setSelectedSaleDetail(null); setShowSaleDetail(false); }} className="p-2 rounded-xl hover:bg-muted transition-colors">
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>
              <div className="mt-3 relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={tr('Rechercher par n° reçu, client ou méthode...')}
                  value={salesHistorySearch}
                  onChange={(e) => { setSalesHistorySearch(e.target.value); loadSalesHistory(0, e.target.value); }}
                  className="w-full ps-10 pe-4 py-2.5 bg-muted border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary/30"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-3 min-h-0">
              {loadingHistory ? (
                <div className="flex items-center justify-center py-16"><RefreshCw className="w-6 h-6 text-muted-foreground animate-spin" /></div>
              ) : salesHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <Receipt className="w-16 h-16 mb-4 opacity-30" />
                  <p className="text-lg font-medium text-muted-foreground">{tr('Aucune vente trouvée')}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {salesHistory.map((sale) => (
                    <div key={sale.id} className="flex items-center gap-3 p-3 rounded-xl border border-border hover:border-border hover:bg-muted transition-colors">
                      <div className="w-10 h-10 rounded-lg bg-primary-soft flex items-center justify-center flex-shrink-0">
                        <Receipt className="w-5 h-5 text-primary-text" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-foreground">{sale.receipt_number || `#${String(sale.id).padStart(6, '0')}`}</span>
                           <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${sale.status === 'pending' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}`}>
                             {sale.status === 'pending' ? tr('En attente') : tr('Payé')}
                           </span>
                           {sale.kitchen_status && sale.kitchen_status !== 'completed' && sale.kitchen_status !== 'cancelled' && (
                             <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${
                               sale.kitchen_status === 'order_received' ? 'bg-warning-soft text-warning border-warning/30' :
                               sale.kitchen_status === 'preparing' ? 'bg-primary-soft text-primary-text border-primary/30' :
                               sale.kitchen_status === 'ready' ? 'bg-success-soft text-success border-success/30' :
                               sale.kitchen_status === 'served' ? 'bg-success-soft text-success border-success/30' :
                               'bg-muted text-muted-foreground border-border'
                             }`}>
                               {sale.kitchen_status === 'order_received' ? tr('🟡 En attente') :
                                sale.kitchen_status === 'preparing' ? tr('🔵 En cours') :
                                sale.kitchen_status === 'ready' ? tr('🟢 Prêt') :
                                sale.kitchen_status === 'served' ? tr('✅ Servi') : sale.kitchen_status}
                             </span>
                           )}
                          <span className="text-[10px] font-medium bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{sale.payment_method}</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                          <span>{fromDb(sale.created_at).toLocaleString(getLocale())}</span>
                          {sale.customer_name && <span className="text-purple-600 dark:text-purple-300">{sale.customer_name}</span>}
                          <span>{sale.user_name}</span>
                        </div>
                      </div>
                      <div className="text-end flex-shrink-0">
                        <p className="font-bold text-sm text-foreground">{formatPrice(sale.total)}</p>
                        <div className="flex items-center gap-1 mt-1">
                          <button onClick={() => viewSaleDetail(sale)} className="p-1 rounded-lg hover:bg-primary-soft text-primary-text transition-colors" title={tr('Voir')}><Eye className="w-3.5 h-3.5" /></button>
                          <button onClick={() => handleReprintReceipt(sale)} className="p-1 rounded-lg hover:bg-muted text-muted-foreground transition-colors" title={tr('Réimprimer')}><Printer className="w-3.5 h-3.5" /></button>
                          {sale.status === 'pending' && (
                            <button onClick={() => handleCompletePending(sale)} className="p-1 rounded-lg hover:bg-success-soft text-success transition-colors" title={tr('Encaisser')}><CircleDollarSign className="w-3.5 h-3.5" /></button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {salesHistoryTotal > 30 && (
              <div className="px-6 py-3 border-t border-border flex items-center justify-between flex-shrink-0">
                <button onClick={() => loadSalesHistory(Math.max(0, salesHistoryPage - 1))} disabled={salesHistoryPage === 0} className="px-3 py-1.5 text-sm rounded-lg bg-muted hover:bg-muted disabled:opacity-40 transition-colors">{tr('← Précédent')}</button>
                <span className="text-xs text-muted-foreground">{tr('Page {v} / {v2}', { v: salesHistoryPage + 1, v2: Math.ceil(salesHistoryTotal / 30) })}</span>
                <button onClick={() => loadSalesHistory(salesHistoryPage + 1)} disabled={(salesHistoryPage + 1) * 30 >= salesHistoryTotal} className="px-3 py-1.5 text-sm rounded-lg bg-muted hover:bg-muted disabled:opacity-40 transition-colors">{tr('Suivant →')}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── Sale Detail Modal ─── */}
      {showSaleDetail && selectedSaleDetail && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-md max-h-[85vh] overflow-auto relative rounded-2xl shadow-2xl">
            <div className="sticky top-0 bg-card z-10 px-6 py-4 border-b border-border rounded-t-2xl flex items-center justify-between">
              <div>
                <h2 className="font-bold text-foreground">{selectedSaleDetail.receipt_number || tr('Vente #{number}', { number: selectedSaleDetail.id })}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{fromDb(selectedSaleDetail.created_at).toLocaleString(getLocale())}</p>
              </div>
              <button onClick={() => { setShowSaleDetail(false); setSelectedSaleDetail(null); }} className="p-2 rounded-xl hover:bg-muted transition-colors">
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">{tr('Client')}</span><p className="font-medium">{selectedSaleDetail.customer_name || tr('Client comptoir')}</p></div>
                <div><span className="text-muted-foreground">{tr('Caissier')}</span><p className="font-medium">{selectedSaleDetail.user_name}</p></div>
                <div><span className="text-muted-foreground">{tr('Paiement')}</span><p className="font-medium capitalize">{selectedSaleDetail.payment_method}</p></div>
                <div><span className="text-muted-foreground">{tr('Statut')}</span><p className={`font-medium ${selectedSaleDetail.status === 'pending' ? 'text-warning' : 'text-success'}`}>{selectedSaleDetail.status === 'pending' ? tr('En attente') : tr('Payé')}</p></div>
                {selectedSaleDetail.kitchen_status && (
                  <div><span className="text-muted-foreground">{tr('Cuisine')}</span><p className={`font-medium ${
                    selectedSaleDetail.kitchen_status === 'preparing' ? 'text-primary-text' :
                    selectedSaleDetail.kitchen_status === 'ready' ? 'text-success' :
                    selectedSaleDetail.kitchen_status === 'served' ? 'text-success' :
                    selectedSaleDetail.kitchen_status === 'order_received' ? 'text-warning' :
                    selectedSaleDetail.kitchen_status === 'cancelled' ? 'text-destructive' : 'text-muted-foreground'
                  }`}>{
                    selectedSaleDetail.kitchen_status === 'order_received' ? tr('🟡 En attente') :
                    selectedSaleDetail.kitchen_status === 'preparing' ? tr('🔵 En cours') :
                    selectedSaleDetail.kitchen_status === 'ready' ? tr('🟢 Prêt') :
                    selectedSaleDetail.kitchen_status === 'served' ? tr('✅ Servi') :
                    selectedSaleDetail.kitchen_status === 'completed' ? tr('Terminé') :
                    selectedSaleDetail.kitchen_status === 'cancelled' ? tr('❌ Annulé') : selectedSaleDetail.kitchen_status
                  }</p></div>
                )}
              </div>
              <div className="border-t pt-3">
                <p className="text-xs text-muted-foreground mb-2">{tr('Articles')}</p>
                <div className="space-y-1.5">
                  {(selectedSaleDetail.items || []).map((item, idx) => (
                    <div key={idx} className="flex justify-between text-sm py-1.5 border-b border-border last:border-0">
                      <span className="text-foreground">{item.product_name || tr('Produit #{product_id}', { product_id: item.product_id })} ×{item.quantity}</span>
                      <span className="font-medium">{formatPrice(item.price * item.quantity)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="border-t pt-3 space-y-1">
                <div className="flex justify-between text-sm text-muted-foreground"><span>{tr('Sous-total')}</span><span>{formatPrice(selectedSaleDetail.subtotal)}</span></div>
                {selectedSaleDetail.discount > 0 && <div className="flex justify-between text-sm text-warning"><span>{tr('Réduction')}</span><span>{figures(`-${formatPrice(selectedSaleDetail.discount)}`)}</span></div>}
                {selectedSaleDetail.tax > 0 && <div className="flex justify-between text-sm text-muted-foreground"><span>{tr('TVA')}</span><span>{formatPrice(selectedSaleDetail.tax)}</span></div>}
                <div className="flex justify-between text-lg font-bold pt-1"><span>{tr('Total')}</span><span>{formatPrice(selectedSaleDetail.total)}</span></div>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => handleReprintReceipt(selectedSaleDetail)} className="flex-1 py-2.5 rounded-xl bg-primary-soft hover:bg-primary-soft text-primary-text text-sm font-medium flex items-center justify-center gap-1.5 transition-colors">
                  <Printer className="w-4 h-4" />{' '}{tr('Réimprimer')}
                </button>
                {selectedSaleDetail.status === 'pending' && (
                  <button onClick={() => { setShowSaleDetail(false); handleCompletePending(selectedSaleDetail); }} className="flex-1 py-2.5 rounded-xl bg-success hover:bg-success/90 text-success-foreground text-sm font-medium flex items-center justify-center gap-1.5 transition-colors">
                    <CircleDollarSign className="w-4 h-4" />{' '}{tr('Encaisser')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Print Receipt Dialog ─── */}
      {showPrintDialog && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-sm rounded-2xl shadow-2xl p-6 animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-primary-soft rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Receipt className="w-7 h-7 text-primary-text" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{tr('Imprimer le reçu ?')}</h3>
              <p className="text-sm text-muted-foreground mt-1">{tr('Voulez-vous imprimer le reçu de cette vente ?')}</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => handlePrintChoice(false)} className="flex-1 py-2.5 bg-muted hover:bg-muted text-muted-foreground rounded-xl text-sm font-medium transition-all">{tr('Passer')}</button>
              <button onClick={() => handlePrintChoice(true)} className="flex-1 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-sm font-semibold transition-all shadow-sm hover:shadow-md flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" />{' '}{tr('Imprimer')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Complete Pending Payment Dialog ─── */}
      {showPendingComplete && pendingSaleToComplete && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-sm rounded-2xl shadow-2xl p-6 animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-success-soft rounded-2xl flex items-center justify-center mx-auto mb-3">
                <CircleDollarSign className="w-7 h-7 text-success" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{tr('Encaisser la vente')}</h3>
              <p className="text-sm text-muted-foreground mt-1">{pendingSaleToComplete.receipt_number || `Vente #${pendingSaleToComplete.id}`} — {formatPrice(pendingSaleToComplete.total)}</p>
            </div>
            <div className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">{tr('Méthode de paiement')}</Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {['Espèces', 'Carte', 'Chèque', 'Mobile'].map(method => (
                    <button
                      key={tr(method)}
                      onClick={() => setPendingPaymentMethod(method)}
                      className={`py-2.5 rounded-xl text-sm font-medium transition-all border-2 ${
                        pendingPaymentMethod === method
                          ? 'border-success bg-success-soft text-success'
                          : 'border-border bg-card text-muted-foreground hover:border-border'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => { setShowPendingComplete(false); setPendingSaleToComplete(null); }} className="flex-1 py-2.5 bg-muted hover:bg-muted text-muted-foreground rounded-xl text-sm font-medium transition-all">{tr('Annuler')}</button>
                <button onClick={confirmCompletePending} className="flex-1 py-2.5 bg-success hover:bg-success/90 text-success-foreground rounded-xl text-sm font-semibold transition-all shadow-sm hover:shadow-md flex items-center justify-center gap-1.5">
                  <Check className="w-4 h-4" />{' '}{tr('Confirmer')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

              {/* Total */}
              <div className="flex justify-between items-center bg-gradient-to-r from-primary to-primary rounded-xl px-4 py-3 shadow-sm">
                <span className="text-white font-semibold text-sm">{tr('TOTAL')}</span>
                <span className="text-white font-bold text-lg">{formatPrice(finalTotal)}</span>
              </div>

              {/* Auto-Print Toggle */}
              <div className={`flex items-center justify-between px-3 py-2 rounded-xl transition-all duration-200 ${autoPrint ? 'bg-primary-soft border border-primary/30' : 'bg-muted border border-transparent'}`}>
                <div className="flex items-center gap-2">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${autoPrint ? 'bg-primary-soft' : 'bg-muted'}`}>
                    <Printer className={`w-3.5 h-3.5 ${autoPrint ? 'text-primary-text' : 'text-muted-foreground'}`} />
                  </div>
                  <span className={`text-xs font-medium transition-colors ${autoPrint ? 'text-primary-text' : 'text-muted-foreground'}`}>{tr('Impression auto')}</span>
                </div>
                <Switch
                  checked={autoPrint}
                  onCheckedChange={async (v) => {
                    setAutoPrint(v);
                    try {
                      if (window.electronAPI?.setSetting) {
                        await window.electronAPI.setSetting('printReceipts', v);
                      }
                    } catch (err) {
                      console.warn('Could not save auto-print setting:', err);
                    }
                  }}
                />
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    if (!activeShift) {
                      setShowOpenShiftDialog(true);
                      return;
                    }
                    handlePayment();
                  }}
                  disabled={cart.length === 0 || !activeShift}
                  className="py-2.5 px-3 rounded-xl font-semibold text-sm transition-all hover:shadow-md hover:scale-[1.01] active:scale-[0.99] disabled:opacity-40 disabled:hover:shadow-none disabled:hover:scale-100 text-white"
                  style={{ backgroundColor: config.primaryColor }}
                >
                  {tr('ENCAISSER')}
                </button>
                <button
                  onClick={clearCart}
                  className="py-2.5 px-3 rounded-xl bg-muted hover:bg-destructive-soft text-muted-foreground hover:text-destructive font-semibold text-sm transition-all"
                >
                  {tr('VIDER')}
                </button>
              </div>

              </div>
            </div>
          </div>

        {/* Numeric Keypad - Middle */}
        <div className="w-[220px] min-w-[200px] flex flex-col h-full">
          <div className="h-full bg-card rounded-2xl shadow-sm border border-border flex flex-col">
            <div className="px-3 py-2.5 border-b border-border">
              <span className="flex items-center gap-2 font-semibold text-foreground text-sm">
                <Calculator className="w-4 h-4 text-muted-foreground" />
                {editingQuantityId !== null ? tr('Modifier quantité') : tr('Pavé numérique')}
              </span>
              {editingQuantityId !== null && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {cart.find(i => i.id === editingQuantityId)?.name || ''}
                </p>
              )}
            </div>
            {/* Quick Actions Grid */}
            <div className={`grid grid-cols-2 gap-2 px-2.5 pt-2 pb-1`}>
              {isTablesEnabled && (
                <button
                  onClick={() => setShowTableSelector(true)}
                  className="bg-success-soft hover:bg-success-soft text-success rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all"
                  title={tr('Sélectionner Table')}
                >
                  <Utensils className="w-4 h-4" />
                  <span>{tr('Table')}</span>
                </button>
              )}
              {isCustomersEnabled && (
                <button
                  onClick={() => { loadCustomersList(); setShowCustomerSelector(true); }}
                  className={`rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all ${
                    selectedCustomer
                      ? 'bg-purple-500/15 hover:bg-purple-200 text-purple-600 dark:text-purple-300 ring-2 ring-purple-500/40'
                      : 'bg-purple-500/15 hover:bg-purple-100 text-purple-600 dark:text-purple-300'
                  }`}
                  title={tr('Sélectionner Client')}
                >
                  <User className="w-4 h-4" />
                  <span>{selectedCustomer ? selectedCustomer.name.split(' ')[0] : tr('Client')}</span>
                </button>
              )}
              <button
                onClick={() => { loadSalesHistory(0); setShowTicketHistory(true); }}
                className="bg-primary-soft hover:bg-primary-soft text-primary-text rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all"
                title={tr('Historique des ventes')}
              >
                <History className="w-4 h-4" />
                <span>{tr('Historique')}</span>
              </button>
              <button
                onClick={() => setShowCalculator(true)}
                className="bg-muted hover:bg-muted text-muted-foreground rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all"
                title={tr('Calculatrice')}
              >
                <Calculator className="w-4 h-4" />
                <span>{tr('Calc')}</span>
              </button>
              <button
                onClick={handleOpenDrawer}
                disabled={isOpeningDrawer}
                className={`rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all ${
                  isOpeningDrawer
                    ? 'bg-success-soft text-success animate-pulse'
                    : drawerStatus === 'open'
                    ? 'bg-success-soft text-success'
                    : 'bg-muted hover:bg-muted text-muted-foreground'
                }`}
                title={tr('Ouvrir le tiroir-caisse')}
              >
                <Wallet className="w-4 h-4" />
                <span>{isOpeningDrawer ? tr('Ouverture...') : tr('Caisse')}</span>
              </button>
              <button
                onClick={() => setShowSessionOrders(true)}
                className="relative bg-teal-500/15 hover:bg-teal-100 text-teal-600 dark:text-teal-300 rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all"
                title={tr('Commandes')}
              >
                <ListOrdered className="w-4 h-4" />
                <span>{tr('Commande')}</span>
                {sessionOrders.length > 0 && (
                  <span className="absolute -top-1 -end-1 bg-teal-500 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                    {sessionOrders.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setNavHidden(prev => !prev)}
                className={`rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all ${
                  navHidden
                    ? 'bg-violet-500/15 hover:bg-violet-200 text-violet-600 dark:text-violet-300'
                    : 'bg-muted hover:bg-muted text-muted-foreground'
                }`}
                title={navHidden ? tr('Afficher la navigation') : tr('Masquer la navigation')}
              >
                {navHidden ? <ChevronRight className="w-4 h-4" /> : <MenuSquare className="w-4 h-4" />}
                <span>{navHidden ? tr('Menu') : tr('Masquer')}</span>
              </button>
              <button
                onClick={() => activeShift && setShowCloseShiftDialog(true)}
                disabled={!activeShift}
                className={`rounded-xl font-medium text-xs h-11 flex flex-col items-center justify-center gap-0.5 transition-all ${
                  activeShift
                    ? 'bg-destructive-soft hover:bg-destructive-soft text-destructive'
                    : 'bg-muted text-muted-foreground cursor-not-allowed'
                }`}
                title={activeShift ? tr('Fermer la caisse') : tr('Aucun shift actif')}
              >
                <Lock className="w-4 h-4" />
                <span>{tr('Fermer')}</span>
              </button>
            </div>
            <div className="flex-1 p-3 flex flex-col justify-end">
              <NumericKeypad
                onKey={handleKeypadKey}
                onOperator={handleKeypadOperator}
                onConfirm={confirmQuantity}
                onClear={editingQuantityId !== null ? clearQuantityInput : null}
                highlight={editingQuantityId !== null}
                displayValue={editingQuantityId !== null ? (keypadOperator ? `${cart.find(i => i.id === editingQuantityId)?.quantity || 0} ${keypadOperator} ${quantityInput}` : quantityInput || String(cart.find(i => i.id === editingQuantityId)?.quantity || '')) : null}
              />
            </div>
          </div>
        </div>

        {/* Products Panel - Right */}
        <div className="flex-1 h-full min-w-0">
          <div className="h-full bg-card rounded-2xl shadow-sm border border-border flex flex-col">
            {/* Search & Categories */}
            <div className="px-4 py-3 flex-shrink-0 border-b border-border space-y-3">
              {/* Search */}
              <div className="relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={tr('Rechercher un produit...')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full ps-9 pe-3 py-2.5 text-sm bg-muted border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-ring/20 focus:border-primary transition-all"
                />
                <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-medium text-primary-text bg-primary-soft px-2 py-0.5 rounded-lg">
                  {filteredProducts.length}
                </span>
              </div>

              {/* Category Filter with Icons */}
              <div className="flex gap-1.5 overflow-x-auto cat-scroll pb-0.5">
                {categories.map((category) => {
                  const iconName = getCategoryIcon(category);
                  const isActive = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      onClick={() => setSelectedCategory(category)}
                      className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap min-w-[60px] ${
                        isActive
                          ? 'text-white shadow-sm'
                          : 'bg-muted text-muted-foreground hover:bg-muted hover:text-foreground border border-border'
                      }`}
                      style={isActive ? { backgroundColor: config.primaryColor } : {}}
                    >
                      {iconName ? (
                        <FamilyIcon iconName={iconName} className="w-5 h-5" />
                      ) : (
                        <Grid3x3 className="w-5 h-5 opacity-60" />
                      )}
                      <span>{category === 'Tout' ? tr('Tout') : category}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Product Grid */}
            <div className="flex-1 p-3 overflow-auto">
              {filteredProducts.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-16">
                  <div className="w-20 h-20 bg-muted rounded-2xl flex items-center justify-center mb-4">
                    <Package className="w-10 h-10 text-muted-foreground" />
                  </div>
                  <h3 className="text-lg font-semibold text-foreground mb-1">
                    {tr('Aucun produit disponible')}
                  </h3>
                  <p className="text-sm text-muted-foreground mb-6 max-w-md">
                    {tr('Ajoutez des produits dans la section Produits pour commencer les ventes')}
                  </p>
                  <button
                    onClick={() => window.location.hash = '#/products'}
                    className="px-6 py-2.5 bg-primary text-primary-foreground rounded-xl hover:bg-primary/90 transition-all shadow-sm hover:shadow-md text-sm font-medium"
                  >
                    {tr('Aller aux produits')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-5 xl:grid-cols-6 gap-2 auto-rows-[minmax(90px,1fr)]">
                  {filteredProducts.map((product) => {
                    const iconName = getCategoryIcon(product.family || product.category);
                    return (
                      <div
                        key={product.id}
                        onClick={() => addToCart(product)}
                        className={`flex flex-col justify-between p-3 rounded-xl border cursor-pointer transition-all hover:shadow-md hover:border-primary/30 active:scale-[0.97] min-h-[90px] ${
                          selectedCard === product.id
                            ? 'ring-2 ring-ring border-primary/30 shadow-md bg-primary-soft'
                            : 'border-border bg-card hover:bg-muted'
                        } ${
                          animatingCard === product.id && 'animate-pulse'
                        }`}
                      >
                        <div className="space-y-1">
                          {product.image && (
                            <div className="-mx-3 -mt-3 mb-2 overflow-hidden bg-muted h-[72px]">
                               <img src={product.image} alt={product.name} className="w-full h-full" style={getImageStyle(product.image_settings)} />
                            </div>
                          )}
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-semibold text-sm text-foreground leading-tight line-clamp-2">
                              {product.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {iconName && <FamilyIcon iconName={iconName} className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className="text-[10px] text-muted-foreground truncate">
                              {product.family || product.category}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between mt-1">
                          <span className="font-bold text-sm text-primary-text">
                            {formatPrice(product.price)}
                          </span>
                          {product.stock !== undefined && product.stock > 0 && (product.min_stock > 0 ? product.stock <= product.min_stock : product.stock <= 5) && (
                            <span className="text-[9px] text-warning bg-warning-soft px-1.5 py-0.5 rounded-lg font-medium">
                              +{product.stock}
                            </span>
                          )}
                          {product.stock === 0 && (
                            <span className="text-[9px] text-destructive bg-destructive-soft px-1.5 py-0.5 rounded-lg font-medium">
                              {tr('Rupture')}
                            </span>
                          )}
                          {product.stock < 0 && (
                            <span className="text-[9px] text-destructive bg-destructive-soft px-1.5 py-0.5 rounded-lg font-bold">
                              {product.stock}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Held Orders Modal */}
      {showHeldOrders && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-2xl max-h-[90vh] overflow-auto relative rounded-2xl shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="sticky top-0 bg-card z-10 px-6 py-5 border-b border-border rounded-t-2xl flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                  <Clock className="w-5 h-5 text-warning" />
                  {tr('Commandes en attente')}
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {tr('{length} commande(s) en attente', { length: heldOrders.length })}
                </p>
              </div>
              <button
                onClick={() => setShowHeldOrders(false)}
                className="p-2 rounded-xl hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>
            <div className="p-6">
              {heldOrders.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <Clock className="w-16 h-16 mb-4 opacity-30" />
                  <p className="text-lg font-medium text-muted-foreground">{tr('Aucune commande en attente')}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {heldOrders.map((order) => (
                    <div key={order.id} className="border rounded-xl p-4 hover:border-border transition-colors">
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold text-foreground">
                                {tr('Commande #{v}', { v: order.id.toString().slice(-6) })}
                              </h3>
                              {order.table_number && (
                                <span className="text-xs font-medium bg-primary-soft text-primary-text px-2 py-0.5 rounded-lg">
                                  {tr('Table {table_number}', { table_number: order.table_number })}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">{fromDb(order.created_at).toLocaleString(getLocale())}</p>
                          </div>
                        <span className="text-lg font-bold text-primary-text">
                          {formatPrice(order.total)}
                        </span>
                      </div>

                      <div className="bg-muted rounded-lg p-3 mb-3 space-y-1">
                        {order.items.map((item) => (
                          <div key={item.id} className="flex justify-between text-sm">
                            <span className="text-foreground">
                              {item.name}
                              <span className="text-muted-foreground ms-1">×{item.quantity}</span>
                            </span>
                            <span className="font-medium text-foreground">
                              {formatPrice(item.price * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => restoreOrder(order)}
                          className="flex-1 py-2 px-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-medium transition-all flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-4 h-4" />
                          {tr('Reprendre')}
                        </button>
                        <button
                          onClick={() => removeHeldOrder(order.id)}
                          className="py-2 px-3 rounded-xl bg-destructive-soft hover:bg-destructive-soft text-destructive text-sm font-medium transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Session Orders Modal */}
      {showSessionOrders && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-2xl max-h-[90vh] overflow-auto relative rounded-2xl shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="sticky top-0 bg-card z-10 px-6 py-5 border-b border-border rounded-t-2xl flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                  <ListOrdered className="w-5 h-5 text-teal-600 dark:text-teal-300" />
                  {tr('Commandes')}
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {tr('{length} commande(s) cette session', { length: sessionOrders.length })}
                </p>
              </div>
              <button
                onClick={() => setShowSessionOrders(false)}
                className="p-2 rounded-xl hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>
            <div className="p-6">
              {sessionOrders.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <ListOrdered className="w-16 h-16 mb-4 opacity-30" />
                  <p className="text-lg font-medium text-muted-foreground">{tr('Aucune commande')}</p>
                  <p className="text-sm mt-1">{tr('Les commandes validées apparaîtront ici')}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sessionOrders.map((order) => (
                    <div key={order.id} className="border rounded-xl p-4 hover:border-border transition-colors">
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-foreground">
                              {tr('Commande #{v}', { v: String(sessionOrders.indexOf(order) + 1).padStart(3, '0') })}
                            </h3>
                            {order.table_number && (
                              <span className="text-xs font-medium bg-primary-soft text-primary-text px-2 py-0.5 rounded-lg">
                                {tr('Table {table_number}', { table_number: order.table_number })}
                              </span>
                            )}
                            <span className="text-xs font-medium bg-muted text-muted-foreground px-2 py-0.5 rounded-lg">
                              {order.payment_method}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{fromDb(order.created_at).toLocaleString(getLocale())}</p>
                        </div>
                        <span className="text-lg font-bold text-foreground">
                          {formatPrice(order.total)}
                        </span>
                      </div>

                      <div className="bg-muted rounded-lg p-3 mb-3 space-y-1">
                        {(order.items || []).map((item, idx) => (
                          <div key={idx} className="flex justify-between text-sm">
                            <span className="text-foreground">
                              {item.name}
                              <span className="text-muted-foreground ms-1">×{item.quantity}</span>
                            </span>
                            <span className="font-medium text-foreground">
                              {formatPrice(item.price * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => modifySessionOrder(order)}
                          className="flex-1 py-2 px-3 rounded-xl bg-warning hover:bg-warning/90 text-warning-foreground text-sm font-medium transition-all flex items-center justify-center gap-1.5"
                        >
                          <RotateCcw className="w-4 h-4" />
                          {tr('Modifier')}
                        </button>
                        <button
                          onClick={() => deleteSessionOrder(order.id)}
                          className="py-2 px-3 rounded-xl bg-destructive-soft hover:bg-destructive-soft text-destructive text-sm font-medium transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Payment Method Picker */}
      {showPaymentMethods && (() => {
        const received = parseFloat(paymentAmountReceived) || 0;
        const change = received > 0 ? received - finalTotal : 0;
        const insufficient = paymentAmountReceived && received > 0 && received < finalTotal;
        return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-sm rounded-2xl shadow-2xl p-6 animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <p className="text-sm text-muted-foreground">{tr('Total à payer')}</p>
              <p className="text-3xl font-bold text-foreground mt-1">{formatPrice(finalTotal)}</p>
            </div>

            {/* Amount Received */}
            <div className="mb-5 space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">{tr('Montant reçu')}</Label>
                <div className="relative mt-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={paymentAmountReceived}
                    onChange={(e) => setPaymentAmountReceived(e.target.value)}
                    placeholder={tr('Ex: {v}', { v: finalTotal.toFixed(2) })}
                    className={`w-full px-4 py-3 text-lg font-mono text-end border-2 rounded-xl focus:outline-none focus:ring-0 transition-colors ${
                      insufficient
                        ? 'border-destructive/30 bg-destructive-soft focus:border-destructive'
                        : change > 0
                        ? 'border-success/30 bg-success-soft focus:border-success'
                        : 'border-border focus:border-primary'
                    }`}
                  />
                </div>
              </div>

              {paymentAmountReceived && (
                <div className={`text-center py-2 px-3 rounded-xl ${
                  insufficient ? 'bg-destructive-soft' : 'bg-success-soft'
                }`}>
                  {insufficient ? (
                    <div>
                      <p className="text-xs text-destructive uppercase tracking-wide">{tr('Insuffisant')}</p>
                      <p className="text-lg font-bold text-destructive">{tr('{v} restant', { v: formatPrice(finalTotal - received) })}</p>
                    </div>
                  ) : change > 0 ? (
                    <div>
                      <p className="text-xs text-success uppercase tracking-wide">{tr('Monnaie à rendre')}</p>
                      <p className="text-lg font-bold text-success">{formatPrice(change)}</p>
                    </div>
                  ) : received === finalTotal ? (
                    <p className="text-sm font-medium text-success">{tr('Montant exact ✓')}</p>
                  ) : null}
                </div>
              )}
            </div>

            <div className="space-y-2">
              {[
                { label: tr('Espèces'), color: 'bg-success hover:bg-success/90', icon: '💵' },
                { label: tr('Carte'), color: 'bg-primary hover:bg-primary/90', icon: '💳' },
                { label: tr('Chèque'), color: 'bg-purple-500 hover:bg-purple-600', icon: '📝' },
                { label: tr('Mobile'), color: 'bg-warning hover:bg-warning/90', icon: '📱' },
                { label: tr('À payer'), color: 'bg-muted-foreground hover:bg-foreground', icon: '🕐', small: true }
              ].map(method => (
                <button
                  key={method.label}
                  onClick={() => {
                    setPaymentAmountReceived('');
                    confirmPayment(method.label);
                  }}
                  disabled={isProcessingPayment}
                  className={`w-full p-3 ${method.color} text-white rounded-xl font-semibold text-sm transition-all hover:shadow-md active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${method.small ? 'py-2 text-xs' : ''}`}
                >
                  {isProcessingPayment ? <RefreshCw className="w-4 h-4 animate-spin" /> : <span>{method.icon}</span>}
                  {method.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => { setShowPaymentMethods(false); setPaymentAmountReceived(''); }}
              className="w-full py-2.5 mt-3 bg-muted hover:bg-muted text-muted-foreground rounded-xl text-sm font-medium transition-all"
            >
              {tr('Annuler')}
            </button>
          </div>
        </div>
        );
      })()}

      {/* Open Cash Register Dialog */}
      {showOpenShiftDialog && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[210]">
          <div className="bg-card w-full max-w-sm rounded-2xl shadow-2xl p-6 animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-success-soft rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Unlock className="w-7 h-7 text-success" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{tr('Ouvrir la caisse')}</h3>
              <p className="text-sm text-muted-foreground mt-1">{tr('Entrez le montant d\'ouverture')}</p>
            </div>
            <div className="space-y-4">
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">{tr('Montant d\'ouverture (Fond)')}</Label>
                <div className="relative mt-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={openingFloat}
                    onChange={(e) => setOpeningFloat(e.target.value)}
                    className="w-full px-4 py-3 text-lg font-mono text-end border-2 border-border rounded-xl focus:outline-none focus:border-primary transition-colors"
                    autoFocus
                    onKeyDown={(e) => e.key === 'Enter' && handleOpenShift()}
                  />
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowOpenShiftDialog(false)}
                  className="flex-1 py-2.5 bg-muted hover:bg-muted text-muted-foreground rounded-xl text-sm font-medium transition-all"
                >
                  {tr('Annuler')}
                </button>
                <button
                  onClick={handleOpenShift}
                  className="flex-1 py-2.5 bg-success hover:bg-success/90 text-success-foreground rounded-xl text-sm font-semibold transition-all shadow-sm hover:shadow-md"
                >
                  {tr('Ouvrir la caisse')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Close Cash Register Dialog */}
      {showCloseShiftDialog && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-sm rounded-2xl shadow-2xl p-6 animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-destructive-soft rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Lock className="w-7 h-7 text-destructive" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{tr('Fermer la caisse')}</h3>
              <p className="text-sm text-muted-foreground mt-1">{tr('Comptez le montant réel en caisse')}</p>
            </div>
            <div className="space-y-4">
              {activeShift && (
                <div className="bg-muted rounded-xl p-3 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>{tr('Fond d\'ouverture')}</span>
                    <span className="font-mono font-medium">{formatPrice(activeShift.opening_float)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground mt-1">
                    <span>{tr('Shift ouvert depuis')}</span>
                    <span className="text-xs">{fromDb(activeShift.opened_at).toLocaleString(getLocale())}</span>
                  </div>
                </div>
              )}
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">{tr('Montant réel compté')}</Label>
                <div className="relative mt-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={closingActual}
                    onChange={(e) => setClosingActual(e.target.value)}
                    placeholder={tr('Montant compté')}
                    className="w-full px-4 py-3 text-lg font-mono text-end border-2 border-border rounded-xl focus:outline-none focus:border-primary transition-colors"
                    autoFocus
                    onKeyDown={(e) => e.key === 'Enter' && handleCloseShift()}
                  />
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => { setShowCloseShiftDialog(false); setClosingActual(''); }}
                  className="flex-1 py-2.5 bg-muted hover:bg-muted text-muted-foreground rounded-xl text-sm font-medium transition-all"
                >
                  {tr('Annuler')}
                </button>
                <button
                  onClick={handleCloseShift}
                  disabled={!closingActual}
                  className="flex-1 py-2.5 bg-destructive hover:bg-destructive/90 disabled:bg-muted disabled:text-muted-foreground text-destructive-foreground rounded-xl text-sm font-semibold transition-all shadow-sm hover:shadow-md"
                >
                  {tr('Fermer le shift')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shift Summary Dialog */}
      {showShiftSummary && shiftSummary && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-sm rounded-2xl shadow-2xl p-6 animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-primary-soft rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Receipt className="w-7 h-7 text-primary-text" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{tr('Résumé du shift')}</h3>
            </div>
            <div className="space-y-2 bg-muted rounded-xl p-4 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>{tr('Fond d\'ouverture')}</span>
                <span className="font-mono font-medium">{formatPrice(shiftSummary.opening_float)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{tr('Ventes totales')}</span>
                <span className="font-mono font-medium">{formatPrice(shiftSummary.total_sales || 0)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{tr('Nombre de ventes')}</span>
                <span className="font-mono font-medium">{shiftSummary.sales_count || 0}</span>
              </div>
              <Separator />
              <div className="flex justify-between text-muted-foreground">
                <span>{tr('Montant attendu')}</span>
                <span className="font-mono font-medium">{formatPrice((shiftSummary.opening_float || 0) + (shiftSummary.total_sales || 0))}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{tr('Montant réel')}</span>
                <span className="font-mono font-medium">{formatPrice(shiftSummary.closing_amount)}</span>
              </div>
              <Separator />
              <div className="flex justify-between font-bold text-base">
                <span>{tr('Écart')}</span>
                <span className={`font-mono ${
                  (shiftSummary.closing_amount - (shiftSummary.opening_float || 0) - (shiftSummary.total_sales || 0)) === 0
                    ? 'text-success'
                    : 'text-destructive'
                }`}>
                  {formatPrice(shiftSummary.closing_amount - (shiftSummary.opening_float || 0) - (shiftSummary.total_sales || 0))}
                </span>
              </div>
            </div>
            <button
              onClick={() => { setShowShiftSummary(false); setShiftSummary(null); }}
              className="w-full py-2.5 mt-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-sm font-semibold transition-all shadow-sm hover:shadow-md"
            >
              {tr('Fermer')}
            </button>
          </div>
        </div>
      )}

      {/* Draggable Calculator */}
      {showCalculator && (
        <div
          className="fixed bg-card border border-border rounded-2xl shadow-2xl z-50 select-none overflow-hidden"
          style={{
            left: `${calculatorPosition.x}px`,
            top: `${calculatorPosition.y}px`,
            width: '260px',
            cursor: isDragging ? 'grabbing' : 'grab'
          }}
          onMouseDown={(e) => {
            if (e.target.closest('.calculator-button')) return;
            setIsDragging(true);
            setDragOffset({
              x: e.clientX - calculatorPosition.x,
              y: e.clientY - calculatorPosition.y
            });
          }}
        >
          {/* Header */}
          <div className="bg-primary text-primary-foreground px-3 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4" />
              <span className="font-semibold text-sm">{tr('Calculatrice')}</span>
            </div>
            <button
              onClick={() => { setShowCalculator(false); setKeypadValue(""); }}
              className="calculator-button w-6 h-6 bg-white/20 hover:bg-white/30 rounded-lg flex items-center justify-center transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Display */}
          <div className="p-3 bg-muted">
            <div className="bg-foreground text-success px-3 py-2.5 rounded-xl font-mono text-end text-lg min-h-[42px] flex items-center justify-end">
              {keypadValue || "0"}
            </div>
          </div>

          {/* Buttons */}
          <div className="p-3">
            <div dir="ltr" className="grid grid-cols-4 gap-1.5">
              {['C', '←', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '=', '='].map((btn, index) => (
                <button
                  key={index}
                  onClick={() => {
                    if (btn === '←') {
                      setKeypadValue(prev => prev.slice(0, -1));
                    } else if (btn === '÷') {
                      handleKeypadClick('/');
                    } else if (btn === '×') {
                      handleKeypadClick('*');
                    } else if (btn === '%') {
                      handleKeypadClick('/100*');
                    } else {
                      handleKeypadClick(btn);
                    }
                  }}
                  className={`calculator-button h-11 rounded-xl font-semibold text-sm transition-all active:scale-95 ${
                    btn === 'C'
                      ? 'bg-destructive-soft hover:bg-destructive-soft text-destructive'
                      : btn === '='
                        ? 'bg-primary hover:bg-primary/90 text-primary-foreground col-span-1'
                        : ['÷', '×', '-', '+', '%', '←'].includes(btn)
                          ? 'bg-primary-soft hover:bg-primary-soft text-primary-text'
                          : btn === '0'
                            ? 'bg-muted hover:bg-muted col-span-2 text-foreground'
                            : 'bg-muted hover:bg-muted text-foreground'
                  } ${index === 19 ? 'hidden' : ''}`}
                >
                  {btn}
                </button>
              ))}
            </div>
          </div>
                </div>
              )}
            </div>
  );
};

export default Sales;
