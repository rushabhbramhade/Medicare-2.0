'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  FolderLock,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  ShieldCheck,
  Siren,
  Sparkles,
  Stethoscope,
  User,
  X,
} from 'lucide-react';
import { Brand } from './brand';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import type { Profile } from '@/lib/types';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/emergency', label: 'Emergency SOS', icon: Siren },
  { href: '/hospitals', label: 'Hospital Intelligence', icon: Building2 },
  { href: '/medicines', label: 'Medicine Intelligence', icon: Pill },
  { href: '/doctors', label: 'Doctor Intelligence', icon: Stethoscope },
  { href: '/appointments', label: 'Appointments', icon: CalendarClock },
  { href: '/vault', label: 'Medical Vault', icon: FolderLock },
  { href: '/icare', label: 'iCare AI', icon: Sparkles },
  { href: '/profile', label: 'Profile', icon: User },
];

const PROVIDER_NAV = { href: '/provider', label: 'Provider portal', icon: ClipboardList };
const ADMIN_NAV = { href: '/admin', label: 'Admin workspace', icon: ShieldCheck };

function initials(name: string, email: string): string {
  const source = name?.trim() || email?.split('@')[0] || 'P';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function NavLinks({
  pathname,
  items,
  onNavigate,
}: {
  pathname: string;
  items: typeof NAV;
  onNavigate?: () => void;
}) {
  return (
    <nav className="space-y-1" aria-label="Main navigation">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              active ? 'bg-teal-soft text-teal-dark' : 'text-body hover:bg-page',
            )}
          >
            <Icon className={cn('h-4.5 w-4.5 shrink-0', active ? 'text-teal' : 'text-muted')} aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({
  email,
  name,
  children,
}: {
  email: string;
  name: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roles, setRoles] = useState<{ isAdmin: boolean; isDoctor: boolean } | null>(null);

  useEffect(() => {
    apiFetch<Profile>('/profile')
      .then((profile) => setRoles(profile.roles ?? null))
      .catch(() => setRoles(null));
  }, []);

  const navItems = roles?.isAdmin
    ? [...NAV, PROVIDER_NAV, ADMIN_NAV]
    : roles?.isDoctor
      ? [...NAV, PROVIDER_NAV]
      : NAV;
  const current = navItems.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-page">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-3">
          <NavLinks pathname={pathname} items={navItems} />
        </div>
        <div className="border-t border-border p-4">
          <p className="text-xs leading-relaxed text-muted">
            iCare AI is informational and does not replace a qualified healthcare professional.
          </p>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/40" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-surface shadow-xl">
            <div className="flex h-16 items-center justify-between px-4">
              <Brand />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-2 text-muted hover:bg-page"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3">
              <NavLinks pathname={pathname} items={navItems} onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-surface/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-2 text-muted hover:bg-page lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <Brand compact />
            </div>
            <h2 className="hidden text-base font-semibold text-navy sm:block">{current?.label ?? 'Medicare AI'}</h2>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex items-center gap-2 rounded-full border border-border bg-white py-1 pl-1 pr-2.5 hover:bg-page"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal text-xs font-bold text-white">
                {initials(name, email)}
              </span>
              <span className="hidden max-w-[10rem] truncate text-sm font-medium text-navy sm:block">{name}</span>
              <ChevronDown className="h-4 w-4 text-muted" />
            </button>

            {menuOpen ? (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
                >
                  <div className="border-b border-border px-4 py-3">
                    <p className="truncate text-sm font-semibold text-navy">{name}</p>
                    <p className="truncate text-xs text-muted">{email}</p>
                  </div>
                  <Link
                    href="/profile"
                    role="menuitem"
                    className="flex items-center gap-2 px-4 py-2.5 text-sm text-body hover:bg-page"
                  >
                    <User className="h-4 w-4 text-muted" /> Profile
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={signOut}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-error hover:bg-error-bg"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
