import { useState } from 'react';
import { MAX_INVENTORY_SLOTS } from '../../personagem/cocoData';
import { useSimulation } from '../../simulacao/SimulationContext';
import type { AppTabId } from '../../types/navigation';
import { WorldCanvas3D } from '../../mundo/WorldCanvas3D';

interface MundoViewProps {
  onNavigateTab: (tab: AppTabId) => void;
}

export function MundoView({ onNavigateTab }: MundoViewProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const {
    state,
    clearCapturePreview,
    encourageThought,
    selectInventoryItem,
  } = useSimulation();

  const {
    world,
    explorer,
    thought,
    inventory,
    memoryGraph,
    lastCaptureLabel,
    lastCaptureDataUrl,
    thoughtEncouraged,
    selectedInventoryItemId,
  } = state;

  const selectedItem =
    inventory.find((item) => item.id === selectedInventoryItemId) ?? null;

  return (
    <div className="relative flex-1 min-h-0 w-full overflow-hidden">
      {/* JOGO 3D EM TELA CHEIA */}
      <WorldCanvas3D
        fullScreen
        detailsOpen={detailsOpen}
        onToggleDetails={() => setDetailsOpen((prev) => !prev)}
      />

      {/* PRÉVIA COMPACTA DA CAPTURA PNG (SÓ APARECE QUANDO CAPTURADO) */}
      {lastCaptureLabel && (
        <div className="absolute top-12 right-3 z-30 max-w-xs p-2.5 rounded-2xl bg-surface-container-lowest/95 text-on-surface shadow-xl border border-outline-variant/30 flex items-center gap-2.5">
          {lastCaptureDataUrl && (
            <img
              src={lastCaptureDataUrl}
              alt="Captura 3D do Bosque dos Vagalumes"
              className="w-16 h-10 rounded-lg object-cover shrink-0 border border-primary/20"
            />
          )}
          <div className="flex flex-col min-w-0 flex-1 gap-1">
            <span className="font-label-sm text-[11px] text-on-surface truncate">
              {lastCaptureLabel}
            </span>
            <div className="flex items-center gap-1.5">
              {lastCaptureDataUrl && (
                <a
                  href={lastCaptureDataUrl}
                  download={`coco-bosque-dia-${world.dayNumber}.png`}
                  className="px-2 py-0.5 rounded-md bg-primary text-on-primary font-label-sm text-[11px] hover:opacity-90"
                >
                  Baixar PNG
                </a>
              )}
              <button
                type="button"
                onClick={clearCapturePreview}
                aria-label="Fechar prévia da captura"
                className="px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant font-label-sm text-[11px] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAVETA OPCIONAL DO EXPLORADOR (ABERTA APENAS SOB DEMANDA) */}
      {detailsOpen && (
        <aside className="absolute top-2 right-2 bottom-16 z-30 w-[calc(100%-1rem)] sm:w-96 rounded-2xl bg-surface-container-lowest/96 shadow-2xl border border-outline-variant/30 overflow-y-auto p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-surface-container-high pb-2">
            <div className="flex items-center gap-2">
              <img
                alt="Retrato 3D de Coco"
                src={explorer.avatarUrl}
                className="w-9 h-9 rounded-xl object-cover shadow-sm"
              />
              <div>
                <h2 className="font-title-sm text-title-sm text-on-surface leading-tight">
                  {explorer.name} • Nv. {explorer.level}
                </h2>
                <p className="font-body-sm text-[11px] text-on-surface-variant">
                  {explorer.currentAction}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDetailsOpen(false)}
              aria-label="Fechar painel do explorador"
              className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                close
              </span>
            </button>
          </div>

          {/* PENSAMENTO ATIVO */}
          <div className="p-3 rounded-xl bg-secondary-container/40 flex flex-col gap-2">
            <span className="font-label-sm text-[11px] uppercase text-secondary font-bold tracking-wider">
              Pensamento Ativo • {thought.updatedAgoLabel}
            </span>
            <p className="font-body-sm text-body-sm text-on-surface italic">
              "{thought.quote}"
            </p>
            <button
              type="button"
              onClick={encourageThought}
              disabled={thoughtEncouraged}
              className={`px-3 py-1.5 rounded-lg font-label-sm text-label-sm flex items-center justify-center gap-1 cursor-pointer ${
                thoughtEncouraged
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-primary text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">
                {thoughtEncouraged ? 'done' : 'lightbulb'}
              </span>
              <span>
                {thoughtEncouraged
                  ? 'Hipótese Incentivada (+5)'
                  : 'Incentivar (+5 Curiosidade)'}
              </span>
            </button>
          </div>

          {/* VITAIS E MICROCLIMA */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-surface-container-low">
              <span className="font-label-sm text-[11px] text-on-surface-variant block">
                Curiosidade
              </span>
              <span className="font-title-sm text-title-sm text-tertiary">
                {explorer.vitals.curiosityPercent}%
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-container-low">
              <span className="font-label-sm text-[11px] text-on-surface-variant block">
                Energia Vital
              </span>
              <span className="font-title-sm text-title-sm text-primary">
                {explorer.vitals.energyPercent}%
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-container-low">
              <span className="font-label-sm text-[11px] text-on-surface-variant block">
                Clima
              </span>
              <span className="font-label-md text-label-md text-on-surface">
                {world.microclimate.temperatureCelsius.toFixed(1)}°C •{' '}
                {world.microclimate.humidityPercent}%
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-container-low">
              <span className="font-label-sm text-[11px] text-on-surface-variant block">
                Atmosfera
              </span>
              <span className="font-label-md text-label-md text-on-surface">
                {world.microclimate.atmosphereLabel}
              </span>
            </div>
          </div>

          {/* DIÁRIO DE BORDO */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="font-title-sm text-title-sm text-on-surface">
                Diário de Bordo
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('diario')}
                className="font-label-sm text-[11px] text-primary hover:underline cursor-pointer"
              >
                Abrir Diário
              </button>
            </div>
            {memoryGraph.diaryEntries.slice(0, 2).map((entry) => (
              <div
                key={entry.id}
                className="p-2.5 rounded-xl bg-surface-container-low flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-on-surface font-semibold">
                    {entry.category}
                  </span>
                  <span className="font-label-sm text-[11px] text-secondary font-mono">
                    {entry.timeLabel}
                  </span>
                </div>
                <p className="font-body-sm text-[12px] text-on-surface-variant">
                  {entry.description}
                </p>
              </div>
            ))}
          </div>

          {/* SACOLA COMPACTA */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="font-title-sm text-title-sm text-on-surface">
                Sacola ({inventory.length}/{MAX_INVENTORY_SLOTS})
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('descobertas')}
                className="font-label-sm text-[11px] text-primary hover:underline cursor-pointer"
              >
                Ver Tudo
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {inventory.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectInventoryItem(item.id)}
                    className={`p-2 rounded-xl flex flex-col items-center gap-1 cursor-pointer ${
                      isSelected
                        ? 'bg-primary-fixed/50 ring-1 ring-primary'
                        : 'bg-surface-container hover:bg-surface-container-high'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px] text-primary">
                      {item.icon}
                    </span>
                    <span className="font-label-sm text-[11px] text-on-surface truncate w-full text-center">
                      {item.name}
                    </span>
                  </button>
                );
              })}
            </div>
            {selectedItem && (
              <p className="p-2 rounded-lg bg-surface-container font-body-sm text-[12px] text-on-surface-variant">
                {selectedItem.description}
              </p>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
