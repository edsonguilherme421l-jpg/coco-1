import { useSimulation } from '../../simulacao/SimulationContext';

export function WorldFooterBar() {
  const { state } = useSimulation();
  const { world, explorer } = state;

  return (
    <footer className="hidden lg:block w-full border-t border-outline-variant/25 bg-surface-container-low/95">
      <div className="max-w-[1440px] mx-auto px-space-md py-1.5 flex items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-md">
          <div className="flex items-center gap-1.5 font-label-sm text-label-sm text-on-surface">
            <span className="material-symbols-outlined text-primary text-[16px]">
              forest
            </span>
            <span>{world.zoneLabel}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1 font-label-sm text-[11px] text-on-surface-variant">
            <span className="material-symbols-outlined text-[13px]">
              explore
            </span>
            <span>
              X: {world.coordinates.x.toFixed(1)} • Y:{' '}
              {world.coordinates.y.toFixed(1)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-space-md">
          <div className="flex items-center gap-1.5">
            <span className="font-label-sm text-[11px] text-on-surface-variant">
              Energia
            </span>
            <div className="w-20 h-2 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500"
                style={{ width: `${explorer.vitals.energyPercent}%` }}
              />
            </div>
            <span className="font-label-sm text-[11px] text-on-surface font-semibold">
              {explorer.vitals.energyPercent}%
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1.5">
            <span className="font-label-sm text-[11px] text-on-surface-variant">
              Atenção
            </span>
            <div className="w-16 h-2 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-tertiary-container rounded-full transition-all duration-500"
                style={{ width: `${explorer.vitals.attentionPercent}%` }}
              />
            </div>
            <span className="font-label-sm text-[11px] text-on-surface font-semibold">
              {explorer.vitals.attentionPercent}%
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
