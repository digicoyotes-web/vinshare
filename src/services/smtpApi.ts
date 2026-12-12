import { getAuthHeaders } from './authApi';
import { classifySmtpErrorToPlainEnglish } from './smtp';
import { publishSmtpFailureNotification } from './smtpNotifications';

export interface SmtpEnvDiagnostics {
  detectedVars: string[];
  issues: string[];
  parsedHost: string;
  parsedPort: number;
  parsedUser: string;
  hasEnvPassword: boolean;
}

export interface SmtpStatusDto {
  configured: boolean;
  source: 'env' | 'runtime';
  host: string;
  port: number;
  secure: boolean;
  user: string;
  hasPassword: boolean;
  fromName: string;
  fromEmail: string;
  envDiagnostics?: SmtpEnvDiagnostics;
}

export interface SmtpConfigInput {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass?: string;
  fromName: string;
  fromEmail: string;
  verify?: boolean;
}

export interface SmtpAttachmentInput {
  filename: string;
  blob: Blob;
  contentType?: string;
}

export interface SendSmtpEmailInput {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  replyTo?: string;
  attachments?: SmtpAttachmentInput[];
}

export interface SendSmtpEmailResult {
  ok: true;
  messageId: string;
  accepted: string[];
  rejected: string[];
  response: string;
  fromEmail: string;
  smtpHost: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

async function readJsonPayload(res: Response): Promise<{
  data: Record<string, unknown>;
  nonJsonDetail?: string;
}> {
  const rawText = await res.text();
  if (!rawText) {
    return { data: {} };
  }
  try {
    const parsed = JSON.parse(rawText);
    return {
      data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {},
    };
  } catch {
    const preview = rawText
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    return {
      data: {},
      nonJsonDetail: `Server returned HTTP ${res.status}${res.statusText ? ` (${res.statusText})` : ''}${preview ? `: ${preview}` : ' with an empty/non-JSON body.'}`,
    };
  }
}

export function getDevelopmentBackendUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const { hostname, href } = window.location;
  if (hostname.startsWith('ais-pre-')) {
    return href.replace('://ais-pre-', '://ais-dev-');
  }
  return null;
}

export function buildMailtoFallbackHref(params: {
  to: string;
  cc?: string;
  subject: string;
  body: string;
}): string {
  const qs = new URLSearchParams();
  if (params.cc?.trim()) qs.set('cc', params.cc.trim());
  if (params.subject.trim()) qs.set('subject', params.subject.trim());
  if (params.body.trim()) qs.set('body', params.body.trim());
  const query = qs.toString();
  return `mailto:${encodeURIComponent(params.to.trim())}${query ? `?${query}` : ''}`;
}

export const DEFAULT_SENDING_EMAIL = 'digicoyotes@gmail.com';

export interface RenderedEmailTemplateResult {
  rendered: string;
  replacedKeys: string[];
  unresolvedKeys: string[];
}

export function renderEmailTemplate(
  template: string,
  variables: Record<string, string>
): RenderedEmailTemplateResult {
  const normalizedMap = new Map<string, string>();
  for (const [key, value] of Object.entries(variables)) {
    normalizedMap.set(key.trim().toLowerCase(), value);
  }

  const replaced = new Set<string>();
  const unresolved = new Set<string>();

  let out = (template || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    const k = key.trim().toLowerCase();
    if (normalizedMap.has(k)) {
      replaced.add(key.trim());
      return normalizedMap.get(k) ?? '';
    }
    unresolved.add(key.trim());
    return match;
  });

  out = out.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (match, key: string) => {
    const k = key.trim().toLowerCase();
    if (normalizedMap.has(k)) {
      replaced.add(key.trim());
      return normalizedMap.get(k) ?? '';
    }
    return match;
  });

  out = out.replace(/\[([A-Z0-9_]{3,})\]/g, (match, key: string) => {
    const k = key.trim().toLowerCase();
    if (normalizedMap.has(k)) {
      replaced.add(key.trim());
      return normalizedMap.get(k) ?? '';
    }
    return match;
  });

  return {
    rendered: out,
    replacedKeys: Array.from(replaced),
    unresolvedKeys: Array.from(unresolved),
  };
}

