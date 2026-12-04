/**
 * Estado da conexão com o Supabase (ETAPA 2B.1).
 *
 * Distingue claramente:
 *   - 'not-configured' : faltam VITE_SUPABASE_URL e/ou VITE_SUPABASE_ANON_KEY.
 *   - 'configured'     : variáveis públicas presentes; conexão NÃO confirmada.
 *   - 'connected'      : verificação REAL de conexão passou (não só env).
 *   - 'error'          : configurado, mas a verificação real falhou.
 *
 * `connected` NUNCA é `true` apenas porque existem variáveis de ambiente.
 * `getSupabaseConfigStatus()` é síncrono (não faz rede): usado na UI em memória local.
 * `checkSupabaseConnection()` é assíncrono, faz verificação REAL, e NÃO deve ser
 * chamado repetidamente durante os frames do jogo (uma vez no boot / sob demanda).
 * Se o Supabase estiver indisponível, o jogo continua funcionando localmente.
 */
import { getSupabaseClient, isSupabaseConfigured, getSupabaseCredentials } from './supabaseClient';

export type SupabaseConnectionState =
  | 'not-configured'
  | 'configured'
  | 'connected'
  | 'error';

export interface SupabaseConnectionStatus {
  /** Há URL + anon key públicas. (mantido p/ compatibilidade) */
  configured: boolean;
  /** Conexão REAL confirmada. `getSupabaseConfigStatus()` (síncrono) sempre `false`. */
  connected: boolean;
  /** Rótulo p/ UI. (mantido p/ compatibilidade) */
  modeLabel: string;
  /** Explicação. (mantido p/ compatibilidade) */
  reason: string;
  /** Estado detalhado. */
  state: SupabaseConnectionState;
  /** ISO da última verificação real, quando aplicável. */
  checkedAt: string | null;
  /** Mensagem de erro da última verificação real, quando houver. */
  error?: string | null;
  /** `true` se há sessão de usuário autenticada (independente de `connected`). */
  authenticated?: boolean;
}

function modeLabelFor(state: SupabaseConnectionState): string {
  switch (state) {
    case 'connected':
      return 'Memória local + Supabase conectado';
    case 'configured':
      return 'Configurado; conexão não verificada (memória local)';
    case 'error':
      return 'Supabase indisponível; memória local';
    case 'not-configured':
    default:
      return 'Memória local (não conectado ao Supabase)';
  }
}

/**
 * Status SÍNCRONO baseado só em env (sem rede). Não confirma conexão.
 * `connected` permanece `false`; use `checkSupabaseConnection()` p/ verificar de verdade.
 */
export function getSupabaseConfigStatus(): SupabaseConnectionStatus {
  const configured = isSupabaseConfigured();
  const state: SupabaseConnectionState = configured ? 'configured' : 'not-configured';

  return {
    configured,
    connected: false,
    modeLabel: modeLabelFor(state),
    reason: configured
      ? 'Variáveis públicas detectadas; conexão não verificada. A persistência Supabase requer usuário autenticado; sem conexão, memória local.'
      : 'Execução local em memória. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para habilitar o Supabase.',
    state,
    checkedAt: null,
    error: null,
    authenticated: false,
  };
}

/**
 * VERIFICAÇÃO REAL DE CONEXÃO (assíncrona, NÃO chamar por frame).
 *
 * - Sem configuração → 'not-configured'.
 * - Faz uma chamada leve ao endpoint de saúde do Supabase Auth
 *   `GET {VITE_SUPABASE_URL}/auth/v1/health` com a anon key pública (sem tocar dados do usuário).
 * - `connected=true` somente se o Supabase responder OK.
 * - Em erro de rede/HTTP → 'error' (jogo continua local).
 * - `authenticated` informado à parte (sessão de usuário), não é `connected`.
 */
export async function checkSupabaseConnection(): Promise<SupabaseConnectionStatus> {
  const checkedAt = new Date().toISOString();
  const base = getSupabaseConfigStatus();

  const { url, anonKey } = getSupabaseCredentials();
  if (!url || !anonKey) {
    return { ...base, state: 'not-configured', connected: false, checkedAt };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      ...base,
      state: 'error',
      connected: false,
      checkedAt,
      error: 'Não foi possível criar o cliente Supabase.',
    };
  }

  // sessão de usuário (não confunde com `connected`)
  let authenticated = false;
  try {
    const session = await client.auth.getSession();
    authenticated = Boolean(session.data.session?.user);
  } catch {
    authenticated = false;
  }

  try {
    const healthUrl = `${url.replace(/\/+$/, '')}/auth/v1/health`;
    const res = await fetch(healthUrl, {
      method: 'GET',
      headers: { apikey: anonKey }, // chave pública anon; nunca service_role
    });

    if (!res.ok) {
      return {
        configured: true,
        connected: false,
        modeLabel: modeLabelFor('error'),
        reason: `Supabase respondeu ${res.status}; memória local mantida.`,
        state: 'error',
        checkedAt,
        error: `HTTP ${res.status}`,
        authenticated,
      };
    }

    return {
      configured: true,
      connected: true,
      modeLabel: modeLabelFor('connected'),
      reason: 'Conexão com o Supabase confirmada. A memória persistente salva com usuário autenticado; sem conexão, memória local.',
      state: 'connected',
      checkedAt,
      error: null,
      authenticated,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      modeLabel: modeLabelFor('error'),
      reason: 'Falha de rede ao verificar o Supabase; memória local mantida.',
      state: 'error',
      checkedAt,
      error: err instanceof Error ? err.message : 'erro desconhecido',
      authenticated,
    };
  }
}
