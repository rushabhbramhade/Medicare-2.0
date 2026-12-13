'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, CalendarClock, FolderLock, Pill, ShieldCheck, Siren, Sparkles, Stethoscope, UserRound } from 'lucide-react';
import { ModuleCard } from '@/components/module-card';
import { Card } from '@/components/ui/card';
import { apiFetch } from '@/lib/api';
import type { DocumentsResponse, Profile } from '@/lib/types';

export default function DashboardPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [documents, setDocuments] = useState<number | null>(null);

  useEffect(() => {
    apiFetch<Profile>('/profile')
      .then(setProfile)
      .catch(() => undefined);
    apiFetch<DocumentsResponse>('/vault/documents')
      .then((data) => setDocuments(data.count))
      .catch(() => undefined);
  }, []);

  const firstName = profile?.fullName?.trim().split(/\s+/)[0] || '';
  const profileIncomplete = profile ? !profile.phone && !profile.city : false;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal">Dashboard</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy sm:text-3xl">
          {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
        </h1>
        <p className="mt-1.5 text-sm text-muted">What would you like to do today?</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ModuleCard
          href="/emergency"
          icon={<Siren className="h-5 w-5" aria-hidden="true" />}
          title="Emergency SOS"
          description="Share an alert and location with a trusted helper, call 112, and open verified contacts."
          cta="Open Emergency SOS"
        />
        <ModuleCard
          href="/medicines"
          icon={<Pill className="h-5 w-5" aria-hidden="true" />}
          title="Medicine Intelligence"
          description="Search connected medicine reference sources, scan a prescription, and manage your medication list."
          cta="Explore medicines"
        />
        <ModuleCard
          href="/doctors"
          icon={<Stethoscope className="h-5 w-5" aria-hidden="true" />}
          title="Doctor Intelligence"
          description="Find participating providers, get a specialty suggestion, and request appointments."
          cta="Find doctors"
        />
        <ModuleCard
          href="/appointments"
          icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
          title="Appointments"
          description="Track pending, confirmed, and cancelled appointment requests in one place."
          cta="View appointments"
        />
        <ModuleCard
          href="/hospitals"
          icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
          title="Hospital Intelligence"
          description="Find nearby hospitals, view them on a map and get directions."
          cta="Find hospitals"
        />
        <ModuleCard
          href="/vault"
          icon={<FolderLock className="h-5 w-5" aria-hidden="true" />}
          title="Medical Vault"
          description="Store and access your medical reports in a private vault."
          cta={documents === null ? 'Open vault' : `${documents} document${documents === 1 ? '' : 's'}`}
        />
        <ModuleCard
          href="/icare"
          icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}
          title="iCare AI"
          description="Ask general healthcare questions and get clear, cautious guidance."
          cta="Ask iCare AI"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-semibold text-navy">Getting started</h2>
          <ul className="mt-3 space-y-2.5 text-sm">
            <li className="flex items-start gap-2.5 text-body">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
              Complete your profile so we can personalise your workspace.
            </li>
            <li className="flex items-start gap-2.5 text-body">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
              Upload a medical report to your private Medical Vault.
            </li>
            <li className="flex items-start gap-2.5 text-body">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
              Search for hospitals near you and open directions.
            </li>
            <li className="flex items-start gap-2.5 text-body">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
              Set up an emergency helper and keep your medication list up to date.
            </li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-navy hover:bg-page"
            >
              <UserRound className="h-4 w-4 text-muted" /> Complete profile
            </Link>
            <Link
              href="/vault"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-navy hover:bg-page"
            >
              <FolderLock className="h-4 w-4 text-muted" /> Upload a report
            </Link>
          </div>
        </Card>

        <Card className="bg-teal-soft/60 p-5">
          <div className="flex items-center gap-2 text-teal-dark">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-base font-semibold">Private by design</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-body">
            Your documents are stored in a private vault tied to your account. iCare AI answers are general
            information, not a diagnosis or prescription.
          </p>
        </Card>
      </div>

      {profileIncomplete ? (
        <Card className="flex flex-col items-start gap-3 border-warning/30 bg-warning-bg p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-warning">Add your phone and city to complete your profile.</p>
          <Link
            href="/profile"
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-warning shadow-sm hover:bg-warning-bg"
          >
            Update profile
          </Link>
        </Card>
      ) : null}
    </div>
  );
}
