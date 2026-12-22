import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CreditCard,
  IndianRupee,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AdminTableSkeleton, PageHeader, Panel, StatCard } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, PageTransition, PaymentBadge, StatusBadge } from '../../components/ui/Feedback';
import { api, getErrorMessage } from '../../lib/api';
import { formatDateTime, formatINR, paymentMethodLabel } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { AdminPayment, PaymentMethod, PaymentStatus } from '../../types';

const PAGE_SIZE = 50;

const inputBase =
  'h-11 w-full rounded-xl border border-espresso/10 bg-white px-3.5 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10';

export default function AdminPayments() {
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const loadPayments = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ payments: AdminPayment[] }>('/admin/payments');
      setPayments(data.payments);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    let timer: number | undefined;
    const socket = getSocket();
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadPayments(true), 500);
    };
    socket.on('order:updated', schedule);
    socket.on('order:new', schedule);
    return () => {
      window.clearTimeout(timer);
      socket.off('order:updated', schedule);
      socket.off('order:new', schedule);
    };
  }, [loadPayments]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, statusFilter, methodFilter]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return payments.filter((payment) => {
      if (statusFilter !== 'ALL' && payment.status !== statusFilter) return false;
      if (methodFilter !== 'ALL' && payment.method !== methodFilter) return false;
      if (!term) return true;
      return [
        payment.transactionId ?? '',
        payment.providerPaymentId ?? '',
        payment.providerOrderId ?? '',
        payment.orderNumber,
        payment.provider,
        paymentMethodLabel(payment.method),
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [payments, search, statusFilter, methodFilter]);

  const summary = useMemo(() => {
    const paid = payments.filter((payment) => payment.status === 'PAID');
    const refunded = payments.filter((payment) => payment.status === 'REFUNDED');
    return {
      collected: paid.reduce((sum, payment) => sum + payment.amount, 0),
      paidCount: paid.length,
      refunded: refunded.reduce((sum, payment) => sum + payment.amount, 0),
      refundedCount: refunded.length,
      openCount: payments.filter((payment) => payment.status === 'CREATED' || payment.status === 'FAILED').length,
    };
  }, [payments]);

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'ALL' || methodFilter !== 'ALL';
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setMethodFilter('ALL');
  };

  const visiblePayments = filtered.slice(0, visibleCount);

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Money matters"
        title="Payments"
        description="Every online payment attempt and counter settlement, with transaction IDs and verification status."
        actions={
          <>
            <span className="hidden rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-xs font-semibold text-coffee/60 sm:inline-flex">
              {payments.length} records
            </span>
            <Button variant="secondary" onClick={() => void loadPayments(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard index={0} label="Collected" value={formatINR(summary.collected)} icon={IndianRupee} tone="green" hint={`${summary.paidCount} successful payment${summary.paidCount === 1 ? '' : 's'}`} />
        <StatCard index={1} label="Payment records" value={payments.length} icon={ReceiptText} tone="espresso" hint="Online attempts and counter records" />
        <StatCard index={2} label="Refunded" value={formatINR(summary.refunded)} icon={RotateCcw} tone="blue" hint={`${summary.refundedCount} refund${summary.refundedCount === 1 ? '' : 's'} issued`} />
        <StatCard index={3} label="Open or failed" value={summary.openCount} icon={AlertCircle} tone={summary.openCount > 0 ? 'red' : 'green'} hint={summary.openCount > 0 ? 'Created or failed attempts' : 'Nothing needs attention'} />
      </div>

      <div className="card-surface my-5 p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search transaction ID, order number or method…"
              aria-label="Search payments"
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
            aria-label="Filter by payment status"
            className={inputBase}
          >
            <option value="ALL">All statuses</option>
            <option value="PAID">Paid</option>
            <option value="CREATED">Created / pending</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <select
            value={methodFilter}
            onChange={(event) => setMethodFilter(event.target.value as typeof methodFilter)}
            aria-label="Filter by payment method"
            className={inputBase}
          >
            <option value="ALL">All methods</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="NETBANKING">Net Banking</option>
            <option value="COUNTER">Pay at Counter</option>
            <option value="CASH">Cash</option>
          </select>
          <Button variant="ghost" onClick={resetFilters} disabled={!hasFilters} leftIcon={<RotateCw className="h-4 w-4" />}>
            Reset
          </Button>
        </div>
        {!loading && !error ? (
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-espresso/10 pt-3.5 text-xs text-coffee/50">
            <span>
              Showing <strong className="font-semibold text-espresso">{visiblePayments.length}</strong> of{' '}
              <strong className="font-semibold text-espresso">{filtered.length}</strong> matching records
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-fresh" /> Server-verified payments only count as paid
            </span>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="card-surface">
          <AdminTableSkeleton rows={8} cols={6} />
        </div>
      ) : error ? (
        <ErrorPanel title="Payments could not load" message={error} onRetry={() => void loadPayments()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title={hasFilters ? 'No payments match these filters' : 'No payments yet'}
          description={
            hasFilters
              ? 'Try a different status, method or search term.'
              : 'Online payment attempts and counter settlements will be listed here as orders come in.'
          }
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={resetFilters} leftIcon={<RotateCw className="h-3.5 w-3.5" />}>
                Clear filters
              </Button>
            ) : undefined
          }
          className="card-surface"
        />
      ) : (
        <Panel bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[860px]">
              <thead>
                <tr>
                  <th>Transaction ID</th>
                  <th>Order</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Payment status</th>
                  <th>Transaction date</th>
                </tr>
              </thead>
              <tbody>
                {visiblePayments.map((payment) => (
                  <tr key={payment.id}>
                    <td>
                      <p className="max-w-[220px] truncate font-mono text-xs font-semibold text-espresso" title={payment.providerPaymentId || payment.transactionId || payment.providerOrderId || undefined}>
                        {payment.providerPaymentId || payment.transactionId || payment.providerOrderId || '—'}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-coffee/45">
                        <span className="rounded-md bg-cream px-1.5 py-0.5 font-semibold uppercase tracking-wide text-coffee/55">{payment.provider}</span>
                        {payment.signatureVerified ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <ShieldCheck className="h-3 w-3" /> Verified
                          </span>
                        ) : (
                          <span>Not verified</span>
                        )}
                      </p>
                      {payment.failureReason ? (
                        <p className="mt-1 max-w-[240px] truncate text-[11px] font-medium text-red-600" title={payment.failureReason}>
                          {payment.failureReason}
                        </p>
                      ) : null}
                    </td>
                    <td>
                      <p className="whitespace-nowrap text-sm font-semibold text-espresso">{payment.orderNumber}</p>
                      <p className="mt-0.5 text-[11px] text-coffee/45">
                        {payment.orderType === 'DINE_IN' ? (payment.tableNumber ? `Dine-In · Table ${payment.tableNumber}` : 'Dine-In') : 'Parcel'}
                      </p>
                      <div className="mt-1.5">
                        <StatusBadge status={payment.orderStatus} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <p className="text-sm font-bold text-espresso">{formatINR(payment.amount)}</p>
                      <p className="mt-0.5 text-[11px] uppercase text-coffee/40">{payment.currency}</p>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-cream px-2.5 py-1 text-xs font-semibold text-espresso">
                        {paymentMethodLabel(payment.method)}
                      </span>
                    </td>
                    <td>
                      <PaymentBadge status={payment.status} kind="record" />
                      {payment.verifiedAt ? (
                        <p className="mt-1 text-[10.5px] text-coffee/40">Verified {formatDateTime(payment.verifiedAt)}</p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap text-xs text-coffee/55">{formatDateTime(payment.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > visibleCount ? (
            <div className="flex flex-col items-center gap-1.5 border-t border-espresso/[0.06] px-5 py-4">
              <Button variant="secondary" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, filtered.length - visibleCount)} more records
              </Button>
              <span className="text-[11px] text-coffee/40">{filtered.length - visibleCount} older records still hidden</span>
            </div>
          ) : null}
        </Panel>
      )}
    </PageTransition>
  );
}
