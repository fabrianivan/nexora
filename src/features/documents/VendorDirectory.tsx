'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Building2, CheckCircle2, Download, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { buildVendorDirectory, type VendorProfileSummary, type VendorRiskTier } from '@/lib/vendors';
import { downloadFile, toCsv } from '@/lib/download';
import { dateShort, money, moneyCompact } from '@/lib/format';
import { FX_NOTE } from '@/lib/fx';
import {
  Badge,
  Button,
  Callout,
  Card,
  DescriptionList,
  EmptyState,
  Input,
  Meter,
  Segmented,
  Sheet,
  Table,
  TD,
  TH,
  THead,
  TR,
} from '@/ui';
import { EntityName, SeverityBadge } from '../shared';

type TierFilter = 'all' | VendorRiskTier;

const TIER_META: Record<VendorRiskTier, { label: string; tone: 'danger' | 'warning' | 'success' }> = {
  high: { label: 'Risiko tinggi', tone: 'danger' },
  medium: { label: 'Perlu cek', tone: 'warning' },
  low: { label: 'Aman', tone: 'success' },
};

function VendorSheet({
  vendor,
  onClose,
  onOpenDocument,
}: {
  vendor: VendorProfileSummary | null;
  onClose: () => void;
  onOpenDocument: (docId: string) => void;
}) {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  if (!vendor) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;

  const docs = ws.compliance.documents.filter((d) => vendor.documentIds.includes(d.doc.id));
  const cases = ws.findings.filter((f) => f.documentIds.some((id) => vendor.documentIds.includes(id)));

  return (
    <Sheet
      open
      onClose={onClose}
      width="max-w-2xl"
      title={vendor.name}
      description={`${vendor.invoiceCount} faktur · porsi belanja ${vendor.spendSharePct}% · ${vendor.entityIds.length} entitas`}
      footer={
        <>
          <Button
            variant="ghost"
            icon={<Sparkles className="text-brand-600" />}
            onClick={() => {
              onClose();
              ui.askCopilot(
                `Analisis risiko pajak vendor ${vendor.name} (${vendor.taxIds.join(', ')}) dengan ${vendor.invoiceCount} faktur dan ${vendor.openFindingIds.length} kasus terbuka.`,
              );
            }}
          >
            Tanya Copilot
          </Button>
          <Button onClick={onClose}>Tutup</Button>
        </>
      }
    >
      <div className="p-6 space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TIER_META[vendor.riskTier].tone} dot>
            {TIER_META[vendor.riskTier].label} · skor {vendor.riskScore}
          </Badge>
          {vendor.hasTaxIdConflict && <Badge tone="danger"><AlertTriangle className="size-3" />Konflik NPWP / Tax ID</Badge>}
          {vendor.worstSeverity && <SeverityBadge severity={vendor.worstSeverity} />}
        </div>

        <DescriptionList
          columns={2}
          items={[
            { label: 'Total transaksi (≈ IDR)', value: money(vendor.totalSpendIdr, 'ID') },
            { label: 'Total pajak masukan (≈ IDR)', value: money(vendor.totalTaxIdr, 'ID') },
            { label: 'Identitas pajak tercatat', value: vendor.taxIds.join(', '), mono: true },
            { label: 'Validasi / bukti', value: `${vendor.validatedCount}/${vendor.invoiceCount} tervalidasi · ${vendor.evidenceCount}/${vendor.invoiceCount} bukti lengkap` },
          ]}
        />

        {vendor.riskReasons.length > 0 && (
          <Callout tone={vendor.riskTier === 'high' ? 'danger' : 'warning'} icon={<ShieldAlert />} title="Sinyal risiko vendor">
            <ul className="list-disc pl-4 space-y-0.5 text-xs">
              {vendor.riskReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </Callout>
        )}

        <div>
          <h3 className="font-serif text-[18px] text-ink mb-2">Kasus terkait ({cases.length})</h3>
          {cases.length === 0 ? (
            <p className="text-xs text-ink-3 flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-success-600" /> Tidak ada temuan risiko pada vendor ini.
            </p>
          ) : (
            <div className="rounded-lg border border-line divide-y divide-line">
              {cases.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(`/cases?f=${encodeURIComponent(f.id)}`);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-subtle cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-ink">{f.ruleName}</div>
                    <div className="text-xs text-ink-3 truncate">{f.explanation}</div>
                  </div>
                  <SeverityBadge severity={f.severity} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="font-serif text-[18px] text-ink mb-2">Riwayat faktur ({docs.length})</h3>
          <div className="rounded-lg border border-line overflow-hidden">
            <Table>
              <THead>
                <tr>
                  <TH>Nomor</TH>
                  <TH>Entitas</TH>
                  <TH>Tanggal</TH>
                  <TH align="right">Total</TH>
                </tr>
              </THead>
              <tbody>
                {docs.map((w) => (
                  <TR
                    key={w.doc.id}
                    onClick={() => {
                      onClose();
                      onOpenDocument(w.doc.id);
                    }}
                  >
                    <TD className="font-mono text-xs text-ink">{w.doc.number.value}</TD>
                    <TD><EntityName id={w.doc.entityId} short /></TD>
                    <TD className="whitespace-nowrap text-xs">{dateShort(w.doc.date.value)}</TD>
                    <TD align="right" className="num text-xs text-ink">{money(w.doc.totalAmount.value, w.doc.country)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

export function VendorDirectory({
  scopedIds,
  onOpenDocument,
}: {
  scopedIds: string[];
  onOpenDocument: (docId: string) => void;
}) {
  const ws = useWorkspace();
  const ui = useUi();
  const [tier, setTier] = useState<TierFilter>('all');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const vendors = useMemo(() => {
    const docs = ws.compliance.documents.filter((d) => scopedIds.includes(d.doc.entityId));
    const findings = ws.findings.filter((f) => scopedIds.includes(f.entityId));
    return buildVendorDirectory(docs, findings, ws.compliance.reviews);
  }, [ws.compliance.documents, ws.findings, ws.compliance.reviews, scopedIds]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return vendors
      .filter((v) => tier === 'all' || v.riskTier === tier)
      .filter((v) => !term || `${v.name} ${v.taxIds.join(' ')}`.toLowerCase().includes(term));
  }, [vendors, tier, q]);

  const highCount = vendors.filter((v) => v.riskTier === 'high').length;
  const medCount = vendors.filter((v) => v.riskTier === 'medium').length;
  const lowCount = vendors.filter((v) => v.riskTier === 'low').length;
  const selected = selectedId ? vendors.find((v) => v.id === selectedId) ?? null : null;

  const exportCsv = () => {
    const csvRows = [
      ['vendor', 'identitas_pajak', 'jumlah_faktur', 'total_idr', 'porsi_belanja_pct', 'tervalidasi', 'kasus_terbuka', 'skor_risiko', 'tingkat'],
      ...rows.map((v) => [
        v.name,
        v.taxIds.join(' | '),
        v.invoiceCount,
        Math.round(v.totalSpendIdr),
        v.spendSharePct,
        `${v.validatedCount}/${v.invoiceCount}`,
        v.openFindingIds.length,
        v.riskScore,
        TIER_META[v.riskTier].label,
      ]),
    ];
    downloadFile(`nexora-direktori-vendor-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(csvRows as (string | number)[][]), 'text/csv');
    ws.logAudit('EXPORT_VENDOR_DIRECTORY', `${rows.length} vendor`, 'Direktori risiko vendor diekspor ke CSV.');
    ui.toast(`${rows.length} vendor diekspor ke CSV.`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 border-b border-line">
          <Segmented<TierFilter>
            value={tier}
            onChange={setTier}
            items={[
              { id: 'all', label: 'Semua', count: vendors.length },
              { id: 'high', label: 'Risiko tinggi', count: highCount },
              { id: 'medium', label: 'Perlu cek', count: medCount },
              { id: 'low', label: 'Aman', count: lowCount },
            ]}
          />
          <div className="w-full sm:w-64 sm:ml-auto">
            <Input leading={<Search />} placeholder="Cari nama vendor / NPWP…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari vendor" />
          </div>
          <Button size="sm" icon={<Download />} onClick={exportCsv} disabled={!rows.length}>
            Ekspor CSV
          </Button>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={<Building2 />} title="Tidak ada vendor" description="Ubah filter atau unggah faktur untuk membangun profil vendor." />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Vendor & identitas pajak</TH>
                <TH align="right">Faktur</TH>
                <TH align="right">Total belanja</TH>
                <TH>Validasi & bukti</TH>
                <TH>Skor risiko</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <tbody>
              {rows.map((v) => (
                <TR key={v.id} onClick={() => setSelectedId(v.id)}>
                  <TD>
                    <div className="text-ink font-medium">{v.name}</div>
                    <div className="text-xs text-ink-3 font-mono flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span>{v.taxIds.join(' · ')}</span>
                      {v.hasTaxIdConflict && <Badge tone="danger">Konflik ID</Badge>}
                    </div>
                  </TD>
                  <TD align="right" className="num">
                    <div className="text-ink">{v.invoiceCount}</div>
                    <div className="text-xs text-ink-3">{v.spendSharePct}% porsi</div>
                  </TD>
                  <TD align="right">
                    <div className="text-ink num font-medium">
                      {v.singleCurrency ? money(v.totalSpendNative, v.primaryCountry) : moneyCompact(v.totalSpendIdr)}
                    </div>
                    <div className="text-xs text-ink-3 num">terakhir {dateShort(v.latestDate)}</div>
                  </TD>
                  <TD className="min-w-[140px]">
                    <div className="text-xs text-ink-2">
                      PKP/ID {v.validatedCount}/{v.invoiceCount} · bukti {v.evidenceCount}/{v.invoiceCount}
                    </div>
                    <Meter
                      className="mt-1"
                      value={Math.round(((v.validatedCount + v.evidenceCount) / (v.invoiceCount * 2)) * 100)}
                      tone={v.validatedCount === v.invoiceCount && v.evidenceCount === v.invoiceCount ? 'success' : 'warning'}
                    />
                  </TD>
                  <TD className="min-w-[120px]">
                    <div className="flex items-center gap-2">
                      <span className="num text-sm font-medium text-ink w-7">{v.riskScore}</span>
                      <Meter value={v.riskScore} tone={v.riskTier === 'high' ? 'danger' : v.riskTier === 'medium' ? 'warning' : 'success'} />
                    </div>
                  </TD>
                  <TD>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={TIER_META[v.riskTier].tone} dot>{TIER_META[v.riskTier].label}</Badge>
                      {v.openFindingIds.length > 0 && <Badge tone="danger">{v.openFindingIds.length} terbuka</Badge>}
                    </div>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="text-xs text-ink-4">{FX_NOTE}. Skor risiko vendor (0–100) menggabungkan kasus terbuka/terkonfirmasi, konflik identitas pajak, validasi PKP/GST, dan kelengkapan bukti.</p>
      <VendorSheet vendor={selected} onClose={() => setSelectedId(null)} onOpenDocument={onOpenDocument} />
    </div>
  );
}
