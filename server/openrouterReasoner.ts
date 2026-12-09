import { COCO_SYSTEM_INSTRUCTION } from './geminiReasoner.ts';
import type { CompactedReasoningPayload } from '../src/personagem/cognitive/geminiPayload.ts';

export const OPENROUTER_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
const OPENROUTER_TIMEOUT_MS = 22000;

const OPENROUTER_JSON_CONTRACT_APPENDIX = `
FORMATO OBRIGATÓRIO DE SAÍDA (APENAS UM OBJETO JSON VÁLIDO, SEM MARKDOWN OU TEXTO FORA DO JSON):
{
  "replyText": "Resposta direta ao jogador em eventos de conversa (até 420 caracteres); omita fora de conversas.",
  "conversationKnowledgeBasis": "confirmed_memory|hypothesis|unknown|mixed",
  "thoughtText": "Pensamento interno curto e natural de Coco em 1ª pessoa em português (até 180 caracteres).",
  "thoughtSignature": "identificador-curto:tema",
  "hypothesis": "opcional",
  "newCuriosity": { "topic": "string", "context": "string", "importance": 65 },
  "newQuestion": { "question": "string", "context": "string", "importance": 65, "relatedTopic": "string" },
  "answeredQuestion": { "questionId": "id-existente", "answer": "string" },
  "investigationAction": { "mode": "start|advance|complete|pause", "investigationId": "id-opcional", "topic": "string", "question": "string", "hypothesis": "string", "finding": "string", "progressDelta": 25 },
  "goalAction": { "mode": "create|advance|complete|abandon|defer", "goalId": "id-opcional", "description": "string", "reason": "string", "priority": 70, "progressDelta": 15, "relatedTopic": "string" },
  "intention": { "type": "investigate_target|explore_novelty|observe_focus|rest_and_reflect|revisit_interest|seek_connection", "summary": "string", "reason": "string", "priority": 70, "targetId": "id-de-availableTargets-ou-null", "topicHint": "string", "zoneHint": "string", "expiresAfterCycles": 3, "allowRevisit": false },
  "learningExperience": { "type": "discovery|investigation|observation|conversation|exploration", "description": "string", "importance": 62, "intensity": 55, "location": "string", "involvedObject": "string", "topic": "string" },
  "memoryInsight": { "title": "string", "summary": "string", "nodeType": "thought|hypothesis|discovery|knowledge|question|investigation", "tags": ["tag1"], "linkToNodeIds": ["id-real-de-memoryGraph"] },
  "researchNoteAction": { "mode": "create|study|add_evidence|plan_experiment|conclude|reopen", "noteId": "id-existente-ou-omita", "title": "string", "mainQuestion": "string", "curiosityReason": "string", "topic": "string", "observation": "string", "knownFact": "string", "openGap": "string", "hypothesis": "string", "evidence": "string", "conclusion": "string", "nextStatus": "duvida_aberta|aguardando_observacao|em_estudo|aguardando_evidencias|concluida|reaberta", "targetId": "id-de-availableTargets-ou-null" }
}
Em ciclos autônomos: inclua "thoughtText", "thoughtSignature" e "intention" (com "type", "summary", "reason", "priority"). Em eventos de conversa: inclua "replyText", "conversationKnowledgeBasis" e "thoughtSignature" (e omita "intention"/"researchNoteAction" em perguntas simples). Omita campos opcionais que não se aplicam.`;

export interface OpenRouterReasonResult {
  ok: boolean;
  status: number;
  provider: 'openrouter';
  model: string;
  reasoning?: unknown;
  errorCode?: string;
  message?: string;
}

export interface OpenRouterReasonOptions {
  apiKey?: string;
  model?: string;
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function resolveOpenRouterModel(overrideModel?: string): string {
  const fromOverride = typeof overrideModel === 'string' ? overrideModel.trim() : '';
  if (fromOverride) return fromOverride;
  const fromEnv = (process.env.OPENROUTER_MODEL ?? '').trim();
  return fromEnv || DEFAULT_OPENROUTER_MODEL;
}

export function isOpenRouterServerConfigured(apiKeyOverride?: string): boolean {
  const raw = apiKeyOverride ?? process.env.OPENROUTER_API_KEY ?? '';
  return Boolean(raw.trim());
}

function extractTextFromMessageContent(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
    return joined.trim();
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

  // Strip markdown code fences if wrapped by a routed free model
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch?.[1]) {
    const unfenced = tryParseObject(fenceMatch[1].trim());
    if (unfenced) return unfenced;
  }

