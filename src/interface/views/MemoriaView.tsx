import { useMemo } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { getSupabaseConfigStatus } from '../../servicos/supabaseConfig';
import { LiveMemoryGraph } from '../components/LiveMemoryGraph';

export function MemoriaView() {
  const { state } = useSimulation();
  const { memoryGraph } = state;
  const supabaseStatus = useMemo(() => getSupabaseConfigStatus(), []);

  return (
    <div className="w-full h-dvh p-2.5 sm:p-3 flex flex-col gap-2 overflow-hidden">
      <header className="bg-surface-container-low px-3.5 py-2.5 rounded-xl border border-outline-variant/35 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
            <span className="material-symbols-outlined text-[19px]">hub</span>
          </div>
          <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
            <h1 className="font-title-sm text-[16px] text-on-surface truncate">
              Constelação de Memórias
            </h1>
            <p className="font-body-sm text-[12px] text-on-surface-variant font-mono tabular-nums truncate">
              {supabaseStatus.modeLabel} · {memoryGraph.nodes.length} memórias ·{' '}
              {memoryGraph.edges.length} conexões
            </p>
          </div>
        </div>
      </header>

      <section className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <LiveMemoryGraph />
      </section>
    </div>
  );
}
