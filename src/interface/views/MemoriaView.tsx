import { useMemo } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { getSupabaseConfigStatus } from '../../servicos/supabaseConfig';
import { LiveMemoryGraph } from '../components/LiveMemoryGraph';

export function MemoriaView() {
  const { state } = useSimulation();
  const { memoryGraph } = state;
  const supabaseStatus = useMemo(() => getSupabaseConfigStatus(), []);

  return (
    <div className="w-full max-w-6xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-md">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-[22px]">hub</span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Memória em Grafo
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              {supabaseStatus.modeLabel} · {memoryGraph.nodes.length} nós ·{' '}
              {memoryGraph.edges.length} conexões
            </p>
          </div>
        </div>
      </header>

      <section className="bg-surface-container-low p-space-md rounded-2xl shadow-sm">
        <LiveMemoryGraph />
      </section>
    </div>
  );
}
