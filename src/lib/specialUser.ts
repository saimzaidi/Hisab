export const SPECIAL_USER_EMAIL = 'saimzaidi719@gmail.com';

export function isSpecialUserEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SPECIAL_USER_EMAIL;
}
