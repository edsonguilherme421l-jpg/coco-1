import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { KenneySprite } from './KenneySprite';
import {
  COCO_EVIDENCE_SOURCE_LABELS,
  COCO_HYPOTHESIS_ORIGIN_LABELS,
  COCO_HYPOTHESIS_STATUS_LABELS,
  COCO_RESEARCH_NOTE_STATUS_LABELS,
  type CocoBoardEvidence,
  type CocoBoardHypothesis,
  type CocoEvidenceSource,
  type CocoHypothesisOrigin,
  type CocoResearchNote,
} from '../../personagem/mind/types';

export type DiscoveryBoardTab =
  | 'in_progress'
  | 'hypotheses'
  | 'evidence'
  | 'discoveries'
  | 'ideas';

interface DiscoveryBoardModalProps {
  onInspectMemoryNode: (nodeId: string) => void;
}

const BOARD_TABS: readonly {
  id: DiscoveryBoardTab;
  label: string;
  icon: string;
  sprite: string;
}[] = [
  { id: 'in_progress', label: 'Pesquisas em andamento', icon: 'science', sprite: '/assets/kenney/icon-zoom.svg' },
  { id: 'hypotheses', label: 'Hipóteses', icon: 'psychology_alt', sprite: '/assets/kenney/icon-question.svg' },
  { id: 'evidence', label: 'Observações e evidências', icon: 'fact_check', sprite: '/assets/kenney/icon-checkmark.svg' },
  { id: 'discoveries', label: 'Descobertas', icon: 'workspace_premium', sprite: '/assets/kenney/icon-medal.svg' },
  { id: 'ideas', label: 'Novas ideias', icon: 'lightbulb', sprite: '/assets/kenney/icon-exclamation.svg' },
];

const HYPOTHESIS_ORIGINS: readonly CocoHypothesisOrigin[] = [
  'sugestao_jogador',
  'coco_observacao',
  'coco_reflexao',
  'conversa',
  'experimento',
  'memoria',
];

const EVIDENCE_SOURCES: readonly CocoEvidenceSource[] = [
  'observacao_direta',
  'experimento',
  'pesquisa_livro',
  'conversa',
  'memoria',
];

function formatShortDate(iso?: string): string {
  if (!iso) return 'agora';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} · ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

interface HypothesisDisplayItem {
  key: string;
  note: CocoResearchNote;
  structured: CocoBoardHypothesis | null;
  text: string;
  originLabel: string;
  statusLabel: string;
  statusTone: 'neutral' | 'supported' | 'weak' | 'contradicted';
}

interface EvidenceDisplayItem {
  key: string;
  note: CocoResearchNote;
  structured: CocoBoardEvidence | null;
  kindLabel: 'Observação' | 'Evidência';
  text: string;
  sourceLabel: string;
  contradicts: boolean;
  createdAt?: string;
}

