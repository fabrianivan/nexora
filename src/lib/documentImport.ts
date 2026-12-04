/**
 * Bulk CSV / e-Faktur document parser & mapper.
 * Pure & deterministic — handles comma or semicolon CSV, quoted fields, BOM,
 * standard Nexora headers and Indonesian Coretax/e-Faktur header aliases.
 */
import type { CountryCode } from '@/data/multiCountryTaxData';
import type { LedgerLink, WorkspaceDocument } from './compliance';
import { TAX_CONFIG } from './tax';

export interface ParsedImportRow {
  rowNumber: number;
  doc?: WorkspaceDocument;
  errors: string[];
  warnings: string[];
}

export interface BulkImportParseResult {
  rows: ParsedImportRow[];
  validDocs: WorkspaceDocument[];
  errorCount: number;
  delimiter: ',' | ';';
}

const DEFAULT_LEDGERS: Record<string, LedgerLink> = {
  '5100': { accountCode: '5100', accountName: 'Beban Pokok Pendapatan' },
  '6100': { accountCode: '6100', accountName: 'Beban Gaji, Tunjangan & Honorarium' },
  '6200': { accountCode: '6200', accountName: 'Beban Pemasaran, Jamuan & Representasi' },
  '6300': { accountCode: '6300', accountName: 'Beban Sewa Kantor, Utilitas & Operasional Umum' },
};

const HEADER_ALIASES: Record<string, string[]> = {
  number: ['number', 'no', 'nomor', 'nomor_faktur', 'nomor faktur', 'invoice_number', 'invoice no', 'nsfp', 'faktur'],
  date: ['date', 'tanggal', 'tanggal_faktur', 'tanggal faktur', 'invoice_date', 'tgl'],
  vendor: ['vendor', 'counterparty', 'nama', 'nama_vendor', 'nama lawan transaksi', 'lawan_transaksi', 'supplier', 'pemasok'],
  vendorTaxId: ['vendortaxid', 'vendor_tax_id', 'taxid', 'tax_id', 'npwp', 'npwp_vendor', 'npwp lawan transaksi', 'uen', 'tin', 'ein'],
  base: ['base', 'dpp', 'taxable_base', 'taxablebase', 'jumlah_dpp', 'nilai_dpp', 'subtotal'],
  tax: ['tax', 'ppn', 'gst', 'sst', 'tax_amount', 'taxamount', 'jumlah_ppn', 'pajak'],
  ledger: ['ledger', 'account', 'akun', 'kode_akun', 'account_code', 'coa'],
  uuid: ['uuid', 'invoice_uuid', 'myinvois_uuid'],
  validated: ['validated', 'pkp_valid', 'tax_id_validated', 'tervalidasi'],
  evidence: ['evidence', 'bukti', 'has_evidence', 'has_supporting_evidence', 'bukti_pendukung'],
  deductible: ['deductible', 'dapat_dibiayakan'],
};

function detectDelimiter(headerLine: string): ',' | ';' {
  const semi = (headerLine.match(/;/g) ?? []).length;
  const comma = (headerLine.match(/,/g) ?? []).length;
  return semi > comma ? ';' : ',';
}

function splitCsvLines(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === '\n' && !inQuotes) {
      if (current.trim().length > 0) lines.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) lines.push(current);
  return lines;
}

function parseCsvRow(line: string, delimiter: ',' | ';'): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = raw.trim().toLowerCase();
  if (['true', '1', 'ya', 'yes', 'y', 'valid', 'aktif'].includes(v)) return true;
  if (['false', '0', 'tidak', 'no', 'n', 'invalid', 'belum'].includes(v)) return false;
  return fallback;
}

function parseNumber(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  // Strip currency prefixes and spaces, normalize thousand separators carefully
  const s = raw.replace(/^(?:rp|idr|sgd|myr|usd|\$|rm)\s*/i, '').replace(/\s+/g, '');
  // If format is Indonesian e.g. 120.000.000 or 120.000,50
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s)) {
    return Number(s.replace(/\./g, '').replace(',', '.'));
  }
  // If format has commas as thousands e.g. 120,000,000.50
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) {
    return Number(s.replace(/,/g, ''));
  }
  return Number(s.replace(',', '.'));
}

function normalizeDate(raw: string): string | null {
  const v = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  return null;
}

