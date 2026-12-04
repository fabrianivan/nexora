/**
 * SP2DK & Tax Audit Defense Dossier Generator — deterministic, multi-jurisdiction.
 * Builds a structured response letter, evidence checklist, check matrix, and
 * financial impact summary from workspace case data (ready for Markdown export or print).
 */
import type { CorporateEntity } from '@/data/entities';
import { RULES, type FindingReview, type RiskFinding, type WorkspaceDocument } from './compliance';
import { caseChecks, type CaseCheck } from './cases';
import { openQuestionsFor, RECOMMENDATION_LABEL, type Investigation } from './investigation';
import type { RupiahTrail } from './rupiahTrail';
import { dateShort, money } from './format';

export interface DefenseChecklistItem {
  id: string;
  label: string;
  required: boolean;
  ready: boolean;
  note: string;
}

export interface DefenseDossier {
  referenceNo: string;
  generatedAt: string;
  jurisdictionTitle: string;
  authority: string;
  posture: 'self_correction' | 'substantiated_defense' | 'preliminary_review';
  postureLabel: string;
  entityName: string;
  entityTaxId: string;
  caseId: string;
  ruleName: string;
  legalBasis: string;
  preparedBy: string;
  letterSubject: string;
  letterBody: string;
  checks: CaseCheck[];
  checklist: DefenseChecklistItem[];
  financialSummary: {
    amountAtRisk: number;
    blockedIndirectTax: number;
    correctionAmount: number;
    estimatedCitDelta: number;
  };
  markdown: string;
}

const AUTHORITY_HEADER: Record<string, { title: string; authority: string }> = {
  ID: {
    title: 'Kertas Kerja Pembelaan & Draf Tanggapan SP2DK',
    authority: 'Direktorat Jenderal Pajak (KPP Terdaftar)',
  },
  SG: {
    title: 'IRAS Tax & GST Query Defense Pack',
    authority: 'Inland Revenue Authority of Singapore (IRAS)',
  },
  MY: {
    title: 'LHDN Audit Query & MyInvois Substantiation Dossier',
    authority: 'Lembaga Hasil Dalam Negeri Malaysia (LHDN)',
  },
  US: {
    title: 'IRS Information Document Request (IDR) Defense Memorandum',
    authority: 'Internal Revenue Service (IRS)',
  },
};

