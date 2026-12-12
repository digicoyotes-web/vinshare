import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Mail,
  Paperclip,
  Search,
  Send,
  Server,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  getGmailAuthState,
  GmailAuthExpiredError,
  GmailUnauthorizedDomainError,
  sendEmailViaGmailApi,
  signInWithGoogleForGmail,
  signOutGmail,
  subscribeGmailAuth,
  type GmailAuthState,
} from '../services/gmailOAuth';
import {
  buildGmailComposeUrl,
  buildMailtoFallbackHref,
  DEFAULT_SENDING_EMAIL,
  fetchDirectMailStatus,
  fetchSmtpStatus,
  getDevelopmentBackendUrl,
  renderEmailTemplate,
  saveAndVerifySmtpConfig,
  sendEmailViaDirectApi,
  sendEmailViaSmtp,
  SmtpConnectionError,
  type DirectMailStatusDto,
  type SmtpAttachmentInput,
  type SmtpStatusDto,
} from '../services/smtpApi';
import type { EmailEntityType, VirtualDocumentFile } from '../types/erp';
import { formatFileBytes } from '../utils/virtualFileSystem';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface EmailComposeContext {
  projectId: string;
  projectCode: string;
  entityType: EmailEntityType;
  entityId: string;
  entityReference: string;
  clientId: string;
  clientName: string;
  toEmail: string;
  ccEmails?: string;
  subject: string;
  body: string;
  attachmentName?: string;
  templateVariables?: Record<string, string>;
  onDownloadPdf?: () => void;
  buildAttachmentBlob?: () => Blob;
}

export interface DispatchedEmailPayload extends EmailComposeContext {
  attachPdf: boolean;
  attachmentNames: string[];
  deliveryChannel: 'gmail_api' | 'smtp' | 'erp_log';
  smtpMessageId?: string;
  smtpHost?: string;
  fromEmailUsed?: string;
}

interface EmailComposeModalProps {
  context: EmailComposeContext | null;
  vaultFiles: VirtualDocumentFile[];
  senderEmail: string;
  senderName: string;
  onClose: () => void;
  onDownloadAttachment?: () => void;
  onSend: (payload: DispatchedEmailPayload) => void;
  onOpenProjectEmailSection?: () => void;
}

type FolderFilter = 'ALL' | 'Proposals' | 'Invoices' | 'Project-Reports';