export function buildGmailComposeUrl(params: {
  to: string;
  cc?: string;
  subject: string;
  body: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('fs', '1');
  if (params.to?.trim()) qs.set('to', params.to.trim());
  if (params.subject?.trim()) qs.set('su', params.subject.trim());
  const cleanBody = (params.body || '').trim();
  if (cleanBody) {
    qs.set('body', cleanBody.length > 1400 ? `${cleanBody.slice(0, 1397)}...` : cleanBody);
  }
  if (params.cc?.trim()) qs.set('cc', params.cc.trim());
  qs.set('tf', 'cm');
  return `https://mail.google.com/mail/u/0/?${qs.toString()}`;
}

export async function fetchSmtpStatus(): Promise<SmtpStatusDto> {
  const res = await fetch('/api/email/smtp-status', {
    headers: { ...getAuthHeaders() },
  });
  const { data, nonJsonDetail } = await readJsonPayload(res);
  if (!res.ok) {
    throw new Error(
      String(data?.message || data?.error || nonJsonDetail || `Failed to read SMTP status (HTTP ${res.status}).`)
    );
  }
  if (nonJsonDetail || typeof data?.configured !== 'boolean') {
    throw new SmtpConnectionError(
      'Backend SMTP API unavailable: this URL is serving static frontend files without the Node.js Express server.',
      {
        status: res.status || 405,
        smtpErrorCode: 'HTTP_405',
        smtpCommand: 'HTTP_RPC',
        smtpRawResponse: nonJsonDetail || 'GET /api/email/smtp-status returned HTML/non-JSON instead of Express JSON.',
        actionHint:
          'Open the Development App URL (or run `npm run dev` / `npm start` on port 3000) so `server.ts` handles `/api/email/*` and can open SMTP sockets.',
        debuggingClues: [
          'Static preview URLs (such as `ais-pre-...` Shared App URLs) serve static `dist/index.html` without `server.ts`.',
          'Use the Development App URL (`ais-dev-...`) or local Node server on port 3000 for live SMTP verification and email sending.',
        ],
      }
    );
  }
  return data as unknown as SmtpStatusDto;
}

export async function saveAndVerifySmtpConfig(
  input: SmtpConfigInput
): Promise<SmtpStatusDto & { verified?: boolean; logEntryId?: string }> {
  const normalizedPort = Number(input.port) || 587;
  const normalizedSecure =
    normalizedPort === 587 ? false : normalizedPort === 465 ? true : Boolean(input.secure);
  const res = await fetch('/api/email/smtp-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({
      ...input,
      port: normalizedPort,
      secure: normalizedSecure,
    }),
  });
  const { data, nonJsonDetail } = await readJsonPayload(res);
  if (!res.ok) {
    if (res.status === 405 && !data?.message) {
      throw new SmtpConnectionError(
        'Backend SMTP API unavailable (HTTP 405 Method Not Allowed): this URL is serving static frontend files without the Node.js Express server.',
        {
          status: 405,
          smtpErrorCode: 'HTTP_405',
          smtpCommand: 'HTTP_RPC',
          smtpRawResponse: nonJsonDetail || 'HTTP 405 Method Not Allowed on POST /api/email/smtp-config',
          actionHint:
            'Open the Development App URL (or run the full-stack server via `npm run dev` / `npm start` on port 3000) so POST /api/email/* routes can open live SMTP sockets.',
          debuggingClues: [
            'Static preview hosts (such as Shared App URLs or static CDNs) reject POST /api/email/* requests with HTTP 405.',
            'SMTP requires a running Node.js backend (`server.ts`) because web browsers cannot open raw TCP/TLS sockets directly.',
          ],
        }
      );
    }

    const message = String(
      data?.message ||
        data?.error ||
        nonJsonDetail ||
        `SMTP verification request failed with HTTP ${res.status}${res.statusText ? ` (${res.statusText})` : ''}.`
    );
    throw new SmtpConnectionError(message, {
      status: res.status,
      smtpErrorCode:
        typeof data?.smtpErrorCode === 'string'
          ? data.smtpErrorCode
          : typeof data?.error === 'string'
            ? data.error
            : `HTTP_${res.status}`,
      smtpResponseCode:
        typeof data?.smtpResponseCode === 'number' ? data.smtpResponseCode : undefined,
      smtpCommand: typeof data?.smtpCommand === 'string' ? data.smtpCommand : undefined,
      smtpRawResponse:
        typeof data?.smtpRawResponse === 'string' ? data.smtpRawResponse : nonJsonDetail,
      actionHint:
        typeof data?.actionHint === 'string'
          ? data.actionHint
          : nonJsonDetail
            ? 'Check that the ERP Node.js backend is running cleanly and inspect the SMTP Activity Log for details.'
            : undefined,
      debuggingClues: Array.isArray(data?.debuggingClues)
        ? (data.debuggingClues as string[])
        : nonJsonDetail
          ? [nonJsonDetail]
          : undefined,
      logEntryId: typeof data?.logEntryId === 'string' ? data.logEntryId : undefined,
    });
  }
  return data as unknown as SmtpStatusDto & { verified?: boolean; logEntryId?: string };
}

