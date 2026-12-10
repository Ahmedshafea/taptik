'use client';

import { useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * A submit button for actions that must be done once and must show their result,
 * such as closing a bill. It is disabled until the page is ready (a tap while the
 * page is still loading would save the change but not show the result) and
 * while the form is being sent (no second tap).
 */
export function ReadySubmit({
  children,
  pendingLabel,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel?: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const { pending } = useFormStatus();
  useEffect(() => setReady(true), []);
  return (
    <button type="submit" {...props} disabled={!ready || pending || props.disabled} aria-busy={pending || undefined}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
