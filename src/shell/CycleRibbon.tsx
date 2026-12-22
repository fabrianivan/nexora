'use client';

import React from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { cn } from '@/ui';
import { CYCLE } from './nav';
import { useCycleStatus } from './cycle';

/**
 * The compliance cycle as one horizontal line: what is done, where the team is now,
 * and what comes next. The first unfinished step carries the highlighter.
 */
export function CycleRibbon() {
  const status = useCycleStatus();
  const currentIdx = CYCLE.findIndex((c) => !status[c.href]?.done);
  return (
    <ol
      className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-px bg-line rounded-xl border border-line shadow-card overflow-hidden"
      aria-label="Siklus kepatuhan"
    >
      {CYCLE.map((step, i) => {
        const st = status[step.href];
        const done = Boolean(st?.done);
        const current = i === currentIdx;
        return (
          <li key={step.href} className={cn('bg-surface', current && 'bg-cream/90')}>
            <Link
              href={step.href}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'group block h-full px-4 py-4 border-t-[3px] transition-colors',
                done
                  ? 'border-success-500 hover:bg-success-50/40'
                  : current
                    ? 'border-accent-600 hover:bg-cream'
                    : 'border-transparent hover:bg-subtle/70',
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={cn(
                    'figure text-[30px] leading-none',
                    done ? 'text-success-600' : current ? 'text-brand-700' : 'text-ink-4',
                  )}
                >
                  {String(step.step).padStart(2, '0')}
                </span>
                {done ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-50 px-2 py-0.5 text-[10.5px] font-semibold text-success-700 ring-1 ring-inset ring-success-100">
                    <Check className="size-3" strokeWidth={2.75} /> Beres
                  </span>
                ) : current ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-cream">
                    Sekarang
                  </span>
                ) : null}
              </div>
              <div className="mt-2.5 text-[14px] font-semibold text-ink group-hover:text-brand-700 transition-colors">{step.label}</div>
              <div className={cn('mt-0.5 text-xs leading-snug', done ? 'text-ink-3' : st?.tone === 'danger' ? 'text-danger-600' : 'text-ink-2')}>{st?.hint}</div>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
