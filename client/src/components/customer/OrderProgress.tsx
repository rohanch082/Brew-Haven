import { motion } from 'framer-motion';
import { BellRing, Check, ChefHat, PackageCheck, ReceiptText, Sparkles, Utensils } from 'lucide-react';
import type { Order, OrderStatus } from '../../types';
import { cn } from '../../lib/format';

const STEP_ICONS = [ReceiptText, ChefHat, BellRing, Utensils];

function stepIndexFor(status: OrderStatus): number {
  switch (status) {
    case 'NEW':
      return 0;
    case 'PREPARING':
      return 1;
    case 'READY':
      return 2;
    case 'SERVED':
    case 'COLLECTED':
      return 3;
    default:
      return 0;
  }
}

export function OrderTimeline({ order }: { order: Order }) {
  if (order.status === 'CANCELLED') return null;

  const activeIndex = stepIndexFor(order.status);
  const finalLabel = order.orderType === 'DINE_IN' ? 'Served' : 'Collected';
  const finalHint = order.orderType === 'DINE_IN' ? 'At your table' : 'At the counter';
  const steps = [
    { label: 'Order Received', hint: 'We’ve got it' },
    { label: 'Preparing', hint: 'Freshly making' },
    { label: 'Ready', hint: 'Ready soon' },
    { label: finalLabel, hint: finalHint },
  ];
  const progressWidth = `${(activeIndex / (steps.length - 1)) * 75}%`;

  return (
    <div className="relative pt-1">
      <div className="absolute left-[12.5%] right-[12.5%] top-[22px] h-1 rounded-full bg-espresso/[0.08]" aria-hidden="true" />
      <motion.div
        className="absolute left-[12.5%] top-[22px] h-1 rounded-full bg-gradient-to-r from-caramel-300 to-caramel"
        initial={{ width: 0 }}
        animate={{ width: progressWidth }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden="true"
      />
      <ol className="relative grid grid-cols-4 gap-1" aria-label="Order progress">
        {steps.map((step, index) => {
          const Icon = index === 3 && order.orderType === 'PARCEL' ? PackageCheck : STEP_ICONS[index]!;
          const complete = index < activeIndex || (index === activeIndex && activeIndex === 3);
          const current = index === activeIndex && activeIndex < 3;
          const upcoming = index > activeIndex;
          return (
            <li key={step.label} className="flex flex-col items-center text-center">
              <motion.span
                initial={{ scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.08 * index, type: 'spring', stiffness: 360, damping: 24 }}
                className={cn(
                  'relative z-10 flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors',
                  complete && 'border-espresso bg-espresso text-cream shadow-soft',
                  current && 'border-caramel bg-caramel text-espresso-950 shadow-[0_10px_24px_-10px_rgba(197,139,85,0.9)]',
                  upcoming && 'border-espresso/10 bg-white text-coffee/35',
                )}
              >
                {complete ? (
                  <Check className="h-5 w-5" strokeWidth={3} />
                ) : (
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                )}
                {current ? (
                  <motion.span
                    className="absolute inset-0 -z-10 rounded-full bg-caramel/40"
                    animate={{ scale: [1, 1.55], opacity: [0.55, 0] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                  />
                ) : null}
              </motion.span>
              <p
                className={cn(
                  'mt-2.5 text-[11px] font-bold leading-tight sm:text-[13px]',
                  current ? 'text-espresso' : complete ? 'text-espresso/80' : 'text-coffee/40',
                )}
              >
                {step.label}
              </p>
              <p className={cn('mt-0.5 hidden text-[11px] sm:block', current ? 'text-caramel-700' : 'text-coffee/40')}>
                {step.hint}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function SuccessBadge({ compact = false }: { compact?: boolean }) {
  const sizeClass = compact ? 'h-20 w-20' : 'h-28 w-28';
  const checkClass = compact ? 'h-10 w-10' : 'h-14 w-14';
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', sizeClass)} aria-hidden="true">
      <motion.span
        className="absolute inset-0 rounded-full bg-caramel/25"
        animate={{ scale: [1, 1.35, 1], opacity: [0.65, 0, 0.65] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.span
        className="absolute -inset-2 rounded-full border border-caramel/30"
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1, duration: 0.6 }}
      />
      <motion.div
        initial={{ scale: 0.4, rotate: -18, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.05 }}
        className="relative flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-caramel-300 via-caramel to-caramel-700 shadow-[0_20px_45px_-18px_rgba(197,139,85,0.95)] ring-4 ring-porcelain"
      >
        <svg viewBox="0 0 56 56" className={checkClass} fill="none">
          <motion.path
            d="M14 29.5 24 39.5 43 18"
            stroke="#FCFAF7"
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 } as never}
            animate={{ pathLength: 1 } as never}
            transition={{ delay: 0.3, duration: 0.55, ease: 'easeOut' }}
          />
        </svg>
      </motion.div>
      <motion.span
        className="absolute -right-1 top-0 text-caramel-500"
        animate={{ y: [0, -5, 0], rotate: [0, 14, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Sparkles className="h-5 w-5" />
      </motion.span>
      <motion.span
        className="absolute bottom-1 -left-2 h-2 w-2 rounded-full bg-espresso/25"
        animate={{ y: [0, -7, 0], opacity: [0.4, 1, 0.4] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
      />
    </div>
  );
}
