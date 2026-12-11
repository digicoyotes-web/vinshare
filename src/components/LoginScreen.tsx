import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  claimFirstRunAdmin,
  fetchAuthStatus,
  loginWithEmailPassword,
  loginWithGooglePopup,
  type AuthStatusDto,
} from '../services/authApi';
import { GoogleSignInButton } from './GoogleSignInButton';

interface LoginScreenProps {
  pendingSitePortalAccess?: boolean;
  legacyPortalBlocked?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  pendingSitePortalAccess = false,
  legacyPortalBlocked = false,
}) => {
  const [status, setStatus] = useState<AuthStatusDto | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [name, setName] = useState('Rohit Sharma');
  const [email, setEmail] = useState('rohit.sharma@fmerp.in');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (!active) return;
        setStatus(res);
        if (res.adminEmailHint) {
          setEmail(res.adminEmailHint);
        }
      })
      .catch(() => {
        if (!active) return;
        setStatus({
          needsSetup: false,
          passwordConfigured: true,
          googleSignInAvailable: true,
          adminEmailHint: 'rohit.sharma@fmerp.in',
        });
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    if (status?.needsSetup) {
      if (password.length < 8) {
        setErrorMessage('Please choose an admin password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match. Please re-enter to confirm.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (status?.needsSetup) {
        await claimFirstRunAdmin({
          name: name.trim() || 'Super Admin',
          email: trimmedEmail,
          password,
        });
      } else {
        await loginWithEmailPassword({
          email: trimmedEmail,
          password,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setGoogleSubmitting(true);
    try {
      await loginWithGooglePopup();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google Sign-In could not be completed. Please try again.';
      if (!msg.toLowerCase().includes('popup-closed-by-user')) {
        setErrorMessage(msg);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const isSetupMode = Boolean(status?.needsSetup);

  return (
    <div className="min-h-screen bg-[#0F1E32] flex flex-col justify-center px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 rounded-xl bg-white px-5 py-3 shadow-md border border-slate-200/80">
            <img
              src="/assets/aistudio/vinsharelogo_e0a967bd.png"
              alt="Vinshar Integrated Services Pvt. Ltd."
              width={210}
              height={48}
              loading="eager"
              decoding="async"
              className="h-11 w-auto object-contain"
            />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Facility Management ERP
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            Authorized personnel sign-in for commercial, billing &amp; site operations
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xl">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-[#14263D]">
                {isSetupMode ? 'Initialize Super Admin Access' : 'Sign in to Vinshar ERP'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isSetupMode
                  ? 'Set your first-run admin password to lock down this workspace.'
                  : 'All client ledgers, contracts, and APIs require verified sign-in.'}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-[#2463EB] shrink-0">
              {isSetupMode ? <KeyRound className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </div>
          </div>

          {pendingSitePortalAccess && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-[#14263D]">
              <QrCode className="h-4 w-4 text-[#2463EB] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Site Field Portal Link Detected</div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Sign in to verify your signed site token and open the assigned handover checklist.
                </p>
              </div>
            </div>
          )}

          {legacyPortalBlocked && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Unsigned Site Link Blocked</div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Direct project-code links are disabled for security. Sign in and generate a signed QR token from the Dashboard.
                </p>
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {loadingStatus ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Checking workspace security policy...
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {isSetupMode && (
                  <div>
                    <label
                      htmlFor="erp-setup-name"
                      className="block text-xs font-semibold text-[#14263D] mb-1.5"
                    >
                      Administrator Name
                    </label>
                    <div className="relative">
                      <UserIcon className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="erp-setup-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Rohit Sharma"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="erp-login-email"
                    className="block text-xs font-semibold text-[#14263D] mb-1.5"
                  >
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="erp-login-email"
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="rohit.sharma@fmerp.in"
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="erp-login-password"
                    className="block text-xs font-semibold text-[#14263D] mb-1.5"
                  >
                    {isSetupMode ? 'Create Admin Password (min. 8 characters)' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="erp-login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={isSetupMode ? 8 : 1}
                      autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isSetupMode ? 'Choose a strong password' : 'Enter your ERP password'}
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-10 py-2.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {isSetupMode && (
                  <div>
                    <label
                      htmlFor="erp-setup-confirm"
                      className="block text-xs font-semibold text-[#14263D] mb-1.5"
                    >
                      Confirm Admin Password
                    </label>
                    <div className="relative">
                      <ShieldCheck className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="erp-setup-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || googleSubmitting}
                  className="w-full rounded-lg bg-[#14263D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E3A5F] transition-colors disabled:opacity-60"
                >
                  {submitting
                    ? isSetupMode
                      ? 'Saving Admin Credentials...'
                      : 'Verifying Credentials...'
                    : isSetupMode
                      ? 'Set Admin Password & Enter ERP'
                      : 'Sign In'}
                </button>
              </form>

              {status?.googleSignInAvailable && (
                <>
                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span className="text-[11px] font-medium text-slate-400">or</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <div className="flex justify-center">
                    <GoogleSignInButton
                      onClick={handleGoogleLogin}
                      loading={googleSubmitting}
                      disabled={submitting}
                      label="Sign in with Google"
                      fullWidth
                    />
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>Protected session · In-memory bearer token · API auth enforced</span>
        </div>
      </div>
    </div>
  );
};
