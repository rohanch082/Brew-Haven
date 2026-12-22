import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Coffee,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorPanel, ImageWithFallback, Skeleton, VegBadge } from '../../components/ui/Feedback';
import { Toggle } from '../../components/ui/FormControls';
import { ItemCustomizeModal, ICE_OPTIONS, SUGAR_OPTIONS } from '../../components/customer/ItemCustomizeModal';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { useQuote } from '../../hooks/useQuote';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR, lineCustomizationSummary } from '../../lib/format';
import type { CustomizedItem, MenuItem, Order, OrderType, QuoteItemInput, TableOption } from '../../types';

interface PosLine {
  lineId: string;
  item: CustomizedItem;
}

interface StaffPosProps {
  onOrderPlaced: (order: Order) => void;
  onGoToOrders: () => void;
}

type PosPayMethod = 'CASH' | 'UPI' | 'CARD';

let lineCounter = 0;
const nextLineId = () => `pos-${Date.now()}-${lineCounter++}`;

const inputClass =
  'h-10 w-full rounded-xl border border-espresso/10 bg-white px-3 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10';

function makeIdempotencyKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function StaffPos({ onOrderPlaced, onGoToOrders }: StaffPosProps) {
  const toast = useToast();
  const { settings } = usePublicSettings();
  const dineInAllowed = settings?.dineInEnabled !== false;
  const parcelAllowed = settings?.parcelEnabled !== false;

  const [items, setItems] = useState<MenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [tables, setTables] = useState<TableOption[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | number>('ALL');
  const [customizeItem, setCustomizeItem] = useState<MenuItem | null>(null);

  const [cart, setCart] = useState<PosLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [paidNow, setPaidNow] = useState(false);
  const [payMethod, setPayMethod] = useState<PosPayMethod>('CASH');
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [lastPlaced, setLastPlaced] = useState<Order | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const cartRef = useRef<HTMLDivElement>(null);

  const loadMenu = useCallback(async () => {
    setMenuLoading(true);
    setMenuError(null);
    try {
      const data = await api<{ items: MenuItem[] }>('/staff/menu-items');
      setItems(data.items);
    } catch (err) {
      setMenuError(getErrorMessage(err));
    } finally {
      setMenuLoading(false);
    }
  }, []);

  const loadTables = useCallback(async () => {
    setTablesLoading(true);
    setTablesError(null);
    try {
      const data = await api<{ tables: TableOption[] }>('/public/tables');
      setTables(data.tables);
    } catch (err) {
      setTablesError(getErrorMessage(err));
    } finally {
      setTablesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMenu();
    void loadTables();
  }, [loadMenu, loadTables]);

  useEffect(() => {
    if (orderType === 'DINE_IN' && !dineInAllowed && parcelAllowed) setOrderType('PARCEL');
    if (orderType === 'PARCEL' && !parcelAllowed && dineInAllowed) setOrderType('DINE_IN');
  }, [orderType, dineInAllowed, parcelAllowed]);

  useEffect(() => {
    if (selectedTableId !== null && !tables.some((table) => table.id === selectedTableId)) {
      setSelectedTableId(null);
    }
  }, [tables, selectedTableId]);

  const categories = useMemo(() => {
    const map = new Map<number, string>();
    items.forEach((item) => map.set(item.categoryId, item.categoryName));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.categoryId !== categoryFilter) return false;
      if (!term) return true;
      return item.name.toLowerCase().includes(term) || item.description.toLowerCase().includes(term);
    });
  }, [items, search, categoryFilter]);

  const quoteItems = useMemo<QuoteItemInput[]>(
    () =>
      cart.map((line) => ({
        lineId: line.lineId,
        menuItemId: line.item.menuItemId,
        sizeId: line.item.sizeId,
        addOnIds: line.item.addOns.map((addOn) => addOn.id),
        quantity: line.item.quantity,
      })),
    [cart],
  );

  const { quote, loading: quoteLoading, error: quoteError, refresh: refreshQuote } = useQuote({
    items: quoteItems,
    orderType,
    couponCode: null,
    enabled: cart.length > 0,
  });

  const quoteLineMap = useMemo(() => {
    const map = new Map<string, number>();
    (quote?.lines ?? []).forEach((line) => {
      if (line.lineId) map.set(line.lineId, line.lineTotal);
    });
    return map;
  }, [quote]);

  const itemCount = cart.reduce((sum, line) => sum + line.item.quantity, 0);
  const selectedTable = tables.find((table) => table.id === selectedTableId) ?? null;
  const idempotencyRef = useRef<string | null>(null);

  // A new payload must use a new idempotency key, so retries only dedupe identical submissions.
  useEffect(() => {
    idempotencyRef.current = null;
    setPlaceError(null);
  }, [cart, orderType, selectedTableId, customerName, notes, pickupInstructions, paidNow, payMethod]);

  const addCustomizedItem = (customized: CustomizedItem) => {
    if (cart.length >= 40) {
      toast.error('Order limit reached', 'A single order can have at most 40 lines.');
      setCustomizeItem(null);
      return;
    }
    setCart((previous) => [...previous, { lineId: nextLineId(), item: customized }]);
    setCustomizeItem(null);
    setLastPlaced(null);
  };

  const changeQuantity = (lineId: string, delta: number) => {
    setCart((previous) =>
      previous.map((line) =>
        line.lineId === lineId
          ? { ...line, item: { ...line.item, quantity: Math.min(20, Math.max(1, line.item.quantity + delta)) } }
          : line,
      ),
    );
  };

  const removeLine = (lineId: string) => {
    setCart((previous) => previous.filter((line) => line.lineId !== lineId));
  };

  const clearCart = () => {
    setCart([]);
    setSelectedTableId(null);
    setCustomerName('');
    setNotes('');
    setPickupInstructions('');
    setPaidNow(false);
    setPayMethod('CASH');
    setPlaceError(null);
    setClearOpen(false);
  };

  const scrollToCart = () => {
    cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const tableMissing = orderType === 'DINE_IN' && selectedTableId === null;
  const quoteNotReady = cart.length > 0 && (!quote || quoteLoading || Boolean(quoteError));
  const canPlace = cart.length > 0 && !placing && !tableMissing && !quoteNotReady;

  const placeOrder = async () => {
    if (placing) return;
    if (cart.length === 0) {
      toast.error('Cart is empty', 'Add at least one item before placing the order.');
      return;
    }
    if (tableMissing) {
      toast.error('Choose a table', 'Select a table number for this dine-in order.');
      return;
    }
    if (!quote || quoteLoading || quoteError) {
      toast.error('Total not ready', 'Wait for the server total, then try again.');
      return;
    }
    if (!idempotencyRef.current) idempotencyRef.current = makeIdempotencyKey();
    setPlacing(true);
    setPlaceError(null);
    const payload = {
      items: cart.map((line) => ({
        lineId: line.lineId,
        menuItemId: line.item.menuItemId,
        sizeId: line.item.sizeId,
        addOnIds: line.item.addOns.map((addOn) => addOn.id),
        quantity: line.item.quantity,
        sugarPreference:
          line.item.sugarPreference && (SUGAR_OPTIONS as readonly string[]).includes(line.item.sugarPreference)
            ? line.item.sugarPreference
            : null,
        icePreference:
          line.item.icePreference && (ICE_OPTIONS as readonly string[]).includes(line.item.icePreference)
            ? line.item.icePreference
            : null,
        specialInstructions: line.item.specialInstructions.trim() || null,
      })),
      orderType,
      tableId: orderType === 'DINE_IN' ? selectedTableId : null,
      tableNumber: null,
      customerName: customerName.trim() || null,
      customerPhone: null,
      pickupInstructions: orderType === 'PARCEL' ? pickupInstructions.trim() || null : null,
      notes: notes.trim() || null,
      couponCode: null,
      idempotencyKey: idempotencyRef.current,
      paidNow,
      ...(paidNow ? { posPaymentMethod: payMethod } : {}),
    };
    try {
      const data = await api<{ order: Order }>('/staff/pos/orders', { method: 'POST', body: payload });
      onOrderPlaced(data.order);
      setLastPlaced(data.order);
      toast.success('Order placed', `${data.order.orderNumber} · ${formatINR(data.order.totalAmount)} sent to the kitchen${data.order.paymentStatus === 'UNPAID' ? '. Collect payment at the counter.' : '.'}`);
      setCart([]);
      setSelectedTableId(null);
      setCustomerName('');
      setNotes('');
      setPickupInstructions('');
      setPaidNow(false);
      setPayMethod('CASH');
      idempotencyRef.current = null;
      cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      const message = getErrorMessage(err);
      setPlaceError(message);
      toast.error('Could not place order', message);
    } finally {
      setPlacing(false);
    }
  };

  const orderTypeOptions: { value: OrderType; label: string; icon: typeof UtensilsCrossed; disabled: boolean; hint?: string }[] = [
    { value: 'DINE_IN', label: 'Dine-In', icon: UtensilsCrossed, disabled: !dineInAllowed, hint: dineInAllowed ? undefined : 'Disabled in settings' },
    { value: 'PARCEL', label: 'Parcel', icon: ShoppingBag, disabled: !parcelAllowed, hint: parcelAllowed ? undefined : 'Disabled in settings' },
  ];

  return (
    <div className="pb-24 xl:pb-0">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Counter service</p>
          <h1 className="mt-1 font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] text-espresso sm:text-[38px]">Counter POS</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-coffee/55">
            Take an order for a walk-in guest. Customize items, choose a table or parcel, and send it straight to the kitchen.
          </p>
        </div>
        {lastPlaced ? (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
            <Check className="h-4 w-4" /> Last order: {lastPlaced.orderNumber}
            <button type="button" onClick={onGoToOrders} className="ml-1 underline underline-offset-4">
              View orders
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
        <section className="card-surface overflow-hidden">
          <div className="border-b border-espresso/[0.07] p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-sm">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search the menu…"
                  aria-label="Search menu for counter order"
                  className="h-11 w-full rounded-xl border border-espresso/10 bg-white pl-10 pr-9 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10"
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-coffee/40 hover:bg-espresso/5 hover:text-espresso"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <p className="text-xs text-coffee/45">
                Tap an item to customize it. Items marked out of stock cannot be ordered.
              </p>
            </div>

            <div className="thin-scrollbar -mx-1 mt-3.5 flex gap-2 overflow-x-auto px-1 pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={cn(
                  'inline-flex h-9 shrink-0 items-center rounded-xl border px-3.5 text-xs font-semibold transition',
                  categoryFilter === 'ALL'
                    ? 'border-espresso bg-espresso text-cream'
                    : 'border-espresso/10 bg-white text-coffee/60 hover:border-caramel',
                )}
              >
                All items
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setCategoryFilter(category.id)}
                  className={cn(
                    'inline-flex h-9 shrink-0 items-center rounded-xl border px-3.5 text-xs font-semibold transition',
                    categoryFilter === category.id
                      ? 'border-espresso bg-espresso text-cream'
                      : 'border-espresso/10 bg-white text-coffee/60 hover:border-caramel',
                  )}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {menuLoading ? (
              <div className="grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
                {Array.from({ length: 12 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3 rounded-2xl border border-espresso/[0.06] p-2.5">
                    <Skeleton className="h-[60px] w-[60px] shrink-0 rounded-xl" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : menuError ? (
              <ErrorPanel title="Menu could not load" message={menuError} onRetry={() => void loadMenu()} />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                icon={Coffee}
                title="No items found"
                description="Try a different search or category."
                action={
                  <Button variant="secondary" size="sm" onClick={() => { setSearch(''); setCategoryFilter('ALL'); }}>
                    Clear filters
                  </Button>
                }
                className="border-0 bg-transparent py-10"
              />
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
                {filteredItems.map((item) => {
                  const defaultSize = item.sizes.find((size) => size.isDefault) ?? item.sizes[0];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!item.isAvailable}
                      onClick={() => setCustomizeItem(item)}
                      className={cn(
                        'group flex items-center gap-3 rounded-2xl border border-espresso/[0.08] bg-porcelain/60 p-2.5 text-left transition-all duration-200',
                        item.isAvailable
                          ? 'hover:-translate-y-0.5 hover:border-caramel/70 hover:bg-white hover:shadow-soft'
                          : 'cursor-not-allowed opacity-55',
                      )}
                    >
                      <div className="relative h-[60px] w-[60px] shrink-0 overflow-hidden rounded-xl bg-caramel-100">
                        <ImageWithFallback
                          src={item.imageUrl}
                          alt={item.name}
                          className={cn('h-full w-full object-cover transition-transform duration-500', item.isAvailable && 'group-hover:scale-105')}
                        />
                        {!item.isAvailable ? (
                          <span className="absolute inset-0 flex items-center justify-center bg-espresso-950/55 px-1 text-center text-[9px] font-bold uppercase leading-tight tracking-wide text-white">
                            Out of stock
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <VegBadge isVeg={item.isVeg} />
                          <p className="truncate text-[13px] font-semibold leading-snug text-espresso">{item.name}</p>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-coffee/45">{item.categoryName}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="text-[13px] font-bold text-espresso">{formatINR(defaultSize?.price ?? item.basePrice)}</span>
                          {!item.isAvailable ? (
                            <span className="text-[10.5px] font-semibold text-red-600">Unavailable</span>
                          ) : item.sizes.length > 1 ? (
                            <span className="text-[10.5px] text-coffee/40">{item.sizes.length} sizes</span>
                          ) : null}
                        </div>
                      </div>
                      {item.isAvailable ? (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cream text-espresso transition group-hover:bg-caramel group-hover:text-espresso-950">
                          <Plus className="h-4 w-4" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <aside ref={cartRef} className="scroll-mt-24 xl:sticky xl:top-[92px]">
          <div className="card-surface overflow-hidden">
            <div className="flex items-center justify-between gap-3 bg-gradient-to-br from-espresso-800 to-espresso-950 px-4 py-4 text-cream sm:px-5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cream/45">Counter order</p>
                <h2 className="mt-0.5 font-display text-[22px] font-bold leading-tight">
                  {cart.length === 0 ? 'New order' : `${itemCount} item${itemCount === 1 ? '' : 's'}`}
                </h2>
              </div>
              {cart.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setClearOpen(true)}
                  disabled={placing}
                  className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-cream/75 transition hover:bg-white/10 hover:text-cream disabled:opacity-50"
                >
                  Clear
                </button>
              ) : null}
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {lastPlaced && cart.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fresh text-white">
                      <Check className="h-4 w-4" strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-emerald-900">Order {lastPlaced.orderNumber} placed</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-emerald-800/80">
                        {formatINR(lastPlaced.totalAmount)} · {lastPlaced.orderType === 'DINE_IN' ? `Table ${lastPlaced.tableNumber ?? '—'}` : 'Parcel'}
                        {lastPlaced.paymentStatus === 'UNPAID' ? ' · Collect payment at the counter.' : ` · Paid by ${lastPlaced.paymentMethod === 'CASH' ? 'cash' : lastPlaced.paymentMethod === 'UPI' ? 'UPI' : 'card'}.`}
                      </p>
                      <button type="button" onClick={onGoToOrders} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-emerald-900 underline underline-offset-4">
                        Track on Live Orders
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              <div>
                <p className="field-label">Order type</p>
                <div className="grid grid-cols-2 gap-2">
                  {orderTypeOptions.map((option) => {
                    const Icon = option.icon;
                    const active = orderType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={option.disabled || placing}
                        title={option.hint}
                        onClick={() => setOrderType(option.value)}
                        className={cn(
                          'flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40',
                          active
                            ? 'border-espresso bg-espresso text-cream shadow-[0_10px_22px_-14px_rgba(59,36,28,0.95)]'
                            : 'border-espresso/10 bg-white text-coffee/60 hover:border-caramel',
                        )}
                      >
                        <Icon className="h-4 w-4" /> {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {orderType === 'DINE_IN' ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="field-label">Table number</p>
                    {selectedTable ? (
                      <span className="mb-1.5 text-[11px] font-semibold text-caramel-800">
                        Table {selectedTable.number}
                        {selectedTable.label ? ` · ${selectedTable.label}` : ''}
                      </span>
                    ) : null}
                  </div>
                  {tablesLoading ? (
                    <div className="grid grid-cols-4 gap-1.5">
                      {Array.from({ length: 8 }).map((_, index) => (
                        <Skeleton key={index} className="h-10 rounded-xl" />
                      ))}
                    </div>
                  ) : tablesError ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11.5px] text-amber-900">
                      <span>Tables could not load.</span>
                      <button type="button" onClick={() => void loadTables()} className="font-bold underline underline-offset-2">
                        Retry
                      </button>
                    </div>
                  ) : tables.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-900">
                      No active tables found. Add a table in the admin panel, or choose Parcel instead.
                    </p>
                  ) : (
                    <div className="thin-scrollbar grid max-h-[168px] grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
                      {tables.map((table) => {
                        const active = selectedTableId === table.id;
                        return (
                          <button
                            key={table.id}
                            type="button"
                            disabled={placing}
                            onClick={() => setSelectedTableId(table.id)}
                            title={table.label ? `Table ${table.number} · ${table.label}` : `Table ${table.number}`}
                            className={cn(
                              'flex h-10 items-center justify-center rounded-xl border text-sm font-bold transition disabled:opacity-50',
                              active
                                ? 'border-espresso bg-espresso text-cream'
                                : 'border-espresso/10 bg-white text-coffee/65 hover:border-caramel hover:bg-caramel-50',
                            )}
                          >
                            {table.number}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label htmlFor="pos-pickup" className="field-label">
                    Pickup instructions <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
                  </label>
                  <input
                    id="pos-pickup"
                    value={pickupInstructions}
                    onChange={(event) => setPickupInstructions(event.target.value)}
                    placeholder="e.g. Blue shirt, waiting outside"
                    maxLength={200}
                    className={inputClass}
                  />
                </div>
              )}

              <div>
                <label htmlFor="pos-name" className="field-label">
                  Guest name <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
                </label>
                <input
                  id="pos-name"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Name to call out"
                  maxLength={80}
                  className={inputClass}
                />
              </div>

              <div className="border-t border-dashed border-espresso/10 pt-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-espresso">Items</p>
                  {cart.length > 0 ? <span className="text-[11px] text-coffee/40">{cart.length} line{cart.length === 1 ? '' : 's'}</span> : null}
                </div>

                {cart.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-espresso/15 bg-cream/35 px-4 py-6 text-center">
                    <ShoppingBag className="mx-auto h-6 w-6 text-coffee/25" strokeWidth={1.5} />
                    <p className="mt-2 text-xs font-semibold text-coffee/55">The order is empty</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-coffee/40">Tap items from the menu to customize and add them.</p>
                  </div>
                ) : (
                  <ul className="thin-scrollbar max-h-[300px] space-y-3 overflow-y-auto pr-1">
                    {cart.map((line) => {
                      const lineTotal = quoteLineMap.get(line.lineId) ?? Math.round(line.item.unitPrice * line.item.quantity * 100) / 100;
                      return (
                        <li key={line.lineId} className="flex gap-2.5 rounded-2xl border border-espresso/[0.07] bg-white p-2.5">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-caramel-100">
                            <ImageWithFallback src={line.item.imageUrl} alt={line.item.name} className="h-full w-full object-cover" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[13px] font-semibold leading-snug text-espresso">{line.item.name}</p>
                              <p className="shrink-0 text-[13px] font-bold text-espresso">{formatINR(lineTotal)}</p>
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-coffee/50">{lineCustomizationSummary(line.item)}</p>
                            {line.item.specialInstructions ? (
                              <p className="mt-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium italic text-amber-900">“{line.item.specialInstructions}”</p>
                            ) : null}
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <div className="inline-flex items-center gap-0.5 rounded-xl border border-espresso/10 bg-white p-0.5">
                                <button
                                  type="button"
                                  onClick={() => changeQuantity(line.lineId, -1)}
                                  disabled={line.item.quantity <= 1 || placing}
                                  aria-label={`Decrease ${line.item.name} quantity`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-espresso transition hover:bg-cream disabled:opacity-30"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-6 text-center text-xs font-bold text-espresso">{line.item.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => changeQuantity(line.lineId, 1)}
                                  disabled={line.item.quantity >= 20 || placing}
                                  aria-label={`Increase ${line.item.name} quantity`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-espresso transition hover:bg-cream disabled:opacity-30"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeLine(line.lineId)}
                                disabled={placing}
                                className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-coffee/40 transition hover:bg-red-50 hover:text-tomato disabled:opacity-40"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Remove
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div>
                <label htmlFor="pos-notes" className="field-label">
                  Order note <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
                </label>
                <input
                  id="pos-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Anything the kitchen or counter should know"
                  maxLength={300}
                  className={inputClass}
                />
              </div>

              {cart.length > 0 ? (
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/45 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-espresso">Bill summary</p>
                    {quoteLoading ? <span className="text-[10.5px] font-medium text-coffee/40">Recalculating…</span> : null}
                  </div>
                  {quoteError ? (
                    <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                      <p className="font-medium">{quoteError.message}</p>
                      <button type="button" onClick={refreshQuote} className="mt-1.5 font-bold underline underline-offset-2">
                        Try again
                      </button>
                    </div>
                  ) : quote ? (
                    <div className="mt-2.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-coffee/55">
                        <span>Subtotal</span>
                        <span className="font-medium text-espresso">{formatINR(quote.subtotal)}</span>
                      </div>
                      {quote.discount > 0 ? (
                        <div className="flex items-center justify-between font-medium text-fresh">
                          <span>Discount</span>
                          <span>− {formatINR(quote.discount)}</span>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between text-coffee/55">
                        <span>GST ({quote.gstPercent}%)</span>
                        <span className="font-medium text-espresso">{formatINR(quote.gstAmount)}</span>
                      </div>
                      {orderType === 'PARCEL' ? (
                        <div className="flex items-center justify-between text-coffee/55">
                          <span>Packaging</span>
                          <span className="font-medium text-espresso">{quote.packagingCharge > 0 ? formatINR(quote.packagingCharge) : 'Free'}</span>
                        </div>
                      ) : null}
                      <div className="flex items-baseline justify-between border-t border-dashed border-espresso/15 pt-2">
                        <span className="text-sm font-bold text-espresso">Total</span>
                        <span className="font-display text-[22px] font-bold leading-none text-espresso">{formatINR(quote.total)}</span>
                      </div>
                      <p className="pt-0.5 text-right text-[10px] text-coffee/35">Calculated by the server using live menu prices</p>
                    </div>
                  ) : (
                    <div className="mt-2.5 space-y-2">
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3.5 w-5/6" />
                      <Skeleton className="h-6 w-1/2" />
                    </div>
                  )}
                </div>
              ) : null}

              <div className="rounded-2xl border border-espresso/[0.07] bg-white p-3.5">
                <Toggle checked={paidNow} onChange={(value) => setPaidNow(value)} label="Paid now" description="Collect payment before placing the order." disabled={placing} />
                {paidNow ? (
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    {(['CASH', 'UPI', 'CARD'] as PosPayMethod[]).map((method) => (
                      <button
                        key={method}
                        type="button"
                        disabled={placing}
                        onClick={() => setPayMethod(method)}
                        className={cn(
                          'h-10 rounded-xl border text-xs font-bold transition disabled:opacity-50',
                          payMethod === method
                            ? 'border-espresso bg-espresso text-cream'
                            : 'border-espresso/10 bg-white text-coffee/60 hover:border-caramel',
                        )}
                      >
                        {method === 'CASH' ? 'Cash' : method === 'UPI' ? 'UPI' : 'Card'}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-900">
                    <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> The order will be marked <strong>Unpaid — pay at counter</strong>. You can collect and settle it from Live Orders.
                  </p>
                )}
              </div>

              {placeError ? (
                <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700" role="alert">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {placeError}
                </div>
              ) : null}

              <Button
                size="lg"
                fullWidth
                loading={placing}
                disabled={!canPlace}
                onClick={() => void placeOrder()}
                leftIcon={<Send className="h-4 w-4" />}
              >
                {placing ? 'Placing order…' : cart.length === 0 ? 'Place order' : quote ? `Place order · ${formatINR(quote.total)}` : 'Place order'}
              </Button>
              {tableMissing && cart.length > 0 ? (
                <p className="text-center text-[11px] font-medium text-amber-700">Choose a table number to place this dine-in order.</p>
              ) : null}
              {quoteError ? (
                <p className="text-center text-[11px] font-medium text-red-600">Fix the total calculation before placing the order.</p>
              ) : null}
            </div>
          </div>
        </aside>
      </div>

      {cart.length > 0 ? (
        <button
          type="button"
          onClick={scrollToCart}
          className="fixed bottom-5 right-5 z-30 flex items-center gap-2 rounded-full bg-espresso px-5 py-3.5 text-sm font-bold text-cream shadow-lift transition hover:bg-espresso-700 xl:hidden"
        >
          <ShoppingBag className="h-4 w-4" />
          View order · {itemCount}
          {quote ? <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs">{formatINR(quote.total)}</span> : null}
        </button>
      ) : null}

      <ItemCustomizeModal
        item={customizeItem}
        open={Boolean(customizeItem)}
        onClose={() => setCustomizeItem(null)}
        onAdd={addCustomizedItem}
        submitLabel="Add to order"
      />

      <ConfirmDialog
        open={clearOpen}
        title="Clear this counter order?"
        description="All items, guest details and payment choices in this order will be removed."
        confirmLabel="Clear order"
        cancelLabel="Keep items"
        danger
        onClose={() => setClearOpen(false)}
        onConfirm={clearCart}
      />
    </div>
  );
}
