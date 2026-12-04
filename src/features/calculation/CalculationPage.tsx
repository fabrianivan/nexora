'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, CalendarPlus, Info, Link2, Pencil, Plus, ReceiptText, Sparkles, Trash2 } from 'lucide-react';
import type { FiscalReconciliationItem } from '@/data/indonesiaTaxData';
import { MULTI_COUNTRY_DATA } from '@/data/multiCountryTaxData';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { computeCit, FACILITY, fiscalOf, RETURN_FORM, STANDARD_RATE, type CreditLine } from '@/lib/cit';
import { isUnresolved } from '@/lib/compliance';
import { reconcileIndirectTaxByMonth } from '@/lib/vatReconciliation';
import { money, pct } from '@/lib/format';
import {
  Badge,
  BandLead,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Dialog,
  IconButton,
  Input,
  MetricBand,
  PageHeader,
  SelectField,
  Switch,
  Table,
  TD,
  TextField,
  TH,
  THead,
  TR,
  Tabs,
  cn,
} from '@/ui';
import { CycleFooter } from '@/shell/CycleFooter';
import { CycleNext } from '@/shell/CycleNext';
import { shortMonth } from '../shared';
import { analyzeTaxPosition } from '@/lib/smartCompute';
import { SmartAdvisor } from './SmartAdvisor';

type Tab = 'recon' | 'smart' | 'vat' | 'wht' | 'whatif';

const GROUP_LABEL: Record<FiscalReconciliationItem['group'], string> = {
  PENDAPATAN: 'Pendapatan',
  HPP: 'HPP',
  BEBAN_USAHA: 'Beban usaha',
  PENDAPATAN_LAIN: 'Pendapatan lain',
};

