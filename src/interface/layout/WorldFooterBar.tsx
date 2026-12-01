import { useSimulation } from '../../simulacao/SimulationContext';

export function WorldFooterBar() {
  const { state } = useSimulation();
  const { world, explorer } = state;

  return (
    <footer className="hidden lg:block fixed bottom-space-md inset-x-space-md z-40 pointer-events-none">
      <div className="max-w-5xl mx-auto px-space-md py-space-sm rounded-2xl bg-surface-container-lowest/90 backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.06)] pointer-events-auto flex flex-wrap items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-md">
          <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface">
            <span className="material-symbols-outlined text-primary text-[18px]">
              forest
            </span>
            <span>{world.zoneLabel}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant">
            <span className="material-symbols-outlined text-[14px]">
              explore
            </span>
            <span>
              X: {world.coordinates.x.toFixed(1)} • Y:{' '}
              {world.coordinates.y.toFixed(1)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-space-lg">
          <div className="flex items-center gap-space-xs">
            <span className="font-label-sm text-label-sm text-on-surface-variant">
              Energia
            </span>
            <div className="w-24 h-2.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500"
                style={{ width: `${explorer.vitals.energyPercent}%` }}
              />
            </div>
            <span className="font-label-sm text-label-sm text-on-surface font-semibold">
              {explorer.vitals.energyPercent}%
            </span>
          </div>

          <div className="hidden md:flex items-center gap-space-xs">
            <span className="font-label-sm text-label-sm text-on-surface-variant">
              Atenção
            </span>
            <div className="w-20 h-2.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-tertiary-container rounded-full transition-all duration-500"
                style={{ width: `${explorer.vitals.attentionPercent}%` }}
              />
            </div>
            <span className="font-label-sm text-label-sm text-on-surface font-semibold">
              {explorer.vitals.attentionPercent}%
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
