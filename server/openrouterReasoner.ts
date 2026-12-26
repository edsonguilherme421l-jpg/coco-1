import type { CompactedReasoningPayload } from '../src/personagem/cognitive/geminiPayload.ts';

export const OPENROUTER_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
/**
 * Rota de modelos gratuitos capazes, em ordem: o roteador genérico já
 * sorteou modelo minúsculo que ecoa o esquema. Se um cair, o próximo assume.
 */
export const OPENROUTER_FREE_MODEL_ROUTE = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
  'openrouter/free',
] as const;
const OPENROUTER_TIMEOUT_MS = 22000;

/**
 * Plano B enxuto: modelos gratuitos roteados falhavam com a instrução
 * completa do Gemini + contrato gigante + payload inteiro (502 nas 3
 * tentativas dentro do jogo em 18/12/2026, embora prompt pequeno isolado
 * funcionasse). Aqui vai só o essencial: regras curtas, contrato mínimo e
 * payload podado — pensamento/intenção/resposta, sem os campos raros.
 */
const OPENROUTER_SYSTEM = `Você é o raciocínio de Coco, pequeno explorador curioso do Bosque dos Vagalumes. Responda em português natural do Brasil, em 1ª pessoa, sem repetir recentThoughtTexts. Sem energia nem cansaço. Interesses PC, jogos, jazz e desenho são tempero leve. Escolha intenção apenas entre investigate_target, explore_novelty, observe_focus, revisit_interest, seek_connection, com targetId somente de availableTargets ou null. Não invente descoberta nem conclua investigação sem achados prévios.
Responda APENAS um objeto JSON válido, sem markdown, neste formato mínimo:
{"thoughtText":"A luz na água tá desenhando círculos de novo, quero espiar de perto.","thoughtSignature":"riacho:circulos-de-luz","intention":{"type":"observe_focus","summary":"Observar a margem do riacho","reason":"Curiosidade alta com as luzinhas","priority":70,"targetId":null}}
Em conversa com o jogador, inclua também "replyText" (até 420 caracteres) e "conversationKnowledgeBasis" (confirmed_memory|hypothesis|unknown|mixed). Omita campos opcionais que não se aplicam.`;

export type OpenRouterFailureKind =
  | 'http'
  | 'format'
  | 'empty'
  | 'network'
  | 'timeout'
  | 'not_configured';

export interface OpenRouterDiagnostic {
  failureKind?: OpenRouterFailureKind;
  httpStatus?: number;
  attempts: number;
  payloadChars: number;
  recoveredPlainText?: boolean;
}

export interface OpenRouterReasonResult {
  ok: boolean;
  status: number;
  provider: 'openrouter';
  model: string;
  reasoning?: unknown;
  errorCode?: string;
  message?: string;
  diagnostic?: OpenRouterDiagnostic;
}

