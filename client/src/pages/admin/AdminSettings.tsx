import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cloud,
  Coffee,
  CreditCard,
  Info,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { PageHeader, Panel } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { ErrorPanel, ImageWithFallback, PageTransition, Skeleton } from '../../components/ui/Feedback';
import { Input, Textarea, Toggle } from '../../components/ui/FormControls';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn } from '../../lib/format';
import type { AdminSettings, IntegrationInfo, PaymentMode } from '../../types';

interface SettingsFormState {
  cafeName: string;
  tagline: string;
  logoUrl: string;
  address: string;
  phone: string;
  email: string;
  gstNumber: string;
  gstPercent: string;
  packagingCharge: string;
  packagingEnabled: boolean;
  openingTime: string;
  closingTime: string;
  timezone: string;
  prepTimeMinutes: string;
  dineInEnabled: boolean;
  parcelEnabled: boolean;
  payAtCounterEnabled: boolean;
  onlinePaymentEnabled: boolean;
  acceptOrders: boolean;
  couponsEnabled: boolean;
  razorpayKeyId: string;
  publicBaseUrl: string;
}

type SettingsErrors = Partial<Record<keyof SettingsFormState | 'form', string>>;

const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC'];

const PAYMENT_MODE_META: Record<PaymentMode, { label: string; badge: string; description: string }> = {
  razorpay: {
    label: 'Razorpay live',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    description: 'Online payments are processed by Razorpay. Signatures and webhooks are verified on the server before an order is sent to the kitchen.',
  },
  demo: {
    label: 'Sandbox demo mode',
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
    description: 'No Razorpay keys are set, so checkout uses the built-in sandbox simulator. Add your Razorpay key ID and secret to accept real payments.',
  },
  unavailable: {
    label: 'Online payments unavailable',
    badge: 'border-red-200 bg-red-50 text-red-700',
    description: 'Online payment is switched off because no gateway is configured. Guests can still use pay at counter when it is enabled.',
  },
};

function formFromSettings(settings: AdminSettings): SettingsFormState {
  return {
    cafeName: settings.cafeName,
    tagline: settings.tagline ?? '',
    logoUrl: settings.logoUrl ?? '',
    address: settings.address,
    phone: settings.phone,
    email: settings.email ?? '',
    gstNumber: settings.gstNumber ?? '',
    gstPercent: String(settings.gstPercent),
    packagingCharge: String(settings.packagingCharge),
    packagingEnabled: settings.packagingEnabled,
    openingTime: settings.openingTime,
    closingTime: settings.closingTime,
    timezone: settings.timezone,
    prepTimeMinutes: String(settings.prepTimeMinutes),
    dineInEnabled: settings.dineInEnabled,
    parcelEnabled: settings.parcelEnabled,
    payAtCounterEnabled: settings.payAtCounterEnabled,
    onlinePaymentEnabled: settings.onlinePaymentEnabled,
    acceptOrders: settings.acceptOrders,
    couponsEnabled: settings.couponsEnabled,
    razorpayKeyId: settings.razorpayKeyId ?? '',
    publicBaseUrl: settings.publicBaseUrl ?? '',
  };
}

function payloadFromForm(form: SettingsFormState) {
  return {
    cafeName: form.cafeName.trim(),
    tagline: form.tagline.trim() || null,
    logoUrl: form.logoUrl.trim() || null,
    address: form.address.trim(),
    phone: form.phone.trim(),
    email: form.email.trim() || null,
    gstNumber: form.gstNumber.trim() || null,
    gstPercent: Number(form.gstPercent),
    packagingCharge: Number(form.packagingCharge),
    packagingEnabled: form.packagingEnabled,
    openingTime: form.openingTime,
    closingTime: form.closingTime,
    timezone: form.timezone.trim(),
    prepTimeMinutes: Number(form.prepTimeMinutes),
    dineInEnabled: form.dineInEnabled,
    parcelEnabled: form.parcelEnabled,
    payAtCounterEnabled: form.payAtCounterEnabled,
    onlinePaymentEnabled: form.onlinePaymentEnabled,
    acceptOrders: form.acceptOrders,
    couponsEnabled: form.couponsEnabled,
    razorpayKeyId: form.razorpayKeyId.trim() || null,
    publicBaseUrl: form.publicBaseUrl.trim().replace(/\/+$/, '') || null,
  };
}

