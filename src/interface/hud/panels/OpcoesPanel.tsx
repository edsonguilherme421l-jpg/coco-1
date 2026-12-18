import { useMemo, useState } from 'react';
import { useSimulation } from '../../../simulacao/SimulationContext';
import { getSupabaseConfigStatus } from '../../../servicos/supabaseConfig';
import { useAuth } from '../../auth/AuthProvider';
import { clearLocalCocoData } from '../../../memoria/localBrowserPersistence';

const FILTER_LABELS: Record<string, string> = {
  natural: 'Luz Natural',
  'warm-sunlight': 'Sol Dourado',
  'firefly-glow': 'Brilho de Vagalumes',
};

export function OpcoesPanel() {
  const {
    state,
    togglePaused,
    cycleSpeed,
    toggleAudio,
    toggleCircadianPhase,
    setCameraMode,
    setCameraZoom,
    cycleCameraFilter,
    selectPoi,
    triggerCapturePreview,
    clearCapturePreview,
  } = useSimulation();

  const {
    isPaused,
    speed,
    audioEnabled,
    circadianPhase,
    cameraMode,
    cameraZoom,
    cameraFilter,
    lastCaptureLabel,
    lastCaptureDataUrl,
    world,
  } = state;

  const supabaseStatus = useMemo(() => getSupabaseConfigStatus(), []);
  const { isAuthenticated, signOut } = useAuth();
  const [confirmingReset, setConfirmingReset] = useState(false);

  const handleResetMemory = () => {
    clearLocalCocoData();
    window.location.reload();
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Simulação */}
      <div className="flex flex-col gap-1.5">
        <span className="font-label-sm text-[11px] text-on-surface-variant">
          Simulação do Bosque
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={togglePaused}
            className={`min-h-[42px] px-3 py-2 rounded-xl font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              isPaused
                ? 'bg-primary text-on-primary'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {isPaused ? 'play_arrow' : 'pause'}
            </span>
            <span>{isPaused ? 'Retomar' : 'Pausar'}</span>
          </button>

          <button
            type="button"
            onClick={cycleSpeed}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">speed</span>
            <span>Velocidade {speed}x</span>
          </button>
        </div>
      </div>

      {/* Câmera & Zoom */}
      <div className="flex flex-col gap-1.5">
        <span className="font-label-sm text-[11px] text-on-surface-variant">
          Câmera e Enquadramento
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              selectPoi(null);
              setCameraMode('follow');
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              cameraMode === 'follow'
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              center_focus_strong
            </span>
            <span>Seguir Coco</span>
          </button>

          <button
            type="button"
            onClick={() => {
              selectPoi(null);
              setCameraMode('overview');
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              cameraMode === 'overview'
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">360</span>
            <span>Panorâmica</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="font-body-sm text-[12px] text-on-surface-variant">Zoom da câmera</span>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-container">
            {([100, 130, 160] as const).map((zoom) => (
              <button
                key={zoom}
                type="button"
                onClick={() => setCameraZoom(zoom)}
                className={`px-3 py-1 rounded-md font-label-sm text-[11px] tabular-nums cursor-pointer transition-colors ${
                  cameraZoom === zoom
                    ? 'bg-surface-container-lowest text-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {zoom}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ambiente, Áudio & Captura */}
      <div className="flex flex-col gap-1.5">
        <span className="font-label-sm text-[11px] text-on-surface-variant">
          Ambiente e Captura
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleCircadianPhase}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">
              {circadianPhase === 'night' ? 'light_mode' : 'bedtime'}
            </span>
            <span>{circadianPhase === 'night' ? 'Turno: Noite' : 'Turno: Dia'}</span>
          </button>

          <button
            type="button"
            onClick={cycleCameraFilter}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">palette</span>
            <span className="truncate">{FILTER_LABELS[cameraFilter] ?? cameraFilter}</span>
          </button>

          <button
            type="button"
            onClick={toggleAudio}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">
              {audioEnabled ? 'volume_up' : 'volume_off'}
            </span>
            <span>{audioEnabled ? 'Áudio ligado' : 'Áudio mudo'}</span>
          </button>

          <button
            type="button"
            onClick={triggerCapturePreview}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-secondary text-on-secondary font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95 transition-opacity"
          >
            <span className="material-symbols-outlined text-[18px]">photo_camera</span>
            <span>Capturar Foto 3D</span>
          </button>
        </div>

        {lastCaptureLabel && (
          <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex items-center gap-2.5 mt-1">
            {lastCaptureDataUrl && (
              <img
                src={lastCaptureDataUrl}
                alt="Prévia da captura 3D do Bosque dos Vagalumes"
                className="w-16 h-10 rounded-lg object-cover shrink-0 border border-outline-variant/30"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-label-sm text-[11px] text-on-surface truncate">
                {lastCaptureLabel}
              </p>
              <div className="flex items-center gap-2 mt-1">
                {lastCaptureDataUrl && (
                  <a
                    href={lastCaptureDataUrl}
                    download={`coco-bosque-dia-${world.dayNumber}.png`}
                    className="font-label-sm text-[11px] text-primary hover:underline"
                  >
                    Baixar PNG
                  </a>
                )}
                <button
                  type="button"
                  onClick={clearCapturePreview}
                  className="font-label-sm text-[11px] text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  Limpar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Memória local */}
      <div className="flex flex-col gap-1.5">
        <span className="font-label-sm text-[11px] text-on-surface-variant">
          Memória do Coco neste navegador
        </span>
        {!confirmingReset ? (
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">restart_alt</span>
            <span>Zerar a memória</span>
          </button>
        ) : (
          <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex flex-col gap-2">
            <p className="font-body-sm text-[12px] text-on-surface">
              Apagar as memórias, a conversa e os itens guardados neste navegador?
              O Coco volta às 12 memórias iniciais. Isso não apaga sua conta
              {isAuthenticated
                ? ' — mas, logado, a memória salva na nuvem pode voltar ao recarregar.'
                : '.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[12px] cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleResetMemory}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-error text-on-error font-label-md text-[12px] cursor-pointer hover:opacity-95 transition-opacity"
              >
                Sim, zerar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Persistência & Sessão */}
      <div className="pt-2 border-t border-surface-container-high flex items-center justify-between gap-2 text-[12px] text-on-surface-variant">
        <span>Armazenamento: {supabaseStatus.modeLabel}</span>
        {isAuthenticated && (
          <button
            type="button"
            onClick={() => void signOut()}
            className="px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-sm text-[11px] text-on-surface cursor-pointer"
          >
            Sair da conta
          </button>
        )}
      </div>
    </div>
  );
}
