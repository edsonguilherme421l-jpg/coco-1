import { useCallback, useEffect, useState } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { LiveMemoryGraph } from '../components/LiveMemoryGraph';
import { ResearchNotebookPanel } from '../components/ResearchNotebookPanel';
import {
  ConversationChatPanel,
  type ChatTurnBubble,
} from '../components/ConversationChatPanel';
import {
  HUD_MENU_ITEMS,
  resolveNextHudPanel,
  type HudPanelId,
} from './hudTypes';
import { MentePanel } from './panels/MentePanel';
import { SacolaPanel } from './panels/SacolaPanel';
import { BibliotecaPanel } from './panels/BibliotecaPanel';
import { OpcoesPanel } from './panels/OpcoesPanel';

export function WorldHudOverlay() {
  const { state, clearCapturePreview } = useSimulation();
  const {
    explorer,
    world,
    cognitiveActivity,
    isPaused,
    lastCaptureLabel,
    lastCaptureDataUrl,
  } = state;

  const [activePanel, setActivePanel] = useState<HudPanelId | null>(null);
  const [inspectedMemoryNodeId, setInspectedMemoryNodeId] = useState<string | null>(null);
  const [activeNotebookNoteId, setActiveNotebookNoteId] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [chatLog, setChatLog] = useState<ChatTurnBubble[]>([]);

  const handleTogglePanel = useCallback((panelId: HudPanelId) => {
    setActivePanel((current) => resolveNextHudPanel(current, panelId));
  }, []);

  const handleClosePanel = useCallback(() => {
    setActivePanel(null);
  }, []);

  const handleInspectMemoryNode = useCallback((nodeId: string) => {
    setInspectedMemoryNodeId(nodeId);
    setActivePanel('memoria');
  }, []);

  const handleAppendChatTurn = useCallback((turn: ChatTurnBubble) => {
    setChatLog((prev) => [...prev, turn].slice(-24));
  }, []);

  // ESC fecha apenas o mini-menu aberto sem interromper o mundo 3D nem a cognição
  useEffect(() => {
    if (!activePanel) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActivePanel(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activePanel]);

  const activeMeta = activePanel
    ? HUD_MENU_ITEMS.find((item) => item.id === activePanel) ?? null
    : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* HUD Superior Esquerdo: estado do explorador e atividade mental sem cobrir o mundo */}
      <div className="p-3 flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={() => handleTogglePanel('mente')}
          title="Abrir Mente e atividade cognitiva de Coco"
          className="pointer-events-auto flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-surface/88 backdrop-blur-md border border-outline-variant/40 shadow-md hover:bg-surface/95 transition-colors text-left cursor-pointer max-w-[calc(100vw-8rem)]"
        >
          <img
            src={explorer.avatarUrl}
            alt="Avatar 3D de Coco"
            className="w-9 h-9 rounded-xl object-cover ring-1 ring-primary/30 shrink-0"
          />
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-1.5 text-[11px] font-label-sm">
              <span className="font-bold tracking-wide text-primary">COCO</span>
              <span className="text-outline-variant" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-on-surface-variant">
                Dia {world.dayNumber} · {world.clockTime}
              </span>
              {isPaused && (
                <>
                  <span className="text-outline-variant" aria-hidden="true">·</span>
                  <span className="text-tertiary font-semibold">Pausado</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] text-on-surface truncate">
              <span className="font-title-sm truncate">{explorer.behaviorLabel}</span>
              <span className="text-outline-variant hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline font-body-sm text-secondary truncate">
                {cognitiveActivity.label}
              </span>
            </div>
            <div className="hidden md:flex items-center gap-2 font-mono text-[10px] tabular-nums text-on-surface-variant">
              <span className="text-tertiary">
                Curiosidade {explorer.vitals.curiosityPercent}%
              </span>
              <span>·</span>
              <span className="text-primary">
                Energia {explorer.vitals.energyPercent}%
              </span>
            </div>
          </div>
        </button>

        {/* Prévia compacta de foto capturada quando o painel Opções está fechado */}
        {lastCaptureLabel && activePanel !== 'opcoes' && (
          <div className="pointer-events-auto flex items-center gap-2.5 p-2 rounded-xl bg-surface/92 backdrop-blur-md border border-outline-variant/40 shadow-md max-w-[290px]">
            {lastCaptureDataUrl && (
              <img
                src={lastCaptureDataUrl}
                alt="Prévia da foto 3D do bosque"
                className="w-12 h-8 rounded-lg object-cover shrink-0 border border-outline-variant/30"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-label-sm text-[11px] text-on-surface truncate">
                {lastCaptureLabel}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                {lastCaptureDataUrl && (
                  <a
                    href={lastCaptureDataUrl}
                    download={`coco-bosque-dia-${world.dayNumber}.png`}
                    className="font-label-sm text-[10px] text-primary hover:underline"
                  >
                    Baixar PNG
                  </a>
                )}
                <button
                  type="button"
                  onClick={clearCapturePreview}
                  className="font-label-sm text-[10px] text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mini-menu compacto flutuante sobre o mundo 3D */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-end px-2 sm:px-4 pb-[74px]">
        {activePanel && activeMeta && (
          <section
            role="dialog"
            aria-label={activeMeta.title}
            className={`pointer-events-auto flex flex-col rounded-2xl bg-surface/94 backdrop-blur-md border border-outline-variant/45 shadow-2xl overflow-hidden transition-all duration-150 ${
              activeMeta.size === 'wide'
                ? 'w-[min(95vw,920px)] h-[min(70dvh,600px)]'
                : 'w-[min(95vw,520px)] max-h-[min(68dvh,560px)]'
            }`}
          >
            {/* Cabeçalho do mini-menu */}
            <header className="px-3.5 py-2.5 bg-surface-container-low/90 border-b border-outline-variant/30 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[20px] text-primary shrink-0">
                  {activeMeta.icon}
                </span>
                <h2 className="font-title-sm text-[14px] text-on-surface truncate">
                  {activeMeta.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClosePanel}
                title="Fechar painel (ESC)"
                aria-label="Fechar painel"
                className="w-8 h-8 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[19px]">close</span>
              </button>
            </header>

            {/* Conteúdo do mini-menu */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
              {activePanel === 'mente' && (
                <MentePanel
                  onOpenPanel={(target) => setActivePanel(target)}
                  onInspectMemoryNode={handleInspectMemoryNode}
                />
              )}

              {activePanel === 'caderno' && (
                <ResearchNotebookPanel
                  compact
                  selectedNoteId={activeNotebookNoteId}
                  onSelectNoteId={setActiveNotebookNoteId}
                  onInspectMemoryNode={handleInspectMemoryNode}
                />
              )}

              {activePanel === 'memoria' && (
                <LiveMemoryGraph
                  compact
                  initialSelectedNodeId={inspectedMemoryNodeId}
                />
              )}

              {activePanel === 'sacola' && <SacolaPanel />}

              {activePanel === 'conversar' && (
                <ConversationChatPanel
                  compact
                  draftMessage={chatDraft}
                  onDraftMessageChange={setChatDraft}
                  chatLog={chatLog}
                  onAppendChatTurn={handleAppendChatTurn}
                  activeNoteId={activeNotebookNoteId}
                  onTouchedNoteId={setActiveNotebookNoteId}
                />
              )}

              {activePanel === 'biblioteca' && (
                <BibliotecaPanel onInspectMemoryNode={handleInspectMemoryNode} />
              )}

              {activePanel === 'opcoes' && <OpcoesPanel />}
            </div>
          </section>
        )}
      </div>

      {/* Dock inferior flutuante com botões de mini-menus */}
      <nav
        aria-label="Menu principal do mundo 3D"
        role="toolbar"
        className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[96vw] px-1.5 py-1.5 rounded-2xl bg-surface/92 backdrop-blur-md border border-outline-variant/45 shadow-xl flex items-center gap-1 overflow-x-auto no-scrollbar"
      >
        {HUD_MENU_ITEMS.map((item) => {
          const isSelected = activePanel === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTogglePanel(item.id)}
              title={item.tooltip}
              aria-pressed={isSelected}
              aria-label={item.label}
              className={`min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-xl font-label-md text-[11px] sm:text-[12px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[19px] shrink-0">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
