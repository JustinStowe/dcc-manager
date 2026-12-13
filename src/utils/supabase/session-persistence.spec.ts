import { describe, expect, it } from 'vitest';
import { REMEMBER_ME_COOKIE, isRemembered, sessionCookieOptions } from './session-persistence';

describe('session persistence', () => {
  it('stays signed in unless the user opted out', () => {
    expect(isRemembered([])).toBe(true);
    expect(isRemembered([{ name: REMEMBER_ME_COOKIE, value: '1' }])).toBe(true);
    expect(isRemembered([{ name: REMEMBER_ME_COOKIE, value: '0' }])).toBe(false);
  });

  it('turns auth cookies into browser-session cookies when not remembered', () => {
    const options = { path: '/', maxAge: 400, expires: new Date(0), sameSite: 'lax' as const };
    expect(sessionCookieOptions(options, true)).toBe(options);
    expect(sessionCookieOptions(options, false)).toEqual({ path: '/', sameSite: 'lax' });
  });

  it('keeps deletions expiring immediately so sign-out still clears cookies', () => {
    expect(sessionCookieOptions({ path: '/', maxAge: 0 }, false)).toEqual({ path: '/', maxAge: 0 });
  });
});
