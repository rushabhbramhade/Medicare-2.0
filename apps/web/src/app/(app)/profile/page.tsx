'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Mail, UserRound } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/form';
import { ApiError, apiFetch } from '@/lib/api';
import type { Language, Profile } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';

export default function ProfilePage() {
  const router = useRouter();
  const supabase = createClient();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [avatarUrl, setAvatarUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    apiFetch<Profile>('/profile')
      .then((data) => {
        setProfile(data);
        setFullName(data.fullName);
        setPhone(data.phone);
        setCity(data.city);
        setLanguage(data.preferredLanguage);
        setAvatarUrl(data.avatarUrl);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : 'Your profile could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!fullName.trim()) {
      setSaveError('Enter your full name.');
      return;
    }
    setSaving(true);
    setSaveError('');
    setSuccess('');
    try {
      const updated = await apiFetch<Profile>('/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          city: city.trim(),
          preferredLanguage: language,
          avatarUrl: avatarUrl.trim(),
        }),
      });
      setProfile(updated);
      setSuccess('Your profile was saved.');
      router.refresh();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Your profile could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function resetForm() {
    if (!profile) return;
    setFullName(profile.fullName);
    setPhone(profile.phone);
    setCity(profile.city);
    setLanguage(profile.preferredLanguage);
    setAvatarUrl(profile.avatarUrl);
    setSaveError('');
    setSuccess('');
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <PageHeader title="Profile" description="Manage the details tied to your account." />
        <div className="h-80 animate-pulse rounded-xl border border-border bg-surface" />
      </div>
    );
  }

  if (loadError || !profile) {
    return (
      <div className="space-y-5">
        <PageHeader title="Profile" />
        <Alert variant="error">{loadError || 'Your profile could not be loaded.'}</Alert>
        <Button variant="secondary" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }

  const initials = (fullName || profile.email || 'P').slice(0, 2).toUpperCase();

  return (
    <div className="space-y-5">
      <PageHeader title="Profile" description="Manage the details tied to your account." />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt="Profile avatar"
                className="h-20 w-20 rounded-full border border-border object-cover"
              />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-teal text-2xl font-bold text-white">
                {initials}
              </span>
            )}
            <p className="mt-3 text-base font-semibold text-navy">{fullName || 'Patient'}</p>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-muted">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {profile.email}
            </p>
            <span className="mt-3 rounded-full bg-page px-2.5 py-1 text-xs text-muted">
              {profile.source === 'database' ? 'Stored profile' : 'Account profile'}
            </span>
          </div>
          <div className="mt-5 border-t border-border pt-4">
            <Button variant="secondary" className="w-full" onClick={signOut}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </Button>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <form onSubmit={save} className="space-y-4">
            {saveError ? <Alert variant="error">{saveError}</Alert> : null}
            {success ? <Alert variant="success">{success}</Alert> : null}

            <Field label="Email" htmlFor="email" hint="Your sign-in email cannot be changed here.">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input id="email" value={profile.email ?? ''} disabled className="pl-9" />
              </div>
            </Field>

            <Field label="Full name" htmlFor="fullName" required>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  maxLength={120}
                  className="pl-9"
                  placeholder="Your full name"
                />
              </div>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone (optional)" htmlFor="phone">
                <Input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  maxLength={30}
                  placeholder="+91 90000 00000"
                />
              </Field>
              <Field label="City (optional)" htmlFor="city">
                <Input
                  id="city"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  maxLength={120}
                  placeholder="e.g. Pune"
                />
              </Field>
            </div>

            <Field
              label="Preferred language"
              htmlFor="language"
              hint="Used as the default language for iCare AI."
            >
              <Select
                id="language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as Language)}
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="mr">मराठी (Marathi)</option>
              </Select>
            </Field>

            <Field label="Profile image URL (optional)" htmlFor="avatarUrl" hint="Paste a link to an image.">
              <Input
                id="avatarUrl"
                value={avatarUrl}
                onChange={(event) => setAvatarUrl(event.target.value)}
                maxLength={500}
                placeholder="https://…"
              />
            </Field>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="secondary" onClick={resetForm} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