export interface OpenRouterReasonOptions {
  apiKey?: string;
  model?: string;
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Allowlist de modelos: só os gratuitos capazes já usados na rota.
 * Modelo pedido pelo cliente (ou posto no env) fora da lista é ignorado e
 * cai no padrão gratuito — ninguém gasta a chave do servidor em modelo pago.
 */
export const OPENROUTER_ALLOWED_MODELS: ReadonlySet<string> = new Set([
  DEFAULT_OPENROUTER_MODEL,
  ...OPENROUTER_FREE_MODEL_ROUTE,
]);

export function resolveOpenRouterModel(overrideModel?: string): string {
  const fromOverride = typeof overrideModel === 'string' ? overrideModel.trim() : '';
  if (fromOverride && OPENROUTER_ALLOWED_MODELS.has(fromOverride)) return fromOverride;
  const fromEnv = (process.env.OPENROUTER_MODEL ?? '').trim();
  if (fromEnv && OPENROUTER_ALLOWED_MODELS.has(fromEnv)) return fromEnv;
  return DEFAULT_OPENROUTER_MODEL;
}

export function isOpenRouterServerConfigured(apiKeyOverride?: string): boolean {
  const raw = apiKeyOverride ?? process.env.OPENROUTER_API_KEY ?? '';
  return Boolean(raw.trim());
}

function shortText(value: unknown, max = 110): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/**
 * Payload podado pro plano B: mantém o que decide pensamento/intenção e
 * corta listas, resumos longos e o grafo de memória detalhado.
 */
export function compactPayloadForOpenRouter(
  payload: CompactedReasoningPayload,
): Record<string, unknown> {
  const p = payload as unknown as Record<string, any>;
  const list = (value: unknown, n: number): any[] =>
    Array.isArray(value) ? value.slice(0, n) : [];
  return {
    cycleNumber: p.cycleNumber,
    cycleKind: p.cycleKind,
    trigger: p.trigger,
    emotional: p.emotional,
    worldContext: p.worldContext,
    activeIntention: p.activeIntention
      ? {
          type: p.activeIntention.type,
          summary: shortText(p.activeIntention.summary),
          targetId: p.activeIntention.targetId ?? null,
        }
      : null,
    availableTargets: list(p.availableTargets, 14)
      .filter((t) => !t?.blockedCount)
      .map((t) => ({ id: t.id, label: shortText(t.label, 60) })),
    activeGoals: list(p.activeGoals, 3).map((g) => ({
      description: shortText(g.description),
      progress: g.progress,
    })),
    activeInvestigations: list(p.activeInvestigations, 3).map((i) => ({
      topic: shortText(i.topic, 70),
      question: shortText(i.question),
      findingsCount: i.findingsCount,
    })),
    openQuestions: list(p.openQuestions, 3).map((q) => ({
      question: shortText(q.question),
    })),
    curiosities: list(p.curiosities, 3).map((c) => ({ topic: shortText(c.topic, 70) })),
    researchNotes: list(p.researchNotes, 3).map((n) => ({
      title: shortText(n.title, 80),
      status: n.status,
      evidenceCount: n.evidenceCount,
    })),
    currentInterests: list(p.currentInterests, 4).map((i) => ({
      topic: shortText(i.topic, 70),
    })),
    recentExperiences: list(p.recentExperiences, 4).map((e) => ({
      description: shortText(e.description),
      location: shortText(e.location, 60) || undefined,
    })),
    memoryTitles: [
      ...list(p.memoryGraph?.relatedNodes, 4),
      ...list(p.memoryGraph?.neighborNodes, 3),
    ].map((n) => shortText(n.title, 80)).filter(Boolean),
    pendingEvents: list(p.pendingEvents, 2).map((e) => ({
      kind: e.kind,
      title: shortText(e.title, 80),
      description: shortText(e.description, 180),
      targetId: e.targetId ?? null,
    })),
    ...(p.conversationContext
      ? {
          conversationContext: {
            playerMessage: shortText(p.conversationContext.playerMessage, 300),
            inferredTopic: shortText(p.conversationContext.inferredTopic, 70),
            hasRelevantMemories: Boolean(p.conversationContext.hasRelevantMemories),
          },
        }
      : {}),
    recentThoughtTexts: list(p.recentThoughtTexts, 4).map((t) => shortText(t, 130)),
  };
}

function extractTextFromMessageContent(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (content && typeof content === 'object' && !Array.isArray(content)) {
    // Alguns modelos devolvem o objeto já parseado no content.
    return JSON.stringify(content);
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as any).text === 'string') {
          return (part as any).text;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  return '';
}

export function parseJsonObjectFromModelText(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const tryParseObject = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };
  const direct = tryParseObject(trimmed);
  if (direct) return direct;
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch?.[1]) {
    const unfenced = tryParseObject(fenceMatch[1].trim());
    if (unfenced) return unfenced;
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParseObject(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }
  // JSON com vírgula sobrando antes de } ou ] — erro comum de modelo grátis.
  const repaired = trimmed.replace(/,\s*([}\]])/g, '$1');
  if (repaired !== trimmed) {
    const fixed = tryParseObject(repaired.slice(repaired.indexOf('{'), repaired.lastIndexOf('}') + 1));
    if (fixed) return fixed;
  }
  return null;
}