function validateForm(form: SettingsFormState): SettingsErrors {
  const next: SettingsErrors = {};
  const name = form.cafeName.trim();
  if (name.length < 2) next.cafeName = 'Cafe name must be at least 2 characters.';
  else if (name.length > 80) next.cafeName = 'Keep the name under 80 characters.';
  if (form.tagline.trim().length > 120) next.tagline = 'Keep the tagline under 120 characters.';
  const logo = form.logoUrl.trim();
  if (logo && !/^https?:\/\/.+/i.test(logo) && !/^\/uploads\/[A-Za-z0-9._-]+$/.test(logo)) {
    next.logoUrl = 'Use a full https:// image URL or upload a logo.';
  }
  if (form.address.trim().length < 5) next.address = 'Enter the cafe address (at least 5 characters).';
  else if (form.address.trim().length > 300) next.address = 'Keep the address under 300 characters.';
  const phone = form.phone.trim();
  if (phone.length < 6) next.phone = 'Enter a contact phone number.';
  else if (phone.length > 30) next.phone = 'Keep the phone number under 30 characters.';
  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = 'Enter a valid email address.';
  if (form.gstNumber.trim().length > 30) next.gstNumber = 'Keep the GSTIN under 30 characters.';

  const gst = Number(form.gstPercent);
  if (form.gstPercent.trim() === '' || !Number.isFinite(gst) || gst < 0 || gst > 28) next.gstPercent = 'GST must be between 0 and 28%.';
  const packaging = Number(form.packagingCharge);
  if (form.packagingCharge.trim() === '' || !Number.isFinite(packaging) || packaging < 0 || packaging > 500) next.packagingCharge = 'Packaging charge must be between ₹0 and ₹500.';
  const prep = Number(form.prepTimeMinutes);
  if (form.prepTimeMinutes.trim() === '' || !Number.isInteger(prep) || prep < 1 || prep > 120) next.prepTimeMinutes = 'Prep time must be a whole number between 1 and 120 minutes.';

  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(form.openingTime)) next.openingTime = 'Choose an opening time.';
  if (!timePattern.test(form.closingTime)) next.closingTime = 'Choose a closing time.';
  if (!form.timezone.trim()) next.timezone = 'Enter a timezone, for example Asia/Kolkata.';
  else {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: form.timezone.trim() }).format();
    } catch {
      next.timezone = 'Enter a valid IANA timezone, for example Asia/Kolkata.';
    }
  }

  const keyId = form.razorpayKeyId.trim();
  if (keyId && !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) next.razorpayKeyId = 'Razorpay Key ID starts with rzp_test_ or rzp_live_.';
  const baseUrl = form.publicBaseUrl.trim();
  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('bad protocol');
    } catch {
      next.publicBaseUrl = 'Enter a full URL, for example https://brewhaven.cafe';
    }
  }
  return next;
}

