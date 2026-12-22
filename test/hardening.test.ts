import { afterEach, describe, expect, it } from 'vitest';
import { parseAmount } from '../src/lib/scan';
import { clientAddress, rateLimit, resetRateLimits } from '../src/lib/server/rateLimit';
import { isCrossSiteRequest } from '../src/lib/server/guard';
import { vatDueDate } from '../src/lib/schedule';
import { nowWib, todayIso } from '../src/lib/format';
import { generateStatutoryDeadlines } from '../src/lib/statutoryCalendar';
import { SEED_COMPANIES } from '../src/data/seed';
import { computeCit, DEFAULT_CREDITS } from '../src/lib/cit';
import { fiscalReconciliationData } from '../src/data/indonesiaTaxData';
import { SAMPLE_DOCUMENTS, newCorrectionLine, runRiskEngine } from '../src/lib/compliance';
import { recommendationFor } from '../src/lib/investigation';
import { investigate } from '../src/lib/ai/investigator';

describe('parseAmount', () => {
  it('reads Indonesian thousands separators', () => {
    expect(parseAmount('28.500', 'ID')).toBe(28_500);
    expect(parseAmount('Rp 3.135.000', 'ID')).toBe(3_135_000);
    expect(parseAmount('28.500.000,00', 'ID')).toBe(28_500_000);
    expect(parseAmount('28,5', 'ID')).toBe(28.5);
  });

  it('reads the comma-thousands convention of the other jurisdictions', () => {
    expect(parseAmount('28,500.00', 'US')).toBe(28_500);
    expect(parseAmount('S$ 1,250', 'SG')).toBe(1_250);
    expect(parseAmount('28.5', 'MY')).toBe(28.5);
  });

  it('keeps a normalised number a decimal in every country', () => {
    expect(parseAmount('28500000.00', 'ID')).toBe(28_500_000);
    expect(parseAmount('0.5', 'ID')).toBe(0.5);
    expect(parseAmount('1250,50', 'US')).toBe(1250.5);
  });

  it('rejects text without an amount and negative amounts', () => {
    expect(parseAmount('n/a', 'ID')).toBeUndefined();
    expect(parseAmount('-5', 'ID')).toBeUndefined();
  });
});

describe('rate limiter', () => {
  afterEach(() => resetRateLimits());

  it('keys on the hop the platform appended, not the one the caller sent', () => {
    expect(clientAddress(new Headers({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }))).toBe('203.0.113.7');
    expect(clientAddress(new Headers({ 'x-forwarded-for': '203.0.113.7' }))).toBe('203.0.113.7');
    expect(clientAddress(new Headers())).toBe('local');
  });

  it('blocks past the limit inside a window', () => {
    expect(rateLimit('a', 2)).toBe(true);
    expect(rateLimit('a', 2)).toBe(true);
    expect(rateLimit('a', 2)).toBe(false);
    expect(rateLimit('b', 2)).toBe(true);
  });

  it('does not grow without bound', () => {
    expect(rateLimit('first', 1)).toBe(true);
    expect(rateLimit('first', 1)).toBe(false);
    for (let i = 0; i < 5_001; i += 1) rateLimit(`caller-${i}`, 1);
    // The oldest window was shed to stay under the cap, so its key starts over.
    expect(rateLimit('first', 1)).toBe(true);
  });
});

describe('cross-site guard', () => {
  const req = (headers: Record<string, string>) => new Request('https://app.example/api/db/reset', { method: 'POST', headers });

  it('trusts the browser-set fetch metadata first', () => {
    expect(isCrossSiteRequest(req({ 'sec-fetch-site': 'same-origin' }))).toBe(false);
    expect(isCrossSiteRequest(req({ 'sec-fetch-site': 'none' }))).toBe(false);
    expect(isCrossSiteRequest(req({ 'sec-fetch-site': 'cross-site' }))).toBe(true);
    expect(isCrossSiteRequest(req({ 'sec-fetch-site': 'same-site' }))).toBe(true);
  });

  it('falls back to comparing Origin with Host', () => {
    expect(isCrossSiteRequest(req({ origin: 'https://evil.example', host: 'app.example' }))).toBe(true);
    expect(isCrossSiteRequest(req({ origin: 'https://app.example', host: 'app.example' }))).toBe(false);
  });

  it('lets non-browser callers through', () => {
    expect(isCrossSiteRequest(req({}))).toBe(false);
  });
});

