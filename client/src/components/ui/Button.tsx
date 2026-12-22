import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/format';

type ButtonVariant = 'primary' | 'caramel' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children?: ReactNode;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-espresso text-cream shadow-[0_12px_28px_-14px_rgba(59,36,28,0.9)] hover:bg-espresso-700',
  caramel: 'bg-caramel text-espresso-950 shadow-[0_12px_28px_-14px_rgba(197,139,85,0.95)] hover:bg-caramel-400',
  secondary: 'border border-espresso/10 bg-cream text-espresso hover:bg-caramel-100',
  outline: 'border border-espresso/20 bg-transparent text-espresso hover:bg-espresso/[0.06]',
  ghost: 'bg-transparent text-espresso hover:bg-espresso/[0.06]',
  danger: 'bg-tomato text-white shadow-[0_12px_28px_-14px_rgba(217,83,79,0.85)] hover:bg-red-600',
  success: 'bg-fresh text-white shadow-[0_12px_28px_-14px_rgba(76,149,108,0.9)] hover:bg-emerald-700',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 gap-1.5 rounded-xl px-3.5 text-[13px]',
  md: 'h-11 gap-2 rounded-xl px-5 text-sm',
  lg: 'h-[52px] gap-2.5 rounded-2xl px-6 text-[15px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  children,
  className,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <motion.button
      type={type}
      whileTap={disabled || loading ? undefined : { scale: 0.965 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-colors duration-200 disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </motion.button>
  );
}
