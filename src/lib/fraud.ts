import { taxIdPatterns, type CountryCode, type TaxDocument } from './domain';
import { TAX_CONFIG } from './tax';

export type Severity = 'critical' | 'high' | 'medium';
export interface Finding { id: string; entityId: string; country: CountryCode; severity: Severity; rule: string; explanation: string; evidence: string; remediation: string; date: string }
const finding = (doc: TaxDocument, rule: string, severity: Severity, explanation: string, evidence: string, remediation: string): Finding => ({ id: `${rule}:${doc.id}`, entityId: doc.entityId, country: doc.country, severity, rule, explanation, evidence, remediation, date: doc.date.value });

export function zScores(values: number[], minimum = 5): number[] | null {
  if (values.length < minimum) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const deviation = Math.sqrt(variance);
  return values.map((value) => deviation === 0 ? 0 : (value - mean) / deviation);
}

export interface DetectFraudOptions {
  /** ISO date YYYY-MM-DD used as reference for future-dated invoice detection. Defaults to tomorrow UTC. */
  referenceDate?: string;
}

function defaultCutoffIso(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function detectFraud(documents: TaxDocument[], options?: DetectFraudOptions): { findings: Finding[]; zScoreReady: boolean } {
  const findings: Finding[] = [];
  const invoices = documents.filter((doc) => doc.type === 'e_invoice');
  const cutoffIso = options?.referenceDate ?? defaultCutoffIso();

  for (const doc of invoices) {
    const expectedTax = doc.taxableBase.value * TAX_CONFIG[doc.country].indirectRate;
    if (doc.country === 'ID' && (!doc.taxIdValidated || Math.abs(doc.taxAmount.value - expectedTax) > 1)) findings.push(finding(doc, 'TBTS', 'critical', 'Indikator risiko TBTS: identitas vendor belum tervalidasi atau nominal PPN berbeda dari asumsi tarif standar Nexora. Ini perlu verifikasi, bukan kesimpulan fraud.', `${doc.number.value}: pajak ${doc.taxAmount.value}, asumsi tarif standar ${expectedTax}`, 'Verifikasi NSFP, ketentuan tarif/pengecualian yang berlaku, vendor, dan bukti transaksi sebelum mengambil tindakan.'));
    if (doc.country === 'SG' && !doc.taxIdValidated) findings.push(finding(doc, 'MISSING_TRADER', 'critical', 'Registrasi pemasok tidak tervalidasi sehingga ada risiko Missing Trader Fraud.', doc.counterparty.value, 'Tahan klaim GST dan lakukan due diligence pemasok.'));
    if (doc.country === 'MY' && !doc.invoiceUuid.value.trim()) findings.push(finding(doc, 'MYINVOIS_UUID', 'high', 'Dokumen tidak memiliki UUID MyInvois.', doc.number.value, 'Minta e-Invoice tervalidasi LHDN sebelum mengklaim biaya.'));
    if (!doc.deductible || !doc.hasSupportingEvidence) findings.push(finding(doc, 'NON_DEDUCTIBLE', 'medium', 'Biaya ditandai non-deductible atau tidak memiliki bukti pendukung.', doc.attachmentName, 'Lengkapi bukti atau lakukan koreksi fiskal positif.'));

    // Statutory tax ID format check (NPWP 15/16 digit, SG UEN, MY TIN, US EIN)
    const normalizedTaxId = doc.counterpartyTaxId.value.replace(/[ .-]/g, '');
    if (normalizedTaxId && !taxIdPatterns[doc.country].test(normalizedTaxId)) {
      findings.push(finding(
        doc,
        'INVALID_TAX_ID_FORMAT',
        'high',
        `Format identitas pajak lawan transaksi (${doc.counterpartyTaxId.value}) tidak sesuai standar ${doc.country}.`,
        `${doc.number.value}: ${doc.counterpartyTaxId.value}`,
        'Perbaiki identitas pajak sesuai registrasi resmi (NPWP 16 digit / UEN / TIN / EIN) sebelum pelaporan atau pengkreditan pajak masukan.',
      ));
    }

    // Future-dated / post-period invoice detection
    if (/^\d{4}-\d{2}-\d{2}$/.test(doc.date.value) && doc.date.value > cutoffIso) {
      findings.push(finding(
        doc,
        'FUTURE_DATED_INVOICE',
        'high',
        `Tanggal faktur (${doc.date.value}) melewati tanggal berjalan — indikasi salah pisah batas (cut-off) atau pengkreditan terlalu dini.`,
        `${doc.number.value}: tanggal ${doc.date.value}`,
        'Verifikasi tanggal penyerahan barang/jasa sebenarnya dan tunda pengkreditan pajak masukan sampai masa pajak yang tepat.',
      ));
    }

    // Exact large round amount without supporting evidence (classic fictitious invoice signal)
    const minRound = doc.country === 'ID' ? 100_000_000 : 10_000;
    const stepRound = doc.country === 'ID' ? 50_000_000 : 10_000;
    if (doc.taxableBase.value >= minRound && doc.taxableBase.value % stepRound === 0 && !doc.hasSupportingEvidence) {
      findings.push(finding(
        doc,
        'ROUND_AMOUNT_RISK',
        'medium',
        `Nominal DPP bulat besar (${doc.taxableBase.value.toLocaleString('id-ID')}) tanpa bukti pendukung — pola yang sering muncul pada tagihan estimasi atau fiktif.`,
        `${doc.number.value}: DPP ${doc.taxableBase.value}`,
        'Minta rincian item, kontrak, dan berita acara serah terima sebelum membebankan biaya atau mengkreditkan pajak.',
      ));
    }
  }

  // Duplicate invoice number detection within the same entity
  const byNumber = new Map<string, TaxDocument[]>();
  invoices.forEach((doc) => {
    const num = doc.number.value.trim().toUpperCase();
    if (!num) return;
    const key = `${doc.entityId}|${num}`;
    byNumber.set(key, [...(byNumber.get(key) ?? []), doc]);
  });
  byNumber.forEach((docs) => {
    if (docs.length >= 2) {
      findings.push(finding(
        docs[0],
        'DUPLICATE_INVOICE',
        'critical',
        `Nomor faktur ${docs[0].number.value} muncul ${docs.length} kali di entitas yang sama — risiko pengkreditan Pajak Masukan dan pembebanan ganda.`,
        docs.map((doc) => doc.id).join(', '),
        'Batalkan duplikasi pencatatan/pengkreditan faktur dan lakukan koreksi fiskal bila biaya tercatat lebih dari sekali.',
      ));
    }
  });

  const groups = new Map<string, TaxDocument[]>();
  invoices.forEach((doc) => { const key = `${doc.entityId}|${doc.counterparty.value.toLowerCase()}|${doc.date.value}`; groups.set(key, [...(groups.get(key) ?? []), doc]); });
  groups.forEach((docs) => { if (docs.length >= 3) findings.push(finding(docs[0], 'SPLIT_INVOICING', 'high', `${docs.length} invoice vendor yang sama dibuat pada tanggal yang sama.`, docs.map((doc) => doc.number.value).join(', '), 'Gabungkan review invoice dan verifikasi kontrak/otorisasi transaksi.')); });
  const byEntity = new Map<string, TaxDocument[]>();
  invoices.forEach((doc) => byEntity.set(doc.entityId, [...(byEntity.get(doc.entityId) ?? []), doc]));
  let zScoreReady = false;
  byEntity.forEach((entityInvoices) => {
    const scores = zScores(entityInvoices.map((doc) => doc.totalAmount.value));
    if (!scores) return;
    zScoreReady = true;
    scores.forEach((score, index) => { if (Math.abs(score) >= 2) findings.push(finding(entityInvoices[index], 'Z_SCORE', 'high', `Nilai invoice menyimpang dengan Z-Score ${score.toFixed(2)}.`, entityInvoices[index].number.value, 'Bandingkan dengan kontrak, PO, dan histori vendor.')); });
  });
  return { findings, zScoreReady };
}
