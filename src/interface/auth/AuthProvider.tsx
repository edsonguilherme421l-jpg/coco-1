/**
 * Etapa 2B.3 — provider de autenticação mínima (não altera simulação/mundo 3D).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../../servicos/supabaseClient';
import {
  getAuthenticatedOwnerId,
  restoreSupabaseSession,
  signInWithPassword,
  signOut as signOutService,
  type AuthResult,
} from '../../servicos/supabaseAuth';

export interface AuthContextValue {
  /** cliente Supabase público (anon), ou null se não configurado. */
  client: SupabaseClient | null;
  /** há URL + anon key públicas. Não significa autenticado. */
  isConfigured: boolean;
  /** sessão restaurada e usuário verificado. */
  isAuthenticated: boolean;
  /** verificação inicial em andamento. */
  isLoading: boolean;
  /** usuário autenticado (não renderizado automaticamente; não expõe token). */
  user: User | null;
  /** owner_id = `user.id` == `auth.uid()`. Nunca inventado. */
  ownerId: string | null;
  /** mensagem de erro de login/logout. */
  error: string | null;
  /** login e-mail + senha. */
  signIn: (email: string, password: string) => Promise<AuthResult>;
  /** logout. */
  signOut: () => Promise<AuthResult>;
  /** limpa erro. */
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useMemo<SupabaseClient | null>(() => getSupabaseClient(), []);
  const isConfigured = useMemo<boolean>(() => isSupabaseConfigured(), []);
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Ao iniciar, verificar sessão válida; escutar mudanças de auth.
  useEffect(() => {
    let mounted = true;

    async function restore() {
      try {
        const restored = await restoreSupabaseSession(client);
        if (!mounted) return;
        setUser(restored?.user ?? null);
        setSession(restored?.session ?? null);
      } catch {
        if (!mounted) return;
        setUser(null);
        setSession(null);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    void restore();

    const subscription = client?.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription?.data.subscription.unsubscribe();
    };
  }, [client]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      setError(null);
      const result = await signInWithPassword(client, email, password);
      if (!result.ok) setError(result.error);
      return result;
    },
    [client],
  );

  const signOut = useCallback(async (): Promise<AuthResult> => {
    setError(null);
    const result = await signOutService(client);
    if (!result.ok) {
      setError(result.error);
    } else {
      setUser(null);
      setSession(null);
    }
    return result;
  }, [client]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      client,
      isConfigured,
      isAuthenticated: Boolean(user && session),
      isLoading,
      user,
      ownerId: getAuthenticatedOwnerId(user),
      error,
      signIn,
      signOut,
      clearError,
    }),
    [client, isConfigured, user, session, isLoading, error, signIn, signOut, clearError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
