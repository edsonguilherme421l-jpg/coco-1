/**
 * Segurança dos endpoints de raciocínio (`/api/coco/reason*`).
 *
 * Desenho (uso pessoal / AI Studio, sem quebrar o jogo local):
 * - Com Supabase configurado no servidor, exige o token de sessão do login
 *   que o jogo já faz (`Authorization: Bearer <access_token>`), validado no
 *   Supabase Auth. Nenhuma chave de IA vai pro cliente; o token é o da
 *   sessão do próprio usuário e expira sozinho.
 * - Allowlist opcional por id/e-mail (`COCO_ALLOWED_USER_IDS` /
 *   `COCO_ALLOWED_EMAILS`): se definida, só essas contas usam a cota.
 * - Segredo compartilhado opcional (`COCO_REASON_SHARED_SECRET`, header
 *   `x-coco-reason-secret`) só pra chamadas servidor-a-servidor/scripts.
 *   Nunca colocar esse segredo no cliente/navegador.
 * - Sem nenhuma autenticação configurada: em produção falha fechado
 *   (503, não queima cota); fora de produção, só aceita requisição vinda
 *   da própria máquina (loopback), que é o uso local/AI Studio pessoal.
 *   `COCO_ALLOW_UNAUTHENTICATED_LOCAL=1` libera o modo local sem login
 *   fora de produção (ex.: preview com proxy interno) e é ignorado em
 *   produção.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { CompactedReasoningPayload } from '../src/personagem/cognitive/geminiPayload.ts';

export interface ReasonAuthConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  sharedSecret?: string;
  allowedUserIds: ReadonlySet<string>;
  allowedEmails: ReadonlySet<string>;
  allowUnauthenticatedLocal: boolean;
  isProduction: boolean;
}

export type ReasonAuthResult =
  | { ok: true; via: 'supabase' | 'shared-secret' | 'local-dev'; userId?: string; email?: string }
  | { ok: false; status: number; errorCode: string; message: string };

function cleanEnv(env: NodeJS.ProcessEnv, ...names: string[]): string | undefined {
  for (const name of names) {
    const raw = env[name]?.trim();
    if (raw) return raw;
  }
  return undefined;
}

function parseList(raw: string | undefined, lowerCase: boolean): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((item) => (lowerCase ? item.trim().toLowerCase() : item.trim()))
      .filter(Boolean),
  );
}

export function resolveReasonAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): ReasonAuthConfig {
  return {
    // A anon key é pública (RLS protege os dados); aqui ela só identifica
    // o projeto ao validar o token do usuário. Nunca service_role.
    supabaseUrl: cleanEnv(env, 'SUPABASE_URL', 'VITE_SUPABASE_URL')?.replace(/\/+$/, ''),
    supabaseAnonKey: cleanEnv(env, 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY'),
    sharedSecret: cleanEnv(env, 'COCO_REASON_SHARED_SECRET'),
    allowedUserIds: parseList(cleanEnv(env, 'COCO_ALLOWED_USER_IDS'), false),
    allowedEmails: parseList(cleanEnv(env, 'COCO_ALLOWED_EMAILS'), true),
    allowUnauthenticatedLocal: /^(1|true|yes)$/i.test(
      cleanEnv(env, 'COCO_ALLOW_UNAUTHENTICATED_LOCAL') ?? '',
    ),
    isProduction: env.NODE_ENV === 'production',
  };
}

export function isLoopbackAddress(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const ip = raw.trim().toLowerCase().replace(/^::ffff:/, '');
  return ip === '::1' || ip === 'localhost' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip);
}

function secretsMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

interface CachedUser {
  userId: string;
  email?: string;
  expiresAtMs: number;
}

const TOKEN_CACHE_TTL_MS = 60_000;
const tokenCache = new Map<string, CachedUser>();

export function clearReasonAuthCacheForTests(): void {
  tokenCache.clear();
}

async function validateSupabaseToken(
  token: string,
  config: ReasonAuthConfig,
  fetchImpl: typeof fetch,
): Promise<{ userId: string; email?: string } | 'invalid' | 'upstream-error'> {
  const cacheKey = createHash('sha256').update(token).digest('hex');
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return { userId: cached.userId, email: cached.email };
  }
  let res: Response;
  try {
    res = await fetchImpl(`${config.supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: config.supabaseAnonKey ?? '',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    return 'upstream-error';
  }
  if (!res.ok) return 'invalid';
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return 'invalid';
  }
  const user = body as { id?: unknown; email?: unknown } | null;
  if (!user || typeof user.id !== 'string' || !user.id) return 'invalid';
  const email = typeof user.email === 'string' ? user.email : undefined;
  if (tokenCache.size > 200) tokenCache.clear();
  tokenCache.set(cacheKey, {
    userId: user.id,
    email,
    expiresAtMs: Date.now() + TOKEN_CACHE_TTL_MS,
  });
  return { userId: user.id, email };
}

export interface ReasonAuthRequest {
  authorization?: string;
  sharedSecretHeader?: string;
  remoteAddress?: string;
}

export async function authorizeReasonRequest(
  request: ReasonAuthRequest,
  config: ReasonAuthConfig,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<ReasonAuthResult> {
  const supabaseConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
  const authConfigured = supabaseConfigured || Boolean(config.sharedSecret);

  if (request.sharedSecretHeader) {
    if (config.sharedSecret && secretsMatch(request.sharedSecretHeader, config.sharedSecret)) {
      return { ok: true, via: 'shared-secret' };
    }
    return {
      ok: false,
      status: 401,
      errorCode: 'UNAUTHORIZED',
      message: 'Invalid credentials for reasoning endpoint.',
    };
  }

  const bearer = /^Bearer\s+(.+)$/i.exec(request.authorization?.trim() ?? '')?.[1]?.trim();
  if (bearer && supabaseConfigured) {
    const validated = await validateSupabaseToken(bearer, config, fetchImpl);
    if (validated === 'upstream-error') {
      return {
        ok: false,
        status: 503,
        errorCode: 'AUTH_UPSTREAM_ERROR',
        message: 'Could not validate session right now. Try again shortly.',
      };
    }
    if (validated === 'invalid') {
      return {
        ok: false,
        status: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Session is invalid or expired. Sign in again.',
      };
    }
    const hasAllowlist = config.allowedUserIds.size > 0 || config.allowedEmails.size > 0;
    const allowed =
      !hasAllowlist ||
      config.allowedUserIds.has(validated.userId) ||
      (validated.email ? config.allowedEmails.has(validated.email.toLowerCase()) : false);
    if (!allowed) {
      return {
        ok: false,
        status: 403,
        errorCode: 'FORBIDDEN',
        message: 'This account is not allowed to use the reasoning endpoint.',
      };
    }
    return { ok: true, via: 'supabase', userId: validated.userId, email: validated.email };
  }

  if (authConfigured) {
    return {
      ok: false,
      status: 401,
      errorCode: 'UNAUTHORIZED',
      message: 'Sign in to use the reasoning endpoint.',
    };
  }

  if (config.isProduction) {
    return {
      ok: false,
      status: 503,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'Reasoning endpoint authentication is not configured on the server.',
    };
  }

  if (config.allowUnauthenticatedLocal || isLoopbackAddress(request.remoteAddress)) {
    return { ok: true, via: 'local-dev' };
  }

  return {
    ok: false,
    status: 401,
    errorCode: 'UNAUTHORIZED',
    message: 'Reasoning endpoint is only available locally without sign-in.',
  };
}

/* ------------------------------------------------------------------ */
/* Validação de payload                                                */
/* ------------------------------------------------------------------ */

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  'cycleNumber',
  'cycleKind',
  'trigger',
  'personality',
  'emotional',
  'worldContext',
  'currentFocusGoalId',
  'focusCommitmentCycles',
  'activeIntention',
  'availableTargets',
  'activeGoals',
  'activeInvestigations',
  'pausedInvestigations',
  'completedTopics',
  'openQuestions',
  'curiosities',
  'researchNotes',
  'currentInterests',
  'pastInterests',
  'recentExperiences',
  'memoryGraph',
  'pendingEvents',
  'conversationContext',
  'recentThoughtTexts',
]);

