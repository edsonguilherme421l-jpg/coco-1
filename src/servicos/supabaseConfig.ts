export interface SupabaseConnectionStatus {
  configured: boolean;
  connected: boolean;
  modeLabel: string;
  reason: string;
}

/**
 * Lê apenas variáveis públicas VITE_SUPABASE_* sem armazenar nenhuma chave no código.
 * Nesta Etapa 1 o Supabase ainda não está conectado.
 */
export function getSupabaseConfigStatus(): SupabaseConnectionStatus {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  const hasEnvVars = Boolean(url && url.trim() && anonKey && anonKey.trim());

  return {
    configured: hasEnvVars,
    connected: false,
    modeLabel: 'Memória local (não conectado ao Supabase)',
    reason: hasEnvVars
      ? 'Variáveis públicas detectadas, aguardando implementação do cliente Supabase na etapa de persistência.'
      : 'Execução local em memória. Cliente Supabase será conectado na etapa de persistência.',
  };
}
