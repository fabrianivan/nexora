'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUp, ArrowUpRight, BookMarked, Database, FolderSearch, RotateCcw, ShieldOff, Sparkles, X } from 'lucide-react';
import { useWorkspace } from '@/state/workspace';
import { useUi } from '@/state/ui';
import { MULTI_COUNTRY_DATA } from '@/data/multiCountryTaxData';
import { computeCit } from '@/lib/cit';
import { isUnresolved } from '@/lib/compliance';
import { buildCaseContext } from '@/lib/cases';
import { eventStatus, paymentStatus } from '@/lib/schedule';
import type { CopilotCitation, CopilotResponse, FindingSummary, WorkspaceSnapshot } from '@/lib/ai/copilot';
import { Sheet, Spinner, cn } from '@/ui';
import { Markdown } from './Markdown';
import { EngineTag } from './EngineTag';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  scope?: string;
  answer?: Omit<CopilotResponse, 'reply'>;
}

const STORAGE_KEY = 'nexora.copilot.history.v1';

const WELCOME: Message = {
  role: 'assistant',
  text: 'Saya menjawab dari data workspace langsung (kasus risiko, rekonsiliasi PPh badan, pembayaran, tenggat kalender) dan pustaka aturan Nexora, lengkap dengan sumber yang dapat diklik. Jika sumbernya tidak ada, saya katakan.',
};

export const CASE_QUESTIONS = ['Kenapa temuan ini ditandai?', 'Apa dasar aturannya?', 'Berapa dampak koreksinya?', 'Langkah apa berikutnya?'];

const LIVE_WORKSPACE_PRESETS = [
  { id: 'ws-cit', title: 'Posisi PPh badan & kurang bayar saat ini', prompt: 'Berapa posisi rekonsiliasi, PPh badan terutang, dan kurang bayar saat ini?' },
  { id: 'ws-pay', title: 'Kewajiban pajak yang belum disetor / terlambat', prompt: 'Apa saja kewajiban pembayaran pajak yang belum disetor atau terlambat?' },
  { id: 'ws-cal', title: 'Tenggat pelaporan & setor terdekat', prompt: 'Apa tenggat pajak dan jadwal lapor terdekat di kalender?' },
];

const KIND_ICON = { case: FolderSearch, workspace: Database, rule: BookMarked } as const;

