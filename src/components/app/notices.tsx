// Notices in words and shape, never color alone: data state, detours and errors.
import { ChevronDown, Info, Signpost, TriangleAlert, WifiOff } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { AlertSummary } from '@/domain/alerts';
import { formatTime } from '@/domain/timeFormat';
import type { DataStatus } from '@/domain/dataStatus';
import { cn } from '@/lib/utils';

/** Aucorsa often points every detour to its home page, which says nothing about this one. */
function hasOwnPage(url: string): boolean {
  try {
    const { pathname, search } = new URL(url);
    return pathname !== '/' || search !== '';
  } catch {
    return false;
  }
}

/** Inline action of a notice, e.g. "Ver el desvío": full touch height. */
export const LINK =
  'inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-3 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none';

// Quiet: a muted surface and no warning hue, so the arrivals stay the loudest thing.
const SURFACE = 'rounded-lg bg-muted text-sm text-foreground';

/** A muted block for one thing worth a glance (a notice, the walk to the stop, when a bus arrives). */
export function Callout({ className, children, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn(SURFACE, 'px-3 py-2', className)} {...props}>
      {children}
    </div>
  );
}

type NoticeProps = {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  tone?: 'default' | 'error';
  className?: string;
};

export function Notice({ icon, title, children, tone = 'default', className }: NoticeProps) {
  return (
    <Callout
      className={cn('flex gap-2', tone === 'error' && 'border border-destructive/50', className)}
    >
      {icon !== undefined && (
        <span
          aria-hidden="true"
          className={cn('mt-0.5 shrink-0', tone === 'error' && 'text-destructive')}
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </Callout>
  );
}

/** The data-state notice shown above arrivals; nothing when the data is live. */
export function DataNotice({ status }: { status: DataStatus | null }) {
  if (status === null || status.kind === 'live') return null;
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      {status.kind === 'offline' ? (
        <WifiOff aria-hidden="true" className="size-4 shrink-0" />
      ) : (
        <Info aria-hidden="true" className="size-4 shrink-0" />
      )}
      {status.kind === 'offline'
        ? status.since === null
          ? 'Sin conexión: minutos aproximados.'
          : `Sin conexión: datos de las ${formatTime(status.since)}, minutos aproximados.`
        : 'Ahora no llega el GPS de los autobuses: algunos tiempos son según el horario.'}
    </p>
  );
}

type DetourProps = {
  alert: AlertSummary;
  /** Shorter title-first form, folded until opened (stop screen). */
  collapsible?: boolean;
  /** Replaces Aucorsa's text, e.g. "Afecta a la parada …" on the home. */
  summary?: string;
  action?: ReactNode;
};

export function DetourAlert({ alert, collapsible = false, summary, action }: DetourProps) {
  const body = (
    <>
      {(summary ?? alert.text) !== '' && (
        <p className="text-pretty text-muted-foreground">{summary ?? alert.text}</p>
      )}
      {action}
      {!summary && alert.url && hasOwnPage(alert.url) && (
        <a href={alert.url} rel="noopener" className={LINK}>
          Más información en Aucorsa
        </a>
      )}
    </>
  );
  if (!collapsible) {
    return (
      <Notice icon={<Signpost className="size-4" />} title={alert.title}>
        {body}
      </Notice>
    );
  }
  return (
    <Collapsible className={SURFACE}>
      <CollapsibleTrigger className="group flex min-h-11 w-full items-center gap-2 px-3 text-left font-semibold focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none">
        <Signpost aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">{alert.title}</span>
        <span className="text-sm font-semibold underline underline-offset-3">Ver</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-3 pb-2 pl-9">{body}</CollapsibleContent>
    </Collapsible>
  );
}

type ErrorProps = { title: string; text: string; onRetry?: () => void };

export function ErrorNotice({ title, text, onRetry }: ErrorProps) {
  return (
    <Notice tone="error" icon={<TriangleAlert className="size-4" />} title={title}>
      <p className="text-muted-foreground">{text}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-2" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </Notice>
  );
}
