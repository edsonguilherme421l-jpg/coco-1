/**
 * Etapa 2B.3 — tela simples de login (e-mail + senha). Sem cadastro público.
 */
import { useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';

export function LoginScreen() {
  const { signIn, error, isConfigured, clearError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const message = localError ?? error;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    clearError();

    if (!email.trim() || !password) {
      setLocalError('Informe e-mail e senha.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-surface px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm bg-surface-container-low border border-outline-variant/30 rounded-2xl p-6 flex flex-col gap-4"
        aria-label="Login"
      >
        <div>
          <h1 className="font-headline-sm text-headline-sm text-on-surface">Entrar</h1>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Acesse sua conta para ativar a memória persistente.
          </p>
        </div>

        {!isConfigured && (
          <p className="font-body-sm text-body-sm text-error" role="alert">
            Supabase não está configurado. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.
          </p>
        )}

        <label className="flex flex-col gap-1 font-label-md text-label-md text-on-surface">
          E-mail
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="rounded-lg border border-outline-variant/40 bg-surface px-3 py-2 text-on-surface"
          />
        </label>

        <label className="flex flex-col gap-1 font-label-md text-label-md text-on-surface">
          Senha
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="rounded-lg border border-outline-variant/40 bg-surface px-3 py-2 text-on-surface"
          />
        </label>

        {message && (
          <p className="font-body-sm text-body-sm text-error" role="alert">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !isConfigured}
          className="rounded-lg bg-primary px-4 py-2 text-on-primary disabled:opacity-60"
        >
          {submitting ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
