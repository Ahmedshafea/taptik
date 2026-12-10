import * as Sentry from '@sentry/nextjs';
import { sentryCommon } from './lib/sentry-options';

// The middleware (edge runtime)
Sentry.init({
  ...sentryCommon,
  tracesSampleRate: 0.1,
});
