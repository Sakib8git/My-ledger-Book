import type { ReactNode } from 'react';

interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function Card({ title, subtitle, action, children, className = '', bodyClassName = '' }: CardProps) {
  return (
    // min-w-0: as a grid item, never let long (truncated) content widen the card.
    <section className={`card flex min-w-0 flex-col ${className}`}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            {title && <h2 className="font-display text-[19px] leading-snug font-semibold tracking-tight text-fg">{title}</h2>}
            {subtitle && <p className="mt-1 text-[13px] text-fg-3">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
        </header>
      )}
      <div className={`flex-1 px-5 pt-4 pb-5 sm:px-6 sm:pb-6 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