export function DiscoveryBoardModal({ onInspectMemoryNode }: DiscoveryBoardModalProps) {
  const {
    state,
    closeDiscoveryBoard,
    studyResearchNoteInNotebook,
    recordBoardIdea,
    recordBoardHypothesis,
    recordBoardEvidence,
  } = useSimulation();

  const {
    explorer,
    cognitiveActivity,
    researchNotes,
    openQuestions,
    activeInvestigations,
    memoryGraph,
    notebookBusy,
    discoveryBoardSelectedNoteId,
  } = state;

  const [activeTab, setActiveTab] = useState<DiscoveryBoardTab>('in_progress');
  const [selectedNoteId, setSelectedNoteId] = useState<string>(
    discoveryBoardSelectedNoteId ?? researchNotes[0]?.id ?? '',
  );
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Formulário: Nova Ideia / Pergunta
  const [ideaQuestion, setIdeaQuestion] = useState('');
  const [ideaTopic, setIdeaTopic] = useState('');
  const [ideaContext, setIdeaContext] = useState('');

  // Formulário: Nova Hipótese
  const [hypNoteId, setHypNoteId] = useState<string>(
    discoveryBoardSelectedNoteId ?? researchNotes[0]?.id ?? '',
  );
  const [hypTopic, setHypTopic] = useState('');
  const [hypText, setHypText] = useState('');
  const [hypOrigin, setHypOrigin] = useState<CocoHypothesisOrigin>('sugestao_jogador');

  // Formulário: Nova Observação / Evidência
  const [evNoteId, setEvNoteId] = useState<string>(
    discoveryBoardSelectedNoteId ?? researchNotes[0]?.id ?? '',
  );
  const [evKind, setEvKind] = useState<'observation' | 'evidence'>('evidence');
  const [evSource, setEvSource] = useState<CocoEvidenceSource>('observacao_direta');
  const [evHypothesisId, setEvHypothesisId] = useState<string>('');
  const [evContradicts, setEvContradicts] = useState(false);
  const [evText, setEvText] = useState('');

  useEffect(() => {
    if (discoveryBoardSelectedNoteId) {
      setSelectedNoteId(discoveryBoardSelectedNoteId);
      setHypNoteId(discoveryBoardSelectedNoteId);
      setEvNoteId(discoveryBoardSelectedNoteId);
    } else if (!selectedNoteId && researchNotes[0]?.id) {
      setSelectedNoteId(researchNotes[0].id);
      setHypNoteId(researchNotes[0].id);
      setEvNoteId(researchNotes[0].id);
    }
  }, [discoveryBoardSelectedNoteId, researchNotes, selectedNoteId]);

  const inProgressNotes = useMemo(
    () => researchNotes.filter((n) => n.status !== 'concluida'),
    [researchNotes],
  );

  const concludedNotes = useMemo(
    () => researchNotes.filter((n) => n.status === 'concluida'),
    [researchNotes],
  );

  const confirmedMemoryDiscoveries = useMemo(
    () =>
      memoryGraph.nodes.filter(
        (node) => node.type === 'discovery' || node.type === 'knowledge',
      ),
    [memoryGraph.nodes],
  );

  const memoryNodeById = useMemo(
    () => new Map(memoryGraph.nodes.map((node) => [node.id, node])),
    [memoryGraph.nodes],
  );

  const hypothesisItems = useMemo<HypothesisDisplayItem[]>(() => {
    const items: HypothesisDisplayItem[] = [];
    for (const note of researchNotes) {
      const structured = note.hypothesisEntries ?? [];
      const seenTexts = new Set<string>();
      for (const h of structured) {
        seenTexts.add(h.text.trim().toLowerCase());
        const statusTone: HypothesisDisplayItem['statusTone'] =
          h.status === 'contradita'
            ? 'contradicted'
            : h.status === 'apoiada'
              ? 'supported'
              : h.status === 'enfraquecida'
                ? 'weak'
                : 'neutral';
        items.push({
          key: `${note.id}-${h.id}`,
          note,
          structured: h,
          text: h.text,
          originLabel: COCO_HYPOTHESIS_ORIGIN_LABELS[h.origin] ?? h.origin,
          statusLabel:
            h.status === 'em_analise'
              ? 'Ainda é hipótese · não confirmada'
              : h.status === 'apoiada'
                ? 'Apoiada por pistas · não confirmada'
                : h.status === 'enfraquecida'
                  ? 'Enfraquecida · não confirmada'
                  : COCO_HYPOTHESIS_STATUS_LABELS[h.status],
          statusTone,
        });
      }
      for (const legacyText of note.hypotheses) {
        if (seenTexts.has(legacyText.trim().toLowerCase())) continue;
        items.push({
          key: `${note.id}-legacy-hyp-${legacyText}`,
          note,
          structured: null,
          text: legacyText,
          originLabel: 'Registro anterior do caderno',
          statusLabel: 'Ainda é hipótese · não confirmada',
          statusTone: 'neutral',
        });
      }
    }
    return items;
  }, [researchNotes]);

  const evidenceItems = useMemo<EvidenceDisplayItem[]>(() => {
    const items: EvidenceDisplayItem[] = [];
    for (const note of researchNotes) {
      const structured = note.evidenceEntries ?? [];
      const seenTexts = new Set<string>();
      for (const entry of structured) {
        seenTexts.add(entry.text.trim().toLowerCase());
        items.push({
          key: `${note.id}-${entry.id}`,
          note,
          structured: entry,
          kindLabel: entry.kind === 'observation' ? 'Observação' : 'Evidência',
          text: entry.text,
          sourceLabel: COCO_EVIDENCE_SOURCE_LABELS[entry.source] ?? entry.source,
          contradicts: Boolean(entry.contradictsHypothesisId),
          createdAt: entry.createdAt,
        });
      }
      for (const legacyObs of note.observations) {
        if (seenTexts.has(legacyObs.trim().toLowerCase())) continue;
        seenTexts.add(legacyObs.trim().toLowerCase());
        items.push({
          key: `${note.id}-legacy-obs-${legacyObs}`,
          note,
          structured: null,
          kindLabel: 'Observação',
          text: legacyObs,
          sourceLabel: 'Registro anterior do caderno',
          contradicts: false,
        });
      }
      for (const legacyEv of note.evidence) {
        if (seenTexts.has(legacyEv.trim().toLowerCase())) continue;
        items.push({
          key: `${note.id}-legacy-ev-${legacyEv}`,
          note,
          structured: null,
          kindLabel: 'Evidência',
          text: legacyEv,
          sourceLabel: 'Registro anterior do caderno',
          contradicts: false,
        });
      }
    }
    return items;
  }, [researchNotes]);

  const playerAndOpenIdeas = useMemo(() => {
    const openQs = openQuestions.filter((q) => q.status === 'open');
    const draftNotes = researchNotes.filter(
      (n) => n.status === 'duvida_aberta' || n.suggestedBy === 'player',
    );
    return { openQs, draftNotes };
  }, [openQuestions, researchNotes]);

  const evTargetNote = useMemo(
    () => researchNotes.find((n) => n.id === evNoteId) ?? researchNotes[0] ?? null,
    [evNoteId, researchNotes],
  );

  const handleResumeStudyWithCoco = async (noteId: string) => {
    if (notebookBusy) return;
    setFeedbackMessage(null);
    const res = await studyResearchNoteInNotebook(noteId);
    if (res?.thought?.text) {
      setFeedbackMessage(`Coco revisou este estudo no quadro: “${res.thought.text}”`);
    } else {
      setFeedbackMessage('Estudo enviado para o ciclo cognitivo do Coco.');
    }
  };

  const handleSubmitIdea = async (e: FormEvent) => {
    e.preventDefault();
    const clean = ideaQuestion.trim();
    if (!clean) return;
    const res = await recordBoardIdea({
      question: clean,
      topic: ideaTopic.trim() || undefined,
      context: ideaContext.trim() || undefined,
      suggestedBy: 'player',
    });
    if (res) {
      setIdeaQuestion('');
      setIdeaTopic('');
      setIdeaContext('');
      setSelectedNoteId(res.note.id);
      setHypNoteId(res.note.id);
      setEvNoteId(res.note.id);
      setFeedbackMessage(
        `Ideia anotada como dúvida em aberto para Coco investigar: “${res.question.question}”`,
      );
    }
  };

  const handleSubmitHypothesis = async (e: FormEvent) => {
    e.preventDefault();
    const clean = hypText.trim();
    if (!clean) return;
    const res = await recordBoardHypothesis({
      noteId: hypNoteId || undefined,
      topic: hypNoteId ? undefined : hypTopic.trim() || undefined,
      text: clean,
      origin: hypOrigin,
    });
    if (res) {
      setHypText('');
      setHypTopic('');
      setHypNoteId(res.note.id);
      setEvNoteId(res.note.id);
      setFeedbackMessage(
        `Hipótese registrada como não confirmada (${COCO_HYPOTHESIS_ORIGIN_LABELS[hypOrigin]}).`,
      );
    }
  };

  const handleSubmitEvidence = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = evNoteId || researchNotes[0]?.id;
    const clean = evText.trim();
    if (!targetId || !clean) return;
    const res = await recordBoardEvidence({
      noteId: targetId,
      text: clean,
      source: evSource,
      kind: evKind,
      hypothesisId: evHypothesisId || undefined,
      contradicts: evContradicts,
    });
    if (res) {
      setEvText('');
      setEvContradicts(false);
      setEvHypothesisId('');
      setFeedbackMessage(
        res.reopened
          ? `Contradição registrada! O estudo "${res.note.title}" foi reaberto para nova verificação.`
          : `${evKind === 'observation' ? 'Observação' : 'Evidência'} (${COCO_EVIDENCE_SOURCE_LABELS[evSource]}) associada ao estudo "${res.note.title}".`,
      );
    }
  };

  const jumpToContradictHypothesis = (noteId: string, hypothesisId?: string) => {
    setEvNoteId(noteId);
    setEvKind('observation');
    setEvSource('observacao_direta');
    setEvContradicts(true);
    setEvHypothesisId(hypothesisId ?? '');
    setActiveTab('evidence');
    setFeedbackMessage(null);
  };

  const tabCounts: Record<DiscoveryBoardTab, number> = {
    in_progress: inProgressNotes.length,
    hypotheses: hypothesisItems.length,
    evidence: evidenceItems.length,
    discoveries: concludedNotes.length + confirmedMemoryDiscoveries.length,
    ideas: playerAndOpenIdeas.openQs.length,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quadro de Descobertas"
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-[#1d1b16]/55"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeDiscoveryBoard();
        }
      }}
    >
      {/* Superfície sólida de madeira/pergaminho sem backdrop-blur sobre WebGL */}
      <div className="w-full max-w-[1160px] h-[min(90dvh,780px)] rounded-2xl bg-[#fbf6ea] text-on-surface border-2 border-[#7b5735]/45 shadow-2xl flex flex-col overflow-hidden">
        {/* Cabeçalho do Quadro */}
        <header className="px-4 sm:px-6 py-3.5 bg-[#f2e8d4] border-b border-[#7b5735]/25 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <KenneySprite src="/assets/kenney/star-yellow.svg" fallbackIcon="science" className="w-5 h-5" />
              <h2 className="font-title-md text-[18px] sm:text-[20px] text-on-surface truncate">
                Quadro de Descobertas
              </h2>
            </div>
            <p className="font-body-sm text-[12px] text-on-surface-variant truncate">
              <span>Canto de Estudos da Clareira</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Coco: {explorer.behaviorLabel}</span>
              <span className="mx-1.5 hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">{cognitiveActivity.label}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={closeDiscoveryBoard}
            aria-label="Fechar Quadro de Descobertas"
            className="min-h-[40px] px-4 py-2 rounded-xl bg-surface-container-lowest hover:bg-[#e7deca] text-on-surface border border-[#7b5735]/30 font-label-md text-[13px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <KenneySprite src="/assets/kenney/icon-home.svg" fallbackIcon="close" className="w-[18px] h-[18px]" />
            <span>Voltar ao bosque</span>
          </button>
        </header>

        {/* Navegação entre as 5 áreas do Quadro */}
        <nav
          role="tablist"
          aria-label="Áreas do Quadro de Descobertas"
          className="px-4 sm:px-6 py-2 bg-[#f6efe0] border-b border-[#7b5735]/20 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
        >
          {BOARD_TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => {
                  setActiveTab(tab.id);
                  setFeedbackMessage(null);
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl font-label-md text-[12.5px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-lowest/80 text-on-surface-variant hover:bg-surface-container-lowest hover:text-on-surface border border-outline-variant/40'
                }`}
              >
                <KenneySprite
                  src={tab.sprite}
                  fallbackIcon={tab.icon}
                  className={`w-[17px] h-[17px] ${isSelected ? 'brightness-0 invert' : ''}`}
                />
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isSelected ? 'text-on-primary/90' : 'text-on-surface-variant'
                  }`}
                >
                  ({tabCounts[tab.id]})
                </span>
              </button>
            );
          })}
        </nav>

        {feedbackMessage && (
          <div className="px-4 sm:px-6 py-2 bg-[#eaf3e5] border-b border-primary/25 text-[12.5px] font-body-sm text-primary flex items-center justify-between gap-3 shrink-0">
            <span>{feedbackMessage}</span>
            <button
              type="button"
              onClick={() => setFeedbackMessage(null)}
              className="font-label-sm text-[11px] text-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dispensar
            </button>
          </div>
        )}

        {/* Conteúdo principal da área ativa */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {/* 1. PESQUISAS EM ANDAMENTO */}
          {activeTab === 'in_progress' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="font-title-sm text-[16px] text-on-surface">
                    Pesquisas em andamento
                  </h3>
                  <p className="font-body-sm text-[13px] text-on-surface-variant">
                    Estudos ativos, dúvidas reabertas e investigações em curso compartilhados entre o Caderno e o Quadro.
                  </p>
                </div>
                <span className="font-mono text-[12px] tabular-nums text-on-surface-variant">
                  {inProgressNotes.length} {inProgressNotes.length === 1 ? 'estudo aberto' : 'estudos abertos'} · {activeInvestigations.length} {activeInvestigations.length === 1 ? 'investigação ativa' : 'investigações ativas'}
                </span>
              </div>

              {activeInvestigations.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeInvestigations.map((inv) => (
                    <article
                      key={inv.id}
                      className="p-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11.5px] text-on-surface-variant font-label-sm tabular-nums">
                        <span className="text-tertiary font-semibold">
                          Investigação · {inv.status === 'paused' ? 'Pausada' : 'Em andamento'}
                        </span>
                        <span className="font-mono">{Math.round(inv.progress)}%</span>
                      </div>
                      <h4 className="font-title-sm text-[14px] text-on-surface">
                        {inv.topic}
                      </h4>
                      <p className="font-body-sm text-[12.5px] text-on-surface-variant">
                        {inv.question}
                      </p>
                      {inv.hypothesis && (
                        <p className="font-body-sm text-[12px] text-secondary">
                          Hipótese atual (não confirmada): {inv.hypothesis}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}

              {inProgressNotes.length === 0 ? (
                <div className="p-6 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-center flex flex-col items-center gap-2">
                  <p className="font-title-sm text-[15px] text-on-surface">
                    Nenhuma pesquisa aberta no momento
                  </p>
                  <p className="font-body-sm text-[13px] text-on-surface-variant max-w-md">
                    Você pode sugerir uma nova pergunta na aba “Novas ideias” ou aguardar Coco registrar a próxima curiosidade no bosque.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ideas')}
                    className="mt-1 min-h-[40px] px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-[12.5px] cursor-pointer"
                  >
                    Sugerir nova pergunta
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {inProgressNotes.map((note) => {
                    const lastProgress = note.history[0];
                    const isFocused = selectedNoteId === note.id;
                    return (
                      <article
                        key={note.id}
                        className={`p-4 rounded-xl bg-surface-container-lowest border flex flex-col gap-3 ${
                          isFocused
                            ? 'border-primary/70 shadow-sm'
                            : 'border-outline-variant/45'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 font-label-sm text-[11.5px] text-on-surface-variant tabular-nums">
                              <span
                                className={
                                  note.status === 'reaberta'
                                    ? 'text-error font-semibold'
                                    : 'text-tertiary font-semibold'
                                }
                              >
                                {COCO_RESEARCH_NOTE_STATUS_LABELS[note.status]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{note.topic}</span>
                              {note.suggestedBy === 'player' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-secondary">Sugerida pelo jogador</span>
                                </>
                              )}
                            </div>
                            <h4 className="font-title-sm text-[15px] text-on-surface mt-0.5">
                              {note.title}
                            </h4>
                          </div>

                          <span className="font-mono text-[11px] tabular-nums text-on-surface-variant shrink-0">
                            {formatShortDate(note.updatedAt)}
                          </span>
                        </div>

                        <p className="font-body-sm text-[13px] text-secondary">
                          Pergunta principal: {note.mainQuestion}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                          <div>
                            <h5 className="font-label-sm text-[11px] text-on-surface-variant mb-1">
                              Hipóteses em análise ({note.hypotheses.length})
                            </h5>
                            {note.hypotheses.length > 0 ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-on-surface">
                                {note.hypotheses.slice(0, 3).map((h) => (
                                  <li key={h}>{h}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-on-surface-variant">Nenhuma hipótese ainda.</p>
                            )}
                          </div>

                          <div>
                            <h5 className="font-label-sm text-[11px] text-on-surface-variant mb-1">
                              Evidências e lacunas
                            </h5>
                            <p className="text-on-surface tabular-nums">
                              {note.evidence.length} {note.evidence.length === 1 ? 'evidência' : 'evidências'} ·{' '}
                              {note.observations.length} {note.observations.length === 1 ? 'observação' : 'observações'}
                            </p>
                            {note.openGaps.length > 0 && (
                              <p className="text-tertiary mt-0.5 line-clamp-2">
                                Falta verificar: {note.openGaps[0]}
                              </p>
                            )}
                          </div>
                        </div>

                        {lastProgress && (
                          <p className="font-body-sm text-[11.5px] text-on-surface-variant border-t border-outline-variant/25 pt-2">
                            Último avanço: {lastProgress.summary}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleResumeStudyWithCoco(note.id)}
                            disabled={notebookBusy}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-primary text-on-primary font-label-md text-[12px] hover:opacity-95 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                          >
                            {notebookBusy ? 'Estudando...' : 'Retomar estudo com Coco'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHypNoteId(note.id);
                              setActiveTab('hypotheses');
                            }}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] whitespace-nowrap cursor-pointer"
                          >
                            Nova hipótese
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEvNoteId(note.id);
                              setEvContradicts(false);
                              setActiveTab('evidence');
                            }}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] whitespace-nowrap cursor-pointer"
                          >
                            Juntar evidência
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2. HIPÓTESES */}
          {activeTab === 'hypotheses' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div>
                  <h3 className="font-title-sm text-[16px] text-on-surface">
                    Hipóteses em avaliação
                  </h3>
                  <p className="font-body-sm text-[13px] text-on-surface-variant">
                    Toda hipótese aparece explicitamente como não confirmada até reunir provas consistentes — e pode ser contestada a qualquer momento.
                  </p>
                </div>

                {hypothesisItems.length === 0 ? (
                  <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 font-body-sm text-[13px] text-on-surface-variant">
                    Nenhuma hipótese registrada ainda. Use o formulário ao lado para propor uma explicação provisória.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {hypothesisItems.map((item) => {
                      const statusClass =
                        item.statusTone === 'contradicted'
                          ? 'text-error font-semibold'
                          : item.statusTone === 'supported'
                            ? 'text-primary font-semibold'
                            : item.statusTone === 'weak'
                              ? 'text-tertiary font-semibold'
                              : 'text-secondary font-semibold';
                      return (
                        <article
                          key={item.key}
                          className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-label-sm text-[11.5px] text-on-surface-variant tabular-nums">
                            <span className={statusClass}>{item.statusLabel}</span>
                            <span>
                              {item.originLabel} · {item.note.topic}
                            </span>
                          </div>
                          <p className="font-body-md text-[14px] text-on-surface">
                            {item.text}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-outline-variant/20 text-[12px]">
                            <span className="text-on-surface-variant tabular-nums">
                              Estudo: {item.note.title}
                              {item.structured && (
                                <>
                                  {' · '}Apoios: {item.structured.supportingEvidenceIds.length}
                                  {' · '}Contradições: {item.structured.contradictingEvidenceIds.length}
                                </>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                jumpToContradictHypothesis(item.note.id, item.structured?.id)
                              }
                              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#ffdad6]/55 hover:bg-[#ffdad6] text-error font-label-sm text-[11.5px] whitespace-nowrap cursor-pointer transition-colors"
                            >
                              Registrar observação que contradiz
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSubmitHypothesis}
                className="lg:col-span-5 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-3"
              >
                <h4 className="font-title-sm text-[15px] text-on-surface">
                  Propor nova hipótese
                </h4>
                <p className="font-body-sm text-[12px] text-on-surface-variant">
                  Ela será salva com sua origem explícita e marcada como não confirmada.
                </p>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-label-sm text-on-surface-variant">
                    Estudo vinculado
                  </span>
                  <select
                    value={hypNoteId}
                    onChange={(e) => setHypNoteId(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                  >
                    <option value="">Criar novo estudo a partir desta hipótese</option>
                    {researchNotes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title} ({COCO_RESEARCH_NOTE_STATUS_LABELS[n.status]})
                      </option>
                    ))}
                  </select>
                </label>

                {!hypNoteId && (
                  <label className="flex flex-col gap-1 text-[12px]">
                    <span className="font-label-sm text-on-surface-variant">
                      Tema do novo estudo
                    </span>
                    <input
                      type="text"
                      value={hypTopic}
                      onChange={(e) => setHypTopic(e.target.value)}
                      placeholder="Ex.: Musgo brilhante perto do riacho"
                      className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-label-sm text-on-surface-variant">
                    Origem da hipótese
                  </span>
                  <select
                    value={hypOrigin}
                    onChange={(e) => setHypOrigin(e.target.value as CocoHypothesisOrigin)}
                    className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                  >
                    {HYPOTHESIS_ORIGINS.map((orig) => (
                      <option key={orig} value={orig}>
                        {COCO_HYPOTHESIS_ORIGIN_LABELS[orig]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-label-sm text-on-surface-variant">
                    Texto da hipótese
                  </span>
                  <textarea
                    rows={3}
                    required
                    value={hypText}
                    onChange={(e) => setHypText(e.target.value)}
                    placeholder="Ex.: Talvez o brilho só apareça quando a umidade da pedra aumenta ao entardecer."
                    className="p-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface resize-y"
                  />
                </label>

                <button
                  type="submit"
                  disabled={!hypText.trim()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-[13px] hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  Fixar hipótese no Quadro
                </button>
              </form>
            </div>
          )}

          {/* 3. OBSERVAÇÕES E EVIDÊNCIAS */}
          {activeTab === 'evidence' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div>
                  <h3 className="font-title-sm text-[16px] text-on-surface">
                    Observações e evidências reunidas
                  </h3>
                  <p className="font-body-sm text-[13px] text-on-surface-variant">
                    Cada pista preserva sua origem real (observação direta, experimento, pesquisa/livro, conversa ou memória) e pode confirmar ou contradizer uma hipótese.
                  </p>
                </div>

                {evidenceItems.length === 0 ? (
                  <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 font-body-sm text-[13px] text-on-surface-variant">
                    Nenhuma observação ou evidência registrada nos estudos ainda.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {evidenceItems.map((item) => (
                      <article
                        key={item.key}
                        className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-label-sm text-[11.5px] tabular-nums">
                          <span
                            className={
                              item.contradicts
                                ? 'text-error font-semibold'
                                : 'text-primary font-semibold'
                            }
                          >
                            {item.contradicts
                              ? `${item.kindLabel} contraditória`
                              : item.kindLabel}
                            {' · '}
                            {item.sourceLabel}
                          </span>
                          <span className="text-on-surface-variant">
                            {item.note.topic}
                            {item.createdAt ? ` · ${formatShortDate(item.createdAt)}` : ''}
                          </span>
                        </div>
                        <p className="font-body-md text-[13.5px] text-on-surface">
                          {item.text}
                        </p>
                        <p className="font-body-sm text-[11.5px] text-on-surface-variant">
                          Estudo: {item.note.title}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSubmitEvidence}
                className="lg:col-span-5 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-3"
              >
                <h4 className="font-title-sm text-[15px] text-on-surface">
                  Associar observação ou evidência
                </h4>

                {researchNotes.length === 0 ? (
                  <div className="flex flex-col gap-2 text-[13px] text-on-surface-variant">
                    <p>
                      Crie primeiro uma pergunta ou ideia de estudo para associar observações e evidências a ela.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ideas')}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-[12.5px] cursor-pointer"
                    >
                      Ir para Novas ideias
                    </button>
                  </div>
                ) : (
                  <>
                    <label className="flex flex-col gap-1 text-[12px]">
                      <span className="font-label-sm text-on-surface-variant">
                        Estudo de destino
                      </span>
                      <select
                        value={evNoteId || researchNotes[0]?.id || ''}
                        onChange={(e) => {
                          setEvNoteId(e.target.value);
                          setEvHypothesisId('');
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                      >
                        {researchNotes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.title} ({COCO_RESEARCH_NOTE_STATUS_LABELS[n.status]})
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1 text-[12px]">
                        <span className="font-label-sm text-on-surface-variant">Tipo</span>
                        <select
                          value={evKind}
                          onChange={(e) =>
                            setEvKind(e.target.value as 'observation' | 'evidence')
                          }
                          className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                        >
                          <option value="observation">Observação</option>
                          <option value="evidence">Evidência</option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-[12px]">
                        <span className="font-label-sm text-on-surface-variant">Origem real</span>
                        <select
                          value={evSource}
                          onChange={(e) =>
                            setEvSource(e.target.value as CocoEvidenceSource)
                          }
                          className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                        >
                          {EVIDENCE_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {COCO_EVIDENCE_SOURCE_LABELS[src]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {evTargetNote && (evTargetNote.hypothesisEntries?.length ?? 0) > 0 && (
                      <label className="flex flex-col gap-1 text-[12px]">
                        <span className="font-label-sm text-on-surface-variant">
                          Vincular a hipótese (opcional)
                        </span>
                        <select
                          value={evHypothesisId}
                          onChange={(e) => setEvHypothesisId(e.target.value)}
                          className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                        >
                          <option value="">Sem vínculo específico</option>
                          {evTargetNote.hypothesisEntries?.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.text}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="flex items-center gap-2 text-[12.5px] text-on-surface cursor-pointer py-1">
                      <input
                        type="checkbox"
                        checked={evContradicts}
                        onChange={(e) => setEvContradicts(e.target.checked)}
                        className="w-4 h-4 accent-[#ba1a1a]"
                      />
                      <span>Contradiz uma hipótese existente (reabre estudo para revisão)</span>
                    </label>

                    <label className="flex flex-col gap-1 text-[12px]">
                      <span className="font-label-sm text-on-surface-variant">
                        Descrição da observação ou evidência
                      </span>
                      <textarea
                        rows={3}
                        required
                        value={evText}
                        onChange={(e) => setEvText(e.target.value)}
                        placeholder="Descreva o que foi observado, medido ou testado..."
                        className="p-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface resize-y"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={!evText.trim()}
                      className={`min-h-[42px] px-4 py-2 rounded-xl font-label-md text-[13px] hover:opacity-95 disabled:opacity-50 cursor-pointer ${
                        evContradicts
                          ? 'bg-error text-on-error'
                          : 'bg-primary text-on-primary'
                      }`}
                    >
                      {evContradicts
                        ? 'Registrar contradição e reabrir'
                        : 'Associar ao estudo'}
                    </button>
                  </>
                )}
              </form>
            </div>
          )}

          {/* 4. DESCOBERTAS */}
          {activeTab === 'discoveries' && (
            <div className="flex flex-col gap-5">
              <div>
                <h3 className="font-title-sm text-[16px] text-on-surface">
                  Descobertas e conhecimentos consolidados
                </h3>
                <p className="font-body-sm text-[13px] text-on-surface-variant">
                  Pesquisas concluídas com base real e nós de descoberta ou conhecimento conectados diretamente ao Grafo de Memória Vivo.
                </p>
              </div>

              {concludedNotes.length > 0 && (
                <div className="flex flex-col gap-3">
                  <h4 className="font-label-sm text-[12px] text-primary">
                    Pesquisas concluídas ({concludedNotes.length})
                  </h4>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {concludedNotes.map((note) => (
                      <article
                        key={note.id}
                        className="p-4 rounded-xl bg-surface-container-lowest border border-primary/35 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11.5px] font-label-sm text-on-surface-variant tabular-nums">
                          <span className="text-primary font-semibold">
                            Concluída · {note.topic}
                          </span>
                          <span>{formatShortDate(note.updatedAt)}</span>
                        </div>
                        <h5 className="font-title-sm text-[15px] text-on-surface">
                          {note.title}
                        </h5>
                        {note.conclusion && (
                          <p className="font-body-sm text-[13px] text-on-surface">
                            {note.conclusion}
                          </p>
                        )}
                        <p className="font-body-sm text-[12px] text-on-surface-variant tabular-nums">
                          Baseada em {note.evidence.length}{' '}
                          {note.evidence.length === 1 ? 'evidência' : 'evidências'} e{' '}
                          {note.knownFacts.length}{' '}
                          {note.knownFacts.length === 1 ? 'fato confirmado' : 'fatos confirmados'}.
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {note.linkedMemoryNodeIds.map((nodeId) => {
                            const node = memoryNodeById.get(nodeId);
                            if (!node) return null;
                            return (
                              <button
                                key={nodeId}
                                type="button"
                                onClick={() => {
                                  closeDiscoveryBoard();
                                  onInspectMemoryNode(node.id);
                                }}
                                className="min-h-[36px] px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-label-sm text-[11.5px] whitespace-nowrap cursor-pointer"
                              >
                                Ver no Grafo: {node.title}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setEvNoteId(note.id);
                              setEvContradicts(true);
                              setActiveTab('evidence');
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-[#ffdad6]/50 hover:bg-[#ffdad6] text-error font-label-sm text-[11.5px] whitespace-nowrap cursor-pointer"
                          >
                            Contestar com nova pista
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3">
                <h4 className="font-label-sm text-[12px] text-on-surface-variant">
                  Registros de descoberta e conhecimento no Grafo ({confirmedMemoryDiscoveries.length})
                </h4>
                {confirmedMemoryDiscoveries.length === 0 ? (
                  <p className="font-body-sm text-[13px] text-on-surface-variant p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40">
                    Nenhuma descoberta consolidada no grafo ainda; conforme estudos reúnem provas reais, aparecem aqui.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {confirmedMemoryDiscoveries.map((node) => (
                      <article
                        key={node.id}
                        className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11.5px] font-label-sm text-on-surface-variant tabular-nums">
                            <span className="text-primary font-semibold">
                              {node.type === 'knowledge' ? 'Conhecimento' : 'Descoberta'}
                            </span>
                            <span>
                              Importância {Math.round(node.importance * 100)}% · {node.timestampLabel}
                            </span>
                          </div>
                          <h5 className="font-title-sm text-[14.5px] text-on-surface mt-0.5">
                            {node.title}
                          </h5>
                          <p className="font-body-sm text-[12.5px] text-on-surface-variant mt-1">
                            {node.summary}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-variant/20">
                          <span className="font-body-sm text-[11px] text-on-surface-variant truncate">
                            {node.tags.slice(0, 3).join(' · ') || 'Memória conectada'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              closeDiscoveryBoard();
                              onInspectMemoryNode(node.id);
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-primary/10 hover:bg-primary/18 text-primary font-label-sm text-[11.5px] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Ver no Grafo de Memória
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. NOVAS IDEIAS */}
          {activeTab === 'ideas' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div>
                  <h3 className="font-title-sm text-[16px] text-on-surface">
                    Perguntas em aberto e novas ideias
                  </h3>
                  <p className="font-body-sm text-[13px] text-on-surface-variant">
                    Sugestões do jogador entram sempre como dúvida em aberto para Coco investigar — nunca como descoberta comprovada.
                  </p>
                </div>

                {playerAndOpenIdeas.openQs.length === 0 &&
                playerAndOpenIdeas.draftNotes.length === 0 ? (
                  <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 font-body-sm text-[13px] text-on-surface-variant">
                    Nenhuma pergunta pendente no momento. Sugira uma questão ao lado para despertar a curiosidade do Coco.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {playerAndOpenIdeas.openQs.map((q) => (
                      <article
                        key={q.id}
                        className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-label-sm tabular-nums text-on-surface-variant">
                          <span className="text-secondary font-semibold">
                            {q.suggestedBy === 'player'
                              ? 'Sugestão do jogador · Dúvida em aberto (não confirmada)'
                              : 'Dúvida do Coco · Em aberto'}
                          </span>
                          <span>{formatShortDate(q.askedAt)}</span>
                        </div>
                        <h4 className="font-title-sm text-[14.5px] text-on-surface">
                          {q.question}
                        </h4>
                        <p className="font-body-sm text-[12.5px] text-on-surface-variant">
                          {q.context}
                        </p>
                      </article>
                    ))}

                    {playerAndOpenIdeas.draftNotes.map((note) => (
                      <article
                        key={`idea-note-${note.id}`}
                        className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11.5px] font-label-sm text-on-surface-variant tabular-nums">
                          <span className="text-tertiary font-semibold">
                            {note.suggestedBy === 'player'
                              ? 'Rascunho sugerido pelo jogador'
                              : 'Estudo em rascunho'}{' '}
                            · {COCO_RESEARCH_NOTE_STATUS_LABELS[note.status]}
                          </span>
                          <span>{note.topic}</span>
                        </div>
                        <p className="font-body-md text-[13.5px] text-on-surface">
                          {note.mainQuestion}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleResumeStudyWithCoco(note.id)}
                            disabled={notebookBusy}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-primary text-on-primary font-label-sm text-[12px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            {notebookBusy ? 'Estudando...' : 'Investigar com Coco'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHypNoteId(note.id);
                              setActiveTab('hypotheses');
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-sm text-[12px] whitespace-nowrap cursor-pointer"
                          >
                            Adicionar hipótese
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSubmitIdea}
                className="lg:col-span-5 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/45 flex flex-col gap-3"
              >
                <h4 className="font-title-sm text-[15px] text-on-surface">
                  Sugerir nova pergunta ou ideia para o Coco investigar
                </h4>
                <p className="font-body-sm text-[12px] text-on-surface-variant">
                  Coco registrará sua sugestão como dúvida em aberto no Caderno e no Quadro para observar pistas no bosque antes de concluir qualquer coisa.
                </p>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-label-sm text-on-surface-variant">
                    Pergunta ou curiosidade
                  </span>
                  <textarea
                    rows={3}
                    required
                    value={ideaQuestion}
                    onChange={(e) => setIdeaQuestion(e.target.value)}
                    placeholder="Ex.: Por que os vaga-lumes se concentram perto do riacho quando anoitece?"
                    className="p-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface resize-y"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-label-sm text-on-surface-variant">
                    Tema curto (opcional)
                  </span>
                  <input
                    type="text"
                    value={ideaTopic}
                    onChange={(e) => setIdeaTopic(e.target.value)}
                    placeholder="Ex.: Vaga-lumes no riacho"
                    className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-label-sm text-on-surface-variant">
                    Contexto ou pista inicial (opcional)
                  </span>
                  <input
                    type="text"
                    value={ideaContext}
                    onChange={(e) => setIdeaContext(e.target.value)}
                    placeholder="Ex.: Notei mais pontos luminosos perto da água fria."
                    className="min-h-[40px] px-3 rounded-xl bg-surface-container border border-outline-variant/50 text-on-surface"
                  />
                </label>

                <button
                  type="submit"
                  disabled={!ideaQuestion.trim()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-[13px] hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  Anotar dúvida no Quadro
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
