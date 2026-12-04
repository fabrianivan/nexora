'use client';

import React, { useMemo } from 'react';
import { CheckCircle2, CircleDashed, Copy, Download, FileJson2, FileText, Printer } from 'lucide-react';
import type { RiskFinding } from '@/lib/compliance';
import { buildDefenseDossier } from '@/lib/defenseDossier';
import { rupiahTrail } from '@/lib/rupiahTrail';
import { downloadFile } from '@/lib/download';
import { money } from '@/lib/format';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { Badge, Button, Callout, Dialog, cn } from '@/ui';

export function DefenseDossierDialog({
  finding,
  open,
  onClose,
}: {
  finding: RiskFinding;
  open: boolean;
  onClose: () => void;
}) {
  const ws = useWorkspace();
  const ui = useUi();
  const entity = ws.entityById(finding.entityId) ?? ws.activeEntity;
  const review = ws.reviewOf(finding.id);
  const investigation = ws.compliance.investigations?.[finding.id];
  const calc = ws.calculationFor(finding.entityId);

  const dossier = useMemo(() => {
    const trail = rupiahTrail(finding, calc, finding.country);
    return buildDefenseDossier({
      finding,
      entity,
      documents: ws.compliance.documents,
      review,
      investigation,
      trail,
      preparedBy: `${ws.persona.name} (${ws.actor.role})`,
    });
  }, [finding, entity, ws.compliance.documents, review, investigation, calc, ws.persona.name, ws.actor.role]);

  const readyCount = dossier.checklist.filter((c) => c.ready).length;

  const copyLetter = () => {
    void navigator.clipboard?.writeText(dossier.letterBody);
    ws.logAudit('COPY_DEFENSE_LETTER', `${finding.ruleName} · ${entity.legalName}`, `Salin draf tanggapan ${dossier.referenceNo}.`);
    ui.toast('Draf surat tanggapan disalin ke clipboard.');
  };

  const exportMarkdown = () => {
    downloadFile(`${dossier.referenceNo}.md`, dossier.markdown, 'text/markdown');
    ws.logAudit('EXPORT_DEFENSE_DOSSIER', `${finding.ruleName} · ${entity.legalName}`, `Ekspor berkas pembelaan Markdown (${dossier.referenceNo}).`);
    ui.toast('Berkas pembelaan (.md) diunduh.');
  };

  const exportJson = () => {
    downloadFile(`${dossier.referenceNo}.json`, JSON.stringify(dossier, null, 2), 'application/json');
    ws.logAudit('EXPORT_DEFENSE_DOSSIER_JSON', `${finding.ruleName} · ${entity.legalName}`, `Ekspor paket JSON (${dossier.referenceNo}).`);
    ui.toast('Paket data pembelaan (.json) diunduh.');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={dossier.jurisdictionTitle}
      description={`${dossier.referenceNo} · ${entity.flag} ${entity.legalName}`}
      footer={
        <>
          <Button variant="ghost" icon={<Printer />} onClick={() => window.print()}>
            Cetak / PDF
          </Button>
          <Button icon={<FileJson2 />} onClick={exportJson}>
            JSON
          </Button>
          <Button icon={<Copy />} onClick={copyLetter}>
            Salin surat
          </Button>
          <Button variant="primary" icon={<Download />} onClick={exportMarkdown}>
            Unduh berkas (.md)
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={dossier.posture === 'self_correction' ? 'warning' : dossier.posture === 'substantiated_defense' ? 'success' : 'brand'} dot>
            {dossier.postureLabel}
          </Badge>
          <Badge tone={readyCount === dossier.checklist.length ? 'success' : 'neutral'}>
            Kelengkapan bukti {readyCount}/{dossier.checklist.length}
          </Badge>
          <span className="text-xs text-ink-3 font-mono">{dossier.referenceNo}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Nilai dokumen', value: money(dossier.financialSummary.amountAtRisk, finding.country) },
            { label: 'Pajak masukan berisiko', value: money(dossier.financialSummary.blockedIndirectTax, finding.country) },
            { label: 'Koreksi fiskal (+)', value: money(dossier.financialSummary.correctionAmount, finding.country) },
            { label: 'Estimasi dampak PPh', value: money(dossier.financialSummary.estimatedCitDelta, finding.country) },
          ].map((m) => (
            <div key={m.label} className="rounded-lg border border-line bg-subtle px-3 py-2.5">
              <div className="text-[11px] text-ink-3">{m.label}</div>
              <div className="mt-0.5 text-sm font-semibold text-ink num">{m.value}</div>
            </div>
          ))}
        </div>

        <div>
          <h3 className="font-serif text-[18px] text-ink mb-2">Draf surat tanggapan / klarifikasi</h3>
          <pre className="rounded-lg border border-line bg-subtle p-4 text-xs leading-relaxed text-ink whitespace-pre-wrap font-sans max-h-64 overflow-y-auto">
            {dossier.letterBody}
          </pre>
        </div>

        <div>
          <h3 className="font-serif text-[18px] text-ink mb-2">Daftar kelengkapan bukti pemeriksaan</h3>
          <ul className="rounded-lg border border-line divide-y divide-line">
            {dossier.checklist.map((item) => (
              <li key={item.id} className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px]">
                {item.ready ? (
                  <CheckCircle2 className="size-4 text-success-600 mt-0.5 shrink-0" />
                ) : (
                  <CircleDashed className={cn('size-4 mt-0.5 shrink-0', item.required ? 'text-warning-600' : 'text-ink-4')} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-ink font-medium">{item.label}</div>
                  <div className="text-xs text-ink-3">{item.note}</div>
                </div>
                <Badge tone={item.ready ? 'success' : item.required ? 'warning' : 'neutral'}>
                  {item.ready ? 'Siap' : item.required ? 'Wajib dilengkapi' : 'Opsional'}
                </Badge>
              </li>
            ))}
          </ul>
        </div>

        <Callout tone="neutral" icon={<FileText />}>
          Draf ini disusun deterministik dari bukti dokumen, hasil investigasi, dan keputusan maker-checker di Nexora. Tinjau bersama konsultan pajak sebelum dikirim ke {dossier.authority}.
        </Callout>
      </div>
    </Dialog>
  );
}
