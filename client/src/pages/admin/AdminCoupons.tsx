import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  TicketPercent,
  Trash2,
} from 'lucide-react';
import { AdminTableSkeleton, PageHeader, Panel } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorPanel, PageTransition } from '../../components/ui/Feedback';
import { Input, Toggle } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatDate, formatINR, toIsoOrNull, toLocalInputValue } from '../../lib/format';
import type { Coupon } from '../../types';

interface CouponFormState {
  code: string;
  description: string;
  type: 'PERCENT' | 'FIXED';
  value: string;
  minOrderAmount: string;
  maxDiscount: string;
  usageLimit: string;
  startsAt: string;
  expiresAt: string;
  isActive: boolean;
}

type CouponErrors = Partial<Record<keyof CouponFormState | 'form', string>>;

const emptyCouponForm: CouponFormState = {
  code: '',
  description: '',
  type: 'PERCENT',
  value: '',
  minOrderAmount: '',
  maxDiscount: '',
  usageLimit: '',
  startsAt: '',
  expiresAt: '',
  isActive: true,
};

function formFromCoupon(coupon: Coupon): CouponFormState {
  return {
    code: coupon.code,
    description: coupon.description ?? '',
    type: coupon.type,
    value: String(coupon.value),
    minOrderAmount: coupon.minOrderAmount ? String(coupon.minOrderAmount) : '',
    maxDiscount: coupon.maxDiscount === null ? '' : String(coupon.maxDiscount),
    usageLimit: coupon.usageLimit === null ? '' : String(coupon.usageLimit),
    startsAt: toLocalInputValue(coupon.startsAt),
    expiresAt: toLocalInputValue(coupon.expiresAt),
    isActive: coupon.isActive,
  };
}

function discountLabel(coupon: Coupon): string {
  return coupon.type === 'PERCENT' ? `${coupon.value}% off` : `${formatINR(coupon.value)} off`;
}

function couponState(coupon: Coupon): { label: string; className: string } {
  const now = Date.now();
  if (!coupon.isActive) return { label: 'Inactive', className: 'bg-espresso/[0.06] text-coffee/55' };
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    return { label: 'Limit reached', className: 'bg-amber-50 text-amber-800' };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < now) {
    return { label: 'Expired', className: 'bg-red-50 text-red-700' };
  }
  if (coupon.startsAt && new Date(coupon.startsAt).getTime() > now) {
    return { label: 'Scheduled', className: 'bg-sky-50 text-sky-800' };
  }
  return { label: 'Live', className: 'bg-emerald-50 text-emerald-800' };
}

