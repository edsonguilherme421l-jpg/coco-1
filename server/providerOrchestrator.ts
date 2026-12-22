import {
  COCO_GEMINI_MODEL,
  reasonCocoWithGemini,
  type GeminiReasonResult,
} from './geminiReasoner.ts';
import {
  DEFAULT_OPENROUTER_MODEL,
  reasonCocoWithOpenRouter,
  type OpenRouterReasonResult,
} from './openrouterReasoner.ts';
import type { CompactedReasoningPayload } from '../src/personagem/cognitive/geminiPayload.ts';

export type ExternalProviderId = 'gemini' | 'openrouter';

export interface CascadeReasonResult {
  ok: boolean;
  status: number;
  provider: ExternalProviderId;
  model: string;
  fallbackUsed: boolean;
  primaryErrorCode?: string;
  reasoning?: unknown;
  errorCode?: string;
  message?: string;
  diagnostic?: OpenRouterReasonResult['diagnostic'];
}

export interface ProviderOrchestratorOptions {
  geminiReasoner?: (payload: CompactedReasoningPayload) => Promise<GeminiReasonResult>;
  openrouterReasoner?: (payload: CompactedReasoningPayload) => Promise<OpenRouterReasonResult>;
  now?: () => number;
  geminiCooldownMs?: number;
  openrouterCooldownMs?: number;
}

export function isRecoverableGeminiFailure(result: {
  status: number;
  errorCode?: string;
}): boolean {
  if (
    result.status === 429 ||
    result.status === 502 ||
    result.status === 503 ||
    result.status === 504
  ) {
    return true;
  }
  return (
    result.errorCode === 'RESOURCE_EXHAUSTED' ||
    result.errorCode === 'GEMINI_TIMEOUT' ||
    result.errorCode === 'GEMINI_UPSTREAM_ERROR' ||
    result.errorCode === 'GEMINI_API_KEY_NOT_CONFIGURED' ||
    result.errorCode === 'GEMINI_EMPTY_RESPONSE'
  );
}

/**
 * Orquestrador de provedores externos no servidor:
 *  1. Gemini (provedor principal)
 *  2. OpenRouter (provedor alternativo quando Gemini falha de forma recuperável: 429, 503, 504, 502 ou sem chave)
 *  3. Em falha de ambos, retorna erro seguro para que o cliente acione o fallback local.
 *
 * Também evita chamadas simultâneas duplicadas para o mesmo ciclo e respeita cooldown curto
 * em erros de cota/indisponibilidade, sem nunca abandonar a prioridade do Gemini após o cooldown.
 */
export function createCocoReasonOrchestrator(options: ProviderOrchestratorOptions = {}) {
  const geminiReasoner = options.geminiReasoner ?? reasonCocoWithGemini;
  const openrouterReasoner = options.openrouterReasoner ?? reasonCocoWithOpenRouter;
  const now = options.now ?? (() => Date.now());
  const defaultGeminiCooldownMs = options.geminiCooldownMs ?? 45_000;
  const defaultOpenrouterCooldownMs = options.openrouterCooldownMs ?? 30_000;

  let geminiCooldownUntilMs = 0;
  let lastGeminiErrorCode: string | undefined;
  let openrouterCooldownUntilMs = 0;
  const inFlightByCycleKey = new Map<string, Promise<CascadeReasonResult>>();

  async function executeCascade(payload: CompactedReasoningPayload): Promise<CascadeReasonResult> {
    const currentNow = now();
    let geminiErrorCode: string | undefined;
    let geminiLastResult: GeminiReasonResult | null = null;

    // 1. Tentar provedor principal: Gemini (se fora de cooldown)
    if (currentNow >= geminiCooldownUntilMs) {
      geminiLastResult = await geminiReasoner(payload);
      if (geminiLastResult.ok) {
        geminiCooldownUntilMs = 0;
        lastGeminiErrorCode = undefined;
        return {
          ok: true,
          status: 200,
          provider: 'gemini',
          model: geminiLastResult.model,
          fallbackUsed: false,
          reasoning: geminiLastResult.reasoning,
        };
      }

      geminiErrorCode = geminiLastResult.errorCode ?? `GEMINI_HTTP_${geminiLastResult.status}`;
      if (!isRecoverableGeminiFailure(geminiLastResult)) {
        return {
          ok: false,
          status: geminiLastResult.status,
          provider: 'gemini',
          model: geminiLastResult.model,
          fallbackUsed: false,
          errorCode: geminiLastResult.errorCode,
          message: geminiLastResult.message,
        };
      }

      const cooldownMs =
        geminiLastResult.status === 429 || geminiLastResult.errorCode === 'GEMINI_API_KEY_NOT_CONFIGURED'
          ? Math.max(defaultGeminiCooldownMs, 60_000)
          : defaultGeminiCooldownMs;
      geminiCooldownUntilMs = now() + cooldownMs;
      lastGeminiErrorCode = geminiErrorCode;
    } else {
      geminiErrorCode = lastGeminiErrorCode ?? 'GEMINI_COOLDOWN';
    }

    // 2. Provedor alternativo: OpenRouter (se fora de cooldown)
    if (now() >= openrouterCooldownUntilMs) {
      const orResult = await openrouterReasoner(payload);
      if (orResult.ok) {
        openrouterCooldownUntilMs = 0;
        return {
          ok: true,
          status: 200,
          provider: 'openrouter',
          model: orResult.model,
          fallbackUsed: true,
          primaryErrorCode: geminiErrorCode,
          reasoning: orResult.reasoning,
          diagnostic: orResult.diagnostic,
        };
      }

      const orCooldown =
        orResult.status === 429 || orResult.errorCode === 'OPENROUTER_API_KEY_NOT_CONFIGURED'
          ? Math.max(defaultOpenrouterCooldownMs, 60_000)
          : defaultOpenrouterCooldownMs;
      openrouterCooldownUntilMs = now() + orCooldown;

      return {
        ok: false,
        status: orResult.status,
        provider: 'openrouter',
        model: orResult.model,
        fallbackUsed: true,
        primaryErrorCode: geminiErrorCode,
        errorCode: orResult.errorCode,
        message: orResult.message,
        diagnostic: orResult.diagnostic,
      };
    }

    // Ambos provedores externos em cooldown no momento -> aciona fallback local rapidamente
    return {
      ok: false,
      status: geminiLastResult?.status ?? 503,
      provider: 'openrouter',
      model: DEFAULT_OPENROUTER_MODEL,
      fallbackUsed: true,
      primaryErrorCode: geminiErrorCode ?? `GEMINI_${COCO_GEMINI_MODEL}_UNAVAILABLE`,
      errorCode: 'EXTERNAL_PROVIDERS_UNAVAILABLE',
      message: 'Primary and secondary external AI providers are temporarily unavailable.',
    };
  }

  return async function reasonWithProviders(
    payload: CompactedReasoningPayload,
  ): Promise<CascadeReasonResult> {
    const cycleKey = `${payload.cycleNumber}:${payload.cycleKind}:${payload.trigger}`;
    const existing = inFlightByCycleKey.get(cycleKey);
    if (existing) {
      return existing;
    }

    const promise = executeCascade(payload).finally(() => {
      inFlightByCycleKey.delete(cycleKey);
    });
    inFlightByCycleKey.set(cycleKey, promise);
    return promise;
  };
}
