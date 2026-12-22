import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuote } from '../hooks/useQuote';
import { cartLinesToQuoteItems } from '../lib/format';
import type { CartLine, CustomizedItem, OrderContext, OrderType, QuoteResponse } from '../types';

const LINES_KEY = 'brew_cart_v2';
const CONTEXT_KEY = 'brew_order_context_v2';
const COUPON_KEY = 'brew_coupon_v2';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function readCoupon(): string {
  try {
    return window.localStorage.getItem(COUPON_KEY) ?? '';
  } catch {
    return '';
  }
}

function newLineId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface CartContextValue {
  lines: CartLine[];
  orderContext: OrderContext | null;
  couponCode: string;
  isCartOpen: boolean;
  cartCount: number;
  localSubtotal: number;
  quote: QuoteResponse | null;
  quoteLoading: boolean;
  quoteError: string | null;
  refreshQuote: () => void;
  addLine: (item: CustomizedItem) => void;
  updateQuantity: (lineId: string, quantity: number) => void;
  removeLine: (lineId: string) => void;
  updateNote: (lineId: string, note: string) => void;
  applyCoupon: (code: string) => void;
  removeCoupon: () => void;
  setOrderContext: (context: OrderContext) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}

function sameConfiguration(line: CartLine, item: CustomizedItem): boolean {
  return (
    line.menuItemId === item.menuItemId &&
    line.sizeId === item.sizeId &&
    (line.specialInstructions || '').trim() === (item.specialInstructions || '').trim() &&
    line.sugarPreference === item.sugarPreference &&
    line.icePreference === item.icePreference &&
    line.addOns.length === item.addOns.length &&
    line.addOns.every((addOn, index) => addOn.id === item.addOns[index]?.id)
  );
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => readStorage<CartLine[]>(LINES_KEY, []));
  const [orderContext, setOrderContextState] = useState<OrderContext | null>(() =>
    readStorage<OrderContext | null>(CONTEXT_KEY, null),
  );
  const [couponCode, setCouponCode] = useState<string>(() => readCoupon());
  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(LINES_KEY, JSON.stringify(lines));
    } catch {
      /* storage may be unavailable in private mode */
    }
  }, [lines]);

  useEffect(() => {
    try {
      if (orderContext) window.localStorage.setItem(CONTEXT_KEY, JSON.stringify(orderContext));
      else window.localStorage.removeItem(CONTEXT_KEY);
    } catch {
      /* ignore */
    }
  }, [orderContext]);

  useEffect(() => {
    try {
      if (couponCode) window.localStorage.setItem(COUPON_KEY, couponCode);
      else window.localStorage.removeItem(COUPON_KEY);
    } catch {
      /* ignore */
    }
  }, [couponCode]);

  const quoteItems = useMemo(() => cartLinesToQuoteItems(lines), [lines]);
  const quoteOrderType: OrderType = orderContext?.orderType ?? 'DINE_IN';
  const {
    quote,
    loading: quoteLoading,
    error: quoteError,
    refresh: refreshQuote,
  } = useQuote({
    items: quoteItems,
    orderType: quoteOrderType,
    couponCode,
    enabled: lines.length > 0,
  });

  const addLine = useCallback((item: CustomizedItem) => {
    setLines((previous) => {
      const existingIndex = previous.findIndex((line) => sameConfiguration(line, item));
      if (existingIndex >= 0) {
        const next = [...previous];
        const existing = next[existingIndex]!;
        next[existingIndex] = { ...existing, quantity: Math.min(20, existing.quantity + item.quantity) };
        return next;
      }
      const line: CartLine = {
        lineId: newLineId(),
        menuItemId: item.menuItemId,
        name: item.name,
        imageUrl: item.imageUrl,
        categoryName: item.categoryName,
        isVeg: item.isVeg,
        isIced: item.isIced,
        sizeId: item.sizeId,
        sizeName: item.sizeName,
        basePrice: item.basePrice,
        sizePrice: item.sizePrice,
        addOns: item.addOns,
        sugarPreference: item.sugarPreference,
        icePreference: item.icePreference,
        specialInstructions: (item.specialInstructions || '').trim(),
        quantity: Math.min(20, Math.max(1, item.quantity)),
        unitPrice: item.unitPrice,
      };
      return [...previous, line];
    });
  }, []);

  const updateQuantity = useCallback((lineId: string, quantity: number) => {
    setLines((previous) =>
      previous.map((line) =>
        line.lineId === lineId ? { ...line, quantity: Math.min(20, Math.max(1, Math.round(quantity))) } : line,
      ),
    );
  }, []);

  const removeLine = useCallback((lineId: string) => {
    setLines((previous) => previous.filter((line) => line.lineId !== lineId));
  }, []);

  const updateNote = useCallback((lineId: string, note: string) => {
    setLines((previous) =>
      previous.map((line) =>
        line.lineId === lineId ? { ...line, specialInstructions: note.slice(0, 200) } : line,
      ),
    );
  }, []);

  const applyCoupon = useCallback((code: string) => {
    setCouponCode(code.trim().toUpperCase().slice(0, 40));
  }, []);

  const removeCoupon = useCallback(() => setCouponCode(''), []);

  const setOrderContext = useCallback((context: OrderContext) => {
    setOrderContextState({
      orderType: context.orderType,
      tableId: context.orderType === 'DINE_IN' ? context.tableId : null,
      tableNumber: context.orderType === 'DINE_IN' ? context.tableNumber : null,
    });
  }, []);

  const clearCart = useCallback(() => {
    setLines([]);
    setCouponCode('');
  }, []);

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);

  const cartCount = useMemo(() => lines.reduce((sum, line) => sum + line.quantity, 0), [lines]);
  const localSubtotal = useMemo(
    () => Math.round(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) * 100) / 100,
    [lines],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      orderContext,
      couponCode,
      isCartOpen,
      cartCount,
      localSubtotal,
      quote,
      quoteLoading,
      quoteError: quoteError ? quoteError.message : null,
      refreshQuote,
      addLine,
      updateQuantity,
      removeLine,
      updateNote,
      applyCoupon,
      removeCoupon,
      setOrderContext,
      clearCart,
      openCart,
      closeCart,
    }),
    [
      lines,
      orderContext,
      couponCode,
      isCartOpen,
      cartCount,
      localSubtotal,
      quote,
      quoteLoading,
      quoteError,
      refreshQuote,
      addLine,
      updateQuantity,
      removeLine,
      updateNote,
      applyCoupon,
      removeCoupon,
      setOrderContext,
      clearCart,
      openCart,
      closeCart,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
