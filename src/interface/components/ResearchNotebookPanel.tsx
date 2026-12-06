import { useMemo, useState } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import {
  COCO_RESEARCH_NOTE_STATUS_LABELS,
  type CocoResearchNote,
  type CocoResearchNoteStatus,
} from '../../personagem/mind/types';

export type NotebookFilter = 'todas' | 'duvidas' | 'em_estudo' | 'concluidas';

interface ResearchNotebookPanelProps {
  compact?: boolean;
  selectedNoteId?: string | null;
  onSelectNoteId?: (noteId: string | null) => void;
  onInspectMemoryNode?: (nodeId: string) => void;
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return 'agora';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} · ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function getStatusAccentClass(status: CocoResearchNoteStatus): string {
  switch (status) {
    case 'concluida':
      return 'text-primary';
    case 'reaberta':
      return 'text-error';
    case 'em_estudo':
    case 'aguardando_evidencias':
      return 'text-tertiary';
    case 'aguardando_observacao':
    case 'duvida_aberta':
    default:
      return 'text-secondary';
  }
}

function matchesFilter(note: CocoResearchNote, filter: NotebookFilter): boolean {
  if (filter === 'todas') return true;
  if (filter === 'duvidas') {
    return (
      note.status === 'duvida_aberta' ||
      note.status === 'aguardando_observacao' ||
      note.status === 'reaberta'
    );
  }
  if (filter === 'em_estudo') {
    return note.status === 'em_estudo' || note.status === 'aguardando_evidencias';
  }
  return note.status === 'concluida';
}