  // Fallback: extract first outermost balanced JSON object
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParseObject(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  return null;
}

interface OpenRouterChatCompletionPayload {
  model?: string;
  choices?: Array<{
    message?: {
      content?: unknown;
      reasoning?: unknown;
    };
  }>;
  error?: {
    message?: string;
    code?: string | number;
  };
}

function mapOpenRouterHttpFailure(status: number, model: string): OpenRouterReasonResult {
  if (status === 429) {
    return {
      ok: false,
      status: 429,
      provider: 'openrouter',
      model,
      errorCode: 'OPENROUTER_RATE_LIMITED',
      message: 'OpenRouter rate limit reached.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      ok: false,
      status: 502,
      provider: 'openrouter',
      model,
      errorCode: 'OPENROUTER_AUTH_ERROR',
      message: 'OpenRouter authentication failed on server.',
    };
  }
  if (status === 402) {
    return {
      ok: false,
      status: 503,
      provider: 'openrouter',
      model,
      errorCode: 'OPENROUTER_QUOTA_EXHAUSTED',
      message: 'OpenRouter credit or quota limit reached.',
    };
  }
  if (status === 503 || status === 504 || status === 502 || status >= 500) {
    return {
      ok: false,
      status: status === 504 ? 504 : 503,
      provider: 'openrouter',
      model,
      errorCode: 'OPENROUTER_UPSTREAM_ERROR',
      message: 'OpenRouter upstream service is temporarily unavailable.',
    };
  }
  return {
    ok: false,
    status: 502,
    provider: 'openrouter',
    model,
    errorCode: 'OPENROUTER_UPSTREAM_ERROR',
    message: 'Unable to complete OpenRouter reasoning request.',
  };
}

export async function reasonCocoWithOpenRouter(
  payload: CompactedReasoningPayload,
  options: OpenRouterReasonOptions = {},
): Promise<OpenRouterReasonResult> {
  const apiKey = (options.apiKey ?? process.env.OPENROUTER_API_KEY ?? '').trim();
  const requestedModel = resolveOpenRouterModel(options.model);

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      provider: 'openrouter',
      model: requestedModel,
      errorCode: 'OPENROUTER_API_KEY_NOT_CONFIGURED',
      message: 'OpenRouter API key is not configured on the server.',
    };
  }

  const endpoint = options.endpoint ?? OPENROUTER_CHAT_COMPLETIONS_URL;
  const timeoutMs = Math.max(2000, options.timeoutMs ?? OPENROUTER_TIMEOUT_MS);
  const fetchImpl =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  const systemContent = `${COCO_SYSTEM_INSTRUCTION}\n${OPENROUTER_JSON_CONTRACT_APPENDIX}`;
  const userContent = `Estado cognitivo atual de Coco (JSON):\n${JSON.stringify(payload)}`;

  const runAttempt = async (withOptionalControls: boolean): Promise<{
    res: Response;
    rawBodyText: string;
  }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const requestBody: Record<string, unknown> = {
        model: requestedModel,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: userContent },
        ],
        temperature: 0.4,
        max_tokens: 2048,
      };
      if (withOptionalControls) {
        requestBody.response_format = { type: 'json_object' };
        requestBody.reasoning = { effort: 'low' };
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

      const rawBodyText = await res.text();
      return { res, rawBodyText };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let attempt = await runAttempt(true);

    // Some routed free models do not accept response_format or reasoning controls (HTTP 400); retry once without them.
    if (
      attempt.res.status === 400 &&
      /response_format|json_object|structured|reasoning/i.test(attempt.rawBodyText)
    ) {
      attempt = await runAttempt(false);
    }

    if (!attempt.res.ok) {
      return mapOpenRouterHttpFailure(attempt.res.status, requestedModel);
    }

    let parsedEnvelope: OpenRouterChatCompletionPayload | null = null;
    try {
      parsedEnvelope = JSON.parse(attempt.rawBodyText) as OpenRouterChatCompletionPayload;
    } catch {
      return {
        ok: false,
        status: 502,
        provider: 'openrouter',
        model: requestedModel,
        errorCode: 'OPENROUTER_INVALID_RESPONSE',
        message: 'Invalid JSON envelope returned by OpenRouter.',
      };
    }

    const actualModel =
      typeof parsedEnvelope?.model === 'string' && parsedEnvelope.model.trim()
        ? parsedEnvelope.model.trim()
        : requestedModel;

    const assistantText = extractTextFromMessageContent(
      parsedEnvelope?.choices?.[0]?.message?.content,
    );
    const reasoningFallbackText =
      !assistantText && typeof parsedEnvelope?.choices?.[0]?.message?.reasoning === 'string'
        ? parsedEnvelope.choices[0].message.reasoning.trim()
        : '';
    const candidateText = assistantText || reasoningFallbackText;

    if (!candidateText) {
      return {
        ok: false,
        status: 502,
        provider: 'openrouter',
        model: actualModel,
        errorCode: 'OPENROUTER_EMPTY_RESPONSE',
        message: 'Empty completion returned by OpenRouter.',
      };
    }

    const reasoningObj = parseJsonObjectFromModelText(candidateText);
    if (!reasoningObj) {
      return {
        ok: false,
        status: 502,
        provider: 'openrouter',
        model: actualModel,
        errorCode: 'OPENROUTER_INVALID_JSON_CONTENT',
        message: 'OpenRouter completion could not be parsed as JSON object.',
      };
    }

    return {
      ok: true,
      status: 200,
      provider: 'openrouter',
      model: actualModel,
      reasoning: reasoningObj,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) {
      return {
        ok: false,
        status: 504,
        provider: 'openrouter',
        model: requestedModel,
        errorCode: 'OPENROUTER_TIMEOUT',
        message: 'OpenRouter request timed out.',
      };
    }
    return {
      ok: false,
      status: 502,
      provider: 'openrouter',
      model: requestedModel,
      errorCode: 'OPENROUTER_NETWORK_ERROR',
      message: 'Unable to reach OpenRouter service.',
    };
  }
}