export interface SmtpConnectionTestResult {
  ok: boolean;
  mode?: 'full_handshake' | 'host_ping_only';
  host: string;
  port: number;
  latencyMs?: number;
  tcpPingMs?: number;
  banner?: string;
  message: string;
  smtpErrorCode?: string;
  smtpResponseCode?: number;
  smtpCommand?: string;
  smtpRawResponse?: string;
  actionHint?: string;
  debuggingClues?: string[];
  handshakeTrace?: string[];
  logEntryId?: string;
}

export class SmtpConnectionError extends Error {
  status: number;
  smtpErrorCode?: string;
  smtpResponseCode?: number;
  smtpCommand?: string;
  smtpRawResponse?: string;
  actionHint?: string;
  debuggingClues?: string[];
  failureCategory?: string;
  plainEnglishTitle?: string;
  plainEnglishExplanation?: string;
  suggestedFix?: {
    label: string;
    port: number;
    secure: boolean;
  };
  logEntryId?: string;

  constructor(
    message: string,
    details: {
      status: number;
      smtpErrorCode?: string;
      smtpResponseCode?: number;
      smtpCommand?: string;
      smtpRawResponse?: string;
      actionHint?: string;
      debuggingClues?: string[];
      failureCategory?: string;
      plainEnglishTitle?: string;
      plainEnglishExplanation?: string;
      suggestedFix?: {
        label: string;
        port: number;
        secure: boolean;
      };
      logEntryId?: string;
    }
  ) {
    super(message);
    this.name = 'SmtpConnectionError';
    this.status = details.status;
    this.smtpErrorCode = details.smtpErrorCode;
    this.smtpResponseCode = details.smtpResponseCode;
    this.smtpCommand = details.smtpCommand;
    this.smtpRawResponse = details.smtpRawResponse;
    this.actionHint = details.actionHint;
    this.debuggingClues = details.debuggingClues;
    this.failureCategory = details.failureCategory;
    this.plainEnglishTitle = details.plainEnglishTitle;
    this.plainEnglishExplanation = details.plainEnglishExplanation;
    this.suggestedFix = details.suggestedFix;
    this.logEntryId = details.logEntryId;
  }
}

export async function pingSmtpConnection(input: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass?: string;
}): Promise<SmtpConnectionTestResult> {
  const res = await fetch('/api/email/smtp-ping', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(input),
  });
  const { data, nonJsonDetail } = await readJsonPayload(res);
  if (!res.ok) {
    throw new SmtpConnectionError(
      String(
        data?.message ||
          data?.error ||
          nonJsonDetail ||
          `SMTP connection ping failed (HTTP ${res.status}).`
      ),
      {
        status: res.status,
        smtpErrorCode:
          typeof data?.smtpErrorCode === 'string'
            ? data.smtpErrorCode
            : typeof data?.error === 'string'
              ? data.error
              : undefined,
        smtpResponseCode:
          typeof data?.smtpResponseCode === 'number' ? data.smtpResponseCode : undefined,
        smtpCommand: typeof data?.smtpCommand === 'string' ? data.smtpCommand : undefined,
        smtpRawResponse:
          typeof data?.smtpRawResponse === 'string' ? data.smtpRawResponse : nonJsonDetail,
        actionHint: typeof data?.actionHint === 'string' ? data.actionHint : undefined,
        debuggingClues: Array.isArray(data?.debuggingClues)
          ? (data.debuggingClues as string[])
          : undefined,
        logEntryId: typeof data?.logEntryId === 'string' ? data.logEntryId : undefined,
      }
    );
  }
  return data as unknown as SmtpConnectionTestResult;
}

