import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle } from 'lucide-react';
import { cn } from '../../lib/format';

interface FieldExtras {
  label?: string;
  error?: string;
  hint?: string;
  optional?: boolean;
}

export function FieldWrapper({
  id,
  label,
  error,
  hint,
  optional,
  children,
  className,
}: FieldExtras & { id: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={id} className="field-label">
          {label}
          {optional ? <span className="ml-1.5 text-xs font-normal text-coffee/40">Optional</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-tomato">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs leading-relaxed text-coffee/50">{hint}</p>
      ) : null}
    </div>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldExtras {
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export function Input({ label, error, hint, optional, leftIcon, rightSlot, className, id, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldWrapper id={inputId} label={label} error={error} hint={hint} optional={optional}>
      <div className="relative">
        {leftIcon ? (
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-coffee/40">{leftIcon}</span>
        ) : null}
        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          className={cn(
            'field-input',
            leftIcon && 'pl-11',
            rightSlot && 'pr-11',
            error && 'border-tomato/70 focus:border-tomato focus:ring-tomato/15',
            className,
          )}
          {...props}
        />
        {rightSlot ? <span className="absolute right-2 top-1/2 -translate-y-1/2">{rightSlot}</span> : null}
      </div>
    </FieldWrapper>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldExtras {}

export function Textarea({ label, error, hint, optional, className, id, rows = 3, ...props }: TextareaProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldWrapper id={inputId} label={label} error={error} hint={hint} optional={optional}>
      <textarea
        id={inputId}
        rows={rows}
        aria-invalid={Boolean(error)}
        className={cn('field-input resize-y leading-relaxed', error && 'border-tomato/70', className)}
        {...props}
      />
    </FieldWrapper>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldExtras {}

export function Select({ label, error, hint, optional, className, id, children, ...props }: SelectProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldWrapper id={inputId} label={label} error={error} hint={hint} optional={optional}>
      <select
        id={inputId}
        aria-invalid={Boolean(error)}
        className={cn('field-select', error && 'border-tomato/70', className)}
        {...props}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function Toggle({ checked, onChange, label, description, disabled, className }: ToggleProps) {
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      {label || description ? (
        <div className="min-w-0">
          {label ? <p className="text-sm font-semibold text-espresso">{label}</p> : null}
          {description ? <p className="mt-0.5 text-xs leading-relaxed text-coffee/55">{description}</p> : null}
        </div>
      ) : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label ?? 'Toggle'}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-espresso' : 'bg-espresso/15',
        )}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 650, damping: 36 }}
          className="absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm"
          style={{ left: checked ? 26 : 4 }}
        />
      </button>
    </div>
  );
}