const EMAIL_ADDR_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseEmailList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const EmailComposeModal: React.FC<EmailComposeModalProps> = ({
  context,
  vaultFiles,
  senderEmail,
  senderName,
  onClose,
  onDownloadAttachment,
  onSend,
  onOpenProjectEmailSection,
}) => {
  const [toEmail, setToEmail] = useState('');
  const [ccEmails, setCcEmails] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [fsOpen, setFsOpen] = useState(false);
  const [activeFolder, setActiveFolder] = useState<FolderFilter>('ALL');
  const [clientOnlyFilter, setClientOnlyFilter] = useState(false);
  const [fsQuery, setFsQuery] = useState('');

  // Delivery channel switcher: Server Direct HTTPS Mail (No Sign-In / No SMTP) vs Gmail OAuth vs SMTP
  const [deliveryMode, setDeliveryMode] = useState<'direct_api' | 'gmail_api' | 'smtp'>('direct_api');
  const [directStatus, setDirectStatus] = useState<DirectMailStatusDto | null>(null);
  const [directLoading, setDirectLoading] = useState(false);
  const [gmailAuth, setGmailAuth] = useState<GmailAuthState>(() => getGmailAuthState());
  const [gmailSigningIn, setGmailSigningIn] = useState(false);
  const [unauthorizedDomainInfo, setUnauthorizedDomainInfo] = useState<{
    hostname: string;
    projectId: string;
    consoleUrl: string;
  } | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  // SMTP Status & Quick Configuration state
  const [smtpStatus, setSmtpStatus] = useState<SmtpStatusDto | null>(null);
  const [smtpLoading, setSmtpLoading] = useState(false);
  const [smtpConfigOpen, setSmtpConfigOpen] = useState(false);
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState(DEFAULT_SENDING_EMAIL);
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFromName, setSmtpFromName] = useState('Vinshar Facility Management ERP');
  const [smtpFromEmail, setSmtpFromEmail] = useState(DEFAULT_SENDING_EMAIL);
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpSaveNotice, setSmtpSaveNotice] = useState<string | null>(null);

  const [previewStep, setPreviewStep] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [verifyingBeforeReview, setVerifyingBeforeReview] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [errorClues, setErrorClues] = useState<string[]>([]);
  const [isStaticPreviewError, setIsStaticPreviewError] = useState(false);
  const [staticHostDetected, setStaticHostDetected] = useState(false);
  const [sentResult, setSentResult] = useState<{
    channel: 'direct_api' | 'gmail_api' | 'smtp' | 'erp_log';
    messageId?: string;
    smtpHost?: string;
    fromEmail: string;
    toEmail: string;
  } | null>(null);

  useEffect(() => {
    return subscribeGmailAuth((state) => {
      setGmailAuth(state);
    });
  }, []);

  useEffect(() => {
    if (!context) return;
    setDeliveryMode('direct_api');
    setToEmail(context.toEmail);
    setCcEmails(context.ccEmails || '');
    setSubject(context.subject);
    setBody(context.body);
    setSentResult(null);
    setPreviewStep(false);
    setConfirmStep(false);
    setIsSending(false);
    setErrorMsg(null);
    setErrorHint(null);
    setErrorClues([]);
    setIsStaticPreviewError(false);
    setUnauthorizedDomainInfo(null);
    setCopiedDomain(false);
    setStaticHostDetected(false);
    setSmtpSaveNotice(null);
    setFsOpen(false);
    setFsQuery('');
    setActiveFolder('ALL');
    setClientOnlyFilter(false);

    if (context.attachmentName) {
      const matched = vaultFiles.find((f) => f.filename === context.attachmentName);
      if (matched) {
        setSelectedFileIds([matched.id]);
      } else {
        setSelectedFileIds(['__CONTEXT_PRIMARY__']);
      }
    } else {
      setSelectedFileIds([]);
    }

    let cancelled = false;
    setDirectLoading(true);
    setSmtpLoading(true);

    Promise.allSettled([fetchDirectMailStatus(), fetchSmtpStatus()]).then(
      ([directRes, smtpRes]) => {
        if (cancelled) return;

        let directReady = false;
        if (directRes.status === 'fulfilled') {
          setDirectStatus(directRes.value);
          directReady = directRes.value.configured;
        } else {
          setDirectStatus(null);
        }

        let smtpReady = false;
        if (smtpRes.status === 'fulfilled') {
          const status = smtpRes.value;
          setStaticHostDetected(false);
          setSmtpStatus(status);
          setSmtpHost(status.host || 'smtp.gmail.com');
          setSmtpPort(status.port || 587);
          setSmtpSecure(status.secure);
          setSmtpUser(status.user || DEFAULT_SENDING_EMAIL);
          setSmtpFromName(status.fromName || 'Vinshar Facility Management ERP');
          setSmtpFromEmail(status.fromEmail || status.user || DEFAULT_SENDING_EMAIL);
          setSmtpConfigOpen(!status.configured);
          smtpReady = status.configured;
        } else {
          const err = smtpRes.reason;
          setSmtpUser((prev) => prev || DEFAULT_SENDING_EMAIL);
          setSmtpFromEmail((prev) => prev || DEFAULT_SENDING_EMAIL);
          if (
            err instanceof SmtpConnectionError &&
            (err.status === 405 || err.smtpErrorCode === 'HTTP_405')
          ) {
            setStaticHostDetected(true);
            setSmtpConfigOpen(false);
          } else {
            setSmtpConfigOpen(true);
          }
        }

        if (directReady) {
          setDeliveryMode('direct_api');
        } else if (smtpReady) {
          setDeliveryMode('smtp');
        }

        setDirectLoading(false);
        setSmtpLoading(false);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [context, vaultFiles]);

  const resolvedSelectedFiles = useMemo(() => {
    if (!context) return [];
    const list: Array<{
      id: string;
      filename: string;
      virtualPath: string;
      sizeLabel: string;
      onDownload?: () => void;
      buildBlob?: () => Blob;
    }> = [];

    for (const id of selectedFileIds) {
      if (id === '__CONTEXT_PRIMARY__' && context.attachmentName) {
        list.push({
          id,
          filename: context.attachmentName,
          virtualPath: `/ERP-Vault/Active/${context.attachmentName}`,
          sizeLabel: 'PDF',
          onDownload: context.onDownloadPdf || onDownloadAttachment,
          buildBlob: context.buildAttachmentBlob,
        });
      } else {
        const vf = vaultFiles.find((f) => f.id === id);
        if (vf) {
          list.push({
            id: vf.id,
            filename: vf.filename,
            virtualPath: vf.virtualPath,
            sizeLabel: formatFileBytes(vf.sizeBytes),
            onDownload: vf.buildPdf,
            buildBlob: vf.buildPdfBlob,
          });
        }
      }
    }
    return list;
  }, [context, selectedFileIds, vaultFiles, onDownloadAttachment]);

  const folderCounts = useMemo(
    () => ({
      ALL: vaultFiles.length,
      Proposals: vaultFiles.filter((f) => f.folder === 'Proposals').length,
      Invoices: vaultFiles.filter((f) => f.folder === 'Invoices').length,
      'Project-Reports': vaultFiles.filter((f) => f.folder === 'Project-Reports').length,
    }),
    [vaultFiles]
  );

  const visibleVaultFiles = useMemo(() => {
    const q = fsQuery.trim().toLowerCase();
    return vaultFiles.filter((f) => {
      if (activeFolder !== 'ALL' && f.folder !== activeFolder) return false;
      if (clientOnlyFilter && context?.clientId && f.clientId !== context.clientId) return false;
      if (
        q &&
        !f.filename.toLowerCase().includes(q) &&
        !f.clientName.toLowerCase().includes(q) &&
        !f.entityReference.toLowerCase().includes(q) &&
        !f.note.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [vaultFiles, activeFolder, clientOnlyFilter, context?.clientId, fsQuery]);

  const activeSendingEmail =
    deliveryMode === 'direct_api'
      ? directStatus?.fromEmail || DEFAULT_SENDING_EMAIL
      : deliveryMode === 'gmail_api' && gmailAuth.connected && gmailAuth.email
      ? gmailAuth.email
      : (smtpStatus?.configured ? smtpStatus.fromEmail : '') ||
        smtpFromEmail.trim() ||
        smtpUser.trim() ||
        DEFAULT_SENDING_EMAIL ||
        senderEmail;

  const activeSendingName =
    deliveryMode === 'direct_api'
      ? directStatus?.fromName || 'Vinshar Facility Management ERP'
      : deliveryMode === 'gmail_api' && gmailAuth.connected && gmailAuth.displayName
      ? gmailAuth.displayName
      : (smtpStatus?.configured ? smtpStatus.fromName : '') ||
        smtpFromName.trim() ||
        senderName ||
        'Vinshar Facility Management ERP';

  const placeholderVariables = useMemo<Record<string, string>>(() => {
    const docTypeLabel =
      context?.entityType === 'proposal'
        ? 'Commercial Proposal'
        : context?.entityType === 'invoice'
        ? 'Tax Invoice'
        : 'Project Communication';
    const attachmentNamesList = resolvedSelectedFiles.map((f) => f.filename).join(', ') || 'None';
    const todayFormatted = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const toResolved = toEmail.trim() || context?.toEmail || '';
    const ccResolved = ccEmails.trim() || 'None';
    const clientResolved = context?.clientName || '';
    const referenceResolved = context?.entityReference || '';
    const projectResolved = context?.projectCode || '';

    return {
      clientName: clientResolved,
      client_name: clientResolved,
      client: clientResolved,
      toEmail: toResolved,
      to_email: toResolved,
      clientEmail: toResolved,
      client_email: toResolved,
      to: toResolved,
      ccEmails: ccResolved,
      cc_emails: ccResolved,
      cc: ccResolved,
      reference: referenceResolved,
      entityReference: referenceResolved,
      entity_reference: referenceResolved,
      ref: referenceResolved,
      invoiceId: referenceResolved,
      invoice_id: referenceResolved,
      invoiceNumber: referenceResolved,
      invoice_no: referenceResolved,
      proposalId: referenceResolved,
      proposal_id: referenceResolved,
      proposalRef: referenceResolved,
      proposal_ref: referenceResolved,
      projectCode: projectResolved,
      project_code: projectResolved,
      project: projectResolved,
      documentType: docTypeLabel,
      document_type: docTypeLabel,
      entityType: docTypeLabel,
      entity_type: docTypeLabel,
      senderName: activeSendingName,
      sender_name: activeSendingName,
      fromName: activeSendingName,
      from_name: activeSendingName,
      senderEmail: activeSendingEmail,
      sender_email: activeSendingEmail,
      fromEmail: activeSendingEmail,
      from_email: activeSendingEmail,
      sendingEmail: activeSendingEmail,
      attachments: attachmentNamesList,
      attachmentList: attachmentNamesList,
      attachment_list: attachmentNamesList,
      attachmentCount: String(resolvedSelectedFiles.length),
      attachment_count: String(resolvedSelectedFiles.length),
      date: todayFormatted,
      today: todayFormatted,
      currentDate: todayFormatted,
      current_date: todayFormatted,
      companyName: 'Vinshar Integrated Services Pvt. Ltd.',
      company_name: 'Vinshar Integrated Services Pvt. Ltd.',
      company: 'Vinshar Integrated Services Pvt. Ltd.',
      ...(context?.templateVariables || {}),
    };
  }, [
    context,
    toEmail,
    ccEmails,
    activeSendingName,
    activeSendingEmail,
    resolvedSelectedFiles,
  ]);

  const renderedSubject = useMemo(
    () => renderEmailTemplate(subject, placeholderVariables),
    [subject, placeholderVariables]
  );

  const renderedBody = useMemo(
    () => renderEmailTemplate(body, placeholderVariables),
    [body, placeholderVariables]
  );

  const totalPlaceholdersReplaced = Array.from(
    new Set([...renderedSubject.replacedKeys, ...renderedBody.replacedKeys])
  );

  const totalPlaceholdersUnresolved = Array.from(
    new Set([...renderedSubject.unresolvedKeys, ...renderedBody.unresolvedKeys])
  );

  if (!context) return null;

  const insertPlaceholderToken = (token: string) => {
    setBody((prev) => {
      if (!prev.trim()) return token;
      const needsSpace = !prev.endsWith(' ') && !prev.endsWith('\n');
      return `${prev}${needsSpace ? ' ' : ''}${token}`;
    });
  };

  const toggleFileAttachment = (fileId: string) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setErrorHint(null);
    setErrorClues([]);
    setIsStaticPreviewError(false);
    setUnauthorizedDomainInfo(null);
    setCopiedDomain(false);
    setGmailSigningIn(true);
    try {
      await signInWithGoogleForGmail();
      setDeliveryMode('gmail_api');
    } catch (err) {
      if (err instanceof GmailUnauthorizedDomainError) {
        setUnauthorizedDomainInfo({
          hostname: err.hostname,
          projectId: err.projectId,
          consoleUrl: err.consoleUrl,
        });
        setErrorMsg(err.message);
        setErrorHint(
          `Add "${err.hostname}" under Firebase Authentication → Settings → Authorized domains (project ${err.projectId}), then click Sign in with Google again.`
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
    } finally {
      setGmailSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setErrorMsg(null);
    try {
      await signOutGmail();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign out of Google.');
    }
  };

  const applySmtpPreset = (preset: 'gmail' | 'office365' | 'zoho') => {
    if (preset === 'gmail') {
      setSmtpHost('smtp.gmail.com');
      setSmtpPort(587);
      setSmtpSecure(false);
    } else if (preset === 'office365') {
      setSmtpHost('smtp.office365.com');
      setSmtpPort(587);
      setSmtpSecure(false);
    } else if (preset === 'zoho') {
      setSmtpHost('smtp.zoho.in');
      setSmtpPort(465);
      setSmtpSecure(true);
    }
  };

  const handleSaveVerifySmtp = async () => {
    setErrorMsg(null);
    setErrorHint(null);
    setErrorClues([]);
    setIsStaticPreviewError(false);
    setSmtpSaveNotice(null);

    const trimmedUser = smtpUser.trim();
    if (!trimmedUser || /^\d+$/.test(trimmedUser) || !trimmedUser.includes('@')) {
      setErrorMsg(
        `Enter your full SMTP email address in "SMTP Username / Email" (e.g. ${DEFAULT_SENDING_EMAIL}), not a numeric value like 1234567890.`
      );
      setErrorHint(
        `Use your full Gmail address (e.g. ${DEFAULT_SENDING_EMAIL}) and a 16-character Google App Password.`
      );
      return;
    }
    if (!smtpPass.trim() && !smtpStatus?.hasPassword) {
      setErrorMsg('Enter your 16-character SMTP Password / Google App Password.');
      setErrorHint(
        'For Gmail, turn on 2-Step Verification and generate an App Password at myaccount.google.com/apppasswords.'
      );
      return;
    }

    setSmtpSaving(true);
    try {
      const updated = await saveAndVerifySmtpConfig({
        host: smtpHost.trim(),
        port: Number(smtpPort) || 587,
        secure: smtpSecure,
        user: trimmedUser,
        pass: smtpPass || undefined,
        fromName: smtpFromName.trim() || 'Vinshar Facility Management ERP',
        fromEmail: (smtpFromEmail || trimmedUser).trim(),
        verify: true,
      });
      setSmtpStatus(updated);
      setSmtpPass('');
      setSmtpConfigOpen(false);
      setSmtpSaveNotice(
        `SMTP verified & connected (${updated.host}:${updated.port} as ${updated.fromEmail}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SMTP verification failed.');
      if (err instanceof SmtpConnectionError) {
        setErrorHint(err.actionHint || null);
        setErrorClues(err.debuggingClues || []);
        setIsStaticPreviewError(err.status === 405 || err.smtpErrorCode === 'HTTP_405');
      }
    } finally {
      setSmtpSaving(false);
    }
  };

  const validateFields = (): boolean => {
    const toList = parseEmailList(toEmail);
    if (toList.length === 0 || toList.some((addr) => !EMAIL_ADDR_RE.test(addr))) {
      setErrorMsg(`Please enter a valid recipient email address (e.g. ${DEFAULT_SENDING_EMAIL}).`);
      return false;
    }
    const ccList = parseEmailList(ccEmails);
    if (ccList.some((addr) => !EMAIL_ADDR_RE.test(addr))) {
      setErrorMsg('One or more CC email addresses look invalid.');
      return false;
    }
    if (!renderedSubject.rendered.trim()) {
      setErrorMsg('Please enter an email subject.');
      return false;
    }
    if (!renderedBody.rendered.trim()) {
      setErrorMsg('Please enter the message body.');
      return false;
    }
    return true;
  };

  const handleOpenPreview = () => {
    setErrorMsg(null);
    if (!renderedSubject.rendered.trim() && !renderedBody.rendered.trim()) {
      setErrorMsg('Please enter a subject and message body to preview.');
      return;
    }
    setPreviewStep(true);
  };

  const triggerReviewBeforeSend = async () => {
    setErrorMsg(null);
    setErrorHint(null);
    setErrorClues([]);
    setIsStaticPreviewError(false);
    if (!validateFields()) return;

    if (deliveryMode === 'direct_api') {
      if (!directStatus?.configured) {
        setPreviewStep(false);
        if (directStatus?.statusError === 'unauthorized') {
          setErrorMsg('Your ERP session expired or was reset on the server.');
          setErrorHint(
            'Click Sign Out in the bottom-left sidebar, sign back in, and retry sending — your SMTP_PASS will be recognized immediately.'
          );
          return;
        }
        if (directStatus?.statusError === 'static_host') {
          setErrorMsg('Direct Mail is unavailable on a static preview host.');
          setErrorHint(
            'Open your live Vercel deployment (where SMTP_PASS is set in Environment Variables) to send emails.'
          );
          return;
        }
        if (directStatus?.statusError === 'server_error') {
          setErrorMsg(directStatus.errorMessage || 'Could not verify server Direct Mail status.');
          setErrorHint(
            'Check your server connection or redeploy your Vercel project and try again.'
          );
          return;
        }
        const hostName = typeof window !== 'undefined' ? window.location.hostname : '';
        const isAiStudioPreview =
          hostName.includes('run.app') || hostName.includes('aistudio') || hostName === 'localhost';
        setErrorMsg(
          `Server-side Direct Mail for ${DEFAULT_SENDING_EMAIL} is not configured on this host (${hostName || 'preview'}).`
        );
        setErrorHint(
          isAiStudioPreview
            ? `Vercel Environment Variables (SMTP_PASS) only apply on your live Vercel URL — they are not shared with this AI Studio preview. Open your live Vercel URL (after pushing & clicking Redeploy) or switch to Gmail (Google Sign-In) / SMTP Server tab to send right now.`
            : `Add SMTP_PASS (16-char Google App Password for ${DEFAULT_SENDING_EMAIL}) or BREVO_API_KEY in Vercel → Settings → Environment Variables (Production), then click Deployments → Redeploy.`
        );
        return;
      }
      setPreviewStep(false);
      setConfirmStep(true);
      return;
    }

    if (deliveryMode === 'gmail_api') {
      if (!gmailAuth.connected) {
        setPreviewStep(false);
        setErrorMsg(
          'Please click "Sign in with Google" above to connect your Gmail account before sending.'
        );
        return;
      }
      setPreviewStep(false);
      setConfirmStep(true);
      return;
    }

    const hasInlineCredentials = Boolean(
      smtpHost.trim() &&
        smtpUser.trim() &&
        (smtpPass.trim() || smtpStatus?.hasPassword)
    );

    if (!smtpStatus?.configured || (smtpConfigOpen && smtpPass.trim())) {
      if (!hasInlineCredentials) {
        setPreviewStep(false);
        setSmtpConfigOpen(true);
        setErrorMsg(
          'Enter your SMTP Username / Email and Password / App Password in the SMTP Server Settings section above, or switch to Direct Gmail (Google Sign-In).'
        );
        return;
      }

      setVerifyingBeforeReview(true);
      setErrorHint(null);
      setErrorClues([]);
      setIsStaticPreviewError(false);
      try {
        const updated = await saveAndVerifySmtpConfig({
          host: smtpHost.trim(),
          port: Number(smtpPort) || 587,
          secure: smtpSecure,
          user: smtpUser.trim(),
          pass: smtpPass || undefined,
          fromName: smtpFromName.trim() || 'Vinshar Facility Management ERP',
          fromEmail: (smtpFromEmail || smtpUser || DEFAULT_SENDING_EMAIL).trim(),
          verify: true,
        });
        setSmtpStatus(updated);
        setSmtpPass('');
        setSmtpConfigOpen(false);
        setSmtpSaveNotice(
          `SMTP verified & connected (${updated.host}:${updated.port} as ${updated.fromEmail}).`
        );
        setPreviewStep(false);
        setConfirmStep(true);
      } catch (err) {
        setPreviewStep(false);
        setSmtpConfigOpen(true);
        setErrorMsg(
          err instanceof Error ? err.message : 'SMTP verification failed.'
        );
        if (err instanceof SmtpConnectionError) {
          setErrorHint(err.actionHint || null);
          setErrorClues(err.debuggingClues || []);
          setIsStaticPreviewError(err.status === 405 || err.smtpErrorCode === 'HTTP_405');
        }
      } finally {
        setVerifyingBeforeReview(false);
      }
      return;
    }

    setPreviewStep(false);
    setConfirmStep(true);
  };

  const handleReviewBeforeSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerReviewBeforeSend();
  };

  const handleConfirmSendGmail = async () => {
    setErrorMsg(null);
    setErrorHint(null);
    setErrorClues([]);
    setIsSending(true);
    try {
      const attachments: SmtpAttachmentInput[] = [];
      for (const file of resolvedSelectedFiles) {
        if (file.buildBlob) {
          attachments.push({
            filename: file.filename,
            blob: file.buildBlob(),
            contentType: 'application/pdf',
          });
        }
      }

      const finalSubject = renderedSubject.rendered.trim();
      const finalBody = renderedBody.rendered.trim();

      const result = await sendEmailViaGmailApi({
        to: toEmail.trim(),
        cc: ccEmails.trim() || undefined,
        subject: finalSubject,
        body: finalBody,
        fromName: activeSendingName,
        attachments,
      });

      const names = resolvedSelectedFiles.map((f) => f.filename);
      onSend({
        ...context,
        toEmail: toEmail.trim(),
        ccEmails: ccEmails.trim(),
        subject: finalSubject,
        body: finalBody,
        attachmentName: names[0],
        attachmentNames: names,
        attachPdf: names.length > 0,
        deliveryChannel: 'gmail_api',
        smtpMessageId: result.messageId,
        smtpHost: result.provider,
        fromEmailUsed: result.fromEmail,
      });

      setSentResult({
        channel: 'gmail_api',
        messageId: result.messageId,
        smtpHost: result.provider,
        fromEmail: result.fromEmail,
        toEmail: toEmail.trim(),
      });
      setConfirmStep(false);
      setPreviewStep(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send email through Gmail.'
      );
      if (err instanceof GmailAuthExpiredError) {
        setErrorHint('Click "Sign in with Google" to reconnect your Gmail account and retry.');
      }
      setConfirmStep(false);
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmSendDirect = async () => {
    setErrorMsg(null);
    setErrorHint(null);
    setErrorClues([]);
    setIsSending(true);
    try {
      const attachments: SmtpAttachmentInput[] = [];
      for (const file of resolvedSelectedFiles) {
        if (file.buildBlob) {
          attachments.push({
            filename: file.filename,
            blob: file.buildBlob(),
            contentType: 'application/pdf',
          });
        }
      }

      const finalSubject = renderedSubject.rendered.trim();
      const finalBody = renderedBody.rendered.trim();

      const result = await sendEmailViaDirectApi({
        to: toEmail.trim(),
        cc: ccEmails.trim() || undefined,
        subject: finalSubject,
        body: finalBody,
        attachments,
      });

      const names = resolvedSelectedFiles.map((f) => f.filename);
      onSend({
        ...context,
        toEmail: toEmail.trim(),
        ccEmails: ccEmails.trim(),
        subject: finalSubject,
        body: finalBody,
        attachmentName: names[0],
        attachmentNames: names,
        attachPdf: names.length > 0,
        deliveryChannel: 'gmail_api',
        smtpMessageId: result.messageId,
        smtpHost: result.provider,
        fromEmailUsed: result.fromEmail,
      });

      setSentResult({
        channel: 'direct_api',
        messageId: result.messageId,
        smtpHost: result.provider,
        fromEmail: result.fromEmail,
        toEmail: toEmail.trim(),
      });
      setConfirmStep(false);
      setPreviewStep(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send email via Direct Mail.'
      );
      setConfirmStep(false);
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmSendSmtp = async () => {
    setErrorMsg(null);
    setIsSending(true);
    try {
      const attachments: SmtpAttachmentInput[] = [];
      for (const file of resolvedSelectedFiles) {
        if (file.buildBlob) {
          attachments.push({
            filename: file.filename,
            blob: file.buildBlob(),
            contentType: 'application/pdf',
          });
        }
      }

      const finalSubject = renderedSubject.rendered.trim();
      const finalBody = renderedBody.rendered.trim();

      const result = await sendEmailViaSmtp({
        to: toEmail.trim(),
        cc: ccEmails.trim() || undefined,
        subject: finalSubject,
        body: finalBody,
        replyTo: activeSendingEmail,
        attachments,
      });

      const names = resolvedSelectedFiles.map((f) => f.filename);
      onSend({
        ...context,
        toEmail: toEmail.trim(),
        ccEmails: ccEmails.trim(),
        subject: finalSubject,
        body: finalBody,
        attachmentName: names[0],
        attachmentNames: names,
        attachPdf: names.length > 0,
        deliveryChannel: 'smtp',
        smtpMessageId: result.messageId,
        smtpHost: result.smtpHost,
        fromEmailUsed: result.fromEmail,
      });

      setSentResult({
        channel: 'smtp',
        messageId: result.messageId,
        smtpHost: result.smtpHost,
        fromEmail: result.fromEmail,
        toEmail: toEmail.trim(),
      });
      setConfirmStep(false);
      setPreviewStep(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'SMTP delivery failed. Check your SMTP configuration.'
      );
      if (err instanceof SmtpConnectionError) {
        setErrorHint(err.actionHint || null);
        setErrorClues(err.debuggingClues || []);
        setIsStaticPreviewError(err.status === 405 || err.smtpErrorCode === 'HTTP_405');
      } else {
        setErrorHint(null);
        setErrorClues([]);
        setIsStaticPreviewError(false);
      }
      setConfirmStep(false);
    } finally {
      setIsSending(false);
    }
  };

  const handleSaveErpLogOnly = () => {
    setErrorMsg(null);
    if (!validateFields()) return;
    const finalSubject = renderedSubject.rendered.trim();
    const finalBody = renderedBody.rendered.trim();
    const names = resolvedSelectedFiles.map((f) => f.filename);
    onSend({
      ...context,
      toEmail: toEmail.trim(),
      ccEmails: ccEmails.trim(),
      subject: finalSubject,
      body: finalBody,
      attachmentName: names[0],
      attachmentNames: names,
      attachPdf: names.length > 0,
      deliveryChannel: 'erp_log',
      fromEmailUsed: activeSendingEmail,
    });
    setSentResult({
      channel: 'erp_log',
      fromEmail: activeSendingEmail,
      toEmail: toEmail.trim(),
    });
    setPreviewStep(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="bg-[#14263D] px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Mail className="h-4 w-4 text-sky-300" />
            <div>
              <h2 className="text-sm font-semibold">
                Email{' '}
                {context.entityType === 'proposal'
                  ? 'Proposal'
                  : context.entityType === 'invoice'
                  ? 'Tax Invoice'
                  : 'Project Communication'}{' '}
                via{' '}
                {deliveryMode === 'direct_api'
                  ? 'Direct Mail'
                  : deliveryMode === 'gmail_api'
                  ? 'Gmail'
                  : 'SMTP'}
              </h2>
              <p className="text-[11px] text-slate-300">
                {context.entityReference} · {context.clientName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close email modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sentResult ? (
          <div className="p-6 space-y-4">
            <div
              className={`flex items-start gap-3 rounded-lg border p-4 ${
                sentResult.channel === 'smtp' ||
                sentResult.channel === 'gmail_api' ||
                sentResult.channel === 'direct_api'
                  ? 'border-emerald-200 bg-[#E8F5EE]'
                  : 'border-amber-200 bg-amber-50'
              }`}
            >
              <CheckCircle2
                className={`h-5 w-5 shrink-0 mt-0.5 ${
                  sentResult.channel === 'smtp' ||
                  sentResult.channel === 'gmail_api' ||
                  sentResult.channel === 'direct_api'
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              />
              <div
                className={`text-xs ${
                  sentResult.channel === 'smtp' ||
                  sentResult.channel === 'gmail_api' ||
                  sentResult.channel === 'direct_api'
                    ? 'text-emerald-900'
                    : 'text-amber-900'
                }`}
              >
                <div className="font-semibold text-sm">
                  {sentResult.channel === 'direct_api'
                    ? 'Email Sent Directly & Saved to ERP Log'
                    : sentResult.channel === 'gmail_api'
                    ? 'Email Sent via Gmail & Saved to ERP Log'
                    : sentResult.channel === 'smtp'
                    ? 'Email Sent via SMTP & Saved to ERP Log'
                    : 'Saved to Internal ERP Log Only (Not Sent Externally)'}
                </div>
                <p className="mt-1">
                  {sentResult.channel === 'direct_api'
                    ? 'Delivered directly over HTTPS to '
                    : sentResult.channel === 'gmail_api'
                    ? 'Delivered directly from Gmail to '
                    : sentResult.channel === 'smtp'
                    ? 'Delivered via SMTP to '
                    : 'Logged for '}
                  <span className="font-mono font-semibold">{sentResult.toEmail}</span> from{' '}
                  <span className="font-mono">{sentResult.fromEmail}</span>
                  {resolvedSelectedFiles.length > 0
                    ? ` with ${resolvedSelectedFiles.length} PDF attachment(s): ${resolvedSelectedFiles
                        .map((f) => f.filename)
                        .join(', ')}`
                    : ''}
                  .
                </p>
                {sentResult.messageId && (
                  <p className="mt-1 font-mono text-[11px] text-emerald-800">
                    {sentResult.channel === 'direct_api'
                      ? sentResult.smtpHost || 'Direct HTTPS Mail'
                      : sentResult.channel === 'gmail_api'
                      ? 'Gmail'
                      : `SMTP Server: ${sentResult.smtpHost}`}{' '}
                    · Message ID: {sentResult.messageId}
                  </p>
                )}
                <p className="mt-1 text-[11px] opacity-90">
                  Stored permanently in this record&apos;s Saved Snapshots & Email Log and in the Project Emails hub.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {onOpenProjectEmailSection && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenProjectEmailSection();
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#14263D] hover:bg-slate-50"
                >
                  View in Project Email Section
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        ) : previewStep ? (
          <div className="p-5 space-y-4 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3">
              <div className="flex items-start gap-2.5">
                <Eye className="h-4 w-4 text-[#2463EB] shrink-0 mt-0.5" />
                <div className="text-xs text-[#14263D]">
                  <div className="font-bold">Read-Only Email Preview (Placeholders Filled)</div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Review the final rendered subject, body (client name, reference/invoice ID, and amounts filled in), sender address, and attachments before initiating send.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  Read-Only
                </span>
                {totalPlaceholdersReplaced.length > 0 ? (
                  <span className="rounded-md border border-emerald-200 bg-[#E8F5EE] px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    {totalPlaceholdersReplaced.length} placeholder{totalPlaceholdersReplaced.length === 1 ? '' : 's'} filled
                  </span>
                ) : (
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    Ready to send
                  </span>
                )}
                {totalPlaceholdersUnresolved.length > 0 && (
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    Unrecognized: {totalPlaceholdersUnresolved.map((k) => `{{${k}}}`).join(', ')}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 bg-[#F3F6FA]/70 px-4 py-3 space-y-1.5 text-xs">
                <div className="grid grid-cols-[88px_1fr] gap-2">
                  <span className="font-semibold text-slate-500">From</span>
                  <span className="font-mono text-[#14263D]">
                    {activeSendingName} &lt;{activeSendingEmail}&gt;
                  </span>
                </div>
                <div className="grid grid-cols-[88px_1fr] gap-2">
                  <span className="font-semibold text-slate-500">To</span>
                  <span className="font-mono font-semibold text-[#2463EB]">
                    {toEmail.trim() || <span className="text-rose-600">Missing recipient email</span>}
                  </span>
                </div>
                {ccEmails.trim() && (
                  <div className="grid grid-cols-[88px_1fr] gap-2">
                    <span className="font-semibold text-slate-500">CC</span>
                    <span className="font-mono text-slate-700">{ccEmails.trim()}</span>
                  </div>
                )}
                <div className="grid grid-cols-[88px_1fr] gap-2">
                  <span className="font-semibold text-slate-500">Subject</span>
                  <span className="font-semibold text-[#14263D]">
                    {renderedSubject.rendered.trim() || '(No subject)'}
                  </span>
                </div>
              </div>

              <div className="p-4 text-xs text-[#14263D] leading-relaxed whitespace-pre-wrap bg-white min-h-[180px] max-h-[320px] overflow-y-auto">
                {renderedBody.rendered.trim() || '(No message body)'}
              </div>

              <div className="border-t border-slate-200 bg-slate-50/80 px-4 py-2.5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                  <Paperclip className="h-3 w-3 text-[#2463EB]" />
                  Attachments ({resolvedSelectedFiles.length}):
                </span>
                {resolvedSelectedFiles.length === 0 ? (
                  <span className="text-[11px] text-slate-500">No attachments</span>
                ) : (
                  resolvedSelectedFiles.map((file) => (
                    <span
                      key={file.id}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-[#14263D]"
                    >
                      <FileText className="h-3 w-3 text-[#2463EB]" />
                      {file.filename} ({file.sizeLabel})
                      {file.onDownload && (
                        <button
                          type="button"
                          onClick={file.onDownload}
                          title="Download PDF"
                          className="text-[#2463EB] hover:text-blue-800"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-medium">{errorMsg}</div>
                  {errorHint && (
                    <div className="text-[11px] text-rose-900">
                      <span className="font-semibold">Fix: </span>
                      {errorHint}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setPreviewStep(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Edit
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {((!smtpStatus?.configured && deliveryMode === 'smtp') ||
                  (!directStatus?.configured && deliveryMode === 'direct_api')) && (
                  <button
                    type="button"
                    onClick={handleSaveErpLogOnly}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Log in ERP Only
                  </button>
                )}
                <a
                  href={buildGmailComposeUrl({
                    to: toEmail,
                    cc: ccEmails,
                    subject: renderedSubject.rendered,
                    body: renderedBody.rendered,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                >
                  <Mail className="h-3.5 w-3.5 text-rose-700" />
                  Open in Gmail
                </a>
                {deliveryMode === 'direct_api' ? (
                  <button
                    type="button"
                    disabled={isSending || directLoading}
                    onClick={() => void triggerReviewBeforeSend()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Proceed to Send Directly
                  </button>
                ) : deliveryMode === 'gmail_api' ? (
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => void triggerReviewBeforeSend()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Proceed to Send via Gmail
                  </button>
                ) : (
                  !staticHostDetected && (
                    <button
                      type="button"
                      disabled={verifyingBeforeReview || isSending}
                      onClick={() => void triggerReviewBeforeSend()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {verifyingBeforeReview ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Verifying SMTP...
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          Proceed to Send via SMTP
                        </>
                      )}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        ) : confirmStep ? (
          <div className="p-5 space-y-4 overflow-y-auto">
            <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50/70 p-4">
              <ShieldCheck className="h-5 w-5 text-[#2463EB] shrink-0 mt-0.5" />
              <div className="text-xs text-[#14263D]">
                <div className="font-bold text-sm">
                  {deliveryMode === 'direct_api'
                    ? 'Confirm Live Direct HTTPS Email Dispatch'
                    : deliveryMode === 'gmail_api'
                    ? 'Confirm Live Gmail Email Dispatch'
                    : 'Confirm Live SMTP Email Dispatch'}
                </div>
                <p className="mt-0.5 text-slate-600">
                  {deliveryMode === 'direct_api' ? (
                    <>
                      This email
                      {resolvedSelectedFiles.length > 0
                        ? ` and ${resolvedSelectedFiles.length} PDF attachment${resolvedSelectedFiles.length === 1 ? '' : 's'}`
                        : ''}{' '}
                      will be sent directly over HTTPS from{' '}
                      <span className="font-mono font-semibold text-[#14263D]">
                        {directStatus?.fromEmail || activeSendingEmail}
                      </span>{' '}
                      to <span className="font-mono font-semibold text-[#14263D]">{toEmail.trim()}</span> without SMTP or Google sign-in.
                    </>
                  ) : deliveryMode === 'gmail_api' ? (
                    <>
                      This email
                      {resolvedSelectedFiles.length > 0
                        ? ` and ${resolvedSelectedFiles.length} PDF attachment${resolvedSelectedFiles.length === 1 ? '' : 's'}`
                        : ''}{' '}
                      will be sent directly from your connected Gmail account{' '}
                      <span className="font-mono font-semibold text-[#14263D]">
                        {gmailAuth.email || activeSendingEmail}
                      </span>{' '}
                      to <span className="font-mono font-semibold text-[#14263D]">{toEmail.trim()}</span>.
                    </>
                  ) : (
                    <>
                      This message will be transmitted over SMTP through{' '}
                      <span className="font-mono font-semibold text-[#14263D]">
                        {smtpStatus?.host}:{smtpStatus?.port}
                      </span>{' '}
                      to the recipient&apos;s mail server.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-[#F3F6FA]/60 p-4 space-y-2 text-xs">
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="font-semibold text-slate-500">
                  {deliveryMode === 'smtp' ? 'SMTP Host' : 'Channel'}
                </span>
                <span className="font-mono text-[#14263D]">
                  {deliveryMode === 'direct_api'
                    ? `${directStatus?.providerLabel || 'Direct HTTPS Mail'} (No SMTP · No Sign-In)`
                    : deliveryMode === 'gmail_api'
                    ? 'Google Gmail (Direct Account Dispatch)'
                    : `${smtpStatus?.host}:${smtpStatus?.port} (${smtpStatus?.secure ? 'SSL/TLS' : 'STARTTLS'})`}
                </span>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="font-semibold text-slate-500">From</span>
                <span className="font-mono text-[#14263D]">
                  {activeSendingName} &lt;{activeSendingEmail}&gt;
                </span>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="font-semibold text-slate-500">To</span>
                <span className="font-mono font-semibold text-[#2463EB]">{toEmail.trim()}</span>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="font-semibold text-slate-500">CC</span>
                <span className="font-mono text-slate-700">{ccEmails.trim() || 'None'}</span>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="font-semibold text-slate-500">Subject</span>
                <span className="font-semibold text-[#14263D]">{renderedSubject.rendered.trim()}</span>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="font-semibold text-slate-500">Attachments</span>
                <div className="flex flex-wrap gap-1.5">
                  {resolvedSelectedFiles.length === 0 ? (
                    <span className="text-slate-500">No attachments</span>
                  ) : (
                    resolvedSelectedFiles.map((file) => (
                      <span
                        key={file.id}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-[#14263D]"
                      >
                        <Paperclip className="h-3 w-3 text-[#2463EB]" />
                        {file.filename} ({file.sizeLabel})
                      </span>
                    ))
                  )}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200">
                <div className="font-semibold text-slate-500 mb-1">Final Rendered Body</div>
                <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-[#14263D] whitespace-pre-wrap max-h-44 overflow-y-auto leading-relaxed">
                  {renderedBody.rendered.trim()}
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-medium">{errorMsg}</div>
                  {errorHint && (
                    <div className="text-[11px] text-rose-900">
                      <span className="font-semibold">Fix: </span>
                      {errorHint}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSending}
                onClick={() => setConfirmStep(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Cancel / Back to Edit
              </button>
              <button
                type="button"
                disabled={isSending}
                onClick={
                  deliveryMode === 'direct_api'
                    ? handleConfirmSendDirect
                    : deliveryMode === 'gmail_api'
                    ? handleConfirmSendGmail
                    : handleConfirmSendSmtp
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isSending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {deliveryMode === 'direct_api'
                      ? 'Sending Directly...'
                      : deliveryMode === 'gmail_api'
                      ? 'Sending via Gmail...'
                      : 'Sending via SMTP...'}
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    {deliveryMode === 'direct_api'
                      ? 'Confirm & Send Directly'
                      : deliveryMode === 'gmail_api'
                      ? 'Confirm & Send via Gmail'
                      : 'Confirm & Send via SMTP'}
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReviewBeforeSend} className="p-5 space-y-3.5 overflow-y-auto">
            {/* Delivery Channel Switcher: Direct HTTPS Mail (No Sign-In / No SMTP) vs Google Sign-In vs SMTP */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F3F6FA] p-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryMode('direct_api');
                    setErrorMsg(null);
                    setErrorHint(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    deliveryMode === 'direct_api'
                      ? 'bg-[#14263D] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white/70 hover:text-[#14263D]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Direct Mail (No Sign-In)</span>
                  {directStatus?.configured && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryMode('gmail_api');
                    setErrorMsg(null);
                    setErrorHint(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    deliveryMode === 'gmail_api'
                      ? 'bg-[#14263D] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white/70 hover:text-[#14263D]'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Gmail (Google Sign-In)</span>
                  {gmailAuth.connected && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryMode('smtp');
                    setErrorMsg(null);
                    setErrorHint(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    deliveryMode === 'smtp'
                      ? 'bg-[#14263D] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white/70 hover:text-[#14263D]'
                  }`}
                >
                  <Server className="h-3.5 w-3.5" />
                  <span>SMTP Server</span>
                  {smtpStatus?.configured && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </button>
              </div>
            </div>

            {deliveryMode === 'direct_api' ? (
              <div
                className={`rounded-lg border px-4 py-3 ${
                  directStatus?.configured
                    ? 'border-emerald-200 bg-[#E8F5EE]/75'
                    : directStatus?.statusError === 'unauthorized'
                    ? 'border-amber-200 bg-amber-50/75'
                    : 'border-blue-200 bg-blue-50/60'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
                      {directStatus?.configured ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                      ) : (
                        <Zap className="h-4 w-4 text-[#2463EB] shrink-0" />
                      )}
                      {directLoading
                        ? 'Checking server-side Direct Mail status...'
                        : directStatus?.configured
                        ? `Direct Mail Ready · ${directStatus.fromEmail} (${directStatus.providerLabel})`
                        : directStatus?.statusError === 'unauthorized'
                        ? 'ERP Session Refresh Required — Please Sign Out & Sign Back In'
                        : `Direct Mail from ${DEFAULT_SENDING_EMAIL} (Server-Side)`}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {directStatus?.configured
                        ? 'Emails and PDF attachments send directly from the server — no Google/Firebase sign-in popup required.'
                        : directStatus?.statusError === 'unauthorized'
                        ? directStatus.errorMessage ||
                          'Your session expired on the server. Sign out from the bottom-left sidebar and sign back in to activate Direct Mail.'
                        : directStatus?.errorMessage ||
                          `Requires SMTP_PASS (16-char Google App Password for ${DEFAULT_SENDING_EMAIL}) or BREVO_API_KEY in this host's Environment Variables (note: Vercel env vars only run on your live Vercel URL after Redeploy, not in the AI Studio preview).`}
                    </p>
                  </div>
                </div>
              </div>
            ) : deliveryMode === 'gmail_api' ? (
              <div
                className={`rounded-lg border px-4 py-3 ${
                  gmailAuth.connected
                    ? 'border-emerald-200 bg-[#E8F5EE]/75'
                    : 'border-blue-200 bg-blue-50/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
                      {gmailAuth.connected ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                      ) : (
                        <Mail className="h-4 w-4 text-[#2463EB] shrink-0" />
                      )}
                      {gmailAuth.connected
                        ? `Gmail Connected · ${gmailAuth.email}`
                        : 'Send Directly from Your Gmail Account (No App Password Needed)'}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {gmailAuth.connected
                        ? 'Emails and attached PDFs will be delivered directly from your Google account and logged in ERP Project Emails.'
                        : 'Sign in with Google once to send invoices, proposals, and PDF attachments straight from Gmail.'}
                    </p>
                  </div>

                  {gmailAuth.connected ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={gmailSigningIn}
                        onClick={handleGoogleSignIn}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#14263D] hover:bg-slate-50"
                      >
                        Switch Account
                      </button>
                      <button
                        type="button"
                        onClick={handleGoogleSignOut}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
                      >
                        <LogOut className="h-3 w-3" />
                        Sign out
                      </button>
                    </div>
                  ) : (
                    <div className="shrink-0">
                      <GoogleSignInButton
                        onClick={handleGoogleSignIn}
                        loading={gmailSigningIn}
                        compact
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
            // Live SMTP Server Connection Status + Inline Setup
            <div
              className={`rounded-lg border px-3.5 py-2.5 space-y-2.5 ${
                smtpStatus?.configured
                  ? 'border-emerald-200 bg-[#E8F5EE]/70'
                  : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
                    <Server
                      className={`h-3.5 w-3.5 ${
                        smtpStatus?.configured ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    />
                    {smtpLoading
                      ? 'Checking SMTP server configuration...'
                      : staticHostDetected
                      ? 'Static Frontend Mode · Direct Gmail Recommended'
                      : smtpStatus?.configured
                      ? `SMTP Ready · ${smtpStatus.host}:${smtpStatus.port} (${smtpStatus.fromEmail})`
                      : smtpHost.trim() && smtpUser.trim().includes('@') && !smtpStatus?.hasPassword
                      ? `SMTP App Password Required · ${smtpHost}:${smtpPort}`
                      : 'SMTP Server Not Configured'}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {staticHostDetected
                      ? 'This URL serves static frontend files without the Node.js Express SMTP backend (`server.ts`). Click "Open in Gmail" below to send immediately via Gmail Web, or open the Development App URL / run `npm run dev` for server-side SMTP.'
                      : smtpStatus?.configured
                      ? 'Emails and attached PDFs will be delivered via your configured SMTP relay.'
                      : smtpHost.trim() && smtpUser.trim().includes('@') && !smtpStatus?.hasPassword
                      ? `Host, port, and username (${smtpUser.trim()}) are ready. Enter the 16-character Google App Password below and click "Verify & Save SMTP" (or set SMTP_PASS in environment variables).`
                      : 'Configure your SMTP host, port, username, and password/app password to send real emails.'}
                  </p>
                </div>

                {staticHostDetected ? (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <a
                      href={buildGmailComposeUrl({
                        to: toEmail,
                        cc: ccEmails,
                        subject: renderedSubject.rendered,
                        body: renderedBody.rendered,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <Mail className="h-3 w-3 text-rose-700" />
                      Open in Gmail
                    </a>
                    {getDevelopmentBackendUrl() && (
                      <a
                        href={getDevelopmentBackendUrl()!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-[#14263D] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Live Backend
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!smtpStatus?.configured && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryMode('gmail_api');
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-[#2463EB] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                      >
                        <Mail className="h-3 w-3" />
                        Use Direct Gmail Instead
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSmtpConfigOpen(!smtpConfigOpen)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#14263D] hover:bg-slate-50"
                    >
                      {smtpConfigOpen ? (
                        <>
                          Hide SMTP Setup
                          <ChevronUp className="h-3 w-3" />
                        </>
                      ) : (
                        <>
                          {smtpStatus?.configured ? 'Edit SMTP' : 'Configure SMTP'}
                          <ChevronDown className="h-3 w-3" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {smtpSaveNotice && (
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{smtpSaveNotice}</span>
                </div>
              )}

              {smtpConfigOpen && (
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#14263D]">
                      SMTP Server Settings
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-slate-500">Presets:</span>
                      <button
                        type="button"
                        onClick={() => applySmtpPreset('gmail')}
                        className="rounded border border-slate-200 bg-[#F3F6FA] px-2 py-0.5 text-[10px] font-semibold text-[#14263D] hover:bg-slate-200"
                      >
                        Gmail (587)
                      </button>
                      <button
                        type="button"
                        onClick={() => applySmtpPreset('office365')}
                        className="rounded border border-slate-200 bg-[#F3F6FA] px-2 py-0.5 text-[10px] font-semibold text-[#14263D] hover:bg-slate-200"
                      >
                        Outlook / 365 (587)
                      </button>
                      <button
                        type="button"
                        onClick={() => applySmtpPreset('zoho')}
                        className="rounded border border-slate-200 bg-[#F3F6FA] px-2 py-0.5 text-[10px] font-semibold text-[#14263D] hover:bg-slate-200"
                      >
                        Zoho (465 SSL)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        SMTP Host
                      </label>
                      <input
                        type="text"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="smtp.gmail.com"
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        Port
                      </label>
                      <input
                        type="number"
                        value={smtpPort}
                        onChange={(e) => {
                          const p = Number(e.target.value) || 587;
                          setSmtpPort(p);
                          setSmtpSecure(p === 465);
                        }}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        Security
                      </label>
                      <select
                        value={smtpSecure ? 'ssl' : 'starttls'}
                        onChange={(e) => setSmtpSecure(e.target.value === 'ssl')}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="starttls">STARTTLS (Port 587)</option>
                        <option value="ssl">SSL / TLS (Port 465)</option>
                      </select>
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        SMTP Username / Email
                      </label>
                      <input
                        type="email"
                        name="smtp_username_email"
                        autoComplete="off"
                        data-lpignore="true"
                        value={smtpUser}
                        onChange={(e) => {
                          setSmtpUser(e.target.value);
                          if (!smtpFromEmail || smtpFromEmail === smtpUser) {
                            setSmtpFromEmail(e.target.value);
                          }
                        }}
                        placeholder={DEFAULT_SENDING_EMAIL}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                      {/^\d+$/.test(smtpUser.trim()) && (
                        <p className="mt-1 text-[10px] text-rose-600">
                          Replace &quot;{smtpUser.trim()}&quot; with your full email address (e.g. {DEFAULT_SENDING_EMAIL}).
                        </p>
                      )}
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        SMTP Password / App Password
                      </label>
                      <div className="relative">
                        <input
                          type={showSmtpPass ? 'text' : 'password'}
                          name="smtp_app_password"
                          autoComplete="new-password"
                          data-lpignore="true"
                          value={smtpPass}
                          onChange={(e) => setSmtpPass(e.target.value)}
                          placeholder={
                            smtpStatus?.hasPassword ? '•••••••• (saved on server)' : '16-char Google App Password'
                          }
                          className="w-full rounded-md border border-slate-300 pl-2.5 pr-8 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSmtpPass((v) => !v)}
                          title={showSmtpPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          {showSmtpPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        Sender Name
                      </label>
                      <input
                        type="text"
                        value={smtpFromName}
                        onChange={(e) => setSmtpFromName(e.target.value)}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-medium text-slate-600 mb-1">
                        From Email Address
                      </label>
                      <input
                        type="email"
                        value={smtpFromEmail}
                        onChange={(e) => setSmtpFromEmail(e.target.value)}
                        placeholder={DEFAULT_SENDING_EMAIL}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-slate-500">
                      For Gmail SMTP, enable 2-Step Verification and generate a 16-character App Password at{' '}
                      <a
                        href="https://myaccount.google.com/apppasswords"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#2463EB] underline hover:text-blue-800"
                      >
                        myaccount.google.com/apppasswords
                      </a>
                      .
                    </span>
                    <button
                      type="button"
                      disabled={smtpSaving}
                      onClick={handleSaveVerifySmtp}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#14263D] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {smtpSaving ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Verifying SMTP...
                        </>
                      ) : (
                        <>
                          <Check className="h-3 w-3" />
                          Verify & Save SMTP
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5 flex-1">
                  <div className="font-medium">{errorMsg}</div>
                  {errorHint && (
                    <div className="text-[11px] text-rose-900">
                      <span className="font-semibold">Actionable Fix: </span>
                      {errorHint}
                    </div>
                  )}
                  {errorClues.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-900/90">
                      {errorClues.map((clue) => (
                        <li key={clue}>{clue}</li>
                      ))}
                    </ul>
                  )}
                  {unauthorizedDomainInfo && (
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(unauthorizedDomainInfo.hostname);
                          setCopiedDomain(true);
                          window.setTimeout(() => setCopiedDomain(false), 2500);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-mono font-semibold text-[#14263D] hover:bg-rose-50"
                      >
                        {copiedDomain ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Copied: {unauthorizedDomainInfo.hostname}
                          </>
                        ) : (
                          <>Copy Domain: {unauthorizedDomainInfo.hostname}</>
                        )}
                      </button>
                      <a
                        href={unauthorizedDomainInfo.consoleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#14263D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open Firebase Authorized Domains
                      </a>
                      <a
                        href={buildGmailComposeUrl({
                          to: toEmail,
                          cc: ccEmails,
                          subject: renderedSubject.rendered,
                          body: renderedBody.rendered,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-50"
                      >
                        <Mail className="h-3 w-3 text-rose-700" />
                        Open in Gmail Now
                      </a>
                    </div>
                  )}
                  {isStaticPreviewError && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={buildGmailComposeUrl({
                          to: toEmail,
                          cc: ccEmails,
                          subject: renderedSubject.rendered,
                          body: renderedBody.rendered,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-50"
                      >
                        <Mail className="h-3 w-3 text-rose-700" />
                        Open in Gmail
                      </a>
                      {getDevelopmentBackendUrl() && (
                        <a
                          href={getDevelopmentBackendUrl()!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#14263D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open Live Backend URL (SMTP Enabled)
                        </a>
                      )}
                      {toEmail.trim() && (
                        <a
                          href={buildMailtoFallbackHref({
                            to: toEmail,
                            cc: ccEmails,
                            subject: renderedSubject.rendered,
                            body: renderedBody.rendered,
                          })}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14263D] hover:bg-slate-50"
                        >
                          <Mail className="h-3 w-3 text-[#2463EB]" />
                          Send via Mail App (mailto:)
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  To (Recipient Email)
                </label>
                <input
                  type="text"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  CC (Optional)
                </label>
                <input
                  type="text"
                  value={ccEmails}
                  onChange={(e) => setCcEmails(e.target.value)}
                  placeholder="accounts@client.com, ops@fm-erp.in"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Subject</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-[#14263D] focus:border-[#2463EB] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-medium text-slate-600">Message Body</label>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-slate-400 mr-0.5">Placeholders:</span>
                  {(context.entityType === 'invoice'
                    ? ['{{clientName}}', '{{invoiceId}}', '{{amount}}', '{{dueDate}}', '{{senderEmail}}']
                    : context.entityType === 'proposal'
                    ? ['{{clientName}}', '{{proposalId}}', '{{amount}}', '{{validityDate}}', '{{senderEmail}}']
                    : ['{{clientName}}', '{{projectCode}}', '{{amount}}', '{{senderEmail}}', '{{date}}']
                  ).map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertPlaceholderToken(token)}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-[#2463EB]"
                    >
                      +{token}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={5}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#14263D] leading-relaxed focus:border-[#2463EB] focus:outline-none"
              />
            </div>

            {/* Attached Files Strip + ERP Virtual File System Trigger */}
            <div className="rounded-lg border border-slate-200 bg-[#F3F6FA] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
                  <Paperclip className="h-3.5 w-3.5 text-[#2463EB]" />
                  <span>Attached Snapshots ({resolvedSelectedFiles.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFsOpen(!fsOpen)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#14263D] hover:bg-slate-50"
                >
                  <HardDrive className="h-3.5 w-3.5 text-[#2463EB]" />
                  {fsOpen ? 'Hide ERP File System' : 'Attach from ERP File System'}
                </button>
              </div>

              {resolvedSelectedFiles.length === 0 ? (
                <div className="text-[11px] text-slate-500">
                  No documents attached. Click <span className="font-semibold text-[#14263D]">Attach from ERP File System</span> to pick Proposal, Invoice, or Project Report PDFs.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {resolvedSelectedFiles.map((file) => (
                    <div
                      key={file.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#2463EB] shrink-0" />
                      <span className="font-mono font-medium text-[#14263D]">{file.filename}</span>
                      <span className="text-slate-400 tabular-nums">({file.sizeLabel})</span>
                      {file.onDownload && (
                        <button
                          type="button"
                          onClick={file.onDownload}
                          title="Preview / Download PDF"
                          className="text-[#2463EB] hover:text-blue-800 p-0.5"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleFileAttachment(file.id)}
                        title="Remove attachment"
                        className="text-slate-400 hover:text-rose-600 p-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Virtual File-System Explorer */}
              {fsOpen && (
                <div className="mt-2 rounded-lg border border-slate-200 bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#14263D]">
                      <FolderOpen className="h-3.5 w-3.5 text-[#2463EB]" />
                      <span>/ERP-Vault/{activeFolder === 'ALL' ? '' : activeFolder}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {context.clientId && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={clientOnlyFilter}
                            onChange={(e) => setClientOnlyFilter(e.target.checked)}
                          />
                          <span>{context.clientName} only</span>
                        </label>
                      )}
                      <div className="relative">
                        <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={fsQuery}
                          onChange={(e) => setFsQuery(e.target.value)}
                          placeholder="Search snapshots..."
                          className="w-44 rounded-md border border-slate-300 bg-white pl-7 pr-2 py-1 text-[11px] focus:border-[#2463EB] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12">
                    <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 bg-[#F3F6FA]/50 p-2 space-y-1">
                      {(
                        [
                          { id: 'ALL', label: 'All Snapshots' },
                          { id: 'Proposals', label: '/Proposals' },
                          { id: 'Invoices', label: '/Invoices' },
                          { id: 'Project-Reports', label: '/Project-Reports' },
                        ] as const
                      ).map((dir) => {
                        const active = activeFolder === dir.id;
                        return (
                          <button
                            key={dir.id}
                            type="button"
                            onClick={() => setActiveFolder(dir.id)}
                            className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                              active
                                ? 'bg-[#2463EB] text-white'
                                : 'text-[#14263D] hover:bg-slate-200/60'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {active ? (
                                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <Folder className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                              )}
                              <span className="truncate">{dir.label}</span>
                            </span>
                            <span
                              className={`text-[10px] tabular-nums ${
                                active ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              {folderCounts[dir.id]}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="md:col-span-8 max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {visibleVaultFiles.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500">
                          No snapshot files match this folder or filter.
                        </div>
                      ) : (
                        visibleVaultFiles.map((vf) => {
                          const isAttached = selectedFileIds.includes(vf.id);
                          return (
                            <div
                              key={vf.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-[11px] hover:bg-[#F3F6FA]/70 ${
                                isAttached ? 'bg-blue-50/40' : ''
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <FileText className="h-3.5 w-3.5 text-[#2463EB] shrink-0" />
                                  <span className="font-mono font-semibold text-[#14263D] truncate">
                                    {vf.filename}
                                  </span>
                                  <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                                    {formatFileBytes(vf.sizeBytes)}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[10px] text-slate-500 truncate">
                                  {vf.clientName} · {vf.versionLabel} · {vf.note}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={vf.buildPdf}
                                  title="Download PDF copy"
                                  className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:text-[#2463EB]"
                                >
                                  <Download className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleFileAttachment(vf.id)}
                                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                                    isAttached
                                      ? 'bg-[#E8F5EE] text-emerald-800 border border-emerald-200'
                                      : 'bg-[#14263D] text-white hover:bg-slate-800'
                                  }`}
                                >
                                  {isAttached ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      Attached
                                    </>
                                  ) : (
                                    'Attach'
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="text-[11px] text-slate-500">
                Sending From:{' '}
                <span className="font-mono font-medium text-slate-700">
                  {activeSendingName} &lt;{activeSendingEmail}&gt;
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleOpenPreview}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#2463EB] hover:bg-blue-100"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </button>
                {((!smtpStatus?.configured && deliveryMode === 'smtp') ||
                  (!directStatus?.configured && deliveryMode === 'direct_api')) && (
                  <button
                    type="button"
                    onClick={handleSaveErpLogOnly}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Log in ERP Only
                  </button>
                )}
                <a
                  href={buildGmailComposeUrl({
                    to: toEmail,
                    cc: ccEmails,
                    subject: renderedSubject.rendered,
                    body: renderedBody.rendered,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                >
                  <Mail className="h-3.5 w-3.5 text-rose-700" />
                  Open in Gmail
                </a>
                {deliveryMode === 'direct_api' ? (
                  <button
                    type="submit"
                    disabled={isSending || directLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Review & Send Directly
                  </button>
                ) : deliveryMode === 'gmail_api' ? (
                  gmailAuth.connected ? (
                    <button
                      type="submit"
                      disabled={isSending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Review & Send via Gmail
                    </button>
                  ) : (
                    <GoogleSignInButton
                      onClick={handleGoogleSignIn}
                      loading={gmailSigningIn}
                      compact
                    />
                  )
                ) : (
                  !staticHostDetected && (
                    <button
                      type="submit"
                      disabled={verifyingBeforeReview || smtpSaving || smtpLoading}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {verifyingBeforeReview ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Verifying SMTP...
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          Review & Send via SMTP
                        </>
                      )}
                    </button>
                  )
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
