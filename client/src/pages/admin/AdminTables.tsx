import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Copy,
  Download,
  Loader2,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorPanel, PageTransition, Skeleton } from '../../components/ui/Feedback';
import { Input, Toggle } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { api, apiUrl, downloadFromApi, getErrorMessage } from '../../lib/api';
import { cn } from '../../lib/format';
import type { AdminTable } from '../../types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function displayTableName(table: Pick<AdminTable, 'number' | 'label'>): string {
  return table.label ? `Table ${table.number} · ${table.label}` : `Table ${table.number}`;
}

function TableFormModal({
  open,
  table,
  onClose,
  onSaved,
}: {
  open: boolean;
  table: AdminTable | null;
  onClose: () => void;
  onSaved: (table: AdminTable, created: boolean) => void;
}) {
  const toast = useToast();
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<{ number?: string; label?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNumber(table ? String(table.number) : '');
    setLabel(table?.label ?? '');
    setIsActive(table?.isActive ?? true);
    setErrors({});
    setSaving(false);
  }, [open, table]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors: typeof errors = {};
    const parsed = Number(number);
    if (number.trim() === '' || !Number.isInteger(parsed) || parsed < 1 || parsed > 999) {
      nextErrors.number = 'Enter a whole table number between 1 and 999.';
    }
    if (label.trim().length > 60) nextErrors.label = 'Label must be 60 characters or fewer.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    const payload = { number: parsed, label: label.trim() || null, isActive };
    try {
      const data = table
        ? await api<{ table: AdminTable }>(`/admin/tables/${table.id}`, { method: 'PUT', body: payload })
        : await api<{ table: AdminTable }>('/admin/tables', { method: 'POST', body: payload });
      onSaved(data.table, !table);
      toast.success(table ? 'Table updated' : 'Table added', `${displayTableName(data.table)} is ready for guests.`);
      onClose();
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ form: message });
      toast.error('Could not save table', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => (saving ? undefined : onClose())} className="sm:max-w-md" ariaLabel={table ? 'Edit table' : 'Add table'}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
          <p className="eyebrow">{table ? 'Edit table' : 'New table'}</p>
          <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">
            {table ? `Table ${table.number}` : 'Add a table'}
          </h2>
          <p className="mt-1 text-xs text-coffee/50">Every active table gets its own QR code for dine-in ordering.</p>
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {errors.form ? (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {errors.form}
            </div>
          ) : null}
          <div className="space-y-4">
            <Input
              label="Table number"
              type="number"
              min={1}
              max={999}
              inputMode="numeric"
              value={number}
              onChange={(event) => {
                setNumber(event.target.value);
                setErrors((previous) => ({ ...previous, number: undefined, form: undefined }));
              }}
              placeholder="e.g. 13"
              error={errors.number}
              hint="Guests see this number when they scan the QR code."
            />
            <Input
              label="Short label"
              optional
              value={label}
              onChange={(event) => {
                setLabel(event.target.value);
                setErrors((previous) => ({ ...previous, label: undefined, form: undefined }));
              }}
              placeholder="e.g. Window side, Terrace, Bar"
              error={errors.label}
              maxLength={60}
            />
            <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
              <Toggle
                checked={isActive}
                onChange={setIsActive}
                label="Table is active"
                description="Inactive tables are hidden from the customer table picker."
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} leftIcon={table ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}>
            {saving ? 'Saving…' : table ? 'Save changes' : 'Add table'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminTables() {
  const toast = useToast();
  const { settings } = usePublicSettings();
  const cafeName = settings?.cafeName ?? 'Brew Haven';
  const [tables, setTables] = useState<AdminTable[]>([]);
  const [qrBaseUrl, setQrBaseUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminTable | null>(null);
  const [qrTable, setQrTable] = useState<AdminTable | null>(null);
  const [qrLoaded, setQrLoaded] = useState(false);
  const [qrError, setQrError] = useState(false);
  const [qrBusy, setQrBusy] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminTable | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const loadTables = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ tables: AdminTable[]; qrBaseUrl: string }>('/admin/tables');
      setTables(data.tables);
      setQrBaseUrl(data.qrBaseUrl);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  useEffect(() => {
    setQrLoaded(false);
    setQrError(false);
    setQrBusy(null);
  }, [qrTable?.id]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (table: AdminTable) => {
    setEditing(table);
    setFormOpen(true);
  };

  const handleSaved = (saved: AdminTable, created: boolean) => {
    setTables((previous) => {
      const next = created ? [...previous, saved] : previous.map((table) => (table.id === saved.id ? saved : table));
      return next.sort((a, b) => a.number - b.number);
    });
  };

  const toggleActive = async (table: AdminTable) => {
    if (togglingId !== null) return;
    setTogglingId(table.id);
    try {
      const data = await api<{ table: AdminTable }>(`/admin/tables/${table.id}`, {
        method: 'PUT',
        body: { number: table.number, label: table.label, isActive: !table.isActive },
      });
      setTables((previous) => previous.map((existing) => (existing.id === data.table.id ? data.table : existing)));
      toast.success(data.table.isActive ? 'Table enabled' : 'Table disabled', `${displayTableName(data.table)} is ${data.table.isActive ? 'available for dine-in QR orders.' : 'hidden from guests.'}`);
    } catch (err) {
      toast.error('Could not update table', getErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api<{ ok: boolean }>(`/admin/tables/${deleteTarget.id}`, { method: 'DELETE' });
      setTables((previous) => previous.filter((table) => table.id !== deleteTarget.id));
      if (qrTable?.id === deleteTarget.id) setQrTable(null);
      toast.success('Table deleted', `${displayTableName(deleteTarget)} was removed. Its QR code will no longer work.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Could not delete table', getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const copyLink = async (table: AdminTable) => {
    const url = `${qrBaseUrl}/order?table=${table.number}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied', url);
    } catch {
      toast.error('Could not copy link', 'Select and copy the URL shown in the dialog instead.');
    }
  };

  const downloadQr = async (table: AdminTable, format: 'png' | 'svg') => {
    const key = `download-${format}`;
    if (qrBusy) return;
    setQrBusy(key);
    try {
      await downloadFromApi(`/admin/tables/${table.id}/qr?format=${format}&download=1`, `table-${table.number}-qr.${format}`);
      toast.success('QR code downloaded', `${displayTableName(table)} saved as ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error('Download failed', getErrorMessage(err));
    } finally {
      setQrBusy(null);
    }
  };

  const printQr = async (table: AdminTable) => {
    if (qrBusy) return;
    setQrBusy('print');
    const popup = window.open('', '_blank', 'width=760,height=920');
    if (!popup) {
      setQrBusy(null);
      toast.error('Pop-up blocked', 'Allow pop-ups for this site, then try printing again.');
      return;
    }
    try {
      const response = await fetch(apiUrl(`/admin/tables/${table.id}/qr?format=png`), { credentials: 'include' });
      if (!response.ok) throw new Error('Could not load the QR code.');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const targetUrl = `${qrBaseUrl}/order?table=${table.number}`;
      popup.document.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(displayTableName(table))} · QR Code</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #FCFAF7; color: #3B241C; font-family: Georgia, 'Times New Roman', serif; }
  .sheet { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 32px; }
  .card { width: 440px; max-width: 100%; background: #FCFAF7; border: 1px solid #E7D9C8; border-radius: 28px; padding: 34px 34px 28px; text-align: center; }
  .brand { font-size: 13px; letter-spacing: 0.28em; text-transform: uppercase; font-family: Arial, Helvetica, sans-serif; font-weight: 700; color: #C58B55; }
  h1 { font-size: 40px; line-height: 1.05; margin: 14px 0 6px; font-weight: 700; }
  .sub { font-size: 14px; color: #7a6a60; margin: 0 0 20px; font-family: Arial, Helvetica, sans-serif; }
  .qr { width: 100%; background: #fff; border: 1px solid #EFE5D8; border-radius: 22px; padding: 14px; }
  .qr img { display: block; width: 100%; height: auto; }
  .steps { margin: 20px 0 0; font-size: 13.5px; line-height: 1.55; color: #4b3a31; font-family: Arial, Helvetica, sans-serif; }
  .steps strong { color: #3B241C; }
  .url { margin-top: 14px; font-size: 11px; color: #9a8a7e; word-break: break-all; font-family: Arial, Helvetica, sans-serif; }
  .foot { margin-top: 18px; padding-top: 14px; border-top: 1px dashed #DCCDBB; font-size: 12px; color: #7a6a60; font-family: Arial, Helvetica, sans-serif; }
  @media print { html, body { background: #fff; } .sheet { padding: 0; min-height: auto; } .card { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="card">
      <div class="brand">${escapeHtml(cafeName)}</div>
      <h1>${escapeHtml(displayTableName(table))}</h1>
      <p class="sub">Scan to browse the menu, order &amp; pay</p>
      <div class="qr"><img id="qr" src="${objectUrl}" alt="QR code for ${escapeHtml(displayTableName(table))}" /></div>
      <p class="steps"><strong>Point your phone camera</strong> at the QR code to open the menu. No app or sign-up needed.</p>
      <p class="url">${escapeHtml(targetUrl)}</p>
      <div class="foot">Dine-In · Parcel available · Prices in INR</div>
    </div>
  </div>
  <script>
    (function () {
      var img = document.getElementById('qr');
      function go() { setTimeout(function () { window.focus(); window.print(); }, 200); }
      if (img && img.complete) go(); else if (img) img.addEventListener('load', go);
      window.addEventListener('afterprint', function () { setTimeout(function () { window.close(); }, 250); });
    })();
  </script>
</body>
</html>`);
      popup.document.close();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 120000);
    } catch (err) {
      popup.close();
      toast.error('Could not print QR code', getErrorMessage(err));
    } finally {
      setQrBusy(null);
    }
  };

  const activeCount = tables.filter((table) => table.isActive).length;
  const isLocalQr = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(qrBaseUrl);
  const previewUrl = qrTable ? `${qrBaseUrl}/order?table=${qrTable.number}` : '';

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Dine-in experience"
        title="Tables & QR codes"
        description="Give every table its own QR code. Guests scan, browse the menu and order straight from their phone."
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadTables(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
            <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
              Add table
            </Button>
          </>
        }
      />

      {!loading && !error ? (
        <div className="mb-5 space-y-2.5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-espresso/[0.07] bg-white px-4 py-3 text-xs text-coffee/55 shadow-card">
            <span>
              <strong className="font-semibold text-espresso">{tables.length}</strong> tables
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {activeCount} active
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-espresso/25" /> {tables.length - activeCount} disabled
            </span>
            <span className="ml-auto hidden min-w-0 max-w-full items-center gap-1.5 sm:inline-flex">
              <QrCode className="h-3.5 w-3.5 shrink-0 text-caramel-700" />
              <span className="text-coffee/45">QRs open</span>
              <code className="truncate rounded-md bg-cream px-2 py-0.5 text-[11px] font-semibold text-espresso">{qrBaseUrl}/order?table=N</code>
            </span>
          </div>
          {isLocalQr ? (
            <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[12px] leading-relaxed text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                QR codes currently point to a local address (<strong>{qrBaseUrl}</strong>), which only works on this computer. Set{' '}
                <code className="font-semibold">PUBLIC_APP_URL</code> in your server environment or the public base URL in Cafe Settings before printing codes for guests.
              </span>
            </p>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="space-y-4 rounded-3xl border border-espresso/[0.07] bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2">
                  <Skeleton className="h-3 w-14" />
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-[88px] w-[88px] rounded-2xl" />
              </div>
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorPanel title="Tables could not load" message={error} onRetry={() => void loadTables()} />
      ) : tables.length === 0 ? (
        <EmptyState
          icon={QrCode}
          title="No tables yet"
          description="Add your first table to generate a QR code that opens the menu with the table number already filled in."
          action={
            <Button size="sm" onClick={openCreate} leftIcon={<Plus className="h-3.5 w-3.5" />}>
              Add table
            </Button>
          }
          className="card-surface"
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {tables.map((table) => (
            <article
              key={table.id}
              className={cn(
                'flex flex-col rounded-3xl border border-espresso/[0.07] bg-white p-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift',
                !table.isActive && 'bg-white/65',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="eyebrow">Dine-in</p>
                  <h2 className="mt-1 font-display text-[30px] font-bold leading-none text-espresso">Table {table.number}</h2>
                  <p className="mt-1.5 truncate text-xs text-coffee/50">{table.label || 'No label'}</p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={table.isActive}
                      aria-label={`${table.isActive ? 'Disable' : 'Enable'} table ${table.number}`}
                      onClick={() => void toggleActive(table)}
                      disabled={togglingId !== null}
                      className={cn(
                        'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-wait disabled:opacity-60',
                        table.isActive ? 'bg-fresh' : 'bg-espresso/15',
                      )}
                    >
                      <span
                        className={cn(
                          'absolute top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-sm transition-all duration-200',
                          table.isActive ? 'left-[24px]' : 'left-1',
                        )}
                      >
                        {togglingId === table.id ? <Loader2 className="h-2.5 w-2.5 animate-spin text-espresso/60" /> : null}
                      </span>
                    </button>
                    <span className={cn('text-[11px] font-semibold', table.isActive ? 'text-emerald-700' : 'text-coffee/45')}>
                      {table.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setQrTable(table)}
                  aria-label={`Open QR code for table ${table.number}`}
                  title="View QR code"
                  className={cn(
                    'group relative h-[96px] w-[96px] shrink-0 overflow-hidden rounded-2xl border border-espresso/10 bg-porcelain p-1.5 transition hover:border-caramel hover:shadow-soft',
                    !table.isActive && 'opacity-45 grayscale',
                  )}
                >
                  <img
                    src={apiUrl(`/admin/tables/${table.id}/qr?format=png`)}
                    alt={`QR code for table ${table.number}`}
                    loading="lazy"
                    className="h-full w-full object-contain"
                  />
                  <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-espresso-950/0 opacity-0 transition group-hover:bg-espresso-950/45 group-hover:opacity-100">
                    <QrCode className="h-6 w-6 text-porcelain" />
                  </span>
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dashed border-espresso/10 pt-4">
                <Button variant="secondary" size="sm" onClick={() => setQrTable(table)} leftIcon={<QrCode className="h-3.5 w-3.5" />} className="flex-1">
                  QR &amp; Print
                </Button>
                <button
                  type="button"
                  onClick={() => openEdit(table)}
                  aria-label={`Edit table ${table.number}`}
                  title="Edit table"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-espresso transition hover:border-caramel hover:bg-caramel-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(table)}
                  aria-label={`Delete table ${table.number}`}
                  title="Delete table"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-espresso/10 bg-white text-coffee/50 transition hover:border-red-200 hover:bg-red-50 hover:text-tomato"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <TableFormModal open={formOpen} table={editing} onClose={() => { setFormOpen(false); setEditing(null); }} onSaved={handleSaved} />

      <Modal open={Boolean(qrTable)} onClose={() => setQrTable(null)} className="sm:max-w-lg" ariaLabel={qrTable ? `QR code for table ${qrTable.number}` : 'Table QR code'}>
        {qrTable ? (
          <>
            <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
              <p className="eyebrow">Scan to order</p>
              <h2 className="mt-1 font-display text-[28px] font-bold leading-tight text-espresso">{displayTableName(qrTable)}</h2>
              <p className="mt-1 text-xs text-coffee/50">Guests scan this code to open the menu with their table already selected.</p>
            </div>

            <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="relative mx-auto flex aspect-square w-full max-w-[300px] items-center justify-center overflow-hidden rounded-[26px] border border-espresso/10 bg-white p-4 shadow-soft">
                {!qrLoaded && !qrError ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="h-7 w-7 animate-spin text-caramel" />
                  </div>
                ) : null}
                {qrError ? (
                  <div className="px-6 text-center">
                    <AlertCircle className="mx-auto h-8 w-8 text-tomato" />
                    <p className="mt-2 text-sm font-semibold text-espresso">Could not load the QR preview</p>
                    <p className="mt-1 text-xs text-coffee/50">Check your connection, then close and open this dialog again.</p>
                  </div>
                ) : (
                  <img
                    src={apiUrl(`/admin/tables/${qrTable.id}/qr?format=png`)}
                    alt={`QR code for table ${qrTable.number}`}
                    onLoad={() => setQrLoaded(true)}
                    onError={() => setQrError(true)}
                    className={cn('h-full w-full object-contain transition-opacity duration-300', qrLoaded ? 'opacity-100' : 'opacity-0')}
                  />
                )}
              </div>

              <div className="mt-5 rounded-2xl border border-espresso/[0.07] bg-cream/50 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-coffee/40">QR destination</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-2.5 py-2 text-[11.5px] font-medium text-espresso">{previewUrl}</code>
                  <button
                    type="button"
                    onClick={() => void copyLink(qrTable)}
                    aria-label="Copy QR link"
                    title="Copy link"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-espresso/10 bg-white text-espresso transition hover:border-caramel"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
                {!qrTable.isActive ? (
                  <p className="mt-2 text-[11px] font-medium text-amber-800">This table is disabled. Enable it so guests can place dine-in orders from this QR.</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
              <Button
                onClick={() => void printQr(qrTable)}
                loading={qrBusy === 'print'}
                disabled={Boolean(qrBusy) || qrError}
                leftIcon={<Printer className="h-4 w-4" />}
              >
                Print QR
              </Button>
              <Button
                variant="secondary"
                onClick={() => void downloadQr(qrTable, 'png')}
                loading={qrBusy === 'download-png'}
                disabled={Boolean(qrBusy)}
                leftIcon={<Download className="h-4 w-4" />}
              >
                PNG
              </Button>
              <Button
                variant="secondary"
                onClick={() => void downloadQr(qrTable, 'svg')}
                loading={qrBusy === 'download-svg'}
                disabled={Boolean(qrBusy)}
                leftIcon={<Download className="h-4 w-4" />}
              >
                SVG
              </Button>
            </div>
          </>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this table?"
        description={
          deleteTarget
            ? `Table ${deleteTarget.number}${deleteTarget.label ? ` (${deleteTarget.label})` : ''} will be removed and its printed QR code will stop working. Past orders keep their table number.`
            : ''
        }
        confirmLabel="Delete table"
        cancelLabel="Keep table"
        danger
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </PageTransition>
  );
}
