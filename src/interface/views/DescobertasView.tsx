import { MAX_INVENTORY_SLOTS } from '../../personagem/cocoData';
import { useSimulation } from '../../simulacao/SimulationContext';

export function DescobertasView() {
  const { state, selectInventoryItem } = useSimulation();
  const { inventory, selectedInventoryItemId } = state;
  const emptySlotsCount = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);

  return (
    <div className="w-full max-w-5xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-lg">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-tertiary/10 flex items-center justify-center text-tertiary">
            <span className="material-symbols-outlined text-[24px]">
              backpack
            </span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Sacola de Descobertas
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Itens e relíquias encontrados por Coco no Bosque dos Vagalumes
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm w-fit">
          {inventory.length} / {MAX_INVENTORY_SLOTS} Espaços
        </span>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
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
              className={`p-space-md rounded-2xl bg-surface-container-low text-left shadow-sm flex flex-col gap-3 transition-all cursor-pointer border ${
                isSelected
                  ? 'border-primary ring-2 ring-primary/30'
                  : 'border-outline-variant/30 hover:bg-surface-container'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center ${iconColor}`}
                >
                  <span className="material-symbols-outlined text-[26px]">
                    {item.icon}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">
                  {item.rarity} • {item.quantityLabel}
                </span>
              </div>
              <div>
                <h2 className="font-title-sm text-title-sm text-on-surface">
                  {item.name}
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}

        {Array.from({ length: emptySlotsCount }).map((_, index) => (
          <div
            key={`empty-${index}`}
            className="p-space-md rounded-2xl bg-surface-container/40 border border-dashed border-outline-variant flex flex-col items-center justify-center text-center min-h-[150px] gap-1"
          >
            <span className="material-symbols-outlined text-outline-variant text-[24px]">
              add_circle_outline
            </span>
            <span className="font-label-sm text-label-sm text-outline-variant">
              Espaço Livre
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
