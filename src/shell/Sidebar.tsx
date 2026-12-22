'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Check, Database, RotateCcw } from 'lucide-react';
import { NAV, CYCLE } from './nav';
import { useCycleStatus } from './cycle';
import { EntitySwitcher } from './EntitySwitcher';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { NexoraAppIcon, NexoraWordmark, StatusDot, cn, useMounted, type BrandVariant } from '@/ui';

export function Logo({
  className,
  compact,
  variant = 'color',
}: {
  className?: string;
  compact?: boolean;
  variant?: BrandVariant;
}) {
  if (compact) {
    return (
      <span className={cn('inline-flex items-center gap-2', className)}>
        <NexoraAppIcon className="size-7 rounded-[7px]" />
        <NexoraWordmark variant={variant} className="hidden sm:block h-[22px]" />
        <span className="sr-only">Nexora</span>
      </span>
    );
  }
  return (
    <span className={cn('inline-flex items-center', className)}>
      <NexoraWordmark variant={variant} className="h-[26px]" />
      <span className="sr-only">Nexora</span>
    </span>
  );
}

function timeAgo(iso: string | null) {
  if (!iso) return 'belum tersinkron';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'baru saja';
  if (s < 3600) return `${Math.round(s / 60)} mnt lalu`;
  return `${Math.round(s / 3600)} jam lalu`;
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const status = useCycleStatus();
  const ws = useWorkspace();
  const ui = useUi();
  const mounted = useMounted();

  return (
    <div className="surface-forest flex h-full flex-col text-nav-ink">
      <div className="h-16 px-5 flex items-center justify-between shrink-0">
        <Link href="/overview" onClick={onNavigate} className="rounded-md focus-visible:outline-accent-400">
          <Logo variant="inverted" />
        </Link>
        <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-accent-400 ring-1 ring-inset ring-white/[0.08]">
          Tax
        </span>
      </div>

      <div className="px-3 pb-3.5">
        <EntitySwitcher />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-6" aria-label="Navigasi utama">
        {NAV.map((group, gi) => (
          <div key={gi}>
            {group.label && (
              <div className="px-2.5 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-nav-ink-3">
                {group.label}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const st = status[item.href];
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      title={st?.hint ?? item.description}
                      className={cn(
                        'group relative flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13.5px] transition-colors',
                        active
                          ? 'bg-white/[0.11] text-cream font-medium shadow-[inset_0_0_0_1px_rgb(251_243_228/0.10)]'
                          : 'text-nav-ink-2 hover:text-cream hover:bg-white/[0.05]',
                      )}
                    >
                      {active && (
                        <span
                          aria-hidden
                          className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-accent-400 shadow-[0_0_10px_1px_rgb(245_165_36/0.55)]"
                        />
                      )}
                      {item.step ? (
                        <span
                          className={cn(
                            'size-5 shrink-0 rounded-full text-[11px] font-semibold flex items-center justify-center num transition-colors',
                            st?.done
                              ? 'bg-[#2f855a]/25 text-[#86efac] ring-1 ring-[#86efac]/30'
                              : active
                                ? 'bg-accent-400 text-brand-900'
                                : 'ring-1 ring-white/20 text-nav-ink-3 group-hover:text-cream group-hover:ring-white/35',
                          )}
                        >
                          {st?.done ? <Check className="size-3" strokeWidth={2.75} aria-label="Selesai" /> : item.step}
                        </span>
                      ) : (
                        <Icon className={cn('size-4 w-5 shrink-0', active ? 'text-accent-400' : 'text-nav-ink-3 group-hover:text-nav-ink-2')} />
                      )}
                      <span className="flex-1 truncate">{item.label}</span>
                      {st?.count ? (
                        <span
                          className={cn(
                            'min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center num',
                            st.tone === 'danger'
                              ? 'bg-[#c84532]/30 text-[#fecaca] ring-1 ring-[#f87171]/30'
                              : st.tone === 'warning'
                                ? 'bg-accent-400/20 text-accent-400 ring-1 ring-accent-400/30'
                                : 'bg-white/[0.08] text-nav-ink-2',
                          )}
                        >
                          {st.count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="px-3 pb-2.5">
        {(() => {
          const doneCount = CYCLE.filter((c) => status[c.href]?.done).length;
          const current = CYCLE.find((c) => !status[c.href]?.done) ?? CYCLE[CYCLE.length - 1];
          const pct = Math.round((doneCount / CYCLE.length) * 100);
          return (
            <Link
              href={current.href}
              onClick={onNavigate}
              className="block rounded-xl border border-white/[0.10] bg-white/[0.06] px-3.5 py-3 hover:bg-white/[0.10] transition-colors"
            >
              <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.11em]">
                <span className="text-nav-ink-3">Siklus TB 2026</span>
                <span className="text-accent-400 num">
                  {doneCount}/{CYCLE.length}
                </span>
              </div>
              <div className="mt-1 text-[12.5px] font-medium text-cream truncate">
                {doneCount === CYCLE.length ? 'Semua langkah selesai' : `Langkah ${current.step} dari ${CYCLE.length} · ${current.label}`}
              </div>
              <div
                className="mt-2.5 h-1.5 w-full rounded-full bg-white/[0.12] overflow-hidden"
                role="meter"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progres siklus kepatuhan"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-500',
                    doneCount === CYCLE.length ? 'bg-[#6ee7b7]' : 'bg-gradient-to-r from-accent-400 to-[#f9cf78]',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </Link>
          );
        })()}
      </div>

      <div className="px-3 py-3 border-t border-nav-line">
        <div className="px-2 flex items-center gap-2.5">
          <Database className="size-3.5 text-nav-ink-3 shrink-0" />
          <div className="min-w-0 flex-1 flex items-center gap-1.5 text-[11px] text-nav-ink-2">
            <StatusDot tone={ws.hydrated ? 'success' : 'warning'} />
            <span className="uppercase font-semibold tracking-wider text-cream">{ws.dbEngine}</span>
            <span className="text-nav-ink-3">·</span>
            <span className="truncate text-nav-ink-3">{mounted ? timeAgo(ws.lastSyncedAt) : '…'}</span>
          </div>
          <button
            type="button"
            title="Muat ulang data contoh"
            aria-label="Muat ulang data contoh"
            onClick={() => {
              ui.setMobileNavOpen(false);
              ui.setResetOpen(true);
            }}
            className="size-7 inline-flex items-center justify-center rounded-md text-nav-ink-3 hover:bg-white/[0.08] hover:text-cream cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden lg:block fixed inset-y-0 left-0 z-30 w-[var(--sidebar-w)] bg-nav border-r border-nav-line">
      <SidebarContent />
    </aside>
  );
}
