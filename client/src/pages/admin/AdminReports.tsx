import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Ban,
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  Download,
  IndianRupee,
  Loader2,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader, Panel, StatCard } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, PageTransition, PaymentBadge, Skeleton, StatusBadge } from '../../components/ui/Feedback';
import { useToast } from '../../context/ToastContext';
import { api, downloadFromApi, getErrorMessage } from '../../lib/api';
import { cn, formatINR } from '../../lib/format';
import type { OrderPaymentStatus, OrderStatus, ReportData } from '../../types';

type ReportRange = 'daily' | 'weekly' | 'monthly';
type ExportType = 'sales' | 'orders' | 'bestsellers' | 'category' | 'payments';

const RANGE_TABS: { value: ReportRange; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'daily', label: 'Daily', hint: 'Last 14 days', icon: CalendarDays },
  { value: 'weekly', label: 'Weekly', hint: 'Last 8 weeks', icon: CalendarRange },
  { value: 'monthly', label: 'Monthly', hint: 'Last 6 months', icon: Calendar },
];

const EXPORT_OPTIONS: { type: ExportType; label: string; description: string }[] = [
  { type: 'sales', label: 'Sales summary', description: 'Revenue by period' },
  { type: 'orders', label: 'Orders list', description: 'Every order with totals' },
  { type: 'bestsellers', label: 'Bestselling products', description: 'Quantity and revenue' },
  { type: 'category', label: 'Category revenue', description: 'Revenue by category' },
  { type: 'payments', label: 'Payment breakdown', description: 'Revenue by method' },
];

const PIE_COLORS = ['#C58B55', '#3B241C', '#4C956C', '#7C9CBF', '#D9A066', '#9B6B8E', '#8A7A70'];

const TOOLTIP_STYLE = {
  borderRadius: 14,
  border: '1px solid rgba(59,36,28,0.1)',
  backgroundColor: '#FCFAF7',
  boxShadow: '0 12px 30px -12px rgba(59,36,28,0.25)',
  fontSize: 12,
  padding: '10px 12px',
};

const AXIS_TICK = { fontSize: 11, fill: '#8a7a70' };

