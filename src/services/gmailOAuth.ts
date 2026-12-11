import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'] as const;

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (!firebaseAppInstance) {
    firebaseAppInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!firebaseAuthInstance) {
    firebaseAuthInstance = getAuth(firebaseAppInstance);
  }
  return firebaseAuthInstance;
}

function createGoogleGmailProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
}

export interface GmailAuthState {
  connected: boolean;
  needsAuth: boolean;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

// Strict in-memory token caching only (never persisted to localStorage or sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;
let authListenerInitialized = false;

type AuthStateListener = (state: GmailAuthState) => void;
const listeners = new Set<AuthStateListener>();

export function getGmailAuthState(): GmailAuthState {
  const hasSession = Boolean(cachedUser && cachedAccessToken);
  return {
    connected: hasSession,
    needsAuth: !hasSession,
    email: cachedUser?.email || null,
    displayName: cachedUser?.displayName || null,
    photoURL: cachedUser?.photoURL || null,
  };
}

function notifyListeners(): void {
  const snapshot = getGmailAuthState();
  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignore individual subscriber errors
    }
  });
}

function ensureAuthStateListener(): void {
  if (authListenerInitialized) return;
  authListenerInitialized = true;
  const auth = getFirebaseAuth();
  onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      cachedUser = user;
      if (!cachedAccessToken && !isSigningIn) {
        cachedAccessToken = null;
      }
    } else {
      cachedUser = null;
      cachedAccessToken = null;
    }
    notifyListeners();
  });
}

export function initGmailAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  ensureAuthStateListener();
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      cachedUser = user;
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedUser = null;
      cachedAccessToken = null;
      onAuthFailure?.();
    }
    notifyListeners();
  });
}

export function subscribeGmailAuth(listener: AuthStateListener): () => void {
  ensureAuthStateListener();
  listeners.add(listener);
  listener(getGmailAuthState());
  return () => {
    listeners.delete(listener);
  };
}

export class GmailUnauthorizedDomainError extends Error {
  hostname: string;
  projectId: string;
  consoleUrl: string;

  constructor(hostname: string, projectId: string) {
    const consoleUrl = `https://console.firebase.google.com/project/${projectId}/authentication/settings`;
    super(
      `Google Sign-In is blocked because "${hostname}" is not yet in your Firebase Authorized Domains list.`
    );
    this.name = 'GmailUnauthorizedDomainError';
    this.hostname = hostname;
    this.projectId = projectId;
    this.consoleUrl = consoleUrl;
  }
}

// Must be called from a direct button click / user interaction
export async function signInWithGoogleForGmail(): Promise<{
  user: User;
  accessToken: string;
}> {
  ensureAuthStateListener();
  const auth = getFirebaseAuth();
  const provider = createGoogleGmailProvider();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google sign-in completed, but Gmail send permission was not granted. Please sign in again and allow Gmail access.'
      );
    }
    cachedUser = result.user;
    cachedAccessToken = credential.accessToken;
    notifyListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const firebaseErr = err as { code?: string; message?: string };
    if (firebaseErr?.code === 'auth/unauthorized-domain') {
      const hostname =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'this domain';
      throw new GmailUnauthorizedDomainError(hostname, firebaseConfig.projectId);
    }
    if (firebaseErr?.code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before completing.');
    }
    if (firebaseErr?.code === 'auth/popup-blocked') {
      throw new Error(
        'Your browser blocked the Google sign-in popup. Please allow popups for this site and click "Sign in with Google" again.'
      );
    }
    throw new Error(firebaseErr?.message || 'Unable to sign in with Google.');
  } finally {
    isSigningIn = false;
  }
}

export async function getGmailAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export async function signOutGmail(): Promise<void> {
  const auth = getFirebaseAuth();
  await auth.signOut();
  cachedAccessToken = null;
  cachedUser = null;
  notifyListeners();
}

export interface GmailAttachmentInput {
  filename: string;
  blob: Blob;
  contentType?: string;
}

export interface SendGmailEmailInput {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  fromName?: string;
  attachments?: GmailAttachmentInput[];
}

