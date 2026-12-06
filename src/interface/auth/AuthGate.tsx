/**
 * Etapa 2B.3 — gate de autenticação.
 *
 * Renderiza `LoginScreen` até haver usuário autenticado.
 * Só monta `children` (app + persistência da mente) APÓS confirmar autenticação.
 * Não altera `WorldCanvas3D`, autonomia, navegação, criaturas nem mundo 3D.
 */
import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider';
import { LoginScreen } from './LoginScreen';
import { AuthSessionBar } from './AuthSessionBar';

export function AuthGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, isConfigured } = useAuth();
  const allowDevLocalMode = import.meta.env.DEV && !isConfigured;

  if (allowDevLocalMode) {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-surface text-on-surface-variant font-body-sm">
        Verificando sessão…
      </div>
    );
  }

  if (!isAuthenticated) return <LoginScreen />;

  return (
    <>
      <AuthSessionBar />
      {children}
    </>
  );
}
