import React from 'react';
import { cn } from './cn';

export function Card({ className, children, as: As = 'section', ...rest }: React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' }) {
  return (
    <As className={cn('bg-surface border border-line rounded-xl shadow-card', className)} {...rest}>
      {children}
    </As>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  icon,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-3', className)}>
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <span className="mt-0.5 size-7 rounded-lg bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200/70 flex items-center justify-center shrink-0 [&_svg]:size-3.5">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="font-serif text-[19px] font-medium text-ink leading-6">{title}</h2>
          {description && <p className="text-[13px] text-ink-3 mt-1">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('px-5 pb-5', className)}>{children}</div>;
}

export function CardFooter({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('px-5 py-3 border-t border-line bg-subtle/40 rounded-b-xl flex items-center gap-2', className)}>{children}</div>;
}

/**
 * An unboxed section: a serif heading over a deep forest rule. Use instead of a Card
 * when the content is prose, a list or figures that need no container.
 */
export function Section({
  title,
  description,
  actions,
  className,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('min-w-0', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-brand-700/25 pb-2.5 mb-4">
        <div className="min-w-0">
          <h2 className="font-serif text-[21px] font-medium text-ink leading-7">{title}</h2>
          {description && <p className="text-[13px] text-ink-3 mt-0.5">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
