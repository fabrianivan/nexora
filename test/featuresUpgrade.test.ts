import { describe, expect, it } from 'vitest';
import { SAMPLE_DOCUMENTS, runRiskEngine, type WorkspaceDocument } from '../src/lib/compliance';
import { caseChecks } from '../src/lib/cases';
import { runOffline } from '../src/lib/investigation';
import { offlineBadge } from '../src/lib/ai/badge';
import { RULE_SOURCES, corpusChunk } from '../src/data/taxCorpus';
import { parseDocumentsCsv, SAMPLE_IMPORT_CSV } from '../src/lib/documentImport';
import { buildVendorDirectory } from '../src/lib/vendors';
import { buildDefenseDossier } from '../src/lib/defenseDossier';
import { reconcileIndirectTaxByMonth } from '../src/lib/vatReconciliation';
import { composeOffline, confidenceFor, selectChunks, toCitations, type CopilotRequest } from '../src/lib/ai/copilot';
import { generateStatutoryDeadlines } from '../src/lib/statutoryCalendar';
import { SEED_COMPANIES } from '../src/data/seed';

const ENTITIES = [
  { id: 'ENT-ID-001', legalName: 'PT Nusantara Kreasi Digital Tbk', countryCode: 'ID' as const, taxId: '0013948214012000' },
  { id: 'ENT-SG-002', legalName: 'Nusantara FinTech Pte. Ltd.', countryCode: 'SG' as const, taxId: '202319482K' },
  { id: 'ENT-MY-003', legalName: 'Nusantara Digital Solutions Sdn. Bhd.', countryCode: 'MY' as const, taxId: 'C25849102090' },
  { id: 'ENT-US-004', legalName: 'Nusantara AI Technologies, Inc.', countryCode: 'US' as const, taxId: '88-4920193' },
];

function makeDoc(partial: {
  id: string;
  entityId?: string;
  country?: 'ID' | 'SG' | 'MY' | 'US';
  number: string;
  date: string;
  vendor: string;
  taxId: string;
  base: number;
  tax?: number;
  validated?: boolean;
  evidence?: boolean;
  deductible?: boolean;
}): WorkspaceDocument {
  const country = partial.country ?? 'ID';
  const tax = partial.tax ?? Math.round(partial.base * 0.11);
  return {
    status: 'extracted',
    uploadedBy: 'Test',
    ledger: { accountCode: '5100', accountName: 'Beban Pokok Pendapatan' },
    doc: {
      id: partial.id,
      entityId: partial.entityId ?? 'ENT-ID-001',
      country,
      type: 'e_invoice',
      attachmentName: `${partial.id}.pdf`,
      attachmentType: 'application/pdf',
      attachmentSize: 100_000,
      number: { value: partial.number, source: 'manual', confidence: 1 },
      date: { value: partial.date, source: 'manual', confidence: 1 },
      counterparty: { value: partial.vendor, source: 'manual', confidence: 1 },
      counterpartyTaxId: { value: partial.taxId, source: 'manual', confidence: 1 },
      taxableBase: { value: partial.base, source: 'manual', confidence: 1 },
      taxAmount: { value: tax, source: 'manual', confidence: 1 },
      totalAmount: { value: partial.base + tax, source: 'manual', confidence: 1 },
      ownershipPercentage: { value: null, source: 'manual', confidence: 1 },
      invoiceUuid: { value: `UUID-${partial.id}`, source: 'manual', confidence: 1 },
      taxIdValidated: partial.validated ?? true,
      hasSupportingEvidence: partial.evidence ?? true,
      deductible: partial.deductible ?? true,
      createdAt: '2026-10-01T00:00:00.000Z',
    },
  };
}