export const testSmtpConnection = pingSmtpConnection;

export interface SmtpDiagnosticStage {
  id: 'dns' | 'tcp' | 'tls' | 'auth';
  label: string;
  status: 'pass' | 'fail' | 'skipped';
  latencyMs?: number;
  detail: string;
}

export interface SmtpDiagnosticReport {
  ok: boolean;
  host: string;
  port: number;
  secure: boolean;
  resolvedIp?: string;
  banner?: string;
  tlsProtocol?: string;
  tlsCipher?: string;
  failureCategory?: string;
  plainEnglishTitle: string;
  plainEnglishExplanation: string;
  recommendedSteps: string[];
  suggestedFix?: {
    label: string;
    port: number;
    secure: boolean;
  };
  stages: SmtpDiagnosticStage[];
  trace: string[];
  logEntryId?: string;
}

export async function diagnoseSmtpConnection(input: {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
}): Promise<SmtpDiagnosticReport> {
  const host = input.host.trim();
  const port = Number(input.port) || 587;
  const secure = input.secure;

  let res: Response;
  try {
    res = await fetch('/api/email/smtp-diagnose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        host,
        port,
        secure,
        user: (input.user || '').trim(),
        pass: input.pass || undefined,
      }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      host,
      port,
      secure,
      failureCategory: 'Port Blocked',
      plainEnglishTitle: 'Backend Diagnostic Service Unreachable',
      plainEnglishExplanation: `Could not reach the ERP backend API (${msg}). Make sure the Node.js server is running on port 3000.`,
      recommendedSteps: [
        'Verify the full-stack server (`tsx server.ts` / `node server.ts`) is active.',
        'Retry the socket diagnostic once the backend is online.',
      ],
      stages: [
        { id: 'dns', label: '1. DNS Lookup', status: 'skipped', detail: 'Backend unreachable' },
        { id: 'tcp', label: '2. TCP Socket', status: 'skipped', detail: 'Backend unreachable' },
        { id: 'tls', label: '3. TLS / SSL Handshake', status: 'skipped', detail: 'Backend unreachable' },
        { id: 'auth', label: '4. SMTP Login (AUTH)', status: 'skipped', detail: 'Backend unreachable' },
      ],
      trace: [`POST /api/email/smtp-diagnose failed: ${msg}`],
    };
  }

  const { data, nonJsonDetail } = await readJsonPayload(res);

  if (res.status === 405 && !data?.plainEnglishTitle) {
    return {
      ok: false,
      host,
      port,
      secure,
      failureCategory: 'Backend Static Preview (HTTP 405)',
      plainEnglishTitle: 'Static Preview Detected (HTTP 405 Method Not Allowed)',
      plainEnglishExplanation:
        'This URL is serving static frontend files only, without the Express/Node.js backend (`server.ts`). Web browsers cannot open raw SMTP sockets directly, so POST /api/email/* returns HTTP 405 here.',
      recommendedSteps: [
        'Open the Development App URL (or run `npm run dev` / `npm start` on port 3000) where `server.ts` handles `/api/email/*`.',
        'Static-only hosts (such as `vercel.json` static builds) cannot run Nodemailer SMTP relays.',
      ],
      stages: [
        { id: 'dns', label: '1. DNS Lookup', status: 'skipped', detail: 'Requires active Node.js backend' },
        { id: 'tcp', label: '2. TCP Socket', status: 'fail', detail: 'HTTP 405 from static server' },
        { id: 'tls', label: '3. TLS / SSL Handshake', status: 'skipped', detail: 'Skipped' },
        { id: 'auth', label: '4. SMTP Login (AUTH)', status: 'skipped', detail: 'Skipped' },
      ],
      trace: [
        `POST /api/email/smtp-diagnose -> HTTP 405 Method Not Allowed`,
        nonJsonDetail || 'Static host rejected POST request to /api/email/smtp-diagnose.',
      ],
    };
  }

  if (data && Array.isArray(data.stages) && typeof data.plainEnglishTitle === 'string') {
    return data as unknown as SmtpDiagnosticReport;
  }

  return {
    ok: false,
    host,
    port,
    secure,
    failureCategory: 'Handshake Failed',
    plainEnglishTitle: `Diagnostic Error (HTTP ${res.status})`,
    plainEnglishExplanation:
      String(data?.message || data?.error || nonJsonDetail || '') ||
      `Unexpected response (HTTP ${res.status}) from SMTP diagnostic service.`,
    recommendedSteps: [
      'Confirm the ERP Node.js backend (`server.ts`) is up to date and running.',
      'Check the SMTP Activity Log for recorded handshake traces.',
    ],
    stages: [
      { id: 'dns', label: '1. DNS Lookup', status: 'skipped', detail: `HTTP ${res.status}` },
      { id: 'tcp', label: '2. TCP Socket', status: 'fail', detail: nonJsonDetail || `HTTP ${res.status}` },
      { id: 'tls', label: '3. TLS / SSL Handshake', status: 'skipped', detail: 'Skipped' },
      { id: 'auth', label: '4. SMTP Login (AUTH)', status: 'skipped', detail: 'Skipped' },
    ],
    trace: [`POST /api/email/smtp-diagnose -> HTTP ${res.status}`, nonJsonDetail || JSON.stringify(data)],
  };
}

