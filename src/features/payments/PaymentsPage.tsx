'use client';

import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Copy, Download, Landmark, Plus, Printer, ReceiptText, Wallet, AlertTriangle } from 'lucide-react';
import type { CountryCode } from '@/data/multiCountryTaxData';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { downloadFile, toCsv } from '@/lib/download';
import { daysUntil, dateShort, money, moneyCompact, relativeDays, todayIso } from '@/lib/format';
import { toIdr, FX_NOTE } from '@/lib/fx';
import { paymentStatus } from '@/lib/schedule';
import type { PaymentLiability } from '@/state/types';
import {
  Badge,
  BandLead,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ColumnChart,
  ComplianceRing,
  DescriptionList,
  Dialog,
  EmptyState,
  MetricBand,
  PageHeader,
  SERIES,
  Segmented,
  SelectField,
  Table,
  TD,
  TextField,
  TH,
  THead,
  TR,
  cn,
} from '@/ui';
import { CycleFooter } from '@/shell/CycleFooter';
import { CycleNext } from '@/shell/CycleNext';
import { EntityName, ScopeToggle, useScopedIds, type Scope } from '../shared';

type Filter = 'open' | 'due14' | 'late' | 'paid' | 'all';

const CHANNELS: Record<CountryCode, string[]> = {
  ID: ['Bank/Pos persepsi (teller)', 'ATM & mobile banking (menu pajak)', 'Internet banking korporasi (MPN G3)', 'Coretax DJP — deposit pajak'],
  SG: ['GIRO (auto-debit)', 'PayNow QR / Internet banking', 'AXS station'],
  MY: ['FPX via MyTax ByrHASiL', 'Kaunter bank ejen (CIMB, Maybank)', 'Pemindahan telegraf (luar negara)'],
  US: ['EFTPS (Electronic Federal Tax Payment System)', 'Same-day wire via financial institution'],
};

/** Indicative late-payment penalty (not legal advice). */
function penaltyFor(p: PaymentLiability, country: CountryCode): number {
  const late = -daysUntil(p.dueDate);
  if (late <= 0 || p.status === 'Dibayar') return 0;
  const months = Math.max(1, Math.ceil(late / 30));
  if (country === 'ID') return p.amount * 0.0061 * Math.min(months, 24); // bunga KMK ±0,61%/bulan (ilustrasi)
  if (country === 'SG') return p.amount * 0.05;
  if (country === 'MY') return p.amount * 0.1;
  return p.amount * 0.005 * months;
}

