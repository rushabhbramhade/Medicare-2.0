'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from '@/components/auth-layout';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { createClient } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const supabase = createClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [hasSession, setHasSession] = useState(false);
  const [checking, setChecking] = useState(true);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setChecking(false);
    });
  }, [supabase]);

  async function requestReset(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Enter a valid email address.');
      return;
    }
    setLoading(true);
    setError('');
    const origin = window.location.origin;
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    });
    setSent(true);
    setLoading(false);
  }

  async function updatePassword(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    setError('');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDone(true);
  }

  if (checking) {
    return (
      <AuthLayout title="Reset your password" subtitle="Checking your session">
        <p className="text-center text-sm text-muted">Loading…</p>
      </AuthLayout>
    );
  }

  if (done) {
    return (
      <AuthLayout title="Password updated" subtitle="You can now sign in with your new password">
        <div className="space-y-4 text-center">
          <Alert variant="success">Your password was changed successfully.</Alert>
          <Link href="/dashboard">
            <Button className="w-full">Go to Dashboard</Button>
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (hasSession) {
    return (
      <AuthLayout title="Set a new password" subtitle="Choose a new password for your account">
        <form onSubmit={updatePassword} className="space-y-4" noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <Field label="New password" htmlFor="password" required hint="Use at least 8 characters.">
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="New password"
            />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm" required>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="Re-enter password"
            />
          </Field>
          <Button type="submit" loading={loading} className="w-full">
            Update password
          </Button>
        </form>
      </AuthLayout>
    );
  }

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle="Password reset requested">
        <div className="space-y-4 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-soft text-teal">
            <MailCheck className="h-6 w-6" />
          </span>
          <p className="text-sm text-body">
            If an account exists for <span className="font-semibold text-navy">{email}</span>, a reset link is on its
            way. Open it to choose a new password.
          </p>
          <Link href="/login">
            <Button variant="secondary" className="w-full">
              Back to sign in
            </Button>
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We will email you a secure reset link">
      <form onSubmit={requestReset} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}
        <Field label="Email" htmlFor="email" required>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Button type="submit" loading={loading} className="w-full">
          Send reset link
        </Button>
        <p className="text-center text-sm text-muted">
          Remembered it?{' '}
          <Link href="/login" className="font-medium text-teal hover:text-teal-dark">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