describe('dates', () => {
  it('derives the VAT due date from the period', () => {
    expect(vatDueDate('Oct 2026', 28)).toBe('2026-11-28');
    expect(vatDueDate('Okt 2026', 28)).toBe('2026-11-28');
    expect(vatDueDate('Dec 2026', 30)).toBe('2027-01-30');
  });

  it('never rolls past the end of a short month', () => {
    expect(vatDueDate('Jan 2027', 30)).toBe('2027-02-28');
  });

  it('names today by the local calendar', () => {
    expect(todayIso(new Date(2026, 11, 23, 6, 30))).toBe('2026-12-23');
  });

  it('stamps the audit trail with Jakarta time', () => {
    expect(nowWib(new Date('2026-12-22T23:30:05Z'))).toBe('2026-12-23 06:30:05 WIB');
    expect(nowWib(new Date('2026-12-22T17:00:00Z'))).toBe('2026-12-23 00:00:00 WIB');
  });
});

describe('statutory calendar ids', () => {
  const parent = SEED_COMPANIES.find((e) => e.countryCode === 'ID')!;
  const sibling = { ...parent, id: 'ENT-ID-009', legalName: 'PT Nusantara Dua' };

  it('are unique across two entities in one country', () => {
    const a = generateStatutoryDeadlines(parent, 2027, [], 'Tax team').created;
    const b = generateStatutoryDeadlines(sibling, 2027, [], 'Tax team').created;
    expect(a.length).toBeGreaterThan(0);
    const ids = [...a, ...b].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('do not depend on which deadlines already exist', () => {
    const all = generateStatutoryDeadlines(parent, 2027, [], 'Tax team').created;
    const rest = generateStatutoryDeadlines(parent, 2027, all.slice(0, 3), 'Tax team').created;
    expect(rest.map((e) => e.id)).toEqual(all.slice(3).map((e) => e.id));
  });
});

describe('fiscal correction on an account without a reconciliation line', () => {
  it('raises taxable income by the correction and leaves commercial profit alone', () => {
    const before = computeCit(fiscalReconciliationData, 'ID', true, DEFAULT_CREDITS.ID);
    const line = newCorrectionLine('REC-TEST', { accountCode: '9990', accountName: 'Biaya lain-lain', amount: 120_000_000, basis: 'Pasal 9 ayat (1) UU PPh' }, '[F-1]', 'TBTS');
    const after = computeCit([...fiscalReconciliationData, line], 'ID', true, DEFAULT_CREDITS.ID);
    expect(after.commercialProfit).toBe(before.commercialProfit);
    expect(after.taxableIncome - before.taxableIncome).toBe(120_000_000);
    expect(after.taxDue).toBeGreaterThan(before.taxDue);
  });
});

describe('investigation recommendation', () => {
  const ENTITIES = [{ id: 'ENT-ID-001', legalName: 'PT Nusantara Kreasi Digital Tbk', countryCode: 'ID' as const, taxId: '0013948214012000' }];
  const finding = runRiskEngine(SAMPLE_DOCUMENTS, ENTITIES).findings.find((f) => f.rule === 'TBTS')!;
  const reply = (parts: unknown[]) => new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] }), { status: 200 });
  const previousKey = process.env.GEMINI_API_KEY;
  afterEach(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });

  it('does not accept "dismiss" from the model when the tools flagged risk', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    const responses = [
      reply([{ functionCall: { name: 'tax_math', args: { documentId: 'DOC-ID-001' } } }]),
      reply([{ functionCall: { name: 'vendor_master', args: { name: 'CV Mega Suplai Abadi' } } }]),
      reply([{ text: JSON.stringify({ brief: [{ text: 'Tidak ada masalah.', steps: [1] }], recommendation: 'dismiss', draftNote: 'Tolak (aman): tidak ada masalah.' }) }]),
    ];
    const fetchImpl = (async () => responses.shift()!) as unknown as typeof fetch;
    const inv = await investigate({ finding, documents: SAMPLE_DOCUMENTS }, 'PT Nusantara Kreasi Digital Tbk', fetchImpl);
    expect(inv.engine.mode).toBe('live');
    expect(inv.steps.some((s) => s.signal === 'risk')).toBe(true);
    expect(inv.recommendation).toBe(recommendationFor(inv.steps));
    expect(inv.recommendation).not.toBe('dismiss');
    expect(inv.draftNote).not.toMatch(/^Tolak/);
  });
});
