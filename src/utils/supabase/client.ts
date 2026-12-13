import { createBrowserClient, type CookieOptions } from '@supabase/ssr';
import { getSupabaseConfig } from './config';
import { isRemembered, sessionCookieOptions } from './session-persistence';

function readDocumentCookies() {
  return document.cookie.split('; ').filter(Boolean).map((pair) => {
    const index = pair.indexOf('=');
    const name = index < 0 ? pair : pair.slice(0, index);
    const raw = index < 0 ? '' : pair.slice(index + 1);
    try { return { name, value: decodeURIComponent(raw) }; } catch { return { name, value: raw }; }
  });
}

function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`];
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.sameSite) parts.push(`SameSite=${options.sameSite === true ? 'Strict' : options.sameSite}`);
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

function writeDocumentCookies(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
  const remember = isRemembered(readDocumentCookies());
  cookiesToSet.forEach(({ name, value, options }) => {
    document.cookie = serializeCookie(name, value, sessionCookieOptions(options, remember));
  });
}

export function createClient() {
  const { url, key } = getSupabaseConfig();
  return createBrowserClient(url, key, { cookies: { getAll: readDocumentCookies, setAll: writeDocumentCookies } });
}
