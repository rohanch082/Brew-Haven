import { Link } from 'react-router-dom';
import { cn } from '../../lib/format';

interface LogoProps {
  onDark?: boolean;
  to?: string;
  className?: string;
  imageUrl?: string | null;
  cafeName?: string;
  tagline?: string | null;
  compact?: boolean;
}

export function Logo({
  onDark = false,
  to = '/',
  className,
  imageUrl,
  cafeName = 'Brew Haven',
  tagline = 'Specialty Coffee & Kitchen',
  compact = false,
}: LogoProps) {
  return (
    <Link to={to} className={cn('group inline-flex items-center gap-3', className)} aria-label={`${cafeName} home`}>
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={`${cafeName} logo`}
          className="h-11 w-11 rounded-2xl object-cover shadow-soft ring-1 ring-caramel/30"
        />
      ) : (
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-caramel-300 via-caramel to-caramel-700 shadow-[0_8px_20px_-8px_rgba(197,139,85,0.8)] ring-1 ring-white/25 transition-transform duration-500 group-hover:-rotate-3">
          <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
            <path
              d="M12 21h20v8.2A8.8 8.8 0 0 1 23.2 38h-.4A8.8 8.8 0 0 1 14 29.2V21Z"
              fill="#FCFAF7"
              transform="translate(1 0)"
            />
            <path
              d="M33 23.5h2.2a4.7 4.7 0 0 1 0 9.4H33"
              fill="none"
              stroke="#FCFAF7"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M19 18.5c0-2.8 2.8-2.8 2.8-5.6M25.5 18.5c0-2.8 2.8-2.8 2.8-5.6"
              fill="none"
              stroke="#FBE7CF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path d="M13 41h21" stroke="#3B241C" strokeOpacity="0.55" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </span>
      )}
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'font-display text-[22px] font-bold tracking-[-0.01em] transition-colors',
            onDark ? 'text-porcelain' : 'text-espresso',
          )}
        >
          {cafeName}
        </span>
        {!compact && tagline ? (
          <span
            className={cn(
              'mt-1.5 text-[8px] font-semibold uppercase tracking-[0.28em]',
              onDark ? 'text-caramel-200/80' : 'text-caramel-700',
            )}
          >
            {tagline}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
