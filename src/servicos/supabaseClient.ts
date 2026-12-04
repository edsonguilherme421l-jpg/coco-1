/**
 * Cliente Supabase (ETAPA 2B.1 — infraestrutura básica).
 *
 * - Usa apenas `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (públicas, exigem RLS).
 * - NUNCA inclui `service_role` / segredos privados / credenciais no código.
 * - Um único cliente reutilizado (sem múltiplas instâncias desnecessárias).
 * - Ausência de configuração NÃO quebra o jogo: `getSupabaseClient()` retorna `null`.
 * - NÃO salva nem restaura memória nesta etapa; só prepara a conexão segura.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL_ENV = 'VITE_SUPABASE_URL';
export const SUPABASE_ANON_KEY_ENV = 'VITE_SUPABASE_ANON_KEY';

/** Lê uma variável `VITE_*` como string não-vazia, ou `undefined`. Nunca lê segredos. Nunca lança. */
function readPublicEnv(key: string): string | undefined {
  try {
    const env = (import.meta.env ?? {}) as Record<string, unknown>;
    const raw = env[key];
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

export interface SupabaseCredentials {
  /** `VITE_SUPABASE_URL`. */
  url?: string;
  /** `VITE_SUPABASE_ANON_KEY` (chave pública anon; exige RLS no servidor). */
  anonKey?: string;
}

/** Lê as credenciais públicas. Não confirma conexão. */
export function getSupabaseCredentials(): SupabaseCredentials {
  return {
    url: readPublicEnv(SUPABASE_URL_ENV),
    anonKey: readPublicEnv(SUPABASE_ANON_KEY_ENV),
  };
}

/** `true` se há URL + anon key públicas. NÃO significa conexão confirmada. */
export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseCredentials();
  return Boolean(url && anonKey);
}

let cachedClient: SupabaseClient | null = null;
let cachedClientCacheKey: string | null = null;

/**
 * Retorna o cliente Supabase singleton, ou `null` se não configurado / falha ao criar.
 * `createClient(url, anonKey, ...)`. Nunca `service_role`. Sem rede automática aqui.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseCredentials();
  if (!url || !anonKey) return null;

  const cacheKey = `${url}::${anonKey}`;
  if (cachedClient && cachedClientCacheKey === cacheKey) return cachedClient;

  try {
    cachedClient = createClient(url, anonKey, {
      auth: {
        // persiste sessão do usuário localmente; não guarda service_role.
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        headers: { 'x-client-info': 'coco-pequeno-explorador' },
      },
    });
    cachedClientCacheKey = cacheKey;
    return cachedClient;
  } catch {
    cachedClient = null;
    cachedClientCacheKey = null;
    return null;
  }
}

/** Limpa o cache do cliente (útil em testes / troca de env). Não expõe segredos. */
export function resetSupabaseClientForTests(): void {
  cachedClient = null;
  cachedClientCacheKey = null;
}