/**
 * Tolerância a formato: se o modelo respondeu texto puro aproveitável em
 * vez de JSON, vira pensamento (ou resposta, em conversa) em vez de 502.
 */
export function reasoningFromPlainText(
  rawText: string,
  isConversation: boolean,
): Record<string, unknown> | null {
  const text = rawText
    .replace(/```[a-z]*|```/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
  if (text.length < 12 || /^[{[]/.test(text)) return null;
  // Raciocínio meta vazado do modelo não é pensamento do Coco: rejeita e
  // deixa a próxima tentativa (sem response_format) sortear outro modelo.
  if (
    /\b(we need to|the user|as an ai|json|system prompt|respond as|i should|let me think)\b/i.test(
      text,
    ) ||
    /pensamento curto|até 180 caracteres|^string$/i.test(text)
  ) {
    return null;
  }
  const signature = `openrouter-texto:${text.slice(0, 24).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return isConversation
    ? {
        replyText: text,
        conversationKnowledgeBasis: 'unknown',
        thoughtText: text.slice(0, 180),
        thoughtSignature: signature,
      }
    : { thoughtText: text.slice(0, 180), thoughtSignature: signature };
}

interface OpenRouterChatCompletionPayload {
  model?: string;
  choices?: Array<{ message?: { content?: unknown; reasoning?: unknown } }>;
  error?: { message?: string; code?: string | number };
}

function mapOpenRouterHttpFailure(
  status: number,
  model: string,
  diagnostic: OpenRouterDiagnostic,
): OpenRouterReasonResult {
  const base = { ok: false, provider: 'openrouter' as const, model, diagnostic };
  if (status === 429) {
    return { ...base, status: 429, errorCode: 'OPENROUTER_RATE_LIMITED', message: 'OpenRouter rate limit reached.' };
  }
  if (status === 401 || status === 403) {
    return { ...base, status: 502, errorCode: 'OPENROUTER_AUTH_ERROR', message: 'OpenRouter authentication failed on server.' };
  }
  if (status === 402) {
    return { ...base, status: 503, errorCode: 'OPENROUTER_QUOTA_EXHAUSTED', message: 'OpenRouter credit or quota limit reached.' };
  }
  if (status >= 500) {
    return { ...base, status: status === 504 ? 504 : 503, errorCode: 'OPENROUTER_UPSTREAM_ERROR', message: 'OpenRouter upstream service is temporarily unavailable.' };
  }
  return { ...base, status: 502, errorCode: 'OPENROUTER_UPSTREAM_ERROR', message: 'Unable to complete OpenRouter reasoning request.' };
}

function logDiagnostic(diagnostic: OpenRouterDiagnostic, model: string, ok: boolean): void {
  // Sem corpo, sem chave: só o tipo da falha pra separar HTTP de formato.
  console.warn(
    `[openrouter] ${ok ? 'ok' : 'falha'} kind=${diagnostic.failureKind ?? 'none'} ` +
      `http=${diagnostic.httpStatus ?? '-'} attempts=${diagnostic.attempts} ` +
      `payloadChars=${diagnostic.payloadChars} model=${model}` +
      (diagnostic.recoveredPlainText ? ' recovered=plain-text' : ''),
  );
}

export async function reasonCocoWithOpenRouter(
  payload: CompactedReasoningPayload,
  options: OpenRouterReasonOptions = {},
): Promise<OpenRouterReasonResult> {
  const apiKey = (options.apiKey ?? process.env.OPENROUTER_API_KEY ?? '').trim();
  const requestedModel = resolveOpenRouterModel(options.model);
  const compacted = compactPayloadForOpenRouter(payload);
  const userContent = `Estado atual de Coco (JSON):\n${JSON.stringify(compacted)}`;
  const payloadChars = OPENROUTER_SYSTEM.length + userContent.length;
  const isConversation = Boolean(
    (payload as unknown as Record<string, any>).conversationContext,
  );

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      provider: 'openrouter',
      model: requestedModel,
      errorCode: 'OPENROUTER_API_KEY_NOT_CONFIGURED',
      message: 'OpenRouter API key is not configured on the server.',
      diagnostic: { failureKind: 'not_configured', attempts: 0, payloadChars },
    };
  }

  const endpoint = options.endpoint ?? OPENROUTER_CHAT_COMPLETIONS_URL;
  const timeoutMs = Math.max(2000, options.timeoutMs ?? OPENROUTER_TIMEOUT_MS);
  const fetchImpl =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  const runAttempt = async (mode: 'json' | 'plain') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const requestBody: Record<string, unknown> = {
        model: requestedModel,
        messages: [
          { role: 'system', content: OPENROUTER_SYSTEM },
          { role: 'user', content: userContent },
        ],
        temperature: 0.4,
        max_tokens: 700,
      };
      if (requestedModel === DEFAULT_OPENROUTER_MODEL) {
        requestBody.models = [...OPENROUTER_FREE_MODEL_ROUTE];
      }
      if (mode === 'json') {
        requestBody.response_format = { type: 'json_object' };
      }
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Coco - Pequeno Explorador',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      return { res, rawBodyText: await res.text() };
    } finally {
      clearTimeout(timer);
    }
  };

  let attempts = 0;
  let lastFailure: OpenRouterReasonResult | null = null;

  // Tentativa 1 com response_format; se o modelo roteado recusar o controle,
  // cair em upstream ou responder fora do formato, tenta 1x sem controle.
  for (const mode of ['json', 'plain'] as const) {
    attempts += 1;
    let attempt: { res: Response; rawBodyText: string };
    try {
      attempt = await runAttempt(mode);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const diagnostic: OpenRouterDiagnostic = {
        failureKind: isAbort ? 'timeout' : 'network',
        attempts,
        payloadChars,
      };
      lastFailure = {
        ok: false,
        status: isAbort ? 504 : 502,
        provider: 'openrouter',
        model: requestedModel,
        errorCode: isAbort ? 'OPENROUTER_TIMEOUT' : 'OPENROUTER_NETWORK_ERROR',
        message: isAbort ? 'OpenRouter request timed out.' : 'Unable to reach OpenRouter service.',
        diagnostic,
      };
      if (mode === 'plain') break;
      continue;
    }

    if (!attempt.res.ok) {
      const diagnostic: OpenRouterDiagnostic = {
        failureKind: 'http',
        httpStatus: attempt.res.status,
        attempts,
        payloadChars,
      };
      lastFailure = mapOpenRouterHttpFailure(attempt.res.status, requestedModel, diagnostic);
      const retryable =
        attempt.res.status === 400 ||
        attempt.res.status === 404 ||
        attempt.res.status === 422 ||
        attempt.res.status >= 500;
      if (!retryable || mode === 'plain') break;
      continue;
    }

    let envelope: OpenRouterChatCompletionPayload | null = null;
    try {
      envelope = JSON.parse(attempt.rawBodyText) as OpenRouterChatCompletionPayload;
    } catch {
      envelope = null;
    }
    const actualModel =
      typeof envelope?.model === 'string' && envelope.model.trim()
        ? envelope.model.trim()
        : requestedModel;

    // Erro dentro de envelope 200 (roteador devolve error sem choices).
    if (envelope?.error && !envelope.choices?.length) {
      const code = Number(envelope.error.code) || 502;
      const diagnostic: OpenRouterDiagnostic = {
        failureKind: 'http',
        httpStatus: code,
        attempts,
        payloadChars,
      };
      lastFailure = mapOpenRouterHttpFailure(code, actualModel, diagnostic);
      if (mode === 'plain') break;
      continue;
    }

    const candidateText =
      extractTextFromMessageContent(envelope?.choices?.[0]?.message?.content) ||
      (typeof envelope?.choices?.[0]?.message?.reasoning === 'string'
        ? envelope.choices[0].message.reasoning.trim()
        : '');

    if (!candidateText) {
      const diagnostic: OpenRouterDiagnostic = {
        failureKind: envelope ? 'empty' : 'format',
        httpStatus: attempt.res.status,
        attempts,
        payloadChars,
      };
      lastFailure = {
        ok: false,
        status: 502,
        provider: 'openrouter',
        model: actualModel,
        errorCode: envelope ? 'OPENROUTER_EMPTY_RESPONSE' : 'OPENROUTER_INVALID_RESPONSE',
        message: envelope
          ? 'Empty completion returned by OpenRouter.'
          : 'Invalid JSON envelope returned by OpenRouter.',
        diagnostic,
      };
      if (mode === 'plain') break;
      continue;
    }

    const reasoningObj = parseJsonObjectFromModelText(candidateText);
    if (reasoningObj) {
      const diagnostic: OpenRouterDiagnostic = {
        httpStatus: attempt.res.status,
        attempts,
        payloadChars,
      };
      logDiagnostic(diagnostic, actualModel, true);
      return {
        ok: true,
        status: 200,
        provider: 'openrouter',
        model: actualModel,
        reasoning: reasoningObj,
        diagnostic,
      };
    }

    const salvagedThought = candidateText.match(
      /"thoughtText"\s*:\s*"([^"]{8,240})"/,
    )?.[1];
    const salvagedReply = candidateText.match(
      /"replyText"\s*:\s*"([^"]{8,420})"/,
    )?.[1];
    const salvagedUsable =
      (salvagedThought && !/pensamento curto|até 180 caracteres/i.test(salvagedThought)
        ? salvagedThought
        : undefined) ||
      (salvagedReply && !/até 420 caracteres/i.test(salvagedReply)
        ? salvagedReply
        : undefined);
    const recovered =
      salvagedUsable
        ? {
            ...(salvagedReply && salvagedUsable === salvagedReply
              ? { replyText: salvagedReply, conversationKnowledgeBasis: 'unknown' }
              : {}),
            thoughtText: salvagedUsable.slice(0, 180),
            thoughtSignature: 'openrouter-recuperado:campo',
          }
        : reasoningFromPlainText(candidateText, isConversation);
    if (recovered) {
      const diagnostic: OpenRouterDiagnostic = {
        httpStatus: attempt.res.status,
        attempts,
        payloadChars,
        recoveredPlainText: true,
      };
      logDiagnostic(diagnostic, actualModel, true);
      return {
        ok: true,
        status: 200,
        provider: 'openrouter',
        model: actualModel,
        reasoning: recovered,
        diagnostic,
      };
    }

    const diagnostic: OpenRouterDiagnostic = {
      failureKind: 'format',
      httpStatus: attempt.res.status,
      attempts,
      payloadChars,
    };
    lastFailure = {
      ok: false,
      status: 502,
      provider: 'openrouter',
      model: actualModel,
      errorCode: 'OPENROUTER_INVALID_JSON_CONTENT',
      message: 'OpenRouter completion could not be parsed as JSON object.',
      diagnostic,
    };
    if (mode === 'plain') break;
  }

  const failure = lastFailure ?? {
    ok: false,
    status: 502,
    provider: 'openrouter' as const,
    model: requestedModel,
    errorCode: 'OPENROUTER_UPSTREAM_ERROR',
    message: 'Unable to complete OpenRouter reasoning request.',
    diagnostic: { failureKind: 'http' as const, attempts, payloadChars },
  };
  if (failure.diagnostic) logDiagnostic(failure.diagnostic, failure.model, false);
  return failure;
}
