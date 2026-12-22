'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCheck, Download, FileSearch, FileText, History, ListChecks, MessageSquareText, Scale, Search, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import {
  RULES,
  applyCorrectionToItems,
  newCorrectionLine,
  canApprove,
  decide,
  groupRiskScore,
  isCorrectionPending,
  isCorrectionReflected,
  isUnresolved,
  markCorrectionApplied,
  removeFindingCorrections,
  riskBand,
  type RiskFinding,
} from '@/lib/compliance';
import { RECOMMENDATION_LABEL, type Investigation } from '@/lib/investigation';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { downloadFile, toCsv } from '@/lib/download';
import { dateTime, money, moneyCompact } from '@/lib/format';
import { toIdr } from '@/lib/fx';
import { CASE_QUESTIONS } from '@/shell/Copilot';
import {
  Badge,
  BandLead,
  Button,
  Callout,
  Card,
  ComplianceRing,
  EmptyState,
  Input,
  MetricBand,
  PageHeader,
  Tabs,
  cn,
} from '@/ui';
import { CycleFooter } from '@/shell/CycleFooter';
import { CycleNext } from '@/shell/CycleNext';
import { EntityName, ReviewBadge, ScopeToggle, SeverityBadge, useScopedIds, type Scope } from '../shared';
import { DecisionPanel } from './DecisionPanel';
import { DefenseDossierDialog } from './DefenseDossierDialog';
import { Evidence } from './Evidence';
import { InvestigationPanel } from './InvestigationPanel';
import { RupiahTrailCard } from './RupiahTrail';

type StatusTab = 'todo' | 'proposed' | 'done';
type PaneTab = 'evidence' | 'investigation' | 'history';

const CATEGORY_LABEL = { fraud: 'Fraud', compliance: 'Kepatuhan', cross_validation: 'Validasi silang' } as const;

function statusTab(status: string): StatusTab {
  return status === 'open' ? 'todo' : status === 'proposed' ? 'proposed' : 'done';
}

function CaseHistory({ finding }: { finding: RiskFinding }) {
  const ws = useWorkspace();
  const review = ws.reviewOf(finding.id);
  const inv = ws.compliance.investigations?.[finding.id];
  const events = [
    ...review.history.map((h) => ({ at: h.at, who: `${h.by}`, role: h.role, note: h.note ?? '' })),
    ...(inv ? [{ at: inv.at, who: 'Agen investigasi', role: inv.engine.label, note: `${inv.steps.length} langkah · saran: ${RECOMMENDATION_LABEL[inv.recommendation]}` }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (!events.length) return <EmptyState icon={<History />} title="Belum ada riwayat" description="Usulan, persetujuan, investigasi, dan koreksi tercatat di sini." />;
  return (
    <ol className="relative border-l border-line ml-1.5 space-y-3">
      {events.map((h, i) => (
        <li key={i} className="pl-4">
          <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-surface ring-2 ring-line-strong" />
          <div className="text-[13px] text-ink">
            <span className="font-medium">{h.who}</span> <span className="text-ink-3">· {h.role}</span>
          </div>
          <div className="text-xs text-ink-3">{dateTime(h.at)}</div>
          {h.note && <div className="text-[13px] text-ink-2 mt-0.5">{h.note}</div>}
        </li>
      ))}
    </ol>
  );
}

function CasePane({ finding }: { finding: RiskFinding }) {
  const ws = useWorkspace();
  const ui = useUi();
  const [tab, setTab] = useState<PaneTab>('evidence');
  const [dossierOpen, setDossierOpen] = useState(false);
  const review = ws.reviewOf(finding.id);
  const inv = ws.compliance.investigations?.[finding.id];
  useEffect(() => setTab('evidence'), [finding.id]);

  return (
    <Card>
      <div className="px-6 pt-5 pb-4 border-b border-line">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-ink-3"><EntityName id={finding.entityId} /></div>
            <h2 className="font-serif text-[28px] leading-8 text-ink mt-1">{finding.ruleName}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" icon={<FileText />} onClick={() => setDossierOpen(true)}>
              {finding.country === 'ID' ? 'Berkas SP2DK' : 'Berkas pembelaan'}
            </Button>
            <Button size="sm" icon={<MessageSquareText />} onClick={() => ui.askCopilot(CASE_QUESTIONS[0], { caseId: finding.id })}>
              Tanya Copilot
            </Button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <SeverityBadge severity={finding.severity} />
          <Badge>{CATEGORY_LABEL[finding.category]}</Badge>
          <ReviewBadge status={review.status} />
          <span className="text-xs text-ink-3" title="Urutan penanganan: tingkat temuan ditambah nilai dokumen. Bukan probabilitas fraud.">
            Prioritas <span className="text-ink font-medium num">{finding.score}</span>
          </span>
          {finding.amountAtRisk > 0 && <span className="text-xs text-ink-3">· nilai dokumen <span className="text-ink num">{money(finding.amountAtRisk, finding.country)}</span></span>}
        </div>
      </div>
      <div className="p-6 space-y-6">
        <DecisionPanel finding={finding} />
        <RupiahTrailCard finding={finding} />
        <div>
          <Tabs<PaneTab>
            className="mb-4"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'evidence', label: 'Bukti', icon: <FileSearch /> },
              { id: 'investigation', label: inv ? 'Investigasi AI' : 'Investigasi AI · belum', icon: <Sparkles /> },
              { id: 'history', label: 'Riwayat', icon: <History />, count: (review.history.length + (inv ? 1 : 0)) || undefined },
            ]}
          />
          {tab === 'evidence' && <Evidence finding={finding} />}
          {tab === 'investigation' && <InvestigationPanel finding={finding} />}
          {tab === 'history' && <CaseHistory finding={finding} />}
        </div>
      </div>
      <DefenseDossierDialog finding={finding} open={dossierOpen} onClose={() => setDossierOpen(false)} />
    </Card>
  );
}

