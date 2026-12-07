/** The currencies the platform sells plans in. Add a code here and the editor shows it. */
export const PLAN_CURRENCIES = ['EGP', 'SAR'] as const;
export type PlanCurrency = (typeof PLAN_CURRENCIES)[number];
