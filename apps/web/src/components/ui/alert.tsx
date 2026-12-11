import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'success' | 'warning' | 'error' | 'info';

const styles: Record<Variant, { wrap: string; icon: React.ReactNode }> = {
  success: { wrap: 'bg-success-bg text-success border-success/30', icon: <CheckCircle2 className="h-4 w-4" /> },
  warning: { wrap: 'bg-warning-bg text-warning border-warning/30', icon: <TriangleAlert className="h-4 w-4" /> },
  error: { wrap: 'bg-error-bg text-error border-error/30', icon: <AlertCircle className="h-4 w-4" /> },
  info: { wrap: 'bg-teal-soft text-teal-dark border-teal/30', icon: <Info className="h-4 w-4" /> },
};

export function Alert({
  variant = 'info',
  title,
  children,
  className,
}: {
  variant?: Variant;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const style = styles[variant];
  return (
    <div role="status" className={cn('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm', style.wrap, className)}>
      <span className="mt-0.5 shrink-0">{style.icon}</span>
      <div className="space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="leading-relaxed">{children}</div> : null}
      </div>
    </div>
  );
}
