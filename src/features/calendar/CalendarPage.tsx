'use client';

import React, { useMemo, useState } from 'react';
import { Bell, BellOff, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Download, List, Plus, RotateCcw } from 'lucide-react';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { dateShort, daysUntil, relativeDays } from '@/lib/format';
import { eventStatus } from '@/lib/schedule';
import { generateStatutoryDeadlines } from '@/lib/statutoryCalendar';
import { downloadFile } from '@/lib/download';
import type { CalendarEvent } from '@/state/types';
import { Badge, Button, Callout, Card, CardBody, CardHeader, DescriptionList, Dialog, EmptyState, IconButton, PageHeader, Segmented, Select, SelectField, TextField, cn, Section } from '@/ui';
import { ScopeToggle, useScopedIds, type Scope } from '../shared';

type View = 'list' | 'month';
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const STATUS_META = {
  Upcoming: { label: 'Akan datang', tone: 'neutral' as const },
  Today: { label: 'Hari ini', tone: 'warning' as const },
  Overdue: { label: 'Terlambat', tone: 'danger' as const },
  Completed: { label: 'Selesai', tone: 'success' as const },
};

function toIcs(events: CalendarEvent[], entityName: (id: string) => string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const esc = (s: string) => s.replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const body = events
    .map((e) => {
      const d = e.dueDate.replace(/-/g, '');
      return [
        'BEGIN:VEVENT',
        `UID:${e.id}@nexora`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `SUMMARY:${esc(`${e.title} — ${entityName(e.entityId)}`)}`,
        `DESCRIPTION:${esc(`${e.description}\nDasar: ${e.regulationBasis}\nPIC: ${e.assignee}`)}`,
        'BEGIN:VALARM',
        'TRIGGER:-P3D',
        'ACTION:DISPLAY',
        `DESCRIPTION:${esc(e.title)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n');
    })
    .join('\r\n');
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Nexora//Tax Calendar//ID\r\nCALSCALE:GREGORIAN\r\n${body}\r\nEND:VCALENDAR\r\n`;
}

function EventRow({ e }: { e: CalendarEvent }) {
  const ws = useWorkspace();
  const ui = useUi();
  const st = eventStatus(e);
  const ent = ws.entityById(e.entityId);
  const update = (patch: Partial<CalendarEvent>, msg: string, audit?: string) => {
    ws.setCalendar(ws.calendar.map((x) => (x.id === e.id ? { ...x, ...patch } : x)));
    if (audit) ws.logAudit(audit, e.title, `${ent?.legalName ?? ''} · ${dateShort(e.dueDate)}`);
    ui.toast(msg);
  };
  const [d, m] = dateShort(e.dueDate).split(' ');
  return (
    <li className="group flex items-start gap-5 py-4">
      <div className={cn('w-10 shrink-0 text-center', st === 'Completed' && 'opacity-50')}>
        <div className={cn('figure text-[28px] leading-none', st === 'Overdue' ? 'text-danger-600' : 'text-ink')}>{d}</div>
        <div className={cn('eyebrow !text-[9.5px] mt-1', st === 'Overdue' && '!text-danger-600')}>{m}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('text-[15px] font-medium', st === 'Completed' ? 'text-ink-3 line-through' : 'text-ink')}>{e.title}</span>
          <Badge tone={STATUS_META[st].tone} dot>{st === 'Completed' ? 'Selesai' : st === 'Upcoming' ? relativeDays(e.dueDate) : STATUS_META[st].label}</Badge>
        </div>
        <div className="text-[13px] text-ink-3 mt-0.5">{e.description}</div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-3">
          <span>{ent?.flag} {ent?.legalName}</span>
          <span>{e.taxType}</span>
          <span>PIC {e.assignee}</span>
          <span>{e.regulationBasis}</span>
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
        <IconButton label={e.reminder ? 'Matikan pengingat' : 'Aktifkan pengingat (H-3)'} size="sm" onClick={() => update({ reminder: !e.reminder }, e.reminder ? 'Pengingat dimatikan.' : 'Pengingat H-3 diaktifkan.')}>
          {e.reminder ? <Bell className="text-brand-600" /> : <BellOff />}
        </IconButton>
        {st === 'Completed' ? (
          <IconButton label="Tandai belum selesai" size="sm" onClick={() => update({ status: 'Upcoming' }, 'Tenggat dibuka kembali.', 'REOPEN_DEADLINE')}>
            <RotateCcw />
          </IconButton>
        ) : (
          <Button size="sm" variant="ghost" icon={<Check />} onClick={() => update({ status: 'Completed' }, 'Tenggat ditandai selesai.', 'COMPLETE_DEADLINE')}>
            Selesai
          </Button>
        )}
      </div>
    </li>
  );
}

function MonthGrid({
  events,
  month,
  year,
  onSelectEvent,
}: {
  events: CalendarEvent[];
  month: number;
  year: number;
  onSelectEvent: (e: CalendarEvent) => void;
}) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => i - offset + 1);
  const today = new Date();
  return (
    <div className="grid grid-cols-7 border-t border-line">
      {DAYS.map((d) => (
        <div key={d} className="px-2 py-2 text-xs font-medium text-ink-3 border-b border-line">{d}</div>
      ))}
      {cells.map((day, i) => {
        const inMonth = day >= 1 && day <= days;
        const iso = inMonth ? `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
        const evs = inMonth ? events.filter((e) => e.dueDate === iso) : [];
        const isToday = inMonth && today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
        return (
          <div key={i} className={cn('min-h-[96px] border-b border-line p-1.5 text-xs', (i + 1) % 7 !== 0 && 'border-r', !inMonth && 'bg-subtle/60')}>
            {inMonth && (
              <>
                <div className={cn('size-6 rounded-full flex items-center justify-center num mb-1', isToday ? 'bg-ink text-white font-semibold' : 'text-ink-3')}>{day}</div>
                <div className="space-y-1">
                  {evs.map((e) => {
                    const st = eventStatus(e);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => onSelectEvent(e)}
                        title={`${e.title} — ${e.description}`}
                        className={cn(
                          'block w-full text-left truncate rounded px-1.5 py-0.5 text-[11px] cursor-pointer transition-opacity hover:opacity-85',
                          st === 'Overdue' ? 'bg-danger-50 text-danger-700' : st === 'Completed' ? 'bg-muted text-ink-3 line-through' : 'bg-brand-50 text-brand-800',
                        )}
                      >
                        {e.title}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function EventDetailDialog({ event, onClose }: { event: CalendarEvent | null; onClose: () => void }) {
  const ws = useWorkspace();
  const ui = useUi();
  if (!event) return null;
  const live = ws.calendar.find((x) => x.id === event.id) ?? event;
  const st = eventStatus(live);
  const ent = ws.entityById(live.entityId);

  const update = (patch: Partial<CalendarEvent>, msg: string, audit?: string) => {
    ws.setCalendar(ws.calendar.map((x) => (x.id === live.id ? { ...x, ...patch } : x)));
    if (audit) ws.logAudit(audit, live.title, `${ent?.legalName ?? ''} · ${dateShort(live.dueDate)}`);
    ui.toast(msg);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={live.title}
      description={`${ent?.flag ?? ''} ${ent?.legalName ?? live.jurisdiction}`}
      footer={
        <>
          <Button
            variant="ghost"
            icon={live.reminder ? <BellOff /> : <Bell />}
            onClick={() => update({ reminder: !live.reminder }, live.reminder ? 'Pengingat dimatikan.' : 'Pengingat H-3 diaktifkan.')}
          >
            {live.reminder ? 'Matikan pengingat' : 'Aktifkan pengingat'}
          </Button>
          {st === 'Completed' ? (
            <Button
              icon={<RotateCcw />}
              onClick={() => {
                update({ status: 'Upcoming' }, 'Tenggat dibuka kembali.', 'REOPEN_DEADLINE');
                onClose();
              }}
            >
              Buka kembali
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={<Check />}
              onClick={() => {
                update({ status: 'Completed' }, 'Tenggat ditandai selesai.', 'COMPLETE_DEADLINE');
                onClose();
              }}
            >
              Tandai selesai
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_META[st].tone} dot>{st === 'Upcoming' ? relativeDays(live.dueDate) : STATUS_META[st].label}</Badge>
          <Badge>{live.taxType}</Badge>
          {live.reminder && <Badge tone="brand"><Bell className="size-3" />Pengingat H-3 aktif</Badge>}
        </div>
        <p className="text-[13px] text-ink-2 leading-relaxed">{live.description}</p>
        <DescriptionList
          columns={2}
          items={[
            { label: 'Jatuh tempo', value: dateShort(live.dueDate) },
            { label: 'PIC', value: live.assignee },
            { label: 'Dasar hukum', value: live.regulationBasis },
            { label: 'Yurisdiksi', value: live.jurisdiction },
          ]}
        />
      </div>
    </Dialog>
  );
}

function StatutoryGeneratorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace();
  const ui = useUi();
  const [entityId, setEntityId] = useState(ws.activeEntityId);
  const [year, setYear] = useState(2027);

  React.useEffect(() => {
    if (open) setEntityId(ws.activeEntityId);
  }, [open, ws.activeEntityId]);

  const entity = ws.entityById(entityId) ?? ws.activeEntity;
  const preview = useMemo(
    () => generateStatutoryDeadlines(entity, year, ws.calendar, ws.persona.name),
    [entity, year, ws.calendar, ws.persona.name],
  );

  const commit = () => {
    if (!preview.created.length) return;
    ws.setCalendar([...ws.calendar, ...preview.created]);
    ws.logAudit(
      'GENERATE_STATUTORY_CALENDAR',
      `${entity.legalName} (${year})`,
      `${preview.created.length} tenggat pajak baku ditambahkan (${preview.skippedExisting} sudah ada).`,
    );
    ui.toast(`${preview.created.length} tenggat pajak baku tahun ${year} ditambahkan.`);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Buat jadwal pajak baku otomatis"
      description="Hasilkan seluruh tenggat setor & lapor tahunan sesuai kalender otoritas (DJP / IRAS / LHDN / IRS) tanpa menduplikasi jadwal yang sudah ada."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button variant="primary" icon={<CalendarPlus />} disabled={!preview.created.length} onClick={commit}>
            Tambahkan {preview.created.length} tenggat
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField label="Entitas" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
            {ws.accessibleEntities.map((e) => (
              <option key={e.id} value={e.id}>{e.flag} {e.legalName}</option>
            ))}
          </SelectField>
          <SelectField label="Tahun pajak" value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
            <option value="2026">2026</option>
            <option value="2027">2027</option>
          </SelectField>
        </div>
        <Callout tone={preview.created.length ? 'brand' : 'success'} icon={<CalendarDays />} title={preview.created.length ? `${preview.created.length} tenggat baru siap ditambahkan` : 'Seluruh jadwal baku sudah lengkap'}>
          {preview.created.length
            ? `${entity.flag} ${entity.jurisdictionName}: mencakup pelaporan masa/kuartalan dan SPT tahunan ${year}${preview.skippedExisting ? ` (${preview.skippedExisting} tenggat duplikat dilewati otomatis)` : ''}.`
            : `Tidak ada tenggat baru untuk ${entity.legalName} tahun ${year}.`}
        </Callout>
        {preview.created.length > 0 && (
          <ul className="max-h-52 overflow-y-auto rounded-lg border border-line divide-y divide-line text-xs">
            {preview.created.slice(0, 12).map((ev) => (
              <li key={ev.id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                <span className="text-ink truncate">{ev.title}</span>
                <span className="font-mono text-ink-3 shrink-0">{ev.dueDate}</span>
              </li>
            ))}
            {preview.created.length > 12 && (
              <li className="px-3.5 py-2 text-ink-3">…dan {preview.created.length - 12} tenggat lainnya.</li>
            )}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function AddEventDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace();
  const ui = useUi();
  const [f, setF] = useState({ entityId: ws.activeEntityId, title: '', taxType: '', dueDate: new Date().toISOString().slice(0, 10), assignee: ws.persona.name, regulationBasis: '', description: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const ent = ws.entityById(f.entityId);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Tambah tenggat"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button
            variant="primary"
            disabled={f.title.trim().length < 3}
            onClick={() => {
              const e: CalendarEvent = { id: `EVT-${Date.now().toString(36).toUpperCase()}`, entityId: f.entityId, title: f.title.trim(), jurisdiction: `${ent?.flag} ${ent?.jurisdictionName}`, taxType: f.taxType || '-', dueDate: f.dueDate, status: 'Upcoming', assignee: f.assignee, regulationBasis: f.regulationBasis || '-', description: f.description || f.title, reminder: true };
              ws.setCalendar([...ws.calendar, e]);
              ws.logAudit('ADD_DEADLINE', e.title, `${ent?.legalName} · ${e.dueDate}`);
              ui.toast('Tenggat ditambahkan dengan pengingat H-3.');
              onClose();
            }}
          >
            Simpan
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SelectField label="Entitas" value={f.entityId} onChange={set('entityId')} className="sm:col-span-2">
          {ws.accessibleEntities.map((e) => <option key={e.id} value={e.id}>{e.flag} {e.legalName}</option>)}
        </SelectField>
        <TextField label="Judul" value={f.title} onChange={set('title')} className="sm:col-span-2" placeholder="Lapor SPT Masa PPh 23 November" />
        <TextField label="Jenis pajak" value={f.taxType} onChange={set('taxType')} />
        <TextField label="Tanggal jatuh tempo" type="date" value={f.dueDate} onChange={set('dueDate')} />
        <TextField label="PIC" value={f.assignee} onChange={set('assignee')} />
        <TextField label="Dasar hukum" value={f.regulationBasis} onChange={set('regulationBasis')} />
        <TextField label="Keterangan" value={f.description} onChange={set('description')} className="sm:col-span-2" />
      </div>
    </Dialog>
  );
}

export function CalendarPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const [scope, setScope] = useState<Scope>(ws.isParentExec ? 'group' : 'entity');
  const ids = useScopedIds(scope);
  const [view, setView] = useState<View>('list');
  const [type, setType] = useState('all');
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const now = new Date();
  const [cursor, setCursor] = useState({ m: now.getMonth(), y: now.getFullYear() });

  const scoped = useMemo(() => ws.calendar.filter((e) => ids.includes(e.entityId)), [ws.calendar, ids]);
  const types = Array.from(new Set(scoped.map((e) => e.taxType))).sort();
  const filtered = scoped.filter((e) => type === 'all' || e.taxType === type).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const visible = filtered.filter((e) => showDone || eventStatus(e) !== 'Completed');
  const overdue = filtered.filter((e) => eventStatus(e) === 'Overdue').length;
  const next30 = filtered.filter((e) => eventStatus(e) !== 'Completed' && daysUntil(e.dueDate) >= 0 && daysUntil(e.dueDate) <= 30).length;

  const groups = visible.reduce<Record<string, CalendarEvent[]>>((acc, e) => {
    const k = e.dueDate.slice(0, 7);
    (acc[k] ||= []).push(e);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader
        eyebrow={<span>Tata kelola</span>}
        title="Kalender pajak"
        description={`${next30} tenggat dalam 30 hari${overdue ? ` · ${overdue} terlambat` : ''}. Status dihitung otomatis dari tanggal jatuh tempo.`}
        actions={
          <>
            <Button variant="secondary" icon={<CalendarPlus />} onClick={() => setGenerating(true)}>
              Jadwal baku
            </Button>
            <Button
              icon={<Download />}
              onClick={() => {
                downloadFile('nexora-kalender-pajak.ics', toIcs(visible, (id) => ws.entityById(id)?.legalName ?? id), 'text/calendar');
                ui.toast(`${visible.length} tenggat diekspor ke .ics (pengingat H-3).`);
              }}
            >
              Ekspor .ics
            </Button>
            <Button variant="primary" icon={<Plus />} onClick={() => setAdding(true)}>Tambah tenggat</Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <ScopeToggle value={scope} onChange={setScope} />
          <Segmented<View> value={view} onChange={setView} items={[{ id: 'list', label: 'Daftar', icon: <List /> }, { id: 'month', label: 'Bulan', icon: <CalendarDays /> }]} />
          <div className="w-48">
            <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Jenis pajak">
              <option value="all">Semua jenis pajak</option>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </div>
          {view === 'list' && (
            <label className="inline-flex items-center gap-2 text-[13px] text-ink-2 cursor-pointer">
              <input type="checkbox" className="size-4 accent-brand-600" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
              Tampilkan yang selesai
            </label>
          )}
        </div>
      </PageHeader>

      {view === 'list' ? (
        Object.keys(groups).length === 0 ? (
          <Card><EmptyState icon={<CalendarDays />} title="Tidak ada tenggat" description="Ubah filter atau tambahkan tenggat baru." /></Card>
        ) : (
          <div className="space-y-10">
            {Object.entries(groups).map(([k, evs]) => {
              const [y, m] = k.split('-').map(Number);
              return (
                <Section key={k} title={`${MONTHS[m - 1]} ${y}`} description={`${evs.length} tenggat`}>
                  <ul className="divide-y divide-line -mt-2">
                    {evs.map((e) => <EventRow key={e.id} e={e} />)}
                  </ul>
                </Section>
              );
            })}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] gap-6 items-start">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3">
              <div className="text-sm font-semibold text-ink">{MONTHS[cursor.m]} {cursor.y}</div>
              <div className="flex items-center gap-1">
                <IconButton label="Bulan sebelumnya" size="sm" onClick={() => setCursor((c) => (c.m === 0 ? { m: 11, y: c.y - 1 } : { m: c.m - 1, y: c.y }))}><ChevronLeft /></IconButton>
                <Button size="xs" variant="ghost" onClick={() => setCursor({ m: now.getMonth(), y: now.getFullYear() })}>Hari ini</Button>
                <IconButton label="Bulan berikutnya" size="sm" onClick={() => setCursor((c) => (c.m === 11 ? { m: 0, y: c.y + 1 } : { m: c.m + 1, y: c.y }))}><ChevronRight /></IconButton>
              </div>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[700px]">
                <MonthGrid events={filtered} month={cursor.m} year={cursor.y} onSelectEvent={setSelectedEvent} />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-line flex flex-wrap items-center gap-4 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-danger-500" /> Terlambat</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand-600" /> Akan datang</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success-500" /> Selesai</span>
            </div>
          </Card>

          <Card>
            <CardHeader title="30 hari berikutnya" description="Ditambah tenggat yang sudah lewat" />
            <CardBody className="space-y-4">
              {(() => {
                const overdueList = filtered.filter((e) => eventStatus(e) === 'Overdue');
                const upcomingList = filtered.filter((e) => eventStatus(e) !== 'Completed' && daysUntil(e.dueDate) >= 0 && daysUntil(e.dueDate) <= 30);
                if (!overdueList.length && !upcomingList.length) {
                  return <p className="text-xs text-ink-3">Tidak ada tenggat terlambat maupun dalam 30 hari ke depan.</p>;
                }
                const renderMini = (ev: CalendarEvent) => {
                  const [day, mon] = dateShort(ev.dueDate).split(' ');
                  const late = eventStatus(ev) === 'Overdue';
                  const ent = ws.entityById(ev.entityId);
                  return (
                    <li key={ev.id} className="flex items-start gap-3 py-2.5">
                      <div className="w-9 shrink-0 text-center">
                        <div className={cn('figure text-[20px] leading-none', late ? 'text-danger-600' : 'text-ink')}>{day}</div>
                        <div className={cn('eyebrow !text-[9px] mt-0.5', late && '!text-danger-600')}>{mon}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink truncate">{ev.title}</div>
                        <div className={cn('text-xs', late ? 'text-danger-600' : 'text-ink-3')}>
                          {ent?.flag} {relativeDays(ev.dueDate)}
                        </div>
                      </div>
                    </li>
                  );
                };
                return (
                  <div className="space-y-4">
                    {overdueList.length > 0 && (
                      <div>
                        <div className="eyebrow !text-[10px] !text-danger-600 mb-1">Terlambat</div>
                        <ul className="divide-y divide-line border-t border-line">{overdueList.map(renderMini)}</ul>
                      </div>
                    )}
                    {upcomingList.length > 0 && (
                      <div>
                        <div className="eyebrow !text-[10px] mb-1">Akan datang</div>
                        <ul className="divide-y divide-line border-t border-line">{upcomingList.map(renderMini)}</ul>
                      </div>
                    )}
                  </div>
                );
              })()}
            </CardBody>
          </Card>
        </div>
      )}
      <AddEventDialog open={adding} onClose={() => setAdding(false)} />
      <StatutoryGeneratorDialog open={generating} onClose={() => setGenerating(false)} />
      <EventDetailDialog event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </div>
  );
}
