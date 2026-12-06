/**
 * Testes completos do Caderno Autônomo de Pesquisas de Coco:
 * 1. Criação espontânea de anotações
 * 2. Atualização (observações, hipóteses, fatos, lacunas, histórico)
 * 3. Bloqueio de conclusão sem evidências suficientes (nunca inventar resposta)
 * 4. Retomada autônoma de anotação antiga com consulta ao grafo de memória
 * 5. Conclusão com evidências reais + registro no Diário e caderninho
 * 6. Reabertura de anotação concluída diante de contradição/nova evidência
 * 7. Vínculos reais com memória em grafo, investigações e objetivos
 * 8. Persistência e restauração completa + funcionamento offline/fallback local
 */
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import {
  LOCAL_RUNTIME_STORAGE_KEY,
  loadLocalRuntime,
  saveLocalRuntime,
} from '../src/memoria/localBrowserPersistence';
import {
  CocoCognitiveEngine,
  GeminiIntelligenceAdapter,
  LocalRuleBasedIntelligence,
  sanitizeCentralReasoningResponse,
  type CentralReasoningRequest,
  type CocoCentralIntelligencePort,
} from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import {
  CocoMindPersistence,
  PersistentCocoMind,
  type CocoNotebookEntry,
} from '../src/personagem/mind/cocoMindPersistence';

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

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

function assertEq<T>(a: T, b: T, msg: string): void {
  if (a !== b) {
    throw new Error(`${msg} — esperado ${String(b)}, recebido ${String(a)}`);
  }
}

