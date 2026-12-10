import * as Sentry from '@sentry/nextjs';
import { sentryCommon } from './lib/sentry-options';

Sentry.init({
  ...sentryCommon,
  // 10% of requests are traced (where the time of a slow page went)
  tracesSampleRate: 0.1,
  // console.warn and console.error from the server become Sentry logs, linked to their request
  integrations: [Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })],
});
