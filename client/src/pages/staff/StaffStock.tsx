import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Package, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, ImageWithFallback, Skeleton, VegBadge } from '../../components/ui/Feedback';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { MenuItem } from '../../types';

const inputBase =
  'h-11 w-full rounded-xl border border-espresso/10 bg-white px-3.5 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10';

export function StaffStock() {
  const toast = useToast();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'AVAILABLE' | 'OUT'>('ALL');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadItems = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ items: MenuItem[] }>('/staff/menu-items');
      setItems(data.items);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
      else toast.error('Could not refresh stock', getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  useEffect(() => {
    const socket = getSocket();
    const handleMenuUpdated = (payload: { menuItemId?: number; isAvailable?: boolean } | undefined) => {
      if (!payload || typeof payload.menuItemId !== 'number' || typeof payload.isAvailable !== 'boolean') return;
      setItems((previous) =>
        previous.map((item) =>
          item.id === payload.menuItemId ? { ...item, isAvailable: payload.isAvailable as boolean } : item,
        ),
      );
    };
    socket.on('menu:updated', handleMenuUpdated);
    return () => {
      socket.off('menu:updated', handleMenuUpdated);
    };
  }, []);

  const categories = useMemo(() => {
    const map = new Map<number, string>();
    items.forEach((item) => map.set(item.categoryId, item.categoryName));
    return Array.from(map, ([id, name]) => ({ id: String(id), name }));
  }, [items]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && String(item.categoryId) !== categoryFilter) return false;
      if (stockFilter === 'AVAILABLE' && !item.isAvailable) return false;
      if (stockFilter === 'OUT' && item.isAvailable) return false;
      if (!term) return true;
      return item.name.toLowerCase().includes(term) || item.categoryName.toLowerCase().includes(term);
    });
  }, [items, search, categoryFilter, stockFilter]);

  const hasFilters = Boolean(search.trim()) || categoryFilter !== 'ALL' || stockFilter !== 'ALL';
  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setStockFilter('ALL');
  };

  const toggleAvailability = async (item: MenuItem) => {
    if (busyId !== null) return;
    const next = !item.isAvailable;
    setBusyId(item.id);
    setItems((previous) => previous.map((existing) => (existing.id === item.id ? { ...existing, isAvailable: next } : existing)));
    try {
      const data = await api<{ item: MenuItem }>(`/staff/menu-items/${item.id}/availability`, {
        method: 'PATCH',
        body: { isAvailable: next },
      });
      setItems((previous) => previous.map((existing) => (existing.id === data.item.id ? data.item : existing)));
      toast.success(
        data.item.isAvailable ? 'Back in stock' : 'Marked out of stock',
        data.item.isAvailable
          ? `${data.item.name} can be ordered again — the guest menu is updated.`
          : `${data.item.name} is hidden from ordering on every guest screen right now.`,
      );
    } catch (err) {
      setItems((previous) => previous.map((existing) => (existing.id === item.id ? { ...existing, isAvailable: item.isAvailable } : existing)));
      toast.error('Could not update stock', getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const availableCount = items.filter((item) => item.isAvailable).length;
  const outCount = items.length - availableCount;

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Kitchen &amp; counter stock</p>
          <h1 className="mt-1 font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] text-espresso sm:text-[38px]">Stock availability</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-coffee/55">
            Mark items out of stock the moment they run out. The guest menu updates instantly on every device.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadItems(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
          Refresh
        </Button>
      </div>

      {!loading && !error ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-espresso/[0.07] bg-white px-4 py-3 text-xs text-coffee/55 shadow-card">
          <span>
            <strong className="font-semibold text-espresso">{items.length}</strong> menu items
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {availableCount} available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-tomato" /> {outCount} out of stock
          </span>
          <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-coffee/40 md:inline-flex">
            <span className="relative flex h-2 w-2">
              <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-60', outCount > 0 ? 'bg-tomato' : 'bg-fresh')} />
              <span className={cn('relative inline-flex h-2 w-2 rounded-full', outCount > 0 ? 'bg-tomato' : 'bg-fresh')} />
            </span>
            Changes reach guests in real time
          </span>
        </div>
      ) : null}

      <div className="card-surface mb-5 p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search dishes or categories…"
              aria-label="Search stock items"
              className={`${inputBase} pl-10 pr-9`}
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
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter stock by category" className={inputBase}>
            <option value="ALL">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(event) => setStockFilter(event.target.value as typeof stockFilter)}
            aria-label="Filter stock by availability"
            className={inputBase}
          >
            <option value="ALL">All availability</option>
            <option value="AVAILABLE">Available only</option>
            <option value="OUT">Out of stock only</option>
          </select>
          <Button variant="ghost" onClick={resetFilters} disabled={!hasFilters} leftIcon={<RotateCcw className="h-4 w-4" />}>
            Reset
          </Button>
        </div>
        {!loading && !error ? (
          <p className="mt-3.5 border-t border-dashed border-espresso/10 pt-3.5 text-xs text-coffee/50">
            Showing <strong className="font-semibold text-espresso">{filtered.length}</strong> of {items.length} items
          </p>
        ) : null}
      </div>

      {loading ? (
        <div className="grid gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
          {Array.from({ length: 9 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3.5 rounded-3xl border border-espresso/[0.07] bg-white p-4">
              <Skeleton className="h-16 w-16 shrink-0 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton className="h-8 w-14 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorPanel title="Stock list could not load" message={error} onRetry={() => void loadItems()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title={hasFilters ? 'No items match these filters' : 'No menu items yet'}
          description={hasFilters ? 'Try a different search, category or availability filter.' : 'Ask an admin to add menu items first.'}
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={resetFilters} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
                Clear filters
              </Button>
            ) : undefined
          }
          className="card-surface"
        />
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((item) => {
            const isBusy = busyId === item.id;
            const defaultSize = item.sizes.find((size) => size.isDefault) ?? item.sizes[0];
            return (
              <article
                key={item.id}
                className={cn(
                  'flex items-center gap-3.5 rounded-3xl border bg-white p-4 shadow-card transition-all duration-200',
                  item.isAvailable ? 'border-espresso/[0.07]' : 'border-red-200 bg-red-50/30',
                )}
              >
                <div className={cn('h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-caramel-100', !item.isAvailable && 'grayscale')}>
                  <ImageWithFallback src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <VegBadge isVeg={item.isVeg} />
                    <h3 className="truncate text-[15px] font-semibold leading-snug text-espresso">{item.name}</h3>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-coffee/45">
                    {item.categoryName} · {formatINR(defaultSize?.price ?? item.basePrice)}
                    {item.isBestseller ? ' · Bestseller' : ''}
                  </p>
                  <p className={cn('mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold', item.isAvailable ? 'bg-emerald-50 text-emerald-800' : 'bg-red-100 text-red-700')}>
                    <span className={cn('h-1.5 w-1.5 rounded-full', item.isAvailable ? 'bg-fresh' : 'bg-tomato')} />
                    {item.isAvailable ? 'Available' : 'Out of stock'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.isAvailable}
                  aria-label={`Mark ${item.name} ${item.isAvailable ? 'out of stock' : 'available'}`}
                  title={item.isAvailable ? 'Mark out of stock' : 'Mark available'}
                  disabled={busyId !== null}
                  onClick={() => void toggleAvailability(item)}
                  className={cn(
                    'relative h-9 w-16 shrink-0 rounded-full p-1 transition-colors duration-200 disabled:cursor-wait disabled:opacity-60',
                    item.isAvailable ? 'bg-fresh' : 'bg-espresso/20',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-full bg-white shadow transition-all duration-200',
                      item.isAvailable ? 'translate-x-7' : 'translate-x-0',
                    )}
                  >
                    {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-espresso/60" /> : null}
                  </span>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
