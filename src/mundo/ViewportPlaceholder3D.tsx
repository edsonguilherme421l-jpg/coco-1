import { useSimulation } from '../simulacao/SimulationContext';
import { WORLD_3D_ADAPTER_SPEC } from './worldData';

/**
 * Viewport preparatório da Etapa 1.
 * Exibe a arte isométrica de referência (corrigindo o erro do Stitch desktop) e mantém
 * o HUD, os pinos interativos e o slot estrutural onde entrará o Canvas R3F/Three.js na Etapa 2.
 */
export function ViewportPlaceholder3D() {
  const {
    state,
    selectedPoi,
    togglePaused,
    toggleCircadianPhase,
    setCameraMode,
    setCameraZoom,
    selectPoi,
    triggerCapturePreview,
  } = useSimulation();

  const { world, explorer, isPaused, circadianPhase, cameraMode, cameraZoom, cameraFilter } =
    state;

  const zoomScale =
    cameraZoom === 160 ? 'scale-[1.25]' : cameraZoom === 130 ? 'scale-[1.12]' : 'scale-100';

  const filterClass =
    cameraFilter === 'warm-sunlight'
      ? 'sepia-[0.18] saturate-[1.15] brightness-[1.03]'
      : cameraFilter === 'firefly-glow'
        ? 'contrast-[1.08] saturate-[1.2]'
        : '';

  const nightClass = circadianPhase === 'night' ? 'brightness-[0.62] saturate-[0.85]' : '';

  return (
    <div
      id={WORLD_3D_ADAPTER_SPEC.mountTargetId}
      data-r3f-ready="false"
      className="relative w-full aspect-[16/10] lg:aspect-[16/10] rounded-2xl lg:rounded-3xl overflow-hidden bg-surface-container-highest shadow-md lg:shadow-xl select-none group"
    >
      {/* Imagem de referência do Bosque dos Vagalumes (slot que será substituído por <Canvas> R3F na Etapa 2) */}
      <img
        alt="Isométrico 3D Low Poly do Bosque dos Vagalumes com Coco na margem do riacho"
        src="/assets/bosque-vagalumes.png"
        className={`w-full h-full object-cover transition-all duration-700 ease-out ${zoomScale} ${filterClass} ${nightClass}`}
      />

      {/* Feixes de luz / scrim sutil */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-500 ${
          circadianPhase === 'night'
            ? 'bg-gradient-to-t from-inverse-surface/75 via-primary/10 to-inverse-surface/50'
            : 'bg-gradient-to-tr from-primary/10 via-transparent to-amber-200/20 mix-blend-screen'
        }`}
      />

      {/* HUD TOPO ESQUERDA: CÂMERA DE OBSERVAÇÃO */}
      <div className="absolute top-3 left-3 lg:top-4 lg:left-4 flex items-center gap-2 px-2.5 lg:px-3 py-1 lg:py-1.5 rounded-full bg-surface-container-lowest/85 backdrop-blur-md shadow-sm max-w-[calc(100%-1.5rem)]">
        <span className="flex h-2.5 w-2.5 relative shrink-0">
          {!isPaused && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-error opacity-75" />
          )}
          <span
            className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
              isPaused ? 'bg-outline' : 'bg-error'
            }`}
          />
        </span>
        <span className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider truncate">
          {isPaused ? 'PAUSADO' : 'CÂMERA DE OBSERVAÇÃO'}
        </span>
        <span className="hidden sm:inline text-outline-variant">•</span>
        <span className="hidden sm:inline font-label-sm text-label-sm text-on-surface-variant font-normal truncate">
          {world.sectorLabel}
        </span>
      </div>

      {/* HUD TOPO DIREITA: AMBIÊNCIA DO SOLSTÍCIO (Desktop/Tablet) */}
      <div className="hidden md:flex absolute top-4 right-4 items-center gap-3 px-3.5 py-1.5 rounded-full bg-surface-container-lowest/85 backdrop-blur-md shadow-sm">
        <div className="flex items-center gap-1 font-label-sm text-label-sm text-tertiary">
          <span className="material-symbols-outlined text-[16px]">
            {circadianPhase === 'night' ? 'dark_mode' : 'wb_twilight'}
          </span>
          <span>
            {circadianPhase === 'night' ? 'Noite dos Vagalumes' : world.seasonLabel}
          </span>
        </div>
        <span className="text-outline-variant">•</span>
        <span className="font-label-sm text-label-sm text-on-surface-variant">
          Luz {circadianPhase === 'night' ? '28%' : `${world.microclimate.lightPercent}%`}
        </span>
        <span className="text-outline-variant">•</span>
        <span className="font-label-sm text-label-sm text-on-surface-variant">
          Vento {world.microclimate.windKmh}km/h
        </span>
      </div>

      {/* PINOS FLUTUANTES INTERATIVOS NO CENÁRIO */}
      {world.pointsOfInterest.map((poi) => {
        const isSelected = selectedPoi?.id === poi.id;
        return (
          <div
            key={poi.id}
            style={{
              top: `${poi.previewProjection.topPercent}%`,
              left: `${poi.previewProjection.leftPercent}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
          >
            <div className="group/pin relative flex items-center">
              <button
                type="button"
                onClick={() => selectPoi(poi.id)}
                aria-label={poi.label}
                className={`w-7 h-7 lg:w-8 lg:h-8 rounded-full backdrop-blur-md shadow-md flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary ring-2 ring-surface'
                    : 'bg-surface-container-lowest/90 text-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px] lg:text-[18px]">
                  {poi.icon}
                </span>
              </button>
              <div
                className={`absolute left-9 transition-opacity bg-surface-container-lowest/95 backdrop-blur-sm px-2.5 py-1 rounded-lg shadow-md whitespace-nowrap pointer-events-none ${
                  isSelected
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/pin:opacity-100'
                }`}
              >
                <span className="font-label-sm text-label-sm text-on-surface font-medium">
                  {poi.label}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {/* PINO PRINCIPAL: CARD FLUTUANTE EM COCO */}
      <div
        className={`absolute top-[60%] left-[34%] -translate-x-1/2 -translate-y-full flex flex-col items-center pointer-events-none ${
          isPaused ? '' : 'animate-bounce'
        }`}
        style={{ animationDuration: '3s' }}
      >
        <div className="pointer-events-auto bg-surface-container-lowest/95 backdrop-blur-md p-1.5 lg:p-2 rounded-2xl shadow-[0_8px_20px_rgba(0,0,0,0.12)] flex items-center gap-2 lg:gap-2.5 max-w-[230px] sm:max-w-xs hover:shadow-xl transition-shadow">
          <img
            alt="Avatar 3D de Coco"
            src={explorer.avatarUrl}
            className="w-8 h-8 lg:w-10 lg:h-10 rounded-xl object-cover ring-2 ring-primary/20 shrink-0"
          />
          <div className="flex flex-col min-w-0 pr-1">
            <div className="flex items-center gap-1.5">
              <span className="font-title-sm text-title-sm text-primary leading-tight">
                {explorer.name}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-sm text-label-sm whitespace-nowrap">
                Curiosidade {explorer.vitals.curiosityPercent}%
              </span>
            </div>
            <span className="hidden sm:block font-body-sm text-body-sm text-on-surface-variant truncate">
              {explorer.currentAction}
            </span>
          </div>
        </div>
        <div className="w-3 h-2 bg-surface-container-lowest [clip-path:polygon(50%_100%,0_0,100%_0)] shadow-sm" />
      </div>

      {/* POPUP INFORMATIVO DO PINO SELECIONADO */}
      {selectedPoi && (
        <div className="hidden sm:flex absolute bottom-18 left-4 z-20 max-w-xs bg-surface-container-lowest/95 backdrop-blur-md p-3 rounded-2xl shadow-lg border border-outline-variant/40 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label-md text-label-md text-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">
                {selectedPoi.icon}
              </span>
              {selectedPoi.label}
            </span>
            <button
              type="button"
              onClick={() => selectPoi(null)}
              className="text-on-surface-variant hover:text-on-surface"
              aria-label="Fechar detalhes do ponto"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {selectedPoi.description}
          </p>
        </div>
      )}

      {/* HUD BARRA INFERIOR DE CONTROLES DO VIEWPORT */}
      <div className="absolute bottom-2.5 inset-x-3 lg:bottom-4 lg:inset-x-4 flex items-center justify-between gap-space-sm flex-wrap pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 p-1 lg:p-1.5 rounded-xl lg:rounded-2xl bg-surface-container-lowest/90 backdrop-blur-md shadow-md">
          <button
            type="button"
            onClick={togglePaused}
            className="flex items-center gap-1 px-2.5 lg:px-3 py-1.5 rounded-lg lg:rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-label-sm text-label-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-tertiary">
              {isPaused ? 'play_arrow' : 'pause'}
            </span>
            <span className="hidden sm:inline">
              {isPaused ? 'Retomar' : 'Pausar Simulação'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setCameraMode(cameraMode === 'follow' ? 'overview' : 'follow')
            }
            className={`flex items-center gap-1 px-2.5 lg:px-3 py-1.5 rounded-lg lg:rounded-xl font-label-sm text-label-sm shadow-sm transition-colors cursor-pointer ${
              cameraMode === 'follow'
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              center_focus_strong
            </span>
            <span>Seguir Coco</span>
          </button>

          <button
            type="button"
            onClick={triggerCapturePreview}
            className="sm:hidden flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-secondary-container text-on-secondary-container font-label-sm text-label-sm shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              photo_camera
            </span>
            <span>Capturar</span>
          </button>
        </div>

        <div className="pointer-events-auto hidden sm:flex items-center gap-2 p-1.5 rounded-2xl bg-surface-container-lowest/90 backdrop-blur-md shadow-md">
          <div className="flex items-center bg-surface-container rounded-xl p-0.5">
            {([100, 130, 160] as const).map((zoom) => (
              <button
                key={zoom}
                type="button"
                onClick={() => setCameraZoom(zoom)}
                className={`px-2 py-1 rounded-lg font-label-sm text-label-sm transition-colors cursor-pointer ${
                  cameraZoom === zoom
                    ? 'text-primary bg-surface-container-lowest shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {zoom}%
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setCameraMode(cameraMode === 'orbit' ? 'follow' : 'orbit')
            }
            title="Modo Órbita Livre 3D (será ativado com Three.js na Etapa 2)"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              cameraMode === 'orbit'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">360</span>
          </button>

          <button
            type="button"
            onClick={toggleCircadianPhase}
            title="Alternar Dia e Noite"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              circadianPhase === 'night'
                ? 'bg-secondary-container text-on-secondary-container'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {circadianPhase === 'night' ? 'light_mode' : 'bedtime'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
