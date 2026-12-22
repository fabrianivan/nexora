'use client';

import { useMemo } from 'react';
import { useWorkspace } from '@/state/workspace';
import { isCorrectionPending, isUnresolved } from '@/lib/compliance';
import { paymentStatus } from '@/lib/schedule';
import { CYCLE } from './nav';

export interface StepStatus {
  done: boolean;
  /** Short count shown in the sidebar (e.g. open items). */
  count?: number;
  tone?: 'danger' | 'warning' | 'neutral';
  hint: string;
}

/** Live status for each compliance-cycle step, scoped to the active entity. */
export function useCycleStatus(): Record<string, StepStatus> {
  const ws = useWorkspace();
  return useMemo(() => {
    // A member without a role has no entity in scope: no counts of an entity they cannot open.
    if (ws.isViewOnly) {
      return Object.fromEntries(CYCLE.map((c) => [c.href, { done: false, hint: 'Terbuka setelah peran Anda ditetapkan' } satisfies StepStatus]));
    }
    const id = ws.activeEntityId;
    const docs = ws.compliance.documents.filter((d) => d.doc.entityId === id);
    const pendingDocs = docs.filter((d) => d.status !== 'verified').length;
    const findings = ws.findings.filter((f) => f.entityId === id);
    const unresolved = findings.filter((f) => isUnresolved(ws.reviewOf(f.id).status));
    const critical = unresolved.filter((f) => f.severity === 'critical').length;
    const proposed = findings.filter((f) => ws.reviewOf(f.id).status === 'proposed').length;
    const reconItems = ws.calculationFor(id).items;
    const pendingCorrections = findings.filter((f) => isCorrectionPending(f, ws.reviewOf(f.id), reconItems)).length;
    const unpaid = ws.payments.filter((p) => p.entityId === id && p.status !== 'Dibayar');
    const overdue = unpaid.filter((p) => paymentStatus(p) === 'Terlambat').length;
    const ret = ws.returnFor(id).returnStatus;

    return {
      '/entities': { done: ws.entities.length > 0, hint: `${ws.entities.length} entitas terdaftar` },
      '/documents': {
        done: pendingDocs === 0,
        count: pendingDocs || undefined,
        tone: 'neutral',
        hint: pendingDocs ? `${pendingDocs} dokumen menunggu verifikasi` : 'Semua dokumen terverifikasi',
      },
      '/cases': {
        done: unresolved.length === 0,
        count: unresolved.length || undefined,
        tone: critical ? 'danger' : 'warning',
        hint: unresolved.length
          ? `${unresolved.length} kasus terbuka${critical ? ` (${critical} kritis)` : ''}${proposed ? `, ${proposed} menunggu checker` : ''}`
          : 'Semua kasus sudah diputuskan',
      },
      '/calculation': {
        done: pendingCorrections === 0,
        count: pendingCorrections || undefined,
        tone: 'warning',
        hint: pendingCorrections ? `${pendingCorrections} koreksi belum diterapkan` : 'Koreksi fiskal mutakhir',
      },
      '/tax-return': {
        done: ret === 'Approved' || ret === 'Ready',
        hint: ret === 'Approved' || ret === 'Ready' ? 'SPT disetujui checker' : ret === 'Review' ? 'Menunggu persetujuan checker' : 'Masih draf',
      },
      '/payments': {
        done: unpaid.length === 0,
        count: unpaid.length || undefined,
        tone: overdue ? 'danger' : 'neutral',
        hint: unpaid.length ? `${unpaid.length} kewajiban belum disetor${overdue ? `, ${overdue} terlambat` : ''}` : 'Semua kewajiban lunas',
      },
    };
  }, [ws]);
}

export interface NextStepInfo {
  /** The current step still has open work. */
  pending: boolean;
  label: string;
  next?: { href: string; label: string; step?: number; hint?: string };
}

/** What the user should do next on a cycle page: finish this step, or move on. */
export function useNextStep(current: string): NextStepInfo {
  const status = useCycleStatus();
  const idx = CYCLE.findIndex((c) => c.href === current);
  const st = status[current];
  const nextItem = idx >= 0 ? CYCLE[idx + 1] : undefined;
  const next = nextItem ? { href: nextItem.href, label: nextItem.label, step: nextItem.step, hint: status[nextItem.href]?.hint } : undefined;
  if (st && !st.done) return { pending: true, label: st.hint, next };
  return { pending: false, label: next ? `Langkah ini beres. Lanjut ke ${next.label}` : 'Siklus selesai untuk entitas ini', next };
}
