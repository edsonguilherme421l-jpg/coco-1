import type {
  CocoGoal,
  CocoInvestigation,
  CocoOpenQuestion,
  CocoResearchNote,
} from '../mind/types';
import type { MemoryNode } from '../../memoria/types';
import {
  WORLD_SEMANTIC_HINTS,
  evaluateGoal,
  hasCompletedInvestigationForTopic,
  inferTargetIdFromText,
  pickComplementaryTargetId,
  pickMemoryRelatedRevisit,
  selectBestGoalEvaluation,
} from './goalPlanner';
import {
  extractConversationTopicFromMessage,
  extractQueryTokens,
  expandSemanticQueryTokens,
  hasExplicitResearchIntent,
  normalizeCognitiveText,
  scoreTextMatch,
} from './conversationHelpers';
import { evaluateDiscoveryBoardNeed } from './boardNeedEvaluator';
import type { CentralReasoningRequest, CentralReasoningResponse } from './types';

/**
 * ÚNICA porta de inteligência central preparada para futura integração com um único modelo de IA.
 *
 * Responsabilidades previstas para o modelo central:
 *  - raciocinar sobre situações do mundo e estado mental do Coco;
 *  - consultar e relacionar memórias/descobertas antigas com novas percepções;
 *  - formular hipóteses e perguntas em aberto;
 *  - planejar e conduzir investigações;
 *  - aprender a partir de descobertas, conversas e experimentos.
 *
 * Nesta etapa opera 100% localmente via `LocalRuleBasedIntelligence`, sem chamadas externas.
 */
export interface CocoCentralIntelligencePort {
  readonly mode: 'local-fallback' | 'external-ai';
  readonly modelLabel: string;
  reasonCycle(
    request: CentralReasoningRequest,
  ): Promise<CentralReasoningResponse> | CentralReasoningResponse;
}

function findMatchingMemoryNode(
  topic: string,
  nodes: readonly MemoryNode[],
): MemoryNode | null {
  const tokens = topic
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 4);
  if (tokens.length === 0) return null;
  for (const node of nodes) {
    const hay = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();
    if (tokens.some((tok) => hay.includes(tok))) {
      return node;
    }
  }
  return null;
}

function getVariedMemoryTitle(
  type: 'knowledge' | 'discovery' | 'observation' | 'thought',
  topic: string,
): string {
  const cleanTopic = topic.trim() || 'Bosque dos Vagalumes';
  const hash = Math.abs(
    cleanTopic.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0),
  );
  if (type === 'knowledge') {
    const prefixes = [
      `Saber consolidado sobre ${cleanTopic}`,
      `Sabedoria silvestre: ${cleanTopic}`,
      `Conhecimento profundo de ${cleanTopic}`,
      `Segredo natural revelado: ${cleanTopic}`,
    ];
    return prefixes[hash % prefixes.length];
  }
  if (type === 'discovery') {
    const prefixes = [
      `Descoberta fascinante: ${cleanTopic}`,
      `Encontro curioso com ${cleanTopic}`,
      `Revelação silvestre sobre ${cleanTopic}`,
      `Mistério revelado: ${cleanTopic}`,
      `Achado notável no bosque: ${cleanTopic}`,
    ];
    return prefixes[hash % prefixes.length];
  }
  if (type === 'thought') {
    const prefixes = [
      `Reflexão íntima sobre ${cleanTopic}`,
      `Pensamento vagando em ${cleanTopic}`,
      `Hipótese silenciosa acerca de ${cleanTopic}`,
    ];
    return prefixes[hash % prefixes.length];
  }
  const prefixes = [
    `Observação atenta de ${cleanTopic}`,
    `Cena capturada em campo: ${cleanTopic}`,
    `Impressão detalhada sobre ${cleanTopic}`,
  ];
  return prefixes[hash % prefixes.length];
}

function findMatchingInvestigation(
  topic: string,
  investigations: readonly CocoInvestigation[],
): CocoInvestigation | null {
  const needle = topic.trim().toLowerCase();
  if (!needle) return null;
  for (const inv of investigations) {
    const invTopic = inv.topic.toLowerCase();
    if (invTopic === needle || invTopic.includes(needle) || needle.includes(invTopic)) {
      return inv;
    }
  }
  return null;
}

function findMatchingQuestion(
  topic: string,
  questions: readonly CocoOpenQuestion[],
): CocoOpenQuestion | null {
  const needle = topic.trim().toLowerCase();
  const tokens = needle.split(/\s+/).filter((t) => t.length >= 4);
  for (const q of questions) {
    const qText = `${q.question} ${q.context}`.toLowerCase();
    if (qText.includes(needle) || (tokens.length > 0 && tokens.some((t) => qText.includes(t)))) {
      return q;
    }
  }
  return null;
}

function findMatchingGoal(
  topic: string,
  goals: readonly CocoGoal[],
): CocoGoal | null {
  const needle = topic.trim().toLowerCase();
  const tokens = needle.split(/\s+/).filter((t) => t.length >= 4);
  for (const g of goals) {
    const gText = `${g.description} ${g.reason}`.toLowerCase();
    if (gText.includes(needle) || (tokens.length > 0 && tokens.some((t) => gText.includes(t)))) {
      return g;
    }
  }
  return null;
}

function pickHighestPriorityInvestigation(
  investigations: readonly CocoInvestigation[],
): CocoInvestigation | null {
  if (investigations.length === 0) return null;
  return [...investigations].sort((a, b) => {
    const scoreA = a.progress > 0 && a.progress < 100 ? a.progress + 30 : a.progress;
    const scoreB = b.progress > 0 && b.progress < 100 ? b.progress + 30 : b.progress;
    return scoreB - scoreA;
  })[0];
}

function findMatchingResearchNote(
  topic: string,
  notes: readonly CocoResearchNote[],
  preferredId?: string,
): CocoResearchNote | null {
  if (preferredId) {
    const byId = notes.find((n) => n.id === preferredId);
    if (byId) return byId;
  }
  const needle = topic.trim().toLowerCase();
  if (!needle) return null;
  const openFirst = [
    ...notes.filter((n) => n.status !== 'concluida'),
    ...notes.filter((n) => n.status === 'concluida'),
  ];
  for (const n of openFirst) {
    const nt = n.topic.toLowerCase();
    const title = n.title.toLowerCase();
    if (
      nt === needle ||
      title === needle ||
      nt.includes(needle) ||
      needle.includes(nt) ||
      title.includes(needle)
    ) {
      return n;
    }
  }
  return null;
}

function pickAutonomousStudyNote(
  notes: readonly CocoResearchNote[],
  blockedTargetCounts: Record<string, number>,
): CocoResearchNote | null {
  const openNotes = notes.filter((n) => n.status !== 'concluida');
  if (openNotes.length === 0) return null;
  const priorityWeight: Record<CocoResearchNote['status'], number> = {
    reaberta: 50,
    em_estudo: 40,
    aguardando_observacao: 32,
    duvida_aberta: 28,
    aguardando_evidencias: 22,
    concluida: 0,
  };
  const candidates = [...openNotes]
    .filter((n) => !n.targetId || (blockedTargetCounts[n.targetId] ?? 0) < 2)
    .sort((a, b) => {
      const scoreA = priorityWeight[a.status] - a.studyCount * 2;
      const scoreB = priorityWeight[b.status] - b.studyCount * 2;
      return scoreB - scoreA;
    });
  return candidates[0] ?? null;
}

/**
 * Raciocínio local determinístico baseado em regras, personalidade, emoções,
 * avaliação de objetivos e memórias. Atua como fallback completo sem IA externa.
 */

function pickVariedThought(options: string[], cycleNumber: number, recentTexts: string[]): string {
  const recent = new Set(recentTexts.slice(0, 8));
  const start = Math.abs(cycleNumber) % options.length;
  for (let offset = 0; offset < options.length; offset++) {
    const candidate = options[(start + offset) % options.length];
    if (!recent.has(candidate)) return candidate;
  }
  return options[start];
}

export class LocalRuleBasedIntelligence implements CocoCentralIntelligencePort {
  public readonly mode = 'local-fallback' as const;
  public readonly modelLabel = 'local-rule-based-v2';

