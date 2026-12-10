/**
 * Shared Sentry settings (errors, server tracing and logs go to the TapTik
 * project in the ams-va-services organization, EU region).
 *
 * The DSN is a public value: it only lets the app send events, nothing can be
 * read with it. Events are sent only from deployments on Vercel.
 *
 * Privacy: restaurant guests type phone numbers and names, and the session
 * cookie signs people in, so no cookies, request bodies, user details or SQL
 * parameters are sent. Errors still carry the route, the stack and the message.
 */
export const SENTRY_DSN = 'https://3a8b4bd511b9591ec05ebba20447dcc5@o4512576966557696.ingest.de.sentry.io/4512576974749776';

export const sentryCommon = {
  dsn: SENTRY_DSN,
  // only builds running on Vercel report: local and CI runs of the production build stay out
  enabled: process.env.NODE_ENV === 'production' && Boolean(process.env.VERCEL_ENV) && process.env.SENTRY_DISABLED !== '1',
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpBodies: [] as never[],
    databaseQueryData: false,
  },
};
