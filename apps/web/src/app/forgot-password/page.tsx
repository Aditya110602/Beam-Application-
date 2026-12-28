'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@orgflow/shared';
import { Mail } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { API_BASE } from '@/lib/auth-context';
import { friendlyResponseError, friendlyThrownError } from '@/lib/errors';

export default function ForgotPasswordPage() {
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotPasswordInput) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        setErrorMsg(await friendlyResponseError(res, 'We could not request a password reset.'));
        return;
      }
      const body = await res.json().catch(() => ({}));
      setSubmittedMsg(
        body.message ?? 'If an eligible account exists, a password reset email has been queued.',
      );
    } catch (error) {
      setErrorMsg(friendlyThrownError(error, 'We could not request a password reset.'));
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Reset Password</h1>
            <p className="text-xs text-slate-500">We will queue a single-use reset link.</p>
          </div>
        </div>

        {submittedMsg ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
              {submittedMsg}
            </div>
            <Link href="/login" className="block text-center text-xs font-medium text-brand-600 hover:underline">
              Back to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {errorMsg && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {errorMsg}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Work Email</label>
              <input
                type="email"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                {...register('email')}
              />
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              {isSubmitting ? 'Sending...' : 'Request Reset Link'}
            </button>
            <Link href="/login" className="block text-center text-xs text-slate-500 hover:underline">
              Back to Sign In
            </Link>
          </form>
        )}
      </div>
    </main>
  );
}