export function buildDefenseDossier(input: {
  finding: RiskFinding;
  entity: CorporateEntity;
  documents: WorkspaceDocument[];
  review: FindingReview;
  investigation?: Investigation;
  trail?: RupiahTrail | null;
  preparedBy: string;
  nowIso?: string;
}): DefenseDossier {
  const { finding, entity, documents, review, investigation, trail, preparedBy } = input;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const c = finding.country;
  const auth = AUTHORITY_HEADER[c] ?? AUTHORITY_HEADER.ID;
  const related = documents.filter((d) => finding.documentIds.includes(d.doc.id));
  const checks = caseChecks(finding, documents);
  const basis = RULES[finding.rule]?.basis ?? 'Ketentuan perpajakan yang berlaku';

  const posture: DefenseDossier['posture'] =
    review.status === 'confirmed'
      ? 'self_correction'
      : review.status === 'dismissed'
        ? 'substantiated_defense'
        : 'preliminary_review';

  const postureLabel =
    posture === 'self_correction'
      ? 'Koreksi sukarela & pembetulan (self-correction)'
      : posture === 'substantiated_defense'
        ? 'Klarifikasi dengan bukti substantif (transaksi sah)'
        : 'Penelaahan awal & pengumpulan bukti (pra-keputusan)';

  const blockedIndirectTax =
    finding.rule === 'TBTS' || finding.rule === 'MISSING_TRADER' || finding.rule === 'DUPLICATE_INVOICE' || finding.rule === 'SELF_INVOICING'
      ? related.reduce((s, d) => s + d.doc.taxAmount.value, 0)
      : 0;

  const correctionAmount = finding.correction?.amount ?? 0;
  const estimatedCitDelta = trail ? trail.taxDelta : finding.taxImpact;

  const refDate = nowIso.slice(0, 10).replace(/-/g, '');
  const shortCode = finding.id.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase();
  const referenceNo = `NXR-DEF-${c}-${refDate}-${shortCode}`;

  const docNumbers = related.map((d) => d.doc.number.value).join(', ') || '-';
  const counterparties = [...new Set(related.map((d) => d.doc.counterparty.value))].join(', ') || '-';

  const checklist: DefenseChecklistItem[] = [
    {
      id: 'chk-invoice',
      label: c === 'ID' ? 'Salinan Faktur Pajak / e-Faktur & NSFP resmi' : 'Salinan e-Invoice / tax invoice resmi',
      required: true,
      ready: related.length > 0,
      note: related.length ? `${related.length} dokumen terlampir (${docNumbers})` : 'Belum ada dokumen',
    },
    {
      id: 'chk-taxid',
      label: c === 'ID' ? 'Tangkapan layar validasi PKP & NPWP 16 digit (Coretax)' : 'Bukti registrasi pajak lawan transaksi di registri otoritas',
      required: true,
      ready: related.length > 0 && related.every((d) => d.doc.taxIdValidated),
      note: related.every((d) => d.doc.taxIdValidated) ? 'Identitas vendor tervalidasi' : 'Perlu tangkapan layar status PKP/GST aktif',
    },
    {
      id: 'chk-evidence',
      label: 'Kontrak / Purchase Order, BAST / Surat Jalan, dan bukti transfer bank',
      required: true,
      ready: related.length > 0 && related.every((d) => d.doc.hasSupportingEvidence),
      note: related.every((d) => d.doc.hasSupportingEvidence) ? 'Bukti pendukung lengkap di dokumen' : 'Masih ada dokumen tanpa bukti pendukung',
    },
    {
      id: 'chk-review',
      label: 'Berita acara persetujuan maker-checker internal',
      required: true,
      ready: review.status === 'confirmed' || review.status === 'dismissed',
      note: review.decidedBy ? `Diputuskan oleh ${review.decidedBy}` : `Status saat ini: ${review.status}`,
    },
    {
      id: 'chk-investigation',
      label: 'Jejak pemeriksaan otomatis & sitasi langkah investigasi',
      required: false,
      ready: Boolean(investigation),
      note: investigation ? `${investigation.steps.length} langkah dijalankan (${RECOMMENDATION_LABEL[investigation.recommendation]})` : 'Investigasi AI belum dijalankan',
    },
  ];

  if (finding.rule === 'NON_DEDUCTIBLE') {
    checklist.push({
      id: 'chk-nominatif',
      label: 'Daftar nominatif biaya promosi / jamuan (PMK 02/2010)',
      required: true,
      ready: false,
      note: 'Wajib dilampirkan jika biaya tetap diklaim sebagai pengurang penghasilan bruto',
    });
  }

  const letterSubject =
    c === 'ID'
      ? `Tanggapan Klarifikasi & Kertas Kerja — ${finding.ruleName} (${docNumbers})`
      : `Audit Substantiation Memorandum — ${finding.ruleName} (${docNumbers})`;

  const letterBodyParts = [
    `Nomor Referensi: ${referenceNo}`,
    `Tanggal: ${dateShort(nowIso.slice(0, 10))}`,
    `Kepada Yth.: ${auth.authority}`,
    `Dari: ${entity.legalName} (Identitas Pajak: ${entity.taxId.split('(')[0].trim()})`,
    `Perihal: ${letterSubject}`,
    '',
    'Dengan hormat,',
    '',
    `Sehubungan dengan penelaahan kepatuhan internal atas ${finding.ruleName} terkait transaksi dengan pihak lawan ${counterparties} (dokumen: ${docNumbers}) senilai ${money(finding.amountAtRisk, c)}, bersama ini kami sampaikan uraian klarifikasi sebagai berikut:`,
    '',
    `1. Ringkasan Temuan & Dasar Aturan`,
    `   ${finding.explanation}`,
    `   Dasar aturan acuan: ${basis}.`,
    '',
    `2. Sikap & Tindak Lanjut Wajib Pajak (${postureLabel})`,
    posture === 'self_correction'
      ? `   Setelah melalui tinjauan berjenjang maker-checker (disetujui oleh ${review.decidedBy ?? 'manajemen'}), perusahaan menindaklanjuti temuan ini secara sukarela dengan menahan pengkreditan pajak masukan sebesar ${money(blockedIndirectTax, c)} dan mencatatkan koreksi fiskal positif sebesar ${money(correctionAmount, c)} (estimasi dampak PPh terutang ${money(estimatedCitDelta, c)}).`
      : posture === 'substantiated_defense'
        ? `   Berdasarkan verifikasi dokumen komersial, aliran pembayaran, dan registrasi lawan transaksi (disetujui oleh ${review.decidedBy ?? 'manajemen'}), perusahaan meyakini transaksi memiliki substansi ekonomi nyata sehingga tetap dipertahankan sesuai bukti terlampir.`
        : `   Temuan saat ini berstatus penelaahan internal (${review.status}). Perusahaan sedang melengkapi dokumen pembuktian sebelum penetapan koreksi final atau pembetulan SPT.`,
    '',
    review.proposal?.note ? `3. Catatan Pemeriksa Internal\n   "${review.proposal.note}" — ${review.proposal.by} (${review.proposal.role})` : '',
    investigation?.brief.length
      ? `4. Ringkasan Pemeriksaan Bukti\n${investigation.brief.map((b) => `   - ${b.text} [Langkah ${b.steps.join(', ')}]`).join('\n')}`
      : '',
    '',
    `Demikian penjelasan ini kami sampaikan disertai daftar kelengkapan bukti terlampir. Kami siap memberikan klarifikasi tambahan apabila diperlukan.`,
    '',
    'Hormat kami,',
    preparedBy,
    entity.legalName,
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  const letterBody = letterBodyParts.join('\n');

  const openQs = investigation?.openQuestions.length ? investigation.openQuestions : openQuestionsFor(finding.rule);

  const mdLines = [
    `# ${auth.title}`,
    '',
    `- **Nomor Referensi**: \`${referenceNo}\``,
    `- **Entitas**: ${entity.legalName} (\`${entity.taxId.split('(')[0].trim()}\`)`,
    `- **Otoritas**: ${auth.authority}`,
    `- **Kasus**: ${finding.ruleName} (\`${finding.id}\`)`,
    `- **Dasar Aturan**: ${basis}`,
    `- **Posisi**: ${postureLabel}`,
    `- **Disusun oleh**: ${preparedBy} · ${nowIso.slice(0, 10)}`,
    '',
    '## 1. Draf Surat Klarifikasi / Tanggapan',
    '',
    '```text',
    letterBody,
    '```',
    '',
    '## 2. Dampak Finansial & Pajak',
    '',
    `| Komponen | Nilai |`,
    `|---|---:|`,
    `| Nilai dokumen terkait | ${money(finding.amountAtRisk, c)} |`,
    `| Pajak masukan berisiko / ditahan | ${money(blockedIndirectTax, c)} |`,
    `| Koreksi fiskal positif | ${money(correctionAmount, c)} |`,
    `| Estimasi dampak PPh badan | ${money(estimatedCitDelta, c)} |`,
    '',
    '## 3. Matriks Pemeriksaan Deterministik',
    '',
    '| Pemeriksaan | Status | Keterangan |',
    '|---|---|---|',
    ...checks.map((ck) => `| ${ck.label} | ${ck.status.toUpperCase()} | ${ck.detail.replace(/\|/g, '/')} |`),
    '',
    '## 4. Daftar Kelengkapan Bukti Pembelaan',
    '',
    ...checklist.map((item) => `- [${item.ready ? 'x' : ' '}] **${item.label}** — ${item.note}`),
    '',
    ...(openQs.length
      ? ['## 5. Poin Konfirmasi Sebelum Pengiriman', '', ...openQs.map((q) => `- ${q}`), '']
      : []),
    '---',
    '_Dokumen ini dihasilkan otomatis dari data workspace Nexora sebagai kertas kerja internal dan bukan merupakan nasihat hukum resmi._',
  ];

  return {
    referenceNo,
    generatedAt: nowIso,
    jurisdictionTitle: auth.title,
    authority: auth.authority,
    posture,
    postureLabel,
    entityName: entity.legalName,
    entityTaxId: entity.taxId.split('(')[0].trim(),
    caseId: finding.id,
    ruleName: finding.ruleName,
    legalBasis: basis,
    preparedBy,
    letterSubject,
    letterBody,
    checks,
    checklist,
    financialSummary: {
      amountAtRisk: finding.amountAtRisk,
      blockedIndirectTax,
      correctionAmount,
      estimatedCitDelta,
    },
    markdown: mdLines.join('\n'),
  };
}
