import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AdminTableSkeleton, PageHeader, Panel } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorPanel, ImageWithFallback, PageTransition, VegBadge } from '../../components/ui/Feedback';
import { Input, Select, Textarea, Toggle } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR } from '../../lib/format';
import type { AdminCategory, MenuItem } from '../../types';

interface SizeDraft {
  key: string;
  name: string;
  price: string;
  isDefault: boolean;
}

interface AddOnDraft {
  key: string;
  name: string;
  price: string;
  isActive: boolean;
}

interface MenuFormState {
  categoryId: string;
  name: string;
  description: string;
  imageUrl: string;
  isVeg: boolean;
  isBestseller: boolean;
  isRecommended: boolean;
  isAvailable: boolean;
  isIced: boolean;
  prepTimeMinutes: string;
  sizes: SizeDraft[];
  addOns: AddOnDraft[];
}

type FormErrors = Record<string, string>;

const inputBase =
  'h-11 w-full rounded-xl border border-espresso/10 bg-white px-3.5 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10';

let draftCounter = 0;
const nextKey = () => `draft-${Date.now()}-${draftCounter++}`;

function emptyForm(defaultCategoryId?: number): MenuFormState {
  return {
    categoryId: defaultCategoryId ? String(defaultCategoryId) : '',
    name: '',
    description: '',
    imageUrl: '',
    isVeg: true,
    isBestseller: false,
    isRecommended: false,
    isAvailable: true,
    isIced: false,
    prepTimeMinutes: '8',
    sizes: [{ key: nextKey(), name: 'Regular', price: '', isDefault: true }],
    addOns: [],
  };
}

function formFromItem(item: MenuItem): MenuFormState {
  return {
    categoryId: String(item.categoryId),
    name: item.name,
    description: item.description,
    imageUrl: item.imageUrl,
    isVeg: item.isVeg,
    isBestseller: item.isBestseller,
    isRecommended: item.isRecommended,
    isAvailable: item.isAvailable,
    isIced: item.isIced,
    prepTimeMinutes: String(item.prepTimeMinutes),
    sizes: item.sizes.map((size) => ({
      key: `size-${size.id}`,
      name: size.name,
      price: String(size.price),
      isDefault: size.isDefault,
    })),
    addOns: item.addOns.map((addOn) => ({
      key: `addon-${addOn.id}`,
      name: addOn.name,
      price: String(addOn.price),
      isActive: addOn.isActive,
    })),
  };
}

function itemPayloadFromItem(item: MenuItem, overrides: Partial<MenuItem> = {}) {
  const merged = { ...item, ...overrides };
  return {
    categoryId: merged.categoryId,
    name: merged.name,
    description: merged.description,
    imageUrl: merged.imageUrl,
    isVeg: merged.isVeg,
    isBestseller: merged.isBestseller,
    isRecommended: merged.isRecommended,
    isAvailable: merged.isAvailable,
    isIced: merged.isIced,
    prepTimeMinutes: merged.prepTimeMinutes,
    sortOrder: merged.sortOrder,
    sizes: merged.sizes.map((size) => ({ name: size.name, price: size.price, isDefault: size.isDefault })),
    addOns: merged.addOns.map((addOn) => ({ name: addOn.name, price: addOn.price, isActive: addOn.isActive })),
  };
}

function MiniSwitch({
  checked,
  onChange,
  label,
  busy = false,
  tone = 'green',
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  busy?: boolean;
  tone?: 'green' | 'caramel';
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={onChange}
      disabled={busy}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-wait disabled:opacity-60',
        checked ? (tone === 'green' ? 'bg-fresh' : 'bg-caramel') : 'bg-espresso/15',
      )}
    >
      <span
        className={cn(
          'absolute top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-sm transition-all duration-200',
          checked ? 'left-[24px]' : 'left-1',
        )}
      >
        {busy ? <Loader2 className="h-2.5 w-2.5 animate-spin text-espresso/60" /> : null}
      </span>
    </button>
  );
}