const VALID_CYCLE_KINDS = new Set(['light', 'deep', 'reactive']);
const VALID_TRIGGERS = new Set([
  'scheduler_light',
  'scheduler_deep',
  'world_event',
  'autonomy_event',
  'discovery',
  'conversation',
  'experiment',
  'manual',
  'resumption',
]);

const ARRAY_CAPS: Record<string, number> = {
  availableTargets: 64,
  activeGoals: 32,
  activeInvestigations: 32,
  pausedInvestigations: 32,
  completedTopics: 32,
  openQuestions: 32,
  curiosities: 32,
  researchNotes: 32,
  currentInterests: 32,
  pastInterests: 32,
  recentExperiences: 32,
  pendingEvents: 32,
  recentThoughtTexts: 16,
};

const MAX_DEPTH = 6;
const MAX_STRING_LENGTH = 2_000;
const MAX_ARRAY_LENGTH = 64;
const MAX_OBJECT_KEYS = 64;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Guarda genérica: profundidade, tamanhos e números finitos em qualquer nível. */
function isBoundedValue(value: unknown, depth: number): boolean {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return value.length <= MAX_STRING_LENGTH;
  if (Array.isArray(value)) {
    return (
      depth < MAX_DEPTH &&
      value.length <= MAX_ARRAY_LENGTH &&
      value.every((item) => isBoundedValue(item, depth + 1))
    );
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    return (
      depth < MAX_DEPTH &&
      entries.length <= MAX_OBJECT_KEYS &&
      entries.every(
        ([key, item]) => key.length <= 80 && isBoundedValue(item, depth + 1),
      )
    );
  }
  return false;
}

