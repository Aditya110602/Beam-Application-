'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { BEAMOPTICS_COMPANY_PROFILE, loginSchema, type LoginInput } from '@orgflow/shared';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { apiLogin, LoginRateLimitError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

function getPostAuthPath(roleCode: string) {
  return roleCode === 'CEO' ? '/modules/ceo-dashboard' : '/launcher';
}

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, mustEnroll2fa, setAuthSession } = useAuth();
  const [requiresTotpStep, setRequiresTotpStep] = useState(false);
  const [requiresTotpSetup, setRequiresTotpSetup] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);

  const {
    register,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (!isLoading && user) {
      router.replace(mustEnroll2fa ? '/settings/security' : getPostAuthPath(user.primaryRoleCode));
    }
  }, [isLoading, user, mustEnroll2fa, router]);

  useEffect(() => {
    if (retryAfterSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setRetryAfterSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfterSeconds]);

  const onSubmit = async (values: LoginInput, resendSetup = false) => {
    if (retryAfterSeconds > 0) return;
    setErrorMsg(null);

    if (
      requiresTotpStep &&
      !resendSetup &&
      !/^\d{6}$/.test(values.totpCode ?? '')
    ) {
      setErrorMsg('Enter the 6-digit code from your Authenticator app.');
      return;
    }

    try {
      const res = await apiLogin(
        requiresTotpStep && !resendSetup
          ? values
          : { ...values, totpCode: undefined },
      );
      if (res.requiresTotpSetup) {
        setRequiresTotpStep(true);
        setRequiresTotpSetup(true);
        return;
      }
      if (res.requiresTotp) {
        setRequiresTotpStep(true);
        setRequiresTotpSetup(false);
        return;
      }
      if (res.user && res.accessToken) {
        setAuthSession(
          res.accessToken,
          res.user,
          Boolean(res.mustEnroll2fa),
        );
        router.push(
          res.mustEnroll2fa ? '/settings/security' : getPostAuthPath(res.user.primaryRoleCode),
        );
      }
    } catch (err) {
      if (err instanceof LoginRateLimitError) {
        setRetryAfterSeconds(err.retryAfterSeconds);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
      }
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-slate-200 dark:bg-slate-900 dark:border-slate-800">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-xl bg-brand-600 text-white flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {BEAMOPTICS_COMPANY_PROFILE.shortName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {BEAMOPTICS_COMPANY_PROFILE.legalName}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit((values) => onSubmit(values))} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Work Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              placeholder="name@beamoptics.in"
              {...register('email')}
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-brand-600 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              {...register('password')}
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
            )}
          </div>

          {requiresTotpStep && (
            <div>
              <label
                htmlFor="totpCode"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Authenticator 2FA Code
              </label>
              <input
                id="totpCode"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                autoFocus
                placeholder="6-digit code from your Authenticator app"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tracking-widest focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                {...register('totpCode', {
                  setValueAs: (value: string) => value.replace(/\D/g, '').slice(0, 6),
                })}
              />
              {errors.totpCode && (
                <p className="mt-1 text-xs text-red-600">{errors.totpCode.message}</p>
              )}
              <p className="mt-1 text-xs text-slate-500">
                {requiresTotpSetup
                  ? 'Your unique setup key was emailed to your account. Add it to Authenticator, then enter the generated code.'
                  : 'Enter the current 6-digit code from your Authenticator app.'}
              </p>
              {requiresTotpSetup && (
                <button
                  type="button"
                  onClick={handleSubmit((values) => onSubmit(values, true))}
                  className="mt-2 text-xs font-medium text-brand-600 hover:underline"
                >
                  Resend Authenticator setup email
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300">
              {errorMsg}
              {retryAfterSeconds > 0 && ` Try again in ${retryAfterSeconds} seconds.`}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || retryAfterSeconds > 0}
            className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {isSubmitting
              ? 'Signing in...'
              : retryAfterSeconds > 0
                ? `Try again in ${retryAfterSeconds}s`
              : requiresTotpSetup
                ? 'Verify & Enable Authenticator'
                : requiresTotpStep
                  ? 'Verify 2FA & Sign In'
                  : 'Continue'}
          </button>
        </form>
      </div>
    </main>
  );
}
