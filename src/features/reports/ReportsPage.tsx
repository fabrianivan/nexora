'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Download, FileBarChart2, FileText, Globe2, History, Lock, Printer, Search, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { computeCit, RETURN_FORM } from '@/lib/cit';
import { entityRiskScore, groupRiskScore, isUnresolved, riskBand } from '@/lib/compliance';
import { RECOMMENDATION_LABEL } from '@/lib/investigation';
import { computeGroupTaxConsolidation } from '@/lib/smartCompute';
import { downloadFile, toCsv } from '@/lib/download';
import { dateShort, money, moneyCompact, pct } from '@/lib/format';
import { FX_NOTE, toIdr } from '@/lib/fx';
import { paymentStatus } from '@/lib/schedule';
import { Badge, BandLead, BarList, Button, Callout, Card, CardBody, CardHeader, ComplianceRing, EmptyState, Input, MetricBand, PageHeader, Segmented, Select, Table, TD, TH, THead, TR, Tabs, cn } from '@/ui';
import { ReviewBadge, SeverityBadge } from '../shared';

type Tab = 'summary' | 'board' | 'audit';
type AuditCategory = 'all' | 'decisions' | 'documents' | 'payments' | 'security';

function auditDigest(entries: { timestamp: string; actor: string; action: string; target: string }[]): string {
  let hash = 2166136261;
  for (const e of entries) {
    const s = `${e.timestamp}|${e.actor}|${e.action}|${e.target}`;
    for (let i = 0; i < s.length; i++) {
      hash ^= s.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function matchesAuditCategory(action: string, cat: AuditCategory): boolean {
  if (cat === 'all') return true;
  if (cat === 'decisions') return /FINDING|TAX_RETURN|FISCAL|FACILITY|INVESTIGATION|DEFENSE/.test(action);
  if (cat === 'documents') return /DOCUMENT|IMPORT|SCAN/.test(action);
  if (cat === 'payments') return /PAYMENT|BILLING|LIABILITY|INSTALMENT|WHT|VAT/.test(action);
  return /ROLE|MEMBER|REVEAL|PERSONA|SIGN|INVITE|OWNER|SHAREHOLDER|PARTY/.test(action);
}

function ExecutiveSummary({ onOpenAudit }: { onOpenAudit: () => void }) {
  const ws = useWorkspace();
  const router = useRouter();
  const e = ws.activeEntity;
  const country = e.countryCode;
  const findings = ws.findings.filter((f) => f.entityId === e.id);
  const unresolved = findings.filter((f) => isUnresolved(ws.reviewOf(f.id).status));
  const confirmed = findings.filter((f) => ws.reviewOf(f.id).status === 'confirmed');
  const dismissed = findings.filter((f) => ws.reviewOf(f.id).status === 'dismissed');
  const calc = ws.calculationFor(e.id);
  const cit = computeCit(calc.items, country, calc.apply31EFacility, calc.credits ?? []);
  const ret = ws.returnFor(e.id);
  const score = entityRiskScore(findings, ws.compliance.reviews);
  const band = riskBand(score);
  const pays = ws.payments.filter((p) => p.entityId === e.id);
  const unpaid = pays.filter((p) => p.status !== 'Dibayar');
  const late = unpaid.filter((p) => paymentStatus(p) === 'Terlambat');
  const prevented = confirmed.reduce((s, f) => s + (f.correction ? f.taxImpact : 0) + (f.rule === 'TBTS' || f.rule === 'MISSING_TRADER' ? ws.compliance.documents.find((d) => d.doc.id === f.documentIds[0])?.doc.taxAmount.value ?? 0 : 0), 0);
  const form = RETURN_FORM[country];

  return (
    <div className="space-y-6">
      <MetricBand
        label="Ringkasan eksekutif"
        lead={
          <BandLead
            eyebrow="Skor kepatuhan"
            title={`Risiko ${band.label.toLowerCase()}`}
            detail={`${e.flag} ${e.legalName}`}
            tone={band.tone === 'rose' ? 'danger' : band.tone === 'amber' ? 'warning' : 'success'}
            visual={<ComplianceRing value={score} tone={band.tone} label={`Skor kepatuhan ${score} dari 100`} />}
          />
        }
        metrics={[
          {
            label: 'Pajak terutang tahun berjalan',
            value: money(cit.taxDue, country),
            detail: `${form.short}: ${ret.returnStatus === 'Draft' ? 'draf' : ret.returnStatus === 'Review' ? 'review checker' : 'disetujui'}`,
          },
          {
            label: 'Kerugian/risiko dicegah',
            value: money(prevented, country),
            detail: 'Kredit pajak diblokir + koreksi atas temuan dikonfirmasi',
            tone: prevented > 0 ? 'success' : undefined,
          },
          {
            label: 'Kewajiban belum disetor',
            value: unpaid.length,
            detail: late.length ? `${late.length} terlambat` : 'Tidak ada yang terlambat',
            tone: late.length ? 'danger' : undefined,
          },
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-6 items-start">
        <Card>
          <CardHeader title={`Laporan kepatuhan pajak — ${e.legalName}`} description={`Tahun buku 2026 · dibuat ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} oleh ${ws.persona.name}`} />
          <CardBody className="space-y-5 text-[13px] leading-relaxed text-ink-2">
            <section>
              <h3 className="font-serif text-[18px] text-ink mb-1">1. Posisi perpajakan</h3>
              <p>
                Laba komersial sebesar <strong className="text-ink">{money(cit.commercialProfit, country)}</strong> disesuaikan dengan koreksi positif{' '}
                <strong className="text-ink">{money(cit.positive, country)}</strong> dan koreksi negatif <strong className="text-ink">{money(cit.negative, country)}</strong>, menghasilkan
                penghasilan kena pajak <strong className="text-ink">{money(cit.taxableIncome, country)}</strong>. Pajak terutang <strong className="text-ink">{money(cit.taxDue, country)}</strong>
                {cit.facilityApplied ? ' setelah fasilitas tarif' : ''}; setelah kredit pajak {money(cit.credits, country)}, posisi akhir{' '}
                <strong className="text-ink">{cit.payable ? `kurang bayar ${money(cit.payable, country)}` : `lebih bayar ${money(cit.overpaid, country)}`}</strong>.
              </p>
            </section>
            <section>
              <h3 className="font-serif text-[18px] text-ink mb-1">2. Kasus risiko & fraud</h3>
              <p>
                Mesin risiko memeriksa {ws.compliance.documents.filter((d) => d.doc.entityId === e.id).length} dokumen dan membuka {findings.length} kasus: {confirmed.length} dikonfirmasi,{' '}
                {dismissed.length} ditolak setelah review, dan {unresolved.length} masih terbuka. Seluruh keputusan melalui pemisahan maker-checker.
              </p>
              {findings.length > 0 && (
                <div className="mt-3 rounded-lg border border-line overflow-hidden">
                  <Table>
                    <THead>
                      <tr>
                        <TH>Kasus</TH>
                        <TH>Tingkat</TH>
                        <TH align="right">Nilai</TH>
                        <TH>Status</TH>
                      </tr>
                    </THead>
                    <tbody>
                      {findings.map((f) => (
                        <TR key={f.id} onClick={() => router.push(`/cases?f=${encodeURIComponent(f.id)}`)}>
                          <TD className="text-ink">
                            <div className="font-medium">{f.ruleName}</div>
                            <div className="text-xs text-ink-3 truncate max-w-[220px]">{f.evidence.split('\n')[0]}</div>
                          </TD>
                          <TD><SeverityBadge severity={f.severity} /></TD>
                          <TD align="right">{f.amountAtRisk ? money(f.amountAtRisk, country) : '—'}</TD>
                          <TD><ReviewBadge status={ws.reviewOf(f.id).status} /></TD>
                        </TR>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            </section>
            <section>
              <h3 className="font-serif text-[18px] text-ink mb-1">3. Pelaporan & pembayaran</h3>
              <p>
                {form.name} berstatus <strong className="text-ink">{ret.returnStatus}</strong>
                {ret.approver ? `, disetujui ${ret.approver.name}` : ''}. Batas lapor {dateShort(form.deadline)}. Terdapat {unpaid.length} kewajiban belum disetor
                {late.length ? `, termasuk ${late.length} yang melewati jatuh tempo` : ''}.
              </p>
            </section>
            <section>
              <h3 className="font-serif text-[18px] text-ink mb-1">4. Rekomendasi</h3>
              <ul className="list-disc pl-5 space-y-1">
                {unresolved.some((f) => f.severity === 'critical') && <li>Putuskan kasus kritis sebelum pengajuan SPT dan tahan pengkreditan pajak masukan terkait.</li>}
                {unresolved.length > 0 && <li>Selesaikan {unresolved.length} kasus terbuka melalui review maker-checker.</li>}
                {late.length > 0 && <li>Setor kewajiban terlambat segera untuk menghentikan akumulasi sanksi bunga.</li>}
                {ret.returnStatus !== 'Approved' && ret.returnStatus !== 'Ready' && <li>Ajukan dan setujui {form.short} setelah rekonsiliasi final.</li>}
                {unresolved.length === 0 && late.length === 0 && <li>Pertahankan pemindaian dokumen bulanan dan review berkala.</li>}
              </ul>
            </section>
          </CardBody>
        </Card>

        <Card className="print:hidden">
          <CardHeader title="Jejak audit terbaru" description="Aktivitas terbaru · hanya-tambah" />
          <CardBody className="space-y-4">
            <ul className="divide-y divide-line border-t border-line">
              {ws.auditLogs.slice(0, 6).map((l) => (
                <li key={l.id} className="py-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink truncate">{l.actor}</span>
                    <span className="text-ink-4 shrink-0">{l.timestamp.split(' ')[1] ?? l.timestamp}</span>
                  </div>
                  <div className="text-[13px] font-medium text-ink mt-0.5 truncate">{l.target}</div>
                  <div className="text-xs text-ink-3 line-clamp-1">{l.action} · {l.details}</div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onOpenAudit}
              className="text-[13px] font-medium text-brand-700 hover:underline cursor-pointer"
            >
              Buka jejak audit lengkap →
            </button>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function GroupBoardReport() {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const entities = ws.accessibleEntities;
  const ids = entities.map((e) => e.id);
  const findings = ws.findings.filter((f) => ids.includes(f.entityId));
  const groupScore = groupRiskScore(findings, ids, ws.compliance.reviews);
  const band = riskBand(groupScore);

  const consolidation = useMemo(
    () =>
      computeGroupTaxConsolidation(
        entities.map((e) => {
          const c = ws.calculationFor(e.id);
          return {
            entityId: e.id,
            legalName: e.legalName,
            flag: e.flag,
            country: e.countryCode,
            items: c.items,
            applyFacility: c.apply31EFacility,
            credits: c.credits ?? [],
          };
        }),
      ),
    [entities, ws],
  );

  const entityRows = useMemo(
    () =>
      consolidation.rows.map((r) => {
        const ef = findings.filter((f) => f.entityId === r.entityId);
        const openCount = ef.filter((f) => isUnresolved(ws.reviewOf(f.id).status)).length;
        const criticalCount = ef.filter((f) => f.severity === 'critical' && isUnresolved(ws.reviewOf(f.id).status)).length;
        const score = entityRiskScore(ef, ws.compliance.reviews);
        const retStatus = ws.returnFor(r.entityId).returnStatus;
        const unpaidIdr = ws.payments
          .filter((p) => p.entityId === r.entityId && p.status !== 'Dibayar')
          .reduce((s, p) => s + toIdr(p.amount, r.country), 0);
        return { ...r, openCount, criticalCount, score, retStatus, unpaidIdr };
      }),
    [consolidation.rows, findings, ws],
  );

  const totalUnpaidIdr = entityRows.reduce((s, r) => s + r.unpaidIdr, 0);
  const totalOpenCases = entityRows.reduce((s, r) => s + r.openCount, 0);

  const exportBoardMemo = () => {
    const today = new Date().toISOString().slice(0, 10);
    const md = [
      `# Laporan Konsolidasi Perpajakan Direksi — Grup Nusantara`,
      '',
      `- **Tanggal**: ${today}`,
      `- **Disusun oleh**: ${ws.persona.name} (${ws.actor.role})`,
      `- **Cakupan**: ${entities.length} entitas lintas ${new Set(entities.map((e) => e.countryCode)).size} yurisdiksi`,
      `- **Skor Kepatuhan Grup**: ${groupScore}/100 (Risiko ${band.label})`,
      '',
      '## 1. Ringkasan Eksekutif Konsolidasi (Ekuivalen IDR)',
      '',
      `| Indikator | Nilai |`,
      `|---|---:|`,
      `| Total Laba Komersial | ${money(consolidation.totalProfitIdr, 'ID')} |`,
      `| Total Pajak Terutang (CIT) | ${money(consolidation.totalTaxDueIdr, 'ID')} |`,
      `| Tarif Efektif Tertimbang (Group ETR) | ${pct(consolidation.weightedEtr)} |`,
      `| Estimasi Top-Up Tax OECD Pillar Two (15%) | ${money(consolidation.totalPillarTwoTopUpIdr, 'ID')} |`,
      `| Total Kewajiban Belum Disetor | ${money(totalUnpaidIdr, 'ID')} |`,
      `| Kasus Risiko Terbuka | ${totalOpenCases} kasus |`,
      '',
      '## 2. Posisi per Entitas & Yurisdiksi',
      '',
      '| Entitas | Yurisdiksi | PPh Terutang (≈ IDR) | ETR | Skor Kepatuhan | Kasus Terbuka | Status SPT | Belum Disetor (≈ IDR) |',
      '|---|---|---:|---:|---:|---:|---|---:|',
      ...entityRows.map(
        (r) =>
          `| ${r.legalName} | ${r.country} | ${money(r.taxDueIdr, 'ID')} | ${pct(r.effectiveRate)} | ${r.score}/100 | ${r.openCount} | ${r.retStatus} | ${money(r.unpaidIdr, 'ID')} |`,
      ),
      '',
      `_${FX_NOTE}. Disusun dari data workspace Nexora._`,
    ].join('\n');
    downloadFile(`nexora-laporan-direksi-${today}.md`, md, 'text/markdown');
    ws.logAudit('EXPORT_BOARD_REPORT', `${entities.length} entitas`, 'Laporan konsolidasi direksi diekspor ke Markdown.');
    ui.toast('Laporan konsolidasi direksi (.md) diunduh.');
  };

  return (
    <div className="space-y-6">
      <MetricBand
        label="Konsolidasi perpajakan grup"
        lead={
          <BandLead
            eyebrow="Skor kepatuhan grup"
            title={`Risiko ${band.label.toLowerCase()}`}
            detail={`${entities.length} entitas · ${new Set(entities.map((e) => e.countryCode)).size} yurisdiksi · ${totalOpenCases} kasus terbuka`}
            tone={band.tone === 'rose' ? 'danger' : band.tone === 'amber' ? 'warning' : 'success'}
            visual={<ComplianceRing value={groupScore} tone={band.tone} label={`Skor kepatuhan grup ${groupScore}`} />}
          />
        }
        metrics={[
          {
            label: 'Total PPh terutang grup',
            value: moneyCompact(consolidation.totalTaxDueIdr),
            detail: `ETR tertimbang ${pct(consolidation.weightedEtr)}`,
          },
          {
            label: 'Pillar Two top-up (15%)',
            value: consolidation.totalPillarTwoTopUpIdr > 0 ? moneyCompact(consolidation.totalPillarTwoTopUpIdr) : 'Rp 0',
            detail: consolidation.belowMinimumCount ? `${consolidation.belowMinimumCount} entitas di bawah ETR 15%` : 'Semua entitas ≥ 15% ETR',
            tone: consolidation.totalPillarTwoTopUpIdr > 0 ? 'warning' : 'success',
          },
          {
            label: 'Kewajiban belum disetor',
            value: moneyCompact(totalUnpaidIdr),
            detail: 'Total lintas yurisdiksi (≈ IDR)',
            tone: totalUnpaidIdr > 0 ? 'warning' : undefined,
          },
        ]}
      />

      {consolidation.belowMinimumCount > 0 && (
        <Callout tone="warning" icon={<Globe2 />} title={`${consolidation.belowMinimumCount} entitas berada di bawah ambang OECD Pillar Two (ETR 15%)`}>
          Estimasi indikatif top-up tax sebesar {money(consolidation.totalPillarTwoTopUpIdr, 'ID')} apabila grup melampaui ambang konsolidasi €750 juta. Tinjau pengecualian substansi (SBIE) dan QDMTT di yurisdiksi terkait.
        </Callout>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-6 items-start">
        <Card>
          <CardHeader
            title="Matriks konsolidasi pajak per entitas"
            description="Klik entitas untuk berpindah konteks ke entitas tersebut."
            actions={
              <Button size="sm" variant="primary" icon={<FileText />} onClick={exportBoardMemo}>
                Unduh memo direksi (.md)
              </Button>
            }
          />
          <Table>
            <THead>
              <tr>
                <TH>Entitas</TH>
                <TH align="right">PPh terutang (≈ IDR)</TH>
                <TH align="right">ETR</TH>
                <TH align="right">Skor</TH>
                <TH>Status SPT</TH>
                <TH align="right">Belum setor</TH>
              </tr>
            </THead>
            <tbody>
              {entityRows.map((r) => {
                const rb = riskBand(r.score);
                return (
                  <TR
                    key={r.entityId}
                    onClick={() => {
                      ws.selectEntity(r.entityId);
                      router.push('/calculation');
                    }}
                  >
                    <TD>
                      <div className="text-ink font-medium">{r.flag} {r.legalName}</div>
                      <div className="text-xs text-ink-3">
                        {r.openCount} kasus terbuka{r.criticalCount ? ` (${r.criticalCount} kritis)` : ''}
                      </div>
                    </TD>
                    <TD align="right" className="num text-ink font-medium">{moneyCompact(r.taxDueIdr)}</TD>
                    <TD align="right" className={cn('num', r.pillarTwoGap > 0 ? 'text-warning-700 font-medium' : 'text-ink-2')}>
                      {pct(r.effectiveRate)}
                    </TD>
                    <TD align="right">
                      <Badge tone={rb.tone === 'rose' ? 'danger' : rb.tone === 'amber' ? 'warning' : 'success'} dot>
                        {r.score}
                      </Badge>
                    </TD>
                    <TD><Badge tone={r.retStatus === 'Approved' || r.retStatus === 'Ready' ? 'success' : r.retStatus === 'Review' ? 'warning' : 'neutral'}>{r.retStatus}</Badge></TD>
                    <TD align="right" className="num text-ink-2">{moneyCompact(r.unpaidIdr)}</TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        </Card>

        <Card>
          <CardHeader title="Kontribusi beban PPh per entitas" description="Dalam ekuivalen IDR" />
          <CardBody>
            <BarList
              items={entityRows.map((r) => ({
                key: r.entityId,
                label: `${r.flag} ${r.legalName}`,
                value: Math.max(0, r.taxDueIdr),
                meta: `ETR ${pct(r.effectiveRate)} · ${money(r.taxDue, r.country)}`,
                onClick: () => {
                  ws.selectEntity(r.entityId);
                  router.push('/calculation');
                },
              }))}
              format={(v) => moneyCompact(v)}
            />
          </CardBody>
        </Card>
      </div>
      <p className="text-xs text-ink-4">{FX_NOTE}. Seluruh angka konsolidasi dihitung deterministik dari rekonsiliasi fiskal dan kewajiban aktif setiap entitas.</p>
    </div>
  );
}

function AuditTrail() {
  const ws = useWorkspace();
  const ui = useUi();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<AuditCategory>('all');
  const [actor, setActor] = useState('all');

  const actors = useMemo(() => [...new Set(ws.auditLogs.map((l) => l.actor))].sort(), [ws.auditLogs]);
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return ws.auditLogs
      .filter((l) => matchesAuditCategory(l.action, cat))
      .filter((l) => actor === 'all' || l.actor === actor)
      .filter((l) => !term || `${l.actor} ${l.action} ${l.target} ${l.details}`.toLowerCase().includes(term));
  }, [ws.auditLogs, q, cat, actor]);

  const digest = useMemo(() => auditDigest(ws.auditLogs), [ws.auditLogs]);

  const exportFiltered = () => {
    const csvRows = [
      ['waktu', 'pengguna', 'peran', 'aksi', 'objek', 'detail'],
      ...rows.map((l) => [l.timestamp, l.actor, l.role, l.action, l.target, l.details]),
    ];
    downloadFile(`nexora-jejak-audit-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(csvRows), 'text/csv');
    ui.toast(`${rows.length} catatan jejak audit diekspor.`);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-line">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
          <Lock className="size-4" />
          <span>Log hanya-tambah — {rows.length} dari {ws.auditLogs.length} catatan.</span>
          <Badge tone="success" className="font-mono text-[11px]">
            <ShieldCheck className="size-3" />
            Integritas #{digest}
          </Badge>
        </div>
        <Button size="sm" variant="ghost" icon={<Download />} onClick={exportFiltered} disabled={!rows.length}>
          Ekspor filter ({rows.length})
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-line bg-subtle/50">
        <Segmented<AuditCategory>
          size="sm"
          value={cat}
          onChange={setCat}
          items={[
            { id: 'all', label: 'Semua' },
            { id: 'decisions', label: 'Keputusan & SPT' },
            { id: 'documents', label: 'Dokumen' },
            { id: 'payments', label: 'Pembayaran' },
            { id: 'security', label: 'Keamanan & RBAC' },
          ]}
        />
        <div className="w-48">
          <Select value={actor} onChange={(e) => setActor(e.target.value)} aria-label="Filter pengguna">
            <option value="all">Semua pengguna</option>
            {actors.map((a) => <option key={a} value={a}>{a}</option>)}
          </Select>
        </div>
        <div className="w-full sm:w-64 sm:ml-auto">
          <Input leading={<Search />} placeholder="Cari aksi, pengguna, objek…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari log audit" />
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<History />} title="Tidak ada catatan" description="Ubah filter kategori, pengguna, atau kata kunci pencarian." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Waktu</TH>
              <TH>Pengguna</TH>
              <TH>Aksi</TH>
              <TH>Objek & detail</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((l) => (
              <TR key={l.id}>
                <TD className="whitespace-nowrap font-mono text-xs">{l.timestamp}</TD>
                <TD>
                  <div className="text-ink">{l.actor}</div>
                  <div className="text-xs text-ink-3">{l.role}</div>
                </TD>
                <TD><Badge tone={/APPROVE|VERIFY|RECORD/.test(l.action) ? 'success' : /DELETE|REMOVE|REVEAL|RETURN|REOPEN/.test(l.action) ? 'warning' : 'neutral'} className="font-mono text-[11px]">{l.action}</Badge></TD>
                <TD className="min-w-[280px]">
                  <div className="text-ink">{l.target}</div>
                  <div className="text-xs text-ink-3">{l.details}</div>
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

export function ReportsPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const params = useSearchParams();
  const initialTab = params.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(initialTab === 'board' || initialTab === 'audit' ? initialTab : 'summary');

  useEffect(() => {
    const q = params.get('tab') as Tab | null;
    if (q === 'summary' || q === 'board' || q === 'audit') setTab(q);
  }, [params]);

  const exportPack = () => {
    const findings = ws.findings.filter((f) => ws.canAccess(f.entityId));
    const csv = [
      ['# Kasus risiko'],
      ['id', 'entitas', 'aturan', 'tingkat', 'nilai', 'status_review', 'diputuskan_oleh', 'saran_investigasi_ai', 'koreksi_akun', 'koreksi_nilai'],
      ...findings.map((f) => {
        const r = ws.reviewOf(f.id);
        const inv = ws.compliance.investigations?.[f.id];
        return [f.id, ws.entityById(f.entityId)?.legalName ?? f.entityId, f.ruleName, f.severity, f.amountAtRisk, r.status, r.decidedBy ?? '', inv ? RECOMMENDATION_LABEL[inv.recommendation] : '', f.correction?.accountCode ?? '', f.correction?.amount ?? ''];
      }),
      [],
      ['# Jejak audit'],
      ['waktu', 'pengguna', 'peran', 'aksi', 'objek', 'detail'],
      ...ws.auditLogs.map((l) => [l.timestamp, l.actor, l.role, l.action, l.target, l.details]),
    ];
    downloadFile(`nexora-paket-audit-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(csv as (string | number)[][]), 'text/csv');
    ws.logAudit('EXPORT_AUDIT_PACK', 'Paket audit CSV', `${findings.length} kasus · ${ws.auditLogs.length} log`);
    ui.toast('Paket audit diunduh.');
  };

  return (
    <div>
      <PageHeader
        eyebrow={<span>Tata kelola</span>}
        title="Laporan & audit"
        description={`Ringkasan eksekutif ${ws.activeEntity.flag} ${ws.activeEntity.legalName} dan jejak audit seluruh aksi.`}
        actions={
          <>
            <Button icon={<Printer />} onClick={() => window.print()}>Cetak / PDF</Button>
            <Button variant="primary" icon={<Download />} onClick={exportPack}>Paket audit (CSV)</Button>
          </>
        }
      />
      <Tabs<Tab>
        className="mb-5"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'summary', label: 'Ringkasan eksekutif', icon: <FileBarChart2 /> },
          { id: 'board', label: 'Konsolidasi direksi', icon: <Globe2 />, count: ws.accessibleEntities.length },
          { id: 'audit', label: 'Jejak audit', icon: <History />, count: ws.auditLogs.length },
        ]}
      />
      <div className={cn(tab !== 'summary' && 'hidden print:block')}><ExecutiveSummary onOpenAudit={() => setTab('audit')} /></div>
      {tab === 'board' && <GroupBoardReport />}
      {tab === 'audit' && <AuditTrail />}
    </div>
  );
}
