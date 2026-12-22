'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { cn } from './cn';

/* ==========================================================================
   Figures strip — the few numbers a module is accountable for, set like the
   key-figures line of an annual report: a heavy ink rule on top, hairline
   columns, serif figures, small-caps labels. No boxes, no dark slabs.
   ========================================================================== */

export type BandTone = 'danger' | 'warning' | 'success' | 'brand';
/** Kept for compatibility; both variants now render the same editorial strip. */
export type BandVariant = 'dark' | 'light';

export type BandMetric = {
  label: React.ReactNode;
  value: React.ReactNode;
  /** One line of context under the value. */
  detail?: React.ReactNode;
  icon?: React.ReactNode;
  /** Navigating cells render as links; `onClick` cells render as buttons. */
  href?: string;
  onClick?: () => void;
  /** Tints the value. Use only when the number itself carries the severity. */
  tone?: BandTone;
  /** For reference facts (an identifier, a currency) rather than figures. */
  compact?: boolean;
  /** Renders the value in the mono face — for tax IDs and document numbers. */
  mono?: boolean;
};

const VALUE_TONE: Record<BandTone, string> = {
  danger: 'text-danger-600',
  warning: 'text-warning-600',
  success: 'text-success-600',
  brand: 'text-brand-600',
};

const DOT_TONE: Record<BandTone, string> = {
  danger: 'bg-danger-500',
  warning: 'bg-warning-500',
  success: 'bg-success-500',
  brand: 'bg-brand-500',
};

/** Thin circular gauge with a serif figure. */
export function ComplianceRing({
  value,
  max = 100,
  tone,
  caption,
  label,
  size = 84,
}: {
  value: number;
  max?: number;
  tone: 'emerald' | 'amber' | 'rose';
  /** Small text under the number — defaults to `/ max`. */
  caption?: React.ReactNode;
  /** Accessible description of what the dial measures. */
  label?: string;
  size?: number;
}) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const offset = circumference - (pct / 100) * circumference;
  const stroke = {
    emerald: 'var(--color-success-500)',
    amber: 'var(--color-warning-500)',
    rose: 'var(--color-danger-500)',
  }[tone];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 96 96" className="size-full -rotate-90" role="img" aria-label={label ?? `${value} dari ${max}`}>
        <circle cx="48" cy="48" r={radius} fill="none" stroke="var(--color-line)" strokeWidth="4" />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="figure text-[28px] leading-none text-ink">{value}</span>
        <span className="mt-1 text-[10px] uppercase tracking-wider text-ink-4">{caption ?? `/ ${max}`}</span>
      </span>
    </div>
  );
}

/** The strip's left panel: what this module is looking at right now. */
export function BandLead({
  eyebrow,
  title,
  detail,
  visual,
  tone,
}: {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  /** A `ComplianceRing`, a flag, or an icon. */
  visual?: React.ReactNode;
  /** Shows a status dot before the title. */
  tone?: BandTone;
}) {
  return (
    <div className="flex h-full items-center gap-5 bg-subtle/45 px-5 py-5">
      {visual}
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <p className="mt-1 flex items-center gap-2 font-serif text-[22px] leading-7 text-ink">
          {tone && <span className={cn('size-2 shrink-0 rounded-full', DOT_TONE[tone])} />}
          <span className="min-w-0 truncate">{title}</span>
        </p>
        {detail && <p className="mt-1 text-[13px] leading-5 text-ink-3">{detail}</p>}
      </div>
    </div>
  );
}

/** Width of one character of a figure, in em. Tabular lining digits in the
    serif run close to half an em; the margin covers "Rp", signs and separators. */
const FIGURE_EM = 0.52;
const MONO_EM = 0.62;

