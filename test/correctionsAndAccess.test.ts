import { describe, expect, it } from 'vitest';
import { computeCit, DEFAULT_CREDITS } from '../src/lib/cit';
import { fiscalReconciliationData } from '../src/data/indonesiaTaxData';
import {
  SAMPLE_DOCUMENTS,
  applyCorrectionToItems,
  canApprove,
  correctionsLost,
  createInitialComplianceState,
  isCorrectionPending,
  isCorrectionReflected,
  newCorrectionLine,
  proposeDecision,
  removeCorrectionFromItems,
  removeFindingCorrections,
  reopen,
  runRiskEngine,
  type Actor,
  type FindingReview,
} from '../src/lib/compliance';
import {
  actorIdFor,
  createInitialAccountState,
  isViewOnlyMember,
  personaIdForMember,
  resolveActiveMember,
  roleDefFor,
  type TeamMember,
} from '../src/lib/account';

const ENTITIES = [{ id: 'ENT-ID-001', legalName: 'PT Nusantara Kreasi Digital Tbk', countryCode: 'ID' as const, taxId: '0013948214012000' }];
const taxable = (items: typeof fiscalReconciliationData) => computeCit(items, 'ID', true, DEFAULT_CREDITS.ID).taxableIncome;
const correction = { accountCode: '5100', accountName: 'Beban Pokok Pendapatan', amount: 40_000_000, basis: 'Pasal 9 ayat (1) UU PPh' };

describe('taking a fiscal correction back out of the reconciliation', () => {
  it('undoes an applied correction exactly', () => {
    const applied = applyCorrectionToItems(fiscalReconciliationData, correction, '[F-1]', 'Faktur ganda');
    expect(taxable(applied.items) - taxable(fiscalReconciliationData)).toBe(40_000_000);

    const undone = removeCorrectionFromItems(applied.items, correction, '[F-1]');
    expect(undone.changed).toBe(true);
    expect(undone.items).toEqual(fiscalReconciliationData);
  });

  it('drops a line that existed only for the correction', () => {
    const own = { ...correction, accountCode: '9990' };
    const withLine = [...fiscalReconciliationData, newCorrectionLine('REC-TEST', own, '[F-2]', 'TBTS')];
    const undone = removeCorrectionFromItems(withLine, own, '[F-2]');
    expect(undone.items).toEqual(fiscalReconciliationData);
  });

  it('leaves a correction keyed in by hand, and other cases on the same line, alone', () => {
    const manual = fiscalReconciliationData.map((i) => (i.accountCode === '5100' ? { ...i } : i));
    expect(removeCorrectionFromItems(manual, correction, '[F-1]')).toEqual({ items: manual, changed: false });

    const first = applyCorrectionToItems(fiscalReconciliationData, correction, '[F-1]', 'Faktur ganda').items;
    const both = applyCorrectionToItems(first, { ...correction, amount: 5_000_000 }, '[F-3]', 'TBTS').items;
    const undone = removeCorrectionFromItems(both, correction, '[F-1]').items;
    const line = undone.find((i) => i.accountCode === '5100')!;
    expect(line.correctionReason).toContain('[F-3]');
    expect(line.correctionReason).not.toContain('[F-1]');
    expect(taxable(undone) - taxable(fiscalReconciliationData)).toBe(5_000_000);
  });

  it('removes the sample correction when its confirmed case is reopened', () => {
    const finding = runRiskEngine(SAMPLE_DOCUMENTS, ENTITIES).findings.find((f) => f.id === 'TBTS:DOC-ID-001')!;
    expect(isCorrectionReflected(fiscalReconciliationData, finding.correction!, `[${finding.id}]`)).toBe(true);

    const undone = removeFindingCorrections(fiscalReconciliationData, [finding]);
    expect(undone.removed).toEqual(['TBTS:DOC-ID-001']);
    expect(taxable(fiscalReconciliationData) - taxable(undone.items)).toBe(finding.correction!.amount);
    expect(isCorrectionReflected(undone.items, finding.correction!, `[${finding.id}]`)).toBe(false);

    // Applying it again does not leave a dangling separator in the reason.
    const again = applyCorrectionToItems(undone.items, finding.correction!, `[${finding.id}]`, finding.ruleName).items;
    expect(again.find((i) => i.accountCode === finding.correction!.accountCode)!.correctionReason.startsWith(' + ')).toBe(false);
    expect(taxable(again)).toBe(taxable(fiscalReconciliationData));
  });

  it('records on the reopened case what happened to its correction', () => {
    const cfo: Actor = { id: 'cfo_parent', name: 'Dewi', role: 'Group CFO', isParentExecutive: true };
    const seeded = createInitialComplianceState().reviews['TBTS:DOC-ID-001'];
    const reopened = reopen(seeded, cfo, '2026-12-01T00:00:00.000Z', 'Koreksi dikeluarkan.');
    expect(reopened.status).toBe('open');
    expect(reopened.correctionApplied).toBeUndefined();
    expect(reopened.history.at(-1)).toMatchObject({ action: 'reopened', note: 'Koreksi dikeluarkan.' });
  });
});