// ── Line dialog ──────────────────────────────────────────────────────────
function LineDialog({ open, onClose, initial, onSave }: { open: boolean; onClose: () => void; initial: FiscalReconciliationItem | null; onSave: (i: FiscalReconciliationItem) => void }) {
  const blank: FiscalReconciliationItem = { id: `REC-${Date.now().toString(36).toUpperCase()}`, accountCode: '', accountName: '', group: 'BEBAN_USAHA', commercialAmount: 0, positiveCorrection: 0, negativeCorrection: 0, fiscalAmount: 0, correctionReason: '', legalBasis: '' };
  const [f, setF] = useState<FiscalReconciliationItem>(initial ?? blank);
  const [touched, setTouched] = useState(false);
  React.useEffect(() => {
    if (open) {
      setF(initial ?? { ...blank, id: `REC-${Date.now().toString(36).toUpperCase()}` });
      setTouched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);
  const set = (k: keyof FiscalReconciliationItem) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value }));
  const err = !f.accountCode.trim() || f.accountName.trim().length < 3;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={initial ? 'Ubah baris rekonsiliasi' : 'Tambah koreksi fiskal'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button
            variant="primary"
            onClick={() => {
              setTouched(true);
              if (err) return;
              onSave({ ...f, fiscalAmount: fiscalOf(f) });
              onClose();
            }}
          >
            Simpan
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField label="Kode akun" mono value={f.accountCode} onChange={set('accountCode')} error={touched && !f.accountCode.trim() ? 'Wajib' : undefined} autoFocus />
        <SelectField label="Kelompok" value={f.group} onChange={set('group')}>
          {Object.entries(GROUP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </SelectField>
        <TextField label="Nama akun" value={f.accountName} onChange={set('accountName')} className="sm:col-span-2" error={touched && f.accountName.trim().length < 3 ? 'Minimal 3 karakter' : undefined} />
        <TextField label="Nilai komersial" type="number" value={f.commercialAmount} onChange={set('commercialAmount')} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Koreksi (+)" type="number" min={0} value={f.positiveCorrection} onChange={set('positiveCorrection')} />
          <TextField label="Koreksi (−)" type="number" min={0} value={f.negativeCorrection} onChange={set('negativeCorrection')} />
        </div>
        <TextField label="Alasan koreksi" value={f.correctionReason} onChange={set('correctionReason')} className="sm:col-span-2" />
        <TextField label="Dasar hukum" value={f.legalBasis} onChange={set('legalBasis')} className="sm:col-span-2" placeholder="mis. Pasal 9 ayat (1) huruf a UU PPh" />
      </div>
    </Dialog>
  );
}

// ── Reconciliation tab ───────────────────────────────────────────────────
function ReconTab() {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const entity = ws.activeEntity;
  const country = entity.countryCode;
  const calc = ws.calculationFor(entity.id);
  const credits = calc.credits ?? [];
  const result = computeCit(calc.items, country, calc.apply31EFacility, credits);
  const facility = FACILITY[country];
  const [dialog, setDialog] = useState<{ open: boolean; item: FiscalReconciliationItem | null }>({ open: false, item: null });
  const [del, setDel] = useState<FiscalReconciliationItem | null>(null);
  const findingsByAccount = useMemo(() => {
    const map = new Map<string, { id: string; name: string; open: boolean }[]>();
    ws.findings
      .filter((f) => f.entityId === entity.id && f.correction)
      .forEach((f) => {
        const arr = map.get(f.correction!.accountCode) ?? [];
        arr.push({ id: f.id, name: f.ruleName, open: isUnresolved(ws.reviewOf(f.id).status) });
        map.set(f.correction!.accountCode, arr);
      });
    return map;
  }, [ws, entity.id]);

  const save = (items: FiscalReconciliationItem[], msg: string, audit?: [string, string]) => {
    ws.setCalculation(entity.id, { ...calc, items });
    if (audit) ws.logAudit(audit[0], `Rekonsiliasi ${entity.legalName}`, audit[1]);
    ui.toast(msg);
  };
  const setCredits = (next: CreditLine[]) => ws.setCalculation(entity.id, { ...calc, credits: next });

  return (
    <div className="space-y-6">
      <MetricBand
        label="Posisi rekonsiliasi fiskal"
        lead={
          <BandLead
            eyebrow={result.payable > 0 ? 'Kurang bayar' : 'Lebih bayar'}
            title={money(result.payable || result.overpaid, country)}
            detail={`Pajak terutang ${money(result.taxDue, country)}${result.facilityApplied ? ' · fasilitas tarif diterapkan' : ''}`}
            tone={result.payable > 0 ? 'warning' : 'success'}
          />
        }
        metrics={[
          {
            label: 'Laba komersial',
            value: money(result.commercialProfit, country),
            detail: `Pendapatan ${money(result.revenue, country)}`,
          },
          {
            label: 'Koreksi positif',
            value: `+${money(result.positive, country)}`,
            detail: 'Biaya tidak dapat dikurangkan',
            tone: result.positive > 0 ? 'danger' : undefined,
          },
          {
            label: 'Penghasilan kena pajak',
            value: money(result.taxableIncome, country),
            detail: `Koreksi negatif ${money(result.negative, country)}`,
          },
        ]}
      />

      <Card>
        <CardHeader
          title="Rekonsiliasi laba komersial ke fiskal"
          description="Setiap koreksi wajib memiliki dasar hukum. Koreksi dari kasus yang dikonfirmasi diberi tautan."
          actions={<Button size="sm" icon={<Plus />} onClick={() => setDialog({ open: true, item: null })}>Tambah koreksi</Button>}
        />
        <Table>
          <THead>
            <tr>
              <TH>Akun</TH>
              <TH align="right">Komersial</TH>
              <TH align="right">Koreksi (+)</TH>
              <TH align="right">Koreksi (−)</TH>
              <TH align="right">Fiskal</TH>
              <TH>Dasar koreksi</TH>
              <TH />
            </tr>
          </THead>
          <tbody>
            {calc.items.map((i) => {
              const linked = findingsByAccount.get(i.accountCode) ?? [];
              return (
                <TR key={i.id}>
                  <TD className="min-w-[220px] max-w-[280px]">
                    <div className="text-ink font-medium">{i.accountName}</div>
                    <div className="text-xs text-ink-3"><span className="font-mono">{i.accountCode}</span> · {GROUP_LABEL[i.group]}</div>
                  </TD>
                  <TD align="right" className="text-ink">{money(i.commercialAmount, country)}</TD>
                  <TD align="right" className={i.positiveCorrection ? 'text-danger-700 font-medium' : 'text-ink-4'}>{i.positiveCorrection ? money(i.positiveCorrection, country) : '—'}</TD>
                  <TD align="right" className={i.negativeCorrection ? 'text-success-700 font-medium' : 'text-ink-4'}>{i.negativeCorrection ? money(i.negativeCorrection, country) : '—'}</TD>
                  <TD align="right" className="text-ink font-medium">{money(fiscalOf(i), country)}</TD>
                  <TD className="min-w-[260px]">
                    <div className="text-[13px] text-ink-2 line-clamp-2">{i.correctionReason.replace(/\s*\[[^\]]+\]/g, '') || '—'}</div>
                    {i.legalBasis && <div className="text-xs text-ink-3 mt-0.5">{i.legalBasis}</div>}
                    {linked.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {linked.map((l) => (
                          <button key={l.id} type="button" onClick={() => router.push(`/cases?f=${encodeURIComponent(l.id)}`)} className="cursor-pointer">
                            <Badge tone={l.open ? 'warning' : 'brand'} className="!whitespace-normal !h-auto py-0.5 text-left"><Link2 className="size-3 shrink-0" />{l.name}{l.open ? ' · belum diputuskan' : ''}</Badge>
                          </button>
                        ))}
                      </div>
                    )}
                  </TD>
                  <TD align="right" className="whitespace-nowrap">
                    <IconButton label="Ubah" size="sm" onClick={() => setDialog({ open: true, item: i })}><Pencil /></IconButton>
                    <IconButton label="Hapus" size="sm" onClick={() => setDel(i)}><Trash2 /></IconButton>
                  </TD>
                </TR>
              );
            })}
            <tr className="bg-subtle border-t border-line font-medium">
              <TD className="text-ink">Total</TD>
              <TD align="right" className="text-ink">{money(result.commercialProfit, country)}</TD>
              <TD align="right" className="text-danger-700">{money(result.positive, country)}</TD>
              <TD align="right" className="text-success-700">{money(result.negative, country)}</TD>
              <TD align="right" className="text-ink">{money(result.taxableIncome, country)}</TD>
              <TD colSpan={2} className="text-xs text-ink-3">Laba komersial + koreksi positif − koreksi negatif</TD>
            </tr>
          </tbody>
        </Table>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <Card>
          <CardHeader
            title={`Perhitungan ${country === 'ID' ? 'PPh badan' : 'pajak korporasi'}`}
            description={`Tarif normal ${pct(STANDARD_RATE[country], 0)} · ${MULTI_COUNTRY_DATA[country].authorityShort}`}
          />
          <CardBody className="space-y-4">
            {facility && (
              <div className="rounded-lg border border-line px-3.5 py-3">
                <Switch
                  checked={calc.apply31EFacility}
                  onChange={(v) => {
                    ws.setCalculation(entity.id, { ...calc, apply31EFacility: v });
                    ws.logAudit('TOGGLE_FACILITY', `Rekonsiliasi ${entity.legalName}`, `${facility.label} ${v ? 'diterapkan' : 'tidak diterapkan'}.`);
                  }}
                  label={<span className="font-medium text-ink">{facility.label}</span>}
                />
                <p className="text-xs text-ink-3 mt-1.5 pl-[46px]">{facility.basis}</p>
              </div>
            )}
            <dl className="divide-y divide-line rounded-lg border border-line">
              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-[13px]">
                <dt className="text-ink-2">Penghasilan kena pajak</dt>
                <dd className="text-ink font-medium num">{money(result.taxableIncome, country)}</dd>
              </div>
              {result.steps.map((s) => (
                <div key={s.label} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-[13px]">
                  <dt>
                    <div className="text-ink-2">{s.label}</div>
                    <div className="text-xs text-ink-4 font-mono">{s.formula}</div>
                  </dt>
                  <dd className="text-ink num">{money(s.amount, country)}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-[13px] bg-subtle">
                <dt className="text-ink font-medium">Pajak terutang</dt>
                <dd className="text-ink font-semibold num">{money(result.taxDue, country)}</dd>
              </div>
            </dl>
            <p className="text-xs text-ink-3">Tarif efektif terhadap laba komersial: {pct(result.effectiveRate)}</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Kredit pajak" description="Pajak yang sudah dipotong/dipungut/diangsur tahun berjalan" actions={<Button size="sm" icon={<Plus />} onClick={() => setCredits([...credits, { id: `c-${Date.now().toString(36)}`, label: 'Kredit pajak lain', amount: 0 }])}>Tambah</Button>} />
          <CardBody className="space-y-2">
            {credits.map((c, idx) => (
              <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_150px_auto] gap-2 items-center">
                <Input aria-label="Uraian kredit" value={c.label} onChange={(e) => setCredits(credits.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} />
                <Input aria-label="Nilai kredit" type="number" min={0} className="text-right num" value={c.amount} onChange={(e) => setCredits(credits.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) || 0 } : x)))} />
                <IconButton label="Hapus kredit" size="sm" onClick={() => setCredits(credits.filter((_, i) => i !== idx))}><Trash2 /></IconButton>
              </div>
            ))}
            <div className="flex items-center justify-between pt-3 mt-1 border-t border-line text-[13px]">
              <span className="text-ink-2">Total kredit</span>
              <span className="text-ink font-medium num">{money(result.credits, country)}</span>
            </div>
            <div className={cn('flex items-center justify-between rounded-lg px-3.5 py-3 text-sm', result.payable > 0 ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700')}>
              <span className="font-medium">{result.payable > 0 ? `Kurang bayar (${country === 'ID' ? 'PPh Pasal 29' : 'balance due'})` : 'Lebih bayar'}</span>
              <span className="font-semibold num">{money(result.payable || result.overpaid, country)}</span>
            </div>
            <div className="flex justify-end pt-1">
              <Button variant="primary" iconRight={<ArrowRight />} onClick={() => router.push('/tax-return')}>
                Susun {RETURN_FORM[country].short}
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>

      <LineDialog
        open={dialog.open}
        onClose={() => setDialog({ open: false, item: null })}
        initial={dialog.item}
        onSave={(item) => {
          const exists = calc.items.some((x) => x.id === item.id);
          save(exists ? calc.items.map((x) => (x.id === item.id ? item : x)) : [...calc.items, item], exists ? 'Baris rekonsiliasi diperbarui.' : 'Koreksi fiskal ditambahkan.', [exists ? 'UPDATE_FISCAL_LINE' : 'ADD_FISCAL_CORRECTION', `${item.accountCode} ${item.accountName}: +${item.positiveCorrection} / −${item.negativeCorrection}`]);
        }}
      />
      <ConfirmDialog
        open={Boolean(del)}
        onClose={() => setDel(null)}
        danger
        confirmLabel="Hapus"
        title={`Hapus akun ${del?.accountCode}?`}
        description="Baris dan koreksinya dihapus dari rekonsiliasi."
        onConfirm={() => del && save(calc.items.filter((x) => x.id !== del.id), 'Baris dihapus.', ['DELETE_FISCAL_LINE', `${del.accountCode} ${del.accountName}`])}
      />
    </div>
  );
}

