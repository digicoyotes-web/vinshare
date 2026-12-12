import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileSignature,
  FileText,
  Filter,
  Pencil,
  Receipt,
  ShieldCheck,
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
type DonutMode = 'receivables' | 'pipeline';
type LedgerCategoryFilter = 'all' | 'Invoice' | 'Active Site' | 'Proposal' | 'LOI' | 'overdue';
type LedgerSortField = 'client' | 'reference' | 'category' | 'date' | 'amount' | 'status';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const FY_MONTH_ORDER = [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2] as const;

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

function getMonthBucketFromIso(iso: string): { sortKey: string; label: string; shortMonth: string } {
  const d = parseIsoToLocalMidnight(iso);
  if (!d) return { sortKey: '0000-00', label: 'Other', shortMonth: 'Other' };
  const year = d.getFullYear();
  const monthIdx = d.getMonth();
  const mm = String(monthIdx + 1).padStart(2, '0');
  return {
    sortKey: `${year}-${mm}`,
    label: `${SHORT_MONTHS[monthIdx]} '${String(year).slice(-2)}`,
    shortMonth: SHORT_MONTHS[monthIdx],
  };
}

function formatAxisTickLabel(val: number, unit: 'Cr' | 'L'): string {
  if (val === 0) return '₹ 0';
  const formatted = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
  return `₹ ${formatted} ${unit}`;
}

interface DonutSegment {
  key: string;
  label: string;
  value: number;
  displayValue: string;
  pct: number;
  color: string;
  hatched?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const safeEnd = Math.min(endAngle, startAngle + 359.2);
  const start = polarToCartesian(cx, cy, r, safeEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = safeEnd - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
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
  const [donutMode, setDonutMode] = useState<DonutMode>('receivables');
  const [activeBarIdx, setActiveBarIdx] = useState<number | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerCategoryFilter>('all');
  const [ledgerSortField, setLedgerSortField] = useState<LedgerSortField>('date');
  const [ledgerSortDir, setLedgerSortDir] = useState<'asc' | 'desc'>('desc');
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());

  useEffect(() => {
    setLastUpdated(new Date());
  }, [clients, proposals, lois, agreements, projects, invoices]);

  const lastUpdatedLabel = useMemo(
    () =>
      lastUpdated.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
    [lastUpdated]
  );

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
        : 'All Cycles';

  // Single filtered invoice dataset driving KPIs, Cash Flow bars, Donut, and Ledger
  const filteredInvoices = useMemo(() => {
    if (periodFilter === 'all') return invoices;
    return invoices.filter((inv) => getIndianFinancialYearKey(inv.issueDate) === periodFilter);
  }, [invoices, periodFilter]);

  const metrics = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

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

    let overdueOutstanding = 0;
    let pendingNotOverdue = 0;
    for (const inv of filteredInvoices) {
      const bal = Math.max(0, inv.totalAmount - inv.paidAmount - inv.tdsAmount - inv.creditNoteAmount);
      if (bal <= 0) continue;
      const due = parseIsoToLocalMidnight(inv.dueDate);
      if (due && due.getTime() < today.getTime()) {
        overdueOutstanding += bal;
      } else {
        pendingNotOverdue += bal;
      }
    }

