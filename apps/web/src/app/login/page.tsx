'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { BEAMOPTICS_COMPANY_PROFILE, loginSchema, type LoginInput } from '@orgflow/shared';
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { apiLogin, LoginRateLimitError, waitForApiAvailability } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

function getPostAuthPath(roleCode: string) {
  return roleCode === 'CEO' ? '/modules/ceo-dashboard' : '/launcher';
}

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, mustEnroll2fa, setAuthSession } = useAuth();
  const [requiresTotpStep, setRequiresTotpStep] = useState(false);
  const [requiresTotpSetup, setRequiresTotpSetup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const [isWaking, setIsWaking] = useState(false);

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

    if (requiresTotpStep && !resendSetup && !/^\d{6}$/.test(values.totpCode ?? '')) {
      setErrorMsg('Enter the six-digit code from your Authenticator app.');
      return;
    }

    try {
      setIsWaking(true);
      await waitForApiAvailability();
      setIsWaking(false);
      const res = await apiLogin(
        requiresTotpStep && !resendSetup ? values : { ...values, totpCode: undefined },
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
        setAuthSession(res.accessToken, res.user, Boolean(res.mustEnroll2fa));
        router.push(
          res.mustEnroll2fa ? '/settings/security' : getPostAuthPath(res.user.primaryRoleCode),
        );
      }
    } catch (err) {
      if (err instanceof LoginRateLimitError) {
        setRetryAfterSeconds(err.retryAfterSeconds);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
      }
    } finally {
      setIsWaking(false);
    }
  };

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 px-6 dark:bg-slate-950">
        <div className="flex items-center gap-3 text-sm text-slate-500" role="status">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
          Checking your session...
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950">
      <div className="mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden overflow-hidden bg-slate-950 px-12 py-10 text-white lg:flex lg:flex-col xl:px-20">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_25%,rgba(79,70,229,0.34),transparent_34%),radial-gradient(circle_at_5%_90%,rgba(14,165,233,0.16),transparent_32%)]" />
          <div className="absolute -right-32 top-28 h-[28rem] w-[28rem] rounded-full border border-white/[0.08]" />
          <div className="absolute -right-20 top-40 h-[24rem] w-[24rem] rounded-full border border-white/[0.08]" />
          <div className="absolute -right-8 top-52 h-[20rem] w-[20rem] rounded-full border border-white/[0.08]" />

          <div className="relative flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-slate-950 shadow-lg shadow-indigo-950/30">
              <span className="text-lg font-bold tracking-tight">B</span>
            </div>
            <div>
              <p className="text-sm font-semibold tracking-wide">{BEAMOPTICS_COMPANY_PROFILE.shortName}</p>
              <p className="mt-0.5 text-xs text-slate-400">Enterprise workspace</p>
            </div>
          </div>

          <div className="relative my-auto max-w-xl py-20">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-2 text-xs text-slate-300">
              <ShieldCheck className="h-4 w-4 text-indigo-300" />
              Secure access for your team
            </div>
            <h2 className="max-w-lg text-4xl font-semibold leading-[1.12] tracking-tight xl:text-5xl">
              Your work, connected and ready.
            </h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-slate-400">
              Sign in to reach your BeamOptics workspace, team operations, and connected business tools.
            </p>

            <div className="mt-10 grid max-w-lg grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4">
                <div className="mb-3 grid h-8 w-8 place-items-center rounded-xl bg-indigo-400/10 text-indigo-200">
                  <LockKeyhole className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-slate-200">Protected sign-in</p>
                <p className="mt-1 text-[11px] leading-5 text-slate-500">Password and Authenticator verification</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4">
                <div className="mb-3 grid h-8 w-8 place-items-center rounded-xl bg-sky-400/10 text-sky-200">
                  <ArrowRight className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-slate-200">Connected workflows</p>
                <p className="mt-1 text-[11px] leading-5 text-slate-500">One place for your workspaces and tools</p>
              </div>
            </div>
          </div>

          <div className="relative border-t border-white/10 pt-5 text-xs text-slate-500">
            {BEAMOPTICS_COMPANY_PROFILE.legalName}
          </div>
        </section>

        <section className="flex min-h-screen flex-col justify-center px-5 py-8 sm:px-10 lg:px-12 xl:px-20">
          <div className="mx-auto w-full max-w-[430px]">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-indigo-900/15">
                <span className="text-lg font-bold tracking-tight">B</span>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {BEAMOPTICS_COMPANY_PROFILE.shortName}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Enterprise workspace</p>
              </div>
            </div>

            <div className="rounded-[28px] border border-slate-200/80 bg-white p-6 shadow-[0_24px_80px_-38px_rgba(15,23,42,0.24)] sm:p-9 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/25">
              <div className="mb-7">
                <div className="mb-5 grid h-11 w-11 place-items-center rounded-2xl bg-indigo-50 text-brand-600 dark:bg-indigo-400/10 dark:text-indigo-300">
                  {requiresTotpStep ? <ShieldCheck className="h-5 w-5" /> : <LockKeyhole className="h-5 w-5" />}
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-600 dark:text-indigo-300">
                  {requiresTotpStep ? 'Two-step verification' : 'Welcome to BeamOptics'}
                </p>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-[28px] dark:text-white">
                  {requiresTotpStep ? 'Verify your identity' : 'Sign in to your account'}
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
                  {requiresTotpSetup
                    ? 'We sent your Authenticator setup key to your registered work email.'
                    : requiresTotpStep
                      ? 'Enter the current six-digit code from your Authenticator app.'
                      : 'Use your BeamOptics work email and password to continue.'}
                </p>
              </div>

              {requiresTotpStep && (
                <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-3 text-xs text-indigo-900 dark:border-indigo-400/15 dark:bg-indigo-400/10 dark:text-indigo-200">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  {requiresTotpSetup
                    ? 'Add the emailed key in Google Authenticator, then enter its six-digit code.'
                    : 'Your code refreshes automatically in the Authenticator app.'}
                </div>
              )}

              <form onSubmit={handleSubmit((values) => onSubmit(values))} className="space-y-5" noValidate>
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Work email
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'email-error' : undefined}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/10 aria-[invalid=true]:border-red-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    placeholder="name@beamoptics.in"
                    {...register('email')}
                  />
                  {errors.email && (
                    <p id="email-error" className="mt-1.5 text-xs text-red-600">
                      {errors.email.message}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    {!requiresTotpStep && (
                      <Link
                        href="/forgot-password"
                        className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:text-indigo-300"
                      >
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? 'password-error' : undefined}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/10 aria-[invalid=true]:border-red-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p id="password-error" className="mt-1.5 text-xs text-red-600">
                      {errors.password.message}
                    </p>
                  )}
                </div>

                {requiresTotpStep && (
                  <div>
                    <label
                      htmlFor="totpCode"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Authenticator code
                    </label>
                    <input
                      id="totpCode"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoComplete="one-time-code"
                      autoFocus
                      aria-invalid={Boolean(errors.totpCode)}
                      aria-describedby="totp-help"
                      className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-center font-mono text-lg tracking-[0.5em] text-slate-900 outline-none transition placeholder:font-sans placeholder:text-xs placeholder:tracking-normal placeholder:text-slate-400 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      placeholder="000000"
                      {...register('totpCode', {
                        setValueAs: (value: string) => value.replace(/\D/g, '').slice(0, 6),
                      })}
                    />
                    <p id="totp-help" className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                      {requiresTotpSetup
                        ? 'Enter the code shown after adding the setup key to your Authenticator app.'
                        : 'Enter the current six-digit code from your Authenticator app.'}
                    </p>
                    {errors.totpCode && (
                      <p className="mt-1 text-xs text-red-600">{errors.totpCode.message}</p>
                    )}
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-5 text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {errorMsg}
                    {retryAfterSeconds > 0 && ` Try again in ${retryAfterSeconds} seconds.`}
                  </div>
                )}

                {isWaking && (
                  <p
                    role="status"
                    className="rounded-xl border border-indigo-100 bg-indigo-50 px-3.5 py-3 text-xs leading-5 text-indigo-800 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-200"
                  >
                    Connecting to the application server. It can take about a minute to start; keep this page open.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || retryAfterSeconds > 0}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-lg shadow-brand-600/15 transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/20 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isWaking
                    ? 'Starting server...'
                    : isSubmitting
                      ? 'Signing in...'
                    : retryAfterSeconds > 0
                      ? `Try again in ${retryAfterSeconds}s`
                      : requiresTotpSetup
                        ? 'Verify and enable Authenticator'
                        : requiresTotpStep
                          ? 'Verify and sign in'
                          : 'Continue'}
                  {!isSubmitting && <ArrowRight className="h-4 w-4" />}
                </button>

                {requiresTotpStep && (
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setRequiresTotpStep(false);
                        setRequiresTotpSetup(false);
                        setValue('totpCode', '');
                        setErrorMsg(null);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Back to sign in
                    </button>
                    {requiresTotpSetup && (
                      <button
                        type="button"
                        disabled={isSubmitting || retryAfterSeconds > 0}
                        onClick={handleSubmit((values) => onSubmit(values, true))}
                        className="text-right text-xs font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-indigo-300"
                      >
                        Resend setup email
                      </button>
                    )}
                  </div>
                )}
              </form>
            </div>

            <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5" />
              Your sign-in is protected by BeamOptics account security.
            </div>
            <p className="mt-6 text-center text-[11px] leading-5 text-slate-400">
              {BEAMOPTICS_COMPANY_PROFILE.legalName}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
