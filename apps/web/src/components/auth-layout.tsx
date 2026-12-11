import { Brand } from './brand';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <Brand />
          <h1 className="mt-5 text-2xl font-bold text-navy">{title}</h1>
          <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-7">{children}</div>
        <p className="mt-5 text-center text-xs text-muted">
          Medicare AI &middot; Your data stays in your private patient workspace.
        </p>
      </div>
    </main>
  );
}
