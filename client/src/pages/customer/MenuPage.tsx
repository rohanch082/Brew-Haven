import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpDown,
  CakeSlice,
  CheckCircle2,
  Clock3,
  Coffee,
  CupSoda,
  IceCreamBowl,
  LayoutGrid,
  Leaf,
  MapPin,
  Package,
  Plus,
  Popcorn,
  RotateCcw,
  Sandwich,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  UtensilsCrossed,
  Wine,
  X,
  type LucideProps,
} from 'lucide-react';
import { CustomerNav } from '../../components/customer/CustomerNav';
import { FloatingCart } from '../../components/customer/FloatingCart';
import { ItemCustomizeModal } from '../../components/customer/ItemCustomizeModal';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, ImageWithFallback, Skeleton, VegBadge } from '../../components/ui/Feedback';
import { useCart } from '../../context/CartContext';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { CustomizedItem, MenuItem, MenuResponse } from '../../types';

type SortKey = 'recommended' | 'price-asc' | 'price-desc' | 'name';

const CATEGORY_ICONS: Record<string, ComponentType<LucideProps>> = {
  'Hot Coffee': Coffee,
  'Cold Coffee': CupSoda,
  Tea: Leaf,
  Mocktails: Wine,
  Shakes: IceCreamBowl,
  Snacks: Popcorn,
  'Burgers & Sandwiches': Sandwich,
  Desserts: CakeSlice,
  Combos: Package,
};

function categoryIcon(name: string) {
  return CATEGORY_ICONS[name] ?? Coffee;
}

interface MenuCardProps {
  item: MenuItem;
  onSelect: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
}

function MenuCard({ item, onSelect, onQuickAdd }: MenuCardProps) {
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -5 }}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-[26px] border border-espresso/[0.07] bg-white shadow-card transition-shadow duration-300 hover:shadow-lift',
        !item.isAvailable && 'shadow-none',
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="relative block aspect-[16/11] w-full overflow-hidden bg-caramel-100 text-left"
        aria-label={`View ${item.name}`}
      >
        <ImageWithFallback
          src={item.imageUrl}
          alt={item.name}
          className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.07]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-espresso-950/25 via-transparent to-transparent opacity-70" />
        <div className="absolute left-3.5 top-3.5 flex flex-col items-start gap-1.5">
          {item.isBestseller ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-caramel px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-espresso-950 shadow-sm">
              <Sparkles className="h-3 w-3" /> Bestseller
            </span>
          ) : null}
          {item.isRecommended && !item.isBestseller ? (
            <span className="rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-espresso shadow-sm backdrop-blur">
              Chef's pick
            </span>
          ) : null}
        </div>
        <span className="absolute right-3.5 top-3.5 rounded-lg bg-white/95 p-1.5 shadow-sm backdrop-blur">
          <VegBadge isVeg={item.isVeg} />
        </span>
        {!item.isAvailable ? (
          <span className="absolute inset-0 flex items-center justify-center bg-espresso-950/55 backdrop-blur-[2px]">
            <span className="rounded-full border border-white/20 bg-white/95 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-espresso shadow-soft">
              Out of Stock
            </span>
          </span>
        ) : null}
      </button>

      <div className="flex flex-1 flex-col p-4 sm:p-[18px]">
        <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-caramel-700">{item.categoryName}</p>
        <button type="button" onClick={() => onSelect(item)} className="mt-1 text-left">
          <h3 className="font-display text-[21px] font-bold leading-tight text-espresso transition-colors group-hover:text-caramel-700">
            {item.name}
          </h3>
        </button>
        <p className="mt-1.5 line-clamp-2 min-h-[42px] text-[13px] leading-relaxed text-coffee/55">{item.description}</p>

        <div className="mt-3 flex items-center gap-3 text-[11px] font-medium text-coffee/40">
          <span className="inline-flex items-center gap-1">
            <Clock3 className="h-3.5 w-3.5" /> {item.prepTimeMinutes} min
          </span>
          {item.isIced ? <span className="inline-flex items-center gap-1">Served chilled</span> : null}
          {item.addOns.some((addOn) => addOn.isActive) ? (
            <span className="inline-flex items-center gap-1">Customisable</span>
          ) : null}
        </div>

        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div>
            <span className="font-display text-[25px] font-bold leading-none text-espresso">{formatINR(item.basePrice)}</span>
            {item.sizes.length > 1 ? (
              <span className="ml-1.5 text-[11px] font-medium text-coffee/40">onwards</span>
            ) : null}
          </div>
          <motion.button
            type="button"
            whileTap={item.isAvailable ? { scale: 0.9 } : undefined}
            onClick={(event) => {
              event.stopPropagation();
              onQuickAdd(item);
            }}
            disabled={!item.isAvailable}
            className={cn(
              'inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors duration-200',
              item.isAvailable
                ? 'bg-espresso text-cream hover:bg-caramel hover:text-espresso-950'
                : 'cursor-not-allowed bg-espresso/[0.07] text-coffee/35',
            )}
            aria-label={item.isAvailable ? `Add ${item.name} to cart` : `${item.name} is out of stock`}
          >
            {item.isAvailable ? (
              <>
                <Plus className="h-4 w-4" strokeWidth={2.4} /> Add
              </>
            ) : (
              'Sold out'
            )}
          </motion.button>
        </div>
      </div>
    </motion.article>
  );
}

