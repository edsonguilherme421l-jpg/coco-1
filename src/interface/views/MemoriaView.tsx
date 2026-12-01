import { useMemo, useState } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { getSupabaseConfigStatus } from '../../servicos/supabaseConfig';
import { InMemoryGraphRepository } from '../../memoria/memoryRepository';

export function MemoriaView() {
  const { state } = useSimulation();
  const { memoryGraph } = state;
  const supabaseStatus = useMemo(() => getSupabaseConfigStatus(), []);

  const repository = useMemo(
    () => new InMemoryGraphRepository(memoryGraph),
    [memoryGraph],
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    memoryGraph.nodes[0]?.id ?? '',
  );

  const traversal = useMemo(
    () => repository.getNeighbors(selectedNodeId),
    [repository, selectedNodeId],
  );

  return (
    <div className="w-full max-w-6xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-lg">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-[24px]">hub</span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Memória em Grafo
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Estrutura preparatória de nós e arestas do explorador Coco
            </p>
          </div>
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-secondary-fixed text-on-secondary-fixed-variant font-label-sm text-label-sm flex items-center gap-1.5 w-fit">
          <span className="material-symbols-outlined text-[16px]">
            database
          </span>
          <span>{supabaseStatus.modeLabel}</span>
        </div>
      </header>

      <div className="p-4 rounded-2xl bg-surface-container text-on-surface-variant font-body-sm text-body-sm flex items-start gap-2.5">
        <span className="material-symbols-outlined text-tertiary text-[20px] shrink-0">
          info
        </span>
        <div>
          <span className="font-label-md text-label-md text-on-surface block">
            Estado atual da persistência
          </span>
          {supabaseStatus.reason} Atualmente há{' '}
          <strong>{memoryGraph.nodes.length} nós</strong> e{' '}
          <strong>{memoryGraph.edges.length} arestas</strong> estruturados em
          memória local.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Lista de Nós do Grafo */}
        <section className="lg:col-span-7 bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col gap-space-sm">
          <h2 className="font-title-md text-title-md text-on-surface mb-1">
            Nós Estruturados ({memoryGraph.nodes.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
            {memoryGraph.nodes.map((node) => {
              const isSelected = node.id === selectedNodeId;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNodeId(node.id)}
                  className={`p-3 rounded-2xl text-left transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-primary-fixed/40 border-primary shadow-sm'
                      : 'bg-surface-container-lowest border-outline-variant/30 hover:bg-surface-container'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded-full bg-surface-container text-secondary font-label-sm text-[10px] uppercase">
                      {node.type}
                    </span>
                    <span className="font-label-sm text-label-sm text-on-surface-variant">
                      {node.timestampLabel}
                    </span>
                  </div>
                  <p className="font-label-md text-label-md text-on-surface truncate">
                    {node.title}
                  </p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2 mt-1">
                    {node.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Inspetor de Relações (Arestas) */}
        <aside className="lg:col-span-5 bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col gap-space-md">
          <h2 className="font-title-md text-title-md text-on-surface">
            Conexões do Nó Selecionado
          </h2>

          {traversal.centerNode ? (
            <>
              <div className="p-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/40">
                <span className="font-label-sm text-label-sm text-primary uppercase">
                  Nó Central • {traversal.centerNode.type}
                </span>
                <p className="font-title-sm text-title-sm text-on-surface mt-0.5">
                  {traversal.centerNode.title}
                </p>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  {traversal.centerNode.summary}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label-md text-label-md text-on-surface">
                  Arestas Relacionadas ({traversal.edges.length})
                </span>
                {traversal.edges.length === 0 ? (
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Nenhuma aresta conectada a este nó.
                  </p>
                ) : (
                  traversal.edges.map((edge) => {
                    const otherId =
                      edge.sourceId === traversal.centerNode?.id
                        ? edge.targetId
                        : edge.sourceId;
                    const otherNode = memoryGraph.nodes.find(
                      (item) => item.id === otherId,
                    );
                    return (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => otherNode && setSelectedNodeId(otherNode.id)}
                        className="p-3 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="font-label-sm text-[10px] text-tertiary font-mono block">
                            {edge.relation} (peso {edge.weight})
                          </span>
                          <span className="font-label-md text-label-md text-on-surface truncate block">
                            {otherNode?.title ?? otherId}
                          </span>
                        </div>
                        <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                          arrow_forward
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Selecione um nó para visualizar suas relações no grafo.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
