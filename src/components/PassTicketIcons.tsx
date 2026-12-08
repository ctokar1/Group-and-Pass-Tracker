import React from 'react';
import { Ticket } from 'lucide-react';

interface PassTicketIconsProps {
  passesUsed: number;
  maxPasses: number;
  size?: 'xs' | 'sm' | 'md';
  onLightSurface?: boolean;
  className?: string;
}

export const PassTicketIcons: React.FC<PassTicketIconsProps> = ({
  passesUsed,
  maxPasses,
  size = 'sm',
  onLightSurface = false,
  className = '',
}) => {
  const safeMax = Math.max(1, Math.min(10, Math.round(maxPasses)));
  const remaining = Math.max(0, safeMax - Math.max(0, Math.round(passesUsed)));
  const dense = safeMax > 6;

  const iconSizeClass =
    size === 'xs'
      ? dense
        ? 'w-3 h-3'
        : 'w-3.5 h-3.5'
      : size === 'md'
      ? dense
        ? 'w-4 h-4'
        : 'w-5 h-5 sm:w-6 sm:h-6'
      : dense
      ? 'w-4 h-4'
      : 'w-5 h-5';

  const gapClass =
    size === 'xs' ? 'gap-0.5' : size === 'md' ? 'gap-1.5' : dense ? 'gap-1' : 'gap-1.5';

  return (
    <span
      className={`inline-flex flex-wrap items-center ${gapClass} ${className}`}
      role="img"
      aria-label={`${remaining} of ${safeMax} pass tickets remaining`}
      title={`${remaining} of ${safeMax} pass tickets left`}
    >
      {Array.from({ length: safeMax }).map((_, idx) => {
        const available = idx < remaining;
        const toneClass = onLightSurface
          ? available
            ? 'text-slate-950 fill-slate-950/20'
            : 'text-slate-950/25'
          : available
          ? 'text-amber-400 fill-amber-400/20'
          : 'text-slate-600 opacity-35';

        return (
          <Ticket
            key={idx}
            aria-hidden="true"
            className={`${iconSizeClass} shrink-0 transition-colors ${toneClass}`}
          />
        );
      })}
    </span>
  );
};
