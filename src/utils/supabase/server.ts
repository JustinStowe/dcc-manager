import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabaseConfig } from './config';
import { isRemembered, sessionCookieOptions } from './session-persistence';

// Retain the supplied starter's explicit cookieStore argument.
export function createClient(cookieStore: Awaited<ReturnType<typeof cookies>>, remember?: boolean) {
  const { url, key } = getSupabaseConfig();
  return createServerClient(url, key, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) {
        try {
          const keep = remember ?? isRemembered(cookieStore.getAll());
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, sessionCookieOptions(options, keep)));
        } catch {
          // Server Components cannot write cookies; Proxy handles refreshes.
        }
      },
    },
  });
}
