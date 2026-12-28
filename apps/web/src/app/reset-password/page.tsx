'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema, type ResetPasswordInput } from '@orgflow/shared';
import { CheckCircle2, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { API_BASE } from '@/lib/auth-context';
import { friendlyResponseError, friendlyThrownError } from '@/lib/errors';

function ResetForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: '' },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        setErrorMsg(await friendlyResponseError(res, 'We could not reset your password.'));
        return;
      }
      setDone(true);
    } catch (error) {
      setErrorMsg(friendlyThrownError(error, 'We could not reset your password.'));
    }
  };

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <h2 className="text-lg font-semibold">Password Updated</h2>
        <p className="text-xs text-slate-500">All prior sessions have been signed out.</p>
        <Link
          href="/login"
          className="inline-block w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
          <KeyRound className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">Choose New Password</h1>
          <p className="text-xs text-slate-500">Minimum 10 characters with mixed types.</p>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">New Password</label>
        <input
          type="password"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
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
        className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
      >
        {isSubmitting ? 'Saving...' : 'Reset Password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <Suspense fallback={<div className="text-xs text-slate-500">Loading...</div>}>
          <ResetForm />
        </Suspense>
      </div>
    </main>
  );
}
