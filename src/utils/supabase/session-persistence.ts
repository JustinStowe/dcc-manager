import type { CookieOptions } from '@supabase/ssr';

export const REMEMBER_ME_COOKIE = 'dcc-remember-me';
const REMEMBER_ME_MAX_AGE = 400 * 24 * 60 * 60;

type NamedCookie = { readonly name: string; readonly value: string };

// Missing preference keeps the historical behavior: stay signed in.
export function isRemembered(cookies: readonly NamedCookie[]): boolean {
  return cookies.find((cookie) => cookie.name === REMEMBER_ME_COOKIE)?.value !== '0';
}

// Without "keep me signed in", auth cookies become browser-session cookies.
// Deletions (maxAge 0) must keep their lifetime so sign-out still clears them.
export function sessionCookieOptions(options: CookieOptions, remember: boolean): CookieOptions {
  if (remember || options.maxAge === 0) return options;
  const next = { ...options };
  delete next.maxAge;
  delete next.expires;
  return next;
}

export function rememberMeCookieOptions(remember: boolean): CookieOptions {
  return {
    path: '/', sameSite: 'lax', httpOnly: false, secure: process.env.NODE_ENV === 'production',
    ...(remember ? { maxAge: REMEMBER_ME_MAX_AGE } : {}),
  };
}
