import React from 'react';
import { cn } from './cn';

export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'dark';

const TONES: Record<Tone, string> = {
  neutral: 'bg-muted/80 text-ink-2 ring-line',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200/80',
  success: 'bg-success-50 text-success-700 ring-success-100',
  warning: 'bg-warning-50 text-warning-700 ring-warning-100',
  danger: 'bg-danger-50 text-danger-700 ring-danger-100',
  dark: 'bg-brand-700 text-cream ring-brand-800',
};

const DOTS: Record<Tone, string> = {
  neutral: 'bg-ink-4',
  brand: 'bg-brand-600',
  success: 'bg-success-500',
  warning: 'bg-accent-600',
  danger: 'bg-danger-500',
  dark: 'bg-accent-400',
};

export function Badge({
  tone = 'neutral',
  dot,
  className,
  children,
  title,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 h-[22px] px-2 rounded-md text-[11.5px] font-medium ring-1 ring-inset whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} />}
      {children}
    </span>
  );
}

export function StatusDot({ tone = 'success', pulse }: { tone?: Tone; pulse?: boolean }) {
  return (
    <span className="relative inline-flex size-2">
      {pulse && <span className={cn('absolute inset-0 rounded-full animate-ping opacity-50', DOTS[tone])} />}
      <span className={cn('relative size-2 rounded-full', DOTS[tone])} />
    </span>
  );
}
