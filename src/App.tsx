import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  FileSignature,
  FileText,
  Home,
  LogOut,
  Mail,
  Menu,
  MessageSquareText,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import avatarImg from './assets/images/avatar_executive_admin_1794575582431.jpg';
import { AgreementsView } from './components/AgreementsView';
import { AttritionRevisionsView } from './components/AttritionRevisionsView';
import { ClientsLeadsView } from './components/ClientsLeadsView';
import { DashboardView } from './components/DashboardView';
import {
  EmailComposeModal,
  type DispatchedEmailPayload,
  type EmailComposeContext,
} from './components/EmailComposeModal';
import { InvoicingBillingView } from './components/InvoicingBillingView';
import { LoginScreen } from './components/LoginScreen';
import { LoiView } from './components/LoiView';
import { PaymentsCollectionsView } from './components/PaymentsCollectionsView';
import { ProjectEmailSectionView } from './components/ProjectEmailSectionView';
import { ProjectsHandoverView } from './components/ProjectsHandoverView';
import { ProposalsCostSheetView } from './components/ProposalsCostSheetView';
import { ReportsAnalyticsView } from './components/ReportsAnalyticsView';
import { SettingsView, type SettingsFocusTarget } from './components/SettingsView';
import { SiteSurveyReportView } from './components/SiteSurveyReportView';
import { SmsGatewayDrawer } from './components/SmsGatewayDrawer';
import { SmsVerificationCenterView } from './components/SmsVerificationCenterView';
import { SmsVerifyModal, type SmsVerifyModalContext } from './components/SmsVerifyModal';
import { SmtpToastContainer } from './components/SmtpToastContainer';
import { UserManagementView } from './components/UserManagementView';
import {
  logoutErpSession,
  useAuthSession,
  verifySignedSitePortalToken,
} from './services/authApi';
import {
  markAllSmtpNotificationsRead,
  markSmtpNotificationRead,
  startSmtpEventStream,
  useSmtpNotifications,
  type SmtpFailureNotification,
} from './services/smtpNotifications';
import {
  INITIAL_AGREEMENTS,
  INITIAL_ATTRITION,
  INITIAL_CLIENTS,
  INITIAL_INVOICES,
  INITIAL_LOIS,
  INITIAL_OPPORTUNITIES,
  INITIAL_PAYMENTS,
  INITIAL_PROJECTS,
  INITIAL_PROPOSALS,
  INITIAL_USERS,
} from './data/seedData';
import { fetchSmsVerifications } from './services/smsApi';
import type {
  AgreementRecord,
  AttritionRecord,
  ClientRecord,
  DocumentVersionSnapshot,
  InvoiceRecord,
  LoiRecord,
  LoiStatus,
  NavModuleId,
  OpportunityRecord,
  PaymentRecord,
  ProjectEmailRecord,
  ProjectRecord,
  ProposalRecord,
  ProposalVersion,
  SmsVerificationStats,
  UserAccount,
} from './types/erp';
import { calculateCostSheetFinancials, formatInrFull } from './utils/formatters';
import { buildVirtualDocumentVault } from './utils/virtualFileSystem';
import {
  syncOrSeedSupabaseDataset,
  upsertErpRecord,
  type ErpTableName,
} from './services/supabase';

const EMAILS_STORAGE_KEY = 'fm_erp_project_emails_v2';
const SNAPSHOTS_STORAGE_KEY = 'fm_erp_doc_snapshots_v2';
const ERP_STORAGE_PREFIX = 'fm_erp_table_v2_';

function normalizeClientName(name: string): string {
  return name.replace(/Seawoods Residences D4-D8 CO-HSG LTD/gi, 'Seawoods Residences D4-D8 CHSL');
}

