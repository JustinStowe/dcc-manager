import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { AuthenticationGateway } from '@/services/authentication';
import { createClient } from '@/utils/supabase/server';
import { REMEMBER_ME_COOKIE, rememberMeCookieOptions } from '@/utils/supabase/session-persistence';

export async function createAuthenticationGateway(options: { remember?: boolean } = {}): Promise<AuthenticationGateway> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore, options.remember);
  return {
    async signIn(credentials) {
      const { error } = await supabase.auth.signInWithPassword(credentials);
      if (!error && options.remember !== undefined) {
        cookieStore.set(REMEMBER_ME_COOKIE, options.remember ? '1' : '0', rememberMeCookieOptions(options.remember));
      }
      return { error: error !== null };
    },
    async signUp(credentials) {
      const { data, error } = await supabase.auth.signUp(credentials);
      return { error: error !== null, hasSession: data.session !== null };
    },
    async signOut() {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      return { error: error !== null };
    },
  };
}

export async function getCurrentUser() {
  const supabase = createClient(await cookies());
  // Fetch a server-confirmed user; do not trust getSession().user.
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
}

export async function requireCurrentUser() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}