    return {
      totalClients,
      activeClients,
      activeProposals,
      approvedProposalsCount,
      avgMarginPct,
      proposalPipelineAnnual,
      executedAgreementsCount: executedAgreements.length,
      acceptedLoisCount: acceptedLois.length,
      activeSitesCount: projects.filter((p) => p.closingStatus === 'Project Activated').length,
      contractBookValue,
      contractBookBreakdown,
      totalManpower,
      readinessPct,
      totalBilled,
      totalPaid,
      totalTdsAndCredit,
      totalSettled,
      totalOutstanding,
      overdueOutstanding,
      pendingNotOverdue,
      collectionRatePct,
      openInvoicesCount,
    };
  }, [clients, proposals, lois, agreements, projects, filteredInvoices]);

  // Cash Flow bars — strictly driven by filteredInvoices (full 12-month FY calendar or top clients)
  const revenueBars = useMemo(() => {
    if (chartMode === 'client') {
      const byClient = new Map<
        string,
        { label: string; fullName: string; invoiced: number; settled: number; pending: number }
      >();
      for (const inv of filteredInvoices) {
        const canonicalName = resolveClientName(inv.clientId, inv.clientName);
        const key = inv.clientId || canonicalName;
        const shortLabel = canonicalName.split(' ').slice(0, 2).join(' ');
        const settledAmt = inv.paidAmount + inv.tdsAmount + inv.creditNoteAmount;
        const current = byClient.get(key) || {
          label: shortLabel,
          fullName: canonicalName,
          invoiced: 0,
          settled: 0,
          pending: 0,
        };
        current.invoiced += inv.totalAmount;
        current.settled += settledAmt;
        current.pending = Math.max(0, current.invoiced - current.settled);
        byClient.set(key, current);
      }
      return Array.from(byClient.values())
        .sort((a, b) => b.invoiced - a.invoiced)
        .slice(0, 8);
    }

    // Monthly mode: build full 12-month Indian FY grid when FY26 or FY25 selected
    if (periodFilter === 'fy26' || periodFilter === 'fy25') {
      const startYear = periodFilter === 'fy26' ? 2026 : 2025;
      const buckets = new Map<
        string,
        { sortKey: string; label: string; fullName: string; invoiced: number; settled: number; pending: number }
      >();
      for (const mIdx of FY_MONTH_ORDER) {
        const year = mIdx >= 3 ? startYear : startYear + 1;
        const mm = String(mIdx + 1).padStart(2, '0');
        const key = `${year}-${mm}`;
        buckets.set(key, {
          sortKey: key,
          label: SHORT_MONTHS[mIdx],
          fullName: `${SHORT_MONTHS[mIdx]} ${year}`,
          invoiced: 0,
          settled: 0,
          pending: 0,
        });
      }
      for (const inv of filteredInvoices) {
        const b = getMonthBucketFromIso(inv.issueDate);
        const entry = buckets.get(b.sortKey);
        if (entry) {
          const settledAmt = inv.paidAmount + inv.tdsAmount + inv.creditNoteAmount;
          entry.invoiced += inv.totalAmount;
          entry.settled += settledAmt;
          entry.pending = Math.max(0, entry.invoiced - entry.settled);
        }
      }
      return Array.from(buckets.values());
    }

    const byMonth = new Map<
      string,
      { sortKey: string; label: string; fullName: string; invoiced: number; settled: number; pending: number }
    >();
    for (const inv of filteredInvoices) {
      const bucket = getMonthBucketFromIso(inv.issueDate);
      const settledAmt = inv.paidAmount + inv.tdsAmount + inv.creditNoteAmount;
      const current = byMonth.get(bucket.sortKey) || {
        sortKey: bucket.sortKey,
        label: bucket.label,
        fullName: bucket.label,
        invoiced: 0,
        settled: 0,
        pending: 0,
      };
      current.invoiced += inv.totalAmount;
      current.settled += settledAmt;
      current.pending = Math.max(0, current.invoiced - current.settled);
      byMonth.set(bucket.sortKey, current);
    }

    return Array.from(byMonth.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-12);
  }, [chartMode, filteredInvoices, periodFilter, clientNameById]);

  // Default highlight index: highest billed bar so the stacked purple+coral visual + tooltip is immediately legible
  const defaultHighlightedIdx = useMemo(() => {
    let bestIdx = -1;
    let bestVal = 0;
    revenueBars.forEach((bar, idx) => {
      if (bar.invoiced > bestVal) {
        bestVal = bar.invoiced;
        bestIdx = idx;
      }
    });
    return bestIdx >= 0 ? bestIdx : 0;
  }, [revenueBars]);

  const highlightedBarIdx =
    activeBarIdx !== null && activeBarIdx < revenueBars.length
      ? activeBarIdx
      : defaultHighlightedIdx;

  const axisScale = useMemo(() => {
    const maxVal = Math.max(...revenueBars.map((b) => b.invoiced), 1);
    return computeNiceAxisTicks(maxVal);
  }, [revenueBars]);

  // Donut Chart Segments (Receivables Breakdown vs Pipeline Stages)
  const donutSegments = useMemo<DonutSegment[]>(() => {
    if (donutMode === 'pipeline') {
      const activeSites = metrics.activeSitesCount;
      const executed = metrics.executedAgreementsCount;
      const pendingProposals = Math.max(0, metrics.activeProposals + metrics.acceptedLoisCount);
      const total = Math.max(1, activeSites + executed + pendingProposals);
      return [
        {
          key: 'sites',
          label: 'Active Sites',
          value: activeSites,
          displayValue: String(activeSites),
          pct: Math.round((activeSites / total) * 100),
          color: '#59C479',
        },
        {
          key: 'agreements',
          label: 'Executed MSAs',
          value: executed,
          displayValue: String(executed),
          pct: Math.round((executed / total) * 100),
          color: '#FA9189',
        },
        {
          key: 'pipeline',
          label: 'Proposals & LOIs',
          value: pendingProposals,
          displayValue: String(pendingProposals),
          pct: Math.max(0, 100 - Math.round((activeSites / total) * 100) - Math.round((executed / total) * 100)),
          color: '#9CA3AF',
          hatched: true,
        },
      ];
    }

    const total = Math.max(1, metrics.totalBilled);
    const settledPct = Math.round((metrics.totalSettled / total) * 100);
    const overduePct = Math.round((metrics.overdueOutstanding / total) * 100);
    const pendingPct = Math.max(0, 100 - settledPct - overduePct);

    return [
      {
        key: 'settled',
        label: 'Settled',
        value: metrics.totalSettled,
        displayValue: formatInrCompact(metrics.totalSettled),
        pct: settledPct,
        color: '#59C479',
      },
      {
        key: 'overdue',
        label: 'Overdue',
        value: metrics.overdueOutstanding,
        displayValue: formatInrCompact(metrics.overdueOutstanding),
        pct: overduePct,
        color: '#FA9189',
      },
      {
        key: 'pending',
        label: 'Upcoming Due',
        value: metrics.pendingNotOverdue,
        displayValue: formatInrCompact(metrics.pendingNotOverdue),
        pct: pendingPct,
        color: '#9CA3AF',
        hatched: true,
      },
    ];
  }, [donutMode, metrics]);

  // Compute SVG donut arc geometry
  const donutArcs = useMemo(() => {
    const positive = donutSegments.filter((s) => s.value > 0);
    const total = positive.reduce((acc, s) => acc + s.value, 0);
    if (total <= 0) return [];
    const gapDeg = positive.length > 1 ? 8 : 0;
    let cursor = 35; // visual start angle matching reference aesthetic
    return positive.map((seg) => {
      const rawSweep = (seg.value / total) * 360;
      const sweep = Math.max(12, rawSweep - gapDeg);
      const startAngle = cursor;
      const endAngle = cursor + sweep;
      const midAngle = startAngle + sweep / 2;
      cursor += rawSweep;
      return {
        ...seg,
        startAngle,
        endAngle,
        midAngle,
      };
    });
  }, [donutSegments]);

  // Unified Commercial & Billing Ledger Table (replaces scattered feed cards with crisp Invento-style table)
  const ledgerRows = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const rows: Array<{
      id: string;
      clientName: string;
      subtitle: string;
      reference: string;
      category: 'Invoice' | 'Active Site' | 'Proposal' | 'LOI';
      isoDate: string;
      formattedDate: string;
      amount: number;
      statusLabel: string;
      statusTone: 'green' | 'amber' | 'rose';
      isOverdue: boolean;
      target: NavModuleId;
      projectId?: string;
    }> = [];

    for (const inv of filteredInvoices) {
      const bal = Math.max(0, inv.totalAmount - inv.paidAmount - inv.tdsAmount - inv.creditNoteAmount);
      const due = parseIsoToLocalMidnight(inv.dueDate);
      const isOverdue = Boolean(bal > 0 && due && due.getTime() < today.getTime());
      rows.push({
        id: `inv-${inv.id}`,
        clientName: resolveClientName(inv.clientId, inv.clientName),
        subtitle: bal > 0 ? `Balance ${formatInrCompact(bal)}` : 'Reconciled in full',
        reference: inv.invoiceNumber,
        category: 'Invoice',
        isoDate: inv.dueDate,
        formattedDate: formatDateDdMmmYyyy(inv.dueDate),
        amount: inv.totalAmount,
        statusLabel: isOverdue ? 'Overdue' : inv.status === 'Paid' ? 'Settled' : inv.status,
        statusTone: isOverdue ? 'rose' : inv.status === 'Paid' ? 'green' : 'amber',
        isOverdue,
        target: 'invoicing',
      });
    }

    for (const prj of projects) {
      const done = prj.checklist.filter((c) => c.completed).length;
      const mobDate = parseIsoToLocalMidnight(prj.mobilizationDate);
      const isOverdue = Boolean(
        prj.closingStatus !== 'Project Activated' && mobDate && mobDate.getTime() < today.getTime()
      );
      rows.push({
        id: `prj-${prj.id}`,
        clientName: resolveClientName(prj.clientId, prj.clientName),
        subtitle: `${prj.approvedManpower} staff · ${done}/${prj.checklist.length} readiness checks`,
        reference: prj.code,
        category: 'Active Site',
        isoDate: prj.mobilizationDate,
        formattedDate: formatDateDdMmmYyyy(prj.mobilizationDate),
        amount: prj.annualValue,
        statusLabel:
          prj.closingStatus === 'Project Activated'
            ? 'Active'
            : isOverdue
              ? 'Overdue'
              : 'Mobilizing',
        statusTone:
          prj.closingStatus === 'Project Activated' ? 'green' : isOverdue ? 'rose' : 'amber',
        isOverdue,
        target: 'projects',
        projectId: prj.id,
      });
    }

    for (const prop of proposals) {
      const v = prop.versions.find((ver) => ver.version === prop.currentVersion) || prop.versions[0];
      rows.push({
        id: `prop-${prop.id}`,
        clientName: resolveClientName(prop.clientId, prop.siteName),
        subtitle: `${v?.grossMarginPct.toFixed(1) || '0'}% gross margin · v${prop.currentVersion}`,
        reference: prop.reference,
        category: 'Proposal',
        isoDate: v?.createdAt || '',
        formattedDate: formatDateDdMmmYyyy(v?.createdAt || ''),
        amount: v?.annualContractValue || 0,
        statusLabel: v?.status || 'Draft',
        statusTone: v?.status === 'Approved' ? 'green' : v?.status === 'Rejected' ? 'rose' : 'amber',
        isOverdue: false,
        target: 'proposals',
      });
    }

    for (const loi of lois) {
      rows.push({
        id: `loi-${loi.id}`,
        clientName: resolveClientName(loi.clientId, loi.clientName),
        subtitle: `Issued ${formatDateDdMmmYyyy(loi.issueDate)}`,
        reference: loi.reference,
        category: 'LOI',
        isoDate: loi.issueDate,
        formattedDate: formatDateDdMmmYyyy(loi.issueDate),
        amount: loi.loiValueAnnual,
        statusLabel: loi.status,
        statusTone: loi.status === 'Accepted' ? 'green' : 'amber',
        isOverdue: false,
        target: 'loi',
      });
    }

    const filtered = rows.filter((row) => {
      if (ledgerFilter === 'all') return true;
      if (ledgerFilter === 'overdue') return row.isOverdue;
      return row.category === ledgerFilter;
    });

    const dir = ledgerSortDir === 'asc' ? 1 : -1;
    return filtered.sort((a, b) => {
      switch (ledgerSortField) {
        case 'client':
          return a.clientName.localeCompare(b.clientName) * dir;
        case 'reference':
          return a.reference.localeCompare(b.reference) * dir;
        case 'category':
          return a.category.localeCompare(b.category) * dir;
        case 'amount':
          return (a.amount - b.amount) * dir;
        case 'status':
          return a.statusLabel.localeCompare(b.statusLabel) * dir;
        case 'date':
        default:
          return a.isoDate.localeCompare(b.isoDate) * dir;
      }
    });
  }, [filteredInvoices, projects, proposals, lois, ledgerFilter, ledgerSortField, ledgerSortDir, clientNameById]);

  const toggleSort = (field: LedgerSortField) => {
    if (ledgerSortField === field) {
      setLedgerSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setLedgerSortField(field);
      setLedgerSortDir('desc');
    }
  };

  // Scheduled Deadlines — explicitly flags Overdue items in red vs Upcoming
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

    return {
      overdue: items
        .filter((i) => i.isOverdue)
        .sort((a, b) => a.isoDate.localeCompare(b.isoDate))
        .slice(0, 4),
      upcoming: items
        .filter((i) => !i.isOverdue)
        .sort((a, b) => a.isoDate.localeCompare(b.isoDate))
        .slice(0, 4),
    };
  }, [invoices, projects, agreements, clientNameById]);

  const kpiCards = [
    {
      label: 'Contract Book',
      value: formatInrCompact(metrics.contractBookValue),
      delta: `${metrics.executedAgreementsCount} MSAs`,
      deltaPositive: true,
      caption: metrics.contractBookBreakdown,
      target: 'agreements' as NavModuleId,
    },
    {
      label: 'Billed Revenue',
      value: formatInrCompact(metrics.totalBilled),
      delta: `${metrics.collectionRatePct}% settled`,
      deltaPositive: metrics.collectionRatePct >= 50,
      caption: `${filteredInvoices.length} tax invoices · ${periodLabel}`,
      target: 'invoicing' as NavModuleId,
    },
    {
      label: 'Pending Collections',
      value: formatInrCompact(metrics.totalOutstanding),
      delta: metrics.openInvoicesCount > 0 ? `${metrics.openInvoicesCount} open` : 'All settled',
      deltaPositive: metrics.openInvoicesCount === 0,
      caption: `TDS & credits adjusted: ${formatInrCompact(metrics.totalTdsAndCredit)}`,
      target: 'payments' as NavModuleId,
    },
    {
      label: 'Deployed Manpower',
      value: `${metrics.totalManpower}`,
      delta: `${metrics.readinessPct}% ready`,
      deltaPositive: metrics.readinessPct >= 75,
      caption: `${projects.length} active sites · ${metrics.activeClients}/${metrics.totalClients} clients`,
      target: 'projects' as NavModuleId,
    },
  ];

  const activeBar = revenueBars[highlightedBarIdx] || null;

  return (
    <div className="space-y-5">
      {/* Tier 1: 4-Column Crisp White KPI Stat Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.target)}
            className="group cursor-pointer text-left rounded-2xl bg-white border border-[#ECEEF2] px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#C7D2FE] hover:shadow-[0_4px_14px_rgba(99,102,241,0.08)] transition-all focus:outline-none focus:ring-2 focus:ring-[#6366F1]/25"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#6B7280] group-hover:text-[#374151] transition-colors">
                {card.label}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                  card.deltaPositive
                    ? 'bg-[#ECFDF5] text-[#15803D]'
                    : 'bg-[#FEF2F2] text-[#DC2626]'
                }`}
              >
                {card.delta}
              </span>
            </div>
            <div className="mt-2.5 font-display text-[26px] sm:text-[28px] font-bold tracking-tight text-[#111827] tabular-nums leading-none">
              {card.value}
            </div>
            <div className="mt-2 text-[11px] text-[#9CA3AF] truncate" title={card.caption}>
              {card.caption}
            </div>
          </button>
        ))}
      </div>

      {/* Tier 2: 12-Column Visual Analytics Split (Cash Flow Striped Bar Chart + Segmented Donut) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Cash Flow Striped Bar Chart */}
        <div className="lg:col-span-8 rounded-2xl bg-white border border-[#ECEEF2] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[16px] font-semibold text-[#111827]">
                  Cash Flow
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6B7280]">
                  <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                    <CheckCircle2 className="h-3 w-3" />
                    Reconciled live
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Updated {lastUpdatedLabel}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Inline Legend matching reference */}
                <div className="flex items-center gap-3.5 text-xs text-[#6B7280]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#FA9189]" />
                    Pending
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#9C9EFB]" />
                    Settled
                  </span>
                </div>

                <span className="hidden sm:block h-4 w-px bg-[#E5E7EB]" />

                {/* Period & View Selectors */}
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <select
                      value={periodFilter}
                      onChange={(e) => {
                        setPeriodFilter(e.target.value as PeriodFilter);
                        setActiveBarIdx(null);
                      }}
                      aria-label="Select financial year"
                      className="appearance-none rounded-xl border border-[#E5E7EB] bg-white pl-3 pr-7 py-1.5 text-xs font-medium text-[#374151] hover:border-[#D1D5DB] focus:border-[#6366F1] focus:outline-none cursor-pointer"
                    >
                      <option value="fy26">FY 2026–27</option>
                      <option value="fy25">FY 2025–26</option>
                      <option value="all">All Cycles</option>
                    </select>
                    <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative">
                    <select
                      value={chartMode}
                      onChange={(e) => {
                        setChartMode(e.target.value as ChartViewMode);
                        setActiveBarIdx(null);
                      }}
                      aria-label="Select chart grouping"
                      className="appearance-none rounded-xl border border-[#E5E7EB] bg-white pl-3 pr-7 py-1.5 text-xs font-medium text-[#374151] hover:border-[#D1D5DB] focus:border-[#6366F1] focus:outline-none cursor-pointer"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="client">By Client</option>
                    </select>
                    <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>
            </div>

            {/* Chart Canvas */}
            {revenueBars.length === 0 || metrics.totalBilled === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F9FAFB] py-16 text-center">
                <p className="text-xs font-medium text-[#6B7280]">
                  No tax invoices recorded for {periodLabel}.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('invoicing')}
                  className="mt-3 rounded-xl bg-[#111827] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1F2937] transition-colors"
                >
                  Open Invoicing
                </button>
              </div>
            ) : (
              <div className="relative mt-6 pt-2">
                {/* Floating Callout Tooltip for Active Bar */}
                {activeBar && activeBar.invoiced > 0 && (
                  <div className="mb-3 sm:mb-0 sm:absolute sm:right-2 sm:top-1 z-20 inline-flex sm:flex flex-col gap-1 rounded-xl border border-[#E6E8EE] bg-white px-3.5 py-2.5 shadow-[0_6px_20px_rgba(15,23,42,0.07)] text-xs pointer-events-none">
                    <div className="text-[11px] font-semibold text-[#111827] mb-0.5">
                      {activeBar.fullName}
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-1.5 text-[#6B7280]">
                        <span className="h-2 w-2 rounded-full bg-[#9C9EFB]" />
                        Settled
                      </span>
                      <span className="font-semibold text-[#111827] tabular-nums">
                        {formatInrCompact(activeBar.settled)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-1.5 text-[#6B7280]">
                        <span className="h-2 w-2 rounded-full bg-[#FA9189]" />
                        Pending
                      </span>
                      <span className="font-semibold text-[#111827] tabular-nums">
                        {formatInrCompact(activeBar.pending)}
                      </span>
                    </div>
                  </div>
                )}

                <svg
                  viewBox="0 0 680 245"
                  className="w-full h-[230px] sm:h-[248px] overflow-visible"
                  role="img"
                  aria-label={`Cash flow billing chart for ${periodLabel}`}
                >
                  <defs>
                    <pattern
                      id="vinsharBarStripes"
                      width="10"
                      height="4"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect width="10" height="4" fill="#ECEEF4" />
                      <line
                        x1="0"
                        y1="2"
                        x2="10"
                        y2="2"
                        stroke="#D3D7E2"
                        strokeWidth="1.4"
                      />
                    </pattern>
                    <pattern
                      id="vinsharBarStripesHover"
                      width="10"
                      height="4"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect width="10" height="4" fill="#E3E6F0" />
                      <line
                        x1="0"
                        y1="2"
                        x2="10"
                        y2="2"
                        stroke="#BFC5D6"
                        strokeWidth="1.4"
                      />
                    </pattern>
                  </defs>

                  {/* Horizontal Y-Axis Gridlines */}
                  {axisScale.ticks.map((tick, idx) => {
                    const topY = 18;
                    const bottomY = 206;
                    const stepCount = Math.max(1, axisScale.ticks.length - 1);
                    const y = topY + (idx / stepCount) * (bottomY - topY);
                    return (
                      <g key={tick}>
                        <text
                          x={48}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-[#9CA3AF] text-[10px] tabular-nums"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          {formatAxisTickLabel(tick, axisScale.unit)}
                        </text>
                        <line
                          x1={58}
                          y1={y}
                          x2={672}
                          y2={y}
                          stroke={idx === axisScale.ticks.length - 1 ? '#E5E7EB' : '#F1F2F6'}
                          strokeWidth="1"
                        />
                      </g>
                    );
                  })}

                  {/* Bars */}
                  {revenueBars.map((bar, idx) => {
                    const chartLeft = 64;
                    const chartWidth = 602;
                    const chartTop = 18;
                    const chartBottom = 206;
                    const chartHeight = chartBottom - chartTop;
                    const slotW = chartWidth / revenueBars.length;
                    const barW = Math.min(34, Math.max(16, slotW * 0.56));
                    const x = chartLeft + idx * slotW + (slotW - barW) / 2;

                    const totalRatio = Math.min(1, bar.invoiced / axisScale.maxValue);
                    const barH = bar.invoiced > 0 ? Math.max(14, totalRatio * chartHeight) : 6;
                    const barY = chartBottom - barH;

                    const settledRatio = bar.invoiced > 0 ? bar.settled / bar.invoiced : 0;
                    const settledH = Math.round(barH * settledRatio);
                    const pendingH = Math.max(0, barH - settledH);
                    const isHighlighted = idx === highlightedBarIdx && bar.invoiced > 0;

                    return (
                      <g
                        key={`${bar.label}-${idx}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setActiveBarIdx(idx)}
                        onClick={() => setActiveBarIdx(idx)}
                      >
                        {/* Invisible wide hit zone for effortless hover */}
                        <rect
                          x={chartLeft + idx * slotW}
                          y={chartTop}
                          width={slotW}
                          height={chartHeight + 28}
                          fill="transparent"
                        />

                        {isHighlighted ? (
                          <>
                            {/* Settled bottom segment (periwinkle indigo) */}
                            {settledH > 0 && (
                              <rect
                                x={x}
                                y={chartBottom - settledH}
                                width={barW}
                                height={settledH}
                                rx={pendingH === 0 ? 4 : 0}
                                fill="#9C9EFB"
                              />
                            )}
                            {/* Pending top segment (soft coral) */}
                            {pendingH > 0 && (
                              <rect
                                x={x}
                                y={barY}
                                width={barW}
                                height={pendingH}
                                rx={4}
                                fill="#FA9189"
                              />
                            )}
                            {/* Crisp top cap accent */}
                            <line
                              x1={x}
                              y1={barY + 1}
                              x2={x + barW}
                              y2={barY + 1}
                              stroke={pendingH > 0 ? '#E87269' : '#7C7FF2'}
                              strokeWidth="2"
                            />
                            {settledH > 0 && pendingH > 0 && (
                              <line
                                x1={x}
                                y1={chartBottom - settledH}
                                x2={x + barW}
                                y2={chartBottom - settledH}
                                stroke="#7C7FF2"
                                strokeWidth="1.5"
                              />
                            )}
                          </>
                        ) : (
                          <rect
                            x={x}
                            y={barY}
                            width={barW}
                            height={barH}
                            rx={3}
                            fill={
                              bar.invoiced > 0
                                ? 'url(#vinsharBarStripes)'
                                : '#F1F2F6'
                            }
                          />
                        )}

                        <text
                          x={x + barW / 2}
                          y={228}
                          textAnchor="middle"
                          className={
                            isHighlighted
                              ? 'fill-[#111827] text-[11px] font-semibold'
                              : 'fill-[#6B7280] text-[11px] font-normal'
                          }
                        >
                          {bar.label.length > 9 ? `${bar.label.slice(0, 8)}…` : bar.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-[#F3F4F6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span>
                Billed:{' '}
                <strong className="font-semibold text-[#111827]">
                  {formatInrCompact(metrics.totalBilled)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Settled:{' '}
                <strong className="font-semibold text-[#15803D]">
                  {formatInrCompact(metrics.totalSettled)} ({metrics.collectionRatePct}%)
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs font-medium text-[#6366F1] hover:text-[#4F46E5] transition-colors whitespace-nowrap"
            >
              View Payments Ledger
            </button>
          </div>
        </div>

        {/* Right: Segmented Donut Alerts Card */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-[#ECEEF2] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[16px] font-semibold text-[#111827]">
              {donutMode === 'receivables' ? 'Billing Alerts' : 'Pipeline Split'}
            </h2>
            <div className="inline-flex rounded-xl bg-[#F4F5F8] p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setDonutMode('receivables')}
                className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                  donutMode === 'receivables'
                    ? 'bg-white text-[#111827] shadow-xs font-semibold'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Billing
              </button>
              <button
                type="button"
                onClick={() => setDonutMode('pipeline')}
                className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                  donutMode === 'pipeline'
                    ? 'bg-white text-[#111827] shadow-xs font-semibold'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Pipeline
              </button>
            </div>
          </div>

          {/* Crisp SVG Segmented Donut with Hatched Arc */}
          <div className="my-4 flex items-center justify-center">
            <svg
              viewBox="0 0 210 210"
              className="h-[196px] w-[196px]"
              role="img"
              aria-label="Receivables and pipeline status breakdown"
            >
              <defs>
                <pattern
                  id="vinsharDonutHatch"
                  width="7"
                  height="7"
                  patternTransform="rotate(45 0 0)"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="7" height="7" fill="#E6E7EF" />
                  <line x1="0" y1="0" x2="0" y2="7" stroke="#A8AEBF" strokeWidth="2.5" />
                </pattern>
              </defs>

              {donutArcs.length === 0 ? (
                <circle
                  cx={105}
                  cy={105}
                  r={66}
                  fill="none"
                  stroke="#ECEEF4"
                  strokeWidth={24}
                />
              ) : (
                donutArcs.map((arc) => {
                  const pathD = describeArc(105, 105, 66, arc.startAngle, arc.endAngle);
                  const labelPos = polarToCartesian(105, 105, 44, arc.midAngle);
                  return (
                    <g key={arc.key}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={arc.hatched ? 'url(#vinsharDonutHatch)' : arc.color}
                        strokeWidth={24}
                        strokeLinecap="butt"
                      />
                      {arc.pct >= 7 && (
                        <text
                          x={labelPos.x}
                          y={labelPos.y + 4}
                          textAnchor="middle"
                          className="fill-[#111827] text-[11px] font-semibold tabular-nums"
                        >
                          {arc.pct}%
                        </text>
                      )}
                    </g>
                  );
                })
              )}
            </svg>
          </div>

          {/* 3-Column Bottom Legend matching reference */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F3F4F6]">
            {donutSegments.map((seg) => (
              <button
                key={seg.key}
                type="button"
                onClick={() =>
                  onNavigate(
                    donutMode === 'pipeline'
                      ? seg.key === 'sites'
                        ? 'projects'
                        : seg.key === 'agreements'
                          ? 'agreements'
                          : 'proposals'
                      : seg.key === 'settled'
                        ? 'payments'
                        : 'invoicing'
                  )
                }
                className="text-center rounded-xl py-1.5 px-1 hover:bg-[#F8F9FC] transition-colors"
              >
                <div className="inline-flex items-center justify-center gap-1.5 text-[11px] text-[#6B7280] whitespace-nowrap">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate">{seg.label}</span>
                </div>
                <div className="mt-1 font-display text-[15px] font-bold text-[#111827] tabular-nums truncate">
                  {seg.displayValue}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tier 3: Full-Width Clean White Commercial & Billing Ledger Table */}
      <div className="rounded-2xl bg-white border border-[#ECEEF2] shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-[16px] font-semibold text-[#111827]">
              Commercial &amp; Billing Ledger
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Control */}
            <div className="relative">
              <Filter className="h-3.5 w-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={ledgerFilter}
                onChange={(e) => setLedgerFilter(e.target.value as LedgerCategoryFilter)}
                aria-label="Filter commercial ledger records"
                className="appearance-none rounded-xl border border-[#E5E7EB] bg-white pl-8 pr-7 py-1.5 text-xs font-medium text-[#374151] hover:border-[#D1D5DB] focus:border-[#6366F1] focus:outline-none cursor-pointer"
              >
                <option value="all">Filter: All ({ledgerRows.length})</option>
                <option value="Invoice">Invoices</option>
                <option value="Active Site">Active Sites</option>
                <option value="Proposal">Proposals</option>
                <option value="LOI">LOIs</option>
                <option value="overdue">Overdue Only</option>
              </select>
              <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => onNavigate('site_survey')}
              className="rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              New Survey
            </button>

            <button
              type="button"
              onClick={() => onNavigate('invoicing')}
              className="rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              See All
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-[#F9FAFB] border-y border-[#F0F1F5] text-[12px] font-medium text-[#6B7280]">
                <th className="py-3 pl-6 pr-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('client')}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors"
                  >
                    Client / Account
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('reference')}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors"
                  >
                    Reference
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('category')}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors"
                  >
                    Category
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors"
                  >
                    Date / Due
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors ml-auto"
                  >
                    Value
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors"
                  >
                    Status
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 pl-3 pr-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] text-[13px]">
              {ledgerRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#6B7280]">
                    No commercial records match this filter.
                  </td>
                </tr>
              ) : (
                ledgerRows.slice(0, 8).map((row) => {
                  const Icon =
                    row.category === 'Invoice'
                      ? Receipt
                      : row.category === 'Active Site'
                        ? Building2
                        : row.category === 'Proposal'
                          ? FileText
                          : FileSignature;
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-[#F9FAFB]/80 transition-colors group"
                    >
                      <td className="py-3.5 pl-6 pr-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4F5F8] text-[#4B5563] shrink-0">
                            <Icon className="h-4 w-4" strokeWidth={1.8} />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-[#111827] truncate max-w-[230px]">
                              {row.clientName}
                            </div>
                            <div className="text-[11px] text-[#9CA3AF] truncate max-w-[230px]">
                              {row.subtitle}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                        {row.reference}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#4B5563] whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-[#4B5563] tabular-nums whitespace-nowrap">
                        {row.formattedDate}
                      </td>
                      <td className="py-3.5 px-3 text-right font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                        {formatInrCompact(row.amount)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                            row.statusTone === 'green'
                              ? 'bg-[#ECFDF5] text-[#15803D]'
                              : row.statusTone === 'rose'
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : 'bg-[#FFFBEB] text-[#B45309]'
                          }`}
                        >
                          {row.statusLabel}
                        </span>
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onNavigate(row.target)}
                            title={`Open ${row.category}`}
                            aria-label={`Open ${row.reference}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EE] bg-white text-[#4B5563] hover:border-[#C7D2FE] hover:text-[#4F46E5] transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (row.projectId) {
                                onOpenProjectSite(row.projectId);
                              } else {
                                onNavigate(row.target);
                              }
                            }}
                            title={row.projectId ? 'Open Site Portal' : 'View module'}
                            aria-label={`View ${row.reference}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EE] bg-white text-[#4B5563] hover:border-[#C7D2FE] hover:text-[#4F46E5] transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tier 4: Compact Deadlines & Signed Field Portal QR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-5 rounded-2xl bg-white border border-[#ECEEF2] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-[15px] font-semibold text-[#111827]">
                Scheduled Deadlines
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Overdue actions &amp; upcoming milestones
              </p>
            </div>
            <CalendarClock className="h-4 w-4 text-[#9CA3AF] shrink-0" />
          </div>

          <div className="space-y-3">
            {deadlineGroups.overdue.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DC2626]">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Overdue ({deadlineGroups.overdue.length})
                </div>
                {deadlineGroups.overdue.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-rose-200/80 bg-rose-50/50 px-3.5 py-2.5 hover:bg-rose-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-rose-950 truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-rose-700/80 truncate mt-0.5">
                        {item.sub}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block rounded-md bg-[#DC2626] px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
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
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B7280]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#6366F1]" />
                  Upcoming ({deadlineGroups.upcoming.length})
                </div>
                {deadlineGroups.upcoming.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-[#F0F1F5] bg-[#F9FAFB]/70 px-3.5 py-2.5 hover:border-[#E5E7EB] hover:bg-[#F9FAFB] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111827] truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-[#6B7280] truncate mt-0.5">
                        {item.sub}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block rounded-md bg-white border border-[#E6E8EE] px-2 py-0.5 text-[11px] font-mono font-medium text-[#111827] tabular-nums">
                        {item.formattedDate}
                      </span>
                      <div className="text-[10px] text-[#9CA3AF] mt-0.5 tabular-nums">
                        {item.daysDiff === 0 ? 'Due today' : `In ${item.daysDiff}d`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {deadlineGroups.overdue.length === 0 && deadlineGroups.upcoming.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#E5E7EB] py-8 text-center text-xs text-[#6B7280]">
                All billing &amp; mobilization milestones are up to date.
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-7 flex flex-col">
          <DashboardQrWidget projects={projects} onOpenSitePortal={onOpenProjectSite} />
        </div>
      </div>

      {/* Subtle Quick-Action Footer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#9CA3AF]">
        <div className="inline-flex items-center gap-2">
          <Clock className="h-3.5 w-3.5" />
          <span>Vinshar Facility Management ERP · Live reconciled figures</span>
        </div>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('proposals')}
            className="inline-flex items-center gap-1 font-medium text-[#4B5563] hover:text-[#111827] transition-colors"
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            New Proposal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="font-medium text-[#4B5563] hover:text-[#111827] transition-colors"
          >
            Reports &amp; Analytics
          </button>
        </div>
      </div>
    </div>
  );
};
