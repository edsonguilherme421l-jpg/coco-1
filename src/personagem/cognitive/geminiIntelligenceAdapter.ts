import {
  compactReasoningRequestForAI,
  sanitizeCentralReasoningResponse,
} from './geminiPayload';
import {
  LocalRuleBasedIntelligence,
  type CocoCentralIntelligencePort,
} from './ports';
import type { CentralReasoningRequest, CentralReasoningResponse } from './types';
import { getReasonAuthHeaders } from '../../servicos/reasonAuthHeaders';

export interface GeminiIntelligenceAdapterOptions {
  endpoint?: string;
  timeoutMs?: number;
  minExternalIntervalMs?: number;
  urgentBypassMinIntervalMs?: number;
  backoffOnFailureMs?: number;
  fetchImpl?: typeof fetch;
  /** Cabeçalho de sessão pros endpoints de raciocínio (padrão: sessão Supabase). */
  getAuthHeaders?: () => Promise<Record<string, string>>;
  now?: () => number;
  fallbackPort?: CocoCentralIntelligencePort;
  isOnline?: () => boolean;
}

export interface GeminiAdapterStatus {
  activeSource: 'gemini' | 'openrouter' | 'local-fallback';
  activeModel: string;
  consecutiveFailures: number;
  backoffRemainingMs: number;
  lastSuccessAtMs: number;
  lastFallbackReason: string | null;
}

export class GeminiIntelligenceAdapter implements CocoCentralIntelligencePort {
  public readonly mode = 'external-ai' as const;
  public readonly modelLabel = 'gemini-4-hydrogen';

  private readonly endpoint: string;
  private readonly timeoutMs: number;
  private readonly minExternalIntervalMs: number;
  private readonly urgentBypassMinIntervalMs: number;
  private readonly backoffOnFailureMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly getAuthHeaders: () => Promise<Record<string, string>>;
  private readonly now: () => number;
  private readonly fallbackPort: CocoCentralIntelligencePort;
  private readonly isOnline: () => boolean;

  private lastExternalAttemptAtMs = 0;
  private lastSuccessAtMs = 0;
  private backoffUntilMs = 0;
  private consecutiveFailures = 0;
  private activeSource: 'gemini' | 'openrouter' | 'local-fallback' = 'gemini';
  private activeModel = 'gemini-4-hydrogen';
  private lastFallbackReason: string | null = null;

  constructor(options: GeminiIntelligenceAdapterOptions = {}) {
    this.endpoint = options.endpoint ?? '/api/coco/reason';
    this.timeoutMs = Math.max(1000, options.timeoutMs ?? 35000);
    this.minExternalIntervalMs = Math.max(0, options.minExternalIntervalMs ?? 7000);
    this.urgentBypassMinIntervalMs = Math.max(0, options.urgentBypassMinIntervalMs ?? 2000);
    this.backoffOnFailureMs = Math.max(1000, options.backoffOnFailureMs ?? 30000);
    this.fetchImpl =
      options.fetchImpl ??
      ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
    this.getAuthHeaders = options.getAuthHeaders ?? (() => getReasonAuthHeaders());
    this.now = options.now ?? (() => Date.now());
    this.fallbackPort = options.fallbackPort ?? new LocalRuleBasedIntelligence();
    this.isOnline =
      options.isOnline ??
      (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  }

  public getStatus(): GeminiAdapterStatus {
    const currentNow = this.now();
    return {
      activeSource: this.activeSource,
      activeModel: this.activeModel,
      consecutiveFailures: this.consecutiveFailures,
      backoffRemainingMs: Math.max(0, this.backoffUntilMs - currentNow),
      lastSuccessAtMs: this.lastSuccessAtMs,
      lastFallbackReason: this.lastFallbackReason,
    };
  }

  public async reasonCycle(
    request: CentralReasoningRequest,
  ): Promise<CentralReasoningResponse> {
    const currentNow = this.now();

    if (!this.isOnline()) {
      return this.runFallback(request, 'offline');
    }

    if (currentNow < this.backoffUntilMs) {
      return this.runFallback(request, 'backoff');
    }

    const isHighValueCycle =
      request.cycleKind === 'deep' ||
      request.trigger === 'discovery' ||
      request.trigger === 'conversation' ||
      request.trigger === 'experiment' ||
      request.trigger === 'resumption';

    const elapsedSinceAttempt =
      this.lastExternalAttemptAtMs > 0 ? currentNow - this.lastExternalAttemptAtMs : Infinity;
    const requiredSpacing = isHighValueCycle
      ? this.urgentBypassMinIntervalMs
      : this.minExternalIntervalMs;

    if (elapsedSinceAttempt < requiredSpacing) {
      return this.runFallback(request, 'pacing');
    }

    this.lastExternalAttemptAtMs = currentNow;
    const compacted = compactReasoningRequestForAI(request);

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const authHeaders = await this.getAuthHeaders().catch(() => ({}));
      const res = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify(compacted),
        signal: controller.signal,
      });

      if (!res.ok) {
        const isConfigOrQuota = res.status === 503 || res.status === 429;
        this.registerFailure(
          currentNow,
          `http_${res.status}`,
          isConfigOrQuota ? this.backoffOnFailureMs * 2 : this.backoffOnFailureMs,
        );
        return this.runFallback(request, `http_${res.status}`);
      }

      const json = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        model?: string;
        fallbackUsed?: boolean;
        primaryErrorCode?: string;
        reasoning?: unknown;
      };

      if (!json || json.ok === false || !json.reasoning || typeof json.reasoning !== 'object') {
        this.registerFailure(currentNow, 'invalid_payload', this.backoffOnFailureMs);
        return this.runFallback(request, 'invalid_payload');
      }

      const sanitized = sanitizeCentralReasoningResponse(json.reasoning, request);
      if (!sanitized.thoughtText && !sanitized.replyText && !sanitized.intention) {
        this.registerFailure(currentNow, 'empty_sanitized_reasoning', this.backoffOnFailureMs);
        return this.runFallback(request, 'empty_sanitized_reasoning');
      }

      this.consecutiveFailures = 0;
      this.backoffUntilMs = 0;
      this.activeSource = json.provider === 'openrouter' ? 'openrouter' : 'gemini';
      this.activeModel =
        typeof json.model === 'string' && json.model.trim() ? json.model.trim() : this.modelLabel;
      this.lastSuccessAtMs = currentNow;
      this.lastFallbackReason =
        json.provider === 'openrouter' && json.primaryErrorCode
          ? `primary:${json.primaryErrorCode}`
          : null;
      return sanitized;
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      this.registerFailure(
        currentNow,
        isAbort ? 'timeout' : 'network_error',
        this.backoffOnFailureMs,
      );
      return this.runFallback(request, isAbort ? 'timeout' : 'network_error');
    } finally {
      clearTimeout(timer);
    }
  }

  private registerFailure(atMs: number, reason: string, backoffMs: number): void {
    this.consecutiveFailures += 1;
    this.backoffUntilMs = atMs + backoffMs;
    this.activeSource = 'local-fallback';
    this.activeModel = this.fallbackPort.modelLabel;
    this.lastFallbackReason = reason;
  }

  private async runFallback(
    request: CentralReasoningRequest,
    reason: string,
  ): Promise<CentralReasoningResponse> {
    this.activeSource = 'local-fallback';
    this.activeModel = this.fallbackPort.modelLabel;
    this.lastFallbackReason = reason;
    return this.fallbackPort.reasonCycle(request);
  }
}