function SettingsSkeleton() {
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <div className="space-y-5">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="card-surface space-y-4 p-6">
            <Skeleton className="h-6 w-44" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((__, field) => (
                <Skeleton key={field} className="h-11 w-full rounded-xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-5">
        <Skeleton className="h-48 rounded-3xl" />
        <Skeleton className="h-80 rounded-3xl" />
      </div>
    </div>
  );
}

export default function AdminSettingsPage() {
  const toast = useToast();
  const { refresh: refreshPublicSettings } = usePublicSettings();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [saved, setSaved] = useState<AdminSettings | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationInfo | null>(null);
  const [form, setForm] = useState<SettingsFormState | null>(null);
  const [baseline, setBaseline] = useState('');
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyResponse = useCallback((settings: AdminSettings, info: IntegrationInfo) => {
    setSaved(settings);
    setIntegrations(info);
    const nextForm = formFromSettings(settings);
    setForm(nextForm);
    setBaseline(JSON.stringify(payloadFromForm(nextForm)));
  }, []);

  const loadSettings = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ settings: AdminSettings; integrations: IntegrationInfo }>('/admin/settings');
      applyResponse(data.settings, data.integrations);
      setErrors({});
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
      else toast.error('Could not refresh settings', getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [applyResponse, toast]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const dirty = useMemo(() => {
    if (!form) return false;
    return JSON.stringify(payloadFromForm(form)) !== baseline;
  }, [form, baseline]);

  const patch = (update: Partial<SettingsFormState>) => {
    setForm((previous) => (previous ? { ...previous, ...update } : previous));
    setErrors((previous) => {
      const next = { ...previous };
      Object.keys(update).forEach((key) => delete next[key as keyof SettingsFormState]);
      delete next.form;
      return next;
    });
  };

  const resetForm = () => {
    if (!saved) return;
    setForm(formFromSettings(saved));
    setErrors({});
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !form) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setErrors((previous) => ({ ...previous, logoUrl: 'Upload a JPG, PNG, WEBP or GIF image.' }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((previous) => ({ ...previous, logoUrl: 'Logo must be 5 MB or smaller.' }));
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append('image', file);
      const data = await api<{ url: string; storage: string }>('/admin/upload', { method: 'POST', body });
      patch({ logoUrl: data.url });
      toast.success('Logo uploaded', data.storage === 'cloudinary' ? 'Stored securely on Cloudinary. Save settings to publish it.' : 'Stored on this server. Save settings to publish it.');
    } catch (err) {
      const message = getErrorMessage(err);
      setErrors((previous) => ({ ...previous, logoUrl: message }));
      toast.error('Upload failed', message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    const nextErrors = validateForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setErrors({ ...nextErrors, form: 'Please fix the highlighted fields before saving.' });
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setSaving(true);
    try {
      const data = await api<{ settings: AdminSettings; integrations: IntegrationInfo }>('/admin/settings', {
        method: 'PUT',
        body: payloadFromForm(form),
      });
      applyResponse(data.settings, data.integrations);
      await refreshPublicSettings();
      toast.success('Settings saved', 'Your changes are live across the customer site and dashboards.');
    } catch (err) {
      const message = getErrorMessage(err);
      setErrors({ form: message });
      toast.error('Could not save settings', message);
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <PageTransition>
        <PageHeader eyebrow="Cafe configuration" title="Cafe settings" description="Brand, taxes, hours, ordering options and payment gateway details." />
        <SettingsSkeleton />
      </PageTransition>
    );
  }

  if (error && !form) {
    return (
      <PageTransition>
        <PageHeader eyebrow="Cafe configuration" title="Cafe settings" description="Brand, taxes, hours, ordering options and payment gateway details." />
        <ErrorPanel title="Settings could not load" message={error} onRetry={() => void loadSettings()} />
      </PageTransition>
    );
  }

  if (!form || !saved || !integrations) return null;

  const modeMeta = PAYMENT_MODE_META[integrations.paymentMode];
  const webhookUrl = `${integrations.qrBaseUrl.replace(/\/+$/, '')}/api/webhooks/razorpay`;
  const banner = errors.form;

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Cafe configuration"
        title="Cafe settings"
        description="Shape how Brew Haven looks and runs — from the name on the cup to the taxes and payment methods at checkout."
        actions={
          <>
            {dirty ? <span className="hidden items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 sm:inline-flex">Unsaved changes</span> : null}
            <Button variant="secondary" onClick={() => void loadSettings(true)} loading={refreshing} disabled={saving || dirty} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
            <Button variant="secondary" onClick={resetForm} disabled={!dirty || saving} leftIcon={<RotateCcw className="h-4 w-4" />}>
              Reset
            </Button>
            <Button onClick={() => formRef.current?.requestSubmit()} loading={saving} disabled={!dirty || uploading} leftIcon={<Save className="h-4 w-4" />}>
              Save changes
            </Button>
          </>
        }
      />

      <div ref={topRef} />
      {banner ? (
        <div className="mb-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {banner}
        </div>
      ) : null}

      <form ref={formRef} onSubmit={handleSubmit} noValidate>
        <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-5">
            <Panel
              title="Brand &amp; contact"
              subtitle="Shown to guests on the welcome screen, menu, receipts and QR sheets."
              bodyClassName="space-y-4 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-espresso/10 bg-cream">
                  {form.logoUrl.trim() ? (
                    <ImageWithFallback src={form.logoUrl.trim()} alt="Cafe logo preview" className="h-full w-full object-cover" />
                  ) : (
                    <Coffee className="h-8 w-8 text-caramel-600" strokeWidth={1.5} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="field-label">Cafe logo</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => void handleLogoUpload(event)} />
                    <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} loading={uploading} disabled={saving} leftIcon={<Upload className="h-3.5 w-3.5" />}>
                      {uploading ? 'Uploading…' : 'Upload logo'}
                    </Button>
                    {form.logoUrl.trim() ? (
                      <Button variant="ghost" size="sm" onClick={() => patch({ logoUrl: '' })} disabled={saving}>
                        Remove
                      </Button>
                    ) : null}
                    <span className="text-[11px] text-coffee/40">Square PNG or JPG works best · up to 5 MB</span>
                  </div>
                  <div className="mt-2.5">
                    <Input
                      aria-label="Logo image URL"
                      value={form.logoUrl}
                      onChange={(event) => patch({ logoUrl: event.target.value })}
                      placeholder="https://… or upload a logo"
                      error={errors.logoUrl}
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Cafe name"
                  value={form.cafeName}
                  onChange={(event) => patch({ cafeName: event.target.value })}
                  error={errors.cafeName}
                  maxLength={80}
                />
                <Input
                  label="Tagline"
                  optional
                  value={form.tagline}
                  onChange={(event) => patch({ tagline: event.target.value })}
                  placeholder="Specialty coffee & comfort food"
                  error={errors.tagline}
                  maxLength={120}
                />
              </div>

              <Textarea
                label="Address"
                rows={2}
                value={form.address}
                onChange={(event) => patch({ address: event.target.value })}
                error={errors.address}
                maxLength={300}
              />

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="Phone"
                  value={form.phone}
                  onChange={(event) => patch({ phone: event.target.value })}
                  error={errors.phone}
                  maxLength={30}
                  placeholder="+91 98765 43210"
                />
                <Input
                  label="Email"
                  optional
                  type="email"
                  value={form.email}
                  onChange={(event) => patch({ email: event.target.value })}
                  error={errors.email}
                  placeholder="hello@brewhaven.cafe"
                />
                <Input
                  label="GSTIN"
                  optional
                  value={form.gstNumber}
                  onChange={(event) => patch({ gstNumber: event.target.value.toUpperCase() })}
                  error={errors.gstNumber}
                  placeholder="29ABCDE1234F1Z5"
                  maxLength={30}
                />
              </div>
            </Panel>

            <Panel
              title="Taxes, charges &amp; prep"
              subtitle="Applied to every new order by the server at checkout."
              bodyClassName="space-y-4 p-5 sm:p-6"
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="GST percentage"
                  type="number"
                  min={0}
                  max={28}
                  step="0.01"
                  inputMode="decimal"
                  value={form.gstPercent}
                  onChange={(event) => patch({ gstPercent: event.target.value })}
                  error={errors.gstPercent}
                  hint="Between 0% and 28%."
                  rightSlot={<span className="pr-2 text-xs font-semibold text-coffee/40">%</span>}
                />
                <Input
                  label="Parcel packaging charge"
                  type="number"
                  min={0}
                  max={500}
                  step="1"
                  inputMode="decimal"
                  value={form.packagingCharge}
                  onChange={(event) => patch({ packagingCharge: event.target.value })}
                  error={errors.packagingCharge}
                  hint="Added to parcel orders only."
                  leftIcon={<span className="text-xs font-semibold">₹</span>}
                />
                <Input
                  label="Default prep time"
                  type="number"
                  min={1}
                  max={120}
                  step="1"
                  inputMode="numeric"
                  value={form.prepTimeMinutes}
                  onChange={(event) => patch({ prepTimeMinutes: event.target.value })}
                  error={errors.prepTimeMinutes}
                  hint="Estimated minutes shown to guests."
                  rightSlot={<span className="pr-2 text-xs font-semibold text-coffee/40">min</span>}
                />
              </div>
              <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                <Toggle
                  checked={form.packagingEnabled}
                  onChange={(value) => patch({ packagingEnabled: value })}
                  label="Charge packaging for parcel orders"
                  description="When off, parcel orders pay no packaging charge even if an amount is set above."
                />
              </div>
            </Panel>

            <Panel
              title="Hours &amp; ordering"
              subtitle="When the cafe is open and which ways guests can order."
              bodyClassName="space-y-4 p-5 sm:p-6"
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="Opening time"
                  type="time"
                  value={form.openingTime}
                  onChange={(event) => patch({ openingTime: event.target.value })}
                  error={errors.openingTime}
                  hint="24-hour format, cafe local time."
                />
                <Input
                  label="Closing time"
                  type="time"
                  value={form.closingTime}
                  onChange={(event) => patch({ closingTime: event.target.value })}
                  error={errors.closingTime}
                  hint="Overnight closing (after midnight) is supported."
                />
                <div>
                  <Input
                    label="Timezone"
                    list="settings-timezones"
                    value={form.timezone}
                    onChange={(event) => patch({ timezone: event.target.value })}
                    error={errors.timezone}
                    hint="IANA name, e.g. Asia/Kolkata."
                  />
                  <datalist id="settings-timezones">
                    {TIMEZONES.map((zone) => (
                      <option key={zone} value={zone} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                  <Toggle checked={form.acceptOrders} onChange={(value) => patch({ acceptOrders: value })} label="Accept new orders" description="Turn off to pause ordering. Guests see a friendly closed message." />
                </div>
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                  <Toggle checked={form.dineInEnabled} onChange={(value) => patch({ dineInEnabled: value })} label="Dine-In orders" description="Guests order from their table using the table QR or picker." />
                </div>
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                  <Toggle checked={form.parcelEnabled} onChange={(value) => patch({ parcelEnabled: value })} label="Parcel / Takeaway" description="Guests pay first and collect at the counter." />
                </div>
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                  <Toggle checked={form.couponsEnabled} onChange={(value) => patch({ couponsEnabled: value })} label="Coupon codes" description="Allow active coupons to be applied in the cart." />
                </div>
              </div>
              {!form.dineInEnabled && !form.parcelEnabled ? (
                <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Both Dine-In and Parcel are turned off, so guests will not be able to place an order. Enable at least one.
                </p>
              ) : null}
            </Panel>

            <Panel
              title="Payments"
              subtitle="Online gateway credentials and pay-at-counter behaviour."
              bodyClassName="space-y-4 p-5 sm:p-6"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                  <Toggle
                    checked={form.onlinePaymentEnabled}
                    onChange={(value) => patch({ onlinePaymentEnabled: value })}
                    label="Online payment (UPI, cards, net banking)"
                    description="Guests pay through the configured gateway before the order reaches the kitchen."
                  />
                  {integrations.paymentMode === 'unavailable' && form.onlinePaymentEnabled ? (
                    <p className="mt-2.5 text-[11px] font-medium text-amber-800">No gateway is configured yet, so guests will only see pay at counter until Razorpay keys are added.</p>
                  ) : null}
                </div>
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                  <Toggle
                    checked={form.payAtCounterEnabled}
                    onChange={(value) => patch({ payAtCounterEnabled: value })}
                    label="Pay at Counter"
                    description="Dine-in guests can place the order now and pay staff at the table or counter."
                  />
                </div>
              </div>

              <div>
                <Input
                  label="Razorpay Key ID"
                  optional
                  value={form.razorpayKeyId}
                  onChange={(event) => patch({ razorpayKeyId: event.target.value.trim() })}
                  error={errors.razorpayKeyId}
                  placeholder="rzp_test_xxxxxxxxxxxx"
                  hint="Starts with rzp_test_ or rzp_live_. Leave empty to fall back to RAZORPAY_KEY_ID from the server environment."
                  autoComplete="off"
                />
                <p className="mt-2 rounded-xl bg-cream/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-coffee/55">
                  <strong className="font-semibold text-espresso">Secrets stay on the server.</strong> Set <code className="rounded bg-white px-1 py-0.5 font-semibold">RAZORPAY_KEY_SECRET</code> and{' '}
                  <code className="rounded bg-white px-1 py-0.5 font-semibold">RAZORPAY_WEBHOOK_SECRET</code> in the server environment. They are never sent to the browser.
                </p>
              </div>
            </Panel>

            <Panel
              title="Public URL &amp; QR codes"
              subtitle="Used to build table QR links and webhook addresses."
              bodyClassName="space-y-4 p-5 sm:p-6"
            >
              <Input
                label="Public base URL"
                optional
                type="url"
                value={form.publicBaseUrl}
                onChange={(event) => patch({ publicBaseUrl: event.target.value })}
                error={errors.publicBaseUrl}
                placeholder="https://brewhaven.cafe"
                hint="The address guests reach when they scan a table QR. If PUBLIC_APP_URL is set in the server environment, that value takes priority."
              />
              <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-coffee/40">Table QR codes currently point to</p>
                <p className="mt-1.5 break-all text-sm font-semibold text-espresso">{integrations.qrBaseUrl}/order?table=N</p>
                {(/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(integrations.qrBaseUrl) || integrations.qrBaseUrl.startsWith('http://')) ? (
                  <p className="mt-2 text-[11.5px] leading-relaxed text-amber-800">
                    This looks like a local or non-HTTPS address. Set a public HTTPS base URL before printing QR codes for real tables.
                  </p>
                ) : null}
              </div>
            </Panel>
          </div>

          <aside className="space-y-5 xl:sticky xl:top-[92px] xl:self-start">
            <Panel title="Publish" bodyClassName="p-5">
              <p className="text-xs leading-relaxed text-coffee/55">
                {dirty
                  ? 'You have unsaved changes. Save to update the customer site and dashboards immediately.'
                  : 'Everything is saved. Changes go live the moment you press save.'}
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <Button type="submit" fullWidth loading={saving} disabled={!dirty || uploading} leftIcon={<Save className="h-4 w-4" />}>
                  {saving ? 'Saving…' : 'Save settings'}
                </Button>
                <Button variant="ghost" fullWidth onClick={resetForm} disabled={!dirty || saving} leftIcon={<RotateCcw className="h-4 w-4" />}>
                  Discard changes
                </Button>
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-coffee/40">
                <Clock className="mt-px h-3.5 w-3.5 shrink-0" /> Last saved {new Date(saved.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}
              </p>
            </Panel>

            <Panel title="Gateway status" bodyClassName="p-5">
              <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold', modeMeta.badge)}>
                <CreditCard className="h-3.5 w-3.5" /> {modeMeta.label}
              </span>
              <p className="mt-3 text-xs leading-relaxed text-coffee/55">{modeMeta.description}</p>
              <dl className="mt-4 space-y-2.5 border-t border-dashed border-espresso/10 pt-4 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-coffee/50">Key ID in use</dt>
                  <dd className="max-w-[170px] truncate text-right font-mono text-[11px] font-semibold text-espresso" title={integrations.razorpayKeyIdInUse ?? undefined}>
                    {integrations.razorpayKeyIdInUse || 'Not set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-coffee/50">Key secret</dt>
                  <dd className={cn('inline-flex items-center gap-1 font-semibold', integrations.razorpaySecretConfigured ? 'text-emerald-700' : 'text-coffee/45')}>
                    {integrations.razorpaySecretConfigured ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                    {integrations.razorpaySecretConfigured ? 'Configured' : 'Not set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-coffee/50">Webhook secret</dt>
                  <dd className={cn('inline-flex items-center gap-1 font-semibold', integrations.webhookConfigured ? 'text-emerald-700' : 'text-coffee/45')}>
                    {integrations.webhookConfigured ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                    {integrations.webhookConfigured ? 'Configured' : 'Not set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-coffee/50">Demo payments</dt>
                  <dd className="font-semibold text-espresso">{integrations.demoPaymentsAvailable ? 'Available' : 'Off'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="flex items-center gap-1 text-coffee/50">
                    <Cloud className="h-3.5 w-3.5" /> Image uploads
                  </dt>
                  <dd className="font-semibold text-espresso">{integrations.cloudinaryConfigured ? 'Cloudinary' : 'Local server'}</dd>
                </div>
              </dl>
            </Panel>

            <Panel title="Webhook endpoint" bodyClassName="p-5">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-caramel-50 text-caramel-700">
                  <QrCode className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-espresso">Razorpay webhook URL</p>
                  <code className="mt-1.5 block break-all rounded-lg bg-cream px-2.5 py-2 text-[11px] font-medium text-espresso">{webhookUrl}</code>
                  <p className="mt-2 text-[11px] leading-relaxed text-coffee/45">
                    Subscribe to <code className="font-semibold">payment.captured</code> and <code className="font-semibold">payment.failed</code>. Every webhook signature is verified before the order is updated.
                  </p>
                </div>
              </div>
              <p className="mt-4 flex items-start gap-1.5 border-t border-dashed border-espresso/10 pt-3.5 text-[11px] leading-relaxed text-coffee/45">
                <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                Payment mode changes are driven by server environment variables. Save settings here, then restart the API if you add new secrets.
              </p>
            </Panel>
          </aside>
        </div>
      </form>
    </PageTransition>
  );
}
