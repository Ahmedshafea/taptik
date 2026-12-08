import type { Feature, LockCode } from './entitlements';

/**
 * What a locked screen says. The reason comes from one server check
 * (featureBlockReason / cashierBlockReason), and this maps that reason to the
 * words, so a screen can never say "not in your plan" while the real reason is
 * "waiting for activation".
 */
export type { LockCode };

export function lockKeys(code: LockCode | null, feature: Feature): { title: string; text: string } {
  // keys are relative to the `planLock` namespace, the one place these words live
  if (code === 'subscription_pending') return { title: 'pendingTitle', text: 'pendingText' };
  if (code === 'subscription_blocked') return { title: 'blockedTitle', text: 'blockedText' };
  // ordering covers the waiter button and the table codes as well as the orders board
  const group = feature === 'orders' ? 'orders' : 'loyalty';
  return { title: `${group}.title`, text: `${group}.text` };
}
