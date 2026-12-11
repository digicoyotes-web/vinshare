import { useSyncExternalStore } from 'react';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export interface AuthSessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  photoURL?: string | null;
  provider: 'password' | 'google';
}

export interface AuthSessionState {
  authenticated: boolean;
  user: AuthSessionUser | null;
}

export interface AuthStatusDto {
  needsSetup: boolean;
  passwordConfigured: boolean;
  googleSignInAvailable: boolean;
  adminEmailHint: string;
}

// Strict in-memory bearer token & session store (never persisted in localStorage or sessionStorage).
let memoryToken: string | null = null;
let memoryState: AuthSessionState = {
  authenticated: false,
  user: null,
};

const listeners = new Set<() => void>();

function emitAuthChange(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore individual subscriber errors
    }
  });
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function getAuthHeaders(): Record<string, string> {
  return memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {};
}

export function setAuthSession(token: string, user: AuthSessionUser): void {
  memoryToken = token;
  memoryState = {
    authenticated: true,
    user,
  };
  emitAuthChange();
}

export function clearAuthSession(): void {
  memoryToken = null;
  memoryState = {
    authenticated: false,
    user: null,
  };
  emitAuthChange();
}

function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getAuthSnapshot(): AuthSessionState {
  return memoryState;
}

export function useAuthSession(): AuthSessionState {
  return useSyncExternalStore(subscribeAuth, getAuthSnapshot, getAuthSnapshot);
}

let fbApp: FirebaseApp | null = null;
let fbAuth: Auth | null = null;

function getClientFirebaseAuth(): Auth {
  if (!fbApp) {
    fbApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!fbAuth) {
    fbAuth = getAuth(fbApp);
  }
  return fbAuth;
}

export async function fetchAuthStatus(): Promise<AuthStatusDto> {
  const res = await fetch('/api/auth/status');
  const data = (await res.json().catch(() => ({}))) as Partial<AuthStatusDto> & {
    message?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Unable to verify authentication status.');
  }
  return {
    needsSetup: Boolean(data.needsSetup),
    passwordConfigured: Boolean(data.passwordConfigured),
    googleSignInAvailable: data.googleSignInAvailable !== false,
    adminEmailHint: String(data.adminEmailHint || 'rohit.sharma@fmerp.in'),
  };
}

export async function claimFirstRunAdmin(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthSessionUser> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthSessionUser;
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.message || data.error || 'Failed to initialize admin credentials.');
  }
  setAuthSession(data.token, data.user);
  return data.user;
}

export async function loginWithEmailPassword(input: {
  email: string;
  password: string;
}): Promise<AuthSessionUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthSessionUser;
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.message || data.error || 'Invalid email or password.');
  }
  setAuthSession(data.token, data.user);
  return data.user;
}

export async function loginWithGooglePopup(): Promise<AuthSessionUser> {
  const auth = getClientFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken();

  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthSessionUser;
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.message || data.error || 'Google sign-in verification failed.');
  }
  setAuthSession(data.token, data.user);
  return data.user;
}

export async function logoutErpSession(): Promise<void> {
  clearAuthSession();
  try {
    const auth = getClientFirebaseAuth();
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
  } catch {
    // Ignore Firebase sign-out cleanup error
  }
}

export async function requestSignedSitePortalToken(input: {
  projectId: string;
  projectCode: string;
}): Promise<{ token: string; expiresAt: string }> {
  const res = await fetch('/api/portal/site-token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    expiresAt?: string;
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.token) {
    throw new Error(data.message || data.error || 'Unable to generate secure site portal token.');
  }
  return {
    token: data.token,
    expiresAt: data.expiresAt || '',
  };
}

export async function verifySignedSitePortalToken(
  token: string
): Promise<{ valid: boolean; projectId?: string; projectCode?: string }> {
  const res = await fetch(`/api/portal/verify-token?token=${encodeURIComponent(token)}`, {
    headers: {
      ...getAuthHeaders(),
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    valid?: boolean;
    projectId?: string;
    projectCode?: string;
  };
  if (!res.ok || !data.valid) {
    return { valid: false };
  }
  return {
    valid: true,
    projectId: data.projectId,
    projectCode: data.projectCode,
  };
}
