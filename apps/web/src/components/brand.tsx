import { HeartPulse } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal text-white shadow-sm">
        <HeartPulse className="h-5 w-5" aria-hidden="true" />
      </span>
      {!compact ? (
        <span className="text-lg font-bold tracking-tight text-navy">
          Medicare <span className="text-teal">AI</span>
        </span>
      ) : null}
    </div>
  );
}
