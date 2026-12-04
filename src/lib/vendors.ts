/**
 * Counterparty / Vendor Risk Directory — deterministic intelligence engine.
 * Aggregates invoices, tax IDs, validation/evidence health, spend concentration,
 * and open/confirmed risk findings per vendor across the accessible scope.
 */
import type { CountryCode } from '@/data/multiCountryTaxData';
import type { FindingReview, RiskFinding, WorkspaceDocument } from './compliance';
import { isUnresolved } from './compliance';
import { toIdr } from './fx';

export type VendorRiskTier = 'high' | 'medium' | 'low';

export interface VendorProfileSummary {
  id: string;
  name: string;
  taxIds: string[];
  hasTaxIdConflict: boolean;
  countries: CountryCode[];
  primaryCountry: CountryCode;
  entityIds: string[];
  invoiceCount: number;
  validatedCount: number;
  evidenceCount: number;
  totalBaseIdr: number;
  totalTaxIdr: number;
  totalSpendIdr: number;
  totalSpendNative: number;
  singleCurrency: boolean;
  spendSharePct: number;
  openFindingIds: string[];
  confirmedFindingIds: string[];
  totalFindings: number;
  worstSeverity: 'critical' | 'high' | 'medium' | null;
  riskScore: number;
  riskTier: VendorRiskTier;
  riskReasons: string[];
  documentIds: string[];
  latestDate: string;
}

const norm = (s: string) => s.trim().toLowerCase();

export function buildVendorDirectory(
  documents: WorkspaceDocument[],
  findings: RiskFinding[],
  reviews: Record<string, FindingReview>,
): VendorProfileSummary[] {
  const invoices = documents.filter((d) => d.doc.type === 'e_invoice');
  if (!invoices.length) return [];

  const groups = new Map<string, WorkspaceDocument[]>();
  for (const w of invoices) {
    const key = norm(w.doc.counterparty.value);
    const list = groups.get(key) ?? [];
    list.push(w);
    groups.set(key, list);
  }

  const grandTotalIdr = invoices.reduce((sum, w) => sum + toIdr(w.doc.totalAmount.value, w.doc.country), 0) || 1;
  const profiles: VendorProfileSummary[] = [];

  for (const [key, docs] of groups.entries()) {
    const docIdSet = new Set(docs.map((d) => d.doc.id));
    const relatedFindings = findings.filter((f) => f.documentIds.some((id) => docIdSet.has(id)));
    const openFindings = relatedFindings.filter((f) => isUnresolved(reviews[f.id]?.status ?? 'open'));
    const confirmedFindings = relatedFindings.filter((f) => reviews[f.id]?.status === 'confirmed');

    const taxIds = [...new Set(docs.map((d) => d.doc.counterpartyTaxId.value.trim()).filter(Boolean))];
    const normTaxIds = new Set(taxIds.map((t) => t.replace(/\W/g, '').toUpperCase()));
    const hasTaxIdConflict = normTaxIds.size > 1;
    const countries = [...new Set(docs.map((d) => d.doc.country))];
    const entityIds = [...new Set(docs.map((d) => d.doc.entityId))];
    const validatedCount = docs.filter((d) => d.doc.taxIdValidated).length;
    const evidenceCount = docs.filter((d) => d.doc.hasSupportingEvidence).length;

    const totalBaseIdr = docs.reduce((s, d) => s + toIdr(d.doc.taxableBase.value, d.doc.country), 0);
    const totalTaxIdr = docs.reduce((s, d) => s + toIdr(d.doc.taxAmount.value, d.doc.country), 0);
    const totalSpendIdr = docs.reduce((s, d) => s + toIdr(d.doc.totalAmount.value, d.doc.country), 0);
    const totalSpendNative = docs.reduce((s, d) => s + d.doc.totalAmount.value, 0);
    const spendSharePct = Math.round((totalSpendIdr / grandTotalIdr) * 1000) / 10;

    const activeFindings = [...openFindings, ...confirmedFindings];
    const worstSeverity: 'critical' | 'high' | 'medium' | null = activeFindings.some((f) => f.severity === 'critical')
      ? 'critical'
      : activeFindings.some((f) => f.severity === 'high')
        ? 'high'
        : activeFindings.some((f) => f.severity === 'medium')
          ? 'medium'
          : null;

    let riskScore = 0;
    const riskReasons: string[] = [];
    if (worstSeverity === 'critical') {
      riskScore += 45;
      riskReasons.push('Memiliki kasus risiko kritis');
    } else if (worstSeverity === 'high') {
      riskScore += 30;
      riskReasons.push('Memiliki kasus risiko tinggi');
    } else if (worstSeverity === 'medium') {
      riskScore += 15;
    }
    if (openFindings.length > 0) riskScore += Math.min(25, openFindings.length * 10);
    if (confirmedFindings.length > 0) {
      riskScore += 20;
      riskReasons.push(`${confirmedFindings.length} temuan telah dikonfirmasi`);
    }
    if (hasTaxIdConflict) {
      riskScore += 20;
      riskReasons.push(`Memakai ${normTaxIds.size} identitas pajak berbeda`);
    }
    if (validatedCount < docs.length) {
      riskScore += 15;
      riskReasons.push(`${docs.length - validatedCount} faktur belum tervalidasi otoritas`);
    }
    if (evidenceCount < docs.length) {
      riskScore += 10;
      riskReasons.push(`${docs.length - evidenceCount} faktur tanpa bukti pendukung`);
    }
    riskScore = Math.min(100, riskScore);
    const riskTier: VendorRiskTier = riskScore >= 55 ? 'high' : riskScore >= 20 ? 'medium' : 'low';

    const latestDate = docs.map((d) => d.doc.date.value).sort().slice(-1)[0] ?? '';

    profiles.push({
      id: `VND-${key.replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      name: docs[0].doc.counterparty.value,
      taxIds,
      hasTaxIdConflict,
      countries,
      primaryCountry: countries[0],
      entityIds,
      invoiceCount: docs.length,
      validatedCount,
      evidenceCount,
      totalBaseIdr,
      totalTaxIdr,
      totalSpendIdr,
      totalSpendNative,
      singleCurrency: countries.length === 1,
      spendSharePct,
      openFindingIds: openFindings.map((f) => f.id),
      confirmedFindingIds: confirmedFindings.map((f) => f.id),
      totalFindings: relatedFindings.length,
      worstSeverity,
      riskScore,
      riskTier,
      riskReasons,
      documentIds: docs.map((d) => d.doc.id),
      latestDate,
    });
  }

  return profiles.sort((a, b) => b.riskScore - a.riskScore || b.totalSpendIdr - a.totalSpendIdr);
}