function Citations({ items, onNavigate }: { items: CopilotCitation[]; onNavigate: (href: string) => void }) {
  if (!items.length) return null;
  return (
    <ol className="mt-2.5 space-y-1" aria-label="Sumber">
      {items.map((c, i) => {
        const Icon = KIND_ICON[c.kind];
        return (
          <li key={c.id} title={c.snippet} className="flex items-start gap-1.5 text-[11px] leading-snug text-ink-3">
            <span className="num text-ink-4 w-3 shrink-0">{i + 1}</span>
            <Icon className="size-3 mt-px shrink-0" aria-hidden />
            <span className="min-w-0">
              {c.href ? (
                <button
                  type="button"
                  onClick={() => onNavigate(c.href!)}
                  className="inline-flex items-center gap-0.5 text-brand-700 hover:underline cursor-pointer text-left"
                >
                  {c.label}
                  <ArrowUpRight className="size-2.5 shrink-0" aria-hidden />
                </button>
              ) : (
                <span className="text-ink-2">{c.label}</span>
              )}
              {!c.verified && <span className="text-ink-4"> · ringkasan, belum diverifikasi</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Copilot() {
  const ws = useWorkspace();
  const ui = useUi();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const cfg = MULTI_COUNTRY_DATA[ws.country];
  const entity = ws.activeEntity;
  const scopedCase = caseId ? ws.findings.find((f) => f.id === caseId && ws.canAccess(f.entityId)) : undefined;

  // Restore conversation across page navigations within the session.
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { messages?: Message[]; caseId?: string | null };
        if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
          setMessages(parsed.messages);
          setCaseId(typeof parsed.caseId === 'string' ? parsed.caseId : null);
        }
      }
    } catch {
      /* ignore unavailable storage */
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ messages: messages.slice(-30), caseId }));
    } catch {
      /* ignore quota errors */
    }
  }, [messages, caseId, restored]);

  function buildWorkspaceSnapshot(): WorkspaceSnapshot {
    const calc = ws.calculationFor(entity.id);
    const cit = computeCit(calc.items, entity.countryCode, calc.apply31EFacility, calc.credits ?? []);
    const ret = ws.returnFor(entity.id);
    const unpaidPayments = ws.payments
      .filter((p) => ws.canAccess(p.entityId) && p.status !== 'Dibayar')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        entityName: ws.entityById(p.entityId)?.legalName ?? p.entityId,
        country: ws.entityById(p.entityId)?.countryCode ?? 'ID',
        taxType: p.taxType,
        amount: p.amount,
        dueDate: p.dueDate,
        status: paymentStatus(p),
      }));
    const upcomingDeadlines = ws.calendar
      .filter((e) => ws.canAccess(e.entityId) && e.status !== 'Completed')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 8)
      .map((e) => ({
        id: e.id,
        entityName: ws.entityById(e.entityId)?.legalName ?? e.entityId,
        title: e.title,
        taxType: e.taxType,
        dueDate: e.dueDate,
        status: eventStatus(e),
      }));

    return {
      reconciliation: {
        entityName: entity.legalName,
        country: entity.countryCode,
        commercialProfit: cit.commercialProfit,
        positiveCorrection: cit.positive,
        negativeCorrection: cit.negative,
        taxableIncome: cit.taxableIncome,
        taxDue: cit.taxDue,
        credits: cit.credits,
        payable: cit.payable,
        overpaid: cit.overpaid,
        effectiveRate: cit.effectiveRate,
        returnStatus: ret.returnStatus,
      },
      payments: unpaidPayments,
      deadlines: upcomingDeadlines,
    };
  }

  async function ask(question: string, forCase: string | null = caseId) {
    const q = question.trim();
    if (!q || loading) return;
    const finding = forCase ? ws.findings.find((f) => f.id === forCase && ws.canAccess(f.entityId)) : undefined;
    const caseEntity = finding ? ws.entityById(finding.entityId) : undefined;
    const scope = finding ? `Kasus · ${finding.ruleName}` : `${entity.flag} ${entity.legalName}`;
    setMessages((m) => [...m, { role: 'user', text: q, scope }]);
    setInput('');
    setLoading(true);
    try {
      const findings: FindingSummary[] = ws.findings
        .filter((f) => ws.canAccess(f.entityId) && isUnresolved(ws.reviewOf(f.id).status))
        .map((f) => ({
          id: f.id,
          ruleName: f.ruleName,
          severity: f.severity,
          entityName: ws.entityById(f.entityId)?.legalName ?? f.entityId,
          country: f.country,
          amountAtRisk: f.amountAtRisk,
          status: ws.reviewOf(f.id).status === 'proposed' ? 'menunggu checker' : 'terbuka',
        }));
      const brief = finding ? ws.compliance.investigations?.[finding.id]?.brief.map((b) => b.text) : undefined;
      const res = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          country: finding?.country ?? ws.country,
          entityName: caseEntity?.legalName ?? entity.legalName,
          case: finding ? buildCaseContext(finding, ws.compliance.documents, caseEntity?.legalName ?? finding.entityId, ws.reviewOf(finding.id), brief) : undefined,
          findings,
          workspace: buildWorkspaceSnapshot(),
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as CopilotResponse;
      const { reply, ...answer } = data;
      setMessages((m) => [...m, { role: 'assistant', text: reply, answer }]);
    } catch {
      setMessages((m) => [...m, { role: 'assistant', text: 'Copilot tidak dapat dihubungi. Coba lagi sebentar.' }]);
    } finally {
      setLoading(false);
    }
  }

  // Pick up questions sent from other screens; a case id scopes the conversation.
  useEffect(() => {
    if (ui.copilotOpen && ui.pendingPrompt) {
      const p = ui.consumePendingPrompt();
      if (!p) return;
      const next = p.caseId ?? null;
      setCaseId(next);
      void ask(p.prompt, next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.copilotOpen, ui.pendingPrompt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages, loading]);

  const asked = new Set(messages.filter((m) => m.role === 'user').map((m) => m.text.trim()));
  const presets = scopedCase
    ? CASE_QUESTIONS.filter((p) => !asked.has(p)).map((p) => ({ id: p, title: p, prompt: p }))
    : [...LIVE_WORKSPACE_PRESETS, ...cfg.copilotPresets].filter((p) => !asked.has(p.prompt));

  return (
    <Sheet
      open={ui.copilotOpen}
      onClose={() => ui.setCopilotOpen(false)}
      width="max-w-[460px]"
      title={
        <span className="inline-flex items-center gap-2.5">
          <span className="size-7 rounded-lg bg-brand-700 text-accent-400 flex items-center justify-center shadow-xs">
            <Sparkles className="size-3.5" />
          </span>
          Tax Copilot
        </span>
      }
      description={
        scopedCase ? (
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <FolderSearch className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">Kasus: {scopedCase.ruleName} · {ws.entityById(scopedCase.entityId)?.legalName}</span>
            <button type="button" onClick={() => setCaseId(null)} aria-label="Keluar dari konteks kasus" className="rounded p-0.5 hover:bg-muted cursor-pointer">
              <X className="size-3" />
            </button>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">Konteks: {entity.flag} {entity.legalName}</span>
        )
      }
      footer={
        <form
          className="w-full"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <div className="flex items-end gap-2 rounded-md border border-line-strong bg-surface p-1.5 pl-3 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-500/15">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              rows={1}
              placeholder={scopedCase ? 'Tanya soal kasus ini…' : `Tanya soal ${cfg.indirectTaxName}, PPh, P3B…`}
              aria-label="Pertanyaan untuk copilot"
              className="flex-1 resize-none bg-transparent text-sm text-ink placeholder:text-ink-4 outline-none py-1.5 max-h-32"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Kirim"
              className="size-8 rounded-lg bg-brand-700 text-cream hover:bg-brand-800 flex items-center justify-center disabled:bg-line-strong cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <ArrowUp className="size-4" />
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-ink-4">
            <span>Informasi, bukan nasihat hukum. AI tidak memutuskan temuan.</span>
            <button
              type="button"
              onClick={() => {
                setMessages([WELCOME]);
                setCaseId(null);
                try {
                  window.sessionStorage.removeItem(STORAGE_KEY);
                } catch {
                  /* ignore */
                }
              }}
              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
            >
              <RotateCcw className="size-3" /> Percakapan baru
            </button>
          </div>
        </form>
      }
    >
      <div className="px-5 py-4 space-y-4">
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex flex-col items-end gap-1">
              <div className="max-w-[85%] rounded-xl rounded-br-sm bg-cream border border-line text-ink px-3.5 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap">{m.text}</div>
              {m.scope && <div className="text-[11px] text-ink-4">{m.scope}</div>}
            </div>
          ) : m.answer?.refused ? (
            <div key={i} className="flex gap-2.5">
              <span className="mt-0.5 size-6 rounded-md bg-muted text-ink-3 flex items-center justify-center shrink-0">
                <ShieldOff className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1 rounded-lg border border-line bg-subtle px-3 py-2.5">
                <div className="text-[11px] font-medium text-ink-3 mb-1">Ditolak · {m.answer.engine.label}</div>
                <p className="text-[13px] text-ink-2 leading-relaxed">{m.text}</p>
              </div>
            </div>
          ) : (
            <div key={i} className="flex gap-2.5">
              <span className="mt-0.5 size-6 rounded-md bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                <Sparkles className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <Markdown text={m.text} />
                {m.answer && (
                  <Citations
                    items={m.answer.citations}
                    onNavigate={(href) => {
                      ui.setCopilotOpen(false);
                      router.push(href);
                    }}
                  />
                )}
                {m.answer && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-4">
                    <EngineTag engine={m.answer.engine} />
                    {m.answer.confidence && (
                      <span title={m.answer.confidenceBasis} className={cn(m.answer.confidence === 'Rendah' && 'text-warning-700')}>
                        Keyakinan {m.answer.confidence.toLowerCase()} · {m.answer.confidenceBasis}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ),
        )}
        {loading && (
          <div className="flex items-center gap-2 text-[13px] text-ink-3">
            <Spinner className="size-3.5" /> Mencari di data kasus & pustaka aturan…
          </div>
        )}
        {(messages.length === 1 || (scopedCase && !loading && messages[messages.length - 1]?.role === 'assistant' && messages.length <= 3)) && !loading && (
          <div className="pt-2">
            <div className="text-xs text-ink-3 mb-2">{scopedCase ? 'Tanya tentang kasus ini' : 'Coba tanyakan'}</div>
            <div className="space-y-1.5">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void ask(p.prompt)}
                  className="w-full text-left rounded-lg border border-line px-3 py-2 text-[13px] text-ink-2 hover:border-line-strong hover:bg-subtle cursor-pointer"
                >
                  {p.title}
                </button>
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
    </Sheet>
  );
}