function loadStoredTable<T>(table: ErpTableName, fallback: T[]): T[] {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(`${ERP_STORAGE_PREFIX}${table}`)
        : null;
    if (raw) {
      const parsed = JSON.parse(raw) as T[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore storage read error
  }
  return fallback;
}

function saveStoredTable<T>(table: ErpTableName, rows: T[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${ERP_STORAGE_PREFIX}${table}`, JSON.stringify(rows));
    }
  } catch {
    // Ignore storage quota error
  }
}

const INITIAL_PROJECT_EMAILS: ProjectEmailRecord[] = [
  {
    id: 'EM-2025-001',
    projectId: INITIAL_PROJECTS[0]?.id || 'PRJ-001',
    projectCode: INITIAL_PROJECTS[0]?.code || 'PRJ-2025-01',
    entityType: 'project',
    entityId: INITIAL_PROJECTS[0]?.id || 'PRJ-001',
    entityReference: INITIAL_PROJECTS[0]?.code || 'PRJ-2025-01',
    clientId: INITIAL_PROJECTS[0]?.clientId || 'CLI-001',
    clientName: INITIAL_PROJECTS[0]?.clientName || 'Urban Square Facilities Pvt Ltd',
    direction: 'outbound',
    fromEmail: 'operations@fmerp.in',
    toEmail: 'v.mehta@urbansquare.in',
    ccEmails: 'rohit.sharma@fmerp.in',
    subject: `Mobilization & Handover Checklist Sign-Off · ${INITIAL_PROJECTS[0]?.code || 'PRJ-2025-01'}`,
    body: 'Dear Vikram Mehta,\n\nAll 9 operational mobilization checkpoints for Urban Square IT Park Phase II are complete and verified. Please find the handover dossier attached.\n\nRegards,\nFacility Management Operations',
    attachmentName: `${INITIAL_PROJECTS[0]?.code || 'PRJ-2025-01'}-Handover-Dossier.pdf`,
    status: 'Delivered',
    sentAt: '2025-01-20T09:30:00.000Z',
    sentBy: 'Rohit Sharma',
  },
  {
    id: 'EM-2025-002',
    projectId: INITIAL_INVOICES[0]?.projectId || 'PRJ-001',
    projectCode: INITIAL_PROJECTS[0]?.code || 'PRJ-2025-01',
    entityType: 'invoice',
    entityId: INITIAL_INVOICES[0]?.id || 'INV-01458',
    entityReference: INITIAL_INVOICES[0]?.invoiceNumber || 'INV-01458',
    clientId: INITIAL_INVOICES[0]?.clientId || 'CLI-001',
    clientName: INITIAL_INVOICES[0]?.clientName || 'Urban Square Facilities Pvt Ltd',
    direction: 'outbound',
    fromEmail: 'finance@fmerp.in',
    toEmail: 'v.mehta@urbansquare.in',
    ccEmails: 'accounts@urbansquare.in',
    subject: `Tax Invoice ${INITIAL_INVOICES[0]?.invoiceNumber || 'INV-01458'} — Urban Square Facilities Pvt Ltd`,
    body: 'Dear Accounts Payable Team,\n\nPlease find attached the GST Tax Invoice for your monthly facility management services.\n\nRegards,\nFinance & Billing Desk',
    attachmentName: `${INITIAL_INVOICES[0]?.invoiceNumber || 'INV-01458'}.pdf`,
    status: 'Opened',
    sentAt: '2025-01-24T11:15:00.000Z',
    sentBy: 'Suresh Iyer',
  },
];

const NAV_ITEMS: Array<{ id: NavModuleId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'clients', label: 'Clients & Leads', icon: Users },
  { id: 'site_survey', label: 'Site Survey Report', icon: ClipboardCheck },
  { id: 'proposals', label: 'Proposals & Cost Sheets', icon: FileText },
  { id: 'attrition', label: 'Attrition & Revisions', icon: RefreshCw },
  { id: 'loi', label: 'Letters of Intent (LOI)', icon: FileCheck2 },
  { id: 'agreements', label: 'Agreements / Contracts', icon: FileSignature },
  { id: 'projects', label: 'Projects & Handover', icon: Briefcase },
  { id: 'invoicing', label: 'Invoicing & Billing', icon: Receipt },
  { id: 'payments', label: 'Payments & Collections', icon: CreditCard },
  { id: 'emails', label: 'Project Emails', icon: Mail },
  { id: 'sms', label: 'SMS Verification', icon: MessageSquareText },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'users', label: 'User Management', icon: UserCog },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const authSession = useAuthSession();

  // Capture any incoming site portal QR token (?portal=site&token=...) before login
  const [pendingPortalToken, setPendingPortalToken] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('portal') === 'site') {
        return params.get('token') || null;
      }
    } catch {
      // Ignore query parse issues
    }
    return null;
  });
  const [legacyPortalBlocked] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('portal') === 'site' && Boolean(params.get('project')) && !params.get('token');
    } catch {
      return false;
    }
  });

  const [activeNav, setActiveNav] = useState<NavModuleId>('dashboard');
  const [focusProjectId, setFocusProjectId] = useState<string | undefined>(undefined);
  const [focusClientId, setFocusClientId] = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Core ERP State (hydrated from Supabase when configured, cached in localStorage)
  const [clients, setClients] = useState<ClientRecord[]>(() => loadStoredTable('clients', INITIAL_CLIENTS));
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>(() =>
    loadStoredTable('opportunities', INITIAL_OPPORTUNITIES)
  );
  const [proposals, setProposals] = useState<ProposalRecord[]>(() =>
    loadStoredTable('proposals', INITIAL_PROPOSALS)
  );
  const [attritionRecords, setAttritionRecords] = useState<AttritionRecord[]>(() =>
    loadStoredTable('attrition_records', INITIAL_ATTRITION)
  );
  const [lois, setLois] = useState<LoiRecord[]>(() => loadStoredTable('lois', INITIAL_LOIS));
  const [agreements, setAgreements] = useState<AgreementRecord[]>(() =>
    loadStoredTable('agreements', INITIAL_AGREEMENTS)
  );
  const [projects, setProjects] = useState<ProjectRecord[]>(() =>
    loadStoredTable('projects', INITIAL_PROJECTS)
  );
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(() =>
    loadStoredTable('invoices', INITIAL_INVOICES)
  );
  const [payments, setPayments] = useState<PaymentRecord[]>(() =>
    loadStoredTable('payments', INITIAL_PAYMENTS)
  );
  const [users, setUsers] = useState<UserAccount[]>(INITIAL_USERS);
  const [activeUserId, setActiveUserId] = useState<string>(INITIAL_USERS[0].id);

  // SMS System State
  const [smsStats, setSmsStats] = useState<SmsVerificationStats>({
    totalDispatched: 3,
    totalReceived: 3,
    inboundReplies: 0,
    totalVerified: 2,
    pendingVerification: 1,
    failedOrExpired: 0,
  });
  const [smsVerifyContext, setSmsVerifyContext] = useState<SmsVerifyModalContext | null>(null);
  const [smsDrawerOpen, setSmsDrawerOpen] = useState(false);
  const [smsDrawerPhoneFilter, setSmsDrawerPhoneFilter] = useState<string>('');

  // Project Email & Document Version Snapshot State (persisted for Vercel + AI Studio)
  const [projectEmails, setProjectEmails] = useState<ProjectEmailRecord[]>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(EMAILS_STORAGE_KEY) : null;
      if (saved) return JSON.parse(saved) as ProjectEmailRecord[];
    } catch {
      // Ignore storage parse error
    }
    return INITIAL_PROJECT_EMAILS;
  });
  const [docSnapshots, setDocSnapshots] = useState<DocumentVersionSnapshot[]>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(SNAPSHOTS_STORAGE_KEY) : null;
      if (saved) return JSON.parse(saved) as DocumentVersionSnapshot[];
    } catch {
      // Ignore storage parse error
    }
    return [];
  });
  const [emailComposeContext, setEmailComposeContext] = useState<EmailComposeContext | null>(null);

  // Topbar search & notifications
  const [globalQuery, setGlobalQuery] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [settingsFocus, setSettingsFocus] = useState<SettingsFocusTarget | null>(null);
  const { notifications: smtpNotifications, unreadCount: unreadSmtpAlerts } = useSmtpNotifications();

  useEffect(() => {
    if (!authSession.authenticated) return;
    const stopStream = startSmtpEventStream();
    return () => {
      stopStream();
    };
  }, [authSession.authenticated]);

  const handleOpenDiagnosticFromAlert = useCallback((item: SmtpFailureNotification) => {
    markSmtpNotificationRead(item.id);
    setNotificationsOpen(false);
    setEmailComposeContext(null);
    setSettingsFocus({
      tab: 'config',
      runDiagnostic: true,
      nonce: Date.now(),
    });
    setActiveNav('settings');
  }, []);

  const handleInspectSmtpLogFromAlert = useCallback((item: SmtpFailureNotification) => {
    markSmtpNotificationRead(item.id);
    setNotificationsOpen(false);
    setEmailComposeContext(null);
    setSettingsFocus({
      tab: 'smtp_logs',
      logId: item.logEntryId,
      nonce: Date.now(),
    });
    setActiveNav('settings');
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(EMAILS_STORAGE_KEY, JSON.stringify(projectEmails));
    } catch {
      // Ignore quota errors
    }
  }, [projectEmails]);

  useEffect(() => {
    try {
      localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(docSnapshots));
    } catch {
      // Ignore quota errors
    }
  }, [docSnapshots]);

  // Persist local table mirrors for instant reload resilience
  useEffect(() => { saveStoredTable('clients', clients); }, [clients]);
  useEffect(() => { saveStoredTable('opportunities', opportunities); }, [opportunities]);
  useEffect(() => { saveStoredTable('proposals', proposals); }, [proposals]);
  useEffect(() => { saveStoredTable('attrition_records', attritionRecords); }, [attritionRecords]);
  useEffect(() => { saveStoredTable('lois', lois); }, [lois]);
  useEffect(() => { saveStoredTable('agreements', agreements); }, [agreements]);
  useEffect(() => { saveStoredTable('projects', projects); }, [projects]);
  useEffect(() => { saveStoredTable('invoices', invoices); }, [invoices]);
  useEffect(() => { saveStoredTable('payments', payments); }, [payments]);

  // Hydrate or seed all ERP tables from Supabase ONLY after sign-in
  useEffect(() => {
    if (!authSession.authenticated) return;
    let active = true;
    (async () => {
      const remote = await syncOrSeedSupabaseDataset({
        clients: INITIAL_CLIENTS,
        opportunities: INITIAL_OPPORTUNITIES,
        proposals: INITIAL_PROPOSALS,
        attritionRecords: INITIAL_ATTRITION,
        lois: INITIAL_LOIS,
        agreements: INITIAL_AGREEMENTS,
        projects: INITIAL_PROJECTS,
        invoices: INITIAL_INVOICES,
        payments: INITIAL_PAYMENTS,
        projectEmails: INITIAL_PROJECT_EMAILS,
        docSnapshots: [],
      });
      if (!active || !remote) return;
      if (remote.clients) setClients(remote.clients);
      if (remote.opportunities) setOpportunities(remote.opportunities);
      if (remote.proposals) setProposals(remote.proposals);
      if (remote.attritionRecords) setAttritionRecords(remote.attritionRecords);
      if (remote.lois) {
        setLois(
          remote.lois.map((l) => ({
            ...l,
            clientName: normalizeClientName(l.clientName),
          }))
        );
      }
      if (remote.agreements) setAgreements(remote.agreements);
      if (remote.projects) setProjects(remote.projects);
      if (remote.invoices) setInvoices(remote.invoices);
      if (remote.payments) setPayments(remote.payments);
      if (remote.projectEmails) setProjectEmails(remote.projectEmails);
      if (remote.docSnapshots) setDocSnapshots(remote.docSnapshots);
    })();
    return () => {
      active = false;
    };
  }, [authSession.authenticated]);

  // Verify signed QR site portal token (?portal=site&token=...) strictly AFTER login
  useEffect(() => {
    if (!authSession.authenticated || !pendingPortalToken) return;
    let active = true;
    (async () => {
      const result = await verifySignedSitePortalToken(pendingPortalToken);
      if (!active) return;
      setPendingPortalToken(null);
      try {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
      } catch {
        // Ignore history API restrictions in sandboxed iframes
      }
      if (result.valid && (result.projectId || result.projectCode)) {
        const matched = projects.find(
          (p) =>
            p.id === result.projectId ||
            (result.projectCode && p.code.toLowerCase() === result.projectCode.toLowerCase())
        );
        if (matched) {
          setFocusProjectId(matched.id);
          setActiveNav('projects');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [authSession.authenticated, pendingPortalToken, projects]);

  const activeUser = useMemo(() => {
    const base = users.find((u) => u.id === activeUserId) || users[0];
    if (authSession.user) {
      return {
        ...base,
        name: authSession.user.name || base.name,
        email: authSession.user.email || base.email,
        role: (authSession.user.role as UserAccount['role']) || base.role,
      };
    }
    return base;
  }, [users, activeUserId, authSession.user]);

  const vaultFiles = useMemo(
    () =>
      buildVirtualDocumentVault({
        clients,
        proposals,
        invoices,
        projects,
        docSnapshots,
      }),
    [clients, proposals, invoices, projects, docSnapshots]
  );

  const refreshSmsLedger = useCallback(async () => {
    try {
      const ledger = await fetchSmsVerifications();
      setSmsStats(ledger.stats);
      // Sync verified entities on initial load or refresh
      for (const entry of ledger.verifiedEntities) {
        if (entry.entityId.startsWith('CLI-')) {
          setClients((prev) =>
            prev.map((c) =>
              c.id === entry.entityId ? { ...c, mobileVerified: true, mobileVerifiedAt: entry.verifiedAt } : c
            )
          );
        }
      }
    } catch {
      // Ignore transient network failures during boot
    }
  }, []);

  useEffect(() => {
    if (!authSession.authenticated) return;
    refreshSmsLedger();
  }, [authSession.authenticated, refreshSmsLedger]);

  // Propagate SMS verification success to the corresponding ERP entity + Supabase
  const handleEntityVerified = useCallback((entityId: string, _phone: string) => {
    const nowIso = new Date().toISOString();

    if (entityId.startsWith('CLI-')) {
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== entityId) return c;
          const updated = { ...c, mobileVerified: true, mobileVerifiedAt: nowIso };
          void upsertErpRecord('clients', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('PROP-')) {
      const [propId, version] = entityId.split(':');
      setProposals((prev) =>
        prev.map((p) => {
          if (p.id !== propId) return p;
          const updated: ProposalRecord = {
            ...p,
            versions: p.versions.map((v) =>
              v.version === (version || p.currentVersion)
                ? {
                    ...v,
                    status: 'Approved',
                    smsVerifiedApproval: true,
                    approvedBy: activeUser.name,
                    approvedAt: nowIso,
                  }
                : v
            ),
          };
          void upsertErpRecord('proposals', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('LOI-')) {
      setLois((prev) =>
        prev.map((l) => {
          if (l.id !== entityId) return l;
          const updated: LoiRecord = {
            ...l,
            status: 'Accepted',
            clientSmsAccepted: true,
            clientSmsAcceptedAt: nowIso,
          };
          void upsertErpRecord('lois', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('AGR-')) {
      setAgreements((prev) =>
        prev.map((a) => {
          if (a.id !== entityId) return a;
          const updated: AgreementRecord = {
            ...a,
            status: 'Executed',
            companySigned: true,
            clientSigned: true,
            smsExecutionVerified: true,
            smsExecutionVerifiedAt: nowIso,
          };
          void upsertErpRecord('agreements', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('PRJ-')) {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== entityId) return p;
          const updated: ProjectRecord = {
            ...p,
            closingStatus: 'Project Activated',
            activationSmsSent: true,
          };
          void upsertErpRecord('projects', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('INV-')) {
      setInvoices((prev) =>
        prev.map((inv) => {
          if (inv.id !== entityId) return inv;
          const updated: InvoiceRecord = {
            ...inv,
            status: inv.paidAmount >= inv.totalAmount ? 'Paid' : 'Issued',
            financeSmsVerified: true,
          };
          void upsertErpRecord('invoices', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('PAY-')) {
      setPayments((prev) =>
        prev.map((pay) => {
          if (pay.id !== entityId) return pay;
          const updated: PaymentRecord = {
            ...pay,
            smsConfirmationSent: true,
            smsConfirmedVerified: true,
          };
          void upsertErpRecord('payments', updated);
          return updated;
        })
      );
    } else if (entityId.startsWith('USR-')) {
      setUsers((prev) =>
        prev.map((u) => (u.id === entityId ? { ...u, mfaSmsVerified: true } : u))
      );
    }

    refreshSmsLedger();
  }, [activeUser.name, refreshSmsLedger]);

  // Global search matches
  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ label: string; meta: string; nav: NavModuleId }> = [];
    clients.forEach((c) => {
      if (c.companyName.toLowerCase().includes(q) || c.mobile.includes(q)) {
        results.push({ label: c.companyName, meta: `Client · ${c.industry}`, nav: 'clients' });
      }
    });
    proposals.forEach((p) => {
      if (p.reference.toLowerCase().includes(q) || p.siteName.toLowerCase().includes(q)) {
        results.push({ label: p.reference, meta: `Proposal · ${p.siteName}`, nav: 'proposals' });
      }
    });
    invoices.forEach((i) => {
      if (i.invoiceNumber.toLowerCase().includes(q) || i.clientName.toLowerCase().includes(q)) {
        results.push({ label: i.invoiceNumber, meta: `Invoice · ${i.clientName}`, nav: 'invoicing' });
      }
    });
    return results.slice(0, 6);
  }, [globalQuery, clients, proposals, invoices]);

  // ERP workflow handlers (optimistic UI + Supabase CRUD persistence)
  const handleAddClient = (client: ClientRecord, opportunity?: OpportunityRecord) => {
    setClients((prev) => [client, ...prev]);
    void upsertErpRecord('clients', client);
    if (opportunity) {
      setOpportunities((prev) => [opportunity, ...prev]);
      void upsertErpRecord('opportunities', opportunity);
    }
  };

  const handleSaveProposalVersion = (proposalId: string, updated: ProposalVersion) => {
    setProposals((prev) =>
      prev.map((p) => {
        if (p.id !== proposalId) return p;
        const nextProposal: ProposalRecord = {
          ...p,
          versions: p.versions.map((v) => (v.version === updated.version ? updated : v)),
        };
        void upsertErpRecord('proposals', nextProposal);
        return nextProposal;
      })
    );
  };

  const handleSelectProposalVersion = (proposalId: string, version: string) => {
    setProposals((prev) =>
      prev.map((p) => {
        if (p.id !== proposalId) return p;
        const nextProposal: ProposalRecord = { ...p, currentVersion: version };
        void upsertErpRecord('proposals', nextProposal);
        return nextProposal;
      })
    );
  };

  const handleCreateProposalSnapshot = (proposalId: string, note: string) => {
    setProposals((prev) =>
      prev.map((p) => {
        if (p.id !== proposalId) return p;
        const current =
          p.versions.find((v) => v.version === p.currentVersion) ||
          p.versions[p.versions.length - 1];
        const nextVersionLabel = `V${p.versions.length + 1}`;
        const cloned: ProposalVersion = {
          ...current,
          version: nextVersionLabel,
          createdAt: new Date().toISOString(),
          createdBy: activeUser.name,
          reason: note,
          status: 'Draft',
          smsVerifiedApproval: false,
        };
        const nextProposal: ProposalRecord = {
          ...p,
          currentVersion: nextVersionLabel,
          versions: [...p.versions, cloned],
        };
        void upsertErpRecord('proposals', nextProposal);
        return nextProposal;
      })
    );
  };

  const handleCreateProposal = (proposal: ProposalRecord) => {
    setProposals((prev) => [proposal, ...prev]);
    void upsertErpRecord('proposals', proposal);
  };

  const handleUpdateInvoice = (updatedInvoice: InvoiceRecord) => {
    setInvoices((prev) => prev.map((inv) => (inv.id === updatedInvoice.id ? updatedInvoice : inv)));
    void upsertErpRecord('invoices', updatedInvoice);
  };

  const handleSaveProposalSnapshot = (
    proposal: ProposalRecord,
    version: ProposalVersion,
    note?: string
  ) => {
    const existingCount = docSnapshots.filter(
      (s) => s.entityType === 'proposal' && s.entityId === proposal.id
    ).length;
    const snap: DocumentVersionSnapshot = {
      id: `SNAP-PROP-${Date.now().toString(36).toUpperCase()}`,
      entityType: 'proposal',
      entityId: proposal.id,
      version: `${version.version} (Save #${existingCount + 1})`,
      savedAt: new Date().toISOString(),
      savedBy: activeUser.name,
      note:
        note ||
        `${proposal.reference} · ${version.lineItems.length} line items · Margin ${version.grossMarginPct}%`,
      summaryValue: formatInrFull(version.annualContractValue),
      statusLabel: version.status,
    };
    setDocSnapshots((prev) => [snap, ...prev]);
    void upsertErpRecord('doc_snapshots', snap);
  };

  const handleSaveInvoiceSnapshot = (invoice: InvoiceRecord, note?: string) => {
    const existingCount = docSnapshots.filter(
      (s) => s.entityType === 'invoice' && s.entityId === invoice.id
    ).length;
    const snap: DocumentVersionSnapshot = {
      id: `SNAP-INV-${Date.now().toString(36).toUpperCase()}`,
      entityType: 'invoice',
      entityId: invoice.id,
      version: `Rev ${existingCount + 1}.0`,
      savedAt: new Date().toISOString(),
      savedBy: activeUser.name,
      note: note || `PO ${invoice.poNumber} · Due ${invoice.dueDate}`,
      summaryValue: formatInrFull(invoice.totalAmount),
      statusLabel: invoice.status,
    };
    setDocSnapshots((prev) => [snap, ...prev]);
    void upsertErpRecord('doc_snapshots', snap);
  };

  const handleSaveProjectSnapshot = (project: ProjectRecord, note?: string) => {
    const existingCount = docSnapshots.filter(
      (s) => s.entityType === 'project' && s.entityId === project.id
    ).length;
    const done = project.checklist.filter((c) => c.completed).length;
    const snap: DocumentVersionSnapshot = {
      id: `SNAP-PRJ-${Date.now().toString(36).toUpperCase()}`,
      entityType: 'project',
      entityId: project.id,
      version: `Checkpoint v${existingCount + 1}.0`,
      savedAt: new Date().toISOString(),
      savedBy: activeUser.name,
      note: note || `${done}/${project.checklist.length} handover checks completed`,
      summaryValue: formatInrFull(project.annualValue),
      statusLabel: project.closingStatus,
    };
    setDocSnapshots((prev) => [snap, ...prev]);
    void upsertErpRecord('doc_snapshots', snap);
  };

  const handleSendProjectEmail = (ctx: DispatchedEmailPayload) => {
    const newRecord: ProjectEmailRecord = {
      id: `EM-${Date.now().toString(36).toUpperCase()}`,
      projectId: ctx.projectId,
      projectCode: ctx.projectCode,
      entityType: ctx.entityType,
      entityId: ctx.entityId,
      entityReference: ctx.entityReference,
      clientId: ctx.clientId,
      clientName: ctx.clientName,
      direction: 'outbound',
      fromEmail: ctx.fromEmailUsed || activeUser.email,
      toEmail: ctx.toEmail,
      ccEmails: ctx.ccEmails || '',
      subject: ctx.subject,
      body: ctx.body,
      attachmentName: ctx.attachPdf ? ctx.attachmentNames[0] || ctx.attachmentName : undefined,
      attachmentNames: ctx.attachPdf ? ctx.attachmentNames : [],
      status: ctx.deliveryChannel === 'smtp' || ctx.deliveryChannel === 'gmail_api' ? 'Sent' : 'Delivered',
      deliveryChannel: ctx.deliveryChannel,
      smtpMessageId: ctx.smtpMessageId,
      smtpHost: ctx.smtpHost,
      sentAt: new Date().toISOString(),
      sentBy: activeUser.name,
    };
    setProjectEmails((prev) => [newRecord, ...prev]);
    void upsertErpRecord('project_emails', newRecord);

    if (ctx.entityType === 'proposal') {
      setProposals((prev) =>
        prev.map((p) => {
          if (p.id !== ctx.entityId) return p;
          const nextProposal: ProposalRecord = {
            ...p,
            versions: p.versions.map((v) =>
              v.version === p.currentVersion && v.status === 'Draft'
                ? { ...v, status: 'Shared with Client' }
                : v
            ),
          };
          void upsertErpRecord('proposals', nextProposal);
          return nextProposal;
        })
      );
    }
  };

  const handleSimulateInboundEmail = (email: ProjectEmailRecord, replyBody: string) => {
    const replyRecord: ProjectEmailRecord = {
      id: `EM-IN-${Date.now().toString(36).toUpperCase()}`,
      projectId: email.projectId,
      projectCode: email.projectCode,
      entityType: email.entityType,
      entityId: email.entityId,
      entityReference: email.entityReference,
      clientId: email.clientId,
      clientName: email.clientName,
      direction: 'inbound',
      fromEmail: email.direction === 'outbound' ? email.toEmail : email.fromEmail,
      toEmail: activeUser.email,
      ccEmails: '',
      subject: email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`,
      body: replyBody,
      status: 'Replied',
      sentAt: new Date().toISOString(),
      sentBy: email.clientName,
    };
    void upsertErpRecord('project_emails', replyRecord);
    setProjectEmails((prev) => [
      replyRecord,
      ...prev.map((item) => {
        if (item.id !== email.id) return item;
        const updated = { ...item, status: 'Replied' as const };
        void upsertErpRecord('project_emails', updated);
        return updated;
      }),
    ]);
  };

  const handleCreateRevision = (
    proposalId: string,
    reason: string,
    feedback: string,
    serviceChargePct: number
  ) => {
    setProposals((prev) =>
      prev.map((p) => {
        if (p.id !== proposalId) return p;
        const latest = p.versions[p.versions.length - 1];
        const nextVersionLabel = `V${p.versions.length + 1}`;
        const fin = calculateCostSheetFinancials(
          latest.lineItems,
          latest.pricingMode,
          serviceChargePct,
          latest.discountPct,
          p.contractDurationMonths
        );
        const nextVersion: ProposalVersion = {
          ...latest,
          version: nextVersionLabel,
          createdAt: new Date().toISOString(),
          createdBy: activeUser.name,
          reason,
          clientFeedback: feedback,
          serviceChargePct,
          ...fin,
          status: 'Pending Approval',
          smsVerifiedApproval: false,
        };
        const updatedVersions = p.versions.map((v) =>
          v.version === p.currentVersion && v.status !== 'Approved'
            ? { ...v, status: 'Superseded' as const }
            : v
        );
        const nextProposal: ProposalRecord = {
          ...p,
          currentVersion: nextVersionLabel,
          versions: [...updatedVersions, nextVersion],
        };
        void upsertErpRecord('proposals', nextProposal);
        return nextProposal;
      })
    );
  };

  const handleGenerateLoiFromProposal = (proposalId: string) => {
    const proposal = proposals.find((p) => p.id === proposalId);
    if (!proposal) return;
    const existing = lois.find((l) => l.proposalId === proposalId);
    if (existing) {
      setActiveNav('loi');
      return;
    }
    const client = clients.find((c) => c.id === proposal.clientId);
    const ver =
      proposal.versions.find((v) => v.version === proposal.currentVersion) ||
      proposal.versions[proposal.versions.length - 1];
    const nextLoi: LoiRecord = {
      id: `LOI-2025-${String(lois.length + 5).padStart(3, '0')}`,
      reference: `FM/LOI/2025/${String(lois.length + 5).padStart(3, '0')}`,
      proposalId: proposal.id,
      approvedProposalVersion: ver.version,
      clientId: proposal.clientId,
      clientName: client?.companyName || 'Client',
      siteName: proposal.siteName,
      issueDate: new Date().toISOString().slice(0, 10),
      loiValueAnnual: ver.annualContractValue,
      durationMonths: proposal.contractDurationMonths,
      startDate: '2025-02-15',
      paymentTerms: '30 Days Net',
      securityDeposit: Math.round(ver.monthlySellingPrice),
      mobilizationDays: 14,
      authorizedSignatory: activeUser.name,
      status: 'Awaiting Client Acceptance',
      clientContactMobile: client?.mobile || '+919845077120',
      clientSmsAccepted: false,
    };
    setLois((prev) => [nextLoi, ...prev]);
    void upsertErpRecord('lois', nextLoi);
    setActiveNav('loi');
  };

  const handleDraftAgreementFromLoi = (loiId: string) => {
    const loi = lois.find((l) => l.id === loiId);
    if (!loi) return;
    const existing = agreements.find((a) => a.loiId === loiId);
    if (existing) {
      setActiveNav('agreements');
      return;
    }
    const newAgr: AgreementRecord = {
      id: `AGR-2025-${String(agreements.length + 3).padStart(3, '0')}`,
      reference: `FM/AGR/2025/${String(agreements.length + 3).padStart(3, '0')}`,
      loiId: loi.id,
      clientId: loi.clientId,
      clientName: loi.clientName,
      templateName: 'Commercial Facility Management Agreement',
      version: 'V1.0 (Draft)',
      annualValue: loi.loiValueAnnual,
      startDate: loi.startDate,
      endDate: '2026-02-14',
      status: 'Sent for Signature',
      companySigned: true,
      clientSigned: false,
      smsExecutionVerified: false,
      clauses: [
        { id: 'C1', section: 'Parties / Definitions', content: `Master Facility Management Agreement with ${loi.clientName} for ${loi.siteName}.` },
        { id: 'C2', section: 'Commercials & Payment Terms', content: `Annual Value ₹ ${loi.loiValueAnnual.toLocaleString('en-IN')}; ${loi.paymentTerms}.` },
        { id: 'C3', section: 'Compliance & SLA', content: 'Minimum wages, EPF, ESIC, and 98.5% shift uptime SLA enforced.' },
      ],
    };
    setAgreements((prev) => [newAgr, ...prev]);
    void upsertErpRecord('agreements', newAgr);
    setActiveNav('agreements');
  };

  const handleToggleChecklist = (projectId: string, itemId: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const nextProject: ProjectRecord = {
          ...p,
          checklist: p.checklist.map((item) =>
            item.id === itemId
              ? { ...item, completed: !item.completed, verifiedBy: activeUser.name }
              : item
          ),
        };
        void upsertErpRecord('projects', nextProject);
        return nextProject;
      })
    );
  };

  const handleRecordPayment = (payment: PaymentRecord) => {
    setPayments((prev) => [payment, ...prev]);
    void upsertErpRecord('payments', payment);
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== payment.invoiceId) return inv;
        const paid = inv.paidAmount + payment.amountReceived;
        const tds = inv.tdsAmount + payment.tdsDeducted;
        const cred = inv.creditNoteAmount + payment.creditAdjustment;
        const settled = paid + tds + cred;
        const nextInvoice: InvoiceRecord = {
          ...inv,
          paidAmount: paid,
          tdsAmount: tds,
          creditNoteAmount: cred,
          status: settled >= inv.totalAmount ? 'Paid' : 'Partially Paid',
        };
        void upsertErpRecord('invoices', nextInvoice);
        return nextInvoice;
      })
    );
  };

  const openSmsInbox = (phone?: string) => {
    setSmsDrawerPhoneFilter(phone || '');
    setSmsDrawerOpen(true);
  };

  if (!authSession.authenticated) {
    return (
      <LoginScreen
        pendingSitePortalAccess={Boolean(pendingPortalToken)}
        legacyPortalBlocked={legacyPortalBlocked}
      />
    );
  }

  const activeNavMeta = NAV_ITEMS.find((item) => item.id === activeNav);
  const activeFirstName = (activeUser.name || 'Admin').split(' ')[0];

  return (
    <div className="min-h-screen flex bg-[#F5F6FA] text-[#111827]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Light Minimalist Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex flex-col bg-[#F8F9FC] border-r border-[#EAECEF] text-[#374151] transition-all duration-200 lg:static ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${sidebarOpen ? 'w-[248px]' : 'w-[76px]'}`}
      >
        {/* Brand Header + Collapse Toggle */}
        <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {sidebarOpen ? (
              <div className="min-w-0 flex-1">
                <img
                  src="/assets/aistudio/vinsharelogo_e0a967bd.png"
                  alt="Vinshar Integrated Services Pvt. Ltd."
                  width={156}
                  height={34}
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className="h-8 w-auto max-w-[162px] object-contain block"
                />
              </div>
            ) : (
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border border-[#E6E8EE] p-1 overflow-hidden shrink-0"
                title="Vinshar Integrated Services Pvt. Ltd."
              >
                <img
                  src="/assets/aistudio/vinsharelogo_e0a967bd.png"
                  alt="Vinshar Logo"
                  width={28}
                  height={28}
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className="h-7 w-7 object-cover object-left block"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileMenuOpen(false);
              } else {
                setSidebarOpen(!sidebarOpen);
              }
            }}
            aria-label="Toggle sidebar"
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-white hover:text-[#111827] transition-colors shrink-0"
          >
            {mobileMenuOpen ? <X className="h-4 w-4 lg:hidden" /> : null}
            <Menu className={`h-4 w-4 ${mobileMenuOpen ? 'hidden lg:block' : 'block'}`} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                title={item.label}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-[#111827] font-semibold border border-[#E6E8EE] shadow-[0_1px_3px_rgba(15,23,42,0.05)]'
                    : 'text-[#4B5563] font-medium border border-transparent hover:bg-white/70 hover:text-[#111827]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-[17px] w-[17px] shrink-0 ${
                      isActive ? 'text-[#111827]' : 'text-[#6B7280]'
                    }`}
                  />
                  {sidebarOpen && <span className="truncate">{item.label}</span>}
                </span>
                {sidebarOpen && item.id === 'sms' && smsStats.pendingVerification > 0 && (
                  <span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 tabular-nums">
                    {smsStats.pendingVerification}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Pinned Bottom User Profile Card */}
        <div className="p-3 mt-auto">
          <div
            className={`flex items-center justify-between gap-2 rounded-2xl bg-white border border-[#E8EAEE] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
              sidebarOpen ? 'p-2.5' : 'p-1.5 flex-col'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveNav('users');
                setMobileMenuOpen(false);
              }}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl hover:opacity-90 transition-opacity"
              title={`${activeUser.name} · ${activeUser.role}`}
            >
              {authSession.user?.photoURL ? (
                <img
                  src={authSession.user.photoURL}
                  alt={activeUser.name}
                  width={36}
                  height={36}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover border border-[#E8EAEE] shrink-0"
                />
              ) : !avatarFailed ? (
                <img
                  src={avatarImg}
                  alt={activeUser.name}
                  width={36}
                  height={36}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-9 w-9 rounded-full object-cover border border-[#E8EAEE] shrink-0"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#111827] text-xs font-bold text-white shrink-0">
                  {activeUser.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)}
                </div>
              )}
              {sidebarOpen && (
                <div className="min-w-0 leading-tight">
                  <div className="text-[13px] font-semibold text-[#111827] truncate">
                    {activeUser.name}
                  </div>
                  <div className="text-[11px] text-[#6B7280] truncate">{activeUser.role}</div>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                void logoutErpSession();
              }}
              title="Sign out of Vinshar ERP"
              aria-label="Sign out"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-rose-50 hover:text-rose-600 transition-colors shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Airy Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 bg-[#F5F6FA]/92 backdrop-blur-sm px-5 sm:px-7 py-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-xl border border-[#E6E8EE] bg-white p-2 text-[#4B5563] hover:text-[#111827] shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>

            <h1 className="font-display text-lg sm:text-[22px] font-semibold tracking-tight text-[#111827] truncate">
              {activeNav === 'dashboard'
                ? `Hey ${activeFirstName}, welcome back!`
                : activeNavMeta?.label || 'Vinshar ERP'}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Rounded Pill Global Search */}
            <div className="relative hidden md:block w-64 lg:w-80">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search clients, proposals, invoices..."
                className="w-full rounded-full border border-[#E6E8EE] bg-white pl-10 pr-4 py-2 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:border-[#6366F1] focus:outline-none transition-colors"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-2 rounded-2xl border border-[#E6E8EE] bg-white shadow-lg z-40 divide-y divide-[#F3F4F6] overflow-hidden">
                  {searchResults.map((res, idx) => (
                    <button
                      key={`${res.label}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveNav(res.nav);
                        setGlobalQuery('');
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs hover:bg-[#F8F9FC] flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-[#111827] truncate">{res.label}</span>
                      <span className="text-[11px] text-[#6B7280] shrink-0">{res.meta}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* SMS Inbox Quick Action */}
            <button
              type="button"
              onClick={() => openSmsInbox()}
              aria-label="Open SMS Inbox"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E8EE] bg-white px-3.5 py-2 text-xs font-medium text-[#374151] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#D1D5DB] hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
            >
              <Smartphone className="h-3.5 w-3.5 text-[#6366F1]" />
              <span className="hidden sm:inline">SMS Inbox</span>
            </button>

            {/* Circular Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                aria-label="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#E6E8EE] bg-white text-[#374151] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#D1D5DB] hover:text-[#111827] transition-colors"
              >
                <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
                {unreadSmtpAlerts > 0 ? (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-[#F5F6FA]">
                    {unreadSmtpAlerts}
                  </span>
                ) : (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-[#F5F6FA]">
                    2
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E6E8EE] bg-white shadow-xl z-40 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#F3F4F6] px-4 py-3 text-xs font-semibold text-[#111827]">
                    <span>ERP, SMTP &amp; SMS Alerts</span>
                    {unreadSmtpAlerts > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllSmtpNotificationsRead()}
                        className="text-[11px] font-medium text-[#6366F1] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-[#F3F4F6] text-xs">
                    {smtpNotifications.map((alert) => (
                      <div key={alert.id} className="px-4 py-3 bg-rose-50/40 hover:bg-rose-50/70">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#DC2626]">
                            {alert.failureCategory}
                          </span>
                          <span className="text-[10px] text-[#9CA3AF] tabular-nums">
                            {new Date(alert.timestamp).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="font-semibold text-[#111827] mt-0.5">
                          {alert.plainEnglishTitle}
                        </div>
                        {alert.to && (
                          <div className="font-mono text-[10px] text-[#6B7280] truncate mt-0.5">
                            To: {alert.to}
                          </div>
                        )}
                        <div className="text-[11px] text-[#4B5563] mt-1 line-clamp-2">
                          {alert.plainEnglishExplanation}
                        </div>
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleOpenDiagnosticFromAlert(alert)}
                            className="text-[11px] font-semibold text-[#6366F1] hover:underline"
                          >
                            Run Diagnostic
                          </button>
                          {alert.logEntryId && (
                            <button
                              type="button"
                              onClick={() => handleInspectSmtpLogFromAlert(alert)}
                              className="text-[11px] font-semibold text-[#111827] hover:underline"
                            >
                              Inspect Trace
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        setActiveNav('sms');
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8F9FC]"
                    >
                      <div className="font-semibold text-[#111827]">LOI-2025-004 SMS Pending Verification</div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">
                        Apex Business Park received acceptance code via SMS.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        setActiveNav('invoicing');
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8F9FC]"
                    >
                      <div className="font-semibold text-[#111827]">Invoice INV-01460 Awaiting Finance OTP</div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">
                        Sunrise Hospitals Group · ₹ 13.75 L pending issue.
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Circular User Avatar */}
            <button
              type="button"
              onClick={() => setActiveNav('users')}
              title={`${activeUser.name} (${activeUser.role})`}
              aria-label="Open user management"
              className="rounded-full ring-2 ring-white shadow-xs hover:ring-[#E0E7FF] transition-all shrink-0"
            >
              {authSession.user?.photoURL ? (
                <img
                  src={authSession.user.photoURL}
                  alt={activeUser.name}
                  width={38}
                  height={38}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 sm:h-10 sm:w-10 rounded-full object-cover"
                />
              ) : !avatarFailed ? (
                <img
                  src={avatarImg}
                  alt={activeUser.name}
                  width={38}
                  height={38}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-9 w-9 sm:h-10 sm:w-10 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-[#111827] text-xs font-bold text-white">
                  {activeUser.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)}
                </div>
              )}
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 px-5 sm:px-7 pb-8 pt-1 max-w-[1440px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              userName={activeUser.name}
              clients={clients}
              proposals={proposals}
              lois={lois}
              agreements={agreements}
              projects={projects}
              invoices={invoices}
              smsStats={smsStats}
              onNavigate={setActiveNav}
              onOpenProjectSite={(projectId) => {
                setFocusProjectId(projectId);
                setActiveNav('projects');
              }}
              onOpenSmsInbox={() => openSmsInbox()}
            />
          )}

          {activeNav === 'clients' && (
            <ClientsLeadsView
              clients={clients}
              opportunities={opportunities}
              onAddClient={handleAddClient}
              onTriggerSmsVerify={setSmsVerifyContext}
              onCreateProposalForClient={(clientId) => {
                setFocusClientId(clientId);
                setActiveNav('proposals');
              }}
            />
          )}

          {activeNav === 'site_survey' && (
            <SiteSurveyReportView
              clients={clients}
              onOpenEmailCompose={setEmailComposeContext}
            />
          )}

          {activeNav === 'proposals' && (
            <ProposalsCostSheetView
              clients={clients}
              opportunities={opportunities}
              proposals={proposals}
              proposalSnapshots={docSnapshots.filter((s) => s.entityType === 'proposal')}
              emails={projectEmails}
              focusClientId={focusClientId}
              onClearFocusClient={() => setFocusClientId(undefined)}
              onSaveProposalVersion={handleSaveProposalVersion}
              onSelectProposalVersion={handleSelectProposalVersion}
              onCreateProposalSnapshot={handleCreateProposalSnapshot}
              onSaveProposalDocSnapshot={handleSaveProposalSnapshot}
              onCreateProposal={handleCreateProposal}
              onTriggerSmsVerify={setSmsVerifyContext}
              onOpenEmailCompose={setEmailComposeContext}
              onOpenEmailHub={() => setActiveNav('emails')}
              onGenerateLoiFromProposal={handleGenerateLoiFromProposal}
            />
          )}

          {activeNav === 'attrition' && (
            <AttritionRevisionsView
              clients={clients}
              proposals={proposals}
              attritionRecords={attritionRecords}
              onAddAttrition={(r) => {
                setAttritionRecords((prev) => [r, ...prev]);
                void upsertErpRecord('attrition_records', r);
              }}
              onCreateRevision={handleCreateRevision}
            />
          )}

          {activeNav === 'loi' && (
            <LoiView
              lois={lois}
              onUpdateLoiStatus={(id, status: LoiStatus) =>
                setLois((prev) =>
                  prev.map((l) => {
                    if (l.id !== id) return l;
                    const updated = { ...l, status };
                    void upsertErpRecord('lois', updated);
                    return updated;
                  })
                )
              }
              onTriggerSmsVerify={setSmsVerifyContext}
              onDraftAgreementFromLoi={handleDraftAgreementFromLoi}
            />
          )}

          {activeNav === 'agreements' && (
            <AgreementsView
              agreements={agreements}
              onUpdateClause={(agrId, clauseId, content) =>
                setAgreements((prev) =>
                  prev.map((a) => {
                    if (a.id !== agrId) return a;
                    const updated = {
                      ...a,
                      clauses: a.clauses.map((c) => (c.id === clauseId ? { ...c, content } : c)),
                    };
                    void upsertErpRecord('agreements', updated);
                    return updated;
                  })
                )
              }
              onTriggerSmsVerify={setSmsVerifyContext}
              onProceedToClosing={() => setActiveNav('projects')}
            />
          )}

          {activeNav === 'projects' && (
            <ProjectsHandoverView
              clients={clients}
              projects={projects}
              initialProjectId={focusProjectId}
              projectSnapshots={docSnapshots.filter((s) => s.entityType === 'project')}
              emails={projectEmails}
              onToggleChecklist={handleToggleChecklist}
              onSaveProjectSnapshot={handleSaveProjectSnapshot}
              onTriggerSmsVerify={setSmsVerifyContext}
              onOpenEmailCompose={setEmailComposeContext}
              onSimulateInboundReply={handleSimulateInboundEmail}
              onOpenFullEmailHub={() => setActiveNav('emails')}
              onGenerateInvoiceForProject={() => setActiveNav('invoicing')}
            />
          )}

          {activeNav === 'invoicing' && (
            <InvoicingBillingView
              clients={clients}
              projects={projects}
              invoices={invoices}
              invoiceSnapshots={docSnapshots.filter((s) => s.entityType === 'invoice')}
              emails={projectEmails}
              onCreateInvoice={(inv) => {
                setInvoices((prev) => [inv, ...prev]);
                void upsertErpRecord('invoices', inv);
              }}
              onUpdateInvoice={handleUpdateInvoice}
              onSaveInvoiceSnapshot={handleSaveInvoiceSnapshot}
              onTriggerSmsVerify={setSmsVerifyContext}
              onOpenEmailCompose={setEmailComposeContext}
              onOpenEmailHub={() => setActiveNav('emails')}
            />
          )}

          {activeNav === 'payments' && (
            <PaymentsCollectionsView
              clients={clients}
              invoices={invoices}
              payments={payments}
              onRecordPayment={handleRecordPayment}
              onTriggerSmsVerify={setSmsVerifyContext}
            />
          )}

          {activeNav === 'emails' && (
            <ProjectEmailSectionView
              projects={projects}
              clients={clients}
              emails={projectEmails}
              onOpenCompose={setEmailComposeContext}
              onSimulateInboundReply={handleSimulateInboundEmail}
            />
          )}

          {activeNav === 'sms' && (
            <SmsVerificationCenterView
              clients={clients}
              lois={lois}
              stats={smsStats}
              onRefreshLedger={refreshSmsLedger}
              onEntityVerified={handleEntityVerified}
              onOpenDrawer={(phone) => openSmsInbox(phone)}
            />
          )}

          {activeNav === 'reports' && (
            <ReportsAnalyticsView
              clients={clients}
              proposals={proposals}
              lois={lois}
              agreements={agreements}
              projects={projects}
              invoices={invoices}
            />
          )}

          {activeNav === 'users' && (
            <UserManagementView
              users={users}
              activeUser={activeUser}
              onSwitchActiveUser={setActiveUserId}
              onTriggerSmsVerify={setSmsVerifyContext}
            />
          )}

          {activeNav === 'settings' && <SettingsView focusTarget={settingsFocus} />}
        </main>
      </div>

      {/* Reusable SMS Verification Modal */}
      <SmsVerifyModal
        context={smsVerifyContext}
        onClose={() => setSmsVerifyContext(null)}
        onOpenInbox={(phone) => openSmsInbox(phone)}
        onVerified={(res) => {
          handleEntityVerified(res.entityId, res.phone);
        }}
      />

      {/* Global Live SMS Handset & Receiver Drawer */}
      <SmsGatewayDrawer
        isOpen={smsDrawerOpen}
        onClose={() => setSmsDrawerOpen(false)}
        filterPhone={smsDrawerPhoneFilter}
        onVerificationComplete={({ entityId, phone }) => {
          if (entityId) {
            handleEntityVerified(entityId, phone);
          } else {
            refreshSmsLedger();
          }
        }}
      />

      {/* Unified Email Composer Modal (Proposal, Invoice & Project + ERP File System) */}
      <EmailComposeModal
        context={emailComposeContext}
        vaultFiles={vaultFiles}
        senderEmail={activeUser.email}
        senderName={activeUser.name}
        onClose={() => setEmailComposeContext(null)}
        onSend={handleSendProjectEmail}
        onOpenProjectEmailSection={() => setActiveNav('emails')}
      />

      {/* Real-Time Actionable SMTP Failure Toast System */}
      <SmtpToastContainer
        onOpenDiagnosticTool={handleOpenDiagnosticFromAlert}
        onInspectActivityLog={handleInspectSmtpLogFromAlert}
      />
    </div>
  );
}
