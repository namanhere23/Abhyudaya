/**
 * An Indian mobile number as entered (spaces, dashes, a leading +91 or 0 allowed), as its 10 digits
 * starting 6–9, or null when it is not one. Plain code with no schema library, so the sign-in page can use
 * it without loading the validation library; `loginPhoneSchema` applies the same rule on the server.
 */
export function normalizeIndianMobile(input: string): string | null {
  const digits = input
    .trim()
    .replace(/[\s-]/g, '')
    .replace(/^(\+91|0)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
