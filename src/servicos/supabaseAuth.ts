/**
 * Etapa 2B.3 — autenticação mínima Supabase (e-mail + senha).
 *
 * - Usa apenas o cliente público (`VITE_SUPABASE_ANON_KEY`); NUNCA service_role.
 * - NÃO cria usuários, NÃO implementa cadastro, NÃO altera RLS/tabelas.
 * - Sessão persistente já configurada no cliente (`persistSession` + `autoRefreshToken` + `detectSessionInUrl`).
 * - owner_id de memória = `user.id` retornado por `auth.getUser()` == `auth.uid()`. Nada é inventado.
 * - Nunca retorna/expõe `access_token`/`refresh_token` nem imprime segredos.
 */
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabaseClient';

export type AuthSuccess = { ok: true };
export type AuthFailure = { ok: false; error: string };
export type AuthResult = AuthSuccess | AuthFailure;

/** Sessão restaurada a partir de um usuário real e verificado. */
export interface RestoredAuth {
  user: User;
  session: Session;
}

const NOT_CONFIGURED_ERROR =
  'Supabase não está configurado. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.';
const NOT_AUTHENTICATED_ERROR = 'Sessão inválida ou expirada. Faça login novamente.';
const LOGIN_FAILED_ERROR = 'Não foi possível entrar. Verifique e-mail e senha.';

/** Sanitiza mensagens de erro para não vazar tokens/segredos. */
function sanitizeAuthMessage(message: string): string {
  return message
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[oculto]')
    .replace(/(access_token|refresh_token|apikey|api_key|token|password|secret)["'\s:=]+[^\s,;"']+/gi, '$1=[oculto]');
}

function authErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim().length > 0) {
      return sanitizeAuthMessage(message.trim());
    }
  }
  return fallback;
}

/**
 * Login e-mail + senha. NÃO cria usuário. NÃO retorna tokens.
 */
export async function signInWithPassword(
  client: SupabaseClient | null,
  email: string,
  password: string,
): Promise<AuthResult> {
  if (!client) return { ok: false, error: NOT_CONFIGURED_ERROR };

  const trimmedEmail = email.trim();
  if (!trimmedEmail || !password) {
    return { ok: false, error: 'Informe e-mail e senha.' };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (error) return { ok: false, error: authErrorMessage(error, LOGIN_FAILED_ERROR) };
    if (!data.user || !data.session) return { ok: false, error: LOGIN_FAILED_ERROR };

    return { ok: true };
  } catch (err) {
    return { ok: false, error: authErrorMessage(err, LOGIN_FAILED_ERROR) };
  }
}

/** Encerra sessão. NÃO remove usuário nem dados. */
export async function signOut(client: SupabaseClient | null): Promise<AuthResult> {
  if (!client) return { ok: false, error: NOT_CONFIGURED_ERROR };
  try {
    const { error } = await client.auth.signOut();
    if (error) return { ok: false, error: authErrorMessage(error, 'Não foi possível sair.') };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: authErrorMessage(err, 'Não foi possível sair.') };
  }
}

/**
 * Restaura sessão existente no início e valida usuário real.
 * `getSession()` recupera a sessão persistida; `getUser()` valida com o Supabase.
 * Sem sessão válida -> null. Nunca lança.
 */
export async function restoreSupabaseSession(
  client: SupabaseClient | null = getSupabaseClient(),
): Promise<RestoredAuth | null> {
  if (!client) return null;
  try {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session) return null;

    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) return null;

    return { user: userData.user, session: sessionData.session };
  } catch {
    return null;
  }
}

/** owner_id = id do usuário autenticado (`auth.uid()`); nunca inventado. */
export function getAuthenticatedOwnerId(user: User | null | undefined): string | null {
  return typeof user?.id === 'string' && user.id.length > 0 ? user.id : null;
}

export const SUPABASE_AUTH_ERRORS = {
  NOT_CONFIGURED_ERROR,
  NOT_AUTHENTICATED_ERROR,
  LOGIN_FAILED_ERROR,
} as const;
