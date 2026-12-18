import { useMemo, useState } from 'react';
import { MAX_INVENTORY_SLOTS } from '../../../personagem/cocoData';
import { useSimulation } from '../../../simulacao/SimulationContext';
import {
  buildDiscoveryCards,
  DISCOVERY_CARD_RARITY_LABELS,
  type DiscoveryCardRarity,
} from '../../../personagem/vida/cocoVidaPropria';
import type { DiscoveryCard } from '../../../personagem/vida/cocoVidaPropria';
import { CocoSketch } from '../../components/CocoSketch';

const RARITY_STYLES: Record<DiscoveryCardRarity, string> = {
  comum: 'border-outline-variant/35 bg-surface-container-lowest',
  incomum: 'border-secondary/40 bg-secondary-fixed/25',
  raro: 'border-primary/45 bg-primary-fixed/30',
  tesouro: 'border-tertiary/55 bg-tertiary-fixed/30',
};

export function SacolaPanel() {
  const { state, selectInventoryItem } = useSimulation();
  const [openCard, setOpenCard] = useState<DiscoveryCard | null>(null);
  const { inventory, selectedInventoryItemId, memoryGraph, researchNotes } = state;
  const emptySlotsCount = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);
  const cards = useMemo(
    () =>
      buildDiscoveryCards({
        memoryNodes: memoryGraph.nodes,
        researchNotes,
      }),
    [memoryGraph.nodes, researchNotes],
  );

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

      {/* Álbum de cartões de descoberta colecionáveis */}
      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center justify-between text-[12px] text-on-surface-variant">
          <span className="font-title-sm text-[13px] text-on-surface">
            Álbum de cartões de descoberta
          </span>
          <span className="font-mono tabular-nums font-semibold text-on-surface">
            {cards.length} {cards.length === 1 ? 'cartão' : 'cartões'}
          </span>
        </div>
        <p className="font-body-sm text-[11.5px] text-on-surface-variant">
          Cada descoberta de verdade do Coco vira um cartão numerado. A raridade
          vem da importância na memória e das pistas juntadas — sem sorteio.
        </p>
        {cards.length === 0 ? (
          <p className="font-body-sm text-[12px] text-on-surface-variant bg-surface-container/40 border border-dashed border-outline-variant rounded-xl px-3 py-2.5">
            Ainda nenhum cartão. Quando o Coco descobrir algo novo, ele aparece aqui.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {cards.map((card) => (
              <article
                key={card.sourceId}
                aria-label={`Cartão ${card.number}: ${card.title}, ${DISCOVERY_CARD_RARITY_LABELS[card.rarity]}`}
                className={`p-3 rounded-xl border flex flex-col gap-1 ${RARITY_STYLES[card.rarity]}`}
              >
                <button
                  type="button"
                  onClick={() => setOpenCard(card)}
                  className="cursor-pointer rounded-lg overflow-hidden border border-outline-variant/30"
                  aria-label={`Ver desenho e quadro de pesquisa de ${card.title}`}
                >
                  <CocoSketch
                    theme={card.sketchTheme}
                    seed={card.sketchSeed}
                    title={card.title}
                    rarity={card.rarity}
                    cardNumber={card.number}
                    className="w-full h-auto block"
                  />
                </button>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono tabular-nums font-semibold text-on-surface-variant">
                    Nº {String(card.number).padStart(3, '0')}
                  </span>
                  <span className="font-label-sm text-primary">
                    {DISCOVERY_CARD_RARITY_LABELS[card.rarity]}
                  </span>
                </div>
                <h3 className="font-title-sm text-[14px] text-on-surface leading-snug">
                  {card.title}
                </h3>
                <p className="font-body-sm text-[12px] leading-relaxed text-on-surface-variant">
                  {card.description}
                </p>
                <p className="font-body-sm text-[11px] text-outline">
                  {card.topic} · {card.rarityReason}
                </p>
                {card.flavor && (
                  <p className="font-body-sm text-[11.5px] italic text-secondary">
                    {card.flavor}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {openCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 overflow-y-auto"
          role="dialog"
          aria-label={`Quadro de pesquisa: ${openCard.title}`}
          onClick={() => setOpenCard(null)}
        >
          <article
            className="w-full max-w-md rounded-2xl border border-outline-variant/40 bg-[#f6efdb] p-4 shadow-xl my-auto"
            onClick={(event) => event.stopPropagation()}
          >
            <CocoSketch
              theme={openCard.sketchTheme}
              seed={openCard.sketchSeed}
              title={openCard.title}
              rarity={openCard.rarity}
              cardNumber={openCard.number}
              className="w-full h-auto block rounded-lg"
            />
            {openCard.research ? (
              <div className="mt-3 flex flex-col gap-2 text-left">
                <h3 className="font-title-sm text-[15px] text-on-surface">
                  Quadro de pesquisa
                </h3>
                <p className="font-body-sm text-[13px] italic text-on-surface-variant">
                  “{openCard.research.question}”
                </p>
                <ul className="flex flex-col gap-1">
                  {openCard.research.clues.map((clue) => (
                    <li
                      key={clue}
                      className="font-body-sm text-[12.5px] leading-relaxed text-on-surface-variant bg-white/40 border border-outline-variant/25 rounded-lg px-2.5 py-1.5 rotate-[-0.4deg]"
                    >
                      📌 {clue}
                    </li>
                  ))}
                </ul>
                <p className="font-body-sm text-[13px] leading-relaxed text-on-surface">
                  <strong>Conclusão dele:</strong> {openCard.research.conclusion}
                </p>
                <p className="font-body-sm text-[12.5px] italic text-secondary">
                  Ainda quero descobrir: {openCard.research.openQuestion}
                </p>
              </div>
            ) : (
              <p className="font-body-sm text-[13px] leading-relaxed text-on-surface-variant mt-3">
                {openCard.description}
              </p>
            )}
            <div className="flex items-end justify-between mt-4">
              <span className="font-body-sm text-[12px] text-on-surface-variant italic">
                — Coco 🐾
              </span>
              <button
                type="button"
                onClick={() => setOpenCard(null)}
                className="px-3 py-1.5 rounded-full bg-primary text-on-primary font-label-sm text-[12px] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