function PayDialog({ p, onClose }: { p: PaymentLiability | null; onClose: () => void }) {
  const ws = useWorkspace();
  const ui = useUi();
  const [ntpn, setNtpn] = useState('');
  const [date, setDate] = useState(todayIso());
  React.useEffect(() => {
    setNtpn('');
    setDate(todayIso());
  }, [p]);
  if (!p) return null;
  // A liability can outlive its entity (deleted subsidiary); opening it must not crash the page.
  const entity = ws.entityById(p.entityId);
  if (!entity) return null;
  const country = entity.countryCode;
  const paid = p.status === 'Dibayar';
  const validNtpn = country === 'ID' ? /^[A-Z0-9]{16}$/i.test(ntpn.trim()) : ntpn.trim().length >= 6;

  const generateBilling = () => {
    const code = country === 'ID' ? `${Math.floor(1e14 + Math.random() * 9e14)}` : `${country}-${Date.now().toString(36).toUpperCase()}`;
    ws.setPayments(ws.payments.map((x) => (x.id === p.id ? { ...x, billingCode: code } : x)));
    ws.logAudit('ISSUE_BILLING_CODE', `${p.taxType} · ${entity.legalName}`, `Kode billing ${code} · ${money(p.amount, country)}`);
    ui.toast(`Kode billing ${code} diterbitkan (berlaku 7 hari).`);
  };

  const record = () => {
    ws.setPayments(ws.payments.map((x) => (x.id === p.id ? { ...x, status: 'Dibayar', ntpn: ntpn.trim().toUpperCase(), paidAt: `${date} ${new Date().toTimeString().slice(0, 8)}` } : x)));
    ws.logAudit('RECORD_PAYMENT', `${p.taxType} · ${entity.legalName}`, `NTPN/ref ${ntpn.trim().toUpperCase()} · ${money(p.amount, country)} · ${date}`);
    ui.toast('Pembayaran dicatat. Status kewajiban lunas.');
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={paid ? 'Bukti penerimaan negara' : country === 'ID' ? 'Surat setoran elektronik (SSE)' : 'Payment instruction'}
      description={`${entity.flag} ${entity.legalName}`}
      footer={
        paid ? (
          <>
            <Button variant="ghost" icon={<Printer />} onClick={() => window.print()}>
              Cetak BPN / bukti setor
            </Button>
            <Button variant="primary" onClick={onClose}>Tutup</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>Batal</Button>
            {p.billingCode ? (
              <Button variant="primary" icon={<CheckCircle2 />} disabled={!validNtpn} onClick={record}>Catat pembayaran</Button>
            ) : (
              <Button variant="primary" icon={<ReceiptText />} onClick={generateBilling}>Buat kode billing</Button>
            )}
          </>
        )
      }
    >
      <div className="space-y-5">
        <DescriptionList
          columns={2}
          items={[
            { label: 'Jenis setoran', value: p.taxType },
            { label: 'Kode akun / jenis', value: p.kapKjs, mono: true },
            { label: 'Masa / periode', value: p.period },
            { label: 'Jatuh tempo', value: `${dateShort(p.dueDate)} (${relativeDays(p.dueDate)})` },
            { label: 'Identitas pajak', value: entity.taxId.split('(')[0].trim(), mono: true },
            { label: 'Jumlah', value: <span className="text-base font-semibold">{money(p.amount, country)}</span> },
          ]}
        />
        {p.billingCode && (
          <div className="rounded-lg bg-ink text-white px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-white/60">{country === 'ID' ? 'Kode billing (15 digit)' : 'Payment reference'}</div>
              <div className="font-mono text-lg tracking-wider">{p.billingCode}</div>
            </div>
            <button
              type="button"
              aria-label="Salin kode billing"
              onClick={() => {
                void navigator.clipboard?.writeText(p.billingCode ?? '');
                ui.toast('Kode billing disalin.', 'info');
              }}
              className="size-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <Copy className="size-4" />
            </button>
          </div>
        )}
        {paid ? (
          <div className="space-y-3">
            <Callout tone="success" icon={<CheckCircle2 />} title={`NTPN / Referensi: ${p.ntpn}`}>
              Bukti penerimaan negara sah tercatat pada {p.paidAt}.
            </Callout>
            <div className="rounded-lg border border-line bg-subtle p-4 text-xs space-y-2">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <span className="font-semibold text-ink">
                  {country === 'ID' ? 'BUKTI PENERIMAAN NEGARA (MPN G3)' : 'TAX PAYMENT SETTLEMENT RECEIPT'}
                </span>
                <Badge tone="success">LUNAS</Badge>
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-ink-2">
                <div>Wajib Pajak: <strong className="text-ink">{entity.legalName}</strong></div>
                <div>NPWP/ID: <span className="font-mono text-ink">{entity.taxId.split('(')[0].trim()}</span></div>
                <div>KAP-KJS: <span className="font-mono text-ink">{p.kapKjs}</span></div>
                <div>Masa Pajak: <span className="text-ink">{p.period}</span></div>
                <div>Kode Billing: <span className="font-mono text-ink">{p.billingCode ?? '—'}</span></div>
                <div>NTPN: <span className="font-mono font-semibold text-ink">{p.ntpn}</span></div>
              </div>
              <div className="pt-2 border-t border-line flex items-center justify-between">
                <span className="text-ink-3">Nominal disetor</span>
                <span className="font-serif text-base font-semibold text-ink num">{money(p.amount, country)}</span>
              </div>
            </div>
          </div>
        ) : p.billingCode ? (
          <>
            <div>
              <div className="text-[13px] font-medium text-ink mb-1.5">Kanal pembayaran</div>
              <ul className="text-[13px] text-ink-2 list-disc pl-5 space-y-0.5">
                {CHANNELS[country].map((c) => <li key={c}>{c}</li>)}
              </ul>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                label={country === 'ID' ? 'NTPN (16 karakter)' : 'Bank reference'}
                mono
                value={ntpn}
                onChange={(e) => setNtpn(e.target.value)}
                placeholder={country === 'ID' ? '8291048291048291' : 'REF-…'}
                error={ntpn && !validNtpn ? (country === 'ID' ? 'NTPN harus 16 karakter alfanumerik' : 'Minimal 6 karakter') : undefined}
              />
              <TextField label="Tanggal bayar" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </>
        ) : (
          <Callout tone="neutral">Buat kode billing terlebih dahulu. Kode berlaku 7 hari dan harus sesuai jumlah setoran.</Callout>
        )}
      </div>
    </Dialog>
  );
}

function AddLiabilityDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace();
  const ui = useUi();
  const [f, setF] = useState({ entityId: ws.activeEntityId, taxType: '', kapKjs: '', period: '', amount: '', dueDate: todayIso() });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const valid = f.taxType.trim().length > 2 && Number(f.amount) > 0;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Tambah kewajiban"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={() => {
              const p: PaymentLiability = { id: `PAY-${Date.now().toString(36).toUpperCase()}`, entityId: f.entityId, taxType: f.taxType.trim(), kapKjs: f.kapKjs.trim() || '-', period: f.period.trim() || '-', amount: Number(f.amount), dueDate: f.dueDate, status: 'Belum dibayar' };
              ws.setPayments([p, ...ws.payments]);
              ws.logAudit('ADD_LIABILITY', `${p.taxType} · ${ws.entityById(p.entityId)?.legalName}`, `${p.amount} jatuh tempo ${p.dueDate}`);
              ui.toast('Kewajiban ditambahkan.');
              onClose();
            }}
          >
            Simpan
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SelectField label="Entitas" value={f.entityId} onChange={set('entityId')} className="sm:col-span-2">
          {ws.accessibleEntities.map((e) => <option key={e.id} value={e.id}>{e.flag} {e.legalName}</option>)}
        </SelectField>
        <TextField label="Jenis pajak" value={f.taxType} onChange={set('taxType')} placeholder="PPh Pasal 23 Masa November" className="sm:col-span-2" />
        <TextField label="Kode akun / jenis setoran" mono value={f.kapKjs} onChange={set('kapKjs')} placeholder="411124-104" />
        <TextField label="Masa / periode" value={f.period} onChange={set('period')} placeholder="Masa 11-2026" />
        <TextField label="Jumlah" type="number" min={0} value={f.amount} onChange={set('amount')} />
        <TextField label="Jatuh tempo" type="date" value={f.dueDate} onChange={set('dueDate')} />
      </div>
    </Dialog>
  );
}