function createMemoryStorageMock(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

async function main(): Promise<void> {
  console.log('\n=== CocoResearchNotebook — Caderno Autônomo de Pesquisas ===\n');

  await test('cria anotação espontânea após descoberta e vincula grafo + investigação + objetivo', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const notebookEntries: CocoNotebookEntry[] = [];
    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      notebookPort: {
        record: (entry) => {
          notebookEntries.push(entry);
        },
      },
    });

    engine.perceiveDiscovery({
      topic: 'Vagalumes do Riacho',
      description: 'Os vagalumes piscam mais rápido perto das pedras úmidas.',
      zoneLabel: 'Margem dos Vagalumes',
      targetId: 'margem-vagalumes',
      importance: 75,
    });

    const cycle = await engine.runCycle({ kind: 'reactive', trigger: 'discovery' });
    const notes = mind.getResearchNotes();

    assertEq(notes.length, 1, 'deve criar exatamente 1 anotação espontânea');
    const note = notes[0];
    assert(
      (cycle.createdResearchNoteIds ?? []).includes(note.id),
      'resultado do ciclo deve listar ID da anotação criada',
    );
    assertEq(note.status, 'aguardando_evidencias', 'primeira evidência não fecha a pesquisa');
    assertEq(note.evidence.length, 1, 'registra 1 evidência inicial');
    assert(note.hypotheses.length >= 1, 'formula hipótese inicial');
    assert(note.openGaps.length >= 1, 'identifica o que ainda precisa descobrir');
    assert(note.linkedMemoryNodeIds.length >= 1, 'vincula nó real no grafo de memória');
    assert(note.linkedInvestigationIds.length >= 1, 'vincula investigação correspondente');
    assert(note.linkedGoalIds.length >= 1, 'vincula objetivo correspondente');
    assert(
      notebookEntries.some((e) => e.kind === 'note' && e.text.includes(note.title)),
      'registra nota resumida no CocoNotebookPort',
    );
  });

  await test('impede concluir anotação sem evidências suficientes no CocoMind e na sanitização de IA', () => {
    const mind = new CocoMind();
    const note = mind.createResearchNote({
      title: 'Zumbido do Robô',
      mainQuestion: 'Por que o robô muda de frequência ao entardecer?',
      topic: 'Robô da Clareira',
      curiosityReason: 'Som diferente ouvido na clareira',
      evidence: ['Primeira medição captou som mais agudo às 17h'],
    });

    const attempted = mind.updateResearchNote(note.id, {
      status: 'concluida',
      conclusion: 'Resposta inventada sem segunda prova',
    });

    assert(attempted !== null, 'anotação deve existir');
    assertEq(
      attempted!.status,
      'aguardando_evidencias',
      'não deve permitir concluir com menos de 2 evidências',
    );
    assertEq(attempted!.conclusion, undefined, 'não deve gravar conclusão prematura');
    assert(
      attempted!.history.some((h) => h.summary.includes('faltam evidências suficientes')),
      'histórico registra recusa de conclusão prematura',
    );

    const request: CentralReasoningRequest = {
      cycleNumber: 2,
      cycleKind: 'deep',
      trigger: 'scheduler_deep',
      mindState: mind.getState(),
      memoryContext: {
        relatedNodes: [],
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
        researchNotes: mind.getResearchNotes(),
      },
      pendingEvents: [],
      worldContext: { zoneLabel: 'Bosque dos Vagalumes' },
      activeIntention: null,
      recentThoughtSignatures: {},
      recentThoughtTexts: [],
    };

    const sanitized = sanitizeCentralReasoningResponse(
      {
        thoughtText: 'Acho que já entendi tudo sem provar!',
        thoughtSignature: 'fake:conclude',
        intention: {
          type: 'observe_focus',
          summary: 'Observar',
          reason: 'Teste',
          priority: 60,
        },
        researchNoteAction: {
          mode: 'conclude',
          noteId: note.id,
          conclusion: 'Conclusão inventada pela IA externa',
          nextStatus: 'concluida',
        },
      },
      request,
    );

    assert(sanitized.researchNoteAction !== undefined, 'ação sanitizada mantida como estudo');
    assertEq(
      sanitized.researchNoteAction!.mode,
      'study',
      'sanitização rebaixa conclude prematuro para study',
    );
    assertEq(
      sanitized.researchNoteAction!.nextStatus,
      'aguardando_evidencias',
      'sanitização força estado aguardando_evidencias',
    );
    assertEq(
      sanitized.researchNoteAction!.conclusion,
      undefined,
      'sanitização descarta conclusão sem provas suficientes',
    );
  });

  await test('retoma anotação antiga autonomamente consultando memórias relacionadas no grafo', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const existingNote = mind.createResearchNote({
      title: 'Reflexo na Ponte',
      mainQuestion: 'Como a correnteza altera a luz sobre a ponte?',
      topic: 'Ponte do Riacho',
      curiosityReason: 'Dúvida surgida durante observação anterior',
      status: 'duvida_aberta',
      targetId: 'ponte-riacho',
    });

    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
    });

    const result = await engine.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    const updated = mind.getResearchNote(existingNote.id)!;

    assertEq(updated.studyCount, 2, 'incrementa contagem de estudo ao retomar');
    assert(updated.hypotheses.length >= 1, 'formula hipótese ao consultar memórias');
    assert(
      updated.knownFacts.some((f) => f.includes('Lembrança conectada')),
      'consulta e registra referência de memória real do grafo',
    );
    assert(updated.linkedMemoryNodeIds.length >= 1, 'vincula ID real do grafo de memória');
    assert(
      result.intention !== null && result.intention.targetId === 'ponte-riacho',
      'planeja observação no mundo 3D para verificar a anotação sem bloquear movimento',
    );
  });

  await test('conclui apenas com evidências >= 2, registra no Diário e reabre diante de contradição', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
    });

    const note = mind.createResearchNote({
      title: 'Vagalumes e Pedras Úmidas',
      mainQuestion: 'Por que os vagalumes pousam perto da água?',
      topic: 'Vagalumes',
      curiosityReason: 'Brilho intenso observado perto da margem',
      status: 'aguardando_evidencias',
      targetId: 'margem-vagalumes',
      evidence: ['Primeira observação: vagalumes se concentram sobre as pedras úmidas.'],
    });

    engine.perceiveExperiment({
      topic: 'Vagalumes',
      outcome: 'Segunda medição confirmou maior atividade luminosa junto à névoa fresca da margem.',
      zoneLabel: 'Margem dos Vagalumes',
      importance: 82,
    });

    const concludeCycle = await engine.runCycle({ kind: 'reactive', trigger: 'experiment' });
    const concluded = mind.getResearchNote(note.id)!;

    assertEq(concluded.status, 'concluida', 'anotação é concluída ao atingir >= 2 evidências');
    assert(
      (concludeCycle.concludedResearchNoteIds ?? []).includes(note.id),
      'ciclo reporta conclusão da pesquisa',
    );
    assert(concluded.evidence.length >= 2, 'mantém todas as evidências reunidas');
    assert(Boolean(concluded.conclusion), 'registra conclusão fundamentada');
    assert(
      concluded.linkedDiaryEntryIds.length >= 1 &&
        repo.getState().diaryEntries.some((d) => d.category === 'Pesquisa Concluída'),
      'registra conclusão no Diário de Bordo e vincula o ID',
    );

    // Contradição em diálogo com jogador deve REABRIR a anotação sem apagar histórico
    const reopenCycle = await engine.discussWithPlayer({
      noteId: note.id,
      message: 'Na verdade, hoje os vagalumes subiram para os pinheiros secos longe da água!',
      contradiction: true,
    });

    const reopened = mind.getResearchNote(note.id)!;
    assertEq(reopened.status, 'reaberta', 'nova evidência contrária reabre anotação concluída');
    assert(
      (reopenCycle.reopenedResearchNoteIds ?? []).includes(note.id),
      'ciclo reporta reabertura',
    );
    assert(reopened.evidence.length >= 2, 'preserva todas as evidências antigas');
    assert(
      reopened.history.some((h) => h.kind === 'reopened') &&
        reopened.history.some((h) => h.kind === 'concluded'),
      'histórico completo preservado após reabertura',
    );
    assert(
      repo.getState().diaryEntries.some((d) => d.category === 'Pesquisa Reaberta'),
      'reabertura também registrada no Diário de Bordo',
    );
  });

  await test('funciona offline com fallback local e persiste + restaura anotações no localStorage', async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const mockStorage = createMemoryStorageMock();
    (globalThis as { window?: unknown }).window = { localStorage: mockStorage };

    try {
      mockStorage.removeItem(LOCAL_RUNTIME_STORAGE_KEY);
      const adapter = new GeminiIntelligenceAdapter({
        isOnline: () => false,
        fallbackPort: new LocalRuleBasedIntelligence(),
      });
      assertEq(adapter.mode, 'external-ai', 'adapter expõe porta única');

      const repo = new InMemoryGraphRepository();
      const mind1 = new PersistentCocoMind();
      const persistence1 = new CocoMindPersistence(mind1, { restoreOnStart: false });
      mind1.setPersistence(persistence1);
      await persistence1.ready;

      const engine1 = new CocoCognitiveEngine({
        mind: mind1,
        memoryRepository: repo,
        intelligencePort: adapter,
      });

      const cycle = await engine1.discussWithPlayer({
        topic: 'Cabana dos Troncos',
        message: 'Por que a lanterna da cabana fica acesa mesmo de tarde?',
      });

      assertEq(adapter.getStatus().activeSource, 'local-fallback', 'usa fallback local quando offline');
      assert(mind1.getResearchNotes().length >= 1, 'cria anotação mesmo sem IA externa');
      assert(cycle.thought !== null, 'gera resposta cognitiva em modo offline');

      saveLocalRuntime({
        mindState: mind1.getState(),
        cognitiveState: engine1.exportState(),
      });
      persistence1.dispose();

      // Restaura em nova instância simulando recarregamento de sessão
      const loadedRuntime = loadLocalRuntime();
      assert(loadedRuntime?.mindState !== undefined, 'runtime salvo recuperado do localStorage');

      const mind2 = new CocoMind();
      mind2.restoreState(loadedRuntime!.mindState);
      const restoredNotes = mind2.getResearchNotes();

      assertEq(restoredNotes.length, mind1.getResearchNotes().length, 'restaura todas as anotações');
      assertEq(restoredNotes[0].title, mind1.getResearchNotes()[0].title, 'preserva título');
      assertEq(restoredNotes[0].status, mind1.getResearchNotes()[0].status, 'preserva estado real');
      assert(restoredNotes[0].history.length >= 1, 'preserva histórico de revisões');
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  await test('integra resposta externa simulada com researchNoteAction via GeminiIntelligenceAdapter', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const graphNodeId = repo.getState().nodes[0].id;

    const adapter = new GeminiIntelligenceAdapter({
      isOnline: () => true,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            provider: 'gemini',
            model: 'gemini-4-hydrogen',
            reasoning: {
              thoughtText: 'Notei algo intrigante nos cogumelos dourados da clareira!',
              thoughtSignature: 'ai:cogumelos',
              hypothesis: 'Eles brilham mais perto da umidade do riacho.',
              intention: {
                type: 'investigate_target',
                summary: 'Observar cogumelos dourados',
                reason: 'Testar hipótese de umidade',
                priority: 75,
                targetId: 'flora-cogumelos',
              },
              researchNoteAction: {
                mode: 'create',
                title: 'Brilho dos Cogumelos Dourados',
                mainQuestion: 'O brilho dos cogumelos depende da umidade do solo?',
                curiosityReason: 'Notei diferença de brilho entre a margem e a trilha.',
                topic: 'Cogumelos Dourados',
                observation: 'Brilho mais forte perto do riacho.',
                knownFact: 'Crescem junto às raízes sombreadas.',
                openGap: 'Medir brilho perto da trilha leste seca.',
                hypothesis: 'Umidade amplifica o brilho natural.',
                nextStatus: 'em_estudo',
                targetId: 'flora-cogumelos',
              },
              memoryInsight: {
                title: 'Nota sobre Cogumelos Dourados',
                summary: 'Relação inicial observada entre brilho e umidade.',
                nodeType: 'hypothesis',
                tags: ['cogumelos', 'pesquisa'],
                linkToNodeIds: [graphNodeId],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: adapter as CocoCentralIntelligencePort,
    });

    const cycle = await engine.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    const notes = mind.getResearchNotes();
    assertEq(notes.length, 1, 'cria anotação vinda do provedor externo via porta única');
    assertEq(notes[0].status, 'em_estudo', 'preserva estado real retornado pela IA');
    assertEq(notes[0].targetId, 'flora-cogumelos', 'alinha experimento com alvo do mundo 3D');
    assert(
      notes[0].linkedMemoryNodeIds.includes(cycle.recordedMemoryNodeIds[0]),
      'vincula automaticamente o nó criado no grafo neste ciclo',
    );
  });

  console.log(`\nResultado: ${passed} passaram, ${failed} falharam.`);
  if (failures.length > 0) {
    console.error('\nFalhas:\n - ' + failures.join('\n - '));
    process.exitCode = 1;
  }
}

void main();
