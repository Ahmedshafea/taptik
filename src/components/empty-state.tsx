import type { ReactNode } from 'react';

/**
 * One shape for every empty list: a line that explains the state, an optional
 * hint, and the button that takes the user to the next step.
 */
export function EmptyState({ text, hint, action }: { text: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty-state" data-testid="empty-state">
      <p className="text-sm font-medium text-foreground">{text}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
