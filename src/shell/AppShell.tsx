'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, Search, Sparkles } from 'lucide-react';
import { Sidebar, SidebarContent, Logo } from './Sidebar';
import { Notifications } from './Notifications';
import { AccountMenu } from './AccountMenu';
import { CommandPalette } from './CommandPalette';
import { Copilot } from './Copilot';
import { Toaster } from './Toaster';
import { navFor } from './nav';
import { isPublicRoute } from './publicRoutes';
import { RolePendingView } from '@/features/errors/ErrorViews';
import { useUi } from '@/state/ui';
import { useWorkspace } from '@/state/workspace';
import { Button, ConfirmDialog, IconButton, Kbd, Sheet, Skeleton, useMounted } from '@/ui';

function Topbar() {
  const ui = useUi();
  const pathname = usePathname();
  const { item, group } = navFor(pathname);

  return (
    <header data-shell className="sticky top-0 z-20 h-16 bg-canvas/85 backdrop-blur-md border-b border-line">
      <div className="h-full max-w-[1320px] mx-auto px-3 sm:px-6 lg:px-10 flex items-center gap-2 sm:gap-3">
        <IconButton label="Buka navigasi" className="lg:hidden -ml-1" onClick={() => ui.setMobileNavOpen(true)}>
          <Menu />
        </IconButton>
        <span className="lg:hidden">
          <Logo compact />
        </span>
        <nav aria-label="Breadcrumb" className="hidden lg:flex items-center gap-2 min-w-0 eyebrow !text-[10.5px]">
          {group?.label && (
            <>
              <span className="truncate text-ink-4">{group.label}</span>
              <span className="text-line-strong">/</span>
            </>
          )}
          <span className="text-brand-700 truncate">{item?.step ? `${item.step} · ` : ''}{item?.label ?? 'Nexora'}</span>
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => ui.setPaletteOpen(true)}
            className="hidden md:flex items-center gap-2 h-9 w-64 px-3 rounded-lg border border-line bg-surface shadow-xs text-[13px] text-ink-4 hover:border-line-strong hover:text-ink-3 transition-colors cursor-pointer"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Cari apa saja…</span>
            <Kbd>⌘K</Kbd>
          </button>
          <IconButton label="Cari (⌘K)" className="md:hidden" onClick={() => ui.setPaletteOpen(true)}>
            <Search />
          </IconButton>
          <span className="hidden sm:block">
            <Button
              variant="secondary"
              size="sm"
              icon={<Sparkles className="text-accent-600" />}
              onClick={() => ui.setCopilotOpen(true)}
              className="h-9 bg-cream/65 border-brand-200/80 text-brand-700 hover:bg-cream hover:border-brand-300"
            >
              Copilot
            </Button>
          </span>
          <IconButton label="Tax Copilot" className="sm:hidden" onClick={() => ui.setCopilotOpen(true)}>
            <Sparkles className="text-accent-600" />
          </IconButton>
          <Notifications />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat">
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-80" />
      </div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[104px] rounded-md" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-md" />
    </div>
  );
}

/**
 * Reloading the sample data drops every table. It used to run straight from a
 * 28px icon in the sidebar and from the command palette, with no question asked.
 */
function ResetDataDialog() {
  const ui = useUi();
  const ws = useWorkspace();
  return (
    <ConfirmDialog
      open={ui.resetOpen}
      onClose={() => ui.setResetOpen(false)}
      onConfirm={async () => {
        if (ws.isViewOnly) {
          ui.toast('Akun lihat-saja tidak dapat memuat ulang data contoh.', 'warning');
          return;
        }
        const ok = await ws.resetSampleData();
        ui.toast(ok ? 'Data contoh dimuat ulang ke kondisi awal.' : 'Gagal mereset database.', ok ? 'success' : 'danger');
      }}
      danger
      confirmLabel="Hapus & muat ulang"
      title="Muat ulang data contoh?"
      description="Semua perubahan di ruang kerja ini dihapus dan diganti dataset contoh: dokumen, keputusan kasus, rekonsiliasi, SPT, pembayaran, dan jejak audit. Tindakan ini tidak dapat dibatalkan."
    />
  );
}

/** What a member without a role may open: the group summary, as the waiting page tells them. */
const VIEW_ONLY_ROUTES = ['/overview'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const ui = useUi();
  const ws = useWorkspace();
  const pathname = usePathname();
  // Pages depend on the viewer's clock/time zone and on client-hydrated data,
  // so they render after mount; the shell itself is server-rendered.
  const mounted = useMounted();
  // The workspace refuses a view-only member's writes. Say so, rather than let
  // the screen that asked go on as if the change had been saved.
  const seenDenied = useRef(0);
  useEffect(() => {
    if (ws.deniedWrites > seenDenied.current) ui.toast('Akun lihat-saja: perubahan tidak disimpan.', 'warning');
    seenDenied.current = ws.deniedWrites;
  }, [ws.deniedWrites, ui]);
  // The welcome page and account pages stand on their own, without the workspace chrome.
  if (isPublicRoute(pathname)) return <>{children}</>;
  const rolePending = ws.isViewOnly && !VIEW_ONLY_ROUTES.some((r) => pathname === r || pathname?.startsWith(`${r}/`));
  return (
    <div className="min-h-screen lg:pl-[var(--sidebar-w)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[90] focus:bg-surface focus:px-3 focus:py-2 focus:rounded-lg focus:shadow-lg">
        Lewati ke konten
      </a>
      <Sidebar />
      <Topbar />
      <main id="main" className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
        {/* Wait for saved data too. Acting on the sample data while the real
            workspace was still loading wrote that sample back over it. */}
        {mounted && ws.hydrated ? (rolePending ? <RolePendingView /> : children) : <PageSkeleton />}
      </main>
      <Sheet open={ui.mobileNavOpen} onClose={() => ui.setMobileNavOpen(false)} side="left" width="max-w-[288px]" dark>
        <SidebarContent onNavigate={() => ui.setMobileNavOpen(false)} />
      </Sheet>
      <CommandPalette />
      <ResetDataDialog />
      <Copilot />
      <Toaster />
    </div>
  );
}