// ── VAT tab ──────────────────────────────────────────────────────────────
function VatTab() {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const entity = ws.activeEntity;
  const country = entity.countryCode;
  const cfg = MULTI_COUNTRY_DATA[country];
  const vatName = cfg.indirectTaxName.split(' ')[0];
  const liveVat = useMemo(
    () => reconcileIndirectTaxByMonth(ws.compliance.documents, ws.findings, ws.compliance.reviews, entity.id, country),
    [ws.compliance.documents, ws.findings, ws.compliance.reviews, entity.id, country],
  );
  const blocked = ws.findings
    .filter((f) => f.entityId === entity.id && (f.rule === 'TBTS' || f.rule === 'MISSING_TRADER' || f.rule === 'DUPLICATE_INVOICE' || f.rule === 'SELF_INVOICING') && ws.reviewOf(f.id).status !== 'dismissed')
    .map((f) => ({ f, doc: ws.compliance.documents.find((d) => d.doc.id === f.documentIds[0])?.doc }))
    .filter((x) => x.doc);
  const blockedTotal = liveVat.totalBlockedInputTax;
  const rows = cfg.monthlyMetrics;
  const last = rows[rows.length - 1];
  const netPayable = Math.max(0, last.ppnKeluaran - last.ppnMasukan + blockedTotal);

  const postVatPayment = () => {
    if (netPayable <= 0) {
      ui.toast('Tidak ada kurang bayar pajak tidak langsung untuk dijadwalkan.', 'info');
      return;
    }
    const now = new Date();
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, country === 'ID' ? 28 : 30));
    const dueDate = nextMonth.toISOString().slice(0, 10);
    const id = `PAY-${entity.id}-VAT-${Date.now().toString(36).toUpperCase()}`;
    const taxType = `${vatName} Kurang Bayar Masa ${shortMonth(last.month)}`;
    ws.setPayments([
      {
        id,
        entityId: entity.id,
        taxType,
        kapKjs: country === 'ID' ? '411211-100' : cfg.authorityShort,
        period: `Masa ${last.month}`,
        amount: Math.round(netPayable),
        dueDate,
        status: 'Belum dibayar',
      },
      ...ws.payments,
    ]);
    ws.logAudit('CREATE_VAT_PAYMENT', `${taxType} · ${entity.legalName}`, `Kurang bayar ${money(netPayable, country)} (termasuk blokir ${money(blockedTotal, country)}).`);
    ui.toast(`${taxType} ditambahkan ke Pembayaran.`, 'success', { label: 'Buka Pembayaran', onClick: () => router.push('/payments') });
  };

  return (
    <div className="space-y-6">
      <MetricBand
        label={`Posisi ${vatName} masa ${shortMonth(last.month)}`}
        lead={
          <BandLead
            eyebrow={`${vatName} kurang bayar · ${shortMonth(last.month)}`}
            title={money(netPayable, country)}
            detail={blockedTotal ? 'Termasuk masukan yang diblokir mesin risiko' : 'Seluruh masukan dapat dikreditkan'}
            tone={blockedTotal ? 'danger' : 'warning'}
          />
        }
        metrics={[
          {
            label: `${vatName} keluaran`,
            value: money(last.ppnKeluaran, country),
            detail: `Masa ${shortMonth(last.month)}`,
          },
          {
            label: `${vatName} masukan (inbox live)`,
            value: money(liveVat.totalCreditableInputTax, country),
            detail: `${liveVat.totalDocs} faktur · total ${money(liveVat.totalInputTax, country)}`,
          },
          {
            label: 'Masukan diblokir',
            value: money(blockedTotal, country),
            detail: `${liveVat.blockedDocumentIds.length} faktur berisiko`,
            tone: blockedTotal ? 'danger' : undefined,
          },
        ]}
      />
      {blocked.length > 0 && (
        <Callout tone="danger" title={`${vatName} masukan dari ${liveVat.blockedDocumentIds.length} faktur tidak dikreditkan`}>
          {blocked.map((b) => `${b.doc!.counterparty.value} (${money(b.doc!.taxAmount.value, country)})`).join(', ')} — menunggu keputusan atau sudah dikonfirmasi berisiko.{' '}
          <Link href="/cases" className="underline">Lihat kasus</Link>
        </Callout>
      )}
      <Card>
        <CardHeader
          title={`Rekonsiliasi ${vatName} masukan dari dokumen (live)`}
          description={`Dihitung langsung dari ${liveVat.totalDocs} faktur di Inbox Dokumen — otomatis memisahkan pajak masukan yang diblokir kasus TBTS, duplikasi, atau Missing Trader.`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => router.push('/documents')}>Buka Dokumen</Button>
              <Button size="sm" variant="primary" icon={<ReceiptText />} onClick={postVatPayment} disabled={netPayable <= 0}>
                Catat setor {vatName}
              </Button>
            </div>
          }
        />
        {liveVat.months.length === 0 ? (
          <CardBody>
            <p className="text-xs text-ink-3">Belum ada faktur pajak masukan untuk entitas ini di Inbox Dokumen.</p>
          </CardBody>
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Periode</TH>
                <TH align="right">Faktur</TH>
                <TH align="right">DPP</TH>
                <TH align="right">{vatName} masukan</TH>
                <TH align="right">Diblokir risiko</TH>
                <TH align="right">Dapat dikreditkan</TH>
              </tr>
            </THead>
            <tbody>
              {liveVat.months.map((m) => (
                <TR key={m.monthKey}>
                  <TD className="font-mono text-xs text-ink">{m.monthKey}</TD>
                  <TD align="right" className="num">
                    <span className="text-ink">{m.docCount}</span>
                    {m.flaggedCount > 0 && <Badge tone="danger" className="ml-1.5">{m.flaggedCount} risiko</Badge>}
                  </TD>
                  <TD align="right" className="num">{money(m.taxableBase, country)}</TD>
                  <TD align="right" className="num text-ink">{money(m.totalInputTax, country)}</TD>
                  <TD align="right" className={cn('num', m.blockedInputTax ? 'text-danger-700 font-medium' : 'text-ink-4')}>
                    {m.blockedInputTax ? `−${money(m.blockedInputTax, country)}` : '—'}
                  </TD>
                  <TD align="right" className="num text-success-700 font-medium">{money(m.creditableInputTax, country)}</TD>
                </TR>
              ))}
              <tr className="bg-subtle border-t border-line font-medium">
                <TD className="text-ink">Total inbox</TD>
                <TD align="right" className="num text-ink">{liveVat.totalDocs}</TD>
                <TD align="right" className="num text-ink">{money(liveVat.totalTaxableBase, country)}</TD>
                <TD align="right" className="num text-ink">{money(liveVat.totalInputTax, country)}</TD>
                <TD align="right" className="num text-danger-700">{liveVat.totalBlockedInputTax ? `−${money(liveVat.totalBlockedInputTax, country)}` : '—'}</TD>
                <TD align="right" className="num text-success-700">{money(liveVat.totalCreditableInputTax, country)}</TD>
              </tr>
            </tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title={`Rekapitulasi ${vatName} per masa`} description={cfg.filingFormName} />
        <Table>
          <THead>
            <tr>
              <TH>Masa</TH>
              <TH align="right">Penyerahan (omzet)</TH>
              <TH align="right">{vatName} keluaran</TH>
              <TH align="right">{vatName} masukan</TH>
              <TH align="right">Selisih</TH>
              <TH align="right">Anomali</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((m) => {
              const diff = m.ppnKeluaran - m.ppnMasukan;
              return (
                <TR key={m.month}>
                  <TD className="text-ink">{m.month}</TD>
                  <TD align="right">{money(m.omzet, country)}</TD>
                  <TD align="right" className="text-ink">{money(m.ppnKeluaran, country)}</TD>
                  <TD align="right" className="text-ink">{money(m.ppnMasukan, country)}</TD>
                  <TD align="right" className="text-ink font-medium">{money(diff, country)}</TD>
                  <TD align="right">{m.anomalyCount ? <Badge tone={m.anomalyCount > 2 ? 'danger' : 'warning'}>{m.anomalyCount}</Badge> : <span className="text-ink-4">0</span>}</TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

// ── Withholding tax calculator ───────────────────────────────────────────
const WHT_TYPES: Record<string, { id: string; label: string; kapKjs: string; rate: (o: { hasId: boolean; treaty: boolean }) => number; base?: number; basis: string; idToggle?: string; treatyToggle?: boolean }[]> = {
  ID: [
    { id: 'pph23', label: 'PPh 23 — jasa teknik/manajemen/konsultan', kapKjs: '411124-104', rate: ({ hasId }) => (hasId ? 0.02 : 0.04), basis: 'Pasal 23 UU PPh; tarif 100% lebih tinggi tanpa NPWP', idToggle: 'Penerima punya NPWP' },
    { id: 'pph4', label: 'PPh 4(2) — sewa tanah/bangunan', kapKjs: '411128-403', rate: () => 0.1, basis: 'PP 34/2017 — final 10%' },
    { id: 'pph21', label: 'PPh 21 — bukan pegawai', kapKjs: '411121-100', rate: () => 0.05, base: 0.5, basis: 'PMK 168/2023 — DPP 50% × bruto, tarif Pasal 17 lapisan pertama' },
    { id: 'pph26', label: 'PPh 26 — WPLN (royalti/jasa)', kapKjs: '411127-104', rate: ({ treaty }) => (treaty ? 0.1 : 0.2), basis: 'Pasal 26 UU PPh; tarif P3B dengan DGT', treatyToggle: true },
  ],
  SG: [
    { id: 'svc', label: 'Section 12(7) — technical services', kapKjs: 'IRAS-S45-SVC', rate: () => 0.17, basis: 'ITA s.12(7) & s.45 — prevailing corporate rate' },
    { id: 'roy', label: 'Royalty to non-resident', kapKjs: 'IRAS-S45-ROY', rate: ({ treaty }) => (treaty ? 0.08 : 0.1), basis: 'ITA s.12(7); reduced under DTA', treatyToggle: true },
    { id: 'int', label: 'Interest to non-resident', kapKjs: 'IRAS-S45-INT', rate: ({ treaty }) => (treaty ? 0.1 : 0.15), basis: 'ITA s.12(6)', treatyToggle: true },
  ],
  MY: [
    { id: 'roy', label: 'Royalti — Seksyen 109', kapKjs: 'LHDN-CP37', rate: ({ treaty }) => (treaty ? 0.08 : 0.1), basis: 'ITA 1967 s.109', treatyToggle: true },
    { id: 'svc', label: 'Perkhidmatan — Seksyen 109B', kapKjs: 'LHDN-CP37D', rate: () => 0.1, basis: 'ITA 1967 s.109B' },
    { id: 'int', label: 'Faedah — Seksyen 109', kapKjs: 'LHDN-CP37', rate: ({ treaty }) => (treaty ? 0.1 : 0.15), basis: 'ITA 1967 s.109', treatyToggle: true },
  ],
  US: [
    { id: 'fdap', label: 'FDAP income to foreign person', kapKjs: 'IRS-1042S', rate: ({ treaty }) => (treaty ? 0.1 : 0.3), basis: 'IRC §1442 — Form 1042-S; treaty rate with W-8BEN-E', treatyToggle: true },
    { id: 'backup', label: 'Backup withholding (no TIN)', kapKjs: 'IRS-945', rate: ({ hasId }) => (hasId ? 0 : 0.24), basis: 'IRC §3406', idToggle: 'Penerima memberikan TIN (W-9)' },
  ],
};

function WhtTab() {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const entity = ws.activeEntity;
  const country = ws.country;
  const types = WHT_TYPES[country];
  const [typeId, setTypeId] = useState(types[0].id);
  const [counterparty, setCounterparty] = useState('');
  const [period, setPeriod] = useState(`Masa ${new Date().toISOString().slice(0, 7)}`);
  const [gross, setGross] = useState(country === 'ID' ? 25_000_000 : 10_000);
  const [hasId, setHasId] = useState(true);
  const [treaty, setTreaty] = useState(true);
  const t = types.find((x) => x.id === typeId) ?? types[0];
  const base = gross * (t.base ?? 1);
  const rate = t.rate({ hasId, treaty });
  const tax = Math.round(base * rate);
  React.useEffect(() => setTypeId(types[0].id), [country, types]);

  const scheduleWht = () => {
    if (tax <= 0) {
      ui.toast('Nilai pajak dipotong adalah 0; tidak ada kewajiban setor.', 'info');
      return;
    }
    const now = new Date();
    const payDue = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + (country === 'SG' ? 2 : 1), country === 'ID' ? 10 : 15))
      .toISOString()
      .slice(0, 10);
    const fileDue = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + (country === 'SG' ? 2 : 1), country === 'ID' ? 20 : 15))
      .toISOString()
      .slice(0, 10);
    const stamp = Date.now().toString(36).toUpperCase();
    const shortType = t.label.split('—')[0].trim();
    const suffix = counterparty.trim() ? ` (${counterparty.trim()})` : '';
    const taxTitle = `${shortType}${suffix}`;

    ws.setPayments([
      {
        id: `PAY-WHT-${stamp}`,
        entityId: entity.id,
        taxType: taxTitle,
        kapKjs: t.kapKjs,
        period: period.trim() || '-',
        amount: tax,
        dueDate: payDue,
        status: 'Belum dibayar',
      },
      ...ws.payments,
    ]);
    ws.setCalendar([
      ...ws.calendar,
      {
        id: `EVT-WHT-${stamp}`,
        entityId: entity.id,
        title: `Lapor bukti potong ${taxTitle}`,
        jurisdiction: `${entity.flag} ${entity.jurisdictionName}`,
        taxType: shortType,
        dueDate: fileDue,
        status: 'Upcoming',
        assignee: ws.persona.name,
        regulationBasis: t.basis,
        description: `Setor ${money(tax, country)} (batas setor ${payDue}) & laporkan SPT Masa / bukti potong (${period}).`,
        reminder: true,
      },
    ]);
    ws.logAudit('SCHEDULE_WHT_LIABILITY', `${taxTitle} · ${entity.legalName}`, `Kewajiban ${money(tax, country)} (${t.kapKjs}) & tenggat kalender dibuat.`);
    ui.toast(`${taxTitle} (${money(tax, country)}) dijadwalkan di Pembayaran & Kalender.`, 'success', {
      label: 'Buka Pembayaran',
      onClick: () => router.push('/payments'),
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      <Card>
        <CardHeader title="Kalkulator pemotongan pajak" description={`${entity.flag} ${MULTI_COUNTRY_DATA[country].authorityShort}`} />
        <CardBody className="space-y-4">
          <SelectField label="Jenis penghasilan" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            {types.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </SelectField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField label="Penerima / vendor (opsional)" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} placeholder="mis. PT Konsultan Nusantara" />
            <TextField label="Masa pajak" value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Masa 2026-11" />
          </div>
          <TextField label={`Penghasilan bruto (${MULTI_COUNTRY_DATA[country].currencyCode})`} type="number" min={0} value={gross} onChange={(e) => setGross(Number(e.target.value) || 0)} />
          {t.idToggle && <Switch checked={hasId} onChange={setHasId} label={t.idToggle} />}
          {t.treatyToggle && <Switch checked={treaty} onChange={setTreaty} label="Formulir treaty valid (DGT / COR / W-8BEN-E)" />}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Hasil & tindak lanjut" description={`Kode setoran: ${t.kapKjs}`} />
        <CardBody className="space-y-4">
          <dl className="divide-y divide-line rounded-lg border border-line text-[13px]">
            <div className="flex justify-between px-3.5 py-2.5"><dt className="text-ink-2">Dasar pengenaan</dt><dd className="text-ink num">{money(base, country)}</dd></div>
            <div className="flex justify-between px-3.5 py-2.5"><dt className="text-ink-2">Tarif</dt><dd className="text-ink num">{pct(rate, 2)}</dd></div>
            <div className="flex justify-between px-3.5 py-2.5 bg-subtle"><dt className="text-ink font-medium">Pajak dipotong</dt><dd className="text-ink font-semibold num">{money(tax, country)}</dd></div>
            <div className="flex justify-between px-3.5 py-2.5"><dt className="text-ink-2">Diterima penerima</dt><dd className="text-ink num">{money(gross - tax, country)}</dd></div>
          </dl>
          <Callout tone="neutral" icon={<Info />}>{t.basis}</Callout>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" icon={<CalendarPlus />} disabled={tax <= 0} onClick={scheduleWht}>
              Buat kewajiban & tenggat
            </Button>
            <Button size="sm" onClick={() => ui.askCopilot(`Jelaskan pemotongan ${t.label} atas ${money(gross, country)} untuk ${entity.legalName}, termasuk bukti potong dan tenggat setor/lapor.`)}>
              Tanya Copilot
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

// ── What-if simulator ────────────────────────────────────────────────────
function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[13px] text-ink-2 mb-1.5">
        {label}
        <span className={cn('font-medium num', value > 0 ? 'text-success-700' : value < 0 ? 'text-danger-700' : 'text-ink')}>{value > 0 ? '+' : ''}{value}%</span>
      </span>
      <input
        type="range"
        min={-50}
        max={50}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider"
        style={{ '--v': `${((value + 50) / 100) * 100}%` } as React.CSSProperties}
      />
    </label>
  );
}

function WhatIfTab() {
  const ws = useWorkspace();
  const entity = ws.activeEntity;
  const country = entity.countryCode;
  const calc = ws.calculationFor(entity.id);
  const [revenuePct, setRevenuePct] = useState(0);
  const [expensePct, setExpensePct] = useState(0);
  const [cleanCorrections, setCleanCorrections] = useState(false);
  const [facility, setFacility] = useState(calc.apply31EFacility);
  const base = computeCit(calc.items, country, calc.apply31EFacility, calc.credits ?? []);
  const scenarioItems = calc.items.map((i) => {
    const income = i.group === 'PENDAPATAN' || i.group === 'PENDAPATAN_LAIN';
    const factor = 1 + (income ? revenuePct : expensePct) / 100;
    return { ...i, commercialAmount: Math.round(i.commercialAmount * factor), positiveCorrection: cleanCorrections ? 0 : i.positiveCorrection };
  });
  const sc = computeCit(scenarioItems, country, facility, calc.credits ?? []);
  const delta = sc.taxDue - base.taxDue;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-4 sm:gap-6">
      <Card>
        <CardHeader title="Asumsi skenario" description="Tidak mengubah data rekonsiliasi" />
        <CardBody className="space-y-5">
          <Slider label="Perubahan pendapatan" value={revenuePct} onChange={setRevenuePct} />
          <Slider label="Perubahan beban" value={expensePct} onChange={setExpensePct} />
          <Switch checked={cleanCorrections} onChange={setCleanCorrections} label="Semua biaya lolos uji (tanpa koreksi positif)" />
          {FACILITY[country] && <Switch checked={facility} onChange={setFacility} label={FACILITY[country]!.label} />}
          <Button variant="ghost" size="sm" onClick={() => { setRevenuePct(0); setExpensePct(0); setCleanCorrections(false); setFacility(calc.apply31EFacility); }}>Reset skenario</Button>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Dampak" />
        <Table>
          <THead>
            <tr>
              <TH />
              <TH align="right">Saat ini</TH>
              <TH align="right">Skenario</TH>
              <TH align="right">Selisih</TH>
            </tr>
          </THead>
          <tbody>
            {[
              ['Laba komersial', base.commercialProfit, sc.commercialProfit],
              ['Penghasilan kena pajak', base.taxableIncome, sc.taxableIncome],
              ['Pajak terutang', base.taxDue, sc.taxDue],
              ['Kurang (lebih) bayar', base.payable - base.overpaid, sc.payable - sc.overpaid],
            ].map(([label, a, b]) => (
              <TR key={label as string}>
                <TD className="text-ink">{label}</TD>
                <TD align="right">{money(a as number, country)}</TD>
                <TD align="right" className="text-ink font-medium">{money(b as number, country)}</TD>
                <TD align="right" className={cn((b as number) - (a as number) > 0 ? 'text-danger-700' : (b as number) - (a as number) < 0 ? 'text-success-700' : 'text-ink-4')}>
                  {(b as number) - (a as number) === 0 ? '—' : `${(b as number) - (a as number) > 0 ? '+' : ''}${money((b as number) - (a as number), country)}`}
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
        <CardBody className="pt-4">
          <Callout tone={delta > 0 ? 'warning' : delta < 0 ? 'success' : 'neutral'}>
            {delta === 0 ? 'Skenario sama dengan posisi saat ini.' : `Pajak terutang ${delta > 0 ? 'naik' : 'turun'} ${money(Math.abs(delta), country)} (tarif efektif ${pct(sc.effectiveRate)}).`}
          </Callout>
        </CardBody>
      </Card>
    </div>
  );
}

const VALID_TABS: Tab[] = ['recon', 'smart', 'vat', 'wht', 'whatif'];

export function CalculationPage() {
  const ws = useWorkspace();
  const params = useSearchParams();
  const initialTab = params.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(initialTab && VALID_TABS.includes(initialTab) ? initialTab : 'recon');
  const country = ws.country;
  const entity = ws.activeEntity;
  const calc = ws.calculationFor(entity.id);

  useEffect(() => {
    const q = params.get('tab') as Tab | null;
    if (q && VALID_TABS.includes(q)) setTab(q);
  }, [params]);

  const smartBadgeCount = useMemo(() => {
    const res = analyzeTaxPosition({
      items: calc.items,
      country,
      applyFacility: calc.apply31EFacility,
      credits: calc.credits ?? [],
      findings: ws.findings.filter((f) => f.entityId === entity.id),
      reviewOf: ws.reviewOf,
      benchmarks: MULTI_COUNTRY_DATA[country].industryBenchmarks,
    });
    return (
      res.pendingCorrections.count +
      (res.regimes.bestToggleSaving > 0 ? 1 : 0) +
      res.anomalies.filter((a) => a.severity !== 'info').length
    );
  }, [calc.items, calc.apply31EFacility, calc.credits, country, ws.findings, ws.reviewOf, entity.id]);

  return (
    <div>
      <PageHeader
        next={<CycleNext current="/calculation" />}
        eyebrow={<span>Langkah 4 dari 6 · Siklus kepatuhan</span>}
        title="Rekonsiliasi & komputasi pintar"
        description={`${entity.flag} ${entity.legalName} · tahun pajak 2026 · ${RETURN_FORM[country].name}`}
      />
      <Tabs<Tab>
        className="mb-5"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'recon', label: 'Rekonsiliasi & PPh badan' },
          { id: 'smart', label: 'Komputasi pintar', icon: <Sparkles />, count: smartBadgeCount || undefined },
          { id: 'vat', label: country === 'ID' ? 'PPN masukan/keluaran' : 'Indirect tax' },
          { id: 'wht', label: 'Pemotongan pajak' },
          { id: 'whatif', label: 'Simulasi what-if' },
        ]}
      />
      {tab === 'recon' && <ReconTab />}
      {tab === 'smart' && <SmartAdvisor onOpenRecon={() => setTab('recon')} />}
      {tab === 'vat' && <VatTab />}
      {tab === 'wht' && <WhtTab />}
      {tab === 'whatif' && <WhatIfTab />}
      <CycleFooter current="/calculation" />
    </div>
  );
}
