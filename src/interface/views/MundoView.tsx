import { MAX_INVENTORY_SLOTS } from '../../personagem/cocoData';
import { useSimulation } from '../../simulacao/SimulationContext';
import type { AppTabId } from '../../types/navigation';
import { WorldCanvas3D } from '../../mundo/WorldCanvas3D';

interface MundoViewProps {
  onNavigateTab: (tab: AppTabId) => void;
}

export function MundoView({ onNavigateTab }: MundoViewProps) {
  const {
    state,
    cycleCameraFilter,
    triggerCapturePreview,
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
    isPaused,
    cameraFilter,
    lastCaptureLabel,
    lastCaptureDataUrl,
    thoughtEncouraged,
    selectedInventoryItemId,
  } = state;

  const filterBadgeLabel =
    cameraFilter === 'warm-sunlight'
      ? 'Luz Dourada'
      : cameraFilter === 'firefly-glow'
        ? 'Vagalumes'
        : 'Filtro de Câmera';

  const selectedItem =
    inventory.find((item) => item.id === selectedInventoryItemId) ?? null;

  return (
    <div className="flex flex-col w-full pb-24 lg:pb-28">
      <div className="w-full max-w-[1440px] mx-auto px-gutter lg:px-space-lg pt-3 lg:pt-4 flex flex-col gap-4 lg:gap-space-lg">
        {/* RESUMO COMPACTO MOBILE (Equivalente ao card superior do Stitch Mobile) */}
        <section className="lg:hidden w-full bg-surface-container-low rounded-2xl p-3 shadow-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0 w-12 h-12 rounded-xl overflow-hidden shadow-sm bg-surface-container">
              <img
                alt="Retrato 3D estilizado do Coco explorador"
                src={explorer.avatarUrl}
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-0 right-0 bg-primary text-on-primary font-label-sm text-[10px] px-1.5 py-0.5 rounded-tl-md font-semibold">
                Nv. {explorer.level}
              </span>
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-title-sm text-title-sm text-on-surface truncate">
                  {explorer.name}
                </span>
                <span className="inline-flex items-center gap-0.5 bg-secondary-fixed text-on-secondary-fixed-variant px-2 py-0.5 rounded-full font-label-sm text-[10px]">
                  <span>{explorer.moodShortLabel}</span>
                </span>
              </div>
              <span className="font-body-sm text-body-sm text-on-surface-variant truncate">
                {explorer.currentAction}
              </span>
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-end pl-2">
            <div className="flex items-center gap-1 text-primary">
              <span className="material-symbols-outlined text-[16px]">
                psychology
              </span>
              <span className="font-title-sm text-title-sm font-semibold">
                {explorer.vitals.curiosityPercent}%
              </span>
            </div>
            <span className="font-label-sm text-[10px] text-on-surface-variant tracking-wider uppercase">
              Curiosidade
            </span>
          </div>
        </section>

        {/* BARRA SUPERIOR DO MUNDO (Desktop / Tablet) */}
        <header className="hidden lg:flex flex-col md:flex-row md:items-center justify-between gap-space-md bg-surface-container-low p-space-md rounded-2xl shadow-sm">
          <div className="flex items-center flex-wrap gap-space-sm">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[24px]">
                view_in_ar
              </span>
            </div>
            <div>
              <div className="flex items-center gap-space-xs flex-wrap">
                <span className="font-headline-sm text-headline-sm text-on-surface">
                  {world.name}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-sm text-label-sm">
                  <span
                    className={`w-2 h-2 rounded-full bg-primary ${
                      isPaused ? '' : 'animate-ping'
                    }`}
                  />
                  {isPaused
                    ? 'Simulação Pausada'
                    : 'Mundo 3D Low Poly Ativo'}
                </span>
              </div>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Ciclo Circadiano Orgânico • Motor Three.js Cartoon Low Poly
              </p>
            </div>
          </div>

          <div className="flex items-center gap-space-xs flex-wrap">
            <button
              type="button"
              onClick={cycleCameraFilter}
              className="inline-flex items-center gap-1.5 px-space-md py-2 rounded-xl bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors font-label-md text-label-md cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] text-tertiary">
                tune
              </span>
              <span>{filterBadgeLabel}</span>
            </button>
            <button
              type="button"
              onClick={triggerCapturePreview}
              className="inline-flex items-center gap-1.5 px-space-md py-2 rounded-xl bg-primary text-on-primary shadow-[0_4px_0_0_#20511f] active:translate-y-1 active:shadow-none transition-all font-label-md text-label-md cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                photo_camera
              </span>
              <span>Capturar Momento 3D</span>
            </button>
          </div>
        </header>

        {lastCaptureLabel && (
          <div className="p-3 rounded-2xl bg-primary-fixed/60 text-on-primary-fixed-variant font-label-md text-label-md flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              {lastCaptureDataUrl && (
                <img
                  src={lastCaptureDataUrl}
                  alt="Captura 3D do Bosque dos Vagalumes"
                  className="w-20 h-12 rounded-xl object-cover shadow-sm border border-primary/20"
                />
              )}
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">
                  photo_camera
                </span>
                {lastCaptureLabel}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {lastCaptureDataUrl && (
                <a
                  href={lastCaptureDataUrl}
                  download={`coco-bosque-dia-${world.dayNumber}.png`}
                  className="px-3 py-1.5 rounded-xl bg-primary text-on-primary font-label-sm text-label-sm shadow-sm hover:opacity-90 transition-opacity"
                >
                  Baixar PNG
                </a>
              )}
              <button
                type="button"
                onClick={clearCapturePreview}
                aria-label="Fechar prévia da captura"
                className="p-1.5 rounded-lg hover:bg-primary/10 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ÁREA PRINCIPAL: VIEWPORT 3D + DASHBOARD LATERAL */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-space-lg items-start">
          {/* COLUNA PRINCIPAL (VIEWPORT + MICROCLIMA + PENSAMENTO ATIVO) */}
          <div className="lg:col-span-8 flex flex-col gap-4 lg:gap-space-lg">
            <WorldCanvas3D />

            {/* BALÃO DE PENSAMENTO ATIVO DE COCO */}
            <div className="p-4 lg:p-space-lg rounded-2xl lg:rounded-3xl bg-secondary-container/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-space-md shadow-sm">
              <div className="flex items-start gap-3 lg:gap-space-md">
                <div className="w-10 h-10 lg:w-12 lg:h-12 rounded-full lg:rounded-2xl bg-surface-container-lowest flex items-center justify-center text-tertiary shrink-0 shadow-sm">
                  <span className="material-symbols-outlined text-[22px] lg:text-[28px]">
                    psychology_alt
                  </span>
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="font-label-sm text-label-sm uppercase text-secondary font-bold tracking-wider">
                      Pensamento Ativo de Coco
                    </span>
                    <span className="font-label-sm text-[11px] text-on-surface-variant">
                      {thought.updatedAgoLabel}
                    </span>
                  </div>
                  <p className="font-body-md lg:font-body-lg text-body-md lg:text-body-lg text-on-surface italic mt-0.5">
                    "{thought.quote}"
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={encourageThought}
                disabled={thoughtEncouraged}
                className={`w-full md:w-auto shrink-0 px-space-md py-2.5 rounded-xl font-label-md text-label-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  thoughtEncouraged
                    ? 'bg-primary-container text-on-primary-container shadow-none'
                    : 'bg-primary text-on-primary shadow-[0_3px_0_0_#20511f] active:translate-y-0.5 active:shadow-none'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {thoughtEncouraged ? 'done' : 'lightbulb'}
                </span>
                <span>
                  {thoughtEncouraged
                    ? 'Hipótese Incentivada (+5)'
                    : 'Incentivar Hipótese (+5 Curiosidade)'}
                </span>
              </button>
            </div>

            {/* CARDS DE MICROCLIMA */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
              <div className="p-space-md rounded-2xl bg-surface-container-low flex flex-col justify-between gap-space-xs shadow-sm">
                <div className="flex items-center gap-2 text-primary font-title-sm text-title-sm">
                  <span className="material-symbols-outlined text-[20px]">
                    thermostat
                  </span>
                  <span>Microclima</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-headline-sm text-headline-sm text-on-surface">
                    {world.microclimate.temperatureCelsius.toFixed(1)}°C
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    Umidade {world.microclimate.humidityPercent}%
                  </span>
                </div>
                <div className="w-full bg-surface-container-highest h-1.5 rounded-full overflow-hidden mt-1">
                  <div
                    className="bg-primary h-full rounded-full"
                    style={{ width: `${world.microclimate.humidityPercent}%` }}
                  />
                </div>
              </div>

              <div className="p-space-md rounded-2xl bg-surface-container-low flex flex-col justify-between gap-space-xs shadow-sm">
                <div className="flex items-center gap-2 text-secondary font-title-sm text-title-sm">
                  <span className="material-symbols-outlined text-[20px]">
                    graphic_eq
                  </span>
                  <span>Paisagem Sonora</span>
                </div>
                <p className="font-label-md text-label-md text-on-surface truncate">
                  {world.microclimate.soundscapeTitle}
                </p>
                <span className="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px] text-tertiary">
                    music_note
                  </span>
                  {world.microclimate.soundscapeDetail}
                </span>
              </div>

              <div className="p-space-md rounded-2xl bg-surface-container-low flex flex-col justify-between gap-space-xs shadow-sm">
                <div className="flex items-center gap-2 text-tertiary font-title-sm text-title-sm">
                  <span className="material-symbols-outlined text-[20px]">
                    spa
                  </span>
                  <span>Atmosfera</span>
                </div>
                <p className="font-headline-sm text-headline-sm text-on-surface">
                  {world.microclimate.atmosphereLabel}
                </p>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  {world.microclimate.atmosphereDetail}
                </span>
              </div>
            </div>
          </div>

          {/* COLUNA LATERAL INTEGRADA: DASHBOARD DO EXPLORADOR */}
          <aside className="lg:col-span-4 flex flex-col gap-4 lg:gap-space-lg">
            {/* CARD DO PERSONAGEM (COCO) */}
            <div className="p-4 lg:p-space-lg rounded-2xl lg:rounded-3xl bg-surface-container-low shadow-sm flex flex-col gap-space-md">
              <div className="hidden lg:flex items-center gap-space-md">
                <div className="relative shrink-0">
                  <img
                    alt="Retrato 3D Low Poly de Coco"
                    src={explorer.avatarUrl}
                    className="w-20 h-20 rounded-2xl object-cover shadow-md"
                  />
                  <div className="absolute -bottom-1 -right-1 p-1 bg-surface-container-lowest rounded-full shadow-sm text-primary">
                    <span className="material-symbols-outlined text-[16px]">
                      verified
                    </span>
                  </div>
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1">
                    <h2 className="font-headline-sm text-headline-sm text-on-surface truncate">
                      {explorer.name}
                    </h2>
                    <span className="material-symbols-outlined text-primary text-[18px]">
                      nature_people
                    </span>
                  </div>
                  <span className="inline-flex px-2 py-0.5 rounded-md bg-secondary-fixed text-on-secondary-fixed-variant font-label-sm text-label-sm font-semibold w-fit mt-0.5">
                    {explorer.roleTitle}
                  </span>
                  <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-1 mt-1">
                    {explorer.currentAction}.
                  </p>
                </div>
              </div>

              <div className="hidden lg:block p-space-sm rounded-xl bg-surface-container text-on-surface-variant font-body-sm text-body-sm italic">
                "{explorer.bioQuote}"
              </div>

              {/* BARRAS DE STATUS ORGÂNICAS */}
              <div className="flex flex-col gap-space-sm">
                <div className="flex items-center justify-between lg:hidden mb-1">
                  <span className="font-title-sm text-title-sm text-on-surface">
                    Vitais de Exploração
                  </span>
                  <span className="font-label-sm text-label-sm text-primary flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">
                      eco
                    </span>
                    Estável
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-label-sm text-label-sm">
                    <span className="text-on-surface flex items-center gap-1">
                      <span className="material-symbols-outlined text-tertiary-container text-[14px]">
                        psychology
                      </span>
                      Curiosidade
                    </span>
                    <span className="text-tertiary font-bold">
                      {explorer.vitals.curiosityPercent}% • Em Expansão
                    </span>
                  </div>
                  <div className="h-3 w-full bg-surface-container-highest rounded-full overflow-hidden p-0.5">
                    <div
                      className="h-full bg-gradient-to-r from-tertiary-container to-secondary-container rounded-full transition-all duration-500"
                      style={{ width: `${explorer.vitals.curiosityPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-label-sm text-label-sm">
                    <span className="text-on-surface flex items-center gap-1">
                      <span className="material-symbols-outlined text-primary text-[14px]">
                        bolt
                      </span>
                      Energia Vital
                    </span>
                    <span className="text-primary font-bold">
                      {explorer.vitals.energyPercent}% • Disposto &amp; Ativo
                    </span>
                  </div>
                  <div className="h-3 w-full bg-surface-container-highest rounded-full overflow-hidden p-0.5">
                    <div
                      className="h-full bg-gradient-to-r from-primary to-primary-fixed rounded-full transition-all duration-500"
                      style={{ width: `${explorer.vitals.energyPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* GRID DE ESTADOS */}
              <div className="grid grid-cols-2 gap-space-sm pt-1">
                <div className="p-2.5 rounded-xl bg-surface-container flex flex-col gap-0.5">
                  <span className="font-label-sm text-label-sm text-on-surface-variant">
                    Humor Atual
                  </span>
                  <span className="font-label-md text-label-md text-on-surface">
                    {explorer.moodLabel}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-surface-container flex flex-col gap-0.5">
                  <span className="font-label-sm text-label-sm text-on-surface-variant">
                    Vínculo Natural
                  </span>
                  <span className="font-label-md text-label-md text-primary">
                    {explorer.natureBondLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* DIÁRIO DE BORDO */}
            <div className="p-4 lg:p-space-lg rounded-2xl lg:rounded-3xl bg-surface-container-low shadow-sm flex flex-col gap-space-md">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[20px]">
                    auto_stories
                  </span>
                  <h3 className="font-title-md text-title-md text-on-surface">
                    Diário de Bordo
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('diario')}
                  className="font-label-sm text-label-sm text-primary flex items-center gap-0.5 hover:underline cursor-pointer"
                >
                  Ver Diário
                  <span className="material-symbols-outlined text-[14px]">
                    arrow_forward
                  </span>
                </button>
              </div>

              <div className="flex flex-col gap-space-md">
                {memoryGraph.diaryEntries.map((entry) => {
                  const badgeClass =
                    entry.badgeTone === 'primary'
                      ? 'bg-primary-fixed text-on-primary-fixed-variant'
                      : entry.badgeTone === 'secondary'
                        ? 'bg-secondary-fixed text-on-secondary-fixed-variant'
                        : 'bg-tertiary-fixed text-on-tertiary-fixed-variant';
                  return (
                    <div
                      key={entry.id}
                      className="flex gap-space-sm items-start"
                    >
                      <span className="font-label-sm text-label-sm text-secondary font-mono shrink-0 mt-0.5">
                        {entry.timeLabel}
                      </span>
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-label-md text-label-md text-on-surface font-semibold">
                            {entry.category}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-label-sm text-label-sm ${badgeClass}`}
                          >
                            {entry.badgeLabel}
                          </span>
                        </div>
                        <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                          {entry.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SACOLA DE DESCOBERTAS */}
            <div className="p-4 lg:p-space-lg rounded-2xl lg:rounded-3xl bg-surface-container-low shadow-sm flex flex-col gap-space-md">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-tertiary text-[20px]">
                    backpack
                  </span>
                  <h3 className="font-title-md text-title-md text-on-surface">
                    Sacola de Descobertas
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('descobertas')}
                  className="font-label-sm text-label-sm px-2 py-0.5 rounded-lg bg-surface-container text-on-surface-variant hover:text-primary cursor-pointer"
                >
                  {inventory.length} / {MAX_INVENTORY_SLOTS} Itens
                </button>
              </div>

              <div className="grid grid-cols-3 gap-space-sm">
                {inventory.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const iconColor =
                    item.tone === 'tertiary'
                      ? 'text-tertiary'
                      : item.tone === 'secondary'
                        ? 'text-secondary'
                        : 'text-primary';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectInventoryItem(item.id)}
                      className={`p-space-sm rounded-2xl flex flex-col items-center text-center gap-1 transition-colors cursor-pointer group ${
                        isSelected
                          ? 'bg-primary-fixed/40 ring-2 ring-primary'
                          : 'bg-surface-container hover:bg-surface-container-high'
                      }`}
                    >
                      <div
                        className={`w-12 h-12 rounded-xl bg-surface-container-lowest flex items-center justify-center ${iconColor} group-hover:scale-105 transition-transform shadow-sm`}
                      >
                        <span className="material-symbols-outlined text-[24px]">
                          {item.icon}
                        </span>
                      </div>
                      <span className="font-label-sm text-label-sm text-on-surface font-semibold truncate w-full mt-1">
                        {item.name}
                      </span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant text-[10px]">
                        {item.isNew ? 'Novo!' : item.rarity}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedItem && (
                <div className="p-3 rounded-xl bg-surface-container text-on-surface-variant font-body-sm text-body-sm">
                  <span className="font-label-md text-label-md text-on-surface block mb-0.5">
                    {selectedItem.name} ({selectedItem.quantityLabel})
                  </span>
                  {selectedItem.description}
                </div>
              )}
            </div>

            {/* MÓDULOS DE CONECTIVIDADE E FUTURO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
              <button
                type="button"
                onClick={() => onNavigateTab('biblioteca')}
                className="p-space-md rounded-2xl bg-surface-container flex items-center justify-between gap-space-xs opacity-90 hover:opacity-100 hover:bg-surface-container-high transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[20px]">
                    local_library
                  </span>
                  <div className="flex flex-col">
                    <span className="font-label-md text-label-md text-on-surface leading-tight">
                      Biblioteca Silvestre
                    </span>
                    <span className="font-label-sm text-label-sm text-on-surface-variant">
                      Herbário &amp; Guias 3D
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm shrink-0">
                  Em Breve
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('conversar')}
                className="p-space-md rounded-2xl bg-surface-container flex items-center justify-between gap-space-xs opacity-90 hover:opacity-100 hover:bg-surface-container-high transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-tertiary text-[20px]">
                    forum
                  </span>
                  <div className="flex flex-col">
                    <span className="font-label-md text-label-md text-on-surface leading-tight">
                      Conversar &amp; Ensinar
                    </span>
                    <span className="font-label-sm text-label-sm text-on-surface-variant">
                      Voz &amp; Gestos
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-sm text-label-sm font-semibold shrink-0">
                  Nv. 5
                </span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
