'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '@/components/auth-layout';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [nextPath, setNextPath] = useState('/dashboard');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) {
      setNextPath(next);
      setInfo('Please sign in to continue.');
    }
    if (params.get('error') === 'auth_callback') {
      setError('The sign-in link could not be verified. Please try again.');
    }
  }, []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: { email?: string; password?: string } = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Enter your password.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setError('');
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      const message = /confirm/i.test(signInError.message)
        ? 'Please confirm your email address before signing in.'
        : /invalid/i.test(signInError.message)
          ? 'Incorrect email or password.'
          : signInError.message;
      setError(message);
      setLoading(false);
      return;
    }
    router.replace(nextPath);
    router.refresh();
  }

  return (
    <AuthLayout title="Sign in to Medicare AI" subtitle="Sign in to your healthcare workspace">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="error">{error}</Alert>
        ) : info ? (
          <Alert variant="info">{info}</Alert>
        ) : null}

        <Field label="Email" htmlFor="email" required error={fieldErrors.email}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </Field>

        <Field label="Password" htmlFor="password" required error={fieldErrors.password}>
          <div className="relative">
            <Input
              id="password"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Your password"
              className="pr-11"
            />
            <button
              type="button"
              onClick={() => setShow((value) => !value)}
              aria-label={show ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-navy"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <Button type="submit" loading={loading} className="w-full">
          Sign In
        </Button>

        <div className="flex items-center justify-between text-sm">
          <Link href="/reset-password" className="font-medium text-teal hover:text-teal-dark">
            Forgot password?
          </Link>
          <Link href="/signup" className="font-medium text-teal hover:text-teal-dark">
            Create an account
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