function MenuSkeleton() {
  return (
    <div className="container-page pb-28 pt-6">
      <Skeleton className="h-6 w-36" />
      <Skeleton className="mt-4 h-12 w-2/3 max-w-lg" />
      <Skeleton className="mt-3 h-4 w-full max-w-xl" />
      <div className="mt-8 flex gap-2 overflow-hidden">
        {Array.from({ length: 7 }).map((_, index) => (
          <Skeleton key={index} className="h-10 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-[26px] border border-espresso/[0.06] bg-white">
            <Skeleton className="aspect-[16/11] w-full rounded-none" />
            <div className="space-y-3 p-5">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <div className="flex items-center justify-between pt-2">
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-11 w-20 rounded-full" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MenuPage() {
  const { settings } = usePublicSettings();
  const { addLine, orderContext } = useCart();
  const toast = useToast();

  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<'all' | number>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recommended');
  const [bestsellerOnly, setBestsellerOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const loadMenu = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await api<MenuResponse>('/public/menu');
      setMenu(data);
      setSelectedItem((previous) => (previous ? data.items.find((item) => item.id === previous.id) ?? null : null));
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    const socket = getSocket();
    let timer: number | undefined;
    const handleMenuUpdated = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadMenu(true), 250);
    };
    socket.on('menu:updated', handleMenuUpdated);
    return () => {
      window.clearTimeout(timer);
      socket.off('menu:updated', handleMenuUpdated);
    };
  }, [loadMenu]);

  useEffect(() => {
    if (menu && typeof activeCategory === 'number' && !menu.categories.some((category) => category.id === activeCategory)) {
      setActiveCategory('all');
    }
  }, [menu, activeCategory]);

  const categories = useMemo(() => {
    const items = menu?.items ?? [];
    return [
      { id: 'all' as const, name: 'All Items', count: items.length },
      ...(menu?.categories ?? []).map((category) => ({
        id: category.id,
        name: category.name,
        count: items.filter((item) => item.categoryId === category.id).length,
      })),
    ];
  }, [menu]);

  const filteredItems = useMemo(() => {
    let list = menu?.items ?? [];
    if (activeCategory !== 'all') list = list.filter((item) => item.categoryId === activeCategory);
    const query = search.trim().toLowerCase();
    if (query) {
      list = list.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query) ||
          item.categoryName.toLowerCase().includes(query),
      );
    }
    if (bestsellerOnly) list = list.filter((item) => item.isBestseller);
    if (inStockOnly) list = list.filter((item) => item.isAvailable);
    const sorted = [...list];
    if (sort === 'price-asc') sorted.sort((a, b) => a.basePrice - b.basePrice);
    else if (sort === 'price-desc') sorted.sort((a, b) => b.basePrice - a.basePrice);
    else if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else {
      sorted.sort((a, b) => {
        const scoreA = (a.isBestseller ? 2 : 0) + (a.isRecommended ? 1 : 0);
        const scoreB = (b.isBestseller ? 2 : 0) + (b.isRecommended ? 1 : 0);
        return scoreB - scoreA || a.sortOrder - b.sortOrder || a.id - b.id;
      });
    }
    return sorted;
  }, [menu, activeCategory, search, sort, bestsellerOnly, inStockOnly]);

  const filtersActive = search.trim() !== '' || activeCategory !== 'all' || bestsellerOnly || inStockOnly || sort !== 'recommended';
  const clearFilters = () => {
    setSearch('');
    setActiveCategory('all');
    setSort('recommended');
    setBestsellerOnly(false);
    setInStockOnly(false);
  };

  const handleQuickAdd = (item: MenuItem) => {
    if (!item.isAvailable) return;
    const size = item.sizes.find((entry) => entry.isDefault) ?? item.sizes[0];
    if (!size) {
      toast.error('Could not add item', 'This item has no size configured. Please try again shortly.');
      return;
    }
    addLine({
      menuItemId: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      categoryName: item.categoryName,
      isVeg: item.isVeg,
      isIced: item.isIced,
      sizeId: size.id,
      sizeName: size.name,
      basePrice: item.basePrice,
      sizePrice: size.price,
      addOns: [],
      sugarPreference: null,
      icePreference: null,
      specialInstructions: '',
      quantity: 1,
      unitPrice: size.price,
    });
    toast.success(`${item.name} added`, 'Open your bag to review it or add a kitchen note.');
  };

  const handleModalAdd = (custom: CustomizedItem) => {
    addLine(custom);
    setModalOpen(false);
    toast.success(`${custom.name} added`, `${custom.quantity} × ${custom.sizeName}${custom.addOns.length ? ' · ' + custom.addOns.map((addOn) => addOn.name).join(', ') : ''}`);
  };

  const openItem = (item: MenuItem) => {
    setSelectedItem(item);
    setModalOpen(true);
  };

  const activeCategoryName = categories.find((category) => category.id === activeCategory)?.name ?? 'All Items';

  return (
    <div className="min-h-[100dvh] bg-warm-radial pb-28">
      <CustomerNav />

      {loading && !menu ? (
        <MenuSkeleton />
      ) : error && !menu ? (
        <div className="container-page py-16">
          <ErrorPanel
            title="The menu didn’t load"
            message={error}
            onRetry={() => void loadMenu()}
            className="mx-auto max-w-xl"
          />
        </div>
      ) : menu ? (
        <>
          <section className="relative overflow-hidden border-b border-espresso/[0.06] bg-gradient-to-b from-cream via-cream/70 to-porcelain">
            <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-caramel/15 blur-3xl" />
            <div className="container-page relative py-8 sm:py-11">
              <div className="grid items-end gap-6 md:grid-cols-[1fr_auto]">
                <div>
                  <p className="eyebrow">Our Menu · Freshly made to order</p>
                  <h1 className="mt-2 max-w-2xl font-display text-[38px] font-bold leading-[1.03] tracking-[-0.02em] text-espresso sm:text-[50px]">
                    A menu made for <span className="italic text-caramel-700">slow moments.</span>
                  </h1>
                  <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-coffee/60">
                    Small-batch coffee, comfort food and something sweet — every order is prepared fresh, just the way you
                    like it.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 md:items-end">
                  {orderContext ? (
                    <div className="inline-flex items-center gap-3 rounded-2xl border border-espresso/10 bg-white/90 px-4 py-3 shadow-sm backdrop-blur">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-espresso text-cream">
                        {orderContext.orderType === 'DINE_IN' ? (
                          <UtensilsCrossed className="h-[18px] w-[18px]" />
                        ) : (
                          <ShoppingBag className="h-[18px] w-[18px]" />
                        )}
                      </span>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-coffee/45">Ordering for</p>
                        <p className="text-sm font-bold text-espresso">
                          {orderContext.orderType === 'DINE_IN'
                            ? `Dine-In · Table ${orderContext.tableNumber ?? '—'}`
                            : 'Parcel / Takeaway'}
                        </p>
                      </div>
                      <Link
                        to={orderContext.orderType === 'DINE_IN' && orderContext.tableNumber ? `/order?table=${orderContext.tableNumber}` : '/order'}
                        className="ml-2 rounded-full border border-espresso/10 px-3 py-1.5 text-[11px] font-semibold text-espresso transition hover:border-caramel/60"
                      >
                        Change
                      </Link>
                    </div>
                  ) : (
                    <Link
                      to="/order"
                      className="inline-flex items-center gap-2 rounded-2xl border border-caramel/40 bg-caramel-50 px-4 py-3 text-sm font-semibold text-espresso shadow-sm transition hover:bg-caramel-100"
                    >
                      <MapPin className="h-4 w-4 text-caramel-700" /> Choose Dine-In or Parcel <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                  {settings && !settings.acceptOrders ? (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                      Ordering is paused right now
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <div className="sticky top-[72px] z-30 border-b border-espresso/[0.06] bg-porcelain/90 backdrop-blur-xl">
            <div className="container-page">
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-3.5" role="tablist" aria-label="Menu categories">
                {categories.map((category) => {
                  const active = activeCategory === category.id;
                  const Icon = category.id === 'all' ? LayoutGrid : categoryIcon(category.name);
                  return (
                    <button
                      key={category.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveCategory(category.id)}
                      className={cn(
                        'relative inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold transition-colors duration-200',
                        active ? 'text-cream' : 'text-espresso/65 hover:bg-espresso/[0.05] hover:text-espresso',
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="menu-category-pill"
                          transition={{ type: 'spring', stiffness: 430, damping: 34 }}
                          className="absolute inset-0 rounded-full bg-espresso shadow-[0_10px_24px_-14px_rgba(59,36,28,0.9)]"
                        />
                      ) : null}
                      <Icon className="relative z-10 h-4 w-4" strokeWidth={2} />
                      <span className="relative z-10 whitespace-nowrap">{category.name}</span>
                      <span
                        className={cn(
                          'relative z-10 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                          active ? 'bg-white/15 text-cream/85' : 'bg-espresso/[0.06] text-coffee/50',
                        )}
                      >
                        {category.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="container-page pt-5 sm:pt-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-md">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-coffee/40" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search coffee, burgers, desserts…"
                  aria-label="Search menu"
                  className="h-12 w-full rounded-2xl border border-espresso/12 bg-white pl-11 pr-11 text-sm text-espresso shadow-sm transition placeholder:text-coffee/35 hover:border-espresso/20 focus:border-caramel focus:ring-2 focus:ring-caramel/20"
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-coffee/40 transition hover:bg-espresso/5 hover:text-espresso"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[192px] flex-1 sm:flex-none">
                  <ArrowUpDown className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-coffee/45" />
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value as SortKey)}
                    aria-label="Sort menu items"
                    className="field-select h-12 py-0 pl-10 pr-9 text-[13px] font-semibold"
                  >
                    <option value="recommended">Recommended</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name">Name: A–Z</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setBestsellerOnly((value) => !value)}
                  aria-pressed={bestsellerOnly}
                  className={cn(
                    'inline-flex h-12 items-center gap-1.5 rounded-2xl border px-4 text-[13px] font-semibold transition',
                    bestsellerOnly
                      ? 'border-espresso bg-espresso text-cream'
                      : 'border-espresso/12 bg-white text-espresso hover:border-caramel/60',
                  )}
                >
                  <Star className={cn('h-4 w-4', bestsellerOnly ? 'fill-caramel text-caramel' : 'text-caramel-700')} /> Bestsellers
                </button>
                <button
                  type="button"
                  onClick={() => setInStockOnly((value) => !value)}
                  aria-pressed={inStockOnly}
                  className={cn(
                    'inline-flex h-12 items-center gap-1.5 rounded-2xl border px-4 text-[13px] font-semibold transition',
                    inStockOnly
                      ? 'border-espresso bg-espresso text-cream'
                      : 'border-espresso/12 bg-white text-espresso hover:border-caramel/60',
                  )}
                >
                  <CheckCircle2 className="h-4 w-4" /> In stock
                </button>
              </div>
            </div>

            {!orderContext ? (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-caramel/30 bg-caramel-50 px-4 py-3.5 sm:flex-row sm:items-center">
                <p className="text-sm text-espresso">
                  <span className="font-semibold">One quick step:</span> choose Dine-In or Parcel so we know how to serve you.
                </p>
                <Link
                  to="/order"
                  className="inline-flex items-center gap-1.5 rounded-full bg-espresso px-4 py-2 text-xs font-semibold text-cream transition hover:bg-espresso-700"
                >
                  Choose order type <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2 className="font-display text-[24px] font-bold text-espresso">{activeCategoryName}</h2>
                <span className="text-xs font-medium text-coffee/45">
                  {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>
              {filtersActive ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-caramel/60"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset filters
                </button>
              ) : null}
            </div>

            {filteredItems.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No dishes match that search"
                description="Try a different keyword, explore another category, or reset the filters to see the full menu."
                action={
                  <Button variant="secondary" onClick={clearFilters} leftIcon={<RotateCcw className="h-4 w-4" />}>
                    Reset filters
                  </Button>
                }
                className="mt-6"
              />
            ) : (
              <motion.div layout className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                <AnimatePresence mode="popLayout" initial={false}>
                  {filteredItems.map((item) => (
                    <MenuCard key={item.id} item={item} onSelect={openItem} onQuickAdd={handleQuickAdd} />
                  ))}
                </AnimatePresence>
              </motion.div>
            )}

            <div className="mt-10 rounded-3xl border border-espresso/[0.06] bg-cream/60 px-5 py-4 text-center text-xs leading-relaxed text-coffee/50">
              Allergy or a special request? Add a note to any item in your bag, or tell our team when we serve you.
            </div>
          </div>

          <FloatingCart />
          <ItemCustomizeModal
            item={selectedItem}
            open={modalOpen && Boolean(selectedItem)}
            onClose={() => setModalOpen(false)}
            onAdd={handleModalAdd}
            submitLabel="Add to Cart"
          />
        </>
      ) : null}
    </div>
  );
}
