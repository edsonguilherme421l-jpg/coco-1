/** Botão de logout simples. Não mostra token nem dados pessoais. */
import { useAuth } from './AuthProvider';

export function AuthSessionBar() {
  const { signOut } = useAuth();

  return (
    <div className="fixed top-2 right-2 z-50">
      <button
        type="button"
        onClick={() => void signOut()}
        className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-1.5 text-label-md font-label-md text-on-surface shadow-sm hover:bg-surface-container"
      >
        Sair
      </button>
    </div>
  );
}
