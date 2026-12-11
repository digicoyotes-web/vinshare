import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSignature,
  FileText,
  IndianRupee,
  Receipt,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AgreementRecord,
  ClientRecord,
  InvoiceRecord,
  LoiRecord,
  NavModuleId,
  ProjectRecord,
  ProposalRecord,
  SmsVerificationStats,
} from '../types/erp';
import {
  computeNiceAxisTicks,
  formatDateDdMmmYyyy,
  formatInrCompact,
  getIndianFinancialYearKey,
} from '../utils/formatters';
import { DashboardQrWidget } from './DashboardQrWidget';

interface DashboardViewProps {
  userName?: string;
  clients: ClientRecord[];
  proposals: ProposalRecord[];
  lois: LoiRecord[];
  agreements: AgreementRecord[];
  projects: ProjectRecord[];
  invoices: InvoiceRecord[];
  smsStats: SmsVerificationStats;
  onNavigate: (nav: NavModuleId) => void;
  onOpenProjectSite: (projectId: string) => void;
  onOpenSmsInbox: () => void;
}

type PeriodFilter = 'fy26' | 'fy25' | 'all';
type ChartViewMode = 'monthly' | 'client';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function parseIsoToLocalMidnight(iso: string): Date | null {
  if (!iso) return null;
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function getMonthBucketFromIso(iso: string): { sortKey: string; label: string } {
  const d = parseIsoToLocalMidnight(iso);
  if (!d) return { sortKey: '0000-00', label: 'Other' };
  const year = d.getFullYear();
  const monthIdx = d.getMonth();
  const mm = String(monthIdx + 1).padStart(2, '0');
  return {
    sortKey: `${year}-${mm}`,
    label: `${SHORT_MONTHS[monthIdx]} '${String(year).slice(-2)}`,
  };
}

function formatAxisTickLabel(val: number, unit: 'Cr' | 'L'): string {
  if (val === 0) return '₹ 0';
  const formatted = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
  return `₹ ${formatted} ${unit}`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userName = 'Rohit Sharma',
  clients,
  proposals,
  lois,
  agreements,
  projects,
  invoices,
  onNavigate,
  onOpenProjectSite,
}) => {
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('fy26');
  const [chartMode, setChartMode] = useState<ChartViewMode>('monthly');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());

  // Update "Last updated" timestamp whenever any ERP table changes
  useEffect(() => {
    setLastUpdated(new Date());
  }, [clients, proposals, lois, agreements, projects, invoices]);

  const lastUpdatedLabel = useMemo(
    () =>
      lastUpdated.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
    [lastUpdated]
  );

  // Single source of truth for client display names (eliminates duplicate client naming)
  const clientNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) {
      map.set(c.id, c.companyName);
    }
    return map;
  }, [clients]);

  const resolveClientName = (clientId?: string, fallback?: string): string =>
    (clientId && clientNameById.get(clientId)) || fallback || 'Client Account';

  const periodLabel =
    periodFilter === 'fy26'
      ? 'FY 2026–27'
      : periodFilter === 'fy25'
        ? 'FY 2025–26'
        : 'All Active Cycles';

  // Filter invoices by active reporting cycle — shared by KPIs, Trend Chart, AND Receivables Ledger
  const filteredInvoices = useMemo(() => {
    if (periodFilter === 'all') return invoices;
    return invoices.filter((inv) => getIndianFinancialYearKey(inv.issueDate) === periodFilter);
  }, [invoices, periodFilter]);

  const metrics = useMemo(() => {
    const totalClients = clients.length;
    const activeClients = clients.filter((c) => c.status === 'Active').length;

    const latestVersions = proposals.map(
      (p) => p.versions.find((v) => v.version === p.currentVersion) || p.versions[0]
    );
    const activeProposals = proposals.length;
    const approvedProposalsCount = latestVersions.filter((v) => v?.status === 'Approved').length;
    const avgMarginPct =
      latestVersions.length > 0
        ? latestVersions.reduce((acc, v) => acc + (v?.grossMarginPct || 0), 0) / latestVersions.length
        : 0;
    const proposalPipelineAnnual = latestVersions.reduce(
      (acc, v) => acc + (v?.annualContractValue || 0),
      0
    );

    const acceptedLois = lois.filter((l) => l.status === 'Accepted');
    const executedAgreements = agreements.filter((a) => a.status === 'Executed');
    const executedAgreementsValue = executedAgreements.reduce((s, a) => s + a.annualValue, 0);

    // Active projects backed by an Accepted LOI (not yet counted under an Executed Agreement)
    const executedAgreementIds = new Set(executedAgreements.map((a) => a.id));
    const acceptedLoiIds = new Set(acceptedLois.map((l) => l.id));
    const activeLoiProjects = projects.filter(
      (p) =>
        p.closingStatus === 'Project Activated' &&
        !executedAgreementIds.has(p.agreementId) &&
        acceptedLoiIds.has(p.agreementId)
    );
    const activeLoiProjectsValue = activeLoiProjects.reduce((s, p) => s + p.annualValue, 0);

    const contractBookValue = executedAgreementsValue + activeLoiProjectsValue;
    const contractBookBreakdown = `${executedAgreements.length} executed (${formatInrCompact(executedAgreementsValue)})${
      activeLoiProjects.length > 0
        ? ` + ${activeLoiProjects.length} LOI (${formatInrCompact(activeLoiProjectsValue)})`
        : ''
    }`;

    const totalManpower = projects.reduce((s, p) => s + p.approvedManpower, 0);
    const totalChecklistDone = projects.reduce(
      (s, p) => s + p.checklist.filter((c) => c.completed).length,
      0
    );
    const totalChecklistAll = projects.reduce((s, p) => s + p.checklist.length, 0);
    const readinessPct =
      totalChecklistAll > 0 ? Math.round((totalChecklistDone / totalChecklistAll) * 100) : 0;

    // Unified billing & receivables math (identical across KPIs, Trend Chart, and Receivables Ledger)
    const totalBilled = filteredInvoices.reduce((s, i) => s + i.totalAmount, 0);
    const totalPaid = filteredInvoices.reduce((s, i) => s + i.paidAmount, 0);
    const totalTdsAndCredit = filteredInvoices.reduce(
      (s, i) => s + i.tdsAmount + i.creditNoteAmount,
      0
    );
    const totalSettled = totalPaid + totalTdsAndCredit;
    const totalOutstanding = Math.max(0, totalBilled - totalSettled);
    const collectionRatePct = totalBilled > 0 ? Math.round((totalSettled / totalBilled) * 100) : 0;
    const openInvoicesCount = filteredInvoices.filter((i) => i.status !== 'Paid').length;

    return {
      totalClients,
      activeClients,
      activeProposals,
      approvedProposalsCount,
      avgMarginPct,
      proposalPipelineAnnual,
      executedAgreementsCount: executedAgreements.length,
      contractBookValue,
      contractBookBreakdown,
      totalManpower,
      readinessPct,
      totalBilled,
      totalPaid,
      totalTdsAndCredit,
      totalSettled,
      totalOutstanding,
      collectionRatePct,
      openInvoicesCount,
    };
  }, [clients, proposals, lois, agreements, projects, filteredInvoices]);

  // Billing & Collection Trend bars — strictly derived from the EXACT same filteredInvoices!
  const revenueBars = useMemo(() => {
    if (chartMode === 'client') {
      const byClient = new Map<string, { label: string; fullName: string; invoiced: number; settled: number }>();
      for (const inv of filteredInvoices) {
        const canonicalName = resolveClientName(inv.clientId, inv.clientName);
        const key = inv.clientId || canonicalName;
        const shortLabel = canonicalName.split(' ').slice(0, 2).join(' ');
        const current = byClient.get(key) || {
          label: shortLabel,
          fullName: canonicalName,
          invoiced: 0,
          settled: 0,
        };
        current.invoiced += inv.totalAmount;
        current.settled += inv.paidAmount + inv.tdsAmount + inv.creditNoteAmount;
        byClient.set(key, current);
      }
      return Array.from(byClient.values())
        .sort((a, b) => b.invoiced - a.invoiced)
        .slice(0, 6);
    }

    const byMonth = new Map<string, { sortKey: string; label: string; fullName: string; invoiced: number; settled: number }>();
    for (const inv of filteredInvoices) {
      const bucket = getMonthBucketFromIso(inv.issueDate);
      const current = byMonth.get(bucket.sortKey) || {
        sortKey: bucket.sortKey,
        label: bucket.label,
        fullName: bucket.label,
        invoiced: 0,
        settled: 0,
      };
      current.invoiced += inv.totalAmount;
      current.settled += inv.paidAmount + inv.tdsAmount + inv.creditNoteAmount;
      byMonth.set(bucket.sortKey, current);
    }

    const sorted = Array.from(byMonth.values()).sort((a, b) =>
      a.sortKey.localeCompare(b.sortKey)
    );
    // Keep up to the latest 6 months for clean readability
    return sorted.slice(-6);
  }, [chartMode, filteredInvoices, clientNameById]);

  const axisScale = useMemo(() => {
    const maxVal = Math.max(...revenueBars.map((b) => Math.max(b.invoiced, b.settled)), 1);
    return computeNiceAxisTicks(maxVal);
  }, [revenueBars]);

  const pipelineStages = useMemo(() => {
    const items = [
      { label: 'Active Proposals', count: proposals.length, target: 'proposals' as NavModuleId, tone: 'bg-[#2463EB]' },
      { label: 'Accepted LOIs', count: lois.filter((l) => l.status === 'Accepted').length, target: 'loi' as NavModuleId, tone: 'bg-indigo-600' },
      { label: 'Executed Agreements', count: agreements.filter((a) => a.status === 'Executed').length, target: 'agreements' as NavModuleId, tone: 'bg-sky-600' },
      { label: 'Active Sites', count: projects.filter((p) => p.closingStatus === 'Project Activated').length, target: 'projects' as NavModuleId, tone: 'bg-emerald-600' },
    ];
    const maxCount = Math.max(...items.map((i) => i.count), 1);
    return items.map((i) => ({ ...i, widthPct: Math.max(18, Math.round((i.count / maxCount) * 100)) }));
  }, [proposals, lois, agreements, projects]);

  // Active Commercial Records — fixed LOI row (value + date, never payment terms) & unified client names
  const liveFeed = useMemo(() => {
    const entries: Array<{
      id: string;
      type: string;
      title: string;
      meta: string;
      target: NavModuleId;
      tone: string;
    }> = [];

    const p0 = proposals[0];
    if (p0) {
      const v0 = p0.versions.find((v) => v.version === p0.currentVersion) || p0.versions[0];
      entries.push({
        id: `feed-${p0.id}`,
        type: 'Proposal',
        title: `${p0.reference} · ${resolveClientName(p0.clientId, p0.siteName)}`,
        meta: `${v0?.status || 'Active'} · ${formatInrCompact(v0?.annualContractValue || 0)}/yr · ${v0?.grossMarginPct.toFixed(1) || '0'}% margin`,
        target: 'proposals',
        tone: 'text-[#2463EB] bg-blue-50',
      });
    }

    const l0 = lois[0];
    if (l0) {
      entries.push({
        id: `feed-${l0.id}`,
        type: 'LOI',
        title: `${l0.reference} · ${resolveClientName(l0.clientId, l0.clientName)}`,
        meta: `${l0.status} · ${formatInrCompact(l0.loiValueAnnual)}/yr · ${formatDateDdMmmYyyy(l0.issueDate)}`,
        target: 'loi',
        tone: 'text-indigo-700 bg-indigo-50',
      });
    }

    const prj0 = projects[0];
    if (prj0) {
      const done = prj0.checklist.filter((c) => c.completed).length;
      entries.push({
        id: `feed-${prj0.id}`,
        type: 'Site',
        title: `${prj0.code} · ${resolveClientName(prj0.clientId, prj0.clientName)}`,
        meta: `${prj0.closingStatus} · ${done}/${prj0.checklist.length} checks · ${prj0.approvedManpower} staff`,
        target: 'projects',
        tone: 'text-emerald-700 bg-emerald-50',
      });
    }

    const pendingInv = filteredInvoices.find((i) => i.status !== 'Paid') || filteredInvoices[0];
    if (pendingInv) {
      const dueBalance = Math.max(
        0,
        pendingInv.totalAmount - pendingInv.paidAmount - pendingInv.tdsAmount - pendingInv.creditNoteAmount
      );
      entries.push({
        id: `feed-${pendingInv.id}`,
        type: 'Invoice',
        title: `${pendingInv.invoiceNumber} · ${resolveClientName(pendingInv.clientId, pendingInv.clientName)}`,
        meta: `${pendingInv.status} · ${formatInrCompact(dueBalance > 0 ? dueBalance : pendingInv.totalAmount)} · Due ${formatDateDdMmmYyyy(pendingInv.dueDate)}`,
        target: 'invoicing',
        tone: pendingInv.status === 'Paid' ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50',
      });
    }

    return entries;
  }, [proposals, lois, projects, filteredInvoices, clientNameById]);

  // Scheduled Deadlines — explicitly flags past-due dates as OVERDUE in red vs Upcoming
  const deadlineGroups = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const items: Array<{
      id: string;
      label: string;
      sub: string;
      isoDate: string;
      formattedDate: string;
      isOverdue: boolean;
      daysDiff: number;
      target: NavModuleId;
    }> = [];

    const pushItem = (
      id: string,
      label: string,
      sub: string,
      isoDate: string,
      target: NavModuleId
    ) => {
      const d = parseIsoToLocalMidnight(isoDate);
      if (!d) return;
      const diffDays = Math.round((d.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
      items.push({
        id,
        label,
        sub,
        isoDate,
        formattedDate: formatDateDdMmmYyyy(isoDate),
        isOverdue: diffDays < 0,
        daysDiff: Math.abs(diffDays),
        target,
      });
    };

    for (const inv of invoices.filter((i) => i.status !== 'Paid')) {
      const bal = Math.max(0, inv.totalAmount - inv.paidAmount - inv.tdsAmount - inv.creditNoteAmount);
      pushItem(
        `inv-${inv.id}`,
        `${inv.invoiceNumber} Payment Due`,
        `${resolveClientName(inv.clientId, inv.clientName)} · ${formatInrCompact(bal)}`,
        inv.dueDate,
        'payments'
      );
    }

    for (const prj of projects.filter((p) => p.closingStatus !== 'Project Activated')) {
      pushItem(
        `prj-${prj.id}`,
        `Site Mobilization · ${prj.code}`,
        resolveClientName(prj.clientId, prj.clientName),
        prj.mobilizationDate,
        'projects'
      );
    }

    for (const agr of agreements.filter((a) => a.status !== 'Executed')) {
      pushItem(
        `agr-${agr.id}`,
        `Agreement Execution · ${agr.reference}`,
        `${resolveClientName(agr.clientId, agr.clientName)} · ${formatInrCompact(agr.annualValue)}/yr`,
        agr.startDate,
        'agreements'
      );
    }

    const overdue = items
      .filter((item) => item.isOverdue)
      .sort((a, b) => a.isoDate.localeCompare(b.isoDate));
    const upcoming = items
      .filter((item) => !item.isOverdue)
      .sort((a, b) => a.isoDate.localeCompare(b.isoDate));

    return {
      overdue: overdue.slice(0, 3),
      upcoming: upcoming.slice(0, Math.max(2, 4 - Math.min(overdue.length, 2))),
    };
  }, [invoices, projects, agreements, clientNameById]);

  const kpiCards = [
    {
      label: 'Contract Book',
      value: formatInrCompact(metrics.contractBookValue),
      sub: metrics.contractBookBreakdown,
      icon: FileSignature,
      target: 'agreements' as NavModuleId,
      accent: 'text-[#2463EB] bg-blue-50',
      ariaLabel: 'View executed agreements and active contract book',
    },
    {
      label: 'Billed Revenue',
      value: formatInrCompact(metrics.totalBilled),
      sub: `${filteredInvoices.length} invoices · ${periodLabel}`,
      icon: Receipt,
      target: 'invoicing' as NavModuleId,
      accent: 'text-emerald-700 bg-emerald-50',
      ariaLabel: 'View invoicing and billing ledger',
    },
    {
      label: 'Pending Collections',
      value: formatInrCompact(metrics.totalOutstanding),
      sub: `${metrics.collectionRatePct}% settled · ${metrics.openInvoicesCount} open`,
      icon: IndianRupee,
      target: 'payments' as NavModuleId,
      accent: 'text-amber-700 bg-amber-50',
      ariaLabel: 'View pending collections and payment receipts',
    },
    {
      label: 'Proposal Pipeline',
      value: formatInrCompact(metrics.proposalPipelineAnnual),
      sub: `${metrics.activeProposals} active · ${metrics.avgMarginPct.toFixed(1)}% avg margin`,
      icon: FileText,
      target: 'proposals' as NavModuleId,
      accent: 'text-indigo-700 bg-indigo-50',
      ariaLabel: 'View commercial proposals and cost sheets',
    },
    {
      label: 'Mobilization Ready',
      value: `${metrics.readinessPct}%`,
      sub: `${metrics.totalManpower} staff · ${projects.length} sites`,
      icon: ClipboardCheck,
      target: 'projects' as NavModuleId,
      accent: 'text-sky-700 bg-sky-50',
      ariaLabel: 'View project handover and mobilization status',
    },
    {
      label: 'Client Accounts',
      value: `${metrics.activeClients}/${metrics.totalClients}`,
      sub: `${metrics.executedAgreementsCount} executed MSAs`,
      icon: Building2,
      target: 'clients' as NavModuleId,
      accent: 'text-slate-700 bg-slate-100',
      ariaLabel: 'View client directory and leads',
    },
  ];

  const firstName = userName.split(' ')[0] || 'Admin';

  return (
    <div className="space-y-6">
      {/* Executive Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#14263D]">
            Executive Overview
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>Welcome back, {firstName}</span>
            <span className="text-slate-300">·</span>
            <span>Vinshar Facility Management ERP</span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Reconciled live
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1 text-slate-500 tabular-nums">
              <Clock className="h-3 w-3 text-slate-400" />
              Last updated {lastUpdatedLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as PeriodFilter)}
            aria-label="Filter dashboard reporting cycle"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#14263D] focus:border-[#2463EB] focus:outline-none"
          >
            <option value="fy26">FY 2026–27</option>
            <option value="fy25">FY 2025–26</option>
            <option value="all">All Active Cycles</option>
          </select>

          <button
            type="button"
            onClick={() => onNavigate('site_survey')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#14263D] hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-[#2463EB]" />
            New Site Survey
          </button>

          <button
            type="button"
            onClick={() => onNavigate('proposals')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14263D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F] transition-colors whitespace-nowrap"
          >
            New Proposal
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Primary KPI Strip (all 6 cards clickable with clear hover feedback) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              aria-label={card.ariaLabel}
              className="group cursor-pointer text-left rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-[#2463EB]/60 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#2463EB]/30"
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <ArrowUpRight className="h-4 w-4 text-slate-300 group-hover:text-[#2463EB] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
              <div className="mt-3 text-[11px] font-medium text-slate-500">{card.label}</div>
              <div className="mt-0.5 text-lg font-bold tracking-tight text-[#14263D] tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 leading-snug line-clamp-2" title={card.sub}>
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Primary Analytical Row — 1 col mobile, 2 cols laptop, 12-col wide desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-12 gap-5">
        {/* Billing & Collection Performance Chart */}
        <div className="lg:col-span-2 xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#14263D]">Billing &amp; Collection Trend</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {chartMode === 'monthly'
                  ? `Monthly invoiced vs settled · ${periodLabel}`
                  : `Top client billing vs settled · ${periodLabel}`}
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-[#F3F6FA] p-0.5 text-[11px] font-medium shrink-0">
              <button
                type="button"
                onClick={() => setChartMode('monthly')}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  chartMode === 'monthly'
                    ? 'bg-white text-[#14263D] shadow-xs font-semibold'
                    : 'text-slate-500 hover:text-[#14263D]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setChartMode('client')}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  chartMode === 'client'
                    ? 'bg-white text-[#14263D] shadow-xs font-semibold'
                    : 'text-slate-500 hover:text-[#14263D]'
                }`}
              >
                By Client
              </button>
            </div>
          </div>

          {/* Reconciled Chart Summary Legend — always prefixed with ₹ and matched to Receivables Ledger */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-[11px]">
            <div className="flex flex-wrap items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#14263D]" />
                Invoiced ({formatInrCompact(metrics.totalBilled)})
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#2463EB]" />
                Settled ({metrics.collectionRatePct}%)
              </span>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Scale: ₹ {axisScale.unit}
            </span>
          </div>

          {/* Clean Bar Chart with Round Y-Axis Steps */}
          {revenueBars.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-[#F3F6FA]/50 py-14 text-xs text-slate-500">
              No invoices recorded for {periodLabel}.
            </div>
          ) : (
            <div className="relative flex-1 min-h-[210px] pt-3">
              {/* Y-Axis Gridlines */}
              <div className="absolute inset-x-0 top-3 bottom-7 flex flex-col justify-between pointer-events-none">
                {axisScale.ticks.map((tick) => (
                  <div key={tick} className="flex items-center gap-2">
                    <span className="w-12 text-right text-[10px] text-slate-400 tabular-nums shrink-0">
                      {formatAxisTickLabel(tick, axisScale.unit)}
                    </span>
                    <div className="flex-1 border-t border-dashed border-slate-100" />
                  </div>
                ))}
              </div>

              {/* Bars */}
              <div className="relative z-10 h-full pl-14 pr-2 flex items-end justify-between gap-2.5 pb-7 pt-1">
                {revenueBars.map((bar, idx) => {
                  const invPct = Math.max(4, Math.min(100, (bar.invoiced / axisScale.maxValue) * 100));
                  const recPct =
                    bar.settled > 0
                      ? Math.max(4, Math.min(100, (bar.settled / axisScale.maxValue) * 100))
                      : 0;
                  const isHovered = hoveredBarIdx === idx;
                  return (
                    <div
                      key={`${bar.label}-${idx}`}
                      onMouseEnter={() => setHoveredBarIdx(idx)}
                      onMouseLeave={() => setHoveredBarIdx(null)}
                      className="relative flex-1 flex flex-col items-center h-[168px] justify-end group"
                    >
                      {isHovered && (
                        <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-lg bg-[#14263D] px-2.5 py-1.5 text-[10px] text-white shadow-lg pointer-events-none">
                          <div className="font-semibold">{bar.fullName}</div>
                          <div className="text-slate-200 tabular-nums">
                            Invoiced {formatInrCompact(bar.invoiced)} · Settled {formatInrCompact(bar.settled)}
                          </div>
                        </div>
                      )}
                      <div className="w-full h-full flex items-end justify-center gap-1">
                        <div
                          style={{ height: `${invPct}%` }}
                          className="w-3 sm:w-3.5 rounded-t bg-[#14263D] group-hover:bg-[#1E3A5F] transition-all"
                        />
                        <div
                          style={{ height: `${recPct}%` }}
                          className="w-3 sm:w-3.5 rounded-t bg-[#2463EB] group-hover:bg-blue-500 transition-all"
                        />
                      </div>
                      <span className="absolute -bottom-6 text-[10px] font-medium text-slate-500 truncate max-w-[68px]">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Receivables Ledger — Driven by exact same filteredInvoices & properly spaced */}
        <div className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#14263D]">Receivables Ledger</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Collection settlement · {periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2463EB] hover:underline whitespace-nowrap shrink-0"
              >
                Payments
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-slate-600">Settlement Rate</span>
                <span className="font-bold text-[#14263D] tabular-nums">
                  {metrics.collectionRatePct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, metrics.collectionRatePct)}%` }}
                  className="h-full rounded-full bg-[#2463EB] transition-all"
                />
              </div>
            </div>

            {/* Key Billing Figures — unified ₹ Lakh/Crore formatting & zero bottom clipping */}
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F3F6FA] px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Total Billed</div>
                  <div className="text-[11px] text-slate-400">
                    {filteredInvoices.length} tax invoices ({periodLabel})
                  </div>
                </div>
                <div className="text-sm font-bold text-[#14263D] tabular-nums whitespace-nowrap">
                  {formatInrCompact(metrics.totalBilled)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50/70 border border-emerald-100 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-emerald-800">Collected &amp; Settled</div>
                  <div className="text-[11px] text-emerald-700/80">
                    {metrics.collectionRatePct}% reconciled ({formatInrCompact(metrics.totalPaid)} cash)
                  </div>
                </div>
                <div className="text-sm font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                  {formatInrCompact(metrics.totalSettled)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg bg-amber-50/70 border border-amber-100 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-amber-900">Net Outstanding</div>
                  <div className="text-[11px] text-amber-800/80">
                    TDS &amp; credits adjusted: {formatInrCompact(metrics.totalTdsAndCredit)}
                  </div>
                </div>
                <div className="text-sm font-bold text-amber-900 tabular-nums whitespace-nowrap">
                  {formatInrCompact(metrics.totalOutstanding)}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('invoicing')}
            className="w-full rounded-lg border border-slate-200 bg-[#F3F6FA] px-3 py-2 text-xs font-semibold text-[#14263D] hover:bg-slate-100 transition-colors flex items-center justify-center gap-1.5"
          >
            <Receipt className="h-3.5 w-3.5 text-[#2463EB]" />
            Open Invoicing &amp; Billing ({metrics.openInvoicesCount} open)
          </button>
        </div>

        {/* Commercial Pipeline — renamed "View Pipeline" & non-wrapping */}
        <div className="xl:col-span-3 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#14263D]">Commercial Pipeline</h2>
                <p className="text-xs text-slate-500 mt-0.5">Lifecycle conversion stages</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('proposals')}
                className="text-xs font-semibold text-[#2463EB] hover:underline whitespace-nowrap shrink-0"
              >
                View Pipeline
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              {pipelineStages.map((stage) => (
                <button
                  key={stage.label}
                  type="button"
                  onClick={() => onNavigate(stage.target)}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                    <span className="font-medium text-slate-700 group-hover:text-[#2463EB] transition-colors truncate">
                      {stage.label}
                    </span>
                    <span className="font-bold text-[#14263D] tabular-nums shrink-0">
                      {stage.count}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${stage.widthPct}%` }}
                      className={`h-full rounded-full ${stage.tone} transition-all`}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-[#F3F6FA] px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium">Approved Proposals</span>
            <span className="font-bold text-[#14263D] tabular-nums">
              {metrics.approvedProposalsCount} / {metrics.activeProposals}
            </span>
          </div>
        </div>
      </div>

      {/* Operational Row — 1 col mobile, 2 cols tablet/laptop, 3 cols wide desktop */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {/* Active Commercial Records */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#14263D]">Active Commercial Records</h2>
              <p className="text-xs text-slate-500 mt-0.5">Latest proposals, LOIs &amp; billing</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#2463EB] hover:underline whitespace-nowrap shrink-0"
            >
              Reports
            </button>
          </div>

          <div className="space-y-2.5">
            {liveFeed.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.target)}
                className="w-full text-left flex items-start justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2.5 hover:border-slate-200 hover:bg-[#F3F6FA]/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide shrink-0 ${item.tone}`}
                    >
                      {item.type}
                    </span>
                    <span className="text-xs font-semibold text-[#14263D] truncate">
                      {item.title}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 truncate">{item.meta}</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Site Mobilization Progress */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#14263D]">Site Mobilization</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Handover readiness across {projects.length} active sites
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-semibold text-[#2463EB] hover:underline whitespace-nowrap shrink-0"
            >
              Manage
            </button>
          </div>

          <div className="space-y-3">
            {projects.map((prj) => {
              const done = prj.checklist.filter((c) => c.completed).length;
              const pct =
                prj.checklist.length > 0 ? Math.round((done / prj.checklist.length) * 100) : 0;
              return (
                <button
                  key={prj.id}
                  type="button"
                  onClick={() => onOpenProjectSite(prj.id)}
                  className="w-full text-left rounded-lg border border-slate-100 p-3 hover:border-[#2463EB]/40 hover:bg-[#F3F6FA]/60 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#14263D] truncate">
                      {resolveClientName(prj.clientId, prj.clientName)}
                    </span>
                    <span className="text-[11px] font-bold text-[#2463EB] tabular-nums shrink-0">
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500 gap-2">
                    <span className="truncate font-mono">{prj.code}</span>
                    <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                      <Users className="h-3 w-3" />
                      {prj.approvedManpower} staff · {formatInrCompact(prj.annualValue)}/yr
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${
                        pct === 100 ? 'bg-emerald-600' : 'bg-[#2463EB]'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scheduled Deadlines — Overdue flagged in Red vs Upcoming */}
        <div className="md:col-span-2 xl:col-span-1 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#14263D]">Scheduled Deadlines</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Overdue actions &amp; upcoming milestones
              </p>
            </div>
            <CalendarClock className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <div className="space-y-3">
            {deadlineGroups.overdue.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#DC2626]">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Overdue ({deadlineGroups.overdue.length})
                </div>
                {deadlineGroups.overdue.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2.5 hover:bg-rose-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-rose-950 truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-rose-800/80 truncate mt-0.5">
                        {item.sub}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        Overdue · {item.daysDiff}d
                      </span>
                      <div className="text-[10px] font-mono text-rose-700 mt-0.5 tabular-nums">
                        {item.formattedDate}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {deadlineGroups.upcoming.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2463EB]" />
                  Upcoming ({deadlineGroups.upcoming.length})
                </div>
                {deadlineGroups.upcoming.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2.5 hover:border-slate-200 hover:bg-[#F3F6FA]/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#14263D] truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.sub}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block rounded bg-[#F3F6FA] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#14263D] tabular-nums">
                        {item.formattedDate}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        {item.daysDiff === 0 ? 'Due today' : `In ${item.daysDiff}d`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {deadlineGroups.overdue.length === 0 && deadlineGroups.upcoming.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                All billing &amp; mobilization milestones are up to date.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Signed Site Quick-Access Field Portal QR Widget */}
      <DashboardQrWidget projects={projects} onOpenSitePortal={onOpenProjectSite} />
    </div>
  );
};
