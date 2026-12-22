import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/format';

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-7 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-1 font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] text-espresso sm:text-[38px]">
          {title}
        </h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-relaxed text-coffee/55">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}

type Tone = 'espresso' | 'caramel' | 'green' | 'red' | 'blue';

const TONES: Record<Tone, { icon: string; glow: string }> = {
  espresso: { icon: 'bg-espresso text-cream', glow: 'from-espresso/[0.05]' },
  caramel: { icon: 'bg-caramel-50 text-caramel-700', glow: 'from-caramel/[0.08]' },
  green: { icon: 'bg-emerald-50 text-fresh', glow: 'from-emerald-500/[0.06]' },
  red: { icon: 'bg-red-50 text-tomato', glow: 'from-red-500/[0.06]' },
  blue: { icon: 'bg-sky-50 text-sky-700', glow: 'from-sky-500/[0.06]' },
};

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = 'caramel',
  hint,
  trend,
  index = 0,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone?: Tone;
  hint?: string;
  trend?: { value: number; label?: string };
  index?: number;
}) {
  const style = TONES[tone];
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-3xl border border-espresso/[0.07] bg-white p-5 shadow-card"
    >
      <div className={cn('pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br to-transparent blur-2xl', style.glow)} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-coffee/45">{label}</p>
          <p className="mt-2.5 truncate font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-espresso">{value}</p>
        </div>
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', style.icon)}>
          <Icon className="h-5 w-5" strokeWidth={2} />
        </span>
      </div>
      <div className="relative mt-3.5 flex min-h-[18px] flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]">
        {trend ? (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold',
              trend.value >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700',
            )}
          >
            {trend.value >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {trend.value >= 0 ? '+' : ''}
            {trend.value}%
          </span>
        ) : null}
        {hint ? <span className="text-coffee/45">{hint}</span> : null}
      </div>
    </motion.div>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn('card-surface overflow-hidden', className)}>
      {title || action ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-espresso/[0.07] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            {title ? <h2 className="font-display text-[22px] font-bold leading-tight text-espresso">{title}</h2> : null}
            {subtitle ? <p className="mt-0.5 text-xs text-coffee/50">{subtitle}</p> : null}
          </div>
          {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
        </div>
      ) : null}
      <div className={bodyClassName ?? 'p-5 sm:p-6'}>{children}</div>
    </section>
  );
}

export function AdminTableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, col) => (
            <div key={col} className="skeleton h-7 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}

export const inputClass = 'field-input h-11 rounded-xl py-0 text-sm';