export type PayloadValidation =
  | { ok: true; payload: CompactedReasoningPayload }
  | { ok: false; reason: string };

/**
 * Valida e devolve cópia só com os campos conhecidos do payload compactado.
 * Campo desconhecido (ex.: `model` pedido pelo cliente, texto extra pra
 * inflar o prompt) é descartado aqui e nunca chega ao provedor.
 */
export function validateCompactedPayload(body: unknown): PayloadValidation {
  if (!isPlainObject(body)) return { ok: false, reason: 'body must be an object' };
  const b = body;

  if (
    typeof b.cycleNumber !== 'number' ||
    !Number.isInteger(b.cycleNumber) ||
    b.cycleNumber < 0 ||
    b.cycleNumber > 1_000_000_000
  ) {
    return { ok: false, reason: 'cycleNumber must be a non-negative integer' };
  }
  if (typeof b.cycleKind !== 'string' || !VALID_CYCLE_KINDS.has(b.cycleKind)) {
    return { ok: false, reason: 'cycleKind is invalid' };
  }
  if (b.trigger !== undefined && (typeof b.trigger !== 'string' || !VALID_TRIGGERS.has(b.trigger))) {
    return { ok: false, reason: 'trigger is invalid' };
  }
  for (const field of ['personality', 'emotional', 'worldContext'] as const) {
    if (!isPlainObject(b[field])) return { ok: false, reason: `${field} must be an object` };
  }
  for (const [field, cap] of Object.entries(ARRAY_CAPS)) {
    const value = b[field];
    if (value !== undefined && (!Array.isArray(value) || value.length > cap)) {
      return { ok: false, reason: `${field} must be an array of at most ${cap} items` };
    }
  }
  if (
    b.recentThoughtTexts !== undefined &&
    !(b.recentThoughtTexts as unknown[]).every(
      (item) => typeof item === 'string' && item.length <= 500,
    )
  ) {
    return { ok: false, reason: 'recentThoughtTexts must be short strings' };
  }
  if (b.conversationContext !== undefined) {
    if (!isPlainObject(b.conversationContext)) {
      return { ok: false, reason: 'conversationContext must be an object' };
    }
    const playerMessage = b.conversationContext.playerMessage;
    if (playerMessage !== undefined && (typeof playerMessage !== 'string' || playerMessage.length > 1_000)) {
      return { ok: false, reason: 'playerMessage is too long' };
    }
  }
  if (b.memoryGraph !== undefined && !isPlainObject(b.memoryGraph)) {
    return { ok: false, reason: 'memoryGraph must be an object' };
  }
  if (b.activeIntention !== undefined && b.activeIntention !== null && !isPlainObject(b.activeIntention)) {
    return { ok: false, reason: 'activeIntention must be an object or null' };
  }

  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(b)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) continue;
    if (!isBoundedValue(value, 0)) {
      return { ok: false, reason: `${key} exceeds size limits` };
    }
    payload[key] = value;
  }
  return { ok: true, payload: payload as unknown as CompactedReasoningPayload };
}

/* ------------------------------------------------------------------ */
/* Rate limit                                                          */
/* ------------------------------------------------------------------ */

export interface RateLimiter {
  /** true se a chave estourou o limite na janela (e não registra). */
  isLimited(key: string): boolean;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  now?: () => number;
}): RateLimiter {
  const now = options.now ?? (() => Date.now());
  const timestampsByKey = new Map<string, number[]>();
  return {
    isLimited(key: string): boolean {
      const current = now();
      const recent = (timestampsByKey.get(key) ?? []).filter(
        (ts) => current - ts < options.windowMs,
      );
      if (recent.length >= options.maxRequests) {
        timestampsByKey.set(key, recent);
        return true;
      }
      recent.push(current);
      timestampsByKey.set(key, recent);
      if (timestampsByKey.size > 500) {
        for (const [k, list] of timestampsByKey.entries()) {
          if (list.every((ts) => current - ts >= options.windowMs)) {
            timestampsByKey.delete(k);
          }
        }
      }
      return false;
    },
  };
}