describe('upgraded fraud & compliance rules', () => {
  it('grounds every new rule in the tax corpus', () => {
    for (const rule of ['DUPLICATE_INVOICE', 'INVALID_TAX_ID_FORMAT', 'FUTURE_DATED_INVOICE', 'ROUND_AMOUNT_RISK', 'SELF_INVOICING']) {
      const ids = RULE_SOURCES[rule];
      expect(ids?.length, rule).toBeGreaterThan(0);
      for (const id of ids) expect(corpusChunk(id), id).toBeDefined();
    }
  });

  it('detects duplicate invoice numbers, invalid tax ID format, future dates, round amount without evidence, and self-invoicing', () => {
    const docs: WorkspaceDocument[] = [
      makeDoc({ id: 'D1', number: '010.000-26.00090001', date: '2026-08-10', vendor: 'PT Mitra A', taxId: '0123456789012000', base: 50_000_000 }),
      makeDoc({ id: 'D2', number: '010.000-26.00090001', date: '2026-08-11', vendor: 'PT Mitra A', taxId: '0123456789012000', base: 50_000_000 }),
      makeDoc({ id: 'D3', number: '010.000-26.00090002', date: '2099-01-15', vendor: 'CV Format Salah', taxId: '12345', base: 200_000_000, evidence: false }),
      makeDoc({ id: 'D4', number: '010.000-26.00090003', date: '2026-08-12', vendor: 'Self Co', taxId: '0013948214012000', base: 30_000_000 }),
    ];

    const { findings } = runRiskEngine(docs, ENTITIES);
    const rules = findings.map((f) => f.rule);
    expect(rules).toEqual(
      expect.arrayContaining([
        'DUPLICATE_INVOICE',
        'INVALID_TAX_ID_FORMAT',
        'FUTURE_DATED_INVOICE',
        'ROUND_AMOUNT_RISK',
        'SELF_INVOICING',
      ]),
    );

    const dup = findings.find((f) => f.rule === 'DUPLICATE_INVOICE')!;
    expect(dup.documentIds).toEqual(['D1', 'D2']);
    expect(dup.correction?.amount).toBe(50_000_000);
    expect(caseChecks(dup, docs).some((c) => c.id === 'duplicate' && c.status === 'fail')).toBe(true);

    const inv = runOffline({ finding: dup, documents: docs }, offlineBadge());
    expect(inv.steps[0].tool).toBe('duplicate_check');
    expect(inv.steps[0].signal).toBe('risk');
  });
});

describe('bulk CSV / e-Faktur import', () => {
  it('parses Indonesian Coretax sample CSV and detects errors cleanly', () => {
    const res = parseDocumentsCsv(SAMPLE_IMPORT_CSV.ID, 'ENT-ID-001', 'ID');
    expect(res.errorCount).toBe(0);
    expect(res.validDocs).toHaveLength(3);
    expect(res.validDocs[0].doc.taxableBase.value).toBe(85_000_000);
    expect(res.validDocs[0].doc.taxIdValidated).toBe(true);
    expect(res.validDocs[2].doc.taxIdValidated).toBe(false);
    expect(res.validDocs[2].doc.hasSupportingEvidence).toBe(false);
  });

  it('supports semicolon delimiter, DD/MM/YYYY dates, Indonesian thousands, and reports row errors', () => {
    const csv = [
      'Nomor Faktur;Tanggal;Nama Lawan Transaksi;NPWP;DPP;PPN',
      '010.000-26.00055555;15/09/2026;"PT Maju, Bersama";0123456789012000;120.000.000;13.200.000',
      ';bad-date;X;;-5;0',
    ].join('\n');
    const res = parseDocumentsCsv(csv, 'ENT-ID-001', 'ID');
    expect(res.delimiter).toBe(';');
    expect(res.validDocs).toHaveLength(1);
    expect(res.validDocs[0].doc.date.value).toBe('2026-09-15');
    expect(res.validDocs[0].doc.counterparty.value).toBe('PT Maju, Bersama');
    expect(res.validDocs[0].doc.taxableBase.value).toBe(120_000_000);
    expect(res.errorCount).toBe(1);
    expect(res.rows[1].errors.length).toBeGreaterThanOrEqual(4);
  });
});

