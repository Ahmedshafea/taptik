import { reportClientError } from './lib/report-client-error';

// Browser errors that no error boundary caught (event handlers, timers, promises)
window.addEventListener('error', (event) => reportClientError(event.error ?? event.message, 'window.error'));
window.addEventListener('unhandledrejection', (event) => reportClientError(event.reason, 'unhandledrejection'));

// Next calls this on every client-side navigation. Sentry's browser SDK is not
// loaded (see report-client-error.ts), so there is nothing to record; exported
// so the build does not ask for it.
export function onRouterTransitionStart(): void {}
