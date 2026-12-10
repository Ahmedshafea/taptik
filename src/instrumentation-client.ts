import { reportClientError } from './lib/report-client-error';

// Browser errors that no error boundary caught (event handlers, timers, promises)
window.addEventListener('error', (event) => reportClientError(event.error ?? event.message, 'window.error'));
window.addEventListener('unhandledrejection', (event) => reportClientError(event.reason, 'unhandledrejection'));
