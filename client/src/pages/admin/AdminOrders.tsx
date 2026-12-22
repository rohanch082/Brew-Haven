import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Eye, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { AdminTableSkeleton, PageHeader, Panel } from '../../components/admin/AdminUI';
import { AdminOrderItemsSummary, OrderDetailModal } from '../../components/admin/OrderDetailModal';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, PageTransition, PaymentBadge, StatusBadge } from '../../components/ui/Feedback';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { formatINR, formatShortDateTime, tableLabel } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { Order, OrderPaymentStatus, OrderStatus } from '../../types';

const PAGE_SIZE = 40;

const inputBase =
  'h-11 w-full rounded-xl border border-espresso/10 bg-white px-3.5 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10';

export default function AdminOrders() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_PAYMENT' | OrderStatus>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | OrderPaymentStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'DINE_IN' | 'PARCEL'>('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const upsertOrder = useCallback((incoming: Order) => {
    setOrders((previous) => {
      const exists = previous.some((order) => order.id === incoming.id);
      const next = exists ? previous.map((order) => (order.id === incoming.id ? incoming : order)) : [incoming, ...previous];
      return next.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    });
  }, []);

  const loadOrders = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ orders: Order[] }>('/admin/orders');
      setOrders(data.orders);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const socket = getSocket();
    const handleNew = (order: Order) => {
      if (!order?.id) return;
      upsertOrder(order);
      toast.info('New order received', `${order.orderNumber} · ${tableLabel(order)} · ${formatINR(order.totalAmount)}`);
    };
    const handleUpdated = (order: Order) => {
      if (!order?.id) return;
      upsertOrder(order);
    };
    socket.on('order:new', handleNew);
    socket.on('order:updated', handleUpdated);
    return () => {
      socket.off('order:new', handleNew);
      socket.off('order:updated', handleUpdated);
    };
  }, [toast, upsertOrder]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, statusFilter, paymentFilter, typeFilter]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && order.paymentStatus !== paymentFilter) return false;
      if (typeFilter !== 'ALL' && order.orderType !== typeFilter) return false;
      if (!term) return true;
      const haystack = [
        order.orderNumber,
        order.customerName ?? '',
        order.customerPhone ?? '',
        order.tableNumber != null ? String(order.tableNumber) : '',
        ...order.items.map((item) => item.itemName),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [orders, search, statusFilter, paymentFilter, typeFilter]);

  const selectedOrder = useMemo(
    () => (selectedId !== null ? orders.find((order) => order.id === selectedId) ?? null : null),
    [orders, selectedId],
  );

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'ALL' || paymentFilter !== 'ALL' || typeFilter !== 'ALL';
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setPaymentFilter('ALL');
    setTypeFilter('ALL');
  };

  const paidCount = filtered.filter((order) => order.paymentStatus === 'PAID').length;
  const unpaidCount = filtered.filter((order) => order.paymentStatus === 'UNPAID').length;
  const visibleOrders = filtered.slice(0, visibleCount);

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Order management"
        title="All orders"
        description="Follow every order from the first tap to the final sip. Filter by status, payment or service type."
        actions={
          <>
            <span className="hidden rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-xs font-semibold text-coffee/60 sm:inline-flex">
              {orders.length} total orders
            </span>
            <Button variant="secondary" onClick={() => void loadOrders(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
          </>
        }
      />

      <div className="card-surface mb-5 p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search order no, guest, phone, table or item…"
              aria-label="Search orders"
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

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            aria-label="Filter by preparation status"
            className={inputBase}
          >
            <option value="ALL">All statuses</option>
            <option value="PENDING_PAYMENT">Awaiting payment</option>
            <option value="NEW">New</option>
            <option value="PREPARING">Preparing</option>
            <option value="READY">Ready</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(event) => setPaymentFilter(event.target.value as typeof paymentFilter)}
            aria-label="Filter by payment status"
            className={inputBase}
          >
            <option value="ALL">All payments</option>
            <option value="PAID">Paid</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PENDING">Payment pending</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>

          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}
            aria-label="Filter by order type"
            className={inputBase}
          >
            <option value="ALL">All types</option>
            <option value="DINE_IN">Dine-In</option>
            <option value="PARCEL">Parcel</option>
          </select>

          <Button variant="ghost" onClick={resetFilters} disabled={!hasFilters} leftIcon={<RotateCcw className="h-4 w-4" />} className="md:col-span-2 xl:col-span-1">
            Reset
          </Button>
        </div>

        {!loading && !error ? (
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-espresso/10 pt-3.5 text-xs text-coffee/50">
            <span>
              Showing <strong className="font-semibold text-espresso">{visibleOrders.length}</strong> of{' '}
              <strong className="font-semibold text-espresso">{filtered.length}</strong> matching orders
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {paidCount} paid
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> {unpaidCount} pay at counter
            </span>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="card-surface">
          <AdminTableSkeleton rows={8} cols={6} />
        </div>
      ) : error ? (
        <ErrorPanel title="Orders could not load" message={error} onRetry={() => void loadOrders()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={hasFilters ? 'No orders match these filters' : 'No orders yet'}
          description={
            hasFilters
              ? 'Try a different status, payment type or search term.'
              : 'Orders placed by guests and counter staff will appear here in real time.'
          }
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
        <Panel bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="table-shell">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Type &amp; table</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Placed</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => (
                  <tr key={order.id} className="cursor-pointer" onClick={() => setSelectedId(order.id)}>
                    <td>
                      <p className="whitespace-nowrap font-semibold text-espresso">{order.orderNumber}</p>
                      <p className="mt-0.5 max-w-[150px] truncate text-[11px] text-coffee/45">
                        {order.customerName || (order.source === 'POS' ? `POS${order.placedByName ? ` · ${order.placedByName}` : ''}` : 'Guest')}
                      </p>
                    </td>
                    <td className="whitespace-nowrap">
                      <p className="text-xs font-semibold text-espresso">{tableLabel(order)}</p>
                      <p className="mt-0.5 text-[11px] text-coffee/40">{order.orderType === 'DINE_IN' ? 'Dine-In' : 'Parcel'}</p>
                    </td>
                    <td>
                      <AdminOrderItemsSummary order={order} />
                      <p className="mt-0.5 text-[11px] text-coffee/40">{order.itemCount} item{order.itemCount === 1 ? '' : 's'}</p>
                    </td>
                    <td className="whitespace-nowrap font-semibold text-espresso">{formatINR(order.totalAmount)}</td>
                    <td>
                      <PaymentBadge status={order.paymentStatus} />
                    </td>
                    <td>
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="whitespace-nowrap text-xs text-coffee/50">{formatShortDateTime(order.createdAt)}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(order.id);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-espresso/10 bg-white px-3 text-xs font-semibold text-espresso transition hover:border-caramel hover:bg-caramel-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filtered.length > visibleCount ? (
            <div className="flex flex-col items-center gap-1.5 border-t border-espresso/[0.06] px-5 py-4">
              <Button variant="secondary" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, filtered.length - visibleCount)} more orders
              </Button>
              <span className="text-[11px] text-coffee/40">
                {filtered.length - visibleCount} older orders still hidden
              </span>
            </div>
          ) : null}
        </Panel>
      )}

      <OrderDetailModal order={selectedOrder} onClose={() => setSelectedId(null)} onUpdated={upsertOrder} />
    </PageTransition>
  );
}
