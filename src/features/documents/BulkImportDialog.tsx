'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, ShieldAlert, Sparkles, UploadCloud } from 'lucide-react';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { runRiskEngine } from '@/lib/compliance';
import { parseDocumentsCsv, SAMPLE_IMPORT_CSV } from '@/lib/documentImport';
import { downloadFile } from '@/lib/download';
import { dateShort, money } from '@/lib/format';
import { Badge, Button, Callout, Dialog, SelectField, Table, TD, Textarea, TH, THead, TR } from '@/ui';
import { useRouter } from 'next/navigation';

export function BulkImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [entityId, setEntityId] = useState(ws.activeEntityId);
  const [csvText, setCsvText] = useState('');

  React.useEffect(() => {
    if (open) {
      setEntityId(ws.activeEntityId);
      setCsvText('');
    }
  }, [open, ws.activeEntityId]);

  const entity = ws.entityById(entityId) ?? ws.activeEntity;
  const country = entity.countryCode;

  const parsed = useMemo(
    () => (csvText.trim() ? parseDocumentsCsv(csvText, entity.id, country, `Impor CSV · ${ws.persona.name.split(',')[0]}`) : null),
    [csvText, entity.id, country, ws.persona.name],
  );

  const newFindingsPreview = useMemo(() => {
    if (!parsed || !parsed.validDocs.length) return [];
    const existingIds = new Set(ws.findings.map((f) => f.id));
    const merged = [...parsed.validDocs, ...ws.compliance.documents];
    const next = runRiskEngine(merged, ws.entities).findings;
    return next.filter((f) => !existingIds.has(f.id));
  }, [parsed, ws.compliance.documents, ws.entities, ws.findings]);

  const pickCsvFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      ui.toast('Ukuran file CSV maksimum 2 MB.', 'danger');
      return;
    }
    const text = await file.text();
    setCsvText(text);
  };

  const downloadTemplate = () => {
    downloadFile(`template-efaktur-${country.toLowerCase()}.csv`, SAMPLE_IMPORT_CSV[country], 'text/csv');
    ui.toast(`Template CSV ${country} diunduh.`, 'info');
  };

  const commit = () => {
    if (!parsed || !parsed.validDocs.length) return;
    const docsToAdd = parsed.validDocs;
    const reversed = ws.changeDocuments((docs) => [...docsToAdd, ...docs]);
    const reversedNote = reversed ? ` ${reversed} koreksi fiskal dari kasus yang berubah dikeluarkan dari rekonsiliasi.` : '';
    ws.logAudit(
      'BULK_IMPORT_DOCUMENTS',
      `${docsToAdd.length} dokumen · ${entity.legalName}`,
      `Impor massal CSV (${country}); memicu ${newFindingsPreview.length} temuan risiko baru.${reversedNote}`,
    );
    ui.toast(
      `${newFindingsPreview.length
        ? `${docsToAdd.length} dokumen diimpor — ${newFindingsPreview.length} temuan risiko baru terdeteksi.`
        : `${docsToAdd.length} dokumen diimpor tanpa temuan baru.`}${reversedNote}`,
      newFindingsPreview.length ? 'warning' : 'success',
      newFindingsPreview.length ? { label: 'Buka Kasus', onClick: () => router.push('/cases') } : undefined,
    );
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title="Impor massal CSV / e-Faktur"
      description="Unggah file CSV atau tempel daftar faktur (mendukung koma & titik koma, termasuk header Coretax/e-Faktur). Mesin risiko langsung menguji seluruh baris sebelum disimpan."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button variant="primary" icon={<FileSpreadsheet />} disabled={!parsed?.validDocs.length} onClick={commit}>
            Impor {parsed?.validDocs.length ? `${parsed.validDocs.length} dokumen` : 'dokumen'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
          <SelectField label="Entitas tujuan" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
            {ws.accessibleEntities.map((e) => (
              <option key={e.id} value={e.id}>{e.flag} {e.legalName}</option>
            ))}
          </SelectField>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<Sparkles className="text-brand-600" />} onClick={() => setCsvText(SAMPLE_IMPORT_CSV[country])}>
              Muat contoh {country}
            </Button>
            <Button size="sm" variant="ghost" icon={<Download />} onClick={downloadTemplate}>
              Template CSV
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-line-strong bg-subtle px-4 py-3">
          <div className="flex items-center gap-2.5 text-[13px] text-ink-2">
            <UploadCloud className="size-4 text-ink-3 shrink-0" />
            <span>Pilih file <span className="font-mono text-xs">.csv</span> dari Coretax / ERP, atau tempel teks CSV di bawah.</span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={(e) => {
              void pickCsvFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button size="xs" onClick={() => fileRef.current?.click()}>Pilih file CSV</Button>
        </div>

        <Textarea
          aria-label="Konten CSV faktur"
          rows={5}
          className="font-mono text-xs"
          placeholder={SAMPLE_IMPORT_CSV[country]}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
        />

        {parsed && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={parsed.validDocs.length ? 'success' : 'neutral'} dot>
                {parsed.validDocs.length} baris valid
              </Badge>
              {parsed.errorCount > 0 && (
                <Badge tone="danger" dot>
                  {parsed.errorCount} baris bermasalah (dilewati)
                </Badge>
              )}
              {newFindingsPreview.length > 0 && (
                <Badge tone="warning" dot>
                  {newFindingsPreview.length} temuan risiko baru diprediksi
                </Badge>
              )}
            </div>

            {newFindingsPreview.length > 0 && (
              <Callout tone="warning" icon={<ShieldAlert />} title={`Pratinjau mesin risiko: ${newFindingsPreview.length} kasus baru akan terbuka`}>
                <ul className="list-disc pl-4 space-y-0.5 text-xs">
                  {newFindingsPreview.slice(0, 5).map((f) => (
                    <li key={f.id}>
                      <strong className="text-ink">{f.ruleName}</strong> — {f.explanation}
                    </li>
                  ))}
                  {newFindingsPreview.length > 5 && <li>dan {newFindingsPreview.length - 5} temuan lainnya…</li>}
                </ul>
              </Callout>
            )}

            {parsed.rows.length > 0 && (
              <div className="rounded-lg border border-line overflow-hidden max-h-56 overflow-y-auto">
                <Table>
                  <THead>
                    <tr>
                      <TH>Baris</TH>
                      <TH>Faktur & vendor</TH>
                      <TH>Tanggal</TH>
                      <TH align="right">Total</TH>
                      <TH>Validasi</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {parsed.rows.map((r) => (
                      <TR key={r.rowNumber}>
                        <TD className="font-mono text-xs text-ink-3">#{r.rowNumber}</TD>
                        <TD>
                          {r.doc ? (
                            <>
                              <div className="text-ink font-medium">{r.doc.doc.counterparty.value}</div>
                              <div className="text-xs text-ink-3 font-mono">{r.doc.doc.number.value} · {r.doc.doc.counterpartyTaxId.value}</div>
                            </>
                          ) : (
                            <span className="text-danger-700 text-xs">{r.errors.join('; ')}</span>
                          )}
                        </TD>
                        <TD className="whitespace-nowrap text-xs">{r.doc ? dateShort(r.doc.doc.date.value) : '—'}</TD>
                        <TD align="right" className="num text-xs">{r.doc ? money(r.doc.doc.totalAmount.value, country) : '—'}</TD>
                        <TD>
                          {r.errors.length > 0 ? (
                            <Badge tone="danger"><AlertTriangle className="size-3" />Gagal</Badge>
                          ) : (
                            <Badge tone="success"><CheckCircle2 className="size-3" />Siap</Badge>
                          )}
                        </TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
