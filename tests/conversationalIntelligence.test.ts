/**
 * Testes da Etapa 1: Inteligência conversacional, recuperação real de memórias,
 * separação conversa x mente autônoma e fallback local coerente.
 * Offline; determinístico; sem chamadas externas reais nem exposição de chaves.
 */
import assert from 'node:assert/strict';
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { INITIAL_MEMORY_GRAPH_STATE } from '../src/memoria/memorySeed';
import {
  LOCAL_CHAT_HISTORY_STORAGE_KEY,
  loadLocalChatHistory,
  saveLocalChatHistory,
} from '../src/memoria/localBrowserPersistence';
import {
  CocoCognitiveEngine,
  GeminiIntelligenceAdapter,
  LocalRuleBasedIntelligence,
  OpenRouterIntelligenceAdapter,
  isMessageRelevantToNote,
  type CentralReasoningRequest,
} from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';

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

function createCleanRepo(): InMemoryGraphRepository {
  return new InMemoryGraphRepository(JSON.parse(JSON.stringify(INITIAL_MEMORY_GRAPH_STATE)));
}

async function main(): Promise<void> {
  console.log('\n=== Conversational Intelligence & Memory Retrieval Tests ===\n');

  await test('1. Pergunta livre com anotação não relacionada aberta não desvia assunto nem vincula noteId', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();
    const note = mind.createResearchNote({
      title: 'Origem dos vagalumes',
      mainQuestion: 'Por que os vagalumes piscam perto do riacho?',
      curiosityReason: 'Observação inicial na margem',
      topic: 'Vagalumes da margem',
      status: 'em_estudo',
    });

    repo.addNode({
      id: 'mem-plantas-1',
      explorerId: 'coco-1',
      type: 'knowledge',
      title: 'Plantas e esporos do bosque',
      summary: 'Sementes, esporos úmidos e musgos crescem onde o solo guarda água.',
      timestampLabel: '10:00:00',
      importance: 0.72,
      tags: ['plantas', 'botanica', 'sementes'],
      metadata: {},
      createdAt: new Date().toISOString(),
    });

    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    const question = 'De onde vêm as plantas?';
    assert.equal(isMessageRelevantToNote(question, note), false, 'helper detecta falta de relação com vagalumes');

    const cycle = await engine.discussWithPlayer({
      message: question,
      noteId: note.id,
    });

    const reply = cycle.conversationReply ?? '';
    assert(reply.length > 0, 'retorna conversationReply');
    assert(!/vagalume/i.test(reply), `não desvia resposta para vagalumes: "${reply}"`);
    assert(
      (cycle.recalledNodeIds ?? []).includes('mem-plantas-1'),
      'recupera nó real sobre plantas',
    );
    assert.equal(
      (cycle.updatedResearchNoteIds ?? []).includes(note.id),
      false,
      'não altera anotação não relacionada de vagalumes',
    );
  });

  await test('2. Pergunta sobre assunto com memória confirmada no grafo recupera a memória e responde diretamente', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();
    repo.addNode({
      id: 'mem-ponte-umida',
      explorerId: 'coco-1',
      type: 'discovery',
      title: 'Tábuas úmidas da Ponte do Riacho',
      summary: 'As tábuas perto da correnteza ficam úmidas por causa do respingo constante da água.',
      timestampLabel: '11:20:00',
      importance: 0.85,
      tags: ['ponte', 'riacho', 'agua'],
      metadata: {},
      createdAt: new Date().toISOString(),
    });

    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    const cycle = await engine.discussWithPlayer({
      message: 'Por que as tábuas da ponte ficam úmidas?',
    });

    const reply = cycle.conversationReply ?? '';
    assert(
      reply.toLowerCase().includes('respingo') || reply.toLowerCase().includes('tábuas') || reply.toLowerCase().includes('ponte'),
      `resposta cita memória real recuperada: "${reply}"`,
    );
    assert.equal(cycle.conversationKnowledgeBasis, 'confirmed_memory', 'marca como conhecimento confirmado');
  });

  await test('3. Pergunta sobre assunto com hipótese ou investigação aberta diferencia hipótese de fato confirmado', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository({
      storageMode: 'local-in-memory',
      supabaseConnected: false,
      nodes: [
        {
          id: 'hyp-esporos-luz',
          explorerId: 'coco-1',
          type: 'hypothesis',
          title: 'Hipótese dos esporos noturnos',
          summary: 'Talvez os esporos dos cogumelos absorvam a luz da tarde para brilhar à noite',
          timestampLabel: '12:00:00',
          importance: 0.8,
          tags: ['cogumelos', 'esporos', 'brilho'],
          metadata: {},
          createdAt: new Date().toISOString(),
        },
      ],
      edges: [],
      diaryEntries: [],
    });
    mind.startInvestigation({
      topic: 'Brilho dos cogumelos',
      question: 'Como os cogumelos mantêm brilho suave depois do pôr do sol?',
      hypothesis: 'Talvez acumulem umidade mineral no chapéu',
    });

    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    const cycle = await engine.discussWithPlayer({
      message: 'Como funciona o brilho dos cogumelos?',
    });

    const reply = cycle.conversationReply ?? '';
    assert(/hipótese|sem certeza|em aberto/i.test(reply), `deixa claro que é hipótese/investigação aberta: "${reply}"`);
    assert.equal(cycle.conversationKnowledgeBasis, 'hypothesis', 'não promove hipótese a fato confirmado');
  });

  await test('4. Pergunta sem memória suficiente responde honestamente sem inventar fatos nem criar nós falsos', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();
    const nodesBefore = repo.getState().nodes.length;
    const notesBefore = mind.getResearchNotes().length;

    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    const cycle = await engine.discussWithPlayer({
      message: 'Como se formam os vulcões submarinos no oceano profundo?',
    });

    const reply = cycle.conversationReply ?? '';
    assert(
      /ainda não sei|não observei|sem pistas|não inventar/i.test(reply),
      `admite falta de memória local sem inventar fatos: "${reply}"`,
    );
    assert.equal(cycle.conversationKnowledgeBasis, 'unknown', 'marca base como unknown');
    assert.equal(repo.getState().nodes.length, nodesBefore, 'não cria nós falsos no grafo');
    assert.equal(mind.getResearchNotes().length, notesBefore, 'não cria investigação nem anotação obrigatória');
    assert.equal(cycle.recalledNodeIds?.length ?? 0, 0, 'não puxa memórias não relacionadas');
  });

  await test('5. Conversa simples com Gemini mockado usa conversationContext e não cria anotação forçada', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();
    let capturedBody = '';
    const notesBefore = mind.getResearchNotes().length;

    const adapter = new GeminiIntelligenceAdapter({
      minExternalIntervalMs: 0,
      urgentBypassMinIntervalMs: 0,
      fetchImpl: async (_url, init) => {
        capturedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            ok: true,
            provider: 'gemini',
            model: 'gemini-4-hydrogen',
            reasoning: {
              replyText: 'Observei sementes e musgos perto do riacho, e sei também que plantas precisam de luz e água para crescer.',
              conversationKnowledgeBasis: 'mixed',
              thoughtSignature: 'chat:plantas',
              researchNoteAction: {
                mode: 'create',
                topic: 'Plantas',
                mainQuestion: 'Forçada indevidamente',
              },
              intention: {
                type: 'explore_novelty',
                summary: 'Não deveria substituir intenção',
                reason: 'Teste',
                priority: 80,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: adapter,
    });
    const cycle = await engine.discussWithPlayer({
      message: 'De onde vêm as plantas?',
    });

    assert(capturedBody.includes('conversationContext'), 'envia conversationContext explícito para Gemini');
    assert(capturedBody.includes('De onde vêm as plantas?'), 'envia pergunta real do jogador');
    assert.equal(
      cycle.conversationReply,
      'Observei sementes e musgos perto do riacho, e sei também que plantas precisam de luz e água para crescer.',
      'usa replyText direto do Gemini',
    );
    assert.equal(mind.getResearchNotes().length, notesBefore, 'sanitização bloqueia criação forçada de anotação em pergunta simples');
    assert.equal(engine.getActiveIntention(), null, 'pergunta simples não sobrescreve intenção autônoma');
    assert.equal(engine.getRecentThoughts().length, 0, 'resposta de chat não polui recentThoughts');
  });

  await test('6. Conversa simples com OpenRouter mockado funciona com o mesmo contrato de resposta', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();

    const adapter = new OpenRouterIntelligenceAdapter({
      minExternalIntervalMs: 0,
      urgentBypassMinIntervalMs: 0,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            model: 'openrouter/free',
            reasoning: {
              replyText: 'Ainda não estudei os ventos da colina a fundo, mas sei que o ar quente sobe e o frio ocupa o lugar!',
              conversationKnowledgeBasis: 'unknown',
              thoughtSignature: 'chat:ventos',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: adapter,
    });
    const cycle = await engine.discussWithPlayer({
      message: 'Por que venta mais no alto da colina?',
    });

    assert.equal(adapter.getStatus().activeSource, 'openrouter', 'provedor OpenRouter ativo');
    assert.equal(
      cycle.conversationReply,
      'Ainda não estudei os ventos da colina a fundo, mas sei que o ar quente sobe e o frio ocupa o lugar!',
      'OpenRouter retorna replyText diretamente',
    );
    assert.equal(cycle.conversationKnowledgeBasis, 'unknown', 'preserva base epistêmica do OpenRouter');
  });

  await test('7. Fallback local sem Gemini/OpenRouter não usa frase genérica única e responde limitado ao contexto', async () => {
    const port = new LocalRuleBasedIntelligence();
    const mind = new CocoMind();
    const reqA: CentralReasoningRequest = {
      cycleNumber: 1,
      cycleKind: 'reactive',
      trigger: 'conversation',
      mindState: mind.getState(),
      memoryContext: {
        relatedNodes: [
          {
            id: 'n1',
            explorerId: 'coco-1',
            type: 'observation',
            title: 'Orvalho nas folhas do arbusto',
            summary: 'Gotículas aparecem cedo nas folhas perto do riacho.',
            timestampLabel: '07:10:00',
            importance: 0.7,
            tags: ['folhas', 'orvalho', 'arbusto'],
            metadata: {},
            createdAt: new Date().toISOString(),
          },
        ],
        neighborNodes: [],
        relatedEdges: [],
        recentExperiences: [],
        activeInvestigations: [],
        pausedInvestigations: [],
        openQuestions: [],
        activeGoals: [],
        curiosities: [],
        currentInterests: [],
        pastInterests: [],
        researchNotes: [],
      },
      pendingEvents: [
        {
          id: 't1',
          signature: 'conv:folhas',
          source: 'conversation',
          urgent: true,
          enqueuedAtMs: 1,
          event: {
            kind: 'conversation',
            title: 'Conversa sobre folhas',
            topic: 'folhas',
            description: 'O que acontece nas folhas de manhã?',
            metadata: { isPlayerDialogue: true, isQuestion: true },
          },
        },
      ],
      worldContext: {},
      activeIntention: null,
      recentThoughtSignatures: {},
      recentThoughtTexts: [],
    };

    const res = port.reasonCycle(reqA);
    assert(res.replyText && !res.replyText.includes('me fez pensar em como tudo aqui se conecta'), 'removeu resposta genérica antiga');
    assert(res.replyText!.includes('Gotículas') || res.replyText!.includes('Orvalho'), 'usa memória real fornecida no contexto');
  });

  await test('8. Pensamento espontâneo após conversa não se mistura ao chat e conversa não sobrescreve intenção', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    // Primeiro ciclo autônomo cria intenção e pensamento espontâneo
    const auto1 = await engine.runCycle({ kind: 'light', trigger: 'scheduler_light' });
    assert(auto1.thought !== null && auto1.intention !== null, 'ciclo autônomo gerou pensamento e intenção');
    const intentionBeforeChat = engine.getActiveIntention()!;
    const thoughtsCountBefore = engine.getRecentThoughts().length;

    // Jogador faz pergunta livre
    const chatCycle = await engine.discussWithPlayer({
      message: 'Você já viu arco-íris no bosque?',
    });
    assert(Boolean(chatCycle.conversationReply), 'chat gera conversationReply');
    assert.equal(chatCycle.thought, null, 'pergunta simples não cria CognitiveThought');
    assert.equal(engine.getRecentThoughts().length, thoughtsCountBefore, 'chat não entra em recentThoughts');
    assert.equal(engine.getActiveIntention()?.id, intentionBeforeChat.id, 'intenção autônoma preservada durante conversa');

    // Novo ciclo autônomo continua normalmente sem misturar resposta do chat
    const auto2 = await engine.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    assert(auto2.thought !== null, 'mente autônoma continua gerando pensamentos próprios');
    assert.notEqual(auto2.thought!.text, chatCycle.conversationReply, 'pensamento autônomo distinto da resposta de chat');
  });

  await test('9. Pergunta relacionada a anotação ativa vincula noteId e suporta contradição/reabertura', async () => {
    const mind = new CocoMind();
    const repo = createCleanRepo();
    const note = mind.createResearchNote({
      title: 'Brilho dos vagalumes na margem',
      mainQuestion: 'Onde os vagalumes se concentram ao anoitecer?',
      curiosityReason: 'Vagalumes observados perto da água',
      topic: 'Vagalumes da margem',
      status: 'concluida',
      evidence: ['Vagalumes observados na margem úmida', 'Luz mais forte perto da água'],
      conclusion: 'Eles ficam sempre na margem úmida.',
    });

    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    assert.equal(
      isMessageRelevantToNote('Hoje vi vagalumes na margem perto dos pinheiros!', note),
      true,
      'reconhece pertinência com a anotação de vagalumes',
    );

    const reopenCycle = await engine.discussWithPlayer({
      message: 'Na verdade, os vagalumes da margem subiram para os pinheiros secos!',
      noteId: note.id,
      contradiction: true,
    });

    assert(
      (reopenCycle.reopenedResearchNoteIds ?? []).includes(note.id),
      'reabre anotação pertinente diante de contradição',
    );
    assert.equal(mind.getResearchNote(note.id)?.status, 'reaberta', 'status atualizado para reaberta');
  });

  await test('10. Persistência do histórico de conversa preserva turnos após recarregamento sem misturar com recentThoughts', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        get length() {
          return store.size;
        },
        clear() {
          store.clear();
        },
        getItem(k: string) {
          return store.get(k) ?? null;
        },
        key(i: number) {
          return Array.from(store.keys())[i] ?? null;
        },
        removeItem(k: string) {
          store.delete(k);
        },
        setItem(k: string, v: string) {
          store.set(k, String(v));
        },
      } satisfies Storage,
    };

    try {
      saveLocalChatHistory([
        { id: 't1', sender: 'player', text: 'Oi Coco!', atLabel: '15:00' },
        { id: 't2', sender: 'coco', text: 'Olá! Estou explorando a Clareira Central.', atLabel: '15:00' },
      ]);

      assert(store.has(LOCAL_CHAT_HISTORY_STORAGE_KEY), 'armazenamento dedicado criado');
      const reloaded = loadLocalChatHistory();
      assert.equal(reloaded.length, 2, 'carregou turnos após recarregamento simulado');
      assert.equal(reloaded[1].text, 'Olá! Estou explorando a Clareira Central.', 'preservou resposta de Coco');
    } finally {
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  console.log(`\n=== Resultado Conversacional: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal nos testes conversacionais:', err);
  process.exitCode = 1;
});
