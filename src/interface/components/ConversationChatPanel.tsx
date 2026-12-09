import { useState, type FormEvent } from 'react';
import { isMessageRelevantToNote } from '../../personagem/cognitive';
import { useSimulation } from '../../simulacao/SimulationContext';
import type { ChatTurnBubble } from '../../simulacao/types';

export type { ChatTurnBubble };

interface ConversationChatPanelProps {
  compact?: boolean;
  draftMessage?: string;
  onDraftMessageChange?: (value: string) => void;
  chatLog?: ChatTurnBubble[];
  onAppendChatTurn?: (turn: ChatTurnBubble) => void;
  activeNoteId?: string | null;
  onTouchedNoteId?: (noteId: string) => void;
}

export function ConversationChatPanel({
  compact = false,
  draftMessage,
  onDraftMessageChange,
  chatLog,
  onAppendChatTurn,
  activeNoteId,
  onTouchedNoteId,
}: ConversationChatPanelProps) {
  const {
    state,
    encourageThought,
    appendChatTurn,
    askCocoInNotebook,
  } = useSimulation();

  const {
    explorer,
    thoughtEncouraged,
    researchNotes,
    notebookBusy,
    lastConversationReply,
    chatHistory,
    world,
  } = state;

  const [internalMessage, setInternalMessage] = useState('');
  const [markAsContradiction, setMarkAsContradiction] = useState(false);

  const messageInput = draftMessage !== undefined ? draftMessage : internalMessage;
  const setMessageInput = onDraftMessageChange ?? setInternalMessage;
  const visibleLog = chatLog ?? chatHistory;
  const pushChatTurn = onAppendChatTurn ?? appendChatTurn;

  const activeNote =
    (activeNoteId ? researchNotes.find((n) => n.id === activeNoteId) : undefined) ??
    researchNotes.find((n) => n.status !== 'concluida') ??
    researchNotes[0] ??
    null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = messageInput.trim();
    if (!trimmed || notebookBusy) return;

    const nowLabel = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const shouldLinkNote = Boolean(
      activeNote && (markAsContradiction || isMessageRelevantToNote(trimmed, activeNote)),
    );

    const playerTurn: ChatTurnBubble = {
      id: `chat-p-${Date.now()}`,
      sender: 'player',
      text: trimmed,
      atLabel: nowLabel,
      ...(shouldLinkNote && activeNote ? { noteId: activeNote.id } : {}),
    };

    pushChatTurn(playerTurn);
    setMessageInput('');

    const result = await askCocoInNotebook({
      message: trimmed,
      noteId: shouldLinkNote && activeNote ? activeNote.id : undefined,
      contradiction: markAsContradiction,
    });
    setMarkAsContradiction(false);

    const cocoText = result?.conversationReply ?? result?.thought?.text;
    if (cocoText) {
      const cocoTurn: ChatTurnBubble = {
        id: `chat-c-${Date.now()}`,
        sender: 'coco',
        text: cocoText,
        atLabel: nowLabel,
        ...(result?.conversationKnowledgeBasis
          ? { knowledgeBasis: result.conversationKnowledgeBasis }
          : {}),
      };
      pushChatTurn(cocoTurn);
    }

    const touchedId =
      result?.createdResearchNoteIds?.[0] ??
      result?.reopenedResearchNoteIds?.[0] ??
      result?.updatedResearchNoteIds?.[0] ??
      result?.concludedResearchNoteIds?.[0];
    if (touchedId) {
      onTouchedNoteId?.(touchedId);
    }
  };

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Cabeçalho compacto de Coco + Incentivo */}
      <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-surface-container border border-outline-variant/30">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            alt="Avatar 3D de Coco"
            src={explorer.avatarUrl}
            className="w-10 h-10 rounded-xl object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="font-label-sm text-[11px] text-primary">
              {explorer.behaviorLabel} · {world.zoneLabel}
            </p>
            <p className="font-body-sm text-[12px] text-on-surface truncate">
              {lastConversationReply
                ? `Última resposta: “${lastConversationReply}”`
                : 'Converse sobre o bosque, memórias e descobertas.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={encourageThought}
          disabled={thoughtEncouraged}
          title="Incentivar pensamento atual (+5 Curiosidade)"
          className={`min-h-[38px] px-3 py-1.5 rounded-lg font-label-sm text-[11px] whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors ${
            thoughtEncouraged
              ? 'bg-primary-container text-on-primary-container'
              : 'bg-primary text-on-primary'
          }`}
        >
          <span className="material-symbols-outlined text-[15px]">
            {thoughtEncouraged ? 'done' : 'lightbulb'}
          </span>
          <span>{thoughtEncouraged ? 'Incentivado' : 'Incentivar (+5)'}</span>
        </button>
      </div>

      {/* Histórico contínuo da conversa sem perder contexto */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto rounded-xl bg-surface-container-lowest border border-outline-variant/30 p-3 flex flex-col gap-2 ${
          compact ? 'min-h-[150px] max-h-[260px]' : 'min-h-[180px]'
        }`}
      >
        {visibleLog.length === 0 ? (
          <div className="my-auto text-center py-4 flex flex-col gap-1">
            <p className="font-body-sm text-[13px] text-on-surface-variant">
              {lastConversationReply
                ? `Última fala de Coco: “${lastConversationReply}”`
                : 'Converse com Coco sobre o que ele está explorando, dê pistas ou faça uma pergunta.'}
            </p>
          </div>
        ) : (
          visibleLog.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col gap-0.5 max-w-[88%] px-3 py-2 rounded-xl ${
                turn.sender === 'player'
                  ? 'self-end bg-secondary-fixed/60 text-on-secondary-fixed'
                  : 'self-start bg-surface-container text-on-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-3 text-[10px] text-on-surface-variant">
                <span className="font-label-sm font-semibold">
                  {turn.sender === 'player' ? 'Você' : 'Coco'}
                </span>
                <span className="font-mono tabular-nums">{turn.atLabel}</span>
              </div>
              <p className="font-body-sm text-[13px] leading-snug">{turn.text}</p>
            </div>
          ))
        )}
      </div>

      {/* Campo de mensagem e opção de contradição */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 shrink-0">
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="coco-chat-input">
            Mensagem para Coco
          </label>
          <input
            id="coco-chat-input"
            type="text"
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            disabled={notebookBusy}
            placeholder="Pergunte algo a Coco sobre a natureza, memórias ou investigações..."
            className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-surface-container text-on-surface placeholder:text-on-surface-variant/70 font-body-sm text-[13px] border border-outline-variant/40 focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={notebookBusy || !messageInput.trim()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-secondary text-on-secondary font-label-md text-[12px] hover:opacity-95 disabled:opacity-50 transition-opacity flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">
              {notebookBusy ? 'hourglass_top' : 'send'}
            </span>
            <span>{notebookBusy ? 'Pensando...' : 'Enviar'}</span>
          </button>
        </div>

        {activeNote && (
          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[12px] text-on-surface-variant">
            <input
              type="checkbox"
              checked={markAsContradiction}
              onChange={(e) => setMarkAsContradiction(e.target.checked)}
              className="accent-tertiary w-4 h-4"
            />
            <span className="truncate">
              Sinalizar contradição ou nova pista sobre{' '}
              <strong className="font-medium text-on-surface">{activeNote.title}</strong>
            </span>
          </label>
        )}
      </form>
    </div>
  );
}
