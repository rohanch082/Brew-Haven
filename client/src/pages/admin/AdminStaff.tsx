import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AdminTableSkeleton, PageHeader, Panel } from '../../components/admin/AdminUI';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorPanel, PageTransition } from '../../components/ui/Feedback';
import { Input, Select, Toggle } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatDate, formatDateTime, getInitials } from '../../lib/format';
import type { AdminStaff, Role } from '../../types';

function passwordProblem(value: string): string | null {
  if (value.length < 8) return 'Password must be at least 8 characters.';
  if (value.length > 100) return 'Password must be 100 characters or fewer.';
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value)) {
    return 'Use upper case, lower case and at least one number.';
  }
  return null;
}

function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide',
        role === 'ADMIN' ? 'border-caramel/40 bg-caramel-50 text-caramel-800' : 'border-espresso/10 bg-cream text-coffee/65',
      )}
    >
      {role === 'ADMIN' ? <ShieldCheck className="h-3 w-3" /> : null}
      {role === 'ADMIN' ? 'Admin' : 'Staff'}
    </span>
  );
}

function StaffFormModal({
  open,
  member,
  currentUserId,
  onClose,
  onSaved,
}: {
  open: boolean;
  member: AdminStaff | null;
  currentUserId: number | undefined;
  onClose: () => void;
  onSaved: (user: AdminStaff, created: boolean) => void;
}) {
  const toast = useToast();
  const isSelf = Boolean(member && member.id === currentUserId);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>('STAFF');
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(member?.name ?? '');
    setEmail(member?.email ?? '');
    setPassword('');
    setShowPassword(false);
    setRole(member?.role ?? 'STAFF');
    setIsActive(member?.isActive ?? true);
    setErrors({});
    setSaving(false);
  }, [open, member]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors: typeof errors = {};
    const trimmedName = name.trim();
    if (trimmedName.length < 2) nextErrors.name = 'Name must be at least 2 characters.';
    else if (trimmedName.length > 80) nextErrors.name = 'Name must be 80 characters or fewer.';
    if (!member) {
      if (!email.trim()) nextErrors.email = 'Email is required.';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
      const passwordError = passwordProblem(password);
      if (passwordError) nextErrors.password = passwordError;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      if (member) {
        const data = await api<{ user: AdminStaff }>(`/admin/staff/${member.id}`, {
          method: 'PUT',
          body: { name: trimmedName, role: isSelf ? member.role : role, isActive: isSelf ? member.isActive : isActive },
        });
        onSaved(data.user, false);
        toast.success('Account updated', `${data.user.name}'s access details were saved.`);
      } else {
        const data = await api<{ user: AdminStaff }>('/admin/staff', {
          method: 'POST',
          body: { name: trimmedName, email: email.trim().toLowerCase(), password, role },
        });
        onSaved(data.user, true);
        toast.success('Account created', `${data.user.name} can now sign in as ${data.user.role === 'ADMIN' ? 'an admin' : 'staff'}.`);
      }
      onClose();
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ form: message });
      toast.error('Could not save account', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => (saving ? undefined : onClose())} className="sm:max-w-lg" ariaLabel={member ? 'Edit team member' : 'Create staff account'}>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
          <p className="eyebrow">{member ? 'Edit access' : 'New account'}</p>
          <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">
            {member ? member.name : 'Create a team account'}
          </h2>
          <p className="mt-1 text-xs text-coffee/50">
            {member ? 'Update their name, role or whether they can sign in.' : 'Admins manage the cafe. Staff handle live orders, stock and counter sales.'}
          </p>
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {errors.form ? (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {errors.form}
            </div>
          ) : null}
          <div className="space-y-4">
            <Input
              label="Full name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setErrors((previous) => ({ ...previous, name: undefined, form: undefined }));
              }}
              placeholder="e.g. Meera Nair"
              error={errors.name}
              maxLength={80}
              autoComplete="off"
            />
            {member ? (
              <div>
                <p className="field-label">Email address</p>
                <div className="flex h-11 items-center rounded-xl border border-espresso/10 bg-cream/60 px-3.5 text-sm text-coffee/60">{member.email}</div>
                <p className="mt-1.5 text-[11px] text-coffee/40">Email addresses are fixed. Create a new account if this one needs a different email.</p>
              </div>
            ) : (
              <Input
                label="Email address"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setErrors((previous) => ({ ...previous, email: undefined, form: undefined }));
                }}
                placeholder="name@brewhaven.cafe"
                error={errors.email}
                autoComplete="off"
              />
            )}

            <Select
              label="Role"
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
              disabled={isSelf}
              hint={isSelf ? 'You cannot change your own role.' : role === 'ADMIN' ? 'Admins can see reports, money, settings and team accounts.' : 'Staff can manage live orders, stock availability and counter orders.'}
            >
              <option value="STAFF">Staff</option>
              <option value="ADMIN">Admin</option>
            </Select>

            {!member ? (
              <Input
                label="Temporary password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setErrors((previous) => ({ ...previous, password: undefined, form: undefined }));
                }}
                placeholder="Create a strong password"
                error={errors.password}
                hint="At least 8 characters with upper case, lower case and a number."
                autoComplete="new-password"
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-coffee/45 transition hover:bg-espresso/5 hover:text-espresso"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />
            ) : (
              <div className="rounded-2xl border border-espresso/[0.07] bg-cream/50 p-4">
                <Toggle
                  checked={isSelf ? true : isActive}
                  onChange={setIsActive}
                  disabled={isSelf}
                  label="Account is active"
                  description={isSelf ? 'You cannot deactivate your own account.' : 'Inactive accounts cannot sign in, and any open session ends immediately.'}
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} leftIcon={member ? <Pencil className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}>
            {saving ? 'Saving…' : member ? 'Save changes' : 'Create account'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({
  member,
  onClose,
}: {
  member: AdminStaff | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ newPassword?: string; confirmPassword?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!member) return;
    setNewPassword('');
    setConfirmPassword('');
    setShow(false);
    setErrors({});
    setSaving(false);
  }, [member]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!member || saving) return;
    const nextErrors: typeof errors = {};
    const problem = passwordProblem(newPassword);
    if (problem) nextErrors.newPassword = problem;
    if (!confirmPassword) nextErrors.confirmPassword = 'Re-enter the new password.';
    else if (confirmPassword !== newPassword) nextErrors.confirmPassword = 'Passwords do not match.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await api<{ ok: boolean; message: string }>(`/admin/staff/${member.id}/reset-password`, {
        method: 'POST',
        body: { newPassword },
      });
      toast.success('Password reset', `${member.name} must sign in again with the new password.`);
      onClose();
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ form: message });
      toast.error('Could not reset password', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={Boolean(member)} onClose={() => (saving ? undefined : onClose())} className="sm:max-w-md" ariaLabel="Reset password">
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
          <p className="eyebrow">Account security</p>
          <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">Reset password</h2>
          <p className="mt-1 text-xs text-coffee/50">
            Set a new password for <strong className="font-semibold text-espresso">{member?.name}</strong>. Their existing sessions will end.
          </p>
        </div>
        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {errors.form ? (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {errors.form}
            </div>
          ) : null}
          <div className="space-y-4">
            <Input
              label="New password"
              type={show ? 'text' : 'password'}
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setErrors((previous) => ({ ...previous, newPassword: undefined, form: undefined }));
              }}
              placeholder="Create a strong password"
              error={errors.newPassword}
              hint="At least 8 characters with upper case, lower case and a number."
              autoComplete="new-password"
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShow((value) => !value)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-coffee/45 transition hover:bg-espresso/5 hover:text-espresso"
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />
            <Input
              label="Confirm new password"
              type={show ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setErrors((previous) => ({ ...previous, confirmPassword: undefined, form: undefined }));
              }}
              placeholder="Re-enter the new password"
              error={errors.confirmPassword}
              autoComplete="new-password"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} leftIcon={<KeyRound className="h-4 w-4" />}>
            {saving ? 'Resetting…' : 'Reset password'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminStaff() {
  const toast = useToast();
  const { user: currentUser } = useAuth();
  const [staff, setStaff] = useState<AdminStaff[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminStaff | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminStaff | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ member: AdminStaff; nextActive: boolean } | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const loadStaff = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api<{ staff: AdminStaff[] }>('/admin/staff');
      setStaff(data.staff);
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (member: AdminStaff) => {
    setEditing(member);
    setFormOpen(true);
  };

  const handleSaved = (saved: AdminStaff, created: boolean) => {
    setStaff((previous) => (created ? [...previous, saved] : previous.map((member) => (member.id === saved.id ? saved : member))));
  };

  const confirmStatusChange = async () => {
    if (!statusTarget || statusBusy) return;
    const { member, nextActive } = statusTarget;
    setStatusBusy(true);
    setTogglingId(member.id);
    try {
      const data = await api<{ user: AdminStaff }>(`/admin/staff/${member.id}`, {
        method: 'PUT',
        body: { name: member.name, role: member.role, isActive: nextActive },
      });
      setStaff((previous) => previous.map((existing) => (existing.id === data.user.id ? data.user : existing)));
      toast.success(nextActive ? 'Account activated' : 'Account deactivated', nextActive ? `${data.user.name} can sign in again.` : `${data.user.name} can no longer sign in and any open session has ended.`);
      setStatusTarget(null);
    } catch (err) {
      toast.error('Could not update account', getErrorMessage(err));
    } finally {
      setStatusBusy(false);
      setTogglingId(null);
    }
  };

  const adminCount = staff.filter((member) => member.role === 'ADMIN').length;
  const activeCount = staff.filter((member) => member.isActive).length;

  return (
    <PageTransition>
      <PageHeader
        eyebrow="Team & permissions"
        title="Staff accounts"
        description="Invite the people who run the cafe, decide what each person can access, and switch accounts off the moment someone leaves."
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadStaff(true)} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
            <Button onClick={openCreate} leftIcon={<UserPlus className="h-4 w-4" />}>
              Add team member
            </Button>
          </>
        }
      />

      {!loading && !error ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-espresso/[0.07] bg-white px-4 py-3 text-xs text-coffee/55 shadow-card">
          <span>
            <strong className="font-semibold text-espresso">{staff.length}</strong> accounts
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-caramel-700" /> {adminCount} admin{adminCount === 1 ? '' : 's'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-fresh" /> {activeCount} active
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-espresso/25" /> {staff.length - activeCount} deactivated
          </span>
          <span className="ml-auto hidden text-[11px] text-coffee/40 md:inline">Admins see everything. Staff see orders, stock and counter POS.</span>
        </div>
      ) : null}

      {loading ? (
        <div className="card-surface">
          <AdminTableSkeleton rows={5} cols={5} />
        </div>
      ) : error ? (
        <ErrorPanel title="Team accounts could not load" message={error} onRetry={() => void loadStaff()} />
      ) : staff.length === 0 ? (
        <EmptyState icon={Users} title="No team accounts yet" description="Create the first staff account so your team can sign in." className="card-surface" action={<Button size="sm" onClick={openCreate} leftIcon={<UserPlus className="h-3.5 w-3.5" />}>Add team member</Button>} />
      ) : (
        <Panel bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[880px]">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th>Added</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => {
                  const isSelf = member.id === currentUser?.id;
                  return (
                    <tr key={member.id} className={cn(!member.isActive && 'bg-cream/30')}>
                      <td>
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-bold',
                              member.role === 'ADMIN' ? 'bg-espresso text-cream' : 'bg-caramel-100 text-caramel-800',
                              !member.isActive && 'opacity-50 grayscale',
                            )}
                          >
                            {getInitials(member.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-espresso">
                              {member.name}
                              {isSelf ? (
                                <span className="rounded-full bg-caramel-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-caramel-800">You</span>
                              ) : null}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-coffee/50">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={member.role} />
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={member.isActive}
                            aria-label={`${member.isActive ? 'Deactivate' : 'Activate'} ${member.name}`}
                            title={isSelf ? 'You cannot deactivate your own account' : member.isActive ? 'Deactivate account' : 'Activate account'}
                            disabled={isSelf || togglingId !== null}
                            onClick={() => setStatusTarget({ member, nextActive: !member.isActive })}
                            className={cn(
                              'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50',
                              member.isActive ? 'bg-fresh' : 'bg-espresso/15',
                            )}
                          >
                            <span
                              className={cn(
                                'absolute top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-sm transition-all duration-200',
                                member.isActive ? 'left-[24px]' : 'left-1',
                              )}
                            >
                              {togglingId === member.id ? <Loader2 className="h-2.5 w-2.5 animate-spin text-espresso/60" /> : null}
                            </span>
                          </button>
                          <span className={cn('text-[11px] font-semibold', member.isActive ? 'text-emerald-700' : 'text-coffee/45')}>
                            {member.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-xs text-coffee/55">{member.lastLoginAt ? formatDateTime(member.lastLoginAt) : 'Never'}</td>
                      <td className="whitespace-nowrap text-xs text-coffee/55">{formatDate(member.createdAt)}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(member)}
                            aria-label={`Edit ${member.name}`}
                            title="Edit account"
                            className="flex h-9 items-center gap-1.5 rounded-xl border border-espresso/10 bg-white px-3 text-xs font-semibold text-espresso transition hover:border-caramel hover:bg-caramel-50"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setResetTarget(member)}
                            disabled={isSelf}
                            aria-label={`Reset password for ${member.name}`}
                            title={isSelf ? 'You cannot reset your own password from this screen' : 'Reset password'}
                            className="flex h-9 items-center gap-1.5 rounded-xl border border-espresso/10 bg-white px-3 text-xs font-semibold text-espresso transition hover:border-caramel hover:bg-caramel-50 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-espresso/10 disabled:hover:bg-white"
                          >
                            <KeyRound className="h-3.5 w-3.5" /> Reset password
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

      <StaffFormModal
        open={formOpen}
        member={editing}
        currentUserId={currentUser?.id}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <ResetPasswordModal member={resetTarget} onClose={() => setResetTarget(null)} />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.nextActive ? 'Activate this account?' : 'Deactivate this account?'}
        description={
          statusTarget
            ? statusTarget.nextActive
              ? `${statusTarget.member.name} will be able to sign in again with their existing password.`
              : `${statusTarget.member.name} will no longer be able to sign in. If they are signed in now, their session will end immediately. You can reactivate them at any time.`
            : ''
        }
        confirmLabel={statusTarget?.nextActive ? 'Activate account' : 'Deactivate account'}
        cancelLabel="Keep as is"
        danger={!statusTarget?.nextActive}
        loading={statusBusy}
        onClose={() => setStatusTarget(null)}
        onConfirm={() => void confirmStatusChange()}
      />
    </PageTransition>
  );
}
