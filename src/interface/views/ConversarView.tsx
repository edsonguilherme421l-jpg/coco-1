import { useSimulation } from '../../simulacao/SimulationContext';

export function ConversarView() {
  const { state, encourageThought } = useSimulation();
  const { explorer, thought, thoughtEncouraged } = state;

  return (
    <div className="w-full max-w-4xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-lg">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-tertiary/10 flex items-center justify-center text-tertiary">
            <span className="material-symbols-outlined text-[24px]">
              forum
            </span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Conversar &amp; Ensinar
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Voz &amp; Gestos • Módulo previsto no painel original do Coco
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-sm text-label-sm font-semibold w-fit">
          Nv. 5
        </span>
      </header>

      <section className="bg-surface-container-low p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col gap-space-md">
        <div className="flex items-center gap-space-md">
          <img
            alt="Avatar 3D de Coco"
            src={explorer.avatarUrl}
            className="w-14 h-14 rounded-2xl object-cover shadow-sm"
          />
          <div>
            <p className="font-title-sm text-title-sm text-on-surface">
              {explorer.name} ({explorer.roleTitle})
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Pensamento atual: "{thought.quote}"
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container text-on-surface-variant font-body-sm text-body-sm">
          A interação de diálogo direto será conectada posteriormente à memória
          em grafo. Nesta etapa estrutural, você pode incentivar a hipótese
          ativa de Coco abaixo:
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={encourageThought}
            disabled={thoughtEncouraged}
            className={`px-space-md py-2.5 rounded-xl font-label-md text-label-md transition-all flex items-center gap-1.5 cursor-pointer ${
              thoughtEncouraged
                ? 'bg-primary-container text-on-primary-container'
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
      </section>
    </div>
  );
}
