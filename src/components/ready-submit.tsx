'use client';

import { useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * A submit button for actions that must be done once and must show their result,
 * such as closing a bill. It is disabled until the page is ready (a tap while the
 * page is still starting would save the change but not show the result) and
 * while the form is being sent (no second tap).
 */
export function ReadySubmit({
  children,
  pendingLabel,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel?: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const { pending } = useFormStatus();
  useEffect(() => {
    // one tick later: child effects run before the router's own start-up, and an
    // action sent before the router is ready can lose its result
    const id = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(id);
  }, []);
  return (
    <button type="submit" {...props} disabled={!ready || pending || props.disabled} aria-busy={pending || undefined}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