export async function resetSmtpConfig(): Promise<SmtpStatusDto> {
  const res = await fetch('/api/email/smtp-reset', {
    method: 'POST',
    headers: { ...getAuthHeaders() },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || data?.error || 'Failed to reset SMTP configuration.');
  }
  return data as SmtpStatusDto;
}

export async function sendEmailViaSmtp(
  payload: SendSmtpEmailInput
): Promise<SendSmtpEmailResult> {
  const encodedAttachments = await Promise.all(
    (payload.attachments || []).map(async (att) => ({
      filename: att.filename,
      contentBase64: await blobToBase64(att.blob),
      contentType: att.contentType || att.blob.type || 'application/pdf',
    }))
  );

  let res: Response;
  try {
    res = await fetch('/api/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        to: payload.to,
        cc: payload.cc || '',
        subject: payload.subject,
        body: payload.body,
        replyTo: payload.replyTo || '',
        attachments: encodedAttachments,
      }),
    });
  } catch (networkErr) {
    const errMsg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    const diag = classifySmtpErrorToPlainEnglish({
      errorCode: 'ECONNECTION',
      rawResponse: errMsg,
      fallbackMessage: `Unable to reach the SMTP dispatch server (${errMsg}).`,
    });
    publishSmtpFailureNotification({
      eventType: 'Send Email',
      to: payload.to,
      subject: payload.subject,
      failureCategory: diag.failureCategory,
      plainEnglishTitle: 'Email Dispatch Connection Lost',
      plainEnglishExplanation: diag.plainEnglishExplanation,
      actionHint: diag.actionHint,
      debuggingClues: diag.debuggingClues,
      smtpErrorCode: 'NETWORK_ERROR',
    });
    throw new SmtpConnectionError(diag.plainEnglishExplanation, {
      status: 0,
      smtpErrorCode: 'NETWORK_ERROR',
      smtpRawResponse: errMsg,
      actionHint: diag.actionHint,
      debuggingClues: diag.debuggingClues,
      failureCategory: diag.failureCategory,
      plainEnglishTitle: 'Email Dispatch Connection Lost',
      plainEnglishExplanation: diag.plainEnglishExplanation,
    });
  }

  const { data, nonJsonDetail } = await readJsonPayload(res);
  if (!res.ok) {
    const rawCode =
      typeof data?.smtpErrorCode === 'string'
        ? data.smtpErrorCode
        : typeof data?.error === 'string'
          ? data.error
          : res.status === 405
            ? 'HTTP_405'
            : `HTTP_${res.status}`;
    const host = typeof data?.smtpHost === 'string' ? data.smtpHost : undefined;
    const port = typeof data?.smtpPort === 'number' ? data.smtpPort : undefined;
    const responseCode =
      typeof data?.smtpResponseCode === 'number' ? data.smtpResponseCode : undefined;
    const command = typeof data?.smtpCommand === 'string' ? data.smtpCommand : undefined;
    const rawResponse =
      typeof data?.smtpRawResponse === 'string' ? data.smtpRawResponse : nonJsonDetail;

    const fallbackDiag = classifySmtpErrorToPlainEnglish({
      host,
      port,
      secure: port === 465,
      errorCode: rawCode,
      responseCode,
      command,
      rawResponse,
      fallbackMessage:
        (typeof data?.message === 'string' && data.message) ||
        (typeof data?.error === 'string' && data.error) ||
        nonJsonDetail ||
        `SMTP email dispatch failed (HTTP ${res.status}).`,
    });

    const plainEnglishTitle =
      typeof data?.plainEnglishTitle === 'string'
        ? data.plainEnglishTitle
        : fallbackDiag.plainEnglishTitle;
    const plainEnglishExplanation =
      typeof data?.plainEnglishExplanation === 'string'
        ? data.plainEnglishExplanation
        : fallbackDiag.plainEnglishExplanation;
    const failureCategory =
      typeof data?.failureCategory === 'string'
        ? data.failureCategory
        : fallbackDiag.failureCategory;
    const actionHint =
      typeof data?.actionHint === 'string' ? data.actionHint : fallbackDiag.actionHint;
    const debuggingClues = Array.isArray(data?.debuggingClues)
      ? (data.debuggingClues as string[])
      : fallbackDiag.debuggingClues;
    const suggestedFix =
      data?.suggestedFix && typeof data.suggestedFix === 'object'
        ? (data.suggestedFix as { label: string; port: number; secure: boolean })
        : fallbackDiag.suggestedFix;
    const logEntryId =
      typeof data?.logEntryId === 'string' ? data.logEntryId : undefined;

    publishSmtpFailureNotification({
      logEntryId,
      eventType: 'Send Email',
      to: payload.to,
      subject: payload.subject,
      smtpHost: host,
      smtpPort: port,
      failureCategory,
      plainEnglishTitle,
      plainEnglishExplanation,
      actionHint,
      debuggingClues,
      suggestedFix,
      smtpErrorCode: rawCode,
      smtpResponseCode: responseCode,
    });

    throw new SmtpConnectionError(plainEnglishExplanation, {
      status: res.status,
      smtpErrorCode: rawCode,
      smtpResponseCode: responseCode,
      smtpCommand: command,
      smtpRawResponse: rawResponse,
      actionHint,
      debuggingClues,
      failureCategory,
      plainEnglishTitle,
      plainEnglishExplanation,
      suggestedFix,
      logEntryId,
    });
  }
  return data as unknown as SendSmtpEmailResult;
}