function MenuItemFormModal({
  open,
  item,
  categories,
  defaultCategoryId,
  onClose,
  onSaved,
}: {
  open: boolean;
  item: MenuItem | null;
  categories: AdminCategory[];
  defaultCategoryId?: number;
  onClose: () => void;
  onSaved: (item: MenuItem, created: boolean) => void;
}) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<MenuFormState>(() => emptyForm(defaultCategoryId));
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(item ? formFromItem(item) : emptyForm(defaultCategoryId));
    setErrors({});
    setFormError(null);
    setSaving(false);
    setUploading(false);
  }, [open, item, defaultCategoryId]);

  const patch = (update: Partial<MenuFormState>) => {
    setForm((previous) => ({ ...previous, ...update }));
    setFormError(null);
  };

  const clearError = (key: string) => {
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const updateSize = (key: string, update: Partial<SizeDraft>) => {
    setForm((previous) => ({
      ...previous,
      sizes: previous.sizes.map((size) => (size.key === key ? { ...size, ...update } : size)),
    }));
    clearError(`sizes.${key}.name`);
    clearError(`sizes.${key}.price`);
    clearError('sizes');
  };

  const setDefaultSize = (key: string) => {
    setForm((previous) => ({
      ...previous,
      sizes: previous.sizes.map((size) => ({ ...size, isDefault: size.key === key })),
    }));
    clearError('sizes');
  };

  const addSize = () => {
    if (form.sizes.length >= 6) return;
    setForm((previous) => ({
      ...previous,
      sizes: [...previous.sizes, { key: nextKey(), name: '', price: '', isDefault: previous.sizes.length === 0 }],
    }));
  };

  const removeSize = (key: string) => {
    setForm((previous) => {
      if (previous.sizes.length <= 1) return previous;
      const remaining = previous.sizes.filter((size) => size.key !== key);
      if (!remaining.some((size) => size.isDefault) && remaining[0]) remaining[0] = { ...remaining[0], isDefault: true };
      return { ...previous, sizes: remaining };
    });
  };

  const updateAddOn = (key: string, update: Partial<AddOnDraft>) => {
    setForm((previous) => ({
      ...previous,
      addOns: previous.addOns.map((addOn) => (addOn.key === key ? { ...addOn, ...update } : addOn)),
    }));
    clearError(`addOns.${key}.name`);
    clearError(`addOns.${key}.price`);
    clearError('addOns');
  };

  const addAddOn = () => {
    if (form.addOns.length >= 20) return;
    setForm((previous) => ({
      ...previous,
      addOns: [...previous.addOns, { key: nextKey(), name: '', price: '', isActive: true }],
    }));
  };

  const removeAddOn = (key: string) => {
    setForm((previous) => ({ ...previous, addOns: previous.addOns.filter((addOn) => addOn.key !== key) }));
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setErrors((previous) => ({ ...previous, imageUrl: 'Upload a JPG, PNG, WEBP or GIF image.' }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((previous) => ({ ...previous, imageUrl: 'Image must be 5 MB or smaller.' }));
      return;
    }
    setUploading(true);
    clearError('imageUrl');
    try {
      const body = new FormData();
      body.append('image', file);
      const data = await api<{ url: string; storage: string }>('/admin/upload', { method: 'POST', body });
      patch({ imageUrl: data.url });
      toast.success('Image uploaded', data.storage === 'cloudinary' ? 'Stored securely on Cloudinary.' : 'Stored on this server.');
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors((previous) => ({ ...previous, imageUrl: message }));
      toast.error('Upload failed', message);
    } finally {
      setUploading(false);
    }
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (!form.categoryId) next.categoryId = 'Choose a category.';
    if (form.name.trim().length < 2) next.name = 'Name must be at least 2 characters.';
    else if (form.name.trim().length > 100) next.name = 'Name must be 100 characters or fewer.';
    if (form.description.trim().length < 3) next.description = 'Add a short description (at least 3 characters).';
    else if (form.description.trim().length > 600) next.description = 'Description must be 600 characters or fewer.';
    const url = form.imageUrl.trim();
    if (!url) next.imageUrl = 'Add an image URL or upload a photo.';
    else if (!/^https?:\/\/.+/i.test(url) && !/^\/uploads\/[A-Za-z0-9._-]+$/.test(url)) {
      next.imageUrl = 'Use a full https:// image URL or upload a photo.';
    }
    const prep = Number(form.prepTimeMinutes);
    if (!Number.isInteger(prep) || prep < 1 || prep > 120) next.prepTimeMinutes = 'Use a whole number between 1 and 120 minutes.';

    const seenSizes = new Set<string>();
    form.sizes.forEach((size) => {
      const name = size.name.trim();
      if (!name) next[`sizes.${size.key}.name`] = 'Size name is required.';
      else if (name.length > 30) next[`sizes.${size.key}.name`] = 'Keep it under 30 characters.';
      else if (seenSizes.has(name.toLowerCase())) next[`sizes.${size.key}.name`] = 'Size names must be unique.';
      if (name) seenSizes.add(name.toLowerCase());
      const price = Number(size.price);
      if (size.price.trim() === '' || !Number.isFinite(price) || price < 0) next[`sizes.${size.key}.price`] = 'Enter a valid price (0 or more).';
      else if (price > 100000) next[`sizes.${size.key}.price`] = 'Price is too high.';
    });
    if (!form.sizes.some((size) => size.isDefault)) next.sizes = 'Pick a default size.';

    const seenAddOns = new Set<string>();
    form.addOns.forEach((addOn) => {
      const name = addOn.name.trim();
      if (!name) next[`addOns.${addOn.key}.name`] = 'Add-on name is required.';
      else if (name.length > 60) next[`addOns.${addOn.key}.name`] = 'Keep it under 60 characters.';
      else if (seenAddOns.has(name.toLowerCase())) next[`addOns.${addOn.key}.name`] = 'Add-on names must be unique.';
      if (name) seenAddOns.add(name.toLowerCase());
      const price = Number(addOn.price);
      if (addOn.price.trim() === '' || !Number.isFinite(price) || price < 0) next[`addOns.${addOn.key}.price`] = 'Enter a valid price (0 or more).';
      else if (price > 100000) next[`addOns.${addOn.key}.price`] = 'Price is too high.';
    });
    return next;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || uploading) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError('Please fix the highlighted fields below.');
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      categoryId: Number(form.categoryId),
      name: form.name.trim(),
      description: form.description.trim(),
      imageUrl: form.imageUrl.trim(),
      isVeg: form.isVeg,
      isBestseller: form.isBestseller,
      isRecommended: form.isRecommended,
      isAvailable: form.isAvailable,
      isIced: form.isIced,
      prepTimeMinutes: Number(form.prepTimeMinutes),
      sizes: form.sizes.map((size) => ({ name: size.name.trim(), price: Number(size.price), isDefault: size.isDefault })),
      addOns: form.addOns.map((addOn) => ({ name: addOn.name.trim(), price: Number(addOn.price), isActive: addOn.isActive })),
    };
    try {
      const data = item
        ? await api<{ item: MenuItem }>(`/admin/menu-items/${item.id}`, { method: 'PUT', body: payload })
        : await api<{ item: MenuItem }>('/admin/menu-items', { method: 'POST', body: payload });
      onSaved(data.item, !item);
      toast.success(item ? 'Menu item updated' : 'Menu item added', `${data.item.name} is live on the menu.`);
      onClose();
    } catch (error) {
      const message = getErrorMessage(error);
      setFormError(message);
      toast.error('Could not save item', message);
    } finally {
      setSaving(false);
    }
  };

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <Modal open={open} onClose={() => (saving ? undefined : onClose())} className="sm:max-w-3xl" ariaLabel={item ? 'Edit menu item' : 'Add menu item'}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
          <p className="eyebrow">{item ? 'Edit dish' : 'New dish'}</p>
          <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">
            {item ? item.name : 'Add a menu item'}
          </h2>
          <p className="mt-1 text-xs text-coffee/50">
            Changes appear on the customer menu as soon as you save.
          </p>
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {formError ? (
            <div className="mb-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {formError}
            </div>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Item name"
                  value={form.name}
                  onChange={(event) => {
                    patch({ name: event.target.value });
                    clearError('name');
                  }}
                  placeholder="e.g. Hazelnut Cappuccino"
                  error={errors.name}
                  maxLength={100}
                />
                <Select
                  label="Category"
                  value={form.categoryId}
                  onChange={(event) => {
                    patch({ categoryId: event.target.value });
                    clearError('categoryId');
                  }}
                  error={errors.categoryId}
                >
                  <option value="">Select a category…</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                      {category.isActive ? '' : ' (inactive)'}
                    </option>
                  ))}
                </Select>
              </div>

              <Textarea
                label="Description"
                rows={3}
                value={form.description}
                onChange={(event) => {
                  patch({ description: event.target.value });
                  clearError('description');
                }}
                placeholder="Describe the dish, its flavour and what makes it special…"
                error={errors.description}
                maxLength={600}
              />

              <div>
                <label htmlFor="menu-image-url" className="field-label">
                  Image
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <ImageIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
                    <input
                      id="menu-image-url"
                      type="url"
                      value={form.imageUrl}
                      onChange={(event) => {
                        patch({ imageUrl: event.target.value });
                        clearError('imageUrl');
                      }}
                      placeholder="https://… or upload a photo"
                      className={cn(
                        'h-11 w-full rounded-xl border border-espresso/10 bg-white pl-10 pr-3.5 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10',
                        errors.imageUrl && 'border-tomato/70',
                      )}
                    />
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(event) => void handleUpload(event)}
                  />
                  <Button
                    variant="secondary"
                    onClick={() => fileInputRef.current?.click()}
                    loading={uploading}
                    leftIcon={<Upload className="h-4 w-4" />}
                    className="shrink-0"
                    disabled={saving}
                  >
                    {uploading ? 'Uploading…' : 'Upload photo'}
                  </Button>
                </div>
                {errors.imageUrl ? (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-tomato">
                    <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {errors.imageUrl}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-coffee/45">JPG, PNG, WEBP or GIF up to 5 MB. Uses Cloudinary when configured, otherwise local storage.</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="field-label">Food type</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => patch({ isVeg: true })}
                      className={cn(
                        'flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition',
                        form.isVeg ? 'border-fresh bg-emerald-50 text-emerald-800' : 'border-espresso/10 bg-white text-coffee/50 hover:border-fresh/40',
                      )}
                    >
                      <VegBadge isVeg /> Veg
                    </button>
                    <button
                      type="button"
                      onClick={() => patch({ isVeg: false })}
                      className={cn(
                        'flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition',
                        !form.isVeg ? 'border-tomato bg-red-50 text-red-700' : 'border-espresso/10 bg-white text-coffee/50 hover:border-tomato/40',
                      )}
                    >
                      <VegBadge isVeg={false} /> Non-Veg
                    </button>
                  </div>
                </div>
                <Input
                  label="Prep time (minutes)"
                  type="number"
                  min={1}
                  max={120}
                  value={form.prepTimeMinutes}
                  onChange={(event) => {
                    patch({ prepTimeMinutes: event.target.value });
                    clearError('prepTimeMinutes');
                  }}
                  error={errors.prepTimeMinutes}
                />
              </div>

              <div className="grid gap-x-6 gap-y-3 rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4 sm:grid-cols-2">
                <Toggle checked={form.isAvailable} onChange={(value) => patch({ isAvailable: value })} label="Available now" description="Guests can add it to their cart." />
                <Toggle checked={form.isBestseller} onChange={(value) => patch({ isBestseller: value })} label="Bestseller" description="Shows a Bestseller badge." />
                <Toggle checked={form.isRecommended} onChange={(value) => patch({ isRecommended: value })} label="Recommended" description="Shows a Recommended badge." />
                <Toggle checked={form.isIced} onChange={(value) => patch({ isIced: value })} label="Served iced" description="Lets guests pick an ice preference." />
              </div>
            </div>

            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-espresso/10 bg-cream">
                <div className="aspect-[4/3] w-full">
                  {form.imageUrl.trim() ? (
                    <ImageWithFallback src={form.imageUrl.trim()} alt="Menu item preview" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-coffee/30">
                      <ImageIcon className="h-8 w-8" strokeWidth={1.4} />
                      <span className="text-[11px] font-medium">Preview appears here</span>
                    </div>
                  )}
                </div>
                <div className="p-3">
                  <p className="truncate text-sm font-semibold text-espresso">{form.name.trim() || 'Dish name'}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-coffee/50">
                    {form.description.trim() || 'Short description will appear here.'}
                  </p>
                  <p className="mt-2 text-sm font-bold text-caramel-700">
                    {form.sizes.find((size) => size.isDefault)?.price
                      ? `From ${formatINR(Number(form.sizes.find((size) => size.isDefault)?.price))}`
                      : 'Price not set'}
                  </p>
                </div>
              </div>
              <p className="rounded-xl bg-caramel-50 px-3 py-2.5 text-[11px] leading-relaxed text-caramel-900">
                Sizes set the price. Add-ons, sugar and ice preferences are chosen by guests at order time.
              </p>
            </div>
          </div>

          <div className="mt-7 border-t border-dashed border-espresso/10 pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-espresso">Sizes &amp; prices</h3>
                <p className="mt-0.5 text-xs text-coffee/45">Add up to 6 sizes. The default size sets the starting price.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={addSize} disabled={form.sizes.length >= 6} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Add size
              </Button>
            </div>
            {errors.sizes ? <p className="mt-2 text-xs font-medium text-tomato">{errors.sizes}</p> : null}
            <div className="mt-3 space-y-2.5">
              {form.sizes.map((size) => (
                <div key={size.key} className="flex flex-wrap items-start gap-2 rounded-2xl border border-espresso/[0.07] bg-white p-3 sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => setDefaultSize(size.key)}
                    role="radio"
                    aria-checked={size.isDefault}
                    aria-label={`Set ${size.name || 'size'} as default`}
                    title="Default size"
                    className={cn(
                      'mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition',
                      size.isDefault ? 'border-caramel bg-caramel' : 'border-espresso/20 bg-white hover:border-caramel',
                    )}
                  >
                    {size.isDefault ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
                  </button>
                  <div className="min-w-0 flex-1 basis-32">
                    <input
                      type="text"
                      value={size.name}
                      onChange={(event) => updateSize(size.key, { name: event.target.value })}
                      placeholder="Size name (e.g. Large)"
                      aria-label="Size name"
                      maxLength={30}
                      className={cn(inputBase, 'h-10', errors[`sizes.${size.key}.name`] && 'border-tomato/70')}
                    />
                    {errors[`sizes.${size.key}.name`] ? (
                      <p className="mt-1 text-[11px] font-medium text-tomato">{errors[`sizes.${size.key}.name`]}</p>
                    ) : null}
                  </div>
                  <div className="w-28 shrink-0 sm:w-32">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-coffee/40">₹</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        value={size.price}
                        onChange={(event) => updateSize(size.key, { price: event.target.value })}
                        placeholder="0"
                        aria-label="Size price"
                        className={cn(inputBase, 'h-10 pl-7', errors[`sizes.${size.key}.price`] && 'border-tomato/70')}
                      />
                    </div>
                    {errors[`sizes.${size.key}.price`] ? (
                      <p className="mt-1 text-[11px] font-medium text-tomato">{errors[`sizes.${size.key}.price`]}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSize(size.key)}
                    disabled={form.sizes.length <= 1}
                    aria-label={`Remove ${size.name || 'size'}`}
                    className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-coffee/40 transition hover:bg-red-50 hover:text-tomato disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-coffee/40">The filled circle marks the default size.</p>
          </div>

          <div className="mt-7 border-t border-dashed border-espresso/10 pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-espresso">Add-ons</h3>
                <p className="mt-0.5 text-xs text-coffee/45">Optional extras guests can add, such as an extra shot or whipped cream.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={addAddOn} disabled={form.addOns.length >= 20} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Add add-on
              </Button>
            </div>
            {form.addOns.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-espresso/12 bg-cream/40 px-4 py-4 text-center text-xs text-coffee/45">
                No add-ons yet. This item will simply use its sizes.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {form.addOns.map((addOn) => (
                  <div key={addOn.key} className="flex flex-wrap items-start gap-2 rounded-2xl border border-espresso/[0.07] bg-white p-3 sm:flex-nowrap">
                    <div className="min-w-0 flex-1 basis-36">
                      <input
                        type="text"
                        value={addOn.name}
                        onChange={(event) => updateAddOn(addOn.key, { name: event.target.value })}
                        placeholder="Add-on name (e.g. Extra Espresso Shot)"
                        aria-label="Add-on name"
                        maxLength={60}
                        className={cn(inputBase, 'h-10', errors[`addOns.${addOn.key}.name`] && 'border-tomato/70')}
                      />
                      {errors[`addOns.${addOn.key}.name`] ? (
                        <p className="mt-1 text-[11px] font-medium text-tomato">{errors[`addOns.${addOn.key}.name`]}</p>
                      ) : null}
                    </div>
                    <div className="w-28 shrink-0 sm:w-32">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-coffee/40">₹</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          inputMode="decimal"
                          value={addOn.price}
                          onChange={(event) => updateAddOn(addOn.key, { price: event.target.value })}
                          placeholder="0"
                          aria-label="Add-on price"
                          className={cn(inputBase, 'h-10 pl-7', errors[`addOns.${addOn.key}.price`] && 'border-tomato/70')}
                        />
                      </div>
                      {errors[`addOns.${addOn.key}.price`] ? (
                        <p className="mt-1 text-[11px] font-medium text-tomato">{errors[`addOns.${addOn.key}.price`]}</p>
                      ) : null}
                    </div>
                    <label className="mt-2 flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-coffee/55">
                      <input
                        type="checkbox"
                        checked={addOn.isActive}
                        onChange={(event) => updateAddOn(addOn.key, { isActive: event.target.checked })}
                        className="h-4 w-4 rounded accent-caramel"
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      onClick={() => removeAddOn(addOn.key)}
                      aria-label={`Remove ${addOn.name || 'add-on'}`}
                      className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-coffee/40 transition hover:bg-red-50 hover:text-tomato"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
          <p className="text-[11px] text-coffee/40">
            {hasErrors ? 'Some fields need your attention.' : 'Saved changes are reflected on the customer menu instantly.'}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={uploading} leftIcon={item ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}>
              {saving ? 'Saving…' : item ? 'Save changes' : 'Add item'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminMenu() {
  const toast = useToast();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | string>('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'AVAILABLE' | 'OUT'>('ALL');
  const [bestsellerOnly, setBestsellerOnly] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MenuItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [menuResponse, categoryResponse] = await Promise.all([
        api<{ items: MenuItem[] }>('/admin/menu-items'),
        api<{ categories: AdminCategory[] }>('/admin/categories'),
      ]);
      setItems(menuResponse.items);
      setCategories(categoryResponse.categories);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && String(item.categoryId) !== categoryFilter) return false;
      if (stockFilter === 'AVAILABLE' && !item.isAvailable) return false;
      if (stockFilter === 'OUT' && item.isAvailable) return false;
      if (bestsellerOnly && !item.isBestseller) return false;
      if (!term) return true;
      return (
        item.name.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.categoryName.toLowerCase().includes(term)
      );
    });
  }, [items, search, categoryFilter, stockFilter, bestsellerOnly]);

  const hasFilters = Boolean(search.trim()) || categoryFilter !== 'ALL' || stockFilter !== 'ALL' || bestsellerOnly;
  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setStockFilter('ALL');
    setBestsellerOnly(false);
  };

  const openCreate = () => {
    setEditingItem(null);
    setFormOpen(true);
  };

  const openEdit = (item: MenuItem) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingItem(null);
  };

  const handleSaved = (saved: MenuItem, created: boolean) => {
    setItems((previous) => {
      const next = created ? [...previous, saved] : previous.map((item) => (item.id === saved.id ? saved : item));
      return next.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    });
  };

  const toggleField = async (item: MenuItem, field: 'isAvailable' | 'isBestseller') => {
    const key = `${item.id}-${field}`;
    if (toggling) return;
    setToggling(key);
    try {
      const data = await api<{ item: MenuItem }>(`/admin/menu-items/${item.id}`, {
        method: 'PUT',
        body: itemPayloadFromItem(item, { [field]: !item[field] }),
      });
      setItems((previous) => previous.map((existing) => (existing.id === data.item.id ? data.item : existing)));
      if (field === 'isAvailable') {
        toast.success(data.item.isAvailable ? 'Back in stock' : 'Marked out of stock', `${data.item.name} ${data.item.isAvailable ? 'is available on the customer menu.' : 'is now hidden from ordering.'}`);
      } else {
        toast.success(data.item.isBestseller ? 'Added to bestsellers' : 'Removed from bestsellers', data.item.name);
      }
    } catch (err) {
      toast.error('Could not update item', getErrorMessage(err));
    } finally {
      setToggling(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api<{ ok: boolean }>(`/admin/menu-items/${deleteTarget.id}`, { method: 'DELETE' });
      setItems((previous) => previous.filter((item) => item.id !== deleteTarget.id));
      toast.success('Item deleted', `${deleteTarget.name} was removed from the menu.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Could not delete item', getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const availableCount = items.filter((item) => item.isAvailable).length;
  const outCount = items.length - availableCount;

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Menu management"
        title="The menu"
        description="Add dishes, tune prices and sizes, manage add-ons and control what guests can order right now."
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadData(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
            <Button onClick={openCreate} disabled={categories.length === 0} leftIcon={<Plus className="h-4 w-4" />}>
              Add item
            </Button>
          </>
        }
      />

      {categories.length === 0 && !loading && !error ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-caramel/30 bg-caramel-50 px-4 py-3 text-sm text-caramel-900">
          <span>Create a category first, then you can add menu items to it.</span>
          <Link to="/admin/categories" className="font-semibold underline underline-offset-4">
            Go to categories
          </Link>
        </div>
      ) : null}

      <div className="card-surface mb-5 p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_auto_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search dishes, descriptions or categories…"
              aria-label="Search menu items"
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
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filter by category"
            className={inputBase}
          >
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
            aria-label="Filter by availability"
            className={inputBase}
          >
            <option value="ALL">All availability</option>
            <option value="AVAILABLE">Available</option>
            <option value="OUT">Out of stock</option>
          </select>
          <Button
            variant={bestsellerOnly ? 'caramel' : 'secondary'}
            onClick={() => setBestsellerOnly((value) => !value)}
            leftIcon={<Star className={cn('h-4 w-4', bestsellerOnly && 'fill-espresso-950')} />}
            aria-pressed={bestsellerOnly}
          >
            Bestsellers
          </Button>
          <Button variant="ghost" onClick={resetFilters} disabled={!hasFilters} leftIcon={<RotateCcw className="h-4 w-4" />}>
            Reset
          </Button>
        </div>
        {!loading && !error ? (
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-espresso/10 pt-3.5 text-xs text-coffee/50">
            <span>
              <strong className="font-semibold text-espresso">{filtered.length}</strong> of {items.length} items
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {availableCount} available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-tomato" /> {outCount} out of stock
            </span>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="card-surface">
          <AdminTableSkeleton rows={8} cols={5} />
        </div>
      ) : error ? (
        <ErrorPanel title="Menu could not load" message={error} onRetry={() => void loadData()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title={hasFilters ? 'No items match these filters' : 'Your menu is empty'}
          description={
            hasFilters
              ? 'Try a different search, category or availability filter.'
              : 'Add your first dish so guests can start ordering.'
          }
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={resetFilters} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
                Clear filters
              </Button>
            ) : (
              <Button size="sm" onClick={openCreate} disabled={categories.length === 0} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Add item
              </Button>
            )
          }
          className="card-surface"
        />
      ) : (
        <Panel bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[940px]">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Sizes &amp; prices</th>
                  <th>Add-ons</th>
                  <th className="text-center">Available</th>
                  <th className="text-center">Bestseller</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const defaultSize = item.sizes.find((size) => size.isDefault) ?? item.sizes[0];
                  const activeAddOns = item.addOns.filter((addOn) => addOn.isActive).length;
                  return (
                    <tr key={item.id} className={cn(!item.isAvailable && 'bg-red-50/30')}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-caramel-100">
                            <ImageWithFallback src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                          </div>
                          <div className="min-w-0 max-w-[260px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <VegBadge isVeg={item.isVeg} />
                              <p className="truncate text-sm font-semibold text-espresso">{item.name}</p>
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11.5px] text-coffee/50">{item.description}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {item.isBestseller ? (
                                <span className="rounded-full bg-caramel-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-caramel-800">Bestseller</span>
                              ) : null}
                              {item.isRecommended ? (
                                <span className="rounded-full bg-espresso/[0.06] px-2 py-0.5 text-[10px] font-semibold text-espresso/70">Recommended</span>
                              ) : null}
                              {item.isIced ? (
                                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">Iced</span>
                              ) : null}
                              {!item.isAvailable ? (
                                <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">Out of stock</span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-xs font-medium text-coffee/60">{item.categoryName}</td>
                      <td>
                        <p className="whitespace-nowrap text-sm font-bold text-espresso">
                          {defaultSize ? formatINR(defaultSize.price) : '—'}
                          <span className="ml-1 text-[10.5px] font-medium text-coffee/40">default</span>
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {item.sizes.map((size) => (
                            <span key={size.id} className="rounded-md bg-cream px-1.5 py-0.5 text-[10.5px] font-medium text-coffee/60">
                              {size.name} {formatINR(size.price)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-xs text-coffee/55">
                        {item.addOns.length === 0 ? '—' : `${activeAddOns}/${item.addOns.length} active`}
                      </td>
                      <td className="text-center">
                        <div className="flex justify-center">
                          <MiniSwitch
                            checked={item.isAvailable}
                            onChange={() => void toggleField(item, 'isAvailable')}
                            label={`Toggle availability for ${item.name}`}
                            busy={toggling === `${item.id}-isAvailable`}
                          />
                        </div>
                      </td>
                      <td className="text-center">
                        <div className="flex justify-center">
                          <MiniSwitch
                            checked={item.isBestseller}
                            onChange={() => void toggleField(item, 'isBestseller')}
                            label={`Toggle bestseller for ${item.name}`}
                            busy={toggling === `${item.id}-isBestseller`}
                            tone="caramel"
                          />
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            aria-label={`Edit ${item.name}`}
                            title="Edit item"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-espresso transition hover:border-caramel hover:bg-caramel-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            aria-label={`Delete ${item.name}`}
                            title="Delete item"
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

      <MenuItemFormModal
        open={formOpen}
        item={editingItem}
        categories={categories}
        defaultCategoryId={categoryFilter !== 'ALL' ? Number(categoryFilter) : categories.find((category) => category.isActive)?.id}
        onClose={closeForm}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this menu item?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” will be removed from the menu for guests. Past orders keep their own snapshot of the item and prices.`
            : ''
        }
        confirmLabel="Delete item"
        cancelLabel="Keep item"
        danger
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </PageTransition>
  );
}