function CouponFormModal({
  open,
  coupon,
  onClose,
  onSaved,
}: {
  open: boolean;
  coupon: Coupon | null;
  onClose: () => void;
  onSaved: (coupon: Coupon, created: boolean) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<CouponFormState>(emptyCouponForm);
  const [errors, setErrors] = useState<CouponErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(coupon ? formFromCoupon(coupon) : emptyCouponForm);
    setErrors({});
    setSaving(false);
  }, [open, coupon]);

  const patch = (update: Partial<CouponFormState>) => {
    setForm((previous) => ({ ...previous, ...update }));
    setErrors((previous) => {
      const next = { ...previous };
      Object.keys(update).forEach((key) => delete next[key as keyof CouponFormState]);
      delete next.form;
      return next;
    });
  };

  const validate = (): CouponErrors => {
    const next: CouponErrors = {};
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) next.code = 'Use 3–24 letters, numbers, hyphens or underscores.';
    const value = Number(form.value);
    if (form.value.trim() === '' || !Number.isFinite(value) || value <= 0) next.value = 'Enter a discount value greater than zero.';
    else if (form.type === 'PERCENT' && value > 100) next.value = 'Percentage cannot be more than 100%.';
    else if (value > 100000) next.value = 'That value is too high.';
    if (form.minOrderAmount.trim() !== '') {
      const min = Number(form.minOrderAmount);
      if (!Number.isFinite(min) || min < 0) next.minOrderAmount = 'Enter 0 or more.';
    }
    if (form.type === 'PERCENT' && form.maxDiscount.trim() !== '') {
      const max = Number(form.maxDiscount);
      if (!Number.isFinite(max) || max <= 0) next.maxDiscount = 'Enter an amount greater than zero.';
    }
    if (form.usageLimit.trim() !== '') {
      const limit = Number(form.usageLimit);
      if (!Number.isInteger(limit) || limit < 1) next.usageLimit = 'Enter a whole number of 1 or more.';
    }
    const starts = toIsoOrNull(form.startsAt);
    const expires = toIsoOrNull(form.expiresAt);
    if (form.startsAt && !starts) next.startsAt = 'Enter a valid start date and time.';
    if (form.expiresAt && !expires) next.expiresAt = 'Enter a valid expiry date and time.';
    if (starts && expires && new Date(starts) >= new Date(expires)) {
      next.expiresAt = 'Expiry must be after the start date.';
    }
    if (form.description.trim().length > 160) next.description = 'Keep the description under 160 characters.';
    return next;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setSaving(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      description: form.description.trim() || null,
      type: form.type,
      value: Number(form.value),
      minOrderAmount: form.minOrderAmount.trim() === '' ? 0 : Number(form.minOrderAmount),
      maxDiscount: form.type === 'PERCENT' && form.maxDiscount.trim() !== '' ? Number(form.maxDiscount) : null,
      usageLimit: form.usageLimit.trim() === '' ? null : Number(form.usageLimit),
      startsAt: toIsoOrNull(form.startsAt),
      expiresAt: toIsoOrNull(form.expiresAt),
      isActive: form.isActive,
    };
    try {
      const data = coupon
        ? await api<{ coupon: Coupon }>(`/admin/coupons/${coupon.id}`, { method: 'PUT', body: payload })
        : await api<{ coupon: Coupon }>('/admin/coupons', { method: 'POST', body: payload });
      onSaved(data.coupon, !coupon);
      toast.success(coupon ? 'Coupon updated' : 'Coupon created', `${data.coupon.code} is ${data.coupon.isActive ? 'ready to use' : 'currently inactive'}.`);
      onClose();
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ form: message });
      toast.error('Could not save coupon', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => (saving ? undefined : onClose())} className="sm:max-w-2xl" ariaLabel={coupon ? 'Edit coupon' : 'Create coupon'}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
          <p className="eyebrow">{coupon ? 'Edit offer' : 'New offer'}</p>
          <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">
            {coupon ? coupon.code : 'Create a coupon'}
          </h2>
          <p className="mt-1 text-xs text-coffee/50">Guests apply this code in their cart. Discounts are always recalculated on the server.</p>
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {errors.form ? (
            <div className="mb-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {errors.form}
            </div>
          ) : null}

          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr]">
              <Input
                label="Coupon code"
                value={form.code}
                onChange={(event) => patch({ code: event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24) })}
                placeholder="e.g. BREW20"
                error={errors.code}
                hint="Letters, numbers, - and _ only. Guests are not case-sensitive."
                autoComplete="off"
              />
              <Input
                label="Short description"
                optional
                value={form.description}
                onChange={(event) => patch({ description: event.target.value })}
                placeholder="e.g. 20% off your first morning order"
                error={errors.description}
                maxLength={160}
              />
            </div>

            <div>
              <p className="field-label">Discount type</p>
              <div className="grid max-w-sm grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => patch({ type: 'PERCENT' })}
                  className={cn(
                    'h-11 rounded-xl border text-sm font-semibold transition',
                    form.type === 'PERCENT' ? 'border-espresso bg-espresso text-cream' : 'border-espresso/10 bg-white text-coffee/55 hover:border-caramel',
                  )}
                >
                  Percentage (%)
                </button>
                <button
                  type="button"
                  onClick={() => patch({ type: 'FIXED', maxDiscount: '' })}
                  className={cn(
                    'h-11 rounded-xl border text-sm font-semibold transition',
                    form.type === 'FIXED' ? 'border-espresso bg-espresso text-cream' : 'border-espresso/10 bg-white text-coffee/55 hover:border-caramel',
                  )}
                >
                  Flat amount (₹)
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label={form.type === 'PERCENT' ? 'Discount (%)' : 'Discount (₹)'}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={form.value}
                onChange={(event) => patch({ value: event.target.value })}
                placeholder={form.type === 'PERCENT' ? '20' : '100'}
                error={errors.value}
              />
              <Input
                label="Min. order value (₹)"
                optional
                type="number"
                min={0}
                step="1"
                inputMode="numeric"
                value={form.minOrderAmount}
                onChange={(event) => patch({ minOrderAmount: event.target.value })}
                placeholder="0"
                error={errors.minOrderAmount}
              />
              <Input
                label="Max discount (₹)"
                optional
                type="number"
                min={0}
                step="1"
                inputMode="numeric"
                value={form.maxDiscount}
                onChange={(event) => patch({ maxDiscount: event.target.value })}
                placeholder={form.type === 'PERCENT' ? 'e.g. 150' : 'Not used for flat'}
                disabled={form.type !== 'PERCENT'}
                error={form.type === 'PERCENT' ? errors.maxDiscount : undefined}
                hint={form.type === 'PERCENT' ? 'Caps a % discount.' : 'Only applies to % coupons.'}
              />
              <Input
                label="Usage limit"
                optional
                type="number"
                min={1}
                step="1"
                inputMode="numeric"
                value={form.usageLimit}
                onChange={(event) => patch({ usageLimit: event.target.value })}
                placeholder="Unlimited"
                error={errors.usageLimit}
                hint="Total redemptions allowed."
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Starts at"
                optional
                type="datetime-local"
                value={form.startsAt}
                onChange={(event) => patch({ startsAt: event.target.value })}
                error={errors.startsAt}
                hint="Leave empty to start immediately."
              />
              <Input
                label="Expires at"
                optional
                type="datetime-local"
                value={form.expiresAt}
                onChange={(event) => patch({ expiresAt: event.target.value })}
                error={errors.expiresAt}
                hint="Leave empty for no expiry."
              />
            </div>

            <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
              <Toggle
                checked={form.isActive}
                onChange={(value) => patch({ isActive: value })}
                label="Coupon is active"
                description="Inactive coupons are rejected at checkout, even if guests know the code."
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} leftIcon={coupon ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}>
            {saving ? 'Saving…' : coupon ? 'Save changes' : 'Create coupon'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminCoupons() {
  const toast = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const loadCoupons = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ coupons: Coupon[] }>('/admin/coupons');
      setCoupons(data.coupons);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadCoupons();
  }, [loadCoupons]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (coupon: Coupon) => {
    setEditing(coupon);
    setFormOpen(true);
  };

  const handleSaved = (saved: Coupon, created: boolean) => {
    setCoupons((previous) => (created ? [saved, ...previous] : previous.map((coupon) => (coupon.id === saved.id ? saved : coupon))));
  };

  const toggleActive = async (coupon: Coupon) => {
    if (togglingId !== null) return;
    setTogglingId(coupon.id);
    try {
      const data = await api<{ coupon: Coupon }>(`/admin/coupons/${coupon.id}`, {
        method: 'PUT',
        body: {
          code: coupon.code,
          description: coupon.description,
          type: coupon.type,
          value: coupon.value,
          minOrderAmount: coupon.minOrderAmount,
          maxDiscount: coupon.maxDiscount,
          usageLimit: coupon.usageLimit,
          startsAt: coupon.startsAt,
          expiresAt: coupon.expiresAt,
          isActive: !coupon.isActive,
        },
      });
      setCoupons((previous) => previous.map((existing) => (existing.id === data.coupon.id ? data.coupon : existing)));
      toast.success(data.coupon.isActive ? 'Coupon activated' : 'Coupon paused', `${data.coupon.code} is ${data.coupon.isActive ? 'available at checkout.' : 'no longer accepted at checkout.'}`);
    } catch (err) {
      toast.error('Could not update coupon', getErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api<{ ok: boolean }>(`/admin/coupons/${deleteTarget.id}`, { method: 'DELETE' });
      setCoupons((previous) => previous.filter((coupon) => coupon.id !== deleteTarget.id));
      toast.success('Coupon deleted', `${deleteTarget.code} was removed. Past orders keep their discount.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Could not delete coupon', getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const liveCount = coupons.filter((coupon) => couponState(coupon).label === 'Live').length;
  const totalRedemptions = coupons.reduce((sum, coupon) => sum + coupon.usedCount, 0);

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Offers & discounts"
        title="Coupons"
        description="Create promo codes, cap discounts and control when each offer runs. Guests apply them from the cart."
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadCoupons(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
            <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
              Create coupon
            </Button>
          </>
        }
      />

      {!loading && !error ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-espresso/[0.07] bg-white px-4 py-3 text-xs text-coffee/55 shadow-card">
          <span>
            <strong className="font-semibold text-espresso">{coupons.length}</strong> coupons
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {liveCount} live now
          </span>
          <span>
            <strong className="font-semibold text-espresso">{totalRedemptions}</strong> total redemptions
          </span>
          <span className="ml-auto hidden text-[11px] text-coffee/40 sm:inline">Turn coupons on or off globally in Cafe Settings.</span>
        </div>
      ) : null}

      {loading ? (
        <div className="card-surface">
          <AdminTableSkeleton rows={5} cols={5} />
        </div>
      ) : error ? (
        <ErrorPanel title="Coupons could not load" message={error} onRetry={() => void loadCoupons()} />
      ) : coupons.length === 0 ? (
        <EmptyState
          icon={TicketPercent}
          title="No coupons yet"
          description="Create your first promo code to treat guests to a discount on their order."
          action={
            <Button size="sm" onClick={openCreate} leftIcon={<Plus className="h-3.5 w-3.5" />}>
              Create coupon
            </Button>
          }
          className="card-surface"
        />
      ) : (
        <Panel bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[940px]">
              <thead>
                <tr>
                  <th>Coupon</th>
                  <th>Discount</th>
                  <th>Conditions</th>
                  <th>Usage</th>
                  <th>Validity</th>
                  <th className="text-center">Active</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => {
                  const state = couponState(coupon);
                  const usagePercent = coupon.usageLimit ? Math.min(100, Math.round((coupon.usedCount / coupon.usageLimit) * 100)) : null;
                  return (
                    <tr key={coupon.id} className={cn(state.label !== 'Live' && 'bg-cream/20')}>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-lg border border-dashed border-caramel/50 bg-caramel-50 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-caramel-900">
                            {coupon.code}
                          </span>
                          <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', state.className)}>{state.label}</span>
                        </div>
                        {coupon.description ? <p className="mt-1.5 max-w-[240px] text-[11.5px] leading-relaxed text-coffee/50">{coupon.description}</p> : null}
                      </td>
                      <td className="whitespace-nowrap">
                        <p className="text-sm font-bold text-espresso">{discountLabel(coupon)}</p>
                        {coupon.type === 'PERCENT' && coupon.maxDiscount ? (
                          <p className="mt-0.5 text-[11px] text-coffee/45">up to {formatINR(coupon.maxDiscount)}</p>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap text-xs text-coffee/55">
                        {coupon.minOrderAmount > 0 ? `Min. order ${formatINR(coupon.minOrderAmount)}` : 'No minimum order'}
                        {coupon.type === 'FIXED' ? <span className="block text-[11px] text-coffee/35">Flat discount</span> : null}
                      </td>
                      <td className="whitespace-nowrap">
                        <p className="text-xs font-semibold text-espresso">
                          {coupon.usedCount}
                          {coupon.usageLimit !== null ? ` / ${coupon.usageLimit}` : ''}
                          <span className="ml-1 font-normal text-coffee/40">{coupon.usageLimit === null ? 'used · unlimited' : 'used'}</span>
                        </p>
                        {usagePercent !== null ? (
                          <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-espresso/[0.07]">
                            <div
                              className={cn('h-full rounded-full', usagePercent >= 100 ? 'bg-amber-500' : 'bg-caramel')}
                              style={{ width: `${usagePercent}%` }}
                            />
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap text-[11.5px] leading-relaxed text-coffee/55">
                        {coupon.startsAt ? (
                          <span className="block">From {formatDate(coupon.startsAt)}</span>
                        ) : (
                          <span className="block">Starts immediately</span>
                        )}
                        {coupon.expiresAt ? <span className="block">Until {formatDate(coupon.expiresAt)}</span> : <span className="block text-coffee/40">No expiry</span>}
                      </td>
                      <td className="text-center">
                        <div className="flex justify-center">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={coupon.isActive}
                            aria-label={`${coupon.isActive ? 'Deactivate' : 'Activate'} coupon ${coupon.code}`}
                            onClick={() => void toggleActive(coupon)}
                            disabled={togglingId !== null}
                            className={cn(
                              'relative h-6 w-11 rounded-full transition-colors duration-200 disabled:cursor-wait disabled:opacity-60',
                              coupon.isActive ? 'bg-caramel' : 'bg-espresso/15',
                            )}
                          >
                            <span
                              className={cn(
                                'absolute top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-sm transition-all duration-200',
                                coupon.isActive ? 'left-[24px]' : 'left-1',
                              )}
                            >
                              {togglingId === coupon.id ? <Loader2 className="h-2.5 w-2.5 animate-spin text-espresso/60" /> : null}
                            </span>
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(coupon)}
                            aria-label={`Edit coupon ${coupon.code}`}
                            title="Edit coupon"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-espresso transition hover:border-caramel hover:bg-caramel-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(coupon)}
                            aria-label={`Delete coupon ${coupon.code}`}
                            title="Delete coupon"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-coffee/50 transition hover:border-red-200 hover:bg-red-50 hover:text-tomato"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <CouponFormModal
        open={formOpen}
        coupon={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this coupon?"
        description={
          deleteTarget
            ? `${deleteTarget.code} will be removed and can no longer be applied at checkout. Orders that already used it keep their recorded discount.`
            : ''
        }
        confirmLabel="Delete coupon"
        cancelLabel="Keep coupon"
        danger
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </PageTransition>
  );
}