  public reasonCycle(request: CentralReasoningRequest): CentralReasoningResponse {
    const {
      cycleNumber,
      cycleKind,
      mindState,
      memoryContext,
      pendingEvents,
      worldContext,
      recentThoughtSignatures,
      recentThoughtTexts = [],
      currentFocusGoalId,
      focusCommitmentCycles,
      blockedGoalCounts = {},
      blockedTargetCounts = {},
    } = request;

    const { personality, emotional } = mindState;
    const activeInvestigations = memoryContext.activeInvestigations;
    const pausedInvestigations = memoryContext.pausedInvestigations;
    const openQuestions = memoryContext.openQuestions;
    const activeGoals = memoryContext.activeGoals;
    const researchNotes = memoryContext.researchNotes ?? mindState.interests.researchNotes ?? [];
    const allOpenGoals = mindState.goals.filter(
      (g) => g.status === 'active' || g.status === 'pending',
    );
    const pendingTopics = pendingEvents.map(
      (p) => p.event.topic ?? p.event.targetLabel ?? p.event.title,
    );

    const fearful = emotional.fear > 58 && personality.caution >= personality.courage;

    // 1. Eventos pendentes relevantes (prioriza obstáculo/bloqueio físico se presente no lote)
    const primaryTrigger =
      pendingEvents.find((p) => p.event.kind === 'obstacle') ??
      pendingEvents.find((p) => p.event.metadata?.isRoutineAutonomyEvent !== true) ??
      pendingEvents[0];
    if (primaryTrigger) {
      const ev = primaryTrigger.event;
      const isRoutineEvent = ev.metadata?.isRoutineAutonomyEvent === true;
      const topic = (ev.topic ?? ev.targetLabel ?? ev.title).trim();
      const matchedNode = findMatchingMemoryNode(topic, [
        ...memoryContext.relatedNodes,
        ...memoryContext.neighborNodes,
      ]);
      const matchedInv = findMatchingInvestigation(topic, activeInvestigations);
      const matchedQuestion = findMatchingQuestion(topic, openQuestions);
      const matchedGoal = findMatchingGoal(topic, allOpenGoals);
      const inferredTarget = ev.targetId ?? inferTargetIdFromText(topic);

      if (ev.kind === 'conversation' && ev.metadata?.isPlayerDialogue === true) {
        const playerMessage = ev.description.trim();
        const convTopic = (ev.topic ?? extractConversationTopicFromMessage(playerMessage)).trim();
        const noteIdHint =
          typeof ev.metadata?.noteId === 'string' ? ev.metadata.noteId : undefined;
        const explicitTopic = ev.metadata?.explicitTopic === true;
        const signalsContradiction =
          Boolean(ev.metadata?.contradiction) ||
          /contradi|na verdade|não é assim|nao e assim|diferente do que|reabrir/i.test(
            playerMessage,
          );
        const explicitResearch = hasExplicitResearchIntent(playerMessage);
        const wantsNotebookAction = Boolean(
          noteIdHint || explicitTopic || signalsContradiction || explicitResearch,
        );

        const directTokens = extractQueryTokens(`${playerMessage} ${convTopic}`);
        const expandedTokens = expandSemanticQueryTokens(directTokens);

        const allGraphNodes = Array.from(
          new Map(
            [...memoryContext.relatedNodes, ...memoryContext.neighborNodes].map((n) => [n.id, n]),
          ).values(),
        );
        const scoredNodes =
          directTokens.length > 0
            ? allGraphNodes
                .map((node) => ({
                  node,
                  match: scoreTextMatch(
                    `${node.title} ${node.summary} ${node.tags.join(' ')}`,
                    directTokens,
                    expandedTokens,
                  ),
                }))
                .filter((entry) => entry.match.score > 0)
                .sort((a, b) => b.match.score * 10 + b.node.importance - (a.match.score * 10 + a.node.importance))
            : [];

        const matchedNodes = scoredNodes.map((entry) => entry.node);
        const confirmedNodes = matchedNodes.filter((n) =>
          n.type === 'knowledge' ||
          n.type === 'discovery' ||
          n.type === 'observation' ||
          n.type === 'collection' ||
          n.type === 'behavior' ||
          n.type === 'place' ||
          n.type === 'item',
        );
        const hypothesisNodes = matchedNodes.filter(
          (n) => n.type === 'hypothesis' || n.type === 'thought',
        );
        const doubtNodes = matchedNodes.filter(
          (n) => n.type === 'question' || n.type === 'investigation',
        );

        const matchedNotes =
          directTokens.length > 0 || noteIdHint
            ? researchNotes.filter((n) => {
                if (noteIdHint && n.id === noteIdHint) return true;
                return (
                  scoreTextMatch(
                    `${n.topic} ${n.title} ${n.mainQuestion} ${n.knownFacts.join(' ')} ${n.evidence.join(' ')} ${n.observations.join(' ')}`,
                    directTokens,
                    expandedTokens,
                  ).score > 0
                );
              })
            : [];

        const allInvs = [
          ...activeInvestigations,
          ...pausedInvestigations,
          ...mindState.interests.investigations.filter((i) => i.status === 'completed'),
        ];
        const matchedInvs =
          directTokens.length > 0
            ? allInvs.filter(
                (inv) =>
                  scoreTextMatch(
                    `${inv.topic} ${inv.question} ${inv.hypothesis ?? ''} ${inv.findings.join(' ')}`,
                    directTokens,
                    expandedTokens,
                  ).score > 0,
              )
            : [];

        const matchedQs =
          directTokens.length > 0
            ? openQuestions.filter(
                (q) =>
                  scoreTextMatch(`${q.question} ${q.context}`, directTokens, expandedTokens).score > 0,
              )
            : [];

        const confirmedFactSnippets: string[] = [];
        for (const cn of confirmedNodes.slice(0, 2)) {
          confirmedFactSnippets.push(`${cn.title} (${cn.summary})`);
        }
        for (const mn of matchedNotes) {
          for (const kf of mn.knownFacts) {
            if (confirmedFactSnippets.length < 3) confirmedFactSnippets.push(kf);
          }
          for (const evText of mn.evidence) {
            if (confirmedFactSnippets.length < 3) confirmedFactSnippets.push(evText);
          }
          if (mn.conclusion && mn.status === 'concluida' && confirmedFactSnippets.length < 3) {
            confirmedFactSnippets.push(mn.conclusion);
          }
        }
        for (const inv of matchedInvs) {
          if (inv.findings.length > 0 && confirmedFactSnippets.length < 3) {
            confirmedFactSnippets.push(inv.findings[inv.findings.length - 1]);
          }
        }

        const hypothesisSnippets: string[] = [];
        for (const hn of hypothesisNodes.slice(0, 2)) {
          hypothesisSnippets.push(hn.summary);
        }
        for (const mn of matchedNotes) {
          if (mn.hypotheses.length > 0) {
            hypothesisSnippets.push(mn.hypotheses[mn.hypotheses.length - 1]);
          }
        }
        for (const inv of matchedInvs) {
          if (inv.hypothesis) {
            hypothesisSnippets.push(inv.hypothesis);
          }
        }

        const openDoubtSnippets: string[] = [];
        for (const mq of matchedQs.slice(0, 2)) {
          openDoubtSnippets.push(mq.question);
        }
        for (const dn of doubtNodes.slice(0, 2)) {
          openDoubtSnippets.push(dn.title);
        }
        for (const mn of matchedNotes) {
          if (mn.status !== 'concluida') {
            if (mn.openGaps.length > 0) openDoubtSnippets.push(mn.openGaps[0]);
            else openDoubtSnippets.push(mn.mainQuestion);
          }
        }
        for (const inv of matchedInvs) {
          if (inv.status !== 'completed') {
            openDoubtSnippets.push(inv.question);
          }
        }

        // Busca conexão real no grafo entre o nó principal e algum vizinho
        let relationMention = '';
        if (matchedNodes.length > 0 && memoryContext.relatedEdges.length > 0) {
          const primaryId = matchedNodes[0].id;
          const nodeLookup = new Map(allGraphNodes.map((n) => [n.id, n]));
          for (const edge of memoryContext.relatedEdges) {
            const otherId =
              edge.sourceId === primaryId
                ? edge.targetId
                : edge.targetId === primaryId
                  ? edge.sourceId
                  : null;
            if (otherId) {
              const other = nodeLookup.get(otherId);
              if (other && other.title !== matchedNodes[0].title) {
                relationMention = ` e isso se relaciona com "${other.title}"`;
                break;
              }
            }
          }
        }

        const isSimpleGreeting =
          directTokens.length === 0 &&
          /^(oi|ola|olá|eae|ei|bom dia|boa tarde|boa noite|tudo bem|como vai)\b/i.test(
            playerMessage,
          );

        const hasConfirmed = confirmedFactSnippets.length > 0;
        const hasHypothesis = hypothesisSnippets.length > 0;
        const hasDoubts = openDoubtSnippets.length > 0;

        let conversationKnowledgeBasis: CentralReasoningResponse['conversationKnowledgeBasis'] =
          'unknown';
        if (hasConfirmed && (hasHypothesis || hasDoubts)) {
          conversationKnowledgeBasis = 'mixed';
        } else if (hasConfirmed) {
          conversationKnowledgeBasis = 'confirmed_memory';
        } else if (hasHypothesis || hasDoubts) {
          conversationKnowledgeBasis = 'hypothesis';
        }

        let replyText = '';
        if (isSimpleGreeting) {
          replyText = `Olá! Estou explorando perto de ${worldContext.zoneLabel ?? 'Bosque dos Vagalumes'}. Pode perguntar sobre minhas memórias, descobertas ou o que ainda estou investigando!`;
        } else if (!hasConfirmed && !hasHypothesis && !hasDoubts) {
          replyText = `Ainda não sei responder sobre ${convTopic} com base nas minhas memórias do bosque. Não observei pistas confirmadas disso por aqui ainda, e no modo local prefiro não inventar explicações.`;
        } else {
          const parts: string[] = [];
          if (hasConfirmed) {
            parts.push(
              `Pelo que já observei sobre ${convTopic}: ${confirmedFactSnippets[0]}${relationMention}.`,
            );
          }
          if (hasHypothesis) {
            parts.push(`Tenho uma hipótese (ainda sem certeza): ${hypothesisSnippets[0]}.`);
          }
          if (hasDoubts) {
            parts.push(`Ainda está em aberto: ${openDoubtSnippets[0]}.`);
          }
          replyText = parts.join(' ').slice(0, 460);
        }

        const primaryNote = noteIdHint
          ? researchNotes.find((n) => n.id === noteIdHint) ?? null
          : wantsNotebookAction
            ? findMatchingResearchNote(convTopic, researchNotes)
            : null;
        const matchedNode = matchedNodes[0] ?? null;

        if (!wantsNotebookAction) {
          return {
            replyText,
            conversationKnowledgeBasis,
            thoughtSignature: `chat:${normalizeCognitiveText(convTopic).slice(0, 40) || 'livre'}`,
          };
        }

        const finding = `Conversa sobre "${convTopic}" trouxe nova pista: ${playerMessage}`;
        const noteHyp =
          hypothesisSnippets[0] ??
          `Talvez "${convTopic}" esteja conectado com ${matchedNode ? `"${matchedNode.title}"` : 'o comportamento do bosque'}.`;
        const researchNoteAction: CentralReasoningResponse['researchNoteAction'] = primaryNote
          ? primaryNote.status === 'concluida' && signalsContradiction
            ? {
                mode: 'reopen',
                noteId: primaryNote.id,
                topic: primaryNote.topic,
                observation: finding,
                hypothesis: noteHyp,
                openGap: `Reavaliar conclusão diante da nova pista: ${playerMessage}`,
                nextStatus: 'reaberta',
                targetId: inferredTarget ?? primaryNote.targetId ?? null,
              }
            : {
                mode: 'add_evidence',
                noteId: primaryNote.id,
                topic: primaryNote.topic,
                observation: finding,
                knownFact: matchedNode ? `Ligado à memória "${matchedNode.title}"` : undefined,
                hypothesis: noteHyp,
                openGap: `Testar ou observar mais sobre ${convTopic} no bosque antes de concluir.`,
                nextStatus:
                  primaryNote.evidence.length >= 1 ? 'aguardando_evidencias' : 'em_estudo',
                targetId: inferredTarget ?? primaryNote.targetId ?? null,
              }
          : {
              mode: 'create',
              title: `Pesquisa: ${convTopic}`,
              mainQuestion: `O que esse diálogo revela sobre ${convTopic}?`,
              curiosityReason: 'Registrado a partir do caderno e conversa.',
              topic: convTopic,
              observation: finding,
              knownFact: matchedNode ? `Conexão prévia com "${matchedNode.title}"` : undefined,
              openGap: `Coletar evidências no mundo sobre ${convTopic}.`,
              hypothesis: noteHyp,
              nextStatus: 'em_estudo',
              targetId: inferredTarget,
            };

        return {
          replyText,
          conversationKnowledgeBasis,
          thoughtText: `Anotei novas pistas sobre "${convTopic}" no meu caderno de pesquisas.`,
          thoughtSignature: `learn:conversation:${normalizeCognitiveText(convTopic).slice(0, 40)}`,
          hypothesis: noteHyp,
          answeredQuestion: matchedQuestion
            ? {
                questionId: matchedQuestion.id,
                answer: `Aprendido via conversa: ${playerMessage}`,
              }
            : undefined,
          learningExperience: {
            type: 'conversation',
            description: finding,
            importance: Math.max(60, ev.importance ?? 68),
            intensity: 58,
            location: ev.zoneLabel,
            involvedObject: ev.targetLabel ?? convTopic,
            topic: convTopic,
          },
          researchNoteAction,
        };
      }

      if (ev.kind === 'conversation' || ev.kind === 'experiment') {
        const finding =
          ev.kind === 'experiment'
            ? `Experimento "${topic}" mostrou: ${ev.description}`
            : `Conversa sobre "${topic}" trouxe nova pista: ${ev.description}`;
        const hypothesis = `Talvez "${topic}" esteja conectado com ${matchedNode ? `"${matchedNode.title}"` : 'o comportamento do bosque'}.`;

        const alreadyCompleted =
          !matchedInv && hasCompletedInvestigationForTopic(topic, mindState);

        const noteIdHint =
          typeof ev.metadata?.noteId === 'string' ? ev.metadata.noteId : undefined;
        const matchedNote = findMatchingResearchNote(topic, researchNotes, noteIdHint);
        const signalsContradiction =
          Boolean(ev.metadata?.contradiction) ||
          /contradi|na verdade|não é assim|nao e assim|diferente do que|reabrir/i.test(
            ev.description,
          );
        const canConcludeNote =
          Boolean(matchedNote) &&
          matchedNote!.status !== 'concluida' &&
          !signalsContradiction &&
          matchedNote!.evidence.length >= 1 &&
          ev.kind === 'experiment';

        const researchNoteAction: CentralReasoningResponse['researchNoteAction'] = matchedNote
          ? matchedNote.status === 'concluida' && signalsContradiction
            ? {
                mode: 'reopen',
                noteId: matchedNote.id,
                topic: matchedNote.topic,
                observation: finding,
                hypothesis,
                openGap: `Reavaliar conclusão diante da nova pista: ${ev.description}`,
                nextStatus: 'reaberta',
                targetId: inferredTarget ?? matchedNote.targetId ?? null,
              }
            : canConcludeNote
              ? {
                  mode: 'conclude',
                  noteId: matchedNote.id,
                  topic: matchedNote.topic,
                  evidence: finding,
                  conclusion: `${matchedNote.evidence[matchedNote.evidence.length - 1]} e ${finding}`,
                  nextStatus: 'concluida',
                  targetId: inferredTarget ?? matchedNote.targetId ?? null,
                }
              : {
                  mode: 'add_evidence',
                  noteId: matchedNote.id,
                  topic: matchedNote.topic,
                  observation: ev.kind === 'conversation' ? finding : undefined,
                  evidence: ev.kind === 'experiment' ? finding : undefined,
                  knownFact: matchedNode
                    ? `Ligado à memória "${matchedNode.title}"`
                    : undefined,
                  hypothesis,
                  openGap: `Testar ou observar mais sobre ${topic} no bosque antes de concluir.`,
                  nextStatus:
                    matchedNote.evidence.length >= 1 ? 'aguardando_evidencias' : 'em_estudo',
                  targetId: inferredTarget ?? matchedNote.targetId ?? null,
                }
          : {
              mode: 'create',
              title: `Pesquisa: ${topic}`,
              mainQuestion: `O que esse ${ev.kind === 'experiment' ? 'experimento' : 'diálogo'} revela sobre ${topic}?`,
              curiosityReason: `Registrado após ${ev.kind === 'experiment' ? 'experimento prático' : 'conversa no caderno'}.`,
              topic,
              observation: finding,
              knownFact: matchedNode ? `Conexão prévia com "${matchedNode.title}"` : undefined,
              openGap: `Coletar evidências no mundo sobre ${topic}.`,
              hypothesis,
              evidence: ev.kind === 'experiment' ? finding : undefined,
              nextStatus: ev.kind === 'experiment' ? 'aguardando_evidencias' : 'em_estudo',
              targetId: inferredTarget,
            };

        return {
          thoughtText:
            ev.kind === 'experiment'
              ? `Testei "${topic}" e anotei no meu caderno: ${ev.description}`
              : `Ouvir sobre "${topic}" me fez pensar em como tudo aqui se conecta.`,
          thoughtSignature: `learn:${ev.kind}:${topic.toLowerCase()}`,
          hypothesis,
          answeredQuestion: matchedQuestion
            ? {
                questionId: matchedQuestion.id,
                answer: `Aprendido via ${ev.kind === 'experiment' ? 'experimento' : 'conversa'}: ${ev.description}`,
              }
            : undefined,
          investigationAction: matchedInv
            ? {
                // Conversa ou experimento confirma achado quando já há pelo menos 1 registro prévio
                mode:
                  matchedInv.findings.length >= 1 && matchedInv.progress >= 35
                    ? 'complete'
                    : 'advance',
                investigationId: matchedInv.id,
                topic: matchedInv.topic,
                hypothesis,
                finding,
                progressDelta: 35,
              }
            : alreadyCompleted
              ? undefined
              : {
                  mode: 'start',
                  topic,
                  question: `O que esse ${ev.kind === 'experiment' ? 'experimento' : 'diálogo'} revela sobre ${topic}?`,
                  hypothesis,
                  finding,
                  progressDelta: 25,
                },
          goalAction: matchedGoal
            ? {
                mode:
                  matchedGoal.progress >= 65 || (matchedInv?.findings.length ?? 0) >= 1
                    ? 'complete'
                    : 'advance',
                goalId: matchedGoal.id,
                progressDelta: 35,
              }
            : {
                mode: 'create',
                description: `Aprofundar aprendizado sobre ${topic}`,
                reason: `Despertado por ${ev.kind === 'experiment' ? 'um experimento prático' : 'uma conversa recente'}`,
                priority: Math.min(92, Math.max(58, Math.round(personality.curiosity + 12))),
                relatedTopic: topic,
              },
          intention: {
            type: 'investigate_target',
            summary: `Explorar pistas ligadas a ${topic}`,
            reason: finding,
            priority: 76,
            targetId: inferredTarget,
            topicHint: topic,
            zoneHint: ev.zoneLabel,
            expiresAfterCycles: 4,
          },
          learningExperience: {
            type: ev.kind === 'conversation' ? 'conversation' : 'investigation',
            description: finding,
            importance: Math.max(60, ev.importance ?? 68),
            intensity: 58,
            location: ev.zoneLabel,
            involvedObject: ev.targetLabel ?? topic,
            topic,
          },
          memoryInsight: {
            title: getVariedMemoryTitle(ev.kind === 'experiment' ? 'knowledge' : 'discovery', topic),
            summary: finding,
            nodeType: ev.kind === 'experiment' ? 'knowledge' : 'discovery',
            tags: ['cognitivo', ev.kind, topic.toLowerCase()],
            linkToNodeIds: matchedNode ? [matchedNode.id] : undefined,
          },
          researchNoteAction,
        };
      }

      if (ev.kind === 'observation' && typeof ev.metadata?.noteId === 'string') {
        const targetNote = researchNotes.find((n) => n.id === ev.metadata?.noteId);
        if (targetNote) {
          const studyTarget =
            targetNote.targetId ?? inferTargetIdFromText(`${targetNote.topic} ${targetNote.mainQuestion}`);
          const studyNode = findMatchingMemoryNode(targetNote.topic, [
            ...memoryContext.relatedNodes,
            ...memoryContext.neighborNodes,
          ]);
          const nextHyp = studyNode
            ? `Comparando com "${studyNode.title}", talvez "${targetNote.topic}" responda melhor a observações diretas.`
            : `Preciso de novas pistas práticas sobre "${targetNote.topic}" para não concluir sem provas.`;
          return {
            thoughtText:
              targetNote.evidence.length < 2
                ? `Retomei "${targetNote.title}". Ainda não tenho evidências suficientes; quero observar mais!`
                : `Revisei "${targetNote.title}" com todas as evidências reunidas no caderno.`,
            thoughtSignature: `study-note:${targetNote.id}:${targetNote.studyCount}`,
            hypothesis: nextHyp,
            researchNoteAction:
              targetNote.status === 'concluida'
                ? {
                    mode: 'study',
                    noteId: targetNote.id,
                    topic: targetNote.topic,
                    observation: `Revisão pedida no caderno: ${ev.description}`,
                    nextStatus: 'concluida',
                    targetId: studyTarget,
                  }
                : {
                    mode: studyTarget ? 'plan_experiment' : 'study',
                    noteId: targetNote.id,
                    topic: targetNote.topic,
                    knownFact: studyNode ? `Memória relacionada: "${studyNode.title}"` : undefined,
                    hypothesis: nextHyp,
                    openGap:
                      targetNote.evidence.length < 2
                        ? `Falta confirmar com observação direta perto de ${studyTarget ?? 'a clareira'}.`
                        : undefined,
                    nextStatus:
                      targetNote.evidence.length >= 1
                        ? 'aguardando_evidencias'
                        : 'aguardando_observacao',
                    targetId: studyTarget,
                  },
            intention: {
              type: studyTarget ? 'investigate_target' : 'observe_focus',
              summary: `Estudar anotação: ${targetNote.title}`,
              reason: targetNote.mainQuestion,
              priority: 75,
              targetId: studyTarget,
              topicHint: targetNote.topic,
              expiresAfterCycles: 3,
              allowRevisit: true,
            },
          };
        }
      }

      if (ev.kind === 'obstacle') {
        const signature = `obstacle:${(ev.zoneLabel ?? topic).toLowerCase()}`;
        const blockedTargetId = ev.targetId ?? inferTargetIdFromText(topic);
        const evaluatedGoals = allOpenGoals.map((g) =>
          evaluateGoal(g, personality, emotional, memoryContext, {
            currentFocusGoalId,
            blockedGoalCounts,
            blockedTargetCounts,
            pendingTopics,
          }),
        );

        const blockedEval =
          evaluatedGoals.find(
            (e) =>
              e.recommendation !== 'execute' &&
              (e.goal.id === currentFocusGoalId ||
                (blockedTargetId !== null && e.targetId === blockedTargetId)),
          ) ??
          evaluatedGoals.find((e) => e.recommendation !== 'execute');

        const goalAction =
          blockedEval && blockedEval.recommendation !== 'execute'
            ? {
                mode: blockedEval.recommendation,
                goalId: blockedEval.goal.id,
                reason: blockedEval.justification,
              }
            : undefined;

        const alternativeEval = evaluatedGoals
          .filter((e) => e.goal.id !== blockedEval?.goal.id && e.recommendation === 'execute')
          .sort((a, b) => b.finalScore - a.finalScore)[0];

        return {
          thoughtText: alternativeEval
            ? `O caminho perto de ${ev.zoneLabel ?? 'cá'} estava bloqueado; vou mudar de estratégia para "${alternativeEval.goal.description}".`
            : `Esse caminho perto de ${ev.zoneLabel ?? 'cá'} estava apertado; melhor buscar outra rota segura.`,
          thoughtSignature: signature,
          goalAction,
          intention: alternativeEval
            ? {
                type: alternativeEval.targetId ? 'investigate_target' : 'explore_novelty',
                summary: alternativeEval.goal.description,
                reason: 'Alternativa executável após bloqueio físico',
                priority: Math.round(alternativeEval.goal.priority),
                targetId: alternativeEval.targetId,
                topicHint: alternativeEval.goal.description,
                expiresAfterCycles: 3,
              }
            : {
                type: personality.caution > 60 ? 'observe_focus' : 'explore_novelty',
                summary: 'Explorar trilha livre após desvio de obstáculo',
                reason: 'Respeitando limites físicos da navegação do mapa',
                priority: 62,
                targetId: null,
                topicHint: 'trilhas seguras',
                expiresAfterCycles: 2,
              },
        };
      }

      if (!isRoutineEvent && (ev.kind === 'discovery' || ev.kind === 'autonomy_milestone')) {
        const finding = ev.description || `Observação detalhada sobre ${topic}`;
        const memoryLinkNote = matchedNode
          ? `Isso lembra o que registrei antes em "${matchedNode.title}".`
          : 'Vou guardar esse detalhe na memória.';

        // REGRA DE CONTINUIDADE (Etapa 2, Seção 4):
        // Nunca concluir uma investigação apenas porque o Coco chegou pela 1ª vez ao destino.
        // Exige ao menos 1 achado anterior registrado (que somado ao atual >= 2) e progresso suficiente.
        const hasPriorObservation =
          Boolean(matchedInv) && matchedInv!.findings.length >= 1 && matchedInv!.progress >= 38;
        const shouldCompleteInv = Boolean(matchedInv) && hasPriorObservation;

        const alreadyCompletedTopic =
          !matchedInv && hasCompletedInvestigationForTopic(topic, mindState);

        const nextStepTarget = shouldCompleteInv
          ? null
          : matchedInv
            ? pickComplementaryTargetId(
                inferredTarget,
                [...memoryContext.relatedNodes, ...memoryContext.neighborNodes],
                blockedTargetCounts,
                cycleNumber,
              ) ?? inferredTarget
            : inferredTarget;

        const nextCuriosityTopic = shouldCompleteInv
          ? `Desdobramentos de ${topic}`
          : topic;

        const newQuestion =
          !matchedQuestion && !alreadyCompletedTopic && (personality.curiosity >= 48 || cycleKind === 'deep')
            ? {
                question: `Como ${topic} influencia os arredores de ${ev.zoneLabel ?? 'a clareira'}?`,
                context: finding,
                importance: Math.min(88, Math.max(55, Math.round(personality.curiosity))),
                relatedTopic: topic,
              }
            : undefined;

        const matchedNote = findMatchingResearchNote(topic, researchNotes);
        const discoveryHyp = matchedNode
          ? `${topic} parece relacionado a "${matchedNode.title}".`
          : `Talvez ${topic} mude conforme o ambiente ao redor.`;
        const isContradiction = Boolean(ev.metadata?.contradiction);

        const discoveryResearchAction: CentralReasoningResponse['researchNoteAction'] = matchedNote
          ? matchedNote.status === 'concluida'
            ? isContradiction
              ? {
                  mode: 'reopen',
                  noteId: matchedNote.id,
                  topic: matchedNote.topic,
                  observation: finding,
                  hypothesis: discoveryHyp,
                  nextStatus: 'reaberta',
                  targetId: nextStepTarget,
                }
              : undefined
            : shouldCompleteInv && matchedNote.evidence.length >= 1
              ? {
                  mode: 'conclude',
                  noteId: matchedNote.id,
                  topic: matchedNote.topic,
                  evidence: finding,
                  conclusion: `Observações em ${ev.zoneLabel ?? 'bosque'} confirmaram: ${finding}`,
                  nextStatus: 'concluida',
                }
              : {
                  mode: 'add_evidence',
                  noteId: matchedNote.id,
                  topic: matchedNote.topic,
                  observation: finding,
                  evidence: finding,
                  hypothesis: discoveryHyp,
                  knownFact: matchedNode ? `Conectado com "${matchedNode.title}"` : undefined,
                  nextStatus: 'aguardando_evidencias',
                  targetId: nextStepTarget,
                }
          : !alreadyCompletedTopic
            ? {
                mode: 'create',
                title: `Observação: ${topic}`,
                mainQuestion: `O que torna ${topic} especial perto de ${ev.zoneLabel ?? 'a clareira'}?`,
                curiosityReason: `Descoberto ao observar ${topic}.`,
                topic,
                observation: finding,
                knownFact: matchedNode ? `Lembra a memória "${matchedNode.title}"` : undefined,
                openGap: `Reunir segunda evidência prática sobre ${topic}.`,
                hypothesis: discoveryHyp,
                evidence: finding,
                nextStatus: 'aguardando_evidencias',
                targetId: nextStepTarget,
              }
            : undefined;

        return {
          thoughtText: shouldCompleteInv
            ? `${finding}. Com essas observações reunidas, consegui entender melhor ${topic}!`
            : `${finding}. ${memoryLinkNote} Preciso observar mais pistas para confirmar.`,
          thoughtSignature: `discovery:${topic.toLowerCase()}:${matchedInv?.findings.length ?? 0}`,
          hypothesis: discoveryHyp,
          newQuestion,
          answeredQuestion:
            shouldCompleteInv && matchedQuestion
              ? {
                  questionId: matchedQuestion.id,
                  answer: `Concluído após múltiplas observações sobre ${topic}: ${finding}`,
                }
              : undefined,
          newCuriosity:
            shouldCompleteInv && !hasCompletedInvestigationForTopic(nextCuriosityTopic, mindState)
              ? {
                  topic: nextCuriosityTopic,
                  context: `Surgiu após concluir a investigação sobre ${topic}`,
                  importance: 66,
                }
              : !matchedInv && !alreadyCompletedTopic
                ? {
                    topic,
                    context: finding,
                    importance: Math.min(88, Math.max(58, ev.importance ?? 66)),
                  }
                : undefined,
          investigationAction: matchedInv
            ? {
                mode: shouldCompleteInv ? 'complete' : 'advance',
                investigationId: matchedInv.id,
                topic: matchedInv.topic,
                finding,
                hypothesis: matchedInv.hypothesis ?? `Investigar padrões em ${topic}`,
                progressDelta: 30,
              }
            : alreadyCompletedTopic
              ? undefined
              : {
                  mode: 'start',
                  topic,
                  question: `O que torna ${topic} especial nesta parte do bosque?`,
                  hypothesis: `${topic} guarda pistas importantes sobre a clareira.`,
                  finding,
                  progressDelta: 20,
                },
          goalAction: shouldCompleteInv
            ? matchedGoal
              ? {
                  mode: 'complete',
                  goalId: matchedGoal.id,
                  progressDelta: 100,
                }
              : undefined
            : matchedGoal
              ? {
                  mode: 'advance',
                  goalId: matchedGoal.id,
                  progressDelta: 35,
                }
              : alreadyCompletedTopic
                ? undefined
                : {
                    mode: 'create',
                    description: `Investigar mais sobre ${topic}`,
                    reason: `Descoberta relevante em ${ev.zoneLabel ?? 'bosque'}`,
                    priority: Math.min(90, Math.max(58, Math.round(personality.curiosity + 10))),
                    relatedTopic: topic,
                  },
          intention: {
            type: shouldCompleteInv ? 'explore_novelty' : 'investigate_target',
            summary: shouldCompleteInv
              ? 'Explorar novos locais após concluir investigação'
              : `Continuar investigando pistas sobre ${topic}`,
            reason: memoryLinkNote,
            priority: shouldCompleteInv ? 60 : 78,
            targetId: nextStepTarget,
            topicHint: nextCuriosityTopic,
            zoneHint: ev.zoneLabel,
            expiresAfterCycles: 3,
          },
          memoryInsight: {
            title: `Descoberta: ${topic}`,
            summary: `${finding} ${memoryLinkNote}`,
            nodeType: 'discovery',
            tags: ['descoberta', topic.toLowerCase()],
            linkToNodeIds: matchedNode ? [matchedNode.id] : undefined,
          },
          researchNoteAction: discoveryResearchAction,
        };
      }
    }

    // 2. Medo alto -> cautela e observação em segurança
    if (fearful) {
      const topInv = pickHighestPriorityInvestigation(activeInvestigations);
      const bestEval = selectBestGoalEvaluation({
        goals: allOpenGoals,
        mindState,
        memoryContext,
        currentFocusGoalId,
        focusCommitmentCycles,
        blockedGoalCounts,
        blockedTargetCounts,
        pendingTopics,
      });

      const shouldDeferGoal =
        bestEval && bestEval.recommendation === 'defer' && bestEval.goal.status === 'active';

      const restSig = topInv
        ? `cautious-observe:${topInv.id}`
        : `cautious-observe:${cycleKind}`;

      const matchedNode = topInv
        ? findMatchingMemoryNode(topInv.topic, memoryContext.relatedNodes)
        : memoryContext.relatedNodes[0] ?? null;

      return {
        thoughtText: pickVariedThought(
          [
            'Estou cauteloso agora; vou observar o entorno em segurança antes de seguir adiante.',
            topInv
              ? `De longe, organizo minhas ideias sobre "${topInv.topic}"${matchedNode ? ` e "${matchedNode.title}"` : ''} antes de chegar perto.`
              : 'Vou olhar com calma ao redor antes do próximo passo.',
            'O bosque parece maior quando estou apreensivo. Melhor respirar e observar.',
          ],
          cycleNumber,
          recentThoughtTexts,
        ),
        thoughtSignature: restSig,
        hypothesis: topInv
          ? `Quando me sentir seguro, posso conferir novas pistas sobre "${topInv.topic}".`
          : undefined,
        goalAction: shouldDeferGoal
          ? {
              mode: 'defer',
              goalId: bestEval!.goal.id,
              reason: bestEval!.justification,
            }
          : undefined,
        investigationAction:
          cycleKind === 'deep' && topInv && topInv.findings.length < 2
            ? {
                mode: 'advance',
                investigationId: topInv.id,
                topic: topInv.topic,
                hypothesis:
                  topInv.hypothesis ??
                  `Reflexão em repouso: conectar "${topInv.topic}" com memórias próximas.`,
                finding: 'Observação cautelosa levantou nova pista para checar depois.',
                progressDelta: 15,
              }
            : undefined,
        intention: {
          type: 'observe_focus',
          summary: 'Observar com cautela em local seguro',
          reason: 'Medo elevado com cautela predominante',
          priority: 82,
          targetId: null,
          topicHint: topInv?.topic,
          expiresAfterCycles: 2,
        },
        // Pensamentos de cautela não criam nós permanentes no grafo de memórias.
      };
    }

    // 2b. Uso autônomo do Quadro de Descobertas (Situações A, B, C; evita loop em D)
    const boardNeed = evaluateDiscoveryBoardNeed({
      mindState,
      cycleNumber,
      tracker: request.boardTracker,
      blockedTargetCounts,
      currentTargetId: worldContext.currentTargetId,
    });
    if (
      boardNeed &&
      (boardNeed.reason === 'contradiction' ||
        boardNeed.reason === 'new_discovery' ||
        (boardNeed.reason === 'paused_study' &&
          (activeInvestigations.length === 0 || cycleKind === 'deep')))
    ) {
      const boardNote = boardNeed.noteId
        ? researchNotes.find((n) => n.id === boardNeed.noteId)
        : undefined;
      const boardNode = boardNote
        ? findMatchingMemoryNode(boardNote.topic, [
            ...memoryContext.relatedNodes,
            ...memoryContext.neighborNodes,
          ])
        : null;
      return {
        thoughtText: boardNeed.thoughtText,
        thoughtSignature: `board-need:${boardNeed.reason}:${boardNeed.noteId ?? boardNeed.investigationId ?? boardNeed.topic}`,
        hypothesis: boardNote
          ? boardNode
            ? `Ao reler "${boardNote.title}" no Quadro, notei possível ligação com "${boardNode.title}".`
            : `Posso testar essa dúvida observando "${boardNote.topic}" de perto.`
          : undefined,
        researchNoteAction: boardNote
          ? {
              mode: 'study' as const,
              noteId: boardNote.id,
              topic: boardNote.topic,
              knownFact: boardNode
                ? `Lembrança conectada: ${boardNode.title}`
                : undefined,
              hypothesis: boardNode
                ? `Ao reler "${boardNote.title}" no Quadro, notei possível ligação com "${boardNode.title}".`
                : `Posso testar essa dúvida observando "${boardNote.topic}" de perto.`,
              openGap: `Confirmar "${boardNote.mainQuestion}" com nova observação em campo.`,
              nextStatus:
                boardNote.evidence.length >= 1
                  ? ('aguardando_evidencias' as const)
                  : ('aguardando_observacao' as const),
              targetId: boardNote.targetId,
            }
          : undefined,
        intention: {
          type: 'investigate_target',
          summary: boardNeed.summary,
          reason: boardNeed.thoughtText,
          priority: boardNeed.priority,
          targetId: 'quadro-de-campo',
          topicHint: boardNeed.topic,
          zoneHint: 'Canto de Estudos da Clareira',
          investigationId: boardNeed.investigationId,
          expiresAfterCycles: 3,
          allowRevisit: true,
        },
      };
    }

    // 3. Priorizar investigações em andamento (nunca escolher aleatório quando houver investigação ativa)
    const ongoingInv = pickHighestPriorityInvestigation(activeInvestigations);
    if (ongoingInv) {
      const primaryTarget = inferTargetIdFromText(ongoingInv.topic);
      const matchedNode = findMatchingMemoryNode(ongoingInv.topic, memoryContext.relatedNodes);
      const matchedGoal = findMatchingGoal(ongoingInv.topic, allOpenGoals);
      const relatedOpenQ = findMatchingQuestion(ongoingInv.topic, openQuestions);

      // Só conclui se já tiver >= 2 observações/evidências registradas e progresso alto
      const canFinish =
        ongoingInv.findings.length >= 2 && ongoingInv.progress >= 70;

      // Se o objetivo ligado está bloqueado no alvo principal, busca alvo complementar ou avalia bloqueio
      const primaryBlocked = primaryTarget ? (blockedTargetCounts[primaryTarget] ?? 0) > 0 : false;
      const alreadyAtPrimary = Boolean(
        primaryTarget && worldContext.currentTargetId === primaryTarget,
      );

      const actionTarget = canFinish
        ? null
        : primaryBlocked || alreadyAtPrimary
          ? pickComplementaryTargetId(
              primaryTarget,
              [...memoryContext.relatedNodes, ...memoryContext.neighborNodes],
              blockedTargetCounts,
              cycleNumber,
            )
          : primaryTarget;

      const invSig = `continue-inv:${ongoingInv.id}:${canFinish ? 'finish' : actionTarget ?? 'explore'}`;

      return {
        thoughtText: canFinish
          ? `Já reuni evidências suficientes sobre "${ongoingInv.topic}" e posso concluir essa investigação!`
          : actionTarget && actionTarget !== primaryTarget
            ? pickVariedThought(
                [
                  `Para continuar investigando "${ongoingInv.topic}", vale conferir pistas relacionadas em outro ponto.`,
                  `"${ongoingInv.topic}" pode ter deixado rastro em outro cantinho. Vou comparar.`,
                  `Se eu olhar "${ongoingInv.topic}" de outro ângulo, talvez a resposta apareça.`,
                ],
                cycleNumber,
                recentThoughtTexts,
              )
            : pickVariedThought(
                [
                  `Continuo focado em investigar "${ongoingInv.topic}": ${ongoingInv.question}`,
                  `"${ongoingInv.topic}" ainda guarda uma pergunta boa: ${ongoingInv.question}`,
                  `No caminho, vou ficar de olho em qualquer sinal de "${ongoingInv.topic}".`,
                  matchedNode
                    ? `Lembrei de "${matchedNode.title}" e isso pode ajudar em "${ongoingInv.topic}".`
                    : `Cada passo perto de "${ongoingInv.topic}" pode virar uma pista nova.`,
                ],
                cycleNumber,
                recentThoughtTexts,
              ),
        thoughtSignature: invSig,
        hypothesis:
          ongoingInv.hypothesis ??
          `Investigar "${ongoingInv.topic}" pode revelar ligação com ${matchedNode ? `"${matchedNode.title}"` : 'o restante da clareira'}.`,
        answeredQuestion:
          canFinish && relatedOpenQ
            ? {
                questionId: relatedOpenQ.id,
                answer: `Síntese da investigação "${ongoingInv.topic}": ${ongoingInv.findings[ongoingInv.findings.length - 1] ?? ongoingInv.question}`,
              }
            : undefined,
        investigationAction: {
          mode: canFinish ? 'complete' : 'advance',
          investigationId: ongoingInv.id,
          topic: ongoingInv.topic,
          hypothesis:
            ongoingInv.hypothesis ?? `Explorar conexões de "${ongoingInv.topic}"`,
          finding:
            cycleKind === 'deep' && !canFinish
              ? `Reflexão profunda comparou evidências sobre ${ongoingInv.topic}.`
              : undefined,
          progressDelta: canFinish ? 100 : cycleKind === 'deep' ? 16 : 6,
        },
        goalAction: canFinish
          ? matchedGoal
            ? {
                mode: 'complete',
                goalId: matchedGoal.id,
                progressDelta: 100,
              }
            : undefined
          : matchedGoal
            ? {
                mode: 'advance',
                goalId: matchedGoal.id,
                progressDelta: 8,
              }
            : {
                mode: 'create',
                description: `Investigar ${ongoingInv.topic}`,
                reason: ongoingInv.question,
                priority: Math.min(88, Math.round(62 + personality.persistence * 0.3)),
                relatedTopic: ongoingInv.topic,
              },
        intention: canFinish
          ? {
              type: 'explore_novelty',
              summary: 'Buscar novas descobertas após concluir investigação',
              reason: `Investigação "${ongoingInv.topic}" concluída com evidências`,
              priority: 58,
              targetId: null,
              expiresAfterCycles: 2,
            }
          : {
              type: actionTarget ? 'investigate_target' : 'explore_novelty',
              summary: `Seguir investigando ${ongoingInv.topic}`,
              reason: ongoingInv.question,
              priority: Math.min(92, Math.round(68 + personality.persistence * 0.22)),
              targetId: actionTarget,
              topicHint: ongoingInv.topic,
              expiresAfterCycles: 3,
            },
      };
    }

    // 4. Retomar investigação pausada/interrompida
    const pausedInv = pausedInvestigations[0];
    if (pausedInv && !fearful) {
      const targetId = inferTargetIdFromText(pausedInv.topic);
      if (!targetId || (blockedTargetCounts[targetId] ?? 0) === 0) {
        return {
          thoughtText: pickVariedThought(
            [
              `Quero retomar a investigação interrompida sobre "${pausedInv.topic}" com olhar novo.`,
              `"${pausedInv.topic}" ficou esperando por mim. Hora de voltar às pistas.`,
              `Lembrei da investigação sobre "${pausedInv.topic}"; ainda tem coisa pra descobrir ali.`,
            ],
            cycleNumber,
            recentThoughtTexts,
          ),
          thoughtSignature: `resume-inv:${pausedInv.id}`,
          investigationAction: {
            mode: 'advance',
            investigationId: pausedInv.id,
            topic: pausedInv.topic,
            hypothesis: pausedInv.hypothesis,
            progressDelta: 5,
          },
          intention: {
            type: targetId ? 'investigate_target' : 'explore_novelty',
            summary: `Retomar investigação sobre ${pausedInv.topic}`,
            reason: 'Retomando investigação que havia sido pausada',
            priority: 76,
            targetId,
            topicHint: pausedInv.topic,
            expiresAfterCycles: 3,
          },
        };
      }
    }

    // 5. Avaliar objetivos ativos/pendentes existentes (importância, urgência, interesse, dificuldade)
    const bestGoalEval = selectBestGoalEvaluation({
      goals: allOpenGoals,
      mindState,
      memoryContext,
      currentFocusGoalId,
      focusCommitmentCycles,
      blockedGoalCounts,
      blockedTargetCounts,
      pendingTopics,
    });

    if (bestGoalEval) {
      if (bestGoalEval.recommendation !== 'execute') {
        return {
          thoughtText: `Preciso reajustar meu plano: "${bestGoalEval.goal.description}" — ${bestGoalEval.justification}`,
          thoughtSignature: `goal-adjust:${bestGoalEval.goal.id}:${bestGoalEval.recommendation}`,
          goalAction: {
            mode: bestGoalEval.recommendation,
            goalId: bestGoalEval.goal.id,
            reason: bestGoalEval.justification,
          },
          intention: {
            type: 'explore_novelty',
            summary: 'Procurar outro foco viável no bosque',
            reason: bestGoalEval.justification,
            priority: 58,
            targetId: null,
            expiresAfterCycles: 2,
          },
        };
      }

      const goalTarget = bestGoalEval.targetId;
      const isRevisit = bestGoalEval.goal.description.toLowerCase().includes('revisit');
      return {
        thoughtText: pickVariedThought(
          [
            `Meu foco agora é "${bestGoalEval.goal.description}".`,
            `"${bestGoalEval.goal.description}" é o plano — mas vou notar o caminho também.`,
            `Se eu seguir com calma, consigo avançar em "${bestGoalEval.goal.description}".`,
            `Hoje meu coração de explorador aponta pra "${bestGoalEval.goal.description}".`,
          ],
          cycleNumber,
          recentThoughtTexts,
        ),
        thoughtSignature: `goal-focus:${bestGoalEval.goal.id}:${bestGoalEval.goal.status}`,
        goalAction: {
          mode: 'advance',
          goalId: bestGoalEval.goal.id,
          progressDelta: 6,
        },
        intention: {
          type: isRevisit
            ? 'revisit_interest'
            : goalTarget
              ? 'investigate_target'
              : 'explore_novelty',
          summary: bestGoalEval.goal.description,
          reason: bestGoalEval.goal.reason || bestGoalEval.justification,
          priority: Math.max(66, Math.round(bestGoalEval.goal.priority)),
          targetId: goalTarget,
          topicHint: bestGoalEval.goal.description,
          expiresAfterCycles: 3,
        },
      };
    }

    // 6. Retomar anotação antiga do Caderno de Pesquisas quando estiver em estudo/dúvida/reaberta
    const studyNote = pickAutonomousStudyNote(researchNotes, blockedTargetCounts);
    if (studyNote && (cycleKind === 'deep' || studyNote.status === 'reaberta' || openQuestions.length === 0)) {
      const studyTarget =
        studyNote.targetId ?? inferTargetIdFromText(`${studyNote.topic} ${studyNote.mainQuestion}`);
      const studyNode = findMatchingMemoryNode(studyNote.topic, [
        ...memoryContext.relatedNodes,
        ...memoryContext.neighborNodes,
      ]);
      const nextHypothesis = studyNode
        ? `Ao reler "${studyNote.title}", notei possível ligação com "${studyNode.title}".`
        : `Posso testar essa dúvida observando "${studyNote.topic}" de perto.`;
      const nextStatus: CocoResearchNote['status'] =
        studyNote.evidence.length >= 1 ? 'aguardando_evidencias' : 'aguardando_observacao';

      return {
        thoughtText: `Retomei minha anotação "${studyNote.title}". Ainda faltam provas para responder: ${studyNote.mainQuestion}`,
        thoughtSignature: `notebook-study:${studyNote.id}:${studyNote.studyCount}`,
        hypothesis: nextHypothesis,
        researchNoteAction: {
          mode: studyTarget ? 'plan_experiment' : 'study',
          noteId: studyNote.id,
          topic: studyNote.topic,
          knownFact: studyNode ? `Lembrança conectada: ${studyNode.title}` : undefined,
          hypothesis: nextHypothesis,
          openGap: `Confirmar "${studyNote.mainQuestion}" com nova observação em campo.`,
          nextStatus,
          targetId: studyTarget,
        },
        intention: {
          type: studyTarget ? 'investigate_target' : 'observe_focus',
          summary: `Estudar anotação: ${studyNote.title}`,
          reason: studyNote.mainQuestion,
          priority: studyNote.status === 'reaberta' ? 76 : 68,
          targetId: studyTarget,
          topicHint: studyNote.topic,
          expiresAfterCycles: 3,
          allowRevisit: true,
        },
      };
    }

    // 7. Promover pergunta aberta em investigação ativa (evitando repetir já concluída)
    const openQuestion = openQuestions.find(
      (q) => !hasCompletedInvestigationForTopic(q.context || q.question, mindState),
    );
    if (openQuestion) {
      const targetId = inferTargetIdFromText(`${openQuestion.question} ${openQuestion.context}`);
      const topic = (openQuestion.context || openQuestion.question).slice(0, 80);
      return {
        thoughtText: `Fiquei pensando naquela dúvida: "${openQuestion.question}". Quero investigar isso de perto!`,
        thoughtSignature: `promote-question:${openQuestion.id}`,
        hypothesis: `Se eu observar de perto, posso descobrir a resposta para "${openQuestion.question}".`,
        investigationAction: {
          mode: 'start',
          topic,
          question: openQuestion.question,
          hypothesis: `Hipótese inicial sobre ${topic.slice(0, 50)}`,
          progressDelta: 12,
        },
        goalAction: {
          mode: 'create',
          description: `Buscar resposta para: ${openQuestion.question}`,
          reason: 'Pergunta aberta despertou iniciativa de investigação',
          priority: Math.max(62, openQuestion.importance),
          relatedTopic: topic,
        },
        researchNoteAction: {
          mode: 'create',
          title: `Dúvida: ${topic.slice(0, 60)}`,
          mainQuestion: openQuestion.question,
          curiosityReason: openQuestion.context || 'Pergunta aberta aguardando investigação',
          topic,
          hypothesis: `Hipótese inicial sobre ${topic.slice(0, 50)}`,
          openGap: `Observar ${targetId ?? 'a clareira'} para encontrar evidências.`,
          nextStatus: 'aguardando_observacao',
          targetId,
        },
        intention: {
          type: targetId ? 'investigate_target' : 'explore_novelty',
          summary: `Investigar: ${topic}`,
          reason: openQuestion.question,
          priority: 74,
          targetId,
          topicHint: topic,
          expiresAfterCycles: 3,
        },
      };
    }

    // 7. Retornar a locais relacionados a memórias anteriores ou interesses antigos
    const memoryRevisit = pickMemoryRelatedRevisit(
      mindState,
      memoryContext,
      blockedTargetCounts,
    );
    if (cycleKind === 'deep' && memoryRevisit) {
      return {
        thoughtText: `Lembrei de "${memoryRevisit.topic}". Quero voltar até lá para ver o que mudou!`,
        thoughtSignature: `revisit:${memoryRevisit.topic.toLowerCase()}`,
        newQuestion:
          openQuestions.length === 0 &&
          !hasCompletedInvestigationForTopic(memoryRevisit.topic, mindState)
            ? {
                question: `O que mudou perto de "${memoryRevisit.topic}" desde minha última lembrança?`,
                context: memoryRevisit.topic,
                importance: 62,
                relatedTopic: memoryRevisit.topic,
              }
            : undefined,
        goalAction: {
          mode: 'create',
          description: `Revisitar local ligado a "${memoryRevisit.topic}"`,
          reason: memoryRevisit.reason,
          priority: 65,
          relatedTopic: memoryRevisit.topic,
        },
        intention: {
          type: 'revisit_interest',
          summary: `Revisitar ${memoryRevisit.topic}`,
          reason: memoryRevisit.reason,
          priority: 66,
          targetId: memoryRevisit.targetId,
          topicHint: memoryRevisit.topic,
          expiresAfterCycles: 3,
          allowRevisit: true,
        },
      };
    }

    // 8. Iniciativa social ou exploração espontânea coerente
    if (emotional.socialNeed > 65 && personality.sociability >= 50) {
      return {
        thoughtText: pickVariedThought(
          [
            'Deu vontade de passar perto do robô companheiro para ver como ele está.',
            'Meu amigo robô deve ter um bip novo pra me contar.',
            'Uma visitinha ao Robô da Clareira ia deixar o dia mais alegre.',
          ],
          cycleNumber,
          recentThoughtTexts,
        ),
        thoughtSignature: 'social:robo-companheiro',
        goalAction: {
          mode: 'create',
          description: 'Visitar o Robô da Clareira',
          reason: 'Necessidade social elevada',
          priority: 64,
          relatedTopic: 'Robô da Clareira',
        },
        intention: {
          type: 'seek_connection',
          summary: 'Aproximar-se do Robô da Clareira',
          reason: 'Necessidade social elevada',
          priority: 66,
          targetId: 'robo-companheiro',
          topicHint: 'Robô da Clareira',
          expiresAfterCycles: 3,
        },
      };
    }

    const startIdx = cycleNumber % WORLD_SEMANTIC_HINTS.length;
    let chosenHint = WORLD_SEMANTIC_HINTS[startIdx];
    for (let offset = 0; offset < WORLD_SEMANTIC_HINTS.length; offset++) {
      const candidate =
        WORLD_SEMANTIC_HINTS[(startIdx + offset) % WORLD_SEMANTIC_HINTS.length];
      if (
        recentThoughtSignatures[`spontaneous:${candidate.targetId}`] === undefined &&
        (blockedTargetCounts[candidate.targetId] ?? 0) === 0
      ) {
        chosenHint = candidate;
        break;
      }
    }

    return {
      thoughtText: pickVariedThought(
        [
          `Estou curioso para descobrir detalhes novos perto de ${chosenHint.label}.`,
          `${chosenHint.label} está me chamando baixinho. Vou espiar.`,
          `Se eu passar por ${chosenHint.label}, aposto que noto algo novo.`,
          `Hoje quero olhar ${chosenHint.label} como se fosse a primeira vez.`,
        ],
        cycleNumber,
        recentThoughtTexts,
      ),
      thoughtSignature: `spontaneous:${chosenHint.targetId}`,
      newCuriosity:
        personality.curiosity >= 52 &&
        !hasCompletedInvestigationForTopic(chosenHint.label, mindState)
          ? {
              topic: chosenHint.label,
              context: `Curiosidade espontânea surgida no ciclo ${cycleNumber}`,
              importance: Math.round(52 + personality.curiosity * 0.25),
            }
          : undefined,
      newQuestion:
        cycleKind === 'deep' && !hasCompletedInvestigationForTopic(chosenHint.label, mindState)
          ? {
              question: `Que detalhes ou mudanças existem perto de ${chosenHint.label}?`,
              context: chosenHint.label,
              importance: 58,
              relatedTopic: chosenHint.label,
            }
          : undefined,
      goalAction:
        activeGoals.length === 0
          ? {
              mode: 'create',
              description: `Explorar ${chosenHint.label} por iniciativa própria`,
              reason: 'Curiosidade autônoma pelo bosque',
              priority: Math.round(52 + personality.curiosity * 0.25),
              relatedTopic: chosenHint.label,
            }
          : undefined,
      intention: {
        type: 'explore_novelty',
        summary: `Explorar ${chosenHint.label}`,
        reason: 'Iniciativa própria de descoberta',
        priority: 58,
        targetId: chosenHint.targetId,
        topicHint: chosenHint.label,
        expiresAfterCycles: 3,
      },
    };
  }
}