export function parseDocumentsCsv(
  csvText: string,
  entityId: string,
  country: CountryCode,
  uploadedBy = 'Impor massal CSV',
  idPrefix = `DOC-${country}-IMP`,
): BulkImportParseResult {
  const lines = splitCsvLines(csvText);
  if (lines.length < 2) {
    return { rows: [], validDocs: [], errorCount: lines.length === 0 ? 0 : 1, delimiter: ',' };
  }

  const delimiter = detectDelimiter(lines[0]);
  const normHeader = (h: string) => h.toLowerCase().replace(/[\s_-]+/g, '');
  const rawHeaders = parseCsvRow(lines[0], delimiter).map(normHeader);
  const colIndex: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const normalizedAliases = aliases.map(normHeader);
    const idx = rawHeaders.findIndex((h) => normalizedAliases.includes(h));
    if (idx >= 0) colIndex[key] = idx;
  }

  const rate = TAX_CONFIG[country].indirectRate;
  const nowIso = new Date().toISOString();
  const stamp = Date.now().toString(36).toUpperCase();
  const rows: ParsedImportRow[] = [];
  const validDocs: WorkspaceDocument[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvRow(lines[i], delimiter);
    const get = (k: string) => (colIndex[k] !== undefined ? cells[colIndex[k]] ?? '' : '');
    const errors: string[] = [];
    const warnings: string[] = [];

    const number = get('number').trim();
    const rawDate = get('date').trim();
    const date = normalizeDate(rawDate);
    const vendor = get('vendor').trim();
    const vendorTaxId = get('vendorTaxId').trim();
    const base = parseNumber(get('base'));
    const rawTax = get('tax').trim();
    const tax = rawTax === '' ? Math.round((Number.isFinite(base) ? base : 0) * rate) : parseNumber(rawTax);

    if (!number) errors.push('Nomor faktur kosong');
    if (!date) errors.push(`Format tanggal tidak valid (${rawDate || 'kosong'})`);
    if (vendor.length < 2) errors.push('Nama vendor wajib minimal 2 karakter');
    if (!vendorTaxId) errors.push('Identitas pajak (NPWP/UEN/TIN/EIN) kosong');
    if (!Number.isFinite(base) || base <= 0) errors.push('DPP harus angka > 0');
    if (!Number.isFinite(tax) || tax < 0) errors.push('Nilai pajak tidak valid');

    if (errors.length > 0) {
      rows.push({ rowNumber: i + 1, errors, warnings });
      continue;
    }

    const ledgerCode = get('ledger').trim() || '5100';
    const ledger = DEFAULT_LEDGERS[ledgerCode] ?? { accountCode: ledgerCode, accountName: `Akun ${ledgerCode}` };
    const validated = parseBool(get('validated'), false);
    const evidence = parseBool(get('evidence'), true);
    const deductible = parseBool(get('deductible'), true);
    const uuid = get('uuid').trim() || (country === 'MY' ? '' : `UUID-${stamp}-${i}`);

    if (!validated) warnings.push('Vendor belum ditandai tervalidasi (akan diuji mesin risiko)');
    if (!evidence) warnings.push('Tanpa bukti pendukung');

    const id = `${idPrefix}-${stamp}-${String(i).padStart(3, '0')}`;
    const doc: WorkspaceDocument = {
      status: 'extracted',
      uploadedBy,
      ledger,
      doc: {
        id,
        entityId,
        country,
        type: 'e_invoice',
        attachmentName: `batch-row-${i + 1}-${number.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`,
        attachmentType: 'application/pdf',
        attachmentSize: 95_000,
        number: { value: number, source: 'manual', confidence: 1 },
        date: { value: date!, source: 'manual', confidence: 1 },
        counterparty: { value: vendor, source: 'manual', confidence: 1 },
        counterpartyTaxId: { value: vendorTaxId, source: 'manual', confidence: 1 },
        taxableBase: { value: Math.round(base), source: 'manual', confidence: 1 },
        taxAmount: { value: Math.round(tax), source: 'manual', confidence: 1 },
        totalAmount: { value: Math.round(base) + Math.round(tax), source: 'manual', confidence: 1 },
        ownershipPercentage: { value: null, source: 'manual', confidence: 1 },
        invoiceUuid: { value: uuid, source: 'manual', confidence: 1 },
        taxIdValidated: validated,
        hasSupportingEvidence: evidence,
        deductible,
        createdAt: nowIso,
      },
    };
    rows.push({ rowNumber: i + 1, doc, errors: [], warnings });
    validDocs.push(doc);
  }

  return {
    rows,
    validDocs,
    errorCount: rows.filter((r) => r.errors.length > 0).length,
    delimiter,
  };
}

export const SAMPLE_IMPORT_CSV: Record<CountryCode, string> = {
  ID: [
    'Nomor Faktur,Tanggal,Nama Lawan Transaksi,NPWP,DPP,PPN,Kode Akun,Tervalidasi,Bukti Pendukung,Deductible',
    '010.000-26.00012001,2026-10-05,PT Telkom Infrastruktur Indonesia,0100001310930000,85000000,9350000,6300,ya,ya,ya',
    '010.000-26.00005120,2026-10-12,PT Awan Data Indonesia,0213456789012000,150000000,16500000,5100,ya,ya,ya',
    '010.000-26.00012009,2026-10-18,CV Solusi Kilat Mandiri,99887766,150000000,16500000,6200,tidak,tidak,ya',
  ].join('\n'),
  SG: [
    'number,date,vendor,vendorTaxId,base,tax,ledger,validated,evidence,deductible',
    'SG-INV-26-0911,2026-10-03,Singtel Enterprise Pte Ltd,199201624D,14500,1305,6300,true,true,true',
    'SG-INV-26-0912,2026-10-14,QuickTrade Offshore Ltd,INVALID-UEN,20000,1800,5100,false,false,true',
  ].join('\n'),
  MY: [
    'number,date,vendor,vendorTaxId,base,tax,uuid,ledger,validated,evidence,deductible',
    'MY-EINV-26-2001,2026-10-06,Maxis Broadband Sdn Bhd,C1234567890,22000,1760,MY-UUID-991029,6300,true,true,true',
    'MY-EINV-26-2002,2026-10-15,Delta Supply Sdn Bhd,C5544332211,30000,2400,,5100,true,false,true',
  ].join('\n'),
  US: [
    'number,date,vendor,vendorTaxId,base,tax,ledger,validated,evidence,deductible',
    'US-INV-26-5011,2026-10-02,Stripe Infrastructure Inc,27-0465600,19200,0,6300,true,true,true',
    'US-INV-26-5012,2026-10-19,Summit Advisory LLC,12-345,25000,0,6200,false,false,false',
  ].join('\n'),
};
