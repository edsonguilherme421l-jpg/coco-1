import { useMemo } from 'react';
import { useSimulation } from '../../../simulacao/SimulationContext';

interface BibliotecaPanelProps {
  onInspectMemoryNode?: (nodeId: string) => void;
}

export function BibliotecaPanel({ onInspectMemoryNode }: BibliotecaPanelProps) {
  const { state } = useSimulation();
  const { memoryGraph } = state;

  const catalogNodes = useMemo(
    () =>
      memoryGraph.nodes.filter(
        (n) => n.type === 'knowledge' || n.type === 'discovery' || n.type === 'item',
      ),
    [memoryGraph.nodes],
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="font-body-sm text-[13px] text-on-surface-variant">
        Herbário, minerais e conhecimentos consolidados durante as explorações de Coco.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[
          { icon: 'eco', title: 'Botânica do Bosque' },
          { icon: 'diamond', title: 'Minerais & Relíquias' },
          { icon: 'emoji_nature', title: 'Fauna Poligonal' },
        ].map((shelf) => (
          <div
            key={shelf.title}
            className="p-2.5 rounded-xl bg-surface-container border border-outline-variant/30 flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-primary text-[19px]">
              {shelf.icon}
            </span>
            <span className="font-label-md text-[12px] text-on-surface">
              {shelf.title}
            </span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="font-label-sm text-[11px] text-on-surface-variant">
          Verbetes e descobertas registradas ({catalogNodes.length})
        </span>
        {catalogNodes.length === 0 ? (
          <p className="font-body-sm text-[12px] text-on-surface-variant">
            Nenhum espécime ou conhecimento consolidado ainda.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5 max-h-[260px] overflow-y-auto">
            {catalogNodes.map((node) => (
              <div
                key={node.id}
                className="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-label-md text-[13px] text-on-surface">
                    {node.title}
                  </p>
                  <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                    {node.summary}
                  </p>
                </div>
                {onInspectMemoryNode && (
                  <button
                    type="button"
                    onClick={() => onInspectMemoryNode(node.id)}
                    className="font-label-sm text-[11px] text-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Ver no grafo
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
