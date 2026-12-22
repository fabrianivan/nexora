'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { CYCLE } from './nav';
import { useCycleStatus } from './cycle';

/** Previous / next step links at the bottom of each compliance-cycle page. */
export function CycleFooter({ current }: { current: string }) {
  const status = useCycleStatus();
  const idx = CYCLE.findIndex((c) => c.href === current);
  if (idx < 0) return null;
  const prev = CYCLE[idx - 1];
  const next = CYCLE[idx + 1];
  return (
    <nav data-no-print aria-label="Langkah siklus" className="mt-16 pt-6 border-t-2 border-brand-700 grid grid-cols-1 sm:grid-cols-2 gap-6">
      {prev ? (
        <Link href={prev.href} className="group rounded-xl border border-line bg-surface px-5 py-4 shadow-card hover:border-brand-300 transition-colors">
          <span className="eyebrow inline-flex items-center gap-1.5 text-brand-600"><ArrowLeft className="size-3" /> Langkah {prev.step}</span>
          <span className="block mt-1 font-serif text-[22px] text-ink group-hover:text-brand-700 transition-colors">{prev.label}</span>
        </Link>
      ) : <span />}
      {next && (
        <Link href={next.href} className="group rounded-xl border border-line bg-surface px-5 py-4 shadow-card hover:border-brand-300 transition-colors sm:text-right">
          <span className="eyebrow inline-flex items-center gap-1.5 text-accent-700">Langkah {next.step} <ArrowRight className="size-3" /></span>
          <span className="block mt-1 font-serif text-[22px] text-ink group-hover:text-brand-700 transition-colors">{next.label}</span>
          <span className="block text-xs text-ink-3 mt-0.5">{status[next.href]?.hint}</span>
        </Link>
      )}
    </nav>
  );
}