export function CasesPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const params = useSearchParams();
  const [scope, setScope] = useState<Scope>(ws.isParentExec ? 'group' : 'entity');
  const ids = useScopedIds(scope);
  const paramId = params.get('f');
  // A stale or hand-edited ?tab= used to index a group that does not exist and crash the page.
  const tabParam = params.get('tab');
  const [tab, setTab] = useState<StatusTab>(tabParam === 'proposed' || tabParam === 'done' ? tabParam : 'todo');
  const [selectedId, setSelectedId] = useState<string | null>(paramId);
  const [rule, setRule] = useState('all');
  const [q, setQ] = useState('');
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);

  const all = useMemo(() => ws.findings.filter((f) => ids.includes(f.entityId) && ws.canAccess(f.entityId)), [ws, ids]);
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const visible = all
      .filter((f) => rule === 'all' || f.rule === rule)
      .filter((f) => !term || `${f.ruleName} ${f.evidence} ${f.explanation}`.toLowerCase().includes(term));
    return {
      todo: visible.filter((f) => ws.reviewOf(f.id).status === 'open'),
      proposed: visible.filter((f) => ws.reviewOf(f.id).status === 'proposed'),
      done: visible.filter((f) => !isUnresolved(ws.reviewOf(f.id).status)),
    };
  }, [all, rule, q, ws]);
  const list = groups[tab];

  // Arriving with ?f= (from a notification, the overview, or an old /risk link): open that case,
  // widening the scope if the case belongs to another entity.
  useEffect(() => {
    if (!paramId) return;
    const f = ws.findings.find((x) => x.id === paramId);
    if (!f) return;
    if (!ids.includes(f.entityId) && ws.canAccess(f.entityId)) setScope('group');
    setTab(statusTab(ws.reviewOf(paramId).status));
    setSelectedId(paramId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramId]);

  const selected = list.find((f) => f.id === selectedId) ?? list[0];

  const changeTab = (t: StatusTab) => {
    setTab(t);
    setSelectedId(null);
    router.replace(`/cases?tab=${t}`, { scroll: false });
  };

  const select = (id: string) => {
    setSelectedId(id);
    router.replace(`/cases?tab=${tab}&f=${encodeURIComponent(id)}`, { scroll: false });
  };

  const open = all.filter((f) => isUnresolved(ws.reviewOf(f.id).status));
  const proposedCount = all.filter((f) => ws.reviewOf(f.id).status === 'proposed').length;
  const critical = open.filter((f) => f.severity === 'critical').length;
  const exposure = open.reduce((s, f) => s + toIdr(f.amountAtRisk, f.country), 0);
  const correctionPending = (f: RiskFinding) => isCorrectionPending(f, ws.reviewOf(f.id), ws.calculationFor(f.entityId).items);
  const pendingCorrectionList = all.filter(correctionPending);
  const pendingCorrections = pendingCorrectionList.length;
  const uninvestigatedOpen = open.filter((f) => !ws.compliance.investigations?.[f.id]);
  const approvableList = all.filter((f) => canApprove(ws.reviewOf(f.id), ws.actor).ok);
  const score = groupRiskScore(all, ids, ws.compliance.reviews);
  const band = riskBand(score);
  const ruleOptions = Object.keys(RULES).filter((r) => all.some((f) => f.rule === r));

  const runBatchInvestigation = async () => {
    if (batchProgress || !uninvestigatedOpen.length) return;
    const targets = uninvestigatedOpen;
    setBatchProgress({ done: 0, total: targets.length });
    const documents = ws.compliance.documents.filter((d) => ws.canAccess(d.doc.entityId));
    const results: Record<string, Investigation> = {};
    let succeeded = 0;
    for (let i = 0; i < targets.length; i++) {
      const f = targets[i];
      const entityName = ws.entityById(f.entityId)?.legalName ?? f.entityId;
      try {
        const res = await fetch('/api/investigate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ finding: f, documents, entityName }),
        });
        if (res.ok) {
          results[f.id] = (await res.json()) as Investigation;
          succeeded++;
        }
      } catch {
        /* skip failed case */
      }
      setBatchProgress({ done: i + 1, total: targets.length });
    }
    if (succeeded > 0) {
      ws.updateCompliance((s) => ({ ...s, investigations: { ...(s.investigations ?? {}), ...results } }));
      ws.logAudit('BATCH_AI_INVESTIGATION', `${succeeded} kasus terbuka`, `Investigasi AI batch selesai untuk ${succeeded} dari ${targets.length} kasus.`);
      ui.toast(`Investigasi selesai untuk ${succeeded} kasus terbuka.`);
    } else {
      ui.toast('Investigasi batch gagal dijalankan.', 'danger');
    }
    setBatchProgress(null);
  };

  const batchApproveAll = () => {
    if (!approvableList.length) return;
    const updates: Record<string, ReturnType<typeof decide>> = {};
    for (const f of approvableList) {
      updates[f.id] = decide(ws.reviewOf(f.id), ws.actor, true, 'Disetujui melalui tinjauan batch checker.');
    }
    // A case ruled safe must not keep its correction in the reconciliation.
    const dismissed = approvableList.filter((f) => updates[f.id].status === 'dismissed');
    let reversed = 0;
    for (const entId of new Set(dismissed.map((f) => f.entityId))) {
      const calc = ws.calculationFor(entId);
      const res = removeFindingCorrections(calc.items, dismissed.filter((f) => f.entityId === entId));
      if (!res.removed.length) continue;
      ws.setCalculation(entId, { ...calc, items: res.items });
      reversed += res.removed.length;
    }
    ws.updateCompliance((s) => ({ ...s, reviews: { ...s.reviews, ...updates } }));
    ws.logAudit('BATCH_APPROVE_FINDINGS', `${approvableList.length} usulan kasus`, `Checker ${ws.persona.name} menyetujui ${approvableList.length} usulan maker.${reversed ? ` ${reversed} koreksi fiskal dari kasus yang dinyatakan aman dikeluarkan dari rekonsiliasi.` : ''}`);
    ui.toast(`${approvableList.length} usulan disetujui oleh checker.${reversed ? ` ${reversed} koreksi fiskal dikeluarkan dari rekonsiliasi.` : ''}`);
  };

  const applyAllConfirmedCorrections = () => {
    if (!pendingCorrectionList.length) return;
    const byEntity = new Map<string, RiskFinding[]>();
    for (const f of pendingCorrectionList) {
      byEntity.set(f.entityId, [...(byEntity.get(f.entityId) ?? []), f]);
    }
    const reviewUpdates: Record<string, ReturnType<typeof markCorrectionApplied>> = {};
    for (const [entId, listForEnt] of byEntity.entries()) {
      const calc = ws.calculationFor(entId);
      let items = calc.items;
      let mutated = false;
      for (const f of listForEnt) {
        if (!f.correction) continue;
        const marker = `[${f.id}]`;
        if (!isCorrectionReflected(items, f.correction, marker)) {
          const hasLine = items.some((i) => i.accountCode === f.correction!.accountCode);
          if (hasLine) {
            const res = applyCorrectionToItems(items, f.correction, marker, f.ruleName);
            items = res.items;
            mutated = mutated || res.changed;
          } else {
            // items.length keeps ids apart within one batch (two TBTS cases used to share one id).
            items = [...items, newCorrectionLine(`REC-${Date.now().toString(36).toUpperCase()}-${items.length}`, f.correction, marker, f.ruleName)];
            mutated = true;
          }
        }
        reviewUpdates[f.id] = markCorrectionApplied(ws.reviewOf(f.id), ws.actor, `Akun ${f.correction.accountCode} · +${money(f.correction.amount, f.country)}`);
      }
      if (mutated) ws.setCalculation(entId, { ...calc, items });
    }
    ws.updateCompliance((s) => ({ ...s, reviews: { ...s.reviews, ...reviewUpdates } }));
    ws.logAudit('BATCH_APPLY_CORRECTIONS', `${pendingCorrectionList.length} koreksi fiskal`, 'Seluruh koreksi dari kasus terkonfirmasi diterapkan ke rekonsiliasi.');
    ui.toast(`${pendingCorrectionList.length} koreksi diterapkan ke rekonsiliasi.`, 'success', { label: 'Buka rekonsiliasi', onClick: () => router.push('/calculation') });
  };

  const exportCasesCsv = () => {
    const rows = [
      ['id', 'entitas', 'aturan', 'tingkat', 'nilai', 'status', 'diputuskan_oleh'],
      ...all.map((f) => {
        const r = ws.reviewOf(f.id);
        return [f.id, ws.entityById(f.entityId)?.legalName ?? f.entityId, f.ruleName, f.severity, f.amountAtRisk, r.status, r.decidedBy ?? ''];
      }),
    ];
    downloadFile(`nexora-kasus-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows as (string | number)[][]), 'text/csv');
    ws.logAudit('EXPORT_CASES_CSV', `${all.length} kasus`, 'Daftar kasus diekspor ke CSV.');
    ui.toast(`${all.length} kasus diekspor ke CSV.`);
  };

  return (
    <div>
      <PageHeader
        next={<CycleNext current="/cases" />}
        eyebrow={<span>Langkah 3 dari 6 · Siklus kepatuhan</span>}
        title="Kasus"
        description={`Setiap temuan mesin aturan menjadi satu kasus: bukti per field, investigasi AI, keputusan maker-checker, dan dampaknya ke SPT. ${ws.compliance.documents.filter((d) => ids.includes(d.doc.entityId)).length} dokumen diperiksa${ws.zScoreReady ? '' : '; Z-score butuh ≥ 5 invoice'}.`}
        actions={
          <>
            {uninvestigatedOpen.length > 0 && (
              <Button
                variant="secondary"
                icon={<Sparkles className="text-brand-600" />}
                loading={Boolean(batchProgress)}
                onClick={() => void runBatchInvestigation()}
              >
                {batchProgress
                  ? `Menginvestigasi ${batchProgress.done}/${batchProgress.total}…`
                  : `Investigasi semua (${uninvestigatedOpen.length})`}
              </Button>
            )}
            <Button icon={<Download />} onClick={exportCasesCsv}>
              Ekspor kasus
            </Button>
            <Button variant="ghost" icon={<Sparkles className="text-brand-600" />} onClick={() => ui.askCopilot('Urutkan prioritas penanganan kasus terbuka kami, mulai dari yang kritis.')}>
              Prioritaskan dengan Copilot
            </Button>
          </>
        }
      />

      <MetricBand
        className="mb-6"
        label="Posisi kasus"
        lead={
          <BandLead
            eyebrow={scope === 'group' ? 'Skor kepatuhan grup' : 'Skor kepatuhan entitas'}
            title={`Risiko ${band.label.toLowerCase()}`}
            detail={`${open.length} kasus terbuka dari ${all.length} · nilai dokumen ${moneyCompact(exposure)}`}
            tone={band.tone === 'rose' ? 'danger' : band.tone === 'amber' ? 'warning' : 'success'}
            visual={<ComplianceRing value={score} tone={band.tone} size={80} label={`Skor kepatuhan ${score} dari 100`} />}
          />
        }
        metrics={[
          { label: 'Kasus terbuka', value: open.length, detail: `${critical} kritis · ${open.filter((f) => f.severity === 'high').length} tinggi`, icon: <ShieldCheck />, tone: critical ? 'danger' : undefined, onClick: () => changeTab('todo') },
          { label: 'Di checker', value: proposedCount, detail: 'Usulan maker menunggu persetujuan induk', icon: <UserCheck />, tone: proposedCount ? 'warning' : undefined, onClick: () => changeTab('proposed') },
          { label: 'Koreksi tertunda', value: pendingCorrections, detail: 'Dikonfirmasi, belum masuk rekonsiliasi', icon: <Scale />, tone: pendingCorrections ? 'brand' : undefined, onClick: () => changeTab('done') },
        ]}
      />

      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <Tabs<StatusTab>
          className="flex-1 min-w-[300px]"
          value={tab}
          onChange={changeTab}
          items={[
            { id: 'todo', label: 'Perlu keputusan', count: groups.todo.length },
            { id: 'proposed', label: 'Menunggu checker', count: groups.proposed.length },
            { id: 'done', label: 'Selesai', count: groups.done.length },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <ScopeToggle value={scope} onChange={setScope} />
          <select
            aria-label="Filter aturan"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            className="h-9 w-40 rounded-md border border-line-strong bg-surface px-2.5 text-[13px] text-ink-2 cursor-pointer"
          >
            <option value="all">Semua aturan</option>
            {ruleOptions.map((r) => <option key={r} value={r}>{RULES[r].name}</option>)}
          </select>
          <div className="w-48">
            <Input leading={<Search />} placeholder="Cari vendor, nomor…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari kasus" />
          </div>
        </div>
      </div>

      {tab === 'proposed' && approvableList.length >= 2 && (
        <Callout
          tone="brand"
          className="mb-4"
          icon={<CheckCheck />}
          title={`${approvableList.length} usulan siap disetujui sebagai checker`}
          action={
            <Button size="sm" variant="primary" icon={<CheckCheck />} onClick={batchApproveAll}>
              Setujui semua ({approvableList.length})
            </Button>
          }
        >
          Anda merupakan checker independen yang berwenang untuk seluruh usulan ini. Usulan yang Anda ajukan sendiri tetap dikecualikan.
        </Callout>
      )}

      {tab === 'done' && pendingCorrectionList.length >= 2 && (
        <Callout
          tone="brand"
          className="mb-4"
          icon={<Scale />}
          title={`${pendingCorrectionList.length} koreksi fiskal terkonfirmasi belum masuk rekonsiliasi`}
          action={
            <Button size="sm" variant="primary" icon={<Scale />} onClick={applyAllConfirmedCorrections}>
              Terapkan semua koreksi ({pendingCorrectionList.length})
            </Button>
          }
        >
          Terapkan seluruh koreksi positif sekaligus ke rekonsiliasi fiskal masing-masing entitas dengan jejak audit lengkap.
        </Callout>
      )}

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListChecks />}
            title={tab === 'todo' ? 'Tidak ada kasus yang perlu diputuskan' : tab === 'proposed' ? 'Tidak ada usulan yang menunggu' : 'Belum ada keputusan'}
            description={rule !== 'all' || q ? 'Ubah filter untuk melihat kasus lain.' : tab === 'todo' ? 'Semua kasus sudah diusulkan atau diputuskan.' : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] gap-4 items-start">
          <Card className="overflow-hidden lg:sticky lg:top-20">
            <ul className="divide-y divide-line max-h-[72vh] overflow-y-auto" role="listbox" aria-label="Daftar kasus">
              {list.map((f) => {
                const active = selected?.id === f.id;
                const investigated = Boolean(ws.compliance.investigations?.[f.id]);
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => select(f.id)}
                      className={cn(
                        'w-full text-left px-4 py-3.5 cursor-pointer transition border-l-[3px]',
                        active ? 'bg-cream/90 border-accent-600' : 'border-transparent hover:bg-subtle/70',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-ink truncate">{f.ruleName}</span>
                        <SeverityBadge severity={f.severity} />
                      </div>
                      <div className="mt-1 text-xs text-ink-3 truncate">{f.evidence.split('\n')[0]}</div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="text-ink-3 min-w-0 inline-flex items-center gap-1.5">
                          <EntityName id={f.entityId} short />
                          {investigated && <Sparkles className="size-3 text-brand-600 shrink-0" aria-label="Sudah diinvestigasi" />}
                        </span>
                        {correctionPending(f) ? (
                          <Badge tone="brand">Koreksi belum diterapkan</Badge>
                        ) : (
                          <span className="text-ink-2 num">{f.amountAtRisk ? money(f.amountAtRisk, f.country) : '—'}</span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          {selected && <CasePane finding={selected} />}
        </div>
      )}

      <CycleFooter current="/cases" />
    </div>
  );
}
