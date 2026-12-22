import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Banknote,
  CircleCheckBig,
  ClipboardList,
  IndianRupee,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { PageHeader, Panel, StatCard } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, PageTransition, PaymentBadge, Skeleton, StatusBadge } from '../../components/ui/Feedback';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR, formatShortDateTime, greeting, tableLabel } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { DashboardData, Order } from '../../types';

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

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-10 w-72 max-w-full" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-[142px] w-full rounded-3xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <Skeleton className="h-[390px] rounded-3xl xl:col-span-8" />
        <Skeleton className="h-[390px] rounded-3xl xl:col-span-4" />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-[330px] rounded-3xl" />
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await api<DashboardData>('/admin/dashboard');
      setData(response);
      setUpdatedAt(new Date());
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const socket = getSocket();
    let timer: number | undefined;
    const refreshSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadDashboard(true), 350);
    };
    const handleNewOrder = (order: Order) => {
      if (!order?.orderNumber) return;
      toast.info('New order received', `${order.orderNumber} · ${tableLabel(order)} · ${formatINR(order.totalAmount)}`);
      refreshSoon();
    };
    const handleUpdated = () => refreshSoon();
    socket.on('order:new', handleNewOrder);
    socket.on('order:updated', handleUpdated);
    return () => {
      window.clearTimeout(timer);
      socket.off('order:new', handleNewOrder);
      socket.off('order:updated', handleUpdated);
    };
  }, [loadDashboard, toast]);

  const firstName = user?.name.split(' ')[0] ?? 'there';
  const summary = data?.summary;
  const charts = data?.charts;

  const maxPopular = useMemo(
    () => Math.max(1, ...(charts?.popularItems ?? []).map((item) => item.quantity)),
    [charts],
  );

  if (loading && !data) {
    return (
      <PageTransition>
        <DashboardSkeleton />
      </PageTransition>
    );
  }

  if (error && !data) {
    return (
      <PageTransition>
        <ErrorPanel title="Dashboard could not load" message={error} onRetry={() => void loadDashboard()} className="mx-auto mt-10 max-w-xl" />
      </PageTransition>
    );
  }

  if (!data || !summary || !charts) return null;

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Dashboard"
        title={`${greeting()}, ${firstName}.`}
        description="A clear view of today’s service, orders and guest favourites."
        actions={
          <>
            <span className="hidden text-xs font-medium text-coffee/45 sm:block">
              {updatedAt ? `Updated ${updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}` : ''}
            </span>
            <Button
              variant="secondary"
              onClick={() => void loadDashboard(true)}
              loading={refreshing}
              leftIcon={<RefreshCw className="h-4 w-4" />}
            >
              Refresh
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard
          index={0}
          label="Today’s Revenue"
          value={formatINR(summary.todayRevenue)}
          icon={IndianRupee}
          tone="caramel"
          trend={{ value: summary.revenueChangePercent }}
          hint="vs yesterday"
        />
        <StatCard
          index={1}
          label="Total Orders"
          value={summary.todayOrders}
          icon={ClipboardList}
          tone="espresso"
          trend={{ value: summary.ordersChangePercent }}
          hint="today · vs yesterday"
        />
        <StatCard
          index={2}
          label="Pending Orders"
          value={summary.pendingOrders}
          icon={Timer}
          tone="blue"
          hint="In the kitchen queue right now"
        />
        <StatCard
          index={3}
          label="Completed Orders"
          value={summary.completedToday}
          icon={CircleCheckBig}
          tone="green"
          hint="Served or collected today"
        />
        <StatCard
          index={4}
          label="Avg. Order Value"
          value={formatINR(summary.averageOrderValue)}
          icon={ReceiptText}
          tone="caramel"
          hint="Paid orders today"
        />
        <StatCard
          index={5}
          label="Unpaid at Counter"
          value={summary.unpaidOrders}
          icon={Banknote}
          tone={summary.unpaidOrders > 0 ? 'red' : 'green'}
          hint={summary.unpaidOrders > 0 ? 'Collect before guests leave' : 'All settled — nice work'}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-12">
        <Panel
          title="Daily revenue"
          subtitle="Paid revenue over the last 14 days"
          className="xl:col-span-8"
          action={
            <span className="inline-flex items-center gap-1.5 rounded-full bg-caramel-50 px-2.5 py-1 text-[11px] font-semibold text-caramel-700">
              <TrendingUp className="h-3.5 w-3.5" /> {summary.revenueChangePercent >= 0 ? '+' : ''}
              {summary.revenueChangePercent}% vs yesterday
            </span>
          }
          bodyClassName="px-2 pb-4 pt-5 sm:px-3"
        >
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.dailyRevenue} margin={{ top: 6, right: 18, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="dailyRevenueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C58B55" stopOpacity={0.38} />
                    <stop offset="100%" stopColor="#C58B55" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="rgba(59,36,28,0.08)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} interval="preserveStartEnd" dy={8} />
                <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(value) => compactINR(Number(value))} width={52} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                  formatter={(value) => [formatINR(Number(value)), 'Revenue']}
                  cursor={{ stroke: 'rgba(197,139,85,0.45)', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#B27541"
                  strokeWidth={2.6}
                  fill="url(#dailyRevenueFill)"
                  dot={false}
                  activeDot={{ r: 5, fill: '#3B241C', stroke: '#FCFAF7', strokeWidth: 2.5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Popular menu items"
          subtitle="Quantity sold in the last 30 days"
          className="xl:col-span-4"
          bodyClassName="px-4 pb-5 pt-5 sm:px-5"
        >
          {charts.popularItems.length === 0 ? (
            <EmptyState title="No sales yet" description="Once orders start coming in, your most-loved items will show here." className="border-0 py-10" />
          ) : (
            <>
              <div className="h-[228px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.popularItems} layout="vertical" margin={{ top: 0, right: 18, left: 0, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={118}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: '#4b3a31' }}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                      formatter={(value) => [`${Number(value)} sold`, 'Quantity']}
                      cursor={{ fill: 'rgba(197,139,85,0.08)' }}
                    />
                    <Bar dataKey="quantity" fill="#C58B55" radius={[0, 8, 8, 0]} barSize={15} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 space-y-2.5 border-t border-dashed border-espresso/10 pt-4">
                {charts.popularItems.slice(0, 3).map((item, index) => (
                  <div key={item.name} className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cream text-[11px] font-bold text-caramel-700">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-espresso">{item.name}</p>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-espresso/[0.06]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-caramel-300 to-caramel"
                          style={{ width: `${Math.max(8, (item.quantity / maxPopular) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-espresso">{item.quantity}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Weekly sales" subtitle="Paid revenue by week · last 8 weeks" bodyClassName="px-2 pb-4 pt-5">
          <div className="h-[232px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.weeklySales} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="rgba(59,36,28,0.08)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} interval="preserveStartEnd" dy={8} />
                <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(value) => compactINR(Number(value))} width={46} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                  formatter={(value) => [formatINR(Number(value)), 'Revenue']}
                  cursor={{ fill: 'rgba(197,139,85,0.08)' }}
                />
                <Bar dataKey="revenue" fill="#3B241C" radius={[8, 8, 2, 2]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Monthly sales" subtitle="Paid revenue by month · last 6 months" bodyClassName="px-2 pb-4 pt-5">
          <div className="h-[232px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthlySales} margin={{ top: 4, right: 14, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="monthlyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4C956C" stopOpacity={0.32} />
                    <stop offset="100%" stopColor="#4C956C" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="rgba(59,36,28,0.08)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} dy={8} />
                <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(value) => compactINR(Number(value))} width={46} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                  formatter={(value) => [formatINR(Number(value)), 'Revenue']}
                  cursor={{ stroke: 'rgba(76,149,108,0.5)', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#3C7D59" strokeWidth={2.5} fill="url(#monthlyFill)" dot={{ r: 3, fill: '#3C7D59', strokeWidth: 0 }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Order trends" subtitle="Confirmed orders per day · last 14 days" bodyClassName="px-2 pb-4 pt-5">
          <div className="h-[232px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.orderTrends} margin={{ top: 6, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="rgba(59,36,28,0.08)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} interval="preserveStartEnd" dy={8} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={30} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={{ color: '#3B241C', fontWeight: 700, marginBottom: 4 }}
                  formatter={(value) => [`${Number(value)} orders`, 'Orders']}
                  cursor={{ stroke: 'rgba(197,139,85,0.45)', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                />
                <Line
                  type="monotone"
                  dataKey="orders"
                  stroke="#C58B55"
                  strokeWidth={2.8}
                  dot={{ r: 3, fill: '#C58B55', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#3B241C', stroke: '#FCFAF7', strokeWidth: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-12">
        <Panel
          title="Recent orders"
          subtitle="The latest activity across dine-in and parcel"
          className="xl:col-span-8"
          bodyClassName="p-0"
          action={
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1.5 rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-caramel/60"
            >
              View all
            </Link>
          }
        >
          {data.recentOrders.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="No orders yet" description="New orders will appear here as soon as they are placed." className="m-5 border-0" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Type</th>
                    <th>Amount</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link to="/admin/orders" className="font-semibold text-espresso transition hover:text-caramel-700">
                          {order.orderNumber}
                        </Link>
                        {order.customerName ? <p className="mt-0.5 text-[11px] text-coffee/45">{order.customerName}</p> : null}
                      </td>
                      <td className="whitespace-nowrap text-coffee/65">{tableLabel(order)}</td>
                      <td className="whitespace-nowrap font-semibold text-espresso">{formatINR(order.totalAmount)}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PaymentBadge status={order.paymentStatus} />
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="whitespace-nowrap text-xs text-coffee/50">{formatShortDateTime(order.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Bestselling items" subtitle="Top sellers from the last 30 days" className="xl:col-span-4" bodyClassName="p-5 sm:p-6">
          {data.bestsellers.length === 0 ? (
            <EmptyState title="No favourites yet" description="Your bestsellers will appear once orders start rolling in." className="border-0 py-8" />
          ) : (
            <ol className="space-y-4">
              {data.bestsellers.map((item, index) => (
                <li key={item.name} className="flex items-center gap-3.5">
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-bold',
                      index === 0 ? 'bg-caramel text-espresso-950' : 'bg-cream text-espresso/70',
                    )}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-espresso">{item.name}</p>
                    <p className="mt-0.5 text-[11.5px] text-coffee/45">
                      {item.quantity} sold · {formatINR(item.revenue)}
                    </p>
                  </div>
                  <div className="h-2 w-16 shrink-0 overflow-hidden rounded-full bg-espresso/[0.06]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-caramel-300 to-caramel-600"
                      style={{ width: `${Math.max(12, (item.quantity / (data.bestsellers[0]?.quantity || 1)) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </PageTransition>
  );
}
