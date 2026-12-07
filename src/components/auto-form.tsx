'use client';

/**
 * A GET filter form that applies as soon as a choice changes, so the owner does
 * not have to press an extra "apply" button for a two-field filter.
 */
export function AutoForm({ action, children, className }: { action: string; children: React.ReactNode; className?: string }) {
  return (
    <form
      action={action}
      className={className}
      onChange={(event) => {
        const form = event.currentTarget;
        if (form.requestSubmit) form.requestSubmit();
        else form.submit();
      }}
    >
      {children}
    </form>
  );
}