describe('vendor risk directory', () => {
  it('aggregates vendors with risk scores, tax ID conflicts, and spend shares', () => {
    const { findings } = runRiskEngine(SAMPLE_DOCUMENTS, ENTITIES);
    const dir = buildVendorDirectory(SAMPLE_DOCUMENTS, findings, {});
    expect(dir.length).toBeGreaterThan(5);
    const totalShare = dir.reduce((s, v) => s + v.spendSharePct, 0);
    expect(totalShare).toBeGreaterThan(99);
    expect(totalShare).toBeLessThan(101);

    const sinar = dir.find((v) => v.name === 'PT Sinar Logistik Nusantara')!;
    expect(sinar.hasTaxIdConflict).toBe(true);
    expect(sinar.taxIds).toHaveLength(2);
    expect(sinar.riskTier).toBe('high');

    const cloudServe = dir.find((v) => v.name === 'CloudServe Asia Pte. Ltd.')!;
    expect(cloudServe.riskTier).toBe('low');
    expect(cloudServe.riskScore).toBe(0);
  });
});

describe('SP2DK & audit defense dossier', () => {
  it('builds a structured self-correction dossier for confirmed TBTS findings', () => {
    const { findings } = runRiskEngine(SAMPLE_DOCUMENTS, ENTITIES);
    const tbts = findings.find((f) => f.rule === 'TBTS')!;
    const dossier = buildDefenseDossier({
      finding: tbts,
      entity: SEED_COMPANIES[0],
      documents: SAMPLE_DOCUMENTS,
      review: { status: 'confirmed', decidedBy: 'Dewi Anggraini', history: [] },
      preparedBy: 'Dewi Anggraini (Group CFO)',
      nowIso: '2026-11-29T10:00:00.000Z',
    });
    expect(dossier.posture).toBe('self_correction');
    expect(dossier.referenceNo).toMatch(/^NXR-DEF-ID-20261129-/);
    expect(dossier.financialSummary.blockedIndirectTax).toBe(12_000_000);
    expect(dossier.financialSummary.correctionAmount).toBe(120_000_000);
    expect(dossier.markdown).toContain('# Kertas Kerja Pembelaan & Draf Tanggapan SP2DK');
    expect(dossier.markdown).toContain('010.000-26.00004417');
  });
});

describe('live document-linked VAT reconciliation', () => {
  it('separates blocked TBTS input VAT from creditable input VAT and honors dismissed reviews', () => {
    const { findings } = runRiskEngine(SAMPLE_DOCUMENTS, ENTITIES);
    const liveOpen = reconcileIndirectTaxByMonth(SAMPLE_DOCUMENTS, findings, {}, 'ENT-ID-001', 'ID');
    expect(liveOpen.totalDocs).toBe(11);
    expect(liveOpen.totalBlockedInputTax).toBe(12_000_000);
    expect(liveOpen.totalCreditableInputTax).toBe(liveOpen.totalInputTax - 12_000_000);

    const tbts = findings.find((f) => f.rule === 'TBTS')!;
    const liveDismissed = reconcileIndirectTaxByMonth(
      SAMPLE_DOCUMENTS,
      findings,
      { [tbts.id]: { status: 'dismissed', history: [] } },
      'ENT-ID-001',
      'ID',
    );
    expect(liveDismissed.totalBlockedInputTax).toBe(0);
    expect(liveDismissed.totalCreditableInputTax).toBe(liveDismissed.totalInputTax);
  });
});