export function ResearchNotebookPanel({
  compact = false,
  selectedNoteId: controlledSelectedNoteId,
  onSelectNoteId,
  onInspectMemoryNode,
}: ResearchNotebookPanelProps) {
  const {
    state,
    askCocoInNotebook,
    studyResearchNoteInNotebook,
  } = useSimulation();
  const { researchNotes, memoryGraph, thought, notebookBusy } = state;

  const [filter, setFilter] = useState<NotebookFilter>('todas');
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const selectedNoteId =
    controlledSelectedNoteId !== undefined ? controlledSelectedNoteId : internalSelectedId;
  const setSelectedNoteId = onSelectNoteId ?? setInternalSelectedId;

  const counts = useMemo(() => {
    let duvidas = 0;
    let emEstudo = 0;
    let concluidas = 0;
    for (const n of researchNotes) {
      if (n.status === 'concluida') concluidas += 1;
      else if (n.status === 'em_estudo' || n.status === 'aguardando_evidencias') emEstudo += 1;
      else duvidas += 1;
    }
    return {
      todas: researchNotes.length,
      duvidas,
      emEstudo,
      concluidas,
    };
  }, [researchNotes]);

  const filteredNotes = useMemo(
    () => researchNotes.filter((n) => matchesFilter(n, filter)),
    [researchNotes, filter],
  );

  const activeNote = useMemo(() => {
    if (filteredNotes.length === 0) return null;
    if (selectedNoteId) {
      const found = filteredNotes.find((n) => n.id === selectedNoteId);
      if (found) return found;
    }
    return filteredNotes[0] ?? null;
  }, [filteredNotes, selectedNoteId]);

  const memoryNodeById = useMemo(
    () => new Map(memoryGraph.nodes.map((node) => [node.id, node])),
    [memoryGraph.nodes],
  );

  const handleRequestStudy = async (noteId: string) => {
    if (notebookBusy) return;
    await studyResearchNoteInNotebook(noteId);
  };

  const handleSeedReflectionPrompt = async () => {
    if (notebookBusy) return;
    const topicHint = thought.quote;
    const result = await askCocoInNotebook({
      message: `Coco, anote no seu caderno o que você está investigando agora sobre: "${topicHint}"`,
    });
    const createdId =
      result?.createdResearchNoteIds?.[0] ?? result?.updatedResearchNoteIds?.[0];
    if (createdId) {
      setSelectedNoteId(createdId);
    }
  };

  return (
    <section
      aria-label="Caderno Autônomo de Pesquisas de Coco"
      className={`flex flex-col gap-3 ${compact ? 'h-full min-h-0' : ''}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-outline-variant/30 pb-2.5">
        <div className="font-body-sm text-[12px] text-on-surface-variant tabular-nums">
          <span>{counts.todas} {counts.todas === 1 ? 'anotação' : 'anotações'}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{counts.duvidas + counts.emEstudo} em aberto</span>
        </div>

        <div
          role="tablist"
          aria-label="Filtrar anotações de pesquisa"
          className="flex flex-wrap items-center gap-1 bg-surface-container p-1 rounded-xl"
        >
          {(
            [
              ['todas', `Todas (${counts.todas})`],
              ['duvidas', `Dúvidas (${counts.duvidas})`],
              ['em_estudo', `Em estudo (${counts.emEstudo})`],
              ['concluidas', `Concluídas (${counts.concluidas})`],
            ] as const
          ).map(([key, label]) => {
            const selected = filter === key;
            return (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setFilter(key)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg font-label-sm text-[11px] tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-surface-container-lowest text-primary font-semibold shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {researchNotes.length === 0 ? (
        <div className="py-8 px-4 text-center flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-[34px] text-tertiary">
            edit_note
          </span>
          <div className="max-w-md flex flex-col gap-1">
            <p className="font-title-sm text-title-sm text-on-surface">
              Nenhuma anotação no caderno ainda
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Conforme Coco explora o bosque, encontra novidades ou conversa com você,
              ele registra dúvidas, hipóteses e evidências aqui sem inventar respostas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedReflectionPrompt}
            disabled={notebookBusy}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-label-md hover:opacity-95 disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]">
              auto_stories
            </span>
            <span>
              {notebookBusy
                ? 'Registrando...'
                : 'Pedir para Coco anotar dúvida atual'}
            </span>
          </button>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 lg:grid-cols-12 gap-3 items-start ${
            compact ? 'flex-1 min-h-0' : ''
          }`}
        >
          {/* Índice de anotações */}
          <div
            className={`lg:col-span-5 flex flex-col divide-y divide-outline-variant/25 bg-surface-container rounded-xl overflow-y-auto ${
              compact ? 'max-h-[210px] lg:max-h-full lg:h-full' : 'max-h-[540px]'
            }`}
          >
            {filteredNotes.length === 0 ? (
              <div className="p-4 font-body-sm text-body-sm text-on-surface-variant">
                Nenhuma anotação nesta categoria no momento.
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = activeNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => setSelectedNoteId(note.id)}
                    className={`w-full min-h-[44px] text-left p-3 transition-colors flex flex-col gap-1 cursor-pointer ${
                      isSelected
                        ? 'bg-surface-container-lowest'
                        : 'hover:bg-surface-container-high/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-label-sm text-[11px] tabular-nums">
                      <span className={`font-semibold ${getStatusAccentClass(note.status)}`}>
                        {COCO_RESEARCH_NOTE_STATUS_LABELS[note.status]} · {note.evidence.length}{' '}
                        {note.evidence.length === 1 ? 'evidência' : 'evidências'}
                      </span>
                      <span className="text-on-surface-variant">
                        {formatShortDateTime(note.updatedAt)}
                      </span>
                    </div>
                    <p className="font-title-sm text-[14px] text-on-surface">
                      {note.title}
                    </p>
                    <p className="font-body-sm text-[12px] text-on-surface-variant line-clamp-2">
                      {note.mainQuestion}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          {/* Página aberta da anotação selecionada */}
          <div
            className={`lg:col-span-7 bg-surface-container-lowest rounded-xl p-4 flex flex-col gap-3 border border-outline-variant/30 overflow-y-auto ${
              compact ? 'lg:max-h-full lg:h-full' : ''
            }`}
          >
            {activeNote ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 border-b border-outline-variant/30 pb-3">
                  <div className="flex flex-col gap-1">
                    <div className="font-label-sm text-[11px] tabular-nums flex flex-wrap items-center gap-1.5 text-on-surface-variant">
                      <span className={`font-semibold ${getStatusAccentClass(activeNote.status)}`}>
                        {COCO_RESEARCH_NOTE_STATUS_LABELS[activeNote.status]}
                      </span>
                      <span>·</span>
                      <span>Estudada {activeNote.studyCount}x</span>
                      <span>·</span>
                      <span>Criada {formatShortDateTime(activeNote.createdAt)}</span>
                    </div>
                    <h3 className="font-title-md text-[17px] text-on-surface">
                      {activeNote.title}
                    </h3>
                    <p className="font-title-sm text-[13px] text-secondary">
                      Pergunta principal: {activeNote.mainQuestion}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRequestStudy(activeNote.id)}
                    disabled={notebookBusy}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-primary/12 text-primary font-label-md text-[12px] hover:bg-primary/20 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      biotech
                    </span>
                    <span>
                      {notebookBusy ? 'Estudando...' : 'Estudar agora'}
                    </span>
                  </button>
                </div>

                <div>
                  <h4 className="font-label-sm text-[11px] text-on-surface-variant mb-0.5">
                    Motivo da curiosidade
                  </h4>
                  <p className="font-body-sm text-[13px] text-on-surface">
                    {activeNote.curiosityReason}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <h4 className="font-label-sm text-[11px] text-primary">
                      O que já sabe
                    </h4>
                    {activeNote.knownFacts.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 font-body-sm text-[12px] text-on-surface">
                        {activeNote.knownFacts.map((fact) => (
                          <li key={fact}>{fact}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-body-sm text-[12px] text-on-surface-variant">
                        Nenhum fato confirmado registrado ainda.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <h4 className="font-label-sm text-[11px] text-tertiary">
                      O que ainda precisa descobrir
                    </h4>
                    {activeNote.openGaps.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 font-body-sm text-[12px] text-on-surface">
                        {activeNote.openGaps.map((gap) => (
                          <li key={gap}>{gap}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-body-sm text-[12px] text-on-surface-variant">
                        Sem lacunas pendentes no momento.
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-outline-variant/25">
                  <div className="flex flex-col gap-1">
                    <h4 className="font-label-sm text-[11px] text-on-surface-variant">
                      Hipóteses
                    </h4>
                    {activeNote.hypotheses.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 font-body-sm text-[12px] text-on-surface">
                        {activeNote.hypotheses.map((hyp) => (
                          <li key={hyp}>{hyp}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-body-sm text-[12px] text-on-surface-variant">
                        Ainda formulando hipóteses iniciais.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <h4 className="font-label-sm text-[11px] text-on-surface-variant">
                      Observações em campo
                    </h4>
                    {activeNote.observations.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 font-body-sm text-[12px] text-on-surface">
                        {activeNote.observations.map((obs) => (
                          <li key={obs}>{obs}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-body-sm text-[12px] text-on-surface-variant">
                        Aguardando observação direta no mundo 3D.
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-outline-variant/25 flex flex-col gap-1">
                  <h4 className="font-label-sm text-[11px] text-on-surface-variant">
                    Evidências reunidas ({activeNote.evidence.length})
                  </h4>
                  {activeNote.evidence.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1 font-body-sm text-[12px] text-on-surface">
                      {activeNote.evidence.map((ev) => (
                        <li key={ev}>{ev}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="font-body-sm text-[12px] text-on-surface-variant">
                      Nenhuma evidência confirmada ainda; Coco evita concluir sem provas.
                    </p>
                  )}
                  {activeNote.status !== 'concluida' && activeNote.evidence.length < 2 && (
                    <p className="font-label-sm text-[11px] text-tertiary mt-0.5">
                      Evidências insuficientes para conclusão definitiva (mínimo 2 provas independentes).
                    </p>
                  )}
                </div>

                {activeNote.conclusion && (
                  <div className="pt-2 border-t border-outline-variant/25">
                    <h4 className="font-label-sm text-[11px] text-primary mb-0.5">
                      Conclusão registrada
                    </h4>
                    <p className="font-body-sm text-[13px] text-on-surface">
                      {activeNote.conclusion}
                    </p>
                  </div>
                )}

                <div className="pt-2 border-t border-outline-variant/25 flex flex-col gap-1.5">
                  <h4 className="font-label-sm text-[11px] text-on-surface-variant">
                    Conexões na Memória e Exploração
                  </h4>
                  <div className="font-body-sm text-[12px] text-on-surface-variant flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
                    <span>Investigações: {activeNote.linkedInvestigationIds.length}</span>
                    <span>·</span>
                    <span>Objetivos: {activeNote.linkedGoalIds.length}</span>
                    <span>·</span>
                    <span>Diário: {activeNote.linkedDiaryEntryIds.length}</span>
                  </div>
                  {activeNote.linkedMemoryNodeIds.length > 0 ? (
                    <ul className="space-y-1 font-body-sm text-[12px] text-on-surface">
                      {activeNote.linkedMemoryNodeIds.map((nodeId) => {
                        const node = memoryNodeById.get(nodeId);
                        return (
                          <li key={nodeId} className="flex items-center justify-between gap-2">
                            <span className="flex items-baseline gap-1.5 min-w-0">
                              <span className="material-symbols-outlined text-[14px] text-secondary shrink-0">
                                hub
                              </span>
                              <span className="truncate">
                                {node ? `${node.title} (${node.type})` : `Nó de memória ${nodeId}`}
                              </span>
                            </span>
                            {onInspectMemoryNode && node && (
                              <button
                                type="button"
                                onClick={() => onInspectMemoryNode(node.id)}
                                className="font-label-sm text-[11px] text-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Ver no grafo
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="font-body-sm text-[12px] text-on-surface-variant">
                      Nenhum nó de memória vinculado diretamente ainda.
                    </p>
                  )}
                </div>

                {activeNote.history.length > 0 && (
                  <div className="pt-2 border-t border-outline-variant/25 flex flex-col gap-1.5">
                    <h4 className="font-label-sm text-[11px] text-on-surface-variant">
                      Histórico de revisões
                    </h4>
                    <ul className="space-y-1">
                      {activeNote.history.slice(0, 6).map((entry, idx) => (
                        <li
                          key={`${entry.at}-${idx}`}
                          className="font-body-sm text-[12px] text-on-surface-variant flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1"
                        >
                          <span className="text-on-surface">{entry.summary}</span>
                          <span className="font-label-sm text-[11px] tabular-nums shrink-0">
                            {COCO_RESEARCH_NOTE_STATUS_LABELS[entry.status]} ·{' '}
                            {formatShortDateTime(entry.at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div className="py-6 text-center font-body-sm text-body-sm text-on-surface-variant">
                Selecione uma anotação para ler seus detalhes.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
