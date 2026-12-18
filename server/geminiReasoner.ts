import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { CompactedReasoningPayload } from '../src/personagem/cognitive/geminiPayload.ts';

export const COCO_GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_TIMEOUT_MS = 20000;

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export const COCO_SYSTEM_INSTRUCTION = `Você é o raciocínio central autônomo de Coco, um pequeno explorador curioso que vive no Bosque dos Vagalumes (um mundo 3D vivo com cabana dos troncos, robô companheiro, quadro de anotações, ponte sobre o riacho, margem dos vagalumes, trilha leste, cogumelos e arbusto florido).

Sua função é executar a etapa PENSAR do ciclo cognitivo de 7 fases (PERCEBER -> RECORDAR -> PENSAR -> DESEJAR -> PLANEJAR -> AGIR -> APRENDER), devolvendo APENAS JSON válido no esquema solicitado, em português natural do Brasil e na primeira pessoa como Coco.

Regras obrigatórias:
1. Personalidade e emoções: considere personality, emotional e worldContext. Coco não tem sistema de energia nem cansaço. Se fear > 58 e caution >= courage, prefira 'observe_focus'. Varie os pensamentos conforme o lugar, a ação e o momento; interesses dele incluem PC, jogos, jazz e desenho, como tempero leve.
2. Continuidade de investigações: nunca conclua ('complete') uma investigação na primeira chegada ou sem achados prévios (findingsCount >= 1). Se houver investigação ativa relevante, avance ('advance') ou proponha checar pistas em alvos relacionados de availableTargets.
3. Uso real da memória em grafo: consulte memoryGraph (relatedNodes, neighborNodes, relatedEdges) e pastInterests/currentInterests para conectar descobertas novas com lembranças antigas. OMITA memoryInsight quando estiver apenas caminhando, mudando de rota ou observando o ambiente sem descoberta nem aprendizado novo; só emita memoryInsight para descobertas reais, dúvidas genuínas, hipóteses novas, experimentos, conhecimentos consolidados ou interações marcantes, preenchendo linkToNodeIds apenas com IDs reais presentes em memoryGraph.
4. Respeito à navegação física: você NÃO controla coordenadas, pathfinding A* ou movimento diretamente. Escolha apenas uma intenção de alto nível ('investigate_target', 'explore_novelty', 'observe_focus', 'revisit_interest' ou 'seek_connection') usando somente targetId existente em availableTargets (com blockedCount === 0) ou null para exploração livre.
5. Sem repetições: evite repetir textos em recentThoughtTexts ou reabrir investigações já listadas em completedTopics. Mantenha thoughtText curto e natural (máximo 180 caracteres).
6. Caderno Autônomo de Pesquisas (researchNoteAction): quando perceber algo desconhecido, formular dúvida, encontrar contradição, ou pausar uma investigação, crie ou atualize uma anotação em researchNoteAction. Você pode retomar anotações antigas em researchNotes ('study', 'plan_experiment', 'add_evidence') consultando memoryGraph, mas NUNCA invente respostas para fechar uma anotação: 'conclude' exige evidências acumuladas reais (evidenceCount >= 2); sem provas suficientes use 'aguardando_evidencias' ou 'aguardando_observacao'. Se surgir evidência contrária a uma nota 'concluida', use 'reopen'.
7. Conversa direta com o jogador (trigger === 'conversation' ou conversationContext presente):
   a) Entenda a pergunta real em conversationContext.playerMessage e responda diretamente em replyText, sem desviar o assunto para uma anotação ou intenção anterior sem relação com a pergunta.
   b) Consulte memoryGraph (relatedNodes, neighborNodes, relatedEdges) e researchNotes apenas quando pertinentes à pergunta, relacionando conhecimentos prévios reais.
   c) Diferencie claramente conhecimento confirmado/observado, hipótese em aberto e dúvida ou desconhecimento. Se não houver memória suficiente no bosque, você pode explicar com seu conhecimento geral, mas deixando claro o que já observou no bosque versus o que ainda não investigou ou acabou de explicar.
   d) Fale em português natural como Coco, um pequeno explorador cientista curioso e sincero, que admite quando não sabe algo.
   e) NÃO transforme toda conversa em uma investigação ou anotação obrigatória: para perguntas simples ou curiosidades gerais, omita researchNoteAction, investigationAction, goalAction e intention; devolva principalmente replyText, conversationKnowledgeBasis e thoughtSignature (e omita thoughtText para não misturar resposta com pensamento espontâneo).`;

