/**
 * Etapa 2B.3 — testes de login, logout e restauração de sessão.
 * Usa fake client; NÃO faz login real; NÃO cria usuário; NÃO toca banco; NÃO usa service_role.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { restoreSupabaseSession, signInWithPassword, signOut, getAuthenticatedOwnerId } from '../src/servicos/supabaseAuth';

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${msg}`);
    console.error(`  ✗ ${name}\n      ${msg}`);
  }
}
function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }
function assertEq<T>(a: T, b: T, msg: string): void { if (a !== b) throw new Error(`${msg} — esperado ${String(b)}, recebido ${String(a)}`); }

const USER = { id: '11111111-1111-1111-1111-111111111111' };
const SESSION = { user: USER, access_token: 'hidden', refresh_token: 'hidden' };

interface FakeCalls { signIn: number; signOut: number; lastEmail?: string; }

function fakeClient(opts: {
  signInError?: { message: string } | null;
  signOutError?: { message: string } | null;
  session?: unknown;
  sessionError?: { message: string } | null;
  user?: unknown;
  userError?: { message: string } | null;
  calls?: FakeCalls;
}): SupabaseClient {
  const calls = opts.calls;
  const auth = {
    async signInWithPassword(args: { email: string; password: string }) {
      if (calls) { calls.signIn += 1; calls.lastEmail = args.email; }
      return opts.signInError
        ? { data: { user: null, session: null }, error: opts.signInError }
        : { data: { user: USER, session: SESSION }, error: null };
    },
    async signOut() {
      if (calls) calls.signOut += 1;
      return { error: opts.signOutError ?? null };
    },
    async getSession() {
      return { data: { session: opts.session ?? null }, error: opts.sessionError ?? null };
    },
    async getUser() {
      return { data: { user: opts.user ?? null }, error: opts.userError ?? null };
    },
  };
  return { auth } as unknown as SupabaseClient;
}

async function main(): Promise<void> {
  console.log('\n=== Etapa 2B.3 — auth (offline, fake client) ===\n');

  await test('login com e-mail + senha chama signInWithPassword; não retorna token', async () => {
    const calls: FakeCalls = { signIn: 0, signOut: 0 };
    const client = fakeClient({ calls });
    const res = await signInWithPassword(client, '  user@example.com  ', 'secreta');
    assertEq(res.ok, true, 'login ok');
    assertEq(calls.signIn, 1, 'signInWithPassword chamado');
    assertEq(calls.lastEmail, 'user@example.com', 'e-mail trim');
    assert(!('session' in res) && !('user' in res) && !('token' in res), 'sem token na resposta');
  });

  await test('login com erro retorna mensagem clara; não cria usuário', async () => {
    const calls: FakeCalls = { signIn: 0, signOut: 0 };
    const client = fakeClient({ calls, signInError: { message: 'Invalid login credentials' } });
    const res = await signInWithPassword(client, 'user@example.com', 'errada');
    assertEq(res.ok, false, 'falha');
    assert(res.ok === false && res.error.length > 0, 'mensagem de erro');
    assertEq(calls.signIn, 1, 'só signIn, sem signUp');
  });

  await test('login sem e-mail/senha não chama Supabase', async () => {
    const calls: FakeCalls = { signIn: 0, signOut: 0 };
    const client = fakeClient({ calls });
    const res = await signInWithPassword(client, '', 'x');
    assertEq(res.ok, false, 'falha');
    assertEq(calls.signIn, 0, 'não chama signInWithPassword');
  });

  await test('cliente null (não configurado) -> erro claro', async () => {
    const res = await signInWithPassword(null, 'user@example.com', 'x');
    assertEq(res.ok, false, 'falha');
  });

  await test('logout chama signOut; não remove dados', async () => {
    const calls: FakeCalls = { signIn: 0, signOut: 0 };
    const client = fakeClient({ calls });
    const res = await signOut(client);
    assertEq(res.ok, true, 'logout ok');
    assertEq(calls.signOut, 1, 'signOut chamado');
  });

  await test('logout com erro retorna falha', async () => {
    const client = fakeClient({ signOutError: { message: 'nope' } });
    const res = await signOut(client);
    assertEq(res.ok, false, 'falha');
  });

  await test('restauração: getSession + getUser verifica usuário real', async () => {
    const client = fakeClient({ session: SESSION, user: USER });
    const restored = await restoreSupabaseSession(client);
    assert(restored !== null, 'sessão restaurada');
    assertEq(restored!.user.id, USER.id, 'user id');
  });

  await test('restauração: sem sessão -> null', async () => {
    const client = fakeClient({ session: null, user: null });
    const restored = await restoreSupabaseSession(client);
    assertEq(restored, null, 'null');
  });

  await test('restauração: sessão persistida mas getUser inválido -> null', async () => {
    const client = fakeClient({ session: SESSION, user: null, userError: { message: 'bad' } });
    const restored = await restoreSupabaseSession(client);
    assertEq(restored, null, 'null');
  });

  await test('ownerId = auth.uid(); não inventa', async () => {
    assertEq(getAuthenticatedOwnerId(USER as never), USER.id, 'user.id');
    assertEq(getAuthenticatedOwnerId(null), null, 'null');
    assertEq(getAuthenticatedOwnerId({ id: '' } as never), null, 'vazio');
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error('erro fatal no teste', err); process.exitCode = 1; });