describe('workspace-aware Tax Copilot', () => {
  const snapshot = {
    reconciliation: {
      entityName: 'PT Nusantara Kreasi Digital Tbk',
      country: 'ID' as const,
      commercialProfit: 750_000_000,
      positiveCorrection: 140_000_000,
      negativeCorrection: 15_000_000,
      taxableIncome: 875_000_000,
      taxDue: 105_968_500,
      credits: 80_000_000,
      payable: 25_968_500,
      overpaid: 0,
      effectiveRate: 0.141,
      returnStatus: 'Draft',
    },
    payments: [
      { id: 'PAY-1', entityName: 'PT Nusantara Kreasi Digital Tbk', country: 'ID' as const, taxType: 'PPh 23 Masa Oktober', amount: 18_500_000, dueDate: '2026-11-10', status: 'Terlambat' },
    ],
    deadlines: [
      { id: 'EVT-1', entityName: 'PT Nusantara Kreasi Digital Tbk', title: 'Lapor SPT Masa PPN', taxType: 'PPN', dueDate: '2026-11-30', status: 'Upcoming' },
    ],
  };

  it('grounds CIT reconciliation questions in live workspace data with clickable citations', () => {
    const req: CopilotRequest = {
      question: 'Berapa posisi rekonsiliasi, PPh badan terutang, dan kurang bayar saat ini?',
      country: 'ID',
      workspace: snapshot,
    };
    const chunks = selectChunks(req);
    const out = composeOffline(req, chunks);
    expect(out.grounded).toBe(true);
    expect(out.reply).toContain('Rp 105.968.500');
    expect(out.reply).toContain('Rp 25.968.500');
    const cits = toCitations(out.used);
    expect(cits.some((c) => c.href === '/calculation')).toBe(true);
    expect(confidenceFor(out.grounded, out.used).confidence).toBe('Tinggi');
  });

  it('grounds payment and deadline questions in live workspace data', () => {
    const req: CopilotRequest = {
      question: 'Apa kewajiban pembayaran pajak yang terlambat dan tenggat terdekat?',
      country: 'ID',
      workspace: snapshot,
    };
    const out = composeOffline(req, selectChunks(req));
    expect(out.grounded).toBe(true);
    expect(out.reply).toContain('PPh 23 Masa Oktober');
    expect(out.reply).toContain('Lapor SPT Masa PPN');
    const cits = toCitations(out.used);
    expect(cits.some((c) => c.href === '/payments')).toBe(true);
    expect(cits.some((c) => c.href === '/calendar')).toBe(true);
  });

  it('still refuses to hallucinate for unsupported topics even with workspace snapshot present', () => {
    const req: CopilotRequest = {
      question: 'Bagaimana aturan pajak karbon untuk pabrik semen?',
      country: 'ID',
      workspace: snapshot,
    };
    const chunks = selectChunks(req);
    expect(chunks).toHaveLength(0);
    expect(composeOffline(req, chunks).grounded).toBe(false);
  });
});

describe('statutory calendar auto-generator', () => {
  it('generates jurisdiction-specific schedules and deduplicates on re-run', () => {
    const idEnt = SEED_COMPANIES.find((e) => e.countryCode === 'ID')!;
    const sgEnt = SEED_COMPANIES.find((e) => e.countryCode === 'SG')!;
    const myEnt = SEED_COMPANIES.find((e) => e.countryCode === 'MY')!;
    const usEnt = SEED_COMPANIES.find((e) => e.countryCode === 'US')!;

    const first = generateStatutoryDeadlines(idEnt, 2027, [], 'Dewi');
    expect(first.created).toHaveLength(25); // 12 PPh + 12 PPN + 1 SPT 1771
    expect(first.skippedExisting).toBe(0);

    const second = generateStatutoryDeadlines(idEnt, 2027, first.created, 'Dewi');
    expect(second.created).toHaveLength(0);
    expect(second.skippedExisting).toBe(25);

    expect(generateStatutoryDeadlines(sgEnt, 2027, [], 'Marcus').created).toHaveLength(6);
    expect(generateStatutoryDeadlines(myEnt, 2027, [], 'Siti').created).toHaveLength(13);
    expect(generateStatutoryDeadlines(usEnt, 2027, [], 'Rachel').created).toHaveLength(5);
  });
});