export function PaymentsPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const [scope, setScope] = useState<Scope>(ws.isParentExec ? 'group' : 'entity');
  const ids = useScopedIds(scope);
  const [filter, setFilter] = useState<Filter>('open');
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const country = (id: string) => ws.entityById(id)?.countryCode ?? 'ID';

  const list = useMemo(() => ws.payments.filter((p) => ids.includes(p.entityId)), [ws.payments, ids]);
  const open = list.filter((p) => p.status !== 'Dibayar');
  const late = open.filter((p) => paymentStatus(p) === 'Terlambat');
  const due14 = open.filter((p) => daysUntil(p.dueDate) >= 0 && daysUntil(p.dueDate) <= 14);
  const rows = list
    .filter((p) =>
      filter === 'all'
        ? true
        : filter === 'paid'
          ? p.status === 'Dibayar'
          : filter === 'late'
            ? p.status !== 'Dibayar' && paymentStatus(p) === 'Terlambat'
            : filter === 'due14'
              ? p.status !== 'Dibayar' && daysUntil(p.dueDate) >= 0 && daysUntil(p.dueDate) <= 14
              : p.status !== 'Dibayar',
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const week = open.filter((p) => daysUntil(p.dueDate) >= 0 && daysUntil(p.dueDate) <= 7);
  const openIdr = open.reduce((s, p) => s + toIdr(p.amount, country(p.entityId)), 0);
  const paidIdr = list.filter((p) => p.status === 'Dibayar').reduce((s, p) => s + toIdr(p.amount, country(p.entityId)), 0);
  const penalty = late.reduce((s, p) => s + toIdr(penaltyFor(p, country(p.entityId)), country(p.entityId)), 0);
  const selectedP = selected ? ws.payments.find((p) => p.id === selected) ?? null : null;
  // Settlement progress by value, so a large unpaid liability cannot hide behind many small paid ones.
  const settledPct = paidIdr + openIdr > 0 ? Math.round((paidIdr / (paidIdr + openIdr)) * 100) : 100;
  const settledTone = late.length ? 'rose' : settledPct >= 90 ? 'emerald' : 'amber';
  const unbilledOpen = open.filter((p) => !p.billingCode);

  const cashFlowSeries = useMemo(() => {
    const byMonth = new Map<string, { paid: number; open: number }>();
    for (const p of list) {
      const key = p.dueDate.slice(0, 7);
      const cur = byMonth.get(key) ?? { paid: 0, open: 0 };
      const idr = toIdr(p.amount, country(p.entityId));
      if (p.status === 'Dibayar') cur.paid += idr;
      else cur.open += idr;
      byMonth.set(key, cur);
    }
    const keys = [...byMonth.keys()].sort();
    const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return {
      categories: keys.map((k) => {
        const [y, m] = k.split('-').map(Number);
        return `${MONTH_SHORT[(m || 1) - 1]} ${String(y).slice(-2)}`;
      }),
      paid: keys.map((k) => byMonth.get(k)!.paid),
      open: keys.map((k) => byMonth.get(k)!.open),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, ws.entities]);

  const issueBulkBilling = () => {
    if (!unbilledOpen.length) return;
    const idSet = new Set(unbilledOpen.map((p) => p.id));
    let seq = 0;
    ws.setPayments(
      ws.payments.map((p) => {
        if (!idSet.has(p.id)) return p;
        seq += 1;
        const c = country(p.entityId);
        const code = c === 'ID' ? (Date.now() + seq).toString().padStart(15, '0') : `${c}-${(Date.now() + seq).toString(36).toUpperCase()}`;
        return { ...p, billingCode: code };
      }),
    );
    ws.logAudit('BULK_ISSUE_BILLING', `${unbilledOpen.length} kewajiban`, `Kode billing diterbitkan massal untuk ${unbilledOpen.length} kewajiban pajak.`);
    ui.toast(`${unbilledOpen.length} kode billing diterbitkan (berlaku 7 hari).`);
  };

  const exportPaymentsCsv = () => {
    const csvRows = [
      ['id', 'entitas', 'jenis_pajak', 'kap_kjs', 'periode', 'jatuh_tempo', 'jumlah', 'status', 'kode_billing', 'ntpn', 'tanggal_bayar'],
      ...list.map((p) => [
        p.id,
        ws.entityById(p.entityId)?.legalName ?? p.entityId,
        p.taxType,
        p.kapKjs,
        p.period,
        p.dueDate,
        p.amount,
        paymentStatus(p),
        p.billingCode ?? '',
        p.ntpn ?? '',
        p.paidAt ?? '',
      ]),
    ];
    downloadFile(`nexora-pembayaran-${todayIso()}.csv`, toCsv(csvRows as (string | number)[][]), 'text/csv');
    ws.logAudit('EXPORT_PAYMENTS_CSV', `${list.length} kewajiban`, 'Buku besar pembayaran pajak diekspor ke CSV.');
    ui.toast(`${list.length} kewajiban diekspor ke CSV.`);
  };

  return (
    <div>
      <PageHeader
        next={<CycleNext current="/payments" />}
        eyebrow={<span>Langkah 6 dari 6 · Siklus kepatuhan</span>}
        title="Pembayaran"
        description="Kewajiban setor seluruh yurisdiksi: kode billing, bukti penerimaan (NTPN), proyeksi arus kas pajak, dan estimasi sanksi keterlambatan."
        actions={
          <>
            {unbilledOpen.length > 0 && (
              <Button variant="secondary" icon={<ReceiptText />} onClick={issueBulkBilling}>
                Terbitkan {unbilledOpen.length} billing
              </Button>
            )}
            <Button icon={<Download />} onClick={exportPaymentsCsv} disabled={!list.length}>
              Ekspor CSV
            </Button>
            <Button variant="primary" icon={<Plus />} onClick={() => setAdding(true)}>Tambah kewajiban</Button>
          </>
        }
      />

      <MetricBand
        className="mb-6"
        label="Posisi setoran pajak"
        lead={
          <BandLead
            eyebrow="Sudah disetor"
            title={`${settledPct}% lunas`}
            detail={`${moneyCompact(paidIdr)} dengan NTPN · ${list.length} kewajiban`}
            tone={settledTone === 'rose' ? 'danger' : settledTone === 'amber' ? 'warning' : 'success'}
            visual={
              <ComplianceRing value={settledPct} tone={settledTone} caption="%" label={`${settledPct} persen kewajiban sudah disetor`} />
            }
          />
        }
        metrics={[
          {
            label: 'Belum disetor',
            value: moneyCompact(openIdr),
            detail: `${open.length} kewajiban menunggu setoran`,
            icon: <Wallet />,
          },
          {
            label: 'Jatuh tempo 7 hari',
            value: week.length,
            detail: week.length ? moneyCompact(week.reduce((s, p) => s + toIdr(p.amount, country(p.entityId)), 0)) : 'Tidak ada yang mendekati tenggat',
            icon: <CalendarClock />,
            tone: week.length ? 'warning' : undefined,
          },
          {
            label: 'Terlambat',
            value: late.length,
            detail: late.length ? `Estimasi sanksi ≈ ${moneyCompact(penalty)}` : 'Tidak ada keterlambatan',
            icon: <AlertTriangle />,
            tone: late.length ? 'danger' : undefined,
          },
        ]}
      />

      {late.length > 0 && (() => {
        const firstLate = late[0];
        const lateDays = Math.max(1, -daysUntil(firstLate.dueDate));
        const latePen = penaltyFor(firstLate, country(firstLate.entityId));
        return (
          <Callout
            tone="danger"
            className="mb-6"
            icon={<AlertTriangle />}
            title={`${firstLate.taxType} terlambat ${lateDays} hari`}
            action={
              <div className="flex flex-wrap gap-2">
                {firstLate.billingCode && (
                  <Button
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(firstLate.billingCode ?? '');
                      ui.toast('Kode billing disalin.', 'info');
                    }}
                  >
                    Salin kode billing
                  </Button>
                )}
                <Button size="sm" variant="primary" onClick={() => setSelected(firstLate.id)}>
                  Catat pembayaran
                </Button>
              </div>
            }
          >
            Estimasi sanksi keterlambatan sejauh ini sekitar {money(latePen, country(firstLate.entityId))} dan bertambah setiap bulan hingga disetor.
          </Callout>
        );
      })()}

      {cashFlowSeries.categories.length > 0 && (
        <Card className="mb-6">
          <CardHeader
            title="Proyeksi arus kas setoran pajak per bulan"
            description="Perbandingan kewajiban lunas dan belum disetor berdasarkan bulan jatuh tempo (ekuivalen IDR)."
          />
          <CardBody>
            <ColumnChart
              title="Proyeksi arus kas pajak bulanan"
              categories={cashFlowSeries.categories}
              series={[
                { name: 'Sudah disetor (NTPN)', color: SERIES[3], values: cashFlowSeries.paid },
                { name: 'Belum disetor', color: SERIES[1], values: cashFlowSeries.open },
              ]}
              format={(v) => moneyCompact(v)}
              height={190}
            />
          </CardBody>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 border-b border-line">
          <ScopeToggle value={scope} onChange={setScope} />
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            items={[
              { id: 'open', label: 'Belum disetor', count: open.length },
              { id: 'due14', label: '≤ 14 hari', count: due14.length },
              { id: 'late', label: 'Terlambat', count: late.length },
              { id: 'paid', label: 'Lunas', count: list.length - open.length },
              { id: 'all', label: 'Semua' },
            ]}
          />
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={<Landmark />} title="Tidak ada kewajiban di filter ini" />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Kewajiban</TH>
                {scope === 'group' && <TH>Entitas</TH>}
                <TH>Jatuh tempo</TH>
                <TH align="right">Jumlah</TH>
                <TH>Status</TH>
                <TH>Billing / NTPN</TH>
                <TH />
              </tr>
            </THead>
            <tbody>
              {rows.map((p) => {
                const st = paymentStatus(p);
                const c = country(p.entityId);
                const pen = penaltyFor(p, c);
                return (
                  <TR key={p.id} onClick={() => setSelected(p.id)}>
                    <TD>
                      <div className="text-ink font-medium">{p.taxType}</div>
                      <div className="text-xs text-ink-3"><span className="font-mono">{p.kapKjs}</span> · {p.period}</div>
                    </TD>
                    {scope === 'group' && <TD className="max-w-[200px]"><EntityName id={p.entityId} short /></TD>}
                    <TD className="whitespace-nowrap">
                      <div className="text-ink">{dateShort(p.dueDate)}</div>
                      {p.status !== 'Dibayar' && <div className={cn('text-xs', st === 'Terlambat' ? 'text-danger-600' : daysUntil(p.dueDate) <= 7 ? 'text-warning-700' : 'text-ink-3')}>{relativeDays(p.dueDate)}</div>}
                    </TD>
                    <TD align="right">
                      <div className="text-ink font-medium">{money(p.amount, c)}</div>
                      {pen > 0 && <div className="text-xs text-danger-600">+ sanksi ≈ {money(pen, c)}</div>}
                    </TD>
                    <TD>
                      <Badge tone={st === 'Dibayar' ? 'success' : st === 'Terlambat' ? 'danger' : 'warning'} dot>{st === 'Belum dibayar' ? 'Belum disetor' : st === 'Dibayar' ? 'Lunas' : st}</Badge>
                    </TD>
                    <TD className="font-mono text-xs">{p.ntpn ?? p.billingCode ?? <span className="font-sans text-ink-4">—</span>}</TD>
                    <TD align="right">
                      <Button size="sm" variant={p.status === 'Dibayar' || !p.billingCode ? 'ghost' : 'secondary'} onClick={() => setSelected(p.id)}>
                        {p.status === 'Dibayar' ? 'Bukti' : p.billingCode ? 'Bayar' : 'Buat billing'}
                      </Button>
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="mt-3 text-xs text-ink-4">{FX_NOTE}. Estimasi sanksi bersifat ilustratif: ID bunga ±0,61%/bulan, SG 5%, MY 10%, US 0,5%/bulan.</p>

      <CycleFooter current="/payments" />
      <PayDialog p={selectedP} onClose={() => setSelected(null)} />
      <AddLiabilityDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