export interface SendGmailEmailResult {
  ok: true;
  messageId: string;
  threadId?: string;
  fromEmail: string;
  provider: 'gmail.googleapis.com';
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

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return bytesToBase64(bytes);
}

export function utf8ToBase64Url(text: string): string {
  return utf8ToBase64(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function wrapBase64Lines(b64: string, lineLength = 76): string {
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += lineLength) {
    lines.push(b64.slice(i, i + lineLength));
  }
  return lines.join('\r\n');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeRfc2047Header(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${utf8ToBase64(clean)}?=`;
}

function sanitizeFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, '_').trim() || 'attachment.pdf';
}

export interface EncodedMimeAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
}

export function buildRawMimeMessage(params: {
  from?: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  attachments?: EncodedMimeAttachment[];
}): string {
  const headers: string[] = [];
  if (params.from?.trim()) {
    headers.push(`From: ${sanitizeHeaderValue(params.from)}`);
  }
  headers.push(`To: ${sanitizeHeaderValue(params.to)}`);
  if (params.cc?.trim()) {
    headers.push(`Cc: ${sanitizeHeaderValue(params.cc)}`);
  }
  headers.push(`Subject: ${encodeRfc2047Header(params.subject)}`);
  headers.push('MIME-Version: 1.0');

  const bodyB64 = wrapBase64Lines(utf8ToBase64(params.body || ''));
  const attachments = params.attachments || [];

  if (attachments.length === 0) {
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push('Content-Transfer-Encoding: base64');
    return `${headers.join('\r\n')}\r\n\r\n${bodyB64}`;
  }

  const boundary = `vinshar_erp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

  const parts: string[] = [];
  parts.push(
    [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bodyB64,
    ].join('\r\n')
  );

  for (const att of attachments) {
    const safeName = sanitizeFilename(att.filename);
    const mimeType = sanitizeHeaderValue(att.contentType || 'application/pdf');
    parts.push(
      [
        `--${boundary}`,
        `Content-Type: ${mimeType}; name="${safeName}"`,
        `Content-Disposition: attachment; filename="${safeName}"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase64Lines(att.contentBase64),
      ].join('\r\n')
    );
  }

  parts.push(`--${boundary}--`);
  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
}

export class GmailAuthExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

export async function sendEmailViaGmailApi(
  input: SendGmailEmailInput
): Promise<SendGmailEmailResult> {
  const token = await getGmailAccessToken();
  if (!token) {
    throw new GmailAuthExpiredError(
      'Your Gmail session is not active. Click "Sign in with Google" to connect your Gmail account before sending.'
    );
  }

  const encodedAttachments: EncodedMimeAttachment[] = await Promise.all(
    (input.attachments || []).map(async (att) => {
      const buffer = await att.blob.arrayBuffer();
      return {
        filename: att.filename,
        contentBase64: bytesToBase64(new Uint8Array(buffer)),
        contentType: att.contentType || att.blob.type || 'application/pdf',
      };
    })
  );

  const fromEmail = cachedUser?.email || '';
  const fromHeader =
    fromEmail && input.fromName?.trim()
      ? `${encodeRfc2047Header(input.fromName)} <${fromEmail}>`
      : fromEmail || undefined;

  const mimeMessage = buildRawMimeMessage({
    from: fromHeader,
    to: input.to,
    cc: input.cc,
    subject: input.subject,
    body: input.body,
    attachments: encodedAttachments,
  });

  const raw = utf8ToBase64Url(mimeMessage);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    id?: string;
    threadId?: string;
    error?: { code?: number; message?: string; status?: string };
  };

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      cachedAccessToken = null;
      notifyListeners();
      throw new GmailAuthExpiredError(
        payload?.error?.message ||
          'Gmail authorization expired or was revoked. Please click "Sign in with Google" again to reconnect.'
      );
    }
    throw new Error(
      payload?.error?.message || `Gmail could not send this email (HTTP ${res.status}).`
    );
  }

  return {
    ok: true,
    messageId: payload.id || `gmail-${Date.now().toString(36)}`,
    threadId: payload.threadId,
    fromEmail: fromEmail || 'Connected Gmail Account',
    provider: 'gmail.googleapis.com',
  };
}
