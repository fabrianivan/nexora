/**
 * Statutory Tax Calendar Auto-Generator — deterministic per jurisdiction (ID / SG / MY / US).
 * Produces recurring filing & payment deadlines and deduplicates against existing events.
 */
import type { CorporateEntity } from '@/data/entities';
import type { CalendarEvent } from '@/state/types';

const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function lastDayOfMonth(year: number, monthIndex0: number): string {
  const d = new Date(Date.UTC(year, monthIndex0 + 1, 0));
  return d.toISOString().slice(0, 10);
}

function isoDate(year: number, month1: number, day: number): string {
  return `${year}-${String(month1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface GeneratedCalendarResult {
  created: CalendarEvent[];
  skippedExisting: number;
}

export function generateStatutoryDeadlines(
  entity: CorporateEntity,
  year: number,
  existingEvents: CalendarEvent[],
  assignee: string,
): GeneratedCalendarResult {
  const jurisdiction = `${entity.flag} ${entity.jurisdictionName}`;
  const candidates: Omit<CalendarEvent, 'id'>[] = [];

  if (entity.countryCode === 'ID') {
    for (let m = 1; m <= 12; m++) {
      const nextMonth = m === 12 ? 1 : m + 1;
      const nextYear = m === 12 ? year + 1 : year;
      const periodName = `${MONTHS_ID[m - 1]} ${year}`;
      candidates.push(
        {
          entityId: entity.id,
          title: `Setor PPh Pasal 21/23/25 Masa ${periodName}`,
          jurisdiction,
          taxType: 'PPh Masa',
          dueDate: isoDate(nextYear, nextMonth, 15),
          status: 'Upcoming',
          assignee,
          regulationBasis: 'PMK 242/2014 jo. PMK 18/2021',
          description: `Batas akhir penyetoran PPh Pasal 21, 23, dan angsuran PPh 25 masa ${periodName} via MPN G3 / Coretax.`,
          reminder: true,
        },
        {
          entityId: entity.id,
          title: `Lapor SPT Masa PPN & Unifikasi ${periodName}`,
          jurisdiction,
          taxType: 'PPN / e-Faktur',
          dueDate: lastDayOfMonth(nextYear, nextMonth - 1),
          status: 'Upcoming',
          assignee,
          regulationBasis: 'Pasal 15A UU PPN · PER-24/PJ/2021',
          description: `Pelaporan SPT Masa PPN dan penyetoran kurang bayar PPN masa ${periodName}.`,
          reminder: true,
        },
      );
    }
    candidates.push({
      entityId: entity.id,
      title: `Lapor SPT Tahunan PPh Badan 1771 Tahun Pajak ${year}`,
      jurisdiction,
      taxType: 'SPT Tahunan',
      dueDate: isoDate(year + 1, 4, 30),
      status: 'Upcoming',
      assignee,
      regulationBasis: 'Pasal 3 ayat (3) huruf c UU KUP',
      description: `Batas akhir penyampaian SPT Tahunan PPh Badan 1771 dan pelunasan PPh Pasal 29 tahun buku ${year}.`,
      reminder: true,
    });
  } else if (entity.countryCode === 'SG') {
    const quarters: [string, number, number][] = [
      ['Q1', year, 4],
      ['Q2', year, 7],
      ['Q3', year, 10],
      ['Q4', year + 1, 1],
    ];
    for (const [qLabel, dueYear, dueMonth] of quarters) {
      candidates.push({
        entityId: entity.id,
        title: `IRAS GST Form F5 Filing (${qLabel} ${year})`,
        jurisdiction,
        taxType: 'GST F5',
        dueDate: lastDayOfMonth(dueYear, dueMonth - 1),
        status: 'Upcoming',
        assignee,
        regulationBasis: 'Singapore GST Act s.41',
        description: `Quarterly GST F5 return submission and GIRO settlement for ${qLabel} ${year}.`,
        reminder: true,
      });
    }
    candidates.push(
      {
        entityId: entity.id,
        title: `IRAS Estimated Chargeable Income (ECI) YA ${year + 1}`,
        jurisdiction,
        taxType: 'Corporate Tax (ECI)',
        dueDate: isoDate(year + 1, 3, 31),
        status: 'Upcoming',
        assignee,
        regulationBasis: 'Singapore ITA s.63',
        description: `ECI submission within 3 months from financial year end ${year}.`,
        reminder: true,
      },
      {
        entityId: entity.id,
        title: `IRAS Form C-S / Form C Filing YA ${year + 1}`,
        jurisdiction,
        taxType: 'SPT Tahunan',
        dueDate: isoDate(year + 1, 11, 30),
        status: 'Upcoming',
        assignee,
        regulationBasis: 'Singapore ITA s.62',
        description: `Annual corporate income tax return submission to IRAS for YA ${year + 1}.`,
        reminder: true,
      },
    );
  } else if (entity.countryCode === 'MY') {
    for (let m = 1; m <= 12; m++) {
      candidates.push({
        entityId: entity.id,
        title: `LHDN CP204 Instalment (${MONTHS_ID[m - 1]} ${year})`,
        jurisdiction,
        taxType: 'CP204 Instalment',
        dueDate: isoDate(year, m, 15),
        status: 'Upcoming',
        assignee,
        regulationBasis: 'Malaysia ITA 1967 s.107C',
        description: `Monthly corporate tax instalment payment via MyTax ByrHASiL for ${MONTHS_ID[m - 1]} ${year}.`,
        reminder: true,
      });
    }
    candidates.push({
      entityId: entity.id,
      title: `LHDN Borang C Annual Tax Return YA ${year}`,
      jurisdiction,
      taxType: 'SPT Tahunan',
      dueDate: isoDate(year + 1, 7, 31),
      status: 'Upcoming',
      assignee,
      regulationBasis: 'Malaysia ITA 1967 s.77A',
      description: `Annual corporate tax return (Borang C) due 7 months after FYE ${year}.`,
      reminder: true,
    });
  } else {
    const estDates: [string, number, number][] = [
      ['Q1', 4, 15],
      ['Q2', 6, 15],
      ['Q3', 9, 15],
      ['Q4', 12, 15],
    ];
    for (const [qLabel, m, d] of estDates) {
      candidates.push({
        entityId: entity.id,
        title: `IRS Form 1120-W Estimated Tax (${qLabel} ${year})`,
        jurisdiction,
        taxType: 'Form 1120-W',
        dueDate: isoDate(year, m, d),
        status: 'Upcoming',
        assignee,
        regulationBasis: 'IRC §6655',
        description: `Quarterly federal corporate estimated tax deposit via EFTPS (${qLabel} ${year}).`,
        reminder: true,
      });
    }
    candidates.push({
      entityId: entity.id,
      title: `IRS Form 1120 Federal Corporate Return TY ${year}`,
      jurisdiction,
      taxType: 'SPT Tahunan',
      dueDate: isoDate(year + 1, 4, 15),
      status: 'Upcoming',
      assignee,
      regulationBasis: 'IRC §6072(b)',
      description: `Annual US C-Corp federal income tax return filing (or Form 7004 extension) for TY ${year}.`,
      reminder: true,
    });
  }

  const existingKeys = new Set(
    existingEvents.map((e) => `${e.entityId}|${e.dueDate}|${e.taxType.toLowerCase()}`),
  );

  const created: CalendarEvent[] = [];
  let skippedExisting = 0;

  for (const c of candidates) {
    const key = `${c.entityId}|${c.dueDate}|${c.taxType.toLowerCase()}`;
    if (existingKeys.has(key)) {
      skippedExisting += 1;
      continue;
    }
    existingKeys.add(key);
    // The id mirrors the dedupe key. It used to be country + a running number,
    // so two entities in one country produced the same 25 ids and the second
    // set overwrote the first when saved.
    const slug = c.taxType.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    created.push({
      ...c,
      id: `EVT-STAT-${entity.id}-${c.dueDate.replace(/-/g, '')}-${slug}`,
    });
  }

  return { created, skippedExisting };
}
