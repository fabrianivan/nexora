/**
 * Live document-linked indirect tax (PPN / GST / SST / Sales Tax) reconciliation.
 * Aggregates actual workspace e_invoice documents by YYYY-MM period and separates
 * creditable input tax from risk-blocked input tax.
 */
import type { CountryCode } from '@/data/multiCountryTaxData';
import type { FindingReview, RiskFinding, WorkspaceDocument } from './compliance';

const BLOCKING_VAT_RULES = new Set(['TBTS', 'MISSING_TRADER', 'DUPLICATE_INVOICE', 'SELF_INVOICING']);

export interface MonthlyInputTaxRow {
  monthKey: string; // YYYY-MM
  docCount: number;
  verifiedCount: number;
  flaggedCount: number;
  taxableBase: number;
  totalInputTax: number;
  blockedInputTax: number;
  creditableInputTax: number;
}

export interface LiveVatSummary {
  entityId: string;
  country: CountryCode;
  months: MonthlyInputTaxRow[];
  totalDocs: number;
  totalTaxableBase: number;
  totalInputTax: number;
  totalBlockedInputTax: number;
  totalCreditableInputTax: number;
  blockedDocumentIds: string[];
}

export function reconcileIndirectTaxByMonth(
  documents: WorkspaceDocument[],
  findings: RiskFinding[],
  reviews: Record<string, FindingReview>,
  entityId: string,
  country: CountryCode,
): LiveVatSummary {
  const invoices = documents.filter((d) => d.doc.entityId === entityId && d.doc.type === 'e_invoice');

  // Identify documents whose input tax is blocked by an undismissed blocking risk rule.
  const blockedDocIds = new Set<string>();
  const flaggedDocIds = new Set<string>();
  for (const f of findings) {
    if (f.entityId !== entityId) continue;
    const status = reviews[f.id]?.status ?? 'open';
    if (status === 'dismissed') continue;
    for (const id of f.documentIds) flaggedDocIds.add(id);
    if (BLOCKING_VAT_RULES.has(f.rule)) {
      if (f.rule === 'DUPLICATE_INVOICE') {
        // Only the duplicate copies beyond the first are blocked.
        f.documentIds.slice(1).forEach((id) => blockedDocIds.add(id));
      } else {
        f.documentIds.forEach((id) => blockedDocIds.add(id));
      }
    }
  }

  const byMonth = new Map<string, MonthlyInputTaxRow>();
  for (const w of invoices) {
    const key = w.doc.date.value.slice(0, 7) || 'unknown';
    const row = byMonth.get(key) ?? {
      monthKey: key,
      docCount: 0,
      verifiedCount: 0,
      flaggedCount: 0,
      taxableBase: 0,
      totalInputTax: 0,
      blockedInputTax: 0,
      creditableInputTax: 0,
    };
    const tax = w.doc.taxAmount.value;
    const isBlocked = blockedDocIds.has(w.doc.id);
    row.docCount += 1;
    if (w.status === 'verified') row.verifiedCount += 1;
    if (flaggedDocIds.has(w.doc.id)) row.flaggedCount += 1;
    row.taxableBase += w.doc.taxableBase.value;
    row.totalInputTax += tax;
    if (isBlocked) row.blockedInputTax += tax;
    row.creditableInputTax = row.totalInputTax - row.blockedInputTax;
    byMonth.set(key, row);
  }

  const months = [...byMonth.values()].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const totalTaxableBase = months.reduce((s, m) => s + m.taxableBase, 0);
  const totalInputTax = months.reduce((s, m) => s + m.totalInputTax, 0);
  const totalBlockedInputTax = months.reduce((s, m) => s + m.blockedInputTax, 0);

  return {
    entityId,
    country,
    months,
    totalDocs: invoices.length,
    totalTaxableBase,
    totalInputTax,
    totalBlockedInputTax,
    totalCreditableInputTax: totalInputTax - totalBlockedInputTax,
    blockedDocumentIds: [...blockedDocIds],
  };
}
