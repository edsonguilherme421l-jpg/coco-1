import { useState } from 'react';
import { useSimulation } from '../../../simulacao/SimulationContext';

interface MentePanelProps {
  onOpenPanel?: (panel: 'caderno' | 'memoria') => void;
  onInspectMemoryNode?: (nodeId: string) => void;
}

export function MentePanel({ onOpenPanel, onInspectMemoryNode }: MentePanelProps) {
  const { state, encourageThought, openDiscoveryBoard } = useSimulation();
  const {
    explorer,
    thought,
    thoughtEncouraged,
    cognitiveActivity,
    recentThoughts,
    activeGoals,
    activeInvestigations,
    memoryGraph,
    operationalHistory,
    world,
  } = state;

  const [tab, setTab] = useState<'atividade' | 'diario'>('atividade');

  return (
    <div className="flex flex-col gap-3">
      {/* Sub-navegação leve Atividade / Diário de Bordo */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-container">
          <button
            type="button"
            onClick={() => setTab('atividade')}
            className={`px-3 py-1 rounded-md font-label-sm text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'atividade'
                ? 'bg-surface-container-lowest text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Atividade &amp; Pensamentos
          </button>
          <button
            type="button"
            onClick={() => setTab('diario')}
            className={`px-3 py-1 rounded-md font-label-sm text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'diario'
                ? 'bg-surface-container-lowest text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Diário ({memoryGraph.diaryEntries.length})
          </button>
        </div>

        <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
          Nv. {explorer.level} · {world.zoneLabel}
        </span>
      </div>

      {tab === 'diario' ? (
        <div className="flex flex-col gap-2 max-h-[360px] overflow-y-auto pr-0.5">
          {memoryGraph.diaryEntries.map((entry) => {
            const linkedNode = memoryGraph.nodes.find((n) => n.id === entry.linkedNodeId);
            return (
              <article
                key={entry.id}
                className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex items-start gap-2.5"
              >
                <span className="material-symbols-outlined text-[18px] text-secondary shrink-0 mt-0.5">
                  {entry.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-label-md text-on-surface">
                      {entry.category} · {entry.badgeLabel}
                    </span>
                    <span className="font-mono tabular-nums text-secondary">
                      {entry.timeLabel}
                    </span>
                  </div>
                  <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                    {entry.description}
                  </p>
                  {linkedNode && (
                    <button
                      type="button"
                      onClick={() => onInspectMemoryNode?.(linkedNode.id)}
                      className="mt-1 font-label-sm text-[11px] text-primary hover:underline cursor-pointer"
                    >
                      Ver nó no grafo: {linkedNode.title}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Atividade cognitiva em tempo real */}
          <div className="p-3 rounded-xl bg-surface-container border border-outline-variant/40 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label-sm text-[11px] text-primary font-semibold">
                Estado cognitivo: {cognitiveActivity.label}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                Ciclo {cognitiveActivity.cycleNumber}
              </span>
            </div>
            <p className="font-body-sm text-[13px] text-on-surface">
              {cognitiveActivity.summary}
            </p>
            {cognitiveActivity.recalledNodeTitles.length > 0 && (
              <p className="font-body-sm text-[11px] text-tertiary">
                Memórias consultadas: {cognitiveActivity.recalledNodeTitles.join(', ')}
              </p>
            )}
            {cognitiveActivity.associatedPairs.length > 0 && (
              <p className="font-body-sm text-[11px] text-secondary">
                Associação: {cognitiveActivity.associatedPairs[0].sourceTitle} →{' '}
                {cognitiveActivity.associatedPairs[0].targetTitle}
              </p>
            )}
          </div>

          {/* Pensamento ativo + Incentivo */}
          <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant">
              <span className="font-label-sm text-secondary">
                Pensamento ativo · {thought.updatedAgoLabel}
              </span>
              <span>{explorer.behaviorLabel}</span>
            </div>
            <p className="font-body-sm text-[13px] text-on-surface italic">
              “{thought.quote}”
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[11px] tabular-nums text-on-surface-variant flex items-center gap-2.5">
                <span className="text-tertiary">Curiosidade {explorer.vitals.curiosityPercent}%</span>
                <span className="text-primary">Atenção {explorer.vitals.attentionPercent}%</span>
              </div>
              <button
                type="button"
                onClick={encourageThought}
                disabled={thoughtEncouraged}
                className={`min-h-[36px] px-3 py-1 rounded-lg font-label-sm text-[11px] flex items-center gap-1 cursor-pointer transition-colors ${
                  thoughtEncouraged
                    ? 'bg-primary-container text-on-primary-container'
                    : 'bg-primary text-on-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {thoughtEncouraged ? 'done' : 'lightbulb'}
                </span>
                <span>{thoughtEncouraged ? 'Incentivado' : 'Incentivar (+5)'}</span>
              </button>
            </div>
          </div>

          {/* Investigações & Objetivos em curso */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-label-sm text-[11px] text-on-surface-variant">
                  Investigações ativas ({activeInvestigations.length})
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openDiscoveryBoard(null)}
                    className="font-label-sm text-[11px] text-secondary hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Abrir Quadro
                  </button>
                  {onOpenPanel && (
                    <button
                      type="button"
                      onClick={() => onOpenPanel('caderno')}
                      className="font-label-sm text-[11px] text-primary hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Abrir Caderno
                    </button>
                  )}
                </div>
              </div>
              {activeInvestigations.length === 0 ? (
                <p className="font-body-sm text-[12px] text-on-surface-variant">
                  Nenhuma investigação em curso no momento.
                </p>
              ) : (
                activeInvestigations.slice(0, 3).map((inv) => (
                  <div key={inv.id} className="text-[12px]">
                    <p className="font-label-md text-on-surface truncate">
                      {inv.topic} ({Math.round(inv.progress)}%)
                    </p>
                    <p className="font-body-sm text-on-surface-variant line-clamp-1">
                      {inv.question}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-label-sm text-[11px] text-on-surface-variant">
                  Objetivos ({activeGoals.length})
                </span>
                {onOpenPanel && (
                  <button
                    type="button"
                    onClick={() => onOpenPanel('memoria')}
                    className="font-label-sm text-[11px] text-primary hover:underline cursor-pointer"
                  >
                    Abrir Grafo
                  </button>
                )}
              </div>
              {activeGoals.length === 0 ? (
                <p className="font-body-sm text-[12px] text-on-surface-variant">
                  Coco está explorando livremente pelo bosque.
                </p>
              ) : (
                activeGoals.slice(0, 3).map((goal) => (
                  <div key={goal.id} className="text-[12px]">
                    <p className="font-label-md text-on-surface truncate">
                      {goal.description}
                    </p>
                    <p className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                      Progresso {Math.round(goal.progress)}% · {goal.status}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Pensamentos recentes */}
          {recentThoughts.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="font-label-sm text-[11px] text-on-surface-variant">
                Fluxo de pensamentos recentes
              </span>
              <div className="flex flex-col gap-1.5 max-h-[140px] overflow-y-auto">
                {recentThoughts.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="px-2.5 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant/25 text-[12px]"
                  >
                    <p className="font-body-sm text-on-surface">{item.text}</p>
                    {item.hypothesis && (
                      <p className="font-body-sm text-[11px] text-tertiary mt-0.5">
                        Hipótese: {item.hypothesis}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Histórico operacional separado da constelação de memórias */}
          {operationalHistory.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label-sm text-[11px] text-on-surface-variant">
                  Histórico operacional recente ({operationalHistory.length})
                </span>
                <span className="font-mono text-[10px] text-outline">
                  Fora do grafo
                </span>
              </div>
              <div className="flex flex-col gap-1 max-h-[120px] overflow-y-auto">
                {operationalHistory.slice(0, 5).map((op) => (
                  <div
                    key={op.id}
                    className="px-2.5 py-1.5 rounded-lg bg-surface-container-low/70 border border-outline-variant/20 text-[11.5px] flex items-center justify-between gap-2"
                  >
                    <span className="text-on-surface truncate">{op.title}</span>
                    {op.zoneLabel && (
                      <span className="text-on-surface-variant text-[10.5px] shrink-0 truncate max-w-[140px]">
                        {op.zoneLabel}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