function compactINR(value: number): string {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(value)}`;
}

function ExportMenu({
  range,
  exporting,
  onExport,
}: {
  range: ReportRange;
  exporting: ExportType | null;
  onExport: (type: ExportType, label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrapperRef}>
      <Button
        variant="caramel"
        onClick={() => setOpen((value) => !value)}
        disabled={Boolean(exporting)}
        leftIcon={exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        rightIcon={<ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {exporting ? 'Exporting…' : 'Export CSV'}
      </Button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-espresso/10 bg-white p-1.5 shadow-lift" role="menu">
          <p className="px-3 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-coffee/40">
            Export · {range} report
          </p>
          {EXPORT_OPTIONS.map((option) => (
            <button
              key={option.type}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onExport(option.type, option.label);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-cream"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-caramel-50 text-caramel-700">
                <Download className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-espresso">{option.label}</span>
                <span className="block truncate text-[11px] text-coffee/45">{option.description}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ReportsSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-[142px] rounded-3xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <Skeleton className="h-[390px] rounded-3xl xl:col-span-8" />
        <Skeleton className="h-[390px] rounded-3xl xl:col-span-4" />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <Skeleton className="h-[330px] rounded-3xl xl:col-span-5" />
        <Skeleton className="h-[330px] rounded-3xl xl:col-span-4" />
        <Skeleton className="h-[330px] rounded-3xl xl:col-span-3" />
      </div>
      <Skeleton className="h-[420px] rounded-3xl" />
    </div>
  );
}

export default function AdminReports() {
  const toast = useToast();
  const [range, setRange] = useState<ReportRange>('daily');
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ExportType | null>(null);
  const [visibleOrders, setVisibleOrders] = useState(15);
  const requestId = useRef(0);

  const loadReport = useCallback(async (nextRange: ReportRange, silent = false) => {
    const id = requestId.current + 1;
    requestId.current = id;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await api<ReportData>(`/admin/reports?range=${nextRange}`);
      if (requestId.current !== id) return;
      setData(response);
      setVisibleOrders(15);
    } catch (err) {
      if (requestId.current !== id) return;
      if (!silent) setError(getErrorMessage(err));
      else toast.error('Could not refresh report', getErrorMessage(err));
    } finally {
      if (requestId.current === id) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [toast]);

  useEffect(() => {
    void loadReport(range);
  }, [range, loadReport]);

  const handleExport = async (type: ExportType, label: string) => {
    if (exporting) return;
    setExporting(type);
    try {
      await downloadFromApi(`/admin/reports/export?range=${range}&type=${type}`, `brew-haven-${type}-${range}.csv`);
      toast.success('CSV downloaded', `${label} · ${range} report saved to your downloads.`);
    } catch (err) {
      toast.error('Export failed', getErrorMessage(err));
    } finally {
      setExporting(null);
    }
  };

  const pieData = useMemo(
    () => (data?.paymentBreakdown ?? []).filter((entry) => entry.revenue > 0),
    [data],
  );
  const paymentTotal = useMemo(() => pieData.reduce((sum, entry) => sum + entry.revenue, 0), [pieData]);
  const categoryData = useMemo(() => (data?.categoryRevenue ?? []).slice(0, 8), [data]);
  const serviceTotalRevenue = useMemo(
    () => (data?.orderTypeBreakdown ?? []).reduce((sum, entry) => sum + entry.revenue, 0),
    [data],
  );
  const serviceTotalOrders = useMemo(
    () => (data?.orderTypeBreakdown ?? []).reduce((sum, entry) => sum + entry.orders, 0),
    [data],
  );

  const activeTab = RANGE_TABS.find((tab) => tab.value === range) ?? RANGE_TABS[0]!;

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Reports & analytics"
        title="Reports"
        description="See how the cafe is performing across sales, categories, payment methods and service types. Export any view as CSV."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => void loadReport(range, true)}
              loading={refreshing}
              disabled={loading}
              leftIcon={<RefreshCw className="h-4 w-4" />}
            >
              Refresh
            </Button>
            <ExportMenu range={range} exporting={exporting} onExport={(type, label) => void handleExport(type, label)} />
          </>
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit items-center gap-1 rounded-2xl border border-espresso/[0.07] bg-white p-1.5 shadow-card" role="tablist" aria-label="Report range">
          {RANGE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.value === range;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRange(tab.value)}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all duration-200',
                  active ? 'bg-espresso text-cream shadow-[0_10px_22px_-14px_rgba(59,36,28,0.95)]' : 'text-coffee/55 hover:bg-cream hover:text-espresso',
                )}
              >
                <Icon className="h-4 w-4" /> {tab.label}
              </button>
            );
          })}
        </div>
        {data && !loading ? (
          <p className="text-xs text-coffee/50">
            <span className="font-semibold text-espresso">{data.rangeLabel}</span> · {data.periodStart} to {data.periodEnd}
            <span className="mx-2 text-coffee/25">•</span>
            {activeTab.hint}
          </p>
        ) : null}
      </div>

      {loading ? (
        <ReportsSkeleton />
      ) : error && !data ? (
        <ErrorPanel title="Report could not load" message={error} onRetry={() => void loadReport(range)} />
      ) : !data ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <StatCard index={0} label="Total Revenue" value={formatINR(data.summary.totalRevenue)} icon={IndianRupee} tone="caramel" hint="From paid, non-cancelled orders" />
            <StatCard index={1} label="Total Orders" value={data.summary.totalOrders} icon={ClipboardList} tone="espresso" hint={`${data.summary.cancelledOrders} cancelled excluded`} />
            <StatCard index={2} label="Paid Orders" value={data.summary.paidOrders} icon={Wallet} tone="green" hint="Payment verified or settled" />
            <StatCard index={3} label="Avg. Order Value" value={formatINR(data.summary.averageOrderValue)} icon={ReceiptText} tone="blue" hint="Per paid order" />
            <StatCard index={4} label="Items Sold" value={data.summary.itemsSold} icon={ShoppingBag} tone="caramel" hint="Across all non-cancelled orders" />
            <StatCard index={5} label="Cancelled Orders" value={data.summary.cancelledOrders} icon={Ban} tone={data.summary.cancelledOrders > 0 ? 'red' : 'green'} hint={data.summary.cancelledOrders > 0 ? 'Not included in revenue' : 'No cancellations — nice'} />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-12">
            <Panel
              title="Sales over time"
              subtitle={`Paid revenue by ${range === 'monthly' ? 'month' : range === 'weekly' ? 'week' : 'day'} · ${data.rangeLabel.toLowerCase()}`}
              className="xl:col-span-8"
              bodyClassName="px-2 pb-4 pt-5 sm:px-3"
            >
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series} margin={{ top: 6, right: 18, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="reportRevenueFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#C58B55" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="#C58B55" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="rgba(59,36,28,0.08)" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} interval="preserveStartEnd" dy={8} />
                    <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(value) => compactINR(Number(value))} width={52} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                      formatter={(value, name) => [
                        name === 'revenue' ? formatINR(Number(value)) : String(value),
                        name === 'revenue' ? 'Revenue' : 'Orders',
                      ]}
                      cursor={{ stroke: 'rgba(197,139,85,0.45)', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                    />
                    <Area type="monotone" dataKey="revenue" stroke="#B27541" strokeWidth={2.6} fill="url(#reportRevenueFill)" dot={false} activeDot={{ r: 5, fill: '#3B241C', stroke: '#FCFAF7', strokeWidth: 2.5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Payment methods" subtitle="Paid revenue share by method" className="xl:col-span-4" bodyClassName="px-5 pb-5 pt-4 sm:px-6">
              {pieData.length === 0 ? (
                <EmptyState title="No paid orders yet" description="Once payments are collected in this period, the method breakdown will show here." className="border-0 py-10" />
              ) : (
                <>
                  <div className="h-[188px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={pieData} dataKey="revenue" nameKey="label" cx="50%" cy="50%" innerRadius={54} outerRadius={82} paddingAngle={2.5} stroke="none">
                          {pieData.map((entry, index) => (
                            <Cell key={entry.method} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          formatter={(value, name) => [formatINR(Number(value)), String(name)]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {data.paymentBreakdown.map((entry, index) => {
                      const share = paymentTotal > 0 ? Math.round((entry.revenue / paymentTotal) * 100) : 0;
                      return (
                        <div key={entry.method} className="flex items-center gap-2.5">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-espresso">{entry.label}</span>
                              <span className="shrink-0 text-xs font-bold text-espresso">{formatINR(entry.revenue)}</span>
                            </div>
                            <p className="mt-0.5 text-[10.5px] text-coffee/45">
                              {entry.orders} order{entry.orders === 1 ? '' : 's'} · {share}% of revenue
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </Panel>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-12">
            <Panel title="Category-wise revenue" subtitle="Top categories from paid orders" className="xl:col-span-5" bodyClassName="px-2 pb-4 pt-5 sm:px-3">
              {categoryData.length === 0 ? (
                <EmptyState title="No category sales yet" description="Category revenue appears when paid orders include items from the menu." className="border-0 py-10" />
              ) : (
                <div className="h-[264px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categoryData} layout="vertical" margin={{ top: 0, right: 22, left: 4, bottom: 0 }}>
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={112}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11, fill: '#4b3a31' }}
                        tickFormatter={(value) => {
                          const text = String(value);
                          return text.length > 15 ? `${text.slice(0, 14)}…` : text;
                        }}
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                        formatter={(value) => [formatINR(Number(value)), 'Revenue']}
                        cursor={{ fill: 'rgba(197,139,85,0.08)' }}
                      />
                      <Bar dataKey="revenue" fill="#C58B55" radius={[0, 8, 8, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            <Panel title="Bestselling products" subtitle="Top items by quantity sold" className="xl:col-span-4" bodyClassName="p-5 sm:p-6">
              {data.bestsellers.length === 0 ? (
                <EmptyState icon={BarChart3} title="No sales yet" description="Your top sellers for this period will appear here." className="border-0 py-10" />
              ) : (
                <ol className="space-y-4">
                  {data.bestsellers.slice(0, 7).map((item, index) => (
                    <li key={`${item.menuItemId ?? 'x'}-${item.name}`} className="flex items-center gap-3">
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-display text-xs font-bold',
                          index === 0 ? 'bg-caramel text-espresso-950' : 'bg-cream text-espresso/65',
                        )}
                      >
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-espresso">{item.name}</p>
                        <p className="mt-0.5 text-[11px] text-coffee/45">{formatINR(item.revenue)} revenue</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-caramel-50 px-2.5 py-1 text-[11px] font-bold text-caramel-800">
                        {item.quantity} sold
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>

            <Panel title="Service mix" subtitle="Where revenue comes from" className="xl:col-span-3" bodyClassName="p-5 sm:p-6">
              {data.orderTypeBreakdown.length === 0 || serviceTotalOrders === 0 ? (
                <EmptyState title="No orders yet" description="Dine-in and parcel performance will show here." className="border-0 py-10" />
              ) : (
                <div className="space-y-4">
                  {data.orderTypeBreakdown.map((entry) => {
                    const share = serviceTotalRevenue > 0 ? Math.round((entry.revenue / serviceTotalRevenue) * 100) : 0;
                    const orderShare = serviceTotalOrders > 0 ? Math.round((entry.orders / serviceTotalOrders) * 100) : 0;
                    const isDineIn = entry.type === 'DINE_IN';
                    const Icon = isDineIn ? UtensilsCrossed : ShoppingBag;
                    return (
                      <div key={entry.type} className="rounded-2xl border border-espresso/[0.07] bg-cream/40 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-sm font-bold text-espresso">
                            <span className={cn('flex h-8 w-8 items-center justify-center rounded-xl', isDineIn ? 'bg-espresso text-cream' : 'bg-caramel text-espresso-950')}>
                              <Icon className="h-4 w-4" />
                            </span>
                            {isDineIn ? 'Dine-In' : 'Parcel'}
                          </span>
                          <span className="font-display text-xl font-bold text-espresso">{share}%</span>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-espresso/[0.08]">
                          <div
                            className={cn('h-full rounded-full', isDineIn ? 'bg-espresso' : 'bg-caramel')}
                            style={{ width: `${share}%` }}
                          />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-coffee/50">
                          <span>
                            <strong className="font-semibold text-espresso">{formatINR(entry.revenue)}</strong> paid
                          </span>
                          <span>
                            {entry.orders} order{entry.orders === 1 ? '' : 's'} · {orderShare}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  <p className="rounded-xl bg-cream/70 px-3 py-2.5 text-[11px] leading-relaxed text-coffee/50">
                    Revenue share uses paid orders. Order share includes pay-at-counter orders in any status.
                  </p>
                </div>
              )}
            </Panel>
          </div>

          <Panel
            title="Orders in this period"
            subtitle={`${data.orders.length} order${data.orders.length === 1 ? '' : 's'} · ${data.periodStart} to ${data.periodEnd}`}
            className="mt-5"
            bodyClassName="p-0"
          >
            {data.orders.length === 0 ? (
              <EmptyState icon={ClipboardList} title="No orders in this period" description="Try a wider range such as Weekly or Monthly, or wait for new orders to come in." className="m-5 border-0" />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="table-shell min-w-[880px]">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Date &amp; time</th>
                        <th>Service</th>
                        <th>Customer</th>
                        <th>Status</th>
                        <th>Payment</th>
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.slice(0, visibleOrders).map((row, index) => (
                        <tr key={`${row.orderNumber}-${row.date}-${row.time}-${index}`}>
                          <td className="whitespace-nowrap font-semibold text-espresso">{row.orderNumber}</td>
                          <td className="whitespace-nowrap text-xs text-coffee/55">
                            {row.date}
                            <span className="block text-[11px] text-coffee/40">{row.time}</span>
                          </td>
                          <td className="whitespace-nowrap text-xs text-coffee/60">
                            {row.orderType}
                            <span className="block text-[11px] text-coffee/40">{row.table}</span>
                          </td>
                          <td className="max-w-[140px] truncate text-xs text-coffee/60">{row.customer}</td>
                          <td>
                            <StatusBadge status={row.status as OrderStatus} />
                          </td>
                          <td>
                            <PaymentBadge status={row.paymentStatus as OrderPaymentStatus} />
                            <p className="mt-1 text-[11px] text-coffee/45">{row.paymentMethod}</p>
                          </td>
                          <td className="whitespace-nowrap text-right font-bold text-espresso">{formatINR(row.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.orders.length > visibleOrders ? (
                  <div className="flex flex-col items-center gap-1.5 border-t border-espresso/[0.06] px-5 py-4">
                    <Button variant="secondary" size="sm" onClick={() => setVisibleOrders((count) => count + 20)}>
                      Show {Math.min(20, data.orders.length - visibleOrders)} more orders
                    </Button>
                    <span className="text-[11px] text-coffee/40">{data.orders.length - visibleOrders} older orders still hidden</span>
                  </div>
                ) : null}
              </>
            )}
          </Panel>
        </>
      )}
    </PageTransition>
  );
}
