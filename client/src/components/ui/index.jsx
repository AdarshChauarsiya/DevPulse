import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { cn, initials } from '../../lib/utils';
import { fileUrl } from '../../lib/api';

export function Button({ variant = 'primary', size = 'md', loading, className, children, icon: Icon, ...props }) {
  const variants = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm',
    secondary: 'bg-surface text-slate-700 border border-slate-300 hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
    warning: 'bg-amber-500 text-white hover:bg-amber-600',
  };
  const sizes = { sm: 'px-2.5 py-1.5 text-xs', md: 'px-3.5 py-2 text-sm', lg: 'px-5 py-2.5 text-sm' };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon && <Icon className="h-4 w-4" />}
      {children}
    </button>
  );
}

export const Badge = ({ className, children }) => (
  <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium', className)}>{children}</span>
);

export function Avatar({ user, size = 'md', className }) {
  const sizes = { xs: 'h-5 w-5 text-[9px]', sm: 'h-6 w-6 text-[10px]', md: 'h-8 w-8 text-xs', lg: 'h-12 w-12 text-base', xl: 'h-20 w-20 text-2xl' };
  if (!user) return <div className={cn('rounded-full border border-dashed border-slate-300 bg-slate-50', sizes[size], className)} title="Unassigned" />;
  const palette = ['bg-indigo-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-cyan-500', 'bg-violet-500'];
  const color = palette[(user.name || '').length % palette.length];
  return user.avatar ? (
    <img src={fileUrl(user.avatar)} alt={user.name} title={user.name} className={cn('shrink-0 rounded-full object-cover', sizes[size], className)} />
  ) : (
    <div title={user.name} className={cn('flex shrink-0 items-center justify-center rounded-full font-semibold text-white', color, sizes[size], className)}>
      {initials(user.name)}
    </div>
  );
}

export const Spinner = ({ className }) => (
  <div className={cn('flex items-center justify-center py-12', className)}>
    <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
  </div>
);

export const EmptyState = ({ icon: Icon = Inbox, title, description, action }) => (
  <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
    <div className="mb-3 rounded-full bg-slate-100 p-3">
      <Icon className="h-6 w-6 text-slate-400" />
    </div>
    <p className="font-medium text-slate-700">{title}</p>
    {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
    <div>
      <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
      {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const sizes = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-overlay p-4 pt-[6vh]" onMouseDown={onClose}>
      <div className={cn('w-full rounded-xl bg-surface shadow-xl', sizes[size])} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export const Field = ({ label, required, error, hint, children, className }) => (
  <div className={className}>
    {label && (
      <label className="label">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
    )}
    {children}
    {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
  </div>
);

export function Select({ options, placeholder, className, ...props }) {
  const entries = Array.isArray(options) ? options : Object.entries(options).map(([value, v]) => ({ value, label: typeof v === 'string' ? v : v.label }));
  return (
    <select className={cn('input pr-8', className)} {...props}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {entries.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Pagination({ page, pages, total, onChange }) {
  if (!pages || pages <= 1) return total ? <p className="px-4 py-3 text-xs text-slate-500">{total} result(s)</p> : null;
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm">
      <span className="text-xs text-slate-500">
        Page {page} of {pages} · {total} results
      </span>
      <div className="flex gap-1">
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onChange(page - 1)} />
        <Button variant="secondary" size="sm" icon={ChevronRight} disabled={page >= pages} onClick={() => onChange(page + 1)} />
      </div>
    </div>
  );
}

export const StatCard = ({ label, value, icon: Icon, tone = 'brand', hint, onClick }) => {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
    blue: 'bg-sky-50 text-sky-600',
    slate: 'bg-slate-100 text-slate-600',
  };
  return (
    <div className={cn('card flex items-center gap-4 p-4', onClick && 'cursor-pointer hover:border-brand-300')} onClick={onClick}>
      {Icon && (
        <div className={cn('rounded-lg p-2.5', tones[tone])}>
          <Icon className="h-5 w-5" />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-2xl font-semibold text-slate-900">{value ?? '—'}</p>
        <p className="text-xs leading-tight text-slate-500">{label}</p>
        {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
      </div>
    </div>
  );
};

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            '-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition',
            value === t.value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'
          )}
        >
          {t.label}
          {t.count != null && <span className={cn('rounded-full px-1.5 text-xs', value === t.value ? 'bg-brand-100' : 'bg-slate-100')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const ProgressBar = ({ value, className, color = 'bg-brand-500' }) => (
  <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-100', className)}>
    <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${Math.min(100, Math.max(0, value || 0))}%` }} />
  </div>
);

export function ConfirmModal({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', variant = 'danger', loading }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">{message}</p>
    </Modal>
  );
}
