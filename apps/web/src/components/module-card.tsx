import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export function ModuleCard({
  href,
  icon,
  title,
  description,
  cta,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  cta: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-xl border border-border bg-surface p-5 transition hover:border-teal/50 hover:shadow-sm"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-teal-soft text-teal">{icon}</span>
      <h3 className="mt-4 text-base font-semibold text-navy">{title}</h3>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">{description}</p>
      <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal">
        {cta}
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </Link>
  );
}