export interface SmtpActivityLogEntry {
  id: string;
  eventType?: 'Send Email' | 'SMTP Verify' | 'Connection Test';
  to: string;
  cc?: string;
  from: string;
  subject: string;
  status: 'Sent' | 'Failed';
  messageId?: string;
  smtpHost?: string;
  smtpPort?: number;
  response?: string;
  errorMessage?: string;
  smtpErrorCode?: string;
  smtpResponseCode?: number;
  smtpCommand?: string;
  smtpRawResponse?: string;
  actionHint?: string;
  debuggingClues?: string[];
  handshakeTrace?: string[];
  attachmentCount: number;
  timestamp: string;
}

export interface SmtpDailyMetric {
  date: string;
  label: string;
  sent: number;
  failed: number;
  total: number;
}

export interface SmtpMetrics30Days {
  total30Days: number;
  sentCount: number;
  failedCount: number;
  successRatePct: number;
  withAttachmentsCount: number;
  dailySeries: SmtpDailyMetric[];
}

export interface SmtpLogsResponse {
  logs: SmtpActivityLogEntry[];
  metrics: SmtpMetrics30Days;
}

export function buildEmptySmtpMetrics30Days(): SmtpMetrics30Days {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthNames = [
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
  ];
  const dailySeries: SmtpDailyMetric[] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    dailySeries.push({
      date: `${y}-${m}-${day}`,
      label: `${monthNames[d.getMonth()]} ${d.getDate()}`,
      sent: 0,
      failed: 0,
      total: 0,
    });
  }
  return {
    total30Days: 0,
    sentCount: 0,
    failedCount: 0,
    successRatePct: 0,
    withAttachmentsCount: 0,
    dailySeries,
  };
}

