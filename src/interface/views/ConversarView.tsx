import { useState } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { ConversationChatPanel } from '../components/ConversationChatPanel';
import { ResearchNotebookPanel } from '../components/ResearchNotebookPanel';

export function ConversarView() {
  const { state } = useSimulation();
  const { explorer, researchNotes } = state;
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  const openNotesCount = researchNotes.filter((n) => n.status !== 'concluida').length;

  return (
    <div className="w-full max-w-6xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-lg">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-tertiary/12 flex items-center justify-center text-tertiary shrink-0">
            <span className="material-symbols-outlined text-[24px]">menu_book</span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Conversar &amp; Caderno de Pesquisas
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Diálogo vivo com Coco e suas anotações autônomas de estudo no bosque
            </p>
          </div>
        </div>
        <div className="font-label-sm text-label-sm text-on-surface-variant tabular-nums flex flex-wrap items-center gap-2">
          <span className="font-semibold text-tertiary">Nv. {explorer.level}</span>
          <span>·</span>
          <span>
            {researchNotes.length} {researchNotes.length === 1 ? 'anotação' : 'anotações'}
          </span>
          <span>·</span>
          <span>{openNotesCount} em aberto</span>
        </div>
      </header>

      <section className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm">
        <ConversationChatPanel
          activeNoteId={selectedNoteId}
          onTouchedNoteId={setSelectedNoteId}
        />
      </section>

      <section className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm">
        <ResearchNotebookPanel
          selectedNoteId={selectedNoteId}
          onSelectNoteId={setSelectedNoteId}
        />
      </section>
    </div>
  );
}
