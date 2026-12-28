'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { activateAccountSchema, type ActivateAccountInput } from '@orgflow/shared';
import { CheckCircle2, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { API_BASE } from '@/lib/auth-context';
import { friendlyResponseError, friendlyThrownError } from '@/lib/errors';

function ActivateForm() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ActivateAccountInput>({
    resolver: zodResolver(activateAccountSchema),
    defaultValues: { token: initialToken, password: '' },
  });

  const onSubmit = async (values: ActivateAccountInput) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/auth/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        setErrorMsg(await friendlyResponseError(res, 'We could not activate your account.'));
        return;
      }
      setDone(true);
    } catch (error) {
      setErrorMsg(friendlyThrownError(error, 'We could not activate your account.'));
    }
  };

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <h2 className="text-lg font-semibold">Account Activated</h2>
        <p className="text-xs text-slate-500">
          Your password has been saved securely. You can now sign in with your work email.
        </p>
        <Link
          href="/login"
          className="inline-block w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="flex items-center gap-3 mb-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
          <KeyRound className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">Activate Your Account</h1>
          <p className="text-xs text-slate-500">Set your own strong password (min 10 chars).</p>
        </div>
      </div>

      {!initialToken && (
        <div>
          <label className="block text-xs font-medium mb-1">Activation Token</label>
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            {...register('token')}
          />
          {errors.token && <p className="mt-1 text-xs text-red-600">{errors.token.message}</p>}
        </div>
      )}

      <div>
        <label className="block text-xs font-medium mb-1">New Password</label>
        <input
          type="password"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          placeholder="Upper, lower, digit, symbol"
          {...register('password')}
        />
        {errors.password && (
          <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
      >
        {isSubmitting ? 'Activating...' : 'Set Password & Activate'}
      </button>
    </form>
  );
}

export default function ActivatePage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <Suspense fallback={<div className="text-xs text-slate-500">Loading...</div>}>
          <ActivateForm />
        </Suspense>
      </div>
    </main>
  );
}
