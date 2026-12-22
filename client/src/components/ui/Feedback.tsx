import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Coffee, Loader2, type LucideIcon } from 'lucide-react';
import { cn, ORDER_STATUS_META, PAYMENT_RECORD_STATUS_META, PAYMENT_STATUS_META } from '../../lib/format';
import type { OrderPaymentStatus, OrderStatus, PaymentStatus } from '../../types';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />;
}

export function FullPageLoader({ label = 'Brewing your experience…' }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 bg-warm-radial px-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-espresso text-cream shadow-soft">
        <Loader2 className="h-6 w-6 animate-spin" />
      </span>
      <p className="text-sm font-medium text-coffee/60">{label}</p>
    </div>
  );
}

export function ImageWithFallback({
  src,
  alt,
  className,
  fallbackClassName,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (failed) {
    return (
      <div
        className={cn(
          'flex h-full w-full items-center justify-center bg-gradient-to-br from-caramel-100 via-cream to-espresso-100 text-caramel-700',
          className,
          fallbackClassName,
        )}
        role="img"
        aria-label={alt}
      >
        <Coffee className="h-10 w-10 opacity-60" strokeWidth={1.5} />
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} className={className} />;
}

export function VegBadge({ isVeg, withLabel = false, className }: { isVeg: boolean; withLabel?: boolean; className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1.5', className)}
      title={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
    >
      <span
        className={cn(
          'inline-flex h-[17px] w-[17px] items-center justify-center rounded-[4px] border-[1.6px] bg-white',
          isVeg ? 'border-fresh' : 'border-tomato',
        )}
      >
        <span className={cn('h-[7px] w-[7px] rounded-full', isVeg ? 'bg-fresh' : 'bg-tomato')} />
      </span>
      {withLabel ? <span className="text-xs font-medium text-coffee/60">{isVeg ? 'Veg' : 'Non-Veg'}</span> : null}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const meta = ORDER_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none',
        meta.badge,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
      {meta.label}
    </span>
  );
}

export function PaymentBadge({
  status,
  className,
  kind = 'order',
}: {
  status: OrderPaymentStatus | PaymentStatus;
  className?: string;
  kind?: 'order' | 'record';
}) {
  const meta =
    kind === 'order'
      ? PAYMENT_STATUS_META[status as OrderPaymentStatus]
      : PAYMENT_RECORD_STATUS_META[status as PaymentStatus];
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none',
        meta.badge,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  tone?: 'light' | 'dark';
}

export function EmptyState({ icon: Icon = Coffee, title, description, action, className, tone = 'light' }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'flex flex-col items-center justify-center rounded-3xl border border-dashed px-6 py-14 text-center',
        tone === 'dark' ? 'border-white/15 bg-white/[0.04]' : 'border-espresso/15 bg-white/70',
        className,
      )}
    >
      <span
        className={cn(
          'mb-4 flex h-14 w-14 items-center justify-center rounded-2xl',
          tone === 'dark' ? 'bg-white/10 text-caramel-200' : 'bg-caramel-50 text-caramel-700',
        )}
      >
        <Icon className="h-6 w-6" strokeWidth={1.7} />
      </span>
      <h3 className={cn('font-display text-xl font-semibold', tone === 'dark' ? 'text-porcelain' : 'text-espresso')}>{title}</h3>
      {description ? (
        <p className={cn('mt-2 max-w-md text-sm leading-relaxed', tone === 'dark' ? 'text-porcelain/60' : 'text-coffee/55')}>
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </motion.div>
  );
}

export function ErrorPanel({
  title = 'Something went wrong',
  message,
  onRetry,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-3xl border border-tomato/20 bg-red-50/60 px-6 py-12 text-center', className)}>
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-tomato">
        <AlertCircle className="h-6 w-6" />
      </span>
      <h3 className="font-display text-xl font-semibold text-espresso">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-coffee/60">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 rounded-xl bg-espresso px-4 py-2 text-sm font-semibold text-cream transition hover:bg-espresso-700"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
