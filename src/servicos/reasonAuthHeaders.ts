/**
 * Cabeçalho de autenticação pros endpoints `/api/coco/reason*`.
 *
 * Manda só o `access_token` da sessão Supabase que o jogo já mantém após o
 * login — é o token do próprio usuário, expira sozinho e o servidor valida
 * no Supabase Auth. Nenhuma chave de IA (Gemini/OpenRouter) existe no
 * cliente. Sem sessão (modo local de desenvolvimento), devolve vazio e o
 * servidor decide pelo modo local; se ele recusar, o adaptador cai no
 * fallback local como já fazia. Nunca imprime nem guarda o token.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabaseClient';

export async function getReasonAuthHeaders(
  client: SupabaseClient | null = getSupabaseClient(),
): Promise<Record<string, string>> {
  if (!client) return {};
  try {
    const { data, error } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) return {};
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}
