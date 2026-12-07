/**
 * One password policy for every place a password is set: signup, invite
 * acceptance, reset and change. Ten characters minimum, and the handful of
 * passwords attackers try first are refused even when they are long enough.
 */
export const PASSWORD_MIN_LENGTH = 10;

const COMMON = new Set([
  '1234567890', '12345678910', '0123456789', 'password', 'password1', 'password12', 'password123',
  'password1234', 'passw0rd', 'p@ssw0rd', 'qwertyuiop', 'qwerty123', 'qwertyuiop1', '1q2w3e4r5t',
  'iloveyou1', 'iloveyou123', 'admin12345', 'administrator', 'welcome123', 'welcome1234', 'letmein123',
  'abc1234567', 'abcd123456', 'a123456789', '1111111111', '0000000000', '1231231231', '1234512345',
  'qazwsxedcr', 'zaq12wsxcde3', '1qaz2wsx3edc', 'asdfghjkl1', 'asdfghjkl123', 'football123',
  'baseball123', 'sunshine123', 'princess123', 'superman123', 'trustno1234', 'monkey12345',
  'dragon12345', 'master12345', 'shadow12345', 'michael12345', 'jennifer123', 'computer123',
  'michelle123', 'samsung12345', 'matkhaled1', 'mohamed123', 'ahmed12345', 'egypt12345', 'cairo12345',
  'riyadh12345', 'saudiarabia', 'restaurant1', 'coffee12345', 'menu1234567', 'loyalty12345',
]);

export type PasswordProblem = 'too_short' | 'too_common' | 'too_simple';

export function checkPassword(password: string, email?: string | null): PasswordProblem | null {
  const value = password ?? '';
  if (value.length < PASSWORD_MIN_LENGTH) return 'too_short';
  const lower = value.toLowerCase();
  if (COMMON.has(lower)) return 'too_common';

  // A password made of one repeated character, or a straight run like 12345678901.
  if (/^(.)\1+$/.test(value)) return 'too_simple';
  if (/^(?:0123456789|1234567890|abcdefghij|qwertyuiop)/.test(lower)) return 'too_simple';

  const localPart = (email ?? '').split('@')[0]?.toLowerCase() ?? '';
  if (localPart.length >= 4 && lower.includes(localPart)) return 'too_common';

  return null;
}

/** Translation key for a problem, so every screen shows the same Arabic wording. */
export function passwordErrorKey(problem: PasswordProblem): string {
  return problem === 'too_short' ? 'auth.weakPassword' : 'auth.commonPassword';
}