describe('a correction is pending until the reconciliation carries it', () => {
  const finding = { id: 'F-1', correction };
  const confirmed = (correctionApplied: boolean): FindingReview => ({ status: 'confirmed', correctionApplied, history: [] });
  const applied = applyCorrectionToItems(fiscalReconciliationData, correction, '[F-1]', 'Faktur ganda').items;

  it('does not trust the flag when the reconciliation lost the correction', () => {
    expect(isCorrectionPending(finding, confirmed(true), fiscalReconciliationData)).toBe(true);
    expect(isCorrectionPending(finding, confirmed(true), applied)).toBe(false);
  });

  it('still asks for a sign-off when the amount is there but nobody marked it', () => {
    expect(isCorrectionPending(finding, confirmed(false), applied)).toBe(true);
  });

  it('asks nothing of cases that are not confirmed or carry no correction', () => {
    expect(isCorrectionPending(finding, { status: 'open', history: [] }, fiscalReconciliationData)).toBe(false);
    expect(isCorrectionPending(finding, { status: 'dismissed', history: [] }, applied)).toBe(false);
    expect(isCorrectionPending({ id: 'F-9' }, confirmed(false), fiscalReconciliationData)).toBe(false);
  });
});

describe('corrections a document change takes away', () => {
  const before = runRiskEngine(SAMPLE_DOCUMENTS, ENTITIES).findings;
  const tbts = before.find((f) => f.id === 'TBTS:DOC-ID-001')!;

  it('names the cases of a deleted document', () => {
    const after = runRiskEngine(SAMPLE_DOCUMENTS.filter((d) => d.doc.id !== 'DOC-ID-001'), ENTITIES).findings;
    const lost = correctionsLost(before, after);
    expect(lost.map((f) => f.id)).toContain('TBTS:DOC-ID-001');
    expect(lost.every((f) => f.documentIds.includes('DOC-ID-001'))).toBe(true);
  });

  it('names a case whose correction amount changed, and none when nothing changed', () => {
    expect(correctionsLost(before, before)).toEqual([]);
    const edited = before.map((f) => (f.id === tbts.id ? { ...f, correction: { ...f.correction!, amount: f.correction!.amount + 1 } } : f));
    expect(correctionsLost(before, edited).map((f) => f.id)).toEqual([tbts.id]);
  });
});

describe('who a member is', () => {
  const members = createInitialAccountState().members;
  const seedCfo = members.find((m) => m.id === 'MEM-CFO')!;
  const newcomer = (over: Partial<TeamMember>): TeamMember => ({
    id: 'MEM-NEW',
    name: 'Siti Rahmawati',
    email: 'siti.rahmawati@nusantara-holding.com',
    roleId: 'group_cfo',
    isOwner: false,
    personaId: roleDefFor('group_cfo').personaId,
    avatarInitials: 'SR',
    avatarBg: 'bg-brand-700',
    status: 'active',
    lastActiveLabel: 'Sekarang',
    ...over,
  });

  it('signs a new member in as themselves, not as the seed holder of the role', () => {
    const siti = newcomer({});
    const all = [...members, siti];
    expect(resolveActiveMember(all, siti.id, 'ceo_parent')).toBe(siti);
    expect(personaIdForMember(siti)).toBe('cfo_parent');
    expect(actorIdFor(all, siti, 'cfo_parent')).toBe('MEM-NEW');
    expect(actorIdFor(all, seedCfo, 'cfo_parent')).toBe('cfo_parent');
  });

  it('lets two people with the same role check each other', () => {
    const all = [...members, newcomer({})];
    const dewi: Actor = { id: actorIdFor(all, seedCfo, 'cfo_parent'), name: seedCfo.name, role: 'Group CFO', isParentExecutive: true };
    const siti: Actor = { id: actorIdFor(all, all.at(-1)!, 'cfo_parent'), name: 'Siti Rahmawati', role: 'Group CFO', isParentExecutive: true };
    const proposal = proposeDecision({ status: 'open', history: [] }, siti, 'confirm', 'Vendor fiktif');
    expect(canApprove(proposal, siti).ok).toBe(false);
    expect(canApprove(proposal, dewi).ok).toBe(true);
  });

  it('gives an invited member the scope of their role, not of whoever was signed in', () => {
    const invited = newcomer({ roleId: 'director_sg', personaId: undefined });
    expect(personaIdForMember(invited)).toBe('md_sg');
    expect(resolveActiveMember([...members, invited], invited.id, 'ceo_parent')).toBe(invited);
  });

  it('falls back to the demo persona when no member is chosen or the member is gone', () => {
    expect(resolveActiveMember(members, null, 'md_sg').id).toBe('MEM-SG');
    expect(resolveActiveMember(members, 'MEM-REMOVED', 'cfo_parent').id).toBe('MEM-CFO');
  });

  it('treats a member without a role as view-only', () => {
    expect(isViewOnlyMember(members.find((m) => m.id === 'MEM-WAIT')!)).toBe(true);
    expect(isViewOnlyMember(newcomer({ roleId: 'view_only', status: 'waiting' }))).toBe(true);
    expect(isViewOnlyMember(newcomer({ status: 'waiting' }))).toBe(true);
    expect(isViewOnlyMember(seedCfo)).toBe(false);
  });
});
