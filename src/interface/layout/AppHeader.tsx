import { APP_TABS, type AppTabId } from '../../types/navigation';
import { useSimulation } from '../../simulacao/SimulationContext';

interface AppHeaderProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
}

export function AppHeader({ activeTab, onSelectTab }: AppHeaderProps) {
  const {
    state,
    cycleSpeed,
    toggleAudio,
    toggleCircadianPhase,
  } = useSimulation();

  const { world, explorer, speed, audioEnabled, circadianPhase } = state;
  const activeTabMeta = APP_TABS.find((tab) => tab.id === activeTab);

  return (
    <header className="fixed top-0 left-0 w-full z-50 pt-safe bg-surface/92 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
      <div className="h-12 lg:h-14 w-full px-gutter lg:px-space-md flex items-center justify-between gap-space-xs lg:gap-space-sm">
        {/* Esquerda: Marca Coco + Pílula compacta de Dia/Clima */}
        <div className="flex items-center gap-space-sm shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('mundo')}
            className="flex items-center gap-space-xs text-left cursor-pointer"
          >
            <img
              alt="Retrato 3D estilizado de Coco"
              src={explorer.avatarUrl}
              className="h-7 w-7 lg:h-8 lg:w-8 object-cover rounded-lg"
            />
            <div className="flex flex-col">
              <span className="font-title-sm text-title-sm text-primary leading-none tracking-wide flex items-center gap-1">
                COCO
                <span className="material-symbols-outlined text-primary text-[13px]">
                  eco
                </span>
              </span>
              <span className="font-label-sm text-[11px] text-secondary leading-none lg:hidden truncate max-w-[96px]">
                {activeTabMeta?.label ?? 'Mundo'}
              </span>
            </div>
          </button>

          {/* Pílula compacta mobile (hora + temperatura) */}
          <div className="flex lg:hidden items-center gap-1.5 bg-surface-container/70 px-2 py-0.5 rounded-full">
            <div className="flex items-center gap-1 text-tertiary">
              <span className="material-symbols-outlined text-[14px]">
                {circadianPhase === 'night' ? 'dark_mode' : 'wb_sunny'}
              </span>
              <span className="font-label-sm text-[11px] text-on-surface">
                {world.clockTime}
              </span>
            </div>
            <span className="w-1 h-1 rounded-full bg-outline-variant" />
            <div className="flex items-center text-primary">
              <span className="font-label-sm text-[11px] text-on-surface-variant">
                {world.microclimate.temperatureCelsius.toFixed(0)}°C
              </span>
            </div>
          </div>

          {/* Pílula desktop compacta (Dia + Hora) */}
          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container">
            <span className="material-symbols-outlined text-tertiary text-[15px]">
              {circadianPhase === 'night' ? 'dark_mode' : 'schedule'}
            </span>
            <span className="font-label-sm text-label-sm text-on-surface whitespace-nowrap">
              Dia {world.dayNumber} • {world.clockTime}
            </span>
          </div>
        </div>

        {/* Centro: Navegação principal (Desktop) */}
        <nav
          aria-label="Navegação principal"
          className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-surface-container-low"
        >
          {APP_TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(tab.id)}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  isActive
                    ? 'bg-primary-container text-on-primary-container font-title-sm text-label-md shadow-[0_2px_0_0_#20511f]'
                    : 'font-label-md text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Direita: Controles rápidos + Coco */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-surface-container-low">
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label={`Velocidade de Simulação ${speed}x`}
              className="px-1.5 py-0.5 rounded font-label-sm text-label-sm font-semibold bg-surface-container-highest text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              {speed}x
            </button>
            <button
              type="button"
              onClick={toggleCircadianPhase}
              aria-label="Alternar Dia e Noite"
              className="p-1 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                visibility
              </span>
            </button>
            <button
              type="button"
              onClick={toggleAudio}
              aria-label="Alternar Áudio"
              className="p-1 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                {audioEnabled ? 'volume_up' : 'volume_off'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="hidden md:flex flex-col text-right">
              <span className="font-label-sm text-label-md text-on-surface leading-none">
                {explorer.name}
              </span>
              <span className="font-label-sm text-[10px] text-primary leading-tight font-medium whitespace-nowrap">
                Curioso &amp; Alerta
              </span>
            </div>
            <div className="relative flex items-center justify-center">
              <div className="w-7 h-7 lg:w-8 lg:h-8 rounded-full bg-primary flex items-center justify-center shrink-0 shadow-[0_2px_0_0_#20511f]">
                <span className="material-symbols-outlined text-on-primary text-[16px]">
                  person
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