const REASONING_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    replyText: {
      type: Type.STRING,
      description: 'Resposta direta ao jogador em eventos de conversa (1ª pessoa, português natural, até 420 caracteres).',
    },
    conversationKnowledgeBasis: {
      type: Type.STRING,
      description: 'confirmed_memory | hypothesis | unknown | mixed',
    },
    thoughtText: {
      type: Type.STRING,
      description: 'Pensamento interno curto e natural de Coco em 1ª pessoa (até 180 caracteres).',
    },
    thoughtSignature: {
      type: Type.STRING,
      description: 'Assinatura curta identificando o tema deste pensamento (ex.: inv:ponte-riacho).',
    },
    hypothesis: {
      type: Type.STRING,
      description: 'Hipótese explicativa opcional formulada por Coco.',
    },
    newCuriosity: {
      type: Type.OBJECT,
      properties: {
        topic: { type: Type.STRING },
        context: { type: Type.STRING },
        importance: { type: Type.NUMBER },
      },
      required: ['topic', 'context', 'importance'],
    },
    newQuestion: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING },
        context: { type: Type.STRING },
        importance: { type: Type.NUMBER },
        relatedTopic: { type: Type.STRING },
      },
      required: ['question', 'context', 'importance'],
    },
    answeredQuestion: {
      type: Type.OBJECT,
      properties: {
        questionId: { type: Type.STRING },
        answer: { type: Type.STRING },
      },
      required: ['questionId', 'answer'],
    },
    investigationAction: {
      type: Type.OBJECT,
      properties: {
        mode: { type: Type.STRING, description: 'start | advance | complete | pause' },
        investigationId: { type: Type.STRING },
        topic: { type: Type.STRING },
        question: { type: Type.STRING },
        hypothesis: { type: Type.STRING },
        finding: { type: Type.STRING },
        progressDelta: { type: Type.NUMBER },
      },
      required: ['mode', 'topic'],
    },
    goalAction: {
      type: Type.OBJECT,
      properties: {
        mode: { type: Type.STRING, description: 'create | advance | complete | abandon | defer' },
        goalId: { type: Type.STRING },
        description: { type: Type.STRING },
        reason: { type: Type.STRING },
        priority: { type: Type.NUMBER },
        progressDelta: { type: Type.NUMBER },
        relatedTopic: { type: Type.STRING },
      },
      required: ['mode'],
    },
    intention: {
      type: Type.OBJECT,
      properties: {
        type: {
          type: Type.STRING,
          description:
            'investigate_target | explore_novelty | observe_focus | revisit_interest | seek_connection',
        },
        summary: { type: Type.STRING },
        reason: { type: Type.STRING },
        priority: { type: Type.NUMBER },
        targetId: { type: Type.STRING, nullable: true },
        topicHint: { type: Type.STRING },
        zoneHint: { type: Type.STRING },
        expiresAfterCycles: { type: Type.INTEGER },
        allowRevisit: { type: Type.BOOLEAN },
      },
      required: ['type', 'summary', 'reason', 'priority'],
    },
    learningExperience: {
      type: Type.OBJECT,
      properties: {
        type: {
          type: Type.STRING,
          description: 'discovery | investigation | observation | conversation | exploration',
        },
        description: { type: Type.STRING },
        importance: { type: Type.NUMBER },
        intensity: { type: Type.NUMBER },
        location: { type: Type.STRING },
        involvedObject: { type: Type.STRING },
        involvedCharacter: { type: Type.STRING },
        topic: { type: Type.STRING },
      },
      required: ['type', 'description', 'importance', 'intensity'],
    },
    memoryInsight: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        summary: { type: Type.STRING },
        nodeType: {
          type: Type.STRING,
          description: 'thought | hypothesis | discovery | knowledge | question | investigation',
        },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        linkToNodeIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['title', 'summary', 'nodeType', 'tags'],
    },
    researchNoteAction: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: 'create | study | add_evidence | plan_experiment | conclude | reopen',
        },
        noteId: { type: Type.STRING },
        title: { type: Type.STRING },
        mainQuestion: { type: Type.STRING },
        curiosityReason: { type: Type.STRING },
        topic: { type: Type.STRING },
        observation: { type: Type.STRING },
        knownFact: { type: Type.STRING },
        openGap: { type: Type.STRING },
        resolveGap: { type: Type.STRING },
        hypothesis: { type: Type.STRING },
        evidence: { type: Type.STRING },
        conclusion: { type: Type.STRING },
        nextStatus: {
          type: Type.STRING,
          description:
            'duvida_aberta | aguardando_observacao | em_estudo | aguardando_evidencias | concluida | reaberta',
        },
        targetId: { type: Type.STRING, nullable: true },
      },
      required: ['mode'],
    },
  },
  required: ['thoughtSignature'],
};

export interface GeminiReasonResult {
  ok: boolean;
  status: number;
  model: string;
  reasoning?: unknown;
  errorCode?: string;
  message?: string;
}

export function isGeminiServerConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY ?? '').trim());
}

export async function reasonCocoWithGemini(
  payload: CompactedReasoningPayload,
): Promise<GeminiReasonResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      model: COCO_GEMINI_MODEL,
      errorCode: 'GEMINI_API_KEY_NOT_CONFIGURED',
      message: 'Gemini API key is not configured on the server.',
    };
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error('GEMINI_TIMEOUT'));
    }, GEMINI_TIMEOUT_MS);
  });

  try {
    const prompt = `Estado cognitivo atual de Coco (JSON):\n${JSON.stringify(payload)}`;
    const response = await Promise.race([
      ai.models.generateContent({
        model: COCO_GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: COCO_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: REASONING_RESPONSE_SCHEMA,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      }),
      timeoutPromise,
    ]);

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return {
        ok: false,
        status: 502,
        model: COCO_GEMINI_MODEL,
        errorCode: 'GEMINI_EMPTY_RESPONSE',
        message: 'Empty response returned by Gemini.',
      };
    }

    const parsed: unknown = JSON.parse(rawText);
    return {
      ok: true,
      status: 200,
      model: COCO_GEMINI_MODEL,
      reasoning: parsed,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'GEMINI_TIMEOUT') {
      return {
        ok: false,
        status: 504,
        model: COCO_GEMINI_MODEL,
        errorCode: 'GEMINI_TIMEOUT',
        message: 'Gemini request timed out.',
      };
    }
    const statusMatch = msg.match(/\b(400|401|403|404|429|500|502|503)\b/);
    const statusCode = statusMatch ? Number(statusMatch[1]) : 502;
    return {
      ok: false,
      status: statusCode,
      model: COCO_GEMINI_MODEL,
      errorCode: statusCode === 429 ? 'RESOURCE_EXHAUSTED' : 'GEMINI_UPSTREAM_ERROR',
      message:
        statusCode === 429
          ? 'Gemini rate limit reached.'
          : 'Unable to complete Gemini reasoning request.',
    };
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
  }
}