export async function fetchSmtpLogs(): Promise<SmtpLogsResponse> {
  const res = await fetch('/api/email/smtp-logs', {
    headers: { ...getAuthHeaders() },
  });
  const data = (await res.json().catch(() => ({}))) as {
    logs?: SmtpActivityLogEntry[];
    metrics?: SmtpMetrics30Days;
    message?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data?.message || data?.error || 'Failed to load SMTP activity logs.');
  }
  return {
    logs: Array.isArray(data.logs) ? data.logs : [],
    metrics: data.metrics && Array.isArray(data.metrics.dailySeries)
      ? data.metrics
      : buildEmptySmtpMetrics30Days(),
  };
}

export interface DirectMailStatusDto {
  configured: boolean;
  provider: 'gmail_rest' | 'brevo' | 'resend' | 'smtp_app_password' | 'none';
  providerLabel: string;
  fromEmail: string;
  fromName: string;
  statusError?: 'unauthorized' | 'static_host' | 'server_error';
  errorMessage?: string;
}

export async function fetchDirectMailStatus(): Promise<DirectMailStatusDto> {
  try {
    const res = await fetch('/api/email/direct-status', {
      headers: { ...getAuthHeaders() },
    });
    const data = (await res.json().catch(() => ({}))) as Partial<DirectMailStatusDto> & {
      message?: string;
      error?: string;
    };

    if (res.status === 401) {
      return {
        configured: false,
        provider: 'none',
        providerLabel: 'Session Expired',
        fromEmail: DEFAULT_SENDING_EMAIL,
        fromName: 'Vinshar Facility Management ERP',
        statusError: 'unauthorized',
        errorMessage:
          data.message || 'Your ERP session expired or refreshed on the server. Please sign out and sign back in.',
      };
    }

    if (res.status === 404 || res.status === 405) {
      return {
        configured: false,
        provider: 'none',
        providerLabel: 'Static Preview Host',
        fromEmail: DEFAULT_SENDING_EMAIL,
        fromName: 'Vinshar Facility Management ERP',
        statusError: 'static_host',
        errorMessage:
          'This URL is a static preview without a live backend API. Open your deployed Vercel site to send emails.',
      };
    }

    if (!res.ok || typeof data.configured !== 'boolean') {
      return {
        configured: false,
        provider: 'none',
        providerLabel: 'Server Error',
        fromEmail: DEFAULT_SENDING_EMAIL,
        fromName: 'Vinshar Facility Management ERP',
        statusError: 'server_error',
        errorMessage:
          data.message || data.error || `Could not check server Direct Mail status (HTTP ${res.status}).`,
      };
    }

    return {
      configured: data.configured,
      provider: data.provider || 'none',
      providerLabel: data.providerLabel || 'Direct HTTPS Mail',
      fromEmail: data.fromEmail || DEFAULT_SENDING_EMAIL,
      fromName: data.fromName || 'Vinshar Facility Management ERP',
    };
  } catch (err) {
    return {
      configured: false,
      provider: 'none',
      providerLabel: 'Connection Failed',
      fromEmail: DEFAULT_SENDING_EMAIL,
      fromName: 'Vinshar Facility Management ERP',
      statusError: 'server_error',
      errorMessage:
        err instanceof Error ? err.message : 'Unable to reach the ERP mail backend.',
    };
  }
}

export async function sendEmailViaDirectApi(
  payload: SendSmtpEmailInput
): Promise<{ ok: true; messageId: string; fromEmail: string; provider: string }> {
  const encodedAttachments = await Promise.all(
    (payload.attachments || []).map(async (att) => ({
      filename: att.filename,
      contentBase64: await blobToBase64(att.blob),
      contentType: att.contentType || att.blob.type || 'application/pdf',
    }))
  );

  const res = await fetch('/api/email/direct-send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({
      to: payload.to,
      cc: payload.cc || '',
      subject: payload.subject,
      body: payload.body,
      attachments: encodedAttachments,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    messageId?: string;
    fromEmail?: string;
    provider?: string;
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.message || data.error || `Direct email dispatch failed (HTTP ${res.status}).`);
  }
  return {
    ok: true,
    messageId: data.messageId || `direct-${Date.now()}`,
    fromEmail: data.fromEmail || DEFAULT_SENDING_EMAIL,
    provider: data.provider || 'Direct HTTPS Mail',
  };
}



