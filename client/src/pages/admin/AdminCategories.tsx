import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Tags,
  Trash2,
  Upload,
} from 'lucide-react';
import { PageHeader } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorPanel, ImageWithFallback, PageTransition, Skeleton } from '../../components/ui/Feedback';
import { Input, Textarea, Toggle } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn } from '../../lib/format';
import type { AdminCategory } from '../../types';

interface CategoryFormState {
  name: string;
  description: string;
  imageUrl: string;
  isActive: boolean;
}

function CategoryFormModal({
  open,
  category,
  onClose,
  onSaved,
}: {
  open: boolean;
  category: AdminCategory | null;
  onClose: () => void;
  onSaved: (category: AdminCategory, created: boolean) => void;
}) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<CategoryFormState>({ name: '', description: '', imageUrl: '', isActive: true });
  const [errors, setErrors] = useState<{ name?: string; imageUrl?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      category
        ? {
            name: category.name,
            description: category.description ?? '',
            imageUrl: category.imageUrl ?? '',
            isActive: category.isActive,
          }
        : { name: '', description: '', imageUrl: '', isActive: true },
    );
    setErrors({});
    setSaving(false);
    setUploading(false);
  }, [open, category]);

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
    try {
      const body = new FormData();
      body.append('image', file);
      const data = await api<{ url: string; storage: string }>('/admin/upload', { method: 'POST', body });
      setForm((previous) => ({ ...previous, imageUrl: data.url }));
      setErrors((previous) => ({ ...previous, imageUrl: undefined, form: undefined }));
      toast.success('Image uploaded', data.storage === 'cloudinary' ? 'Stored securely on Cloudinary.' : 'Stored on this server.');
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors((previous) => ({ ...previous, imageUrl: message }));
      toast.error('Upload failed', message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || uploading) return;
    const nextErrors: typeof errors = {};
    const name = form.name.trim();
    if (name.length < 2) nextErrors.name = 'Name must be at least 2 characters.';
    else if (name.length > 60) nextErrors.name = 'Name must be 60 characters or fewer.';
    const url = form.imageUrl.trim();
    if (url && !/^https?:\/\/.+/i.test(url) && !/^\/uploads\/[A-Za-z0-9._-]+$/.test(url)) {
      nextErrors.imageUrl = 'Use a full https:// image URL or upload a photo.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    const payload = {
      name,
      description: form.description.trim() || null,
      imageUrl: url || null,
      isActive: form.isActive,
      ...(category ? { sortOrder: category.sortOrder } : {}),
    };
    try {
      const data = category
        ? await api<{ category: AdminCategory }>(`/admin/categories/${category.id}`, { method: 'PUT', body: payload })
        : await api<{ category: AdminCategory }>('/admin/categories', { method: 'POST', body: payload });
      onSaved(data.category, !category);
      toast.success(category ? 'Category updated' : 'Category created', `${data.category.name} is ${data.category.isActive ? 'live' : 'hidden'} on the menu.`);
      onClose();
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ form: message });
      toast.error('Could not save category', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => (saving ? undefined : onClose())} className="sm:max-w-lg" ariaLabel={category ? 'Edit category' : 'Add category'}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
          <p className="eyebrow">{category ? 'Edit category' : 'New category'}</p>
          <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">
            {category ? category.name : 'Add a menu category'}
          </h2>
          <p className="mt-1 text-xs text-coffee/50">Categories organise the menu tabs guests browse.</p>
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {errors.form ? (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {errors.form}
            </div>
          ) : null}

          <div className="space-y-4">
            <Input
              label="Category name"
              value={form.name}
              onChange={(event) => {
                setForm((previous) => ({ ...previous, name: event.target.value }));
                setErrors((previous) => ({ ...previous, name: undefined, form: undefined }));
              }}
              placeholder="e.g. Artisan Bakery"
              error={errors.name}
              maxLength={60}
            />
            <Textarea
              label="Description"
              optional
              rows={2}
              value={form.description}
              onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))}
              placeholder="A short line shown on the category card…"
              maxLength={300}
            />
            <div>
              <label htmlFor="category-image-url" className="field-label">
                Cover image <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <ImageIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/35" />
                  <input
                    id="category-image-url"
                    type="url"
                    value={form.imageUrl}
                    onChange={(event) => {
                      setForm((previous) => ({ ...previous, imageUrl: event.target.value }));
                      setErrors((previous) => ({ ...previous, imageUrl: undefined }));
                    }}
                    placeholder="https://… or upload a photo"
                    className={cn(
                      'h-11 w-full rounded-xl border border-espresso/10 bg-white pl-10 pr-3.5 text-sm text-espresso outline-none transition placeholder:text-coffee/35 focus:border-caramel focus:ring-4 focus:ring-caramel/10',
                      errors.imageUrl && 'border-tomato/70',
                    )}
                  />
                </div>
                <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => void handleUpload(event)} />
                <Button variant="secondary" onClick={() => fileInputRef.current?.click()} loading={uploading} disabled={saving} leftIcon={<Upload className="h-4 w-4" />} className="shrink-0">
                  {uploading ? 'Uploading…' : 'Upload photo'}
                </Button>
              </div>
              {errors.imageUrl ? (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-tomato">
                  <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {errors.imageUrl}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-coffee/45">Used on the category card. JPG, PNG, WEBP or GIF up to 5 MB.</p>
              )}
              {form.imageUrl.trim() ? (
                <div className="mt-2.5 h-28 w-full overflow-hidden rounded-2xl bg-caramel-100">
                  <ImageWithFallback src={form.imageUrl.trim()} alt="Category cover preview" className="h-full w-full object-cover" />
                </div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
              <Toggle
                checked={form.isActive}
                onChange={(value) => setForm((previous) => ({ ...previous, isActive: value }))}
                label="Show on customer menu"
                description="Inactive categories and their items stay hidden from guests."
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={uploading} leftIcon={category ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}>
            {saving ? 'Saving…' : category ? 'Save changes' : 'Create category'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminCategories() {
  const toast = useToast();
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCategory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const loadCategories = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ categories: AdminCategory[] }>('/admin/categories');
      setCategories([...data.categories].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id));
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (category: AdminCategory) => {
    setEditing(category);
    setFormOpen(true);
  };

  const handleSaved = (saved: AdminCategory, created: boolean) => {
    setCategories((previous) => {
      const next = created ? [...previous, saved] : previous.map((category) => (category.id === saved.id ? saved : category));
      return next.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    });
  };

  const toggleActive = async (category: AdminCategory) => {
    if (togglingId !== null) return;
    setTogglingId(category.id);
    try {
      const data = await api<{ category: AdminCategory }>(`/admin/categories/${category.id}`, {
        method: 'PUT',
        body: {
          name: category.name,
          description: category.description,
          imageUrl: category.imageUrl,
          isActive: !category.isActive,
          sortOrder: category.sortOrder,
        },
      });
      setCategories((previous) => previous.map((existing) => (existing.id === data.category.id ? data.category : existing)));
      toast.success(data.category.isActive ? 'Category enabled' : 'Category hidden', `${data.category.name} is ${data.category.isActive ? 'now visible' : 'now hidden'} on the customer menu.`);
    } catch (err) {
      toast.error('Could not update category', getErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (reordering || targetIndex < 0 || targetIndex >= categories.length) return;
    const previous = categories;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(targetIndex, 0, moved);
    const ordered = next.map((category, orderIndex) => ({ ...category, sortOrder: orderIndex + 1 }));
    setCategories(ordered);
    setReordering(true);
    try {
      await api<{ ok: boolean }>('/admin/categories/reorder', { method: 'POST', body: { ids: ordered.map((category) => category.id) } });
      toast.success('Order updated', 'The customer menu now uses this category order.');
    } catch (err) {
      setCategories(previous);
      toast.error('Could not reorder categories', getErrorMessage(err));
    } finally {
      setReordering(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api<{ ok: boolean }>(`/admin/categories/${deleteTarget.id}`, { method: 'DELETE' });
      setCategories((previous) => previous.filter((category) => category.id !== deleteTarget.id));
      toast.success('Category deleted', `${deleteTarget.name} was removed.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Could not delete category', getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = categories.filter((category) => category.isActive).length;
  const totalItems = categories.reduce((sum, category) => sum + category.itemCount, 0);

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Menu structure"
        title="Categories"
        description="Group dishes into tabs guests can browse. Reorder them, hide them, or add new ones any time."
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadCategories(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
            <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
              Add category
            </Button>
          </>
        }
      />

      {!loading && !error ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-espresso/[0.07] bg-white px-4 py-3 text-xs text-coffee/55 shadow-card">
          <span>
            <strong className="font-semibold text-espresso">{categories.length}</strong> categories
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {activeCount} active
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-espresso/25" /> {categories.length - activeCount} hidden
          </span>
          <span>
            <strong className="font-semibold text-espresso">{totalItems}</strong> items across all categories
          </span>
          <span className="ml-auto hidden text-[11px] text-coffee/40 sm:inline">Use the arrow buttons to change tab order.</span>
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="overflow-hidden rounded-3xl border border-espresso/[0.07] bg-white">
              <Skeleton className="h-36 w-full rounded-none" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-6 w-1/2" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorPanel title="Categories could not load" message={error} onRetry={() => void loadCategories()} />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="No categories yet"
          description="Start with a category like Hot Coffee or Desserts. Menu items live inside categories."
          action={
            <Button size="sm" onClick={openCreate} leftIcon={<Plus className="h-3.5 w-3.5" />}>
              Add category
            </Button>
          }
          className="card-surface"
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((category, index) => {
            const isBusy = reordering || togglingId === category.id;
            return (
              <article
                key={category.id}
                className={cn(
                  'group flex flex-col overflow-hidden rounded-3xl border border-espresso/[0.07] bg-white shadow-card transition-all duration-300',
                  !category.isActive && 'bg-white/70',
                )}
              >
                <div className="relative h-36 w-full overflow-hidden bg-caramel-100">
                  {category.imageUrl ? (
                    <ImageWithFallback
                      src={category.imageUrl}
                      alt={category.name}
                      className={cn('h-full w-full object-cover transition-transform duration-500 group-hover:scale-105', !category.isActive && 'grayscale')}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-caramel-100 via-cream to-espresso-100 text-caramel-600">
                      <Tags className="h-9 w-9 opacity-50" strokeWidth={1.4} />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-espresso-950/55 via-espresso-950/5 to-transparent" />
                  <span className="absolute left-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-espresso-950/60 px-2.5 py-1 text-[11px] font-bold text-porcelain backdrop-blur">
                    #{index + 1}
                  </span>
                  <span
                    className={cn(
                      'absolute bottom-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide backdrop-blur',
                      category.isActive ? 'bg-fresh/90 text-white' : 'bg-white/85 text-coffee/65',
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 rounded-full', category.isActive ? 'bg-white' : 'bg-coffee/40')} />
                    {category.isActive ? 'Active' : 'Hidden'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={category.isActive}
                    aria-label={`${category.isActive ? 'Hide' : 'Show'} ${category.name} on the customer menu`}
                    onClick={() => void toggleActive(category)}
                    disabled={isBusy}
                    className={cn(
                      'absolute right-3.5 top-3.5 h-6 w-11 rounded-full transition-colors duration-200 disabled:cursor-wait disabled:opacity-60',
                      category.isActive ? 'bg-caramel' : 'bg-white/40',
                    )}
                  >
                    <span
                      className={cn(
                        'absolute top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white shadow transition-all duration-200',
                        category.isActive ? 'left-[24px]' : 'left-1',
                      )}
                    >
                      {togglingId === category.id ? <Loader2 className="h-2.5 w-2.5 animate-spin text-espresso/60" /> : null}
                    </span>
                  </button>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-[24px] font-bold leading-tight text-espresso">{category.name}</h2>
                    <span className="mt-1 shrink-0 rounded-full bg-cream px-2.5 py-1 text-[11px] font-semibold text-coffee/60">
                      {category.itemCount} item{category.itemCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-coffee/40">/{category.slug}</p>
                  <p className="mt-2.5 line-clamp-2 min-h-[40px] text-[13px] leading-relaxed text-coffee/55">
                    {category.description || 'No description added yet.'}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dashed border-espresso/10 pt-4">
                    <button
                      type="button"
                      onClick={() => void moveCategory(index, -1)}
                      disabled={index === 0 || reordering}
                      aria-label={`Move ${category.name} up`}
                      title="Move up"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-espresso transition hover:border-caramel hover:bg-caramel-50 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void moveCategory(index, 1)}
                      disabled={index === categories.length - 1 || reordering}
                      aria-label={`Move ${category.name} down`}
                      title="Move down"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-espresso transition hover:border-caramel hover:bg-caramel-50 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <span className="ml-auto flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(category)} leftIcon={<Pencil className="h-3.5 w-3.5" />}>
                        Edit
                      </Button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(category)}
                        disabled={category.itemCount > 0}
                        aria-label={`Delete ${category.name}`}
                        title={category.itemCount > 0 ? 'Move or delete its menu items first' : 'Delete category'}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-coffee/50 transition hover:border-red-200 hover:bg-red-50 hover:text-tomato disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-espresso/10 disabled:hover:bg-white disabled:hover:text-coffee/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </div>
                  {category.itemCount > 0 ? (
                    <p className="mt-2.5 text-[11px] text-coffee/40">Delete is available once this category has no items.</p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <CategoryFormModal open={formOpen} category={editing} onClose={() => { setFormOpen(false); setEditing(null); }} onSaved={handleSaved} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this category?"
        description={deleteTarget ? `“${deleteTarget.name}” will be removed from the menu. This cannot be undone.` : ''}
        confirmLabel="Delete category"
        cancelLabel="Keep category"
        danger
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </PageTransition>
  );
}
