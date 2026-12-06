import { useSimulation } from '../../simulacao/SimulationContext';

export function DiarioView() {
  const { state } = useSimulation();
  const { memoryGraph, world, explorer } = state;

  return (
    <div className="w-full max-w-5xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-lg">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-secondary/10 flex items-center justify-center text-secondary">
            <span className="material-symbols-outlined text-[24px]">
              auto_stories
            </span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Diário de Bordo de {explorer.name}
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Dia {world.dayNumber} • {world.zoneLabel}
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm w-fit">
          {memoryGraph.diaryEntries.length}{' '}
          {memoryGraph.diaryEntries.length === 3
            ? 'registros iniciais'
            : memoryGraph.diaryEntries.length === 1
              ? 'registro'
              : 'registros'}
        </span>
      </header>

      <section className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col gap-space-md">
        {memoryGraph.diaryEntries.map((entry) => {
          const linkedNode = memoryGraph.nodes.find(
            (node) => node.id === entry.linkedNodeId,
          );
          const badgeClass =
            entry.badgeTone === 'primary'
              ? 'bg-primary-fixed text-on-primary-fixed-variant'
              : entry.badgeTone === 'secondary'
                ? 'bg-secondary-fixed text-on-secondary-fixed-variant'
                : 'bg-tertiary-fixed text-on-tertiary-fixed-variant';

          return (
            <article
              key={entry.id}
              className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm flex items-start gap-3 border border-outline-variant/30"
            >
              <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-secondary shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  {entry.icon}
                </span>
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-title-sm text-title-sm text-on-surface">
                      {entry.category}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label-sm text-label-sm ${badgeClass}`}
                    >
                      {entry.badgeLabel}
                    </span>
                  </div>
                  <span className="font-label-sm text-label-sm text-secondary font-mono">
                    {entry.timeLabel}
                  </span>
                </div>

                <p className="font-body-md text-body-md text-on-surface-variant">
                  {entry.description}
                </p>

                {linkedNode && (
                  <div className="pt-1 flex items-center gap-1.5 font-label-sm text-label-sm text-outline">
                    <span className="material-symbols-outlined text-[14px]">
                      hub
                    </span>
                    <span>Nó vinculado no grafo: {linkedNode.title}</span>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
