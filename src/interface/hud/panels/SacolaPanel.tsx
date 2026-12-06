import { MAX_INVENTORY_SLOTS } from '../../../personagem/cocoData';
import { useSimulation } from '../../../simulacao/SimulationContext';

export function SacolaPanel() {
  const { state, selectInventoryItem } = useSimulation();
  const { inventory, selectedInventoryItemId } = state;
  const emptySlotsCount = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-[12px] text-on-surface-variant">
        <span>Itens e relíquias encontrados no Bosque dos Vagalumes</span>
        <span className="font-mono tabular-nums font-semibold text-on-surface">
          {inventory.length}/{MAX_INVENTORY_SLOTS}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {inventory.map((item) => {
          const isSelected = selectedInventoryItemId === item.id;
          const iconColor =
            item.tone === 'tertiary'
              ? 'text-tertiary bg-secondary-fixed/50'
              : item.tone === 'secondary'
                ? 'text-secondary bg-surface-container-high'
                : 'text-primary bg-primary-fixed/50';

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectInventoryItem(item.id)}
              className={`p-3 rounded-xl bg-surface-container-lowest text-left flex items-start gap-2.5 transition-colors cursor-pointer border ${
                isSelected
                  ? 'border-primary ring-1 ring-primary/30'
                  : 'border-outline-variant/30 hover:bg-surface-container'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconColor}`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  {item.icon}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant">
                  <span className="font-label-sm text-secondary">
                    {item.rarity} · {item.quantityLabel}
                  </span>
                </div>
                <h3 className="font-title-sm text-[14px] text-on-surface truncate">
                  {item.name}
                </h3>
                <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}

        {Array.from({ length: emptySlotsCount }).map((_, index) => (
          <div
            key={`empty-${index}`}
            className="p-3 rounded-xl bg-surface-container/40 border border-dashed border-outline-variant flex items-center justify-center text-center min-h-[76px] gap-1.5"
          >
            <span className="material-symbols-outlined text-outline-variant text-[18px]">
              add_circle_outline
            </span>
            <span className="font-label-sm text-[12px] text-outline-variant">
              Espaço livre
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
