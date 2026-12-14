import { cn } from '@/lib/utils';

export function Card({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className={cn('rounded-xl border border-border bg-surface', className)}>
      {children}
    </div>
  );
}