function BandCell({ metric, cellClassName }: { metric: BandMetric; cellClassName?: string }) {
  const interactive = Boolean(metric.href || metric.onClick);
  const text = typeof metric.value === 'string' || typeof metric.value === 'number' ? String(metric.value) : '';
  // Fit the figure to its own column. 100cqw is the width of the wrapper below,
  // so a full Rupiah amount steps down instead of running into its neighbour.
  const fit = text
    ? `clamp(14px, ${(100 / (text.length * (metric.mono ? MONO_EM : FIGURE_EM))).toFixed(2)}cqw, 34px)`
    : undefined;
  const body = (
    <>
      {/* Labels wrap rather than truncate; the subgrid keeps the figures on a
          shared baseline even when one column needs a second line. */}
      <span className={cn('eyebrow block text-pretty', interactive && 'pr-5')}>{metric.label}</span>
      <span className="@container mt-1.5 block min-w-0">
        <span
          className={cn(
            'block',
            metric.compact
              ? 'text-[15px] leading-6 font-medium truncate'
              : cn('figure leading-[1.15]', fit ? 'whitespace-nowrap' : 'text-[30px]'),
            metric.mono && 'font-mono',
            metric.tone ? VALUE_TONE[metric.tone] : 'text-ink',
          )}
          style={!metric.compact && fit ? { fontSize: fit } : undefined}
        >
          {metric.value}
        </span>
      </span>
      {metric.detail && <span className="mt-1 line-clamp-2 text-xs leading-5 text-ink-3 [overflow-wrap:anywhere]">{metric.detail}</span>}
      {interactive && (
        <ArrowUpRight className="absolute right-4 top-5 size-3.5 text-ink-4 transition-all group-hover:text-brand-700 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      )}
    </>
  );

  const shell = cn(
    'group relative flex min-w-0 flex-col justify-start border-line px-5 py-5',
    interactive && 'text-left transition-colors hover:bg-cream/55',
    cellClassName,
  );

  if (metric.href) {
    return (
      <Link href={metric.href} className={shell}>
        {body}
      </Link>
    );
  }
  if (metric.onClick) {
    return (
      <button type="button" onClick={metric.onClick} className={shell}>
        {body}
      </button>
    );
  }
  return <div className={shell}>{body}</div>;
}

/* Breakpoints below are container widths, not viewport widths. The strip sits
   beside a 252px sidebar and inside a capped column, so the viewport says
   little about the room it has: at a 1024px window it gets under 700px.

   `side`  — strip width at which the lead moves beside the figures.
   `grid`  — columns of the figures, by the width left for them.
   `cell`  — each cell spans three subgrid rows (label, figure, detail), so a
             label that needs two lines never knocks its neighbours' figures
             out of line.
   `edges` — hairlines per cell; they change sides as the columns do. */
type BandLayout = { side: string; leadEdge: string; grid: string; cell: string; edges: string[] };

const STACKED: BandLayout = {
  side: '@min-[560px]:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]',
  leadEdge: 'border-b @min-[560px]:border-b-0 @min-[560px]:border-r',
  grid: '',
  cell: '',
  edges: [''],
};

const TWO: BandLayout = {
  side: '@min-[740px]:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]',
  leadEdge: 'border-b @min-[740px]:border-b-0 @min-[740px]:border-r',
  grid: '@min-[380px]:grid-cols-2',
  cell: '@min-[380px]:grid @min-[380px]:grid-cols-1 @min-[380px]:grid-rows-subgrid @min-[380px]:row-span-3 @min-[380px]:content-start',
  edges: ['', 'border-t @min-[380px]:border-t-0 @min-[380px]:border-l'],
};

const THREE: BandLayout = {
  side: '@min-[920px]:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]',
  leadEdge: 'border-b @min-[920px]:border-b-0 @min-[920px]:border-r',
  grid: '@min-[540px]:grid-cols-3',
  cell: '@min-[540px]:grid @min-[540px]:grid-cols-1 @min-[540px]:grid-rows-subgrid @min-[540px]:row-span-3 @min-[540px]:content-start',
  edges: [
    '',
    'border-t @min-[540px]:border-t-0 @min-[540px]:border-l',
    'border-t @min-[540px]:border-t-0 @min-[540px]:border-l',
  ],
};

// Four figures go 1 → 2×2 → 4 across, so each keeps room for a full amount.
const FOUR: BandLayout = {
  side: '@min-[1180px]:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]',
  leadEdge: 'border-b @min-[1180px]:border-b-0 @min-[1180px]:border-r',
  grid: '@min-[380px]:grid-cols-2 @min-[760px]:grid-cols-4',
  cell: '@min-[380px]:grid @min-[380px]:grid-cols-1 @min-[380px]:grid-rows-subgrid @min-[380px]:row-span-3 @min-[380px]:content-start',
  edges: [
    '',
    'border-t @min-[380px]:border-t-0 @min-[380px]:border-l',
    'border-t @min-[760px]:border-t-0 @min-[760px]:border-l',
    'border-t @min-[380px]:border-l @min-[760px]:border-t-0',
  ],
};

function layoutFor(count: number): BandLayout {
  if (count === 2) return TWO;
  if (count === 3) return THREE;
  if (count === 4) return FOUR;
  return STACKED;
}

export function MetricBand({
  label,
  lead,
  metrics,
  footnote,
  className,
}: {
  /** Accessible name for the region, e.g. "Posisi kepatuhan grup". */
  label: string;
  lead?: React.ReactNode;
  metrics: BandMetric[];
  /** Hairline strip under the metrics for provenance or an FX note. */
  footnote?: React.ReactNode;
  className?: string;
  /** Accepted for compatibility; ignored. */
  variant?: BandVariant;
}) {
  const layout = layoutFor(metrics.length);
  return (
    <section
      aria-label={label}
      className={cn('@container relative rounded-xl border border-line bg-surface shadow-card overflow-hidden', className)}
    >
      <div aria-hidden className="h-[3px] w-full bg-brand-700 flex">
        <span className="w-24 h-full bg-accent-500" />
      </div>
      <div className={cn('grid', lead ? layout.side : undefined)}>
        {lead && <div className={cn('grid border-line', layout.leadEdge)}>{lead}</div>}
        <div className="@container min-w-0">
          <div className={cn('grid', layout.grid)}>
            {metrics.map((m, i) => (
              <BandCell key={i} metric={m} cellClassName={cn(layout.cell, layout.edges[i] ?? 'border-t')} />
            ))}
          </div>
        </div>
      </div>
      {footnote && <div className="border-t border-line bg-subtle/50 px-5 py-2.5 text-[11px] text-ink-3">{footnote}</div>}
    </section>
  );
}
